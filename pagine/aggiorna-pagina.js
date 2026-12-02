// Schermata "Sto aggiornando Genio" (aggiorna.html): versione dalla query, avanzamento del download da main.js.
const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const versione = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(q.get('v') || '') ? q.get('v') : '';
if (versione) $('testo').textContent = `Versione ${versione}. Si riapre da solo tra poco: non chiudere la finestra.`;

const segna = (pct) => {
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  $('riempi').style.width = `${p}%`;
  $('barra').setAttribute('aria-valuenow', String(p));
  $('pct').textContent = `${p}%`;
};
window.genio?.avanzamento((d) => {
  if (d.errore) {
    document.body.classList.add('errore');
    $('titolo').textContent = 'Aggiornamento non riuscito';
    $('testo').textContent = 'Apro Genio come sempre: riprovo alla prossima apertura.';
    $('pct').textContent = '';
    return;
  }
  segna(d.pct);
  if (d.installa) $('titolo').textContent = 'Installo la nuova versione';
});
