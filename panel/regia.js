import * as V from './viste.js'
import { T } from './testi.js'

import { avatar, disattivaAzioni, snapshot } from "./board.js"
const $ = (id) => document.getElementById(id)
const VISTE = { panoramica: V.panoramica, coda: V.coda, flussi: V.flussi, ufficio: V.ufficio, contesto: V.contesto, incroci: V.incroci }

// Fermo: lo chiede il sistema («riduci movimento») oppure l'impostazione «Animations: off» del plugin, che
// arriva col quadro e mette la classe `fermo` sulla pagina (il CSS ferma tutto anche lì).
const diSistema = matchMedia('(prefers-reduced-motion: reduce)').matches
let fermo = diSistema
function animazioni(q) {
  fermo = diSistema || Boolean(q && q.fermo)
  document.documentElement.classList.toggle('fermo', fermo)
}

let quadro = null
let vista = 'panoramica'
// `aperte`: le voci della coda con la domanda aperta (per uid), così un ridisegno non le richiude.
// Della coda: `filtro` («oggi», «decidere», «corso»), `progetto` (una corsia sola; undefined: tutte) e
// `chiuse`, le corsie richiuse, che restano nello storage del plugin (storage:own) tra una volta e l'altra.
// Dell'Office: `lista` (l'elenco di schede al posto della mappa) e `scelto` (l'avatar con la scheda aperta).
// Della sandbox: `prova`, l'id della prova di cui è aperta la scheda (da qualsiasi vista).
const scelte = { lista: false, scelto: '', tipo: '', tutti: false, stato: '', fornitore: '', aperte: [], filtro: '', progetto: undefined, chiuse: [], prova: '' }
// L'elenco aperto sotto il tabellone: `fisso` l'ha aperto un clic (o un tocco), `sopra` il passaggio del mouse.
const tab = { fisso: '', sopra: '' }
const chiudiTab = () => { tab.fisso = ''; tab.sopra = '' }
// Gli agenti avviati dai bot che sono appena nati, che hanno appena finito o che non ci sono più: per un
// attimo il diagramma li disegna con la loro animazione (viste.js: nasce, spegne, esce).
// `passati`: chi è appena entrato nella stanza Sandbox dell'Office, o ne è appena uscito.
const mosse = { nati: new Map(), spenti: new Map(), usciti: [], entrati: new Map(), partiti: [], passati: new Map() }
const DURA_MOSSA = 1400
let timerMosse = 0
const ultimo = { vista: '', fonti: '', schede: '', piede: '', tabellone: '', prova: '' }
// I numeri del tabellone all'ultimo disegno: quando uno cambia, per un attimo si accende.
const contiPrima = new Map()
let caricamento

function metti(el, html, chiave) {
  // Ridisegna solo se cambia: uno scorrimento o un fuoco non saltano a ogni giro.
  if (ultimo[chiave] === html) return
  ultimo[chiave] = html
  // Un ridisegno non deve far perdere il punto: restano lo scorrimento dei riquadri che si scorrono
  // e il fuoco della tastiera, ritrovati per chiave.
  const scorsi = [...el.querySelectorAll('[data-scorre]')].map((r) => [r.dataset.scorre, r.scrollTop])
  const fuoco = el.contains(document.activeElement) ? document.activeElement.dataset.k : ''
  el.innerHTML = html
  disattivaAzioni(el)
  for (const [nome, alto] of scorsi) for (const r of el.querySelectorAll('[data-scorre]')) if (r.dataset.scorre === nome) r.scrollTop = alto
  if (fuoco) [...el.querySelectorAll('[data-k]')].find((x) => x.dataset.k === fuoco && x.getClientRects().length)?.focus({ preventScroll: true })
  if (chiave === 'vista') nascondiFumetto()
  // Una foto profilo che non si è caricata non viene ritentata a ogni giro: resta l'icona disegnata.
  for (const f of el.querySelectorAll('[data-foto]')) if (rotte.has(sorgente(f))) f.classList.add('rotta')
  vesti(el)
}

// Foto profilo: se il file di una mascotte non si carica, al suo posto resta l'icona disegnata.
const rotte = new Set()
const sorgente = (f) => { const i = f.querySelector('img, image'); return i ? i.getAttribute('src') || i.getAttribute('href') : '' }
document.addEventListener('error', (evento) => {
  const f = evento.target instanceof Element ? evento.target.closest('[data-foto]') : null
  if (!f) return
  rotte.add(sorgente(f))
  f.classList.add('rotta')
}, true)

