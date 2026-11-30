package app.genio.tablet;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONObject;

// Sveglia di un avviso (Avvisi.java): mostra la notifica, se su questo telefono sono ancora accese.
// Non esportato: la chiama solo AlarmManager con l'intento creato dall'app. Testi e link vengono dall'elenco salvato,
// non dall'intento. Il tocco apre Genio sulla sezione (MainActivity, azione APRI).
public final class AvvisoRicevitore extends BroadcastReceiver {
    static final String APRI = "app.genio.tablet.APRI_AVVISO";

    @Override
    public void onReceive(Context c, Intent i) {
        if (i == null || !Avvisi.AZIONE.equals(i.getAction())) return;
        if (!Avvisi.acceso(c) || !Avvisi.permesso(c)) return;
        int n = i.getIntExtra(Avvisi.EXTRA_N, -1);
        JSONObject a = n >= 0 ? Avvisi.avviso(c, n) : null;
        if (a == null) return;
        Avvisi.canali(c);
        boolean suono = a.optBoolean("suono", false);
        Intent apri = new Intent(c, MainActivity.class).setAction(APRI)
                .putExtra(Avvisi.EXTRA_LINK, Avvisi.percorso(a.optString("link", "/")))
                .putExtra("base", a.optString("base", ""))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tocco = PendingIntent.getActivity(c, 2000 + n, apri, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        String testo = a.optString("testo", "");
        Notification no = new Notification.Builder(c, suono ? Avvisi.CANALE : Avvisi.CANALE_MUTO)
                .setSmallIcon(R.drawable.ic_avviso)
                .setContentTitle(a.optString("titolo", "Genio"))
                .setContentText(testo)
                .setStyle(new Notification.BigTextStyle().bigText(testo))
                .setContentIntent(tocco)
                .setAutoCancel(true)
                .setCategory(Notification.CATEGORY_REMINDER)
                .setShowWhen(true)
                .build();
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null) nm.notify(3000 + n, no);
    }
}
