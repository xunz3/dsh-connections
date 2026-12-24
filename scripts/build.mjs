import { composeNativeSettings } from './native-settings.mjs'
import { build } from 'esbuild'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertNativeShortcutRegistry } from './native-shortcuts.mjs'
import { workspacePrimitives, assertNativeSettingsSlots, nativeSettingsPackages } from './native-contracts.mjs'
import { createHash } from 'node:crypto'

const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
const { name } = manifest
const versions = JSON.parse(await readFile(new URL('../src/shared/harness-versions.json', import.meta.url), 'utf8'))
const nativeContentReleases = {
  rc2: { version: '0.2.1-rc.2', settings: 'native-settings-rc2', account: 'native-account-rc2' },
  rc3: { version: '0.2.1-rc.3', settings: 'native-settings-rc3', account: 'native-account-rc3' },
  rc5: { version: '0.2.1-rc.5', settings: '@deepseek-ai/dsh-client-ui-settings', account: '@deepseek-ai/dsh-client-ui-settings-account' },
  v022: { version: '0.2.2-rc.5', settings: 'native-settings-022', account: 'native-account-022', separate: true },
  v030: { version: '0.3.0-rc.4', settings: 'native-settings-030', account: 'native-account-030', separate: true },
}
if (JSON.stringify(Object.values(nativeContentReleases).map(release => release.version)) !== JSON.stringify(versions.remote)) {
  throw new Error('Every admitted remote release needs reviewed native contract inputs')
}
if (manifest.engines.dsh !== versions.localRange) throw new Error('The local engine must match the reviewed Harness contract boundary')
const shortcutsManifest = JSON.parse(await readFile(new URL(import.meta.resolve('@deepseek-ai/dsh-client-shortcuts/package.json')), 'utf8'))
if (versions.local !== shortcutsManifest.version) throw new Error('The native shortcuts adapter must target its exact tested Harness version')
assertNativeShortcutRegistry(await readFile(new URL(import.meta.resolve('@deepseek-ai/dsh-client-shortcuts/client')), 'utf8'))
const integrity = value => `sha512-${createHash('sha512').update(value).digest('base64')}`
const nativeInputs = {
  schema: 2, packages: [], adapters: [],
  boundaries: {
    clientRuntimeImports: 'forbidden',
    settingsFactory: 'constructor-only-owned-store',
    accountFactory: 'none-public-slot-delegation',
    shortcuts: 'private-content-and-settings-resolvers',
    settingsIcon: 'native-owned',
  },
}
const settingsSources = {}
const groupedSources = {}
const groupedProviders = ['native-models-030', 'native-permission-030', 'native-session-log-030']
for (const id of ['@deepseek-ai/dsh-client-shortcuts',
  ...Object.values(nativeContentReleases).flatMap(release => [release.settings, release.account]), ...nativeSettingsPackages, ...groupedProviders]) {
  const metadata = JSON.parse(await readFile(new URL(import.meta.resolve(`${id}/package.json`)), 'utf8'))
  const source = await readFile(new URL(import.meta.resolve(`${id}/client`)), 'utf8')
  if (groupedProviders.includes(id)) {
    if (metadata.version !== nativeContentReleases.v030.version) throw new Error(`Unexpected grouped Settings version: ${id}`)
    groupedSources[metadata.name] = source
  }
  if (nativeSettingsPackages.includes(id)) {
    if (metadata.version !== versions.local) throw new Error(`Native Settings must match its tested version: ${id}`)
    settingsSources[id] = source
  }
  for (const release of Object.values(nativeContentReleases)) {
    for (const part of ['settings', 'account']) {
      if (release[part] === id && (metadata.version !== release.version
        || metadata.name !== (part === 'settings' ? '@deepseek-ai/dsh-client-ui-settings' : '@deepseek-ai/dsh-client-ui-settings-account'))) {
        throw new Error(`Native contract input does not match its reviewed version: ${id}`)
      }
    }
  }
  nativeInputs.packages.push({ name: metadata.name, version: metadata.version, clientIntegrity: integrity(source) })
}
assertNativeSettingsSlots(settingsSources, versions.local)
assertNativeSettingsSlots(groupedSources, nativeContentReleases.v030.version)
const primitivesId = '@deepseek-ai/dsh-client-ui-primitives'
const primitivesSource = await readFile(new URL(import.meta.resolve(primitivesId)), 'utf8')
const primitivesMeta = JSON.parse(await readFile(new URL(import.meta.resolve(primitivesId + '/package.json')), 'utf8'))
if (primitivesMeta.version !== versions.local) throw new Error('Workspace primitives must match the reviewed build input')
nativeInputs.packages.push({ name: primitivesId, version: primitivesMeta.version, clientIntegrity: integrity(primitivesSource) })
// Bundle CSS modules once, with the same names used by the compiled controls.
// React stays shared with the Host. No Harness Client dependency is loaded at runtime.
const controlsMeta = JSON.parse(await readFile(new URL(import.meta.resolve('native-controls-030/package.json')), 'utf8'))
if (controlsMeta.name !== primitivesId || controlsMeta.version !== '0.3.0-rc.4') throw new Error('Review the native controls input')
const controls = await build({
  entryPoints: ['src/client/native-controls.js'], bundle: true, platform: 'browser', format: 'esm', jsx: 'automatic',
  external: ['react', 'react-dom'],
  // Older Hosts do not mount the theme sprite. Use the same inline artwork as the sidebar.
  plugins: [{ name: 'inline-artwork', setup(build) {
    build.onResolve({ filter: /^\.\/icons\/index\.tsx$/ }, () => ({ path: primitivesId, external: true }))
  } }],
  outdir: 'dist', loader: { '.css': 'local-css' }, write: false, metafile: true,
})
const controlJs = controls.outputFiles.find(file => file.path.endsWith('.js')).text
const controlCss = controls.outputFiles.find(file => file.path.endsWith('.css')).text
const controlInputs = Object.keys(controls.metafile.inputs).sort()
const controlHash = createHash('sha512')
for (const path of controlInputs) controlHash.update(await readFile(path))
nativeInputs.packages.push({ name: primitivesId, version: controlsMeta.version, clientIntegrity: 'sha512-' + controlHash.digest('base64') })
const workspaceUi = {
  name: 'workspace-primitives',
  setup(build) {
    build.onLoad({ filter: /[/\\]native-controls\.js$/ }, () => ({ contents: controlJs, resolveDir: process.cwd() }))
    build.onResolve({ filter: /^@deepseek-ai\/dsh-client-ui-primitives$/ }, () => ({ path: primitivesId, namespace: 'workspace-ui' }))
    build.onLoad({ filter: /.*/, namespace: 'workspace-ui' }, () => ({ contents: workspacePrimitives(primitivesSource), resolveDir: process.cwd() }))
  },
}
for (const id of ['native-settings.mjs', 'native-shortcuts.mjs', 'native-contracts.mjs']) {
  nativeInputs.adapters.push({ path: `scripts/${id}`, integrity: integrity(await readFile(new URL(id, import.meta.url))) })
}
const nativeInputManifest = JSON.stringify(nativeInputs, null, 2) + '\n'
const contracts = JSON.parse(await readFile(new URL('../src/shared/contracts.json', import.meta.url), 'utf8'))
const contractManifest = JSON.stringify({
  package: name, version: manifest.version, contracts,
  buildInputHarness: versions.local, testedRemoteHarness: versions.remote,
  runtimeAdmission: { local: versions.localRange, remote: versions.remote },
  managedProfile: { owner: name, kind: 'connections-embedded', contract: 1 },
  nativeInputsIntegrity: integrity(nativeInputManifest),
}, null, 2) + '\n'
const uiLicense = await readFile(new URL('./LICENSE', import.meta.resolve('@deepseek-ai/dsh-client-ui-primitives/package.json')))
// Verify the complete emitted graph, including composed Settings source, rather
// than checking only our handwritten import declarations or a few known names.
function assertClientRuntimeImports(result) {
  for (const output of Object.values(result.metafile.outputs)) {
    for (const item of output.imports) {
      if (item.external && (item.path.startsWith('@deepseek-ai/dsh-client') || item.path.startsWith('native-controls-030') || item.path === 'clsx')) throw new Error(`Harness Client runtime imports are forbidden: ${item.path}`)
    }
  }
}
function moduleBundle(source) {
  return `window.__ModuleLoader__.load({id:${JSON.stringify(name)},factory(require){const module={exports:{}};const exports=module.exports;\n${source}\nreturn module.exports;}});\n`
}
// This build owns only this checkout's dist, never a runtime installation.
const outputDirectory = resolve('dist')
if (outputDirectory !== resolve(fileURLToPath(new URL('../dist', import.meta.url)))) throw new Error('Build must run from the repository root')
await rm(outputDirectory, { recursive: true, force: true })
await mkdir('dist', { recursive: true })
await writeFile('dist/native-inputs.json', nativeInputManifest)
await writeFile('dist/contracts.json', contractManifest)
await writeFile('dist/native-ui.LICENSE', uiLicense)
await build({ entryPoints: ['src/host/index.ts'], outdir: 'dist/host', bundle: true, packages: 'external', platform: 'node', format: 'esm', target: 'node22' })
// Local native sidebar/layout providers keep independent ownership.
const client = await build({ entryPoints: ['src/client/index.tsx'], plugins: [workspaceUi], define: { __CONNECTIONS_CONTROL_CSS__: JSON.stringify(controlCss) }, bundle: true, packages: 'external', platform: 'browser', format: 'cjs', target: 'es2022', write: false, metafile: true })
assertClientRuntimeImports(client)
await writeFile('dist/client.js', moduleBundle(client.outputFiles[0].text))

