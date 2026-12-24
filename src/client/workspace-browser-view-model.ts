import { flatSessions, type CatalogSessionRow, type FlatRow, type ViewOptions, deriveWorkspaceRows, pageWorkspaceRows, workspaceRowKey, type CatalogSourcePage, type WorkspaceFilter, type WorkspaceSelection, type WorkspaceSource } from './workspace-catalog.js'

const VIEW_KEY = '@xunz/dsh-connections/workspace-view'
export type Action = void | Promise<unknown>

/** The controller remains the owner of catalogs, navigation and native operations. */
export interface WorkspaceBrowserModel {
  /** Immutable publications: replace changed source/catalog records on refresh. */
  sources: readonly WorkspaceSource[]
  selected?: WorkspaceSelection
  onOpenSession(sourceId: string, sessionId: string): Action
  onOpenWorkspace(sourceId: string, workspaceId: string): Action
  onNewSession(sourceId: string, workspaceId: string): Action
  onAddWorkspace(): Action
  onReconnect(sourceId: string): Action
  onEditWorkspace?(sourceId: string, workspaceId: string): Action
  onRenameWorkspace(sourceId: string, workspaceId: string, title: string): Action
  onForgetWorkspace(sourceId: string, workspaceId: string): Action
  onRenameSession(sourceId: string, sessionId: string, title: string): Action
  onArchiveSession(sourceId: string, sessionId: string, archived: boolean, options?: { stopActivity?: true }): Action
  onPinSession(sourceId: string, sessionId: string, pinned: boolean): Action
}

export interface WorkspaceBrowserSnapshot extends ViewOptions {
  readonly flat?: FlatRow[]
  readonly selected?: WorkspaceSelection
  readonly query: string
  readonly searchOpen: boolean
  readonly collapsed: ReadonlySet<string>
  readonly editing?: string
  readonly forgetting?: string
  readonly archiving?: string
  readonly pending: ReadonlySet<string>
  readonly error?: unknown
  readonly copyGeneration: number
  readonly copyStatus?: 'copied' | 'copyFailed'
  readonly rows: CatalogSourcePage[]
  readonly hiddenCount: number
  readonly totalCount: number
}

export const WORKSPACE_ADD_KEY = 'add'
export const workspaceReconnectKey = (sourceId: string): string => JSON.stringify([sourceId, 'connection'])
type RowTarget = { sourceId: string; kind: 'workspace' | 'session'; id: string }
type Target = RowTarget | { sourceId: string; kind: 'connection' }
interface Operation {
  target?: Target
  lifetime: number
  sequence: number
  promise: Promise<void>
}
function rowTarget(key: string): RowTarget | undefined {
  try {
    const value: unknown = JSON.parse(key)
    if (Array.isArray(value) && value.length === 3 && typeof value[0] === 'string'
      && (value[1] === 'workspace' || value[1] === 'session') && typeof value[2] === 'string') {
      return { sourceId: value[0], kind: value[1], id: value[2] }
    }
  } catch { /* Ignore obsolete or foreign row keys. */ }
  return undefined
}

function sameSources(a: readonly WorkspaceSource[], b: readonly WorkspaceSource[]): boolean {
  return a === b || a.length === b.length && a.every((source, index) => {
    const other = b[index]
    return source.id === other.id && source.name === other.name && source.phase === other.phase
      && source.catalog === other.catalog && source.info?.transportId === other.info?.transportId && source.catalogError === other.catalogError
  })
}

function sameSelection(a?: WorkspaceSelection, b?: WorkspaceSelection): boolean {
  return a?.sourceId === b?.sourceId && a?.sessionId === b?.sessionId && a?.workspaceId === b?.workspaceId
}

export interface WorkspaceFocusRow { key: string; parentKey?: string }
export type WorkspaceFocusCommand = 'ArrowUp' | 'ArrowDown' | 'Home' | 'End'

/** The page already excludes collapsed and unmounted children. Keep navigation in
 * exactly its rendered order, with source-qualified identity instead of titles. */
export function workspaceFocusRows(rows: readonly CatalogSourcePage[]): WorkspaceFocusRow[] {
  return rows.flatMap(({ workspaces, looseSessions }) => [
    ...workspaces.flatMap(row => [{ key: row.key, ...(row.parentKey ? { parentKey: row.parentKey } : {}) }, ...row.sessions.map(session => ({ key: session.key, parentKey: row.key }))]),
    ...looseSessions.map(row => ({ key: row.key })),
  ])
}

