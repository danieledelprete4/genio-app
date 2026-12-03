// Prove dell'indirizzo dell'app per computer: node --test test/
const test = require('node:test');
const assert = require('node:assert');
const { normalizeUrl, gemello, percorso, paginaIniziale, coloreHex, fondoAvvio } = require('../indirizzo');

test('tiene solo https://host', () => {
  assert.equal(normalizeUrl('genio.nexus/hub'), 'https://genio.nexus');
  assert.equal(normalizeUrl('https://www.genio.nexus/login?x=1'), 'https://www.genio.nexus');
  assert.equal(normalizeUrl('http://localhost:3000/'), 'http://localhost:3000');
  assert.equal(normalizeUrl('http://genio.nexus'), null);
  assert.equal(normalizeUrl('genio'), null);
  assert.equal(normalizeUrl(''), null);
});

test('spazi del correttore tolti', () => {
  assert.equal(normalizeUrl(' www. genio.example.it '), 'https://www.genio.example.it');
});

test('stesso Genio con o senza www', () => {
  assert.ok(gemello('https://www.genio.example.it/hub', 'https://genio.example.it'));
  assert.ok(gemello('https://genio.example.it/', 'https://www.genio.example.it'));
  assert.ok(!gemello('https://genio.example.it/', 'https://genio.example.it'));
  assert.ok(!gemello('https://www.altro.it/', 'https://genio.example.it'));
  assert.ok(!gemello('https://wwwgenio.example.it/', 'https://genio.example.it'));
  assert.ok(!gemello('http://www.genio.example.it/', 'https://genio.example.it'));
  assert.ok(!gemello('https://www.genio.example.it:8443/', 'https://genio.example.it'));
  assert.ok(!gemello('https://login.microsoftonline.com/', 'https://genio.example.it'));
  assert.ok(!gemello('https://www.genio.example.it/', null));
});

// Cambia indirizzo con https://www.genio.nexus/hub apriva "/" e mostrava la presentazione (Mac, 28/11)
test('si apre sempre su /hub, mai sulla presentazione', () => {
  assert.equal(paginaIniziale(normalizeUrl('https://www.genio.nexus/hub')), 'https://www.genio.nexus/hub');
  assert.equal(paginaIniziale(normalizeUrl('www.genio.nexus')), 'https://www.genio.nexus/hub');
  assert.equal(paginaIniziale(null), null);
});

// Cambia indirizzo con https://genio.nexus/pro restava sulla pagina di prima: il percorso scritto si perdeva (Mac, 28/11)
test('la pagina scritta si ricorda, senza pagina si apre /hub', () => {
  assert.equal(percorso('https://genio.nexus/pro'), '/pro');
  assert.equal(percorso('genio.nexus/hub'), '/hub');
  assert.equal(percorso('https://genio.nexus/'), '/hub');
  assert.equal(percorso('www.genio.nexus'), '/hub');
  assert.equal(percorso('https://genio.nexus/login?x=1'), '/login?x=1');
  assert.equal(paginaIniziale('https://www.genio.nexus', '/pro'), 'https://www.genio.nexus/pro');
  assert.equal(paginaIniziale('https://www.genio.nexus', undefined), 'https://www.genio.nexus/hub');
  assert.equal(paginaIniziale('https://www.genio.nexus', '//altro.it'), 'https://www.genio.nexus/hub');
});

test('fondo all\'apertura: il colore della Dashboard ricordato, altrimenti il blu notte', () => {
  assert.equal(coloreHex(' #133D2F '), '#133d2f');
  assert.equal(fondoAvvio('#1b1b24'), '#1b1b24');
  for (const v of [undefined, null, '', 'red', 'rgb(0,0,0)', '#12345', '#1234567', '#zzzzzz', '"><script>']) assert.equal(fondoAvvio(v), '#091f5b');
});
