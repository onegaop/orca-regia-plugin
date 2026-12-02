// La finestra di contesto nel pannello: il bordo della foto come contatore, i due numeri nel tabellone e la vista
// Context. Il dato viene dal file di stato (`contesto` e `finestra` di ogni agente, vedi il README): senza un file, o
// se nessun agente lo porta, qui non si disegna niente e la scheda non c'è.
//
// Non importa viste.js, che importa questo file: sarebbe un cerchio, e il pannello partirebbe o no a seconda di quale
// si carica per primo. Gli attrezzi glieli dà viste.js (`usa`) mentre si carica; chi arriva qui passa comunque da lì.
import { EDIZIONE } from './edizione.js'
import { T } from './testi.js'

let azApri, chatDi, chiaveIcona, comeSiLegge, dici, durata, e, fa, fornitoreDi, gettoni, gruppiTabellone, info, oraDi, plurale, ritratto, suaDi
export function usa(attrezzi) {
  ;({ azApri, chatDi, chiaveIcona, comeSiLegge, dici, durata, e, fa, fornitoreDi, gettoni, gruppiTabellone, info, oraDi, plurale, ritratto, suaDi } = attrezzi)
}
const ALTRO = EDIZIONE.contesto || {}

/** Quanto contesto ha usato una sessione, in percento (anche con la virgola). Null: il dato non c'è, e non si inventa. */
export const pctContesto = (a) => {
  if (!a) return null
  if (typeof a.contesto === 'number' && a.contesto > 0 && typeof a.finestra === 'number' && a.finestra > 0) return (100 * a.contesto) / a.finestra
  return typeof a.contestoPct === 'number' && Number.isFinite(a.contestoPct) ? a.contestoPct : null
}
/** C'è qualcosa da disegnare? Senza un dato, niente scheda, niente numeri e nessuno spazio in più nella mappa. */
export const presente = (q) => Boolean(ALTRO.sempre) || q.progetti.some((p) => p.agenti.some((a) => pctContesto(a) !== null))
/** Lo stesso, per le stanze della mappa. */
export const nelleStanze = (stanze) => Boolean(ALTRO.sempre) || stanze.some((s) => s.agenti.some((a) => pctContesto(a) !== null))
/**
 * Il bordo della foto come contatore della finestra di contesto. Funzione pura: serve anche alle prove.
 *   - `numero`: la percentuale intera che si scrive, la stessa della barra «context» nelle schede;
 *   - `tono`: `ok` sotto il 60%, `ambra` dal 60, `rosso` dall'80 (le soglie della barra nelle schede). Si decide
 *     sul numero scritto, così «60%» non è mai verde;
 *   - `tratto`: quanta parte del perimetro è piena, da 0 a 100;
 *   - `lati`: la stessa cosa lato per lato (sinistro dal basso, alto da sinistra, destro dall'alto, basso da
 *     destra), ognuno da 0 a 100: si parte dall'angolo in basso a sinistra e si gira in senso orario, quindi
 *     il 60% cade sul lato destro e l'80% su quello basso.
 * Null se il dato manca (null, undefined, non un numero, negativo): il bordo resta com'è.
 */
export function bordoContesto(pct) {
  if (typeof pct !== 'number' || !Number.isFinite(pct) || pct < 0) return null
  const numero = Math.round(pct), pieno = Math.min(100, pct)
  const lati = [0, 1, 2, 3].map((i) => Math.round(Math.max(0, Math.min(1, (pieno - 25 * i) / 25)) * 1000) / 10)
  return { numero, tono: numero >= 80 ? 'rosso' : numero >= 60 ? 'ambra' : 'ok', tratto: Math.round(pieno * 10) / 10, lati }
}
/** La parte piena del bordo come tracciato SVG su un quadrato di lato `s` con l'angolo in alto a sinistra in (x, y). Vuoto allo 0%. */
export function tracciatoBordo(lati, x = 0, y = 0, s = 100) {
  const [l, t, r, b] = lati.map((v) => (v * s) / 100), n = (v) => Math.round(v * 100) / 100
  if (l <= 0) return ''
  return `M${n(x)} ${n(y + s)}V${n(y + s - l)}${t > 0 ? `H${n(x + t)}` : ''}${r > 0 ? `V${n(y + r)}` : ''}${b > 0 ? `H${n(x + s - b)}` : ''}${b >= s ? 'Z' : ''}`
}
/** Il contatore di un agente, pronto per `ritratto`. `vecchio`: è l'ultimo valore di un file di stato fermo. Null: manca. */
export function ctxDi(a) {
  const c = bordoContesto(pctContesto(a))
  return c ? { ...c, vecchio: a.vecchio !== undefined } : null
}
const dettoCtx = (a) => (a.contesto && a.finestra ? T.stat.contextUsed(gettoni(a.contesto), gettoni(a.finestra)) : T.contesto.used)
/** Il numero piccolo sotto il nome, a cifre allineate, nel colore della soglia. Niente se il dato manca. */
export function numeroCtx(a, tag = 'span') {
  const c = ctxDi(a)
  return c ? `<${tag} class="pct-ctx k-${c.tono}${c.vecchio ? ' vecchio' : ''}" title="${e(dettoCtx(a))}${c.vecchio ? T.contesto.stopped : ''}"><b class="num">${c.numero}%</b></${tag}>` : ''
}