// ---------- le immagini caricate dei bot (avatar.png nella casa del bot) ----------
// Nel quadro c'è solo l'impronta del file: l'immagine arriva dal worker con regia.foto, una volta per
// impronta, e resta qui. viste.js lascia il posto vuoto (data-sua: l'id del bot; data-impronta) e `vesti` lo riempie.
const sue = new Map()
const chieste = new Map()
const guaste = new Set()
const IMMAGINE = /^data:image\/(png|jpeg|svg\+xml);base64,[A-Za-z0-9+/=]+$/
function vesti(el) {
  for (const f of el.querySelectorAll('[data-sua]')) {
    const { sua: id, impronta } = f.dataset
    const s = sue.get(id)
    if (s?.impronta !== impronta) {
      void chiedi(id, impronta)
      continue
    }
    const i = f.querySelector('img, image')
    i.setAttribute(i.localName === 'image' ? 'href' : 'src', s.url)
    f.classList.remove('rotta')
  }
}
async function chiedi(id, impronta) {
  if (chieste.get(id) === impronta) return
  chieste.set(id, impronta)
  try {
    const r = await avatar(id)
    if (!r || typeof r.url !== 'string' || !IMMAGINE.test(r.url)) return
    sue.set(id, { impronta: String(r.impronta), url: r.url })
    vesti(document)
  } catch {
    // Il worker non risponde: resta l'icona, e si riprova al prossimo ridisegno.
    chieste.delete(id)
  }
}
// Un'immagine caricata che il browser non riesce a mostrare: quel bot resta con l'icona disegnata.
const senzaGuaste = (q) => (guaste.size ? { ...q, bot: q.bot.map((b) => (b.fotoSua && guaste.has(b.id + '\n' + b.fotoSua.impronta) ? { ...b, fotoSua: null } : b)) } : q)
document.addEventListener('error', (evento) => {
  // Il simbolo di un fornitore che non si carica non c'entra con la foto del bot che gli sta sopra.
  const f = evento.target instanceof Element && !evento.target.closest('.marchio') ? evento.target.closest('[data-sua]') : null
  if (!f) return
  guaste.add(f.dataset.sua + '\n' + f.dataset.impronta)
  disegna()
}, true)

function disegna() {
  if (!quadro) return
  const ora = Date.now()
  // Se il file di stato è stato tolto, una vista che non ha più la sua scheda torna alla Overview. Se per un giro non si
  // legge, o non porta più il dato di nessuno, no: la vista resta e dice perché, e torna com'era quando torna lui.
  const schede = V.schede(quadro)
  if (quadro.fonti.motore.spento && !schede.some(([id]) => id === vista)) vista = 'panoramica'
  // Intanto la sua scheda resta, al suo posto: se no nessuna è selezionata, e Overlaps scivola dove stava Context.
  if (vista === 'contesto' && !schede.some(([id]) => id === vista)) schede.splice(4, 0, ['contesto', T.contesto.tab, 0, ''])
  metti($('fonti'), V.fonti(quadro, ora), 'fonti')
  metti(
    $('schede'),
    schede
      .map(([id, nome, n, tono]) => `<button role="tab" type="button" data-vista="${id}" class="${tono ? 'amb' : ''}" aria-selected="${id === vista}">${nome}<span class="conta">${n}</span></button>`)
      .join('<span class="p" aria-hidden="true">·</span>'),
    'schede'
  )
  metti($('scr'), V.piede(quadro), 'piede')
  metti($('tabellone'), V.tabellone(senzaGuaste(quadro), { vista, stato: scelte.stato, fornitore: scelte.fornitore, aperto: tab.sopra || tab.fisso, prova: scelte.prova }), 'tabellone')
  for (const el of $('tabellone').querySelectorAll('[data-conta]')) {
    const prima = contiPrima.get(el.dataset.conta)
    contiPrima.set(el.dataset.conta, el.textContent)
    // Il numero è cambiato: una piccola animazione (il CSS la spegne con «riduci movimento»).
    if (prima !== undefined && prima !== el.textContent && !fermo) el.classList.add(Number(el.textContent) > Number(prima) ? 'sale' : 'scende')
  }
  metti($('vista'), VISTE[vista](senzaGuaste(quadro), ora, { ...scelte, nati: [...mosse.nati.keys()], spenti: [...mosse.spenti.keys()], usciti: mosse.usciti, entrati: [...mosse.entrati.keys()], partiti: mosse.partiti, passati: [...mosse.passati.keys()] }), 'vista')
  // La scheda della prova scelta sta sotto ogni vista: dal vivo finché gira, col registro quando è finita.
  const prova = scelte.prova ? (quadro.sandbox?.prove ?? []).find((p) => p.id === scelte.prova) : null
  if (prova) copiaProva = prova
  if ($('prova')) metti($('prova'), scelte.prova ? V.schedaProva(quadro, ora, { prova: scelte.prova, registro: { stato: "manca" }, copia: copiaProva }) : '', 'prova')
}

