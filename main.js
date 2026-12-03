// App per Windows e Mac: una finestra che apre il sito (su Vercel) come un'app installata.
// Il nome (Genio, GeniusFix...) viene da productName: crea-installer.sh lo sceglie al momento della creazione.
// Al primo avvio chiede l'indirizzo del sito e lo ricorda; si cambia dal menu "Cambia indirizzo".
// L'accesso aziendale (Google o Microsoft) si fa nel browser del computer e torna qui con il link genio://:
// Google non lo accetta dentro le app, e Microsoft nel browser usa Windows Hello, passkey e l'account già aperto.
// Resta collegato con Touch ID (Mac) o Windows Hello (sblocco.js): dopo l'accesso l'app lo propone una volta per persona,
// poi Genio si apre con l'impronta o il viso e, quando si blocca per inattività, si riprende dalla stessa pagina.
// Chi entra con nome e password li ritrova sulla pagina di accesso (Accessi ricordati), anche senza Touch ID.
const { app, BrowserWindow, Menu, shell, ipcMain, net, dialog, safeStorage, systemPreferences, WebContentsView } = require('electron');
const { execFile, spawn } = require('child_process');
const A = require('./aggiorna');
const S = require('./sblocco');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const NAME = app.getName();
// link che riporta all'app dopo l'accesso nel browser: genio://, geniusfix://...
const PROTOCOL = NAME.toLowerCase().replace(/[^a-z0-9]/g, '') || 'genio';
const PAGES = path.join(__dirname, 'pagine');
const isMac = process.platform === 'darwin';

// Senza "Electron" nel nome del browser i siti trattano la finestra come Chrome.
const platformUA = isMac ? 'Macintosh; Intel Mac OS X 10_15_7' : 'Windows NT 10.0; Win64; x64';
// GenioDesktop in fondo: Genio riconosce l'app per computer e le permette di restare collegata (lib/appSblocco.js)
app.userAgentFallback = `Mozilla/5.0 (${platformUA}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36 GenioDesktop/${app.getVersion()}`;

// ---------- impostazioni (indirizzo e dimensioni della finestra) ----------
const configFile = () => path.join(app.getPath('userData'), 'impostazioni.json');
function readConfig() {
  try { return JSON.parse(fs.readFileSync(configFile(), 'utf8')) || {}; } catch { return {}; }
}
function writeConfig(patch) {
  const next = { ...readConfig(), ...patch };
  try { fs.mkdirSync(path.dirname(configFile()), { recursive: true }); fs.writeFileSync(configFile(), JSON.stringify(next, null, 2)); } catch {}
  return next;
}
const { normalizeUrl, gemello, percorso, paginaIniziale, coloreHex, fondoAvvio } = require('./indirizzo');
const baseUrl = () => normalizeUrl(readConfig().url);
const sameSite = (url) => { try { return new URL(url).origin === baseUrl(); } catch { return false; } };
// il sito rimanda alla versione con (o senza) "www." (es. genio.nexus -> www.genio.nexus): è lo stesso Genio,
// si salva l'indirizzo nuovo e si resta nell'app (prima il www sembrava un altro sito e l'accesso restava nel browser)
function seguiGemello(url) {
  if (!gemello(url, baseUrl())) return false;
  writeConfig({ url: normalizeUrl(url) });
  return true;
}
const isLocalPage = (url) => String(url).startsWith('file:');
const suAccesso = () => { try { const u = new URL(win.webContents.getURL()); return sameSite(u.href) && u.pathname === '/login'; } catch { return false; } };
// pagine di accesso di Google e Microsoft: restano nella finestra solo sui siti senza ritorno all'app
const LOGIN_HOSTS = {
  google: ['google.com', 'gstatic.com', 'googleusercontent.com'],
  microsoft: ['microsoftonline.com', 'microsoft.com', 'live.com', 'msauth.net', 'msftauth.net', 'msauthimages.net', 'microsoftonline-p.com', 'windows.net'],
};
const loginHost = (prov, url) => { try { const h = new URL(url).hostname; return (LOGIN_HOSTS[prov] || []).some((d) => h === d || h.endsWith(`.${d}`)); } catch { return false; } };
// tasti "Accedi con Google" e "Accedi con Microsoft" del sito
const LOGIN_PATHS = { '/api/auth/google': 'google', '/api/auth/microsoft': 'microsoft' };

// ---------- finestra ----------
let win = null;
let pendingLogin = null; // { verifier, base, at, link, prov } mentre l'accesso è aperto nel browser
let inAppLogin = null; // sito senza ritorno all'app (es. demo): 'google' o 'microsoft', l'accesso resta nella finestra

