export async function workbook(file: File): Promise<string[][]> {
  const buf = new Uint8Array(await file.arrayBuffer()),
    v = new DataView(buf.buffer)
  const u16 = (i: number) => v.getUint16(i, true),
    u32 = (i: number) => v.getUint32(i, true),
    decoder = new TextDecoder()
  let end = buf.length - 22
  while (end >= Math.max(0, buf.length - 65557) && u32(end) !== 0x06054b50) end--
  if (end < 0 || u32(end) !== 0x06054b50) throw Error('Не удалось прочитать XLSX.')
  const files = new Map<string, { method: number; bytes: number; size: number; local: number }>()
  let pos = u32(end + 16)
  for (let i = 0; i < u16(end + 10); i++) {
    if (u32(pos) !== 0x02014b50) throw Error('Повреждён архив XLSX.')
    const n = u16(pos + 28),
      path = decoder.decode(buf.slice(pos + 46, pos + 46 + n))
    files.set(path, {
      method: u16(pos + 10),
      bytes: u32(pos + 20),
      size: u32(pos + 24),
      local: u32(pos + 42),
    })
    pos += 46 + n + u16(pos + 30) + u16(pos + 32)
  }
  async function xml(path: string) {
    const a = files.get(path)
    if (!a || a.size > 10000000) throw Error('Лист отсутствует или слишком большой.')
    const start = a.local + 30 + u16(a.local + 26) + u16(a.local + 28),
      blob = new Blob([buf.slice(start, start + a.bytes)])
    const raw =
      a.method === 0
        ? await blob.text()
        : await new Response(
            blob.stream().pipeThrough(new DecompressionStream('deflate-raw')),
          ).text()
    const doc = new DOMParser().parseFromString(raw, 'application/xml')
    if (doc.querySelector('parsererror')) throw Error('Некорректная таблица XLSX.')
    return doc
  }
  const book = await xml('xl/workbook.xml'),
    rels = await xml('xl/_rels/workbook.xml.rels'),
    id = book.querySelector('sheet')?.getAttribute('r:id')
  const relations = [...rels.getElementsByTagNameNS('*', 'Relationship')]
  const path = (r: Element) =>
    new URL(
      r.getAttribute('Target') ?? '',
      'https://workbook.local/xl/workbook.xml',
    ).pathname.slice(1)
  const sheetRel = relations.find((r) => r.getAttribute('Id') === id),
    sharedRel = relations.find((r) => r.getAttribute('Type')?.endsWith('/sharedStrings'))
  if (!sheetRel) throw Error('Первая вкладка не найдена.')
  const strings = sharedRel
    ? [...(await xml(path(sharedRel))).getElementsByTagNameNS('*', 'si')].map((e) => e.textContent)
    : []
  const rows = [...(await xml(path(sheetRel))).getElementsByTagNameNS('*', 'row')]
  return rows.map((row) => {
    const cells: string[] = []
    for (const c of row.getElementsByTagNameNS('*', 'c')) {
      const ref = c.getAttribute('r') || '',
        idx =
          (ref.match(/^[A-Z]+/) || [''])[0]
            .split('')
            .reduce((s, l) => s * 26 + l.charCodeAt(0) - 64, 0) - 1
      const value = c.querySelector('v')?.textContent || '',
        type = c.getAttribute('t')
      cells[idx] =
        type === 's'
          ? (strings[+value] ?? '')
          : type === 'inlineStr'
            ? (c.querySelector('is')?.textContent ?? '')
            : value
    }
    return cells
  })
}
