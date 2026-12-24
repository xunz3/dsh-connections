import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInThisContext } from 'node:vm'
import type { SidebarSectionInjected } from '@deepseek-ai/dsh-client-ui-sidebar/client'

/** The Host entry is empty. Exercise the same published Client factory as the renderer.
 * Use the test realm so SlotCore receives ordinary local objects and errors. */
type Slots = typeof import('@deepseek-ai/dsh-client-ui-slots/client')
const source = readFileSync(new URL(import.meta.resolve('@deepseek-ai/dsh-client-ui-slots/client')), 'utf8')
let loaded: Slots | undefined
runInThisContext(`(window => {\n${source}\n})`)({
  __ModuleLoader__: { load(entry: { id: string; factory(): Slots }) {
    assert.equal(entry.id, '@deepseek-ai/dsh-client-ui-slots')
    loaded = entry.factory()
  } },
})
assert.ok(loaded)
export const slots = loaded
export const { SlotCore } = slots
export type { StoredEntry } from '@deepseek-ai/dsh-client-ui-slots/client'

const inject: SidebarSectionInjected = { hooks: { sectionScroller: (_standard, { useSectionScroller }) => useSectionScroller } }
export const sidebarWorkspaces = { kind: 'single', scope: 'root', inject } as const
