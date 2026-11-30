import UIKit
import UserNotifications

// App Genio per iPhone e iPad: il sito Genio dell'azienda a tutto schermo (WebViewController).
// Nessun dato di Genio resta nell'app oltre ai cookie della sessione e all'indirizzo, come in un browser,
// e agli avvisi dei turni programmati sul telefono (Avvisi.swift), se la persona li ha accesi.
@main
final class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        let w = UIWindow(frame: UIScreen.main.bounds)
        w.rootViewController = WebViewController()
        w.backgroundColor = .white
        w.makeKeyAndVisible()
        window = w
        // sull'iPad del negozio lo schermo resta acceso, come sui tablet Android; sull'iPhone si spegne come sempre
        if UIDevice.current.userInterfaceIdiom == .pad { application.isIdleTimerDisabled = true }
        return true
    }

    // avviso con Genio aperto: si vede lo stesso in alto, con il suono solo se ce l'ha
    func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification, withCompletionHandler fatto: @escaping (UNNotificationPresentationOptions) -> Void) {
        fatto(n.request.content.sound == nil ? [.banner, .list] : [.banner, .list, .sound])
    }

    // tocco sull'avviso: Genio si apre sulla sezione (Turni o Calendario)
    func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler fatto: @escaping () -> Void) {
        let info = r.notification.request.content.userInfo
        if let link = info["link"] as? String, let base = info["base"] as? String {
            (window?.rootViewController as? WebViewController)?.apriAvviso(link: link, base: base)
        }
        fatto()
    }
}
