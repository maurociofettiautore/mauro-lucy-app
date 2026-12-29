const CACHE_NAME = "mauro-lucy-v32";

const FILES = [
    "./",
    "./index.html",
    "./style.css?v=54",
    "./app.js?v=25",
    "./info.html",
    "./icons/icon-192.png",
    "./icons/icon-512.png",
    "./app.js",
    "./manifest.json",
    "./lucy.html",
    "./covers/lucy-8/08-anima-oscura.webp",
    "./covers/lucy-8/09-ti-rendero-il-mio-giocattolino.webp",
    "./covers/lucy-8/10-l-ultimo-capodanno.webp",
    "./covers/lucy-10/01-il-lunapark-di-crystal-lake.webp",
    "./covers/lucy-10/02-il-sorriso-dell-ultima-studentessa.webp",
    "./covers/lucy-10/03-la-ballerina-sulla-spiaggia.webp",
    "./covers/lucy-10/04-lui-e-mio.webp",
    "./covers/lucy-10/05-adesso-prova-a-scappare.webp",
    "./covers/lucy-10/06-se-mi-fai-arrabbiare-ti-graffio.webp",
    "./covers/lucy-10/07-urla-tanto-non-ti-sente-nessuno.webp",
    "./covers/lucy-10/08-perche-lo-fai.webp",
    "./covers/lucy-10/09-chernobyl.webp",
    "./covers/lucy-10/10-nel-braccio-della-morte.webp",
    "./revolution.html",
    "./covers/revolution/la-detenuta-0724.webp",
    "./covers/revolution/l-amicizia-oltre-i-confini.webp",
    "./covers/revolution/voglio-fare-un-gioco-con-te.webp",
    "./covers/revolution/il-caso-dei-piatti-umani.webp",
    "./covers/revolution/trappola-mortale.webp",
    "./covers/revolution/ti-amo-da-morire.webp",
    "./covers/revolution/la-stanza-rossa.webp",
    "./covers/revolution/la-speziale-dei-morti.webp",
    "./covers/revolution/il-ragazzo-della-maskera-kitsune.webp",
    "./covers/revolution/la-ragazza-della-maschera-kitsune.webp",
    "./covers/revolution/la-dominatrice-di-uomini.webp",
    "./covers/revolution/sienna-cole-la-diva-scolastica.webp",
    "./covers/revolution/la-domatrice-del-drago-del-fuoco.webp",
    "./covers/revolution/la-seduzione-peccaminosa-di-belzebu.webp",
    "./covers/revolution/la-domatrice-del-drago-delle-sabbie.webp",
    "./covers/revolution/la-principessa-gotica.webp",
    "./covers/revolution/la-regina-dai-ventagli-taglienti.webp",
    "./covers/revolution/la-regina-danzante.webp",
    "./covers/revolution/vieni-la-mamma-ti-aiutera.webp",
    "./covers/revolution/la-regina-della-scuola.webp",
    "./covers/revolution/la-guardiana-di-yomi.webp",
    "./covers/revolution/l-ultima-domatrice-di-draghi.webp",
    "./covers/revolution/bagno-di-sangue.webp",
    "./covers/revolution/la-regina-dei-corvi.webp",
    "./covers/revolution/la-cattura-dell-angelo-delle-rose.webp",
    "./covers/revolution/legame-di-sangue.webp",
    "./covers/revolution/la-dottoressa-della-resurrezione.webp",
    "./abyss.html",
    "./covers/abyss/shiro-oni.webp",
    "./covers/abyss/kitsunebi.webp",
    "./covers/abyss/kamen.webp",
    "./covers/abyss/kijo.webp",
    "./covers/abyss/aka-oni.webp",
    "./covers/abyss/shuten-doji.webp",
    "./covers/abyss/paziente-zero.webp",
    "./covers/abyss/mater-mali.webp",
    "./covers/abyss/fabbrica-del-dolore.webp",
    "./covers/abyss/jikininki.webp",
    "./covers/abyss/santuario-dei-vivi.webp",
    "./covers/abyss/il-confessore.webp",
    "./covers/abyss/somnia.webp",
    "./covers/abyss/poveglia.webp",
    "./covers/abyss/wendigo.webp",
    "./covers/abyss/carnivora.webp",
    "./covers/abyss/exorcism.webp",
    "./covers/abyss/maneki.webp",
    "./covers/abyss/anatomia-di-un-ossessione.webp",
    "./covers/abyss/dia-de-los-muertos.webp",
    "./covers/abyss/l-ultimo-appello.webp",
    "./fascicolo.html",
    "./covers/fascicolo/al-capone.webp",
    "./covers/fascicolo/lizzie-borden.webp",
    "./covers/fascicolo/cecil-hotel.webp",
    "./covers/fascicolo/jeffrey-dahmer.webp",
    "./covers/fascicolo/ed-gein.webp",
    "./covers/fascicolo/hello-kitty.webp",
    "./eris.html",
    "./covers/eris/inizio-della-fine.webp",
    "./manga.html",
    "./covers/manga/ombra-che-nessuno-vede-vol-01.webp",
    "./covers/manga/the-keys-of-5th-street-vol-01.webp",
    "./covers/manga/incontro-di-mauro-e-lucy-vol-01.webp",
    "./covers/manga/jikininki-vol-01.webp",
    "./covers/manga/reginetta-vol-01.webp",
    "./covers/manga/monique-vol-01.webp",
    "./covers/revolution/nessuno-mi-ha-protetta.webp",
    "./covers/abyss/kagegami.webp"
];

self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(async cache => {
                await cache.addAll(FILES.slice(0,4));
                // Optional artwork must never block installation.
                await Promise.allSettled(FILES.slice(4).map(file=>cache.add(file)));
            })
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(
                keys
                    .filter(key =>
                        key.startsWith("mauro-lucy-") &&
                        key !== CACHE_NAME
                    )
                    .map(key => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", event => {

    const request = event.request;
    const url = new URL(request.url);

    if (request.method !== "GET") return;

    if (url.origin !== self.location.origin) return;

    if (!url.href.startsWith(self.registration.scope)) return;

    // Cache only explicitly public static assets; never cache private responses.
    if (request.headers.has("Authorization") || !FILES.some(file => new URL(file, self.registration.scope).href === url.href)) return;

    event.respondWith(
        (async () => {

            const cache = await caches.open(CACHE_NAME);

            try {

                const response = await fetch(request, {
                    cache: "no-cache"
                });

                if (response.ok && !/private|no-store|no-cache/i.test(response.headers.get("Cache-Control") || "")) {
                    try {
                        await cache.put(
                            request,
                            response.clone()
                        );
                    } catch (error) {
                        console.warn("Cache:", error);
                    }
                }

                return response;

            } catch (error) {

                const cached = await cache.match(request);

                if (cached) return cached;

                if (request.mode === "navigate") {
                    const home = await cache.match("./index.html");
                    if (home) return home;
                }

                return new Response(
                    "Connessione Internet non disponibile.",
                    {
                        status: 503,
                        headers: {
                            "Content-Type": "text/plain; charset=utf-8"
                        }
                    }
                );

            }

        })()
    );

});

