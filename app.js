const CATS={med:["💊","Medicines"],hosp:["🏥","Hospital visits"],groc:["🛒","Groceries"],meal:["🍲","Meals"],house:["🧹","Housekeeping"],walk:["🚶","Company and walks"],bill:["💰","Bills and banking"]};
const AV=["Weekdays","Weekends","Mornings","Evenings","Anytime","Remote only"];
const REL=["Son","Daughter","Spouse","Grandchild","Sibling","Relative","Neighbour","Friend"];
function blankElder(){return {name:"",age:"",gender:"",lang:"",phone:"",mob:"Walks independently",cond:"",allergy:""}}
let S={live:false,rev:0,doctors:[],appts:[],documents:[],stage:"land",elder:{},elders:[],eIdx:0,eSel:"all",members:[],tasks:[],swaps:[],log:[],me:0,tab:"board",modal:null};
let W={ver:{code:"",dev:"",err:"",busy:false,proof:""},step:0,n:3,ne:1,elders:[blankElder()],doctors:[{name:"",spec:"",clinic:"",phone:"",addr:"",appt:""}],members:[],errs:{},consent:false};
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const nm=i=>S.members[i]?S.members[i].name:"nobody";
const offers=()=>S.tasks.filter(t=>t.offer===S.me&&t.owner==null);
const eff=t=>t.temp!=null?t.temp:t.owner;
/* ---- optional task date + reminders ---- */
const REMOPT=[[-1,"No reminder"],[0,"At task time"],[15,"15 minutes before"],[30,"30 minutes before"],[60,"1 hour before"],[1440,"1 day before (needs a date)"]];
const ymd=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const fmtD=d=>{const x=new Date(d+"T00:00");return isNaN(x)?"":x.toLocaleDateString([],{weekday:"short",day:"numeric",month:"short",year:"numeric"})};
const lead=t=>t.remind==null?30:+t.remind;
const whenTxt=t=>(t.date?(t.date===ymd(new Date())?"Today":fmtD(t.date))+" · ":"")+t.time+" · "+t.rep;
const remTag=t=>lead(t)<0?"":`<span class="tag">⏰ ${(REMOPT.find(o=>o[0]===lead(t))||[0,"Reminder"])[1].replace(" (needs a date)","").toLowerCase()}</span>`;
const remOpts=v=>REMOPT.map(o=>`<option value="${o[0]}" ${o[0]===v?"selected":""}>${o[1]}</option>`).join("");
/* ---- reminder sound, vibration and phone notifications (the sound is made by the phone itself, no sound file) ---- */
const Snd={ctx:null,seen:null,n:0,on:true,
 unlock(){try{this.ctx=this.ctx||new(window.AudioContext||window.webkitAudioContext)();if(this.ctx.state==="suspended")this.ctx.resume()}catch(e){}},
 chime(rounds){if(!this.on)return;this.unlock();const c=this.ctx;if(!c)return;
  for(let r=0;r<(rounds||3);r++)[784,988,1319].forEach((f,i)=>{const t=c.currentTime+r*1.2+i*.2,o=c.createOscillator(),g=c.createGain();o.type="sine";o.frequency.value=f;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.4,t+.03);g.gain.exponentialRampToValueAtTime(.0001,t+.6);o.connect(g);g.connect(c.destination);o.start(t);o.stop(t+.65)})},
 buzz(){try{if(this.on&&navigator.vibrate)navigator.vibrate([300,150,300,150,500])}catch(e){}},
 notify(title,body,tag){if(!("Notification" in window)||Notification.permission!=="granted")return;const o={body,tag,renotify:true,requireInteraction:true,vibrate:[300,150,300,150,500]};
  const plain=()=>{try{new Notification(title,o)}catch(e){}};
  if(navigator.serviceWorker&&navigator.serviceWorker.ready)navigator.serviceWorker.ready.then(r=>r.showNotification(title,o)).catch(plain);else plain()},
 ring(title,body,tag){this.chime();this.buzz();this.notify(title,body,tag)},
 toggle(){this.on=!this.on;try{localStorage.setItem("cc_snd",this.on?"1":"0")}catch(e){}if(this.on){this.chime(1);this.buzz()}render()},
 test(){const was=this.on;this.on=true;this.ring("⏰ KinCare reminder","This is how a reminder will sound.","cc-test");this.on=was},
 ask(){if(!("Notification" in window)){alert("This browser cannot show notifications.");return}Notification.requestPermission().then(()=>{render();if(Notification.permission==="granted")Snd.test()})}};
["click","touchstart","keydown"].forEach(e=>document.addEventListener(e,()=>Snd.unlock(),{passive:true}));
document.addEventListener("click",()=>{try{if(S.stage==="app"&&S.me!=="e"&&"Notification" in window&&Notification.permission==="default"&&!localStorage.getItem("cc_asked")){localStorage.setItem("cc_asked","1");Notification.requestPermission()}}catch(e){}},{passive:true});
const dn=d=>Math.floor(Date.parse(d+"T00:00:00Z")/864e5);
// tasks of the signed-in member that are due within their reminder window (or started in the last 30 minutes)
function soon(){if(S.me==="e")return[];const d=new Date(),today=ymd(d),cur=dn(today)*1440+d.getHours()*60+d.getMinutes();
 return S.tasks.filter(t=>eff(t)===S.me&&t.today!=="done"&&lead(t)>=0&&/^\d\d:\d\d$/.test(t.time||"")&&(t.date||t.rep==="Daily"||t.rep==="Today only"||t.rep==="One-time")).map(t=>{
  const at=dn(t.date||today)*1440+ +t.time.slice(0,2)*60+ +t.time.slice(3),L=t.date?lead(t):Math.min(lead(t),60);
  return cur>=at-L&&cur<at+30?{t,at,cur,phase:cur>=at?"now":"pre"}:null}).filter(Boolean).sort((a,b)=>a.at-b.at)}
const remBanner=()=>soon().filter(x=>!(S.dismissed||{})[x.t.id+x.t.time+(x.t.date||"")]).map(x=>{const t=x.t;return `<div class="card" style="border-left:8px solid var(--hi)"><div class="row"><div class="grow"><b>⏰ ${x.phase==="now"?"Time for":"Coming up"}: ${t.icon} ${esc(t.title)}${etag(t)}</b><p class="mute">${t.date?fmtD(t.date)+" · ":""}${t.time}${x.phase==="pre"?" · in "+(x.at-x.cur)+" min":""}</p></div><button onclick="done(${t.id})">Mark done</button><button class="alt" onclick="S.dismissed=S.dismissed||{};S.dismissed['${t.id}'+'${t.time}'+'${t.date||""}']=1;render()">Dismiss</button></div></div>`}).join("");
const soundBar=()=>{const np="Notification" in window?Notification.permission:"none",b='style="padding:6px 12px"';
 return `<div class="row" style="margin:12px 0 0"><button class="alt" ${b} onclick="Snd.toggle()">${Snd.on?"🔔 Reminder sound: On":"🔕 Reminder sound: Off"}</button>${np==="default"?`<button ${b} onclick="Snd.ask()">Allow notifications</button>`:np==="denied"?'<span class="mute">Notifications are blocked in your browser settings</span>':""}</div>`};
// ring once for each reminder (when it comes up, and again at the task time), and once for each task newly given to this member
function checkAlerts(){if(S.stage!=="app"||S.me==="e")return;let f={};try{f=JSON.parse(localStorage.getItem("cc_fired")||"{}")}catch(e){}
 const today=ymd(new Date());for(const k in f)if(f[k]!==today)delete f[k];
 const l=soon();l.forEach(x=>{const k=x.t.id+"|"+(x.t.date||today)+"|"+x.t.time+"|"+x.phase;if(f[k])return;f[k]=today;
  Snd.ring((x.phase==="now"?"⏰ Time for: ":"⏰ Coming up: ")+x.t.title,(x.phase==="now"?"It is time. ":"In "+(x.at-x.cur)+" min. ")+x.t.time+(S.elders.length>1?" · for "+enm(x.t):""),"cc-"+k)});
 try{localStorage.setItem("cc_fired",JSON.stringify(f))}catch(e){}
 const ids=offers().map(t=>t.id);if(Snd.seen===null)Snd.seen=ids;else{ids.filter(i=>!Snd.seen.includes(i)).forEach(i=>{const t=S.tasks.find(x=>x.id===i);Snd.ring("📌 New task for you",nm(0)+" asked you to take “"+t.title+"” · "+whenTxt(t),"cc-offer-"+i)});Snd.seen=ids}
 const a=document.activeElement,key=l.map(x=>x.t.id+x.phase).join();if(key!==Snd.n&&!S.modal&&!(a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName))){Snd.n=key;render()}}
setInterval(checkAlerts,15000);setTimeout(checkAlerts,2500);
const now=()=>new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});
let dirty=false;const log=m=>{S.log.unshift(now()+"  "+m);dirty=true};
const go=s=>{S.stage=s;window.scrollTo(0,0);render()};
const seedTasks=(k=0)=>[["med","Morning medicines","08:00","Daily"],["hosp","Hospital visit","16:00","Today only"],["groc","Weekly groceries","11:00","Weekly"],["meal","Cook lunch","13:00","Daily"],["bill","Pay electricity bill","18:00","Monthly"],["walk","Evening walk and chat","19:00","Daily"]]
 .map((t,i)=>({id:k*100+i+1,elder:k,cat:t[0],icon:CATS[t[0]][0],title:t[1],time:t[2],rep:t[3],date:"",remind:30,owner:null,backup:null,temp:null,today:"pending",changed:null}));

