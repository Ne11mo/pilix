import { dxfFileLimit, readDXF, readDXFFile } from './dxfImport'
import { cdwEndpoint, cdwFileLimit } from './kompasFiles'

const requiresKompas =
  'Для импорта CDW запустите Pilix локально через npm run dev или npm run preview на Windows с КОМПАС‑3D. В автономном HTML загрузите DXF.'

export async function readCADFile(file: File) {
  if (/\.cdw$/i.test(file.name)) {
    if (file.size > cdwFileLimit) throw Error('Размер CDW должен быть до 10 МБ.')
    if (
      location.protocol !== 'http:' ||
      !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
    )
      throw Error(requiresKompas)
    const response = await fetch(cdwEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
    })
    const type = response.headers.get('content-type')
    if (!response.ok && type?.startsWith('text/plain')) throw Error(await response.text())
    if (type !== 'application/dxf') throw Error(requiresKompas)
    if (Number(response.headers.get('content-length')) > dxfFileLimit)
      throw Error('Размер контура после экспорта из КОМПАС превышает 2 МБ.')
    return readDXF(await response.text())
  }
  if (/\.(dxf|dwg|m3d|frw)$/i.test(file.name)) return readDXFFile(file)
  throw Error('Выберите плоский контур детали в формате DXF или CDW.')
}
