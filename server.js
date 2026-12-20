// KinCare backend: many families, phone-number (OTP) login, role-based access. Node 22.13+ , no npm install.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');
try { for (const l of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) { const m = l.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/); if (m && !l.trim().startsWith('#') && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ''); } } catch (e) {}
const PORT = process.env.PORT || 3000, PROD = process.env.NODE_ENV === 'production', TZ = process.env.TZ_NAME || 'Asia/Kolkata';
const db = require('./lib/db').open(process.env.DB_FILE || path.join(__dirname, 'data', 'carecircle.db'));
const remind = require('./lib/reminders'), sms = require('./lib/sms'), auth = require('./lib/auth')(db, sms, { dev: !PROD });

const MAX_MEMBERS = 10;
// Mobile-number code check: OFF by default (anyone who knows a number can log in as it). Set REQUIRE_OTP=1 to switch it back on.
const OTP_REQ = process.env.REQUIRE_OTP === '1';
const E = (status, message) => Object.assign(new Error(message), { status });
const rnd = () => crypto.randomBytes(12).toString('hex');
const newCode = () => crypto.randomBytes(9).toString('base64url');
const stamp = () => new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) + '  ';
const str = (v, n) => String(v ?? '').trim().slice(0, n);
const NAME = /^[A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F .'-]{1,49}$/;
const tx = (f) => { db.exec('BEGIN'); try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
const lan = () => { if (process.env.HOST_IP) return process.env.HOST_IP; const c = [];
  for (const [n, l] of Object.entries(os.networkInterfaces())) for (const i of l)
    if ((i.family === 'IPv4' || i.family === 4) && !i.internal && !/virtual|vbox|vmware|vethernet|wsl|docker|hyper/i.test(n) && !i.address.startsWith('192.168.56.')) c.push([/wi-?fi|wlan/i.test(n) ? 0 : 1, i.address]);
  c.sort((a, b) => a[0] - b[0]); return c.length ? c[0][1] : 'localhost'; };

// ---------- owner page (see all families and logins). Needs the owner key. ----------
const OWNER_KEY = process.env.OWNER_KEY || (PROD ? '' : (() => { let k = (db.prepare("SELECT v FROM meta WHERE k='owner_key'").get() || {}).v;
  if (!k) { k = crypto.randomBytes(6).toString('hex'); db.prepare("INSERT INTO meta(k,v) VALUES('owner_key',?)").run(k); } return k; })());
const ownerFails = new Map();
function ownerData() {
  const circles = db.prepare('SELECT * FROM circles ORDER BY created_at').all(), ps = db.prepare('SELECT * FROM people ORDER BY circle_id, idx').all();
  const docs = db.prepare('SELECT * FROM doctors ORDER BY id').all(), sess = db.prepare('SELECT person_id, COUNT(*) n FROM sessions WHERE expires>? GROUP BY person_id').all(Date.now());
  const sc = Object.fromEntries(sess.map((x) => [x.person_id, x.n]));
  const families = circles.map((c) => { const els = ps.filter((p) => p.circle_id === c.id && p.role === 'elder').sort((a, b) => b.idx - a.idx), tl = JSON.parse(c.tasks);
    return { id: c.id, elder: els.map((e) => e.name).join(' and '), elders: els.length, voiceTasks: tl.filter((t) => t.voice).slice(-8).map((t) => ({ text: t.title, time: t.time, elder: (els[t.elder || 0] || {}).name })), created: c.created_at, tasks: tl.length, pendingSwaps: JSON.parse(c.swaps).filter((x) => x.state === 'pending').length,
      people: ps.filter((p) => p.circle_id === c.id).map((p) => ({ role: p.role, name: p.name, phone: p.phone, rel: p.rel, lang: p.lang, joined: !!p.joined, invited: !!p.invited, lastLogin: p.last_login, loggedInDevices: sc[p.id] || 0 })),
      doctors: docs.filter((d) => d.circle_id === c.id).map((d) => ({ name: d.name, spec: d.spec, clinic: d.clinic, phone: d.phone })) }; });
  return { summary: { families: circles.length, elders: ps.filter((p) => p.role === 'elder').length, people: ps.length, joined: ps.filter((p) => p.joined).length, loggedInDevices: sess.reduce((a, x) => a + x.n, 0) }, families };
}

const baseUrl = (req) => { const h = req.headers.host || '', proto = req.headers['x-forwarded-proto'] || SCHEME;
  return process.env.PUBLIC_URL || (/^(localhost|127\.)/.test(h) ? `${SCHEME}://${lan()}:${PORT}` : `${proto}://${h}`); };
const joinLink = (req, cid) => baseUrl(req) + '/?join=' + circleRow(cid).join_code;


// ---------- task reminders: every minute, SMS each person whose task is coming up ----------
// A task can have an optional date and a "remind me" lead time (see lib/reminders.js). The reminder goes to whoever
// is doing the task right now (the owner, or the person covering for them after a swap).
let remBusy = false;
async function sendReminders() {
  if (remBusy) return; remBusy = true;
  try {
    const now = remind.localParts(Date.now(), TZ);
    for (const c of db.prepare('SELECT id, tasks FROM circles').all()) {
      let tl; try { tl = JSON.parse(c.tasks); } catch (e) { continue; }
      let ps = null;
      for (const t of tl) {
        const d = remind.due(t, now); if (!d) continue;
        const who = t.temp != null ? t.temp : t.owner;
        ps = ps || people(c.id);
        // the person doing the task; an appointment nobody has taken yet reminds every member of the circle
        const targets = who != null ? ps.filter((p) => p.role !== 'elder' && p.idx === who)
          : t.appt ? ps.filter((p) => p.role !== 'elder' && (p.joined || p.role === 'admin')) : [];
        for (const person of targets) {
          // claim this reminder first, so it can never be sent twice
          const r = db.prepare('INSERT OR IGNORE INTO reminders(circle_id,task_id,person_idx,fire_key,sent_at) VALUES(?,?,?,?,?)').run(c.id, String(t.id), person.idx, d.key, Date.now());
          if (!r.changes) continue;
          const el = ps.find((p) => p.role === 'elder' && p.idx === -((t.elder || 0) + 1));
          const out = await sms.smsAll([person.phone], remind.message(person.name, t, el && el.name, d.day, now.date));
          addLog(c.id, `⏰ Reminder for ${person.name}: ${str(t.title, 60)} at ${t.time}${out.sent ? ' (SMS sent)' : ' (shown in app, SMS not sent)'}`);
        }
      }
    }
    db.prepare('DELETE FROM reminders WHERE sent_at<?').run(Date.now() - 45 * 86400000);
  } catch (e) { console.error('Reminder check failed:', e.message); }
  remBusy = false;
}

// ---------- circle data ----------
const circleRow = (cid) => db.prepare('SELECT * FROM circles WHERE id=?').get(cid);
const people = (cid) => db.prepare('SELECT * FROM people WHERE circle_id=? ORDER BY idx').all(cid);
function addLog(cid, line) { const c = circleRow(cid), l = JSON.parse(c.log); l.unshift(stamp() + line);
  db.prepare('UPDATE circles SET log=?, rev=rev+1 WHERE id=?').run(JSON.stringify(l.slice(0, 300)), cid); }
// Each person only receives what their role allows: phone numbers + health notes go to the admin only.
function view(cid, me) {
  const c = circleRow(cid), rows = people(cid), admin = me.role === 'admin';
  const pub = (r) => { const o = { name: r.name, rel: r.rel, avail: r.avail, prefs: JSON.parse(r.prefs), invited: !!r.invited, joined: !!r.joined }; if (admin) o.phone = r.phone; return o; };
  const all = rows.filter((r) => r.role === 'elder').sort((a, b) => b.idx - a.idx);
  const mk = (r) => { const o = { ...pub(r), k: -r.idx - 1, age: r.age, gender: r.gender, lang: r.lang, mob: r.mob }; if (admin) { o.cond = r.cond; o.allergy = r.allergy; } return o; };
  const elders = (me.role === 'elder' ? all.filter((r) => r.id === me.id) : all).map(mk), eIdx = me.role === 'elder' ? -me.idx - 1 : 0;
  return { rev: c.rev, elder: elders[0], elders, eIdx, members: rows.filter((r) => r.role !== 'elder').map(pub),
    doctors: me.role === 'elder' ? [] : db.prepare('SELECT id,name,spec,clinic,phone FROM doctors WHERE circle_id=? ORDER BY id').all(cid),
    appts: me.role === 'elder' ? [] : db.prepare('SELECT id,doctor_id,elder,date,session,time,purpose,status FROM appointments WHERE circle_id=? ORDER BY date,time,id').all(cid),
    // medical documents are for the primary caregiver only; the list holds no file data, a file is fetched only when it is opened
    documents: admin ? db.prepare('SELECT id,elder,title,category,doc_date,filename,mime,size,created_at FROM documents WHERE circle_id=? ORDER BY created_at DESC,id DESC').all(cid) : [],
    tasks: JSON.parse(c.tasks), swaps: JSON.parse(c.swaps), log: JSON.parse(c.log), me: me.role === 'elder' ? 'e' : me.idx };
}
function createCircle(b) {
  const phone = auth.proofPhone(b.proof);
  if (!phone) throw E(401, 'Please verify your mobile number first.');
  const els = Array.isArray(b.elders) && b.elders.length ? b.elders : [b.elder || {}], ms = Array.isArray(b.members) ? b.members : [];
  if (els.length > 5) throw E(400, 'A care circle can have up to 5 elders.');
  if (ms.length < 1 || ms.length > MAX_MEMBERS) throw E(400, 'Add the primary caregiver to create a care circle.');
  if (str(ms[0].phone, 10) !== phone) throw E(403, 'The verified number must be the primary caregiver’s number.');
  const phones = [...els.map((e) => e.phone), ...ms.map((m) => m.phone)].map((p) => str(p, 10));
  if (!phones.every(auth.okPhone) || new Set(phones).size !== phones.length) throw E(400, 'Every person needs a different 10-digit mobile number.');
  if (![...els, ...ms].every((p) => NAME.test(str(p.name, 50)))) throw E(400, 'Please enter valid names.');
  if (!els.every((e) => Number.isInteger(+e.age) && +e.age >= 1 && +e.age <= 120)) throw E(400, 'Enter a valid age.');
  const cid = rnd(), now = Date.now(), tasks = Array.isArray(b.tasks) ? b.tasks.slice(0, 100) : [];
  const ins = db.prepare(`INSERT INTO people(id,circle_id,role,idx,name,phone,rel,avail,prefs,age,gender,lang,mob,cond,allergy,invited,joined)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const adminId = rnd();
  tx(() => {
    db.prepare('INSERT INTO circles(id,tasks,log,created_at,join_code) VALUES(?,?,?,?,?)').run(cid, JSON.stringify(tasks), JSON.stringify([stamp() + 'Care circle created for ' + els.map((e) => str(e.name, 50)).join(' and ')]), now, newCode());
    ms.forEach((m, i) => ins.run(i ? rnd() : adminId, cid, i ? 'member' : 'admin', i, str(m.name, 50), str(m.phone, 10), str(m.rel, 30) || 'Primary caregiver', str(m.avail, 30) || 'Anytime',
      JSON.stringify((Array.isArray(m.prefs) ? m.prefs : []).slice(0, 10).map((x) => str(x, 10))), null, null, null, null, null, null, i ? 0 : 1, 0));
    els.forEach((el, i) => ins.run(rnd(), cid, 'elder', -(i + 1), str(el.name, 50), phones[i], null, null, '[]', +el.age, str(el.gender, 10), str(el.lang, 30), str(el.mob, 40), str(el.cond, 500), str(el.allergy, 200), 0, 0));
    (Array.isArray(b.doctors) ? b.doctors : []).slice(0, 3).forEach((d) => db.prepare('INSERT INTO doctors(circle_id,name,spec,clinic,phone,addr,appt) VALUES(?,?,?,?,?,?,?)')
      .run(cid, str(d.name, 60), str(d.spec, 40), str(d.clinic, 80), str(d.phone, 10), str(d.addr, 120), str(d.appt, 20)));
  });
  return adminId;
}
function startSession(pid) { // creates the login session; the first login counts as "joined"
  const { token, first } = auth.newSession(pid), p = db.prepare('SELECT * FROM people WHERE id=?').get(pid);
  if (first) addLog(p.circle_id, p.name + ' joined the care circle'); return token;
}

// ================= EMERGENCY SOS (live alerts are kept in memory) =================
const SOS = {}, streams = new Map();
const pubAlert = (a) => a && { id: a.id, elderName: a.elderName, phone: a.phone, loc: a.loc, time: a.time, status: a.status, responders: a.responders, sms: a.sms };
const activeSos = (cid) => { const a = SOS[cid]; return a && a.status === 'active' && Date.now() - a.time < 30 * 60000 ? a : null; };
const emit = (cid, type, a) => { for (const l of streams.get(cid) || []) l.res.write('data: ' + JSON.stringify({ type, alert: pubAlert(a) }) + '\n\n'); };
const familyOnline = (cid) => [...(streams.get(cid) || [])].filter((l) => l.me !== 'e').length;
const familyPhones = (cid) => people(cid).filter((p) => p.role !== 'elder').map((p) => p.phone);

const FILES = { '/': 'index.html', '/index.html': 'index.html', '/style.css': 'style.css', '/app.js': 'app.js', '/sos.js': 'sos.js', '/voice.js': 'voice.js', '/family-alerts.js': 'family-alerts.js', '/qrcode.min.js': 'qrcode.min.js', '/sw.js': 'sw.js', '/owner': 'owner.html',
  '/manifest.json': 'manifest.json', '/icon-192.png': 'icon-192.png', '/icon-512.png': 'icon-512.png', '/icon-512.jpg': 'icon-512.jpg', '/apple-touch-icon.png': 'apple-touch-icon.png', '/favicon-32.png': 'favicon-32.png' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/manifest+json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg' };
// Static files: read once, gzipped once, kept in memory, re-read only if the file changes. Browsers revalidate with an ETag (a tiny 304 reply).
const zlib = require('zlib'), assets = new Map();
function asset(f) { const fp = path.join(__dirname, f), m = fs.statSync(fp).mtimeMs; let c = assets.get(f);
  if (!c || c.m !== m) { const raw = fs.readFileSync(fp); c = { m, raw, gz: zlib.gzipSync(raw, { level: 9 }), etag: '"' + crypto.createHash('sha1').update(raw).digest('base64url').slice(0, 20) + '"' }; assets.set(f, c); } return c; }
function sendAsset(req, res, f) { const a = asset(f), gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '') && !/^image\//.test(TYPES[path.extname(f)]); // images are already compressed
  const ext = path.extname(f), h = { 'Content-Type': TYPES[ext], 'Cache-Control': 'no-cache', ETag: a.etag, Vary: 'Accept-Encoding', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
  if (req.headers['if-none-match'] === a.etag) { res.writeHead(304, h); return res.end(); }
  if (gz) h['Content-Encoding'] = 'gzip'; const body = gz ? a.gz : a.raw; h['Content-Length'] = body.length; res.writeHead(200, h); res.end(body); }
const body = (req) => new Promise((ok, no) => { let b = '', n = 0;
  req.on('data', (d) => { n += d.length; if (n > 1e6) { no(E(413, 'Request too large')); req.destroy(); } else b += d; });
  req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch (e) { no(E(400, 'Bad request')); } }); });

// Uploads of medical documents are sent as the raw file (not JSON), so they get their own reader with its own size limit.
const MAX_DOC = 8 * 1024 * 1024, MAX_DOCS = 60;
const DOC_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const DOC_CATS = ['Prescription', 'Lab report', 'Scan / X-ray', 'Discharge summary', 'Insurance / Bill', 'Vaccination', 'Other'];
const SESSIONS = ['Morning', 'Afternoon', 'Evening'], APPT_STATUS = ['upcoming', 'done', 'cancelled'];
// Every appointment also appears on the task board as "Hospital visit – <doctor>", dated on the appointment day.
// If nobody has taken the task, the reminder goes to every member of the circle (see sendReminders).
const SESSION_TIME = { Morning: '09:00', Afternoon: '12:00', Evening: '16:00' };
function syncApptTask(cid, apptId, a, docName) {   // a = null removes the task
  let tl; try { tl = JSON.parse(circleRow(cid).tasks); } catch (e) { tl = []; }
  const i = tl.findIndex((t) => t.appt === apptId);
  if (!a || a.status === 'cancelled') { if (i < 0) return; tl.splice(i, 1); }
  else {
    const f = { cat: 'hosp', icon: '🏥', title: str('Hospital visit – ' + docName, 80), elder: a.elder, date: a.date, time: a.time || SESSION_TIME[a.session] || '09:00',
      rep: 'One-time', remind: 60, today: a.status === 'done' ? 'done' : 'pending', appt: apptId };
    if (i >= 0) tl[i] = { ...tl[i], ...f }; else tl.push({ id: Date.now(), owner: null, backup: null, temp: null, changed: null, ...f });
  }
  db.prepare('UPDATE circles SET tasks=? WHERE id=?').run(JSON.stringify(tl.slice(0, 200)), cid);
}
const magicOk = (m, b) => m === 'application/pdf' ? b.subarray(0, 4).toString('latin1') === '%PDF'
  : m === 'image/jpeg' ? b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
  : m === 'image/png' ? b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  : b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP';
const rawBody = (req, max) => new Promise((ok, no) => { const ch = []; let n = 0;
  if (+req.headers['content-length'] > max) return no(E(413, 'This file is too large. The limit is ' + (max >> 20) + ' MB.'));
  req.on('data', (d) => { n += d.length; if (n > max) { no(E(413, 'This file is too large. The limit is ' + (max >> 20) + ' MB.')); req.destroy(); } else ch.push(d); });
  req.on('end', () => ok(Buffer.concat(ch))); req.on('error', no); });
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + 'T00:00:00Z'));

const TLS_KEY = process.env.HTTPS_KEY || path.join(__dirname, 'certs', 'key.pem'), TLS_CERT = process.env.HTTPS_CERT || path.join(__dirname, 'certs', 'cert.pem');
const SECURE = fs.existsSync(TLS_KEY) && fs.existsSync(TLS_CERT), SCHEME = SECURE ? 'https' : 'http'; // https is needed for the microphone on phones
const mk = (h) => SECURE ? require('https').createServer({ key: fs.readFileSync(TLS_KEY), cert: fs.readFileSync(TLS_CERT) }, h) : http.createServer(h);
mk(async (req, res) => {
  const u = new URL(req.url, 'http://x'), send = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff' }); res.end(JSON.stringify(o)); };
  const ip = (process.env.TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || String(req.socket.remoteAddress).replace('::ffff:', '');
  if (FILES[u.pathname]) return sendAsset(req, res, FILES[u.pathname]);
  if (!u.pathname.startsWith('/api/')) return send(404, { error: 'Not found' });
  try {
    const P = u.pathname, POST = req.method === 'POST', b = POST && P !== '/api/documents' ? await body(req) : {}, tok = req.headers['x-token'] || b.token || u.searchParams.get('t');
    if (P === '/api/ping') return send(200, { ok: 1, otp: OTP_REQ });
    if (P !== '/api/state' && !P.startsWith('/api/sos/stream')) console.log(new Date().toLocaleTimeString(), req.method, P, ip);

    if (P === '/api/owner/data') { // health notes and tokens are never included here
      if (!PROD && !process.env.TRUST_PROXY && /^(127\.0\.0\.1|::1)$/.test(ip)) return send(200, ownerData()); // on your own computer in test mode: no key needed
      const k = String(req.headers['x-owner-key'] || ''), f = ownerFails.get(ip) || { n: 0, t: Date.now() };
      if (Date.now() - f.t > 15 * 60000) { f.n = 0; f.t = Date.now(); }
      if (!OWNER_KEY || f.n >= 10) throw E(OWNER_KEY ? 429 : 404, OWNER_KEY ? 'Too many tries. Wait 15 minutes.' : 'Not found');
      const a = Buffer.from(k), b2 = Buffer.from(OWNER_KEY);
      if (a.length !== b2.length || !crypto.timingSafeEqual(a, b2)) { f.n++; ownerFails.set(ip, f); throw E(401, 'Wrong owner key.'); }
      return send(200, ownerData());
    }

    // ---------- login (no session needed) ----------
    if (P === '/api/auth/otp' && POST) { if (!OTP_REQ) return send(200, { ok: true, noOtp: true }); return send(200, { ok: true, ...(await auth.sendOtp(str(b.phone, 10), ip)) }); }
    if (P === '/api/auth/verify' && POST) {
      const phone = str(b.phone, 10); if (!auth.okPhone(phone)) throw E(400, 'Enter a valid 10-digit mobile number.');
      const proof = OTP_REQ ? auth.verifyOtp(phone, b.code) : auth.proofFor(phone); if (b.intent === 'signup') return send(200, { proof });
      const list = auth.peopleFor(phone);
      if (list.length === 1) return send(200, { token: startSession(list[0].id), proof });
      return send(200, { proof, choices: list.map((p) => ({ id: p.id, name: p.name, role: p.role, elderName: p.elder_name })) }); // empty = no circle yet; several = let the person pick
    }
    if (P === '/api/auth/pick' && POST) {
      const phone = auth.proofPhone(b.proof); if (!phone) throw E(401, 'Your code has expired. Please log in again.');
      const p = db.prepare('SELECT id FROM people WHERE id=? AND phone=?').get(String(b.personId || ''), phone); if (!p) throw E(404, 'Not found.');
      return send(200, { token: startSession(p.id) });
    }
    if (P === '/api/auth/logout' && POST) { auth.dropSession(tok); return send(200, { ok: true }); }
    if (P === '/api/circle' && POST) return send(200, { token: startSession(createCircle(b)) });

    // ---------- joining a family by QR / link (no session yet; the phone number is proved with an OTP) ----------
    if (P === '/api/join/info' && req.method === 'GET') {
      const c = db.prepare('SELECT id FROM circles WHERE join_code=?').get(str(u.searchParams.get('code'), 40)); if (!c) throw E(404, 'This invite link is not valid any more. Ask your family for a new one.');
      const ps = people(c.id), adm = ps.find((p) => p.role === 'admin');
      return send(200, { elders: ps.filter((p) => p.role === 'elder').map((p) => p.name), admin: adm && adm.name, full: ps.filter((p) => p.role !== 'elder').length >= MAX_MEMBERS });
    }
    if (P === '/api/join' && POST) {
      const c = db.prepare('SELECT id FROM circles WHERE join_code=?').get(str(b.code, 40)); if (!c) throw E(404, 'This invite link is not valid any more. Ask your family for a new one.');
      const phone = auth.proofPhone(b.proof); if (!phone) throw E(401, 'Please verify your mobile number first.');
      const ps = people(c.id), old = ps.find((p) => p.phone === phone);
      if (old) return send(200, { token: startSession(old.id), already: true }); // already in this family: just sign them in
      const name = str(b.name, 50), rel = str(b.rel, 30);
      if (!NAME.test(name)) throw E(400, 'Please enter your name (letters only).');
      if (!rel) throw E(400, 'Please choose how you are related.');
      const pid = rnd();
      tx(() => { const mem = people(c.id).filter((p) => p.role !== 'elder'); if (mem.length >= MAX_MEMBERS) throw E(400, 'This care circle is full.');
        db.prepare(`INSERT INTO people(id,circle_id,role,idx,name,phone,rel,avail,prefs,invited,joined) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
          .run(pid, c.id, 'member', Math.max(...mem.map((p) => p.idx)) + 1, name, phone, rel, 'Anytime', '[]', 1, 0); });
      addLog(c.id, '📲 ' + name + ' joined by QR and is now an emergency contact');
      return send(200, { token: startSession(pid) });
    }

    // ---------- everything below needs a logged-in session ----------
    const me = auth.sessionPerson(tok); if (!me) throw E(401, 'Please log in again.');
    const cid = me.circle_id, admin = me.role === 'admin', elder = me.role === 'elder', meKey = elder ? 'e' : me.idx;
    if (P === '/api/state' && req.method === 'GET') { const v = view(cid, me); if (admin) v.joinLink = joinLink(req, cid); return send(200, v); }
    if (P === '/api/state' && POST) { // the elder may only add to the log
      const log = Array.isArray(b.log) ? b.log.slice(0, 300).map((x) => str(x, 300)) : null;
      if (!elder && (!Array.isArray(b.tasks) || !Array.isArray(b.swaps))) throw E(400, 'Bad request');
      if (!elder) db.prepare('UPDATE circles SET tasks=?, swaps=? WHERE id=?').run(JSON.stringify(b.tasks.slice(0, 200).map(remind.cleanTask)), JSON.stringify(b.swaps.slice(0, 500)), cid);
      if (log) db.prepare('UPDATE circles SET log=? WHERE id=?').run(JSON.stringify(log), cid);
      db.prepare('UPDATE circles SET rev=rev+1 WHERE id=?').run(cid); return send(200, { rev: circleRow(cid).rev });
    }
    if (P === '/api/join/reset' && POST) { // old QR codes stop working (use if the link was shared by mistake)
      if (!admin) throw E(403, 'Only the primary caregiver can change the invite link.');
      db.prepare('UPDATE circles SET join_code=? WHERE id=?').run(newCode(), cid); addLog(cid, 'Invite link was renewed');
      return send(200, { joinLink: joinLink(req, cid) });
    }
    if (P === '/api/invite' && POST) { // optional SMS nudge; the person logs in with their own number, no personal link needed
      if (!admin) throw E(403, 'Only the primary caregiver can invite people.');
      const kk = String(b.k), t = people(cid).find((p) => (kk[0] === 'e' ? p.role === 'elder' && p.idx === -(+kk.slice(1)) - 1 : p.role === 'member' && p.idx === +kk));
      if (!t) throw E(400, 'Cannot invite this person.');
      const h = req.headers.host || '', proto = req.headers['x-forwarded-proto'] || SCHEME;
      const link = process.env.PUBLIC_URL || (/^(localhost|127\.)/.test(h) ? `${SCHEME}://${lan()}:${PORT}` : `${proto}://${h}`);
      const text = `${me.name} added you to the care circle for ${people(cid).filter((p) => p.role === 'elder').map((p) => p.name).join(' and ')} on KinCare. Open ${link} and log in with this mobile number.`;
      db.prepare('UPDATE people SET invited=1 WHERE id=?').run(t.id); addLog(cid, 'Invite sent to ' + t.name);
      return send(200, { link, text, sms: await sms.smsAll([t.phone], text) });
    }

    // ---------- more elders in the same family (admin) ----------
    if (P === '/api/elders' && POST) {
      if (!admin) throw E(403, 'Only the primary caregiver can add an elder.');
      const e = b.elder || {}, ex = people(cid), n = ex.filter((p) => p.role === 'elder').length, ph = str(e.phone, 10);
      if (n >= 5) throw E(400, 'A care circle can have up to 5 elders.');
      if (!NAME.test(str(e.name, 50))) throw E(400, 'Please enter a valid name.');
      if (!Number.isInteger(+e.age) || +e.age < 1 || +e.age > 120) throw E(400, 'Enter a valid age.');
      if (!auth.okPhone(ph) || ex.some((p) => p.phone === ph)) throw E(400, 'Enter a 10-digit number that is not already used in this family.');
      const tl = JSON.parse(circleRow(cid).tasks), add = (Array.isArray(b.tasks) ? b.tasks : []).slice(0, 20).map((t, i) => ({ ...t, id: Date.now() + i, elder: n }));
      tx(() => {
        db.prepare(`INSERT INTO people(id,circle_id,role,idx,name,phone,rel,avail,prefs,age,gender,lang,mob,cond,allergy,invited,joined) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
          .run(rnd(), cid, 'elder', -(n + 1), str(e.name, 50), ph, null, null, '[]', +e.age, str(e.gender, 10), str(e.lang, 30), str(e.mob, 40), str(e.cond, 500), str(e.allergy, 200), 0, 0);
        db.prepare('UPDATE circles SET tasks=? WHERE id=?').run(JSON.stringify(tl.concat(add)), cid);
      });
      addLog(cid, str(e.name, 50) + ' was added as an elder'); return send(200, { ok: true, k: n });
    }

    // ---------- doctors and their appointments (admin manages; other family members can only view) ----------
    const needAdmin = () => { if (!admin) throw E(403, 'Only the primary caregiver can change this.'); };
    const eldersN = () => people(cid).filter((p) => p.role === 'elder').length;
    if (P === '/api/doctors' && POST) {
      needAdmin();
      const name = str(b.name, 50), phone = str(b.phone, 10);
      if (!NAME.test(name)) throw E(400, 'Enter the doctor’s name (letters only).');
      if (!auth.okPhone(phone)) throw E(400, 'Enter the doctor’s 10-digit mobile number.');
      const spec = str(b.spec, 40), clinic = str(b.clinic, 80);
      if (b.id) { const r = db.prepare('UPDATE doctors SET name=?,spec=?,clinic=?,phone=? WHERE id=? AND circle_id=?').run(name, spec, clinic, phone, +b.id, cid); if (!r.changes) throw E(404, 'Doctor not found.'); addLog(cid, '🩺 Doctor details updated: ' + name); }
      else { if (db.prepare('SELECT COUNT(*) n FROM doctors WHERE circle_id=?').get(cid).n >= 30) throw E(400, 'You can store up to 30 doctors.');
        db.prepare('INSERT INTO doctors(circle_id,name,spec,clinic,phone) VALUES(?,?,?,?,?)').run(cid, name, spec, clinic, phone); addLog(cid, '🩺 Doctor added: ' + name); }
      return send(200, { ok: true });
    }
    if (P === '/api/doctors/delete' && POST) {
      needAdmin(); const d = db.prepare('SELECT name FROM doctors WHERE id=? AND circle_id=?').get(+b.id, cid); if (!d) throw E(404, 'Doctor not found.');
      db.prepare('SELECT id FROM appointments WHERE doctor_id=? AND circle_id=?').all(+b.id, cid).forEach((x) => syncApptTask(cid, x.id, null));
      db.prepare('DELETE FROM doctors WHERE id=? AND circle_id=?').run(+b.id, cid); addLog(cid, '🩺 Doctor removed: ' + d.name); return send(200, { ok: true });
    }
    if (P === '/api/appts' && POST) {
      needAdmin();
      const doc = db.prepare('SELECT name FROM doctors WHERE id=? AND circle_id=?').get(+b.doctor_id, cid); if (!doc) throw E(400, 'Choose a doctor.');
      const date = str(b.date, 10), session = str(b.session, 12), time = str(b.time, 5), purpose = str(b.purpose, 120), elderK = Number.isInteger(+b.elder) ? +b.elder : 0;
      if (!isDate(date)) throw E(400, 'Choose the appointment date.');
      if (!SESSIONS.includes(session)) throw E(400, 'Choose a session: morning, afternoon or evening.');
      if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw E(400, 'Enter a valid time.');
      if (elderK < 0 || elderK >= eldersN()) throw E(400, 'Choose the elder for this appointment.');
      const status = APPT_STATUS.includes(b.status) ? b.status : 'upcoming';
      if (b.id) { const r = db.prepare('UPDATE appointments SET doctor_id=?,elder=?,date=?,session=?,time=?,purpose=?,status=? WHERE id=? AND circle_id=?').run(+b.doctor_id, elderK, date, session, time, purpose, status, +b.id, cid); if (!r.changes) throw E(404, 'Appointment not found.'); syncApptTask(cid, +b.id, { elder: elderK, date, session, time, status }, doc.name); addLog(cid, `📅 Appointment changed: ${doc.name}, ${date}, ${session.toLowerCase()}`); }
      else { if (db.prepare('SELECT COUNT(*) n FROM appointments WHERE circle_id=?').get(cid).n >= 300) throw E(400, 'Too many appointments saved. Delete old ones first.');
        const ins = db.prepare('INSERT INTO appointments(circle_id,doctor_id,elder,date,session,time,purpose,status) VALUES(?,?,?,?,?,?,?,?)').run(cid, +b.doctor_id, elderK, date, session, time, purpose, status);
        syncApptTask(cid, Number(ins.lastInsertRowid), { elder: elderK, date, session, time, status }, doc.name); addLog(cid, `📅 Appointment booked with ${doc.name}: ${date}, ${session.toLowerCase()}`); }
      return send(200, { ok: true });
    }
    if (P === '/api/appts/status' && POST) {
      needAdmin(); if (!APPT_STATUS.includes(b.status)) throw E(400, 'Bad status.');
      const a = db.prepare('SELECT a.date, a.elder, a.session, a.time, d.name FROM appointments a JOIN doctors d ON d.id=a.doctor_id WHERE a.id=? AND a.circle_id=?').get(+b.id, cid); if (!a) throw E(404, 'Appointment not found.');
      db.prepare('UPDATE appointments SET status=? WHERE id=? AND circle_id=?').run(b.status, +b.id, cid); syncApptTask(cid, +b.id, { ...a, status: b.status }, a.name); addLog(cid, `📅 Appointment with ${a.name} (${a.date}) marked ${b.status}`); return send(200, { ok: true });
    }
    if (P === '/api/appts/delete' && POST) {
      needAdmin(); const a = db.prepare('SELECT a.date, d.name FROM appointments a JOIN doctors d ON d.id=a.doctor_id WHERE a.id=? AND a.circle_id=?').get(+b.id, cid); if (!a) throw E(404, 'Appointment not found.');
      db.prepare('DELETE FROM appointments WHERE id=? AND circle_id=?').run(+b.id, cid); syncApptTask(cid, +b.id, null); addLog(cid, `📅 Appointment with ${a.name} (${a.date}) deleted`); return send(200, { ok: true });
    }

    // ---------- medical documents of the elders (primary caregiver only) ----------
    if (P === '/api/documents' && POST) { // body = the raw file; details travel in headers (URL-encoded)
      needAdmin();
      const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (!DOC_TYPES[mime]) throw E(415, 'Only PDF, JPG, PNG or WEBP files can be stored.');
      const dec = (h, n) => { try { return str(decodeURIComponent(req.headers[h] || ''), n); } catch (e) { return ''; } };
      const title = dec('x-title', 80), cat = dec('x-category', 30), fname = dec('x-filename', 120).replace(/[\\/\r\n"]/g, '_'), dd = dec('x-docdate', 10), elderK = parseInt(req.headers['x-elder'], 10) || 0;
      if (title.length < 2) throw E(400, 'Give the document a name.');
      if (!DOC_CATS.includes(cat)) throw E(400, 'Choose a document type.');
      if (dd && !isDate(dd)) throw E(400, 'Enter a valid document date.');
      if (elderK < 0 || elderK >= eldersN()) throw E(400, 'Choose which elder this belongs to.');
      if (db.prepare('SELECT COUNT(*) n FROM documents WHERE circle_id=?').get(cid).n >= MAX_DOCS) throw E(400, 'You can store up to ' + MAX_DOCS + ' documents. Delete old ones first.');
      const buf = await rawBody(req, MAX_DOC);
      if (!buf.length) throw E(400, 'The file is empty.');
      if (!magicOk(mime, buf)) throw E(400, 'This file does not look like a real ' + DOC_TYPES[mime].toUpperCase() + ' file.');
      const r = db.prepare('INSERT INTO documents(circle_id,elder,title,category,doc_date,filename,mime,size,data,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(cid, elderK, title, cat, dd, fname || ('document.' + DOC_TYPES[mime]), mime, buf.length, buf, Date.now());
      addLog(cid, '📄 Medical document added: ' + title); return send(200, { ok: true, id: Number(r.lastInsertRowid) });
    }
    let m;
    if ((m = P.match(/^\/api\/documents\/(\d+)\/file$/)) && req.method === 'GET') { // the file itself; only the admin of the same family can read it
      needAdmin();
      const d = db.prepare('SELECT filename,mime,data FROM documents WHERE id=? AND circle_id=?').get(+m[1], cid); if (!d) throw E(404, 'Document not found.');
      const buf = Buffer.from(d.data), safe = String(d.filename || 'document').replace(/[^\w.\- ]/g, '_');
      res.writeHead(200, { 'Content-Type': d.mime, 'Content-Length': buf.length, 'Content-Disposition': (u.searchParams.get('dl') ? 'attachment' : 'inline') + '; filename="' + safe + '"',
        'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
      return res.end(buf);
    }
    if (P === '/api/documents/delete' && POST) {
      needAdmin(); const d = db.prepare('SELECT title FROM documents WHERE id=? AND circle_id=?').get(+b.id, cid); if (!d) throw E(404, 'Document not found.');
      db.prepare('DELETE FROM documents WHERE id=? AND circle_id=?').run(+b.id, cid); addLog(cid, '📄 Medical document deleted: ' + d.title); return send(200, { ok: true });
    }

    // ---------- voice assistant (elder only) ----------
    if (P === '/api/voice/task' && POST) { // a task the elder said out loud becomes an open task on the family board
      if (!elder) throw E(403, 'Only an elder can add tasks by voice.');
      const text = str(b.text, 120), vid = str(b.cid, 40); if (text.length < 2) throw E(400, 'Please say or type the task again.');
      const tl = JSON.parse(circleRow(cid).tasks);
      if (!(vid && tl.some((t) => t.cid === vid))) {
        tl.push({ id: Date.now(), elder: -me.idx - 1, cat: '', icon: '🎤', title: text, time: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TZ }),
          rep: 'One-time', owner: null, backup: null, temp: null, today: 'pending', changed: null, voice: true, cid: vid });
        db.prepare('UPDATE circles SET tasks=? WHERE id=?').run(JSON.stringify(tl.slice(-200)), cid); addLog(cid, '🎤 ' + me.name + ' added by voice: ' + text);
      }
      return send(200, { ok: true });
    }
    if (P === '/api/voice/lang' && POST) {
      const l = ['English', 'Hindi', 'Marathi'].find((x) => x === b.lang); if (!elder || !l) throw E(400, 'Bad request');
      db.prepare('UPDATE people SET lang=? WHERE id=?').run(l, me.id); db.prepare('UPDATE circles SET rev=rev+1 WHERE id=?').run(cid); return send(200, { ok: true });
    }

    // ---------- SOS ----------
    const circle = () => ({ elder: people(cid).find((p) => p.role === 'elder') });
    if (P === '/api/sos/stream' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' });
      const l = { res, me: meKey }; if (!streams.has(cid)) streams.set(cid, new Set()); streams.get(cid).add(l);
      res.write('data: ' + JSON.stringify({ type: 'state', alert: pubAlert(activeSos(cid)) }) + '\n\n');
      const ping = setInterval(() => res.write(': ping\n\n'), 20000);
      req.on('close', () => { clearInterval(ping); streams.get(cid) && streams.get(cid).delete(l); }); return;
    }
    if (P === '/api/sos/phones' && elder) { const fam = people(cid).filter((p) => p.role !== 'elder'), ad = fam.find((p) => p.role === 'admin') || fam[0]; // the emergency person is the primary caregiver
      return send(200, { phones: fam.map((m) => ({ name: m.name, phone: '+91' + m.phone })), emergency: ad && { name: ad.name, phone: '+91' + ad.phone } }); }
    if (P === '/api/sos' && POST) {
      if (!elder) throw E(403, 'Only the elder can raise an SOS.');
      const id = String(b.id || ''); if (!/^sos_\d{10,16}$/.test(id)) throw E(400, 'Bad alert id');
      const cur = SOS[cid] && SOS[cid].id === id ? SOS[cid] : activeSos(cid);
      if (cur) return send(200, { ok: true, duplicate: true, sms: cur.sms, online: familyOnline(cid) });
      const el = me, loc = /^-?\d{1,3}(\.\d+)?,-?\d{1,3}(\.\d+)?$/.test(b.loc || '') ? b.loc : null;
      const a = SOS[cid] = { id, elderName: el.name, phone: el.phone, loc, time: Date.now(), status: 'active', responders: [], sms: null };
      addLog(cid, '🚨 ' + el.name + ' held the SOS button. Family alerted'); console.log('\n🚨 SOS from', el.name);
      emit(cid, 'sos', a);
      a.sms = await sms.smsAll(familyPhones(cid).filter((p) => p !== el.phone), `EMERGENCY! ${el.name} needs help now.${loc ? ' Location: https://maps.google.com/?q=' + loc : ''} Call +91${el.phone}. KinCare`);
      return send(200, { ok: true, sms: a.sms, online: familyOnline(cid) });
    }
    const a = SOS[cid], mine = a && a.id === b.id;
    if (P === '/api/sos/cancel' && POST) {
      if (!elder || !mine) return send(200, { ok: true });
      if (a.status === 'active') { a.status = 'cancelled'; addLog(cid, a.elderName + ' cancelled the SOS: is okay'); emit(cid, 'cancel', a);
        if (a.sms && a.sms.sent) await sms.smsAll(familyPhones(cid).filter((p) => p !== a.phone), `${a.elderName} is okay. The emergency alert was cancelled. KinCare`); }
      return send(200, { ok: true });
    }
    if (P === '/api/sos/respond' && POST) {
      if (elder || !mine || a.status !== 'active') return send(200, { ok: true });
      if (!a.responders.includes(me.name)) { a.responders.push(me.name); addLog(cid, me.name + ' is responding to the SOS'); }
      emit(cid, 'respond', a); return send(200, { ok: true });
    }
    if (P === '/api/sos/resolve' && POST) {
      if (elder || !mine || a.status !== 'active') return send(200, { ok: true });
      a.status = 'resolved'; addLog(cid, me.name + ' marked the SOS as handled'); emit(cid, 'resolve', a); return send(200, { ok: true });
    }
    send(404, { error: 'Not found' });
  } catch (e) {
    if (!e.status) console.error(e);
    if (!res.headersSent) send(e.status || 500, { error: e.status ? e.message : 'Something went wrong on the server.' });
  }
}).listen(PORT, '0.0.0.0', () => console.log(`KinCare running (${PROD ? 'production' : 'development'} mode).\n  On this computer: ${SCHEME}://localhost:${PORT}\n  Owner page (all families and logins): ${SCHEME}://localhost:${PORT}/owner  ${OWNER_KEY ? (PROD ? '(key = OWNER_KEY from your environment)' : 'key: ' + OWNER_KEY) : '(disabled: set OWNER_KEY to enable)'}\n  Database: ${process.env.DB_FILE || path.join(__dirname, 'data', 'carecircle.db')}\n  Login codes: ${sms.configured() ? 'sent by SMS' : 'NOT sent (no SMS keys). Codes are printed here and shown on screen for testing.'}`));
setInterval(sendReminders, Number(process.env.REMINDER_CHECK_MS) || 60000);   // task reminders (REMINDER_CHECK_MS is for tests only)
setTimeout(sendReminders, 5000);
