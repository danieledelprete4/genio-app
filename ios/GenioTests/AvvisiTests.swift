import XCTest
@testable import Genio

// Avvisi dei turni passati dalla pagina: si tengono solo quelli futuri entro 9 giorni, testi corti, link solo di Genio.
final class AvvisiTests: XCTestCase {
    let adesso = Date(timeIntervalSince1970: 1_800_000_000)
    func ms(_ s: TimeInterval) -> Double { (adesso.timeIntervalSince1970 + s) * 1000 }

    func testLeggeSoloAvvisiValidi() {
        let json = """
        [{"id":"turno:2026-11-30:0","quando":\(ms(3600)),"titolo":"Il tuo turno di oggi","testo":"Oggi 9:00–13:00","link":"/?view=turni","suono":false},
         {"id":"vecchio","quando":\(ms(-60)),"titolo":"x","testo":"y","link":"/"},
         {"id":"lontano","quando":\(ms(10 * 86400)),"titolo":"x","testo":"y","link":"/"},
         {"id":"","quando":\(ms(60)),"titolo":"x","testo":"y"},
         {"id":"fine","quando":\(ms(7200)),"titolo":"Fine del turno","testo":"Tra 10 minuti finisci","link":"https://altro.it","suono":true}]
        """
        let a = Avvisi.leggi(json, adesso: adesso)
        XCTAssertEqual(a.map(\.id), ["turno:2026-11-30:0", "fine"])
        XCTAssertEqual(a[0].link, "/?view=turni")
        XCTAssertEqual(a[1].link, "/") // un altro sito non si apre mai
        XCTAssertTrue(a[1].suono)
        XCTAssertFalse(a[0].suono)
    }

    func testJsonRottoOVuoto() {
        XCTAssertEqual(Avvisi.leggi("non json", adesso: adesso), [])
        XCTAssertEqual(Avvisi.leggi("[]", adesso: adesso), [])
        XCTAssertEqual(Avvisi.leggi("{\"a\":1}", adesso: adesso), [])
    }

    func testPercorso() {
        XCTAssertEqual(Avvisi.percorso("/?view=giro"), "/?view=giro")
        XCTAssertEqual(Avvisi.percorso("//altro.it"), "/")
        XCTAssertEqual(Avvisi.percorso("javascript:alert(1)"), "/")
        XCTAssertEqual(Avvisi.percorso("/\\\\altro.it"), "/")
    }

    func testAlMassimo40() {
        let lista = (0..<60).map { "{\"id\":\"a\($0)\",\"quando\":\(ms(Double($0 + 1) * 60)),\"titolo\":\"t\",\"testo\":\"x\"}" }.joined(separator: ",")
        XCTAssertEqual(Avvisi.leggi("[\(lista)]", adesso: adesso).count, 40)
    }
}