function page(name, query = {}) {
  win.loadFile(path.join(PAGES, name), { query });
}
function openSite(target) {
  const base = baseUrl();
  if (!base) return page('indirizzo.html', { primo: '1' });
  win.loadURL(target || paginaIniziale(base, readConfig().path)); // la pagina scelta, o il pannello: mai la presentazione
}

function createWindow(nuova = null) {
  const b = readConfig().bounds || {};
  win = new BrowserWindow({
    width: b.width || 1280, height: b.height || 840, x: b.x, y: b.y,
    minWidth: 380, minHeight: 500, title: NAME, backgroundColor: fondoAvvio(readConfig().fondo), show: false, // colore della Dashboard dell'ultima volta
    autoHideMenuBar: !isMac,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true },
  });
  if (b.max) win.maximize();
  win.once('ready-to-show', () => win.show());
  const saveBounds = () => { if (!win.isMinimized() && !win.isFullScreen()) writeConfig({ bounds: { ...(win.isMaximized() ? readConfig().bounds : win.getBounds()), max: win.isMaximized() } }); };
  win.on('close', saveBounds);

  const wc = win.webContents;
  // link e navigazioni: il sito resta nella finestra, il resto si apre nel browser
  wc.on('will-navigate', (e, url) => {
    seguiGemello(url);
    if (isLocalPage(url) || (inAppLogin && loginHost(inAppLogin, url))) return;
    if (sameSite(url)) {
      const prov = LOGIN_PATHS[new URL(url).pathname];
      if (prov) { e.preventDefault(); startLogin(prov); }
      return;
    }
    e.preventDefault();
    if (/^https?:|^mailto:|^tel:/i.test(url)) shell.openExternal(url);
  });
  // rimando del sito appena aperto (genio.nexus -> www.genio.nexus): l'indirizzo giusto si salva subito
  wc.on('did-navigate', (_e, url) => { seguiGemello(url); dopoNavigazione(url); });
  wc.on('did-navigate-in-page', (_e, url, isMain) => { if (isMain) dopoNavigazione(url); });
  // colore della colonna e della Dashboard scelto in Aspetto (--night): fondo della finestra alla prossima apertura
  wc.on('did-finish-load', () => {
    if (!sameSite(wc.getURL())) return;
    wc.executeJavaScript("getComputedStyle(document.documentElement).getPropertyValue('--night')").then((v) => {
      const c = coloreHex(v);
      if (c && c !== readConfig().fondo) writeConfig({ fondo: c });
    }).catch(() => {});
  });
  win.on('resize', adattaStrato);
  wc.setWindowOpenHandler(({ url }) => {
    seguiGemello(url);
    if (sameSite(url) || url.startsWith('blob:') || url === 'about:blank') {
      return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: path.join(__dirname, 'build', 'icon.png'), webPreferences: { contextIsolation: true, sandbox: true } } };
    }
    if (/^https?:|^mailto:|^tel:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // sito irraggiungibile (niente rete o indirizzo sbagliato): pagina con Riprova e Cambia indirizzo
  wc.on('did-fail-load', (_e, code, desc, url, isMain) => {
    if (!isMain || code === -3 || isLocalPage(url)) return; // -3 = navigazione annullata
    page('errore.html', { url, desc });
  });
  wc.on('page-title-updated', (e) => { e.preventDefault(); });
  wc.on('context-menu', (_e, p) => contextMenu(p));

  if (nuova) return aggiornaOra(nuova);
  apriInizio();
}

// prima pagina: con la chiave del dispositivo Genio si apre solo dopo Touch ID o Windows Hello (la pagina si carica dopo)
function apriInizio() {
  if (baseUrl() && archivio.haChiave(baseUrl())) {
    win.loadFile(path.join(PAGES, 'vuota.html')); // sotto il blocco, finché non si entra
    mostraBlocco();
    if (win.isVisible()) sblocca(dopoSblocco);
    else win.once('show', () => sblocca(dopoSblocco)); // Touch ID quando la finestra si vede
  }
  else openSite();
}

