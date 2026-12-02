// Blocco (blocco.html) e proposta (offerta.html) di Touch ID / Windows Hello: testi dalla query, tasti verso main.js.
const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const come = q.get('come') === 'Windows Hello' ? 'Windows Hello' : 'Touch ID';
const ICONE = {
  'Touch ID': '<svg viewBox="0 0 24 24"><path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88"/><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/><path d="M2 12a10 10 0 0 1 18-6"/><path d="M2 16h.01"/><path d="M21.8 16c.2-2 .131-5.354 0-6"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/><path d="M8.65 22c.21-.66.45-1.32.57-2"/><path d="M9 6.8a6 6 0 0 1 9 5.2v2"/></svg>',
  'Windows Hello': '<svg viewBox="0 0 24 24"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01"/><path d="M15 9h.01"/></svg>',
};
// icone: testo fisso di questo file, mai testo arrivato da fuori
document.querySelectorAll('#segno, #ic-tasto').forEach((e) => { e.innerHTML = ICONE[come]; });
const pagina = document.body.dataset.page;

if (pagina === 'blocco') {
  const nome = (q.get('nome') || '').slice(0, 30);
  const occupato = q.get('occupato') === '1';
  const msg = (q.get('msg') || '').slice(0, 200);
  $('titolo').textContent = nome ? `Ciao ${nome}` : 'Genio è bloccato';
  $('altro').textContent = nome ? `Non sei ${nome}? Usa un altro account` : 'Usa un altro account';
  $('tasto-testo').textContent = occupato ? `Conferma con ${come}…` : `Sblocca con ${come}`;
  $('sblocca').disabled = occupato;
  document.body.classList.toggle('occupato', occupato);
  if (msg) { $('msg').textContent = msg; $('msg').hidden = false; }
  const ora = () => {
    const d = new Date();
    $('ora').textContent = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    $('data').textContent = d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  };
  ora();
  setInterval(ora, 15000);
  $('sblocca').onclick = () => window.genio.blocco('sblocca');
  $('altro').onclick = () => window.genio.blocco('altro');
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && document.activeElement === document.body && !occupato) window.genio.blocco('sblocca'); });
}

if (pagina === 'offerta') {
  const giorni = Math.max(1, Math.min(365, Number(q.get('giorni')) || 30));
  $('titolo').textContent = `Entra con ${come}`;
  $('usa').textContent = `Usa ${come}`;
  $('p1').textContent = come === 'Touch ID' ? 'Appoggia il dito sul Touch ID, senza password.' : 'Con il viso, l\'impronta o il PIN di Windows, senza password.';
  $('p2').textContent = `Dopo qualche minuto fermo si blocca: ${come} e torni alla stessa pagina.`;
  $('p3t').textContent = `Ogni ${giorni} giorni l'accesso completo`;
  $('p3').textContent = q.get('mfa') === '1' ? 'Per sicurezza, con il tuo account aziendale e la verifica in due passaggi.' : 'Per sicurezza, con il tuo account aziendale.';
  $('usa').onclick = () => window.genio.blocco('usa');
  $('nonora').onclick = () => window.genio.blocco('nonOra');
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.genio.blocco('nonOra'); });
}
