// Ponte per le pagine dell'app (indirizzo, attesa, errore, blocco, proposta) e per il sito Genio.
// Il sito vede che è aperto nell'app (window.genioDesktop), così non propone di scaricarla, e window.GenioApp come
// nell'app per iPhone e iPad (app/appPonte.js di Genio): Touch ID o Windows Hello e accessi ricordati.
// La chiave del dispositivo e le password non passano mai di qui verso la pagina: le tiene main.js.
const { contextBridge, ipcRenderer } = require('electron');

if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('genio', {
    get: () => ipcRenderer.invoke('genio:get'),
    save: (url) => ipcRenderer.invoke('genio:save', url),
    open: () => ipcRenderer.invoke('genio:open'),
    address: () => ipcRenderer.invoke('genio:address'),
    reopenBrowser: () => ipcRenderer.invoke('genio:reopenBrowser'),
    cancelLogin: () => ipcRenderer.invoke('genio:cancelLogin'),
    blocco: (azione) => ipcRenderer.invoke('genio:blocco', String(azione)),
    // aggiornamento all'apertura: avanzamento del download (pagine/aggiorna.html)
    avanzamento: (fn) => ipcRenderer.on('genio:avanzamento', (_e, d) => fn(d && typeof d === 'object' ? { pct: Number(d.pct) || 0, installa: !!d.installa, errore: !!d.errore } : {})),
  });
} else {
  contextBridge.exposeInMainWorld('genioDesktop', { app: true });
  // stato chiesto a main.js a ogni lettura: risponde solo alla finestra principale con il Genio collegato
  const stato = () => { try { return ipcRenderer.sendSync('genio:ponte-stato') || {}; } catch { return {}; } };
  if (stato().ok) {
    const manda = (azione, arg) => ipcRenderer.send('genio:ponte', azione, arg);
    contextBridge.exposeInMainWorld('GenioApp', {
      sblocco: () => String(stato().come || ''), // '' se su questo computer non si resta collegati
      metodo: () => String(stato().metodo || ''), // 'Touch ID', 'Windows Hello' o '' (computer senza)
      sblocca: () => manda('sblocca'),
      esci: () => manda('esci'),
      altro: () => manda('altro'),
      attiva: () => manda('attiva'),
      disattiva: () => manda('disattiva'),
      // accessi con nome e password ricordati su questo computer: solo i nomi; entra() li fa scrivere dall'app
      utenze: () => (Array.isArray(stato().utenze) ? stato().utenze.map(String) : []),
      entra: (nome) => manda('entra', String(nome ?? '')),
      dimentica: (nome) => manda('dimentica', String(nome ?? '')),
    });

    // modulo di accesso (su /login o su /hub senza accesso): nome e password scritti si passano all'app, che li ricorda se l'accesso riesce
    document.addEventListener('submit', (e) => {
      const f = e.target;
      if (!(f instanceof HTMLFormElement) || !f.closest('.ac-page')) return; // solo la pagina di accesso, mai altri moduli con password
      const pw = f.querySelector('input[type="password"]');
      const nome = f.querySelector('input[name="username"]');
      if (pw && nome && pw.value && nome.value.trim()) manda('credenziali', { nome: nome.value.trim(), pw: pw.value });
    }, true);

    // accesso ricordato scelto sulla pagina: l'app riscrive nome e password e fa entrare
    const metti = (el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    ipcRenderer.on('genio:compila', (_e, d) => {
      if (!d) return;
      const pw = document.querySelector('.ac-page form input[type="password"]');
      const f = pw?.form;
      const nome = f?.querySelector('input[name="username"]');
      if (!f || !nome) return;
      metti(nome, String(d.nome || ''));
      metti(pw, String(d.pw || ''));
      setTimeout(() => f.requestSubmit(), 30);
    });
  }
}
