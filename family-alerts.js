/* FAMILY ALERTS for KinCare (adapted from the elder-sos module).
   Runs on every family member's dashboard. When the elder holds SOS: full-screen red alert + siren + vibration. */
(function () {
  "use strict";
  const API = "/api";
  const CC = () => window.CC || {};
  const $ = (id) => document.getElementById(id);
  let es = null, curId = null, ctx = null, osc = null, tm = null, built = false, unlocked = false;

  function unlock() { // browsers only allow sound after one tap on the page
    if (unlocked) return;
    try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); ctx.resume(); unlocked = true; } catch (e) {}
  }
  ["pointerdown", "keydown", "touchstart"].forEach((ev) => window.addEventListener(ev, unlock, { capture: true, passive: true }));

  function siren(on) {
    clearInterval(tm);
    try { osc && osc.stop(); } catch (e) {}
    osc = null;
    if (!on) { if (navigator.vibrate) navigator.vibrate(0); return; }
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); ctx.resume();
      osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = "square"; g.gain.value = 0.6; osc.connect(g); g.connect(ctx.destination); osc.start();
      let hi = false; osc.frequency.value = 600;
      tm = setInterval(() => { hi = !hi; osc.frequency.value = hi ? 950 : 600; }, 400);
    } catch (e) {}
    if (navigator.vibrate) navigator.vibrate([500, 200, 500, 200, 500, 200, 500]);
  }

  function build() {
    if (built) return; built = true;
    const w = document.createElement("div");
    w.innerHTML = `
      <div id="faBanner" style="display:none;position:fixed;inset:0;background:#b71c1c;color:#fff;z-index:99999;text-align:center;padding:14vh 16px 0;font-family:sans-serif;overflow:auto">
        <div style="font-size:64px">🚨</div>
        <div style="font-size:30px;font-weight:800;margin-top:6px"><span id="faWho"></span> needs help!</div>
        <div style="font-size:18px;margin-top:8px">Emergency SOS from the care circle</div>
        <div id="faLinks" style="margin:16px 0;display:flex;gap:10px;justify-content:center;flex-wrap:wrap"></div>
        <div id="faResp" style="font-size:18px;margin:10px;font-weight:700"></div>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:10px">
          <button id="faRespond" style="font-size:22px;padding:14px 24px;border-radius:10px;border:0;background:#fff;color:#b71c1c;font-weight:800;cursor:pointer">I’m responding</button>
          <button id="faResolve" style="font-size:18px;padding:14px 18px;border-radius:10px;border:2px solid #fff;background:transparent;color:#fff;cursor:pointer">Mark as handled</button>
          <button id="faDismiss" style="font-size:18px;padding:14px 18px;border-radius:10px;border:2px solid #fff;background:transparent;color:#fff;cursor:pointer">Silence</button>
        </div>
      </div>
      <button id="faEnable" style="display:none;position:fixed;bottom:12px;right:12px;z-index:9999;padding:10px 14px;border-radius:10px;border:0;background:#b71c1c;color:#fff;font-weight:700;cursor:pointer">🔔 Turn on emergency alerts</button>`;
    document.body.appendChild(w);
    $("faEnable").onclick = () => {
      unlock(); siren(false);
      if ("Notification" in window && Notification.permission === "default") Notification.requestPermission();
      $("faEnable").style.display = "none"; try { localStorage.setItem("ccAlertsOn", "1"); } catch (e) {}
    };
    const post = (p) => fetch(API + p, { method: "POST", headers: { "Content-Type": "application/json", "x-token": CC().token() }, body: JSON.stringify({ id: curId }) }).catch(() => {});
    $("faRespond").onclick = () => { post("/sos/respond"); siren(false); };
    $("faResolve").onclick = () => { post("/sos/resolve"); siren(false); $("faBanner").style.display = "none"; };
    $("faDismiss").onclick = () => { siren(false); $("faBanner").style.display = "none"; };
  }

  function show(a) {
    curId = a.id;
    $("faWho").textContent = a.elderName;
    $("faResp").textContent = a.responders && a.responders.length ? "On the way: " + a.responders.join(", ") : "";
    const L = $("faLinks"); L.textContent = "";
    const link = (href, text, blank) => {
      const x = document.createElement("a"); x.href = href; x.textContent = text; if (blank) x.target = "_blank";
      x.style.cssText = "color:#fff;font-size:20px;font-weight:700;border:2px solid #fff;border-radius:10px;padding:12px 18px;text-decoration:none"; L.appendChild(x);
    };
    if (a.phone) link("tel:+91" + a.phone, "📞 Call " + a.elderName);
    if (a.loc) link("https://maps.google.com/?q=" + a.loc, "📍 Open location", true);
    $("faBanner").style.display = "block";
  }

  function onMessage(e) {
    const m = JSON.parse(e.data), a = m.alert;
    if (m.type === "state") { if (a && a.status === "active" && curId !== a.id) { show(a); siren(true); } return; }
    if (!a) return;
    if (m.type === "sos") {
      show(a); siren(true);
      if ("Notification" in window && Notification.permission === "granted") { try { new Notification("🚨 EMERGENCY", { body: a.elderName + " needs help!", requireInteraction: true }); } catch (x) {} }
    }
    if (m.type === "respond" && a.id === curId) $("faResp").textContent = "On the way: " + a.responders.join(", ");
    if ((m.type === "cancel" || m.type === "resolve") && a.id === curId) {
      siren(false);
      if (m.type === "cancel") $("faBanner").style.display = "none";
      else { $("faResp").textContent = "Marked as handled."; setTimeout(() => ($("faBanner").style.display = "none"), 1500); }
    }
  }

  function start() {
    build();
    if (!window.EventSource || es) return;
    es = new EventSource(API + "/sos/stream?t=" + encodeURIComponent(CC().token()));
    es.onmessage = onMessage;
    let on = false; try { on = localStorage.getItem("ccAlertsOn") === "1"; } catch (e) {}
    $("faEnable").style.display = on ? "none" : "block";
  }
  function stop() {
    if (es) { es.close(); es = null; }
    siren(false);
    if (built) { $("faBanner").style.display = "none"; $("faEnable").style.display = "none"; }
  }

  window.FamilyAlerts = {
    sync() { // called after every dashboard redraw
      const want = CC().live && CC().live() && CC().stage() === "app" && !CC().isElder();
      if (want && !es) start();
      if (!want && es) stop();
    },
    stop,
  };
})();
