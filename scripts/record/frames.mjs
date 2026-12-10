// Saves still frames from a recorded video, for checking it without an editor.
//   node scripts/record/frames.mjs recordings/ai-demo.webm 5 20 60
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve, basename } from 'node:path'
const video = process.argv[2]
writeFileSync('recordings/_view.html', `<body style="margin:0;background:#000"><video id="v" src="${basename(video)}" style="width:430px;height:932px" muted preload="auto"></video></body>`)
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--allow-file-access-from-files'] })
const page = await browser.newPage({ viewport: { width: 430, height: 932 } })
await page.goto(pathToFileURL(resolve('recordings/_view.html')).href)
await page.waitForFunction(() => document.getElementById('v').readyState >= 1, null, { timeout: 15000 })
for (const t of process.argv.slice(3).map(Number)) {
  const ok = await page.evaluate((t) => new Promise((done) => {
    const v = document.getElementById('v'); const timer = setTimeout(() => done(false), 5000)
    v.onseeked = () => { clearTimeout(timer); done(true) }; v.currentTime = t
  }), t)
  await page.screenshot({ path: `recordings/frame-${String(t).padStart(3, '0')}.png` })
  console.log('frame', t, ok ? 'ok' : 'seek timeout')
}
await browser.close()
