// Shared helpers for recording demo videos of the app with a scripted browser.
// Uses the installed Google Chrome (playwright-core), the local dev server, and the
// demo account from scripts/demo-account.mjs.
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'

export const BASE = process.env.DEMO_BASE_URL || 'http://localhost:5174'
export const OUT_DIR = 'recordings'
const AUTH_FILE = `${OUT_DIR}/.auth.json`
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'

// iPhone 15-ish screen; recorded at 2.5x for a crisp 1075x2330 vertical video
export const PHONE = { width: 430, height: 932 }
export const SCALE = 2.5

function demoCreds() {
  const text = readFileSync('.env.demo.local', 'utf8')
  const get = (k) => new RegExp(`^${k}=(.+)$`, 'm').exec(text)?.[1].trim()
  return { email: get('DEMO_EMAIL'), password: get('DEMO_PASSWORD') }
}

export async function launch() {
  mkdirSync(OUT_DIR, { recursive: true })
  // Without forcing the scale here, Chrome hands the recorder 1x frames, which land
  // in the top-left corner of the 2.5x video.
  return chromium.launch({ executablePath: CHROME, headless: true, args: [`--force-device-scale-factor=${SCALE}`] })
}

// Sign in once (not recorded) and keep the session for the recorded run.
export async function signIn(browser) {
  const { email, password } = demoCreds()
  const context = await browser.newContext({ viewport: PHONE })
  const page = await context.newPage()
  await page.goto(`${BASE}/login`)
  await page.locator('input[name="identifier"]').fill(email)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  // A new device may be asked for an email code; test emails accept 424242
  const code = page.locator('input[autocomplete="one-time-code"], input[name="code"]').first()
  let askedForCode = false
  for (let i = 0; i < 40 && !page.url().includes('/app'); i++) {
    if (!askedForCode && (await code.isVisible().catch(() => false))) {
      askedForCode = true
      await code.click()
      await page.keyboard.type('424242')
    }
    await page.waitForTimeout(500)
  }
  if (!page.url().includes('/app')) {
    await page.screenshot({ path: `${OUT_DIR}/signin-failed.png` })
    throw new Error(`Sign-in did not reach /app (at ${page.url()}); see ${OUT_DIR}/signin-failed.png`)
  }
  await context.storageState({ path: AUTH_FILE })
  await context.close()
}

export async function recordingContext(browser, name) {
  if (!existsSync(AUTH_FILE)) throw new Error('Sign in first')
  return browser.newContext({
    viewport: PHONE,
    deviceScaleFactor: SCALE,
    isMobile: true,
    hasTouch: false,
    storageState: AUTH_FILE,
    recordVideo: { dir: `${OUT_DIR}/${name}`, size: { width: PHONE.width * SCALE, height: PHONE.height * SCALE } },
  })
}

// Recorded browsers have no cursor, so show a soft ripple wherever a click lands.
export const TAP_SCRIPT = `
  addEventListener('pointerdown', (e) => {
    const dot = document.createElement('div');
    dot.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(147,51,234,.35);border:2px solid rgba(147,51,234,.8);transition:transform .45s ease-out,opacity .45s ease-out;left:' + e.clientX + 'px;top:' + e.clientY + 'px';
    document.body.appendChild(dot);
    requestAnimationFrame(() => { dot.style.transform = 'scale(1.8)'; dot.style.opacity = '0'; });
    setTimeout(() => dot.remove(), 500);
  }, true);
`

export const pause = (page, ms) => page.waitForTimeout(ms)

// Click like a person: move there, a beat, click (so the ripple is visible)
export async function tap(page, locator, after = 600) {
  await locator.scrollIntoViewIfNeeded()
  const box = await locator.boundingBox()
  if (!box) throw new Error('Nothing to tap')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 })
  await pause(page, 250)
  await page.mouse.down()
  await page.mouse.up()
  await pause(page, after)
}

export async function typeSlowly(page, text, delay = 55) {
  await page.keyboard.type(text, { delay })
}
