// Prove di sblocco.js: archivio della chiave, scelte per persona, accessi ricordati, Windows Hello.
const test = require('node:test');
const assert = require('node:assert');
const S = require('../sblocco');

function archivio() {
  let dati = null;
  const scritture = [];
  const a = S.creaArchivio({
    leggi: () => (dati ? JSON.parse(JSON.stringify(dati)) : S.vuoto()),
    scrivi: (s) => { dati = JSON.parse(JSON.stringify(s)); scritture.push(dati); },
    cifra: (t) => `X${Buffer.from(t).toString('base64')}`,
    decifra: (b) => { if (!b.startsWith('X')) throw new Error('rotta'); return Buffer.from(b.slice(1), 'base64').toString(); },
  });
  return { a, dati: () => dati };
}
const B = 'https://www.genio.nexus';
const K = 'a'.repeat(43);

test('la chiave si salva cifrata e si rilegge', () => {
  const { a, dati } = archivio();
  assert.equal(a.haChiave(B), false);
  a.salvaChiave(B, K, { h: 'f'.repeat(64), nome: 'Daniele', chi: 'abc' });
  assert.equal(a.haChiave(B), true);
  assert.ok(!JSON.stringify(dati()).includes(K), 'la chiave non resta in chiaro nel file');
  assert.equal(a.leggiChiave(B), K);
  assert.deepEqual(a.datiChiave(B), { nome: 'Daniele', chi: 'abc', h: 'f'.repeat(64) });
  assert.equal(a.togliChiave(B), 'f'.repeat(64));
  assert.equal(a.haChiave(B), false);
  assert.equal(a.leggiChiave(B), null);
});

test('chiave non decifrabile (altro utente del computer): nulla', () => {
  const { a } = archivio();
  a.salvaChiave(B, K, { h: '', nome: '', chi: '' });
  const rotto = S.creaArchivio({ leggi: () => ({ chiavi: { [B]: { k: 'rotta' } } }), scrivi: () => {}, cifra: (t) => t, decifra: () => { throw new Error('no'); } });
  assert.equal(rotto.leggiChiave(B), null);
});

test('scelta per persona e per Genio', () => {
  const { a } = archivio();
  assert.equal(a.scelta(B, 'p1'), '');
  a.ricorda(B, 'p1', true);
  a.ricorda(B, 'p2', false);
  a.ricorda(B, '', true); // persona ignota: niente
  assert.equal(a.scelta(B, 'p1'), 'si');
  assert.equal(a.scelta(B, 'p2'), 'no');
  assert.equal(a.scelta('https://altro.it', 'p1'), '');
});

test('accessi ricordati: password cifrata, ultimo in cima, nomi uguali una volta, al massimo MAX_UTENZE', () => {
  const { a, dati } = archivio();
  a.salvaUtenza(B, 'Negozio Centro', 'segreta1');
  a.salvaUtenza(B, 'Negozio Sud', 'segreta2');
  a.salvaUtenza(B, ' negozio centro ', 'nuova');
  assert.deepEqual(a.utenze(B), ['negozio centro', 'Negozio Sud']);
  assert.equal(a.passwordDi(B, 'NEGOZIO CENTRO'), 'nuova');
  assert.ok(!JSON.stringify(dati()).includes('segreta2'));
  for (let i = 0; i < 20; i += 1) a.salvaUtenza(B, `N${i}`, 'x');
  assert.equal(a.utenze(B).length, S.MAX_UTENZE);
  a.dimenticaUtenza(B, 'N19');
  assert.ok(!a.utenze(B).includes('N19'));
  assert.equal(a.passwordDi(B, 'N19'), null);
  a.salvaUtenza(B, '', 'x');
  a.salvaUtenza(B, 'Vuota', '');
  assert.ok(!a.utenze(B).includes('Vuota'));
});

test('altro Genio: si dimentica tutto di quello di prima', () => {
  const { a } = archivio();
  a.salvaChiave(B, K, { h: '', nome: 'D', chi: 'p1' });
  a.ricorda(B, 'p1', true);
  a.salvaUtenza(B, 'Negozio', 'pw');
  a.dimenticaTutto(B);
  assert.equal(a.haChiave(B), false);
  assert.equal(a.scelta(B, 'p1'), '');
  assert.deepEqual(a.utenze(B), []);
});

test('file rovinato: si riparte da vuoto', () => {
  const a = S.creaArchivio({ leggi: () => 'x', scrivi: () => {}, cifra: (t) => t, decifra: (t) => t });
  assert.equal(a.haChiave(B), false);
  assert.deepEqual(a.utenze(B), []);
  const b = S.creaArchivio({ leggi: () => ({ utenze: { [B]: 'non lista' } }), scrivi: () => {}, cifra: (t) => t, decifra: (t) => t });
  assert.deepEqual(b.utenze(B), []);
});

test('chiave dopo un accesso a mano (come l\'app iOS)', () => {
  assert.equal(S.chiaveDopoAccesso('p1', 'p1', false), 'tieni');
  assert.equal(S.chiaveDopoAccesso('p1', 'p2', false), 'dimentica');
  assert.equal(S.chiaveDopoAccesso('', 'p2', true), 'dimentica');
  assert.equal(S.chiaveDopoAccesso('', 'p2', false), 'adotta');
  assert.equal(S.chiaveDopoAccesso('p1', '', true), 'nonSo');
});

test('Windows Hello: esiti di PowerShell e testo mai dentro lo script', () => {
  assert.equal(S.esitoHello('Verified'), 'ok');
  assert.equal(S.esitoHello('Verified\r\n'), 'ok');
  assert.equal(S.esitoHello('Canceled'), 'annullato');
  assert.equal(S.esitoHello('RetriesExhausted'), 'errore');
  assert.equal(S.esitoHello(''), 'errore');
  const script = Buffer.from(S.comandoHello(), 'base64').toString('utf16le');
  assert.equal(script, S.HELLO_PS);
  assert.ok(script.includes('$env:GENIO_MSG'));
  assert.ok(script.includes('UserConsentVerifier'));
});
