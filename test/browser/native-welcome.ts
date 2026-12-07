import type { FrameLocator, Page } from '@playwright/test'

export async function dismissWelcome(surface: Page | FrameLocator): Promise<void> {
  const preview = surface.getByRole('button', { name: /^(Continue|继续)$/ })
  if (await preview.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) await preview.click()
  const welcome = surface.getByRole('dialog', { name: /^(Get started|开始使用)$/ })
  if (await welcome.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) await welcome.getByRole('button', { name: /^(Close|关闭)$/ }).click()
  const apiSetup = surface.getByRole('dialog', { name: /^(Add an API key to get started|添加一个 API Key 开始使用)$/ })
  if (await apiSetup.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) await apiSetup.getByRole('button', { name: /^(Configure later|稍后配置)$/ }).click()
}
