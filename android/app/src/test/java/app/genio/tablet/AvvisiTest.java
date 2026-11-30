package app.genio.tablet;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

// Avvisi dei turni: il tocco apre solo un percorso del Genio collegato, mai un altro sito; testi corti.
public class AvvisiTest {
    @Test public void percorsoSoloDiGenio() {
        assertEquals("/?view=turni", Avvisi.percorso("/?view=turni"));
        assertEquals("/", Avvisi.percorso("https://altro.it"));
        assertEquals("/", Avvisi.percorso("//altro.it"));
        assertEquals("/", Avvisi.percorso("/\\altro.it"));
        assertEquals("/", Avvisi.percorso("javascript:alert(1)"));
        assertEquals("/", Avvisi.percorso(null));
    }

    @Test public void testiCorti() {
        assertEquals("abc", Avvisi.corto("abcdef", 3));
        assertEquals("ab", Avvisi.corto("ab", 3));
        assertEquals("", Avvisi.corto(null, 3));
    }
}
