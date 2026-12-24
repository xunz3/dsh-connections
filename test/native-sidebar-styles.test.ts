import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { Context } from '@deepseek-ai/cordis'
import { Loader } from '@deepseek-ai/cordis-plugin-loader'
import * as stores from '@deepseek-ai/dsh-client-store'
import { renderClientModule } from './render-client.js'
import { slots } from './native-slots.js'
import type { ClientBundleRegistration, ClientModuleLoaderTarget, WebBootGraph } from '@deepseek-ai/dsh-client-modules/client'
import * as React from 'react'
import * as jsx from 'react/jsx-runtime'

const require = createRequire(import.meta.url)
const nativeId = '@deepseek-ai/dsh-client-ui-sidebar'
const ownerId = '@xunz03/dsh-connections'
const modulesId = '@deepseek-ai/dsh-client-modules'
const nativeSource = readFileSync(require.resolve(`${nativeId}/client`), 'utf8')
const moduleSource = readFileSync(require.resolve(`${modulesId}/client`), 'utf8')

// Exercise the published renderer's stylesheet lifecycle on a small document.
class StyleTag {
  attributes = new Map<string, string>()
  textContent = ''
  constructor(private document: StyleDocument) {}
  setAttribute(name: string, value: string) { this.attributes.set(name, value) }
  remove() {
    const index = this.document.childNodes.indexOf(this)
    if (index >= 0) this.document.childNodes.splice(index, 1)
  }
}

class StyleDocument {
  ownerDocument = this
  childNodes: StyleTag[] = []
  createElement(name: string) { assert.equal(name, 'style'); return new StyleTag(this) }
  insertBefore(tag: StyleTag, anchor: StyleTag | null) {
    tag.remove()
    this.childNodes.splice(anchor ? this.childNodes.indexOf(anchor) : this.childNodes.length, 0, tag)
  }
  owned(id: string) { return this.childNodes.filter(tag => tag.attributes.get('data-plugin') === id) }
}

function graph(ids: string[], rev = 'one'): WebBootGraph {
  return {
    rev,
    entries: ids.map(id => ({ id, rev, url: `/??${id}/client.js&rev=${rev}` })),
    batches: ids.map(id => ({ phase: 'application', rev, url: `/??${id}/client.js&rev=${rev}`, entries: [id] })),
  }
}

async function fixture() {
  const document = new StyleDocument()
  let moduleExports!: typeof import('@deepseek-ai/dsh-client-modules/client')
  runInNewContext(moduleSource, { document, console, structuredClone, window: { __ModuleLoader__: { load(registration: ClientBundleRegistration) {
    moduleExports = registration.factory(require as never) as typeof moduleExports
  } } } })
  const target = { mode: 'queue', pendingQueue: [], load() { throw new Error('Module system not initialized') } } as unknown as ClientModuleLoaderTarget
  const staticModules = Object.entries({
    '@deepseek-ai/dsh-client-store': stores, '@deepseek-ai/dsh-client-ui-slots/client': slots,
    react: React, 'react/jsx-runtime': jsx, '@deepseek-ai/dsh-client-ui-primitives/client': {},
  }).map(([id, exports]) => ({ id, factory: () => exports }))
  const boot = graph([nativeId])
  const modules = new moduleExports.ClientModuleSystem({
    manifest: moduleExports.parseBootManifest(boot), staticModules, registrationTarget: target,
    bootstrapModule: { id: modulesId, exports: moduleExports },
    async loadBundle(url) {
      const id = url.includes(ownerId) ? ownerId : nativeId
      let native!: ClientBundleRegistration
      if (id === nativeId) {
        runInNewContext(nativeSource, { document, window: { __ModuleLoader__: { load(registration: ClientBundleRegistration) {
          native = registration
        } } } })
      } else {
        // Connections owns its own contribution only. It never materializes a
        // second native factory or claims the native provider's CSS ownership.
        native = { id, factory: () => ({ apply() {} }) }
      }
      // Keep the real factory and metadata, isolating CSS from sidebar services.
      target.load({ ...native, factory(require) { native.factory(require); return { apply() {} } } })
    },
  })
  const { DocumentStyles } = await renderClientModule<{
    DocumentStyles: new (container: StyleDocument, source: typeof modules) => { mount(): void; dispose(): void }
  }>(require.resolve('@deepseek-ai/dsh-client-ui-renderer/src/client/styles/document-styles.ts'))
  const styles = new DocumentStyles(document, modules)
  styles.mount()
  const ctx = new Context()
  await ctx.plugin(Loader)
  ctx.loader.internal = modules as never
  await modules.entries.start(ctx.loader, modules.manifest)
  return {
    document, modules,
    async sync(ids: string[], rev = 'one') {
      await modules.entries.sync(graph(ids, rev))
      assert.deepEqual([...modules.entries.state.getSnapshot().failures], [])
    },
    async dispose() { styles.dispose(); await ctx.fiber.dispose() },
  }
}

test('native sidebar styles keep their identity through Connections enable, reload and disable', async () => {
  const f = await fixture()
  try {
    const original = f.document.owned(nativeId)
    assert.ok(original.length >= 2, 'Published sidebar must provide root and leading-control styles')
    const css = original.map(tag => tag.textContent).sort()
    await f.sync([nativeId, ownerId])
    assert.deepEqual(f.document.owned(nativeId), original, 'Enabling a contribution must not retire the native provider')
    assert.equal(f.document.owned(ownerId).length, 0, 'Connections has no copied sidebar styles')
    await f.modules.entries.reload(ownerId, 'two')
    assert.deepEqual(f.document.owned(nativeId), original, 'Reloading Connections leaves native style tag identity unchanged')
    await f.sync([nativeId], 'three')
    assert.deepEqual(f.document.owned(nativeId), original, 'Entry/bundle removal need no sidebar restoration')
    assert.deepEqual(f.document.owned(nativeId).map(tag => tag.textContent).sort(), css)
  } finally { await f.dispose() }
})
