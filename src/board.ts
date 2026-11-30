import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Dipendenze } from './fonti'
import type { Quadro } from './protocol'

const HOST = '127.0.0.1'
const IDLE_MS = 5 * 60_000
const SHA256_HEX = /^[a-f0-9]{64}$/
const CHALLENGE = `import(location.origin + '/board.js').then(({ boardChallenge }) => boardChallenge())`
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
  // This instance ID identifies the tab in Orca's saved layout. It grants no access.
  const root = '/?regia=' + randomUUID()
  const files = new Map(await Promise.all(Object.entries(assets).map(async ([path, [file, type]]) => [
    path === '/' ? root : path, { type, bytes: await readFile(new URL('../panel/' + file, import.meta.url)) }
  ] as const)))
  const digests = new Map<string, string>()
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
    const secret = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization ?? '')?.[1]
    const digest = secret && createHash('sha256').update(secret).digest('hex')
    if (!digest || ![...digests.values()].includes(digest)) {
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
    digests.clear()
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
    url: 'http://' + authority + root,
    aperto: () => server.listening,
    rinnova,
    autorizza(workspace: string, digest: string) {
      digests.set(workspace, digest)
      rinnova()
    },
    revoca: (workspace: string) => digests.delete(workspace),
    chiudi
  }
}

type BoardOpenStep = 'workspace' | 'listen' | 'list' | 'create' | 'switch' | 'navigate' | 'authorize' | 'stopped'

export class BoardOpenError extends Error {
  readonly step: BoardOpenStep

  constructor(step: BoardOpenStep) {
    super('Regia board open failed at ' + step)
    this.step = step
  }
}

type Tab = { browserPageId: string; url: string }

function isTab(tab: Partial<Tab> | null): tab is Tab {
  return typeof tab?.browserPageId === 'string' && tab.browserPageId !== '' && typeof tab.url === 'string'
}

export function creaBoard(fonti: Fonti, lancia: Dipendenze['lancia'], idleMs = IDLE_MS) {
  let server: Awaited<ReturnType<typeof serveBoard>> | undefined
  let avvio: ReturnType<typeof serveBoard> | undefined
  const schede = new Map<string, Tab>()
  const lanci = new Map<string, Promise<void>>()
  let fermo = false

  async function listener() {
    if (server?.aperto()) return server
    avvio ??= serveBoard(fonti, idleMs).then((nuovo) => {
      if (fermo) nuovo.chiudi()
      return server = nuovo
    }).catch(() => {
      throw new BoardOpenError('listen')
    }).finally(() => { avvio = undefined })
    return avvio
  }

  async function apri(workspace: string, eseguibile: string) {
    // CLI `active` refers to the caller's cwd. Use the focused workspace ID supplied by Orca.
    const selettore = /^(identity|folder):/.test(workspace) ? workspace : 'id:' + workspace
    const scope = ['--worktree', selettore, '--environment', 'local', '--json']
    async function cli(step: BoardOpenStep, args: string[], timeout = 5_000): Promise<Record<string, unknown>> {
      if (fermo) throw new BoardOpenError('stopped')
      try {
        const data = JSON.parse(await lancia(eseguibile, [...args, ...scope], timeout))
        if (data?.ok === true && data.result && typeof data.result === 'object') return data.result
      } catch {
        // The child can echo its arguments, tab URLs or arbitrary output. Only expose the fixed step.
      }
      throw new BoardOpenError(step)
    }

    const listed = await cli('list', ['tab', 'list'])
    const tabs = listed.tabs
    if (!Array.isArray(tabs) || !tabs.every(isTab)) throw new BoardOpenError('list')
    const board = await listener()
    if (fermo) throw new BoardOpenError('stopped')
    board.rinnova()
    const previous = schede.get(workspace)
    const current = tabs.find((tab) => tab.browserPageId === previous?.browserPageId &&
      (tab.url === board.url || tab.url === previous.url)) ?? tabs.find((tab) => tab.url === board.url)
    let page: string
    if (current) {
      page = current.browserPageId
      const switched = await cli('switch', ['tab', 'switch', '--page', page, '--focus'])
      if (switched.browserPageId !== page) throw new BoardOpenError('switch')
      if (current.url !== board.url) {
        await cli('navigate', ['goto', '--page', page, '--expect-url', current.url, '--url', board.url, '--no-effects'])
      }
    } else {
      board.revoca(workspace)
      const created = await cli('create', ['tab', 'create', '--url', board.url, '--focus'], 18_000)
      if (typeof created.browserPageId !== 'string' || !created.browserPageId) throw new BoardOpenError('create')
      page = created.browserPageId
    }
    schede.set(workspace, { browserPageId: page, url: board.url })

    const challenge = await cli('authorize', ['eval', '--page', page, '--expect-url', board.url, '--expression', CHALLENGE])
    if (fermo || !board.aperto()) throw new BoardOpenError('stopped')
    if (challenge.origin !== board.url || typeof challenge.result !== 'string' || !SHA256_HEX.test(challenge.result)) {
      throw new BoardOpenError('authorize')
    }
    board.autorizza(workspace, challenge.result)
  }

  return {
    apri(workspace: string, eseguibile: string) {
      let lancio = lanci.get(workspace)
      if (!lancio) {
        lancio = apri(workspace, eseguibile).finally(() => { lanci.delete(workspace) })
        lanci.set(workspace, lancio)
      }
      return lancio
    },
    chiudi() {
      fermo = true
      server?.chiudi()
    }
  }
}