/** Il bordo della foto come contatore: la traccia spenta (nel CSS) e la parte piena nel colore della soglia. Il disegno è SVG: la pagina può vietare gli stili in linea. */
export const bordo = (ctx) => `<svg class="bordo k-${ctx.tono}${ctx.vecchio ? ' vecchio' : ''}" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${ctx.tratto > 0 ? `<path d="${tracciatoBordo(ctx.lati)}" vector-effect="non-scaling-stroke"/>` : ''}</svg>`

/** La finestra di contesto di un bot nel diagramma: quella del suo avatar nell'Office. Null: non si sa. */
export function diBot(q, b) {
  const a = q.progetti.flatMap((p) => p.agenti).filter((x) => x.bot && x.nome.toLowerCase() === b.nome.toLowerCase()).at(-1)
  if (a && ctxDi(a)) return ctxDi(a)
  return ALTRO.diBot ? bordoContesto(ALTRO.diBot(b)) : null
}
/** Il contatore della finestra sulla foto di un nodo del diagramma: traccia, parte piena e il numero accanto. */
export function metro(ctx, x, y, s, numero) {
  const k = `k-${ctx.tono}${ctx.vecchio ? ' vecchio' : ''}`
  return `<g class="ctx-n ${k}"><rect class="traccia" x="${x}" y="${y}" width="${s}" height="${s}"/>${ctx.tratto > 0 ? `<path class="metro" d="${tracciatoBordo(ctx.lati, x, y, s)}"/>` : ''}${numero ? `<text class="pct" ${numero}>${ctx.numero}%</text>` : ''}</g>`
}
/** Lo stesso contatore su un avatar della mappa dell'Office, e il numero sotto il nome di chi è alla scrivania. */
export const metroAvatar = (ctx, x, y, s) => `<rect class="traccia" x="${x}" y="${y}" width="${s}" height="${s}"/>${ctx.tratto > 0 ? `<path class="metro k-${ctx.tono}${ctx.vecchio ? ' vecchio' : ''}" d="${tracciatoBordo(ctx.lati, x, y, s)}"/>` : ''}`
export const numeroAvatar = (ctx, x, y) => `<text class="pct k-${ctx.tono}${ctx.vecchio ? ' vecchio' : ''}" x="${x}" y="${y}" text-anchor="middle">${ctx.numero}%</text>`
/** La riga del riquadro al passaggio del mouse. */
export const riga1 = (ctx, a = null) => T.contesto.hover(ctx.numero, a && a.finestra ? gettoni(a.finestra) : '')

// ---------- il tabellone ----------
/** Chi si conta. */
const chiSiConta = (q, tutti) => [...tutti, ...(ALTRO.inPiu ? ALTRO.inPiu(q, tutti) : [])]
/** I gruppi del tabellone: chi è dal 60% in su, dal più pieno. Chi non ha il dato non si conta. */
export function gruppi(q, tutti) {
  const pieni = chiSiConta(q, tutti).map((a) => ({ ...a, ctx: ctxDi(a) })).filter((a) => a.ctx && a.ctx.numero >= 60).sort((x, y) => y.ctx.tratto - x.ctx.tratto || y.ctx.numero - x.ctx.numero)
  return { ctx80: pieni.filter((a) => a.ctx.numero >= 80), ctx60: pieni.filter((a) => a.ctx.numero < 80) }
}
export const conti = (g) => ({ ctx80: g.ctx80.length, ctx60: g.ctx60.length })
/**
 * Due numeri su una riga loro, che c'è solo quando qualcuno è dal 60% in su. Aprono l'elenco di chi è oltre
 * la soglia; da lì, e da «Context ›», si va alla vista Context.
 */
