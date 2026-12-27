import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkCase, validateAst } from '../scripts/compat/check.mjs'
import { applyDeclaration, compareHtml } from '../scripts/compat/commonmark-spec.mjs'
import { context, fromHast, parseHtml, semantics } from '../scripts/compat/trees.mjs'
import { exportForeign } from '../scripts/compat/tools.mjs'

const read = (html, options) => {
  const ctx = context('hast'), ast = fromHast(parseHtml(html), ctx, options)
  return { ast, node: ast.children[0], losses: ctx.diagnostics.filter(d => ['dropped', 'degraded'].includes(d.fidelity)) }
}
const cell = html => read(`<table><tr><td>${html}</td></tr></table>`).node.rows[0].cells[0]
const word = value => ({ type: 'text', value })
const paragraph = value => ({ type: 'paragraph', children: [word(value)] })

test('attributes of the nested code element are reported as dropped', async () => {
  const html = '<pre><code id="keep" class="language-js extra" data-x="1">x\n</code></pre>'
  const { node, losses } = read(html)
  assert.deepEqual(node, { type: 'code_block', content: 'x\n', lang: 'js' })
  assert.deepEqual(losses.map(d => [d.path, d.fidelity]), ['id', 'className', 'data-x'].map(key => [`/children/0/children/0/properties/${key}`, 'dropped']))
  await assert.rejects(checkCase('hast', { id: 'demo', html, carve: '```js\nx\n```\n' }), /unreported subset loss/)
  assert.deepEqual(read('<pre id="kept"><code class="language-js">x\n</code></pre>').losses, [])
  assert.deepEqual(read('<pre><code class="highlight language-js" data-lang="js">x\n</code></pre>', { generated: true }).losses, [])
})

test('visible content beside the nested code element is reported as dropped', async () => {
  const html = '<pre>before<code>x\n</code>after<b>!</b></pre>'
  assert.deepEqual(read(html).losses.map(d => [d.path, d.fidelity]), [0, 2, 3].map(i => [`/children/0/children/${i}`, 'dropped']))
  await assert.rejects(checkCase('hast', { id: 'demo', html, carve: '```\nx\n```\n' }), /unreported subset loss/)
  assert.deepEqual(read('<pre> <code>x\n</code>\n</pre>').losses, [])
})

test('nested table cells are mapped once and report each loss once', () => {
  const depth = 12
  const { ast, losses } = read('<table><tr><td>'.repeat(depth) + '<p><kbd>x</kbd></p>' + '</td></tr></table>'.repeat(depth))
  validateAst(ast)
  assert.equal(losses.length, 1)
})

test('authored attribute names never act as AST fields', async () => {
  for (const key of ['order', 'pos', 'delim', 'type']) {
    assert.equal(compareHtml(`<p ${key}="text">x</p>`, `<p ${key}="text">x</p>`).status, 'match', key)
    assert.equal(compareHtml(`<p ${key}="text">x</p>`, `<p ${key}="other">x</p>`).status, 'mismatch', key)
    assert.equal(semantics(read(`<p ${key}="text">x</p>`).ast).children[0].attrs.keyValues[key], 'text')
  }
  await assert.rejects(checkCase('hast', { id: 'demo', html: '<p order="a">x</p>', carve: '{order=b}\nx\n' }), /foreign AST mapping/)
})

test('unsupported markup on the Carve side is never a match', () => {
  for (const tag of ['kbd', 'small']) assert.equal(compareHtml('<p>text</p>', `<p><${tag}>text</${tag}></p>`).status, 'mismatch')
  const difference = { id: 'image', normalization: 'unwrap-lone-image-paragraph' }
  const comparison = compareHtml('<p><img src="a.png" alt="a"></p>', '<img src="a.png" alt="a"><!--lost-->')
  assert.deepEqual(applyDeclaration({ ...comparison, actual: comparison.expected }, difference).declaration, { id: 'image', insufficient: true })
})

test('HTML comparison keeps the final line break of code blocks', () => {
  const bare = '<pre><code>x</code></pre>', terminated = '<pre><code>x\n</code></pre>'
  for (const options of [{}, { expectedGenerated: true }]) {
    assert.equal(compareHtml(bare, bare, options).status, 'match')
    assert.equal(compareHtml(terminated, bare, options).status, 'mismatch')
    assert.equal(compareHtml(bare, terminated, options).status, 'mismatch')
  }
})

test('block elements are direct children of list items and definitions', () => {
  for (const [html, type] of [['<h2>Title</h2>', 'heading'], ['<hr>', 'thematic_break'], ['<table><tr><td>item</td></tr></table>', 'table'], ['<dl><dt>t</dt><dd>d</dd></dl>', 'definition_list']]) {
    const item = read(`<ul><li>${html}</li></ul>`), definition = read(`<dl><dt>t</dt><dd>lead ${html}</dd></dl>`)
    validateAst(item.ast)
    assert.deepEqual(item.node.items[0].children.map(n => n.type), [type])
    validateAst(definition.ast)
    assert.deepEqual(definition.node.items[1].children.map(n => n.type), ['paragraph', type])
  }
})

test('table cells keep attributed paragraphs and wrap loose text beside blocks', () => {
  const html = '<table><tr><td><p id="a">ok</p></td></tr></table>', { ast } = read(html)
  validateAst(ast)
  assert.deepEqual(ast.children[0].rows[0].cells[0].blocks, [{ ...paragraph('ok'), attrs: { id: 'a' } }])
  assert.match(exportForeign('hast', ast).source, /<td><p id="a">ok<\/p><\/td>/)
  assert.deepEqual(cell('<p>ok</p>').children, [word('ok')])
  assert.deepEqual(cell('lead <em>x</em><p>ok</p><section>b</section><section>c</section>').blocks, [
    { type: 'paragraph', children: [word('lead '), { type: 'emphasis', children: [word('x')] }] }, paragraph('ok'), paragraph('b'), paragraph('c'),
  ])
})
