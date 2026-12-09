import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import type { Plugin } from 'vite'
import { dxfFileLimit } from '../src/dxfImport'
import { cdwEndpoint, cdwFileLimit } from '../src/kompasFiles'

const run = promisify(execFile)
const powershellScript = fileURLToPath(new URL('./kompas-export.ps1', import.meta.url))
const local = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const host = /^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/
const unavailable =
  'Для импорта CDW требуется установленный КОМПАС‑3D в Windows. Можно загрузить DXF, экспортированный из КОМПАС.'

function reply(res: ServerResponse, status: number, message: string) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(message)
}

async function readUpload(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let length = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length
    if (length > cdwFileLimit) return null
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, length)
}

async function exportDXF(cdw: Buffer) {
  const directory = await mkdtemp(join(tmpdir(), 'pilix-kompas-'))
  const source = join(directory, 'input.cdw')
  const destination = join(directory, 'output.dxf')
  try {
    await writeFile(source, cdw)
    const powershell = join(
      process.env.SystemRoot ?? 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe',
    )
    await run(
      powershell,
      [
        '-NoProfile',
        '-NonInteractive',
        '-STA',
        '-ExecutionPolicy',
        'RemoteSigned',
        '-File',
        powershellScript,
        source,
        destination,
      ],
      { timeout: 45000, windowsHide: true },
    )
    if ((await stat(destination)).size > dxfFileLimit) return null
    return await readFile(destination)
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined)
  }
}

export function kompasImport(): Plugin {
  let converting = false
  async function convert(req: IncomingMessage, res: ServerResponse, next: () => void) {
    if (req.url !== cdwEndpoint) return next()
    if (
      req.method !== 'POST' ||
      !local.has(req.socket.remoteAddress ?? '') ||
      !host.test(req.headers.host ?? '') ||
      req.headers.origin !== 'http://' + req.headers.host ||
      req.headers['content-type'] !== 'application/octet-stream'
    )
      return reply(res, 403, 'Импорт CDW доступен из локального окна Pilix.')
    if (Number(req.headers['content-length']) > cdwFileLimit)
      return reply(res, 413, 'Размер CDW должен быть до 10 МБ.')
    if (process.platform !== 'win32') return reply(res, 503, unavailable)
    if (converting) return reply(res, 409, 'Дождитесь окончания другого импорта CDW.')
    converting = true
    try {
      const cdw = await readUpload(req)
      if (!cdw) return reply(res, 413, 'Размер CDW должен быть до 10 МБ.')
      if (
        cdw.length < 4 ||
        !(
          cdw.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 3, 4])) ||
          cdw.toString('ascii', 0, 2) === 'KF'
        )
      )
        return reply(res, 422, 'Файл не похож на чертёж КОМПАС‑3D CDW.')
      const result = await exportDXF(cdw)
      if (!result) return reply(res, 413, 'Размер контура после экспорта из КОМПАС превышает 2 МБ.')
      res
        .writeHead(200, {
          'Content-Type': 'application/dxf',
          'Content-Length': result.length,
          'Cache-Control': 'no-store',
        })
        .end(result)
    } catch (reason) {
      if (typeof reason === 'object' && reason && 'code' in reason && reason.code === 3)
        return reply(res, 503, unavailable)
      reply(
        res,
        422,
        'КОМПАС не смог открыть CDW или экспортировать контур. Проверьте чертёж либо сохраните его в DXF в КОМПАС.',
      )
    } finally {
      converting = false
    }
  }
  return {
    name: 'pilix-kompas-import',
    configureServer(server) {
      server.middlewares.use(convert)
    },
    configurePreviewServer(server) {
      server.middlewares.use(convert)
    },
  }
}
