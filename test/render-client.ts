import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'

/** Compile the same CSS Modules and inline artwork used in browser builds.
 * Keep React external so the test renderer and the controls share hooks. */
export async function renderClientModule<T>(entry: string): Promise<T> {
  const require = createRequire(import.meta.url)
  const { workspacePrimitives } = await import(new URL('../scripts/native-contracts.mjs', import.meta.url).href)
  const result = await build({
    entryPoints: [entry], platform: 'node', bundle: true, format: 'cjs', jsx: 'automatic',
    write: false, outdir: 'dist', loader: { '.css': 'local-css' }, external: ['react', 'react-dom'],
    plugins: [{ name: 'inline-artwork', setup(build) {
      build.onResolve({ filter: /^(@deepseek-ai\/dsh-client-ui-primitives|\.\/icons\/index\.tsx)$/ },
        () => ({ path: 'icons', namespace: 'artwork' }))
      build.onLoad({ filter: /.*/, namespace: 'artwork' }, () => ({
        contents: workspacePrimitives(readFileSync(require.resolve('@deepseek-ai/dsh-client-ui-primitives'), 'utf8')),
        resolveDir: process.cwd(),
      }))
    } }],
  })
  const module = { exports: {} as T }
  new Function('module', 'require', result.outputFiles.find(file => file.path.endsWith('.js'))!.text)(module, require)
  return module.exports
}
