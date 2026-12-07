import type { Context } from '@deepseek-ai/cordis'
import { useSyncExternalStore, type ComponentType } from 'react'
import { createSnapshotStore } from './snapshot-store.js'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { createApi, mountRpc } from './rpc.js'
import { ConnectionsIcon } from './ConnectionsIcon.js'
import { Panel } from './Panel.js'
import { en, zh, type CopyKey, type Translate } from './messages.js'
import { installWorkspaces } from './workspaces.js'
import { applyEmbedded } from './embedded.js'
import { installHostSettings } from './host-settings.js'
import { createNavigationTransaction, observeNativeSidebar, watchNativeNavigation } from './native-shell-routing.js'
import { installNativeShortcuts, type NativeCommandResolver } from './native-shortcuts.js'
import { remoteSettingsCommand } from './workspace-shortcuts.js'
import { settingsShell } from './native-settings.js'
import { ownedModalClose } from './ui/index.js'

declare module '@deepseek-ai/dsh-client-ui-slots' { interface LocaleNamespaceMap { connections: CopyKey } }
// Optional slot published in Harness 0.2.2. Keep the build usable with the minimum SDK.
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    'settings.section.icon': { kind: 'list'; scope: 'root'; inline: true; owner: { size: number; active: boolean } }
  }
}
export const inject = ['locale']
export function apply(ctx: Context) {
  if ((globalThis as typeof globalThis & { __DSH_CONNECTIONS_EMBEDDED__?: boolean }).__DSH_CONNECTIONS_EMBEDDED__ === true) {
    ctx.inject(['slots', 'theme'], scope => applyEmbedded(scope))
    return
  }
  let commands: NativeCommandResolver | undefined
  let remoteSettings: ReturnType<typeof installHostSettings> | undefined
  let shortcutsReady = false
  let closeRemote: (() => void) | undefined
  installNativeShortcuts(ctx, (command, context) => {
    // Our controls do not import or join the native private modal WeakMap. The
    // existing command dispatcher still owns bindings and menu invocation; only
    // a currently foreground, plugin-owned layer may handle its close action.
    const close = command.id === 'page.close' && typeof document !== 'undefined' ? ownedModalClose(document) : undefined
    if (close) return { status: 'handled', run: close }
    return remoteSettings?.getSnapshot()
      ? remoteSettingsCommand(command, context, () => remoteSettings?.close())
      : commands?.(command, context)
  }, ready => {
      const lost = shortcutsReady && !ready
      shortcutsReady = ready
      if (lost) closeRemote?.()
    })
  ctx.inject(['slots', 'theme', 'configForms'], scope => installShell(scope, {
    canRoute: () => shortcutsReady,
    setClose: close => { closeRemote = close; return () => { if (closeRemote === close) closeRemote = undefined } },
    setCommands: resolver => { commands = resolver; return () => { if (commands === resolver) commands = undefined } },
    setSettings: value => { remoteSettings = value; return () => { if (remoteSettings === value) remoteSettings = undefined } },
  }))
}

function installShell(ctx: Context, routing: {
  canRoute(): boolean
  setClose(close: () => void): () => void
  setCommands(resolver: NativeCommandResolver): () => void
  setSettings(value: ReturnType<typeof installHostSettings>): () => void
}) {
  // The independently deployed native shell keeps its brand, leading controls,
  // footer and local New Session semantics even if this entire entry fails.
  let closeRemote: (() => void) | undefined
  let routed = false
  const setSidebarReady = (ready: boolean) => {
    const lost = routed && !ready
    routed = ready
    // Initial dependency/slot discovery is not navigation. Closing here would
    // erase the saved remote selection before its restoration can finish.
    if (lost) closeRemote?.()
  }
  ctx.inject(['uiWorkspace', 'layout', 'shortcuts'], scope => {
    scope.effect(() => observeNativeSidebar(scope, setSidebarReady))
  })
  ctx.effect(() => ctx.locale.register('connections', { en, zh }))
  const t = ctx.locale.bind('connections') as Translate
  const settings = createSnapshotStore<{ panel?: ComponentType; failed: boolean }>({ failed: false })
  ctx.effect(() => {
    const timer = setTimeout(() => { if (!settings.getSnapshot().panel) settings.set({ failed: true }) }, 10_000)
    return () => clearTimeout(timer)
  })
  const SettingsPanel = () => {
    const state = useSyncExternalStore(settings.subscribe, settings.getSnapshot, settings.getSnapshot)
    return state.panel ? <state.panel /> : <p role={state.failed ? 'alert' : 'status'}>{t(state.failed ? 'serviceUnavailable' : 'loading')}</p>
  }
  // This entry and the shell belong to the stable parent. Cordis rolls back a
  // rejected async apply, so RPC setup must run in a separately owned child.
  ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'connections', locale: 'connections', order: 30, label: () => t('title') }, SettingsPanel))
  ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: 'connections' }, ({ size }) => <ConnectionsIcon size={size} />))
  ctx.inject(['remote'], scope => {
    let active = true
    scope.effect(() => () => { active = false; settings.set({ failed: true }) })
    const data = scope.plugin({ name: 'connections-data', async apply(data: Context) {
      await mountRpc(data)
      const connection = data.inject(['remote.connections'], connection => {
        const api = createApi(connection)
        const canRoute = () => routed && routing.canRoute()
        const navigation = createNavigationTransaction()
        const workspaces = installWorkspaces(connection, api, canRoute, routing.setCommands, navigation.run)
        const hostSettings = installHostSettings(connection, api, canRoute)
        const close = () => { try { workspaces.close() } finally { hostSettings.close() } }
        closeRemote = close
        connection.effect(() => routing.setClose(close))
        connection.effect(() => routing.setSettings(hostSettings))
        connection.inject(['layout', 'uiSession'], scope => {
          scope.effect(() => watchNativeNavigation(scope.layout, {
            getSnapshot: () => workspaces.hasNavigationIntent() || hostSettings.getSnapshot() !== undefined,
            subscribe(listener) {
              const offWorkspace = workspaces.subscribe(listener)
              const offSettings = hostSettings.subscribe(listener)
              return () => { offWorkspace(); offSettings() }
            },
            close,
          }, navigation, scope.uiSession.adapter.current))
        })
        const ReadyPanel = () => <Panel api={api} t={t} onOpen={id => {
          settingsShell(connection)?.actions.close()
          return workspaces.open(id)
        }} onAddWorkspace={id => {
          settingsShell(connection)?.actions.close()
          return workspaces.pick(id)
        }} onManagePlugins={id => {
          settingsShell(connection)?.actions.close()
          return workspaces.open(id, { kind: 'plugins' })
        }} />
        settings.set({ panel: ReadyPanel, failed: false })
        connection.effect(() => () => {
          if (closeRemote === close) closeRemote = undefined
          if (settings.getSnapshot().panel === ReadyPanel) settings.set({ failed: true })
        })
      })
      void Promise.resolve(connection).catch(() => { if (active) settings.set({ failed: true }) })
    } })
    void Promise.resolve(data).catch(() => { if (active) settings.set({ failed: true }) })
  })
}