export function voci(g) {
  const voce = (chiave, lista, classe, dentro, dice) => ({ chiave, lista, classe, ctx: true, stato: '', fornitore: '', dentro: `<span>${dentro}</span>`, dice })
  return [
    voce('ctx80', g.ctx80, 'c-errore ctx', T.contesto.badge80, T.contesto.over80(plurale(g.ctx80.length, ...T.contesto.windowIs))),
    voce('ctx60', g.ctx60, 'c-aspetta ctx', T.contesto.badge60, T.contesto.over60(plurale(g.ctx60.length, ...T.contesto.windowIs)))
  ].filter((v) => v.lista.length)
}
export const riga = (tasti) => `<div class="tab-ctx">${tasti.join('')}<button type="button" class="collega" data-vista="contesto" data-k="tab:contesto">${T.contesto.link}</button></div>`
/** La scheda della vista: il numero conta chi è dal 60% della finestra in su, in ambra se ce n'è. */
export function schede(q) {
  if (!presente(q)) return []
  const g = gruppiTabellone(q), n = g.ctx80.length + g.ctx60.length
  return [['contesto', T.contesto.tab, n, n ? 'aspetta' : '']]
}

/** Il quadrato vuoto di chi una foto non ce l'ha (un agente in un terminale), nelle righe della finestra di contesto. */
const QUADRATO = '<i class="vuoto" aria-hidden="true"></i>'
/** L'elenco sotto «context ≥80%» e «60-80%»: foto quadrata (o quadrato vuoto), nome, percentuale e stato. Ogni riga porta alla vista Context. */
export function elenco(q, v, quanti) {
  const fotoBot = new Map(q.bot.map((b) => [b.nome.toLowerCase(), { ico: chiaveIcona(b), foto: b.foto, sua: suaDi(b), emoji: b.emoji ?? null }]))
  const riga = (a) => {
    const f = a.bot ? fotoBot.get(a.nome.toLowerCase()) : null
    const faccia = a.bot ? ritratto({ nome: a.nome, bot: true, ico: f ? f.ico : a.nome, foto: f ? f.foto : null, sua: f ? f.sua : null, emoji: f ? f.emoji : null }) : QUADRATO
    return `<li><button type="button" class="chi-r ctx-r k-${a.ctx.tono}" data-vista="contesto" data-k="ctx:${e(a.chiave)}" title="${e(T.contesto.seeIn(dettoCtx(a)))}">${faccia}<span class="chi-nome taglia">${e(a.nome)}</span><span class="chi-dove"><b class="num">${a.ctx.numero}%</b> · ${e(dici(a.stato))}${a.ctx.vecchio ? ` · ${T.fermo.notUpdated}` : ''}</span></button></li>`
  }
  const resto = v.lista.length - quanti
  return `<div class="tab-chi ${v.classe.split(' ')[0]}" id="tab-chi" role="group" aria-label="${e(v.dice)}"><p class="tab-chi-t"><span>${e(v.dice)}</span><button type="button" class="collega" data-vista="contesto" data-k="chi:contesto">${T.contesto.showIn}</button></p><ul>${v.lista.slice(0, quanti).map(riga).join('')}</ul>${resto > 0 ? `<p class="muto">${T.contesto.more(resto)}</p>` : ''}</div>`
}

// ---------- Context: le finestre di contesto di bot e agenti, dal più pieno ----------
/** La barra sottile con le due tacche fisse al 60 e all'80%. */
const barraSoglie = (ctx) => `<svg class="barra-f k-${ctx.tono}" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true"><rect class="fondo" y="3" width="100" height="6"/>${ctx.tratto > 0 ? `<rect class="pieno" y="3" width="${ctx.tratto}" height="6"/>` : ''}<path class="tacca" d="M60 0V12M80 0V12" vector-effect="non-scaling-stroke"/></svg>`
/**
 * Le righe della vista Context. Funzione pura: serve anche alle prove.
 * `con`: gli agenti dell'Office (un avatar per bot) che hanno il dato, dal più pieno. `senza`: chi non ce
 * l'ha, in fondo: gli agenti di cui il file non dice il contesto e i bot che non hanno una sessione aperta.
 * Lo stato di ogni riga è cosa sta facendo e da quanto.
 */
