import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reportDisagreements } from '../scripts/compat/html-suite.mjs'

test('report disagreements read each result a constant number of times', () => {
  let reads = 0
  const row = (example, engine, reportClass) => ({ engine, reportClass, diagnostics: [{ code: engine }], get example() { reads++; return example } })
  const examples = Array.from({ length: 200 }, (_, example) => ({ example, section: 's' }))
  const rows = ['javascript', 'php'].flatMap(engine => examples.map(({ example }) => row(example, engine, engine === 'php' && example === 7 ? 'names-loss' : 'clean')))
  assert.deepEqual(reportDisagreements(examples, rows), [{ example: 7, section: 's', classes: { javascript: 'clean', php: 'names-loss' }, codes: { javascript: ['javascript'], php: ['php'] } }])
  assert.ok(reads <= rows.length * 2, `${reads} reads for ${rows.length} rows`)
})
