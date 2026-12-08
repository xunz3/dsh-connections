import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { transformSync } from 'esbuild'
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { runInNewContext } from 'node:vm'

const require = createRequire(import.meta.url)
const { assertNativeSettingsSlots, nativeSettingsPackages, workspacePrimitives } = await import(new URL('../scripts/native-contracts.mjs', import.meta.url).href) as {
  assertNativeSettingsSlots(sources: Record<string, string>): void
  nativeSettingsPackages: string[]
  workspacePrimitives(source: string): string
}
const sources = Object.fromEntries(nativeSettingsPackages.map(name => [name, readFileSync(require.resolve(`${name}/client`), 'utf8')]))

test('native Settings contract checks reject missing or renamed upstream rows', () => {
  assertNativeSettingsSlots(sources)
  for (const name of nativeSettingsPackages) {
    const { [name]: _missing, ...missing } = sources
    assert.throws(() => assertNativeSettingsSlots(missing), /Missing native Settings input/)
    assert.throws(() => assertNativeSettingsSlots({ ...sources, [name]: sources[name].replaceAll('settings.section', 'settings.changed').replaceAll('settings.general.item', 'settings.changed') }), /Unsupported native Settings slot contract/)
  }
  const name = '@deepseek-ai/dsh-client-ui-settings-session-log'
  assert.throws(() => assertNativeSettingsSlots({ ...sources, [name]: sources[name].replace('"session-log-deepseek"', '"renamed"') }), /Unsupported native Settings slot contract/)
})

test('bundled workspace icons render with only the React JSX runtime', () => {
  const source = readFileSync(require.resolve('@deepseek-ai/dsh-client-ui-primitives'), 'utf8')
  const { code } = transformSync(workspacePrimitives(source), { format: 'cjs' })
  const module = { exports: {} as Record<string, ComponentType<{ size: number }>> }
  runInNewContext(code, { module, require(id: string) {
    assert.equal(id, 'react/jsx-runtime')
    return require(id)
  } })
  const icons = Object.entries(module.exports).filter(([name]) => name.startsWith('Icon'))
  assert.equal(icons.length, 13)
  for (const [name, icon] of icons) {
    assert.match(renderToStaticMarkup(createElement(icon, { size: 14 })), /^<svg .*width="14"/, name)
  }
})
