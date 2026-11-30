package app.genio.tablet;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

// Notifiche dei turni e del Calendario (app 1.1.0): non arrivano da un server. La pagina di Genio prepara gli avvisi
// dei prossimi giorni (GET /api/avvisi) e li passa qui con window.GenioApp.avvisi(json); l'app li programma con
// AlarmManager e li mostra AvvisoRicevitore. Ogni volta l'elenco intero sostituisce quello di prima.
// L'interruttore "Notifiche di Genio" vale per questo telefono; sui tablet dei negozi la pagina manda un elenco vuoto.
// L'elenco resta in memoria solo per riprogrammarlo dopo il riavvio del telefono (Riavvio).
final class Avvisi {
    static final int MAX = 40;
    static final long GIORNI = 9L * 24 * 3600 * 1000;
    static final String CANALE = "avvisi", CANALE_MUTO = "avvisi_mattina";
    static final String AZIONE = "app.genio.tablet.AVVISO";
    static final String EXTRA_N = "n", EXTRA_LINK = "avviso";
    private static final String PREFS = "avvisi";

    private Avvisi() {}

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static boolean acceso(Context c) { return prefs(c).getBoolean("acceso", false); }
    static void segnaChiesto(Context c) { prefs(c).edit().putBoolean("chiesto", true).apply(); }

    static boolean permesso(Context c) {
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        return nm == null || nm.areNotificationsEnabled();
    }

    /** 'on', 'off' o 'negato' (bloccate per Genio nelle impostazioni del telefono, dopo averle chieste) */
    static String stato(Context c) {
        if (!permesso(c)) return prefs(c).getBoolean("chiesto", false) ? "negato" : "off";
        return acceso(c) ? "on" : "off";
    }

    static void accendi(Context c) {
        prefs(c).edit().putBoolean("acceso", true).apply();
        canali(c);
    }

    static void spegni(Context c) {
        prefs(c).edit().putBoolean("acceso", false).remove("lista").apply();
        togli(c);
    }

    static void canali(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel a = new NotificationChannel(CANALE, "Turni e visite", NotificationManager.IMPORTANCE_DEFAULT);
        a.setDescription("Fine del turno, rientro dalla pausa e prossima visita");
        NotificationChannel b = new NotificationChannel(CANALE_MUTO, "Programma del giorno", NotificationManager.IMPORTANCE_LOW);
        b.setDescription("Il turno di oggi e la giornata, senza suono");
        nm.createNotificationChannel(a);
        nm.createNotificationChannel(b);
    }

    /** solo un percorso di Genio ("/?view=turni"), mai un altro sito */
    static String percorso(String l) {
        if (l == null || !l.startsWith("/") || l.startsWith("//") || l.contains("\\") || l.length() > 80) return "/";
        return l;
    }

    static String corto(String t, int n) { return t == null ? "" : t.length() > n ? t.substring(0, n) : t; }

    private static PendingIntent sveglia(Context c, int n, boolean crea) {
        Intent i = new Intent(c, AvvisoRicevitore.class).setAction(AZIONE).putExtra(EXTRA_N, n);
        int f = PendingIntent.FLAG_IMMUTABLE | (crea ? PendingIntent.FLAG_UPDATE_CURRENT : PendingIntent.FLAG_NO_CREATE);
        return PendingIntent.getBroadcast(c, 1000 + n, i, f);
    }

    private static void togli(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        for (int n = 0; n < MAX; n++) {
            PendingIntent p = sveglia(c, n, false);
            if (p != null) { if (am != null) am.cancel(p); p.cancel(); }
        }
    }

    /** sostituisce gli avvisi programmati con quelli passati dalla pagina (base: indirizzo del Genio collegato) */
    static void programma(Context c, String json, String base) {
        togli(c);
        JSONArray buoni = new JSONArray();
        long ora = System.currentTimeMillis();
        try {
            if (json != null && json.length() <= 64_000) {
                JSONArray arr = new JSONArray(json);
                for (int k = 0; k < arr.length() && buoni.length() < MAX; k++) {
                    JSONObject a = arr.optJSONObject(k);
                    if (a == null) continue;
                    long quando = (long) a.optDouble("quando", 0);
                    String id = a.optString("id", ""), titolo = a.optString("titolo", ""), testo = a.optString("testo", "");
                    if (id.isEmpty() || titolo.isEmpty() || quando <= ora || quando - ora > GIORNI) continue;
                    buoni.put(new JSONObject().put("quando", quando).put("titolo", corto(titolo, 80)).put("testo", corto(testo, 180))
                            .put("link", percorso(a.optString("link", "/"))).put("suono", a.optBoolean("suono", false)));
                }
            }
        } catch (Exception e) { buoni = new JSONArray(); }
        if (!acceso(c) || !permesso(c) || base == null) { prefs(c).edit().remove("lista").apply(); return; }
        prefs(c).edit().putString("lista", buoni.toString()).putString("base", base).apply();
        sveglie(c, buoni);
    }

    /** dopo il riavvio del telefono o un aggiornamento dell'app: si riprogrammano quelli ancora futuri */
    static void riprogramma(Context c) {
        if (!acceso(c)) return;
        try { sveglie(c, new JSONArray(prefs(c).getString("lista", "[]"))); } catch (Exception ignored) {}
    }

    private static void sveglie(Context c, JSONArray lista) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        long ora = System.currentTimeMillis();
        for (int n = 0; n < lista.length() && n < MAX; n++) {
            JSONObject a = lista.optJSONObject(n);
            if (a == null || a.optLong("quando") <= ora) continue;
            // non esatta al minuto (niente permesso per le sveglie esatte): Android la consegna entro pochi minuti, anche col telefono a riposo
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, a.optLong("quando"), sveglia(c, n, true));
        }
    }

    /** avviso numero n dell'elenco salvato: null se non c'è più */
    static JSONObject avviso(Context c, int n) {
        try {
            JSONObject a = new JSONArray(prefs(c).getString("lista", "[]")).optJSONObject(n);
            if (a != null) a.put("base", prefs(c).getString("base", ""));
            return a;
        } catch (Exception e) { return null; }
    }
}
