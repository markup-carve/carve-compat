import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkCase } from '../scripts/compat/check.mjs'
import { exportForeign, readForeign } from '../scripts/compat/tools.mjs'

test('the first of several Markdown reference definitions wins', async () => {
  const { ast, html } = await readForeign('mdast', '[x][a] ![y][A]\n\n[a]: /first "one"\n[a]: /second "two"\n\n> [A]: /third\n')
  assert.match(html, /href="\/first"/)
  const [link, , image] = ast.children[0].children
  assert.deepEqual([link.href, link.title, image.src], ['/first', 'one', '/first'])
  assert.match(exportForeign('mdast', ast).source, /\[x\]\(\/first "one"\)/)
})

test('an empty Markdown code fence stays empty', async () => {
  const { ast, html } = await readForeign('mdast', '```\n```\n')
  assert.equal(html, '<pre><code></code></pre>')
  assert.equal(ast.children[0].content, '')
  assert.equal((await readForeign('mdast', '```\nx\n```\n')).ast.children[0].content, 'x\n')
  assert.equal((await checkCase('mdast', { id: 'demo', markdown: '```\n```\n', carve: '```\n```\n' })).status, 'passed')
})