/** Preserve the keyboard seat across refreshes. A collapsed child returns to its
 * parent; a removed row uses its nearest remaining neighbour, never a hidden row. */
export function resolveWorkspaceFocus(rows: readonly WorkspaceFocusRow[], focused?: string,
  previous: readonly WorkspaceFocusRow[] = [], selected?: WorkspaceSelection): string | undefined {
  const visible = new Set(rows.map(row => row.key))
  if (focused && visible.has(focused)) return focused
  const previousIndex = previous.findIndex(row => row.key === focused)
  const parent = previous[previousIndex]?.parentKey
  if (parent && visible.has(parent)) return parent
  if (previousIndex >= 0) {
    for (let distance = 1; distance < previous.length; distance++) {
      const neighbour = [previous[previousIndex + distance], previous[previousIndex - distance]].find(row => row && visible.has(row.key))
      if (neighbour) return neighbour.key
    }
  }
  const selectedKey = selected?.sessionId ? workspaceRowKey(selected.sourceId, 'session', selected.sessionId)
    : selected?.workspaceId ? workspaceRowKey(selected.sourceId, 'workspace', selected.workspaceId) : undefined
  return selectedKey && visible.has(selectedKey) ? selectedKey : rows[0]?.key
}

/** Do not wrap at list edges: repeated keys must not unexpectedly jump hosts. */
export function moveWorkspaceFocus(rows: readonly WorkspaceFocusRow[], focused: string | undefined,
  command: WorkspaceFocusCommand): string | undefined {
  if (!rows.length) return undefined
  const current = rows.findIndex(row => row.key === focused)
  const index = command === 'Home' ? 0 : command === 'End' ? rows.length - 1
    : current < 0 ? command === 'ArrowUp' ? rows.length - 1 : 0
      : Math.max(0, Math.min(rows.length - 1, current + (command === 'ArrowDown' ? 1 : -1)))
  return rows[index]?.key
}

/** Headless interaction state. No catalog copies, native IDs or transport ownership
 * are introduced here; React owns focus, open menus and unsaved text fields. */
export class WorkspaceBrowserViewModel {
  private model: WorkspaceBrowserModel
  private snapshot!: WorkspaceBrowserSnapshot
  private listeners = new Set<() => void>()
  private operations = new Map<string, Operation>()
  private disposed = false
  private lifetime = 0
  private sequence = 0
  private errorSequence = 0
  private dismissedThroughSequence = 0
  private query = ''
  private searchOpen = false
  private orders = new Map<string, string[]>()
  private view: ViewOptions = { groupBy: 'workspace', orderBy: 'updated', filter: 'active' }
  private collapsed = new Set<string>()
  private searchCollapsed = new Set<string>()
  private editing?: string
  private forgetting?: string
  private archiving?: string
  private editGeneration = 0
  private forgetGeneration = 0
  private error?: unknown
  private copyStatus?: WorkspaceBrowserSnapshot['copyStatus']
  private copyGeneration = 0
  private rowLimit = 100
  private selected?: WorkspaceSelection
  private selectedParent?: string
  private revealAncestors = false
  private derived?: {
    sources: readonly WorkspaceSource[]
    selected?: WorkspaceSelection
    query: string
    flat?: FlatRow[]
    view: ViewOptions
    rows: ReturnType<typeof deriveWorkspaceRows>
  }

  constructor(model: WorkspaceBrowserModel, private storage?: Storage) {
    try {
      const saved = JSON.parse(storage?.getItem(VIEW_KEY) ?? 'null')
      if (Array.isArray(saved?.orders)) {
        for (const pair of saved.orders) {
          if (Array.isArray(pair) && typeof pair[0] === 'string' && Array.isArray(pair[1])
            && pair[1].every((key: unknown) => typeof key === 'string')) this.orders.set(pair[0], pair[1])
        }
      }
      if (saved && ['workspace', 'workspace-tree', 'flat'].includes(saved.groupBy)
        && ['updated', 'manual'].includes(saved.orderBy) && ['active', 'all', 'archived', 'pinned'].includes(saved.filter)) {
        this.view = { groupBy: saved.groupBy, orderBy: saved.orderBy, filter: saved.filter }
      }
    } catch { /* Storage is optional. */ }
    this.model = model
    this.reconcileSelection()
    this.publish()
  }

