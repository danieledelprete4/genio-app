import XCTest
@testable import Genio

// Aggiornamento all'apertura: si propone solo una versione più nuova, letta da versioni.json
final class AggiornaTests: XCTestCase {
    func testConfrontoNumeroPerNumero() {
        XCTAssertTrue(Aggiorna.piuNuova("1.4.0", di: "1.3.0"))
        XCTAssertTrue(Aggiorna.piuNuova("1.10.0", di: "1.9.9"))
        XCTAssertFalse(Aggiorna.piuNuova("1.3.0", di: "1.3.0"))
        XCTAssertFalse(Aggiorna.piuNuova("1.2.9", di: "1.3.0"))
    }

    func testVersioniStraneNonFannoAggiornare() {
        for v in ["", "1.4", "1.4.0-beta", "v1.4.0", "99999.0.0"] { XCTAssertFalse(Aggiorna.piuNuova(v, di: "1.0.0"), v) }
        XCTAssertFalse(Aggiorna.piuNuova(nil, di: "1.0.0"))
    }

    func testLetturaDiVersioniJson() {
        let j = #"{"computer":{"versione":"1.2.0"},"ios":{"versione":"1.4.0"}}"#.data(using: .utf8)!
        XCTAssertEqual(Aggiorna.nuova(j, attuale: "1.3.0"), "1.4.0")
        XCTAssertNil(Aggiorna.nuova(j, attuale: "1.4.0"))
        XCTAssertNil(Aggiorna.nuova("rotto".data(using: .utf8)!, attuale: "1.3.0"))
        XCTAssertNil(Aggiorna.nuova(#"{"ios":{}}"#.data(using: .utf8)!, attuale: "1.3.0"))
    }
}