let copiaProva = null
/** Quanti tentativi bloccati aveva ogni prova all'ultimo quadro. */
const bloccatiPrima = new Map()
const DURA_LAMPO = 950
let timerLampo = 0
/**
 * Un tentativo bloccato in più (rete, file, limiti): un lampo rosso sulla stanza, sul lucchetto e sul
 * conteggio di quella prova. Con «riduci movimento» niente lampo: cambia solo il numero.
 */
function lampeggia(q) {
  const scattate = new Set()
  for (const p of q.sandbox?.prove ?? []) {
    const prima = bloccatiPrima.get(p.id)
    bloccatiPrima.set(p.id, p.bloccati)
    if (prima !== undefined && p.bloccati > prima && p.stato !== 'finita') scattate.add(p.id)
  }
  for (const id of bloccatiPrima.keys()) if (!(q.sandbox?.prove ?? []).some((p) => p.id === id)) bloccatiPrima.delete(id)
  if (fermo || !scattate.size) return
  for (const el of document.querySelectorAll('[data-blocchi]')) {
    if (el.dataset.blocchi !== '*' && !scattate.has(el.dataset.blocchi)) continue
    el.classList.remove('lampo-r')
    void el.getBoundingClientRect()
    el.classList.add('lampo-r')
  }
  clearTimeout(timerLampo)
  timerLampo = setTimeout(() => { for (const el of document.querySelectorAll('.lampo-r')) el.classList.remove('lampo-r') }, DURA_LAMPO)
}
/** Gli agenti che in un quadro stanno nella stanza Sandbox, per chiave (anche gli ospiti). */
const nellaSandbox = (q) => {
  if (!q?.sandbox) return new Set()
  const s = V.inSandbox(q)
  return new Set([...s.perAgente.keys(), ...s.deiBot.map((x) => 'bot:' + x.bot.id), ...s.sciolte.map((p) => 'prova:' + p.id)])
}

/** Chi sono i figli dei bot in un quadro, per chiave. */
const figliIn = (q) => new Map((q?.bot ?? []).flatMap((b) => (b.figli ?? []).map((f) => [f.chiave, { ...f, bot: b.nome }])))
/** Gli agenti dell'Office in un quadro, per chiave, ognuno con la sua stanza. */
const agentiIn = (q) => new Map((q?.progetti ?? []).flatMap((p) => p.agenti.map((a) => [V.chiaveAgente(a, p.nome), { ...a, chiave: V.chiaveAgente(a, p.nome), progetto: p.nome }])))
/**
 * Tra un quadro e il successivo: chi è nato, chi ha appena finito, chi è sparito. Con «riduci movimento»
 * non si anima niente: i nodini compaiono e spariscono e basta. Al primo quadro nessuno «nasce».
 */