  getSnapshot = (): WorkspaceBrowserSnapshot => this.snapshot
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** React may replay mount effects in StrictMode. Old promises remain invalid. */
  activate(): void { this.disposed = false }
  dispose(): void {
    this.disposed = true
    this.lifetime++
    this.operations.clear()
    this.listeners.clear()
    this.publish()
  }

  update(model: WorkspaceBrowserModel): void {
    const changed = !sameSources(this.model.sources, model.sources) || !sameSelection(this.selected, model.selected)
    // Native IDs can overlap across replacement Hosts. Retire their interaction
    // ownership before installing new callbacks, not only when rows disappear.
    const retired = new Set(this.model.sources.filter(source => source.id !== 'local'
      && source.info?.transportId !== model.sources.find(next => next.id === source.id)?.info?.transportId).map(source => source.id))
    const stale = (target?: Target) => !!target && retired.has(target.sourceId)
    this.model = model
    if (!changed) return
    this.reconcileSelection()
    if (this.editing && (stale(rowTarget(this.editing)) || !this.exists(rowTarget(this.editing)))) { this.editing = undefined; this.editGeneration++ }
    if (this.forgetting && (stale(rowTarget(this.forgetting)) || !this.exists(rowTarget(this.forgetting)))) { this.forgetting = undefined; this.forgetGeneration++ }
    if (this.archiving && (stale(rowTarget(this.archiving)) || !this.canMutate(rowTarget(this.archiving)))) this.archiving = undefined
    this.collapsed = new Set([...this.collapsed].filter(key => this.exists(rowTarget(key))))
    this.searchCollapsed = new Set([...this.searchCollapsed].filter(key => this.exists(rowTarget(key))))
    for (const [key, operation] of this.operations) {
      if (operation.target && (stale(operation.target) || !this.exists(operation.target))) this.operations.delete(key)
    }
    this.publish()
  }

  setQuery(query: string): void {
    if (this.disposed || this.query === query) return
    this.query = query
    this.searchCollapsed.clear()
    this.rowLimit = 100
    this.publish()
  }
  setSearchOpen(open: boolean): void {
    if (this.disposed || this.searchOpen === open && (open || !this.query)) return
    this.searchOpen = open
    if (!open) { this.query = ''; this.searchCollapsed.clear(); this.rowLimit = 100 }
    this.publish()
  }
  setFilter(filter: WorkspaceFilter): void {
    this.setView({ filter })
  }
  setView(change: Partial<ViewOptions>): void {
    if (this.disposed) return
    if (change.groupBy === 'workspace-tree') this.revealAncestors = true
    this.view = { ...this.view, ...change }
    try { this.storage?.setItem(VIEW_KEY, JSON.stringify({ ...this.view, orders: [...this.orders] })) } catch { /* Session-only preferences. */ }
    this.rowLimit = 100
    this.publish()
  }
  // Manual positions are presentation preferences. Never move a session between
  // workspaces or send a foreign ID to a Host's reorder operation.
  moveSession(from: string, to: string): void {
    if (this.disposed || this.query.trim() || from === to || !this.derived) return
    const move = (scope: string, rows: CatalogSessionRow[]) => {
      const start = rows.findIndex(row => row.key === from)
      const end = rows.findIndex(row => row.key === to)
      if (start < 0 || end < 0 || rows[start].pinned !== rows[end].pinned
        || rows[start].archived || rows[end].archived || rows[start].session.blank || rows[end].session.blank) return false
      const keys = rows.map(row => row.key)
      keys.splice(start, 1)
      keys.splice(end, 0, from)
      this.orders.set(scope, keys)
      this.setView({ orderBy: 'manual' })
      return true
    }
    if (this.derived.flat) {
      move('flat', this.derived.flat.map(item => item.row))
      return
    }
    for (const { source, workspaces, looseSessions } of this.derived.rows) {
      for (const group of workspaces) if (move(group.key, group.sessions)) return
      if (move(JSON.stringify([source.id, 'loose']), looseSessions)) return
    }
  }
  private applyOrder<T>(scope: string, items: T[], get: (item: T) => CatalogSessionRow): void {
    const saved = this.orders.get(scope)
    if (!saved || this.view.orderBy !== 'manual') return
    const rank = new Map(saved.map((key, index) => [key, index]))
    items.sort((left, right) => {
      const a = get(left), b = get(right)
      return Number(b.session.blank) - Number(a.session.blank) || Number(b.pinned) - Number(a.pinned)
        || (rank.get(a.key) ?? saved.length) - (rank.get(b.key) ?? saved.length)
    })
  }
  toggleWorkspace(key: string): void {
    const target = rowTarget(key)
    if (this.disposed || target?.kind !== 'workspace' || !this.exists(target)) return
    const collapsed = this.query.trim() ? this.searchCollapsed : this.collapsed
    if (collapsed.has(key)) collapsed.delete(key)
    else collapsed.add(key)
    this.publish()
  }
  showMore(): void {
    if (this.disposed || !this.snapshot.hiddenCount) return
    this.rowLimit += 100
    this.publish()
  }
  edit(key: string | undefined): void {
    if (this.disposed || key !== undefined && !this.canMutate(rowTarget(key))) return
    this.editing = key
    this.editGeneration++
    this.publish()
  }
  confirmForget(key: string | undefined): void {
    const target = key === undefined ? undefined : rowTarget(key)
    if (this.disposed || key !== undefined && (target?.kind !== 'workspace' || !this.canMutate(target))) return
    this.forgetting = key
    this.forgetGeneration++
    this.publish()
  }
  confirmArchive(key: string | undefined): void {
    const target = key === undefined ? undefined : rowTarget(key)
    if (this.disposed || key !== undefined && (target?.kind !== 'session' || !this.canMutate(target))) return
    this.archiving = key
    this.publish()
  }
  dismissError(): void {
    if (this.disposed) return
    this.dismissedThroughSequence = this.sequence
    this.error = undefined
    this.publish()
  }

