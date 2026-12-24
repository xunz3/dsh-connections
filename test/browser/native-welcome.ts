import type { FrameLocator, Locator, Page } from '@playwright/test'

const guarded = new WeakSet<Page>()

async function appears(action: Locator, timeout: number) {
  return action.waitFor({ state: 'visible', timeout }).then(() => true, () => false)
}

export async function dismissWelcome(surface: Page | FrameLocator): Promise<void> {
  // First boot can finish well after DOMContentLoaded. Wait for either the
  // preview dialog or the actual shell before probing optional onboarding.
  await surface.locator('[role="dialog"], [role="tree"], .dc-embedded-layout, .dcw').first().waitFor({ state: 'visible', timeout: 30_000 })
  if ('addLocatorHandler' in surface && guarded.has(surface)) return
  const preview = surface.getByRole('dialog', { name: /^(Preview Notice|预览版说明)$/ }).getByRole('button', { name: /^(Continue|继续)$/ })
  const welcome = surface.getByRole('dialog', { name: /^(Get started|开始使用)$/ }).getByRole('button', { name: /^(Close|关闭)$/ })
  const apiSetup = surface.getByRole('dialog', { name: /^(Add an API key to get started|添加一个 API Key 开始使用)$/ }).getByRole('button', { name: /^(Configure later|稍后配置)$/ })
  // Resolve first use before opening a menu. Clicking a late dialog would
  // otherwise dismiss the menu and leave the next action without its target.
  const account = welcome.or(apiSetup).first()
  if (await appears(preview.or(account).first(), 6_000)) {
    if (await preview.isVisible()) {
      await preview.click()
      await appears(account, 6_000)
    }
    if (await account.isVisible()) await account.click()
  }
  if ('addLocatorHandler' in surface) {
    // On a cold profile Account can appear well after the sidebar. Handle only
    // onboarding actions, including after reload. Leave tested dialogs alone.
    for (const action of [preview, welcome, apiSetup]) await surface.addLocatorHandler(action, button => button.click())
    guarded.add(surface)
  }
}
