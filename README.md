# Genio per Windows, Mac, tablet Android, iPhone e iPad

L'app apre il sito Genio dell'azienda in una finestra propria, con l'icona sul desktop, come un programma installato.
Qui ci sono solo l'app per computer e i file da scaricare: il codice di Genio non è in questo repository.

## Scaricare

Dall'ultima versione in [Releases](../../releases/latest):

- **Windows 10 e 11**: `Genio-Windows-Setup.exe` (oppure `Genio-Windows.zip` se il browser blocca l'exe)
- **Mac con chip Apple** (M1, M2, M3, M4 e successivi): `Genio-Mac-AppleSilicon.zip`
- **Mac con processore Intel**: `Genio-Mac-Intel.zip`
- **Tablet Android dei negozi** (Android 8 o successivo): `Genio-Android.apk`

Link fissi, sempre all'ultima versione (sono quelli da incollare in Genio, Utenti e accessi > App per computer):

- `https://github.com/danieledelprete4/genio-app/releases/latest/download/Genio-Windows-Setup.exe`
- `https://github.com/danieledelprete4/genio-app/releases/latest/download/Genio-Mac-AppleSilicon.zip`
- `https://github.com/danieledelprete4/genio-app/releases/latest/download/Genio-Mac-Intel.zip`
- `https://github.com/danieledelprete4/genio-app/releases/latest/download/Genio-Android.apk` (campo "Tablet Android (APK)")

## Installare su Windows

1. Apri `Genio-Windows-Setup.exe`.
2. Se compare "Windows ha protetto il PC", clicca **Ulteriori informazioni** e poi **Esegui comunque** (l'app non è firmata).
3. Segui l'installazione: alla fine trovi Genio sul desktop e nel menu Start.

## Installare su Mac

1. Apri lo zip giusto per il tuo Mac (Menu Apple > Informazioni su questo Mac: "Chip Apple" oppure "Processore Intel").
2. Trascina **Genio** nella cartella **Applicazioni**.
3. Apri Genio: il Mac avvisa che non può verificare lo sviluppatore. Chiudi l'avviso.
4. Vai in **Impostazioni di Sistema > Privacy e sicurezza**, scorri in basso e clicca **Apri comunque** accanto a Genio, poi conferma. Serve solo la prima volta.

## Primo avvio e accesso

Al primo avvio scrivi l'indirizzo del sito Genio dell'azienda e clicca **Apri**: l'app lo ricorda.
Si cambia dal menu con **Cambia indirizzo** (Ctrl+Maiusc+L su Windows, Cmd+Maiusc+L su Mac).

Con **Accedi con Microsoft** o **Accedi con Google** si apre il browser del computer: scegli il tuo account aziendale,
poi il browser chiede di aprire Genio. Scegli **Apri** e Genio torna in primo piano, già dentro.

## Touch ID, Windows Hello e accessi ricordati (dalla 1.1.0)

Dopo il primo accesso Genio propone, una volta per persona, **Entra con Touch ID** (Mac) o **Entra con Windows Hello**
(viso, impronta o PIN di Windows). Con **Usa** Genio si apre da lì in poi con l'impronta o il viso; quando si blocca dopo
qualche minuto fermo si sblocca e si riprende dalla stessa pagina. Ogni 30 giorni serve l'accesso completo.
Si accende e si spegne dal menu del profilo in Genio. Sul computer resta solo una chiave cifrata dal sistema
(Portachiavi del Mac o protezione dati di Windows), mai la password; Esci non la toglie, la toglie l'interruttore.

Chi entra con nome e password li ritrova sulla pagina di accesso, sotto **Ricordati su questo computer**: un clic ed entra,
la X lo dimentica. Anche qui la password è cifrata dal sistema.

Note: l'app per Mac non è firmata da Apple, quindi dopo un aggiornamento il Mac può chiedere una volta la password del
computer per il Portachiavi (scegli **Consenti sempre**). Sui computer senza Touch ID o Windows Hello resta l'accesso normale.
Prove sul computer di sviluppo: `GENIO_PROVA_SBLOCCO=ok|annullato|errore` sostituisce Touch ID (ignorato nell'app installata).

## App per i tablet Android

Il codice è nella cartella `android/` (Java, nessuna libreria oltre al lettore di QR di Google Play Services).
L'app apre Genio a tutto schermo con lo schermo sempre acceso e si presenta al sito come `GenioTablet`, così Genio
si mette nel modo tablet. Al primo avvio si inquadra il QR della scheda "App per i tablet dei negozi" (Utenti e accessi > Negozi)
o si scrive l'indirizzo; tenendo premuta l'icona c'è **Cambia indirizzo**. L'accesso Microsoft o Google si fa nel browser
del tablet e torna all'app con `genio://auth`, come sui computer.

Firma: l'APK si firma sempre con la stessa chiave, altrimenti i tablet non accettano gli aggiornamenti. La chiave sta nei
segreti del repository: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
Senza segreti le prove delle pull request usano la chiave di prova e la pubblicazione si ferma.
Prova in locale: `cd android && gradle assembleRelease` (serve l'Android SDK). Per una nuova versione si alzano
`codice` e `nome` in `android/versione.properties`.

## Notifiche dei turni e del Calendario

Dalle app iPhone 1.3.0 e Android 1.1.0. Non arrivano da un server: la pagina di Genio prepara gli avvisi dei prossimi
7 giorni (turno di oggi, fine del turno, giornata e prossima visita dell'Area Manager...) e l'app li programma sul telefono
(`ios/Genio/Avvisi.swift`, `android/.../Avvisi.java`). Si accendono e si spengono in Genio, Menu > Notifiche.
Su Android le sveglie non sono esatte al minuto (niente permesso per le sveglie esatte): arrivano entro pochi minuti.
Se un turno cambia, gli avvisi si aggiornano alla prima apertura dell'app dopo la modifica.

## Nuova versione

Si cambia `version` in `package.json` e si crea il tag con lo stesso numero (es. `v1.0.2`):
l'automazione in `.github/workflows/app.yml` crea i file su Windows e Mac e li pubblica nella Release.

---

Software proprietario, tutti i diritti riservati. Vedi la licenza di Genio.

## iPhone e iPad (TestFlight)

La cartella `ios/` contiene l'app per iPhone e iPad: come quella Android, apre il Genio dell'azienda a tutto schermo.
Il sito la riconosce dalla firma `GenioiOS` e disegna barre e menu di vetro (scelta in Utenti e accessi > Aspetto);
sull'iPad c'è anche `GenioTablet`, quindi il modo tablet dei negozi.

Si distribuisce con TestFlight sull'account sviluppatore del titolare, con il link pubblico che compare
solo nel suo Genio (sezione Mobile). Il workflow `ios.yml` la compila su un Mac di GitHub e la manda a TestFlight
quando cambia l'app, con "Run workflow" e il giorno 1 di ogni mese (le build di TestFlight scadono dopo 90 giorni).

Serve una volta sola, nei segreti del repository: `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` (chiave API di
App Store Connect, ruolo Amministratore) e `APPLE_TEAM_ID`. ID pacchetto e gruppo di TestFlight si cambiano con
le variabili `IOS_BUNDLE_ID` (di serie `app.genio.ios`) e `IOS_TESTFLIGHT_GROUP` (di serie `Genio`).

Al primo avvio si scrive l'indirizzo di Genio; per cambiarlo si scuote il telefono, oppure si usa la pagina che compare
quando Genio non risponde. L'accesso Microsoft o Google si fa in una finestra di Safari e torna da solo nell'app.
