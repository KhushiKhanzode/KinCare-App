/* ELDER SOS for KinCare (adapted from the elder-sos module).
   Hold the red button -> siren on this phone + the phone calls the emergency person (the primary caregiver)
   + SMS and alarm to every family member + alert on every family dashboard.
   If the server cannot be reached, the siren and the phone call still happen, and the alert is queued and re-sent automatically. */
(function () {
  "use strict";
  const API = "/api", HOLD = window.SOS_HOLD_MS || 2000;
  const CC = () => window.CC || {};
  const $ = (id) => document.getElementById(id);
  const store = {
    get: (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };

  // ---------- state (survives the dashboard re-drawing itself) ----------
  const st = { active: false, id: null, status: "", tone: "", resp: [], loc: null };
  let ctx, osc, tm, holdT, es, wake;

  // ---------- siren (works offline) ----------
  function prime() { // create the audio engine while the finger is on the button so the browser allows sound
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === "suspended") ctx.resume();
    } catch (e) {}
  }
  function startSiren() {
    prime();
    try {
      osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = "square"; g.gain.value = 0.6;
      osc.connect(g); g.connect(ctx.destination); osc.start();
      let hi = false; osc.frequency.value = 600;
      tm = setInterval(() => { hi = !hi; osc.frequency.value = hi ? 950 : 600; }, 400);
    } catch (e) {}
    if (navigator.vibrate) navigator.vibrate([500, 200, 500, 200, 500, 200, 500, 200, 500]);
    try { navigator.wakeLock && navigator.wakeLock.request("screen").then((w) => (wake = w)).catch(() => {}); } catch (e) {}
  }
  function stopSiren() {
    clearInterval(tm);
    try { osc && osc.stop(); } catch (e) {}
    osc = null;
    if (navigator.vibrate) navigator.vibrate(0);
    try { wake && wake.release(); } catch (e) {}
    wake = null;
  }

  // ---------- location ----------
  function warmLocation() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (p) => (st.loc = p.coords.latitude.toFixed(6) + "," + p.coords.longitude.toFixed(6)),
      () => {}, { timeout: 8000, maximumAge: 120000 });
  }
  const getLocation = () => new Promise((res) => {
    const t = setTimeout(() => res(st.loc), 2000);
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (p) => { clearTimeout(t); st.loc = p.coords.latitude.toFixed(6) + "," + p.coords.longitude.toFixed(6); res(st.loc); },
      () => { clearTimeout(t); res(st.loc); }, { timeout: 2000, maximumAge: 120000 });
  });

  // ---------- server calls ----------
  async function call(path, body, ms, keep) {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), ms || 8000);
    try {
      const r = await fetch(API + path, {
        method: "POST", signal: ctrl.signal, keepalive: !!keep,
        headers: { "Content-Type": "application/json", "x-token": CC().token() },
        body: JSON.stringify(body || {}),
      });
      clearTimeout(t);
      if (!r.ok) { const e = new Error("bad response"); e.http = r.status; throw e; }
      return await r.json();
    } catch (e) { clearTimeout(t); throw e; }
  }
  const getQueue = () => store.get("ccSosQueue", []);
  const setQueue = (q) => store.set("ccSosQueue", q);

  async function flushQueue() {
    const q = getQueue();
    if (!q.length || !CC().token || !CC().token()) return;
    const left = [];
    for (const a of q) {
      try { handleResult(await call("/sos", a), true); } catch (e) { if (!e.http || e.http >= 500) left.push(a); }
    }
    setQueue(left);
  }

  async function cachePhones() { // so the phone can still send an SMS with no internet
    if (!CC().live || !CC().live() || !CC().token()) return;
    try {
      const r = await fetch(API + "/sos/phones", { headers: { "x-token": CC().token() } });
      if (r.ok) { const j = await r.json(); store.set("ccPhones", j.phones || []); if (j.emergency) store.set("ccEmerg", j.emergency); }
    } catch (e) {}
  }
  // ---------- call the emergency person (the primary caregiver) ----------
  async function emergency() { // saved on this phone, so it works with no internet too
    let e = store.get("ccEmerg", null);
    if (!e) { await Promise.race([cachePhones(), new Promise((r) => setTimeout(r, 1500))]); e = store.get("ccEmerg", null); }
    return e;
  }
  const dial = (e) => { try { window.location.href = "tel:" + e.phone; } catch (x) {} };

  // ---------- live updates (who is responding) ----------
  function listen() {
    if (es || !window.EventSource || !CC().live || !CC().live()) return;
    try {
      es = new EventSource(API + "/sos/stream?t=" + encodeURIComponent(CC().token()));
      es.onmessage = (e) => {
        const m = JSON.parse(e.data), a = m.alert;
        if (!st.active || !a || a.id !== st.id) return;
        if (m.type === "respond") { st.resp = a.responders; paint(); }
        if (m.type === "resolve") {
          stopSiren(); st.active = false; st.resp = a.responders;
          st.status = "A family member has marked this as handled. Stay calm, help is with you."; st.tone = "ok";
          closeStream(); paint();
        }
      };
    } catch (e) {}
  }
  const closeStream = () => { if (es) { es.close(); es = null; } };

  // ---------- SOS actions ----------
  function handleResult(r, late) {
    const s = r.sms || {}, em = store.get("ccEmerg", null);
    const call = em && !late ? " Calling " + em.name + "…" : "";
    if (s.sent > 0) { st.status = (late ? "Internet is back. " : "") + "Alert sent to " + s.sent + " family member" + (s.sent > 1 ? "s" : "") + " ✅" + call; st.tone = "ok"; }
    else { st.status = "Family dashboards alerted" + (r.online ? " (" + r.online + " online)" : "") + "." + call; st.tone = "warn"; }
    paint();
  }

  async function trigger() {
    if (st.active) return;
    st.active = true; st.resp = []; st.tone = "bad";
    startSiren();
    const em = await emergency();
    st.status = em ? "Calling " + em.name + " and alerting your family…" : "Alerting your family…"; paint();
    const alert = { id: "sos_" + Date.now(), loc: st.loc };
    st.id = alert.id;
    if (!CC().live()) { // demo mode (no server): siren + simulated call
      const names = CC().family().map((m) => m.name);
      CC().demoLog("🚨 " + CC().elderName() + " held the SOS button");
      st.status = "Demo: the phone would call " + (names[0] || "the primary caregiver") + " and alert " + names.join(", ") + "."; st.tone = "warn"; return paint();
    }
    listen();
    const sent = call("/sos", alert, 8000, true);       // tell the family first (keepalive: it finishes even while the call screen opens)
    if (em) setTimeout(() => dial(em), 600);            // then ring the emergency person
    try { handleResult(await sent); }
    catch (e) {
      setQueue([...getQueue(), alert]);
      st.status = "No connection. The alarm is ringing" + (em ? " and your phone is calling " + em.name : "") + ". The alert is sent to the family automatically when the connection returns.";
      st.tone = "warn"; paint();
    }
  }

  async function cancel() {
    stopSiren(); closeStream();
    const id = st.id;
    st.active = false; st.resp = [];
    st.status = "Alert cancelled. Your family has been told you are okay."; st.tone = "ok";
    setQueue(getQueue().filter((a) => a.id !== id));
    paint();
    if (CC().live()) { try { await call("/sos/cancel", { id }); } catch (e) {} }
  }

  // ---------- press and hold ----------
  function bind() {
    const btn = $("sosBtn"), fill = $("sosFill");
    if (!btn) return;
    const begin = (e) => {
      if (st.active) return;
      e.preventDefault(); prime();
      btn.classList.add("holding");
      fill.style.transition = "height " + HOLD + "ms linear"; fill.style.height = "100%";
      window.SOS.holding = true;
      holdT = setTimeout(() => { end(); trigger(); }, HOLD);
    };
    const end = () => {
      clearTimeout(holdT); window.SOS.holding = false;
      btn.classList.remove("holding");
      fill.style.transition = "none"; fill.style.height = "0";
    };
    btn.addEventListener("touchstart", begin, { passive: false });
    btn.addEventListener("mousedown", begin);
    ["touchend", "touchcancel", "mouseup", "mouseleave"].forEach((ev) => btn.addEventListener(ev, end));
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
    btn.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) begin(e); });
    btn.addEventListener("keyup", (e) => { if (e.key === "Enter" || e.key === " ") end(); });
    const c = $("sosCancel"); if (c) c.addEventListener("click", cancel);
  }

  // ---------- drawing (called again every time the dashboard redraws) ----------
  function css() {
    if ($("sos-css")) return;
    const s = document.createElement("style"); s.id = "sos-css";
    s.textContent = `
    .sosw{text-align:center;padding:6px 0 2px}
    .sosb{position:relative;overflow:hidden;width:190px;height:190px;border-radius:50%;background:#d32f2f;color:#fff;border:8px solid #ffcdd2;
      cursor:pointer;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;box-shadow:0 6px 18px rgba(211,47,47,.35)}
    .sosb.holding{transform:scale(.96)}
    .sosb.on{animation:sospulse .8s infinite alternate;background:#b71c1c}
    .sosfill{position:absolute;left:0;right:0;bottom:0;height:0;background:rgba(0,0,0,.35)}
    .sosl{position:relative;font-size:44px;font-weight:800;line-height:1.1;display:block}
    .sosl small{display:block;font-size:16px;font-weight:600;margin-top:4px}
    @keyframes sospulse{from{box-shadow:0 0 0 0 rgba(211,47,47,.7)}to{box-shadow:0 0 0 22px rgba(211,47,47,0)}}
    .sosst{margin:14px auto 0;max-width:420px;font-size:1.05rem;font-weight:600;min-height:24px}
    .sosst.ok{color:#2e7d32}.sosst.warn{color:#b45309}.sosst.bad{color:#b71c1c}
    .sosresp{margin-top:6px;font-weight:700;color:#2e7d32}
    .sossms{display:inline-block;margin-top:12px;padding:14px 22px;background:#2e7d32;color:#fff;border-radius:10px;text-decoration:none;font-size:1.1rem;font-weight:700}
    .soscan{margin-top:12px;padding:12px 20px;font-size:1.1rem}`;
    document.head.appendChild(s);
  }
  function paint() {
    const r = $("sos-root"); if (!r) return;
    const em = store.get("ccEmerg", null);
    r.innerHTML = `<div class="sosw">
      <button id="sosBtn" class="sosb ${st.active ? "on" : ""}" aria-label="SOS emergency button. Press and hold for ${HOLD / 1000} seconds"><span class="sosfill" id="sosFill"></span>
        <span class="sosl">SOS<small>${st.active ? "ALARM ON" : "Hold " + HOLD / 1000 + " seconds"}</small></span></button>
      <div class="sosst ${st.tone}" role="status" aria-live="assertive">${st.status.replace(/</g, "&lt;")}</div>
      ${st.resp.length ? `<div class="sosresp">On the way: ${st.resp.map((n) => n.replace(/</g, "&lt;")).join(", ")}</div>` : ""}
      ${em && st.active ? `<a class="sossms" href="tel:${em.phone}">📞 Call ${em.name.replace(/</g, "&lt;")} now</a><br>` : ""}
      ${st.active ? `<button id="sosCancel" class="alt soscan">I’m okay, cancel the alert</button>` : ""}
    </div>`;
    bind();
  }

  window.SOS = {
    holding: false,
    busy: () => window.SOS.holding || st.active,
    trigger: () => trigger(), // lets the voice assistant raise the alarm ("help" / मदद / मदत)
    mount() {
      if (!$("sos-root")) return;
      css(); paint();
      if (st.active) listen();
      if (CC().live && CC().live() && Date.now() - (window.SOS.last || 0) > 60000) {
        window.SOS.last = Date.now();
        warmLocation(); cachePhones(); flushQueue();
        if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
      }
    },
  };

  window.addEventListener("online", () => { cachePhones(); flushQueue(); });
  setInterval(flushQueue, 8000); // keep trying while an alert is waiting to be delivered
})();
