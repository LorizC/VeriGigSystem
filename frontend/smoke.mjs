import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
const mongoose = createRequire(new URL('../package.json', import.meta.url))('mongoose')

const base = 'http://127.0.0.1:3227'
const server = spawn(process.execPath, ['server.js'], {
  cwd: fileURLToPath(new URL('../', import.meta.url)),
  env: {...process.env, SESSION_SECRET:randomUUID(), NODE_ENV:'development', PORT:'3227',
    BASE_URL:base, MAIL_MODE:'console', MONGODB_URI:'mongodb://127.0.0.1:27017/verigig_ui_test'},
})
let logs = '', browser, seeded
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
  // One live offering from a verified, market-visible freelancer, so the landing page has real data.
  const token = 'Smoke' + randomUUID().replaceAll('-', '').slice(0, 10)
  const db = (await mongoose.connect('mongodb://127.0.0.1:27017/verigig_ui_test')).connection.db
  const seller = await db.collection('users').insertOne({ email: randomUUID() + '@example.com', name: 'Loriz Neil Carlos', role: 'freelancer',
    emailVerified: true, sessionVersion: 0, permissions: [], city: 'Pangasinan', privacy: { freelancer: { audience: 'market', city: true } } })
  const owner = String(seller.insertedId)
  seeded = seller.insertedId
  const cred = await db.collection('credentials').insertOne({ owner, title: 'Diploma', format: 'PDF', status: 'Verified', badge: 'Bachelor\'s Degree' })
  await db.collection('offerings').insertOne({ owner, title: 'Business website ' + token, category: 'Tech & Web', price: 15000, delivery: '7–10 Days',
    milestones: 2, description: 'Responsive business website with a booking flow', credential: String(cred.insertedId), state: 'Live', views: 0 })
  await page.goto('/')
  await page.getByRole('heading', {name:/Post your skills/}).waitFor()
  await page.getByRole('searchbox').fill(token)
  await page.getByRole('button', {name:'Find AI Matches'}).click()
  await page.getByRole('link', {name:'Loriz Neil Carlos'}).waitFor()
  assert.equal(await page.locator('article').count(), 1)
  assert.equal(await page.getByRole('link', {name:'Loriz Neil Carlos'}).getAttribute('href'), '/dashboard/member?role=freelancer&id=' + owner)
  await page.getByText("✓ Bachelor's Degree").waitFor()
  await page.getByRole('button', {name:'Design & Creative', exact:true}).click()
  await page.getByText('No skill offerings match your search.').waitFor()
  await page.getByText('Clear filters').click()
  await page.setViewportSize({width:320,height:800})
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.goto('/#/profile')
  await page.click('a[href="#/edit-profile"]')
  await page.getByLabel('First Name').fill('Demo')
  await page.click('button[type=submit]')
  await page.getByRole('heading', {name:'Demo Carlos'}).waitFor()
  await page.getByRole('link', {name:'VeriGig home'}).click()
  await page.setViewportSize({width:375,height:810})
  await page.getByRole('searchbox').waitFor()
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.getByRole('link', {name:'Log in', exact:true}).click()
  assert.equal(await page.getAttribute('#root input[name=password]', 'placeholder'), 'Enter your account password')
  // The start-up skeleton leaves once the app has drawn.
  await page.locator('.sk-cover').waitFor({state:'detached'})
  await page.click('a[href="#forgot-password"]')
  await page.waitForSelector('a[href="#sign-in"]')
  // Sign in and sign up change places without loading a page.
  await page.goto('/login')
  await page.evaluate(() => { window.samePage = true })
  await page.getByRole('link', {name:'Sign up', exact:true}).click()
  await page.getByRole('heading', {name:'Create your VeriGig account'}).waitFor()
  await page.getByRole('link', {name:'Sign in', exact:true}).click()
  await page.getByRole('heading', {name:'Sign in to VeriGig'}).waitFor()
  assert(await page.evaluate(() => window.samePage))
  await page.goto('/signup')
  await page.waitForSelector('#root input[name=firstName]')
  assert.equal(await page.locator('dialog[open]').count(), 0)
  // Switching account type keeps the page mounted: typed values stay, but each role's terms need their own consent.
  await page.fill('#root input[name=firstName]', 'Juan')
  await page.fill('#root input[name=email]', 'keep@example.com')
  await page.check('#root input[name=terms]')
  await page.evaluate(() => { document.querySelector('#root form').dataset.kept = 'yes' })
  await page.click('nav a[href="#client-sign-up"]')
  await page.waitForSelector('input[name=business]')
  assert.equal(await page.getAttribute('#root form', 'data-kept'), 'yes')
  assert.equal(await page.inputValue('input[name=email]'), 'keep@example.com')
  assert.equal(await page.inputValue('input[name=fullName]'), '')
  assert.equal(await page.isChecked('input[name=terms]'), false)
  await page.click('nav a[href="#sign-up"]')
  assert.equal(await page.inputValue('input[name=firstName]'), 'Juan')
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
  // Moving between the forms never blanks the page, during the transition or after it ends.
  await page.goto('/login')
  await page.waitForSelector('#root a[href="#sign-up"]')
  for (const link of ['#sign-up', '#sign-in', '#forgot-password', '#sign-in']) {
    const lowest = await page.evaluate(link => new Promise(done => {
      const start = performance.now()
      let low = 1
      const look = () => {
        low = Math.min(low, +getComputedStyle(document.querySelector('#root > div')).opacity)
        performance.now() - start < 900 ? requestAnimationFrame(look) : done(low)
      }
      document.querySelector(`#root main a[href="${link}"]:not(nav a)`).click()
      look()
    }), link)
    assert.equal(lowest, 1, 'page blinked going to ' + link)
  }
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
  await page.getByText('Step 2 \u00b7 Required Before Posting Skill Offerings').waitFor()
  await page.getByRole('link', {name:'Find Projects'}).waitFor()
  const countdown = page.locator('#root dialog[open] button')
  assert.match(await countdown.innerText(), /^Continue \([1-3]s\)$/)
  assert(await countdown.isDisabled())
  await page.keyboard.press('Escape')
  await page.waitForTimeout(3800)
  assert(await countdown.isVisible())
  assert(await countdown.isEnabled())
  await page.getByRole('button', {name:'Continue',exact:true}).click()
  await page.getByRole('link', {name:'Go to dashboard'}).click()
  await page.click('#menu')
  await page.locator('#sidebar a[href="/dashboard/account"]').waitFor()
  await page.keyboard.press('Escape')
  // Skill tags sit on the dashboard's My Skill Offerings tab.
  await page.click('[data-feed="skills"]')
  await page.click('[data-open="edit-skills"] >> nth=0')
  // The tags field is the searchable skill picker: search, press Enter to add, then save.
  await page.click('#edit-skills .vg-skill-toggle')
  for (const skill of ['Illustration', 'Design']) {
    await page.fill('#edit-skills .vg-skill-search', skill)
    await page.press('#edit-skills .vg-skill-search', 'Enter')
  }
  assert((await page.inputValue('#edit-skills input[name=skills]')).includes('Illustration'))
  await page.click('#edit-skills [data-skill-done]')
  await page.locator('#edit-skills').getByRole('button', { name: 'Save skills' }).click()
  await page.locator('.vg-skill-tag').first().waitFor()
  // Saving shows the result popup; it closes on Continue.
  await page.locator('#flash.success').getByText('Matching skills saved.').waitFor()
  await page.locator('#flash [data-flash-close]').click()
  await page.locator('#flash').waitFor({state:'hidden'})
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert(await page.locator('#projects').isHidden())
  // Switching never scrolls down to the panel, and Back returns to the previous tab.
  assert(await page.evaluate(async () => {
    const before = scrollY
    document.querySelector('[data-feed=projects]').click()
    await new Promise(done => setTimeout(done, 100))
    return scrollY <= before
  }))
  assert(await page.locator('#skills').isHidden())
  await page.goBack()
  await page.locator('#projects').waitFor({state:'hidden'})
  await page.goForward()
  await page.locator('#skills').waitFor({state:'hidden'})
  // The toggle's pill settles exactly on the current tab.
  await page.waitForFunction(() => {
    const [pill, tab] = ['.vg-tab-pill', '.vg-tabs [aria-current=true]'].map(s => document.querySelector(s).getBoundingClientRect())
    return ['x', 'y', 'width', 'height'].every(key => Math.abs(pill[key] - tab[key]) < 1)
  })
  // Pages crossfade, and the gliding pill settles on the chosen Settings tab.
  await page.addInitScript(() => addEventListener('pagereveal', event => { window.crossfaded = Boolean(event.viewTransition) }))
  await page.goto('/dashboard')
  await page.locator('#sidebar a[href="/dashboard/preferences"]').first().evaluate(link => link.click())
  await page.waitForURL('**/dashboard/preferences')
  assert(await page.evaluate(() => window.crossfaded))
  await page.click('#tab-privacy')
  await page.waitForFunction(() => {
    const [pill, tab] = ['.glide-pill', '.pref-tabs [aria-selected=true]'].map(s => document.querySelector(s).getBoundingClientRect())
    return Math.abs(pill.x - tab.x) < 1 && Math.abs(pill.width - tab.width) < 1
  })
  await page.goto('/dashboard')
  // A slow page shows its skeleton in place of the content; Escape gives the page back.
  await page.route('**/dashboard/board', async route => { await new Promise(done => setTimeout(done, 1500)); await route.continue().catch(() => {}) })
  await page.evaluate(() => {
    setTimeout(() => document.querySelector('.vg-top nav a[href="/dashboard/board"]').click(), 0)
    setTimeout(() => window.stop(), 500)
  })
  await page.waitForTimeout(700)
  assert.equal(await page.locator('.sk-main').count(), 1)
  assert.equal(await page.locator('.sk-progress').count(), 1)
  assert(await page.locator('main').isHidden())
  await page.keyboard.press('Escape')
  assert(await page.locator('main').isVisible())
  assert.equal(await page.locator('.sk').count(), 0)
  await page.unroute('**/dashboard/board')
  await page.locator('.sk-progress').waitFor({state:'detached'})
  // Filtering replaces only the list, with skeleton cards while it waits.
  await page.goto('/dashboard/board')
  await page.evaluate(() => { document.querySelector('#flash')?.close(); window.samePage = true })
  await page.route('**/dashboard/board?*', async route => { await new Promise(done => setTimeout(done, 700)); await route.continue().catch(() => {}) })
  await page.locator('.vg-chips label').nth(1).click()
  await page.waitForSelector('.vg-feed .sk-list')
  assert.equal(await page.locator('.sk-main').count(), 0)
  assert(await page.locator('.vg-filters').isVisible())
  await page.waitForSelector('.vg-feed.is-new')
  assert(await page.evaluate(() => window.samePage && new URLSearchParams(location.search).get('category')))
  assert.equal(await page.locator('.sk').count(), 0)
  await page.unroute('**/dashboard/board?*')
  await page.goto('/dashboard')
  await page.locator('.credential-reminder').click()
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
  await page.setInputFiles('input[type=file][multiple]', [
    {name:'one.pdf', mimeType:'application/pdf', buffer:pdf.subarray(0,maxBytes)},
    {name:'two.pdf', mimeType:'application/pdf', buffer:Buffer.from('%PDF-1.4 sample')},
    {name:'three.pdf', mimeType:'application/pdf', buffer:Buffer.from('%PDF-1.4 extra')},
  ])
  await page.click('button[type=submit]')
  await page.getByText('Give each document a credential title.').waitFor()
  const titles = page.locator('input[name=credentialTitle]')
  for (const [index, title] of ['one.pdf', 'two.pdf', 'three.pdf'].entries()) await titles.nth(index).fill(title)
  await page.click('button[type=submit]')
  // Three uploads run one after another before the popup opens, and its button unlocks after 3 seconds.
  await page.getByRole('button', {name:'Continue', exact:true}).click({timeout:20000})
  const submittedList = page.locator('section[aria-labelledby=submitted-heading] li')
  assert.equal(await submittedList.count(), 3)
  await page.reload()
  assert.equal(await submittedList.count(), 3)
  const [viewer] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', {name:'View two.pdf'}).click()])
  await viewer.close()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', {name:'Replace two.pdf'}).click()
  await (await chooser).setFiles({name:'two-v2.pdf', mimeType:'application/pdf', buffer:Buffer.from('%PDF-1.4 replaced')})
  await page.getByText('“two.pdf” was replaced and sent back for review.').waitFor()
  await page.getByRole('button', {name:'Remove three.pdf'}).click()
  await page.getByRole('button', {name:'Remove credential'}).click()
  await page.getByText('“three.pdf” was removed.').waitFor()
  await page.reload()
  assert.equal(await submittedList.count(), 2)
  await page.goto('/dashboard/credentials')
  assert.equal(await page.locator('#credential-upload [name=kind]').count(), 0)
  assert.equal(await page.getAttribute('#credential-upload','data-limit'), '10')
  for (const name of ['one.pdf','two.pdf']) await page.getByText(name,{exact:false}).first().waitFor()
  await page.context().clearCookies()
  await page.goto('/login')
  await page.fill('#root input[name=email]', email)
  await page.fill('#root input[name=password]', 'TestPass.1234')
  await submitAndVerify('dashboard')
  assert.equal(await page.locator('.credential-reminder').count(), 0)
  // Logging out: cancelling changes nothing; confirming shows the goodbye, then the login page, signed out.
  await page.evaluate(() => { document.querySelector('#flash')?.close(); document.querySelector('form[action="/logout"]').requestSubmit() })
  await page.locator('dialog[open]').getByRole('button', {name:'Cancel'}).click()
  await page.locator('dialog[open]').waitFor({state:'detached'})
  assert.equal(await page.locator('.sk-bye').count(), 0)
  await page.evaluate(() => document.querySelector('form[action="/logout"]').requestSubmit())
  await page.locator('dialog[open]').getByRole('button', {name:'Log out'}).click()
  await page.getByText('Logging you out…').waitFor()
  await page.waitForURL('**/login')
  await page.goto('/dashboard')
  assert.equal(new URL(page.url()).pathname, '/login')
  console.log('Landing, catalog, profile preview, authentication, dashboard and uploads passed')
} finally {
  await browser?.close()
  server.kill()
  if (seeded) {
    const db = mongoose.connection.db
    await db.collection('offerings').deleteMany({ owner: String(seeded) })
    await db.collection('credentials').deleteMany({ owner: String(seeded) })
    await db.collection('users').deleteOne({ _id: seeded })
  }
  await mongoose.disconnect()
}

