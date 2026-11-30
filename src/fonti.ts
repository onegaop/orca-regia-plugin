// Le fonti fuori dall'API dei plugin: la CLI di Orca (bot, schede, messaggi, automazioni), un file
// di stato facoltativo (modello, sforzo, contesto, cache, file toccati, incroci: spento se non se ne
// indica uno) e, nelle case dei bot, i bot.json (quale foto profilo hanno in Orca) e l'immagine di chi ne ha caricata una.
//
// In lettura, con un'eccezione voluta e spenta finché non la si accende: la scelta su una domanda della
// coda. I comandi sono un elenco fisso scritto qui sotto (`COMANDI`); in lettura tutti tranne `scelta` e
// `sceltaChat`, che mandano un messaggio di stato al bot scelto nel menu «Send choices to» della Queue
// quando si preme un'opzione nella coda (`mandaScelta`), mai da soli, e mai senza un bot scelto. Nessun
// comando scrive a un agente o a un terminale, e nessuno risponde a un item: è il bot che scrive la scelta.
import { execFile } from 'node:child_process'
import { watch } from 'node:fs'
import { lstat, open, readdir, readFile, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { avatarDi, botUnici, oggettoScelta, type CliGrezza, type FotoBot, type FotoSua, type StatoLetto } from './norma'

/** Gli unici comandi che il plugin lancia. `{bot}` è l'id di un bot preso da `bot list`: il nome può cambiare e portare un'emoji, l'id no. */
export const COMANDI = {
  bot: ['bot', 'list'],
  item: ['bot', 'item', 'list', '--bot', '{bot}'],
  lavori: ['bot', 'work', 'list', '--bot', '{bot}'],
  chat: ['bot', 'chats', '--bot', '{bot}'],
  schede: ['worktree', 'ps', '--limit', '300'],
  automazioni: ['automations', 'list'],
  posta: ['orchestration', 'inbox', '--limit', '40', '--full'],
  // I worker di orchestrazione con lo stato della loro consegna: dice quali agenti sono stati avviati, e com'è finita.
  operai: ['orchestration', 'worker-list'],
  // Un item della coda letto un attimo prima di mandare una scelta: la domanda è ancora quella? `{item}` è il suo numero.
  item1: ['bot', 'item', 'show', '{item}'],
  // I soli comandi che scrivono: una scelta della coda, al bot scelto nel menu «Send choices to»
  // (`{bot}`), come messaggio di stato. `scelta` va nella chat dell'item `{item}`, quando l'item è di quel
  // bot; `sceltaChat` nella sua chat Home, quando l'item è di un altro bot (con la coda di tutti i bot).
  // Il corpo arriva sullo standard input (`--body-file -`), mai sulla riga di comando.
  scelta: ['orchestration', 'send', '--from', 'regia', '--to', 'bot:{bot}', '--item', '{item}', '--type', 'status', '--subject', '{oggetto}', '--body-file', '-'],
  sceltaChat: ['orchestration', 'send', '--from', 'regia', '--to', 'bot:{bot}', '--type', 'status', '--subject', '{oggetto}', '--body-file', '-']
} as const
export type NomeComando = keyof typeof COMANDI

/** L'id di un bot è un UUID: solo così entra in un comando. */
export const ID_BOT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Dove Orca mette la sua CLI su macOS: si prova dopo il percorso delle impostazioni e prima di `orca` nel PATH. */
export const ORCA_APP = '/Applications/Orca.app/Contents/Resources/bin/orca'
/** Le case dei bot di Orca: in ognuna un bot.json e, se il bot ha caricato un'immagine, il suo avatar.png. Si leggono e basta. */
export const CASE_BOT = '~/.orca/bots'
/**
 * L'immagine di un bot che in Orca ha un avatar caricato (`upload:…`), nella sua casa: solo questi nomi,
 * in quest'ordine. `avatar.png` è il file che mostra Orca (512 px); i `pfp.*` sono solo il ripiego se manca.
 */
export const NOMI_PFP = ['avatar.png', 'pfp.png', 'pfp.svg', 'pfp.jpg'] as const
/** I file di una casa di bot che cambiano la sua faccia: quando cambiano, il pannello si aggiorna. */
export const FILE_DI_CASA = /^(bot\.json|avatar\.png|pfp\.(png|svg|jpg))$/
/**
 * Dove l'app di Orca tiene le sue mascotte, su questa macchina. Il plugin non le porta con sé: le legge
 * da qui, dall'Orca di chi lo usa, come legge l'immagine caricata di un bot. Se la cartella non c'è
 * (un altro sistema, un'altra versione) il bot resta con l'icona disegnata.
 */
export const MASCOTTE_ORCA = ['/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/renderer/assets']
/** Il file di una mascotte dentro Orca: l'id (una lettera e una cifra), un trattino, l'impronta, `.svg`. */
const FILE_MASCOTTA = /^([A-Z][0-9])-[A-Za-z0-9_-]{6,12}\.svg$/
/** Un SVG da mostrare come immagine non deve portare codice né risorse esterne. */
const SVG_VIETATO = /<script|<foreignObject|\son[a-z]+\s*=|href\s*=\s*["'](?!#)|url\(\s*["']?(?!#)/i
/** Una foto più grande non viene letta. */
export const MASSIMO_PFP = 1024 * 1024

/**
 * La sandbox degli audit, se su questa macchina c'è: `attive/<id>.json` per ogni prova in corso,
 * `registri/<…>.log` per quelle finite (formato nel README, «The audit sandbox»). Per la Regia è sola
 * lettura: qui non si scrive, non si cancella e non si lancia niente. Il percorso è fisso e non è
 * un'impostazione: un'impostazione nuova farebbe chiedere di nuovo l'approvazione a chi ha già il plugin.
 * Se la cartella non c'è, non si legge e non si guarda nient'altro.
 */
export const SANDBOX = '~/orca/sandbox'
/** Un file di stato è piccolo (mezzo kB); uno più grande non è un file di stato. */
export const MASSIMO_STATO = 64 * 1024
/** Un registro ha le sezioni già tagliate da sandbox.sh; oltre questa misura non viene letto. */
export const MASSIMO_REGISTRO = 512 * 1024
const MASSIMO_PROVE = 40
const NOME_STATO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,159}\.json$/
const NOME_REGISTRO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}\.log$/

