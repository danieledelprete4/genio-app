package app.genio.tablet;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

// Dopo il riavvio del telefono (o un aggiornamento dell'app) Android dimentica le sveglie: si riprogrammano gli avvisi
// ancora futuri dall'elenco salvato. Riceve solo questi due eventi di sistema; ogni altra chiamata si ignora.
public final class Riavvio extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String a = i != null ? i.getAction() : null;
        if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) Avvisi.riprogramma(c);
    }
}