  dismissCopyStatus(): void {
    if (this.disposed || !this.copyStatus) return
    this.copyStatus = undefined
    this.publish()
  }

  /** Client-only: native IDs are copied verbatim, even from an offline catalog.
   * No Host mutation, clipboard fallback or remote session mirror is involved. */
  copySessionId(sourceId: string, id: string, clipboard: Pick<Clipboard, 'writeText'> | undefined = globalThis.navigator?.clipboard): Promise<void> {
    const target: RowTarget = { sourceId, kind: 'session', id }
    if (!this.exists(target)) return Promise.resolve()
    // Copying must not disable the menu's stable focus-return anchor or prevent
    // navigation while a clipboard permission prompt is pending.
    const key = JSON.stringify([sourceId, 'copy', id])
    const existing = this.operations.get(key)
    if (existing) return existing.promise
    this.copyStatus = undefined
    const generation = ++this.copyGeneration
    let copied = false
    return this.run(key, target, async () => {
      try {
        if (clipboard) { await clipboard.writeText(id); copied = true }
      } catch { /* Clipboard permissions and browser diagnostics stay local. */ }
    }, () => { if (generation === this.copyGeneration) this.copyStatus = copied ? 'copied' : 'copyFailed' })
  }

  openSession(sourceId: string, id: string): Promise<void> {
    const source = this.source(sourceId)
    if (source?.catalog?.archivedSessionIds.includes(id)) return Promise.resolve()
    return this.runRow({ sourceId, kind: 'session', id }, false, () => this.model.onOpenSession(sourceId, id))
  }
  openWorkspace(sourceId: string, id: string): Promise<void> {
    return this.runRow({ sourceId, kind: 'workspace', id }, false, () => this.model.onOpenWorkspace(sourceId, id))
  }
  newSession(sourceId: string, id: string): Promise<void> {
    return this.runRow({ sourceId, kind: 'workspace', id }, true, () => this.model.onNewSession(sourceId, id))
  }
  addWorkspace(): Promise<void> { return this.run(WORKSPACE_ADD_KEY, undefined, () => this.model.onAddWorkspace()) }
  reconnect(sourceId: string): Promise<void> {
    const target: Target = { sourceId, kind: 'connection' }
    if (!this.exists(target)) return Promise.resolve()
    return this.run(workspaceReconnectKey(sourceId), target, () => this.model.onReconnect(sourceId))
  }
  renameSession(sourceId: string, id: string, title: string): Promise<void> {
    return this.rename({ sourceId, kind: 'session', id }, title, () => this.model.onRenameSession(sourceId, id, title.trim()))
  }
  get hasWorkspaceEditor(): boolean { return this.model.onEditWorkspace !== undefined }
  editWorkspace(sourceId: string, id: string): Promise<void> {
    const edit = this.model.onEditWorkspace
    if (!edit || !this.source(sourceId)?.catalog?.workspaces.some(row => row.id === id && row.folderEditor)) return Promise.resolve()
    return this.runRow({ sourceId, kind: 'workspace', id }, true, () => edit(sourceId, id))
  }
  renameWorkspace(sourceId: string, id: string, title: string): Promise<void> {
    return this.rename({ sourceId, kind: 'workspace', id }, title, () => this.model.onRenameWorkspace(sourceId, id, title.trim()))
  }
  forgetWorkspace(sourceId: string, id: string): Promise<void> {
    const key = workspaceRowKey(sourceId, 'workspace', id)
    const generation = this.forgetGeneration
    return this.runRow({ sourceId, kind: 'workspace', id }, true, () => this.model.onForgetWorkspace(sourceId, id), () => {
      if (this.forgetting === key && this.forgetGeneration === generation) { this.forgetting = undefined; this.forgetGeneration++ }
    })
  }
  pinSession(sourceId: string, id: string, pinned: boolean): Promise<void> {
    return this.runRow({ sourceId, kind: 'session', id }, true, () => this.model.onPinSession(sourceId, id, pinned))
  }
  archiveSession(sourceId: string, id: string, archived: boolean, options?: { stopActivity?: true }): Promise<void> {
    const key = workspaceRowKey(sourceId, 'session', id)
    const lifetime = this.lifetime, transportId = this.source(sourceId)?.info?.transportId
    const current = () => !this.disposed && lifetime === this.lifetime
      && (sourceId === 'local' || this.source(sourceId)?.info?.transportId === transportId)
      && this.canMutate({ sourceId, kind: 'session', id })
    return this.runRow({ sourceId, kind: 'session', id }, true, async () => {
      try {
        if (options) await this.model.onArchiveSession(sourceId, id, archived, options)
        else await this.model.onArchiveSession(sourceId, id, archived)
        if (current() && this.archiving === key) this.archiving = undefined
      } catch (error) {
        // The native Host is authoritative: work can start after our catalog
        // snapshot. A refusal opens confirmation without replaying the write.
        if (archived && !options?.stopActivity && error && typeof error === 'object' && 'code' in error && error.code === 'SESSION_ACTIVE') {
          if (current()) this.archiving = key
        } else throw error
      }
    })
  }