// ---------- aggiornamento all'apertura (aggiorna.js) ----------
// prove automatiche (solo fuori dall'app installata): GENIO_PROVA_AGGIORNA=<indirizzo con versioni.json> al posto di
// GitHub; il file scaricato non si installa, si scrive solo aggiornato-prova.txt e l'app si chiude
const PROVA_AGG = !app.isPackaged ? process.env.GENIO_PROVA_AGGIORNA || '' : '';
async function cercaAggiornamento() {
  if (!app.isPackaged && !PROVA_AGG) return null; // "npm start" durante lo sviluppo: niente aggiornamenti
  const base = PROVA_AGG || A.RILASCI;
  try {
    const r = await net.fetch(base + A.MANIFESTO, { cache: 'no-store', signal: AbortSignal.timeout(3000) });
    if (!r.ok) return null;
    const d = A.daAggiornare(await r.json(), { versione: app.getVersion(), platform: PROVA_AGG ? 'win32' : process.platform, arch: process.arch });
    if (d && PROVA_AGG) d.url = base + d.file;
    return d && puoAggiornare() ? d : null;
  } catch { return null; } // niente rete o GitHub lento: Genio si apre come sempre
}
// Mac: solo se Genio.app sta in una cartella in cui si può scrivere (di solito Applicazioni)
function puoAggiornare() {
  if (PROVA_AGG || process.platform === 'win32') return true;
  if (process.platform !== 'darwin') return false;
  const app_ = A.pacchettoMac(process.execPath);
  if (!app_) return false;
  try { fs.accessSync(path.dirname(app_), fs.constants.W_OK); fs.accessSync(app_, fs.constants.W_OK); return true; } catch { return false; }
}
// scarica nella cartella temporanea e controlla l'impronta: un file diverso da quello pubblicato non si installa mai
async function scaricaAggiornamento(d, avanza) {
  const dir = path.join(app.getPath('temp'), 'genio-aggiornamento');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, d.file);
  const r = await net.fetch(d.url, { cache: 'no-store' });
  if (!r.ok || !r.body) throw new Error(`download ${r.status}`);
  const tot = Number(r.headers.get('content-length')) || 0;
  if (tot > A.MAX_BYTE) throw new Error('file troppo grande');
  const h = crypto.createHash('sha256');
  const out = fs.createWriteStream(dest);
  const chiuso = new Promise((ok, ko) => { out.once('finish', ok); out.once('error', ko); });
  const lettore = r.body.getReader();
  let n = 0;
  try {
    for (;;) {
      const { done, value } = await lettore.read();
      if (done) break;
      n += value.length;
      if (n > A.MAX_BYTE) throw new Error('file troppo grande');
      h.update(value);
      if (!out.write(value)) await new Promise((ok) => out.once('drain', ok));
      if (tot) avanza(Math.min(99, Math.floor((n * 100) / tot)));
    }
  } finally { out.end(); }
  await chiuso;
  if (h.digest('hex') !== d.sha256) throw new Error('impronta diversa da quella pubblicata');
  return { dir, file: dest };
}
async function installaAggiornamento(d, { dir, file }) {
  if (PROVA_AGG) {
    fs.writeFileSync(path.join(app.getPath('userData'), 'aggiornato-prova.txt'), d.versione);
    return app.quit();
  }
  if (process.platform === 'win32') {
    spawn(file, A.ARGOMENTI_WINDOWS, { detached: true, stdio: 'ignore' }).unref();
    return app.quit();
  }
  // Mac: si apre lo zip con ditto (tiene i collegamenti interni dell'app), poi lo script scambia le due app
  const vecchia = A.pacchettoMac(process.execPath);
  const cartella = path.join(dir, 'nuova');
  await new Promise((ok, ko) => execFile('/usr/bin/ditto', ['-x', '-k', file, cartella], (e) => (e ? ko(e) : ok())));
  const nuova = path.join(cartella, 'Genio.app');
  if (!vecchia || !fs.existsSync(path.join(nuova, 'Contents', 'MacOS'))) throw new Error('app nuova non trovata nello zip');
  spawn('/bin/sh', ['-c', A.SCRIPT_MAC, 'sh', String(process.pid), vecchia, nuova], { detached: true, stdio: 'ignore' }).unref();
  app.quit();
}
// schermata blu notte "Sto aggiornando Genio" (pagine/aggiorna.html): niente scelte, si riapre da solo.
// Se qualcosa non va Genio si apre come sempre e riprova alla prossima apertura.
function aggiornaOra(d) {
  page('aggiorna.html', { v: d.versione, os: isMac ? 'mac' : 'win' });
  const manda = (x) => { try { win?.webContents.send('genio:avanzamento', x); } catch {} };
  scaricaAggiornamento(d, (pct) => manda({ pct }))
    .then((f) => { manda({ pct: 100, installa: true }); return installaAggiornamento(d, f); })
    .catch((e) => {
      console.error('aggiornamento non riuscito:', e?.message || e);
      manda({ errore: true });
      setTimeout(() => { if (win && !win.isDestroyed()) apriInizio(); }, 2500);
    });
}

