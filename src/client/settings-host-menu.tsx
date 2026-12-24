import type { Context } from '@deepseek-ai/cordis'
import { useState, useSyncExternalStore } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import { HostDot, IconGlobeOutlineRegular, IconSlidersTwoOutlineRegular, Menu, UiStyles, type MenuEntry } from './ui/index.js'
import type { SettingsHostSnapshot } from './settings-host-bridge.js'

const messages = {
  en: { host: 'Host', search: 'Search hosts', empty: 'No matching hosts', clear: 'Clear search', local: 'This computer', loading: 'Loading hosts…', failed: 'Could not select this host.', connected: 'Connected', connecting: 'Connecting', disconnected: 'Disconnected', updating: 'Updating', error: 'Connection failed' },
  zh: { host: '主机', search: '搜索主机', empty: '没有匹配的主机', clear: '清空搜索', local: '本地电脑', loading: '正在加载主机…', failed: '无法选择此主机。', connected: '已连接', connecting: '正在连接', disconnected: '未连接', updating: '正在更新', error: '连接失败' },
}

export interface SettingsHostSource {
  getSnapshot(): SettingsHostSnapshot | undefined
  subscribe(listener: () => void): () => void
  select(id: string): void | Promise<void>
  refresh?(): void | Promise<void>
}

/** Use the native search field for large Host catalogs. */
export function SettingsHostMenu({ snapshot, locale, onSelect, onOpen }: {
  snapshot?: SettingsHostSnapshot
  locale: string
  onSelect(id: string): void | Promise<void>
  onOpen?(): void | Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [failed, setFailed] = useState(false)
  const t = locale.startsWith('zh') ? messages.zh : messages.en
  const remote = snapshot !== undefined && snapshot.selectedId !== 'local'
  const current = remote ? snapshot.choices.find(row => row.id === snapshot.selectedId)?.name ?? t.host : t.local
  const searchable = (snapshot?.choices.length ?? 0) > 8
  const needle = searchable ? query.trim().toLocaleLowerCase() : ''
  const items: MenuEntry[] = snapshot?.choices.filter(row =>
    (row.id === 'local' ? t.local : row.name).toLocaleLowerCase().includes(needle)).map(row => ({
    id: row.id,
    icon: row.id === 'local' ? <IconSlidersTwoOutlineRegular /> : <IconGlobeOutlineRegular />,
    label: <span className="dcs-host-row"><span>{row.id === 'local' ? t.local : row.name}</span>
      {row.id !== 'local' && <span role="img" className="dcs-host-dot" aria-label={t[row.phase]} title={t[row.phase]}><HostDot phase={row.phase} /></span>}</span>,
  })) ?? [{ id: 'loading', label: t.loading, disabled: true }]
  if (!searchable) items.unshift({ type: 'label', id: 'host-label', text: t.host })
  return <>
    <UiStyles /><style>{styles}</style>
    <Menu open={open} onClose={() => setOpen(false)} items={items} selectedId={snapshot?.selectedId} portal dense align="end"
      maxVisibleRows={8} search={searchable ? { label: t.search, value: query, onChange: setQuery,
        clearLabel: query ? t.clear : undefined, emptyMessage: t.empty, skipAutoFocusOnTouch: true } : undefined}
      className="dcs-host-menu" listClassName="dcs-host-list"
      footer={failed ? [{ type: 'label', id: 'host-error', text: t.failed }] : undefined}
      onSelect={id => {
        if (!snapshot?.choices.some(row => row.id === id)) return
        setOpen(false); setFailed(false)
        void Promise.resolve().then(() => onSelect(id)).catch(() => { setFailed(true); setOpen(true) })
      }}
      anchor={<button type="button" className="dcs-host-trigger" aria-label={`${t.host}: ${current}`} title={`${t.host}: ${current}`}
        aria-haspopup="menu" aria-expanded={open} onClick={() => {
          if (!open) { setQuery(''); setFailed(false); void Promise.resolve().then(onOpen).catch(() => setFailed(true)) }
          setOpen(!open)
        }}><IconSlidersTwoOutlineRegular size={16} /></button>} />
  </>
}

/** Settings owns the title and close controls. This action coexists with other providers. */
export function installSettingsHostAction(ctx: Context, source: SettingsHostSource, onReady: (ready: boolean) => void = () => {}) {
  const subscribeLocale = (listener: () => void) => ctx.locale.subscribe(listener)
  const locale = () => ctx.locale.getSnapshot()
  const Action = () => {
    const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot)
    const language = useSyncExternalStore(subscribeLocale, locale).active
    return <SettingsHostMenu snapshot={snapshot} locale={language} onSelect={source.select} onOpen={source.refresh} />
  }
  const isReady = () => ctx.slots.entriesOfSlot('settings.action').some(entry => entry.component === Action)
  onReady(false)
  ctx.slots.inject('settings.action', () => {
    let remove: () => void
    try {
      remove = ctx.slots.register({ name: 'settings.action', id: 'connections.host' }, Action)
    } catch {
      ctx.logger.warn('Connections could not register the Settings host action.')
      return () => {}
    }
    let ready = false
    const sync = () => {
      const next = isReady()
      if (next !== ready) { ready = next; onReady(next) }
    }
    const off = ctx.slots.subscribe('settings.action', sync)
    sync()
    return () => { off(); remove(); if (ready) onReady(false) }
  })
  return { isReady }
}

const styles = `
.dcs-host-header{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-width:0}
.dcs-host-menu{display:inline-flex;flex:none;font-weight:400}
.dcs-host-trigger{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:28px;max-width:100%;height:28px;padding:5px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer}
.dcs-host-trigger>svg{flex:none}
.dcs-host-trigger:hover,.dcs-host-trigger[aria-expanded=true]{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.dcs-host-trigger:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dcs-host-list{max-width:min(300px,calc(100vw - 24px));font-weight:400}
.dcs-host-row{display:flex;align-items:center;gap:10px;min-width:0;width:100%}.dcs-host-row>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcs-host-dot{flex:none;display:inline-flex}
`
