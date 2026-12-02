package app.genio.tablet;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

// Regole dell'aggiornamento all'apertura: si aggiorna solo a un APK più nuovo con la sua impronta.
public class AggiornaTest {
    private static final String H = "ab".repeat(32);

    @Test public void soloUnCodicePiuAlto() {
        assertTrue(Aggiorna.daAggiornare(5, 4, H));
        assertFalse(Aggiorna.daAggiornare(4, 4, H));
        assertFalse(Aggiorna.daAggiornare(3, 4, H));
        assertFalse(Aggiorna.daAggiornare(2_000_000, 4, H));
    }

    @Test public void senzaImprontaNonSiAggiorna() {
        assertFalse(Aggiorna.daAggiornare(5, 4, null));
        assertFalse(Aggiorna.daAggiornare(5, 4, "corta"));
        assertFalse(Aggiorna.daAggiornare(5, 4, H.toUpperCase()));
    }

    @Test public void siRicontrollaOgniSeiOre() {
        long ora = 100L * 24 * 3600 * 1000;
        assertFalse(Aggiorna.daControllare(ora - 60_000, ora));
        assertTrue(Aggiorna.daControllare(ora - Aggiorna.OGNI, ora));
        assertTrue(Aggiorna.daControllare(0, ora));
        assertTrue(Aggiorna.daControllare(ora + 60_000, ora)); // orologio tornato indietro
    }

    @Test public void nomeDellaVersioneSoloNumeri() {
        assertEquals("1.2.0", Aggiorna.nome("1.2.0"));
        assertEquals("", Aggiorna.nome("1.2.0<script>"));
        assertEquals("", Aggiorna.nome(null));
    }

    @Test public void improntaInEsadecimale() {
        assertEquals("00ff10", Aggiorna.esadecimale(new byte[]{0, (byte) 0xff, 0x10}));
    }

    @Test public void indirizzoDelleRelease() {
        assertTrue(Aggiorna.RILASCI.matches("https://github\\.com/[^/]+/genio-app/releases/latest/download/"));
    }
}
