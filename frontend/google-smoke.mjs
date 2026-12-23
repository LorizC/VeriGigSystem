// Run in a separate process. The provider mock never loads in the Express entry point.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { chromium } from 'playwright-core'

const require = createRequire(import.meta.url)
const baseURL = 'http://127.0.0.1:3228'
Object.assign(process.env, {
  NODE_ENV: 'development', GOOGLE_CLIENT_ID: 'test.apps.googleusercontent.com',
  BASE_URL: baseURL, SESSION_SECRET: randomUUID(), MAIL_MODE: 'console',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/verigig_google_test',
})
const { OAuth2Client } = require('google-auth-library')
const mongoose = require('mongoose')
const claims = { sub: randomUUID(), email: randomUUID() + '@example.com', email_verified: true,
  given_name: 'Example', family_name: 'User', name: 'Example User' }
OAuth2Client.prototype.verifyIdToken = async ({ audience, idToken }) => {
  assert.equal(audience, process.env.GOOGLE_CLIENT_ID)
  return { getPayload: () => ({ ...claims, nonce: idToken }) }
}
let code
const log = console.log
console.log = (...values) => {
  const match = values.join(' ').match(/code is (\d{6})/)
  if (match) code = match[1]
  else log(...values)
}
const app = require('../server')
const server = app.listen(3228, '127.0.0.1')
let browser
try {
  browser = await chromium.launch({ channel: 'msedge' })
  const page = await browser.newPage({ baseURL })
  page.setDefaultTimeout(8000)
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.google = { accounts: { id: {
      initialize(options) { this.options = options },
      renderButton(el) {
        const b = document.createElement('button')
        b.type = 'button'
        b.textContent = 'Test Google'
        b.onclick = () => this.options.callback({ credential: this.options.nonce })
        el.append(b)
      }
    } } }`,
  }))
  const google = () => page.getByText('Test Google').click()
  const users = mongoose.model('User').collection
  async function verify(link = false, onboarding = false) {
    await page.waitForURL('**/verify')
    if (link) {
      await page.getByText('Link Google and sign in').waitFor()
      assert.equal((await users.findOne({ email: claims.email })).googleId, undefined)
    }
    assert(code)
    await page.locator('#root input').first().focus()
    await page.keyboard.type(code)
    code = undefined
    await page.click('button[type=submit]')
    await page.waitForURL(onboarding ? '**/credentials' : '**/dashboard')
    if (onboarding) await page.getByText('Step 2 of 3 · Credential Verification Required').waitFor()
    await page.context().clearCookies()
  }
  const freelancer = process.argv.includes('--freelancer')
  await page.goto(freelancer ? '/signup#sign-up' : '/signup#client-sign-up')
  await google()
  await page.getByText('Accept the terms before signing up with Google.').waitFor()
  await page.check('input[name=terms]')
  await google()
  await verify(false, freelancer)
  const user = await users.findOne({ googleId: claims.sub })
  assert.equal(user.role, freelancer ? 'freelancer' : 'client')
  assert.equal(user.name, claims.name)
  assert.equal(user.passwordHash, undefined)
  await page.goto('/login')
  await google()
  await verify()
  assert.equal(await users.countDocuments({email: claims.email}), 1)
  await users.updateOne({_id: user._id}, {$set:{suspended:true}})
  await page.goto('/login')
  await google()
  await page.getByText(/Google sign-in could not be completed/).waitFor()
  claims.email = randomUUID() + '@example.com'
  claims.sub = randomUUID()
  const passwordHash = await require('bcrypt').hash(randomUUID(), 4)
  await users.insertOne({email: claims.email, passwordHash, name:'Existing User', role:'freelancer',
    emailVerified:true, sessionVersion:0, permissions:[]})
  await page.goto('/login')
  await google()
  await verify(true)
  assert.equal((await users.findOne({googleId:claims.sub})).passwordHash, passwordHash)
  const response = await page.goto('/login')
  assert(response.ok())
  const rejected = await page.evaluate(async () => {
    const body = new URLSearchParams({csrf:document.body.dataset.csrf, credential:'wrong-nonce'})
    return (await fetch('/auth/google', {method:'POST', body})).status
  })
  assert.equal(rejected, 401)
  log('Google signup, login, suspension, linking and nonce checks passed')
} finally {
  await browser?.close()
  server.close()
  await mongoose.disconnect()
  process.exitCode ??= 0
  // The Express MongoDB session store owns a second connection.
  setTimeout(() => process.exit(process.exitCode), 250).unref()
}