export type Dipendenze = {
  casa: string
  /** Quel processo c'è ancora? Serve a scartare il file di stato rimasto dopo un `kill -9`. Non manda segnali. */
  vivo: (pid: number) => boolean
  adesso: () => number
  /** Lancia `orca <argomenti> --json` e restituisce il testo stampato. */
  lancia: (eseguibile: string, argomenti: string[], timeout?: number) => Promise<string>
  /** Come `lancia`, ma scrive `ingresso` sullo standard input del comando. Solo per `scelta` e `sceltaChat`. */
  lanciaCon: (eseguibile: string, argomenti: string[], ingresso: string) => Promise<string>
  leggiFile: (percorso: string) => Promise<string>
  /** I nomi dentro una cartella. */
  elenca: (cartella: string) => Promise<string[]>
  /** Cos'è un percorso, senza seguire i collegamenti: un collegamento simbolico non è un file. */
  stato: (percorso: string) => Promise<{ file: boolean; byte: number; modificato: number }>
  /** Il percorso vero, con i collegamenti risolti. */
  vero: (percorso: string) => Promise<string>
  /** I byte di un file normale, al massimo `massimo`: uno più grande è un errore e non viene letto. */
  leggiByte: (percorso: string, massimo: number) => Promise<Uint8Array>
  dopo: (ms: number, fn: () => void) => { annulla: () => void }
  /**
   * Tiene d'occhio una cartella (non quelle dentro): `cambia` riceve il nome di quello che è cambiato,
   * o null se non si sa. `guasto` avvisa che lo sguardo si è perso. Lancia un errore se la cartella non c'è.
   */
  osserva: (cartella: string, cambia: (nome: string | null) => void, guasto: () => void) => { chiudi: () => void }
}

