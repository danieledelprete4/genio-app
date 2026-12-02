// Aggiornamento delle app all'apertura (variante C scelta da Daniele il 2/12/2026): l'app legge versioni.json dall'ultima
// Release di GitHub; se c'è una versione più nuova la scarica, controlla l'impronta SHA-256 scritta in versioni.json
// e la installa da sola (Windows: installer silenzioso; Mac: sostituisce Genio.app e lo riapre).
// Questo file non usa Electron: le regole si provano con node --test, il lavoro vero lo fa main.js.

// file fissi dell'ultima Release (workflow app.yml): versioni.json li elenca con la loro impronta
const RILASCI = 'https://github.com/danieledelprete4/genio-app/releases/latest/download/';
const MANIFESTO = 'versioni.json';
const MAX_BYTE = 400 * 1024 * 1024; // un installer vero sta sotto i 200 MB

// "1.10.0" > "1.9.3"; testi strani valgono 0, così una versione illeggibile non fa mai aggiornare
function parti(v) {
  const m = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(String(v ?? '').trim());
  return m ? m.slice(1).map(Number) : null;
}
function piuNuova(nuova, attuale) {
  const a = parti(nuova), b = parti(attuale);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

// quale file serve a questo computer (null: nessun aggiornamento automatico, es. Linux)
function fileDelComputer(platform, arch) {
  if (platform === 'win32') return 'Genio-Windows-Setup.exe';
  if (platform === 'darwin') return arch === 'arm64' ? 'Genio-Mac-AppleSilicon.zip' : 'Genio-Mac-Intel.zip';
  return null;
}

const impronta = (h) => /^[a-f0-9]{64}$/.test(String(h || ''));
const nomeFile = (n) => /^Genio-[A-Za-z0-9-]+\.(exe|zip|apk|bin)$/.test(String(n || ''));

// versioni.json → { versione, file, sha256 } se c'è da aggiornare questo computer, altrimenti null
function daAggiornare(manifesto, { versione, platform, arch }) {
  const c = manifesto && typeof manifesto === 'object' ? manifesto.computer : null;
  if (!c || !piuNuova(c.versione, versione)) return null;
  const file = fileDelComputer(platform, arch);
  const sha = file && c.file && typeof c.file === 'object' ? String(c.file[file] || '').toLowerCase() : '';
  if (!file || !nomeFile(file) || !impronta(sha)) return null;
  return { versione: String(c.versione), file, sha256: sha, url: RILASCI + file };
}

// Mac: l'app si può sostituire solo se è un Genio.app in una cartella in cui si scrive (non da un disco o
// da una copia "isolata" di macOS, che avvia l'app da una cartella temporanea di sola lettura)
function pacchettoMac(execPath) {
  const p = String(execPath || '');
  const m = /^(\/.+?\.app)\/Contents\/MacOS\/[^/]+$/.exec(p);
  if (!m) return null;
  if (m[1].includes('/AppTranslocation/') || m[1].startsWith('/Volumes/')) return null;
  return m[1];
}

// Mac: script che aspetta la chiusura dell'app, mette la nuova al posto della vecchia e la riapre.
// I percorsi arrivano come argomenti ($1 $2 $3), mai incollati nel testo dello script.
const SCRIPT_MAC = [
  'pid="$1"; vecchia="$2"; nuova="$3"',
  'i=0; while kill -0 "$pid" 2>/dev/null && [ $i -lt 100 ]; do sleep 0.2; i=$((i+1)); done',
  'rm -rf "$vecchia.vecchia"',
  'if mv "$vecchia" "$vecchia.vecchia" && mv "$nuova" "$vecchia"; then rm -rf "$vecchia.vecchia";',
  'elif [ ! -d "$vecchia" ] && [ -d "$vecchia.vecchia" ]; then mv "$vecchia.vecchia" "$vecchia"; fi',
  'xattr -dr com.apple.quarantine "$vecchia" 2>/dev/null',
  'open "$vecchia"',
].join('\n');

// Windows: installer NSIS di electron-builder senza finestre, poi riapre Genio
const ARGOMENTI_WINDOWS = ['--updated', '/S', '--force-run'];

module.exports = { RILASCI, MANIFESTO, MAX_BYTE, piuNuova, fileDelComputer, daAggiornare, pacchettoMac, SCRIPT_MAC, ARGOMENTI_WINDOWS };
