document.addEventListener("DOMContentLoaded", () => {

    const links = document.querySelectorAll("nav a");

    links.forEach(link => {
        link.addEventListener("click", () => {
            links.forEach(item => {
                item.style.color = "#dddddd";
            });

            link.style.color = "#ff5555";
        });
    });

    const worlds = document.querySelectorAll(".world");

    worlds.forEach(world => {
        world.addEventListener("click", () => {
            world.animate([
                { transform: "scale(1)" },
                { transform: "scale(0.96)" },
                { transform: "scale(1)" }
            ], {
                duration: 250
            });
        });
    });

    if ("serviceWorker" in navigator) {

        navigator.serviceWorker.register("./sw.js", {
            updateViaCache: "none"
        }).then(registration => {

            console.log("App Mauro & Lucy: attiva");

            const checkUpdates = () => {
                registration.update().catch(console.warn);
            };

            checkUpdates();

            window.addEventListener("online", checkUpdates);

            document.addEventListener("visibilitychange", () => {
                if (document.visibilityState === "visible") {
                    checkUpdates();
                }
            });

            setInterval(checkUpdates, 60000);

        }).catch(error => {
            console.error("Service Worker:", error);
        });

    }

});
