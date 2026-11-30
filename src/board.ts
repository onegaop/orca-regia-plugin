import { execFile } from 'node:child_process'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Quadro } from './protocol'

const HOST = '127.0.0.1'
const IDLE_MS = 5 * 60_000
const assets = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/regia.css': ['regia.css', 'text/css; charset=utf-8'],
  '/regia.js': ['regia.js', 'text/javascript; charset=utf-8'],
  '/board.js': ['board.js', 'text/javascript; charset=utf-8'],
  '/viste.js': ['viste.js', 'text/javascript; charset=utf-8'],
  '/testi.js': ['testi.js', 'text/javascript; charset=utf-8'],
  '/marchi/elenco.js': ['marchi/elenco.js', 'text/javascript; charset=utf-8'],
  '/marchi/grok-cli.svg': ['marchi/grok-cli.svg', 'image/svg+xml']
} as const

const policy = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:", "connect-src 'self'", "base-uri 'none'", "form-action 'none'",
  "frame-ancestors 'none'"
].join('; ')

type Fonti = {
  snapshot: () => Quadro | null
  avatar: (id: string) => { impronta: string; url: string } | null
}

/** The browser only reads the worker's last published data. Requests never run a command or read user files. */
async function serveBoard(fonti: Fonti, idleMs: number) {
  const files = new Map(await Promise.all(Object.entries(assets).map(async ([path, [file, type]]) => [
    path, { type, bytes: await readFile(new URL('../panel/' + file, import.meta.url)) }
  ] as const)))
  const token = randomBytes(32).toString('base64url')
  const authorization = Buffer.from('Bearer ' + token)
  let authority = ''
  let idle: ReturnType<typeof setTimeout> | undefined
  let ultimo: Quadro | null = null
  let json = 'null'
  let revisione = 0
  const server = createServer({ requestTimeout: 5_000, headersTimeout: 5_000, keepAliveTimeout: 1_000 }, (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Security-Policy', policy)
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (req.headers.host !== authority || (req.headers.origin && req.headers.origin !== 'http://' + authority)) {
      res.writeHead(403).end()
      return
    }
    if (req.method !== 'GET') {
      res.writeHead(405, { Allow: 'GET' }).end()
      return
    }
    const path = req.url ?? ''
    const file = files.get(path)
    if (file) {
      res.writeHead(200, { 'Content-Type': file.type }).end(file.bytes)
      return
    }
    const avatar = /^\/avatar\/([a-z0-9_-]{1,100})$/i.exec(path)
    if (path !== '/snapshot' && !avatar) {
      res.writeHead(404).end()
      return
    }
    const header = Buffer.from(req.headers.authorization ?? '')
    if (header.length !== authorization.length || !timingSafeEqual(authorization, header)) {
      res.writeHead(401).end()
      return
    }
    rinnova()
    if (avatar) {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(fonti.avatar(avatar[1])))
      return
    }
    const q = fonti.snapshot()
    if (q !== ultimo) {
      ultimo = q
      json = JSON.stringify(q && { ...q, solaLettura: true, invioScelte: undefined, scelte: undefined })
      revisione++
    }
    const etag = '"' + revisione + '"'
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag }).end()
      return
    }
    res.writeHead(200, { 'Content-Type': 'application/json', ETag: etag }).end(json)
  })
  server.maxConnections = 64

  function chiudi() {
    clearTimeout(idle)
    server.close()
    server.closeAllConnections()
  }
  function rinnova() {
    clearTimeout(idle)
    idle = setTimeout(chiudi, idleMs)
    idle.unref()
  }

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, HOST, () => {
      server.removeListener('error', reject)
      resolve()
    })
  })
  server.unref()
  const address = server.address()
  if (!address || typeof address === 'string') {
    chiudi()
    throw new Error('Cannot bind the local Regia board')
  }
  authority = HOST + ':' + address.port
  rinnova()
  return {
    url: 'http://' + authority + '/#' + token,
    aperto: () => server.listening,
    rinnova,
    chiudi
  }
}

export function apriNelBrowser(url: string): Promise<void> {
  const [comando, ...argomenti] = process.platform === 'darwin'
    ? ['/usr/bin/open', url]
    : process.platform === 'win32'
      ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url]
      : ['xdg-open', url]
  return new Promise((resolve, reject) => {
    execFile(comando, argomenti, { windowsHide: true, timeout: 5_000 }, (errore) => {
      // The URL contains the session token. Avoid surfacing execFile's command-line error text.
      if (errore) reject(new Error('Cannot launch the default browser'))
      else resolve()
    })
  })
}

export function creaBoard(fonti: Fonti, apri = apriNelBrowser, idleMs = IDLE_MS) {
  let server: Awaited<ReturnType<typeof serveBoard>> | undefined
  let lancio: Promise<void> | undefined
  let fermo = false
  return {
    apri() {
      if (!lancio) {
        lancio = (async () => {
          if (fermo) return
          if (!server?.aperto()) server = await serveBoard(fonti, idleMs)
          if (fermo) return server.chiudi()
          server.rinnova()
          try {
            await apri(server.url)
          } catch (errore) {
            server.chiudi()
            throw errore
          }
        })().finally(() => { lancio = undefined })
      }
      return lancio
    },
    chiudi() {
      fermo = true
      server?.chiudi()
    }
  }
}
