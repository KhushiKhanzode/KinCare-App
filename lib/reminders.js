// Task reminders: decides WHEN a task reminder is due. Pure functions, so they are easy to test.
// A task may have:  date  "YYYY-MM-DD" (optional)   time "HH:MM"   remind  minutes before the task (-1 = off, default 30)
const LEADS = [-1, 0, 15, 30, 60, 1440];
const DEFAULT_LEAD = 30, GRACE = 30;            // a reminder is still sent up to 30 minutes after the task time (e.g. after a restart)
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/, TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const validDate = (d) => DATE_RE.test(d || '') && !isNaN(Date.parse(d + 'T00:00:00Z'));
const cleanLead = (v) => { const n = Number(v); return v === undefined || v === null || v === '' || !LEADS.includes(n) ? DEFAULT_LEAD : n; };
const dayNum = (d) => Math.floor(Date.parse(d + 'T00:00:00Z') / 86400000);

// the current date and minute-of-day in the family's time zone
function localParts(ms, tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}

// Is a reminder due for this task right now? Returns { key, day, lead } or null.
// A key identifies one occurrence, so the same reminder is never sent twice.
function due(t, now) {
  if (!t || t.today === 'done' || !TIME_RE.test(t.time || '')) return null;
  let lead = cleanLead(t.remind); if (lead < 0) return null;
  const [h, m] = t.time.split(':').map(Number), tm = h * 60 + m;
  let day, key;
  if (validDate(t.date)) { day = t.date; key = day + ' ' + t.time; }                         // has a date: once, on that day
  else if (t.rep === 'Daily') { day = now.date; key = day + ' ' + t.time; lead = Math.min(lead, 60); }   // no date, daily: every day
  else if (t.rep === 'Today only' || t.rep === 'One-time') { day = now.date; key = 'once ' + t.time; lead = Math.min(lead, 60); } // no date: one reminder
  else return null;                                                                          // weekly/monthly without a date: give it a date to get reminders
  const at = dayNum(day) * 1440 + tm, cur = dayNum(now.date) * 1440 + now.min;
  return cur >= at - lead && cur < at + GRACE ? { key, day, lead } : null;
}

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function when(day, nowDate) {
  const d = dayNum(day) - dayNum(nowDate);
  if (d === 0) return 'today'; if (d === 1) return 'tomorrow';
  const [y, mo, da] = day.split('-').map(Number); return `on ${WD[new Date(day + 'T00:00:00Z').getUTCDay()]} ${da} ${MON[mo - 1]}`;
}
const hhmm12 = (t) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };

function message(personName, task, elderName, day, nowDate) {
  if (task.appt) return `KinCare reminder: ${personName}, ${task.title}${elderName ? ' for ' + elderName : ''} ${when(day, nowDate)} at ${hhmm12(task.time)}. Open KinCare to take this task.`;
  return `KinCare reminder: ${personName}, you are handling "${task.title}"${elderName ? ' for ' + elderName : ''} ${when(day, nowDate)} at ${hhmm12(task.time)}. Open KinCare to mark it done.`;
}

// Normalise what a client sends so bad values never reach the database.
function cleanTask(t) {
  const o = { ...t };
  o.date = validDate(t.date) ? t.date : '';
  o.remind = cleanLead(t.remind);
  return o;
}
module.exports = { LEADS, DEFAULT_LEAD, localParts, due, message, cleanTask, validDate };