  private source(id: string): WorkspaceSource | undefined { return this.model.sources.find(source => source.id === id) }
  private exists(target?: Target): boolean {
    if (!target) return false
    const source = this.source(target.sourceId)
    if (!source) return false
    if (target.kind === 'connection') return true
    return (target.kind === 'workspace' ? source.catalog?.workspaces : source.catalog?.sessions)?.some(row => row.id === target.id) ?? false
  }
  private canMutate(target?: RowTarget): boolean {
    return !!target && this.exists(target) && this.source(target.sourceId)?.phase === 'connected'
  }
  private rename(target: RowTarget, title: string, action: () => Action): Promise<void> {
    if (!title.trim()) return Promise.resolve()
    const key = workspaceRowKey(target.sourceId, target.kind, target.id)
    const generation = this.editGeneration
    return this.runRow(target, true, action, () => {
      if (this.editing === key && this.editGeneration === generation) { this.editing = undefined; this.editGeneration++ }
    })
  }
  private runRow(target: RowTarget, mutation: boolean, action: () => Action, done?: () => void): Promise<void> {
    if (mutation ? !this.canMutate(target) : !this.exists(target)) return Promise.resolve()
    return this.run(workspaceRowKey(target.sourceId, target.kind, target.id), target, action, done)
  }
  private run(key: string, target: Target | undefined, action: () => Action, done?: () => void): Promise<void> {
    if (this.disposed) return Promise.resolve()
    const existing = this.operations.get(key)
    if (existing) return existing.promise
    let finish!: () => void
    const operation: Operation = { target, lifetime: this.lifetime, sequence: ++this.sequence, promise: new Promise(resolve => { finish = resolve }) }
    this.operations.set(key, operation)
    this.error = undefined
    this.copyStatus = undefined
    this.publish()
    const current = () => !this.disposed && operation.lifetime === this.lifetime && this.operations.get(key) === operation
    void (async () => {
      try {
        await action()
        if (current()) done?.()
      } catch (cause) {
        // Successful navigation on another host must not hide a pending rename
        // failure. Only explicit dismissal or a newer reported failure wins.
        if (current() && operation.sequence > this.dismissedThroughSequence && operation.sequence >= this.errorSequence) {
          this.error = cause ?? null
          this.errorSequence = operation.sequence
        }
      } finally {
        if (current()) { this.operations.delete(key); this.publish() }
        finish()
      }
    })()
    return operation.promise
  }