export function dipendenzeVere(): Dipendenze {
  return {
    casa: homedir(),
    vivo: (pid) => {
      try {
        // Il segnale 0 non arriva al processo: dice solo se esiste.
        process.kill(pid, 0)
        return true
      } catch (e) {
        // EPERM: esiste, ma è di un altro utente.
        return (e as NodeJS.ErrnoException)?.code === 'EPERM'
      }
    },
    adesso: () => Date.now(),
    lancia: (eseguibile, argomenti, timeout = CLI_TIMEOUT_MS) =>
      new Promise((ok, no) => {
        execFile(eseguibile, argomenti, { timeout, killSignal: "SIGKILL", maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (errore, stdout) => {
          if (!errore) return ok(String(stdout))
          // Board commands need the JSON failure envelope even when Orca exits nonzero.
          if (['tab', 'goto', 'eval'].includes(argomenti[0]) && typeof errore.code === 'number') {
            try {
              if (JSON.parse(String(stdout))?.ok === false) return ok(String(stdout))
            } catch {
              // A failed child without a structured Orca reply is a process failure.
            }
          }
          // Orca can send an error envelope with a non-zero exit code. Keep only its machine code.
          if (argomenti[0] === 'bot' && argomenti[1] === 'list' && typeof errore.code === 'number') {
            try {
              const codice = codiceSicuro(JSON.parse(String(stdout))?.error?.code)
              if (codice) return no(new ErroreRispostaCli('Orca CLI returned an error', 'orca_error', codice))
            } catch {
              // Some failures do not produce a JSON envelope.
            }
          }
          no(errore)
        })
      }),
    lanciaCon: (eseguibile, argomenti, ingresso) =>
      new Promise((ok, no) => {
        const figlio = execFile(eseguibile, argomenti, { timeout: 20_000, maxBuffer: 1024 * 1024, windowsHide: true }, (errore, stdout) =>
          // Un errore del comando stampa comunque la sua risposta JSON: chi chiama la legge per dire il motivo.
          errore && !String(stdout).trim() ? no(errore) : ok(String(stdout))
        )
        figlio.stdin?.on('error', () => {})
        figlio.stdin?.end(ingresso)
      }),
    leggiFile: (percorso) => readFile(percorso, 'utf8'),
    elenca: (cartella) => readdir(cartella),
    stato: async (percorso) => {
      const s = await lstat(percorso)
      return { file: s.isFile(), byte: s.size, modificato: Math.round(s.mtimeMs) }
    },
    vero: (percorso) => realpath(percorso),
    leggiByte: async (percorso, massimo) => {
      const f = await open(percorso, 'r')
      try {
        // La misura si rilegge sul file aperto: tra il controllo e la lettura non può cambiare sotto.
        const s = await f.stat()
        if (!s.isFile() || s.size > massimo) throw new Error('file too large or not a regular file')
        const { bytesRead, buffer } = await f.read(Buffer.alloc(s.size), 0, s.size, 0)
        return buffer.subarray(0, bytesRead)
      } finally {
        await f.close()
      }
    },
    osserva: (cartella, cambia, guasto) => {
      // Non tiene vivo il processo, e guarda solo: non apre né legge i file che cambiano.
      const occhio = watch(cartella, { persistent: false }, (_evento, nome) => cambia(nome === null ? null : String(nome)))
      occhio.on('error', () => {
        occhio.close()
        guasto()
      })
      return { chiudi: () => occhio.close() }
    },
    dopo: (ms, fn) => {
      const t = setTimeout(fn, ms)
      // Il timer non deve tenere vivo un processo di prova o di `plugin check`.
      t.unref?.()
      return { annulla: () => clearTimeout(t) }
    }
  }
}

export function argomentiDi(comando: NomeComando, bot?: string): string[] {
  const modello: readonly string[] = COMANDI[comando]
  // `item1`, `scelta` e `sceltaChat` hanno i loro controlli: passano solo da `argomentiCon`.
  if (modello.includes('{item}') || modello.includes('{oggetto}')) throw new Error(`${comando} needs argomentiCon`)
  if (modello.includes('{bot}')) {
    if (!bot || !ID_BOT.test(bot)) throw new Error(`invalid bot id for ${comando}`)
    return [...modello.map((a) => (a === '{bot}' ? bot : a)), '--json']
  }
  return [...modello, '--json']
}

/** Il numero di un item, per i comandi: un intero positivo e basta. */
const NUMERO_ITEM = /^[1-9][0-9]{0,8}$/

/**
 * Gli argomenti di `item1`, `scelta` e `sceltaChat`, coi segnaposto riempiti e controllati: il bot è un
 * UUID, l'item un numero, l'oggetto è quello di `messaggioScelta` (testo fisso col numero dell'item).
 * Nient'altro entra.
 */
export function argomentiCon(comando: 'item1' | 'scelta' | 'sceltaChat', valori: { bot?: string; item: number; oggetto?: string }): string[] {
  const item = String(valori.item)
  if (!NUMERO_ITEM.test(item)) throw new Error(`invalid item number for ${comando}`)
  if (comando !== 'item1' && (!valori.bot || !ID_BOT.test(valori.bot))) throw new Error(`invalid bot id for ${comando}`)
  if (comando !== 'item1' && valori.oggetto !== oggettoScelta(valori.item)) throw new Error(`unexpected subject for ${comando}`)
  const modello: readonly string[] = COMANDI[comando]
  return [...modello.map((a) => (a === '{item}' ? item : a === 'bot:{bot}' ? `bot:${valori.bot}` : a === '{oggetto}' ? String(valori.oggetto) : a)), '--json']
}

/** L'eseguibile della CLI per un comando fuori dai giri: quello che ha appena risposto ai giri in lettura, o il primo dell'elenco. */
export function eseguibileBuono(dip: Dipendenze, percorsoOrca: string, mem: MemoriaCli): string {
  const tutti = [...new Set([percorsoOrca.trim() && espandi(percorsoOrca.trim(), dip.casa), ORCA_APP, 'orca'].filter(Boolean))] as string[]
  return mem.buono && tutti.includes(mem.buono) ? mem.buono : tutti[0]
}

/** Un item letto da Orca adesso (`bot item show <numero>`), o un errore. */
export async function leggiItem(dip: Dipendenze, eseguibile: string, numero: number): Promise<any> {
  const dati = JSON.parse(await dip.lancia(eseguibile, argomentiCon('item1', { item: numero })))
  if (!dati?.ok) throw new Error(String(dati?.error?.message ?? dati?.error?.code ?? 'response not ok'))
  return dati.result?.item ?? null
}

/** Il motivo di un invio non riuscito, per lo schermo: corto, su una riga. */
const motivoCorto = (t: unknown): string => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 160).replace(/[.\s]+$/, '')

