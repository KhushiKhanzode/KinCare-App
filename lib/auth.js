// Phone-number login: OTP -> long-lived session. Nothing secret is stored in plain text.
const crypto = require('crypto');
const MIN = 60000, DAY = 86400000, SESSION_DAYS = 90;
const E = (status, message) => Object.assign(new Error(message), { status });

module.exports = function (db, sms, { dev }) {
  let secret = process.env.SECRET || (db.prepare("SELECT v FROM meta WHERE k='secret'").get() || {}).v;
  if (!secret) { secret = crypto.randomBytes(32).toString('hex'); db.prepare("INSERT INTO meta(k,v) VALUES('secret',?)").run(secret); }
  const mac = (s) => crypto.createHmac('sha256', secret).update(s).digest('hex');
  const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
  const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
  const okPhone = (p) => /^\d{10}$/.test(String(p));

  // 1) send a 6-digit code (same reply whether or not the number is registered, so numbers cannot be probed)
  async function sendOtp(phone, ip) {
    if (!okPhone(phone)) throw E(400, 'Enter a valid 10-digit mobile number.');
    const now = Date.now(), n = (sql, ...a) => db.prepare(sql).get(...a).n;
    const last = db.prepare('SELECT MAX(at) a FROM otp_sends WHERE phone=?').get(phone).a;
    if (last && now - last < 30000) throw E(429, 'Please wait 30 seconds before asking for another code.');
    if (n('SELECT COUNT(*) n FROM otp_sends WHERE phone=? AND at>?', phone, now - 10 * MIN) >= 4) throw E(429, 'Too many codes requested. Try again in 10 minutes.');
    if (n('SELECT COUNT(*) n FROM otp_sends WHERE ip=? AND at>?', ip, now - 60 * MIN) >= 30) throw E(429, 'Too many requests from this device. Try again later.');
    const code = String(crypto.randomInt(100000, 1000000));
    const r = await sms.sendOtp(phone, code);
    if (r === 'none' && !dev) throw E(503, 'SMS is not configured on the server.');
    if (r === 'failed') throw E(502, 'Could not send the SMS. Please try again.');
    db.prepare('INSERT INTO otp_sends(phone,ip,at) VALUES(?,?,?)').run(phone, ip, now);
    db.prepare(`INSERT INTO otps(phone,code_hash,expires,attempts) VALUES(?,?,?,0)
      ON CONFLICT(phone) DO UPDATE SET code_hash=excluded.code_hash, expires=excluded.expires, attempts=0`).run(phone, mac(phone + ':' + code), now + 5 * MIN);
    return r === 'none' ? { devOtp: code } : {}; // devOtp only when no SMS gateway AND not NODE_ENV=production
  }

  // 2) check the code. Returns a signed "proof" that this person owns the number (valid 10 minutes).
  function verifyOtp(phone, code) {
    const row = db.prepare('SELECT * FROM otps WHERE phone=?').get(phone), now = Date.now();
    if (!row || row.expires < now) throw E(400, 'That code has expired. Ask for a new one.');
    if (row.attempts >= 5) { db.prepare('DELETE FROM otps WHERE phone=?').run(phone); throw E(429, 'Too many wrong attempts. Ask for a new code.'); }
    if (!same(row.code_hash, mac(phone + ':' + String(code).trim()))) {
      db.prepare('UPDATE otps SET attempts=attempts+1 WHERE phone=?').run(phone); throw E(400, 'That code is not correct.');
    }
    db.prepare('DELETE FROM otps WHERE phone=?').run(phone);
    const exp = now + 10 * MIN; return `${phone}.${exp}.${mac('proof:' + phone + '.' + exp)}`;
  }
  // when the code check is switched off, a signed proof is handed out for the number without a code
  const proofFor = (phone) => { if (!okPhone(phone)) throw E(400, 'Enter a valid 10-digit mobile number.'); const exp = Date.now() + 10 * MIN; return `${phone}.${exp}.${mac('proof:' + phone + '.' + exp)}`; };
  const proofPhone = (p) => { const [ph, exp, sig] = String(p || '').split('.'); return okPhone(ph) && +exp > Date.now() && sig && same(sig, mac('proof:' + ph + '.' + exp)) ? ph : null; };

  // every care circle this phone number belongs to
  const peopleFor = (phone) => db.prepare(`SELECT p.id, p.role, p.name, p.circle_id,
      (SELECT group_concat(name, ' & ') FROM people WHERE circle_id=p.circle_id AND role='elder') AS elder_name
      FROM people p WHERE p.phone=? ORDER BY p.last_login DESC, p.name`).all(phone);

  // 3) sessions: the phone keeps its token, so login is needed only once (90 days, renewed while in use)
  function newSession(personId) {
    const t = crypto.randomBytes(32).toString('hex'), now = Date.now();
    const first = !db.prepare('SELECT joined FROM people WHERE id=?').get(personId).joined;
    db.prepare('INSERT INTO sessions(token_hash,person_id,created,expires) VALUES(?,?,?,?)').run(sha(t), personId, now, now + SESSION_DAYS * DAY);
    db.prepare('UPDATE people SET last_login=?, joined=1 WHERE id=?').run(now, personId);
    return { token: t, first };
  }
  function sessionPerson(t) {
    if (!t) return null;
    const h = sha(String(t)), now = Date.now();
    const p = db.prepare('SELECT p.*, s.expires AS sx FROM sessions s JOIN people p ON p.id=s.person_id WHERE s.token_hash=?').get(h);
    if (!p) return null;
    if (p.sx < now) { db.prepare('DELETE FROM sessions WHERE token_hash=?').run(h); return null; }
    if (p.sx - now < (SESSION_DAYS - 30) * DAY) db.prepare('UPDATE sessions SET expires=? WHERE token_hash=?').run(now + SESSION_DAYS * DAY, h);
    return p;
  }
  const dropSession = (t) => t && db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(String(t)));
  setInterval(() => { const n = Date.now();
    db.prepare('DELETE FROM otps WHERE expires<?').run(n); db.prepare('DELETE FROM sessions WHERE expires<?').run(n);
    db.prepare('DELETE FROM otp_sends WHERE at<?').run(n - DAY); }, 30 * MIN).unref();

  return { sendOtp, verifyOtp, proofFor, proofPhone, peopleFor, newSession, sessionPerson, dropSession, okPhone };
};