function contextMenu(p) {
  const items = [];
  if (p.linkURL && /^https?:/.test(p.linkURL)) items.push({ label: 'Copia link', click: () => require('electron').clipboard.writeText(p.linkURL) }, { type: 'separator' });
  if (p.isEditable) items.push({ role: 'cut', label: 'Taglia', enabled: p.editFlags.canCut }, { role: 'copy', label: 'Copia', enabled: p.editFlags.canCopy }, { role: 'paste', label: 'Incolla', enabled: p.editFlags.canPaste }, { type: 'separator' }, { role: 'selectAll', label: 'Seleziona tutto' });
  else if (p.selectionText) items.push({ role: 'copy', label: 'Copia' });
  if (p.misspelledWord && p.dictionarySuggestions.length) items.unshift(...p.dictionarySuggestions.slice(0, 4).map((s) => ({ label: s, click: () => win.webContents.replaceMisspelling(s) })), { type: 'separator' });
  if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
}

// ---------- accesso Google o Microsoft ----------
async function startLogin(prov) {
  const base = baseUrl();
  if (!base) return;
  // il sito sa riportare l'accesso all'app? (Genio sì; le altre versioni lasciano l'accesso nella finestra)
  let handoff = false;
  try {
    const r = await net.fetch(`${base}/api/auth/desktop`, { cache: 'no-store' });
    handoff = r.ok && !!(await r.json().catch(() => ({}))).desktop;
  } catch {}
  if (!handoff) {
    inAppLogin = prov;
    return win.loadURL(`${base}/api/auth/${prov}`);
  }
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  // p = tasto scelto: i siti Genio meno recenti lo ignorano e usano l'accesso attivo
  pendingLogin = { verifier, base, prov, at: Date.now(), link: `${base}/api/auth/desktop/start?c=${challenge}&p=${prov}` };
  shell.openExternal(pendingLogin.link);
  page('attesa.html', { p: prov });
}

// genio://auth?code=... arriva dal browser alla fine dell'accesso
function handleDeepLink(link) {
  let u;
  try { u = new URL(link); } catch { return; }
  if (u.protocol !== `${PROTOCOL}:` || u.hostname !== 'auth') return;
  const code = u.searchParams.get('code');
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
  if (isMac) app.focus({ steal: true });
  const p = pendingLogin;
  if (!code || !p || Date.now() - p.at > 10 * 60 * 1000 || p.base !== baseUrl()) {
    pendingLogin = null;
    return win.loadURL(`${baseUrl() || ''}/login?err=stato`);
  }
  pendingLogin = null;
  win.loadURL(`${p.base}/api/auth/desktop?code=${encodeURIComponent(code)}&v=${encodeURIComponent(p.verifier)}`);
}

// ---------- resta collegato con Touch ID o Windows Hello (sblocco.js) ----------
// prove automatiche (solo fuori dall'app installata): GENIO_PROVA_SBLOCCO=ok|annullato|errore al posto di Touch ID
const PROVA = !app.isPackaged ? process.env.GENIO_PROVA_SBLOCCO || '' : '';
const statoFile = () => path.join(app.getPath('userData'), 'sblocco.json');
const archivio = S.creaArchivio({
  leggi: () => { try { return JSON.parse(fs.readFileSync(statoFile(), 'utf8')); } catch { return S.vuoto(); } },
  scrivi: (s) => { try { fs.mkdirSync(path.dirname(statoFile()), { recursive: true }); fs.writeFileSync(statoFile(), JSON.stringify(s), { mode: 0o600 }); } catch {} },
  // cifrati dal sistema: Portachiavi del Mac, protezione dati di Windows (solo questo utente del computer)
  cifra: (t) => (PROVA ? Buffer.from(t).toString('base64') : safeStorage.encryptString(t).toString('base64')),
  decifra: (b) => (PROVA ? Buffer.from(b, 'base64').toString() : safeStorage.decryptString(Buffer.from(b, 'base64'))),
});
const impronta = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const chiaveValida = (t) => /^[A-Za-z0-9_-]{43}$/.test(String(t || ''));

let metodo = ''; // 'Touch ID', 'Windows Hello' o '' (computer senza: resta l'accesso normale)
let strato = null; // schermata dell'app sopra la pagina: blocco o proposta
let stratoNome = '';
let sbloccoInCorso = false;
let chiesto = false; // controllo "restare collegato?" già fatto dopo questo accesso
let attivaInCorso = false;
let altroAccount = false; // "Usa un altro account": la chiave resta finché non entra davvero un'altra persona
let credenziali = null; // nome e password appena scritti nella pagina di accesso, da ricordare se l'accesso riesce

