import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runCommonmarkSpec, validateDeclarations, validateSpec } from '../scripts/compat/commonmark-spec.mjs'
import { loadDjotDeclarations, runDjotTests, validateDjotTests } from '../scripts/compat/djot-tests.mjs'
import { reportDisagreements } from '../scripts/compat/html-suite.mjs'
import { validateHtmlSuite } from '../scripts/compat/validate-html-suite.mjs'

test('report validation recomputes every status from the stored HTML', () => {
  const { examples } = validateDjotTests()
  for (const [report, options] of [
    [runCommonmarkSpec(['javascript']), { label: 'CommonMark', examples: validateSpec(), differences: validateDeclarations(), sourceKey: 'markdown' }],
    [runDjotTests(['javascript']), { label: 'Djot', examples, differences: loadDjotDeclarations(examples).differences, sourceKey: 'source' }],
  ]) {
    validateHtmlSuite(report, options)
    for (const status of ['match', 'declared']) {
      const row = report.rows.find(r => r.status === status), { carveHtml } = row
      row.carveHtml = '<p>wrong</p>'
      assert.throws(() => validateHtmlSuite(report, options), { message: new RegExp(`^${options.label} javascript example ${row.example}: status contradicts the stored HTML`) })
      row.carveHtml = carveHtml
    }
  }
})

test('report disagreements read each result a constant number of times', () => {
  let reads = 0
  const row = (example, engine, reportClass) => ({ engine, reportClass, diagnostics: [{ code: engine }], get example() { reads++; return example } })
  const examples = Array.from({ length: 200 }, (_, example) => ({ example, section: 's' }))
  const rows = ['javascript', 'php'].flatMap(engine => examples.map(({ example }) => row(example, engine, engine === 'php' && example === 7 ? 'names-loss' : 'clean')))
  assert.deepEqual(reportDisagreements(examples, rows), [{ example: 7, section: 's', classes: { javascript: 'clean', php: 'names-loss' }, codes: { javascript: ['javascript'], php: ['php'] } }])
  assert.ok(reads <= rows.length * 2, `${reads} reads for ${rows.length} rows`)
})