/**
 * Manda la scelta al bot: un solo tentativo, con un solo eseguibile, perché un secondo tentativo dopo un
 * invio riuscito a metà la manderebbe due volte. `nellItem`: nella chat dell'item (l'item è di quel bot),
 * altrimenti nella sua chat Home. Restituisce null se Orca l'ha presa, altrimenti cosa dire: «non è partito
 * niente» quando Orca l'ha rifiutata o il comando non è partito, «forse è partita» quando il comando è stato
 * fermato a metà o ha risposto qualcosa che non si legge.
 */
export async function mandaScelta(dip: Dipendenze, eseguibile: string, x: { bot: string; numero: number; oggetto: string; corpo: string; nellItem: boolean }): Promise<string | null> {
  const forse = 'Check the chat before trying again: the choice may have reached it.'
  let testo: string
  try {
    testo = await dip.lanciaCon(eseguibile, argomentiCon(x.nellItem ? 'scelta' : 'sceltaChat', { bot: x.bot, item: x.numero, oggetto: x.oggetto }), x.corpo)
  } catch (errore) {
    const e = errore as NodeJS.ErrnoException & { killed?: boolean; signal?: string | null }
    if (e?.killed || e?.signal) return `Orca did not answer in time. ${forse}`
    return `${motivoCorto(e?.message ?? errore)}. Nothing was sent.`
  }
  try {
    const dati = JSON.parse(testo)
    return dati?.ok ? null : `${motivoCorto(dati?.error?.message ?? dati?.error?.code ?? 'Orca did not take it')}. Nothing was sent.`
  } catch {
    return `Orca answered something unreadable. ${forse}`
  }
}

export const espandi = (percorso: string, casa: string): string =>
  percorso === '~' ? casa : percorso.startsWith('~/') ? casa + percorso.slice(1) : percorso

const codiceSicuro = (valore: unknown): string | undefined =>
  typeof valore === 'string' && /^[a-z0-9_-]{1,64}$/i.test(valore) ? valore : undefined

class ErroreRispostaCli extends Error {
  constructor(messaggio: string, readonly motivo: 'orca_error' | 'invalid_response', readonly codice?: string) {
    super(messaggio)
  }
}

function diagnosiLista(errore: unknown) {
  if (errore instanceof ErroreRispostaCli) return { reason: errore.motivo, code: errore.codice }
  if (errore instanceof SyntaxError) return { reason: 'invalid_json' }
  const processo = errore as { code?: unknown; killed?: boolean; signal?: unknown } | null
  if (processo?.killed && processo.signal === 'SIGKILL') return { reason: 'timeout' }
  if (processo?.signal) return { reason: 'signal', signal: codiceSicuro(processo.signal) }
  if (typeof processo?.code === 'number') return { reason: 'exit_error', exitCode: processo.code }
  const codice = codiceSicuro(processo?.code)
  return codice ? { reason: 'process_error', code: codice } : { reason: 'query_error' }
}

/** Un comando, con il primo eseguibile che risponde. Restituisce `result`. */
async function comando(dip: Dipendenze, eseguibili: string[], nome: NomeComando, bot?: string, timeout?: number): Promise<any> {
  const argomenti = argomentiDi(nome, bot)
  let ultimo: unknown = new Error('no orca executable found')
  for (const eseguibile of eseguibili) {
    try {
      const dati = JSON.parse(await dip.lancia(eseguibile, argomenti, timeout))
      if (!dati?.ok) {
        throw new ErroreRispostaCli(String(dati?.error?.message ?? dati?.error?.code ?? 'response not ok'), 'orca_error', codiceSicuro(dati?.error?.code))
      }
      return dati.result
    } catch (errore) {
      ultimo = errore
    }
  }
  throw ultimo
}

export const ROUND_MS = 12_000
const CLI_TIMEOUT_MS = 10_000
const RETRY_MS = 60_000
const LIST_TTL_MS = 15_000
const MIN_DETAIL_MS = 5_500
const CONCURRENCY = 3
const MAX_DETAILS = 24