// Only the Settings constructor needs a pre-consumer composition seam. Account
// remains an ordinary native plugin, not an extracted or re-registered factory.
const nativeContent = {
  name: 'native-settings-bootstrap',
  setup(build) {
    build.onResolve({ filter: /^@connections-native\// }, args => {
      const [scope, release, part, extra] = args.path.split('/')
      if (scope !== '@connections-native' || !Object.hasOwn(nativeContentReleases, release)
        || part !== 'settings' || extra !== undefined) throw new Error('Unsupported native content')
      return { path: nativeContentReleases[release].separate ? release : '@connections-native/shared/settings', namespace: 'native-content' }
    })
    build.onLoad({ filter: /.*/, namespace: 'native-content' }, async args => {
      if (nativeContentReleases[args.path]?.separate) {
        const source = await readFile(new URL(import.meta.resolve(`${nativeContentReleases[args.path].settings}/client`)), 'utf8')
        return { contents: composeNativeSettings(source), loader: 'js' }
      }
      const nativeId = '@deepseek-ai/dsh-client-ui-settings'
      const metadata = JSON.parse(await readFile(new URL(import.meta.resolve(`${nativeId}/package.json`)), 'utf8'))
      if (metadata.version !== versions.local) throw new Error('Native Settings must match its exact tested version')
      const source = await readFile(new URL(import.meta.resolve(`${nativeId}/client`)), 'utf8')
      for (const reviewed of Object.values(nativeContentReleases)) {
        if (reviewed.separate) continue
        const input = JSON.parse(await readFile(new URL(import.meta.resolve(`${reviewed.settings}/package.json`)), 'utf8'))
        const inputSource = await readFile(new URL(import.meta.resolve(`${reviewed.settings}/client`)), 'utf8')
        if (input.name !== nativeId || input.version !== reviewed.version
          || inputSource.replaceAll(input.version, '<release>') !== source.replaceAll(metadata.version, '<release>')) {
          throw new Error(`Native Settings releases need separate implementations: ${reviewed.version}`)
        }
      }
      return { contents: composeNativeSettings(source), loader: 'js' }
    })
  },
}
const remoteClient = await build({ entryPoints: ['src/client/remote.ts'], bundle: true, packages: 'external', platform: 'browser', format: 'cjs', target: 'es2022', write: false, metafile: true, plugins: [nativeContent, workspaceUi], define: { __CONNECTIONS_CONTROL_CSS__: JSON.stringify(controlCss) } })
assertClientRuntimeImports(remoteClient)
const remoteHost = await build({ entryPoints: ['src/host/remote.ts'], bundle: true, packages: 'external', platform: 'node', format: 'esm', target: 'node22', write: false })
const staging = await mkdtemp(join(tmpdir(), 'dsh-connections-remote-package-'))
try {
  const root = join(staging, 'package')
  await mkdir(join(root, 'dist/host'), { recursive: true })
  const { devDependencies: _dev, scripts: _scripts, ...runtimeManifest } = manifest
  runtimeManifest.engines = { ...manifest.engines, dsh: versions.remote.join(' || ') }
  runtimeManifest.dependencies = { '@deepseek-ai/schemastery': manifest.dependencies['@deepseek-ai/schemastery'] }
  runtimeManifest.peerDependencies = { '@deepseek-ai/cordis': manifest.peerDependencies['@deepseek-ai/cordis'], '@deepseek-ai/dsh-app-boot': versions.remote.join(' || ') }
  runtimeManifest.dsh = { ...manifest.dsh, client: { ...manifest.dsh.client, inject: [
    '@deepseek-ai/dsh-client-ui-workspace',
    '@deepseek-ai/dsh-api-remotes', '@deepseek-ai/dsh-client-locale', '@deepseek-ai/dsh-client-ui-theme',
    '@deepseek-ai/dsh-api-workspace-controller', '@deepseek-ai/dsh-client-ui-renderer',
    '@deepseek-ai/dsh-client-ui-session',
  ] } }
  runtimeManifest.files = ['assets/logo.svg', 'locale/*.json', 'dist', 'cordis.patch.yml', 'LICENSE', 'NOTICE']
  runtimeManifest.exports = { ...manifest.exports, '.': { default: './dist/host/index.js' } }
  await writeFile(join(root, 'package.json'), JSON.stringify(runtimeManifest, null, 2))
  await writeFile(join(root, 'dist/host/index.js'), remoteHost.outputFiles[0].text)
  await writeFile(join(root, 'dist/client.js'), moduleBundle(remoteClient.outputFiles[0].text))
  await writeFile(join(root, 'LICENSE'), await readFile('LICENSE'))
  await writeFile(join(root, 'NOTICE'), await readFile('NOTICE'))
  await writeFile(join(root, 'dist/native-ui.LICENSE'), uiLicense)
  await writeFile(join(root, 'dist/native-inputs.json'), nativeInputManifest)
  await writeFile(join(root, 'dist/contracts.json'), contractManifest)
  await mkdir(join(root, 'assets'), { recursive: true })
  await mkdir(join(root, 'locale'), { recursive: true })
  await writeFile(join(root, 'assets/logo.svg'), await readFile('assets/logo.svg'))
  for (const locale of ['en', 'zh']) await writeFile(join(root, `locale/${locale}.json`), await readFile(`locale/${locale}.json`))
  await writeFile(join(root, 'dist/native-settings.LICENSE'), await readFile(new URL('./LICENSE', import.meta.resolve('@deepseek-ai/dsh-client-ui-settings/package.json'))))
  await writeFile(join(root, 'cordis.patch.yml'), [
    '- id: ui-settings', "  name: '@deepseek-ai/dsh-client-ui-settings'", '  disabled: true',
    '- id: ui-layout', "  name: '@deepseek-ai/dsh-client-ui-layout'", '  disabled: true',
    // A persistent Host must never wait on a server-side system dialog.
    '- id: directory-picker', "  name: '@deepseek-ai/dsh-host-directory-picker-auto'", '  disabled: true',
    '- insert:',
    '    - id: directory-picker-browse', "      name: '@deepseek-ai/dsh-host-directory-picker-browse'",
    '    - id: ui-directory-picker-browse', "      name: '@deepseek-ai/dsh-client-ui-directory-picker-browse'",
    '    - id: connections', `      name: '${name}'`, '      config:', '        embedded: true', '',
  ].join('\n'))
  execFileSync('tar', ['--sort=name', '--mtime=@0', '--owner=0', '--group=0', '--numeric-owner', '-czf', resolve('dist/remote-plugin.tgz'), '-C', staging, 'package'])
} finally { await rm(staging, { recursive: true, force: true }) }
