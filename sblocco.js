// Restare collegati nell'app per computer con Touch ID (Mac) o Windows Hello (Windows), come l'app per iPhone e iPad
// (lib/appSblocco.js di Genio). Dopo l'accesso Genio dà all'app una "chiave del dispositivo": l'app la cifra con la
// protezione del sistema (Portachiavi del Mac, protezione dati di Windows) e la usa solo dopo Touch ID o Windows Hello.
// Quando la sessione si chiude per inattività o l'app si riapre, la chiave si scambia con una sessione nuova
// (POST /api/auth/app): la chiave passa solo tra l'app e Genio, mai dalle pagine.
// Accessi ricordati: chi entra con nome e password li ritrova sulla pagina di accesso (password cifrata come la chiave).
// Questo file non usa Electron: lo stato si legge e si scrive con le funzioni passate da main.js, così si prova con node --test.

// ---------- stato salvato (sblocco.json nella cartella dei dati dell'app) ----------
// { chiavi: { [base]: { k, h, nome, chi } }, scelte: { 'base|chi': 'si'|'no' }, utenze: { [base]: [{ nome, pw, at }] } }
// k e pw sono cifrati dal sistema (base64); h = impronta SHA-256 della chiave, per toglierla senza Touch ID.
function vuoto() { return { chiavi: {}, scelte: {}, utenze: {} }; }
function pulisci(s) {
  const o = s && typeof s === 'object' ? s : {};
  const ogg = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  return { chiavi: ogg(o.chiavi), scelte: ogg(o.scelte), utenze: ogg(o.utenze) };
}

const MAX_UTENZE = 8; // pagina di accesso corta: le più recenti
const nomeUtenza = (n) => String(n ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80);

function creaArchivio({ leggi, scrivi, cifra, decifra }) {
  const stato = () => pulisci(leggi());
  const salva = (s) => scrivi(s);

  return {
    // ---- chiave del dispositivo ----
    haChiave: (base) => !!(base && stato().chiavi[base]?.k),
    datiChiave: (base) => { const c = stato().chiavi[base]; return c ? { nome: c.nome || '', chi: c.chi || '', h: c.h || '' } : null; },
    salvaChiave(base, chiave, { h, nome = '', chi = '' }) {
      const s = stato();
      s.chiavi[base] = { k: cifra(chiave), h, nome: String(nome).slice(0, 30), chi: String(chi).slice(0, 64) };
      salva(s);
    },
    leggiChiave(base) {
      const c = stato().chiavi[base];
      if (!c?.k) return null;
      try { return decifra(c.k); } catch { return null; }
    },
    impostaChi(base, chi) {
      const s = stato();
      if (!s.chiavi[base]) return;
      s.chiavi[base].chi = String(chi).slice(0, 64);
      salva(s);
    },
    togliChiave(base) {
      const s = stato();
      const h = s.chiavi[base]?.h || '';
      delete s.chiavi[base];
      salva(s);
      return h;
    },
    // ---- scelta di ogni persona (come Scelta.swift): la domanda si fa una volta sola ----
    scelta: (base, chi) => stato().scelte[`${base}|${chi}`] || '',
    ricorda(base, chi, si) {
      if (!chi) return;
      const s = stato();
      s.scelte[`${base}|${chi}`] = si ? 'si' : 'no';
      salva(s);
    },
    // ---- accessi con nome e password ----
    utenze: (base) => (Array.isArray(stato().utenze[base]) ? stato().utenze[base] : []).map((u) => nomeUtenza(u.nome)).filter(Boolean),
    salvaUtenza(base, nome, pw) {
      const n = nomeUtenza(nome);
      if (!base || !n || !pw) return;
      const s = stato();
      const altre = (Array.isArray(s.utenze[base]) ? s.utenze[base] : []).filter((u) => nomeUtenza(u.nome).toLowerCase() !== n.toLowerCase());
      s.utenze[base] = [{ nome: n, pw: cifra(String(pw)), at: Date.now() }, ...altre].slice(0, MAX_UTENZE);
      salva(s);
    },
    passwordDi(base, nome) {
      const n = nomeUtenza(nome).toLowerCase();
      const u = (Array.isArray(stato().utenze[base]) ? stato().utenze[base] : []).find((x) => nomeUtenza(x.nome).toLowerCase() === n);
      if (!u?.pw) return null;
      try { return decifra(u.pw); } catch { return null; }
    },
    dimenticaUtenza(base, nome) {
      const n = nomeUtenza(nome).toLowerCase();
      const s = stato();
      s.utenze[base] = (Array.isArray(s.utenze[base]) ? s.utenze[base] : []).filter((u) => nomeUtenza(u.nome).toLowerCase() !== n);
      salva(s);
    },
    // un altro Genio collegato all'app: chiave, scelte e accessi di quello di prima non servono più
    dimenticaTutto(base) {
      const s = stato();
      delete s.chiavi[base];
      delete s.utenze[base];
      for (const k of Object.keys(s.scelte)) if (k.startsWith(`${base}|`)) delete s.scelte[k];
      salva(s);
    },
  };
}

// Entrati a mano con la chiave già presente: di chi è? (stessa regola di Scelta.chiaveDopoAccesso dell'app iOS)
// mia = persona della chiave, chi = persona entrata. chi vuoto ("Accedi come", scelta spenta): non si tocca.
function chiaveDopoAccesso(mia, chi, altroAccount) {
  if (!chi) return 'nonSo';
  if (mia) return mia === chi ? 'tieni' : 'dimentica';
  return altroAccount ? 'dimentica' : 'adotta';
}

// ---------- Windows Hello ----------
// Electron non ha Windows Hello: lo chiede PowerShell di Windows con UserConsentVerifier (la finestra "Sicurezza di Windows"
// con viso, impronta o PIN). Il testo arriva nella variabile GENIO_MSG, mai incollato nello script.
const HELLO_PS = [
  "$ErrorActionPreference='Stop'",
  'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
  "$m=[System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'}|Select-Object -First 1",
  'function Aspetta($op,[Type]$t){$x=$m.MakeGenericMethod($t).Invoke($null,@($op));$x.Wait(-1)|Out-Null;$x.Result}',
  '$V=[Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]',
  '$A=[Windows.Security.Credentials.UI.UserConsentVerifierAvailability,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]',
  '$R=[Windows.Security.Credentials.UI.UserConsentVerificationResult,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]',
  "if($env:GENIO_HELLO -eq 'verifica'){Write-Output (Aspetta ($V::CheckAvailabilityAsync()) $A)}",
  'else{Write-Output (Aspetta ($V::RequestVerificationAsync($env:GENIO_MSG)) $R)}',
].join('\n');
const comandoHello = () => Buffer.from(HELLO_PS, 'utf16le').toString('base64');

// risposta di PowerShell → esito dell'app
function esitoHello(out) {
  const t = String(out || '').trim().split(/\s+/).pop();
  if (t === 'Verified') return 'ok';
  if (t === 'Canceled') return 'annullato';
  return 'errore'; // RetriesExhausted, DeviceBusy, DisabledByPolicy, NotConfiguredForUser...
}

module.exports = { vuoto, pulisci, creaArchivio, chiaveDopoAccesso, comandoHello, esitoHello, HELLO_PS, MAX_UTENZE };
