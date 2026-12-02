import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { setTimeout as wait } from 'node:timers/promises'
import type { Dipendenze } from './fonti'
import type { Quadro } from './protocol'

const HOST = '127.0.0.1'
const IDLE_MS = 5 * 60_000
const SHA256_HEX = /^[a-f0-9]{64}$/
const OPEN_TIMEOUT_MS = 26_000 // Orca's worker command has a 30-second deadline.
const AUTH_TIMEOUT_MS = 9_000 // Orca can wait eight seconds for a cold guest to register.
const AUTH_RETRY_DELAY_MS = 250
const CHALLENGE = (url: string) => `(async () => {
  if (document.readyState === 'loading') {
    await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }))
  }
  if (location.href !== ${JSON.stringify(url)}) return null
  const { boardChallenge } = await import(location.origin + '/board.js')
  return boardChallenge()
})()`
const assets = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/regia.css': ['regia.css', 'text/css; charset=utf-8'],
  '/regia.js': ['regia.js', 'text/javascript; charset=utf-8'],
  '/board.js': ['board.js', 'text/javascript; charset=utf-8'],
  '/contesto.js': ['contesto.js', 'text/javascript; charset=utf-8'],
  '/edizione.js': ['edizione.js', 'text/javascript; charset=utf-8'],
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
const orcaFailures = [
  'browser_expected_url_mismatch', 'browser_expect_url_unsupported', 'browser_tab_changed',
  'browser_tab_not_found', 'browser_tab_closed', 'browser_eval_error', 'browser_error',
  'browser_timeout', 'browser_debugger_detached', 'incompatible_runtime', 'invalid_argument',
  'runtime_timeout', 'runtime_unavailable', 'selector_not_found'
] as const
type BoardFailure = typeof orcaFailures[number] | 'cli_error' | 'invalid_reply' | 'process_error' |
  'process_timeout' | 'page_not_committed' | 'unexpected_origin' | 'invalid_challenge' | 'deadline' | 'unavailable'

export class BoardOpenError extends Error {
  readonly step: BoardOpenStep
  readonly reason: BoardFailure
  readonly timing?: { attempts: number; elapsedMs: number }

  constructor(step: BoardOpenStep, reason: BoardFailure = 'unavailable', timing?: BoardOpenError['timing']) {
    super('Regia board open failed at ' + step)
    this.step = step
    this.reason = reason
    this.timing = timing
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
    const started = performance.now()
    const remaining = () => Math.floor(OPEN_TIMEOUT_MS - (performance.now() - started))
    // CLI `active` refers to the caller's cwd. Use the focused workspace ID supplied by Orca.
    const selettore = /^(identity|folder):/.test(workspace) ? workspace : 'id:' + workspace
    const scope = ['--worktree', selettore, '--environment', 'local', '--json']
    async function cli(step: BoardOpenStep, args: string[], timeout = 5_000, target?: Tab): Promise<Record<string, unknown>> {
      if (fermo) throw new BoardOpenError('stopped')
      const budget = Math.min(timeout, remaining())
      if (budget <= 0) throw new BoardOpenError(step, 'deadline')
      let stdout: string
      try {
        stdout = await lancia(eseguibile, [...args, ...scope], budget)
      } catch (error) {
        // Never surface child error text, which can include URLs and command output.
        const child = error as { killed?: boolean; signal?: string } | null
        throw new BoardOpenError(step, child?.killed && child.signal === 'SIGKILL' ? 'process_timeout' : 'process_error')
      }
      let data
      try { data = JSON.parse(stdout) } catch { throw new BoardOpenError(step, 'invalid_reply') }
      if (data?.ok === true && data.result && typeof data.result === 'object') return data.result
      if (data?.ok !== false) throw new BoardOpenError(step, 'invalid_reply')
      const reason = orcaFailures.find((code) => code === data.error?.code) ?? 'cli_error'
      const mismatch = data.error?.data
      const waitingForUrl = reason === 'browser_expected_url_mismatch' && target !== undefined &&
        mismatch?.browserPageId === target.browserPageId && mismatch.expectedUrl === target.url &&
        mismatch.mayHaveStarted === false && ['', 'about:blank'].includes(mismatch.actualUrl)
      throw new BoardOpenError(step, waitingForUrl ? 'page_not_committed' : reason)
    }

    async function list(): Promise<Tab[]> {
      const { tabs } = await cli('list', ['tab', 'list'])
      if (!Array.isArray(tabs) || !tabs.every(isTab)) throw new BoardOpenError('list', 'invalid_reply')
      return tabs
    }

    const tabs = await list()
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
      if (switched.browserPageId !== page) throw new BoardOpenError('switch', 'invalid_reply')
      if (current.url !== board.url) {
        await cli('navigate', ['goto', '--page', page, '--expect-url', current.url, '--url', board.url, '--no-effects'])
      }
    } else {
      board.revoca(workspace)
      const created = await cli('create', ['tab', 'create', '--url', board.url, '--focus'], 18_000)
      if (typeof created.browserPageId !== 'string' || !created.browserPageId) throw new BoardOpenError('create', 'invalid_reply')
      page = created.browserPageId
    }
    const target = { browserPageId: page, url: board.url }
    schede.set(workspace, target)

    const authStarted = performance.now()
    const args = ['eval', '--page', page, '--expect-url', board.url, '--expression', CHALLENGE(board.url)]
    for (const attempt of [1, 2]) {
      try {
        const challenge = await cli('authorize', args, AUTH_TIMEOUT_MS, target)
        if (fermo || !board.aperto()) throw new BoardOpenError('stopped')
        if (challenge.origin !== board.url) throw new BoardOpenError('authorize', 'unexpected_origin')
        if (typeof challenge.result !== 'string' || !SHA256_HEX.test(challenge.result)) {
          throw new BoardOpenError('authorize', 'invalid_challenge')
        }
        board.autorizza(workspace, challenge.result)
        return
      } catch (error) {
        if (!(error instanceof BoardOpenError) || error.step !== 'authorize') throw error
        const transient = [
          'page_not_committed', 'browser_tab_changed', 'browser_tab_not_found',
          'browser_timeout', 'runtime_timeout', 'process_timeout'
        ].includes(error.reason)
        if (attempt === 1 && transient && remaining() > AUTH_RETRY_DELAY_MS + 1_000) {
          await wait(AUTH_RETRY_DELAY_MS)
          // The guest may be remounting, or the user may have closed the tab. A close is final.
          const stillListed = error.reason !== 'browser_tab_not_found' || (await list()).some((tab) =>
            tab.browserPageId === page && tab.url === board.url)
          if (stillListed && remaining() > 1_000) continue
        }
        throw new BoardOpenError('authorize', error.reason, { attempts: attempt, elapsedMs: Math.round(performance.now() - authStarted) })
      }
    }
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