function demo(){
 S.elders=[{name:"Kamla Devi",age:78,gender:"Female",lang:"Marathi",phone:"9822012345",cond:"Blood pressure, mild arthritis",allergy:"Penicillin",invited:true,joined:true},{name:"Ramesh Rao",age:81,gender:"Male",lang:"Hindi",phone:"9822054321",cond:"Diabetes",allergy:"",invited:true,joined:true}];S.elder=S.elders[0];S.eIdx=0;S.eSel="all";
 S.members=[{name:"Ravi",rel:"Son",phone:"9890011111",avail:"Weekends",prefs:["hosp","med"],invited:true,joined:true},{name:"Sita",rel:"Daughter",phone:"9890022222",avail:"Weekdays",prefs:["meal","groc"],invited:true,joined:true},{name:"Anil",rel:"Grandchild",phone:"9890033333",avail:"Remote only",prefs:["bill"],invited:false,joined:false}];
 S.tasks=[...seedTasks(0),...seedTasks(1).slice(0,4)];S.tasks[0].owner=0;S.tasks[0].backup=1;S.tasks[1].owner=0;S.tasks[3].owner=1;
 S.live=false;S.doctors=[{id:1,name:"Dr. Mehta",spec:"Cardiologist",clinic:"Ruby Hall Clinic, Pune",phone:"9822099999"}];S.appts=[{id:1,doctor_id:1,elder:0,date:ymd(new Date(Date.now()+3*864e5)),session:"Evening",time:"17:30",purpose:"Routine heart check-up",status:"upcoming"}];S.documents=[];apptTask(S.appts[0]);S.me=0;S.tab="board";S.log=[];log("Care circle created for Kamla Devi and Ramesh Rao");go("app");
}
function render(){
 const r=$("root");
 if(S.stage==="app")r.innerHTML=siteHead(true)+appView()+(S.modal?modalView():"");
 else r.innerHTML=siteHead(false)+({land:landing,how:howPage,privacy:privacyPage,wiz:wizard,login:loginPage,join:joinPage}[S.stage])();
 const ql=S.modal&&(S.modal.join!==undefined?S.joinLink:S.modal.invite&&S.modal.invite.link);if(ql&&window.QRCode&&$("qr"))new QRCode($("qr"),{text:ql,width:176,height:176,colorDark:"#000000",colorLight:"#ffffff"});
 if(window.SOS)SOS.mount();if(window.Voice)Voice.sync();if(window.FamilyAlerts)FamilyAlerts.sync();
 if(dirty){dirty=false;push()}
}
/* ---------- Server connection (real multi-device mode) ---------- */
let OTPREQ=false; // the server says whether mobile-number codes are switched on
let TOKEN="";try{TOKEN=localStorage.getItem("cc_token")||""}catch(e){}
const keep=t=>{TOKEN=t;try{localStorage.setItem("cc_token",t)}catch(e){}};
window.CC={token:()=>TOKEN,live:()=>S.live,stage:()=>S.stage,isElder:()=>S.me==="e",elderName:()=>curElder().name,family:()=>S.members.map(m=>({name:m.name,phone:m.phone})),demoLog:m=>log(m)};
const curElder=()=>S.elders[S.eIdx]||S.elder;
const enm=t=>(S.elders[t.elder||0]||S.elder).name;
const etag=t=>S.elders.length>1?` <span class="tag">for ${esc(enm(t))}</span>`:"";
const langCode=l=>/hindi|हिं/i.test(l||"")?"hi":/marathi|मराठी/i.test(l||"")?"mr":"en";
const LNAME={en:"English",hi:"Hindi",mr:"Marathi"};
CC.voice={idx:()=>S.eIdx,lang:()=>langCode(curElder().lang),
 tasks:()=>S.tasks.filter(t=>(t.elder||0)===S.eIdx&&t.today!=="done").sort((a,b)=>a.time.localeCompare(b.time)).map(t=>({text:t.time+" "+t.title})),
 async add(text,cid){
  if(S.live){await api("/api/voice/task","POST",{text,cid});apply(await api("/api/state"));render();return true}
  S.tasks.push({id:Date.now(),elder:S.eIdx,cat:"",icon:"🎤",title:text,time:new Date().toTimeString().slice(0,5),rep:"One-time",date:"",remind:30,owner:null,backup:null,temp:null,today:"pending",changed:null,voice:true});
  log(curElder().name+" added by voice: “"+text+"”");render();return true},
 setLang(c){curElder().lang=LNAME[c];if(S.live)api("/api/voice/lang","POST",{lang:LNAME[c]}).catch(()=>{})}};
function setOff(v){let b=$("offbar");if(v&&!b){b=document.createElement("div");b.id="offbar";b.textContent="Cannot reach the server. Check that node server.js is still running and this device is on the same Wi-Fi.";b.style.cssText="position:fixed;left:0;right:0;bottom:0;background:#c62828;color:#fff;padding:12px;text-align:center;font-weight:700;z-index:99";document.body.appendChild(b)}if(!v&&b)b.remove()}
async function api(p,method="GET",b){let r;try{r=await fetch(p,{method,headers:{"Content-Type":"application/json","x-token":TOKEN},body:b?JSON.stringify(b):undefined})}catch(e){setOff(true);const ne=new Error("Cannot reach the server. Make sure “node server.js” is still running in the terminal, and that you opened this page from the server address (for example http://localhost:3000).");ne.net=true;throw ne}setOff(false);const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||"Server error");return j}
const apply=j=>{if(window.SOS&&j.members&&j.members.length!==S.members.length)SOS.last=0;if(j.joinLink)S.joinLink=j.joinLink;if(j.me==="e"){try{localStorage.setItem("cc_state",JSON.stringify(j))}catch(x){}}S.elder=j.elder;S.elders=j.elders||[j.elder];S.eIdx=j.eIdx||0;S.members=j.members;S.doctors=j.doctors||[];S.appts=j.appts||[];S.documents=j.documents||[];S.tasks=j.tasks;S.swaps=j.swaps;S.log=j.log;S.rev=j.rev;S.me=j.me;S.live=true};
async function loadLive(){try{apply(await api("/api/state"));S.stage="app";S.tab=S.tab||"board"}catch(e){
 if(e.net){let c=null;try{c=JSON.parse(localStorage.getItem("cc_state")||"null")}catch(x){}if(c&&c.me==="e"){apply(c);S.stage="app"}else S.live=false} // offline: keep the login, show the elder's saved screen
 else{S.live=false;TOKEN="";try{localStorage.removeItem("cc_token");localStorage.removeItem("cc_state")}catch(x){}}}render()}
async function push(){if(!S.live)return;try{S.rev=(await api("/api/state","POST",{tasks:S.tasks,swaps:S.swaps,log:S.log})).rev}catch(e){}}
setInterval(async()=>{if(!S.live||S.stage!=="app"||S.modal||dirty||(window.SOS&&SOS.busy()))return;const a=document.activeElement;if(a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName))return;try{const j=await api("/api/state");if(j.rev>S.rev){apply(j);render()}}catch(e){}},4000);
async function logout(){try{await api("/api/auth/logout","POST")}catch(e){}try{localStorage.removeItem("cc_token");localStorage.removeItem("cc_state")}catch(e){}TOKEN="";S.live=false;go("land")}
function boot(){api("/api/ping").then(j=>{OTPREQ=!!j.otp}).catch(()=>{}); // does this server ask for mobile-number codes?
 const jc=new URLSearchParams(location.search).get("join");if(jc){history.replaceState(null,"","/");startJoin(jc);return}if(TOKEN){loadLive();return}render()}
/* ---------- A family member joins by scanning the QR code ---------- */
let J={};
function startJoin(code){J={code,step:"form",loading:true,name:"",rel:"",phone:"",agree:false,err:"",dev:"",proof:"",busy:false,info:null,fatal:""};go("join");
 api("/api/join/info?code="+encodeURIComponent(code)).then(i=>{J.info=i;if(i.full)J.fatal="This care circle is full."}).catch(e=>{J.fatal=e.message}).then(()=>{J.loading=false;render()})}
function joinPage(){
 if(J.loading)return `<div class="wrap narrow"><div class="panel"><p class="mute">Opening your invitation…</p></div></div>`;
 if(J.fatal)return `<div class="wrap narrow"><div class="panel"><h2>Invitation problem</h2><p class="err">${esc(J.fatal)}</p><button onclick="go('land')">Go to home page</button></div></div>`;
 const el=J.info.elders.join(" and ")||"your family",e=J.err?`<p class="err">${esc(J.err)}</p>`:"",dis=J.busy?"disabled":"";
 if(J.step==="code")return `<div class="wrap narrow"><div class="panel"><h2>Enter the code</h2><p class="mute">We sent a 6-digit code to +91 ${esc(J.phone)}.</p>${J.dev?`<div class="card" style="background:var(--tint)"><b>Test mode:</b> your code is <b>${esc(J.dev)}</b> (SMS is not set up on this server)</div>`:""}
  <input id="jc" type="tel" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="6-digit code" oninput="num(this,6)">${e}
  <button class="lg" ${dis} onclick="joinConfirm()">Join the care circle</button><div class="row" style="margin-top:12px"><button class="alt" ${dis} onclick="joinSend()">Send a new code</button><button class="alt" onclick="J.step='form';J.err='';render()">Change number</button></div></div></div>`;
 return `<div class="wrap narrow"><div class="panel"><h2>Join the care circle for ${esc(el)}</h2><p class="mute">${esc(J.info.admin||"Your family")} invited you. Add your name and mobile number. It takes under a minute.</p>
  <label class="l">Your name <span class="req">*</span></label><input value="${esc(J.name)}" oninput="J.name=this.value" autocomplete="name">
  <label class="l">Your relation to ${esc(el)} <span class="req">*</span></label><select onchange="J.rel=this.value"><option value="">Choose…</option>${REL.map(r=>`<option ${r===J.rel?"selected":""}>${r}</option>`).join("")}</select>
  <label class="l">Your mobile number <span class="req">*</span></label><div class="row" style="flex-wrap:nowrap"><span class="cc">+91</span><input type="tel" inputmode="numeric" maxlength="10" autocomplete="tel-national" placeholder="10-digit mobile number" value="${esc(J.phone)}" oninput="J.phone=digs(this)"></div>
  <label class="l" style="font-weight:400"><input type="checkbox" style="width:auto;margin-right:8px" ${J.agree?"checked":""} onchange="J.agree=this.checked">I agree to get an emergency SMS and alarm on this number when ${esc(el)} presses SOS.</label>
  ${e}<button class="lg" ${dis} onclick="joinSend()">Send code</button></div></div>`;
}
async function joinSend(){
 J.err="";if(!V.name(J.name))J.err="Enter your name: letters only.";else if(!J.rel)J.err="Please choose your relation.";else if(!V.phone(J.phone))J.err="Enter exactly 10 digits for your mobile number.";else if(!J.agree)J.err="Please tick the box to receive emergency alerts.";
 if(J.err){render();return}
 if(!OTPREQ){J.proof="";joinConfirm();return}
 J.busy=true;render();try{const j=await api("/api/auth/otp","POST",{phone:J.phone});J.dev=j.devOtp||"";J.proof="";J.step="code"}catch(e){J.err=e.message}J.busy=false;render();
}
async function joinConfirm(){
 try{if(!J.proof){const c=$("jc")?$("jc").value:"";if(OTPREQ&&!/^\d{6}$/.test(c)){J.err="Enter the 6-digit code.";render();return}
   J.busy=true;render();J.proof=(await api("/api/auth/verify","POST",{phone:J.phone,code:c,intent:"signup"})).proof}
  const j=await api("/api/join","POST",{code:J.code,name:J.name.trim(),rel:J.rel,phone:J.phone,proof:J.proof});
  keep(j.token);S.tab="board";S.welcome=!j.already;J.busy=false;await loadLive()}
 catch(e){J.err=e.message;J.busy=false;render()}
}
/* ---------- Family invite (QR + link) for the primary caregiver ---------- */
function joinModal(){const l=S.joinLink||"";
 return `<div class="overlay"><div class="sheet"><h3>Invite your family</h3>
 <p class="mute">Everyone who joins adds their own name and mobile number, and is added to the emergency contacts.</p>
 <p><b>1.</b> Ask them to scan this code with their phone camera:</p><div id="qr" style="background:#fff;padding:8px;width:192px;margin:6px auto"></div>
 <p><b>2.</b> Or send them the link:</p>
 <div class="row"><button id="cpb" onclick="copyInvite('${esc(l)}')">Copy link</button></div>
 <div class="card mute" style="word-break:break-all;margin-top:10px">${esc(l)}</div>
 <div class="row" style="margin-top:8px"><button onclick="S.modal=null;render()">Done</button><button class="alt" onclick="resetJoin()">Renew link</button></div></div></div>`}