const PS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
function hello(tipo, msg) {
  return new Promise((res) => {
    execFile(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', S.comandoHello()],
      { windowsHide: true, timeout: tipo === 'verifica' ? 20000 : 180000, env: { ...process.env, GENIO_HELLO: tipo, GENIO_MSG: msg } },
      (err, out) => res(err ? '' : String(out || '').trim()));
  });
}

async function leggiMetodo() {
  let m = '';
  if (PROVA) m = process.env.GENIO_PROVA_METODO || 'Touch ID';
  else if (!safeStorage.isEncryptionAvailable()) m = '';
  else if (isMac) m = systemPreferences.canPromptTouchID() ? 'Touch ID' : '';
  else if (process.platform === 'win32') m = (await hello('verifica', '')) === 'Available' ? 'Windows Hello' : '';
  metodo = m;
  writeConfig({ metodo: m });
  aggiornaPonte();
}

// Touch ID o Windows Hello: 'ok', 'annullato' o 'errore'
async function conferma(motivo) {
  if (PROVA) return PROVA;
  if (isMac) { try { await systemPreferences.promptTouchID(motivo); return 'ok'; } catch { return 'annullato'; } }
  if (process.platform === 'win32') return S.esitoHello(await hello('chiedi', 'Conferma che sei tu per entrare in Genio'));
  return 'errore';
}

