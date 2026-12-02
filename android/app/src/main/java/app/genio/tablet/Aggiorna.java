package app.genio.tablet;

// Aggiornamento dell'app all'apertura (variante C scelta da Daniele il 2/12/2026), come l'app per computer:
// l'app legge versioni.json dall'ultima Release di GitHub; se c'è un APK con codice più alto lo scarica,
// controlla l'impronta SHA-256 scritta in versioni.json e apre l'installazione di Android (che chiede un tocco su Installa).
// Qui solo le regole, senza Android, così si provano con JUnit; il lavoro lo fa MainActivity.
final class Aggiorna {
    static final String RILASCI = "https://github.com/danieledelprete4/genio-app/releases/latest/download/";
    static final String MANIFESTO = "versioni.json";
    static final String APK = "Genio-Android.apk";
    static final String TIPO_APK = "application/vnd.android.package-archive";
    static final long MAX_BYTE = 200L * 1024 * 1024; // l'APK vero sta sotto i 20 MB
    static final long OGNI = 6L * 60 * 60 * 1000; // tablet sempre accesi: si ricontrolla tornando nell'app, al massimo ogni 6 ore

    private Aggiorna() {}

    static boolean impronta(String h) { return h != null && h.matches("[a-f0-9]{64}"); }

    // codice nuovo più alto di quello installato e impronta valida; numeri assurdi non fanno aggiornare
    static boolean daAggiornare(int nuovo, int attuale, String sha) {
        return nuovo > attuale && nuovo < 1_000_000 && impronta(sha);
    }

    static boolean daControllare(long ultimo, long ora) { return ora < ultimo || ora - ultimo >= OGNI; }

    // nome della versione mostrato nella pagina: solo numeri e punti
    static String nome(String n) { return n != null && n.matches("\\d{1,4}\\.\\d{1,4}\\.\\d{1,4}") ? n : ""; }

    static String esadecimale(byte[] b) {
        StringBuilder s = new StringBuilder(b.length * 2);
        for (byte x : b) s.append(String.format("%02x", x & 0xff));
        return s.toString();
    }
}