export function righeContesto(q, ora) {
  const g = gruppiTabellone(q)
  const fase = ALTRO.fasi ? ALTRO.fasi(q, (quando) => fa(quando, ora)) : () => null
  const statoDi = (a) => {
    const f = fase(a)
    if (f) return f
    const secondi = a.daSecondi ?? (a.da ? (ora - a.da) / 1000 : null)
    return { fase: '', testo: secondi === null ? dici(a.stato) : T.contesto.since(a.stato, dici(a.stato), durata(secondi)) }
  }
  const righe = chiSiConta(q, g.tutti).map((a) => ({ a, ctx: ctxDi(a), stato: statoDi(a) }))
  const con = righe.filter((r) => r.ctx).sort((x, y) => y.ctx.tratto - x.ctx.tratto || y.ctx.numero - x.ctx.numero || x.a.nome.localeCompare(y.a.nome))
  const inUfficio = new Set(g.tutti.filter((a) => a.bot).map((a) => a.nome.toLowerCase()))
  const senza = [
    ...righe.filter((r) => !r.ctx).map((r) => ({ ...r, perche: q.fonti.motore.spento ? T.contesto.why.noFile : r.a.vecchio !== undefined || !q.fonti.motore.ok ? T.contesto.why.stopped : fornitoreDi(r.a) === 'claude' ? T.contesto.why.notYet : T.contesto.why.unknown })),
    ...q.bot.filter((b) => !inUfficio.has(b.nome.toLowerCase()) && !(ALTRO.diBot && ALTRO.diBot(b) !== null)).map((b) => ({ a: { nome: b.nome, bot: true, stato: 'fermo', senzaSessione: true }, ctx: null, stato: { fase: '', testo: '' }, perche: T.contesto.why.noSession }))
  ]
  return { con, senza }
}
export function contesto(q, ora) {
  const { con, senza } = righeContesto(q, ora)
  const fotoBot = new Map(q.bot.map((b) => [b.nome.toLowerCase(), { ico: chiaveIcona(b), foto: b.foto, sua: suaDi(b), emoji: b.emoji ?? null, chat: chatDi(b) }]))
  const faccia = (a) => {
    const f = a.bot ? fotoBot.get(a.nome.toLowerCase()) : null
    return a.bot ? ritratto({ nome: a.nome, bot: true, ico: f ? f.ico : a.nome, foto: f ? f.foto : null, sua: f ? f.sua : null, emoji: f ? f.emoji : null }) : QUADRATO
  }
  const bersaglioDi = (a) => (a.bot && fotoBot.get(a.nome.toLowerCase())?.chat) || { percorso: a.cartella, terminale: a.terminale, server: a.server }
  const dove = (a) => (a.bot ? T.bot.tag : a.progetto || T.ufficio.agent)
  const riga = ({ a, ctx, stato }) =>
    `<li><button type="button" class="fin k-${ctx.tono}${ctx.vecchio ? ' vecchio' : ''}${stato.fase ? ' in-ciclo' : ''}" data-k="fin:${e(a.chiave)}"${azApri(bersaglioDi(a))}${info(`${a.nome} · ${dove(a)}`, dettoCtx(a), stato.testo, ALTRO.misurato ? ALTRO.misurato(a, oraDi) : '', ctx.vecchio ? T.contesto.stoppedSince(oraDi(a.vecchio)) : '', a.bot ? T.contesto.clickChat : T.contesto.clickTerminal)}>${faccia(a)}<span class="fin-n taglia">${e(a.nome)}</span>${barraSoglie(ctx)}<b class="fin-p num">${ctx.numero}%</b><span class="fin-s taglia">${e(stato.testo)}${ctx.vecchio ? ` · ${T.fermo.notUpdated}` : ''}</span></button></li>`
  const rigaSenza = ({ a, perche }) =>
    `<li><div class="fin senza"${info(`${a.nome} · ${dove(a)}`, T.contesto.noDataHover(perche))}>${faccia(a)}<span class="fin-n taglia">${e(a.nome)}</span><span class="fin-vuota" aria-hidden="true"></span><b class="fin-p num" aria-label="${T.contesto.noDataAria}">—</b><span class="fin-s taglia">${e(perche)}</span></div></li>`
  const pieni = con.filter((r) => r.ctx.numero >= 60).length
  return `<h2>${T.contesto.title} <small class="num">${con.length}</small></h2>
    ${con.length ? `<ul class="finestre">${con.map(riga).join('')}</ul>` : `<p class="niente">${q.fonti.motore.spento ? T.contesto.needFile : q.fonti.motore.ok ? T.contesto.none : T.contesto.noneStopped}</p>`}
    ${con.length ? `<p class="come muto">${pieni ? T.contesto.atLeast60(plurale(pieni, ...T.contesto.window)) : T.contesto.nobody60} ${T.contesto.legend}</p>` : ''}
    ${senza.length ? `<h2>${T.contesto.noData} <small class="num">${senza.length}</small></h2><ul class="finestre senza-dato">${senza.map(rigaSenza).join('')}</ul>` : ''}
    ${comeSiLegge(T.contesto.how(q))}`
}
