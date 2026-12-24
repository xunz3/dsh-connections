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
  assertNativeSettingsSlots(sources: Record<string, string>, version?: string): void
  nativeSettingsPackages: Record<string, string>
  workspacePrimitives(source: string): string
}
const sources = Object.fromEntries(Object.entries(nativeSettingsPackages).map(([key, name]) => [name, readFileSync(require.resolve(`native-${key}-rc5/client`), 'utf8')]))

test('native Settings contract checks reject missing or renamed upstream rows', () => {
  assertNativeSettingsSlots(sources)
  for (const name of Object.values(nativeSettingsPackages)) {
    const { [name]: _missing, ...missing } = sources
    assert.throws(() => assertNativeSettingsSlots(missing), /Missing native Settings input/)
    assert.throws(() => assertNativeSettingsSlots({ ...sources, [name]: sources[name].replaceAll('settings.section', 'settings.changed').replaceAll('settings.general.item', 'settings.changed') }), /Unsupported native Settings slot contract/)
  }
  const name = '@deepseek-ai/dsh-client-ui-settings-session-log'
  assert.throws(() => assertNativeSettingsSlots({ ...sources, [name]: sources[name].replace('"session-log-deepseek"', '"renamed"') }), /Unsupported native Settings slot contract/)
})

test('bundled workspace icons render with only React and its JSX runtime', () => {
  const source = readFileSync(require.resolve('native-artwork-021'), 'utf8')
  const { code } = transformSync(workspacePrimitives(source), { format: 'cjs' })
  const module = { exports: {} as Record<string, ComponentType<{ size: number }>> }
  runInNewContext(code, { module, require(id: string) {
    assert.ok(id === 'react' || id === 'react/jsx-runtime')
    return require(id)
  } })
  const icons = Object.entries(module.exports).filter(([name]) => name.startsWith('Icon'))
  assert.equal(icons.length, 29)
  for (const [name, icon] of icons) {
    assert.match(renderToStaticMarkup(createElement(icon, { size: 14 })), /^<svg .*width="14"/, name)
  }
})

test('grouped Settings accepts static backticks and rejects interpolation, duplicate and legacy rows', () => {
  const version = '0.3.0-rc.4'
  const { models, permission, 'session-log': log } = nativeSettingsPackages
  const candidate = {
    [models]: 'ctx.slots.register({name:`settings.section`,id:`models`},Models)',
    [permission]: 'ctx.slots.register({name:`settings.general.group.display.item`,id:`permission`},Row)',
    [log]: 'const ns=`session-log-deepseek`; ctx.slots.register({name:`settings.general.group.data.item`,id:ns},Row)',
  }
  assertNativeSettingsSlots(candidate, version)
  assert.throws(() => assertNativeSettingsSlots(candidate), /Unsupported native Settings slot/)
  for (const invalid of [
    candidate[permission].replace('display', '${group}'),
    candidate[permission].replace('group.display.', ''),
    candidate[permission] + ';' + candidate[permission],
  ]) assert.throws(() => assertNativeSettingsSlots({ ...candidate, [permission]: invalid }, version), /Unsupported native Settings slot/)
})
