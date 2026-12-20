/* KINCARE VOICE ASSISTANT (English / Hindi / Marathi)
   Shown only on the elder's screen as a round microphone icon. Tap it to open the assistant.
   Tasks the elder says are saved on the server and appear on the family task board.
   Needs Chrome or Edge (Web Speech API). Speech recognition needs internet. */
(function () {
  const CC = () => window.CC, V = () => CC().voice;
  const root = document.createElement("div");
  root.id = "voice-root"; root.hidden = true;
  document.body.appendChild(root);

  // ---------------- Languages and spoken texts ----------------
  const LANGS = {
    en: { label: "English", speech: "en-IN", t: {
      pickAsk: "Which language do you want to speak? English, Hindi, or Marathi?",
      pickDone: "Okay, English.",
      hello: "How can I help you? You can say: add task, show my tasks, what time is it, or help.",
      listening: "Listening...",
      notHeard: "Sorry, I did not hear that. Please tap the microphone and try again.",
      askTask: "What task should I add?",
      added: (x) => `Done. I added: ${x}.`,
      noTasks: "You have no tasks right now.",
      yourTasks: (n) => `You have ${n} tasks.`,
      sos: "Calling your family now. Stay calm.",
      sosMissing: "Emergency alert is not available on this page.",
      time: (d) => `It is ${d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}.`,
      date: (d) => `Today is ${d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}.`,
      menu: "I can add tasks, read your tasks, tell the time, and call your family in an emergency.",
      unknown: "I did not understand. Say: add task, show my tasks, or help.",
      done: (x) => `Marked as done: ${x}.`, noVoice: "No voice found for this language on this device, showing text only." } },
    hi: { label: "हिंदी", speech: "hi-IN", t: {
      pickAsk: "आप किस भाषा में बात करना चाहते हैं? अंग्रेज़ी, हिंदी, या मराठी?",
      pickDone: "ठीक है, हिंदी।",
      hello: "मैं आपकी क्या मदद करूँ? आप कह सकते हैं: टास्क जोड़ो, मेरे काम बताओ, समय क्या हुआ है, या मदद।",
      listening: "सुन रहा हूँ...",
      notHeard: "माफ़ कीजिए, मैंने सुना नहीं। कृपया माइक दबाकर फिर बोलिए।",
      askTask: "कौन सा काम जोड़ना है?",
      added: (x) => `हो गया। मैंने जोड़ा: ${x}।`,
      noTasks: "अभी आपके कोई काम नहीं हैं।",
      yourTasks: (n) => `आपके ${n} काम हैं।`,
      sos: "मैं अभी आपके परिवार को बुला रहा हूँ। शांत रहिए।",
      sosMissing: "इस पेज पर आपातकालीन अलर्ट उपलब्ध नहीं है।",
      time: (d) => `अभी ${d.toLocaleTimeString("hi-IN", { hour: "numeric", minute: "2-digit" })} हुए हैं।`,
      date: (d) => `आज ${d.toLocaleDateString("hi-IN", { weekday: "long", day: "numeric", month: "long" })} है।`,
      menu: "मैं काम जोड़ सकता हूँ, आपके काम पढ़ सकता हूँ, समय बता सकता हूँ, और आपातकाल में परिवार को बुला सकता हूँ।",
      unknown: "मैं समझा नहीं। कहिए: टास्क जोड़ो, मेरे काम बताओ, या मदद।",
      done: (x) => `पूरा हुआ: ${x}।`, noVoice: "इस फ़ोन में इस भाषा की आवाज़ नहीं मिली, सिर्फ़ टेक्स्ट दिखा रहा हूँ।" } },
    mr: { label: "मराठी", speech: "mr-IN", t: {
      pickAsk: "तुम्हाला कोणत्या भाषेत बोलायचे आहे? इंग्रजी, हिंदी, की मराठी?",
      pickDone: "ठीक आहे, मराठी.",
      hello: "मी तुम्हाला कशी मदत करू? तुम्ही म्हणू शकता: टास्क जोडा, माझी कामे सांगा, किती वाजले, किंवा मदत.",
      listening: "ऐकत आहे...",
      notHeard: "माफ करा, मला ऐकू आले नाही. कृपया माइक दाबून पुन्हा बोला.",
      askTask: "कोणते काम जोडायचे आहे?",
      added: (x) => `झाले. मी जोडले: ${x}.`,
      noTasks: "सध्या तुमची कोणतीही कामे नाहीत.",
      yourTasks: (n) => `तुमची ${n} कामे आहेत.`,
      sos: "मी आता तुमच्या कुटुंबाला बोलावत आहे. शांत रहा.",
      sosMissing: "या पानावर आपत्कालीन अलर्ट उपलब्ध नाही.",
      time: (d) => `आत्ता ${d.toLocaleTimeString("mr-IN", { hour: "numeric", minute: "2-digit" })} वाजले आहेत.`,
      date: (d) => `आज ${d.toLocaleDateString("mr-IN", { weekday: "long", day: "numeric", month: "long" })} आहे.`,
      menu: "मी कामे जोडू शकतो, तुमची कामे वाचू शकतो, वेळ सांगू शकतो, आणि आपत्कालात कुटुंबाला बोलावू शकतो.",
      unknown: "मला समजले नाही. म्हणा: टास्क जोडा, माझी कामे सांगा, किंवा मदत.",
      done: (x) => `पूर्ण झाले: ${x}.`, noVoice: "या फोनवर या भाषेचा आवाज मिळाला नाही, फक्त मजकूर दाखवत आहे." } },
  };

  // Words that decide what the elder wants. Works for all 3 languages (and mixed speech).
  const WORDS = {
    emergency: ["emergency", "help me", "save me", "call family", "i need help", "मदद", "बचाओ", "आपातकाल", "इमरजेंसी",
                "मदत", "वाचवा", "धावा", "एमर्जन्सी", "आपत्कालीन"],
    list: ["my tasks", "show tasks", "show my tasks", "read my tasks", "task list", "मेरे काम", "मेरे टास्क", "काम बताओ",
           "काम दिखा", "टास्क बताओ", "माझी कामे", "माझे टास्क", "कामे सांगा", "कामे दाखवा", "टास्क सांगा"],
    add: ["add task", "add a task", "new task", "remind me to", "remind me", "reminder", "add reminder",
          "टास्क जोड़", "टास्क जोड़ो", "काम जोड़", "याद दिला", "रिमाइंडर", "टास्क ऐड",
          "टास्क जोडा", "काम जोडा", "आठवण करून", "आठवण", "रिमाइंडर"],
    time: ["what time", "time is it", "current time", "समय क्या", "टाइम क्या", "कितने बजे", "कितना बजा", "किती वाजले", "वेळ काय", "वाजले"],
    date: ["what date", "today's date", "what day", "आज कौन सा दिन", "आज की तारीख", "तारीख क्या", "आज कोणता दिवस", "आजची तारीख"],
    lang: ["change language", "भाषा बदल", "भाषा बदला", "भाषा बदलो", "language"],
    menu: ["what can you do", "options", "menu", "help", "क्या कर सकते", "विकल्प", "काय करू शकता", "पर्याय"],
    fillers: ["please", "to", "a", "task", "कृपया", "को", "की", "का", "है", "है।", "करा", "करो", "कृपया"],
  };
  const has = (txt, list) => list.some((w) => txt.includes(w));
  const stripWords = (txt, list) => {
    let out = txt;
    [...list].sort((a, b) => b.length - a.length).forEach((w) => { out = out.split(w).join(" "); });
    return out.replace(/\s+/g, " ").trim();
  };

  function detectIntent(raw) {
    const txt = raw.toLowerCase().trim();
    if (has(txt, WORDS.emergency)) return { type: "sos" };
    if (has(txt, WORDS.list)) return { type: "list" };
    if (has(txt, WORDS.add)) return { type: "add", text: stripWords(txt, WORDS.add) };
    if (has(txt, WORDS.time)) return { type: "time" };
    if (has(txt, WORDS.date)) return { type: "date" };
    if (has(txt, WORDS.lang)) return { type: "lang" };
    if (has(txt, WORDS.menu)) return { type: "menu" };
    return { type: "unknown", text: raw.trim() };
  }

  function pickLanguage(raw) {
    const t = raw.toLowerCase();
    if (/english|इंग्लिश|इंग्रजी|अंग्रेज|अंग्रेजी/.test(t)) return "en";
    if (/hindi|हिंदी|हिन्दी/.test(t)) return "hi";
    if (/marathi|मराठी/.test(t)) return "mr";
    return null;
  }

  // ---------------- Tasks (server first, waiting list when offline) ----------------
  const KEY = "elderVoiceWaiting";
  const waiting = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]").filter((x) => x.k === V().idx()); } catch (e) { return []; } };
  const allWaiting = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; } };
  const setWaiting = (x) => { try { localStorage.setItem(KEY, JSON.stringify(x)); } catch (e) {} };
  const allTasks = () => [...V().tasks(), ...waiting().map((w) => ({ text: w.text }))];
  async function syncTasks() {
    const left = [];
    for (const w of allWaiting()) { if (w.k !== V().idx()) { left.push(w); continue; } let ok = false; try { ok = await V().add(w.text, w.cid); } catch (e) {} if (!ok) left.push(w); }
    if (left.length !== allWaiting().length) { setWaiting(left); renderTasks(); }
  }
  async function addTask(text) {
    const cid = "v" + Date.now() + Math.floor(Math.random() * 1000);
    let ok = false; try { ok = await V().add(text, cid); } catch (e) {}
    if (!ok) setWaiting([...allWaiting(), { text, cid, k: V().idx() }]);
    renderTasks();
    return { text };
  }

  // ---------------- UI ----------------
  root.innerHTML = `
    <style>
      .va-fab{position:fixed;right:18px;bottom:calc(18px + env(safe-area-inset-bottom,0px));width:74px;height:74px;border-radius:50%;border:none;background:#1565c0;color:#fff;font-size:34px;cursor:pointer;z-index:60;box-shadow:0 6px 18px rgba(0,0,0,.35)}
      .va-fab:focus-visible,.va-mic:focus-visible{outline:4px solid #ffb300;outline-offset:3px}
      .va-fab.open{background:#455a64}
      .va-fab::after{content:"";position:absolute;inset:-6px;border-radius:50%;border:3px solid #1565c0;opacity:.5;animation:vaR 2.4s infinite}
      .va-fab.open::after{display:none}
      @keyframes vaR{70%,100%{transform:scale(1.25);opacity:0}}
      .va-sheet{position:fixed;right:14px;bottom:calc(104px + env(safe-area-inset-bottom,0px));width:min(430px,calc(100vw - 28px));max-height:calc(100vh - 140px);overflow:auto;background:#fff;color:#1b1b1b;border-radius:20px;box-shadow:0 10px 34px rgba(0,0,0,.35);z-index:60}
      .va{font-family:inherit;padding:16px 16px 14px;text-align:center}
      .va-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}
      .va-head h2{margin:0;font-size:1.25rem}
      .va-x{border:none;background:#eceff1;color:#1b1b1b;font-size:22px;width:44px;height:44px;border-radius:50%;cursor:pointer}
      .va-mic{width:110px;height:110px;border-radius:50%;border:none;background:#1565c0;color:#fff;font-size:46px;cursor:pointer}
      .va-mic.on{background:#2e7d32;animation:vap 1s infinite}
      @keyframes vap{50%{transform:scale(1.07)}}
      .va-langs{display:flex;gap:8px;justify-content:center;margin:8px 0 12px;flex-wrap:wrap}
      .va-langs button{font-size:19px;padding:9px 16px;border-radius:10px;border:2px solid #1565c0;background:#fff;color:#1565c0;cursor:pointer}
      .va-langs button.sel{background:#1565c0;color:#fff}
      #vaSay{min-height:48px;font-size:20px;margin:10px 0;color:#1b5e20}
      #vaHeard{font-size:16px;color:#555;min-height:20px}
      .va-tasks{text-align:left;margin:10px 0 0;padding:0;list-style:none;font-size:18px}
      .va-tasks li{margin:6px 0}
      .va-type{display:flex;gap:6px;margin-top:10px}
      .va-type input{flex:1;font-size:18px;padding:8px;min-width:0}
      .va-type button{font-size:18px;padding:8px 14px}
      @media (prefers-color-scheme:dark){.va-sheet{background:#1b2029;color:#e8ebf2}.va-x{background:#2c3340;color:#e8ebf2}.va-langs button{background:#1b2029;color:#9bbcff}.va-langs button.sel{background:#1565c0;color:#fff}#vaSay{color:#7be0a0}#vaHeard{color:#aab}}
      @media (prefers-reduced-motion:reduce){.va-fab::after,.va-mic.on{animation:none}}
    </style>
    <button class="va-fab" id="vaFab" aria-label="Talk to the voice assistant" aria-expanded="false">🎤</button>
    <div class="va-sheet" id="vaSheet" role="dialog" aria-label="Voice assistant" hidden>
     <div class="va">
      <div class="va-head"><h2>🎤 Voice Assistant</h2><button class="va-x" id="vaClose" aria-label="Close">✕</button></div>
      <div class="va-langs" id="vaLangs"></div>
      <button class="va-mic" id="vaMic" aria-label="Speak">🎤</button>
      <div id="vaHeard"></div>
      <div id="vaSay">Tap the microphone and speak</div>
      <div class="va-type"><input id="vaText" placeholder="Or type here..." aria-label="Type here"><button id="vaSend">Send</button></div>
      <ul class="va-tasks" id="vaTasks"></ul>
     </div>
    </div>`;
  const $ = (id) => document.getElementById(id);

  const state = { lang: null, awaitingTask: false, busy: false, greeted: false, elder: -1 };
  const L = () => LANGS[state.lang || "en"];

  function renderLangs() {
    $("vaLangs").innerHTML = "";
    Object.entries(LANGS).forEach(([code, l]) => {
      const b = document.createElement("button");
      b.textContent = l.label;
      if (state.lang === code) b.className = "sel";
      b.onclick = () => setLang(code, true);
      $("vaLangs").appendChild(b);
    });
  }
  function renderTasks() {
    const tasks = allTasks();
    $("vaTasks").innerHTML = tasks.map((t) => `<li>📝 ${t.text.replace(/</g, "&lt;")}</li>`).join("");
  }
  const showSay = (t) => ($("vaSay").textContent = t);

  // ---------------- Speak / Listen ----------------
  const synth = window.speechSynthesis;
  function findVoice(langTag) {
    const voices = synth ? synth.getVoices() : [];
    const base = langTag.split("-")[0];
    return voices.find((v) => v.lang.replace("_", "-") === langTag) || voices.find((v) => v.lang.toLowerCase().startsWith(base));
  }
  function speak(text, langCode) {
    showSay(text);
    return new Promise((resolve) => {
      if (!synth) return resolve();
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const tag = LANGS[langCode || state.lang || "en"].speech;
      u.lang = tag;
      const v = findVoice(tag);
      if (v) u.voice = v;
      u.rate = 0.9;
      u.onend = resolve; u.onerror = resolve;
      synth.speak(u);
    });
  }

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let lastErr = ""; // why the last listen() heard nothing (so we can tell the person the real reason)
  const FAIL = {
    insecure: "The microphone only works on a secure address (https:// or localhost). This page was opened over plain http. Please type your request below, or ask your family to open KinCare over https.",
    "not-allowed": "The microphone is blocked. Tap the lock icon in the address bar, allow Microphone for this site, then tap the mic again. You can also type below.",
    "service-not-allowed": "The microphone is blocked. Tap the lock icon in the address bar, allow Microphone for this site, then tap the mic again. You can also type below.",
    "audio-capture": "No microphone was found on this device. Please type your request below.",
    network: "Voice needs an internet connection (the speech service is online). Please check the connection, or type below.",
    unsupported: "Voice input is not supported in this browser. Please use Chrome or Edge, or type below.",
  };
  async function ensureMic() { // asks for the microphone permission up front, and says clearly when it cannot be used
    if (!window.isSecureContext) { lastErr = "insecure"; return false; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return true; // let the recognizer try by itself
    try { const st = await navigator.mediaDevices.getUserMedia({ audio: true }); st.getTracks().forEach((t) => t.stop()); return true; }
    catch (e) { lastErr = e && (e.name === "NotFoundError" || e.name === "DevicesNotFoundError") ? "audio-capture" : "not-allowed"; return false; }
  }
  async function listen(langTag) {
    lastErr = "";
    const mic = $("vaMic");
    try {
      if (!SR) { lastErr = "unsupported"; return null; }
      if (!(await ensureMic())) return null;
      if (synth) synth.cancel();                          // stop the assistant talking, or the microphone hears the assistant
      await new Promise((r) => setTimeout(r, 300));
      return await new Promise((resolve) => {
        const rec = new SR();
        rec.lang = langTag; rec.continuous = false; rec.interimResults = true; rec.maxAlternatives = 1;
        let got = "", done = false, timer;
        const finish = (v) => { if (done) return; done = true; clearTimeout(timer); try { rec.abort(); } catch (e) {} resolve(v || null); };
        rec.onresult = (e) => { let t = ""; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; got = t.trim(); if (e.results[e.results.length - 1].isFinal) finish(got); };
        rec.onerror = (e) => { lastErr = e.error || "error"; if (lastErr !== "no-speech" && lastErr !== "aborted") finish(got); };
        rec.onend = () => finish(got);
        timer = setTimeout(() => { try { rec.stop(); } catch (e) {} setTimeout(() => finish(got), 1500); }, 12000); // never stay stuck on "listening"
        mic.classList.add("on");
        showSay(L().t.listening);
        try { rec.start(); } catch (e) { lastErr = "error"; finish(null); }
      });
    } finally { mic.classList.remove("on"); }
  }
  // said when nothing was heard: the real reason if we know it, otherwise the friendly "please try again"
  async function failed() { const m = FAIL[lastErr]; if (m) { showSay(m); return; } return speak(L().t.notHeard); }

  // ---------------- Conversation ----------------
  async function setLang(code, speakIt) {
    state.lang = code;
    V().setLang(code);
    renderLangs();
    if (speakIt) await speak(L().t.pickDone + " " + L().t.hello);
  }

  async function askLanguageByVoice() {
    await speak(LANGS.en.t.pickAsk, "en");
    await speak(LANGS.hi.t.pickAsk, "hi");
    await speak(LANGS.mr.t.pickAsk, "mr");
    const heard = await listen("hi-IN");   // Hindi recognizer understands the three language names
    $("vaHeard").textContent = heard ? "🗣 " + heard : "";
    const code = heard && pickLanguage(heard);
    if (code) await setLang(code, true);
    else showSay(FAIL[lastErr] || "Please tap your language: English / हिंदी / मराठी");
  }

  async function handle(raw) {
    $("vaHeard").textContent = "🗣 " + raw;
    const t = L().t;

    if (state.awaitingTask) {
      state.awaitingTask = false;
      const task = await addTask(raw.trim());
      return speak(t.added(task.text));
    }
    const intent = detectIntent(raw);
    switch (intent.type) {
      case "sos":
        if (window.SOS && SOS.trigger) { speak(t.sos); Voice.close(); return SOS.trigger(); }
        return speak(t.sosMissing);
      case "list": {
        const tasks = allTasks();
        if (!tasks.length) return speak(t.noTasks);
        return speak(t.yourTasks(tasks.length) + " " + tasks.map((x, i) => `${i + 1}. ${x.text}.`).join(" "));
      }
      case "add":
        if (intent.text && intent.text.length > 1) { const task = await addTask(intent.text); return speak(t.added(task.text)); }
        state.awaitingTask = true;
        await speak(t.askTask);
        return afterSpeakListen();
      case "time": return speak(t.time(new Date()));
      case "date": return speak(t.date(new Date()));
      case "menu": return speak(t.menu);
      case "lang": return askLanguageByVoice();
      default: return speak(t.unknown);
    }
  }

  async function afterSpeakListen() {
    const heard = await listen(L().speech);
    if (!heard) { state.awaitingTask = false; return failed(); }
    return handle(heard);
  }

  async function onMic() {
    if (state.busy) return;
    state.busy = true;
    try {
      if (!SR) { showSay(FAIL.unsupported); return; }
      if (!state.lang) return await askLanguageByVoice();
      const heard = await listen(L().speech);
      if (!heard) return await failed();
      await handle(heard);
    } finally { state.busy = false; }
  }

  $("vaMic").onclick = onMic;
  $("vaSend").onclick = async () => {
    const v = $("vaText").value.trim();
    if (!v) return;
    $("vaText").value = "";
    if (!state.lang) state.lang = pickLanguage(v) || "en";
    renderLangs();
    await handle(v);
  };
  $("vaText").addEventListener("keydown", (e) => { if (e.key === "Enter") $("vaSend").click(); });

  // ---------------- Open / close, and following whoever is logged in ----------------
  function close() { $("vaSheet").hidden = true; $("vaFab").classList.remove("open"); $("vaFab").setAttribute("aria-expanded", "false"); if (synth) synth.cancel(); }
  function open() {
    $("vaSheet").hidden = false; $("vaFab").classList.add("open"); $("vaFab").setAttribute("aria-expanded", "true");
    renderTasks();
    if (!state.greeted) { state.greeted = true; speak(L().t.hello); }
  }
  $("vaFab").onclick = () => ($("vaSheet").hidden ? open() : close());
  $("vaClose").onclick = close;
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("vaSheet").hidden) close(); });

  window.Voice = {
    open, close,
    sync() { // called after every screen redraw
      const show = CC() && CC().stage() === "app" && CC().isElder();
      root.hidden = !show;
      if (!show) { if (!$("vaSheet").hidden) close(); state.greeted = false; state.elder = -1; return; }
      if (state.elder !== V().idx()) { // a different elder: use their own language, task list and greeting
        state.elder = V().idx(); state.lang = V().lang(); state.greeted = false; state.awaitingTask = false;
        renderLangs(); syncTasks();
      }
      renderTasks();
    },
  };
  window.addEventListener("online", syncTasks);
  if (synth && synth.onvoiceschanged !== undefined) synth.onvoiceschanged = () => {};
})();
