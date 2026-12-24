// Read declarations without executing code from a candidate Harness installation.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'

const read = path => readFileSync(path, 'utf8')
const base = new URL('../', import.meta.url)
const files = (dir, suffix) => readdirSync(dir, { recursive: true }).filter(file => file.endsWith(suffix)).sort()
const inventory = read(new URL('docs/native-ui.md', base))
const client = new URL('src/client/', base)
const uncovered = files(client, '.tsx').map(file => file.replaceAll('\\', '/')).filter(file => !inventory.includes('`' + file + '`'))
console.log('Unlisted client TSX files:', uncovered.join(', ') || 'none')
const [before, after] = process.argv.slice(2)
if (!before && !after) process.exit(uncovered.length ? 1 : 0)
if (!before || !after) throw new Error('Expected two @deepseek-ai directories')

function inspect(scope) {
  const entries = new Map()
  const packages = ['sidebar', 'workspace', 'layout', 'settings', 'settings-account', 'slots', 'sidebar-browser', 'primitives']
  for (const name of packages) {
    const root = join(scope, 'dsh-client-ui-' + name)
    const manifest = join(root, 'package.json')
    const types = join(root, 'lib/types')
    if (!existsSync(manifest) || !existsSync(types)) {
      console.warn('Missing declarations:', root)
      process.exitCode = 1
      continue
    }
    const pkg = JSON.parse(read(manifest))
    if (pkg.name !== '@deepseek-ai/dsh-client-ui-' + name) throw new Error('Unexpected package at ' + root)
    console.log(name, pkg.version)
    for (const file of files(types, '.d.ts')) {
      const path = join(types, file)
      const text = read(path)
      const barrel = ['index.d.ts', 'client/index.d.ts'].includes(relative(types, path).replaceAll('\\', '/'))
      if (!barrel && !/interface Slot(Factory)?Map/.test(text)) continue
      const ast = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
      function visit(node) {
        if (ts.isInterfaceDeclaration(node) && ['SlotMap', 'SlotFactoryMap'].includes(node.name.text)) {
          for (const member of node.members) {
            if (!member.name || !ts.isStringLiteralLike(member.name)) continue
            entries.set(name + (node.name.text === 'SlotMap' ? ' slot ' : ' factory ') + member.name.text, member.getText(ast).replace(/\s+/g, ' '))
          }
        }
        if (barrel && ts.isExportDeclaration(node) && !node.isTypeOnly && node.exportClause && ts.isNamedExports(node.exportClause)) {
          for (const item of node.exportClause.elements) {
            if (!item.isTypeOnly && !item.name.text.startsWith('Icon')) entries.set(name + ' re-export ' + item.name.text, 'value')
          }
        }
        ts.forEachChild(node, visit)
      }
      visit(ast)
    }
  }
  return entries
}

const old = inspect(before)
const next = inspect(after)
if (process.exitCode) throw new Error('Incomplete package inputs. Supply all eight UI packages before comparing.')
for (const key of [...new Set([...old.keys(), ...next.keys()])].sort()) {
  if (old.get(key) !== next.get(key)) console.log(!old.has(key) ? '+' : !next.has(key) ? '-' : '~', key)
}
if (uncovered.length) process.exitCode = 1
