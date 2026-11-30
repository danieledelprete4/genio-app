import Foundation

// La scelta di Face ID di ogni persona su questo dispositivo, come nelle altre app: la domanda "Entra con Face ID"
// si fa una volta sola (al primo accesso di quella persona qui), poi decide l'interruttore Face ID nel menu di Genio.
// chi = impronta della persona data da Genio (GET /api/auth/app), mai l'email: sul telefono resta solo "si" o "no".
// Si tiene anche dopo Esci, dopo i 30 giorni e quando l'admin chiude la sessione: chi ha detto sì ritrova Face ID dopo
// l'accesso completo, chi ha detto Non ora non viene più disturbato.
enum Scelta {
    enum Valore: Equatable { case si, no, nessuna }

    static var prefs = UserDefaults.standard
    private static func k(_ base: String, _ chi: String) -> String { "faceid:" + base + "|" + chi }

    static func leggi(_ base: String, chi: String) -> Valore {
        switch prefs.string(forKey: k(base, chi)) {
        case "si": return .si
        case "no": return .no
        default:
            // app 1.1.0: "Non ora" valeva per tutto il dispositivo; chi l'aveva detto non rivede la domanda
            if prefs.bool(forKey: "noChiave") { ricorda(base, chi: chi, si: false); prefs.removeObject(forKey: "noChiave"); return .no }
            return .nessuna
        }
    }

    static func ricorda(_ base: String, chi: String, si: Bool) { prefs.set(si ? "si" : "no", forKey: k(base, chi)) }

    /// un altro Genio collegato all'app: le scelte di quello di prima non servono più
    static func dimenticaTutte(_ base: String) {
        for key in prefs.dictionaryRepresentation().keys where key.hasPrefix("faceid:" + base + "|") { prefs.removeObject(forKey: key) }
    }

    enum Chiave: Equatable { case tieni, adotta, dimentica, nonSo }

    /// Entrati con la chiave del dispositivo già presente: di chi è? mia = persona della chiave, chi = persona entrata.
    /// Stessa persona: si tiene. Chiave della 1.1.0 (senza persona) e nessun "altro account": è sua, si ricorda.
    /// Un'altra persona entrata a mano (o persona ignota dopo "Usa un altro account"): quella di prima si dimentica.
    /// chi vuoto ("Accedi come", scelta spenta dall'admin): non si sa, la chiave non si tocca.
    static func chiaveDopoAccesso(mia: String?, chi: String, altroAccount: Bool) -> Chiave {
        if chi.isEmpty { return .nonSo }
        if let m = mia { return m == chi ? .tieni : .dimentica }
        return altroAccount ? .dimentica : .adotta
    }
}