async function resetJoin(){if(!confirm("Old QR codes and links will stop working. Renew the link?"))return;try{const j=await api("/api/join/reset","POST");S.joinLink=j.joinLink}catch(e){}render()}
/* ---------- Login by mobile number (OTP). The phone keeps its session, so this is needed only once. ---------- */
let L={};
const num=(el,n)=>{el.value=el.value.replace(/\D/g,"").slice(0,n)};
const digs=el=>{el.value=el.value.replace(/\D/g,"").slice(0,10);return el.value};
function startLogin(){L={step:"phone",phone:"",err:"",dev:"",proof:"",choices:[],busy:false};go("login")}
const roleName=r=>r==="admin"?"Primary caregiver":r==="elder"?"Elder":"Family member";
function loginPage(){
 const e=L.err?`<p class="err">${esc(L.err)}</p>`:"",dis=L.busy?"disabled":"";let h="";
 if(L.step==="phone")h=`<h2>Log in</h2><p class="mute">Enter the mobile number your family added to KinCare. ${OTPREQ?"We will text you a 6-digit code. ":""}You only need to do this once on each phone.</p>
  <div class="row" style="flex-wrap:nowrap;margin-top:14px"><span class="cc">+91</span><input id="lp" type="tel" inputmode="numeric" maxlength="10" autocomplete="tel-national" placeholder="10-digit mobile number" value="${esc(L.phone)}" oninput="L.phone=digs(this)"></div>
  ${e}<button class="lg" ${dis} onclick="loginSend()">${OTPREQ?"Send code":"Log in"}</button><p class="mute" style="margin-top:14px">New here? <a href="#" onclick="startWiz();return false">Sign up and start a care circle</a></p>`;
 if(L.step==="code")h=`<h2>Enter the code</h2><p class="mute">We sent a 6-digit code to +91 ${esc(L.phone)}.</p>${L.dev?`<div class="card" style="background:var(--tint)"><b>Test mode:</b> your code is <b>${esc(L.dev)}</b> (SMS is not set up on this server)</div>`:""}
  <input id="lc" type="tel" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="6-digit code" oninput="num(this,6)">
  ${e}<button class="lg" ${dis} onclick="loginVerify()">Log in</button><div class="row" style="margin-top:12px"><button class="alt" ${dis} onclick="loginSend()">Send a new code</button><button class="alt" onclick="L.step='phone';L.err='';render()">Change number</button></div>`;
 if(L.step==="pick")h=`<h2>Which care circle?</h2><p class="mute">This number is part of more than one care circle.</p>`+L.choices.map(c=>`<div class="card"><div class="row"><div class="grow"><b>Care circle for ${esc(c.elderName)}</b><p class="mute">You are ${esc(c.name)} · ${roleName(c.role)}</p></div><button onclick="loginPick('${esc(c.id)}')">Open</button></div></div>`).join("")+e;
 return `<div class="wrap narrow page"><div class="panel">${h}</div></div>`;
}
async function loginSend(){
 if(!V.phone(L.phone)){L.err="Enter exactly 10 digits, numbers only.";render();return}
 if(!OTPREQ){loginVerify();return}
 L.busy=true;L.err="";render();
 try{const j=await api("/api/auth/otp","POST",{phone:L.phone});L.step="code";L.dev=j.devOtp||""}catch(e){L.err=e.message}
 L.busy=false;render();
}
async function loginVerify(){
 const c=$("lc")?$("lc").value:"";if(OTPREQ&&!/^\d{6}$/.test(c)){L.err="Enter the 6-digit code.";render();return}
 L.busy=true;L.err="";render();
 try{const j=await api("/api/auth/verify","POST",{phone:L.phone,code:c});
  if(j.token){keep(j.token);S.tab="board";await loadLive();return}
  if(j.choices&&j.choices.length){L.proof=j.proof;L.choices=j.choices;L.step="pick"}
  else{L.step="phone";L.err="No care circle uses this number yet. Ask the family’s primary caregiver to add it, or sign up to start a new care circle."}
 }catch(e){L.err=e.message}
 L.busy=false;render();
}
async function loginPick(id){try{const j=await api("/api/auth/pick","POST",{proof:L.proof,personId:id});keep(j.token);S.tab="board";await loadLive()}catch(e){L.err=e.message;render()}}
function siteHead(app){
 const lk=(s,t)=>`<a class="hide-s" href="#" onclick="go('${s}');return false">${t}</a>`;
 return `<header class="site"><div class="wrap"><div class="logo" onclick="go('land')">Kin<b>Care</b></div><div class="sp"></div>
 ${app?`<a href="#" onclick="go('land');return false">Home</a>`:lk('land','Home')+lk('how','How it works')+lk('privacy','Privacy')+`<button class="ghost" onclick="startLogin()">Log in</button><button class="hi" onclick="startWiz()">Sign up</button>`}</div></header>`;
}
const foot=`<footer><div class="wrap">KinCare · A prototype for home-based elder care coordination</div></footer>`;
function landing(){
 return `<section class="hero"><div class="wrap"><div class="bubbles"><span>💊</span><span>🏥</span><span>🛒</span><span>🍲</span><span>🚶</span></div>
 <h1>Kin<b>Care</b></h1>
 <p class="lead">Home-based elder care, shared by the whole family.</p>
 <div class="row" style="justify-content:center">${S.live?`<button class="hi lg" onclick="go('app')">Open my care circle</button>`:`<button class="hi lg" onclick="startWiz()">Sign up and start</button><button class="ghost lg" onclick="startLogin()">Log in</button>`}<button class="ghost lg" onclick="demo()">See demo</button></div>
 <p class="links"><a href="#" onclick="go('how');return false">How it works</a><a href="#" onclick="go('privacy');return false">Privacy</a></p></div></section>`;
}
function howPage(){
 return `<section class="page"><div class="wrap narrow"><h1 style="font-size:2.3rem">How it works</h1><p class="mute">Three simple steps for the whole family.</p>
 <div class="steps" style="margin-top:18px">
 <div class="card"><h3>Tell us about your loved one</h3><p class="mute">Just a name, age and mobile number. Three short steps and you are in.</p></div>
 <div class="card"><h3>Family scans a QR code</h3><p class="mute">Share the QR code or link. Each person adds their own name and mobile number, and becomes an emergency contact for SOS.</p></div>
 <div class="card"><h3>Take a role, accept, complete, swap</h3><p class="mute">Tasks go on a shared board. Take one yourself or accept one sent to you. Mark it done, or hand it over when plans change.</p></div></div>
 <h2 style="margin-top:38px">Why families use KinCare</h2><div class="grid3">
 <div class="card"><div class="ico">🙋</div><h3>Members choose their tasks</h3><p class="mute">Each person claims what fits their time and place.</p></div>
 <div class="card"><div class="ico">🔁</div><h3>Easy swaps and handovers</h3><p class="mute">Can’t make it? Ask one person or everyone, with a handover note.</p></div>
 <div class="card"><div class="ico">👵</div><h3>A calm view for the elder</h3><p class="mute">Large text, one clear list for the day, and an “I need help” button.</p></div></div>
 <div class="row" style="margin-top:30px"><button class="hi lg" onclick="startWiz()">Sign up and start</button><button class="ghost lg" onclick="go('land')">Back to home</button></div></div></section>`+foot;
}
function privacyPage(){
 return `<section class="page"><div class="wrap narrow"><h1 style="font-size:2.3rem">Privacy and safety</h1><p class="mute">An elder’s health details deserve care. Here is how KinCare protects them.</p>
 <div class="grid3" style="margin-top:18px">
 <div class="card"><div class="ico">🔒</div><h3>Health notes stay private</h3><p class="mute">Only the primary caregiver sees medical details. Others see just what their task needs.</p></div>
 <div class="card"><div class="ico">📨</div><h3>Invite-only circles</h3><p class="mute">Only people the primary caregiver invites can join the care circle.</p></div>
 <div class="card"><div class="ico">✅</div><h3>Consent first</h3><p class="mute">Setup asks for the elder’s permission before details are shared.</p></div>
 <div class="card"><div class="ico">📝</div><h3>Clear activity log</h3><p class="mute">Every claim, swap and completion is recorded, so everyone can see what changed.</p></div></div>
 <div class="row" style="margin-top:30px"><button class="hi lg" onclick="startWiz()">Sign up and start</button><button class="ghost lg" onclick="go('land')">Back to home</button></div></div></section>`+foot;
}

