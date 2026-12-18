# Mauro & Lucy – Official App

PWA statica su GitHub Pages; API di commercio su Cloudflare Workers, database D1.

## Biblioteca e pagamenti: ambiente di prova
- Il login della Home (Firebase Authentication) è condiviso con Biblioteca e Admin. L'API verifica l'identità presso Firebase/Google. Il ruolo admin richiede l'identità Google verificata e l'esatto valore del segreto/configurazione server `ADMIN_EMAIL`.
- Dopo il deploy Worker, aprire **Admin → Catalogo → Inizializza archivio biblioteca**. L'operazione aggiunge le tabelle `ml_library_texts` e `ml_plan_orders` senza modificare quelle esistenti. Non occorre caricare credenziali nel repository.
- Caricare file TXT (massimo 1,5 MB; prologo massimo 30.000 caratteri) nel pannello admin. Un "integrale" è privato e leggibile esclusivamente dall'amministratore. Un "prologo" è pubblico: caricarlo solo se si possiedono i diritti di distribuzione. Un "demo" è distinto dal manoscritto e può essere letto da chi ha completato una transazione sandbox.
- I cinque piani utilizzano un pagamento PayPal **Sandbox** una tantum, senza rinnovo automatico. I prezzi e le scadenze sono imposti dall'API. Nessun accesso di prova concede lettura dei manoscritti veri.
- Compatibilità durante il deploy: se l'API v2 non è ancora raggiungibile, Biblioteca e Admin tornano alle precedenti interfacce sandbox.
- I pagamenti reali rimangono disabilitati. Prima del live servono un checkout PayPal live separato con verifica delle notifiche/rimborsi/revoche, condizioni di vendita e diritti digitali verificati, test su account reali e protezione degli asset integrali. Il codice non attiva alcun addebito.
- Test automatici (Node 24): `node --test tests/library-v2.test.mjs`. I test simulano Firebase, PayPal e D1: non effettuano pagamenti o chiamate reali.