export type MemoriaCli = {
  buono: string | null
  grezza: CliGrezza | null
  turno: number
  turnoCoda: number
  fonte?: string
  erroreLista?: string
  quandoLista?: number
  codaCompleta?: boolean
  riprova: Map<string, number>
}
export const memoriaCli = (): MemoriaCli => ({ buono: null, grezza: null, turno: 0, turnoCoda: 0, riprova: new Map() })

/** Core reads have priority. Details share the remaining budget and retain their last successful values. */
export async function leggiCliAGiri(dip: Dipendenze, percorsoOrca: string, mem: MemoriaCli, opzioni: {
  tutto?: boolean; prioritario?: string; tuttiGliItem?: boolean; quanti?: number
  pubblica?: (dati: CliGrezza) => Promise<void>
  registraLista?: (esito: Record<string, string | number | boolean | undefined>) => void
} = {}): Promise<CliGrezza> {
  const fonte = percorsoOrca.trim()
  if (mem.fonte !== fonte) Object.assign(mem, memoriaCli(), { fonte, erroreLista: undefined, quandoLista: undefined })
  const scadenza = performance.now() + ROUND_MS
  const rimane = () => Math.floor(scadenza - performance.now())
  const leggi = (exe: string, nome: NomeComando, bot?: string) => {
    const ms = rimane()
    if (ms <= 0) throw new Error("CLI round deadline reached")
    return comando(dip, [exe], nome, bot, Math.min(ms, CLI_TIMEOUT_MS))
  }
  const candidati = [...new Set([mem.buono, fonte && espandi(fonte, dip.casa), ORCA_APP, "orca"].filter(Boolean))] as string[]
  let bots = mem.grezza?.bots ?? []
  if (opzioni.tutto || dip.adesso() >= (mem.riprova.get("bot") ?? (mem.quandoLista === undefined ? 0 : mem.quandoLista + LIST_TTL_MS))) {
    const inizio = performance.now()
    const ripresa = Boolean(mem.erroreLista)
    const durata = () => Math.round(performance.now() - inizio)
    let guasto: ReturnType<typeof diagnosiLista> | undefined
    let origine = 'path'
    for (const e of candidati) {
      origine = fonte && e === espandi(fonte, dip.casa) ? 'configured' : e === ORCA_APP ? 'bundled' : 'path'
      try {
        const lista = await leggi(e, "bot")
        if (!Array.isArray(lista?.bots)) throw new ErroreRispostaCli('Invalid bot list', 'invalid_response')
        bots = botUnici(lista.bots)
        mem.buono = e
        mem.erroreLista = undefined
        mem.quandoLista = dip.adesso()
        mem.riprova.delete("bot")
        if (ripresa) opzioni.registraLista?.({ status: 'recovered', source: origine, elapsedMs: durata() })
        break
      } catch (errore) {
        mem.erroreLista = String((errore as Error)?.message ?? errore)
        guasto = diagnosiLista(errore)
        // A reachable executable that fails a query must not silently switch environments.
        if ((errore as NodeJS.ErrnoException)?.code !== "ENOENT") break
      }
    }
    if (guasto && mem.erroreLista) {
      const ora = dip.adesso()
      mem.riprova.set("bot", ora + RETRY_MS)
      opzioni.registraLista?.({
        status: 'failed', ...guasto, source: origine, elapsedMs: durata(), timeoutMs: CLI_TIMEOUT_MS,
        cacheAgeMs: mem.quandoLista === undefined ? undefined : Math.max(0, ora - mem.quandoLista),
        retryInMs: RETRY_MS
      })
    }
  }
  const buono = mem.buono
  if (!buono) throw new Error(mem.erroreLista || "Orca CLI unavailable")
  const prova = async (nome: NomeComando, bot?: string) => {
    const chiave = bot ? nome + ":" + bot : nome
    if (rimane() <= 0 || (!opzioni.tutto && dip.adesso() < (mem.riprova.get(chiave) ?? 0))) return null
    try {
      const r = await leggi(buono, nome, bot)
      mem.riprova.delete(chiave)
      return r
    } catch {
      mem.riprova.set(chiave, dip.adesso() + RETRY_MS)
      return null
    }
  }
  const prima = mem.grezza
  const tutto = Boolean(opzioni.tutto) || !prima
  // I comandi di un bot vanno col suo id: un bot rinominato («👑 Atlas») resta lo stesso bot.
  const ids = bots.map((b) => String(b?.id ?? '')).filter((id) => ID_BOT.test(id))
  const perBot: CliGrezza['perBot'] = {}
  for (const id of ids) if (prima?.perBot[id]) perBot[id] = { ...prima.perBot[id] }
  const grezza: CliGrezza = { bots, perBot, schede: prima?.schede ?? [], automazioni: prima?.automazioni ?? [], posta: prima?.posta ?? [], operai: prima?.operai ?? [] }
  type Passo = () => Promise<void>
  const letti = new Set<string>()
  const diBot = (id: string, cosa: 'item' | 'lavori' | 'chat'): Passo => async () => {
    const r = await prova(cosa, id)
    if (cosa === "item" && r !== null) letti.add(id)
    perBot[id] = { ...perBot[id], ...(r === null && perBot[id]?.[cosa] !== undefined ? {} : { [cosa]: r }) }
  }
  const schede: Passo = async () => {
    const r = await prova('schede')
    if (r || !prima) grezza.schede = r?.worktrees ?? []
  }
  const posta: Passo = async () => {
    const r = await prova('posta')
    if (r || !prima) grezza.posta = r?.messages ?? []
  }
  const operai: Passo = async () => {
    const r = await prova('operai')
    if (r || !prima) grezza.operai = r?.workers ?? []
  }
  const automazioni: Passo = async () => {
    const r = await prova('automazioni')
    if (r || !prima) grezza.automazioni = r?.automations ?? []
  }
  const prioritario = opzioni.prioritario && ids.includes(opzioni.prioritario) ? opzioni.prioritario : ''
  const coda = ids.filter((id) => opzioni.tuttiGliItem || id === prioritario)
  const inCoda = new Set(coda)
  const resto = ids.flatMap((id) => [...(inCoda.has(id) ? [] : [diBot(id, "item")]), diBot(id, "lavori"), diBot(id, "chat")])
  resto.push(automazioni)
  const ruota = <T>(lista: T[], turno: number) => [...lista.slice(turno % lista.length), ...lista.slice(0, turno % lista.length)]
  const quanti = tutto ? resto.length : Math.max(1, Math.floor(opzioni.quanti ?? 1))
  const dettagli = ruota(resto, mem.turno).slice(0, Math.min(MAX_DETAILS, quanti))
  const codaOrdinata = ruota(coda, mem.turnoCoda)
  const nucleo = [schede, posta, operai]
  const ulteriori: { passo: Passo; coda: boolean }[] = []
  for (let i = 0, j = 0; i < codaOrdinata.length || j < dettagli.length;) {
    for (let n = 0; n < 2 && i < codaOrdinata.length; n++) ulteriori.push({ passo: diBot(codaOrdinata[i++], "item"), coda: true })
    if (j < dettagli.length) ulteriori.push({ passo: dettagli[j++], coda: false })
  }
  // Share one pool, interleaving queue and detail reads so both advance on slow connections.
  const passi = [...nucleo, ...ulteriori.map(({ passo }) => passo)]
  let prossimo = 0, pubblicazione: Promise<void> | undefined
  mem.codaCompleta = false
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (prossimo < passi.length && rimane() >= (prossimo < nucleo.length ? 1 : MIN_DETAIL_MS)) {
      const i = prossimo++
      await passi[i]()
      if (i < nucleo.length && !pubblicazione && opzioni.pubblica) {
        const foto = { ...grezza, perBot: { ...perBot } }
        pubblicazione = opzioni.pubblica(foto).catch(() => {
          // Publishing an intermediate picture must not discard the completed reads.
        })
      }
    }
  }))
  await pubblicazione
  mem.codaCompleta = !mem.erroreLista && coda.length > 0 && coda.every((id) => letti.has(id))
  const avviati = ulteriori.slice(0, Math.max(0, prossimo - nucleo.length))
  const codeAvviate = avviati.filter((p) => p.coda).length
  mem.turno = (mem.turno + avviati.length - codeAvviate) % resto.length
  mem.turnoCoda = (mem.turnoCoda + codeAvviate) % Math.max(1, coda.length)
  mem.grezza = grezza
  return grezza
}

