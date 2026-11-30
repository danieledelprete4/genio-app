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

// Esci non fa dimenticare il dispositivo: la chiave si toglie solo se entra a mano un'altra persona
final class ChiaveDopoAccessoTests: XCTestCase {
    func testStessaPersonaTiene() {
        XCTAssertEqual(Scelta.chiaveDopoAccesso(mia: "anna", chi: "anna", altroAccount: false), .tieni)
        XCTAssertEqual(Scelta.chiaveDopoAccesso(mia: "anna", chi: "anna", altroAccount: true), .tieni) // altro account, ma è rientrata lei
    }
    func testAltraPersonaDimentica() {
        XCTAssertEqual(Scelta.chiaveDopoAccesso(mia: "anna", chi: "luca", altroAccount: true), .dimentica)
        XCTAssertEqual(Scelta.chiaveDopoAccesso(mia: nil, chi: "luca", altroAccount: true), .dimentica)
    }
    func testChiaveVecchiaSiAdotta() {
        XCTAssertEqual(Scelta.chiaveDopoAccesso(mia: nil, chi: "anna", altroAccount: false), .adotta)
    }
    func testAccediComeNonTocca() {
        XCTAssertEqual(Scelta.chiaveDopoAccesso(mia: "anna", chi: "", altroAccount: true), .nonSo)
    }
}
