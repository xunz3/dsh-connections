import { test, expect, type Page } from '@playwright/test'
import { en, zh } from '../../src/client/messages.js'
import { LATEST_SUPPORTED_REMOTE_VERSION } from '../../src/shared/validation.js'

const developmentId = 'connection-11111111-1111-4111-a111-111111111111'
const rowFor = (page: Page, name: string) => page.locator('.dc-list > li').filter({ has: page.getByText(name, { exact: true }) })
async function openWithPausedClock(page: Page, url: string) {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:00Z'))
  await page.goto(url)
}
async function addDialog(page: Page) {
  await page.getByRole('button', { name: en.add, exact: true }).click()
  return page.locator('dialog.dc-dialog')
}
async function manual(page: Page) {
  const dialog = await addDialog(page)
  await dialog.getByRole('button', { name: en.addManually, exact: true }).click()
  return dialog
}
async function menu(page: Page, name: string, action: string) {
  await page.getByRole('button', { name: en.actions + ': ' + name, exact: true }).click()
  await page.getByRole('menuitem', { name: action, exact: true }).click()
}
async function data(page: Page, key: string) { return JSON.parse(await page.locator('html').getAttribute('data-' + key) ?? '{}') }

test('selecting multiple discovered hosts saves distinct rows and immediately connects without waiting for SSH', async ({ page }) => {
  await openWithPausedClock(page, '/?populated&slow')
  const dialog = await addDialog(page)
  await expect(dialog.getByRole('checkbox', { name: 'Dev', exact: true })).toHaveCount(0)
  await dialog.getByRole('checkbox', { name: 'DH_H800', exact: true }).check()
  await dialog.getByRole('checkbox', { name: 'WSL_Ubuntu_R', exact: true }).check()
  await dialog.getByRole('button', { name: en.addSelected + ' (2)', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.dc-list > li')).toHaveCount(4)
  for (const host of ['DH_H800', 'WSL_Ubuntu_R']) {
    await expect(rowFor(page, host).getByRole('switch')).toBeChecked()
    await expect(rowFor(page, host).getByRole('status')).toHaveText(en.connecting)
  }
  expect(await data(page, 'connects')).toEqual({ DH_H800: 1, WSL_Ubuntu_R: 1 })
  expect(new Set((await data(page, 'records')).map((row: { id: string }) => row.id)).size).toBe(4)
  await page.clock.runFor(3000)
  await expect(rowFor(page, 'DH_H800').getByRole('status')).toHaveText(en.connected)
})

test('partially failed additions retain only failed choices and retry without duplicate saves', async ({ page }) => {
  await page.goto('/?save=partial')
  const dialog = await addDialog(page)
  await dialog.getByRole('checkbox', { name: 'Dev', exact: true }).check()
  await dialog.getByRole('checkbox', { name: 'DH_H800', exact: true }).check()
  await dialog.getByRole('button', { name: en.addSelected + ' (2)', exact: true }).click()
  await expect(dialog.getByRole('alert')).toHaveText('Unable to save DH_H800. Try again.')
  await expect(dialog.getByRole('checkbox', { name: 'Dev', exact: true })).toHaveCount(0)
  await expect(dialog.getByRole('checkbox', { name: 'DH_H800', exact: true })).toBeChecked()
  await dialog.getByRole('button', { name: en.addSelected + ' (1)', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.dc-list > li')).toHaveCount(2)
  expect(await data(page, 'saves')).toEqual({ Dev: 1, DH_H800: 2 })
})

test('a connection failure stays enabled and retries the existing row without saving again', async ({ page }) => {
  await page.goto('/?connect=fail')
  const dialog = await addDialog(page)
  await dialog.getByRole('checkbox', { name: 'Dev', exact: true }).check()
  await dialog.getByRole('button', { name: en.addSelected + ' (1)', exact: true }).click()
  const row = rowFor(page, 'Dev')
  await expect(row.getByRole('status')).toHaveText(en.error)
  await expect(row.getByRole('switch')).toBeChecked()
  await row.getByRole('button', { name: en.retry, exact: true }).click()
  await expect(row.getByRole('status')).toHaveText(en.connected)
  expect(await data(page, 'saves')).toEqual({ Dev: 1 })
  expect(await data(page, 'connects')).toEqual({ Dev: 2 })
})

test('SSH aliases matching Object properties remain selectable and keep failed additions retryable', async ({ page }) => {
  await page.goto('/?sshHosts=prototype&save=prototype')
  const dialog = await addDialog(page)
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await dialog.getByRole('checkbox', { name: '__proto__', exact: true }).check()
  await dialog.getByRole('checkbox', { name: 'constructor', exact: true }).check()
  await dialog.getByRole('button', { name: en.addSelected + ' (2)', exact: true }).click()
  await expect(dialog.getByRole('alert')).toHaveText('Unable to save __proto__. Try again.')
  await expect(dialog.getByRole('checkbox', { name: '__proto__', exact: true })).toBeChecked()
  await expect(dialog.getByRole('checkbox', { name: 'constructor', exact: true })).toHaveCount(0)
  await dialog.getByRole('button', { name: en.addSelected + ' (1)', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  const saves = await data(page, 'saves')
  expect(saves.__proto__).toBe(2)
  expect(saves.constructor).toBe(1)
  await expect(page.locator('.dc-list > li')).toHaveCount(2)
})

test('manual managed connections start immediately and updates default to the latest compatible release', async ({ page }) => {
  await page.goto('/')
  const dialog = await manual(page)
  await expect(dialog.getByRole('combobox', { name: /Remote Harness/ })).toHaveValue('managed')
  await expect(dialog.getByLabel(en.launchUrl)).toHaveCount(0)
  await expect(dialog.getByLabel(en.autoConnect)).toHaveCount(0)
  await dialog.getByRole('textbox', { name: en.target, exact: true }).fill('devbox')
  await expect(dialog.getByLabel(en.name, { exact: true })).toHaveValue('devbox')
  await dialog.getByLabel(en.name, { exact: true }).fill('Background server')
  await dialog.getByRole('button', { name: en.addAndConnect, exact: true }).click()
  const row = rowFor(page, 'Background server')
  await expect(row.getByRole('status')).toHaveText(en.connected)
  await menu(page, 'Background server', en.updateRemote)
  const update = page.getByRole('dialog', { name: en.updateRemote })
  await expect(update.getByRole('combobox')).toHaveCount(0)
  await expect(update).toContainText('Harness ' + LATEST_SUPPORTED_REMOTE_VERSION)
  await expect(update).toContainText(en.updateHint)
  await update.getByRole('button', { name: en.cancel, exact: true }).click()
  await expect(page.locator('html')).not.toHaveAttribute('data-update-input')
  await menu(page, 'Background server', en.updateRemote)
  await page.getByRole('dialog').getByRole('button', { name: en.updateNow, exact: true }).click()
  await expect(row).toContainText('Harness ' + LATEST_SUPPORTED_REMOTE_VERSION)
  expect(Object.keys(await data(page, 'update-input'))).toEqual(['id'])
  await expect(row.getByRole('status')).toHaveText(en.connected)
})

test('existing services keep their launch credential private through edit and removal', async ({ page }) => {
  await page.goto('/')
  const dialog = await manual(page)
  await dialog.getByLabel(en.target, { exact: true }).fill('Dev')
  await dialog.getByLabel(en.name, { exact: true }).fill('Development')
  await dialog.getByRole('combobox', { name: /Remote Harness/ }).selectOption('existing')
  const credential = dialog.getByLabel(en.launchUrl)
  await expect(credential).toHaveAttribute('type', 'password')
  await credential.fill('http://127.0.0.1:3000/?token=browser-test-token-not-a-real-credential')
  await dialog.getByRole('button', { name: en.addAndConnect, exact: true }).click()
  await expect(rowFor(page, 'Development').getByRole('status')).toHaveText(en.connected)
  await menu(page, 'Development', en.edit)
  await expect(page.getByLabel(en.launchUrl)).toHaveValue('')
  await page.getByLabel(en.name, { exact: true }).fill('Build server')
  await page.getByRole('button', { name: en.save, exact: true }).click()
  await expect(rowFor(page, 'Build server').getByRole('status')).toHaveText(en.connected)
  await menu(page, 'Build server', en.remove)
  await expect(page.getByRole('dialog')).toContainText(en.removeHint)
  await page.getByRole('dialog').getByRole('button', { name: en.remove, exact: true }).click()
  await expect(page.getByText(en.empty, { exact: true })).toBeVisible()
})

test('editing metadata preserves a disable made while the editor is open', async ({ page }) => {
  await page.goto('/?populated')
  await menu(page, 'Development', en.edit)
  await page.evaluate(() => window.dispatchEvent(new Event('external-disable')))
  await page.getByLabel(en.name, { exact: true }).fill('Renamed')
  await page.getByRole('button', { name: en.save, exact: true }).click()
  await expect(rowFor(page, 'Renamed').getByRole('switch')).not.toBeChecked()
  expect((await data(page, 'records'))[1]?.autoConnect).toBe(false)
})

test('turning off a connecting row persists and ignores its late rejection', async ({ page }) => {
  await openWithPausedClock(page, '/?populated&slow')
  const row = rowFor(page, 'Research workstation'), toggle = row.getByRole('switch')
  await toggle.click()
  await expect(toggle).toBeChecked()
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await expect(row.getByRole('status')).toHaveText(en.disconnected)
  expect((await data(page, 'records')).find((item: { name: string }) => item.name === 'Research workstation').autoConnect).toBe(false)
  await page.clock.runFor(3000)
  await expect(page.locator('html')).toHaveAttribute('data-connect-settled', 'true')
  await expect(toggle).not.toBeChecked()
  await expect(row.getByRole('status')).toHaveText(en.disconnected)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('remote browsers keep the local transport boundary and disable opening or enabling', async ({ page }) => {
  await page.goto('/?populated&remote')
  await expect(page.getByText(en.browserNote, { exact: true })).toBeVisible()
  await expect(rowFor(page, 'Research workstation').getByRole('switch')).toBeDisabled()
  await expect(page.getByRole('button', { name: en.add, exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: en.open + ': Development', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: en.actions + ': Development', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: en.managePlugins, exact: true })).toBeDisabled()
})

async function routeDesktopOrigin(page: Page) {
  await page.route('https://desktop.test/**', async route => {
    const target = new URL(route.request().url())
    await route.fulfill({ response: await page.request.get(target.pathname + target.search) })
  })
}

test('the settings default gate accepts the native desktop bridge and adds a connection', async ({ page }) => {
  await routeDesktopOrigin(page)
  await page.addInitScript(() => Object.assign(globalThis, { dshDesktop: { protocolVersion: 1, browser: {
    async acquire() { throw new Error('Settings must not allocate a workspace guest') },
    async release() {}, onOpenRequested() { return () => {} },
  } } }))
  await page.goto('https://desktop.test/')
  await expect(page.getByText(en.browserNote, { exact: true })).toHaveCount(0)
  const dialog = await addDialog(page)
  await dialog.getByRole('checkbox', { name: 'Dev', exact: true }).check()
  await dialog.getByRole('button', { name: en.addSelected + ' (1)', exact: true }).click()
  const row = rowFor(page, 'Dev')
  await expect(row.getByRole('status')).toHaveText(en.connected)
  await expect(row.getByRole('switch')).toBeChecked()
  await expect(row.getByRole('button', { name: en.open + ': Dev', exact: true })).toBeEnabled()
})

for (const carrier of ['absent', 'incomplete', 'unsupported'] as const) {
  test(`the settings default gate keeps HTTPS disabled with an ${carrier} desktop bridge`, async ({ page }) => {
    await routeDesktopOrigin(page)
    await page.addInitScript(kind => {
      if (kind === 'incomplete') Object.assign(globalThis, { dshDesktop: { protocolVersion: 1, browser: {} } })
      if (kind === 'unsupported') Object.assign(globalThis, { dshDesktop: { protocolVersion: 2, browser: {
        async acquire() {}, async release() {}, onOpenRequested() { return () => {} },
      } } })
    }, carrier)
    await page.goto('https://desktop.test/?populated')
    await expect(page.getByText(en.browserNote, { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: en.add, exact: true })).toBeDisabled()
    await expect(rowFor(page, 'Research workstation').getByRole('switch')).toBeDisabled()
    await expect(page.getByRole('button', { name: en.open + ': Development', exact: true })).toBeDisabled()
  })
}

test('connected row actions route separately to workspaces, the folder picker and native plugin management', async ({ page }) => {
  await page.goto('/?populated')
  await page.getByRole('button', { name: en.addWorkspace + ': Development', exact: true }).click()
  await expect(page.locator('body')).toHaveAttribute('data-workspace-added', developmentId)
  await expect(page.locator('body')).not.toHaveAttribute('data-workspace-opened')
  await page.getByRole('button', { name: en.open + ': Development', exact: true }).click()
  await expect(page.locator('body')).toHaveAttribute('data-workspace-opened', developmentId)
  await menu(page, 'Development', en.managePlugins)
  await expect(page.locator('body')).toHaveAttribute('data-plugins-opened', developmentId)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.getByRole('button', { name: en.actions + ': Research workstation', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: en.managePlugins, exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: en.actions + ': Research workstation', exact: true })).toBeFocused()
})

test('the native add dialog contains focus and Escape returns to its trigger', async ({ page }) => {
  await page.goto('/?populated&parentEscape')
  const dialog = await addDialog(page)
  await expect(dialog).toBeVisible()
  await expect.poll(() => dialog.evaluate(element => element.contains(document.activeElement))).toBe(true)
  for (let count = 0; count < 10; count++) {
    await page.keyboard.press('Tab')
    // The browser may focus its chrome between tab cycles (activeElement=body),
    // but the native modal must never move focus to background page controls.
    expect(await dialog.evaluate(element => document.activeElement === document.body || element.contains(document.activeElement))).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: en.add, exact: true })).toBeFocused()
  await expect(page.locator('html')).toHaveAttribute('data-parent-escapes', '0')
  await page.keyboard.press('Escape')
  await expect(page.locator('html')).toHaveAttribute('data-parent-escapes', '1')
})

test('an in-flight save cannot be dismissed or double submitted', async ({ page }) => {
  await openWithPausedClock(page, '/?save=slow&parentEscape')
  const dialog = await addDialog(page)
  await dialog.getByRole('checkbox', { name: 'Dev', exact: true }).check()
  await dialog.getByRole('button', { name: en.addSelected + ' (1)', exact: true }).click()
  await expect(dialog.getByRole('button', { name: en.close, exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-parent-escapes', '0')
  await page.clock.runFor(1000)
  await expect(dialog).toHaveCount(0)
  expect(await data(page, 'saves')).toEqual({ Dev: 1 })
})

test('SSH discovery supports search, no matches and only unadded choices', async ({ page }) => {
  await page.goto('/?populated&sshHosts=many')
  const dialog = await addDialog(page), search = dialog.getByRole('searchbox', { name: en.searchHosts })
  await search.fill('gpu')
  await expect(dialog.getByRole('checkbox')).toHaveCount(1)
  await expect(dialog.getByRole('checkbox', { name: 'GPU', exact: true })).toBeVisible()
  await search.fill('missing')
  await expect(dialog).toContainText(en.noHostsMatch)
  await expect(dialog.getByRole('button', { name: en.addSelected, exact: true })).toBeDisabled()
  await search.fill('')
  await expect(dialog.getByRole('checkbox', { name: 'Dev', exact: true })).toHaveCount(0)
})

test('an empty SSH configuration keeps a manual route with automatic naming', async ({ page }) => {
  await page.goto('/?sshHosts=empty')
  const dialog = await addDialog(page)
  await expect(dialog).toContainText(en.hostsEmpty)
  await dialog.getByRole('button', { name: en.addManually, exact: true }).click()
  await dialog.getByLabel(en.target, { exact: true }).fill('user@build.example')
  await expect(dialog.getByLabel(en.name, { exact: true })).toHaveValue('user@build.example')
  await dialog.getByLabel(en.name, { exact: true }).fill('Build server')
  await dialog.getByLabel(en.target, { exact: true }).fill('user@other.example')
  await expect(dialog.getByLabel(en.name, { exact: true })).toHaveValue('Build server')
  await dialog.getByRole('button', { name: en.addAndConnect, exact: true }).click()
  await expect(rowFor(page, 'Build server').getByRole('status')).toHaveText(en.connected)
})

test('a refresh that shrinks discovered hosts keeps an active search editable', async ({ page }) => {
  await page.goto('/?sshHosts=shrinking')
  const dialog = await addDialog(page), search = dialog.getByRole('searchbox', { name: en.searchHosts })
  await search.fill('gpu')
  await expect(dialog.getByRole('checkbox', { name: 'GPU', exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: en.refreshHosts, exact: true }).click()
  await expect(dialog).toContainText(en.noHostsMatch)
  await expect(search).toHaveValue('gpu')
  await search.fill('')
  await expect(dialog.getByRole('checkbox', { name: 'WSL_Ubuntu_R', exact: true })).toBeVisible()
})

test('SSH discovery errors recover on refresh and preserve selected hosts', async ({ page }) => {
  await openWithPausedClock(page, '/?sshHosts=refresherror')
  const dialog = await addDialog(page)
  await dialog.getByRole('checkbox', { name: 'DH_H800', exact: true }).check()
  const refresh = dialog.getByRole('button', { name: en.refreshHosts, exact: true })
  await refresh.click()
  await expect(dialog.getByRole('alert')).toContainText(en.hostsFailed)
  await refresh.click()
  await expect(refresh).toBeDisabled()
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(dialog.getByRole('alert')).toContainText(en.hostsFailed)
  await page.clock.runFor(800)
  await expect(dialog.getByRole('checkbox', { name: 'DH_H800', exact: true })).toBeChecked()
  await expect(dialog).not.toContainText(en.hostsFailed)
})

test('slow discovery leaves manual draft and keyboard focus intact', async ({ page }) => {
  await openWithPausedClock(page, '/?sshHosts=slow')
  const dialog = await manual(page), target = dialog.getByLabel(en.target, { exact: true })
  await target.fill('manual-server')
  await page.clock.runFor(800)
  await expect(page.locator('html')).toHaveAttribute('data-ssh-hosts-settled', '1')
  await expect(target).toHaveValue('manual-server')
  await expect(target).toBeFocused()
  await expect(dialog.getByRole('checkbox')).toHaveCount(0)
})

test('refresh drops vanished selections while editing retains a host absent from SSH config', async ({ page }) => {
  await page.goto('/?populated&sshHosts=changing')
  const dialog = await addDialog(page)
  await dialog.getByRole('checkbox', { name: 'DH_H800', exact: true }).check()
  await dialog.getByRole('button', { name: en.refreshHosts, exact: true }).click()
  await expect(dialog.getByRole('checkbox', { name: 'DH_H800', exact: true })).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: en.addSelected, exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')
  await menu(page, 'Research workstation', en.edit)
  await expect(page.getByLabel(en.target, { exact: true })).toHaveValue('ICT_IGL16')
  await page.getByRole('button', { name: en.save, exact: true }).click()
  await expect(rowFor(page, 'Research workstation').getByRole('switch')).not.toBeChecked()
})

test('Chinese list and both dialog steps fit 390px light and dark screens', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?zh&populated')
  await page.getByRole('button', { name: zh.add, exact: true }).click()
  const dialog = page.getByRole('dialog')
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
  }
  await dialog.getByRole('button', { name: zh.addManually, exact: true }).click()
  await expect(dialog.getByLabel(zh.target, { exact: true })).toBeFocused()
  expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: zh.add, exact: true })).toBeFocused()
})

async function visibility(page: Page, state: 'hidden' | 'visible') {
  await page.evaluate(value => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value })
    document.dispatchEvent(new Event('visibilitychange'))
  }, state)
}

test('connection polling pauses while hidden and resumes immediately without overlapping reads', async ({ page }) => {
  await openWithPausedClock(page, '/?populated&poll=slow')
  const before = Number(await page.locator('html').getAttribute('data-list-requests'))
  await visibility(page, 'hidden')
  await page.clock.runFor(10_000)
  await expect(page.locator('html')).toHaveAttribute('data-list-requests', String(before))
  await visibility(page, 'visible')
  await expect(page.locator('html')).toHaveAttribute('data-list-requests', String(before + 1))
  await visibility(page, 'hidden'); await visibility(page, 'visible')
  await expect(page.locator('html')).toHaveAttribute('data-active-lists', '1')
  await expect(page.locator('html')).toHaveAttribute('data-list-requests', String(before + 1))
  await page.clock.runFor(800)
  await expect(page.locator('html')).toHaveAttribute('data-list-requests', String(before + 2))
  await expect(page.locator('html')).toHaveAttribute('data-active-lists', '1')
})

test('a stale list cannot undo connecting after a mutation and a fresh list settles it', async ({ page }) => {
  await openWithPausedClock(page, '/?populated&poll=slow&slow')
  await page.clock.runFor(2500)
  await expect(page.locator('html')).toHaveAttribute('data-active-lists', '1')
  const row = rowFor(page, 'Research workstation')
  await row.getByRole('switch').click()
  await expect(row.getByRole('status')).toHaveText(en.connecting)
  await page.clock.runFor(800)
  await expect(row.getByRole('status')).toHaveText(en.connecting)
  await page.clock.runFor(3000)
  await expect(row.getByRole('status')).toHaveText(en.connected)
})

test('native retry keeps the read failure visible until the connection list is ready', async ({ page }) => {
  await openWithPausedClock(page, '/?populated&poll=retry')
  const retry = page.getByRole('button', { name: en.retry, exact: true })
  await expect(page.getByText(en.loading, { exact: true })).toHaveCount(0)
  await retry.click()
  await expect(page.getByRole('alert')).toContainText(en.failed)
  await expect(retry).toBeDisabled()
  await expect(retry).toHaveAttribute('aria-busy', 'true')
  await page.clock.runFor(800)
  await expect(page.getByText('Development', { exact: true })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(retry).toHaveCount(0)
  await expect(page.locator('html')).toHaveAttribute('data-list-requests', '2')
})

test('failed polling retains connections and clears its error when reading recovers', async ({ page }) => {
  await openWithPausedClock(page, '/?populated&poll=error')
  await expect(page.getByText('Development', { exact: true })).toBeVisible()
  await page.clock.runFor(2500)
  await expect(page.getByRole('alert')).toContainText(en.failed)
  await expect(page.getByText('Development', { exact: true })).toBeVisible()
  await page.clock.runFor(2500)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('long connections show host preparation from polling and can be turned off', async ({ page }) => {
  await openWithPausedClock(page, '/?populated&slow&stages')
  const row = rowFor(page, 'Research workstation')
  await row.getByRole('switch').click()
  await page.clock.runFor(2500)
  await expect(row.getByRole('status')).toHaveText(en.preparingHost)
  await row.getByRole('switch').click()
  await expect(row.getByRole('status')).toHaveText(en.disconnected)
})
