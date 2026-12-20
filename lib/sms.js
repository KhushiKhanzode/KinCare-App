// SMS sending (Twilio or Fast2SMS). With no keys configured, nothing is sent and the caller falls back to dev mode.
const E = process.env;
const twilio = () => E.TWILIO_SID && E.TWILIO_TOKEN && (E.TWILIO_FROM || E.TWILIO_NUMBER);
const configured = () => !!(twilio() || E.FAST2SMS_KEY);

async function twilioSend(to, text) {
  try {
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${E.TWILIO_SID}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: 'Basic ' + Buffer.from(E.TWILIO_SID + ':' + E.TWILIO_TOKEN).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: '+91' + to, From: E.TWILIO_FROM || E.TWILIO_NUMBER, Body: text }) });
    return r.ok ? 'sent' : 'failed';
  } catch (e) { return 'failed'; }
}
async function fast2sms(phones, payload) {
  try {
    const r = await fetch('https://www.fast2sms.com/dev/bulkV2', { method: 'POST',
      headers: { authorization: E.FAST2SMS_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, numbers: phones.join(',') }) });
    const j = await r.json().catch(() => ({}));
    return r.ok && j.return !== false ? 'sent' : 'failed';
  } catch (e) { return 'failed'; }
}

// Login code. Returns 'sent' | 'failed' | 'none' (no gateway configured: code is printed on the server console instead).
async function sendOtp(phone, code) {
  const text = `${code} is your KinCare login code. It is valid for 5 minutes. Do not share it with anyone.`;
  if (twilio()) return twilioSend(phone, text);
  if (E.FAST2SMS_KEY) return fast2sms([phone], { route: E.FAST2SMS_OTP_ROUTE || 'otp', variables_values: code, flash: 0 });
  console.log(`\n  [DEV] Login code for +91${phone}: ${code}   (no SMS gateway configured)\n`);
  return 'none';
}

// Plain message to several phones (SOS alerts, invites).
async function smsAll(phones, text) {
  phones = [...new Set(phones.filter(Boolean))]; const total = phones.length;
  if (twilio()) {
    const r = await Promise.all(phones.map((p) => twilioSend(p, text))), sent = r.filter((x) => x === 'sent').length;
    return { provider: 'twilio', sent, failed: total - sent, total };
  }
  if (E.FAST2SMS_KEY && total) {
    const r = await fast2sms(phones, { route: E.FAST2SMS_ROUTE || 'q', message: text, language: 'english', flash: 0 });
    return { provider: 'fast2sms', sent: r === 'sent' ? total : 0, failed: r === 'sent' ? 0 : total, total };
  }
  console.log('  [SMS NOT SENT: no gateway configured] would send to', phones.map((p) => '+91' + p).join(', '), '\n   ', text);
  return { provider: 'none', sent: 0, failed: total, total };
}
module.exports = { configured, sendOtp, smsAll };
