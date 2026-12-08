/* =====================================================================
   QUIZ HEBDO — rappels par mail
   À charger APRÈS notifications.js :
     <script src="mails.js"></script>   (juste avant </body>)
   Ajoute sur l'accueil un encadré « ✉️ Les rappels par mail »,
   et gère le lien « Ne plus recevoir ces mails » (…/quiz-hebdo/?stopmail=…).
   ===================================================================== */
(function(){
  const E = { token: null, email: "", enabled: false, editing: false, draft: "", busy: false };

  // Charge le réglage du joueur connecté (une fois par compte)
  async function load(){
    if(!S.token || E.token === S.token) return;
    E.token = S.token; E.email = ""; E.enabled = false; E.editing = false; E.draft = "";
    try{
      const r = await rpc("qz_email_get", {p_token:S.token});
      E.email = r.email || ""; E.enabled = !!r.enabled;
    }catch(e){ E.token = null; }
    inject();
  }

  function cardHtml(){
    if(E.token !== S.token) return "";
    if(E.enabled && !E.editing){
      return `<p class="muted small" style="text-align:center">✉️ Mails activés : <b>${esc(E.email)}</b><br>
        <button class="link" data-act="mailtest">tester</button> · <button class="link" data-act="mailedit">changer d'adresse</button> · <button class="link" data-act="mailoff">désactiver</button></p>`;
    }
    const val = E.draft || E.email;
    return `<section class="card" style="text-align:center">
        <p class="lead">✉️ Les rappels par mail</p>
        <p class="muted small">L'ouverture du quiz le dimanche, les duels qu'on te lance, un rappel le jeudi si tu n'as pas fini, et les résultats du vendredi. Ton adresse n'est visible que par toi.</p>
        <div style="display:flex;gap:8px">
          <input id="mailin" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="254" placeholder="ton.adresse@mail.fr" value="${esc(val)}" style="flex:1;min-width:0">
          <button class="btn" data-act="mailon" style="width:auto;padding:12px 16px">OK</button>
        </div>
        ${E.editing ? `<button class="link" data-act="mailcancel">annuler</button>` : ""}
      </section>`;
  }

  // Place l'encadré sur l'accueil, juste avant les règles du jeu (après celui des notifications)
  function inject(){
    const old = document.getElementById("mailcard");
    if(old) old.remove();
    const rules = $app.querySelector("main.wrap > details.card");
    const html = cardHtml();
    if(!rules || !html) return;
    const box = document.createElement("div");
    box.id = "mailcard";
    box.style.display = "contents";
    box.innerHTML = html;
    rules.before(box);
  }

  async function save(email, on, okMsg){
    if(E.busy) return;
    E.busy = true;
    try{
      const r = await rpc("qz_email_set", {p_token:S.token, p_email:email, p_on:on});
      E.email = r.email; E.enabled = r.enabled; E.editing = false; E.draft = "";
      toast(okMsg);
    }catch(e){ toast(e.message); }
    E.busy = false;
    inject();
  }

  function on(){
    const input = document.getElementById("mailin");
    const v = (input ? input.value : "").trim();
    if(!v){ toast("Indique ton adresse mail."); return; }
    save(v, true, "Mails activés ✉️ Touche « tester » pour vérifier.");
  }

  async function test(){
    if(E.busy) return;
    E.busy = true;
    try{
      const r = await rpc("qz_email_test", {p_token:S.token});
      toast("Mail de test envoyé à " + r.email + ". Regarde aussi dans les spams.");
    }catch(e){ toast(e.message); }
    E.busy = false;
  }

  // Lien « Ne plus recevoir ces mails » reçu par mail
  async function stopFromLink(){
    const params = new URLSearchParams(location.search);
    const id = params.get("stopmail");
    if(!id) return;
    try{ history.replaceState(null, "", location.pathname); }catch(e){}
    try{
      const r = await rpc("qz_email_unsub", {p_unsub:id});
      toast("C'est noté " + r.pseudo + " : tu ne recevras plus de mails du quiz.");
      E.token = null;
      if(S.token) load();
    }catch(e){ toast(e.message); }
  }

  // L'accueil se redessine souvent : on remet l'encadré à chaque fois
  const baseHomeRender = homeRender;
  homeRender = function(){ baseHomeRender(); inject(); load(); };

  const baseLogout = logout;
  logout = function(){ baseLogout(); E.token = null; };

  $app.addEventListener("click", e => {
    const b = e.target.closest("[data-act]");
    if(!b || b.disabled) return;
    switch(b.dataset.act){
      case "mailon": on(); break;
      case "mailoff": save(null, false, "Mails désactivés."); break;
      case "mailtest": test(); break;
      case "mailedit": E.editing = true; inject(); break;
      case "mailcancel": E.editing = false; E.draft = ""; inject(); break;
    }
  });
  // Garde ce qui est tapé si l'accueil se redessine ; Entrée = OK
  $app.addEventListener("input", e => { if(e.target.id === "mailin") E.draft = e.target.value; });
  $app.addEventListener("keydown", e => { if(e.target.id === "mailin" && e.key === "Enter"){ e.preventDefault(); on(); } });

  if(S.token && document.querySelector("main.wrap > details.card")){ inject(); load(); }
  stopFromLink();
})();
