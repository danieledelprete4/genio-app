// Prove di aggiorna.js: confronto delle versioni, file giusto per ogni computer, versioni.json, percorso dell'app sul Mac.
const test = require('node:test');
const assert = require('node:assert');
const A = require('../aggiorna');

const H = 'ab'.repeat(32);
const manifesto = (v = '1.2.0') => ({
  computer: { versione: v, file: { 'Genio-Windows-Setup.exe': H, 'Genio-Mac-AppleSilicon.zip': H, 'Genio-Mac-Intel.zip': H.toUpperCase() } },
});

test('le versioni si confrontano numero per numero', () => {
  assert.equal(A.piuNuova('1.2.0', '1.1.0'), true);
  assert.equal(A.piuNuova('1.10.0', '1.9.9'), true);
  assert.equal(A.piuNuova('2.0.0', '1.99.99'), true);
  assert.equal(A.piuNuova('1.1.0', '1.1.0'), false);
  assert.equal(A.piuNuova('1.0.9', '1.1.0'), false);
});

test('una versione illeggibile non fa mai aggiornare', () => {
  for (const v of ['', null, '1.2', '1.2.0-beta', 'v1.2.0', '1.2.0; rm -rf /', '99999.0.0']) assert.equal(A.piuNuova(v, '1.0.0'), false, String(v));
});

test('ogni computer prende il suo file', () => {
  assert.equal(A.fileDelComputer('win32', 'x64'), 'Genio-Windows-Setup.exe');
  assert.equal(A.fileDelComputer('darwin', 'arm64'), 'Genio-Mac-AppleSilicon.zip');
  assert.equal(A.fileDelComputer('darwin', 'x64'), 'Genio-Mac-Intel.zip');
  assert.equal(A.fileDelComputer('linux', 'x64'), null);
});

test('si aggiorna solo con una versione più nuova e la sua impronta', () => {
  const d = A.daAggiornare(manifesto(), { versione: '1.1.0', platform: 'win32', arch: 'x64' });
  assert.deepEqual(d, { versione: '1.2.0', file: 'Genio-Windows-Setup.exe', sha256: H, url: `${A.RILASCI}Genio-Windows-Setup.exe` });
  assert.equal(A.daAggiornare(manifesto(), { versione: '1.2.0', platform: 'win32', arch: 'x64' }), null);
  assert.equal(A.daAggiornare(manifesto(), { versione: '1.1.0', platform: 'linux', arch: 'x64' }), null);
  // impronta in maiuscolo: si accetta in minuscolo, come la calcola node
  assert.equal(A.daAggiornare(manifesto(), { versione: '1.1.0', platform: 'darwin', arch: 'x64' }).sha256, H);
});

test('versioni.json rotto o senza impronta: nessun aggiornamento', () => {
  const opz = { versione: '1.1.0', platform: 'win32', arch: 'x64' };
  for (const m of [null, 'testo', {}, { computer: null }, { computer: { versione: '1.2.0' } }, { computer: { versione: '1.2.0', file: { 'Genio-Windows-Setup.exe': 'corta' } } }]) {
    assert.equal(A.daAggiornare(m, opz), null, JSON.stringify(m));
  }
});

test('gli indirizzi dei file sono sempre quelli delle Release di Genio', () => {
  assert.match(A.RILASCI, /^https:\/\/github\.com\/[^/]+\/genio-app\/releases\/latest\/download\/$/);
});

test('sul Mac si sostituisce solo un Genio.app normale', () => {
  assert.equal(A.pacchettoMac('/Applications/Genio.app/Contents/MacOS/Genio'), '/Applications/Genio.app');
  assert.equal(A.pacchettoMac('/Users/d/Applications/Genio.app/Contents/MacOS/Genio'), '/Users/d/Applications/Genio.app');
  assert.equal(A.pacchettoMac('/private/var/folders/x/AppTranslocation/ABC/d/Genio.app/Contents/MacOS/Genio'), null);
  assert.equal(A.pacchettoMac('/Volumes/Genio/Genio.app/Contents/MacOS/Genio'), null);
  assert.equal(A.pacchettoMac('/usr/bin/electron'), null);
});

test('lo script del Mac riceve i percorsi come argomenti, mai nel testo', () => {
  assert.doesNotMatch(A.SCRIPT_MAC, /Applications|Genio\.app/);
  assert.match(A.SCRIPT_MAC, /pid="\$1"; vecchia="\$2"; nuova="\$3"/);
  // se lo scambio fallisce, la vecchia app torna al suo posto
  assert.match(A.SCRIPT_MAC, /mv "\$vecchia\.vecchia" "\$vecchia"/);
});

test('Windows: installer senza finestre che riapre Genio', () => {
  assert.deepEqual(A.ARGOMENTI_WINDOWS, ['--updated', '/S', '--force-run']);
});
