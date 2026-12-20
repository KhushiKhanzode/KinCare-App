# KinCare: Home-Based Elder Care Coordination Platform (R3)

A simple, privacy-conscious web platform where family members share the daily care of an older adult living at home:
medicines, hospital visits, groceries, meals and more. Members **choose** the tasks they can do, track completion,
and **swap** a task with another member when they cannot make it.

## How to run
1. Install Node 22.13 or newer (no `npm install` needed).
2. Run `node server.js` (or `start.bat` on Windows, `./start.sh` on Mac/Linux).
3. Open the address it prints. To use it on a phone, host it online (see the hosting section) so it has an https address.
4. Click **Sign up and start** (3 short steps) or **See demo** for ready-made data.
Run `node test/smoke.js` for the automatic checks.

## New flow: family joins by QR code
1. **Admin signs up in 3 steps:** elder (name, age, mobile, language), you (name, relation, mobile), verify the OTP. Nothing else is asked.
2. **The QR code and link appear straight away** (also under Dashboard > Invite family members). Share by scanning the QR code or copying the link. *Renew link* makes old QR codes stop working.
3. **Each family member scans the QR**, enters name, relation and mobile number, verifies the OTP, and is in. No admin typing.
4. **Joined members become the emergency contacts.** When the elder holds the SOS button, every joined member gets the SMS and alarm. The list is visible to the admin (with numbers) and to the elder (names).
5. **Tasks:** a member can *take a role* ("I'll take this"), or the admin can *assign* a task to a member, who sees it under My tasks and must **Accept** (or Decline, which reopens the task).

## Code verification, SOS call and voice (latest changes)
- **No code check by default.** Sign-up, joining by QR and login only need the mobile number. This is easy to demo but means anyone who knows a number can log in as it. Set `REQUIRE_OTP=1` in `.env` to switch the 6-digit code back on everywhere.
- **SOS now calls the emergency person (the primary caregiver).** Holding the red button starts the siren, alerts every family dashboard (and texts every joined member from the server), and the elder's phone dials the admin. The "Send SMS" button was removed from the elder screen. A green "Call Ravi now" button stays on screen in case the phone blocks the automatic call.
- **Voice assistant needs a secure address.** Phones only allow the microphone on `https://` or `localhost`; over plain `http://192.168...` the mic is blocked. Fix: run `node make-cert.js` once, restart `node server.js`, and open the `https://` address it prints (accept the one-time warning). Chrome or Edge with an internet connection is also needed, because the browser's speech service is online. If the mic cannot be used the assistant now says why, and the typing box always works.

## Speed
Static files are gzipped (about 29 KB in total) and cached with ETags, scripts are deferred, the QR library is self-hosted (works on Wi-Fi with no internet), and the service worker opens the app instantly on repeat visits. Bump `CACHE` in `sw.js` after changing front-end files.

## Tech stack
| Layer | Prototype (this repo) | Production plan |
|---|---|---|
| Frontend | HTML5, CSS3 (variables, responsive, dark mode), vanilla JavaScript | React + Vite, PWA |
| State | SQLite database via `server.js` | PostgreSQL when traffic grows |
| Auth | Phone-number OTP login, long-lived sessions (real backend) | Add a managed SMS/OTP provider |
| Notifications | Simulated activity log | Firebase Cloud Messaging, WhatsApp/SMS API |
| Hosting | Static file | Vercel / Netlify / Firebase Hosting |
| Privacy | Role-based views, consent checkbox, admin-only health notes | Row-level security, encrypted fields, invite-only circles |
| Accessibility | Large text, high contrast, Atkinson Hyperlegible font, elder view | Voice reminders, multi-language, screen-reader audit |

## Architecture (data model)
`ElderProfile` -> `KinCare` -> `Member` (role, availability, preferences)
`Task` (the recurring need) -> `Occurrence` (one day) -> `SwapRequest` -> `ActivityLog`
Separating Task from Occurrence lets a "just this once" swap leave the permanent owner unchanged.