/** Quanti comandi ha la rotazione, con questi bot: serve a spartirli tra i giri. */
export const comandiARotazione = (bot: number): number => Math.max(1, bot * 3 - 1 + 1)

/** One bounded pass without a cache. */
export const leggiCli = (dip: Dipendenze, percorsoOrca = ''): Promise<CliGrezza> => leggiCliAGiri(dip, percorsoOrca, memoriaCli(), { tutto: true })

/** Il file di stato facoltativo. Senza un percorso non si legge niente: chi chiama non deve nemmeno arrivare qui. */
export async function leggiMotore(dip: Dipendenze, percorso: string): Promise<any> {
  if (!percorso.trim()) throw new Error('no state file set')
  return JSON.parse(await dip.leggiFile(espandi(percorso.trim(), dip.casa)))
}

const NOME_CASA = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

/**
 * Che immagine è, dai suoi byte e non dal nome: un file che non è quello che dice di essere si scarta.
 * `intera` dice come va mostrata: una figura su fondo trasparente (PNG con l'alfa, SVG) si vede tutta,
 * centrata; una foto piena (JPEG, PNG senza alfa) riempie il riquadro e si ritaglia ai lati.
 */
export function tipoImmagine(nome: string, b: Uint8Array): { mime: string; intera: boolean } | null {
  const inizio = (firma: number[]) => firma.every((x, i) => b[i] === x)
  if (nome === 'pfp.png' || nome === 'avatar.png') {
    // Firma PNG, poi IHDR: il tipo di colore (byte 25) 4 o 6 ha l'alfa.
    if (b.length < 33 || !inizio([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return null
    return { mime: 'image/png', intera: b[25] === 4 || b[25] === 6 }
  }
  if (nome === 'pfp.jpg') return b.length > 3 && inizio([0xff, 0xd8, 0xff]) ? { mime: 'image/jpeg', intera: false } : null
  if (nome === 'pfp.svg') return /^﻿?\s*(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(new TextDecoder().decode(b.subarray(0, 2048))) ? { mime: 'image/svg+xml', intera: true } : null
  return null
}

/**
 * L'immagine di un bot che in Orca ha un avatar caricato: `avatar.png` nella sua casa e, solo se manca o
 * non è buono, pfp.png, pfp.svg, pfp.jpg. Vale il primo che è un file normale, non vuoto, fino a 1 MB, e
 * che è davvero un'immagine di quel tipo. Niente altri nomi e niente collegamenti: il percorso vero deve
 * essere proprio `<case dei bot>/<casa>/<nome>`.
 * `chiave` è l'id del caricamento scritto in bot.json (`upload:<id>`): entra nell'impronta, così una
 * foto ricaricata in Orca si rilegge sempre, anche se il file avesse la stessa misura e la stessa data.
 * `prima` è la foto letta al giro prima: se né l'id né il file sono cambiati non viene riletta.
 */
export async function leggiPfp(dip: Dipendenze, radiceVera: string, casa: string, chiave = '', prima: FotoSua | null = null): Promise<FotoSua | null> {
  if (!NOME_CASA.test(casa)) return null
  for (const nome of NOMI_PFP) {
    try {
      const percorso = `${radiceVera}/${casa}/${nome}`
      const s = await dip.stato(percorso)
      if (!s.file || s.byte < 1 || s.byte > MASSIMO_PFP) continue
      if ((await dip.vero(percorso)) !== percorso) continue
      const impronta = `${chiave ? chiave + ':' : ''}${nome}:${s.byte}:${s.modificato}`
      if (prima?.impronta === impronta) return prima
      const byte = await dip.leggiByte(percorso, MASSIMO_PFP)
      const tipo = byte.length <= MASSIMO_PFP ? tipoImmagine(nome, byte) : null
      if (!tipo) continue
      return { impronta, intera: tipo.intera, url: `data:${tipo.mime};base64,${Buffer.from(byte).toString('base64')}` }
    } catch {
      // Non c'è, o non si legge: si prova il nome dopo.
    }
  }
  return null
}

/**
 * La mascotte di Orca con quell'id, letta dall'app installata su questa macchina. Solo un file col nome
 * fatto come quelli di Orca, normale (niente collegamenti), fino a 1 MB, che sia davvero un SVG e non
 * porti codice né risorse esterne. `prima`: la foto del giro prima, che non si rilegge se il file è lo stesso.
 */
export async function leggiMascotta(dip: Dipendenze, id: string, prima: FotoSua | null = null, cartelle: readonly string[] = MASCOTTE_ORCA): Promise<FotoSua | null> {
  if (!/^[A-Z][0-9]$/.test(id)) return null
  for (const cartella of cartelle) {
    try {
      const nome = (await dip.elenca(cartella)).filter((n) => FILE_MASCOTTA.exec(n)?.[1] === id).sort()[0]
      if (!nome) continue
      const percorso = `${cartella}/${nome}`
      const s = await dip.stato(percorso)
      if (!s.file || s.byte < 1 || s.byte > MASSIMO_PFP) continue
      const impronta = `mascot:${nome}:${s.byte}:${s.modificato}`
      if (prima?.impronta === impronta) return prima
      const byte = await dip.leggiByte(percorso, MASSIMO_PFP)
      if (!tipoImmagine('pfp.svg', byte) || SVG_VIETATO.test(new TextDecoder().decode(byte))) continue
      return { impronta, intera: true, url: `data:image/svg+xml;base64,${Buffer.from(byte).toString('base64')}` }
    } catch {
      // La cartella non c'è, o il file non si legge: si prova la prossima.
    }
  }
  return null
}

/**
 * La foto profilo di ogni bot, dalla sua casa. Comanda il campo `avatar` del bot.json, come nella barra
 * laterale di Orca: un'emoji non fa leggere nessun file, una mascotte (`mascot:N1`) si legge dall'app di
 * Orca (vedi leggiMascotta), e un `pfp.*` lasciato nella casa non vince mai su di loro; solo con
 * `upload:<id>` si legge l'immagine dalla casa (vedi leggiPfp).
 * Sola lettura; dal bot.json escono solo id, nome e avatar. Una casa illeggibile si salta; un bot senza
 * avatar c'è lo stesso (la sua casa va tenuta d'occhio). `prima` sono le foto del giro prima.
 */
export async function leggiFoto(dip: Dipendenze, cartella = CASE_BOT, prima: FotoBot[] = [], mascotte: readonly string[] = MASCOTTE_ORCA): Promise<FotoBot[]> {
  const radice = espandi(cartella, dip.casa)
  const nomi = (await dip.elenca(radice)).filter((n) => NOME_CASA.test(n)).sort().slice(0, 60)
  const radiceVera = await dip.vero(radice).catch(() => '')
  const gia = new Map(prima.map((f) => [f.casa, f.sua]))
  const foto: FotoBot[] = []
  for (const casa of nomi) {
    let bot: any = null
    try {
      bot = JSON.parse(await dip.leggiFile(`${radice}/${casa}/bot.json`))
    } catch {
      // Non è la casa di un bot, o il file non si legge.
    }
    if (!bot || typeof bot !== 'object') continue
    const avatar = typeof bot.avatar === 'string' ? bot.avatar.trim().slice(0, 80) : ''
    const scelta = avatarDi(avatar)
    const sua =
      radiceVera && scelta?.tipo === 'caricata' ? await leggiPfp(dip, radiceVera, casa, scelta.chiave, gia.get(casa) ?? null) : scelta?.tipo === 'mascotte' ? await leggiMascotta(dip, scelta.id, gia.get(casa) ?? null, mascotte) : null
    foto.push({ id: String(bot.id ?? ''), nome: String(bot.name ?? casa), casa, avatar, sua })
  }
  return foto
}

/**
 * I file di stato delle prove in corso, com'è scritto ognuno: `attive/<id>.json` e basta (i `.json.tmp`
 * della scrittura atomica non sono file di stato). Solo file normali, non collegamenti, fino a 64 kB.
 * Null: la sandbox non c'è su questa macchina. Vuoto: c'è, e non gira niente (o `attive/` non è ancora nata).
 * Un file che sparisce tra l'elenco e la lettura è una prova appena finita: si salta.
 */
export async function leggiSandbox(dip: Dipendenze, cartella = SANDBOX): Promise<StatoLetto[] | null> {
  const radice = espandi(cartella, dip.casa)
  try {
    await dip.elenca(radice)
  } catch {
    return null
  }
  let nomi: string[]
  try {
    nomi = (await dip.elenca(`${radice}/attive`)).filter((n) => NOME_STATO.test(n)).sort().slice(-MASSIMO_PROVE)
  } catch {
    return []
  }
  const letti: StatoLetto[] = []
  for (const nome of nomi) {
    try {
      const percorso = `${radice}/attive/${nome}`
      const s = await dip.stato(percorso)
      if (!s.file || s.byte < 2 || s.byte > MASSIMO_STATO) continue
      letti.push({ nome, testo: new TextDecoder().decode(await dip.leggiByte(percorso, MASSIMO_STATO)) })
    } catch {
      // Sparito nel frattempo, o illeggibile.
    }
  }
  return letti
}

/**
 * Il registro di una prova: `nome` è solo un nome di file (`<data>-<nome>.log`), cercato dentro
 * `registri/` e in nessun altro posto. Deve essere un file normale, non un collegamento, col percorso vero
 * proprio lì dentro, fino a 512 kB. Null: non c'è (ancora), o non è leggibile così.
 */
export async function leggiRegistro(dip: Dipendenze, nome: string, cartella = SANDBOX): Promise<string | null> {
  if (!NOME_REGISTRO.test(nome)) return null
  try {
    const radice = await dip.vero(`${espandi(cartella, dip.casa)}/registri`)
    const percorso = `${radice}/${nome}`
    const s = await dip.stato(percorso)
    if (!s.file || s.byte > MASSIMO_REGISTRO) return null
    if ((await dip.vero(percorso)) !== percorso) return null
    return new TextDecoder().decode(await dip.leggiByte(percorso, MASSIMO_REGISTRO))
  } catch {
    return null
  }
}
