import UIKit
import WebKit
import AuthenticationServices
import CryptoKit

// Genio a tutto schermo nell'app per iPhone e iPad.
// - Il sito riconosce l'app dalla firma "GenioiOS" (barre e menu di vetro, app/ios.css di Genio);
//   sull'iPad anche "GenioTablet": modo tablet come l'app Android (menu sul lato, tasti grandi).
// - Al primo avvio si scrive l'indirizzo del Genio dell'azienda (AddressViewController): l'app tiene solo quello.
// - L'accesso Microsoft o Google si fa in una finestra di Safari e torna qui con genio://auth, come l'app per computer:
//   Google non accetta l'accesso dentro le app, e così valgono la verifica in due passaggi e gli accessi già fatti in Safari.
// - Gli altri siti si aprono in Safari; PDF ed Excel scaricati si salvano o si condividono; fotocamera e posizione
//   le chiede iOS la prima volta (testi in Info.plist).
// - Indirizzo da cambiare: scuotere il telefono, oppure dalla pagina di errore quando Genio non risponde.
// - Esci non fa dimenticare il dispositivo: sulla pagina di accesso torna il blocco con "Entra con Face ID"; la chiave
//   di una persona si dimentica solo quando, da "Usa un altro account", entra a mano un'altra persona.
// - Resta collegato (Sblocco.swift): l'app lo propone una volta sola per persona su questo dispositivo (Scelta.swift);
//   poi si accende e si spegne dall'interruttore Face ID nel menu di Genio (window.GenioApp.attiva/disattiva);
//   da lì si apre con Face ID, Touch ID o il codice, anche quando Genio chiude la sessione per inattività o dopo 12 ore.
//   Riaprendo l'app dopo SBLOCCO_DOPO secondi fuori, Face ID di nuovo. Le pagine vedono solo window.GenioApp
//   (sblocco, sblocca, esci), mai la chiave.
final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, ASWebAuthenticationPresentationContextProviding, WKScriptMessageHandler {
    static let SBLOCCO_DOPO: TimeInterval = 5 * 60
    static let protocollo = "genio"
    static let hub = "/hub" // pannello di Genio: senza accesso mostra la schermata di accesso
    private static let login = ["/api/auth/google", "/api/auth/microsoft"]

    private var web: WKWebView!
    private let errore = UIView()
    private let erroreTesto = UILabel()
    private var accessoInApp = false // sito senza ritorno all'app: l'accesso Microsoft resta qui
    private var sessione: ASWebAuthenticationSession?
    private var scaricati: [WKDownload: URL] = [:]
    private let prefs = UserDefaults.standard

    private var base: String? {
        get { Indirizzo.origine(prefs.string(forKey: "url")) }
        set { prefs.set(newValue, forKey: "url") }
    }

    private var versione: String { Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0" }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override var canBecomeFirstResponder: Bool { true }

    private let barra = UIView()
    private let blocco = BloccoView()
    private var sbloccoInCorso = false
    private var fuoriDa: Date?
    private var chiesto = false // controllo "restare collegato?" già fatto dopo questo accesso
    private var attivaInCorso = false
    private var statoNotifiche = "off" // notifiche di Genio su questo telefono (Avvisi.swift): on, off, negato
    private var linkAvviso: String? // tocco su una notifica arrivato prima che Genio fosse aperto
    private var altroAccount = false // "Usa un altro account" dal blocco: la pagina di accesso resta libera, la chiave resta finché non entra un altro
    private var haChiave: Bool { base.map(Sblocco.presente) ?? false }
    private var uaApp: String {
        let pad = UIDevice.current.userInterfaceIdiom == .pad
        return "Mozilla/5.0 (\(pad ? "iPad" : "iPhone")) Mobile/15E148" + (pad ? " GenioTablet/\(versione)" : "") + " GenioiOS/\(versione)"
    }
    private let notte = UIColor(red: 0x09 / 255, green: 0x1f / 255, blue: 0x5b / 255, alpha: 1) // --night di serie

    // ---------- avvio ----------
    override func viewDidLoad() {
        super.viewDidLoad()
        overrideUserInterfaceStyle = .light
        // all'apertura, finché Genio non disegna la sua schermata di avvio: il colore della Dashboard dell'ultima volta
        // (scelto in Aspetto), non il bianco; alla prima apertura il blu notte di serie
        let fondo = prefs.string(forKey: "fondo").flatMap(Self.coloreHex) ?? notte
        view.backgroundColor = fondo

        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default() // cookie della sessione conservati come in Safari
        cfg.allowsInlineMediaPlayback = true
        cfg.defaultWebpagePreferences.preferredContentMode = .mobile // anche l'iPad si presenta come iPad, non come Mac
        let pad = UIDevice.current.userInterfaceIdiom == .pad
        cfg.applicationNameForUserAgent = "Mobile/15E148" + (pad ? " GenioTablet/\(versione)" : "") + " GenioiOS/\(versione)"

        // ponte per le pagine di Genio (window.GenioApp): solo nella pagina principale, i messaggi solo dal Genio collegato
        cfg.userContentController.add(Debole(self), name: "genio")
        web = WKWebView(frame: .zero, configuration: cfg)
        aggiornaPonte()
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.allowsLinkPreview = false
        web.scrollView.contentInsetAdjustmentBehavior = .never // le zone sicure (notch, barra Home) le gestisce Genio
        web.isOpaque = false
        web.backgroundColor = fondo
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        // striscia sotto l'ora e la batteria (notch / Dynamic Island) del colore della colonna di Genio:
        // la pagina parte sotto, così niente finisce coperto
        barra.backgroundColor = fondo
        barra.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(barra)
        NSLayoutConstraint.activate([
            barra.topAnchor.constraint(equalTo: view.topAnchor),
            barra.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            barra.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            barra.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
        preparaErrore()
        preparaBlocco()
        NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in self?.fuori() }
        NotificationCenter.default.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in self?.dentro() }
        leggiNotifiche()
    }

    // ---------- notifiche dei turni e del Calendario (Avvisi.swift) ----------
    /// stato aggiornato all'avvio e a ogni ritorno nell'app: le notifiche si possono bloccare dalle Impostazioni di iOS
    private func leggiNotifiche() {
        Avvisi.stato { [weak self] st in
            guard let self = self, st != self.statoNotifiche else { return }
            self.statoNotifiche = st
            self.aggiornaPonte()
        }
    }

    /// tocco su una notifica: apre la sezione in Genio (solo nel Genio da cui è arrivata). Con Face ID si apre dopo lo sblocco.
    func apriAvviso(link: String, base b: String) {
        guard b == base else { return }
        let l = Avvisi.percorso(link)
        if web.url == nil || sbloccoInCorso || !blocco.isHidden { linkAvviso = l; return }
        apriSito(l)
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        becomeFirstResponder()
        if web.url == nil && presentedViewController == nil { avvia() }
    }

    private func avvia() {
        // prima di aprire Genio si guarda se c'è una versione nuova dell'app (Aggiorna.swift, al massimo 3 secondi)
        if !aggiornaGuardato {
            aggiornaGuardato = true
            Aggiorna.cerca(attuale: versione) { [weak self] v in
                guard let self = self else { return }
                if let v = v { self.mostraAggiorna(v) } else { self.avvia() }
            }
            return
        }
        if base == nil { chiediIndirizzo(annullabile: false) }
        else if haChiave { sblocca { [weak self] in self?.apriSito() } } // si entra con Face ID, la sessione la rinnova l'app
        else { apriSito() }
    }

    // ---------- aggiornamento all'apertura ----------
    private var aggiornaGuardato = false

    private func mostraAggiorna(_ v: String) {
        let a = AggiornaView(versione: v, colore: notte)
        a.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(a)
        NSLayoutConstraint.activate([
            a.topAnchor.constraint(equalTo: view.topAnchor), a.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            a.leadingAnchor.constraint(equalTo: view.leadingAnchor), a.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
        a.apri = {
            UIApplication.shared.open(Aggiorna.testFlight) { ok in if !ok { UIApplication.shared.open(Aggiorna.testFlightWeb) } }
        }
        // "Più tardi": Genio si apre come sempre; la schermata torna alla prossima apertura dell'app
        a.dopo = { [weak self, weak a] in a?.removeFromSuperview(); self?.avvia() }
        UIAccessibility.post(notification: .screenChanged, argument: a)
    }

    private func apriSito(_ percorso: String = WebViewController.hub) {
        var percorso = percorso
        if percorso == WebViewController.hub, let l = linkAvviso { percorso = l }
        linkAvviso = nil
        guard let b = base, let u = URL(string: b + percorso) else { chiediIndirizzo(annullabile: false); return }
        errore.isHidden = true
        web.load(URLRequest(url: u))
    }

    // ---------- indirizzo ----------
    private func chiediIndirizzo(annullabile: Bool) {
        let a = AddressViewController()
        a.iniziale = base
        a.annullabile = annullabile
        a.modalPresentationStyle = .fullScreen
        a.collegato = { [weak self, weak a] nuovo in
            guard let self = self else { return }
            let cambia = nuovo != self.base
            if cambia, let vecchio = self.base { Sblocco.dimentica(vecchio, avvisa: true, ua: self.uaApp); Scelta.dimenticaTutte(vecchio) }
            self.base = nuovo
            self.aggiornaPonte()
            self.accessoInApp = false
            let apri = { a?.dismiss(animated: true); self.apriSito() }
            // un altro Genio: si entra da capo, senza i cookie di quello di prima e senza la chiave del dispositivo
            if cambia {
                WKWebsiteDataStore.default().removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast, completionHandler: apri)
            } else { apri() }
        }
        present(a, animated: !annullabile ? false : true)
    }

    override func motionEnded(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {
        guard motion == .motionShake, presentedViewController == nil else { return }
        let a = UIAlertController(title: "Cambiare indirizzo?", message: "L'app è collegata a \(base ?? "nessun Genio"). Puoi collegarla a un altro indirizzo di Genio.", preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Annulla", style: .cancel))
        a.addAction(UIAlertAction(title: "Cambia indirizzo", style: .default) { [weak self] _ in self?.chiediIndirizzo(annullabile: true) })
        present(a, animated: true)
    }

    // ---------- pagina di errore (Genio non risponde) ----------
    private func preparaErrore() {
        errore.backgroundColor = UIColor(red: 0.953, green: 0.949, blue: 0.945, alpha: 1)
        errore.isHidden = true
        errore.translatesAutoresizingMaskIntoConstraints = false
        erroreTesto.font = .systemFont(ofSize: 17)
        erroreTesto.textColor = UIColor(white: 0.2, alpha: 1)
        erroreTesto.numberOfLines = 0
        erroreTesto.textAlignment = .center
        let titolo = UILabel()
        titolo.text = "Genio non risponde"
        titolo.font = .systemFont(ofSize: 22, weight: .semibold)
        titolo.textAlignment = .center
        var c1 = UIButton.Configuration.filled()
        c1.title = "Riprova"; c1.baseBackgroundColor = UIColor(red: 0x0f / 255, green: 0x6c / 255, blue: 0xbd / 255, alpha: 1); c1.cornerStyle = .large; c1.buttonSize = .large
        let riprova = UIButton(configuration: c1, primaryAction: UIAction { [weak self] _ in self?.apriSito() })
        var c2 = UIButton.Configuration.bordered()
        c2.title = "Cambia indirizzo"; c2.baseForegroundColor = UIColor(white: 0.14, alpha: 1); c2.cornerStyle = .large; c2.buttonSize = .large
        let cambia = UIButton(configuration: c2, primaryAction: UIAction { [weak self] _ in self?.chiediIndirizzo(annullabile: true) })
        let pila = UIStackView(arrangedSubviews: [titolo, erroreTesto, riprova, cambia])
        pila.axis = .vertical
        pila.spacing = 14
        pila.setCustomSpacing(24, after: erroreTesto)
        pila.translatesAutoresizingMaskIntoConstraints = false
        errore.addSubview(pila)
        view.addSubview(errore)
        NSLayoutConstraint.activate([
            errore.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor), errore.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            errore.leadingAnchor.constraint(equalTo: view.leadingAnchor), errore.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            pila.centerYAnchor.constraint(equalTo: errore.safeAreaLayoutGuide.centerYAnchor),
            pila.leadingAnchor.constraint(equalTo: errore.safeAreaLayoutGuide.leadingAnchor, constant: 24),
            pila.trailingAnchor.constraint(equalTo: errore.safeAreaLayoutGuide.trailingAnchor, constant: -24),
            riprova.heightAnchor.constraint(greaterThanOrEqualToConstant: 50),
            cambia.heightAnchor.constraint(greaterThanOrEqualToConstant: 50),
        ])
    }

    private func mostraErrore(_ e: Error) {
        let n = e as NSError
        if n.domain == NSURLErrorDomain && n.code == NSURLErrorCancelled { return }
        if n.domain == "WebKitErrorDomain" && n.code == 102 { return } // navigazione fermata da noi (download, link esterno)
        erroreTesto.text = "Controlla la connessione a internet e riprova. Indirizzo collegato: \(base ?? "nessuno")."
        errore.isHidden = false
    }

    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { mostraErrore(e) }
    func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { mostraErrore(e) }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        errore.isHidden = true
        offriRestaCollegato(w.url)
        // la pagina ha il suo fondo: sotto torna il bianco di sempre (si vede solo tirando la pagina oltre il bordo)
        view.backgroundColor = .white
        w.backgroundColor = .white
        // colore della colonna e della Dashboard scelto in Aspetto (--night): striscia in alto e fondo della prossima apertura
        w.evaluateJavaScript("getComputedStyle(document.documentElement).getPropertyValue('--night')") { [weak self] v, _ in
            guard let self = self, let s = v as? String, let c = Self.coloreHex(s) else { return }
            self.barra.backgroundColor = c
            if s.trimmingCharacters(in: .whitespaces).count == 7 { self.prefs.set(s.trimmingCharacters(in: .whitespaces).lowercased(), forKey: "fondo") }
        }
    }

    /// "#rrggbb" (anche con spazi) -> colore; nil per altri formati
    static func coloreHex(_ s: String) -> UIColor? {
        var t = s.trimmingCharacters(in: .whitespaces)
        guard t.hasPrefix("#") else { return nil }
        t.removeFirst()
        if t.count == 3 { t = t.map { "\($0)\($0)" }.joined() }
        guard t.count == 6, let n = UInt32(t, radix: 16) else { return nil }
        return UIColor(red: CGFloat((n >> 16) & 0xff) / 255, green: CGFloat((n >> 8) & 0xff) / 255, blue: CGFloat(n & 0xff) / 255, alpha: 1)
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { w.reload() }

    // ---------- dove si apre ogni link ----------
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = a.request.url else { decisionHandler(.cancel); return }
        let sch = (url.scheme ?? "").lowercased()
        if a.shouldPerformDownload { decisionHandler(.download); return }
        if sch == "about" || sch == "blob" || sch == "data" { decisionHandler(.allow); return }
        if sch != "http" && sch != "https" { esterno(url); decisionHandler(.cancel); return } // tel:, mailto:, whatsapp:...
        let principale = a.targetFrame?.isMainFrame ?? true
        if Indirizzo.stesso(url, base) {
            if principale, WebViewController.login.contains(url.path), !accessoInApp {
                accesso(url.path.hasSuffix("google") ? "google" : "microsoft")
                decisionHandler(.cancel); return
            }
            if principale { accessoInApp = false }
            decisionHandler(.allow); return
        }
        // lo stesso Genio con o senza www: si aggiorna l'indirizzo e si resta nell'app
        if Indirizzo.gemello(url, base) { base = Indirizzo.origine(url.absoluteString); decisionHandler(.allow); return }
        if !principale || accessoInApp { decisionHandler(.allow); return } // riquadri interni; accesso Microsoft dentro l'app
        esterno(url)
        decisionHandler(.cancel)
    }

    func webView(_ w: WKWebView, decidePolicyFor r: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let disp = (r.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")?.lowercased() ?? ""
        if !r.canShowMIMEType || disp.hasPrefix("attachment") { decisionHandler(.download) } else { decisionHandler(.allow) }
    }

    private func esterno(_ url: URL) { UIApplication.shared.open(url) }

    // finestre nuove (target=_blank, window.open): Genio nella stessa vista, il resto in Safari
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
        if let url = a.request.url {
            if Indirizzo.stesso(url, base) || Indirizzo.gemello(url, base) { w.load(a.request) } else if url.scheme == "http" || url.scheme == "https" { esterno(url) }
        }
        return nil
    }

    // alert, conferme e domande delle pagine
    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: m, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        presentaOppure(a) { completionHandler() }
    }

    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: m, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Annulla", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        presentaOppure(a) { completionHandler(false) }
    }

    func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt p: String, defaultText d: String?, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let a = UIAlertController(title: nil, message: p, preferredStyle: .alert)
        a.addTextField { $0.text = d }
        a.addAction(UIAlertAction(title: "Annulla", style: .cancel) { _ in completionHandler(nil) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { [weak a] _ in completionHandler(a?.textFields?.first?.text) })
        presentaOppure(a) { completionHandler(nil) }
    }

    private func presentaOppure(_ a: UIAlertController, altrimenti: @escaping () -> Void) {
        if presentedViewController == nil { present(a, animated: true) } else { altrimenti() }
    }

    // fotocamera e microfono (tessera, codici a barre) solo per il Genio collegato; iOS chiede comunque il permesso la prima volta
    func webView(_ w: WKWebView, requestMediaCapturePermissionFor o: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        let origine = "\(o.protocol)://\(o.host)" + (o.port > 0 ? ":\(o.port)" : "")
        decisionHandler(origine == base ? .prompt : .deny)
    }

    // ---------- file scaricati (PDF, Excel): si salvano in File o si condividono ----------
    func webView(_ w: WKWebView, navigationAction a: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
    func webView(_ w: WKWebView, navigationResponse r: WKNavigationResponse, didBecome d: WKDownload) { d.delegate = self }

    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename nome: String, completionHandler: @escaping (URL?) -> Void) {
        let cartella = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try? FileManager.default.createDirectory(at: cartella, withIntermediateDirectories: true)
        let pulito = nome.replacingOccurrences(of: "/", with: "-")
        let dest = cartella.appendingPathComponent(pulito.isEmpty ? "Genio" : pulito)
        scaricati[d] = dest
        completionHandler(dest)
    }

    func downloadDidFinish(_ d: WKDownload) {
        guard let f = scaricati.removeValue(forKey: d) else { return }
        let c = UIActivityViewController(activityItems: [f], applicationActivities: nil)
        c.popoverPresentationController?.sourceView = view
        c.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        c.popoverPresentationController?.permittedArrowDirections = []
        if presentedViewController == nil { present(c, animated: true) }
    }

    func download(_ d: WKDownload, didFailWithError e: Error, resumeData: Data?) {
        scaricati.removeValue(forKey: d)
        let a = UIAlertController(title: "File non scaricato", message: "Riprova tra poco.", preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default))
        presentaOppure(a) {}
    }

    // ---------- accesso Microsoft o Google in Safari, ritorno con genio://auth ----------
    private func accesso(_ prov: String) {
        guard let b = base else { return }
        Collegamento.ritornoAllApp(b) { [weak self] ok in
            guard let self = self else { return }
            guard ok else {
                // Genio senza ritorno all'app: l'accesso resta qui (funziona con Microsoft, non con Google)
                self.accessoInApp = true
                if let u = URL(string: b + "/api/auth/" + prov) { self.web.load(URLRequest(url: u)) }
                return
            }
            let v = WebViewController.casuale()
            guard let link = URL(string: b + "/api/auth/desktop/start?c=" + WebViewController.impronta(v) + "&p=" + prov) else { return }
            let s = ASWebAuthenticationSession(url: link, callbackURLScheme: WebViewController.protocollo) { [weak self] ritorno, err in
                guard let self = self else { return }
                self.sessione = nil
                guard err == nil, let r = ritorno, r.host == "auth",
                      let code = URLComponents(url: r, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "code" })?.value,
                      self.base == b else {
                    if (err as? ASWebAuthenticationSessionError)?.code != .canceledLogin { self.apriSito("/login?err=stato") }
                    return
                }
                var q = URLComponents(string: b + "/api/auth/desktop")
                q?.queryItems = [URLQueryItem(name: "code", value: code), URLQueryItem(name: "v", value: v)]
                if let u = q?.url { self.web.load(URLRequest(url: u)) }
            }
            s.presentationContextProvider = self
            s.prefersEphemeralWebBrowserSession = false // vale l'accesso già fatto in Safari
            self.sessione = s
            s.start()
        }
    }

    // ---------- resta collegato con Face ID (Sblocco.swift) ----------
    private func preparaBlocco() {
        blocco.isHidden = true
        blocco.translatesAutoresizingMaskIntoConstraints = false
        blocco.sblocca = { [weak self] in self?.sbloccaDaTasto() }
        blocco.esci = { [weak self] in self?.esciDalBlocco() }
        view.addSubview(blocco)
        NSLayoutConstraint.activate([
            blocco.topAnchor.constraint(equalTo: view.topAnchor), blocco.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            blocco.leadingAnchor.constraint(equalTo: view.leadingAnchor), blocco.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
    }

    // fondo del blocco: il colore della colonna, se è scuro (il testo è bianco); altrimenti il blu notte di serie
    private var coloreBlocco: UIColor {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        guard let c = barra.backgroundColor, c.getRed(&r, green: &g, blue: &b, alpha: &a) else { return notte }
        let lin = { (x: CGFloat) -> CGFloat in x <= 0.03928 ? x / 12.92 : pow((x + 0.055) / 1.055, 2.4) }
        let l = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
        return l <= 0.18 ? c : notte // bianco su questo fondo almeno 4,5:1
    }

    private func mostraBlocco(occupato: Bool, messaggio: String? = nil) {
        let chi = base.flatMap { prefs.string(forKey: "nome:" + $0) } ?? ""
        blocco.mostra(come: Sblocco.nome() ?? "il codice", nome: chi, colore: coloreBlocco, occupato: occupato, messaggio: messaggio)
        blocco.isHidden = false
        view.bringSubviewToFront(blocco)
    }

    // app in secondo piano: la pagina si copre subito (anche nell'elenco delle app aperte) se si resta collegati
    private func fuori() {
        fuoriDa = Date()
        if haChiave && !sbloccoInCorso { mostraBlocco(occupato: false) }
    }

    private func dentro() {
        leggiNotifiche()
        let lontano = fuoriDa.map { Date().timeIntervalSince($0) >= WebViewController.SBLOCCO_DOPO } ?? false
        fuoriDa = nil
        guard haChiave, !sbloccoInCorso else { return }
        if suAccesso && !altroAccount { mostraBlocco(occupato: false); return } // dopo Esci: Face ID a portata di tasto, senza chiederlo da solo
        if lontano || web.url == nil { sblocca { [weak self] in self?.dopoSblocco() } } else { blocco.isHidden = true }
    }

    /// pagina già aperta: riprende da dove era (Genio toglie il suo blocco per inattività); app appena aperta: si carica
    private func dopoSblocco() {
        altroAccount = false
        if web.url == nil || suAccesso || linkAvviso != nil { apriSito(); return } // dopo Esci si entra nel pannello; tocco su una notifica: si apre la sua pagina
        web.evaluateJavaScript("window.dispatchEvent(new Event('genio-sbloccato'))")
    }

    private var suAccesso: Bool { web?.url?.path == "/login" }


    private func sbloccaDaTasto() { sblocca { [weak self] in self?.dopoSblocco() } }

    /// Face ID → chiave → sessione nuova nella vista web. fatto parte solo se tutto va bene;
    /// chiave non più valida (30 giorni, Esci, admin): si dimentica e si va all'accesso
    private func sblocca(_ fatto: @escaping () -> Void) {
        guard let b = base, !sbloccoInCorso else { return }
        sbloccoInCorso = true
        mostraBlocco(occupato: true)
        Sblocco.leggi(b) { [weak self] esito in
            guard let self = self else { return }
            switch esito {
            case .annullato:
                self.sbloccoInCorso = false
                self.mostraBlocco(occupato: false)
            case .nulla:
                self.sbloccoInCorso = false
                self.chiaveNulla()
            case .chiave(let k):
                Sblocco.invia(b, ["azione": "sblocca", "chiave": k], ua: self.uaApp, cookie: nil) { [weak self] st, _, resp in
                    guard let self = self else { return }
                    if st == 200, let r = resp {
                        Sblocco.metti(r, base: b) { [weak self] in
                            guard let self = self else { return }
                            self.sbloccoInCorso = false
                            self.blocco.isHidden = true
                            fatto()
                        }
                    } else if st == 401 {
                        self.sbloccoInCorso = false
                        self.chiaveNulla()
                    } else {
                        self.sbloccoInCorso = false
                        self.mostraBlocco(occupato: false, messaggio: "Genio non risponde. Controlla la connessione e riprova.")
                    }
                }
            }
        }
    }

    private func chiaveNulla() {
        if let b = base { Sblocco.dimentica(b) }
        aggiornaPonte()
        blocco.isHidden = true
        apriSito("/login")
    }

    /// "Usa un altro account" dal blocco: si va all'accesso a mano. La chiave di chi c'era resta (riaprendo l'app torna Face ID)
    /// finché un'altra persona non entra davvero: solo allora si dimentica (offriRestaCollegato)
    private func esciDalBlocco() {
        altroAccount = true
        blocco.isHidden = true
        if !suAccesso { apriSito("/login") }
    }

    // Dopo l'accesso. La domanda "Entra con Face ID" si fa UNA volta sola per persona su questo dispositivo (Scelta):
    // chi ha detto sì ritrova Face ID da solo dopo ogni accesso completo (30 giorni, Esci, sessione chiusa dall'admin),
    // chi ha detto Non ora non la rivede più; si cambia idea dall'interruttore Face ID nel menu di Genio.
    // Solo se il telefono ha un codice e Genio lo permette (non nel browser, non in "Accedi come", non se il super amministratore l'ha spento).
    private func offriRestaCollegato(_ url: URL?) {
        guard let b = base, let u = url, Indirizzo.stesso(u, b) else { return }
        if u.path == "/login" { // nuovo accesso: si ricontrolla (la domanda no, se già fatta)
            chiesto = false
            // dopo Esci il dispositivo si ricorda della persona: sopra l'accesso il blocco con "Entra con Face ID"
            if haChiave && !altroAccount && !sbloccoInCorso && presentedViewController == nil { mostraBlocco(occupato: false) }
            return
        }
        guard !chiesto, !attivaInCorso, !sbloccoInCorso, presentedViewController == nil, let come = Sblocco.nome() else { return }
        chiesto = true
        chiedi(b) { [weak self] c, j in
            guard let self = self, let c = c, self.base == b else { return }
            let chi = (j["chi"] as? String) ?? ""
            let nome = (j["nome"] as? String) ?? ""
            if self.haChiave {
                // chiave di questo dispositivo: se è entrata a mano un'altra persona, quella di prima si dimentica
                switch Scelta.chiaveDopoAccesso(mia: self.prefs.string(forKey: "chi:" + b), chi: chi, altroAccount: self.altroAccount) {
                case .tieni: self.altroAccount = false; return
                case .adotta: self.prefs.set(chi, forKey: "chi:" + b); return
                case .nonSo: return
                case .dimentica:
                    Sblocco.dimentica(b, avvisa: true, ua: self.uaApp)
                    self.altroAccount = false
                    self.aggiornaPonte()
                }
            }
            guard (j["ammessa"] as? Bool) == true else { return }
            switch Scelta.leggi(b, chi: chi) {
            case .no: return
            case .si: self.creaChiave(b, cookie: c, come: come, nome: nome, chi: chi, conferma: false) { _ in }
            case .nessuna:
                guard self.presentedViewController == nil else { self.chiesto = false; return }
                let giorni = (j["giorni"] as? Int) ?? 30
                let o = OffertaViewController(come: come, giorni: giorni, colore: self.coloreBlocco, mfa: (j["mfa"] as? Bool) == true)
                o.modalPresentationStyle = .pageSheet
                o.nonOra = { Scelta.ricorda(b, chi: chi, si: false) }
                o.usa = { [weak self] in self?.creaChiave(b, cookie: c, come: come, nome: nome, chi: chi, conferma: true) { _ in } }
                Scelta.ricorda(b, chi: chi, si: false) // chiesto: anche se l'app si chiude col foglio aperto non si richiede
                self.present(o, animated: true)
            }
        }
    }

    /// cookie della vista web e risposta di GET /api/auth/app (ammessa, chi, nome, giorni, mfa)
    private func chiedi(_ b: String, fatto: @escaping (String?, [String: Any]) -> Void) {
        Sblocco.cookie(b) { [weak self] c in
            guard let self = self, let c = c else { fatto(nil, [:]); return }
            Sblocco.invia(b, nil, ua: self.uaApp, cookie: c) { st, j, _ in fatto(st == 200 ? c : nil, st == 200 ? j : [:]) }
        }
    }

    /// chiave nuova per questo dispositivo. conferma: prima Face ID (dal foglio o dall'interruttore: così iOS chiede
    /// anche il permesso di usare Face ID e si vede subito che funziona); senza conferma dopo un accesso completo
    private func creaChiave(_ b: String, cookie: String, come: String, nome: String, chi: String, conferma: Bool, fatto: @escaping (String) -> Void) {
        let vai = { [weak self] in
            guard let self = self else { return }
            Sblocco.invia(b, ["azione": "crea", "dispositivo": UIDevice.current.model, "sblocco": come], ua: self.uaApp, cookie: cookie) { [weak self] st, j, _ in
                guard let self = self else { return }
                guard st == 200, let k = j["chiave"] as? String, Sblocco.salva(k, base: b) else {
                    if conferma {
                        let a = UIAlertController(title: "Non è stato possibile", message: "Genio resta come nel browser: riprova dall'interruttore Face ID nel menu.", preferredStyle: .alert)
                        a.addAction(UIAlertAction(title: "OK", style: .default))
                        self.presentaOppure(a) {}
                    }
                    fatto("errore")
                    return
                }
                Scelta.ricorda(b, chi: chi, si: true)
                self.prefs.set(String(nome.prefix(30)), forKey: "nome:" + b) // per "Ciao <nome>" nel blocco
                self.prefs.set(chi, forKey: "chi:" + b)
                self.aggiornaPonte()
                fatto("ok")
            }
        }
        guard conferma else { vai(); return }
        Sblocco.conferma(come) { ok in if ok { vai() } else { fatto("annullato") } }
    }

    /// interruttore Face ID nel menu di Genio: acceso = chiave nuova dopo Face ID; spento = chiave tolta subito
    private func attiva(_ b: String) {
        guard !attivaInCorso, !haChiave, let come = Sblocco.nome() else { aggiornaPonte(esito: haChiave ? "ok" : "errore"); return }
        attivaInCorso = true
        chiedi(b) { [weak self] c, j in
            guard let self = self else { return }
            guard let c = c, (j["ammessa"] as? Bool) == true, self.base == b else { self.attivaInCorso = false; self.aggiornaPonte(esito: "errore"); return }
            self.creaChiave(b, cookie: c, come: come, nome: (j["nome"] as? String) ?? "", chi: (j["chi"] as? String) ?? "", conferma: true) { [weak self] esito in
                self?.attivaInCorso = false
                self?.aggiornaPonte(esito: esito)
            }
        }
    }

    private func disattiva(_ b: String) {
        let chi = prefs.string(forKey: "chi:" + b)
        Sblocco.dimentica(b, avvisa: true, ua: uaApp)
        aggiornaPonte(esito: "ok")
        if let chi = chi { Scelta.ricorda(b, chi: chi, si: false); return }
        chiedi(b) { _, j in if let chi = j["chi"] as? String { Scelta.ricorda(b, chi: chi, si: false) } }
    }

    // window.GenioApp per le pagine: sblocco() dice come si sblocca ('' senza chiave), metodo() come si sbloccherebbe questo
    // telefono ('' senza codice); sblocca(), esci(), altro(), attiva() e disattiva() chiamano l'app. L'evento 'genio-app' porta in
    // detail.esito come è andato attiva/disattiva ('ok', 'annullato', 'errore').
    private func aggiornaPonte(esito: String = "") {
        guard let web = web else { return }
        let come = haChiave ? (Sblocco.nome() ?? "") : ""
        let metodo = Sblocco.nome() ?? ""
        let m = { (n: String) in "\(n):function(){webkit.messageHandlers.genio.postMessage('\(n)')}" }
        let n = Self.jsTesto(statoNotifiche)
        let js = "(function(){var c=\(Self.jsTesto(come)),t=\(Self.jsTesto(metodo)),n=\(n);window.GenioApp=Object.freeze({sblocco:function(){return c},metodo:function(){return t},notifiche:function(){return n},\(m("sblocca")),\(m("esci")),\(m("attiva")),\(m("disattiva")),\(m("altro")),\(m("notificheAccendi")),\(m("notificheSpegni")),\(m("impostazioniTelefono")),avvisi:function(j){webkit.messageHandlers.genio.postMessage('avvisi:'+String(j))}});})();"
        let uc = web.configuration.userContentController
        uc.removeAllUserScripts()
        uc.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web.evaluateJavaScript(js + "window.dispatchEvent(new CustomEvent('genio-app',{detail:{esito:\(Self.jsTesto(esito))}}))")
    }

    static func jsTesto(_ t: String) -> String {
        let d = (try? JSONSerialization.data(withJSONObject: [t])) ?? Data("[\"\"]".utf8)
        let a = String(data: d, encoding: .utf8) ?? "[\"\"]"
        return String(a.dropFirst().dropLast())
    }

    func userContentController(_ uc: WKUserContentController, didReceive m: WKScriptMessage) {
        guard m.frameInfo.isMainFrame, let b = base else { return }
        let o = m.frameInfo.securityOrigin
        let origine = "\(o.protocol)://\(o.host)" + (o.port > 0 ? ":\(o.port)" : "")
        guard origine == b else { return } // solo il Genio collegato
        switch m.body as? String {
        case "sblocca": if haChiave { sbloccaDaTasto() }
        case "esci": // Esci di Genio: il dispositivo si ricorda della persona; sulla pagina di accesso torna il blocco con Face ID
            altroAccount = false
        case "altro": altroAccount = true // "Non sei tu?" dal blocco della pagina: accesso a mano, la chiave resta finché non entra un altro
        case "attiva": attiva(b)
        case "disattiva": disattiva(b)
        case "notificheAccendi":
            Avvisi.accendi { [weak self] st in self?.statoNotifiche = st; self?.aggiornaPonte() }
        case "notificheSpegni":
            Avvisi.spegni()
            statoNotifiche = "off"
            aggiornaPonte()
        case "impostazioniTelefono": // notifiche bloccate: si aprono le impostazioni di Genio in iOS
            let dove = UIApplication.openNotificationSettingsURLString
            if let u = URL(string: dove) { UIApplication.shared.open(u) }
        case let t? where t.hasPrefix("avvisi:"):
            Avvisi.programma(String(t.dropFirst(7)), base: b)
        default: break
        }
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { view.window ?? ASPresentationAnchor() }

    static func casuale() -> String {
        var b = [UInt8](repeating: 0, count: 32)
        _ = SecRandomCopyBytes(kSecRandomDefault, b.count, &b)
        return base64url(Data(b))
    }

    static func impronta(_ v: String) -> String { base64url(Data(SHA256.hash(data: Data(v.utf8)))) }

    static func base64url(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}

// il gestore dei messaggi tiene un riferimento forte: così la vista dell'app non resta in memoria per sempre
final class Debole: NSObject, WKScriptMessageHandler {
    weak var dentro: WKScriptMessageHandler?
    init(_ d: WKScriptMessageHandler) { dentro = d }
    func userContentController(_ uc: WKUserContentController, didReceive m: WKScriptMessage) { dentro?.userContentController(uc, didReceive: m) }
}
