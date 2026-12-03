// Indirizzo del sito Genio scelto nell'app per computer: solo l'origine (https://host), e lo stesso Genio con o senza "www.".

// Accetta "genio.vercel.app", "https://genio.vercel.app/login", "www. genio.it "... e tiene solo https://host (http solo in locale).
// Toglie anche gli spazi messi dal correttore o incollati per sbaglio.
function normalizeUrl(input) {
  let s = String(input || '').replace(/\s+/g, '');
  if (!s || s.length > 400) return null;
  if (!/^[a-z]+:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    const local = ['localhost', '127.0.0.1'].includes(u.hostname);
    if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) return null;
    if (!u.hostname.includes('.') && !local) return null;
    return u.origin;
  } catch { return null; }
}

// Lo stesso Genio con o senza "www." davanti (es. genio.nexus che rimanda a www.genio.nexus): solo https, stessa porta.
// Senza questo controllo l'app trattava il www come un altro sito e apriva l'accesso nel browser senza ritorno all'app.
function gemello(url, base) {
  const o = normalizeUrl(url);
  if (!o || !base || o === base || !o.startsWith('https://') || !String(base).startsWith('https://')) return false;
  const a = o.slice(8), b = String(base).slice(8);
  return a === `www.${b}` || b === `www.${a}`;
}

// Pagina che l'app apre all'avvio, dopo Apri e con "Pagina iniziale": quella scritta in Cambia indirizzo
// (es. https://genio.nexus/pro apre /pro), altrimenti /hub, il pannello di Genio (o l'accesso se non si è dentro).
// "/" sui Genio con la presentazione (es. www.genio.nexus) mostra la pagina pubblica, per questo diventa /hub.
const HUB = '/hub';
function percorso(input) {
  const s = String(input || '').replace(/\s+/g, '');
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`);
    const p = `${u.pathname}${u.search}`;
    return p && p !== '/' && p.length <= 300 ? p : HUB;
  } catch { return HUB; }
}
const paginaIniziale = (base, p) => (base ? `${base}${p && String(p).startsWith('/') && !String(p).startsWith('//') ? p : HUB}` : null);

// fondo della finestra all'apertura: il colore della Dashboard letto dal sito l'ultima volta (--night), solo "#rrggbb";
// alla prima apertura (o con un valore strano) il blu notte di serie, lo stesso della schermata di avvio di Genio
const NOTTE = '#091f5b';
const coloreHex = (v) => { const t = String(v == null ? '' : v).trim().toLowerCase(); return /^#[0-9a-f]{6}$/.test(t) ? t : null; };
const fondoAvvio = (v) => coloreHex(v) || NOTTE;

module.exports = { normalizeUrl, gemello, percorso, paginaIniziale, coloreHex, fondoAvvio };
