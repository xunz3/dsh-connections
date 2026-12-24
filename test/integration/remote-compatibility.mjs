/** Opt-in real native Host checks; all state and logs stay in disposable homes. */
import assert from 'node:assert/strict'
import { spawn, execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, mkdir, open, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { WORKSPACE_ENDPOINT, WORKSPACE_PROTOCOL, parseWorkspaceResponse } from '../../src/shared/workspace-protocol.ts'
import { bindViewSurfaceParent } from '../../src/client/view-surface.ts'

const execute = promisify(execFile)
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const repository = resolve(import.meta.dirname, '../..')
const versions = JSON.parse(await readFile(join(repository, 'src/shared/harness-versions.json'), 'utf8'))
const local = JSON.parse(await readFile(join(repository, 'package.json'), 'utf8'))
const sourceArchive = join(repository, 'dist/remote-plugin.tgz')
const archiveBytes = await readFile(sourceArchive)
const remote = JSON.parse((await execute('tar', ['-xOzf', sourceArchive, 'package/package.json'])).stdout)
const installations = process.argv.slice(2)
assert.equal(installations.length, versions.remote.length, 'Supply one isolated npm prefix per supported runtime.')
const testedVersions = new Set()

for (const prefix of installations) {
  const cli = join(resolve(prefix), 'node_modules/@deepseek-ai/dsh/lib/bin.js')
  const version = (await execute(process.execPath, [cli, '--version'])).stdout.trim()
  assert(versions.remote.includes(version))
  assert(!testedVersions.has(version), 'Each supported native runtime must be tested once')
  testedVersions.add(version)
  const { evaluatePluginCompatibility } = await import(pathToFileURL(join(resolve(prefix), 'node_modules/@deepseek-ai/dsh-app-boot/lib/index.js')))
  for (const candidate of versions.remote) {
    assert.equal(evaluatePluginCompatibility(remote, {}, candidate), undefined, `Remote engines must admit ${candidate}`)
    assert.equal(evaluatePluginCompatibility(local, {}, candidate) === undefined, !['0.2.1-rc.2', '0.2.1-rc.3'].includes(candidate), 'Local admission starts at 0.2.1-rc.5 for reviewed remote releases')
  }
  for (const candidate of ['0.2.1-rc.1', '0.2.1-rc.4', '0.2.2-alpha.2', '0.2.2', '0.3.0', '0.4.0-alpha.2', '0.4.0']) assert(evaluatePluginCompatibility(remote, {}, candidate), 'Untested releases must be rejected')
  const root = await mkdtemp(join(tmpdir(), `dsh-connections-compat-${version}-`))
  const archive = join(root, createHash('sha256').update(archiveBytes).digest('hex') + '.tgz')
  await writeFile(archive, archiveBytes, { mode: 0o600 })
  const env = Object.fromEntries(['HOME', 'USER', 'LOGNAME', 'PATH', 'TMPDIR', 'LANG', 'LC_ALL', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS'].filter(key => process.env[key] !== undefined).map(key => [key, process.env[key]]))
  env.DSH_HOME = join(root, 'home')
  env.DSH_AGENTS_HOME = join(root, 'agents')
  const installEnv = { ...env, pnpm_config_package_import_method: 'copy' }
  for (const path of [env.DSH_HOME, env.DSH_AGENTS_HOME]) await mkdir(path, { mode: 0o700 })
  let child
  let handle
  let browser
  let stopSurface
  let passed = false
  try {
    console.log(`${version}: installing the checked remote archive in an isolated profile.`)
    const installed = await execute(process.execPath, [cli, 'plugin', '--profile', 'web', 'add', '--save-exact', archive], { cwd: root, env: installEnv, timeout: 300000, maxBuffer: 4 * 1024 * 1024 })
    await writeFile(join(root, 'install.log'), installed.stdout + installed.stderr, { mode: 0o600 })
    handle = await open(join(root, 'service.log'), 'w', 0o600)
    child = spawn(process.execPath, [cli, '--profile', 'web', '--host', '127.0.0.1', '--port', '0', '--no-open'], { cwd: root, env, stdio: ['ignore', handle.fd, handle.fd] })
    let launch
    for (let attempt = 0; attempt < 1200; attempt++) {
      launch = (await readFile(join(root, 'service.log'), 'utf8')).match(/^dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)$/m)?.[1]
      if (launch) break
      if (child.exitCode !== null) throw new Error(`Native ${version} exited; inspect private log in ${root}`)
      await pause(100)
    }
    assert(launch, `Native ${version} did not become ready; inspect private log in ${root}`)
    const origin = new URL(launch).origin
    async function authenticate(phase) {
      // The launch line can precede completion of the first profile load.
      // Identify the phase on timeout without logging the owner URL.
      const login = await fetch(launch, { redirect: 'manual', signal: AbortSignal.timeout(30_000) })
        .catch(error => { throw new Error(`Native ${version} ${phase} authentication failed (${error.name})`) })
      assert.equal(login.status, 303)
      const expected = 'dsh-auth-' + createHash('sha256').update(new URL(origin).host).digest('base64url') + '='
      const value = login.headers.getSetCookie().find(value => value.startsWith(expected))?.split(';')[0]
      assert(value)
      return value
    }
    let cookie = await authenticate('startup')
    async function post(path, body, signal) {
      // Cold inventory reads resolve metadata for every installed module. Keep
      // the ordinary deadline for workspace requests and all mutations.
      const deadline = AbortSignal.timeout(path === '/api/pluginManager/listPlugins' ? 60_000 : 20_000)
      const response = await fetch(new URL(path, origin), {
        method: 'POST', redirect: 'error', headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify(body), signal: signal ? AbortSignal.any([deadline, signal]) : deadline,
      }).catch(error => {
        if (deadline.aborted) throw new Error(`Native ${version} timed out on ${path} ${body.op ?? ''}`)
        throw error
      })
      assert.equal(response.status, 200, `Native ${version} returned HTTP ${response.status} for ${path} ${body.op ?? ''}`)
      return response.json()
    }
    async function rpc(method, args, service = 'pluginManager') {
      const response = await post(`/api/${service}/${method}`, { type: 'client-request', rpcId: randomUUID(), method: `${service}/${method}`, payload: { args } })
      assert.equal(response.result?.ok, true)
      return response.result.value
    }
    async function workspace(request, signal) {
      const response = parseWorkspaceResponse(request.op, await post(WORKSPACE_ENDPOINT, request, signal))
      if (!response.ok) throw Object.assign(new Error(response.error.message), { code: response.error.code })
      return response.value
    }
    async function uiPreferences() {
      const { namespaces } = await rpc('describe', {}, 'settings')
      return namespaces.filter(row => ['locale', 'ui-theme', 'ui-chat', 'ui-conversation', 'ui-settings'].includes(row.ns))
        .map(({ ns, value, user }) => ({ ns, value, user }))
    }
    const entries = (await rpc('listPlugins', {})).filter(row => row.moduleName === local.name)
    assert.equal(entries.length, 1)
    assert.equal(entries[0].enabled, true)
    const installedClient = join(env.DSH_HOME, 'profiles/web/node_modules', local.name, 'dist/client.js')
    assert.equal((await stat(installedClient)).nlink, 1, 'A live client must not share HMR file metadata with other profiles')
    const expectedClient = await readFile(installedClient)
    await rm(installedClient)
    const repairArchive = archive.replace(/\.tgz$/, '-repair-' + randomUUID() + '.tgz')
    await writeFile(repairArchive, archiveBytes, { mode: 0o600 })
    const repaired = await execute(process.execPath, [cli, 'plugin', '--profile', 'web', 'add', '--save-exact', repairArchive], { cwd: root, env: installEnv, timeout: 300000, maxBuffer: 4 * 1024 * 1024 })
    await writeFile(join(root, 'repair.log'), repaired.stdout + repaired.stderr, { mode: 0o600 })
    assert.deepEqual(await readFile(installedClient), expectedClient, 'Native same-byte repair must restore missing package bytes')
    assert.equal((await stat(installedClient)).nlink, 1, 'Repaired clients must retain independent file metadata')
    // Production maintenance authenticates afresh after CLI writes. Match that
    // boundary instead of reusing a pre-install owner session in this fixture.
    cookie = await authenticate('post-repair')
    assert.equal((await rpc('setPluginEnabled', { id: entries[0].entryId, enabled: true })).application, 'applied')
    // As in managed activation, retry observations only. An applied configuration
    // change can still have a pending runtime, or a dependency that failed.
    const deadline = Date.now() + 10_000
    for (;;) {
      const active = (await rpc('listPlugins', {})).filter(row => row.moduleName === local.name)
      assert.equal(active.length, 1)
      assert.equal(active[0].entryId, entries[0].entryId)
      assert.equal(active[0].enabled, true)
      if (active[0].fiberPhase === 'active') break
      assert(['pending', 'loading'].includes(active[0].fiberPhase) && Date.now() < deadline, `Native ${version} did not activate after repair`)
      await pause(250)
    }
    // CLI maintenance, the connected workspace and the guest browser each
    // exchange the launch URL independently in the production connection flow.
    cookie = await authenticate('workspace')
    const catalog = await post('/api/connections/workspaces', { op: 'catalog', protocol: WORKSPACE_PROTOCOL })
    assert.equal(catalog.ok, true)
    // Protocol 3 bootstraps the child from its parent's presentation before any
    // native Locale/Theme service can select remote UI preferences.
    let presentation = { locale: 'en', theme: {
      preference: 'light', fontSize: 14, codeFontSize: 11, terminalFontSize: 13,
      textFontFamily: '', codeFontFamily: '', terminalFontFamily: '',
    }, tokens: {}, general: {
      transcriptView: 'standard', collapseTiming: 'completion', performanceUsage: 'compact',
      linkOpening: 'sidebar', busyEnter: 'queue', developerTools: false,
    } }
    const view = await post('/api/connections/workspaces', { op: 'openView', protocol: WORKSPACE_PROTOCOL, clientId: randomUUID(), presentation })
    assert.equal(view.ok, true)
    assert.equal(view.value.protocol, WORKSPACE_PROTOCOL)
    assert.deepEqual(await workspace({ op: 'surfaceSnapshot', channel: view.value.channel }), { nativeVersion: version, presentation })
    if (process.env.DSH_QA_BROWSER === '1') {
      const { chromium, expect } = await import('@playwright/test')
      const previousPreferences = await uiPreferences()
      const externalActions = []
      let revision = view.value.revision
      stopSurface = bindViewSurfaceParent({ channel: view.value.channel, endpoint: workspace,
        getRevision: () => revision, getPresentation: () => presentation,
        perform: async action => { externalActions.push(action); throw new Error('No login action is expected in this fixture') },
      })
      browser = await chromium.launch({ headless: true })
      const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1000, height: 760 } })
      const login = await context.request.get(launch, { maxRedirects: 0 })
        .catch(() => { throw new Error(`Native ${version} browser authentication failed`) })
      assert.equal(login.status(), 303)
      assert.equal(login.headers().location, './')
      const page = await context.newPage()
      // Preserve renderer diagnostics even when a missing root causes the
      // first assertion to time out. Keep the owner's URL and channel private.
      const errors = []
      page.on('pageerror', error => {
        const name = error.name === 'SlotAssemblyError' ? 'SlotAssemblyError' : 'page error'
        console.error(`Native ${version}: ${name} in the embedded document`)
        errors.push(name)
      })
      const document = await page.goto(origin + '/#connections-view=' + view.value.channel)
        .catch(() => { throw new Error(`Native ${version} guest document failed to load`) })
      assert.equal(document?.status(), 200, `Native ${version} guest document returned HTTP ${document?.status()}`)
      await expect(page.locator('.dc-embedded-layout')).toBeVisible({ timeout: 30000 })
      const preview = page.getByRole('button', { name: 'Continue', exact: true })
      if (await preview.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) await preview.click()
      const welcome = page.getByRole('dialog', { name: 'Get started', exact: true })
      if (await welcome.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) await welcome.getByRole('button', { name: 'Close', exact: true }).click()
      revision = (await workspace({ op: 'navigate', channel: view.value.channel, requestId: randomUUID(), target: { kind: 'pick' } })).revision
      const picker = page.getByRole('dialog', { name: /^(Select Workspace Directory|Select folder)$/ })
      await expect(picker).toBeVisible({ timeout: 30000 })
      await expect.poll(async () => {
        const presented = await workspace({ op: 'viewState', channel: view.value.channel })
        return presented.presentedRevision
      }, { timeout: 15000 }).toBe(revision)
      const project = join(root, 'project')
      await mkdir(project)
      await writeFile(join(project, 'README.md'), '# Remote compatibility fixture\n')
      await picker.getByRole('button', { name: 'Edit path', exact: true }).click()
      const editor = picker.getByRole('textbox', { name: 'Edit path', exact: true })
      await editor.fill(project)
      await editor.press('Enter')
      await expect(editor).toHaveCount(0)
      await picker.getByRole('button', { name: 'Open', exact: true }).click()
      await expect(picker).toBeHidden({ timeout: 30_000 })
      await expect.poll(async () => {
        const state = await post('/api/connections/workspaces', { op: 'viewState', channel: view.value.channel })
        return state.value?.sessionId
      }, { timeout: 30000 }).toBeTruthy()
      revision = (await workspace({ op: 'navigate', channel: view.value.channel, requestId: randomUUID(), target: { kind: 'settings' } })).revision
      const settings = page.locator('[data-shortcut-modal="settings"]').filter({ has: page.locator('[data-slot="settings.header"]') })
      // Native onboarding belongs to the sidebar and can first mount when this
      // remote document exposes Settings. Complete that same first-use flow.
      if (await preview.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) await preview.click()
      if (await welcome.waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)) await welcome.getByRole('button', { name: 'Close', exact: true }).click()
      const launcher = page.getByRole('button', { name: 'Open settings', exact: true })
      await expect.poll(async () => await settings.isVisible() || await launcher.isVisible(), { timeout: 30000 }).toBe(true)
      if (!await settings.isVisible()) await launcher.click()
      await expect(settings).toBeVisible({ timeout: 30000 })
      await settings.getByRole('navigation').getByRole('button', { name: 'Models', exact: true }).click()
      await expect(settings.getByRole('navigation').getByRole('button', { name: 'Models', exact: true })).toHaveAttribute('aria-current', 'true')
      if (!version.startsWith('0.2.')) {
        await settings.getByRole('button', { name: 'Permissions and privacy', exact: true }).click()
        await expect(settings.getByText('Default session permission', { exact: true })).toBeVisible()
        await expect(settings.getByText('Upload session log when using the official model API', { exact: true })).toBeVisible()
      } else {
        await settings.getByRole('button', { name: 'Built-in plugins', exact: true }).click()
        await expect(settings.getByRole('searchbox', { name: 'Search plugins', exact: true })).toBeVisible()
        await expect(settings.getByText('Global plugins', { exact: true })).toBeVisible()
      }
      presentation = { ...presentation, locale: 'zh', theme: { ...presentation.theme, preference: 'dark', fontSize: 18 } }
      await expect(page.locator('html')).toHaveAttribute('lang', /^zh/, { timeout: 15000 })
      await expect(page.locator('body')).toHaveAttribute('data-ds-dark-theme', '')
      assert.deepEqual(await uiPreferences(), previousPreferences, 'Parent presentation must not write remote UI preferences')
      assert.deepEqual(externalActions, [], 'The fixture never opens an external sign-in flow')
      assert.deepEqual(errors, [], 'The embedded native UI must load without page errors')
      stopSurface()
      stopSurface = undefined
      await browser.close()
      browser = undefined
      console.log(`${version}: embedded browser, native directory picker, presentation acknowledgement, session selection, Models, version-specific Settings and parent-owned Locale/Theme without remote preference writes passed.`)
    }
    assert.equal((await post('/api/connections/workspaces', { op: 'closeView', channel: view.value.channel })).ok, true)
    assert.equal(child.exitCode, null)
    console.log(`${version}: native compatibility evaluator, isolated install, startup, same-archive repair, activation, catalog and view protocol passed.`)
    passed = true
  } catch (error) {
    // Native errors may contain owner launch URLs. Keep subprocess output private.
    if (error.stdout !== undefined || error.stderr !== undefined) {
      await writeFile(join(root, 'failure.log'), String(error.stdout ?? '') + String(error.stderr ?? ''), { mode: 0o600 })
      throw new Error(`Native ${version} CLI failed; inspect private log in ${root}`)
    }
    throw error
  } finally {
    stopSurface?.()
    await browser?.close()
    child?.kill('SIGTERM')
    if (child) for (let attempt = 0; attempt < 100 && child.exitCode === null; attempt++) await pause(50)
    if (child?.exitCode === null) child.kill('SIGKILL')
    await handle?.close()
    if (passed) await rm(root, { recursive: true, force: true })
  }
}
