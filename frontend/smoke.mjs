import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const base = 'http://127.0.0.1:3227'
const server = spawn(process.execPath, ['server.js'], {
  cwd: fileURLToPath(new URL('../', import.meta.url)),
  env: {...process.env, SESSION_SECRET:randomUUID(), NODE_ENV:'development', PORT:'3227',
    BASE_URL:base, MAIL_MODE:'console', MONGODB_URI:'mongodb://127.0.0.1:27017/verigig_ui_test'},
})
let logs = '', browser
server.stdout.on('data', chunk => logs += chunk)
server.stderr.pipe(process.stderr)
try {
  while (!logs.includes('Server ready')) await once(server.stdout, 'data', {signal:AbortSignal.timeout(15000)})
  browser = await chromium.launch({channel:'msedge'})
  const page = await browser.newPage({baseURL:base})
  page.setDefaultTimeout(5000)
  page.on('pageerror', error => console.error(error.message))
  const email = randomUUID() + '@example.com'
  async function submitAndVerify(target) {
    await page.click('button[type=submit]')
    await page.waitForURL('**/verify')
    const code = [...logs.matchAll(/code is (\d{6})/g)].at(-1)[1]
    await page.locator('#root input').first().focus()
    await page.keyboard.type(code)
    await page.click('button[type=submit]')
    await page.waitForURL('**/'+target)
  }
  await page.goto('/login')
  assert.equal(await page.getAttribute('#root input[name=password]', 'placeholder'), 'Enter your account password')
  await page.click('a[href="#forgot-password"]')
  await page.waitForSelector('a[href="#sign-in"]')
  await page.goto('/signup')
  await page.waitForSelector('#root input[name=firstName]')
  assert.equal(await page.locator('dialog[open]').count(), 0)
  await page.click('nav a[href="#client-sign-up"]')
  await page.waitForSelector('input[name=business]')
  await page.setViewportSize({width:375,height:810})
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const client = randomUUID() + '@example.com'
  await page.fill('input[name=fullName]', 'Sample Client')
  await page.fill('input[name=business]', 'Example Studio')
  await page.fill('input[name=email]', client)
  await page.fill('input[name=password]', 'TestPass.1234')
  await page.fill('input[name=confirm]', 'Different.1234')
  assert.equal(await page.locator('[name=confirm]').evaluate(field => field.validationMessage), 'Passwords must match.')
  await page.fill('input[name=confirm]', 'TestPass.1234')
  await page.check('input[name=terms]')
  await submitAndVerify('login')
  await page.goto('/forgot-password')
  await page.fill('#root input[name=email]', client)
  await submitAndVerify('reset-password')
  await page.goto('/signup#client-sign-up')
  await page.click('nav a[href="#sign-up"]')
  await page.fill('input[name=firstName]', 'samp1le!')
  assert.equal(await page.inputValue('input[name=firstName]'), 'Sample')
  await page.fill('input[name=email]', 'foo..bar@example.com')
  assert(await page.locator('[name=email]').evaluate(field => field.validity.customError))
  await page.fill('input[name=password]', 'MissingDigits.')
  assert(await page.locator('[name=password]').evaluate(field => field.validity.customError))
  await page.fill('input[name=password]', 'Bad#Password1')
  assert.equal(await page.inputValue('[name=password]'), 'MissingDigits.')
  await page.fill('input[name=lastName]', 'Tester')
  await page.fill('input[name=email]', email)
  await page.fill('input[name=password]', 'TestPass.1234')
  await page.fill('input[name=confirm]', 'TestPass.1234')
  await page.check('input[name=terms]')
  await submitAndVerify('credentials')
  await page.getByText('Step 2 of 3 \u00b7 Credential Verification Required').waitFor()
  const countdown = page.locator('#root dialog[open] button')
  assert.match(await countdown.innerText(), /^Continue \([1-3]s\)$/)
  assert(await countdown.isDisabled())
  await page.keyboard.press('Escape')
  await page.waitForTimeout(3800)
  assert(await countdown.isVisible())
  assert(await countdown.isEnabled())
  await page.getByRole('button', {name:'Continue',exact:true}).click()
  await page.getByRole('link', {name:'Go to dashboard'}).click()
  await page.locator('.credential-reminder a').click()
  await page.waitForURL('**/credentials')
  // Allow the previous dashboard page's close beacon and grace period to finish.
  await page.waitForTimeout(2300)
  assert.equal(page.url(), base + '/credentials')
  assert.equal(await page.locator('[name=kind]').count(), 0)
  await page.getByText(/10 MB per file/).waitFor()
  const maxBytes = 10 * 1024 * 1024
  const pdf = Buffer.alloc(maxBytes + 1)
  pdf.write('%PDF-1.4 sample')
  const oversized = await page.request.post('/dashboard/documents', {maxRedirects:0, data: {
    csrf: await page.getAttribute('body', 'data-csrf'), title:'oversize', format:'PDF', file:pdf.toString('base64'),
  }})
  assert.equal(oversized.status(), 413)
  await page.setInputFiles('input[type=file]', [
    {name:'one.pdf', mimeType:'application/pdf', buffer:pdf.subarray(0,maxBytes)},
    {name:'two.pdf', mimeType:'application/pdf', buffer:Buffer.from('%PDF-1.4 sample')},
  ])
  await page.click('button[type=submit]')
  await page.getByRole('button', {name:'View credentials'}).click()
  await page.waitForURL('**/dashboard/credentials')
  assert.equal(await page.locator('#credential-upload [name=kind]').count(), 0)
  assert.equal(await page.getAttribute('#credential-upload','data-limit'), '10')
  for (const name of ['one.pdf','two.pdf']) await page.getByText(name,{exact:false}).first().waitFor()
  await page.context().clearCookies()
  await page.goto('/login')
  await page.fill('#root input[name=email]', email)
  await page.fill('#root input[name=password]', 'TestPass.1234')
  await submitAndVerify('dashboard')
  assert.equal(await page.locator('.credential-reminder').count(), 0)
  console.log('Six UI routes and multi-file upload passed')
} finally {
  await browser?.close()
  server.kill()
}