  private reconcileSelection(): void {
    if (!sameSelection(this.selected, this.model.selected)) this.selectedParent = undefined
    this.selected = this.model.selected ? { ...this.model.selected } : undefined
    const selection = this.selected
    const workspace = selection && this.source(selection.sourceId)?.catalog?.workspaces.find(workspace =>
      selection.sessionId ? workspace.sessionIds.includes(selection.sessionId) : workspace.id === selection.workspaceId)
    const parent = workspace && selection ? workspaceRowKey(selection.sourceId, 'workspace', workspace.id) : undefined
    // A selection can arrive before its catalog; open its parent when it resolves.
    if (parent && parent !== this.selectedParent) {
      this.revealAncestors = true
      this.collapsed.delete(parent)
      this.searchCollapsed.delete(parent)
    }
    this.selectedParent = parent
  }
  private publish(): void {
    const previous = this.derived
    if (!previous || !sameSources(previous.sources, this.model.sources) || !sameSelection(previous.selected, this.selected)
      || previous.query !== this.query || previous.view !== this.view) {
      const rows = deriveWorkspaceRows(this.model.sources, { query: this.query, ...this.view, selected: this.selected })
      if (this.revealAncestors && this.view.groupBy === 'workspace-tree' && this.selectedParent) {
        const groups = rows.find(row => row.source.id === this.selected?.sourceId)?.workspaces ?? []
        const parents = new Map(groups.map(group => [group.key, group.parentKey]))
        for (let key = parents.get(this.selectedParent); key; key = parents.get(key)) {
          this.collapsed.delete(key)
          this.searchCollapsed.delete(key)
        }
        this.revealAncestors = !parents.has(this.selectedParent)
      }
      const flat = this.view.groupBy === 'flat' ? flatSessions(rows, this.view.orderBy) : undefined
      if (flat) this.applyOrder('flat', flat, item => item.row)
      else for (const { source, workspaces, looseSessions } of rows) {
        for (const group of workspaces) this.applyOrder(group.key, group.sessions, row => row)
        this.applyOrder(JSON.stringify([source.id, 'loose']), looseSessions, row => row)
      }
      this.derived = {
        sources: this.model.sources, selected: this.selected, query: this.query, view: this.view,
        rows, flat,
      }
    }
    const rows = this.derived!.rows
    const collapsed = new Set(this.query.trim() ? this.searchCollapsed : this.collapsed)
    const all = this.derived!.flat
    const flat = all?.slice(0, this.rowLimit)
    if (all && flat && this.selected?.sessionId) {
      const current = all.find(item => item.source.id === this.selected?.sourceId && item.row.session.id === this.selected?.sessionId)
      if (current && !flat.includes(current)) flat.push(current)
    }
    const page = all && flat ? {
      flat, rows: rows.map(({ source }) => ({ source, workspaces: [], looseSessions: [] })), hiddenCount: all.length - flat.length,
    } : pageWorkspaceRows(rows, { limit: this.rowLimit, collapsed, selected: this.selected })
    this.snapshot = {
      selected: this.selected, query: this.query, searchOpen: this.searchOpen, ...this.view,
      collapsed, editing: this.editing, forgetting: this.forgetting, archiving: this.archiving, error: this.error, copyStatus: this.copyStatus, copyGeneration: this.copyGeneration,
      pending: new Set(this.operations.keys()), ...page,
      totalCount: all?.length ?? rows.reduce((count, source) => count + source.looseSessions.length + source.workspaces.reduce((count, workspace) => count + 1 + workspace.sessions.length, 0), 0),
    }
    if (!this.disposed) for (const listener of this.listeners) listener()
  }
}
