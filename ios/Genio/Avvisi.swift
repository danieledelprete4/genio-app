import Foundation
import UserNotifications

// Notifiche dei turni e del Calendario (app 1.3.0): non arrivano da un server. La pagina di Genio prepara gli avvisi
// dei prossimi giorni (GET /api/avvisi) e li passa qui con window.GenioApp.avvisi(json); l'app li programma sul telefono.
// Ogni volta l'elenco intero sostituisce quello di prima. L'interruttore "Notifiche di Genio" vale per questo telefono:
// spento, nessun avviso resta programmato. Con Esci la pagina manda un elenco vuoto.
enum Avvisi {
    static let prefisso = "genio.avviso."
    static let MAX = 40
    static let GIORNI: TimeInterval = 9 * 24 * 3600
    private static let chiave = "notifiche"
    private static var centro: UNUserNotificationCenter { .current() }

    /// interruttore di questo telefono (acceso solo dopo il sì di iOS)
    static var acceso: Bool {
        get { UserDefaults.standard.bool(forKey: chiave) }
        set { UserDefaults.standard.set(newValue, forKey: chiave) }
    }

    /// 'on', 'off' o 'negato' (bloccate per Genio nelle Impostazioni di iOS)
    static func stato(_ fatto: @escaping (String) -> Void) {
        centro.getNotificationSettings { s in
            let st: String
            switch s.authorizationStatus {
            case .denied: st = "negato"
            case .authorized, .provisional, .ephemeral: st = acceso ? "on" : "off"
            default: st = "off"
            }
            DispatchQueue.main.async { fatto(st) }
        }
    }

    /// accende: iOS chiede il permesso la prima volta; se è già stato negato si resta su 'negato'
    static func accendi(_ fatto: @escaping (String) -> Void) {
        centro.requestAuthorization(options: [.alert, .sound]) { si, _ in
            DispatchQueue.main.async {
                acceso = si
                stato(fatto)
            }
        }
    }

    static func spegni() {
        acceso = false
        togli()
    }

    private static func togli(_ poi: (() -> Void)? = nil) {
        centro.getPendingNotificationRequests { r in
            centro.removePendingNotificationRequests(withIdentifiers: r.map(\.identifier).filter { $0.hasPrefix(prefisso) })
            poi?()
        }
    }

    /// Avviso pronto da programmare, già controllato: istante futuro entro 9 giorni, testi corti, link solo un percorso di Genio
    struct Avviso: Equatable {
        let id: String, quando: Date, titolo: String, testo: String, link: String, suono: Bool
    }

    static func leggi(_ json: String, adesso: Date = Date()) -> [Avviso] {
        guard json.utf8.count <= 64_000, let d = json.data(using: .utf8), let arr = try? JSONSerialization.jsonObject(with: d) as? [[String: Any]] else { return [] }
        var out: [Avviso] = []
        for a in arr.prefix(MAX) {
            guard let id = a["id"] as? String, !id.isEmpty, let ms = a["quando"] as? Double,
                  let titolo = a["titolo"] as? String, let testo = a["testo"] as? String else { continue }
            let quando = Date(timeIntervalSince1970: ms / 1000)
            guard quando > adesso, quando.timeIntervalSince(adesso) < GIORNI else { continue }
            let link = (a["link"] as? String) ?? "/"
            out.append(Avviso(id: String(id.prefix(60)), quando: quando, titolo: String(titolo.prefix(80)), testo: String(testo.prefix(180)),
                              link: percorso(link), suono: (a["suono"] as? Bool) == true))
        }
        return out
    }

    /// solo un percorso di Genio ("/?view=turni"), mai un altro sito
    static func percorso(_ l: String) -> String {
        guard l.hasPrefix("/"), !l.hasPrefix("//"), !l.contains("\\"), l.count <= 80 else { return "/" }
        return l
    }

    /// sostituisce gli avvisi programmati; base: indirizzo del Genio collegato (il tocco apre solo quello)
    static func programma(_ json: String, base: String) {
        let lista = leggi(json)
        stato { st in
            togli {
                guard st == "on" else { return }
                for a in lista {
                    let c = UNMutableNotificationContent()
                    c.title = a.titolo
                    c.body = a.testo
                    c.threadIdentifier = "genio"
                    c.userInfo = ["link": a.link, "base": base]
                    if a.suono { c.sound = .default }
                    if #available(iOS 15.0, *) { c.interruptionLevel = a.suono ? .active : .passive }
                    let t = UNTimeIntervalNotificationTrigger(timeInterval: max(1, a.quando.timeIntervalSinceNow), repeats: false)
                    centro.add(UNNotificationRequest(identifier: prefisso + a.id, content: c, trigger: t))
                }
            }
        }
    }
}