/* ---------- Wizard ---------- */
function startWiz(){W.step=0;W.errs={};go("wiz")}
const SPEC=["General physician","Cardiologist","Diabetologist","Orthopaedic","Neurologist","Eye specialist","Dentist","Other"];
const enames=()=>W.elders.map(e=>e.name.trim()).filter(Boolean).join(" and ")||"the elder";
function pages(){return OTPREQ?["e1:0","you","ver"]:["e1:0","you"]} // elder, you, verify. Family members add themselves later by QR.
function ensureMembers(){W.elders.length=1;if(!W.elders[0])W.elders[0]=blankElder();W.members.length=1;if(!W.members[0])W.members[0]={name:"",rel:"",phone:"",avail:"Anytime",prefs:[]}}
function getv(p){return p.split(".").reduce((o,k)=>o[k],W)}
function setv(p,v){const k=p.split(".");let o=W;for(let i=0;i<k.length-1;i++)o=o[k[i]];o[k[k.length-1]]=v}
function dig(el,p){el.value=el.value.replace(/\D/g,"").slice(0,10);setv(p,el.value)}
const V={name:s=>/^[A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F .'-]{1,49}$/.test(s.trim()),phone:s=>/^\d{10}$/.test(s)};
const lb=(t,req)=>`<label class="l">${t}${req?' <span class="req">*</span>':' <span class="mute">(optional)</span>'}</label>`;
const fe=p=>W.errs[p]?`<div class="ferr">${W.errs[p]}</div>`:"";
const inp=(p,t,ph="",ty="text",req=1,x="")=>`${lb(t,req)}<input type="${ty}" ${x} value="${esc(getv(p))}" placeholder="${ph}" class="${W.errs[p]?"bad":""}" oninput="setv('${p}',this.value)">${fe(p)}`;
const tel=(p,t)=>`${lb(t,1)}<div class="row" style="flex-wrap:nowrap"><span class="cc">+91</span><input type="tel" inputmode="numeric" maxlength="10" autocomplete="off" value="${esc(getv(p))}" placeholder="10-digit mobile number" class="${W.errs[p]?"bad":""}" oninput="dig(this,'${p}')"></div>${fe(p)}`;
const sel=(p,t,opts,blank)=>`${lb(t,1)}<select class="${W.errs[p]?"bad":""}" onchange="setv('${p}',this.value)">${blank?'<option value="">Choose…</option>':""}${opts.map(o=>`<option ${o===getv(p)?"selected":""}>${o}</option>`).join("")}</select>${fe(p)}`;
function wizard(){
 ensureMembers();const P=pages(),p=P[W.step],g=p==="e1:0"?0:p==="you"?1:2,ep="elders.0",EL=W.elders[0];
 let h="",title="";
 if(p==="e1:0"){title="Who are we caring for?";h=`<p class="mute">Just the basics. Fields marked <span class="req">*</span> are required.</p>`+inp(ep+".name","Full name","e.g. Kamla Devi")+inp(ep+".age","Age","40 to 120","number",1,'min="40" max="120"')+sel(ep+".gender","Gender",["Female","Male","Other"],1)+sel(ep+".lang","Language for the voice assistant",["English","Hindi","Marathi"],1)+tel(ep+".phone","Elder’s mobile number")+
  `<details style="margin-top:14px"><summary class="mute" style="cursor:pointer">Health notes (optional, only you can see them)</summary>${lb("Health conditions",0)}<textarea rows="2" oninput="setv('${ep}.cond',this.value)" placeholder="e.g. High blood pressure, diabetes">${esc(EL.cond)}</textarea>${inp(ep+".allergy","Allergies","e.g. Penicillin","text",0)}</details>`}
 if(p==="you"){const m="members.0";title="About you (primary caregiver)";h=`<p class="mute">Next you will get a QR code. Your family scans it and adds their own name and number. No need to type them in here.</p>`+inp(m+".name","Your name")+sel(m+".rel","Your relation to "+enames(),REL,1)+tel(m+".phone","Your mobile number")+
  `<label class="l" style="font-weight:400"><input type="checkbox" style="width:auto;margin-right:8px" ${W.consent?"checked":""} onchange="W.consent=this.checked">I have ${esc(enames())}’s permission to share these details with the family members who join. <span class="req">*</span></label>${fe("consent")}`}
 if(p==="ver"){const v=W.ver;title="Verify your mobile number";h=`<p class="mute">We sent a 6-digit code to <b>+91 ${esc(W.members[0].phone)}</b>. This number becomes your login, so you will not need to sign up again.</p>${v.dev?`<div class="card" style="background:var(--tint)"><b>Test mode:</b> your code is <b>${esc(v.dev)}</b> (SMS is not set up on this server)</div>`:""}<input id="wc" type="tel" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="6-digit code" oninput="num(this,6)">${v.err?`<p class="err">${esc(v.err)}</p>`:""}<button class="alt" ${v.busy?"disabled":""} onclick="sendWizOtp()">Send a new code</button>`}
 const lab=OTPREQ?["Elder","You","Verify"]:["Elder","You"];
 return `<div class="wrap narrow"><div class="stepper">${lab.map((l,i)=>`<div class="${i===g?"on":i<g?"ok":""}">${l}</div>`).join("")}</div>
 <div class="panel"><p class="mute">Step ${W.step+1} of ${P.length}</p><h2>${title}</h2>${h}${Object.keys(W.errs).length?'<p class="err">Please fix the highlighted fields.</p>':""}${p==="you"&&W.ver.err?`<p class="err">${esc(W.ver.err)}</p>`:""}
 <div class="row" style="justify-content:space-between;margin-top:14px">${W.step>0?`<button class="alt" onclick="back()">Back</button>`:`<span></span>`}<button class="lg" ${W.ver.busy?"disabled":""} onclick="next()">${p==="ver"?"Verify and create":p==="you"?(OTPREQ?"Send code":"Create care circle"):"Continue"}</button></div></div></div>`;
}
function pref(i,k){const a=W.members[i].prefs;const x=a.indexOf(k);x<0?a.push(k):a.splice(x,1);render()}
function back(){W.errs={};W.step--;window.scrollTo(0,0);render()}
function dupe(ph,self){const all=[...W.elders.map((e,i)=>["e"+i,e.name,e.phone]),...W.members.map((m,i)=>["m"+i,m.name,m.phone])];const f=all.find(a=>a[0]!==self&&a[2]===ph);return f?(f[1]||"another person"):null}
function validate(p){
 const E={},bad=(k,m)=>E[k]=m;
 const phoneChk=(k,v,self)=>{if(!V.phone(v))bad(k,"Enter exactly 10 digits. Numbers only, no letters or spaces.");else{const d=dupe(v,self);if(d)bad(k,"This number is already used for "+d+".")}};
 if(p.startsWith("e1:")){const e=W.elders[+p.slice(3)],ep="elders."+p.slice(3);
  if(!V.name(e.name))bad(ep+".name","Enter a valid name: letters only, 2 to 50 characters.");
  const a=+e.age;if(e.age===""||!Number.isInteger(a)||a<40||a>120)bad(ep+".age","Enter an age between 40 and 120.");
  if(!e.gender)bad(ep+".gender","Please choose a gender.");
  if(!V.name(e.lang))bad(ep+".lang","Enter the preferred language, letters only.");
  phoneChk(ep+".phone",e.phone,"e"+p.slice(3));
 }
 if(p==="you"){const i=0,m=W.members[i],k="members."+i+".";
  if(!V.name(m.name))bad(k+"name","Enter a valid name: letters only, 2 to 50 characters.");
  if(!m.rel)bad(k+"rel","Please choose the relation.");
  phoneChk(k+"phone",m.phone,"m"+i);
  if(!W.consent)bad("consent","Please tick the permission box to continue.");
 }
 return E;
}
async function createNoCode(){ // no code check: go straight from "you" to the QR screen
 W.ver={err:"",dev:"",busy:true,proof:""};render();
 try{const j=await api("/api/auth/verify","POST",{phone:W.members[0].phone,intent:"signup"});await finish(j.proof)}catch(e){W.ver.err=e.message;W.ver.busy=false;render()}
}
async function sendWizOtp(){
 W.ver={err:"",dev:"",busy:true,proof:""};render();
 try{const j=await api("/api/auth/otp","POST",{phone:W.members[0].phone});W.ver.dev=j.devOtp||""}catch(e){W.ver.err=e.message}
 W.ver.busy=false;render();
}
async function wizVerify(){
 try{if(!W.ver.proof){const c=$("wc")?$("wc").value:"";if(!/^\d{6}$/.test(c)){W.ver.err="Enter the 6-digit code.";render();return}
   W.ver.busy=true;render();W.ver.proof=(await api("/api/auth/verify","POST",{phone:W.members[0].phone,code:c,intent:"signup"})).proof}
  await finish(W.ver.proof)}catch(e){W.ver.err=e.message;W.ver.busy=false;render()}
}
async function finish(proof){
 const elders=W.elders.map(e=>({...e,mob:"Walks independently"})),members=W.members.map(m=>({...m}));
 const j=await api("/api/circle","POST",{proof,elders,members,doctors:[],tasks:elders.flatMap((e,k)=>seedTasks(k))});
 keep(j.token);S.tab="dash";W.ver.busy=false;await loadLive();if(S.live){S.modal={join:1};render()} // straight to the QR code
}
function next(){
 const p=pages()[W.step];W.errs=validate(p);
 if(Object.keys(W.errs).length){render();setTimeout(()=>{const f=document.querySelector(".ferr");if(f)f.scrollIntoView({block:"center"})},0);return}
 if(p==="you"){if(!OTPREQ){createNoCode();return}W.step++;window.scrollTo(0,0);sendWizOtp();return}
 if(p==="ver"){W.ver.err="";wizVerify();return}
 W.step++;window.scrollTo(0,0);render();
}

/* ---------- App ---------- */
/* ---------- Doctors: name, mobile number and appointment sessions (the primary caregiver manages, others can view) ---------- */
const SESS=[["Morning","Morning (9 am – 12 pm)"],["Afternoon","Afternoon (12 – 4 pm)"],["Evening","Evening (4 – 8 pm)"]];
const DCATS=["Prescription","Lab report","Scan / X-ray","Discharge summary","Insurance / Bill","Vaccination","Other"];
const DMIME={pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp"},DMAX=8*1024*1024;
const merr=m=>{const e=$("m_err");if(e)e.textContent=m};
const enmK=k=>(S.elders[k||0]||S.elder).name;
const aKey=a=>a.date+" "+(a.time||"99:99");
const apptSort=(a,b)=>{const u=x=>x.status==="upcoming"?0:1;if(u(a)!==u(b))return u(a)-u(b);return aKey(a)<aKey(b)?(u(a)?1:-1):aKey(a)>aKey(b)?(u(a)?-1:1):0};
const dayTxt=d=>d===ymd(new Date())?"Today":d===ymd(new Date(Date.now()+864e5))?"Tomorrow":fmtD(d);
const SESS_T={Morning:"09:00",Afternoon:"12:00",Evening:"16:00"};
// demo mode: each appointment also becomes a "Hospital visit" task on its date (the server does this in live mode)
function apptTask(a){const i=S.tasks.findIndex(t=>t.appt===a.id),d=S.doctors.find(x=>x.id===a.doctor_id);
 if(a.status==="cancelled"||!d){if(i>=0)S.tasks.splice(i,1);return}
 const f={cat:"hosp",icon:"🏥",title:"Hospital visit – "+d.name,elder:a.elder||0,date:a.date,time:a.time||SESS_T[a.session]||"09:00",rep:"One-time",remind:60,today:a.status==="done"?"done":"pending",appt:a.id};
 if(i>=0)Object.assign(S.tasks[i],f);else S.tasks.push({id:Date.now()+a.id,owner:null,backup:null,temp:null,changed:null,...f})}
function apptRow(a,adm){const past=a.status==="upcoming"&&a.date<ymd(new Date());
 const st=a.status==="done"?'<span class="tag s-done">Done</span>':a.status==="cancelled"?'<span class="tag s-missed">Cancelled</span>':past?'<span class="tag s-risk">Date passed</span>':'<span class="tag s-open">Upcoming</span>';
 const sn=(SESS.find(x=>x[0]===a.session)||[0,a.session])[1];
 return `<div class="appt"><div class="row"><div class="grow"><b>📅 ${esc(dayTxt(a.date))}</b> · ${esc(sn)}${a.time?" · <b>"+esc(a.time)+"</b>":""}${S.elders.length>1?" · for "+esc(enmK(a.elder)):""}${a.purpose?`<p class="mute">${esc(a.purpose)}</p>`:""}</div>${st}</div>
 ${adm?`<div class="row" style="margin-top:6px">${a.status==="upcoming"?`<button class="mini" onclick="apptSet(${a.id},'done')">✓ Done</button><button class="mini bad" onclick="apptSet(${a.id},'cancelled')">Cancel</button>`:`<button class="mini alt" onclick="apptSet(${a.id},'upcoming')">Re-open</button>`}<button class="mini alt" onclick="S.modal={appt:{...S.appts.find(x=>x.id===${a.id})}};render()">Edit</button><button class="mini bad" onclick="apptDel(${a.id})">Delete</button></div>`:""}</div>`}
function docs(){const adm=S.me===0;
 return `<div class="row" style="margin-top:22px"><h2 class="grow">Doctors</h2>${adm?`<button onclick="S.modal={doctor:{}};render()">+ Add doctor</button>`:""}</div>`+
 (S.doctors.length?S.doctors.map(d=>{const l=S.appts.filter(a=>a.doctor_id===d.id).sort(apptSort);
  return `<div class="card"><div class="row"><h3 class="grow">🩺 ${esc(d.name)} ${d.spec?`<span class="tag">${esc(d.spec)}</span>`:""}</h3>${adm?`<button class="mini alt" onclick="S.modal={doctor:{...S.doctors.find(x=>x.id===${d.id})}};render()">Edit</button><button class="mini bad" onclick="doctorDel(${d.id})">Delete</button>`:""}</div>
  ${d.clinic?`<p>${esc(d.clinic)}</p>`:""}<p><a href="tel:+91${esc(d.phone)}">📞 +91 ${esc(d.phone)}</a></p>
  <h4 style="margin:14px 0 4px">Appointments</h4>${l.length?l.map(a=>apptRow(a,adm)).join(""):'<p class="mute">No appointment booked.</p>'}
  ${adm?`<div class="row" style="margin-top:10px"><button class="alt" onclick="S.modal={appt:{doctor_id:${d.id},elder:${S.elders.length>1&&S.eSel!=="all"?S.eSel:0}}};render()">+ Book appointment</button></div>`:""}</div>`}).join(""):
  `<div class="card mute">No doctors added yet.</div>`)}
function doctorModal(){const d=S.modal.doctor;return `<div class="overlay"><div class="sheet"><h3>${d.id?"Edit doctor":"Add a doctor"}</h3>
 <label class="l">Doctor’s name</label><input id="dr_n" value="${esc(d.name)}" placeholder="Dr. Mehta" maxlength="50">
 <label class="l">Mobile number</label><input id="dr_p" type="tel" inputmode="numeric" maxlength="10" oninput="num(this,10)" value="${esc(d.phone)}">
 <label class="l">Speciality <span class="mute">(optional)</span></label><input id="dr_s" value="${esc(d.spec)}" placeholder="Cardiologist" maxlength="40">
 <label class="l">Clinic or hospital <span class="mute">(optional)</span></label><input id="dr_c" value="${esc(d.clinic)}" maxlength="80">
 <p class="err" id="m_err"></p><div class="row"><button onclick="saveDoctor()">Save</button><button class="alt" onclick="S.modal=null;render()">Cancel</button></div></div></div>`}
async function saveDoctor(){const d=S.modal.doctor,v={name:$("dr_n").value.trim(),phone:$("dr_p").value,spec:$("dr_s").value.trim(),clinic:$("dr_c").value.trim()};
 const bad=!V.name(v.name)?"Enter the doctor’s name (letters only).":!V.phone(v.phone)?"Enter the 10-digit mobile number.":"";if(bad)return merr(bad);
 try{if(S.live){await api("/api/doctors","POST",{...v,id:d.id});apply(await api("/api/state"))}
  else{if(d.id)Object.assign(S.doctors.find(x=>x.id===d.id),v);else S.doctors.push({id:Date.now(),...v});log("Doctor "+(d.id?"updated: ":"added: ")+v.name)}
  S.modal=null;render()}catch(e){merr(e.message)}}
async function doctorDel(id){const d=S.doctors.find(x=>x.id===id),n=S.appts.filter(a=>a.doctor_id===id).length;
 if(!confirm("Delete "+d.name+(n?" and their "+n+" appointment"+(n>1?"s":""):"")+"?"))return;
 try{if(S.live){await api("/api/doctors/delete","POST",{id});apply(await api("/api/state"))}else{const gone=S.appts.filter(a=>a.doctor_id===id).map(a=>a.id);S.tasks=S.tasks.filter(t=>!gone.includes(t.appt));S.doctors=S.doctors.filter(x=>x.id!==id);S.appts=S.appts.filter(a=>a.doctor_id!==id);log("Doctor removed: "+d.name)}}catch(e){alert(e.message)}render()}
function apptModal(){const a=S.modal.appt;return `<div class="overlay"><div class="sheet"><h3>${a.id?"Change appointment":"Book an appointment"}</h3>
 <label class="l">Doctor</label><select id="ap_d">${S.doctors.map(d=>`<option value="${d.id}" ${d.id===a.doctor_id?"selected":""}>${esc(d.name)}${d.spec?" · "+esc(d.spec):""}</option>`).join("")}</select>
 ${S.elders.length>1?`<label class="l">For which elder</label><select id="ap_e">${S.elders.map((e,i)=>`<option value="${i}" ${i===(a.elder||0)?"selected":""}>${esc(e.name)}</option>`).join("")}</select>`:""}
 <label class="l">Date</label><input id="ap_dt" type="date" value="${esc(a.date)}" ${a.id?"":`min="${ymd(new Date())}"`}>
 <label class="l">Session</label><select id="ap_s">${SESS.map(x=>`<option value="${x[0]}" ${x[0]===(a.session||"Morning")?"selected":""}>${x[1]}</option>`).join("")}</select>
 <label class="l">Exact time <span class="mute">(optional)</span></label><input id="ap_t" type="time" value="${esc(a.time)}">
 <label class="l">Reason <span class="mute">(optional)</span></label><input id="ap_r" value="${esc(a.purpose)}" maxlength="120" placeholder="Routine check-up">
 <p class="err" id="m_err"></p><div class="row"><button onclick="saveAppt()">Save</button><button class="alt" onclick="S.modal=null;render()">Cancel</button></div></div></div>`}
async function saveAppt(){const a=S.modal.appt,v={doctor_id:+$("ap_d").value,elder:$("ap_e")?+$("ap_e").value:0,date:$("ap_dt").value,session:$("ap_s").value,time:$("ap_t").value,purpose:$("ap_r").value.trim()};
 if(!v.doctor_id)return merr("Add a doctor first.");if(!v.date)return merr("Choose the appointment date.");
 try{if(S.live){await api("/api/appts","POST",{...v,id:a.id,status:a.status||"upcoming"});apply(await api("/api/state"))}
  else{let ap;if(a.id){ap=S.appts.find(x=>x.id===a.id);Object.assign(ap,v)}else{ap={id:Date.now(),status:"upcoming",...v};S.appts.push(ap)}apptTask(ap);log("Appointment "+(a.id?"changed":"booked")+": "+S.doctors.find(d=>d.id===v.doctor_id).name+", "+v.date)}
  S.modal=null;render()}catch(e){merr(e.message)}}
async function apptSet(id,st){try{if(S.live){await api("/api/appts/status","POST",{id,status:st});apply(await api("/api/state"))}else{const ap=S.appts.find(x=>x.id===id);ap.status=st;apptTask(ap);log("Appointment marked "+st)}}catch(e){alert(e.message)}render()}
async function apptDel(id){if(!confirm("Delete this appointment?"))return;try{if(S.live){await api("/api/appts/delete","POST",{id});apply(await api("/api/state"))}else{S.tasks=S.tasks.filter(t=>t.appt!==id);S.appts=S.appts.filter(a=>a.id!==id);log("Appointment deleted")}}catch(e){alert(e.message)}render()}

/* ---------- Documents: the elders' medical files (primary caregiver only). Stored on the server; opened only when asked. ---------- */
const fmtSize=n=>n>=1048576?(n/1048576).toFixed(1)+" MB":Math.max(1,Math.round(n/1024))+" KB";
const docMime=f=>{if(!f)return"";if(Object.values(DMIME).includes(f.type))return f.type;return DMIME[(f.name.split(".").pop()||"").toLowerCase()]||""};
function files(){
 if(S.me!==0)return `<h2 style="margin-top:22px">Documents</h2><div class="card">Medical documents are private to the primary caregiver.</div>`;
 const l=S.documents.filter(d=>S.eSel==="all"||d.elder===S.eSel);
 return `<div class="row" style="margin-top:22px"><h2 class="grow">Medical documents</h2><button onclick="S.modal={upload:{elder:S.eSel==='all'?0:S.eSel}};render()">+ Add document</button></div>${elderChips()}
 ${l.length?l.map(d=>`<div class="card"><div class="row"><div class="ico" style="margin:0">${d.mime==="application/pdf"?"📄":"🖼️"}</div><div class="grow"><h3>${esc(d.title)}</h3>
 <p><span class="tag">${esc(d.category)}</span>${S.elders.length>1?` <span class="tag">${esc(enmK(d.elder))}</span>`:""}</p>
 <p class="mute">${d.doc_date?"Dated "+esc(fmtD(d.doc_date))+" · ":""}${esc(d.filename)} · ${fmtSize(d.size)} · added ${esc(new Date(d.created_at).toLocaleDateString([],{day:"numeric",month:"short",year:"numeric"}))}</p></div></div>
 <div class="row" style="margin-top:10px"><button onclick="viewDoc(${d.id})">👁 View</button><button class="bad" onclick="docDel(${d.id})">Delete</button></div></div>`).join(""):
 `<div class="card mute">${S.documents.length?"No documents for this elder yet.":"No documents yet."}</div>`}`}
function uploadModal(){const u=S.modal.upload;return `<div class="overlay"><div class="sheet"><h3>Add a medical document</h3><p class="mute">PDF, JPG, PNG or WEBP, up to 8 MB.</p>
 <label class="l">File</label><input id="up_f" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*" onchange="const t=$('up_t');if(this.files[0]&&!t.value)t.value=this.files[0].name.replace(/\\.[^.]+$/,'').replace(/[_-]+/g,' ').slice(0,80)">
 <label class="l">Document name</label><input id="up_t" maxlength="80" placeholder="Blood test report">
 <label class="l">Type</label><select id="up_c">${DCATS.map(c=>`<option>${c}</option>`).join("")}</select>
 ${S.elders.length>1?`<label class="l">For which elder</label><select id="up_e">${S.elders.map((e,i)=>`<option value="${i}" ${i===(u.elder||0)?"selected":""}>${esc(e.name)}</option>`).join("")}</select>`:""}
 <p class="err" id="m_err"></p><div class="row"><button id="up_go" onclick="uploadDoc()">Save document</button><button class="alt" onclick="S.modal=null;render()">Cancel</button></div></div></div>`}
async function uploadDoc(){const f=$("up_f").files[0],t=$("up_t").value.trim(),c=$("up_c").value,d="",e=$("up_e")?+$("up_e").value:0,mime=docMime(f);
 const bad=!f?"Choose a file first.":!mime?"Only PDF, JPG, PNG or WEBP files can be stored.":f.size>DMAX?"This file is larger than 8 MB.":t.length<2?"Give the document a name.":"";if(bad)return merr(bad);
 const go=$("up_go");go.disabled=true;go.textContent="Saving…";merr("");
 try{if(S.live){let r;try{r=await fetch("/api/documents",{method:"POST",headers:{"Content-Type":mime,"x-token":TOKEN,"x-title":encodeURIComponent(t),"x-category":encodeURIComponent(c),"x-docdate":d,"x-elder":String(e),"x-filename":encodeURIComponent(f.name)},body:f})}catch(x){throw new Error("Cannot reach the server. Check your connection and try again.")}
   const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||"Could not save the document.");apply(await api("/api/state"))}
  else{S.documents.unshift({id:Date.now(),elder:e,title:t,category:c,doc_date:d,filename:f.name,mime,size:f.size,created_at:Date.now(),url:URL.createObjectURL(f)});log("Medical document added: "+t)}
  S.modal=null;render()}catch(x){merr(x.message);go.disabled=false;go.textContent="Save document"}}
async function viewDoc(id){const d=S.documents.find(x=>x.id===id);if(!d)return;S.modal={view:{d,url:d.url||"",busy:!d.url}};render();if(d.url)return;
 try{const r=await fetch("/api/documents/"+id+"/file",{headers:{"x-token":TOKEN}});if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(j.error||"Could not open this document.")}
  const url=URL.createObjectURL(await r.blob()),v=S.modal&&S.modal.view;if(v&&v.d.id===id){v.url=url;v.busy=false;render()}else URL.revokeObjectURL(url)}
 catch(e){const v=S.modal&&S.modal.view;if(v){v.err=e.message.startsWith("Failed")?"Cannot reach the server.":e.message;v.busy=false;render()}}}
function closeView(){const v=S.modal&&S.modal.view;if(v&&v.url&&!v.d.url)URL.revokeObjectURL(v.url);S.modal=null;render()}
function viewModal(){const v=S.modal.view,d=v.d,pdf=d.mime==="application/pdf";
 return `<div class="overlay"><div class="sheet" style="max-width:920px"><div class="row"><h3 class="grow">${esc(d.title)}</h3><button class="alt mini" onclick="closeView()">✕ Close</button></div>
 <p class="mute">${esc(d.category)}${S.elders.length>1?" · "+esc(enmK(d.elder)):""}${d.doc_date?" · "+esc(fmtD(d.doc_date)):""}</p>
 ${v.busy?`<p>Opening…</p>`:v.err?`<p class="err">${esc(v.err)}</p>`:
 `<div class="row" style="margin:10px 0"><a class="lnk" href="${v.url}" target="_blank" rel="noopener">Open in new tab</a><a class="lnk alt" href="${v.url}" download="${esc(d.filename)}">Download</a></div>
 ${pdf?`<iframe src="${v.url}" title="${esc(d.title)}" style="width:100%;height:62vh;border:1px solid var(--line);border-radius:8px"></iframe><p class="mute">If the preview is blank on your phone, tap “Open in new tab”.</p>`
 :`<div style="text-align:center"><img src="${v.url}" alt="${esc(d.title)}" style="max-width:100%;max-height:66vh;border-radius:8px"></div>`}`}</div></div>`}
async function docDel(id){const d=S.documents.find(x=>x.id===id);if(!confirm("Delete “"+d.title+"”? This cannot be undone."))return;
 try{if(S.live){await api("/api/documents/delete","POST",{id});apply(await api("/api/state"))}else{if(d.url)URL.revokeObjectURL(d.url);S.documents=S.documents.filter(x=>x.id!==id);log("Medical document deleted: "+d.title)}}catch(e){alert(e.message)}render()}
function appView(){
 const el=S.me==="e";
 const tabs=el?[]:[["board","Task board"],["mine","My tasks"+(offers().length?" ("+offers().length+")":"")],["swaps","Swap requests"+badge()],["docs","Doctors"]].concat(S.me===0?[["files","Documents"],["dash","Dashboard"]]:[]);
 const body=el?elderV():({board,mine,swaps,docs,files,dash}[S.tab]||board)();
 const me=el?curElder().name:S.members[S.me].name;
 const opts=S.members.map((m,i)=>m.joined?`<option value="${i}" ${i===S.me?"selected":""}>${esc(m.name)}${i?"":" (admin)"}</option>`:"").join("")+S.elders.map((e,i)=>e.joined?`<option value="e${i}" ${el&&i===S.eIdx?"selected":""}>${esc(e.name)} (elder)</option>`:"").join("");
 const who_=S.live?`Signed in as <b>${esc(me)}</b> <button class="alt" style="padding:4px 10px" onclick="logout()">Log out</button>`:`Demo: switch phone <select style="width:auto;padding:6px 10px" onchange="selWho(this.value)">${opts}</select>`;
 return `<div class="app"><div class="top"><div class="wrap"><div class="row"><div class="grow"><b>Care circle for ${esc(S.elders.map(e=>e.name).join(" and "))}</b></div><label class="mute">${who_}</label></div>
 ${tabs.length?`<nav>${tabs.map(t=>`<button class="${S.tab===t[0]?"on":""}" onclick="S.tab='${t[0]}';render()">${t[1]}</button>`).join("")}</nav>`:""}</div></div><div class="wrap narrow">${el||S.tab==="docs"||S.tab==="files"?"":remBanner()}${body}</div></div>`;
}
function badge(){const n=inbox().length;return n?` (${n})`:""}
function inbox(){return S.swaps.filter(s=>s.state==="pending"&&s.from!==S.me&&(s.to==="all"||s.to===S.me))}
function load(i){return S.tasks.filter(t=>eff(t)===i).length}
function board(){
 const me=S.members[S.me];
 const wel=S.welcome?`<div class="card" style="border-left:8px solid var(--good)"><b>You are in! 🎉</b><p>You are now an emergency contact. If ${esc(S.elders.map(e=>e.name).join(" or "))} presses SOS, you will get an SMS and an alarm on this phone. Pick tasks below or accept the ones sent to you.</p><button class="alt" onclick="S.welcome=false;render()">Got it</button></div>`:"";
 return wel+`<h2 style="margin-top:22px">Task board</h2><p class="mute">Pick what you can do. Tasks matching your interests are marked.</p><div class="row">${S.members.map((m,i)=>`<span class="tag">${esc(m.name)}: ${load(i)}</span>`).join(" ")}</div>`+
 elderChips()+visTasks().map(t=>{const o=t.owner,open=o==null;
  return `<div class="card"><div class="row"><div class="grow"><h3>${t.icon} ${esc(t.title)}${etag(t)}</h3><p class="mute">${whenTxt(t)} ${remTag(t)}${!t.date&&(t.rep==="Weekly"||t.rep==="Monthly")&&lead(t)>=0?' <span class="mute">· add a date to get a reminder</span>':""}</p>
  <p>${open&&t.offer!=null?`<span class="tag s-swap">Waiting for ${esc(nm(t.offer))} to accept</span>`:open?'<span class="tag s-open">Open</span>':`Owner: <b>${esc(nm(o))}</b>`}${t.backup!=null?` · Backup: ${esc(nm(t.backup))}`:""} ${open&&(me.prefs||[]).includes(t.cat)?'<span class="tag s-done">Matches your interests</span>':""}</p></div>
  <div class="row">${open&&t.offer===S.me?`<button onclick="acceptTask(${t.id})">Accept</button><button class="alt" onclick="declineTask(${t.id})">Decline</button>`:open?`<button onclick="claim(${t.id})">I’ll take this</button>`:""}${open&&S.me===0?assignUI(t):""}${!open&&o!==S.me&&t.backup==null?`<button class="alt" onclick="backup(${t.id})">Be backup</button>`:""}${S.me===0||o===S.me?`<button class="alt" onclick="S.modal={edit:${t.id}};render()">📅 Date &amp; reminder</button>`:""}</div></div></div>`}).join("")+
 `<div class="card"><h3>Add a care need</h3><div class="row" style="margin-top:8px">${S.elders.length>1?`<select id="nte" style="width:auto">${S.elders.map((e,i)=>`<option value="${i}" ${i===(S.eSel==="all"?0:S.eSel)?"selected":""}>for ${esc(e.name)}</option>`).join("")}</select>`:""}<input id="nt" class="grow" placeholder="e.g. Physiotherapy visit"><input id="ntm" type="time" value="10:00" style="width:auto"></div>
 <div class="row" style="margin-top:10px;align-items:flex-end"><div><label class="l" for="ntd" style="margin:0 0 4px">Date <span class="mute" style="font-weight:400">(optional)</span></label><input id="ntd" type="date" min="${ymd(new Date())}" style="width:auto"></div><div><label class="l" for="ntr" style="margin:0 0 4px">Remind</label><select id="ntr" style="width:auto">${remOpts(30)}</select></div><button onclick="addTask()">Add task</button></div>
 <p class="mute" style="margin-top:8px">The person who takes the task gets a reminder by SMS${S.live?"":" (and on screen in this demo)"}. Leave the date empty for a task with no fixed day.</p></div>`;
}
function assignUI(t){const o=S.members.map((m,i)=>i!==S.me&&m.joined?`<option value="${i}" ${t.offer===i?"selected":""}>${esc(m.name)}</option>`:"").join("");
 return o?`<select id="as${t.id}" style="width:auto" aria-label="Assign to"><option value="">Assign to…</option>${o}</select><button class="alt" onclick="assign(${t.id})">Assign</button>${t.offer!=null?`<button class="bad" onclick="cancelOffer(${t.id})">Cancel</button>`:""}`:""}
function assign(id){const v=$("as"+id).value;if(v==="")return;const t=S.tasks.find(x=>x.id===id);t.offer=+v;log(nm(S.me)+" asked "+nm(t.offer)+" to take “"+t.title+"”");render()}
function cancelOffer(id){const t=S.tasks.find(x=>x.id===id);t.offer=null;log(nm(S.me)+" cancelled the request for “"+t.title+"”");render()}
function acceptTask(id){const t=S.tasks.find(x=>x.id===id);t.owner=S.me;t.offer=null;log(nm(S.me)+" accepted “"+t.title+"”");render()}
function declineTask(id){const t=S.tasks.find(x=>x.id===id);t.offer=null;log(nm(S.me)+" declined “"+t.title+"”. It is open again");render()}
function claim(id){const t=S.tasks.find(x=>x.id===id);t.owner=S.me;t.offer=null;log(nm(S.me)+" claimed “"+t.title+"”");render()}
function backup(id){const t=S.tasks.find(x=>x.id===id);t.backup=S.me;log(nm(S.me)+" is backup for “"+t.title+"”");render()}
function addTask(){const v=$("nt").value.trim();if(!v)return;S.tasks.push({id:Date.now(),elder:$("nte")?+$("nte").value:0,cat:"",icon:"📌",title:v,time:$("ntm").value,rep:"One-time",date:$("ntd").value||"",remind:+$("ntr").value,owner:null,backup:null,temp:null,today:"pending",changed:null});log(nm(S.me)+" added need “"+v+"”"+($("ntd").value?" for "+fmtD($("ntd").value):""));render()}
function saveWhen(){const t=S.tasks.find(x=>x.id===S.modal.edit);const d=$("ed").value||"",r=+$("er").value,tm=$("et").value;if(!tm){$("et").classList.add("bad");return}if(r===1440&&!d){$("ed").classList.add("bad");return}t.date=d;t.time=tm;t.remind=r;log(nm(S.me)+" set “"+t.title+"” to "+(d?fmtD(d)+" ":"")+tm+(r<0?", no reminder":", with a reminder"));S.modal=null;render()}
function editModal(){const t=S.tasks.find(x=>x.id===S.modal.edit);return `<div class="overlay"><div class="sheet"><h3>${t.icon} ${esc(t.title)}</h3><p class="mute">${t.rep}</p>
 <label class="l" for="et">Time</label><input id="et" type="time" value="${esc(t.time)}">
 <label class="l" for="ed">Date <span class="mute" style="font-weight:400">(optional)</span></label><input id="ed" type="date" value="${esc(t.date||"")}">
 <label class="l" for="er">Send a reminder</label><select id="er">${remOpts(lead(t))}</select>
 <p class="mute" style="margin-top:8px">The reminder goes to whoever is doing this task. Without a date, daily and one-time tasks are reminded at their time; weekly and monthly tasks need a date.</p>
 <div class="row" style="margin-top:14px"><button onclick="saveWhen()">Save</button><button class="alt" onclick="S.modal=null;render()">Cancel</button></div></div></div>`}
const stTag=t=>({pending:'<span class="tag">Pending</span>',done:'<span class="tag s-done">Done</span>',swap:'<span class="tag s-swap">Swap requested</span>',risk:'<span class="tag s-risk">At risk</span>',missed:'<span class="tag s-missed">Missed</span>'}[t.today]);
function mine(){
 const l=S.tasks.filter(t=>eff(t)===S.me||(t.today==="swap"&&t.owner===S.me));
 const off=offers().map(t=>`<div class="card" style="border-left:8px solid var(--hi)"><div class="row"><div class="grow"><h3>${t.icon} ${esc(t.title)}${etag(t)}</h3><p class="mute">${whenTxt(t)}</p><p><b>${esc(nm(0))}</b> asked you to take this task.</p></div><div class="row"><button onclick="acceptTask(${t.id})">Accept</button><button class="alt" onclick="declineTask(${t.id})">Decline</button></div></div></div>`).join("");
 return `<h2 style="margin-top:22px">My tasks today</h2>`+off+(l.length?l.map(t=>`<div class="card"><div class="row"><div class="grow"><h3>${t.icon} ${esc(t.title)}${etag(t)}</h3><p class="mute">${t.date?(t.date===ymd(new Date())?"Today":fmtD(t.date))+" · ":""}${t.time}${t.temp!=null?" · covering for "+esc(nm(t.owner)):""} ${remTag(t)}</p>${stTag(t)}</div>
 <div class="row">${t.today==="pending"?`<button onclick="done(${t.id})">Mark done</button><button class="bad" onclick="S.modal={swap:${t.id}};render()">Can’t do this</button><button class="alt" onclick="S.modal={edit:${t.id}};render()">📅 Date &amp; reminder</button>`:""}</div></div></div>`).join(""):`<div class="card">Nothing assigned to you yet. Open the Task board and tap “I’ll take this”, or wait for a request.</div>`);
}
function done(id){const t=S.tasks.find(x=>x.id===id);t.today="done";log(nm(S.me)+" completed “"+t.title+"”");render()}
function modalView(){
 if(S.modal.doctor)return doctorModal();if(S.modal.appt)return apptModal();if(S.modal.upload)return uploadModal();if(S.modal.view)return viewModal();
 if(S.modal.edit!==undefined)return editModal();
 if(S.modal.addElder)return addElderModal();
 if(S.modal.phone!==undefined)return phoneModal();
 if(S.modal.join!==undefined)return joinModal();
 if(S.modal.invite!==undefined)return inviteModal();
 const t=S.tasks.find(x=>x.id===S.modal.swap);
 return `<div class="overlay"><div class="sheet"><h3>Can’t do “${esc(t.title)}”?</h3>
 <label class="l">Ask who</label><select id="sw"><option value="all">Everyone</option>${S.members.map((m,i)=>i!==S.me&&m.joined?`<option value="${i}">${esc(m.name)}</option>`:"").join("")}</select>
 <label class="l">Handover note</label><textarea id="sn" rows="2" placeholder="e.g. Prescription is in the blue folder"></textarea>
 <label class="l">Just this once, or from now on?</label><select id="sc"><option value="once">Just this once</option><option value="perm">From now on</option></select>
 <label class="l" style="font-weight:400"><input type="checkbox" id="su" style="width:auto;margin-right:8px">Urgent</label>
 <div class="row" style="margin-top:12px"><button onclick="sendSwap(${t.id})">Send request</button><button class="alt" onclick="S.modal=null;render()">Cancel</button></div></div></div>`;
}
const who=k=>String(k)[0]==="e"?S.elders[+String(k).slice(1)]:S.members[+k];
function selWho(v){if(v[0]==="e"){S.me="e";S.eIdx=+v.slice(1)}else S.me=+v;S.tab="board";render()}
async function sendInvite(k){
 if(!S.live){const o=who(k);o.invited=true;log("Invite SMS sent to "+o.name+" (+91 "+o.phone+")");S.modal={phone:k};render();return}
 try{const j=await api("/api/invite","POST",{k});who(k).invited=true;S.modal={invite:j,k}}catch(e){S.modal={invite:{error:e.message},k}}render();
}
function inviteModal(){
 const j=S.modal.invite,o=who(S.modal.k);
 if(j.error)return `<div class="overlay"><div class="sheet"><p class="err">${esc(j.error)}</p><button onclick="S.modal=null;render()">Close</button></div></div>`;
  return `<div class="overlay"><div class="sheet"><h3>Invite ${esc(o.name)}</h3>
 <p class="mute">They log in with their own mobile number (+91 ${esc(o.phone)}) and a code we text them. No password.</p><p><b>1.</b> Scan this code with their phone camera:</p><div id="qr" style="background:#fff;padding:8px;width:192px;margin:6px auto"></div>
 <p><b>2.</b> Or send the link:</p>
 <div class="row"><button id="cpb" onclick="copyInvite('${esc(j.link)}')">Copy link</button></div>
 <div class="card mute" style="word-break:break-all;margin-top:10px">${esc(j.link)}</div>
 <button class="alt" onclick="S.modal=null;render()">Close</button></div></div>`;
}
function copyInvite(link){
 const b=$("cpb"),done=()=>{if(b){b.textContent="Copied ✓";setTimeout(()=>{b.textContent="Copy link"},1800)}};
 if(navigator.clipboard&&window.isSecureContext){navigator.clipboard.writeText(link).then(done,()=>fallbackCopy(link,done))}else fallbackCopy(link,done);
}
function fallbackCopy(link,done){const t=document.createElement("textarea");t.value=link;document.body.appendChild(t);t.select();try{document.execCommand("copy")}catch(e){}document.body.removeChild(t);done()}
function acceptInvite(k){const o=who(k);o.joined=true;log(o.name+" accepted the invite and joined");S.modal=null;render()}
function phoneModal(){
 const k=S.modal.phone,o=who(k),el=String(k)[0]==="e";
 return `<div class="overlay"><div class="sheet"><p class="mute">📱 Simulated SMS received on +91 ${esc(o.phone)}</p>
 <div class="card" style="background:var(--tint)"><b>KinCare</b><p>${el?`Hello ${esc(o.name)}, your family has set up KinCare so they can look after your daily needs together. You will see a simple screen with your day.`:`Hello ${esc(o.name)}, ${esc(S.members[0].name)} has invited you to join the care circle for ${esc(S.elders.map(e=>e.name).join(" and "))}. You can choose the tasks you can help with.`}</p></div>
 <div class="row"><button onclick="acceptInvite('${k}')">Accept invite</button><button class="alt" onclick="S.modal=null;render()">Close</button></div></div></div>`;
}
function sendSwap(id){
 const t=S.tasks.find(x=>x.id===id),to=$("sw").value;
 S.swaps.push({id:Date.now(),task:id,from:S.me,to:to==="all"?"all":+to,note:$("sn").value,scope:$("sc").value,urgent:$("su").checked,state:"pending",esc:false});
 t.today="swap";log(nm(S.me)+" asked "+(to==="all"?"everyone":nm(+to))+" to cover “"+t.title+"”");S.modal=null;render();
}
function swaps(){
 const inb=inbox(),sent=S.swaps.filter(s=>s.from===S.me);
 return `<h2 style="margin-top:22px">Requests for you</h2>`+(inb.length?inb.map(s=>{const t=S.tasks.find(x=>x.id===s.task);
 return `<div class="card"><h3>${t.icon} ${esc(t.title)} at ${t.time}${t.date?" on "+fmtD(t.date):""}</h3><p>${esc(nm(s.from))} can’t do this ${s.scope==="perm"?"from now on":"this time"}. ${s.urgent||s.esc?'<span class="tag s-risk">Urgent</span>':""}</p>
 ${s.note?`<p class="mute">Note: ${esc(s.note)}</p>`:""}<div class="row"><button onclick="answer(${s.id},true)">Accept</button><button class="alt" onclick="answer(${s.id},false)">Decline</button></div></div>`}).join(""):`<div class="card mute">No requests waiting for you.</div>`)+
 `<h2>Requests you sent</h2>`+(sent.length?sent.map(s=>`<div class="card">${esc(S.tasks.find(x=>x.id===s.task).title)}: <b>${s.state}</b>${s.state==="accepted"?" by "+esc(nm(s.by)):""}</div>`).join(""):`<div class="card mute">None yet.</div>`);
}
function answer(id,ok){
 const s=S.swaps.find(x=>x.id===id),t=S.tasks.find(x=>x.id===s.task);
 if(ok){s.state="accepted";s.by=S.me;t.changed=nm(s.from);if(s.scope==="perm"){t.owner=S.me;t.temp=null}else t.temp=S.me;t.today="pending";log(nm(S.me)+" accepted “"+t.title+"” from "+nm(s.from))}
 else{s.state="declined";t.today="risk";log(nm(S.me)+" declined “"+t.title+"”, now at risk")}
 render();
}
function elderV(){
 const el=curElder(),l=S.tasks.filter(t=>(t.elder||0)===S.eIdx).sort((a,b)=>(a.date||"").localeCompare(b.date||"")||a.time.localeCompare(b.time));
 return `<div class="elder"><p class="big" style="margin-top:22px">Hello, ${esc(el.name)}</p>
 <div class="card" style="text-align:center"><h3>Emergency</h3><p class="mute">In an emergency, press and hold the red button. Your phone will call <b>${esc(S.members[0]?S.members[0].name:"your family")}</b> and your family will get an alarm.</p><div id="sos-root"></div><p class="mute" style="margin-top:10px">${S.members.filter(m=>m.joined).length?"Alerts go to: <b>"+S.members.filter(m=>m.joined).map(m=>esc(m.name)).join(", ")+"</b>":"Ask your family to join KinCare so they can help you."}</p></div>
 <div class="card" style="background:var(--tint);display:flex;gap:14px;align-items:center"><span style="font-size:2.2rem" aria-hidden="true">🎤</span><p style="margin:0">Tap the blue microphone at the bottom of the screen and talk to me. English, Hindi or Marathi.</p></div>
 <p class="mute">Here is your day.</p>`+l.map(t=>{
 const who=eff(t)==null?"We are finding someone to help":esc(nm(eff(t)))+(t.today==="done"?" has done this":" will help you");
 return `<div class="card"><h3>${t.date?(t.date===ymd(new Date())?"Today":fmtD(t.date))+", ":""}${t.time}  ${t.icon} ${esc(t.title)}</h3><p>${who}${t.changed&&t.today!=="done"?` <span class="tag">changed from ${esc(t.changed)}</span>`:""}</p>${t.today==="done"?'<span class="tag s-done">Done</span>':""}</div>`}).join("")+`</div>`;
}
function people(){return [...S.members.map((m,i)=>({k:i,n:m.name,r:i?m.rel:"Primary caregiver"+(m.rel&&m.rel!=="Primary caregiver"?" ("+m.rel+")":""),o:m})),...S.elders.map((e,i)=>({k:"e"+i,n:e.name,r:"Elder",o:e}))]}
function dash(){
 if(S.me!==0)return `<h2 style="margin-top:22px">Dashboard</h2><div class="card">The dashboard is for the primary caregiver.</div>`;
 const pct=m=>{const l=S.tasks.filter(t=>eff(t)===m);return l.length?Math.round(100*l.filter(t=>t.today==="done").length/l.length):0};
 const total=S.tasks.length?Math.round(100*S.tasks.filter(t=>t.today==="done").length/S.tasks.length):0;
 const pend=people().filter(p=>!p.o.joined).length,sosList=S.members.filter((m,i)=>i&&m.joined);
 return `<h2 style="margin-top:22px">Dashboard</h2>
 ${S.live?`<div class="card" style="border-left:8px solid var(--hi)"><h3>👨‍👩‍👧 Invite family members</h3><p class="mute">They scan the QR code or open the link, then add their own name and mobile number. No typing for you.</p><div class="row"><button onclick="S.modal={join:1};render()">Show QR code and link</button><button class="alt" onclick="shareJoin()">Share</button></div></div>
 <div class="card"><h3>🚨 Emergency contacts (${S.members.filter(m=>m.joined).length})</h3><p class="mute">When ${esc(S.elders.map(e=>e.name).join(" or "))} holds the SOS button, all of these people get an SMS and alarm.</p>${S.members.filter(m=>m.joined).map((m,i)=>`<p><b>${esc(m.name)}</b> <span class="mute">${esc(m.rel||"")} · +91 ${esc(m.phone)}</span></p>`).join("")}${sosList.length?"":`<p class="err">Only you so far. Invite family so SOS reaches more people.</p>`}</div>`:""}
 ${pend?`<div class="card" style="border-left:8px solid var(--hi)"><b>${pend} ${pend===1?"person hasn’t":"people haven’t"} joined yet.</b> Send them a text. They open KinCare and log in with their own mobile number.</div>`:""}
 <div class="card"><div class="row"><h3 class="grow">Elders in this family: ${S.elders.length}</h3>${S.elders.length<5?`<button class="alt" onclick="S.modal={addElder:1};render()">+ Add an elder</button>`:""}</div>
 ${S.elders.map((e,i)=>{const l=S.tasks.filter(t=>(t.elder||0)===i),p=l.length?Math.round(100*l.filter(t=>t.today==="done").length/l.length):0;return `<div class="card"><h3>${esc(e.name)}, age ${esc(e.age)} <span class="tag">🎤 ${esc(e.lang||"English")}</span></h3><p class="mute">Health notes (admin only): ${esc(e.cond)||"none entered"}${e.allergy?" · Allergies: "+esc(e.allergy):""}</p><p>Progress today: <b>${p}%</b></p><div class="bar"><i style="width:${p}%"></i></div></div>`}).join("")}
 <p>Overall progress today: <b>${total}%</b></p><div class="bar"><i style="width:${total}%"></i></div></div>
 <div class="card"><h3>People and invites</h3>`+people().map(p=>`<div class="row" style="margin:12px 0"><div class="grow"><b>${esc(p.n)}</b> <span class="mute">${esc(p.r)} · +91 ${esc(p.o.phone)}</span></div>${p.o.joined?'<span class="tag s-done">Joined</span>':String(p.k)[0]!=="e"?'<span class="tag s-swap">Not joined</span>':p.o.invited?`<span class="tag s-swap">Not logged in yet</span><button class="alt" onclick="${S.live?"sendInvite('"+p.k+"')":"S.modal={phone:'"+p.k+"'};render()"}">${S.live?"Resend or share":"Open on their phone"}</button>`:`<button onclick="sendInvite('${p.k}')">Send invite</button>`}${String(p.k)[0]!=="e"?`<span class="mute">${load(p.k)} tasks · ${pct(p.k)}% done</span>`:""}</div>`).join("")+`</div>
 <div class="card scroll"><h3>All tasks</h3><table><tr><th>Task</th>${S.elders.length>1?"<th>For</th>":""}<th>Date</th><th>Time</th><th>Reminder</th><th>Owner</th><th>Status</th></tr>${S.tasks.map(t=>`<tr><td>${t.icon} ${esc(t.title)}</td>${S.elders.length>1?`<td>${esc(enm(t))}</td>`:""}<td>${t.date?fmtD(t.date):"–"}</td><td>${t.time}</td><td>${lead(t)<0?"Off":remTag(t)}</td><td>${t.owner==null?(t.offer!=null?`<span class="tag s-swap">Waiting for ${esc(nm(t.offer))}</span>`:'<span class="tag s-open">Open</span>'):esc(nm(eff(t)))}</td><td>${stTag(t)}</td></tr>`).join("")}</table></div>
 <div class="card"><h3>Activity log</h3>${S.log.map(l=>`<p class="log">${esc(l)}</p>`).join("")}</div>`;
}
const visTasks=()=>S.eSel==="all"?S.tasks:S.tasks.filter(t=>(t.elder||0)===S.eSel);
function elderChips(){if(S.elders.length<2)return "";const c=(v,t)=>`<button class="chip ${S.eSel===v?"on":""}" onclick="S.eSel=${JSON.stringify(v)};render()">${t}</button>`;
 return `<div class="chips" style="margin:12px 0">${c("all","All elders")}${S.elders.map((e,i)=>c(i,esc(e.name))).join("")}</div>`}
function addElderModal(){const m=S.modal;return `<div class="overlay"><div class="sheet"><h3>Add an elder</h3><p class="mute">Each elder gets their own login, tasks and voice assistant.</p>
 <label class="l">Full name</label><input id="ae_n"><label class="l">Age</label><input id="ae_a" type="number" min="40" max="120">
 <label class="l">Gender</label><select id="ae_g"><option>Female</option><option>Male</option><option>Other</option></select>
 <label class="l">Language for the voice assistant</label><select id="ae_l"><option>English</option><option>Hindi</option><option>Marathi</option></select>
 <label class="l">Mobile number</label><input id="ae_p" type="tel" inputmode="numeric" maxlength="10" oninput="num(this,10)">${m.err?`<p class="err">${esc(m.err)}</p>`:""}
 <div class="row" style="margin-top:12px"><button onclick="addElder()">Add elder</button><button class="alt" onclick="S.modal=null;render()">Cancel</button></div></div></div>`}
async function addElder(){
 const e={name:$("ae_n").value.trim(),age:$("ae_a").value,gender:$("ae_g").value,lang:$("ae_l").value,phone:$("ae_p").value,mob:"Walks independently",cond:"",allergy:""};
 const bad=!V.name(e.name)?"Enter a valid name: letters only.":!(+e.age>=40&&+e.age<=120)?"Enter an age between 40 and 120.":!V.phone(e.phone)?"Enter exactly 10 digits.":[...S.members,...S.elders].some(p=>p.phone===e.phone)?"This number is already used in this family.":"";
 if(bad){S.modal={addElder:1,err:bad};render();return}
 const tasks=seedTasks(S.elders.length);
 try{if(S.live){await api("/api/elders","POST",{elder:e,tasks});apply(await api("/api/state"))}else{S.elders.push({...e,invited:false,joined:false});S.tasks.push(...tasks);log(e.name+" was added as an elder")}S.modal=null}
 catch(x){S.modal={addElder:1,err:x.message}}render()}
boot();
