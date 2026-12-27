import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateAst } from '../scripts/compat/check.mjs'
import { toPandoc } from '../scripts/compat/pandoc.mjs'
import { carveAst, exportForeign, readForeign } from '../scripts/compat/tools.mjs'
import { context, semantics } from '../scripts/compat/trees.mjs'

const losses = diagnostics => diagnostics.filter(d => ['dropped', 'degraded'].includes(d.fidelity))
async function roundTrip(tool, ast) {
  const exported = exportForeign(tool, ast)
  assert.deepEqual(losses(exported.diagnostics), [], tool)
  assert.deepEqual(semantics((await readForeign(tool, exported.source)).ast), semantics(ast), tool)
  return exported.source
}

test('soft wraps keep the word boundary in every exporter', async () => {
  const ast = carveAst('one\ntwo *b*\n/e/\n')
  assert.equal(await roundTrip('hast', ast), '<p>one\ntwo <strong>b</strong>\n<em>e</em></p>')
  assert.equal(await roundTrip('mdast', ast), 'one\ntwo **b**\n*e*\n')
  assert.equal(await roundTrip('commonmark', ast), 'one\ntwo **b**\n*e*\n')
  assert.equal(await roundTrip('djot', ast), 'one\ntwo *b*\n_e_\n')
  const ctx = context('pandoc')
  assert.deepEqual(toPandoc(carveAst('one\ntwo\n'), [1, 23], ctx).blocks, [{ t: 'Para', c: [{ t: 'Str', c: 'one' }, { t: 'SoftBreak' }, { t: 'Str', c: 'two' }] }])
  assert.deepEqual(losses(ctx.diagnostics), [])
})

test('text after a soft wrap never starts a Markdown block', async () => {
  const word = value => ({ type: 'text', value })
  for (const start of ['- x', '1. x', '# x', '> x', '---', '===', '```']) {
    const ast = { type: 'document', srcByteLength: 0, children: [{ type: 'paragraph', children: [word('one'), { type: 'soft_break' }, word(start)] }] }
    validateAst(ast)
    for (const tool of ['mdast', 'djot']) await roundTrip(tool, ast)
  }
})

test('unsupported nodes keep the word boundary of a soft wrap in their fallback text', () => {
  const ast = { type: 'document', srcByteLength: 0, children: [{ type: 'paragraph', children: [{ type: 'highlight', children: [{ type: 'text', value: 'a' }, { type: 'soft_break' }, { type: 'text', value: 'b' }] }] }] }
  validateAst(ast)
  assert.equal(exportForeign('mdast', ast).source, 'a b\n')
})

test('the Djot hard-break workaround covers notes and keeps their structure', async () => {
  assert.equal(await roundTrip('djot', carveAst('one[^1]\n\n[^1]: first\\\n  second\n')), 'one[^1]\n\n[^1]: first\\\n      second\n')
  await roundTrip('djot', carveAst('one\\\ntwo[^1] and[^b]\n\n[^1]: note *b*\n\n  second\n\n  - a\n  - b\n\n[^b]: other\n'))
  await roundTrip('djot', { type: 'document', srcByteLength: 0, children: [
    { type: 'paragraph', children: [{ type: 'text', value: 'a' }, { type: 'hard_break' }, { type: 'footnote_ref', label: 'n' }] },
    { type: 'footnote', label: 'n', children: [{ type: 'code_block', content: 'x\n  y\n\nz\n' }] },
  ] })
})

test('HTML lists export a zero start and keep paragraphs of nested blocks', async () => {
  assert.equal(await roundTrip('hast', carveAst('0. zero\n1. one\n')), '<ol start="0"><li>zero</li><li>one</li></ol>')
  assert.equal(await roundTrip('hast', carveAst('- > quote\n')), '<ul><li><blockquote><p>quote</p></blockquote></li></ul>')
  assert.equal(await roundTrip('hast', carveAst('- a\n  - b\n')), '<ul><li>a<ul><li>b</li></ul></li></ul>')
})
