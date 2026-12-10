// Scene: "Signal vs Noise": everything on your list is noise until you pick the
// three things that matter today. Records recordings/signal-noise.webm.
// Reset the data first, with no Signal tasks:
//   node --env-file=.env.local scripts/demo-account.mjs --no-signal
//   node scripts/record/signal-noise.mjs
import { renameSync, rmSync } from 'node:fs'
import { launch, signIn, recordingContext, BASE, OUT_DIR, TAP_SCRIPT, pause, tap, typeSlowly } from './common.mjs'

const NAME = 'signal-noise'
// What to search for, and the task to promote from the results
const PICKS = [
  ['Bloom', 'Proposal for Bloom Florals'],
  ['logo', 'Send Acme logo concepts'],
  ['hero', 'Review Northwind hero copy'],
]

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

  // 1. Today's calendar: a busy day
  const planLoaded = page.waitForResponse((r) => r.url().includes('/api/billing'), { timeout: 60000 })
  await page.goto(`${BASE}/app`)
  await planLoaded
  await page.getByText('Send Acme logo concepts').first().waitFor({ timeout: 30000 })
  await scrollCalendarTo(page, '7 AM')
  await pause(page, 2200)

  // 2. Open the Signal panel: Signal is empty, Noise is everything
  await tap(page, page.getByTitle('Expand panel'), 1200)
  const scroller = page.locator('.w-80 .overflow-y-auto')
  await pause(page, 1500)
  for (let i = 0; i < 3; i++) {
    await scroller.evaluate((el) => el.scrollBy({ top: 260, behavior: 'smooth' }))
    await pause(page, 800)
  }
  await pause(page, 600)
  await scroller.evaluate((el) => el.scrollTo({ top: 0, behavior: 'smooth' }))
  await pause(page, 1500)

  // 3. Search the noise and promote the three things that matter today
  await tap(page, page.getByRole('button', { name: 'Search tasks' }), 600)
  const search = page.getByRole('searchbox', { name: 'Search tasks' })
  for (const [query, title] of PICKS) {
    await search.fill('')
    await typeSlowly(page, query, 90)
    await pause(page, 900)
    const row = page.locator('.w-80 div.group', { hasText: title }).first()
    await tap(page, row.getByTitle('Mark as Signal'), 1400)
  }

  // 4. Signal is full: a fourth pick is refused
  await search.fill('')
  await typeSlowly(page, 'Case study', 90)
  await pause(page, 2500)

  // 5. Close the search: three Signal tasks, everything else waits
  await tap(page, page.getByRole('button', { name: 'Close search' }), 2500)

  // 6. Back to the calendar
  await tap(page, page.getByTitle('Collapse panel'), 2500)

  const video = page.video()
  await context.close() // the video is written when the context closes
  const source = await video.path()
  renameSync(source, `${OUT_DIR}/${NAME}.webm`)
  rmSync(`${OUT_DIR}/${NAME}`, { recursive: true, force: true })
  console.log(`Saved ${OUT_DIR}/${NAME}.webm`)
} finally {
  await browser.close()
}