## Core flow
Landing page -> Elder details -> Number of members -> Each member's details -> Review & consent
-> Task board (claim) -> My tasks (done / can't do) -> Swap request -> Accept/Decline
-> Escalation (at risk -> missed -> admin alert) -> Dashboard & Elder "Today" view

## Team distribution (4 members)
| Member | Role | Responsibilities | Files |
|---|---|---|---|
| 1 | Frontend / UI-UX lead | Landing page, design system, responsive layout, dark mode, elder large-text view | `style.css`, landing and elder view in `app.js` |
| 2 | Onboarding and data lead | Step-by-step wizard, validation, elder and member profiles, consent, data model | wizard section of `app.js` |
| 3 | Core logic lead | Task board, claim/backup, mark done, swap request, accept/decline, escalation logic | task and swap section of `app.js` |
| 4 | Dashboard, privacy and presentation | Admin dashboard, activity log, role-based access, README, demo script, pitch deck | dashboard section, `README.md`, slides |

For a team of 3, merge roles 3 and 4's logic; for 5, add a dedicated backend (Firebase) and testing person.

## Hackathon timeline (24 to 36 hrs)
| Phase | Work |
|---|---|
| 0-3 h | Problem analysis, user roles, wireframes, split tasks |
| 3-10 h | Landing page, wizard, board, my tasks |
| 10-18 h | Swap and escalation logic, dashboard, elder view |
| 18-24 h | Integrate, test on mobile, fix bugs, add demo data |
| Final | Pitch deck, 3-minute demo, future-scope slide |

## 3-minute demo script
1. Problem: scattered notes, unclear owners, missed tasks (30 s)
2. Set up a circle: elder, 3 members (45 s)
3. Members claim tasks on the board (30 s)
4. Ravi taps "Can't do this", Sita accepts, elder view updates (45 s)
5. Dashboard, privacy and activity log (30 s)

## Future scope
Real database and login, push/SMS reminders, medicine refill alerts, voice assistant for the elder, multi-language
(Marathi, Hindi), emergency SOS with location, doctor report export, calendar sync, IoT fall-detection integration.

---
## Backend: many families, login by mobile number

`server.js` is a real multi-family backend (Node 22.13 or newer, **no npm install**). Data lives in a SQLite database
(`data/carecircle.db`, created automatically; back this file up). Every family is a separate *care circle*.

### Who can log in, and what they see
| Person | How they get in | What they see |
|---|---|---|
| **Admin** (primary caregiver) | Signs up once (verifies their number with an OTP), then logs in with the same number | Everything: dashboard, phone numbers, health notes, invites |
| **Family member** | Admin adds their number; they log in with it | Task board, their tasks, swaps, doctors. No health notes, no phone numbers |
| **Elder** | Admin adds their number; they log in with it | Their own simple "Today" screen and the SOS button only |

### Login flow (no repeated signup)
1. Person enters their 10-digit mobile number, the server texts a 6-digit code (valid 5 minutes, 5 tries, resend limits).
2. After the code is verified the phone is given a private session token (stored hashed, valid 90 days, renewed while the app is used). **The person is not asked again** on that phone until they tap Log out.
3. If one number belongs to several care circles (for example someone helping two families), they pick which one to open.
4. Signup is the same OTP check on the admin's number, so nobody can create a circle with someone else's number.

Inviting is now just: admin adds the person's number, then (optional) taps **Send invite**. The person opens the site and logs in with that number. No personal links.

### Run it
1. Install Node.js 22.13+ (nodejs.org, LTS).
2. In the project folder: `node server.js`, then open `http://localhost:3000`.
3. **Without SMS keys** the server is in test mode: the login code is printed in the terminal and shown on the login screen.
4. **For real SMS**, copy `.env.example` to `.env` and add Fast2SMS or Twilio keys.
5. `node test/smoke.js` runs 27 automatic checks of signup, login, roles and security.

### Putting it online for real families
- Deploy the folder to Render, Railway or a VPS with a **persistent disk** and set `NODE_ENV=production`
  (this turns OFF the on-screen test code), `PUBLIC_URL=https://your-site`, and `DB_FILE` to a path on that disk.
- Use HTTPS (Render/Railway give it free). It is required for location and the offline SOS app.
- In India, OTP SMS needs a DLT-registered sender and template. Fast2SMS and MSG91 help with this.
- Optional `SECRET` env var signs the short-lived "verified number" proofs; one is generated and stored if not set.

### See all backend data (families, people, logins)
**Easiest: the owner page.** Start the server, then open `http://localhost:3000/owner`.
**On your own computer (test mode) no key is needed, the page opens straight away.** The key below is only asked when the server is online / not on your computer.
1. The terminal prints `Owner page ... key: xxxxxxxxxxxx` when the server starts. Copy that key.
2. Open `/owner`, paste the key, click **Show data**.
3. You see every family, each person's phone number, whether they have logged in, last login time and logged-in devices.
   Use the search box to find a name or number, and **Download CSV** to export it to Excel.
4. On a hosted server (`NODE_ENV=production`) set your own `OWNER_KEY` in the environment. Without it the owner page stays disabled.
The owner page never shows health notes, login codes or session tokens.

**Raw database:** `data/carecircle.db` can be opened with the free DB Browser for SQLite (tables: `people`, `circles`, `doctors`, `sessions`).

### API (all JSON; send the session token in the `x-token` header)
`POST /api/auth/otp` · `POST /api/auth/verify` · `POST /api/auth/pick` · `POST /api/auth/logout` · `POST /api/circle` (signup)
· `GET/POST /api/state` · `POST /api/invite` · `/api/sos/*`

### Emergency SOS (elder dashboard)
The elder's screen has a big red **SOS** button. Press and hold it for 2 seconds:
- the elder's phone sounds a siren and vibrates (works with no internet);
- the server sends an **SMS to every family member** with the elder's name, phone number and map location;
- every family member's open dashboard turns into a full-screen red alert with a siren, a Call button and a location link;
- family can tap **I'm responding** (the elder sees who is on the way), **Mark as handled**, or **Silence**;
- the elder can tap **I'm okay** to cancel, and the family gets an "is okay" SMS.

**To make the server send real SMS automatically:** copy `.env.example` to `.env`, fill in Fast2SMS or Twilio keys, restart `node server.js`. Without keys the alarm and dashboards still work, and the elder sees a blue **Send SMS to family** button that opens their own phone's SMS app with every family number and the message filled in (one tap to send).

**No internet on the elder's phone:** the siren still rings, the alert is saved and re-sent automatically when the connection returns, and the blue SMS button works over the SIM. Open KinCare once online first, so the phone can save the app and the family numbers.

Limits to know: location and the offline app need HTTPS or `localhost` (browsers block them on plain `http://192.168...`; use ngrok or a deployed HTTPS address on the real phone). A family member's alarm only rings while KinCare is open in a browser tab; SMS reaches phones that are locked or closed. SOS files: `sos.js` (elder), `family-alerts.js` (family), `sw.js` (offline), routes `/api/sos/*` in `server.js`.

Data is saved in the SQLite database (`data/carecircle.db`). "See demo" still works without the server.


---
## NEW: more than one elder in a family, and the voice assistant

### Several elders per family
- **Setup asks first: "How many elders are you caring for?" (1 to 4).** The wizard then shows one page per elder (name, age, language, mobile, health notes).
- **Dashboard** shows "Elders in this family: N", one card per elder (progress, health notes, voice language) and a **+ Add an elder** button (up to 5 elders).
- **Task board** has filter buttons (All elders / each elder), every task shows which elder it is for, and *Add a care need* lets you pick the elder.
- **Each elder has their own login (their own mobile number)**, their own list of tasks, their own SOS (the SMS names the right elder) and their own voice language.
- Technical: elders are rows in `people` with `role='elder'` and `idx` -1, -2, -3 ...; every task has an `elder` number (0 = first elder). New routes: `POST /api/elders` (admin adds an elder).

### Voice assistant (English / हिंदी / मराठी) in the elder view
- A round blue **microphone icon** sits at the bottom right of the elder's screen. Tap it to open the assistant. (File: `voice.js`.)
- It opens in the language saved for that elder (chosen at setup). The elder can switch with the three language buttons, or by saying "change language" / "भाषा बदलो" / "भाषा बदला". The choice is saved.
- Commands (all three languages): add a task / remind me, read my tasks, what time, what date, what can you do, and **help / मदद / मदत which starts the real SOS alarm** (same as holding the red button).
- **A task the elder says is saved on the server and appears as an open task on the family task board**, marked "for <elder>", so a family member can tap "I'll take this". If the phone is offline the task waits on the phone and is sent when the connection returns.
- Needs Chrome or Edge. Speech recognition needs internet. Hindi/Marathi spoken replies need a Hindi/Marathi voice installed on the phone; otherwise the text is shown on screen. There is also a typing box.
- Technical: `POST /api/voice/task`, `POST /api/voice/lang` (elder only). The demo (See a demo > "switch phone" > an elder) works without the server.

### Owner page now shows
Number of elders, each elder's voice language, and the latest tasks said by voice, per family.

Run `node test/smoke.js`: 40 automatic checks (includes multi-elder and voice).


---
## NEW: task dates and reminders

### Optional date on a task
- **Add a care need** now has an optional **Date** next to the time. Leave it empty for a task with no fixed day (daily routines, "whenever possible").
- Existing tasks can be changed any time with **📅 Date & reminder** (on the task board and under My tasks; the admin or the task owner can use it).
- The date shows on the board, My tasks, the elder's "Today" screen and the dashboard table. The elder's list is sorted by date, then time.

### Reminders to each person
- Every task has a **Remind** choice: *No reminder, At task time, 15 minutes before, 30 minutes before (default), 1 hour before, 1 day before* (the day-before option needs a date).
- **The reminder goes to whoever is doing the task**: the owner, or the person covering after a "just this once" swap. If the task is swapped for good, the new owner gets it. Open tasks (nobody took them) send nothing.
- **By SMS** from the server (needs the Fast2SMS or Twilio keys in `.env`, same as SOS and invites). Without keys the reminder is still recorded in the activity log and printed in the server terminal.
- **On screen:** a yellow "⏰ Reminder" card appears on the member's phone while KinCare is open (Mark done / Dismiss). It also works in the demo.
- A reminder is sent **once** per task occurrence (tracked in the `reminders` table, so it is never repeated even if phones re-save the task list). Done tasks are never reminded.
- Which tasks are reminded: a task **with a date** once on that date; **Daily** tasks without a date every day; **Today only / One-time** tasks without a date once; **Weekly / Monthly** tasks need a date.
- Time zone is `TZ_NAME` (default `Asia/Kolkata`). The server checks every minute and still sends up to 30 minutes after the task time (for example after a restart).
- Technical: `lib/reminders.js` (timing rules), `sendReminders()` in `server.js`, task fields `date` ("YYYY-MM-DD" or empty) and `remind` (minutes, -1 = off). Older tasks without these fields work as "no date, 30 minutes before".
- India note: reminder texts are plain (non-OTP) SMS, so a DLT-registered template is needed for real delivery, same as invites and SOS.

`node test/smoke.js` now runs 70 checks (14 new ones for dates and reminders).


### Reminder sound, vibration and notifications (members' phones)
- **A chime and a vibration play** when a reminder comes up and again when the task time arrives, and once when someone assigns a task to you. A yellow "⏰ Coming up / Time for" card shows on screen with **Mark done** and **Dismiss**.
- Each member has a **🔔 Reminder sound On/Off** button and **Allow notifications**. With notifications allowed, the phone also shows a normal notification (with its own sound and vibration) that opens KinCare when tapped.
- The chime is generated by the phone, so no sound file is needed. Phones only allow sound after the person has touched the screen once since opening the page.
- **Limit:** sound and notifications work while KinCare is open or running in the background of the browser. When the app is fully closed or the phone is locked, the SMS reminder is what reaches the person. Reminders that ring even when the app is closed need Web Push (HTTPS and push keys), which is the next step.
- **Time and day:** *📅 Date & reminder* now changes the task's **time** as well as its date and reminder. Dates show the weekday (for example "Mon, Feb 15, 2027"), and the SMS says "on Mon 15 Feb".
- Files: sound and alert code in `app.js` (`Snd`, `checkAlerts`), notification tap in `sw.js`.


---
## NEW: medical documents and the doctor manager

### Medical documents (primary caregiver only)
- **Dashboard tabs now include Documents** (visible to the admin only). Tap **+ Add document**, pick a PDF or photo (JPG, PNG, WEBP; on a phone you can take a picture), give it a name, a type (prescription, lab report, scan, discharge summary, insurance/bill, vaccination, other), the elder it belongs to and an optional date.
- Tap **👁 View** to open a document: images show in the page, PDFs show in a preview with **Open in new tab** and **Download** buttons. **Delete** removes it for good.
- Family members and the elder never receive the list or the files; the owner page does not show them either.
- **Setup:** nothing new locally (no npm install, no extra folder or keys). Files are saved inside the same SQLite database, `data/carecircle.db`, so the one backup you already take covers them. Limits: 8 MB per file, 60 documents per family, PDF/JPG/PNG/WEBP only (the server checks the real file content, not just the name).
- **Online:** use a host with a persistent disk and set `DB_FILE` to a path on it (same as before); use HTTPS. If you put nginx in front, set `client_max_body_size 10m;`.
- Technical: table `documents`; routes `POST /api/documents` (raw file, details in `x-*` headers), `GET /api/documents/:id/file`, `POST /api/documents/delete`. The list in `/api/state` never contains file data; a file is downloaded only when opened.

### Doctors and appointment sessions
- **Doctors tab:** the primary caregiver can **+ Add doctor** (name, mobile number, optional speciality and clinic), edit or delete a doctor. Family members can see doctors and tap the number to call.
- **+ Book appointment** under a doctor: date, **session (Morning / Afternoon / Evening)**, optional exact time, the elder (when there are several) and a reason. Each appointment can be marked **Done**, **Cancelled**, re-opened, edited or deleted. Upcoming appointments are listed first; past-due ones are flagged.
- Technical: tables `doctors`, `appointments`; routes `POST /api/doctors`, `/api/doctors/delete`, `/api/appts`, `/api/appts/status`, `/api/appts/delete`. Only the admin can change anything.

`node test/smoke.js` now runs 94 checks (24 new ones for doctors, appointments and documents). Bump `CACHE` in `sw.js` after front-end changes (now `carecircle-v7`).
