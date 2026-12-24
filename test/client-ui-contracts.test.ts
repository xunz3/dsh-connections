import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { renderClientModule } from './render-client.js'

const { Button, StateDot, UiStyles, relativeTime } = await renderClientModule<typeof import('../src/client/ui/index.js')>('src/client/ui/index.tsx')

test('row atoms share one control stylesheet at the view boundary', () => {
  const controls = Array.from({ length: 200 }, (_, i) => createElement('div', { key: i },
    createElement(Button, { variant: 'outline' }, 'Action'), createElement(StateDot, { state: 'done' })))
  const html = renderToStaticMarkup(createElement('div', null, createElement(UiStyles), ...controls))
  assert.equal((html.match(/<style/g) ?? []).length, 1)
  assert.equal((html.match(/data-state="done"/g) ?? []).length, 200)
})

test('relative-time buckets retain native boundaries using the bundled native formatter', () => {
  const minute = 60_000, day = 86_400_000
  for (const [age, unit, n] of [[-1, 'now', 0], [minute - 1, 'now', 0], [minute, 'minutes', 1],
    [60 * minute, 'hours', 1], [day, 'days', 1], [30 * day, 'months', 1], [365 * day, 'years', 1]] as const) {
    assert.deepEqual(relativeTime(1000, 1000 + age), { unit, n })
  }
})