// richiesta a /api/auth/app con i cookie dell'app (la sessione nuova di "sblocca" entra nei cookie della finestra)
async function chiamaApp(base, corpo, cookie = true) {
  try {
    const r = await net.fetch(`${base}/api/auth/app`, {
      method: corpo ? 'POST' : 'GET', cache: 'no-store', credentials: cookie ? 'include' : 'omit',
      headers: { accept: 'application/json', 'user-agent': app.userAgentFallback, ...(corpo ? { 'content-type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    return { st: r.status, j: await r.json().catch(() => ({})) };
  } catch { return { st: 0, j: {} }; }
}

// ---- schermate dell'app sopra la pagina (pagine/blocco.html, pagine/offerta.html): la pagina resta sotto, com'era ----
function adattaStrato() {
  if (!strato || !win) return;
  const [width, height] = win.getContentSize();
  strato.setBounds({ x: 0, y: 0, width, height });
}
function mostraStrato(nome, query) {
  if (!win) return;
  if (!strato) {
    strato = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
    strato.setBackgroundColor('#00000000');
    strato.webContents.on('will-navigate', (e) => e.preventDefault());
    strato.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.contentView.addChildView(strato);
    adattaStrato();
  }
  stratoNome = nome;
  strato.webContents.loadFile(path.join(PAGES, nome), { query });
  strato.webContents.focus();
}
function nascondiStrato() {
  if (!strato) return;
  const s = strato;
  strato = null; stratoNome = '';
  try { win?.contentView.removeChildView(s); } catch {}
  try { s.webContents.close(); } catch {}
  win?.webContents.focus();
}
function mostraBlocco({ occupato = false, messaggio = '' } = {}) {
  const d = archivio.datiChiave(baseUrl()) || {};
  mostraStrato('blocco.html', { nome: d.nome || '', come: metodo || readConfig().metodo || (isMac ? 'Touch ID' : 'Windows Hello'), occupato: occupato ? '1' : '', msg: messaggio });
}

// Touch ID → chiave → sessione nuova. fatto parte solo se tutto va bene; chiave non più valida (30 giorni, Esci da un
// altro dispositivo, admin): si dimentica e si va all'accesso
async function sblocca(fatto) {
  const b = baseUrl();
  if (!b || sbloccoInCorso || !archivio.haChiave(b)) return;
  sbloccoInCorso = true;
  mostraBlocco({ occupato: true });
  const esito = await conferma('entrare nel tuo account');
  if (esito !== 'ok') {
    sbloccoInCorso = false;
    return mostraBlocco({ messaggio: esito === 'errore' ? `${metodo || 'Il computer'} non ha riconosciuto chi sei. Riprova o usa un altro account.` : '' });
  }
  const k = archivio.leggiChiave(b);
  if (!chiaveValida(k)) { sbloccoInCorso = false; return chiaveNulla(); }
  const { st } = await chiamaApp(b, { azione: 'sblocca', chiave: k });
  sbloccoInCorso = false;
  if (st === 200) { nascondiStrato(); fatto(); }
  else if (st === 401) chiaveNulla();
  else mostraBlocco({ messaggio: 'Genio non risponde. Controlla la connessione e riprova.' });
}
// pagina già aperta: riprende da dove era (Genio toglie il suo blocco per inattività); app appena aperta o accesso: si apre il pannello
// (la pagina di accesso può avere anche l'indirizzo /hub: si riconosce dalla sua schermata)
async function dopoSblocco() {
  altroAccount = false;
  if (!sameSite(win.webContents.getURL()) || suAccesso()) return openSite();
  const accesso = await win.webContents.executeJavaScript("!!document.querySelector('.ac-page')").catch(() => true);
  if (accesso) return openSite();
  win.webContents.executeJavaScript("window.dispatchEvent(new Event('genio-sbloccato'))").catch(() => {});
}
function chiaveNulla() {
  const b = baseUrl();
  if (b) archivio.togliChiave(b);
  nascondiStrato();
  aggiornaPonte();
  openSite(`${b}/login`);
}
// "Usa un altro account" dal blocco: accesso a mano; la chiave di chi c'era resta finché non entra un'altra persona
function altroDalBlocco() {
  altroAccount = true;
  nascondiStrato();
  if (!suAccesso()) openSite(`${baseUrl()}/login`);
}
function togliChiave(b) {
  const h = archivio.togliChiave(b);
  if (/^[0-9a-f]{64}$/.test(h)) chiamaApp(b, { azione: 'togli', impronta: h }, false);
}

// Dopo ogni pagina di Genio. Pagina di accesso: dopo Esci torna il blocco con Touch ID. Fuori dall'accesso: nome e
// password appena scritti si ricordano, e la domanda "Entra con Touch ID" si fa UNA volta per persona su questo computer.
async function dopoNavigazione(url) {
  const b = baseUrl();
  if (!b || !sameSite(url)) return;
  if (new URL(url).pathname === '/login') {
    chiesto = false;
    if (archivio.haChiave(b) && !altroAccount && !sbloccoInCorso && !strato) mostraBlocco();
    return;
  }
  if (credenziali && credenziali.base === b && Date.now() - credenziali.at < 2 * 60 * 1000) archivio.salvaUtenza(b, credenziali.nome, credenziali.pw);
  credenziali = null;
  if (chiesto || attivaInCorso || sbloccoInCorso || strato || !metodo) return;
  chiesto = true;
  const { st, j } = await chiamaApp(b);
  if (j.motivo === 'accesso') chiesto = false; // ancora senza accesso (es. /hub mostra l'accesso): si richiede dopo
  if (st !== 200 || baseUrl() !== b || j.motivo === 'accesso') return;
  const chi = String(j.chi || ''), nome = String(j.nome || '');
  if (archivio.haChiave(b)) {
    const caso = S.chiaveDopoAccesso(archivio.datiChiave(b).chi, chi, altroAccount);
    if (caso === 'tieni' || caso === 'nonSo') { if (caso === 'tieni') altroAccount = false; return; }
    if (caso === 'adotta') return archivio.impostaChi(b, chi);
    togliChiave(b); // è entrata un'altra persona: quella di prima si dimentica
    altroAccount = false;
    aggiornaPonte();
  }
  if (j.ammessa !== true) return;
  const sc = archivio.scelta(b, chi);
  if (sc === 'no') return;
  if (sc === 'si') { creaChiave(b, { nome, chi, chiedi: false }); return; }
  archivio.ricorda(b, chi, false); // chiesto: anche se l'app si chiude con la proposta aperta non si richiede
  proposta = { b, nome, chi };
  mostraStrato('offerta.html', { come: metodo, giorni: String(j.giorni || 30), mfa: j.mfa ? '1' : '' });
}
let proposta = null;

// chiave nuova per questo computer. chiedi: prima Touch ID (dalla proposta o dall'interruttore del menu)
async function creaChiave(b, { nome, chi, chiedi }) {
  if (chiedi) { const e = await conferma('attivare l\'accesso rapido'); if (e !== 'ok') return e; }
  const { st, j } = await chiamaApp(b, { azione: 'crea', dispositivo: isMac ? 'Mac' : 'Computer Windows', sblocco: metodo });
  if (st !== 200 || !chiaveValida(j.chiave)) return 'errore';
  try { archivio.salvaChiave(b, j.chiave, { h: impronta(j.chiave), nome, chi }); } catch { return 'errore'; }
  archivio.ricorda(b, chi, true);
  aggiornaPonte();
  return 'ok';
}
async function attiva(b) {
  if (attivaInCorso || archivio.haChiave(b) || !metodo) return aggiornaPonte(archivio.haChiave(b) ? 'ok' : 'errore');
  attivaInCorso = true;
  const { st, j } = await chiamaApp(b);
  const esito = st === 200 && j.ammessa === true && baseUrl() === b ? await creaChiave(b, { nome: String(j.nome || ''), chi: String(j.chi || ''), chiedi: true }) : 'errore';
  attivaInCorso = false;
  aggiornaPonte(esito);
}
async function disattiva(b) {
  const chi = archivio.datiChiave(b)?.chi;
  togliChiave(b);
  aggiornaPonte('ok');
  if (chi) return archivio.ricorda(b, chi, false);
  const { j } = await chiamaApp(b);
  if (j.chi) archivio.ricorda(b, String(j.chi), false);
}

// la pagina di Genio sa che qualcosa è cambiato (interruttore del menu, accessi ricordati): evento 'genio-app'
function aggiornaPonte(esito = '') {
  if (!win || !sameSite(win.webContents.getURL())) return;
  win.webContents.executeJavaScript(`window.dispatchEvent(new CustomEvent('genio-app',{detail:{esito:${JSON.stringify(String(esito))}}}))`).catch(() => {});
}
// messaggi dal ponte: solo dalla finestra principale con il Genio collegato (mai da popup, altri siti o pagine dell'app)
const dalSito = (e) => !!win && e.sender === win.webContents && e.senderFrame === e.sender.mainFrame && sameSite(e.senderFrame.url);
const dalloStrato = (e) => !!strato && e.sender === strato.webContents;

ipcMain.on('genio:ponte-stato', (e) => {
  const b = baseUrl();
  e.returnValue = dalSito(e) ? { ok: true, come: archivio.haChiave(b) ? metodo || readConfig().metodo || '' : '', metodo, utenze: archivio.utenze(b) } : { ok: false };
});
ipcMain.on('genio:ponte', (e, azione, arg) => {
  if (!dalSito(e)) return;
  const b = baseUrl();
  switch (azione) {
    case 'sblocca': if (archivio.haChiave(b)) sblocca(dopoSblocco); break;
    case 'esci': altroAccount = false; break; // Esci di Genio: il computer si ricorda della persona, sull'accesso torna il blocco
    case 'altro': altroAccount = true; break;
    case 'attiva': attiva(b); break;
    case 'disattiva': disattiva(b); break;
    case 'entra': { // accesso ricordato: nome e password tornano nella pagina di accesso, che entra
      const pw = archivio.passwordDi(b, arg);
      if (pw) e.sender.send('genio:compila', { nome: String(arg || ''), pw });
      break;
    }
    case 'dimentica': archivio.dimenticaUtenza(b, arg); aggiornaPonte(); break;
    case 'credenziali':
      if (arg && typeof arg.nome === 'string' && typeof arg.pw === 'string' && arg.pw.length <= 200) credenziali = { base: b, nome: arg.nome, pw: arg.pw, at: Date.now() };
      break;
    default: break;
  }
});
ipcMain.handle('genio:blocco', (e, azione) => {
  if (!dalloStrato(e)) return null;
  if (azione === 'sblocca') sblocca(dopoSblocco);
  if (azione === 'altro') altroDalBlocco();
  if (azione === 'usa' && proposta) {
    const p = proposta; proposta = null;
    nascondiStrato();
    creaChiave(p.b, { nome: p.nome, chi: p.chi, chiedi: true }).then((esito) => {
      if (esito === 'errore') dialog.showMessageBox(win, { type: 'warning', message: 'Non è stato possibile', detail: `Genio resta come prima: riprova dall'interruttore ${metodo} nel menu del tuo profilo.`, buttons: ['OK'] });
      aggiornaPonte(esito);
    });
  }
  if (azione === 'nonOra') { proposta = null; nascondiStrato(); }
  return { ok: true };
});

// ---------- pagine locali (indirizzo, attesa, errore) ----------
// nel campo di Cambia indirizzo si vede l'indirizzo completo che l'app apre (es. https://www.genio.nexus/hub)
ipcMain.handle('genio:get', () => ({ url: baseUrl() ? paginaIniziale(baseUrl(), readConfig().path) : '', version: app.getVersion(), name: NAME }));
ipcMain.handle('genio:save', async (_e, input) => {
  const base = normalizeUrl(input);
  if (!base) return { error: 'Scrivi un indirizzo valido, ad esempio https://nome.vercel.app' };
  let dest = base; // dopo un rimando (es. genio.nexus -> www.genio.nexus) si salva l'indirizzo finale, se è lo stesso Genio
  try {
    const r = await net.fetch(`${base}/login`, { method: 'GET', cache: 'no-store' });
    if (r.url && gemello(r.url, base)) dest = normalizeUrl(r.url);
  } catch {
    return { error: 'Indirizzo non raggiungibile: controlla che sia scritto bene e che ci sia la connessione.' };
  }
  writeConfig({ url: dest, path: percorso(input) }); // si ricorda anche la pagina scritta (es. /pro)
  inAppLogin = null;
  openSite();
  return { ok: true };
});
ipcMain.handle('genio:open', () => { inAppLogin = null; openSite(); });
ipcMain.handle('genio:address', () => page('indirizzo.html'));
ipcMain.handle('genio:reopenBrowser', () => { if (pendingLogin) shell.openExternal(pendingLogin.link); });
ipcMain.handle('genio:cancelLogin', () => { pendingLogin = null; openSite(`${baseUrl()}/login`); });

// ---------- menu ----------
function buildMenu() {
  const change = { label: 'Cambia indirizzo…', accelerator: 'CmdOrCtrl+Shift+L', click: () => win && page('indirizzo.html') };
  const home = { label: 'Pagina iniziale', accelerator: 'CmdOrCtrl+Shift+H', click: () => win && openSite() };
  const template = [
    ...(isMac ? [{ label: NAME, submenu: [{ role: 'about', label: `Informazioni su ${NAME}` }, { type: 'separator' }, change, { type: 'separator' }, { role: 'hide', label: `Nascondi ${NAME}` }, { role: 'hideOthers', label: 'Nascondi altre' }, { role: 'unhide', label: 'Mostra tutte' }, { type: 'separator' }, { role: 'quit', label: `Esci da ${NAME}` }] }]
      : [{ label: 'File', submenu: [home, change, { type: 'separator' }, { role: 'quit', label: 'Esci' }] }]),
    { label: 'Modifica', submenu: [{ role: 'undo', label: 'Annulla' }, { role: 'redo', label: 'Ripeti' }, { type: 'separator' }, { role: 'cut', label: 'Taglia' }, { role: 'copy', label: 'Copia' }, { role: 'paste', label: 'Incolla' }, { role: 'selectAll', label: 'Seleziona tutto' }] },
    { label: 'Vista', submenu: [...(isMac ? [home] : []), { role: 'reload', label: 'Ricarica' }, { label: 'Indietro', accelerator: isMac ? 'Cmd+[' : 'Alt+Left', click: () => win?.webContents.navigationHistory.canGoBack() && win.webContents.navigationHistory.goBack() }, { label: 'Avanti', accelerator: isMac ? 'Cmd+]' : 'Alt+Right', click: () => win?.webContents.navigationHistory.canGoForward() && win.webContents.navigationHistory.goForward() }, { type: 'separator' }, { role: 'resetZoom', label: 'Dimensione reale' }, { role: 'zoomIn', label: 'Ingrandisci' }, { role: 'zoomOut', label: 'Riduci' }, { type: 'separator' }, { role: 'togglefullscreen', label: 'Schermo intero' }] },
    ...(isMac ? [{ label: 'Finestra', submenu: [{ role: 'minimize', label: 'Contrai' }, { role: 'zoom', label: 'Ridimensiona' }, { type: 'separator' }, { role: 'front', label: 'Porta tutto in primo piano' }] }] : []),
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------- avvio ----------
// il link genio:// apre (o riporta in primo piano) questa app
if (process.defaultApp) app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1] || '.')]);
else app.setAsDefaultProtocolClient(PROTOCOL);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const link = argv.find((a) => a.startsWith(`${PROTOCOL}://`));
    if (link) handleDeepLink(link);
    else if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.on('open-url', (e, link) => { e.preventDefault(); if (app.isReady() && win) handleDeepLink(link); });
  app.whenReady().then(() => {
    app.setAboutPanelOptions?.({ applicationName: NAME, applicationVersion: app.getVersion() });
    // permessi (notifiche, appunti, fotocamera...) solo al sito scelto
    const { session } = require('electron');
    session.defaultSession.setPermissionRequestHandler((wc, _perm, cb) => cb(sameSite(wc.getURL())));
    metodo = readConfig().metodo || '';
    leggiMetodo();
    buildMenu();
    // prima di aprire Genio si guarda se c'è una versione nuova dell'app (al massimo 3 secondi)
    cercaAggiornamento().then((nuova) => createWindow(nuova));
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
  });
  app.on('window-all-closed', () => { if (!isMac) app.quit(); });
}
