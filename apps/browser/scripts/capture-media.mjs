import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { _electron as electron } from '@playwright/test'

const appRoot = join(import.meta.dirname, '..')
const repoRoot = join(appRoot, '..', '..')
const mediaDir = join(repoRoot, 'docs', 'media')
const userData = join(appRoot, 'test-results', 'media-profile')

rmSync(userData, { recursive: true, force: true })
mkdirSync(mediaDir, { recursive: true })

const app = await electron.launch({
  args: ['.'],
  cwd: appRoot,
  env: {
    ...process.env,
    ORBIT_E2E: '1',
    ORBIT_USER_DATA: userData,
    ORBIT_DISABLE_GPU: '1',
  },
})

try {
  const page = await app.firstWindow()
  await page.waitForSelector('.rail')
  await page.waitForSelector('.omnibox__input')

  await page.evaluate(async () => {
    await window.orbit.settings.update({ language: 'en', theme: 'eclipse' })
    const bookmarks = [
      ['https://developer.mozilla.org/en-US/', 'MDN Web Docs'],
      ['https://www.rust-lang.org/', 'The Rust Programming Language'],
      ['https://m3.material.io/', 'Material Design 3'],
      ['https://github.com/bouhlel-dev/orbit-browser', 'Orbit on GitHub'],
    ]
    for (const [url, title] of bookmarks) await window.orbit.bookmarks.toggle(url, title)
    await window.orbit.orbits.create('Study', 'tide')
  })

  const shot = async (name) => {
    await page.waitForTimeout(650)
    const theme = await page.evaluate(() => document.documentElement.dataset.theme)
    if (theme !== 'eclipse') throw new Error(`${name} captured in ${theme} mode, expected eclipse`)
    await page.screenshot({ path: join(mediaDir, name), animations: 'disabled' })
    console.log(`captured ${name} (${theme})`)
  }

  await page.evaluate(() => window.orbit.omnibox.open('orbit://home'))
  await page.waitForSelector('.home__greeting')
  await shot('01-home.png')

  await page.evaluate(() => window.orbit.omnibox.open('orbit://settings'))
  await page.waitForSelector('.settings__title')
  await shot('02-settings.png')

  await page.keyboard.press('Control+Space')
  await page.waitForSelector('.jump__input')
  await page.locator('.jump__input').fill('mdn')
  await page.waitForTimeout(400)
  await shot('03-jump.png')
  await page.keyboard.press('Escape')

  await page.evaluate(() => window.orbit.omnibox.open('orbit://search?q=mdn'))
  await page.waitForSelector('.search-result__title')
  await shot('04-search.png')

  await page.evaluate(() => window.orbit.omnibox.open('orbit://home'))
  await page.getByRole('button', { name: 'Shield', exact: true }).click()
  await page.waitForSelector('.shield-popover')
  await shot('05-shield.png')
  await page.keyboard.press('Escape')

  await page.evaluate(async () => {
    await window.orbit.orbits.activate('work')
    await window.orbit.omnibox.open('orbit://home')
  })
  await page.waitForSelector('.home__greeting')
  await shot('06-orbits.png')
} finally {
  await app.close()
}
