app.js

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

        navigator.serviceWorker.register("./sw.js")
            .then(() => {
                console.log("Mauro & Lucy App: attiva");
            })
            .catch(error => {
                console.log("Service Worker:", error);
            });

    }

});
