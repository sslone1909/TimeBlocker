// Signs in as the demo user and screenshots the app at phone size.
//   node scripts/record/check-signin.mjs
import { launch, signIn, recordingContext, BASE, OUT_DIR, pause } from './common.mjs'

const browser = await launch()
try {
  await signIn(browser)
  const context = await recordingContext(browser, 'check')
  const page = await context.newPage()
  await page.goto(`${BASE}/app`)
  await page.getByText('Send Acme logo concepts').first().waitFor({ timeout: 20000 })
  await pause(page, 1000)
  await page.screenshot({ path: `${OUT_DIR}/check-app.png` })
  console.log('Signed in; screenshot saved')
  await context.close()
} finally {
  await browser.close()
}
