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
            if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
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

const mlMainMenu=document.getElementById('main-nav');
if(mlMainMenu){
 const more=document.getElementById('more-nav');
 const small=matchMedia('(max-width:850px)');
 function toggle(open){
  mlMainMenu.classList.toggle('expanded',open);
  more.setAttribute('aria-expanded',String(open));
  more.textContent=open?'Chiudi menu':'Altro';
 }
 function resize(){mlMainMenu.classList.toggle('compact',small.matches);more.hidden=!small.matches;toggle(false)}
 function current(){
  for(const a of mlMainMenu.querySelectorAll('a')){
   if(a.hash===(location.hash||'#home'))a.setAttribute('aria-current','location');
   else a.removeAttribute('aria-current');
  }
 }
 more.onclick=()=>toggle(!mlMainMenu.classList.contains('expanded'));
 mlMainMenu.addEventListener('click',e=>{if(e.target.closest('a'))toggle(false)});
 document.addEventListener('click',e=>{if(!mlMainMenu.contains(e.target))toggle(false)});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&mlMainMenu.classList.contains('expanded')){toggle(false);more.focus()}});
 small.addEventListener('change',resize);window.addEventListener('hashchange',current);resize();current();
 const offline=document.getElementById('connection');
 const update=()=>{offline.hidden=navigator.onLine};
 window.addEventListener('offline',update);window.addEventListener('online',update);update();
 const guide=document.getElementById('install-guide'),install=document.getElementById('install-now');
 guide.hidden=matchMedia('(display-mode: standalone)').matches||!!navigator.standalone;
 window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();install.hidden=false;
  install.onclick=async()=>{install.hidden=true;await event.prompt()};
 });
 window.addEventListener('appinstalled',()=>{guide.hidden=true});
}
