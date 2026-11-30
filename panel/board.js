// The fragment keeps the session token out of HTTP requests, referrers and server logs.
const fragment = location.hash.slice(1)
let token = fragment
try {
  if (fragment) {
    sessionStorage.setItem('regia.session', fragment)
    history.replaceState(null, '', '/')
  } else token = sessionStorage.getItem('regia.session') || ''
} catch {
  // A browser that disables session storage can still open the original URL.
}

const light = matchMedia('(prefers-color-scheme: light)')
const applyTheme = () => document.documentElement.classList.toggle('light', light.matches)
applyTheme()
light.addEventListener('change', applyTheme)

async function read(path, etag) {
  const headers = { Authorization: 'Bearer ' + token }
  if (etag) headers['If-None-Match'] = etag
  return fetch(path, { headers, signal: AbortSignal.timeout(5_000), cache: 'no-store', redirect: 'error' })
}

let etag = ''
export async function snapshot() {
  const result = await read('/snapshot', etag)
  if (result.status === 304) return null
  if (!result.ok) throw new Error('Regia session is unavailable')
  const data = await result.json()
  etag = result.headers.get('ETag') || ''
  return data
}

export async function avatar(id) {
  const result = await read('/avatar/' + encodeURIComponent(id))
  return result.ok ? result.json() : null
}

/**
 * Turn Orca navigation controls into display text or use their existing in-page fallbacks.
 */
export function disattivaAzioni(root) {
  for (const el of root.querySelectorAll('[data-apri]')) {
    if (el.dataset.ripiego) {
      el.dataset.vai = el.dataset.ripiego
      el.removeAttribute('title')
      el.removeAttribute('data-apri')
      el.removeAttribute('data-ripiego')
    } else if (el.matches('button')) {
      if (el.matches('.chat, .tasto')) {
        el.remove()
        continue
      }
      const testo = document.createElement('span')
      testo.className = el.className
      testo.append(...el.childNodes)
      el.replaceWith(testo)
    } else {
      el.removeAttribute('data-apri')
      el.removeAttribute('tabindex')
      el.removeAttribute('role')
      el.classList.remove('clic')
    }
  }
}