function muovi(prima, dopo) {
  if (fermo || !prima) return
  const c = Date.now() + DURA_MOSSA, vecchi = figliIn(prima), nuovi = figliIn(dopo)
  for (const [k, f] of nuovi) {
    const era = vecchi.get(k)
    if (!era) mosse.nati.set(k, c)
    else if (era.stato !== f.stato && (f.stato === 'finito' || f.stato === 'fermo')) mosse.spenti.set(k, c)
  }
  for (const [k, f] of vecchi) if (!nuovi.has(k)) mosse.usciti.push({ ...f, fino: c })
  mosse.usciti = mosse.usciti.filter((u) => !nuovi.has(u.chiave)).slice(-24)
  // Lo stesso per gli agenti nelle stanze dell'Office: chi arriva entra, chi non c'è più esce.
  const erano = agentiIn(prima), sono = agentiIn(dopo)
  for (const k of sono.keys()) if (!erano.has(k)) mosse.entrati.set(k, c)
  for (const [k, a] of erano) if (!sono.has(k)) mosse.partiti.push({ ...a, fino: c })
  mosse.partiti = mosse.partiti.filter((u) => !sono.has(u.chiave)).slice(-24)
  // Chi entra nella stanza Sandbox o ne esce compare lì (o di nuovo nella sua stanza) con un'animazione sua.
  const fuori = nellaSandbox(prima), dentro = nellaSandbox(dopo)
  for (const k of dentro) if (!fuori.has(k)) mosse.passati.set(k, c)
  for (const k of fuori) if (!dentro.has(k)) mosse.passati.set(k, c)
  if (!mosse.nati.size && !mosse.spenti.size && !mosse.usciti.length && !mosse.entrati.size && !mosse.partiti.length && !mosse.passati.size) return
  clearTimeout(timerMosse)
  timerMosse = setTimeout(posa, DURA_MOSSA + 50)
}
/** Finita l'animazione, nodini e avatar tornano fermi e quelli spariti se ne vanno. */
function posa() {
  const ora = Date.now()
  for (const m of [mosse.nati, mosse.spenti, mosse.entrati, mosse.passati]) for (const [k, fino] of m) if (fino <= ora) m.delete(k)
  mosse.usciti = mosse.usciti.filter((u) => u.fino > ora)
  mosse.partiti = mosse.partiti.filter((u) => u.fino > ora)
  disegna()
  if (mosse.nati.size || mosse.spenti.size || mosse.usciti.length || mosse.entrati.size || mosse.partiti.length || mosse.passati.size) timerMosse = setTimeout(posa, 300)
}

function carica() {
  if (!caricamento) {
    caricamento = (async () => {
      try {
        const nuovo = await snapshot()
        $("avviso").hidden = true
        if (!nuovo) return
        const prima = quadro
        quadro = nuovo
        animazioni(quadro)
        muovi(prima, quadro)
        disegna()
        lampeggia(quadro)
      } catch {
        const avviso = $("avviso")
        avviso.textContent = "Regia is disconnected. Click Regia in Orca to reopen the dashboard."
        avviso.hidden = false
        if (!quadro) $("vista").textContent = "No dashboard data available."
      }
    })().finally(() => { caricamento = undefined })
  }
  return caricamento
}

// ---------- andare a una scheda: si scorre fin lì e la si evidenzia un attimo ----------
const spegni = new WeakMap()
function lampo(el) {
  clearTimeout(spegni.get(el))
  el.classList.remove('lampo')
  void el.offsetWidth
  el.classList.add('lampo')
  spegni.set(el, setTimeout(() => el.classList.remove('lampo'), 1800))
}

/** `dove` è «coda» (la vista Queue, da capo e senza filtri) oppure «bot:Nome» (la sua scheda nella Panoramica). */
function vai(dove) {
  if (dove === 'coda') {
    vista = 'coda'
    scelte.filtro = ''
    scelte.progetto = undefined
    disegna()
    scrollTo({ top: 0, behavior: fermo ? 'auto' : 'smooth' })
    const cima = $('decidi')
    if (!cima) return true
    lampo(cima)
    cima.focus({ preventScroll: true })
    return true
  }
  if (vista !== 'panoramica') {
    vista = 'panoramica'
    disegna()
  }
  const nome = dove.startsWith('bot:') ? dove.slice(4) : ''
  const scheda = [...document.querySelectorAll('[data-bot]')].find((x) => x.dataset.bot === nome)
  if (!scheda) return false
  // Sotto la testata che resta ferma in alto.
  const testa = document.querySelector('.testa')
  const sopra = (getComputedStyle(testa).position === 'sticky' ? testa.offsetHeight : 0) + 12
  scrollTo({ top: Math.max(0, scheda.getBoundingClientRect().top + scrollY - sopra), behavior: fermo ? 'auto' : 'smooth' })
  lampo(scheda)
  scheda.focus({ preventScroll: true })
  return true
}

