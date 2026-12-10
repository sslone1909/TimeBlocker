// Scene: "I asked AI to plan my client's launch". Records a phone-size video to
// recordings/ai-demo.webm. Run scripts/demo-account.mjs first to reset the data.
//   node scripts/record/ai-demo.mjs
import { renameSync, readdirSync, rmSync } from 'node:fs'
import { launch, signIn, recordingContext, BASE, OUT_DIR, TAP_SCRIPT, pause, tap, typeSlowly } from './common.mjs'

const NAME = 'ai-demo'
const PROMPT = "Build me a launch plan for Acme's new website"

// Smoothly scroll the calendar so the working day is in view
async function scrollCalendarTo(page, label) {
  await page.evaluate((text) => {
    const marker = [...document.querySelectorAll('div,span')].find((el) => el.textContent?.trim() === text)
    let box = marker?.parentElement
    while (box && !(box.scrollHeight > box.clientHeight && getComputedStyle(box).overflowY !== 'visible')) box = box.parentElement
    if (box && marker) box.scrollTo({ top: marker.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 12, behavior: 'smooth' })
  }, label)
}

const browser = await launch()
try {
  await signIn(browser)
  const context = await recordingContext(browser, NAME)
  await context.addInitScript(TAP_SCRIPT)
  const page = await context.newPage()

  // 1. Today's calendar (wait until the plan has loaded, so the assistant opens)
  const planLoaded = page.waitForResponse((r) => r.url().includes('/api/billing'), { timeout: 60000 })
  await page.goto(`${BASE}/app`)
  await planLoaded
  await page.getByText('Send Acme logo concepts').first().waitFor({ timeout: 30000 })
  await scrollCalendarTo(page, '7 AM')
  await pause(page, 2200)

  // 2. Open the assistant from the menu
  await tap(page, page.getByRole('button', { name: 'Menu' }), 900)
  await tap(page, page.getByRole('button', { name: /Assistant/ }), 1200)

  // 3. Ask for a plan
  await tap(page, page.getByRole('textbox', { name: 'Message the assistant' }), 400)
  await typeSlowly(page, PROMPT)
  await pause(page, 600)
  await tap(page, page.getByRole('button', { name: 'Send', exact: true }), 0)

  // 4. Wait for the plan (Opus writes it: ~25s; speed this part up when editing)
  const card = page.locator('text=/(Created project|Added \\d+ tasks to)/').first()
  await card.waitFor({ timeout: 120000 })
  await pause(page, 2500)

  // 5. Show every task, scroll through them
  const showAll = page.getByRole('button', { name: /Show all \d+ tasks/ })
  if (await showAll.isVisible().catch(() => false)) await tap(page, showAll, 800)
  const panelScroller = page.locator('aside .overflow-y-auto')
  for (let i = 0; i < 4; i++) {
    await panelScroller.evaluate((el) => el.scrollBy({ top: 220, behavior: 'smooth' }))
    await pause(page, 900)
  }
  await pause(page, 1500)

  // 6. Close, then see it in the Gantt chart for Acme Coffee
  await tap(page, page.getByRole('button', { name: 'Close assistant' }), 800)
  await tap(page, page.getByRole('button', { name: 'Menu' }), 900)
  await tap(page, page.getByRole('button', { name: 'Acme Coffee' }), 1500)
  await tap(page, page.getByRole('tab', { name: 'Gantt' }), 1500)

  // 7. Glide the chart sideways: the brand refresh, then the new website plan after it
  const glide = (px) => page.evaluate((px) => {
    const box = [...document.querySelectorAll('.overflow-x-auto')].find((el) => el.scrollWidth > el.clientWidth)
    box?.scrollBy({ left: px, behavior: 'smooth' })
  }, px)
  for (let i = 0; i < 6; i++) {
    await glide(110)
    await pause(page, 700)
  }
  await pause(page, 2500)

  const video = page.video()
  await context.close() // the video is written when the context closes
  const source = await video.path()
  renameSync(source, `${OUT_DIR}/${NAME}.webm`)
  rmSync(`${OUT_DIR}/${NAME}`, { recursive: true, force: true })
  console.log(`Saved ${OUT_DIR}/${NAME}.webm`)
} finally {
  await browser.close()
}
// Tidy the check folder from earlier runs
for (const entry of readdirSync(OUT_DIR)) if (entry === 'check') rmSync(`${OUT_DIR}/check`, { recursive: true, force: true })
