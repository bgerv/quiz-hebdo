/* =====================================================================
   QUIZ HEBDO — rappels par notification
   À charger APRÈS le script principal de index.html :
     <script src="notifications.js"></script>   (juste avant </body>)
   Ajoute sur l'accueil un encadré « 🔔 Activer les rappels ».
   ===================================================================== */
(function(){
  const P = { state: "loading", key: null, sub: null, reg: null, synced: false };
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  function b64ToBytes(s){
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    s += "=".repeat((4 - s.length % 4) % 4);
    return Uint8Array.from(atob(s), c => c.charCodeAt(0));
  }

  // Rattache l'abonnement de ce téléphone au joueur connecté (utile après un changement de compte)
  function sync(){
    if(P.sub && S.token && !P.synced){
      P.synced = true;
      rpc("qz_push_subscribe", {p_token:S.token, p_sub:P.sub.toJSON()}).catch(() => { P.synced = false; });
    }
  }

  async function init(){
    try{
      if(!("serviceWorker" in navigator)){ P.state = "unsupported"; return; }
      P.reg = await navigator.serviceWorker.register("sw.js");
      if(!("PushManager" in window) || !("Notification" in window)){
        P.state = isIOS && !standalone ? "ios-install" : "unsupported"; return;
      }
      P.key = await rpc("qz_push_key").catch(() => null);
      if(!P.key){ P.state = "not-ready"; return; }
      P.sub = await P.reg.pushManager.getSubscription();
      P.state = Notification.permission === "denied" ? "denied" : (P.sub ? "on" : "off");
      sync();
    }catch(e){ P.state = "unsupported"; }
    finally{ inject(); }
  }

  function cardHtml(){
    switch(P.state){
      case "off": return `<section class="card" style="text-align:center">
          <p class="lead">🔔 Ne rate plus le quiz</p>
          <p class="muted small">Une notif à l'ouverture le dimanche, quand quelqu'un te défie en duel, un rappel le jeudi soir si tu n'as pas fini, et tes résultats le vendredi.</p>
          <button class="btn ghost" data-act="pushon">Activer les rappels</button></section>`;
      case "ios-install": return `<section class="card" style="text-align:center">
          <p class="lead">🔔 Rappels sur iPhone</p>
          <p class="muted small">Ajoute d'abord le quiz à ton écran d'accueil : bouton <b>Partager</b> → <b>Sur l'écran d'accueil</b>. Ouvre-le ensuite depuis l'icône : le bouton « Activer les rappels » apparaîtra ici.</p></section>`;
      case "denied": return `<p class="muted small" style="text-align:center">🔕 Les notifications du quiz sont bloquées. Tu peux les réautoriser dans les réglages du téléphone.</p>`;
      case "on": return `<div style="text-align:center;display:flex;flex-direction:column;gap:8px;align-items:center">
          <p class="muted small">🔔 Rappels activés sur ce téléphone · <button class="link" data-act="pushoff">désactiver</button></p>
          <button class="btn ghost" data-act="pushtest" style="max-width:320px">🔔 Tester les notifications<small>Une notification de test arrive sur ce téléphone</small></button></div>`;
      default: return "";
    }
  }

  // Place l'encadré sur l'accueil, juste avant les règles du jeu
  function inject(){
    const old = document.getElementById("pushcard");
    if(old) old.remove();
    const rules = $app.querySelector("main.wrap > details.card");
    const html = cardHtml();
    if(!rules || !html) return;
    const box = document.createElement("div");
    box.id = "pushcard";
    box.style.display = "contents";
    box.innerHTML = html;
    rules.before(box);
  }

  async function on(){
    if(P.busy) return;
    P.busy = true;
    try{
      const perm = await Notification.requestPermission();   // doit rester le 1er « await » (exigence iPhone)
      if(perm !== "granted"){
        P.state = perm === "denied" ? "denied" : "off";
        toast("Notifications refusées.");
      } else {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:b64ToBytes(P.key)});
        await rpc("qz_push_subscribe", {p_token:S.token, p_sub:sub.toJSON()});
        P.sub = sub; P.state = "on"; P.synced = true;
        reg.showNotification("🔔 Rappels activés", {body:"Tu seras prévenu à l'ouverture du quiz, le jeudi soir si besoin, et à l'heure des résultats.", tag:"quiz-on", icon:"icon-192.png"});
        toast("Rappels activés 🔔");
      }
    }catch(e){ toast("Impossible d'activer les rappels : " + e.message); }
    P.busy = false;
    inject();
  }

  // Bouton « Tester » : le serveur envoie une vraie notification à ce compte
  async function test(){
    if(P.busy) return;
    P.busy = true;
    try{
      sync();
      await rpc("qz_push_test", {p_token:S.token});
      toast("Test envoyé : la notification doit arriver dans quelques secondes.");
      setTimeout(() => toast("Rien reçu ? Désactive puis réactive les rappels, et mets Chrome « Sans restriction » dans la batterie du téléphone."), 12000);
    }catch(e){ toast(e.message); }
    P.busy = false;
  }

  async function off(){
    try{
      if(P.sub){
        await rpc("qz_push_unsubscribe", {p_token:S.token, p_endpoint:P.sub.endpoint}).catch(() => {});
        await P.sub.unsubscribe();
      }
    }catch(e){}
    P.sub = null; P.state = "off"; P.synced = false;
    toast("Rappels désactivés sur ce téléphone.");
    inject();
  }

  // L'accueil se redessine souvent : on remet l'encadré à chaque fois
  const baseHomeRender = homeRender;
  homeRender = function(){ baseHomeRender(); sync(); inject(); };

  // Déconnexion : le prochain compte connecté récupérera l'abonnement
  const baseLogout = logout;
  logout = function(){ baseLogout(); P.synced = false; };

  $app.addEventListener("click", e => {
    const b = e.target.closest("[data-act]");
    if(!b || b.disabled) return;
    if(b.dataset.act === "pushon") on();
    if(b.dataset.act === "pushoff") off();
    if(b.dataset.act === "pushtest") test();
  });

  init();
})();
