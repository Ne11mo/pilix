// The worker is bundled with ?worker&inline. Keep the desktop edition usable from file://.
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve('dist')
let html = await readFile(resolve(root, 'index.html'), 'utf8')
for (const [tag, src] of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/g)) {
  const script = await readFile(resolve(root, src), 'utf8')
  html = html.replace(
    tag,
    () => '<script type="module">' + script.replace(/<\/script/gi, '<\\/script') + '</script>',
  )
}
for (const [tag, src] of html.matchAll(/<link\b[^>]*\bhref="([^"]+\.css)"[^>]*>/g)) {
  const css = await readFile(resolve(root, src), 'utf8')
  html = html.replace(tag, () => '<style>' + css + '</style>')
}
await writeFile(resolve(root, 'workshop.html'), html)