document.addEventListener('click', async (evento) => {
  // Il lucchetto, la stanza Sandbox, «N in sandbox» e «N blocked» aprono la scheda di quella prova; un altro
  // clic sullo stesso, o la ✕, la chiude. Viene prima di tutto: un lucchetto può stare dentro un altro tasto.
  const sbx = evento.target instanceof Element ? evento.target.closest('[data-prova]') : null
  if (sbx) {
    nascondiFumetto()
    chiudiTab()
    const id = sbx.dataset.prova
    scelte.prova = scelte.prova === id ? '' : id
    if (scelte.prova) {
      scelte.scelto = ''
    }
    disegna()
    if (scelte.prova) $('scheda-prova')?.scrollIntoView({ block: 'nearest', behavior: fermo ? 'auto' : 'smooth' })
    return
  }
  const el = evento.target instanceof Element ? evento.target.closest('button, [data-vai], [data-vista], [data-scegli]') : null
  // Un clic fuori dal tabellone richiude il suo elenco; uno dentro (una riga, «show in Office») pure, dopo aver fatto il suo.
  const fuori = !(evento.target instanceof Element && evento.target.closest('#tabellone'))
  if ((tab.fisso || tab.sopra) && (fuori || (el && !('tab' in el.dataset)))) {
    chiudiTab()
    if (!el) disegna()
  }
  if (!el) return
  const d = el.dataset
  nascondiFumetto()
  if ('tab' in d) {
    // Un numero del tabellone: il clic (o il tocco) apre e fissa l'elenco dei suoi agenti, un altro lo chiude.
    tab.fisso = tab.fisso === d.tab ? '' : d.tab
    tab.sopra = ''
    disegna()
  } else if (el.id === 'aggiorna') {
    el.disabled = true
    await carica()
    el.disabled = false
  } else if (d.vista) {
    vista = d.vista in VISTE ? d.vista : 'panoramica'
    // Dal diagramma si arriva all'Ufficio anche già filtrato su chi aspetta.
    if ('stato' in d) {
      scelte.stato = d.stato
      // Dal tabellone anche per fornitore; da ogni altro punto il filtro del fornitore si toglie.
      scelte.fornitore = d.fornitore || ''
    }
    disegna()
    scrollTo(0, 0)
  } else if (d.vai) {
    vai(d.vai)
  } else if ('scegli' in d) {
    // Un clic su un avatar apre la sua scheda sotto la mappa; un altro clic, o la ✕, la chiude.
    scelte.scelto = scelte.scelto === d.scegli ? '' : d.scegli
    if (scelte.scelto) scelte.prova = ''
    disegna()
    if (scelte.scelto) $('scheda-agente')?.scrollIntoView({ block: 'nearest', behavior: fermo ? 'auto' : 'smooth' })
  } else if ('ufficioLista' in d) {
    scelte.lista = Boolean(d.ufficioLista)
    disegna()
  } else if ('filtroCoda' in d) {
    // «all» toglie anche il progetto; gli altri filtri si sommano alla corsia scelta.
    scelte.filtro = d.filtroCoda
    if (!d.filtroCoda) scelte.progetto = undefined
    disegna()
  } else if ('corsia' in d) {
    scelte.chiuse = scelte.chiuse.includes(d.corsia) ? scelte.chiuse.filter((p) => p !== d.corsia) : [...scelte.chiuse, d.corsia]
    disegna()

  } else if (d.voce) {
    scelte.aperte = scelte.aperte.includes(d.voce) ? scelte.aperte.filter((u) => u !== d.voce) : [...scelte.aperte, d.voce]
    disegna()
  } else if ('filtroTipo' in d) {
    scelte.tipo = d.filtroTipo
    disegna()
  } else if ('tutti' in d) {
    scelte.tutti = Boolean(d.tutti)
    disegna()
  } else if ('filtroStato' in d) {
    scelte.stato = d.filtroStato
    disegna()
  }
})

// Col mouse basta passare sopra un numero del tabellone; l'elenco resta finché il mouse è sul tabellone.
document.addEventListener('pointerover', (evento) => {
  if (evento.pointerType === 'touch') return
  const el = evento.target instanceof Element ? evento.target.closest('[data-tab]') : null
  if (!el || el.disabled || tab.sopra === el.dataset.tab) return
  tab.sopra = el.dataset.tab
  disegna()
})
$('tabellone').addEventListener('mouseleave', () => {
  if (!tab.sopra) return
  tab.sopra = ''
  disegna()
})

// Il filtro per progetto è un menu: una corsia sola, oppure tutte.
// Il menu «Send choices to» della Queue: il bot che riceve le scelte, salvato dal worker nello storage del
// plugin. Cambiarlo non manda niente; se il worker lo rifiuta, il menu torna com'era e lo si dice.
document.addEventListener('change', (evento) => {
  const el = evento.target instanceof HTMLSelectElement && 'filtroProgetto' in evento.target.dataset ? evento.target : null
  if (!el) return
  scelte.progetto = el.value === '·tutti' ? undefined : el.value
  disegna()
})

