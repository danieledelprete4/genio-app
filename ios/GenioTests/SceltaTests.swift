import XCTest
@testable import Genio

// Face ID chiesto una volta sola per persona su questo dispositivo, poi decide l'interruttore nel menu
final class SceltaTests: XCTestCase {
    private var suite: UserDefaults!
    private let b = "https://genio.example.it"

    override func setUp() {
        suite = UserDefaults(suiteName: "SceltaTests")
        suite.removePersistentDomain(forName: "SceltaTests")
        Scelta.prefs = suite
    }
    override func tearDown() { suite.removePersistentDomain(forName: "SceltaTests"); Scelta.prefs = .standard }

    func testPrimaVoltaSiChiede() {
        XCTAssertEqual(Scelta.leggi(b, chi: "anna"), .nessuna)
    }

    func testNonOraValeSempre() {
        Scelta.ricorda(b, chi: "anna", si: false)
        XCTAssertEqual(Scelta.leggi(b, chi: "anna"), .no)
        XCTAssertEqual(Scelta.leggi(b, chi: "anna"), .no) // anche al secondo, terzo accesso
    }

    func testSiResta() {
        Scelta.ricorda(b, chi: "anna", si: true)
        XCTAssertEqual(Scelta.leggi(b, chi: "anna"), .si)
    }

    func testOgniPersonaLaSua() {
        Scelta.ricorda(b, chi: "anna", si: false)
        XCTAssertEqual(Scelta.leggi(b, chi: "luca"), .nessuna)
        XCTAssertEqual(Scelta.leggi("https://altro.example.it", chi: "anna"), .nessuna)
    }

    func testNonOraDellaVersionePrecedente() {
        suite.set(true, forKey: "noChiave")
        XCTAssertEqual(Scelta.leggi(b, chi: "anna"), .no)
        XCTAssertNil(suite.object(forKey: "noChiave"))
        XCTAssertEqual(Scelta.leggi(b, chi: "luca"), .nessuna) // vale per la prima persona, poi si chiede agli altri una volta
    }

    func testAltroGenioCancellaLeScelte() {
        Scelta.ricorda(b, chi: "anna", si: true)
        Scelta.ricorda("https://altro.example.it", chi: "anna", si: true)
        Scelta.dimenticaTutte(b)
        XCTAssertEqual(Scelta.leggi(b, chi: "anna"), .nessuna)
        XCTAssertEqual(Scelta.leggi("https://altro.example.it", chi: "anna"), .si)
    }
}