// Da tastiera: i nodi del diagramma non sono <button>, quindi Invio e Spazio li premono qui.
document.addEventListener('keydown', (evento) => {
  if (evento.key === 'Escape') {
    if (tab.fisso || tab.sopra) { chiudiTab(); disegna() }
    else if (scelte.prova) { scelte.prova = ''; disegna() }
    return nascondiFumetto()
  }
  if (evento.key !== 'Enter' && evento.key !== ' ') return
  const el = evento.target instanceof Element && evento.target.matches('[role="button"]:not(button)') ? evento.target : null
  if (!el) return
  evento.preventDefault()
  el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
})

// ---------- il riquadro al passaggio del mouse (e col fuoco da tastiera) ----------
// Il testo è in data-info, una riga per riga: la prima fa da titolo. Si scrive con textContent.
const fumetto = document.createElement('div')
fumetto.className = 'fumetto'
fumetto.setAttribute('role', 'tooltip')
fumetto.hidden = true
document.body.append(fumetto)
let sotto = null

function nascondiFumetto() {
  sotto = null
  fumetto.hidden = true
}
function mettiFumetto(x, y, sopraDi = y) {
  const l = fumetto.offsetWidth, a = fumetto.offsetHeight
  const giu = y + 16 + a <= innerHeight - 4
  fumetto.style.left = Math.max(4, Math.min(x + 12, innerWidth - l - 4)) + 'px'
  fumetto.style.top = Math.max(4, giu ? y + 16 : sopraDi - a - 10) + 'px'
}
function mostraFumetto(el) {
  if (sotto === el) return
  sotto = el
  fumetto.replaceChildren(...el.dataset.info.split('\n').map((riga, i) => {
    const r = document.createElement(i ? 'span' : 'b')
    r.textContent = riga
    if (riga.startsWith(T.click)) r.className = 'fa'
    return r
  }))
  fumetto.hidden = false
}
const conInfo = (bersaglio) => (bersaglio instanceof Element ? bersaglio.closest('[data-info]') : null)
document.addEventListener('pointermove', (evento) => {
  if (evento.pointerType === 'touch') return
  const el = conInfo(evento.target)
  if (!el) return void (sotto && !sotto.matches(':focus-visible') && nascondiFumetto())
  mostraFumetto(el)
  mettiFumetto(evento.clientX, evento.clientY)
})
document.addEventListener('pointerleave', nascondiFumetto)
document.addEventListener('focusin', (evento) => {
  const el = conInfo(evento.target)
  if (!el || !el.matches(':focus-visible')) return
  mostraFumetto(el)
  const r = el.getBoundingClientRect()
  mettiFumetto(r.left + r.width / 2 - fumetto.offsetWidth / 2 - 12, r.bottom - 8, r.top)
})
document.addEventListener('focusout', nascondiFumetto)
addEventListener('scroll', nascondiFumetto, { passive: true })

const leggiSeVisibile = () => { if (!document.hidden) void carica() }
document.addEventListener("visibilitychange", leggiSeVisibile)
setInterval(leggiSeVisibile, 2000)
// «da 4 min», «tra 15 h»: si aggiornano da soli, senza nuove letture.
setInterval(disegna, 30_000)

// Come nella prova 2: l'orologio in fondo, e il segno di chi lavora che gira (/ - \ |).
// Con prefers-reduced-motion il segno resta fermo.
// Il conto alla rovescia della cache scende ogni secondo; a zero la riga si ridisegna («fredda»).
// Con prefers-reduced-motion i numeri non scorrono: si aggiornano quando si ridisegna la vista.
const orologio = () => {
  $('orol').textContent = new Date().toTimeString().slice(0, 8)
  // «aggiornato 3 s fa»: l'età dei dati scorre ogni secondo, anche tra un quadro e l'altro.
  if (quadro) metti($('fonti'), V.fonti(quadro, Date.now()), 'fonti')
  if (fermo) return
  const ora = Date.now()
  let scaduta = false
  for (const el of document.querySelectorAll('[data-scade]')) {
    const resta = (Number(el.dataset.scade) - ora) / 1000
    if (resta <= 0) scaduta = true
    else el.textContent = V.conto(resta)
  }
  if (scaduta) disegna()
}
orologio()
setInterval(orologio, 1000)
const GIRO = ['/', '-', '\\', '|']
let tic = 0
{
  setInterval(() => {
    if (fermo) return
    const g = GIRO[++tic % 4]
    for (const el of document.querySelectorAll('.gira')) el.textContent = g
  }, 140)
}

await carica()
