// ═══════════════════════════════════════════
// ฟีเจอร์เสริมของจอหลัก — โหลดก่อนสคริปต์ใน index.html แล้วถูกเรียกจากที่นั่น
// ประวัติ · เพลงคั่นเวลา · เอฟเฟกต์ร้องจบ · ประกาศบนจอ 2 · เพลงแนะนำ · รีโมต · สำรองไฟล์ · ซิงก์
// ═══════════════════════════════════════════
function el(id) { return document.getElementById(id); }
function lsGet(k, def) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch(_) { return def; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch(_) { return false; } }

// ── ประวัติเพลงที่ร้องแล้ว ──
var LOG_MAX = 2000, LOG_SHOW = 300;            // เก็บนานพอให้เห็นเพลงประจำ · รายการล่าสุดแสดงแค่ส่วนท้าย
var logView = 'new', favKey = '';              // 'new' = ล่าสุด · 'fav' = เพลงประจำของ favKey
var songLog = cleanLog(lsGet('yp5_log', []));   // [{at, singer, item}] เก่า → ใหม่
function cleanLog(a) {
  return (Array.isArray(a) ? a : []).filter(function(h){ return h && h.item && SONG_ID.test(h.item.id) && h.at > 0; }).map(function(h){
    return { at:Number(h.at), singer:String(h.singer||'').slice(0,40), item:{ id:h.item.id, title:String(h.item.title||''), ch:String(h.item.ch||'') } };
  }).slice(-LOG_MAX);
}
function saveLog() { lsSet('yp5_log', songLog); }
function logDrop(e) {      // เพลงเล่นไม่ได้ หรือกำลังจะเริ่มใหม่หลังรีเฟรช → ไม่นับซ้ำ
  for (var i = songLog.length-1; i >= 0; i--)
    if (songLog[i].singer === e.singer && songLog[i].item.id === e.item.id) { songLog.splice(i,1); break; }
  saveLog();
}
function logAdd(e) {
  if (e.again) { logDrop(e); e.again = false; }
  songLog.push({ at:Date.now(), singer:e.singer, item:{ id:e.item.id, title:e.item.title, ch:e.item.ch } });
  songLog = songLog.slice(-LOG_MAX); saveLog();
}
function openLog(view) { logView = view || 'new'; renderLog(); el('logDlg').showModal(); }
function logTab(v) { logView = v; renderLog(); el('logList').scrollTop = 0; }
// คนที่เคยร้อง เรียงตามจำนวนเพลง: [{key, name, n, songs:[{item, n, at}]}] · เพลงเรียงตามจำนวนครั้ง แล้วตามวันล่าสุด
function favPeople() {
  var by = {};
  songLog.forEach(function(h) {
    var k = singerKey(h.singer), p = by[k] = by[k] || { key:k, n:0, at:{} }, s = p.at[h.item.id] = p.at[h.item.id] || { n:0 };
    p.name = h.singer.trim(); p.n++; s.item = h.item; s.n++; s.at = h.at;
  });
  return Object.keys(by).map(function(k) {
    var p = by[k]; p.songs = Object.keys(p.at).map(function(id){ return p.at[id]; }).sort(function(a,b){ return b.n - a.n || b.at - a.at; });
    return p;
  }).sort(function(a,b){ return b.n - a.n || a.name.localeCompare(b.name, 'th'); });
}
function favCur(ps) { return ps.find(function(p){ return p.key === favKey; }) || ps[0]; }
function logDay(at) { return new Date(at).toLocaleDateString('th-TH', { day:'numeric', month:'short', year:new Date(at).getFullYear() === new Date().getFullYear() ? undefined : '2-digit' }); }
async function logSing(singer, item) {
  var dup = queueDup(item.id);
  if (dup && !await ask('เพิ่มเพลงซ้ำเข้าคิวให้ ' + singer + '?\n' + dup, 'เพิ่มซ้ำ')) return;
  el('logDlg').close(); addToQueue({ qid:newId(), singer:singer, item:item });
}
// รวมคนที่พิมพ์ชื่อไว้หลายแบบ: ย้ายประวัติ คิว และรอบสลับคิวของ from ไปเป็นของ to
function mergeSinger(from, to) {
  var is = function(n){ return singerKey(n) === from.key; }, a = turns.s[from.key], b = turns.s[to.key];
  var top = function(x, y){ return x === undefined ? y : y === undefined ? x : Math.max(x, y); };
  songLog.forEach(function(h){ if (is(h.singer)) h.singer = to.name; }); saveLog();
  lsSet('yp5_singers', [to.name].concat(singerNames().filter(function(n){ return !is(n) && n !== to.name; })).slice(0, 50));
  queue.forEach(function(e){ if (is(e.singer)) e.singer = to.name; });
  if (nowEntry) {
    var f = nowEntry.before;                       // ใช้คืนรอบ ถ้าเพลงนี้ไม่ได้ร้องจริง
    if (f && f.k === from.key) { f.k = to.key; f.old = top(f.old, b); }
    else if (f && f.k === to.key) f.old = top(f.old, a);
    if (is(nowEntry.singer)) { nowEntry.singer = to.name; if (!gap && nowItem) showNowBar(); }
  }
  if (a !== undefined) { turns.s[to.key] = top(a, b); delete turns.s[from.key]; }
  arrangeQueue(); renderQueue();
  favKey = to.key;
}
async function favMerge() {
  var ps = favPeople(), from = favCur(ps), to = ps.find(function(p){ return p.key === el('favTo').value; });
  if (!from || !to || from === to) { toast('เลือกชื่อที่จะรวมเข้าด้วยก่อน'); el('favTo').focus(); return; }
  if (!await ask('รวม "' + from.name + '" เข้ากับ "' + to.name + '"?\nเพลงทั้งหมดจะเป็นของ "' + to.name + '" และแยกกลับไม่ได้', 'รวมชื่อ', true)) return;
  mergeSinger(from, to); logTab('fav');
  toast('รวม "' + from.name + '" เข้ากับ "' + to.name + '" แล้ว', 'ok');
  var o = el('favWho').querySelector('.on'); if (o) o.focus();
}
function renderFav() {
  var ps = favPeople(), cur = favCur(ps), who = el('favWho'), box = el('logList');
  who.innerHTML = '';
  if (!cur) return;
  ps.forEach(function(p) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'btn-sm' + (p === cur ? ' on' : '');
    b.textContent = p.name + ' (' + p.songs.length.toLocaleString() + ')'; b.setAttribute('aria-pressed', p === cur);
    b.onclick = function(){ favKey = p.key; logTab('fav'); var o = who.querySelector('.on'); if (o) o.focus(); };
    who.appendChild(b);
  });
  var to = el('favTo'); el('favMerge').hidden = ps.length < 2;
  el('favFrom').textContent = 'รวม "' + cur.name + '" เข้ากับ'; to.innerHTML = '<option value="">เลือกชื่อ</option>';
  ps.filter(function(p){ return p !== cur; }).sort(function(a,b){ return a.name.localeCompare(b.name, 'th'); }).forEach(function(p) {
    var o = document.createElement('option'); o.value = p.key; o.textContent = p.name; to.appendChild(o);
  });
  cur.songs.forEach(function(s) {
    var item = cleanItems([s.item])[0], d = document.createElement('div'); d.className = 'log-row';
    d.innerHTML = '<div><div class="q-singer" title="' + esc(item.title) + '">' + esc(item.title) + '</div><div class="q-song">ร้อง ' + s.n + ' ครั้ง · ล่าสุด ' + esc(logDay(s.at)) + '</div></div><button class="btn-sm">🎤 เข้าคิว</button>';
    var b = d.querySelector('button'); b.title = 'เข้าคิวให้ ' + cur.name; b.setAttribute('aria-label', 'เข้าคิวให้ ' + cur.name + ': ' + item.title);
    b.onclick = function(){ logSing(cur.name, item); };
    box.appendChild(d);
  });
}
function renderLog() {
  var people = {}, box = el('logList');
  songLog.forEach(function(h){ people[singerKey(h.singer)] = 1; });
  el('logSum').textContent = songLog.length ? 'ร้องไปแล้ว ' + songLog.length.toLocaleString() + ' เพลง · ' + Object.keys(people).length + ' คน' : 'ยังไม่มีเพลงที่ร้อง เพลงจากคิวร้องจะมาอยู่ที่นี่เอง';
  el('logActs').hidden = !songLog.length;
  box.innerHTML = '';
  var fav = logView === 'fav';
  el('logTabs').hidden = !songLog.length; el('favWho').hidden = !fav || !songLog.length; el('favMerge').hidden = true; el('logClear').hidden = fav;
  el('logTabNew').setAttribute('aria-pressed', !fav); el('logTabFav').setAttribute('aria-pressed', fav);
  el('logTabNew').classList.toggle('on', !fav); el('logTabFav').classList.toggle('on', fav);
  if (fav) { renderFav(); return; }
  var today = new Date().toDateString();
  songLog.slice(-LOG_SHOW).reverse().forEach(function(h) {
    var t = new Date(h.at), d = document.createElement('div'); d.className = 'log-row';
    var when = (t.toDateString() === today ? '' : t.toLocaleDateString('th-TH',{day:'numeric',month:'short'}) + ' ') + t.toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'});
    d.innerHTML = '<div><div class="q-singer">' + esc(h.singer) + ' <small>' + esc(when) + '</small></div><div class="q-song" title="' + esc(h.item.title) + '">' + esc(h.item.title) + '</div></div>'
      + '<button class="btn-sm">🎤 ร้องอีก</button><button class="btn-sm">+ เพิ่ม</button>';
    var b = d.querySelectorAll('button'), item = cleanItems([h.item])[0];
    b[0].title = 'เข้าคิวให้ ' + h.singer + ' อีกครั้ง'; b[1].title = 'เพิ่มเข้ารายการเพลง "' + plName + '"';
    b[0].setAttribute('aria-label', 'ร้องอีกครั้ง: ' + h.item.title); b[1].setAttribute('aria-label', 'เพิ่มเข้ารายการเพลง: ' + h.item.title);
    b[0].onclick = function(){ logSing(h.singer, item); };
    b[1].onclick = function(){ if (addToPl(item)) addQueueCard(item); };
    box.appendChild(d);
  });
}
function logToList() {
  var fav = logView === 'fav' && favCur(favPeople()), seen = {}, items = cleanItems((fav ? fav.songs : songLog).map(function(h){ return h.item; })).filter(function(p){ return !seen[p.id] && (seen[p.id] = 1); });
  el('logDlg').close();
  addList(fav ? 'เพลงของ ' + fav.name : 'เพลงที่ร้อง ' + new Date().toLocaleDateString('th-TH',{day:'numeric',month:'short'}), items);
  showTab('pl'); toast('สร้าง "' + plName + '" ' + items.length.toLocaleString() + ' เพลงแล้ว', 'ok');
}
async function clearLog() {
  if (!await ask('ลบประวัติทั้งหมด ' + songLog.length.toLocaleString() + ' เพลง?\nเอากลับไม่ได้', 'ลบประวัติ', true)) return;
  songLog = []; saveLog(); renderLog();
}

// ── เพลงคั่นเวลา ──
var fillId = String(lsGet('yp5_fill', '')), filling = false, fillBag = [];
// fillId = id ของ playlist ตัวเอง หรือ 'c:' + id ของชุดกลาง
function fillList() {
  if (autoG) return autoItems.length ? { id:'auto', name:autoOf(autoG).name, items:autoItems } : null;
  var c = fillId.slice(0,2) === 'c:', id = c ? fillId.slice(2) : fillId;
  var l = id && (c ? cenL : lists).find(function(x){ return x.id === id; });
  return l && l.items.length ? l : null;
}
function startFill() {      // สุ่มไม่ซ้ำจนครบทั้งชุด
  if (!autoG && fillId.slice(0,2) === 'c:') cenLoad();      // ชุดกลางอาจมีคนแก้ → รอบถัดไปได้เพลงล่าสุด
  var l = fillList(); if (!l) return false;
  var at = new Set(l.items.map(function(p){ return p.id; })); fillBag = fillBag.filter(function(id){ return at.has(id); });
  if (autoG && autoStale()) fillBag = [];
  if (!fillBag.length && autoG) fillBag = autoAgain();
  if (!fillBag.length) {
    fillBag = l.items.map(function(p){ return p.id; });
    for (var i = fillBag.length-1; i > 0; i--) { var j = Math.floor(Math.random()*(i+1)), x = fillBag[i]; fillBag[i] = fillBag[j]; fillBag[j] = x; }
    if (fillBag.length > 1 && nowItem && fillBag[0] === nowItem.id) fillBag.push(fillBag.shift());
  }
  var id = fillBag.shift(); popDur = 0;
  if (autoG) autoHear(id);
  curIdx = -1; curRemoved = true; removedNextId = null; nowEntry = null;
  nowItem = l.items.find(function(p){ return p.id === id; });
  filling = true;
  playNow(0); renderQueue();
  if (autoG) autoTop();
  setSt('ok', (autoG ? 'เล่นเพลงต่อเนื่อง ' + l.name : 'เพลงคั่นเวลา') + ': ' + nowItem.title);
  return true;
}
function endOrFill() { runSet = null; if (!startFill()) setFinished(); }
function setFill(id) {
  fillId = id; lsSet('yp5_fill', id);
  if (autoG) return;                               // เล่นเพลงต่อเนื่องเปิดอยู่ → ใช้ค่านี้หลังปิด
  fillBag = [];
  if (!id) { if (filling) doStop(); return; }
  if (!fillList()) { toast('รายการเพลงนี้ยังไม่มีเพลง เพิ่มเพลงก่อนแล้วจะเล่นคั่นให้', 'err'); return; }
  if (filling || (!queue.length && !gap && (!nowItem || finished))) startFill();
  else toast('จะเล่นคั่นให้เองเมื่อไม่มีเพลงเล่นและไม่มีคิว', 'ok');
}

// ── เล่นเพลงต่อเนื่อง: เลือกแนวแล้วสุ่มเพลงจาก YouTube เล่นไปเรื่อย ๆ (ใช้กลไกเดียวกับเพลงคั่นเวลา คิวร้องจึงแทรกได้เสมอ) ──
// ค้นด้วยชื่อแนว (q) เป็นหลัก · ชื่อศิลปิน (a) แทรกตอนเติมเพลง
// คำที่ขึ้นต้นด้วย new: = เอาเฉพาะคลิปที่ลงไม่เกิน 3 ปี (เซิร์ฟเวอร์กรองวันที่ให้)
// เริ่มด้วย 5 คำต่อแนว (ทุกเครื่องได้คำเดียวกัน เซิร์ฟเวอร์จำผลไว้ใช้ร่วมกัน) · เพลงใกล้หมดค่อยค้นคำถัดไป จึงเล่นต่อได้เรื่อยๆ โดยไม่เปลืองโควตา
var AUTO_DAY = 5, AUTO_MAX = 12*3600, AUTO_MIN = 75;      // วินาที: ยาวกว่านี้ = ถ่ายทอดสด สั้นกว่านี้ = คลิปสั้น · คลิปรวมเพลงยาวเล่นได้
// at = หัวข้อที่เริ่มกลุ่มใหม่ในหน้าต่าง · sub = แนวย่อย ไม่นับใน "ทุกแนว" จะได้ไม่ค้นเพิ่ม · from+pick = หยิบเพลงที่ตรงจากชุดชื่อนั้นก่อนค้น YouTube
var AUTO = [
  { id:'mix',  name:'🎲 ทุกแนว' },
  { id:'new',  at:'เพลงไทย', name:'🆕 ไทยใหม่', q:['new:เพลงไทยใหม่ล่าสุด official mv','new:t-pop official mv','new:เพลงรักใหม่ official mv','new:เพลงอินดี้ไทยใหม่ official mv','new:เพลงอกหักใหม่ official mv','new:เพลงร็อคไทยใหม่ official mv','new:เพลงแร็พไทยใหม่ official mv','new:เพลงป๊อปไทยใหม่ official mv','new:เพลงประกอบละครใหม่ official mv'],
    a:[] },
  { id:'thai', name:'🎵 ไทยฮิต', q:['เพลงไทยใหม่ล่าสุด official mv','เพลงรักไทย official mv','เพลงอกหัก official mv','เพลงอินดี้ไทย official mv','เพลงร็อคไทย official mv','เพลงไทยสากล official mv','เพลงป๊อปไทย official mv','เพลงประกอบละคร official mv'],
    a:['bodyslam official mv','potato official mv','cocktail วง official mv','ปาล์มมี่ official mv','three man down เพลง','ดา เอ็นโดรฟิน official mv'] },
  { id:'90',   name:'📼 ไทยยุค 90', q:['เพลงไทยยุค 90 official mv','เพลงร็อคไทยยุค 90 official mv','เพลงสตริงยุค 90 official mv','เพลง rs ยุค 90 official mv','เพลงรักยุค 90 official mv','เพลงแกรมมี่ยุค 90 official mv'],
    a:['เบิร์ด ธงไชย official mv','คริสติน่า อากีล่าร์ official mv','ใหม่ เจริญปุระ official mv','loso official mv','อัสนี วสันต์ official mv','ทาทา ยัง official mv','โมเดิร์นด็อก official mv','มอส ปฏิภาณ official mv','นูโว official mv'] },
  { id:"rock", name:"🤘 ไทยร็อก", sub:1, from:/ไทย/, pick:/ร็อ[กค]|\brock\b|genie|bodyslam|potato|big ?ass|loso|โลโซ|silly fools|paradox|labanoon|ลาบานูน|\bclash\b|แคลช|retrospect|ebola|\bzeal\b|slot machine|cocktail|klear|lomosonic|sweet mullet|instinct|อัสนี|ไมโคร|moderndog|musicbugs/i, q:["เพลงร็อคไทย official mv","เพลงร็อคไทยใหม่ official mv","เพลงร็อคอกหัก official mv","วงร็อคไทย official mv","เพลงร็อคช้า ไทย official mv","เพลงร็อคไทยยุค 2000 official mv"], a:["bodyslam official mv","big ass official mv","potato official mv","labanoon official mv","clash official mv","retrospect official mv"] },
  { id:"indie", name:"☁️ ไทยอินดี้", sub:1, from:/ไทย/, pick:/อินดี้|\bindie\b|smallroom|what ?the ?duck|spicydisc|genelab|newechoes|newlights|parttimeanalog|fungjai|believe records|scrubb|polycat|safeplanet|whal ?& ?dolph|landokmai|tilly birds|mirrr|yented|three ?man ?down/i, q:["เพลงอินดี้ไทย official mv","เพลงอินดี้ไทยใหม่ official mv","เพลงอินดี้ฟังสบาย official mv","วงอินดี้ไทย official mv","เพลงอินดี้รัก official mv","เพลงอินดี้เศร้า official mv"], a:["scrubb official mv","polycat official mv","safeplanet official mv","tilly birds official mv","whal & dolph official mv","landokmai official mv"] },
  { id:"rap", name:"🎤 แร็พ ฮิปฮอป", sub:1, from:/ไทย/, pick:/แร[็๊][พป]|แร[พป](?![ก-๙])|\brap\b|hip-?\s?hop|ฮิปฮอป|yupp|hype train|youngohm|\bmilli\b|f\.? ?hero|def jam|high cloud|urboy ?tj|illslick|twopee|joey boy|โจอี้ บอย|ก้านคอคลับ|thaitanium|bigbear/i, q:["เพลงแร็พไทย official mv","เพลงฮิปฮอปไทย official mv","แร็พไทยใหม่ official mv","เพลงแร็พรัก official mv","trap thai official mv","r&b ไทย official mv"], a:["youngohm official mv","illslick official mv","f.hero official mv","urboy tj official mv","milli official mv","joey boy official mv"] },
  { id:"ost", name:"📺 เพลงละคร", sub:1, from:/ไทย/, pick:/\bost\b|ละคร|ซีรี่?ส์|ซีรี่ย์|ประกอบภาพยนตร์/i, q:["เพลงประกอบละคร official mv","เพลงประกอบซีรีส์ไทย official mv","ost ละครไทย official mv","เพลงละครช่อง 3 official mv","เพลงละคร one31 official mv","เพลงประกอบภาพยนตร์ไทย official mv"], a:[] },
  { id:'tung', at:'ลูกทุ่ง พื้นบ้าน และเพลงเก่า', name:'🌾 ลูกทุ่ง', q:['เพลงลูกทุ่ง official mv','เพลงลูกทุ่งใหม่ official mv','ลูกทุ่งอีสาน official mv','ลูกทุ่งอินดี้ official mv','ลูกทุ่งรักหวาน official mv','เพลงหมอลำ official mv','เพลงลูกทุ่งเก่า ต้นฉบับ'],
    a:['พุ่มพวง ดวงจันทร์ official audio','ต่าย อรทัย official mv','ไมค์ ภิรมย์พร official mv','ยอดรัก สลักใจ official audio','ตั๊กแตน ชลดา official mv','สายัณห์ สัญญา official audio','ก๊อท จักรพันธ์ official mv','ศิริพร อำไพพงษ์ official mv'] },
  { id:"isan", name:"🌶 หมอลำ อีสาน", sub:1, from:/ลูกทุ่ง|หมอลำ/, pick:/หมอลำ|อีสาน|อิสาน|ลำเพลิน|ลำซิ่ง|ลำล่อง|เต้ย|ไทบ้าน|ฮัก|ผู้สาว|ผู้บ่าว|อ้าย/, q:["หมอลำ official mv","ลูกทุ่งอีสาน official mv","หมอลำซิ่ง official mv","ลำเพลิน official mv","เพลงอีสานอินดี้ official mv","ลำล่อง official mv"], a:["ศิริพร อำไพพงษ์ official mv","จินตหรา พูนลาภ official mv","มนต์แคน แก่นคูน official mv","ก้อง ห้วยไร่ official mv","พี สะเดิด official mv"] },
  { id:"south", name:"🌴 เพลงใต้", sub:1, from:/ลูกทุ่ง|เพื่อชีวิต/, pick:/ปักษ์ใต้|เพลงใต้|บ่าววี|หลวงไก่|หนังตะลุง|พัทลุง|สงขลา|เอกชัย ศรีวิชัย|ออนเดอะร็อ[กค]|มาลีฮวนน่า|พาราฮัท|หรอยหลาย|เสือสองเล|ขวางหวัน|แทมมะริน/, q:["เพลงใต้ official mv","เพลงปักษ์ใต้ official mv","ลูกทุ่งใต้ official mv","เพลงใต้ใหม่ official mv","เพลงใต้อินดี้ official mv","เพื่อชีวิตใต้ official mv"], a:["บ่าววี official mv","หลวงไก่ official mv","วงพัทลุง official mv","เอกชัย ศรีวิชัย official mv","มาลีฮวนน่า official mv"] },
  { id:"phin", name:"🪕 เพลงพิณ", sub:1, q:["เดี่ยวพิณอีสาน","บรรเลงพิณ ลายพิณ","พิณแคน บรรเลง","ลายพิณ ลำเพลิน","พิณอีสาน official mv","พิณซิ่ง"], a:["ทองใส ทับถนน พิณ","บุญมา เขาวง พิณ","คำเม้า เปิดถนน พิณ"] },
  { id:'krung',name:'🌙 ลูกกรุง', q:['เพลงลูกกรุง ต้นฉบับ','เพลงลูกกรุง mv','เพลงลูกกรุงหญิง ต้นฉบับ','เพลงลูกกรุงชาย ต้นฉบับ','เพลงสุนทราภรณ์ ต้นฉบับ','ลูกกรุงอมตะ ต้นฉบับ','เพลงลูกกรุง official audio'],
    a:['สุเทพ วงศ์กำแหง official audio','สวลี ผกาพันธุ์ official audio','ชรินทร์ นันทนาคร official audio','ธานินทร์ อินทรเทพ official audio','สุนทราภรณ์ official audio','จินตนา สุขสถิตย์ official audio','ทนงศักดิ์ ภักดีเทวา official audio','ดาวใจ ไพจิตร official audio','ลินจง บุนนากรินทร์ official audio'] },
  { id:'life', name:'🎸 เพื่อชีวิต', q:['เพลงเพื่อชีวิต official mv','เพื่อชีวิตใหม่ official mv','เพื่อชีวิตรุ่นใหม่ official mv','เพื่อชีวิต อินดี้ official mv','เพลงเพื่อชีวิต official audio','เพลงเพื่อชีวิตเก่า ต้นฉบับ'],
    a:['คาราบาว official mv','พงษ์สิทธิ์ คำภีร์ official mv','พงษ์เทพ กระโดนชำนาญ official audio','มาลีฮวนน่า official audio','คาราวาน เพลงเพื่อชีวิต','ปู พงษ์สิทธิ์ official'] },
  { id:'inter',at:'สากล', name:'🌍 สากล', q:['pop songs official music video','r&b official music video','classic rock official music video','soul official music video','2000s hits official music video','disco official music video','soft rock official music video','country songs official music video','love songs official music video'],
    a:['michael jackson official video','backstreet boys official video','ed sheeran official music video','abba official music video','bruno mars official music video','westlife official video','taylor swift official music video'] },
  { id:"old", name:"📻 สากลเก่า", sub:1, from:/สากล/, pick:/abba|bee gees|queen|michael jackson|madonna|a-ha|roxette|michael learns|bryan adams|scorpions|eagles|air supply|carpenters|whitney|c[eé]line|phil collins|eric clapton|\bcher\b|boyzone|westlife|backstreet|take that|bon jovi|guns n|aerosmith|elton john|lionel richie|george michael|wham|elvis|beatles|spice girls|mariah carey|\b(19)?[789]0s\b/i, q:["70s hits official video","80s hits official video","90s hits official music video","disco official video","classic rock official music video","80s love songs official video"], a:["abba official music video","bee gees official video","air supply official video","scorpions official video","madonna official video"] },
  { id:"jazz", name:"🎷 แจ๊ส บอสซ่า", sub:1, q:["jazz songs official audio","bossa nova songs official audio","smooth jazz vocal","jazz vocal classics official audio","jazz ballad official video","แนวเพลงแจ๊ส เพลงไทย"], a:["frank sinatra official audio","norah jones official video","nat king cole official audio","diana krall official video"] },
  { id:"korea", name:"💜 เกาหลี", at:"ต่างประเทศ", q:["kpop official mv","korean ballad official mv","korean drama ost mv","k-pop girl group official mv","k-pop boy group official mv","korean r&b official mv"], a:["bts official mv","blackpink official mv","iu official mv","bigbang official mv"] },
  { id:"china", name:"🏮 จีน", q:["เพลงจีน official mv","mandopop official mv","c-pop official mv","華語 經典老歌 官方MV","粵語 官方MV","華語 情歌 官方MV"], a:["teresa teng official video","jay chou official mv","張學友 官方MV","周深 官方MV"] },
  { id:"japan", name:"🌸 ญี่ปุ่น", sub:1, from:/อื่น|ญี่ปุ่น/, pick:/[ぁ-ヿ]|yoasobi|avex|j-?pop|official髭|dandism|jpop/i, q:["jpop official music video","anime song official music video","j-pop ballad official music video","昭和歌謡 公式","j-rock official music video","演歌 公式"], a:["yoasobi official music video","米津玄師 mv","back number official","utada hikaru official video"] },
  { id:"lao", name:"🌼 ลาว", sub:1, from:/อื่น|ลาว/, pick:/[ກ-ໝ]|ลาว|\blaos?\b/i, q:["เพลงลาว official mv","ເພງລາວ official mv","เพลงลาวใหม่ official mv","lao song official mv","เพลงลาวเศร้า official mv","ເພງລາວໃໝ່"], a:[] },
  { id:'world', name:'🌏 อื่นๆ', sub:1, q:["v-pop official mv","lagu indonesia official music video","bollywood song official video","latin pop official video","opm official music video","lagu melayu official mv","khmer song official mv","myanmar song official mv","chanson française clip officiel","arabic song official video","turkish pop official video","italian song official video"], a:[] }
];
var AUTO_BAD = /concert|คอนเสิร์[ตท]|\blive\b|ไลฟ์|แสดงสด|ร้องสด|เล่นสด|ถ่ายทอดสด|บันทึกการแสดง|festival|เฟสติวัล|เวทีเพลง|ประกวด|24\s*(ชม|ชั่วโมง|hr|hours?|\/\s*7)|🔴|reaction|รีแอค|สอน(ร้อง|กีตาร์|เล่น)|tutorial|teaser|ทีเซอร์|trailer|#?shorts\b|เบื้องหลัง|interview|สัมภาษณ์/i;      // คอนเสิร์ต ไลฟ์ และคลิปที่ไม่ใช่เพลง
// เล่นเพลงต่อเนื่องเล่นเฉพาะเพลงที่มีเสียงร้อง ไม่ว่าจะเปิดโหมดคาราโอเกะอยู่หรือไม่
var AUTO_KAR = /karaoke|カラオケ|ｶﾗｵｹ|노래방|가라오케|卡拉\s*ok|伴奏|คาราโอเก|คาราโอะเก|backing track|instrumental|minus ?one|ตัดเสียงร้อง|ดนตรีล้วน/i;
var AUTO_COVER = /\bcover(ed|s)?\b|คัฟเวอร์|โคฟเวอร์|คัพเวอร์/i;      // เอาแต่ต้นฉบับ (เว้นแต่ผู้ใช้พิมพ์คำว่า cover เอง)
// คลิปเพิ่งลง แต่เป็นเพลงเก่านำมาลงใหม่ หรือรวมเพลงที่ไม่รู้ว่าข้างในใหม่จริงไหม → ไม่นับเป็นเพลงใหม่
function autoOld(t) {
  var y = (t.match(/(?:19|20)\d\d|25\d\d/g) || []).map(function(x){ return +x > 2400 ? x - 543 : +x; });
  return /รวม\s*(เพลง|ฮิต|\d)|\d+\s*(เพลง|songs)|playlist|long ?play|non-?stop|medley|ฟังยาว|ต่อเนื่อง|ชั่วโมง|ยุค\s*\d|เพลงเก่า|อมตะ|ต้นฉบับ|remaster/i.test(t) || y.some(function(x){ return x < new Date().getFullYear() - 3; });
}
function autoOk(p) { return !AUTO_KAR.test(p.title + ' ' + p.ch); }
var autoG = '', autoItems = [], autoQ = [], autoBusy = null, autoGen = 0, autoErr = false;
var autoTag = {}, autoSrc = {}, autoN = 0;      // เพลง → มาจากคำค้นที่เท่าไร (คำค้นส่วนใหญ่คือชื่อศิลปิน ใช้สลับไม่ให้ศิลปินเดิมติดกัน)
// id = แนวใน AUTO หรือ 'q:' + คำที่ผู้ใช้พิมพ์เอง (แนวเพลงหรือนักร้อง)
function autoOf(id) { return id.slice(0,2) === 'q:' ? { id:id, name:'"' + id.slice(2) + '"', own:id.slice(2) } : id.slice(0,2) === 's:' ? { id:id, set:id.slice(2), name:'📁 ' + ((cenL.find(function(l){ return l.id === id.slice(2); }) || {}).name || 'ชุดเพลง') } : AUTO.find(function(g){ return g.id === id; }); }
function autoGenre(t) { return /^(เพลง|แนว)|^(แจ๊[สซ]|บอสซ่า.*|ร็อ[คก]|ป[๊็]อป|ฮิปฮอป|แร[็๊]?[พป]|อินดี้|หมอลำ|สตริง|โฟล์ค.*|เร้กเก้|ดิสโก้|บลูส์|คลาสสิก|บรรเลง|ลำวง|สามช่า|คันทรี่?|เมทัล|อะคูสติก|jazz|bossa.*|rock|pop|hip ?hop|rap|r&b|edm|indie|reggae|disco|blues|classical|country|metal|acoustic|soul|lofi|lo-fi)$/i.test(t); }
// คำค้นชุดถัดไป ใช้เมื่อเพลงใกล้หมด · '2>คำ' = หน้า 2 ของคำนั้น
var autoLater = [], autoTopGen = -1, autoTold = false;
// เพลงที่เล่นไปแล้วใน 7 วัน { id:เวลา } → เปิดใหม่ก็ไม่เจอเพลงเดิม
var HEARD_MS = 7*86400000, autoHeard = (function(){ var o = {}, a = lsGet('yp5_heard', []); (Array.isArray(a) ? a : []).forEach(function(x){ if (x && x[1] > Date.now() - HEARD_MS) o[x[0]] = x[1]; }); return o; })();
function autoHear(id) {
  autoHeard[id] = Date.now();
  var a = Object.keys(autoHeard).map(function(k){ return [k, autoHeard[k]]; }).sort(function(x, y){ return x[1] - y[1]; });
  while (a.length > 1000) delete autoHeard[a.shift()[0]];
  lsSet('yp5_heard', a);
}
// ไม่มีเพลงใหม่แล้ว → วนเพลงที่เล่นไปนานที่สุดก่อน
function autoAgain() {
  var ids = autoItems.map(function(p){ return p.id; }).filter(function(id){ return autoItems.length < 2 || !nowItem || id !== nowItem.id; });
  ids.sort(function(a, b){ return (autoHeard[a]||0) - (autoHeard[b]||0); });
  if (autoErr && !autoTold && ids.some(function(id){ return autoHeard[id]; })) { autoTold = true; toast('หาเพลงใหม่จาก YouTube ไม่ได้ในตอนนี้ เล่นจากชุดเดิมไปก่อน', 'err'); }
  return autoSpread(ids.slice(0, Math.ceil(ids.length / 2)));
}
function autoNew(id) { return !autoHeard[id]; }
function autoThin() {      // เพลงที่ยังไม่เคยเล่นใกล้หมด หรือเหลือจากคำค้นเดียว
  return fillBag.filter(autoNew).length < 8 || (!autoOne() && fillBag.every(function(id){ return autoSrc[id] === autoSrc[fillBag[0]]; }));
}
async function autoTop() {      // เติมเพลงใหม่ก่อนหมด ค้นเท่าที่ต้องใช้
  var gen = autoGen; if (autoTopGen === gen) return;
  autoTopGen = gen;
  while (autoThin() && autoTake());
  if (autoMust) { autoMust = false; while (gen === autoGen && autoQ.length && await autoMore()); }
  for (var i = 0; i < 3 && gen === autoGen && autoThin() && (autoQ.length || autoLater.length); i++) {
    if (!autoQ.length) autoQ = autoLater.splice(0, autoOne() ? 1 : 3);
    while (await autoMore() && gen === autoGen && autoQ.length && !autoOne());
    if (autoErr) break;
  }
  if (autoTopGen === gen) autoTopGen = -1;
}
function autoQueries(id) {      // คำค้นของวันนี้ · ที่เหลือเก็บใน autoLater
  var day = Math.floor((Date.now() + 7*3600000) / 86400000);
  function own3(l) { autoLater = autoPage(l, 2).concat(autoPage(l, 3)); return l; }
  var own = autoOf(id).own;
  if (id.slice(0,2) === 's:') return [];      // เล่นเฉพาะเพลงในชุด ไม่ค้น YouTube
  if (own && autoGenre(own)) {      // แนวเพลง → ต้องบอกว่าเป็น "แนว" ไม่งั้นได้นักร้องที่ชื่อเหมือนแนว เช่น แจ๊ส
    var g = own.replace(/^(แนวเพลง|เพลง|แนว)\s*/, '');
    return own3(/[ก-๙]/.test(own) ? ['แนวเพลง' + g + ' เพลงไทย', 'แนวเพลง' + g + ' official mv', 'แนวเพลง' + g] : [g + ' songs official', g + ' music official video', g + ' official audio']);
  }
  if (own) return own3([own + ' official mv', own + ' เพลง', own + ' official audio']);
  if (id === 'mix') {
    var gs = AUTO.filter(function(g){ return g.q && !g.sub; }), first = gs.map(function(g){ return g.q[day * AUTO_DAY % g.q.length]; });
    var all = gs.reduce(function(o, g){ return o.concat(g.q); }, []);
    autoLater = shuf(all.filter(function(x){ return first.indexOf(x) < 0; })).concat(shuf(autoPage(all, 2)));
    return shuf(first);
  }
  var a = autoOf(id), k = day * AUTO_DAY % a.q.length, q = a.q.slice(k).concat(a.q.slice(0, k)), names = shuf(a.a.slice());
  // คำที่เหลือก่อน แล้วค่อยหน้า 2-3 ของทุกคำ · แทรกชื่อศิลปิน 1 คำต่อทุก 2 คำ จะได้ไม่ติดศิลปินเดียว
  q.slice(AUTO_DAY).concat(autoPage(q, 2), autoPage(q, 3)).forEach(function(x, i){ autoLater.push(x); if (i % 2 && names.length) autoLater.push(names.shift()); });
  return shuf(q.slice(0, AUTO_DAY));
}
function autoPage(l, n) { return l.map(function(x){ return n + '>' + x; }); }
function shuf(a) { for (var i = a.length-1; i > 0; i--) { var j = Math.floor(Math.random()*(i+1)), x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
// ระบุนักร้องมา → ถ้ามีคลิปที่ชื่อหรือช่องตรงคำพอสมควร ใช้เฉพาะที่ตรง (พิมพ์แนวเพลงมักไม่ตรงชื่อคลิป → ใช้ทั้งหมด)
function autoMatch(items, own, strict) {
  var w = own.toLowerCase().split(/\s+/), hit = items.filter(function(p) {
    var t = (p.title + ' ' + p.ch).toLowerCase();
    return w.every(function(x){ return t.indexOf(x) >= 0; });
  });
  return strict || hit.length >= 4 ? hit : items;
}
// ── เพลงที่มีอยู่แล้ว (ชุดกลางและ playlist ของตัวเอง) ใช้ก่อนค้น YouTube ── ดูแนวจากชื่อชุด
var autoHave = [], autoMust = false, HAVE_STEP = 40;
var LIST_GENRE = [['krung', /ลูกกรุง|สุนทราภรณ์/], ['tung', /ลูกทุ่ง|หมอลำ/], ['phin', /พิณ/], ['life', /เพื่อชีวิต/], ['korea', /เกาหลี|k-?pop/i], ['china', /จีน|c-?pop/i], ['japan', /ญี่ปุ่น|j-?pop/i], ['lao', /เพลงลาว/], ['90', /90/], ['new', /ไทยใหม่|เพลงใหม่/], ['thai', /ไทย|สตริง|t-?pop/i], ['inter', /สากล|ฝรั่ง(?!เศส)|inter/i], ['world', /อื่น|ต่างประเทศ|เวียดนาม|อินโด|มาเล|ฟิลิปปินส์|เขมร|กัมพูชา|พม่า|อินเดีย|สเปน|ฝรั่งเศส|ละติน/]];
function listGenre(name) { var g = !/คั่น/.test(name) && LIST_GENRE.find(function(x){ return x[1].test(name); }); return g ? g[0] : ''; }
function autoOwn(id, again) {      // → เพลงที่ยังไม่ได้เล่นใน 7 วัน สุ่มลำดับแล้ว
  var G = autoOf(id), own = G.own, singer = !!own && !autoGenre(own), want = own ? listGenre(own) : id, w = singer ? own.toLowerCase().split(/\s+/) : [], seen = {}, by = {}, out = [];
  if (own && !singer && !want) return out;
  if (G.set) {      // ทั้งชุด · ฟังครบแล้วใน 7 วัน หรือมีแต่บันทึกการแสดงสด → ใช้เท่าที่มี
    var a = (cenL.find(function(l){ return l.id === G.set; }) || { items:[] }).items.filter(autoOk), b = a.filter(function(p){ return !AUTO_BAD.test(p.title) && !AUTO_COVER.test(p.title); });
    if (!b.length) b = a; a = b.filter(function(p){ return autoNew(p.id); }); return shuf((a.length ? a : b).slice());
  }
  cenL.concat(lists).forEach(function(l) {
    var g = listGenre(l.name), part = !singer && want !== 'mix' && g !== want;      // part = ชุดของแนวหลัก หยิบเฉพาะเพลงที่ตรงแนวย่อย
    if (singer ? /คั่น/.test(l.name) : part ? !G.from || /คั่น|คาราโอเกะ/.test(l.name) || !G.from.test(l.name) : !g) return;
    var low = singer ? lowOf(l.items) : null;
    l.items.forEach(function(p, i) {
      if (seen[p.id] || (!again && !autoNew(p.id)) || (part && !G.pick.test(p.title + ' ' + p.ch)) || (low && !w.every(function(k){ return low[i].indexOf(k) >= 0; }))) return;
      if (!autoOk(p) || AUTO_BAD.test(p.title) || (!AUTO_COVER.test(own || '') && AUTO_COVER.test(p.title + ' ' + p.ch))) return;
      seen[p.id] = 1; (by[g] = by[g] || []).push(p);
    });
  });
  var gs = shuf(Object.keys(by)); gs.forEach(function(g){ shuf(by[g]); });
  for (var i = 0, any = true; any; i++) { any = false; gs.forEach(function(g){ if (by[g][i]) { out.push(by[g][i]); any = true; } }); }      // สลับแนวเท่าๆ กัน
  if (id === 'mix') {      // ทุกแนว → ค้น YouTube เฉพาะแนวที่ยังไม่มีเพลงของตัวเอง
    var miss = AUTO.filter(function(g){ return g.q && !g.sub && (by[g.id] || []).length < 20; });
    if (out.length) { autoQ = autoQ.filter(function(x){ return miss.some(function(g){ return g.q.indexOf(x) >= 0; }); }); autoMust = autoQ.length > 0; }
  }
  return out;
}
function autoTake() {      // หยิบชุดถัดไปจากเพลงที่มี คืน true ถ้าได้เพลง
  while (autoHave.length) {
    var at = new Set(autoItems.map(function(p){ return p.id; })), got = autoHave.splice(0, HAVE_STEP).filter(function(p){ return !autoNoHas(p) && !at.has(p.id); });
    if (!got.length) continue;
    var two = got.length >= 20 ? 2 : 1;      // แบ่งเป็นสองกลุ่ม จะได้ไม่ถูกมองว่าเหลือเพลงจากที่เดียวแล้วไปค้นเพิ่ม
    got.forEach(function(p, i){ autoSrc[p.id] = autoN + 1 + i % two; autoTag[p.id] = autoWho(p); }); autoN += two;
    autoItems = autoItems.concat(got);
    fillBag = autoSpread(fillBag.filter(autoNew).concat(got.map(function(p){ return p.id; })));
    return true;
  }
  return false;
}
// ดึงเพลงเพิ่มอีก 1 คำค้น คืน true ถ้าได้เพลงใหม่
async function autoFetch(gen) {
  if (!ytOk()) { autoQ = []; autoLater = []; return false; }      // ไม่ได้เข้าสู่ระบบ → เล่นเฉพาะเพลงที่มีอยู่
  while (autoQ.length && gen === autoGen) {
    var own = autoOf(autoG).own, m = /^(?:(\d)>)?(new:)?(.*)$/.exec(autoQ[0]), page = +m[1] || 1, isNew = !!m[2], r;
    try { r = await ytFetch('api/search?keep=1&q=' + encodeURIComponent(m[3]) + (isNew ? '&new=1' : '') + (page > 1 ? '&page=' + page : '')); if (!r.ok) throw 0; r = await r.json(); }
    catch(_) { if (gen === autoGen) autoErr = true; return false; }                       // เน็ตหลุดหรือโควตาหมด → เก็บคำนี้ไว้ลองใหม่
    if (gen !== autoGen) return false;
    autoErr = false; autoQ.shift();
    var got = shuf(cleanItems(r.items).filter(function(p) {
      return !AUTO_BAD.test(p.title) && autoOk(p) && !autoNoHas(p) && !(isNew && autoOld(p.title)) && (AUTO_COVER.test(own || '') || !AUTO_COVER.test(p.title + ' ' + p.ch)) && !autoItems.some(function(x){ return x.id === p.id; });
    }));
    if (own && !autoGenre(own)) got = autoMatch(got, own, page > 1);
    if (!got.length) continue;
    autoN++; got.forEach(function(p){ autoSrc[p.id] = autoN; autoTag[p.id] = autoWho(p); });
    autoItems = autoItems.concat(got);
    var add = got.map(function(p){ return p.id; }).filter(autoNew);
    if (add.length) fillBag = autoSpread(fillBag.filter(autoNew).concat(add));      // มีเพลงใหม่ → เลิกวนเพลงเดิมที่หยิบมาคั่นไว้
    return true;
  }
  return false;
}
function autoMore() {      // เรียกซ้อนได้ ทำทีละครั้ง
  var gen = autoGen;
  if (!autoBusy) { var b = autoBusy = autoFetch(gen).then(function(x){ if (autoBusy === b) autoBusy = null; return x; }); }
  return autoBusy;
}
// ผู้ใช้พิมพ์ชื่อนักร้องเอง → ตั้งใจฟังคนเดียว ไม่ต้องสลับ และค้นเพิ่มเมื่อเพลงใกล้หมดเท่านั้น
function autoOne() { var own = autoOf(autoG).own; return !!own && !autoGenre(own); }
// ศิลปินเดียวกันไหม: ช่องเดียวกัน หรือชื่อคลิปมีท่อนตรงกัน เช่น "เพลง - ศิลปิน [Official MV]"
var AUTO_LABEL = /gmm|grammy|rs ?music|rsiam|genie|white ?music|nititad|records?\b|เรคคอร์ด|labels?\b|entertainment|1thek|stone music/i;      // ช่องค่ายเพลง มีหลายศิลปิน
function autoWho(p) {
  return (AUTO_LABEL.test(p.ch) ? [] : [p.ch.toLowerCase().trim()]).concat(p.title.toLowerCase().split(/\s[-–—:]\s|\s*[|:()\[\]【】「」『』"“”≠]\s*|\s(?:feat|ft)\.?\s/).map(function(x){ return x.trim(); })
    .filter(function(x){ return x.length > 1 && !/official|\bmv\b|m\/v|audio|video|lyric|เนื้อเพลง|เพลง|ost|ละคร|live|\b4k\b|\bhd\b|remaster/.test(x); })).filter(Boolean);
}
function autoSame(a, b) { return !!(b && autoTag[a] && autoTag[b]) && autoTag[a].some(function(x){ return autoTag[b].indexOf(x) >= 0; }); }
// สุ่มโดยเวียนให้ครบทุกคำค้นก่อนวนกลับมาคำเดิม
function autoSpread(ids) {
  var g = {}, out = [], last = nowItem && filling ? autoSrc[nowItem.id] : 0, prev = [nowItem && filling ? nowItem.id : '', ''];
  shuf(ids.slice()).forEach(function(id){ var k = autoSrc[id] || 0; (g[k] = g[k] || []).push(id); });
  for (;;) {
    var ks = shuf(Object.keys(g).filter(function(k){ return g[k].length; }));
    if (!ks.length) return out;
    if (ks.length > 1 && ks[0] === String(last)) ks.push(ks.shift());
    ks.forEach(function(k){            // ในคำค้นเดียวกัน เลือกเพลงที่คนละศิลปินกับ 2 เพลงก่อนหน้า
      var l = g[k], n = l.findIndex(function(id){ return !autoSame(id, prev[0]) && !autoSame(id, prev[1]); });
      if (n < 0) n = l.findIndex(function(id){ return !autoSame(id, prev[0]); });
      var id = l.splice(Math.max(n, 0), 1)[0]; out.push(id); prev = [id, prev[0]];
    });
    last = ks[ks.length-1];
  }
}
// เล่นไปเกินครึ่งแล้วเหลือแต่ศิลปินเดียวกับที่เพิ่งเล่น → เริ่มรอบใหม่ ไม่ปล่อยให้ยาวติดกัน
function autoStale() {
  if (!nowItem || autoOne() || autoQ.length || autoBusy || (autoLater.length && !autoErr) || fillBag.length > autoItems.length / 2) return false;
  var s = autoSrc[nowItem.id];
  return fillBag.length > 0 && fillBag.every(function(id){ return autoSrc[id] === s; }) && autoItems.some(function(p){ return autoSrc[p.id] !== s; });
}
function autoReset() { autoSrc = {}; autoTag = {}; autoN = 0; autoGen++; autoErr = false; autoBusy = null; autoItems = []; fillBag = []; autoLater = []; autoHave = []; autoMust = false; autoTold = false; autoTopGen = -1; autoQ = autoG ? autoQueries(autoG) : []; }
async function startAuto(id) {
  runSet = null;
  autoG = id; lsSet('yp5_auto', id); autoReset(); renderAuto(); renderHome();
  var gen = autoGen, name = autoOf(id).name;
  el('autoDlg').close();
  setSt('ok', 'เล่นเพลงต่อเนื่อง ' + name + ': กำลังหาเพลง...');
  await cenSoon(); if (gen !== autoGen) return;
  autoHave = autoOwn(id); if (!autoHave.length && !ytOk()) autoHave = autoOwn(id, true);
  autoTake();
  for (var i = 0; i < 12 && gen === autoGen && !fillBag.length; i++) {      // เพลงที่ได้อาจเคยเล่นไปแล้วทั้งหมด → หาคำถัดไป
    if (!autoQ.length) autoQ = autoLater.splice(0, 3);
    if (!await autoMore()) break;
  }
  if (gen !== autoGen) return;
  var own = autoOf(id).own;
  if (!autoItems.length && own && !autoErr) {
    autoOff(); setSt('err', 'ไม่พบเพลงของ ' + name + ' ให้เล่นต่อเนื่อง');
    toast('ไม่พบเพลงของ ' + name + ' ลองใช้คำอื่น', 'err'); return;
  }
  if (own && autoItems.length) autoSave(own);
  if (!autoItems.length && !ytOk()) { autoOff(); setSt('err', 'ยังไม่มีเพลงแนวนี้'); toast('ยังไม่มีเพลง ' + name + ' ในเพลงที่มีอยู่ เข้าสู่ระบบเพื่อหาจาก YouTube', 'err'); return; }
  if (!autoItems.length) {                                    // ค้นไม่ได้ → ใช้เพลงที่มีอยู่แทน ดีกว่าเงียบ
    var seen = {};
    autoItems = cenL.concat(lists).reduce(function(a, l){ return a.concat(l.items); }, []).filter(function(p) {
      return !seen[p.id] && (seen[p.id] = 1) && autoOk(p) && !autoNoHas(p);
    });
    if (own) autoItems = autoMatch(autoItems, own);
    if (!autoItems.length) { autoOff(); setSt('err', 'หาเพลงมาเล่นต่อเนื่องไม่ได้'); toast('ค้นเพลงจาก YouTube ไม่ได้ในตอนนี้ ลองใหม่อีกครั้งภายหลัง', 'err'); return; }
    toast('ค้น YouTube ไม่ได้ในตอนนี้ สุ่มจากรายการเพลงที่มีให้แทน', 'err');
  }
  if (nowEntry || queue.length || gap || fx) toast('จะสุ่มเพลงให้เองเมื่อร้องครบทุกคิว', 'ok');
  else startFill();
  autoTop();
}
function autoOff() { if (!autoG) return; autoG = ''; autoReset(); renderAuto(); renderHome(); }
function autoDrop(id) { autoItems = autoItems.filter(function(p){ return p.id !== id; }); }
function autoCheck() {     // รู้ความยาวหลังเริ่มเล่น → ข้ามถ่ายทอดสดและคลิปสั้น
  if (!autoG || !filling || !nowItem) return;
  var id = nowItem.id;
  setTimeout(function() {
    if (!autoG || !filling || !nowItem || nowItem.id !== id) return;
    var d = 0; try { d = isPopped ? popDur : inlinePlayer.getDuration(); } catch(_) {}
    var live = false; try { live = !isPopped && !!inlinePlayer.getVideoData().isLive; } catch(_) {}
    if (!(live || d > AUTO_MAX || (d > 0 && d < AUTO_MIN)) || autoItems.length < 2) return;
    autoDrop(id); startFill();
  }, 1500);
}
function autoRecent() { var a = lsGet('yp5_autoq', []); return Array.isArray(a) ? a.filter(function(x){ return typeof x === 'string'; }) : []; }
function autoSave(t) { lsSet('yp5_autoq', [t].concat(autoRecent().filter(function(x){ return x.toLowerCase() !== t.toLowerCase(); })).slice(0, 6)); }
function autoGo() {
  var t = el('autoInp').value.replace(/karaoke|คาราโอเกะ/ig, ' ').replace(/\s+/g, ' ').trim();
  if (t) startAuto('q:' + t); else el('autoInp').focus();
}
function openAuto() {
  renderAutoNo();
  renderAuto();
  el('autoInp').value = autoG && autoOf(autoG).own || '';
  if (!cenReady) cenSoon().then(renderAuto);      // ชุดกลางมาทีหลัง → เติมปุ่มของชุดให้
  el('autoDlg').showModal(); el('autoDlg').scrollTop = 0; el('autoInp').focus(); el('autoInp').select();
}
function renderAuto() {
  var last = lsGet('yp5_auto', '');
  el('autoBtn').classList.toggle('on', !!autoG); el('autoBtn').setAttribute('aria-pressed', !!autoG);
  el('autoOff').hidden = !autoG;
  el('autoList').innerHTML = el('autoRec').innerHTML = '';
  var rec = autoRecent(); el('autoRec').hidden = !rec.length;
  // ชุดที่ชื่อไม่ตรงแนวไหน → มีปุ่มของตัวเอง ชุดใหม่ที่สร้างทีหลังจึงขึ้นเองด้วย
  var sets = cenL.filter(function(l){ return l.items.length && !listGenre(l.name) && !/คั่น|คาราโอเกะ/.test(l.name); }).map(function(l){ return autoOf('s:' + l.id); });
  if (sets.length) sets[0].at = 'ชุดเพลงอื่นของคุณ (ไม่ค้น YouTube)';
  rec.map(function(t){ return autoOf('q:' + t); }).concat(AUTO, sets).forEach(function(g) {
    if (g.at) { var t = document.createElement('h5'); t.textContent = g.at; el('autoList').appendChild(t); }
    var b = document.createElement('button'); b.type = 'button'; b.className = 'btn-sm' + (g.id === (autoG || last) ? ' on' : '');
    b.textContent = g.own || g.name; if (g.id === autoG) b.setAttribute('aria-current', 'true');
    b.onclick = function(){ startAuto(g.id); };
    el(g.own ? 'autoRec' : 'autoList').appendChild(b);
  });
}

// ── ปุ่มของเพลงที่กำลังเล่น: เก็บเข้า playlist · อยากร้อง · ไม่เอา (เฉพาะเล่นเพลงต่อเนื่อง) ──
function isKar(p) { return /karaoke|คาราโอเก/i.test(p.title); }
function renderNowActs() {
  rateCheck(); el('againBtn').disabled = !nowItem;
  el('nowActs').hidden = !nowItem; if (!nowItem) return;
  var has = playlist.some(function(p){ return p.id === nowItem.id; }), b = el('keepBtn');
  b.textContent = has ? '❤️' : '🤍';
  b.title = has ? 'อยู่ใน "' + plName + '" แล้ว' : 'เก็บเพลงนี้เข้า "' + plName + '"';
  b.setAttribute('aria-label', b.title);
  el('noBtn').hidden = !(autoG && filling); el('cutBtn').hidden = !segOf(nowItem.id);
  renderNowCat();
}
// หมวดของเพลงที่กำลังเล่น · ปุ่ม 🏷️ ใช้ย้ายถ้าผิดหมวด
function renderNowCat() {
  var b = el('moveBtn'); b.hidden = el('nowCat').hidden = !nowItem || !canSync() || !cenReady; if (b.hidden) return;
  var a = moveFrom(nowItem.id).map(function(l){ return l.name.replace(/^🚫 /, ''); });
  el('nowCat').title = a.join(', ');
  el('nowCat').textContent = a.length ? a[0] + (a.length > 1 ? ' +' + (a.length - 1) : '') : 'ยังไม่มีหมวด';
  b.title = a.length ? 'แก้หมวดและชื่อ: ตอนนี้อยู่ใน ' + a.join(', ') : 'เพลงนี้ยังไม่อยู่ในเพลงทั้งหมด กดเพื่อเพิ่มเข้าหมวด';
  b.setAttribute('aria-label', b.title);
}
function nowKeep() {
  if (!nowItem) return;
  if (playlist.some(function(p){ return p.id === nowItem.id; })) { toast('เพลงนี้อยู่ใน "' + plName + '" แล้ว'); return; }
  var item = cleanItems([nowItem])[0];
  if (addToPl(item, false)) { addQueueCard(item); syncPopOut(); toast('เก็บเข้า "' + plName + '" แล้ว', 'ok'); }
}
// ชื่อคลิป → [ชื่อเพลง, ศิลปิน] เช่น "เพลง - ศิลปิน [Official MV]"
function songParts(p) {
  var fx = YPA.split(p.title); if (fx.fix) { fx = YPA.parts(p.title, 1); return [fx.song, fx.artist]; }      // คนแก้ชื่อไว้แล้ว ไม่ต้องเดา
  var q = p.title.replace(/【[^】]*】|「[^」]*」|『[^』]*』|\[[^\]]*\]|\([^)]*\)|（[^）]*）/g, ' ').replace(/#\S+/g, ' ')
    .split('|').map(function(x) {
      return x.replace(/\b(official|music video|lyrics?( video)?|video|audio|m\/?v|visuali[sz]er|performance|teaser)\b/gi, ' ').replace(/เนื้อเพลง|\bost\.?.*$|\b(feat|ft)\.?\s.*$/gi, ' ').replace(/['"‘’“”]/g, ' ').replace(/\s+/g, ' ').trim();
    }).filter(function(x){ return /[^\s\-–—:.,]/.test(x); });
  var a = (q[0] || '').split(/\s+[-–—:]\s*|\s*[-–—:]\s+/).map(function(x){ return x.trim(); }).filter(Boolean);
  if (a.length < 2 && q[1]) a.push(q[1]);
  a = a.slice(0, 2);
  var norm = function(x){ return x.toLowerCase().replace(/\s+/g, ''); }, ch = norm(p.ch);
  if (a.length === 2 && ch.indexOf(norm(a[0])) >= 0 && ch.indexOf(norm(a[1])) < 0) a.reverse();      // "ศิลปิน - เพลง"
  return a;
}
function nowSing() {
  if (!nowItem) return;
  if (isKar(nowItem)) { askSinger({ item:cleanItems([nowItem])[0] }); return; }
  var a = songParts(nowItem), inp = el('urlInput');
  if (!a.length || /รวม\s*(เพลง|ฮิต|บทเพลง|\d)|\d+\s*(เพลง|songs)|long ?play|playlist|non-?stop|medley|album|ฟังยาว/i.test(nowItem.title)) {
    toast('คลิปนี้มีหลายเพลง พิมพ์ชื่อเพลงที่อยากร้องได้เลย'); inp.value = ''; inp.focus(); return;
  }
  var full = a.join(' ').slice(0, 80), raw = full + ' คาราโอเกะ';
  inp.value = raw;
  // หาใน playlist ที่มีก่อน ไม่เปลืองโควตา · ไม่มี → ค้น YouTube
  findKar = true; findText = full;
  if (!renderFound()) { findText = a[0]; if (a[0].length < 3 || !renderFound()) { searchSongs(raw, full); return; } }
  showHave('ฉบับคาราโอเกะของ "' + a[0] + '"', raw, full);
}
// รายการที่ไม่เอา: v = คลิป, c = ช่อง · เก็บในเบราว์เซอร์นี้
var autoNo = (function() {
  var d = lsGet('yp5_autono', {}) || {}, str = function(x){ return typeof x === 'string' && x; };
  return { v:(Array.isArray(d.v) ? d.v : []).filter(function(p){ return p && str(p.id); }), c:(Array.isArray(d.c) ? d.c : []).filter(str) };
})();
function autoNoHas(p) { return isNot(p.id) || autoNo.c.indexOf(p.ch) >= 0 || autoNo.v.some(function(x){ return x.id === p.id; }); }
function autoNoSave() {      // ตัดออกจากชุดที่กำลังสุ่มด้วย
  autoNo.v = autoNo.v.slice(-1000); lsSet('yp5_autono', autoNo);
  autoItems = autoItems.filter(function(p){ return !autoNoHas(p); });
  fillBag = fillBag.filter(function(id){ return !autoG || autoItems.some(function(p){ return p.id === id; }); });
}
function nowNo() {
  if (!nowItem || !autoG || !filling) return;
  var p = nowItem;
  autoNo.v.push({ id:p.id, t:p.title, ch:p.ch }); autoNoSave();
  toast('ไม่เอาเพลงนี้แล้ว ดูรายการหรือตัดทั้งช่องได้ที่ 📻 เล่นเพลงต่อเนื่อง', 'ok');
  if (!startFill()) doStop();
}
function renderAutoNo() {
  var n = autoNo.v.length + autoNo.c.length, ul = el('autoNoList');
  el('autoNoBox').hidden = !n; el('autoNoSum').textContent = '🚫 ที่ไม่เอา (' + n.toLocaleString() + ')'; ul.innerHTML = '';
  function row(text, acts) {
    var li = document.createElement('li'), d = document.createElement('div'); li.textContent = text;
    acts.forEach(function(a) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'btn-sm'; b.textContent = a[0];
      b.setAttribute('aria-label', a[0] + ': ' + text);
      b.onclick = function(){ a[1](); autoNoSave(); renderAutoNo(); }; d.appendChild(b);
    });
    li.appendChild(d); ul.appendChild(li);
  }
  autoNo.c.forEach(function(c) { row('ทั้งช่อง ' + c, [['↩ เอากลับ', function(){ autoNo.c = autoNo.c.filter(function(x){ return x !== c; }); }]]); });
  autoNo.v.slice().reverse().forEach(function(p) {
    var acts = [['↩ เอากลับ', function(){ autoNo.v = autoNo.v.filter(function(x){ return x !== p; }); }]];
    if (p.ch && autoNo.c.indexOf(p.ch) < 0) acts.push(['🚫 ไม่เอาทั้งช่อง ' + p.ch, function() {
      autoNo.c.push(p.ch);
      if (autoG && filling && nowItem && nowItem.ch === p.ch) { autoNoSave(); if (!startFill()) doStop(); }
    }]);
    row(p.t || p.id, acts);
  });
}

// ── ความเร็วเพลง ── (ระดับเสียงร้องไม่เปลี่ยน) ใช้เฉพาะเพลงนี้ เพลงหรือคนร้องถัดไปกลับเป็นปกติ
var rate = 1, rateFor = '', rateDue = false, RATE_MIN = 0.5, RATE_MAX = 1.5;
function rateCheck() {
  var k = !nowItem ? '' : nowEntry ? nowEntry.qid : nowItem.id;
  if (k !== rateFor) { rateFor = k; rate = 1; }
  rateShow();
}
// โฆษณาก่อนเพลงเล่นความเร็วปกติเสมอ: โหลดเพลงด้วย 1 แล้วค่อยปรับตอนเพลงเริ่มจริง
function rateLoad() { rateDue = rate !== 1; try { inlinePlayer.setPlaybackRate(1); } catch(_) {} }
function ratePlay() { if (!rateDue) return; rateDue = false; try { inlinePlayer.setPlaybackRate(rate); } catch(_) {} }
function setRate(v) {
  if (!nowItem) return;
  rate = Math.round(Math.max(RATE_MIN, Math.min(RATE_MAX, +v || 1)) * 20) / 20;
  if (isPopped && popWin && !popWin.closed) popWin.postMessage({ type:'yp_rate', rate:rate }, '*');
  else { rateDue = true; try { if (inlinePlayer.getPlayerState() > 0) ratePlay(); } catch(_) {} }
  rateShow();
}
function rateShow() {
  var b = el('rateBtn'), pc = Math.round(rate*100) + '%';
  b.disabled = !nowItem; b.textContent = rate + '×'; b.classList.toggle('on', rate !== 1);
  b.title = nowItem ? 'ความเร็วเพลง: ' + (rate === 1 ? 'ปกติ' : pc) : 'ความเร็วเพลง (เปิดเพลงก่อน)'; b.setAttribute('aria-label', b.title);
  el('rateVal').textContent = rate === 1 ? 'ปกติ' : pc + ' ของปกติ';
  el('rateInp').value = rate; el('rateInp').setAttribute('aria-valuetext', pc);
  el('rateDn').disabled = rate <= RATE_MIN; el('rateUp').disabled = rate >= RATE_MAX; el('rateOff').disabled = rate === 1;
  if (!nowItem && el('rateDlg').open) el('rateDlg').close();
}
function openRate() { if (!nowItem) return; el('rateSong').textContent = nowItem.title; rateShow(); el('rateDlg').showModal(); el('rateInp').focus(); }

// ── ตั้งเวลาปิดเพลง ──
// slp = { end:เวลาที่ครบ, after:รอเพลงจบก่อน, wait:ครบแล้วกำลังรอเพลงจบ, song:เลือก "จบเพลงนี้", fade:ขั้นที่เบาเสียงไปแล้ว }
var slp = null, slpTimer = 0, SLP_FADE = 8, SLP_LONG = 15*60;      // เพลงเหลือเกิน 15 นาที (คลิปรวมเพลง) ไม่รอ
var SLP_MIN = [15, 30, 45, 60, 90, 120];
function slpMin(m) { return m < 60 ? m + ' นาที' : Math.floor(m/60) + ' ชม.' + (m % 60 ? ' ' + m % 60 + ' นาที' : ''); }
function slpVol(v) {
  if (isPopped && popWin && !popWin.closed) popWin.postMessage({ type:'yp_vol', vol:v }, '*'); else ytInlineCmd('setVolume', [v]);
}
function slpClear() {
  var f = slp && slp.fade; slp = null; clearInterval(slpTimer);
  if (f) slpVol(effVol());                         // คืนระดับเสียงเดิม
  slpShow();
}
function slpStart(o) {
  slpClear(); slp = o; slpTimer = setInterval(slpTick, 1000); slpShow(); el('slpDlg').close();
}
function slpSet(m) {
  var after = el('slpAfter').checked; lsSet('yp5_slp', after);
  slpStart({ end:Date.now() + m*60000, after:after });
  toast('จะหยุดเพลงในอีก ' + slpMin(m), 'ok');
}
function slpSong() {
  if (!nowItem || finished) { toast('ยังไม่มีเพลงที่กำลังเล่น'); return; }
  slpStart({ wait:true, song:true }); toast('จะหยุดเมื่อจบเพลงนี้', 'ok');
}
function slpStop() { slpClear(); doStop(); setSt('idle', 'หยุดเพลงตามเวลาที่ตั้งไว้'); toast('หยุดเพลงตามเวลาที่ตั้งไว้แล้ว', 'ok'); }
function slpTick() {
  if (!slp) return;
  if (slp.wait || slp.fade) {
    if (!nowItem || finished) { slpClear(); return; }                // หยุดหรือจบไปเองแล้ว
    if (slp.fade) { if (++slp.fade > SLP_FADE) slpStop(); else slpVol(Math.round(effVol() * (1 - slp.fade/SLP_FADE))); return; }
    var left = !gap && !fx && playing ? songLeft() : 0;
    slp.long = left > SLP_LONG && left < Infinity ? (slp.long||0) + 1 : 0;      // นับ 3 ครั้งติด กันค่าความยาวของเพลงก่อนหน้า
    if (!slp.song && slp.long >= 3) { slp.wait = false; slp.fade = 1; }
  } else if (Date.now() >= slp.end) {
    // พักเพลงไว้หรือติดโฆษณาอยู่ก็ยังต้องหยุด ไม่งั้นเพลงจะเล่นต่อหลังครบเวลา
    if (!nowItem || finished) { slpClear(); toast('ครบเวลาที่ตั้งไว้แล้ว'); return; }
    if (slp.after) { slp.wait = true; toast('ครบเวลาแล้ว จะหยุดเมื่อจบเพลงนี้'); } else slp.fade = 1;
  } else if (!slp.warn && slp.end - Date.now() < 60000) { slp.warn = true; toast('อีก 1 นาทีจะครบเวลาปิดเพลง'); }
  slpShow();
}
function slpText() {
  if (!slp) return '';
  if (slp.fade) return 'กำลังหยุด';
  return slp.wait ? 'จบเพลงนี้' : slpMin(Math.max(1, Math.ceil((slp.end - Date.now())/60000)));
}
function slpShow() {
  var b = el('slpBtn'), t = slpText();
  b.textContent = t ? '⏰ ' + t : '⏰'; b.classList.toggle('on', !!t);
  b.title = t ? 'ตั้งเวลาปิดเพลงไว้: ' + t : 'ตั้งเวลาปิดเพลง'; b.setAttribute('aria-label', b.title);
  el('slpOff').hidden = !t;
  el('slpNow').textContent = !t ? 'ครบเวลาแล้วเพลงจะหยุดเอง คิวร้องและรายการเพลงยังอยู่ครบ'
    : slp.fade ? 'กำลังเบาเสียงและหยุดเพลง' : slp.wait ? 'จะหยุดเมื่อจบเพลงที่กำลังเล่น'
    : 'จะครบเวลา ' + new Date(slp.end).toLocaleTimeString('th-TH', {hour:'2-digit', minute:'2-digit'}) + ' น. (อีก ' + t + ')';
}
function openSlp() {
  var box = el('slpList');
  if (!box.children.length) SLP_MIN.forEach(function(m) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'btn-sm'; b.textContent = slpMin(m); b.onclick = function(){ slpSet(m); }; box.appendChild(b);
  });
  el('slpAfter').checked = lsGet('yp5_slp', true) !== false; slpShow(); el('slpDlg').showModal();
}

// ── เอฟเฟกต์ร้องจบ ──
var fxMode = String(lsGet('yp5_fx', '3')), fx = null, FX_MS = 6000;
function fxSound() { return fxMode === '3' ? 'fireworks' : 'applause'; }
function startFx() {
  fx = { id:newId(), singer:nowEntry.singer, fire:fxMode === '3', score:fxMode === '2' || fxMode === '3' ? 80 + Math.floor(Math.random()*21) : 0 };
  var hush = playSound(fxSound(), effVol(), 6), calm = null, box = el('inlineFx');
  if (!isPopped) { box.innerHTML = fxHtml(fx, esc); box.hidden = false; calm = fxDraw(fx, box.querySelector('canvas'), FX_MS); }
  var timer = setTimeout(function(){ clearFx(); autoAdvance(); }, FX_MS);
  fx.stop = function(){ clearTimeout(timer); hush(); if (calm) calm(); box.hidden = true; box.innerHTML = ''; };
  sendStrip();
}
function clearFx() { if (!fx) return; var f = fx; fx = null; f.stop(); sendStrip(); }
function setFx(v) { fxMode = v; lsSet('yp5_fx', v); if (v !== '0') loadSound(fxSound()); }

// ── ประกาศบนจอ 2 ──
var annText = '';
// ข้อความเทศกาล [เดือน, วัน, ชื่อปุ่ม, ข้อความ] · วันพระ/จันทรคติเลื่อนทุกปี วันที่ในนี้จึงเป็นค่าประมาณ ใช้เรียงลำดับเท่านั้น
var FESTS = [
  [1,1,'🎉 ปีใหม่','สวัสดีปีใหม่ {ปี} ขอให้มีความสุข สุขภาพแข็งแรง ร่ำรวยตลอดปี 🎉'],
  [1,11,'🎈 วันเด็ก','สุขสันต์วันเด็กแห่งชาติ ขอให้เด็กๆ สนุกกันเต็มที่ 🎈'],
  [1,16,'📚 วันครู','สุขสันต์วันครู ขอขอบพระคุณคุณครูทุกท่าน 💐'],
  [2,5,'🧧 ตรุษจีน','ซินเจียยู่อี่ ซินนี้ฮวดไช้ เฮงๆ รวยๆ ตลอดปี 🧧'],
  [2,14,'❤️ วาเลนไทน์','สุขสันต์วันวาเลนไทน์ ขอให้ทุกคนสมหวังในความรัก ❤️'],
  [2,27,'🪷 มาฆบูชา','วันมาฆบูชา ขอให้ทุกท่านอิ่มบุญ มีความสุขความเจริญ 🪷'],
  [4,5,'🏮 เช็งเม้ง','เทศกาลเช็งเม้ง รำลึกถึงบรรพบุรุษ พร้อมหน้ากันทั้งครอบครัว 🏮'],
  [4,6,'🏵️ วันจักรี','วันจักรี น้อมรำลึกในพระมหากรุณาธิคุณแห่งพระบรมราชจักรีวงศ์'],
  [4,13,'💦 สงกรานต์','สุขสันต์วันสงกรานต์ สวัสดีปีใหม่ไทย เล่นน้ำปลอดภัย เดินทางสวัสดิภาพ 💦'],
  [4,13,'👵 วันผู้สูงอายุ','วันผู้สูงอายุ ขอให้คุณปู่ย่าตายายสุขภาพแข็งแรง อายุยืนยาว 🙏'],
  [4,14,'👨‍👩‍👧 วันครอบครัว','สุขสันต์วันครอบครัว ขอให้ทุกบ้านอบอุ่นและมีความสุข 🏡'],
  [5,1,'👷 วันแรงงาน','สุขสันต์วันแรงงาน ขอบคุณคนทำงานทุกคน วันนี้พักให้เต็มที่ 💪'],
  [5,4,'🏵️ วันฉัตรมงคล','ทรงพระเจริญ เนื่องในวันฉัตรมงคล'],
  [5,12,'🌾 พืชมงคล','วันพืชมงคล ขอให้พืชผลอุดมสมบูรณ์ ขอบคุณเกษตรกรไทย 🌾'],
  [5,20,'🪷 วิสาขบูชา','วันวิสาขบูชา ขอให้ทุกท่านอิ่มบุญ มีความสุขความเจริญ 🪷'],
  [5,25,'🚀 บุญบั้งไฟ','งานบุญบั้งไฟ ม่วนซื่นโฮแซว ขอให้ฝนฟ้าตกต้องตามฤดูกาล 🚀'],
  [6,3,'🏵️ วันเฉลิมฯ พระราชินี','ทรงพระเจริญ เนื่องในวันเฉลิมพระชนมพรรษา สมเด็จพระนางเจ้าฯ พระบรมราชินี'],
  [6,28,'👻 ผีตาโขน','งานบุญหลวงและการละเล่นผีตาโขน มาม่วนนำกันเด้อ 👻'],
  [7,18,'🪷 อาสาฬหบูชา','วันอาสาฬหบูชา ขอให้ทุกท่านอิ่มบุญ มีความสุขความเจริญ 🪷'],
  [7,19,'🕯️ เข้าพรรษา','เทศกาลเข้าพรรษา ทำบุญ ถวายเทียน ลด ละ เลิก เพื่อสุขภาพที่ดี 🕯️'],
  [7,28,'🏵️ วันเฉลิมฯ ในหลวง','ทรงพระเจริญ เนื่องในวันเฉลิมพระชนมพรรษา พระบาทสมเด็จพระเจ้าอยู่หัว'],
  [8,12,'🤍 วันแม่','สุขสันต์วันแม่ รักแม่ที่สุดในโลก 🤍'],
  [8,25,'🏮 สารทจีน','เทศกาลสารทจีน ขอให้ครอบครัวร่มเย็น กิจการรุ่งเรือง 🏮'],
  [9,25,'🥮 ไหว้พระจันทร์','สุขสันต์วันไหว้พระจันทร์ ขอให้ครอบครัวพร้อมหน้า กลมเกลียว 🥮'],
  [9,28,'🙏 สารทไทย','บุญสารทไทย บุญเดือนสิบ ร่วมทำบุญอุทิศให้บรรพบุรุษ 🙏'],
  [10,8,'🥬 กินเจ','เทศกาลกินเจ อิ่มบุญ อิ่มใจ สุขภาพดีถ้วนหน้า 🥬'],
  [10,13,'🏵️ วันนวมินทรมหาราช','วันนวมินทรมหาราช น้อมรำลึกในพระมหากรุณาธิคุณ'],
  [10,16,'🪷 ออกพรรษา','เทศกาลออกพรรษา ตักบาตรเทโว ขอให้ทุกท่านอิ่มบุญ 🪷'],
  [10,17,'🐉 บั้งไฟพญานาค','บั้งไฟพญานาค ไหลเรือไฟ งานบุญริมโขง ยินดีต้อนรับทุกท่าน 🐉'],
  [10,23,'🏵️ วันปิยมหาราช','วันปิยมหาราช น้อมรำลึกในพระมหากรุณาธิคุณ'],
  [10,30,'🎃 ฮาโลวีน','Happy Halloween คืนนี้ใครร้องเพี้ยน ผีหลอกนะ 🎃'],
  [11,1,'🙏 ทอดกฐิน','ขออนุโมทนาบุญกับงานทอดกฐิน อิ่มบุญกันถ้วนหน้า 🙏'],
  [11,14,'🪔 ลอยกระทง','สุขสันต์วันลอยกระทง ขอให้ทุกข์โศกลอยไป มีแต่สิ่งดีๆ เข้ามา 🪔'],
  [11,14,'🏮 ยี่เป็ง','สุขสันต์วันยี่เป็ง ม่วนอกม่วนใจ๋ ขอหื้อมีความสุขกู้คน 🏮'],
  [12,5,'💛 วันพ่อ','สุขสันต์วันพ่อแห่งชาติ รักพ่อที่สุดในโลก 💛'],
  [12,10,'📜 วันรัฐธรรมนูญ','วันรัฐธรรมนูญ สุขสันต์วันหยุด พักผ่อนกันให้เต็มที่ 📜'],
  [12,25,'🎄 คริสต์มาส','Merry Christmas สุขสันต์วันคริสต์มาส 🎄'],
  [12,31,'🎆 ส่งท้ายปี','ส่งท้ายปีเก่า ต้อนรับปีใหม่ {ปี} มานับถอยหลังด้วยกัน 🎆'],
  ['2027-03-10',0,'🌙 ฮารีรายอ อีดิลฟิตรี','สุขสันต์วันฮารีรายออีดิลฟิตรี ขอให้มีความสุขทุกครอบครัว 🌙'],
  ['2027-05-17',0,'🕌 ฮารีรายอ อีดิลอัฎฮา','สุขสันต์วันฮารีรายออีดิลอัฎฮา ขอให้มีความสุขทุกครอบครัว 🕌']
];
// เรียงตามวันที่จะถึง · เลยไปแล้วไม่เกิน 3 วันยังนับว่าอยู่ในเทศกาล
function festList(now) {
  var day = 864e5, from = new Date(now.getFullYear(), now.getMonth(), now.getDate()-3), y = now.getFullYear();
  return FESTS.map(function(f, i) {
    var at;
    if (typeof f[0] === 'string') {      // ปฏิทินอิสลาม ปีละราว 354 วัน
      var p = f[0].split('-'), t = new Date(+p[0], p[1]-1, +p[2]).getTime(), step = 354.367*day;
      at = new Date(t + Math.ceil((from-t)/step)*step);
    } else { at = new Date(y, f[0]-1, f[1]); if (at < from) at = new Date(y+1, f[0]-1, f[1]); }
    var ny = at.getFullYear() + 543 + (f[0] === 12 ? 1 : 0);
    return { at:at.getTime(), i:i, name:f[2], text:f[3].replace('{ปี}', ny) };
  }).sort(function(a, b){ return a.at-b.at || a.i-b.i; });
}
function annMark() { document.querySelectorAll('#annDlg .ann-pre .btn-sm').forEach(function(b){ b.classList.toggle('on', (b.dataset.t || b.textContent) === el('annInp').value); }); }
function renderFest() {
  var box = el('annFest'); box.innerHTML = '';
  festList(new Date()).forEach(function(f) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'btn-sm'; b.textContent = f.name; b.title = b.dataset.t = f.text;
    b.onclick = function(){ el('annInp').value = f.text; annMark(); }; box.appendChild(b);
  });
  annMark(); box.scrollTop = 0;
}
function openAnn() { el('annInp').value = annText; el('annOff').hidden = !annText; renderFest(); el('annDlg').showModal(); el('annFest').scrollTop = 0; el('annInp').select(); }
function setAnn(t) {
  annText = String(t||'').trim().slice(0,120);
  el('annBtn').setAttribute('aria-pressed', !!annText);
  el('annDlg').close(); sendStrip();
  if (annText) toast(isPopped ? 'แสดงประกาศบนจอ 2 แล้ว' : 'ตั้งประกาศแล้ว จะขึ้นเมื่อเปิดจอ 2', 'ok');
  else toast('เอาประกาศออกแล้ว');
}

// ── เพลงแนะนำให้แขกเลือก ──
var shareId = String(lsGet('yp5_share', ''));
function shareSongs() {
  var l = shareId && lists.find(function(x){ return x.id === shareId; });
  return l ? l.items.slice(0,200).map(function(p){ return { id:p.id, title:p.title.slice(0,200), ch:p.ch.slice(0,100) }; }) : [];
}
function hashOf(s) { var h = 5381, g = 52711; for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); h = (h*33 ^ c) >>> 0; g = (g*31 + c) >>> 0; } return h.toString(36) + g.toString(36); }
function setShare(id) { shareId = id; lsSet('yp5_share', id); syncReq(); }

// ── รีโมตมือถือ ──
var remKey = String(lsGet('yp5_remote', '')), remUrl = '', remQr = '';
if (!/^[a-f0-9]{32}$/.test(remKey)) remKey = '';
function hex32() { return Array.from(crypto.getRandomValues(new Uint8Array(16)), function(b){ return ('0'+b.toString(16)).slice(-2); }).join(''); }
function openRemote() {
  if (!remKey) { remKey = hex32(); lsSet('yp5_remote', remKey); }      // เปิดใหม่ทุกครั้งได้รหัสใหม่ QR เก่าใช้ไม่ได้อีก
  renderRemote(); el('remDlg').showModal(); syncReq();
}
function stopRemote() {
  remKey = ''; remUrl = remQr = ''; lsSet('yp5_remote', '');
  el('remDlg').close(); syncReq(); renderRemote(); toast('ปิดรีโมตแล้ว QR เดิมใช้ไม่ได้อีก');
}
function renderRemote() {
  var b = el('remBody'), h = qrBody(remQr, remUrl, 'QR สำหรับรีโมต');
  if (b.dataset.h !== h) { b.innerHTML = h; b.dataset.h = h; }
  el('remBtn').textContent = remKey ? '📱 รีโมตเปิดอยู่ — ดู QR' : '📱 ใช้มือถือเป็นรีโมต';
}
function runCmds(cmds) {
  if (!remKey || !Array.isArray(cmds)) return false;
  cmds.forEach(function(x) {
    if (x.n > cmdDone) cmdDone = x.n;
    var e = x.id && queue.find(function(q){ return q.qid === x.id; });
    if (x.c === 'toggle') doPlayPause();
    else if (x.c === 'play') { if (gap || fx || !playing || finished) doPlayPause(); }
    else if (x.c === 'pause') { if (playing && !gap && !finished) doPlayPause(); }
    else if (x.c === 'next' && x.id && x.id !== nowTok()) return;      // กดย้ำ เพลงนั้นข้ามไปแล้ว
    else if (x.c === 'again') { if ((x.id || '') === nowTok()) restartSong(); }
    else if (x.c === 'del') { if (e) removeEntry(e); }
    else if (x.c === 'move') { if (e) putEntry(e, x.to); }
    else if (x.c === 'next') { if (gap) playNow(0); else doNext(); }
    else if (x.c === 'mute') muteToggle();
    else if (x.c === 'vol' && x.v >= 0 && x.v <= 100) { setVol(x.v); el('volSlider').value = vol; }
  });
  return cmds.length > 0;
}

function putEntry(e, to) {      // ย้ายไปอยู่หน้าคิว to ('' = ท้ายสุด)
  if (to === e.qid) return;
  var a = queue.filter(function(q){ return q !== e; }), i = to ? a.findIndex(function(q){ return q.qid === to; }) : a.length;
  if (i < 0) return;                     // คิวนั้นถูกเรียกไปแล้ว
  a.splice(i, 0, e); queue = a; if (fairOn) e.pin = true; renderQueue();
}

// ── เลือก playlist ในช่องตั้งค่า ──
function renderListSelects() {
  [['fillSel', fillId, 'ไม่เล่น'], ['shareSel', shareId, 'ไม่แสดง']].forEach(function(c) {
    function opts(a, pre) { return a.map(function(l){ return '<option value="' + pre + esc(l.id) + '">' + esc(l.name) + ' (' + l.items.length.toLocaleString() + ')</option>'; }).join(''); }
    var s = el(c[0]), own = opts(lists, ''), h = '<option value="">' + c[2] + '</option>' + (c[0] === 'fillSel' && cenL.length
      ? '<optgroup label="รายการเพลงของฉัน">' + own + '</optgroup><optgroup label="🎶 เพลงทั้งหมด">' + opts(cenL, 'c:') + '</optgroup>' : own);
    if (s.dataset.h !== h) { s.innerHTML = h; s.dataset.h = h; }
    s.value = c[1]; if (s.selectedIndex < 0) s.value = '';
  });
}

// ── นำเข้า playlist ของ YouTube ── คลิปรวมเพลงที่เขียนเวลาไว้ในคำอธิบาย → แยกเป็นรายเพลง (ดู seg.js)
var imp = null, impSeq = 0;      // imp = { title, vids:[{v, songs:[{item, len}], on:[true/false]}] }
function listOf(raw) { var m = /[?&]list=([A-Za-z0-9_-]{10,64})/.exec(raw); return m && !/^(RD|WL|LL|LM)/.test(m[1]) ? m[1] : ''; }      // มิกซ์อัตโนมัติและรายการส่วนตัวอ่านไม่ได้
var NOT_CH = /^(watch|playlist|results|feed|shorts|live|embed|channel|c|user|hashtag|gaming|premium|music|t|about|redirect|account|clip|clips|post|v|e|s|kids|creators|ads|howyoutubeworks|signin|logout|podcasts|sports|news|movies|trending|index)$/i;
function chOf(raw) {      // ลิงก์ช่องทุกแบบ → @ชื่อช่อง · รหัส UC… · /c/ชื่อ /user/ชื่อ /ชื่อ
  var m = /youtube\.com\/(?:channel\/(UC[A-Za-z0-9_-]{22})|(@[^\s\/?#&]+)|((?:c\/|user\/)?[^\s\/?#&]+))/i.exec(raw), n; if (!m) return '';
  if (m[1]) return m[1];
  n = m[2] || m[3]; try { n = decodeURIComponent(n); } catch(_) {}
  return m[2] ? n : NOT_CH.test(n) || /[\s?#&]/.test(n) ? '' : '/' + n.replace(/^(c|user)\//i, function(x){ return x.toLowerCase(); });
}
async function impAsk(q) {
  var r = await ytFetch('api/list?' + q);
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
// เซิร์ฟเวอร์ส่งครั้งละ 500 คลิป → ขอต่อจนครบ · on(จำนวน) คืน false = ผู้ใช้ปิดหน้าต่างแล้ว · อ่านต่อไม่ได้ → ใช้เท่าที่ได้ (more=true)
var IMP_MAX = 20000;      // YouTube ให้อ่านวิดีโอของช่องได้ไม่เกินนี้
async function impGet(o, on) {
  var d = await impAsk(o.ch ? 'ch=' + encodeURIComponent(o.ch) : o.list ? 'list=' + o.list : 'v=' + o.v), seen = new Set(), next = d.next, tries = 0;
  function add(a) { return a.filter(function(v){ return !seen.has(v.id) && seen.add(v.id); }); }
  d.items = add(d.items);
  while (on && next && d.items.length < IMP_MAX) {
    if (!on(d.items.length, d.total || 0)) return d;
    try {
      var p = await impAsk('list=' + d.list + '&at=' + encodeURIComponent(next)), a = add(p.items);
      d.items = d.items.concat(a); d.miss += p.miss; next = p.next; tries = 0;
    } catch(e) {
      if (++tries > 2) break;
      await new Promise(function(ok){ setTimeout(ok, e.message === '429' ? 15000 : 1500); });
    }
  }
  if (on) d.more = !!next;
  return d;
}
// วางลิงก์คลิปเดียว: มีหลายเพลง → เปิดหน้าต่างให้แยก · ไม่มีหรืออ่านไม่ได้ → เพิ่มคลิปตามปกติ
async function impOne(id) {
  if (!ytOk()) { fetchMany([id]); return; }      // อ่านชื่อคลิปเดียวไม่ใช้โควตา
  var d = null, seq = ++impSeq; setSt('loading', 'กำลังดึงข้อมูล...');
  try { d = await Promise.race([impGet({ v:id }), new Promise(function(_, no){ setTimeout(function(){ no(new Error('slow')); }, 6000); })]); } catch(_) {}
  var v = d && d.items[0];
  if (seq === impSeq && v && v.embed && songTimes(v.times, v.sec).length && !document.querySelector('dialog[open]')) { setSt('idle', 'เลือกเพลงที่จะเพิ่ม'); openImp({ v:id }, d); }
  else fetchMany([id]);
}
// ── เลือกจาก playlist ของช่อง ── เลือกได้หลายชุด แล้วรวมเป็นรายการเดียวไปกรองต่อ
var impCh = null, impPls = null;      // impCh = { ch, title } · impPls = [{ id, title, n, on }]
function impSrc(pl) { [['impSrcV', !pl], ['impSrcP', pl]].forEach(function(b){ el(b[0]).classList.toggle('on', b[1]); el(b[0]).setAttribute('aria-pressed', b[1]); }); }
function impFrom(pl) {
  if (pl && impPls) { ++impSeq; imp = impD = null; impHide(); impPlsDraw(); return; }      // กลับมาเลือกใหม่ ที่ติ๊กไว้ยังอยู่
  openImp({ ch:impCh.ch, pl:pl, keep:true });
}
function impHide() { ['impBody','impOk','impWhole','impTabs','impPls','impGo','impBack'].forEach(function(i){ el(i).hidden = true; }); }
function impPlsDraw() {
  impSrc(true); el('impTitle').textContent = impCh.title || 'playlist ของช่อง'; el('impPlsQ').value = '';
  el('impSum').textContent = impPls.length ? 'มี ' + impPls.length.toLocaleString() + ' playlist เลือกได้หลายชุด' : 'ช่องนี้ไม่ได้ทำ playlist ไว้ ใช้ "วิดีโอทั้งช่อง" แทน';
  if (!impPls.length) return;
  el('impPlsList').innerHTML = impPls.map(function(l){ return '<label><input type="checkbox"' + (l.on ? ' checked' : '') + '><span>' + esc(l.title) + '</span><small>' + (l.n ? l.n.toLocaleString() + ' คลิป' : '') + '</small></label>'; }).join('');
  el('impPls').hidden = el('impGo').hidden = false; el('impPlsList').scrollTop = 0; impPlsShow(); el('impPlsQ').focus();
}
function impPlsShow() {
  var w = el('impPlsQ').value.toLowerCase().split(/\s+/).filter(Boolean), rows = el('impPlsList').children, n = 0, c = 0, vis = 0, all = true;
  impPls.forEach(function(l, i) {
    l.on = rows[i].firstChild.checked; l.vis = w.every(function(k){ return l.title.toLowerCase().indexOf(k) >= 0; }); rows[i].style.display = l.vis ? '' : 'none';
    if (l.on) { n++; c += l.n; } if (l.vis) { vis++; if (!l.on) all = false; }
  });
  el('impGo').disabled = !n; el('impGo').textContent = n ? 'ดูเพลงใน ' + n.toLocaleString() + ' playlist' + (c ? ' (' + c.toLocaleString() + ' คลิป)' : '') : 'ยังไม่ได้เลือก playlist';
  el('impPlsAll').disabled = !vis; el('impPlsAll').textContent = vis && all ? 'ไม่เลือกทั้งหมด' : 'เลือกทั้งหมด'; el('impPlsAll').dataset.on = vis && all ? '' : '1';
}
function impPlsPick() { var on = !!el('impPlsAll').dataset.on, rows = el('impPlsList').children; impPls.forEach(function(l, i){ if (l.vis) rows[i].firstChild.checked = on; }); impPlsShow(); }
async function impRead() {
  var seq = ++impSeq, pick = impPls.filter(function(l){ return l.on; }), seen = new Set(), d = { title:pick.length > 1 ? impCh.title : pick[0].title, items:[], miss:0, more:false }, bad = 0;
  impHide(); el('impSum').textContent = 'กำลังอ่านรายการเพลงจาก YouTube...';
  function live() { return seq === impSeq && el('impDlg').open; }
  for (var i = 0; i < pick.length && live() && d.items.length < IMP_MAX; i++) {
    for (var t = 0; t < 6; t++) {
      try {
        var p = await impGet({ list:pick[i].id }, function(n) { if (live()) el('impSum').textContent = 'อ่าน playlist ที่ ' + (i+1) + ' จาก ' + pick.length + ' · ได้แล้ว ' + (d.items.length + n).toLocaleString() + ' คลิป'; return live(); });
        d.items = d.items.concat(p.items.filter(function(v){ return !seen.has(v.id) && seen.add(v.id); })); d.miss += p.miss; if (p.more) d.more = true; break;
      } catch(e) {
        if (e.message !== '429' || t === 5) { bad++; break; }
        if (live()) el('impSum').textContent = 'YouTube ให้พักสักครู่ แล้วจะอ่านต่อเอง · ได้แล้ว ' + d.items.length.toLocaleString() + ' คลิป';
        await new Promise(function(ok){ setTimeout(ok, 15000); });
      }
      if (!live()) return;
    }
    if (live()) el('impSum').textContent = 'อ่านแล้ว ' + (i+1) + ' จาก ' + pick.length + ' playlist · ' + d.items.length.toLocaleString() + ' คลิป';
  }
  if (!live()) return;
  el('impBack').hidden = false;
  if (!d.items.length) { el('impSum').textContent = 'อ่าน playlist ที่เลือกไม่ได้ในตอนนี้ ลองอีกครั้งภายหลัง'; return; }
  impD = { d:d, list:true }; impBuild(false); el('impBack').hidden = false;
  if (bad) el('impSum').textContent += ' · อ่านไม่ได้ ' + bad + ' playlist';
}
var impD = null;      // { d:ข้อมูลจาก YouTube, v:คลิปที่วางลิงก์, list:มาจาก playlist }
async function openImp(o, have) {
  if (!have && !ytOk()) { if (o.v) fetchMany([o.v]); else ytAsk(function(){ openImp(o); }); return; }
  var seq = ++impSeq, d = have; imp = impD = null;
  el('impTitle').textContent = 'นำเข้าจาก YouTube'; el('impSum').textContent = 'กำลังอ่านรายการเพลงจาก YouTube...';
  impHide(); if (!o.keep) { impCh = o.ch ? { ch:o.ch, title:'' } : null; impPls = null; }
  el('impSrc').hidden = !o.ch; if (o.ch) impSrc(!!o.pl);
  if (!el('impDlg').open) el('impDlg').showModal();
  try { if (o.pl) d = await impAsk('ch=' + encodeURIComponent(o.ch) + '&pl=1'); if (!d) d = await impGet(o, function(n, all) {
    if (seq !== impSeq || !el('impDlg').open) return false;
    el('impSum').textContent = 'อ่านแล้ว ' + n.toLocaleString() + (all > n ? ' จาก ' + Math.min(all, IMP_MAX).toLocaleString() : '') + ' คลิป กำลังอ่านต่อ...'; return true;
  }); } catch(e) {
    if (seq === impSeq && o.v) { el('impDlg').close(); impOne(o.v); return; }      // อ่าน playlist ไม่ได้ → ใช้เฉพาะคลิป
    if (seq === impSeq) el('impSum').textContent = e.message === '404' && o.ch ? 'ไม่พบช่องนี้ หรือช่องนี้ไม่มีวิดีโอ ตรวจลิงก์ช่องอีกครั้ง' : e.message === '404' ? 'เปิด playlist นี้ไม่ได้ อาจเป็นส่วนตัวหรือถูกลบไปแล้ว ถ้าเป็นของคุณ ตั้งเป็น "ไม่เป็นสาธารณะ" (Unlisted) แล้ววางลิงก์อีกครั้ง'
      : e.message === '429' ? 'มีการเรียกถี่เกินไป รอสักครู่แล้ววางลิงก์อีกครั้ง' : 'อ่านรายการจาก YouTube ไม่ได้ในตอนนี้ ลองวางลิงก์อีกครั้งภายหลัง';
    return;
  }
  if (seq !== impSeq || !el('impDlg').open) return;
  if (o.ch) impCh.title = d.title || impCh.title;
  if (o.pl) { impPls = d.lists.map(function(l){ return { id:l.id, title:String(l.title), n:+l.n || 0, on:false }; }).filter(function(l){ return /^[A-Za-z0-9_-]{10,64}$/.test(l.id); }); impPlsDraw(); return; }
  impD = { d:d, v:o.v, list:!o.v || !!o.list }; impBuild(!impD.list);
}
function impBuild(one) {      // one = เฉพาะคลิปที่วางลิงก์
  var D = impD, d = D.d, has = !!D.v && d.items.some(function(v){ return v.id === D.v; });
  if (one) d = { title:'', items:d.items.filter(function(v){ return v.id === D.v; }) };
  el('impTabs').hidden = !D.list || !has || D.d.items.length < 2;
  el('impTabAll').textContent = 'ทั้ง playlist (' + D.d.items.length.toLocaleString() + ' คลิป)';
  [['impTabAll', !one], ['impTabOne', one]].forEach(function(b){ el(b[0]).classList.toggle('on', b[1]); el(b[0]).setAttribute('aria-pressed', b[1]); });
  el('impBody').hidden = el('impOk').hidden = el('impWhole').hidden = true; el('impQ').value = ''; imp = null;
  var ok = d.items.filter(function(v){ return v.embed && v.id && /^[A-Za-z0-9_-]{11}$/.test(v.id); });
  var say = karSay(ok), kar = ok.filter(function(v){ return isKarV(v, say); }).length > ok.length/2, split = 0, n = 0, odd = 0;
  imp = { title:String(d.title || (ok[0] ? ok[0].title : '')).slice(0,40), vids:ok.map(function(v) {
    var t = songTimes(v.times, v.sec), k = isKarV(v, say); if (t.length) split++;
    var songs = t.length ? t.map(function(x) {
      var who = / [-–—] ([^-–—]{2,60})$/.exec(x.title);      // "ชื่อเพลง - นักร้อง" → แสดงนักร้องแทนชื่อช่อง
      if (x.odd) odd++;
      return { len:(x.e || v.sec) - x.s, odd:x.odd, item:cleanItems([{ id:segId(v.id, x.s, x.e), title:x.title + (k && !/karaoke|คาราโอเก/i.test(x.title) ? ' (คาราโอเกะ)' : ''), ch:who ? who[1] : v.ch }])[0] };
    }) : [{ len:v.sec, item:cleanItems([k && !isKar(v) ? Object.assign({}, v, { title:v.title + ' (คาราโอเกะ)' }) : v])[0] }];      // ชื่อไม่มีคำว่าคาราโอเกะ → เติมให้ โหมดคาราโอเกะจะได้หาเจอ
    n += songs.length;
    return { v:v, cut:!!t.length, songs:songs, odd:kar && !k };
  }) };
  // ชุดคาราโอเกะที่มีคลิปอื่นปน และคลิปยาวที่แยกไม่ได้ในชุดที่แยกได้ → ไม่ติ๊กไว้ให้
  imp.vids.forEach(function(x){ x.long = !x.cut && split > 0 && x.v.sec > 15*60; x.on = x.songs.map(function(){ return !x.odd && !x.long; }); x.def = x.on.slice(); x.kar = isKarClip(x, say); x.mv = isMv(x); x.aud = isAud(x); });
  imp.kind = ''; el('impKinds').hidden = one || ok.length < 2;
  [['Kall', '', 'ทั้งหมด'], ['Kkar', 'kar', '🎤 คาราโอเกะ'], ['Kmv', 'mv', '🎬 MV'], ['Kaud', 'aud', '🎵 เสียงต้นฉบับ']].forEach(function(b) {
    var c = b[1] ? imp.vids.filter(function(x){ return x[b[1]]; }).length : imp.vids.length;
    el('imp' + b[0]).textContent = b[2] + ' (' + c.toLocaleString() + ')'; el('imp' + b[0]).disabled = !c;
  });
  var bad = d.items.length - ok.length;
  el('impTitle').textContent = d.title || (ok[0] ? ok[0].title : 'นำเข้าจาก YouTube');
  el('impSum').textContent = ok.length.toLocaleString() + ' คลิป' + (split ? ' แยกได้ ' + n.toLocaleString() + ' เพลง' : '')
    + (odd ? ' · เวลาอาจไม่ตรง ' + odd.toLocaleString() + ' เพลง' : '') + (bad ? ' · เจ้าของไม่ให้เล่นนอก YouTube ' + bad.toLocaleString() + ' คลิป' : '') + (d.miss ? ' · อ่านไม่ได้ ' + d.miss.toLocaleString() + ' คลิป' : '') + (d.more ? ' · ยังมีคลิปเก่ากว่านี้ที่อ่านไม่ครบ' : '');
  if (!ok.length) return;
  var sel = el('impTo'); sel.innerHTML = '';
  function opt(v, t, into) { var p = document.createElement('option'); p.value = v; p.textContent = t; into.appendChild(p); }
  function grp(t) { var g = document.createElement('optgroup'); g.label = t; sel.appendChild(g); return g; }
  var g = grp('รายการเพลงของฉัน'); opt('new', '+ สร้างใหม่: ' + uniqueName(imp.title), g);
  lists.forEach(function(l){ opt('l:' + l.id, l.name + ' (' + l.items.length.toLocaleString() + ')', g); });
  if (cenReady) { g = grp('เพลงทั้งหมด (ต้องกดบันทึกด้วยรหัส)'); opt('cnew', '+ สร้างชุดใหม่ในเพลงทั้งหมด: ' + cenFree(imp.title), g); cenAll().filter(function(l){ return !l.drop; }).forEach(function(l){ if (l.id !== NOT_ID) opt('c:' + l.id, '🎶 ' + l.name + ' (' + (l.items.length + l.add.length).toLocaleString() + ')', g); }); }
  if (one) sel.value = 'l:' + activeId;              // คลิปเดียว → เข้า playlist ที่เปิดอยู่ เหมือนวางลิงก์ปกติ
  el('impWhole').hidden = !one || !split;
  impDraw(); el('impBody').hidden = el('impOk').hidden = false; el('impList').scrollTop = 0; el('impQ').focus();
}
// มิวสิกวิดีโอ: ดูจากชื่อคลิป · สั้นกว่า 1:30 = ตัวอย่าง/Shorts · ยาวกว่า 15 นาที = รวมเพลง
var MV_YES = /(^|[^a-z])(m\/?v|music\s*video|official\s*((u?hd|4k|remaster(ed)?)\s*)*video)(?![a-z])|มิวสิ[คก]\s*วิดีโอ|เอ็มวี/i, MV_NO = /รวมเพลง|long\s*play|playlist|highlight|(ดู|เนื้อหา)\s*mv|pre-?launch|พร้อมกัน\s*\d|lyric|เนื้อเพลง|behind|making of|preview|ตัวอย่าง|ฝึกร้อง|backing track/i;
function isMv(x) { var v = x.v, t = v.title; return MV_YES.test(t) && !MV_NO.test(t) && !AUTO_BAD.test(t) && !KAR_T.test(t) && v.sec >= 90 && v.sec <= 15*60; }      // Non-Stop MV ที่แยกเป็นรายเพลงได้ก็ไม่เอา เพลงมักซ้ำกับ MV เดี่ยว
// เพลงที่ค่ายลงแต่เสียงต้นฉบับ ไม่มีมิวสิกวิดีโอ
var AUD_YES = /official\s*(audio|master)|original\s*master|ต้นฉบับ|super\s*audio\s*cd|lyrics?\s*video\s*version/i, AUD_NO = /รวมเพลง|รวมฮิต|long\s*play|playlist|medley|เมดเล่ย์|highlight|instrumental|บรรเลง|backing track|preview|ตัวอย่าง|\bcover\b/i;
function isAud(x) { var v = x.v, t = v.title; return AUD_YES.test(t) && !AUD_NO.test(t) && !AUTO_BAD.test(t) && !KAR_T.test(t) && !isMv(x) && v.sec >= 90 && v.sec <= 15*60; }
// คาราโอเกะ: ชื่อคลิป (รวมที่พิมพ์ผิดบ่อย) หรือเป็นช่องคาราโอเกะที่ไม่ได้เขียนไว้ในชื่อคลิป
var KAR_T = /k+a+r?a*o+k+e|คารา?โอ?เก|カラオケ|ｶﾗｵｹ|(tj|태진|금영)\s*노래방|卡拉\s*ok|伴奏|ฝึกร้อง|sing[\s-]?along/i, KAR_NO = /teaser|ทีเซอร์|trailer|ตัวอย่างเพลง|เบื้องหลัง|behind the|#?shorts\b|reaction|รีแอค|interview|สัมภาษณ์/i;
function isKarV(v, say) { return KAR_T.test(v.title) || KAR_T.test(v.ch || '') && !(say && say[v.ch]) && !MV_YES.test(v.title) && !AUD_YES.test(v.title) && !/lyric|เนื้อเพลง|\bcover\b/i.test(v.title) && !KAR_NO.test(v.title); }
// ช่องชื่อคาราโอเกะที่เขียนคำว่าคาราโอเกะไว้ในบางคลิป → คลิปที่ไม่ได้เขียนคือเพลงร้องปกติ
function karSay(a) {
  var n = {}, y = {}, out = {};
  a.forEach(function(v){ n[v.ch] = (n[v.ch] || 0) + 1; if (KAR_T.test(v.title)) y[v.ch] = (y[v.ch] || 0) + 1; });
  Object.keys(y).forEach(function(c){ if (y[c] >= 3 && y[c] >= n[c] * .03) out[c] = true; });
  return out;
}
function isKarClip(x, say) { return isKarV(x.v, say) && !KAR_NO.test(x.v.title) && x.v.sec >= 60 && (x.cut || x.v.sec <= 15*60); }
function impKind(k) {      // เลือกชนิด → เหลือและติ๊กเฉพาะชนิดนั้น · ทั้งหมด → กลับไปติ๊กแบบเดิม
  imp.kind = k; imp.vids.forEach(function(x){ x.on = k ? x.on.map(function(){ return x[k]; }) : x.def.slice(); });
  el('impList').scrollTop = 0; impShow();
}
function impDraw() {
  var box = el('impList'); box.innerHTML = '';
  imp.vids.forEach(function(x) {
    var d = document.createElement('div'), one = !x.cut; d.className = 'imp-v' + (one ? ' one' : ''); x.box = d;
    var note = x.odd ? 'ไม่ใช่คลิปคาราโอเกะ' : x.long ? 'คลิปยาว ไม่ได้เขียนเวลาแต่ละเพลงไว้' : '';
    d.innerHTML = '<label class="imp-h"><input type="checkbox"><span>' + esc(x.v.title) + (note ? '<small>' + note + '</small>' : '') + '</span><small>' + (one ? fmtSec(x.v.sec) : x.songs.length.toLocaleString() + ' เพลง') + '</small></label>'
      + (one ? '' : x.songs.map(function(s){ return '<label><input type="checkbox"><span>' + esc(s.item.title.replace(/ \(คาราโอเกะ\)$/, '')) + (s.odd ? '<small class="imp-odd">⚠ เวลาในคลิปอาจพิมพ์ผิด ปรับได้ด้วย ✂️ ตอนเล่น</small>' : '') + '</span><small>' + fmtSec(s.len) + '</small></label>'; }).join(''));
    x.rows = one ? [d.firstChild] : [].slice.call(d.children, 1); x.head = d.querySelector('input');
    x.text = x.songs.map(function(s){ return (s.item.title + ' ' + x.v.title + (s.odd ? ' ⚠ เวลา' : '')).toLowerCase(); }); x.vis = x.songs.map(function(){ return true; });
    d.onchange = function(e) {
      var i = x.rows.indexOf(e.target.parentNode), on = e.target.checked;
      if (i >= 0) x.on[i] = on; else x.on = x.on.map(function(o, j){ return x.vis[j] ? on : o; });      // หัวข้อ → เฉพาะเพลงที่เห็นอยู่
      impCount();
    };
    box.appendChild(d);
  });
  impShow();
}
function impShow() {
  if (!imp) return;
  var w = el('impQ').value.toLowerCase().split(/\s+/).filter(Boolean);
  [['impKall', ''], ['impKkar', 'kar'], ['impKmv', 'mv'], ['impKaud', 'aud']].forEach(function(b){ el(b[0]).classList.toggle('on', imp.kind === b[1]); el(b[0]).setAttribute('aria-pressed', imp.kind === b[1]); });
  imp.vids.forEach(function(x) {
    x.vis = x.text.map(function(t){ return (!imp.kind || x[imp.kind]) && w.every(function(k){ return t.indexOf(k) >= 0; }); });
    x.rows.forEach(function(r, i){ r.style.display = x.vis[i] ? '' : 'none'; });
    x.box.hidden = x.vis.indexOf(true) < 0;
  });
  impCount();
}
function impTarget() {      // เพลงที่มีอยู่แล้วในปลายทาง
  var v = el('impTo').value, a = [];
  if (v.slice(0,2) === 'l:') a = (lists.find(function(l){ return l.id === v.slice(2); }) || { items:[] }).items;
  if (v.slice(0,2) === 'c:') { var l = cenAll().find(function(c){ return c.id === v.slice(2); }); if (l) a = l.items.concat(l.add); }
  return new Set(a.map(function(p){ return p.id; }));
}
function impItems() {
  var at = impTarget(), out = [], dup = 0;
  imp.vids.forEach(function(x){ x.songs.forEach(function(s, i){ if (!x.on[i]) return; if (at.has(s.item.id) || isNot(s.item.id)) dup++; else { at.add(s.item.id); out.push(s.item); } }); });
  return { items:out, dup:dup };
}
function impCount() {
  if (!imp) return;
  var all = true, any = false;
  imp.vids.forEach(function(x) {
    var n = 0, m = 0;
    x.on.forEach(function(o, i) { x.rows[i].firstChild.checked = o; if (x.vis[i]) { m++; if (o) n++; } });
    if (x.cut) { x.head.checked = m > 0 && n === m; x.head.indeterminate = n > 0 && n < m; }
    if (m) any = true; if (n < m) all = false;
  });
  var r = impItems(), b = el('impOk');
  b.disabled = !r.items.length; b.textContent = r.items.length ? 'เพิ่ม ' + r.items.length.toLocaleString() + ' เพลง' + (r.dup ? ' (มีแล้ว ' + r.dup.toLocaleString() + ')' : '') : r.dup ? 'มีอยู่แล้วทุกเพลง' : 'ยังไม่ได้เลือกเพลง';
  el('impAll').disabled = !any; el('impAll').textContent = any && all ? 'ไม่เลือกทั้งหมด' : 'เลือกทั้งหมด'; el('impAll').dataset.on = any && all ? '' : '1';
}
function impPick() {
  var on = !!el('impAll').dataset.on;
  imp.vids.forEach(function(x){ x.on = x.on.map(function(o, i){ return x.vis[i] ? on : o; }); }); impCount();
}
// Chrome คืนโฟกัสให้ช่องค้นหาแต่พิมพ์ไม่เข้า (เปิดหน้าต่างด้วย Enter) → ปลดแล้วโฟกัสใหม่
el('impDlg').addEventListener('close', function(){ var q = el('urlInput'); if (document.activeElement === q) { q.blur(); q.focus(); } });
function impWhole() { var id = imp.vids[0].v.id; el('impDlg').close(); closeSearch(); fetchMany([id]); }
function impSave() {
  var r = impItems(), v = el('impTo').value, n = r.items.length.toLocaleString(), skip = r.dup ? ' ข้ามที่มีอยู่แล้ว ' + r.dup.toLocaleString() : '';
  if (!r.items.length) return;
  el('impDlg').close(); closeSearch();
  if (v[0] === 'c') {
    var l = v === 'cnew' ? cenMake(imp.title) : cenAll().find(function(c){ return c.id === v.slice(2); });
    var d = cenEd(l.id); srcKeep(l.id); d.add = d.add.concat(r.items); cenOpen(l.id); cenDraft(); showTab('c');
    toast('ใส่ในเพลงทั้งหมด ชุด "' + l.name + '" แล้ว ' + n + ' เพลง' + skip + ' กดบันทึกเพื่อให้ทุกคนเห็น', 'ok'); return;
  }
  if (v === 'new') addList(imp.title, r.items);
  else {
    var t = lists.find(function(c){ return c.id === v.slice(2); }); if (!t) return;
    t.items = t.items.concat(r.items); if (t.id === activeId) playlist = t.items;
    saveState(); openList(t.id);
  }
  showTab('pl'); toast('เพิ่ม ' + n + ' เพลงเข้า "' + plName + '" แล้ว' + skip, 'ok');
}

// ── หาเพลงใหม่จากทุกช่องที่เคยเพิ่มเข้าเพลงทั้งหมด ──
// ช่องใน SRC เขียนคำว่าคาราโอเกะไว้ในชื่อคลิปทุกช่อง (said) จึงไม่เดาจากชื่อช่อง
// [รหัสช่อง, ชื่อช่อง, ชุดที่เก็บ MV, คาราโอเกะ, เสียงต้นฉบับ] · ช่องที่เพิ่มเองทีหลังจำไว้ในเครื่อง (yp5_src)
// '=ชื่อชุด' → ใช้ชุดชื่อนั้น ยังไม่มี → สร้างให้ตอนกดเพิ่มเพลง
var SRC = [
  ["UCwZaloMTV487ucydmX53lfw","RS KARAOKE","","lmy8r1s7zllhey",""],
  ["UC8GkZ5dlOrw-yN_nkOAIzPA","RSMUSIC-X","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCs2t9DlvAuyTBkvk2djGZKw","Genierock","lmy8qzoewah78o","",""],
  ["UCFWsjsN53Sqvg2pWhSFmWBQ","Grammy Gold Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCCMwbDE5fROfUq5xS9rS91w","Sanamluang Music","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCNdqGgAK2u-EucN4IAIqP7Q","OfficialWhiteMusic","lmy8qzoewah78o","",""],
  ["UC_mceLIVkQun_Xcu1KBmfdw","GMMTV RECORDS","lmy8qzoewah78o","",""],
  ["UCHmKRqvKPYVx23RJ8uF6AtA","GMM Karaoke","","lmy8r1s7zllhey",""],
  ["UC-vShcsYE730gWSbvsy44QQ","RISER MUSIC","lmy8qzoewah78o","",""],
  ["UCLcCpNY-zaL3vEERD5rh5Ew","RsiamMusic : อาร์สยาม","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCL8S9ONDLDRqz7s0wljA5Ug","Sure Karaoke","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCaUDsh66l8LOXZiEKiLTlJQ","Sure Entertainment","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UC1I-0K9-1HlGoGcUS8iMFNw","Muzik Move Karaoke","","lmy8r1s7zllhey",""],
  ["UCEziz_UlMBt0e_pT-nWiRPw","Spicydisc","lmy8qzoewah78o","",""],
  ["UC1T-ZwcYVQB6EpqOQD10tmw","SMALLROOM","lmy8qzoewah78o","","lmy8qzoewah78o"],
  ["UCrNFXmtWRFgbMHYJpjS3_0g","LOVEiS","lmy8qzoewah78o","",""],
  ["UCkKeG3Vz6R0JZowsYE2hMHQ","Whattheduck","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UC8B2ycLfajO3h0_ked1qcXQ","TERO MUSIC","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCCupo2oU8UA7FFG0Okl5VeA","Wayfer Records","lmy8qzoewah78o","",""],
  ["UCk-hrmSLwSsp4OE_s5f1_Sg","BOXX MUSIC","lmy8qzoewah78o","",""],
  ["UCeKaPKdxFVKl9bIC4KNVYsQ","ME RECORDS","lmy8qzoewah78o","",""],
  ["UC0KAGsm3UrGMUA3AD5n8W5Q","Bakery Music [ Official ]","lmy8qzoewah78o","",""],
  ["UCx5v2vqYtAb8ukFI3C3_2nw","TOPLINE Music Official","lmy8qz9ygm2d1j","","lmy8qz9ygm2d1j"],
  ["UCMVhm7pKZyfDD9aWKB1krxg","Krungthai Audio Official","lmy8qz9ygm2d1j","","lmy8qz9ygm2d1j"],
  ["UCRp31PpV0mjinerqibt7DgA","Metro Records","main","lmy8r14jb4jzjg","main"],
  ["UCM7RdVqe9ZmlUzHvPT8EMvg","Metro Looktung Hit Hit","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCtqBOzg93aIu8V-VgjRdWnA","SERNG MUSiC OFFICIAL","lmy8qz9ygm2d1j","",""],
  ["UCI-6SkPNbcXoPuQuR8MWzTw","ภูไทเร็คคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCu5aYxn0tyw1RFBhuMWDLqQ","PGM RECORD OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCKYGWGTnpjV5HWUw6_woI5w","Carabao Official","lmy9tq81zmestd","lmy9tqirpi7ukz","lmy9tq81zmestd"],
  ["UCy9RzR4oa3LJrl4RKAtmgUw","RMS Karaoke","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCGCNIdJPo0ZFkVbo_IBo9eQ","MUSIC TRAIN OFFICIAL","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UC56xRR24xJffSTQv1i6JbQw","Kita Music","lmy8qzoewah78o","","lmy8qzoewah78o"],
  ["UCCrjggBSP0vBEceOg3DEyhg","Parinam Music","lmy8qzoewah78o","",""],
  ["UC0WW0DIFbJdpSXVFUQqEIrA","MINIMAL RECORDS","lmy8qzoewah78o","",""],
  ["UCa098AV5ikPS_AahDPHX4vg","ไหทองคํา เรคคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCzPgA-SPK2sAmIgarqnA7yw","บังเอิญ มิวสิค","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCwBTbBn6TN_XEkfMkW4lXEA","จอนนี่มือปราบอินดี้ official","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCol982ImShyUvAeo11yrmmQ","ค่ายเพลง ได้หมดถ้าสดชื่น","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCbOCVDOZathZT3kmUcVo8pQ","Sing Music Channel","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UClVFAzFi6-0hjE5_Y0mdyjg","จอจาน ยอยักษ์ โปรดักชั่น","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCKjA_1gXhZxq_y6vkfMRlbQ","แปดแสนซาวด์ Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCOyJsvIgGBQgglBnStOB21Q","SOUND ME HANG Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCXWtlcHX4rzRuOuXR1sxRrw","ภู่กันเร็คคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UC3G8jfg4EeV5V0jIkTDf-iQ","KRATOMNOI RECORD","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCv5lt6mI_Otg2NapdIScJKQ","อ้อมฮัก มิวสิค","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCrpFvxSZViG6JHL1LacNTqg","สาวน้อยลําเพลินอินดี้ เรคคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UChLDSdfB0ynYXTHB6m5iPwg","RecordSurprise Thailand","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCu5tM-7M-JZVkagEZTuheww","TIG Record","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UC3XGqVZqxxD9DsZbP9f5dJw","โฟร์เอส (4S Thailand)","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCymN26Slw16Wrb-Dx0SJX-w","TMG Record Channel","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCPJstSnMCyJQrcQf2StKKfg","PARAHUT MUSIC CHANNEL","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCszIOWyFIhGd9KGtKy4ft8A","หรอยหลาย มิวสิค","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCQvw3llRd3pf2VhQTR7HbRw","เสือสองเล Channel","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCt6tkvp36BAUb_mj9AiBBXw","ขวางหวันมิวสิค","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCzeNKCHuyc59nkPdGeMhckQ","คนเมือง เร็คคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["UCqY42l-gLz78_gR5NBG28cw","kiddorecords","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCVY7OjSun9X10PtQOcchLjg","HolyFox Records","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCQwK580aMqrJD5oPhGo16Vw","DAZZ RECORDS","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCzkWXWce9ae3l56JJ_VPs6w","Kicks Records","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UC5wn35qRgrFSimnnjEKLQcQ","Home Run Music","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCQTrdwQdPD_xkHwwqKsaOwA","Vom Records","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCFrPKUn6FTB5SwwWxfIfaww","FLYP ENTERTAINMENT","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCPV9Kys_l4RO6J7sGD23h6g","RatsRecords","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UC8Nd9n_9HtewVWjn5A_fnng","BANANA RECORD","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCOOz33ai-EJi-gOJEGsaNZQ","LIT Entertainment","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UChvk1ez0-qeKEn12-CYxrzQ","TADA LABELS","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCg0kjMHOtNTz4XIkQFlvrMw","Grand Ivory Record","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCYilQrr9oWIqdaYH2FExIww","Muzik Move","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCiJcM95iuhvQoGkmz30eV1w","GeneLab","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UC1P868ABQLa8cq-W9edpa1g","Panda Records","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCXdx1u5axJtWtjQlXueowyw","NewEchoes","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UC4q3wc5J6GFB-twQ1qgI4AQ","Newlights Records","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCAKWTd0IXfXyOPW2MIvVgXw","Lemon Factory","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCQ_3dz767tscyoS6zWzG7Yw","Summer Disc Music Label","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCuZVQdqMptfCbjI6kdJyzEw","Parttimeanalog.record","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCfuNSe9fJaNRkeVDA8fYcVQ","TOBY RECORDS THAILAND","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCYsiapOdvTvEY_v8A7THWeQ","YUPP!","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCRHhB1EVy0kfISY6_IOauxg","High Cloud Entertainment","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCrLjFQpNugVKuOEPMiLadMg","Def Jam Thailand","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCThgynkYTc1JxWViNA80BMw","JUICEY","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCfRzWhox-wIU0cxRqym25Fw","Khaosan Entertainment","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCKGvGtAvGIVr-eAGWefBQHA","นิธิทัศน์ (Nititad)","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCnm6ohF4dI3h9GiIUTtKxfg","Rose Media & Entertainment","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCSAjVooLvMx3x3vndeQlTlw","Onpa Music","lmy8qzoewah78o","","lmy8qzoewah78o"],
  ["UCYi9TC1HC_U2kaRAK6I4FSQ","Stingray Karaoke","","=คาราโอเกะสากล",""],
  ["UCrk8mp-ugqtAbjif6JARjlw","Zoom Karaoke Official","","=คาราโอเกะสากล",""],
  ["UCwXOPyNfdUIhsM4NykfhPFw","CC Karaoke","","=คาราโอเกะสากล",""],
  ["UC8saA2uSz4hIUAo31Y5cM2w","MrEntertainerKaraoke","","=คาราโอเกะสากล",""],
  ["UCbqcG1rdt9LMwOJN4PyGTKg","KaraFun Karaoke","","=คาราโอเกะสากล",""],
  ["UCWLqO9ztz16a_Ko4YB9PnFQ","PARTY TYME KARAOKE CHANNEL","","=คาราโอเกะสากล",""],
  ["UCZUhx8ClCv6paFW7qi3qljg","TJ Karaoke","","lmy8r2a7z0x7wn",""],
  ["UCDqaUIUSJP5EVMEI178Zfag","금영 KY Karaoke","","lmy8r2a7z0x7wn",""],
  ["UCutZyApGOjqhOS-pp7yAj4Q","Atomic Karaoke...","","lmy8r2gyfashbo",""],
  ["UCDLqtHV6wYG-6Q44VDg0rdg","One OPM Karaoke","","lmy8r2gyfashbo",""],
  ["UCathSGF4dpmAsDtPlKMvMbA","Karaoke Piano","","lmy8r2gyfashbo",""],
  ["UCVXZLZtF52JYiHI2pnlCvsw","Kara TF Channel","","lmy8r2gyfashbo",""],
  ["UC1tk9F5-MGXEq4LWnjmrtpA","カラオケ歌っちゃ王","","lmy8r2gyfashbo",""],
  ["UCZ3ryrdsdqezi2q-AfRw6Rw","生音風カラオケ屋","","lmy8r2gyfashbo",""],
  ["UCDDrK_x89CQ3o_BTtK_SoIw","Tk Soundlao","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCweOkPb1wVVH0Q0Tlj4a5Pw","1theK (원더케이)","lmy8r0azkna3p1","",""],
  ["UCEf_Bc-KVd7onSeifS3py9g","SMTOWN","lmy8r0azkna3p1","",""],
  ["UC3IZKseVpdzPSBaWxBxundA","HYBE LABELS","lmy8r0azkna3p1","",""],
  ["UCaO6TYtlC8U5ttz62hTrZgg","JYP Entertainment","lmy8r0azkna3p1","",""],
  ["UCYDmx2Sfpnaxg488yBpZIGg","STARSHIP","lmy8r0azkna3p1","",""],
  ["UCQi67q4kGdmnJaRzX81uK5g","YG ENTERTAINMENT","lmy8r0azkna3p1","",""],
  ["UCOmHUn--16B90oW2L6FRR3A","BLACKPINK","lmy8r0azkna3p1","",""],
  ["UCPcF3KTqhD67ADkukx_OeDg","滾石唱片 ROCK RECORDS","lmy8r02lr1fi23","",""],
  ["UCEsinqZjZ11w0T9ZvyKIr6A","福茂唱片","lmy8r02lr1fi23","",""],
  ["UCgQ8olRhkepJWlVF9IVmPGQ","UNIVERSAL MUSIC TAIWAN 環球音樂","lmy8r02lr1fi23","",""],
  ["UC7ovu6a8ydIbDy0fAKmoZ9A","相信音樂BinMusic","lmy8r02lr1fi23","",""],
  ["UCStpPtoeQUYII1Jsbl0qf8A","華納音樂 Warner Music Taiwan","lmy8r02lr1fi23","",""],
  ["UCCsUQXwhDj4iVlhG4VCq6Kg","華研國際","lmy8r02lr1fi23","",""],
  ["UCs9f8LhgPIEmERSfn5zsc_A","英皇娛樂 eeg music","lmy8r02lr1fi23","",""],
  ["UCa2kD29VbGw5BAKJD2naREA","universalmusichk","lmy8r02lr1fi23","",""],
  ["UCd7PrpU3WR60jMEZu4rCqzg","豪記唱片 HCM Music","lmy8r02lr1fi23","",""],
  ["UCTZbyOkKg3i_doibCL6MQqQ","鄧麗君 Teresa Teng テレサ・テン","lmy8r02lr1fi23","",""],
  ["UC8CU5nVhCQIdAGrFFp4loOQ","周杰倫 Jay Chou","lmy8r02lr1fi23","",""],
  ["UCd91HSXKhsIv8PIjNrDByHQ","JJ Lin林俊傑","lmy8r02lr1fi23","",""],
  ["UCsLWG2t7n9LFsvH0wR2rtpw","GEM鄧紫棋","lmy8r02lr1fi23","",""],
  ["UCWEtnEiVwUy7mwFeshyAWLA","RHINO","lmy8qzvyforp9c","",""],
  ["UCiMhD4jzUqG-IgPzUmmytRQ","Queen Official","lmy8qzvyforp9c","",""],
  ["UCYPs4y5esNqx6ax1CxZws6Q","ABBA","lmy8qzvyforp9c","",""],
  ["UCD9sCcKXnFxMeuFoNayVxeQ","beegees","lmy8qzvyforp9c","",""],
  ["UCPH9tUyrdCyygc8xIHJenNQ","Westlife","lmy8qzvyforp9c","",""],
  ["UC1OR2YNQLZJYFdQjFrPWvVw","Backstreet Boys","lmy8qzvyforp9c","",""],
  ["UCLIx3q_0KLVHAxgxsvh_vSQ","Air Supply","lmy8qzvyforp9c","",""],
  ["UCcvnDgwSH5Dl2b3Bxfz4OCQ","Scorpions","lmy8qzvyforp9c","",""],
  ["UCkBwnm7GOfYHsacwUjriC-w","Bon Jovi","lmy8qzvyforp9c","",""],
  ["UC_yGU4qz9zAjEWLQxCg9NZQ","Céline Dion","lmy8qzvyforp9c","",""],
  ["UCurpiDXSkcUbgdMwHNZkrCg","Mariah Carey","lmy8qzvyforp9c","",""],
  ["UC7fzrpTArAqDHuB3Hbmd_CQ","Whitney Houston","lmy8qzvyforp9c","",""],
  ["UC5OrDvL9DscpcAstz7JnQGA","Michael Jackson","lmy8qzvyforp9c","",""],
  ["UCM3iG_kXUM_9HHVIDI7vEtg","lionelrichie","lmy8qzvyforp9c","",""],
  ["UCsRM0YB_dabtEPGPTKo-gcw","Adele","lmy8qzvyforp9c","",""],
  ["UCBVjMGOIkavEAhyqpxJ73Dw","Maroon 5","lmy8qzvyforp9c","",""],
  ["UCDPM_n1atn2ijUwHd0NNRQw","Coldplay","lmy8qzvyforp9c","",""],
  ["UCqECaJ8Gagnn7YCbPEzWH6g","Taylor Swift","lmy8qzvyforp9c","",""],
  ["UC0C-w0YjGpqDXGB8IHb662A","Ed Sheeran","lmy8qzvyforp9c","",""],
  ["UCoUM-UJ7rirJYP8CQ0EIaHA","Bruno Mars","lmy8qzvyforp9c","",""],
  ["UC6KEU5-KSTszEOOnAl8ZwPQ","KING RECORDS","lmy8r0hdjmzsyq","",""],
  ["UC3vg17IZ1IV73xx069jG44w","OFFICIAL HIGE DANDISM","lmy8r0hdjmzsyq","",""],
  ["UCNlU3oSU8UnJ_V9uMB-cPOg","Musica Studios","lmy8r0hdjmzsyq","",""],
  ["UC6-BgjsBa5R3PZQ_kZ8hKPg","LLOUD Official (LISA)","lmy8qzvyforp9c","","lmy8qzvyforp9c"],
  ["UCCzlWaddjsIzIyIbhI4vGdQ","DMD MUSIC","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCgKLAGbwNM-WX1z2fAZ1MMg","XOXO ENTERTAINMENT","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UClIsaGq7vBEW00ASqwQyzPw","BNK48","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCxk6_F4aXUG6EkVvjFj0Ryg","CGM48","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCHhDU7-JiHCVkZq77xmLMHQ","ONE MUSIC","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCxd556_1AuAukkbTkAYWwyA","411ent","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UClBNLwzQJHMDFXFuzFF0YkA","THAITANIUM","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UCKRp5dNEBko_xLYf_kHuZcw","Ch3Thailand Music","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["UC2xskkQVFEpLcGFnNSLQY0A","Rihanna (VEVO)","lmy8qzvyforp9c","",""],
  ["UC07Kxew-cMIaykMOkzqHtBQ","Lady Gaga (VEVO)","lmy8qzvyforp9c","",""],
  ["UC-8Q-hLdECwQmaWNwXitYDw","Katy Perry (VEVO)","lmy8qzvyforp9c","",""],
  ["UC9zX2xZIJ4cnwRsgBpHGvMg","Beyoncé (VEVO)","lmy8qzvyforp9c","",""],
  ["UCHkj014U2CQ2Nv0UZeYpE_A","Justin Bieber (VEVO)","lmy8qzvyforp9c","",""],
  ["UC0VOyT2OCBKdQhF3BAbZ-1g","Ariana Grande (VEVO)","lmy8qzvyforp9c","",""],
  ["UCZijND2e2tPp2AQL8Go2YSg","Britney Spears (VEVO)","lmy8qzvyforp9c","",""],
  ["UCC6XuDtfec7DxZdUa7ClFBQ","Avril Lavigne (VEVO)","lmy8qzvyforp9c","",""],
  ["UCsiSmzL5G7VS_pfKMXqmcjw","*NSYNC (VEVO)","lmy8qzvyforp9c","",""],
  ["UCGD9Vd6tEBkmM0hArMjgu3w","Shania Twain (VEVO)","lmy8qzvyforp9c","",""],
  ["UCJN4c_lZorb_0eyIP_tSS3A","Guns N' Roses (VEVO)","lmy8qzvyforp9c","",""],
  ["UCiXsh6CVvfigg8psfsTekUA","Aerosmith (VEVO)","lmy8qzvyforp9c","",""],
  ["UC58iZEkGZi7ETeXizx_03vg","Bryan Adams (VEVO)","lmy8qzvyforp9c","",""],
  ["UCI8Ry7NdFNLel-S8dWU7mDA","Elton John (VEVO)","lmy8qzvyforp9c","",""],
  ["UCm1QnxCbcLB8fQwoTDk39iQ","Wham! (VEVO)","lmy8qzvyforp9c","",""],
  ["UC7X_qC_rgc3s04Aw1t5DSHg","George Michael (VEVO)","lmy8qzvyforp9c","",""],
  ["UC3Pa0DVzVkqEN_CwsNMapqg","Sam Smith (VEVO)","lmy8qzvyforp9c","",""],
  ["UCNnnwVSI5Ndo2I4Y-LPuuew","John Legend (VEVO)","lmy8qzvyforp9c","",""],
  ["UCETZ7r1_8C1DNFDO-7UXwqw","Alicia Keys (VEVO)","lmy8qzvyforp9c","",""],
  ["UCQ5kHOKpF3-1_UCKaqXARRg","OneRepublic (VEVO)","lmy8qzvyforp9c","",""],
  ["UCpx_k19S2vUutWUUM9qmXEg","Imagine Dragons (VEVO)","lmy8qzvyforp9c","",""],
  ["UCDGmojLIoWpXok597xYo8cg","Billie Eilish (VEVO)","lmy8qzvyforp9c","",""],
  ["UCxE5jEls-T0QtlTHT8lI1lw","Olivia Rodrigo (VEVO)","lmy8qzvyforp9c","",""],
  ["UC4mYKePIas5YgGfYZ2J2OxQ","Sabrina Carpenter (VEVO)","lmy8qzvyforp9c","",""],
  ["UC4-TgOSMJHn-LtY4zCzbQhw","Shawn Mendes (VEVO)","lmy8qzvyforp9c","",""],
  ["UCbW18JZRgko_mOGm5er8Yzg","One Direction (VEVO)","lmy8qzvyforp9c","",""],
  ["UCdI8evszfZvyAl2UVCypkTA","Miley Cyrus (VEVO)","lmy8qzvyforp9c","",""],
  ["UCjK8ORC71kwyj1DWFwril_A","Selena Gomez (VEVO)","lmy8qzvyforp9c","",""],
  ["UCXJDX1KK6t121Z9FLhu5o2A","P!nk (VEVO)","lmy8qzvyforp9c","",""],
  ["UC6QdZ-5j9t_836_xJPAaRSw","Kelly Clarkson (VEVO)","lmy8qzvyforp9c","",""],
  ["UCx1f1u4XlFFr0YgqF3wB4lQ","Jennifer Lopez (VEVO)","lmy8qzvyforp9c","",""],
  ["UCGnjeahCJW1AF34HBmQTJ-Q","Shakira (VEVO)","lmy8qzvyforp9c","",""],
  ["UCVttQE6tS_agDSAU61Q65aA","Enrique Iglesias (VEVO)","lmy8qzvyforp9c","",""],
  ["UCAL9Wqcg-OmP2p-2zDDRGDg","Boyz II Men (VEVO)","lmy8qzvyforp9c","",""],
  ["UCNpY5DI8KO-ROA2BxgGWrXg","Ricky Martin (VEVO)","lmy8qzvyforp9c","",""],
  ["UC77dnp1YMeOAMZadv-9KvEQ","Toni Braxton (VEVO)","lmy8qzvyforp9c","",""],
  ["UCc3_ZthcYkMidoyly5kr83w","Spice Girls (VEVO)","lmy8qzvyforp9c","",""],
  ["UC3p0IP1v4OoJOKl-PS5g0_w","Take That (VEVO)","lmy8qzvyforp9c","",""],
  ["UCs2pgGk7YaKU-a-MINo5ZaQ","Boyzone (VEVO)","lmy8qzvyforp9c","",""],
  ["UC20vb-R_px4CguHzzBPhoyQ","Eminem (VEVO)","lmy8qzvyforp9c","",""],
  ["UCF_fDSgPpBQuh1MsUTgIARQ","The Weeknd (VEVO)","lmy8qzvyforp9c","",""],
  ["UCbOCbp5gXL8jigIBZLqMPrw","Harry Styles (VEVO)","lmy8qzvyforp9c","",""],
  ["UC3N5y6UWKJaKqoU2b_0MfTQ","Lana Del Rey (VEVO)","lmy8qzvyforp9c","",""],
  ["UCd7A6xDlGoar2vHDvVm1CqA","Oasis (VEVO)","lmy8qzvyforp9c","",""],
  ["UCpd21W3qWyzIl8-PXvyDA2g","U2 (VEVO)","lmy8qzvyforp9c","",""],
  ["UCF9i903aeMcvcapmP1bS1oA","The Cranberries (VEVO)","lmy8qzvyforp9c","",""],
  ["UCzGrGrvf9g8CVVzh_LvGf-g","Nirvana (VEVO)","lmy8qzvyforp9c","",""],
  ["UCis-JwIzHYm1mKnNyPz9RJg","Creed (VEVO)","lmy8qzvyforp9c","",""],
  ["UCRKwxkAaQWPhbLuE1KDbyeg","Hoobastank (VEVO)","lmy8qzvyforp9c","",""],
  ["UCm0cXrAO03oh1xZ2hfXrhdQ","Carpenters (VEVO)","lmy8qzvyforp9c","",""],
  ["UCmNl7UMRgnCQXrgYV6gmM6g","Cyndi Lauper (VEVO)","lmy8qzvyforp9c","",""],
  ["UCQJ8dGinafM10rIOx5HZsjw","Rod Stewart (VEVO)","lmy8qzvyforp9c","",""],
  ["UCUeZg9WbtcvcfMzEbxIA5Cw","Tears For Fears (VEVO)","lmy8qzvyforp9c","",""],
  ["UCG6CoWyzGCZDf-DEwynyxtA","Richard Marx (VEVO)","lmy8qzvyforp9c","",""],
  ["UCocAlqGOU7BqzKc87qx6WUg","Savage Garden (VEVO)","lmy8qzvyforp9c","",""],
  ["UCM11Z1jQPm07ImX4lqYmwqA","Norah Jones (VEVO)","lmy8qzvyforp9c","",""],
  ["UC3Kmov5NYlfcDFS5OPcix7g","Bonnie Tyler (VEVO)","lmy8qzvyforp9c","",""],
  ["UCrGhWcQFUqVfUt1tkufxn5g","Olivia Newton John (VEVO)","lmy8qzvyforp9c","",""],
  ["UC38IQsAvIsxxjztdMZQtwHA","Rick Astley (VEVO)","lmy8qzvyforp9c","",""],
  ["UC9B6c09n61wgu5w6bh1v68Q","Sting (VEVO)","lmy8qzvyforp9c","",""],
  ["UC4CnFBpo6Zk8D6bmeXB0MTg","The Police (VEVO)","lmy8qzvyforp9c","",""],
  ["UC-J-KZfRV8c13fOCkhXdLiQ","Dua Lipa","lmy8qzvyforp9c","",""],
  ["UCwppdrjsBPAZg5_cUwQjfMQ","Charlie Puth","lmy8qzvyforp9c","",""],
  ["UC4JeRiQvPQ_nb1BZWjk9QoA","Phil Collins","lmy8qzvyforp9c","",""],
  ["UCtCOFqqGGGunX71nfZgPQOQ","Eric Clapton","lmy8qzvyforp9c","",""],
  ["UCJeH7gl6PbDVV4DTldIOPOA","Evanescence","lmy8qzvyforp9c","",""],
  ["UC8ey1FYCmgHPa9f5KxWb0mw","Jason Mraz","lmy8qzvyforp9c","",""],
  ["UCUg8KhMXhFxJm-YQzOQ7nPw","James Blunt","lmy8qzvyforp9c","",""],
  ["UCTbOjJv4X1fk-LdfHnWAK1Q","Daniel Powter","lmy8qzvyforp9c","",""],
  ["UCxLcPR8_l3j0E1-QWsSxNjA","Roxette Official","lmy8qzvyforp9c","",""],
  ["UCq19-LqvG35A-30oyAiPiqA","Radiohead","lmy8qzvyforp9c","",""],
  ["UCZU9T1ceaOgwfLRq7OKFU4Q","Linkin Park","lmy8qzvyforp9c","",""],
  ["UCaPqIStB2XlmdaX919vpfmQ","Michael Learns To Rock","lmy8qzvyforp9c","",""],
  ["UCmoUgBTHRydApyOeqlDF1oQ","Cher","lmy8qzvyforp9c","",""],
  ["UClx2ih2Nx8enGmsMsA6C3BQ","Christina Aguilera (VEVO)","lmy8qzvyforp9c","",""],
  ["UCpn-HorYphftqrLlSq02xOA","ยุ้งข้าวเรคคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCvUwtF6YtVes9m9rePJIAgg","น้ําแข็ง ทิพวรรณ","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UC0GXhIzM_tg0G5-T8utsXOg","MAHAHING (วง มหาหิงค์)","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCjWXwOGjzuvqiLN_axjM4Rg","หนุ่ม มีซอ","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCyaPJKPtW0RcqnlSNvBY55g","อามชุติมา อามแอ๊ะ","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCsbiGC8wugfR9pjI9WMpe3w","ก้อง ห้วยไร่","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UC1zPHPGdlg3uyZd1neDxTTg","Kuentin Studio l คืนถิ่น สตูดิโอ","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UC8lRv4vbSTUTa9kbmRoLjUw","กานต์ ทศน CHANNEL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCRXz5Zfn6QHn5U3TObQV7FA","TNDRICH OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCdNocXxFlNCRiSqzs5kRVQw","ไพบูลย์ แสงเดือน OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UC5f21Uct-yjw0nEelWmDoMg","ไหมไทย หัวใจศิลป์","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCyH9Q1eW11Qi_0RtEVKq1rg","JINTARA CHANNEL OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCN4SAa0myjw-uFovzmXgFIQ","JINTARA KARAOKE จินตหรา คาราโอเกะ","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCDmgHPTv5BAZtZ0F-Fb7Wfg","BigLoveMusicChannel","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCffA3uduAMx9YArnog42p2A","BLE PATUMRACH","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCsb569exazfimSNAL6WAI8g","แพรวพราว PP Musik Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UC5RHt-h_ZXx8UVZb5n_3wug","ธัญญ่า ชัชชญา","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCptcO4bTPhm1PyiOaxI9POw","เอกศิลป์ รัตนมณี","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCMyyF7CQBP4o5mBL1R4pjdQ","นิล แทมมะริน","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCoMkFgTybLK4UJYA_nLp1ZA","SONG RIDER","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UC-WMNMCqu31M2gVADtkK8BQ","ต้นไม้มิวสิค","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCn8UJh1btzr33ApVARG2ZmQ","NAPO MUSIC","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCx9faMkN6qFQngWUmtB0edQ","Softmoon Music","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCrUbby_DzddWsWe-6UFfHFw","มีนตรา อินทิรา OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCUhh-DDLIcxqwbpmffrx6mw","เบลล์ นิภาดา OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCyyIs2ujfIC1sQYykk2TG8Q","แม่ไม้เพลงไทย Original","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UC_o6Zf1E_2jZuArxvgZcEOg","ซองเดอ Song de'","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UC1qHZAFlt5pge-fY1ecSVQg","S1 Music Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCda0LmFCoJLZxS9TQFL6Wfw","พนมรุ้ง เรคคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCjtEfhAUKL5J5T3H6O2cHPw","ดอกอ้อ ทุ่งทอง OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCIa8j5bG0SXz_bxS004AEVg","เอิ้นขวัญ วรัญญา OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCtlQkxGcARu-bzS0G1xi3rw","บอย ศิริชัย official","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCvIzrhVvKy9Vd1hJ--OpNYw","ก้านตอง ทุ่งเงิน OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCFN9qgV3TgB0NQH8rZ-9LHQ","P-Saderd Official [พี สะเดิด]","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UC-FYnJetB2Lv8SCkNZjRA0g","เศรษฐีหน้าลาว เรคคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCJhJmrJpGn461AnvW8BXrEw","เต๋า ภูศิลป์ OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCDoz2NKLa3rQENFzJovCfyA","ต้นข้าว สุปรียา Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCNV0FOAKFMl7EAsC2DPzqrw","ฮักดีเรคคอร์ด OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCgRKxs9DVQ0ixOfPeSIHjQg","ฮักแพงเร็คคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCkuFBC7AhcoeebFt-JphnNw","DOKJAN STUDIO","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCafxfZnK3X5tHic0-QdSX9w","มายด์มิวสิคเรคคอร์ด OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCb2_bsb1oiJ33yYpbqx4Yng","กระติบข้าวเหนียว เรคคอร์ด Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UC4JeWS-DCT49602ffUvD_dw","ค่ายเพลงเป็นหนึ่ง OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCvrqwUrv2b01ydgnHLXch1A","OHAO RECORD OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCy_w7ocvXE4OWq56b9F1Clw","ม่วนจัง เร็คคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCcw1SajDkxdhklvXe3WabWg","ซีอีโอ เรคคอร์ค Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UC_OtFDOTTfCXZXTdsW8N4Zg","TK MUSIC","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UC5qegOZ4pQowP8MGRW0Jz9A","TapeeMusic Group","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCW8UJPBLL_yHpiu8pgioJiQ","ค่ายเพลง ผู้แกร่งกล้า OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCv7P8CZOv5LhW7x_pOLbC1w","MACHg","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCItj3c1bGgYKyvawiJckVkg","PR RECORD (พี อาร์ เรคคอร์ด)","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCv986UCDPntIVVs-nwMaGjw","เฮ็ดอยู่เฮือนเรคคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCWUFJLTjX_8ZmdmJYvSLl9w","เหนือเนตร เรคคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCO7CdKdpngeKU6bSt_tSwIg","ค่ายเพลง กลางโคกเรคคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCJHxo9JxOl69ZYxsi6j_Q1Q","BANKSORN OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UC7TT26roYZ92Ke5b_wnqoyg","ค่ายโคนายและโจรมิวสิค","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UC0QhTQOAhy6TeNTtubMlWHg","สาวน้อยเพชรบ้านแพง","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCd2hGy9Me2qmVNG-q8Sog_g","มนต์แคน แก่นคูน OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCqqeJz1I-lrsC3sK74rhAag","Wut Pabon channel","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCLo1DHSCKKqNIintHxB0mRw","ลำเพลิน วงศกร OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCpDxgs9OvwMJQaj_voW_xGg","ชาเน่นะนุ่น Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCSS6pPgrcYdzBDdeUb01hZw","เบียร์ พร้อมพงษ์ OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCgWs2X79I4fsVQtIWXwfMgw","วงทัพห้า OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCNnI9RM7DmhSaTTZl3HLv0Q","ไทรถแห่ OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCm4ma23BHmaPlfhVGJBrNoA","ThiLordHae I ไทรถแห่","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCD6n04AHOt-EvB8ArcpYkBw","ตรี ชัยณรงค์ OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCCZ5dYfdiWvwnSjGPc5sYYA","บ่าววี","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCxs3PyXkelJj9tJnTV62ykw","ไมค์ ภิรมย์พร Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCRlKNpp6PGEnAW04KuRfRpg","นุ่นน้อย official","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCaw7xrSxJvsAvn1RWTy31Sw","หญิง ธิติกานต์ Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCtbUx46SGTArbo1d3HQwgcg","หมอลำประถมบันเทิงศิลป์","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCZdxDmWwIgrlyBrMibGMi8g","หมอลำเสียงอิสาน Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCnbHZWhGftakbJpxd5SBhng","เอ๊ะ ภักดี Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCqiAD3WafGStxt0U7pBqLOg","Pookan Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCm8TN-PIq5w7OZE0C3js48A","ไทนาดีเรคคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCbI5DCpu6wAOyyhsMUdfLKQ","ไดมอนด์ ฤทธิไกร Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCUzSGyTwyLVZIXKdYNZAHqw","Makmuan Music","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["UCG9gfnA5UDoLvz-tC9B-HKw","GMM GRAMMY OFFICIAL","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCiO1r1VdCj5S9JT2ZS7nNSw","LIPTAofficial","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCnDwKJdy3pDlEJLEXRJz-bQ","YENTED","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCsY2NnPmimBj2BvWOecMgpw","PROXIE","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCi-busCqoHQMxmxvFEaxRUQ","PATRICKANANDA","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UC6WnwsqQOB0asRfeW5xrx-w","URBOYTJ","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCL4lO5kghNQm64RDTIJyDlQ","Violette Wautier","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UChjaj0VQS3MfQOB3DN2J1aw","HYPE TRAIN","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCSFWkjQRmSJoz9QQ4lkwlDA","Jeff Satur","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCuWZ-DvMyZ_CgSoRvbtlH6g","PP Krit Entertainment","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCWgfo2NsVqxOdXw-GaQYeEA","EbolaTV","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCCM39E2r8gG05F1gl0Iv4wQ","Moderndog Channel","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UC9mrIKAyV8AushabYK8i2ew","4EVE","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCQ9v04cmBdKAUbR4-SH6v2g","YOUNGOHM","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCfbzu55BrXEs2fgY05bbWKw","SCRUBB MUSIC TUBE","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCK3tYCI5KyvsT1bM9R55eTQ","safeplanet","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCX8CoPcorL-apWj2JfKPwfA","STAMP APIWAT","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UC9zQINVNTQ8NPjYsy67NfrA","Slot Machine Rock","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCeR7_fjGJXcXUKa4HIZILww","believe records","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCpYqAXb3nK7nyZpFiKhWgiQ","FHERO Official","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCvYVBIMVJs7vLVhtb8szSbg","MEAN Band Official","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCpkQtSleJvzLTLthe5oYOGw","Better Weather Official","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCfe9-zgFUtAB7chGeEGoP7w","Mirrr","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UC6sCFFLuW4fcxvMsjm8TxAA","Sony Music Thailand - Thai Artists Catalogue","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCV_Y9Omqr0Zlwt3vJhbib9w","MILLI Official","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCpvy4PMVogmhpE8jVjC9m_Q","werecordsgmm","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCI-tM95d7xGp-NWoIu3M_4w","PUN","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCdsc_C7u8d_cu4fkWXatMzA","MusicbugsOfficial","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCjssT9mjZKjXAS3eaFqzY1A","Billkin & PP Krit Official","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCcTr33f01Twvo2I_gtwFyRg","Billkin Entertainment","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCqXqKDMWbVTT4QgBQT-qDpQ","Nadao Music","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCpBoqfFvw6XzhcGC24awCSg","ZEAL CHANNEL","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UClaWcr2EHnESxeANYikBkvQ","KHOTKOOL MUSIC","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCbjaabqxsMW70yOl8DlSEKw","SEASONFIVEBAND","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCkfsd6SOj58jiJ8Rdlqs0vw","TILLY BIRDS","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCTT0BBdyey4OrnlCEr1Zw1g","Sprite Official","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCEQ013I9LRXVJLFaBOc65BQ","ThreeManDownOfficial","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCmLpMXh-IEFVMcsOUTeFVeg","LANDOKMAI","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCjqZeIIXmNj3WS7auJjJFpg","welovekamikaze","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UC-4vsQo3bHMzLuHyVM_iIRA","JOKER FAMILY","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCkL-XJeOpyjPpyHxb1JD-OA","Songtopia","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCj7OnSABsFyagkAfK2CmiBA","werkgang","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCFXCK1BOf_b9fkKsnH3EztQ","bodyslam","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCd71qYdUi_4G6ybrRkmc47A","BOY RECORD CHANNEL","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCVTgUW9I7g6xi14pi1s-ofw","Sekloso Channel","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCA5AGm9ExHommjiDaXXGwCw","Sekloso Video","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCbJyqGhZvXdZ5n_xm73D66A","PingPong Music","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCulre-_EyeBvNx6JkN3mhvw","Bird Thongchai","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCJ2BSIyIU84ZtJ9MiLh0jZA","yesofficial","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UC68FsmZ5DF4GQBPvOpAUWmA","Brown Boys Records","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCxmo74UP2OUMJehxTkV3Gvw","DICE","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCMMutLJ7g2KBkrpbaIzNO6A","FRT Entertainment","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCqlP9qd1YlmgImiDw4vnwig","NAYKILLA","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UC2btbKwioCup4Z8m72Y3JHg","LOSO x LUSTER Entertainment","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCY-1cGXGRUUMfQivW73fKpg","LOSO","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCpwrOeyb7XMsF5XidxmzGEQ","LINETHAI OFFICIAL CHANNEL","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCnV3bcdtPZuWRghs3PCV_tA","PauseBandVEVO","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCZjVDdhpmxHerUcoEaNTrrg","FlureVEVO","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCo3Co8uF4zXnd-9cenypK9A","SoulAfterSixVEVO","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCZhwHVznf_nTH6Cew-PPhIQ","CrescendoVEVO","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCVjTeIvoH6iPH8T3kPp1yNg","BelleNuntitaVEVO","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCpS3tsdYezxUSqYlwj4rEgw","FLY BOY RECORDS","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCN6dRc66ZacRbHLhOyVMAfg","สินเจริญบราเธอร์ส","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCTaqlX2MhlvaStdtEwgtzbw","GMM MUSIC","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCTW9t9U2bzzQm8i9YFOc6Aw","Foolstepband","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCdcpZA2yx4VSiZHGDtXBCoA","NervzMuziq","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCtXI4VaeeeKudSzR4BQv-hQ","Sangravee Entertainment (OfficialChannel)","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCyioLBhn0V-BMumZsayZgIw","DREAMHIGH official","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCk3JGtQusfPLpJSo9gB6EAw","RS MV KARAOKE","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCeUzLl5HnwflHVXLZq15kaQ","วิน โอเกะ [Win Oke]","lmy8qzoewah78o","lmy8r1s7zllhey","lmy8qzoewah78o"],
  ["UCGvS3YyMCBiLuKfeSoBQj1A","Pu Pongsit Official","lmy9tq81zmestd","lmy9tqirpi7ukz","lmy9tq81zmestd"],
  ["UCuHg2gNvwr4tlB7mFm3cXaw","Maleehuana Official","lmy9tq81zmestd","lmy9tqirpi7ukz","lmy9tq81zmestd"],
  ["UC6XEemf7XL0vZDy715Iz3Vw","TAITOSMITH OFFICIAL","lmy9tq81zmestd","lmy9tqirpi7ukz","lmy9tq81zmestd"],
  ["UCAq7VW1prHy2vTwRFGgXs5Q","Hammer Band Thailand Official","lmy9tq81zmestd","lmy9tqirpi7ukz","lmy9tq81zmestd"],
  ["UC_Z1FC2P4WN2QGDDIXoxMng","ลูกกรุงอภิมหาอมตะนิรันดร์กาล","main","lmy8r14jb4jzjg","main"],
  ["UCVJx0y0ziWYU38FyAr25k5Q","MIDI KARAOKE มิดี้ คาราโอเกะ","","=คาราโอเกะมิดี้",""],
  ["UC7r-1DPtMQ7L4-4AgWThwgg","MIDI KARAOKE","","=คาราโอเกะมิดี้",""],
  ["UCoCWf9_3A9JlgUA1AcRiQqQ","KIA Midi & 【คาราโอเกะ】","","=คาราโอเกะมิดี้",""],
  ["UC4hrrKQ_1V9vMNwHCHm00-w","MIDI Thai KARAOKE","","=คาราโอเกะมิดี้",""],
  ["UCrnp5EaZ-u3S68w-oz6Ss8w","คาราโอเกะ มิดี้_Soundfont_Supoj Amchaiyaphum","","=คาราโอเกะมิดี้",""],
  ["UCCbv_lI604W_-d0BGFuHiqg","Midi Cover","","=คาราโอเกะมิดี้",""],
  ["UC7mfolt05dIV3FKoBmMaikg","Tai Music Midi Karaoke","","=คาราโอเกะมิดี้",""],
  ["UCycoipshvGBoGZs3Xl1MdjQ","เอกตรังรถแห่ มิดี้คาราโอเกะ","","=คาราโอเกะมิดี้",""],
  ["UCzw-C7fNfs018R1FzIKnlaA","BIGBANG","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UC_pwIXKXNm5KGhdEVzmY60A","STONE MUSIC","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UC3SyT4_WLHzN7JmHQwKQZww","이지금 [IU Official]","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCRE-097LGtx_Zo7LrHvkycA","JISOO","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UC4mMqn0EPMoOwWqU8--2how","Ambition Musik","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCrDkAvwZum-UTjHmzDI2iIw","officialpsy","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCMki_UkHb4qSc0qyEcOHHJw","NewJeans","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCuhAUMLzJxlP1W7mEk0_6lA","MAMAMOO","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UC2e4Ukj5Pfr7cb3KpJAFBdQ","ATEEZ","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCg8ZzloDPTrOiGztK0C9txQ","THEBLACKLABEL","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCQdq-lqPEq_yZ_wP_kuVB9Q","KQ ENTERTAINMENT","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UC3lz95UPhKJW1aS3_za6SuQ","United CUBE (CUBE Entertainment Official YouTube Channel)","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCd-OrgPLrnQiQBcq19j5oEQ","GENIE MUSIC","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCZECMCJJJE47ei170XCXgdA","FNCEnt","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCyLHKUjX_fy8akafmRMr-PA","MUSIC&NEW 뮤직앤뉴","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCpmctTnUfbeoycGhieZQAmw","DanalEntertainment","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCwW6D9G9hegNPKYrQ0zivvQ","안테나 Antenna","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UC4Rt2GpPPCr6IEhm1Jt967A","RainbowbridgeWorld (RBW Inc.)","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCqwUnggBBct-AY2lAdI88jQ","BABYMONSTER","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCKOY4n0sv1pAPs5E4LxtSXQ","ALLDAY PROJECT","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCC4wzWbk_zdQNZstCwcfFLA","ALPHA DRIVE ONE","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCor8nQnEdMs4eBcU-uVBQ8g","PURPLE KISS","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UC4UnP3v-iaFaLdtKwp84Pmw","이찬원","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCOLHNWPAjSmhE4jWoWSp4kA","KY Karaoke","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UC2MwzbekHetez7-kKrVfcLg","MR 노래방 l MR karaoke","lmy8r0azkna3p1","lmy8r2a7z0x7wn",""],
  ["UCq4OYN0rGrBK-cJSR-6Vorw","張學友 Jacky Cheung","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCWASjJ7q476ZgxT9oWBSclg","Hebe Tien's Official Channel田馥甄官方專屬頻道","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCVt-XiA7Cu-d-Gs5Xtr_yig","腾讯音乐发行","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCnafe6M9Itwt08RFI51L6mw","Eason Chan","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UC8XxOBkde9S2A0IEbPk_4PQ","華特音樂","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCJlDVAzITU9SIGnkE6a5INQ","東亞唱片 East Asia Music Official Channel","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCFUhDDZ0O_Ee615gI4dA_oQ","Warner Music China华纳音乐中国","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCURRzgKx4DkVozbOjFflMpg","A-Lin官方專屬頻道","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCj0Dl_XdIoAKzyfbPEu9WMw","告五人Accusefive","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCiotgREgT1xXXa7Q-MLMnbw","Dear Jane","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCFtUq0ml-coWmD70Pt_urRA","台灣索尼音樂 Sony Music Taiwan","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCEuQ-0x3uMk1KghGiO1kTHg","MIRROR","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCNPKstTCsULpoFdBea4SLtw","TVB Music Group","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCH1AHDav6J-2XYkl243Uj3Q","愛貝克思 avex taiwan","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCWuxankMMiLybinHy9JgP8w","豐華唱片ForwardMusic","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCOkYP-AE5izd0N7af72uC1Q","warnermusichk","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCsMWXIFViw8KxCl1i7X8deA","杰威爾歌詞MV頻道JVR Lyric MV","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UC3_xz4QncNGOgHZcLt5xfyg","杰威爾音樂 JVR Music Official","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCciv4gN3Jm1M8bUsaBs-a_w","ZhouShen Official","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UC-0unh5x9WSd6aj0OGxrgaA","寰亞音樂 Media Asia Music Official Channel","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCzlIY_B9uPngUnRMtVVaGsg","種子音樂有限公司","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UC8CEtxKYs-TjTTxl1--7Xmw","亞神音樂娛樂","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UC-PRolBmeL6ZrlR2mjwJjsQ","Sony Music Entertainment Hong Kong","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCTXDzc_XXOUCui7o1FlyrZQ","Sony Music China索尼音樂中國","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCJS0K01yC8BmQtSuRdqqo3w","Jackson Wang","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCXDQojAB3faJeGnSUXZBGXQ","洪嘉豪 Hung Kaho","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UChfG42mAZXV1Rejj64MZszw","Kiri T","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UC8C3GSHSFQltb9RjbCGgmPA","小宇 宋念宇 Xiao Yu","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCyFcly39rr3zqW1ok5SVs3A","Faye詹雯婷","lmy8r02lr1fi23","lmy8r21unxxe7a",""],
  ["UCpDJl2EmP7Oh90Vylx0dZtA","Spinnin' Records","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UC4rasfm9J-X4jNl9SvXp8xA","Ultra Records","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UC5H_KXkPbEsGs0tFt8R35mA","Martin Garrix","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UC1l7wYrva1qCH-wgqcHaaRg","David Guetta","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCo80hok0dbQapOH6dJl9Hqw","Ella Langley","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCe4LM_eKc9ywRmVuBm5pjQg","Atlantic Records","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UClVrJwcIy7saPcGc1nct80A","Fueled By Ramen","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCGZXYc32ri4D0gSLPf2pZXQ","Armada Music TV","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCHqQruhGENdmWy_oeH1f8QA","Michael Bublé","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCDj64sior23IP_7xLe8R7sg","Warner Records","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCv5emLGrYcQAmbpeFVlzjdg","Warner Records Vault","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCoxg3Kml41wE3IPq-PC-LQw","Nuclear Blast Records","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCRRxSTgPUY0q_YToaczc2BQ","Roadrunner Records","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCU4qlPNKbtQxH3KEiy4_aIA","Universal Music Group","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCGkQCAeRjyP9BpNwVFMaJaw","WaterTower Music","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCsgEkEWaXKQwrhlLHFbcQFw","Sub Pop","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCTTBHIoKPIWLAxxTNTiQ9vA","XL Recordings","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCz1Qgep1tgFYOO8BK6xGwnA","Island Records UK","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCTcYYvIQoD4ykYZ3TC5hOJw","Warner Records Nashville","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UC2YnEq5Fc5_zEO6bo0oNzCQ","melanie martinez","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCWHlzo1HmN2McgpEuAORDzw","華納音樂西洋日韓頻道","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCrubey1wynXddSM6xLQYLGQ","Universal Music Japan International","lmy8qzvyforp9c","=คาราโอเกะสากล",""],
  ["UCnpJeP2rgtaF0wBF6b5iRNA","STUDIO HITS KARAOKE","","=คาราโอเกะสากล",""],
  ["UCn_hvSgVE71lKm6lZFqyXAA","Karaoke Party","","=คาราโอเกะสากล",""],
  ["UCtgarAh5Xgtd49bWo-GXlQw","徳間ジャパン 演歌・歌謡曲チャンネル","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCz0zOpZI4ITc6vZr8ycj02g","福田こうへい公式チャンネル","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCdPCarwi28K5Z7s5l2nMiLw","Uru Official YouTube Channel","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCUCeZaZeJbEYAAzvMgrKOPQ","Kenshi Yonezu 米津玄師","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCvpredjG93ifbCP1Y77JyFA","YOASOBI","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCl2aT0nRejTCQO_LHZAftBw","UNIVERSAL MUSIC JAPAN","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UC1oPBUWifc0QOOY8DEKhLuQ","avex","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCCy_q-N7F2FOIZ6ZggHIAKg","Sony Music (Japan)","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UC7MvTslTWkE1HKNYkXiGv1Q","優里ちゃんねる【公式】","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCHqQCpqvSOcHQr6Oqa4_5wg","M!LK","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UC4YT50DP7hbMsor8FmyEPMw","Victor Entertainment","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UC7RMi15o0aQacJhxOc6LLmw","日本コロムビア 公式YouTubeチャンネル","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCk0IUODXaAFr5gEFlZDbzmw","ponycanyon","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UC4C37AMho6DRUIYnoc4fiSA","TOYSFACTORYJP","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCeOMz8AiNhsDhEovu5_3ujQ","NBCUniversal Anime/Music","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCKlXiCjg_VI0eZ9kKBeNJgw","avex pictures","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCb-ekPowbBlQhyt7ZXPiu5Q","ぽにきゃん-Anime PONY CANYON","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UChvdpkJqIaVo7kbKPtmKXhA","NAGASWARA Official Video Indonesian Music Channel","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UC0hu5W5Ne6JrDDwH77nc_jg","Global Musik Era Digital","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCebb7o98FEA73WjNsCja5Xg","Trinity Optima Production","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCpJRmMTfdv0iPbnjo6qBw_g","Aquarius Musikindo","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCcRqd7L7M01gxFbYmhPTsLQ","Wali Band Official","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCBd5pENmJrvi6PQq-2ndBhw","SuriaRecords (SRC)","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCOiGQ3s-cxbUI9e5cdFCxpw","Suria KaraokeBox","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UC18d5YGAGFUAHorkuF3lb8g","Tee oudalay Official","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCBkqUZzMXzwb2NKjLpK7Kfw","Indee Laos","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UC7-fJtHPjmsESq31iUm8wVg","NakharMedia ນາຄາ ມີເດຍ Lao Official","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCwXVaHy8W-9m55m6nuMSlOg","K9P OFFICIAL","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCM6jMLHQWcQ2WoUC0I0mtgw","Sophana CHANNEL","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCTniXGScf0S3EfsFG9HRiig","Youd Salavan","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCP5tqKGv8OhB91A4JgAFO6Q","Zamio P","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UC-DZfANUGIPq2VAuV28GVHQ","BAY6IX Lqstking","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCy-bFlbdxHue-l01Z82VP3Q","Võ Hoàng Entertainment","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCLFOZcEUPlwdc02FHkOpqkA","MIN OFFICIAL","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCUgXK2UjZ8G_EM438aYkGrw","POPS MUSIC","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCePWSQHSdXqzQlzyJfwY1Jg","Vũ Official","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UC9fACMkCC80Lz8aZV--rNwA","Tarsier Records","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCIWZ1_W5BqsvW9fm1cYFPpQ","ABS-CBN Star Music","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCquGURlbgEnXZ-DfsMh-9aA","Star Music Karaoke","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCS09CkK8fjPJ_nHD6fcGMSw","Viva Records","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UC_916zXkHew_kwh_pZv8B4w","Universal Records Philippines","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCCy3lijIc5OdCtNlDuKvzEg","polyeastrecords","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UC3w01_j7cKdhxcIx2mcHLPA","UMG Philippines","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCtQG73J8ybhKWFs20MlxcxA","YOUNG GOD RECORDS (Philippines)","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UC3iaW8VsFajj_YO2r0sP1ww","GREENHOUSE RECORDS (Philippines)","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCHwYHdX37UUt6d9e1wAp9Bw","Rasmey Hang Meas","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCB41FmHzpK0KkmWMXNx7Qag","Sokun Nisa","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCq-Fj5jknLsUf-MWSy4_brA","T-Series","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCFFbwnve3yF62-tVXkTyHqg","Zee Music Company","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UC56gTxNs4f9xZ7Pa2i5xNzg","Sony Music India","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UC3MLnJtqc_phABBriLRhtgQ","SonyMusicIndiaVEVO","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCn4rEMqKtwBQ6-oEwbd4PcA","Sony Music South","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCye6Oz0mg46S362LwARGVcA","Universal Music India","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["UCx87lUM-wLkwhtW2PyG3a_Q","AR-T","lmy8r0hdjmzsyq","lmy8r2gyfashbo",""],
  ["@LUSSOFFICIAL","LUSS OFFICIAL","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@porzax","PORZAX","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@TakkatanOFFICIAL","Takkatan Chollada (ตั๊กแตน ชลดา) OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@takkatanKARAOKE","Takkatan Chollada KARAOKE (ตั๊กแตน ชลดา คาราโอเกะ)","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@purpeech","PURPEECH Official","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@kikidoyoumind","KIKI","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@AnatomyRabbit2","Anatomy Rabbit","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@officialh3f224","Official H 3 F","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@WHOOPMusic","WHOOP Music","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@SODFBKK","SODFBKK","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@desktoperrorofficial3796","Desktop Error Official","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@ZOMMARIEMUSIC","ZOMMARIE MUSIC","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@MULTIEXPOSURE","MULTIEXPOSURE","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@StudioWabiSabi","Studio Wabi Sabi","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@lullabysoon9436","Lullaby / SO: :ON","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@YEWband","YEW","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@2Popetorn","Two Popetorn","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@SINGTONUMCHOK","Singto Numchok Official","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@yokeeplayboy","Yokee Playboy Official","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@chrisjonlive","Chris Jon","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@PONCHET","PONCHET","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@timethaiofficial","TIMETHAI","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@prubandvevo322","PruBandVEVO","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@HugosYoutubeChannel","Hugo's Youtube Channel","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@hualampongriddim","Hualampong Riddim","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@GAVIN.D","GAVIN:D","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@marrteam.official","marr team official","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@crispysoundofficial","CRISPY SOUND OFFICIAL","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@bombattrack","BOMB AT TRACK","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@GreasyCafeOfficial","Greasy Cafe Official","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@SolitudeIsBliss","Solitude Is Bliss","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@thisisnumcha","Numcha","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@Alarm9Group","Alarm9","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@TorBrightChannel","TorBright Channel","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@MaxJenmana","Max Jenmana","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@iammusiclabel","i am","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@UNCLEBENmusic","Uncle Ben","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@Stoondiomusic","Stoondio Official","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@EarthPatraveeMusic","EarthPatravee","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@MovingandCut","Moving and Cut","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@wimfeelsgood","WIM","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@playgroundofficialthailand","Playground Band プレイグランド","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@MoveRecords","Move Records","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@TheETCBAND","TheETCband","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@Illslickthelegandary","Illslick thelegandary","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@WarmlightTeam","Warmlight","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@1MILL","1 MILL","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@SOLSKIPPER","SOLSKIPPER","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@XDSOUND","FIIXD","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@SARANBABYBIGBOY","SARAN","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@Realdiamondmqt","DIAMOND MQT","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@1stdieout","1ST","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@34RISK","34RISK","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@34ppofficial","34PP Official","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@BABYBIGBENG","BABYBIGBENG","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@DMRDREAMER","DREAMER","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@Dahigh","Dahigh","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@JoeyboyChannel","JoeyBoy","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@MaiyarapOfficial","MAIYARAP","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@OFFICIAL1000CHASER","1000 CHASER","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@OGANIC","OG-ANIC","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@POK.Mindset","POK","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@PROMBUAK","PROMBUAK","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@RIVERRHYMEchannel","RIVER RHYME channel","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@TwopeeOfficial","Twopee Southside","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@gaosoon90","GaoSoon","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@gunnernetwork","GUNNER NETWORK","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@lilgong989","LIL GONG The Genies kid","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@mqtsquad","MQT SQUAD","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@suriyamqt","SURIYA MQT","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@xxohm","XXOHM","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@Cyanideofficial","Cyanide official","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@DABOYWAY","DABOYWAY","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@DGerrardOfficial","DGerrard Official","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@LAZENXD","LAZEN XD","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@Lovefromjene","JENÉ","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@NICECNX","NICECNX","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@RAPISNOW","RAP IS NOW","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@Rising_Entertainment","Rising Entertainment","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@TangBadVoice","TangBadVoice","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@VARINZofficial","VARINZ","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@VKL-VONGKUMLAO","VKL","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@itsyagalchaniee","GALCHANIE","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@ozeeoosrighthere","Ozeeoos Right here","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@wanmai","WanMai","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@MaxMillor","MaxMillor","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@QRRAofficial","QRRA","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@SPDNOO1","SpriteDer SPD","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@Txrbo","Txrbo","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@atlasTH","ATLAS","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@gnest_official","gnest_official","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@sleepflowz","Sleep Flowz","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@0316Entertainment","0316 Entertainment","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@4NOLOGUE","4NOLOGUE","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@OfficiallyVyra","VYRA","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@bXdbornneverdie","bXd","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@laz1official941","LAZ1OFFICIAL","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@official_DVI","DVI","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@InsightEntertainment","Insight Entertainment","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@ZENTYARB","ZENTYARB","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@sarahsalola","sarah salola","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@valentinaploymusic","Valentina Ploy","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@bigbearefs","BIGBEAR EFS","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@CHANGE2561","CHANGE2561","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@TorSaksitVEVO","TorSaksitVEVO","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@Thetikmusicchannel","ปรีชา ปัดภัย Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@KwangJirapan","กวาง จิรพรรณ","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@Mosrassamee","มอส รัศมี เถิกน้อย","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@tsirsoundofficial","TSir Sound Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@Prathom_Entertainment","ประถม เอนเตอร์เทนเมนท์","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@Mohlumbew11","บิว จิตรฉรีญา Singer","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@namesuraphong1998","เนม สุรพงศ์","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@SanongOfficial","เรือนไม้ สตูดิโอ Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@San_sansin","ศาล สานศิลป์ OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@janongpanee","อีจ๊ะ Channel","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@KTKratae","KT KRATAE","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@bitoeyfamily1638","Bitoey Family","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@musicdeedee","MUSIC DEE DEE Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@EkapolMontrakarn","เอกพล มนต์ตระการ","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@JUKEBOX_INDY","Jukebox l Linethai Indy","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@BKPMusicofficial","BKP Music","lmy9tq81zmestd","lmy9tqirpi7ukz",""],
  ["@KT_MusicOnLine","กรุงไทย มิวสิคออนไลน์","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@Music-Toachok","บ้าน ต่อโชค Music","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@CHANNEL-df9fy","ฟิวส์ กิติกร ไทยไทยสไตล์พระเอก🇹🇭","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@0897547403","อ้นแคนเขียว Entertainment","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@official7888","ใบปอ รัตติยา OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@TheNungningdiiz","Ning Patthama","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@DiD_Kitty168","ดิด คิตตี้ official","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@PMC666","ปู่จ๋าน ลองไมค์","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@arpachannel9151","Arpa Channel","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@nescafeofficial","เนสกาแฟ ศรีนคร Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@EurnarRecord","เออน่าเรคคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@ChanNel-ol8li","เต๊ะ ตระกูลตอ ChanNel","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@DuangtakongthongOFFICIAL","Duangta Kongthong [ดวงตา คงทอง]OFFIC CIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@SiamMusicCafeEntertainment","SiamMusicCafe สยามมิวสิคคาเฟ่","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@สิงโตคํารามเรคคอร์ด","สิงโตคําราม เรคคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@neknaruepolofficial","เน็ค นฤพล OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@kratai_phannipha","กระต่าย พรรณนิภาOFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@PleKanyanat","กัญญาณัฐ Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@MakAppleProduction","MakAppleProduction : หมากแอปเปิ้ลโปรดักชั่น","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@KhaosanLand","Khaosan Land","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@Aof_surapol","อ๊อฟ สุรพล OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@NewGenEntertainmentChannel","NewGen Entertainment ( หมอลำไอดอล )","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@official4632","หลวงไก่ official","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@Yingyong24v2","Yingyong 24","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@CHANNEL-qh4ep","รุ่ง สุริยา CHANNEL","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@boysirichai111","หมอลําใจเกินร้อย111 คลับ","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@prsoundsurin","ไพโรจน์ซาวด์","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@SSK_MUSIC","SSKMUSIC","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@Purediamondmusic","Pure Diamond Music","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@TCStudioOFFICIAL","TC Studio","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@siangsiamofficial","Siangsiam Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["@noppornpromotion","Nopporn Promotion","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@BanSing2023","บ้านสิงห์","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@phaiphongsathon_official","ไผ่ พงศธร OFFICIAL","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@hongkhumesan","ฮ่องคำอีสาน สตูดิโอ Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@โอชินทับถนน","โอชิน ทับถนน","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@แม็กลานนา","แม็ก ลานนา","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@Music-mh5nd","แหล่ศักดิ์ Channel","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@ห่มสามสาเร็คคอร์ด","ห่มสามสาเร็คคอร์ด","lmy8qz9ygm2d1j","lmy8r1cvrhead9","lmy8qz9ygm2d1j"],
  ["@pele2550","อ้ายเปเล่","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@CHANNEL-ei5jh","คำผุนร่วมมิตร CHANNEL","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@ampornvanphet","อัมพร แหวนเพชร มิวสิค","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@2518jim","Ratchasima record","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@พงษ์เทพกระโดนชํานาญ2496","พงษ์เทพ กระโดนชํานาญ2496","lmy9tq81zmestd","lmy9tqirpi7ukz",""],
  ["@suathanapon","เสือ ธนพล Official","lmy9tq81zmestd","lmy9tqirpi7ukz",""],
  ["@Nidlinesue","นิด ลายสือ","lmy9tq81zmestd","lmy9tqirpi7ukz",""],
  ["@NakratkhuBRANDING","นาคราชคู่ เอนเตอร์เทนเมนท์","lmy9tq81zmestd","lmy9tqirpi7ukz",""],
  ["@katikalacompanyofficial7688","KatikalaCompany official","lmy9tq81zmestd","lmy9tqirpi7ukz","lmy9tq81zmestd"],
  ["@ZUZUOfficial_11","ZUZU Official","lmy9tq81zmestd","lmy9tqirpi7ukz","lmy9tq81zmestd"],
  ["@nazuchannel4865","NAZU Channel","lmy9tq81zmestd","lmy9tqirpi7ukz","lmy9tq81zmestd"],
  ["@zuchannel3314","ZU CHANNEL","lmy9tq81zmestd","lmy9tqirpi7ukz",""],
  ["@greenlifemusic","Greenlife Channel","lmy9tq81zmestd","lmy9tqirpi7ukz",""],
  ["@SMO-Silp","สโม - SMO","lmy9tq81zmestd","lmy9tqirpi7ukz",""],
  ["@batmanmusicofficial","แบทแมน มิวสิค For Life","lmy9tq81zmestd","lmy9tqirpi7ukz",""],
  ["@Jbmusic_456","JB Music","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@s.n.artofficial2133","S.N. Art Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@job2doofficiallive558","Job2do [Official Live & MV]","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@kangkeng","KANGKENG CHANNEL ONE","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@naydeestudio2649","NAYDEE CHANNEL","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@soontaree","สุนทรี เวชานนท์ Soontaree Vechanont","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@nongblp","ปฏิญญา ตั้งตระกูล","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@snpromotionofficial8158","SN Promotion Official","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@S1MusicOriginal","S1 Music Original","lmy8qz9ygm2d1j","lmy8r1cvrhead9",""],
  ["@WongChatree","วงชาตรี บุษบา-นราธิป กาญจนวัฒน์ Official","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@MAIMUANG_OFFICIAL","ไม้เมือง OFFICIAL","lmy8qzoewah78o","lmy8r1s7zllhey",""],
  ["@SFLKARAOKE","เพื่อชีวิต KARAOKE","","lmy9tqirpi7ukz",""],
  ["@popnicestudiopns8221","POPNICE STUDIO PNS","","lmy8r1s7zllhey",""],
  ["@ILoveKaraoke2699","ILovekaraok","","lmy8r1cvrhead9",""],
  ["@บ้านดนตรี148มิวสิค","บ้านดนตรี 148 มิวสิค","","lmy8r1s7zllhey",""],
  ["@music_kara4u","Music&Journey:ST","","lmy8r1s7zllhey",""],
  ["@jamaicanaka2096","ZORLEK KARAOKE","","lmy8r14jb4jzjg",""],
  ["@SOUND_TAI-NAA","ซาวด์ไทนาคาราโอเกะ","","lmy8r1cvrhead9",""],
  ["@Bansingkaraoke","บ้านสิงห์ คาราโอเกะ","","lmy8r1cvrhead9",""],
  ["@บันเทิงริมโขง","บันเทิง ริมโขง Chanal","","lmy8r1cvrhead9",""],
  ["@karaoke.gallery","Karaoke Gallery","","lmy8r1s7zllhey",""],
  ["@OkeOnline","Oke Online","","lmy8r1s7zllhey",""],
  ["@tonxpiano","Tonx Piano","","lmy8r1s7zllhey",""],
  ["@iamspiano","I AM S PIANO","","lmy8r1s7zllhey",""],
  ["@idumstudio6618","iDum Studio","","lmy8r1s7zllhey",""],
  ["@sonarkaraoke8749","SonarKaraoke","","lmy8r1cvrhead9",""],
  ["@plangpinkaraoke.1","PLANGPIN KARAOKE ร้องคาราโอเกะ","","lmy8r1cvrhead9",""],
  ["@พิชิตมันสิครับ2","พิชิต มันสิครับ2","","=คาราโอเกะมิดี้",""],
  ["@boyzd","Boyzd","","lmy8r1s7zllhey",""],
  ["@djleekaraoke","ดีเจหลีคาราโอเกะ","","lmy8r1s7zllhey",""],
  ["@musicchannel905","คาราโอเกะเพลงเก่า","","lmy8r1s7zllhey",""],
  ["@user-ly7ez3xn5p","Songpop smutpong","","","lmy8qz9ygm2d1j"],
  ["@ลูกทุ่งอมตะ-จ9ฝ","ลูกทุ่งอมตะ","","","lmy8qz9ygm2d1j"],
  ["@nonsan2020","Nonsan Music Thailand","","","lmy8qz9ygm2d1j"],
  ["@LukthungSingingDotCom","ร้องเพลงฟังเพลง ดอทคอม","","lmy8r1cvrhead9",""],
  ["@maesaistudio","Ms Music Cover","","=คาราโอเกะมิดี้",""],
  // ช่องเพลงพิณ: เก็บทุกคลิปที่เป็นพิณ ไม่ว่าจะเขียนว่า MV หรือไม่ (ช่องที่ 6 = ชุดที่เก็บ) · ใช้ชื่อ @ แทนรหัสช่องได้
  ["@ทองเบสทับถนน","ทองเบส ทับถนน","","","","=เพลงพิณ"],
  ["@Tongbenz_Thabtanon","ทองเบนซ์ ทับถนน","","","","=เพลงพิณ"],
  ["@อาจารย์คําเม้าพิณพระอินทร์","อาจารย์ฅำเม้า พิณพระอินทร์","","","","=เพลงพิณ"],
  ["@เพชรแท้พิณพระอินทร์","เพชรแท้ พิณพระอินทร์","","","","=เพลงพิณ"],
  ["@lah_bow","หล่าโบว์ มือพิณ","","","","=เพลงพิณ"],
  ["@bansin1984","บ้านศิลป์และพิณ อุบลราชธานี","","","","=เพลงพิณ"],
  ["@WUTSTUDIOMusic","WUT STUDIO Music","","","","=เพลงพิณ"],
  ["@ແຫຼ້ລາຍມິວສິກ","ແຫຼ້ລາຍມິວສິກ","","","","=เพลงพิณ"],
  ["@MRECODMUSIC","M MUSIC GROUP","","","","=เพลงพิณ"],
  ["@IsanLamPloenChannel","Isan Lam Ploen Channel","","","","=เพลงพิณ"],
  ["@เสียงพิณ-ฮ5ห","เสียงพิณนำโชค","","","","=เพลงพิณ"],
  ["@toompin","ตุ้ม พิณซิ่งสะเดิดToompinzing","","","","=เพลงพิณ"],
  ["@DEAW101","เดี่ยว บ่าวเมืองเกิน100","","","","=เพลงพิณ"],
  ["@หม่องม่วนเร็คคอร์ด","หม่องม่วน เร็คคอร์ด","","","","=เพลงพิณ"],
  ["@pinE-sanbanhouse","พิณอีสานบ้านเฮา Channel","","","","=เพลงพิณ"],
  ["@TANSStudio64","หมอแคนอุ้ม Channel","","","","=เพลงพิณ"],
  ["@Cannoi_Pin","แคนน้อย โปรดักชั่น","","","","=เพลงพิณ"]
], SRC_KIND = { mv:'MV', kar:'คาราโอเกะ', aud:'เสียงต้นฉบับ', pin:'เพลงพิณ' }, SRC_PAGES = 4;
var srcMine = lsGet('yp5_src', {}), upd = null, updSeq = 0;
function srcAll() {      // เฉพาะชนิดที่ชุดปลายทางยังอยู่
  var m = {}, own = cenAll().filter(function(l){ return !l.drop; }), ids = new Set(own.map(function(l){ return l.id; }));
  function at(v){ return v && v[0] === '=' ? (own.find(function(l){ return l.name.trim() === v.slice(1); }) || { id:v }).id : v; }
  SRC.forEach(function(s){ m[s[0]] = { id:s[0], t:s[1], mv:s[2], kar:at(s[3]), aud:s[4], pin:at(s[5]), said:true }; });
  Object.keys(srcMine).forEach(function(id){ if (/^UC[\w-]{22}$/.test(id) || m[id]) m[id] = Object.assign({ id:id }, m[id], srcMine[id]); });
  return Object.keys(m).map(function(id) {
    var s = Object.assign({}, m[id]); s.k = Object.keys(SRC_KIND).filter(function(k){ return s[k] && (ids.has(s[k]) || s[k][0] === '='); }); return s;
  }).filter(function(s){ return s.k.length; }).sort(function(a, b){ return thCmp(a.t, b.t); });
}
function srcNames() { var m = {}; cenAll().forEach(function(l){ m[l.id] = l.name; }); SRC.forEach(function(s){ [s[3], s[5]].forEach(function(v){ if (v && v[0] === '=' && !m[v]) m[v] = v.slice(1) + ' (ชุดใหม่)'; }); }); return m; }
function srcSet(id, o) { srcMine[id] = Object.assign({}, srcMine[id], o); lsSet('yp5_src', srcMine); }
// เพิ่มทั้งช่องด้วยปุ่มกรอง → จำไว้ว่าชนิดนี้ของช่องนี้เก็บที่ไหน · เลือกมาแค่บางเพลง → ไม่จำ
function srcKeep(to) {
  var L = impD && impD.d.list || '', k = imp && imp.kind; if (!k || !impCh || !/^UU[\w-]{22}$/.test(L)) return;
  var all = imp.vids.filter(function(x){ return x[k]; }), n = all.filter(function(x){ return x.on.indexOf(true) >= 0; }).length;
  if (n < all.length * .7) return;
  var o = { t:String(imp.title || impCh.title || ''), off:false }; o[k] = to; srcSet('UC' + L.slice(2), o);
}
// ใช้เฉพาะช่องเพลงพิณ: ชื่อมีคำว่าพิณ (ไทย ลาว อังกฤษ) หรือเป็นชื่อลาย/เซิ้งที่ไม่ใช่เครื่องดนตรีอื่น · ไม่เอาคลิปสอน รีวิว ตัวอย่าง · ยาวได้ถึง 2 ชั่วโมง
var PIN_YES = /พิณ|ພິນ|ພີນ|\bphin\b/i, PIN_TUNE = /(^|[^ก-๙])(ลาย|เซิ้ง)|ทองใส\s*ทับถนน/, PIN_ELSE = /แคน|โปงลาง|โหวด|ซออีสาน|อิเล็?[กค]โทน|คีย์บอร์ด/, PIN_NO = /สอน|เรียนพิณ|ฝึกพิณ|รีวิว|review|teaser|ทีเซอร์|ตัวอย่างเพลง|เบื้องหลัง|#?shorts\b|ขายพิณ|ตั้งสาย|วิธี|ทำพิณ/i;
function isPin(v) { var t = v.title; return (PIN_YES.test(t) || PIN_TUNE.test(t) && !PIN_ELSE.test(t)) && !PIN_NO.test(t) && v.sec >= 60 && v.sec <= 7200; }
// คลิปเรียงจากใหม่ไปเก่า · อ่านจนถึงจุดที่ส่วนใหญ่มีอยู่แล้ว เพลงเก่าที่เคยเลือกไม่เอาจะได้ไม่กลับมาอีก
function updPick(s, vids, have) {
  var say = karSay(vids), a = [], i;
  vids.forEach(function(v) {
    if (!v.embed || !/^[A-Za-z0-9_-]{11}$/.test(v.id)) return;
    var x = { v:v, cut:false }, k = s.pin ? (isPin(v) ? 'pin' : '') : isMv(x) ? 'mv' : isKarClip(x, say) && !(s.said && !KAR_T.test(v.title)) ? 'kar' : isAud(x) ? 'aud' : '';
    if (k && s.k.indexOf(k) >= 0) a.push({ v:v, k:k, had:have.has(v.id) });
  });
  for (i = 0; i < a.length; i++) { var w = a.slice(i, i + 5); if (a[i].had && w.filter(function(x){ return x.had; }).length * 2 > w.length) break; }
  return { met:i < a.length, items:a.slice(0, i).filter(function(x){ return !x.had; }) };
}
async function updRead(s, have, live) {
  // ครั้งแรกขอแค่ 100 คลิปล่าสุด (few) ส่วนใหญ่พอแล้ว ประหยัดโควตา · top = คลิปล่าสุดตอนที่ตรวจแล้วไม่มีอะไรใหม่ → อ่านถึงตรงนั้นพอ
  var q = 'ch=' + encodeURIComponent(s.id) + '&few=1', vids = [], list = '', tries = 0, busy = 0, n = -1, kinds = '|' + s.k.join(), p, r;
  function end(a) { if (!a.length && vids[0] && live()) srcSet(s.id, { top:vids[0].id + kinds }); return a; }
  while (n < SRC_PAGES) {
    try { p = await impAsk(q); } catch(e) {
      if (!live() || (e.message === '429' ? ++busy > 8 : ++tries > 2) || e.message === '404') throw e;
      await new Promise(function(ok){ setTimeout(ok, e.message === '429' ? 15000 : 1500); }); continue;
    }
    n++; list = list || p.list; vids = vids.concat(p.items);
    var old = vids.findIndex(function(v){ return v.id + kinds === s.top; }); if (old >= 0) vids = vids.slice(0, old + 1);
    r = updPick(s, vids, have);
    if (r.met || old >= 0 || !p.next || !live()) return end(r.items);
    q = 'list=' + list + '&at=' + encodeURIComponent(p.next);
  }
  return end(r.items);
}
// ── ตรวจต่อจากที่ค้าง ── updDone[รหัสช่อง] = 1 ตรวจแล้วในรอบนี้ · 0 อ่านไม่ได้ (ลองใหม่ทีหลังสุด) · ว่าง = ยังไม่ได้เริ่มรอบ
// ช่องที่พบเพลงใหม่ถือว่าตรวจแล้วเมื่อกดเพิ่มหรือข้าม ปิดหน้าต่างไปเฉยๆ → ตรวจอีกครั้ง เพลงจะได้ไม่หาย
var updDone = lsGet('yp5_upd', {}), updOn = false, updHalt = null, UPD_STOP = 6;
if (!updDone || typeof updDone !== 'object' || Array.isArray(updDone)) updDone = {};
function updMid() { return Object.keys(updDone).some(function(id){ return updDone[id] === 1; }); }
function updLeft() { return srcAll().filter(function(s){ return !s.off && updDone[s.id] !== 1; }).sort(function(a, b){ return (updDone[a.id] === 0) - (updDone[b.id] === 0); }); }
function updMark(ids, v) { ids.forEach(function(id){ updDone[id] = v; }); if (updMid() && !updLeft().length) updDone = {}; lsSet('yp5_upd', updDone); srcCount(); }      // ครบทุกช่อง → จบรอบ
function updAgain() { updDone = {}; lsSet('yp5_upd', updDone); srcShow(); toast('เริ่มรอบใหม่แล้ว ครั้งหน้าจะตรวจครบทุกช่องที่ติดตาม', 'ok'); }
function updLabel(n) { return updMid() ? '▶ ตรวจต่อ (เหลือ ' + updLeft().length.toLocaleString() + ' ช่อง)' : '🔄 หาเพลงใหม่' + n; }
// ── เพลงใหม่เข้าหมวดตามศิลปิน ── ศิลปินที่มีอย่างน้อย 5 เพลง และ 80% ขึ้นไปอยู่หมวดเดียว → หมวดนั้น ไม่เข้าเงื่อนไข → หมวดของช่อง
// แยกฝั่งเพลงกับคาราโอเกะ · ชุดมิดี้ พิณ คั่นรายการ ไม่ใช่แนวเพลง จึงไม่นับและไม่ย้ายออก
var UPD_MIN = 5, UPD_MOST = .8;
function updHome() {      // → function(ชื่อคลิป, ชุดของช่อง) คืน { to, by:ชื่อศิลปิน } หรือ null
  var name = new Map(artList().map(function(e){ return [e.k, e.name]; })), side = {}, by = [new Map(), new Map()];
  cenAll().forEach(function(l) {
    if (l.drop || l.id === NOT_ID || /มิดี้|midi|พิณ|คั่น/i.test(l.name)) return;
    var s = side[l.id] = /คาราโอเกะ/.test(l.name) ? 1 : 0;
    l.items.forEach(function(p){ YPA.keys(p.title).forEach(function(k) {
      if (!name.has(k)) return; var e = by[s].get(k); if (!e) by[s].set(k, e = { n:0, at:{} }); e.n++; e.at[l.id] = (e.at[l.id] || 0) + 1;
    }); });
  });
  return function(title, to) {
    var s = side[to], best = null; if (s === undefined) return null;
    YPA.keys(title).forEach(function(k) {      // ร้องหลายคน → ดูคนที่มีเพลงมากที่สุด
      var e = by[s].get(k); if (!e || e.n < UPD_MIN || best && best.n >= e.n) return;
      var id = Object.keys(e.at).sort(function(a, b){ return e.at[b] - e.at[a]; })[0]; if (e.at[id] >= e.n * UPD_MOST) best = { n:e.n, to:id, by:name.get(k) };
    });
    return best && best.to !== to ? best : null;
  };
}
async function openUpd(only) {      // only = รหัสช่องที่จะตรวจ ไม่ใส่ → ทุกช่องที่ติดตาม
  if (!ytOk()) { ytAsk(function(){ openUpd(only); }); return; }
  var seq = ++updSeq, src = only ? srcAll().filter(function(s){ return only.indexOf(s.id) >= 0; }) : updLeft(), row = 0, cut = false, have = new Set(), done = 0, at = 0, bad = [], live = function(){ return seq === updSeq && el('updDlg').open; };
  cenAll().forEach(function(l){ l.items.concat(l.add).forEach(function(p){ have.add(p.id); }); });
  updOn = !only || updMid(); updHalt = function(){ at = src.length; el('updStop').disabled = true; el('updStop').textContent = 'กำลังหยุด...'; };
  el('updStop').hidden = src.length < 2; el('updStop').disabled = false; el('updStop').textContent = 'หยุดแค่นี้';
  upd = null; el('updList').innerHTML = ''; el('updList').hidden = el('updGo').hidden = el('updTop').hidden = true;
  if (el('srcDlg').open) el('srcDlg').close();
  if (!el('updDlg').open) el('updDlg').showModal();
  if (!src.length) { el('updSum').textContent = 'ยังไม่ได้ติดตามช่องไหน กด 📡 จัดการช่อง เพื่อเลือก'; return; }
  function say() { el('updSum').textContent = 'กำลังตรวจ ' + done + ' จาก ' + src.length + ' ช่อง...'; } say();
  async function work() {
    while (at < src.length && live()) {
      var s = src[at++];
      try {
        s.got = await updRead(s, have, live); if (!live()) return;
        row = 0; if (updOn && !s.got.length) updMark([s.id], 1);
      } catch(e) {
        if (!live()) return;
        bad.push(s.t); if (updOn) updMark([s.id], e.message === '404' ? 1 : 0);      // ไม่มีช่องนี้แล้ว → ไม่ต้องลองซ้ำ
        if (e.message !== '404' && ++row >= UPD_STOP) { cut = true; at = src.length; }      // อ่านไม่ได้ติดกันหลายช่อง → หยุด ที่เหลือไว้ตรวจต่อ
      }
      done++; if (live()) say();
    }
  }
  await Promise.all([work(), work(), work()]);
  if (!live()) return;
  el('updStop').hidden = true;
  var home = src.some(function(s){ return s.got && s.got.length; }) ? updHome() : null;
  upd = src.filter(function(s){ return s.got && s.got.length; }).map(function(s) {
    return { s:s, a:s.got.filter(function(x){ return !have.has(x.v.id) && have.add(x.v.id); }).map(function(x) {
      var h = home(x.v.title, s[x.k]);
      return { on:true, to:h ? h.to : s[x.k], by:h ? h.by : '', k:x.k, sec:x.v.sec, p:cleanItems([x.k === 'kar' && !isKar(x.v) ? Object.assign({}, x.v, { title:x.v.title + ' (คาราโอเกะ)' }) : x.v])[0] };
    }) };
  }).filter(function(g){ return g.a.length; });
  // เจอแต่เพลงที่ซ้ำกับช่องอื่นในรอบเดียวกัน → ไม่มีอะไรให้เลือก ถือว่าตรวจแล้ว
  if (updOn) updMark(src.filter(function(s){ return s.got && !upd.some(function(g){ return g.s === s; }); }).map(function(s){ return s.id; }), 1);
  updDraw(done, bad, src.length - done, cut);
}
function updDraw(n, bad, left, cut) {
  var name = srcNames();
  var all = upd.reduce(function(t, g){ return t + g.a.length; }, 0);
  el('updSum').textContent = (all ? 'พบเพลงใหม่ ' + all.toLocaleString() + ' เพลง จาก ' + upd.length + ' ช่อง' : 'ยังไม่มีเพลงใหม่') + ' · ตรวจแล้ว ' + (n - bad.length) + ' ช่อง' + (cut ? ' · ตอนนี้ YouTube ให้อ่านต่อไม่ได้ เหลืออีก ' + (left + bad.length).toLocaleString() + ' ช่อง' + (updOn ? ' กด ▶ ตรวจต่อ ภายหลังได้' : ' ลองใหม่ภายหลัง')
    : (bad.length ? ' · อ่านไม่ได้ ' + bad.length + ' ช่อง: ' + bad.join(', ') + ' ลองใหม่ภายหลัง' : '') + (left ? ' · เหลืออีก ' + left.toLocaleString() + ' ช่อง' + (updOn ? ' กด ▶ ตรวจต่อ ภายหลังได้' : '') : ''));
  el('updList').hidden = el('updGo').hidden = el('updTop').hidden = !all;
  el('updList').innerHTML = upd.map(function(g, i) {
    return '<div class="imp-v" data-g="' + i + '"><label class="imp-h"><input type="checkbox" data-all="1"><span>' + esc(g.s.t) + '</span><small>' + g.a.length.toLocaleString() + ' เพลง</small></label>'
      + g.a.map(function(x){ return '<label><input type="checkbox"><span>' + esc(x.p.title) + '<small style="display:block">' + SRC_KIND[x.k] + ' → ' + esc(name[x.to] || '') + (x.by ? ' (ตามศิลปิน ' + esc(x.by) + ')' : '') + '</small></span><small>' + fmtSec(x.sec) + '</small></label>'; }).join('') + '</div>';
  }).join('');
  el('updList').scrollTop = 0; updCount();
}
function updCount() {
  var on = 0, all = 0;
  upd.forEach(function(g, i) {
    var c = el('updList').children[i].querySelectorAll('input'), n = g.a.filter(function(x){ return x.on; }).length; on += n; all += g.a.length;
    g.a.forEach(function(x, j){ c[j+1].checked = x.on; }); c[0].checked = n === g.a.length; c[0].indeterminate = n > 0 && n < g.a.length;
  });
  el('updAll').textContent = on === all ? 'ไม่เลือกทั้งหมด' : 'เลือกทั้งหมด';
  el('updGo').textContent = on ? 'เพิ่ม ' + on.toLocaleString() + ' เพลง' : updOn && all ? 'ข้ามเพลงเหล่านี้' : 'ยังไม่ได้เลือกเพลง'; el('updGo').disabled = !on && !(updOn && all);
}
function updTick(e) {
  var b = e.target.closest('[data-g]'), g = b && upd[b.dataset.g]; if (!g) return;
  var i = [].indexOf.call(b.querySelectorAll('input'), e.target);
  if (i === 0) g.a.forEach(function(x){ x.on = e.target.checked; }); else g.a[i-1].on = e.target.checked;
  updCount();
}
function updPickAll() { var on = upd.some(function(g){ return g.a.some(function(x){ return !x.on; }); }); upd.forEach(function(g){ g.a.forEach(function(x){ x.on = on; }); }); updCount(); }
function updSave() {
  var to = {}, n = 0, ok = new Set(cenAll().filter(function(l){ return !l.drop; }).map(function(l){ return l.id; }));
  upd.forEach(function(g){ g.a.forEach(function(x){
    if (x.on && x.to[0] === '=') { var own = cenAll().find(function(l){ return !l.drop && l.name.trim() === x.to.slice(1); }) || cenMake(x.to.slice(1)); x.to = own.id; ok.add(own.id); }
    if (x.on && ok.has(x.to)) (to[x.to] = to[x.to] || []).push(x.p); }); });
  if (updOn) updMark(upd.map(function(g){ return g.s.id; }), 1);
  var ids = Object.keys(to); el('updDlg').close(); if (!ids.length) return;
  ids.forEach(function(id){ var d = cenEd(id), l = cenAll().find(function(c){ return c.id === id; }), a = to[id].filter(function(p){ return !cenHas(d.add, p.id) && !cenHas(l.items, p.id); }); n += a.length; d.add = d.add.concat(a); });
  if (ids.indexOf(cenSel) < 0) cenOpen(ids[0]);
  cenDraft(); toast('ใส่เพลงใหม่ ' + n.toLocaleString() + ' เพลงใน ' + ids.length + ' ชุดแล้ว กดบันทึกเพื่อให้ทุกคนเห็น', 'ok');
}

// ── จัดการช่องที่ติดตาม ── ติ๊ก = ติดตาม (จำไว้ในเครื่องนี้) · ตรวจเฉพาะช่องหรือกลุ่มเดียวได้ โดยไม่ต้องเปลี่ยนที่ติ๊กไว้
var srcA = [];      // ช่องที่แสดงในหน้าต่าง เรียงตามกลุ่ม
function srcCount() { var n = srcAll().filter(function(s){ return !s.off; }).length; el('cenUpd').textContent = updLabel(' (' + n.toLocaleString() + ' ช่อง)'); el('updFresh').hidden = !updMid(); }
function openSrc() {
  var name = srcNames(), order = cenAll().map(function(l){ return l.id; }).concat(Object.keys(name)), g = '', at = -1, html = '';
  srcA = srcAll().map(function(s){ s.g = s[s.k[0]]; return s; }).sort(function(a, b){ return order.indexOf(a.g) - order.indexOf(b.g); });      // ในกลุ่มเดิมเรียงตามชื่ออยู่แล้ว
  srcA.forEach(function(s, i) {
    if (s.g !== g) {
      g = s.g; html += (++at ? '</div>' : '') + '<div class="src-g" data-g="' + esc(g) + '"><div class="src-row h"><label class="imp-h"><input type="checkbox"><span>' + esc(name[g]) + '</span><small></small></label><button type="button" class="btn-sm" aria-label="ตรวจกลุ่ม ' + esc(name[g]) + '">ตรวจกลุ่มนี้</button></div>';
    }
    s.say = s.k.map(function(k){ return SRC_KIND[k] + ' → ' + name[s[k]]; }).join(' · '); s.find = (s.t + ' ' + s.say).toLowerCase();
    html += '<div class="src-row" data-i="' + i + '"><label><input type="checkbox"><span>' + esc(s.t) + '<small>' + esc(s.say) + '</small></span></label><button type="button" class="btn-sm" aria-label="ตรวจช่อง ' + esc(s.t) + '">ตรวจ</button></div>';
  });
  el('srcList').innerHTML = (html ? html + '</div>' : '') + '<p id="srcNone" hidden></p>'; el('srcQ').value = '';
  if (el('updDlg').open) el('updDlg').close();
  if (!el('srcDlg').open) el('srcDlg').showModal();
  el('srcList').scrollTop = 0; srcShow();
}
function srcSeen() { var q = el('srcQ').value.trim().toLowerCase(); return srcA.filter(function(s){ return s.find.indexOf(q) >= 0; }); }
function srcShow() {
  var see = new Set(srcSeen()), on = srcA.filter(function(s){ return !s.off; }).length, all = Array.from(see);
  el('srcList').querySelectorAll('[data-i]').forEach(function(r){ var s = srcA[r.dataset.i]; r.hidden = !see.has(s); r.querySelector('input').checked = !s.off; });
  el('srcList').querySelectorAll('.src-g').forEach(function(d) {
    var a = all.filter(function(s){ return s.g === d.dataset.g; }), n = a.filter(function(s){ return !s.off; }).length, c = d.querySelector('input');
    d.hidden = !a.length; c.checked = n === a.length; c.indeterminate = n > 0 && n < a.length; d.querySelector('small').textContent = n + ' จาก ' + a.length + ' ช่อง';
  });
  el('srcSum').textContent = 'ติดตาม ' + on + ' จาก ' + srcA.length + ' ช่อง ติ๊กเฉพาะช่องที่อยากให้ตรวจ หรือกดตรวจทีละช่องหรือทีละกลุ่ม';
  el('srcNone').hidden = !!all.length; el('srcNone').textContent = srcA.length ? 'ไม่พบช่องที่ค้นหา' : 'ยังไม่มีช่อง วางลิงก์ช่องแล้วเพิ่มเข้าเพลงทั้งหมดก่อน';
  el('srcAllBtn').textContent = all.length && all.every(function(s){ return !s.off; }) ? 'ไม่ติดตามทั้งหมด' : 'ติดตามทั้งหมด'; el('srcAllBtn').disabled = !all.length;
  el('srcRun').textContent = on ? updLabel('จาก ' + on + ' ช่อง') : 'ยังไม่ได้เลือกช่อง'; el('srcRun').disabled = !on; srcCount();
}
// ครบทุกช่องแล้ว → เลิกทั้งหมด ไม่งั้น → ติดตามทั้งหมด
function srcTick(a) {
  var off = a.every(function(s){ return !s.off; });
  a.forEach(function(s){ s.off = off; srcMine[s.id] = Object.assign({}, srcMine[s.id], { off:off }); }); lsSet('yp5_src', srcMine); srcShow();
}
function srcPicked(e) {      // แถวที่กด → ช่องในแถวนั้น หรือช่องที่เห็นอยู่ในกลุ่มนั้น
  var r = e.target.closest('.src-row'), g = r && r.closest('.src-g').dataset.g; if (!r) return [];
  return r.dataset.i ? [srcA[r.dataset.i]] : srcSeen().filter(function(s){ return s.g === g; });
}
function srcChange(e) { srcTick(srcPicked(e)); }
function srcGo(e) { if (e.target.closest('button')) openUpd(srcPicked(e).map(function(s){ return s.id; })); }

// ── ปรับเวลาเริ่ม/จบของเพลงที่แยกมาจากคลิปรวม ──
var cut = null;      // { id:รหัสเดิม, s, e, max }
function openCut() {
  var g = nowItem && segOf(nowItem.id); if (!g) return;
  var len = 0; try { len = isPopped ? popDur : inlinePlayer.getDuration(); } catch(_) {}
  cut = { id:nowItem.id, vid:vidOf(nowItem.id), title:nowItem.title, s:g.s, e:g.e || Math.round(g.s + len), open:!g.e, moved:false };
  el('cutSong').textContent = nowItem.title;
  var own = lists.some(function(l){ return l.items.some(function(p){ return p.id === cut.id; }); });
  el('cutNote').textContent = own ? 'บันทึกแล้วใช้กับเพลงนี้ในรายการเพลงของคุณและคิวร้อง ส่วนในแท็บเพลงทั้งหมดไม่เปลี่ยน' : 'เพลงนี้ไม่ได้อยู่ในรายการเพลงของคุณ เวลาที่ปรับจะใช้เฉพาะครั้งนี้ ถ้าอยากเก็บไว้ กด 🤍 ก่อนแล้วค่อยปรับ';
  cutShow(); el('cutDlg').onclose = function(){ if (cut.moved && !cut.done && nowItem && nowItem.id === cut.id && !gap && !fx) playNow(0); };      // ลองฟังแล้วไม่บันทึก → กลับไปใช้เวลาเดิม
  el('cutDlg').showModal();
}
function cutShow() { el('cutS').textContent = fmtSec(cut.s); el('cutE').textContent = fmtSec(cut.e); }
function cutMove(k, n) {
  var v = cut[k] + n;
  if (k === 's' ? v < 0 || v > cut.e - 10 : v < cut.s + 10 || (cut.open && n > 0)) return;      // เพลงสุดท้ายจบที่ท้ายคลิปอยู่แล้ว
  cut[k] = v; if (k === 'e') cut.open = false; cutShow();
}
function cutId() { return segId(cut.vid, cut.s, cut.open ? 0 : cut.e); }
function cutTry(k) {      // ลองฟังด้วยเวลาใหม่ โดยยังไม่บันทึก
  if (gap || fx || !nowItem || vidOf(nowItem.id) !== cut.vid) { toast('เพลงนี้ไม่ได้เล่นอยู่แล้ว', 'err'); return; }
  cut.moved = true; var keep = nowItem; nowItem = Object.assign({}, nowItem, { id:cutId() });
  var at = k === 's' ? 0 : Math.max(0, cut.e - cut.s - 6);
  try { playNow(at); } finally { nowItem = keep; }
}
function cutSave() {
  var from = cut.id, to = cutId(); el('cutDlg').close();
  if (to === from) return;
  cut.done = true;
  var pos = 0; try { pos = isPopped ? lastPopTime : inlinePlayer.getCurrentTime(); } catch(_) {}
  var item = function(p){ return p.id === from ? cleanItems([{ id:to, title:p.title, ch:p.ch }])[0] : p; };
  lists.forEach(function(l){ if (l.items.some(function(p){ return p.id === from; })) l.items = l.items.some(function(p){ return p.id === to; }) ? l.items.filter(function(p){ return p.id !== from; }) : l.items.map(item); });
  playlist = activeList().items;
  queue.forEach(function(e){ e.item = item(e.item); });
  if (removedNextId === from) removedNextId = to;
  var live = nowItem && nowItem.id === from && !finished;
  if (nowItem && nowItem.id === from) { nowItem = item(nowItem); if (nowEntry) nowEntry.item = item(nowEntry.item); }
  queueItems = []; document.querySelectorAll('#queueArea .vcard').forEach(function(c){ c.remove(); }); playlist.forEach(addQueueCard);
  saveState(); saveQueue(); renderPl();
  // เล่นต่อจากจุดเดิม ด้วยเวลาใหม่
  if (live && !gap && !fx) { var a = segOf(from), b = segOf(to); playNow(cut.moved ? 0 : Math.max(0, pos + a.s - b.s)); }
  toast('บันทึกเวลาใหม่แล้ว', 'ok');
}

// ── การ์ดที่ค้างในหน้าหลักแต่ไม่อยู่ใน playlist แล้ว ──
function clearCards() { queueItems = []; document.querySelectorAll('#queueArea .vcard').forEach(function(c){ c.remove(); }); }
function leftCards() { var at = new Set(playlist.map(function(p){ return p.id; })); return queueItems.filter(function(p){ return !at.has(p.id); }); }
function renderCardBar() {
  var n = leftCards().length; el('cardBar').hidden = !n;
  el('cardBar').firstChild.textContent = n.toLocaleString() + ' เพลงในหน้านี้ไม่ได้อยู่ในรายการเพลง';
}
function clearLeft() {
  var left = leftCards(), list = activeId; if (!left.length) return;
  left.forEach(function(p){ el('qc_' + p.id).remove(); });
  var gone = new Set(left); queueItems = queueItems.filter(function(p){ return !gone.has(p); });
  renderHome();
  toast('ล้างออก ' + left.length.toLocaleString() + ' เพลงแล้ว', 'ok', function(){ if (list === activeId) { left.forEach(addQueueCard); renderHome(); } });
}

// ── ปุ่ม ✕ บนการ์ดในหน้าหลัก ── เอาการ์ดออก และถ้าอยู่ใน playlist ก็เอาออกจาก playlist ด้วย (ไม่งั้นเปิดใหม่จะกลับมาอีก)
function cardOff(e, id) {
  e.stopPropagation();
  var card = el('qc_' + id), item = queueItems.find(function(p){ return p.id === id; });
  if (!card || !item) return;
  var next = card.nextElementSibling, near = next || card.previousElementSibling;
  var list = activeId, at = playlist.findIndex(function(p){ return p.id === id; }), wasCur = at >= 0 && at === curIdx;
  card.remove(); queueItems = queueItems.filter(function(p){ return p.id !== id; });
  if (at >= 0) removeItem(at, true); else renderHome();
  if (!e.detail && near && near.querySelector) { var b = near.querySelector('.vcard-off'); if (b) b.focus(); }   // ใช้คีย์บอร์ด → ไปการ์ดถัดไป
  toast((at >= 0 ? 'นำออกจากรายการเพลงแล้ว: ' : 'นำออกแล้ว: ') + item.title.substring(0,24), 'ok', function() {
    var l = lists.find(function(x){ return x.id === list; });
    if (!l) return;                                  // playlist นั้นถูกลบไปแล้ว
    if (list !== activeId) {                         // เปลี่ยนไปดูชุดอื่นแล้ว → คืนเข้าชุดเดิม
      if (at >= 0 && !l.items.some(function(p){ return p.id === id; })) { l.items.splice(at, 0, item); saveState(); renderPl(); }
      return;
    }
    if (at >= 0 && !playlist.some(function(p){ return p.id === id; })) {
      var cid = curId();
      playlist.splice(at, 0, item);
      if (wasCur && curIdx < 0 && nowItem && nowItem.id === id && !nowEntry && !filling && !finished) { cid = id; curRemoved = false; removedNextId = null; }
      reindexCur(cid);
      saveState(); renderPl(); syncPopOut();
    }
    addQueueCard(item);
    var c = el('qc_' + id);
    if (c && next && next.isConnected) next.parentNode.insertBefore(c, next);
    syncQueueCards();
  });
}

// ── หน้าเริ่มต้น ── playlist ที่เปิดอยู่ยังว่าง → เสนอเพลงจากชุดอื่นและชุดกลาง (ไม่ใช้โควตา YouTube)
var homePick = [], homeKey = '';
function renderHome(again) {
  renderCardBar();
  var box = el('queueHint'), show = !playlist.length && !document.querySelector('#queueArea .vcard');
  box.style.display = show ? '' : 'none';
  if (!show) { box.innerHTML = ''; homeKey = ''; return; }
  var src = lists.filter(function(l){ return l.id !== activeId && l.items.length; }).map(function(l){ return { id:l.id, name:l.name, items:l.items }; })
    .concat(cenL.filter(function(l){ return l.items.length; }).map(function(l){ return { id:l.id, name:l.name, items:l.items, cen:true }; }));
  var key = activeId + src.map(function(l){ return l.id + l.name + l.items.length; }).join('|');
  if (key === homeKey && !again) return;            // ชุดเดิม → ไม่สลับเพลงระหว่างที่กำลังดูอยู่
  homeKey = key;
  if (!src.length) {
    box.innerHTML = '<div class="home-none"><span aria-hidden="true">🎤</span>คืนนี้ร้องเพลงอะไรดี<div class="home-lists"><button class="btn-sm">🔍 ค้นหาเพลงแรก</button><button class="btn-sm">📻 เล่นเพลงต่อเนื่อง</button></div></div>';
    var hb = box.querySelectorAll('button'); hb[0].onclick = function(){ el('urlInput').focus(); }; hb[1].onclick = openAuto;
    return;
  }
  var seen = {}, pool = [];
  src.forEach(function(l){ l.items.forEach(function(p){ if (!seen[p.id]) { seen[p.id] = 1; pool.push({ item:p, from:l.name }); } }); });
  for (var i = 0; i < Math.min(12, pool.length); i++) { var j = i + Math.floor(Math.random()*(pool.length-i)), x = pool[i]; pool[i] = pool[j]; pool[j] = x; }
  homePick = pool.slice(0,12);
  box.innerHTML = '<div class="home-head"><h2>เลือกเพลงไปร้องได้เลย</h2>' + (pool.length > 12 ? '<button class="btn-sm">🔀 สุ่มเพลงอื่น</button>' : '') + '</div><div class="home-lists"></div><div class="home-grid"></div>';
  if (pool.length > 12) box.querySelector('.home-head button').onclick = function(){ renderHome(true); box.querySelector('.home-head button').focus(); };
  src.forEach(function(l) {
    var b = document.createElement('button'); b.className = 'btn-sm';
    b.innerHTML = (l.cen ? '🎶 ' : '📋 ') + esc(l.name) + ' <small>' + l.items.length.toLocaleString() + ' เพลง</small>';
    b.title = l.cen ? 'ดูทั้งชุดในแท็บ 🎶 เพลงทั้งหมด' : 'เปิดรายการเพลงนี้';
    b.onclick = function(){ if (l.cen) { cenOpen(l.id); showTab('c'); } else { openList(l.id); showTab('pl'); } };
    box.querySelector('.home-lists').appendChild(b);
  });
  homePick.forEach(function(h) {
    var p = h.item, d = document.createElement('div'); d.className = 'rcard';
    d.innerHTML = '<div class="vcard-thumb"><img src="' + p.thumb + '" alt="" loading="lazy"><button class="rplay">▶ เล่น</button></div><div class="vcard-body"><div class="vcard-title" title="' + esc(p.title) + '">' + esc(p.title) + '</div><div class="vcard-meta">' + esc(h.from) + '</div></div>'
      + '<div class="racts"><button class="btn-sm" style="flex:1">🎤 เข้าคิว</button><button class="btn-sm">+ เพิ่ม</button></div>';
    var b = d.querySelectorAll('.racts button'), pb = d.querySelector('.rplay'); pb.setAttribute('aria-label', 'เล่นทันที: ' + p.title); pb.onclick = function(){ playOne(p); };
    b[0].setAttribute('aria-label', 'เข้าคิวร้อง: ' + p.title); b[0].onclick = function(){ askSinger({ item:p }); };
    b[1].title = 'เพิ่มเข้า "' + plName + '"'; b[1].setAttribute('aria-label', 'เพิ่มเข้ารายการเพลง: ' + p.title);
    b[1].onclick = function(){ if (addToPl(p)) { addQueueCard(p); syncPopOut(); } };
    box.querySelector('.home-grid').appendChild(d);
  });
}

// ── สำรอง / เปิดไฟล์ ──
function openData() { renderSync(); el('dataDlg').showModal(); }
function download(name, obj) {
  var a = document.createElement('a'), u = URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));
  a.href = u; a.download = name; a.click(); setTimeout(function(){ URL.revokeObjectURL(u); }, 10000);
}
function saveAll() {
  var d = new Date(), day = d.getFullYear() + '-' + ('0'+(d.getMonth()+1)).slice(-2) + '-' + ('0'+d.getDate()).slice(-2);
  download('YouPlay-สำรอง-' + day + '.json', { youplay:'backup', v:1, at:Date.now(),
    lists:lists.map(function(l){ return { name:l.name, s:l.s, items:l.items }; }), singers:singerNames(), log:songLog });
  toast('สำรองรายการเพลง ' + lists.length + ' ชุดแล้ว', 'ok');
}
function sameItems(a, b) { var at = new Set(b.map(function(p){ return p.id; })); return a.length === b.length && a.every(function(p){ return at.has(p.id); }); }      // ไม่ดูลำดับ เพราะเรียงให้อัตโนมัติ
function restoreAll(d) {
  var added = [], skipped = 0;
  (Array.isArray(d.lists) ? d.lists : []).slice(0,300).forEach(function(l) {
    if (!l) return;
    var name = String(l.name||'รายการเพลง').slice(0,40), items = cleanItems(l.items);
    if (lists.some(function(x){ return x.name === name && sameItems(x.items, items); })) { skipped++; return; }
    var n = { id:newId(), name:uniqueName(name), s:sortMode(l.s), items:items }; lists.push(n); added.push(n);
  });
  var names = singerNames();
  (Array.isArray(d.singers) ? d.singers : []).forEach(function(n){ if (typeof n === 'string' && n && names.indexOf(n) < 0) names.push(n.slice(0,40)); });
  lsSet('yp5_singers', names.slice(0,50));
  var have = {}; songLog.forEach(function(h){ have[h.at + h.item.id] = 1; });
  songLog = cleanLog(songLog.concat(cleanLog(d.log).filter(function(h){ return !have[h.at + h.item.id]; })).sort(function(a,b){ return a.at-b.at; })); saveLog();
  if (added.length) openList(added[0].id);
  toast(added.length ? 'เพิ่มรายการเพลง ' + added.length + ' ชุดแล้ว' + (skipped ? ' (มีอยู่แล้ว ' + skipped + ')' : '') : 'ทุกรายการเพลงในไฟล์นี้มีอยู่แล้ว', 'ok');
}

// ── เรียงเพลงและชื่อรายการเพลงอัตโนมัติ ──
// l.s = 'art' (ศิลปิน) · 'man' (จัดเอง) · ไม่มี = ชื่อเพลง · ลำดับก่อนเรียงจำไว้ใน yp5_ord เลือก "จัดลำดับเอง" แล้วได้คืน
var thCmp = new Intl.Collator('th', { numeric:true }).compare, songK = new WeakMap(), ords = lsGet('yp5_ord', {});
var cenOrd = lsGet('yp5_censort', 'name'), cenSo = new WeakMap();
if (['name','art','add'].indexOf(cenOrd) < 0) cenOrd = 'name';
function sortMode(s) { return s === 'art' || s === 'man' ? s : undefined; }
function sortNames(a) { return a.sort(function(p, q){ return thCmp(p.name, q.name) || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0); }); }
// [ชื่อเพลง, ศิลปิน] โดยไม่เอาคำว่าคาราโอเกะที่ช่องต่างๆ ใส่ไว้หน้าหรือท้ายชื่อ
function songKey(p) {
  var k = songK.get(p); if (k) return k;
  var a = songParts({ title:p.title.replace(/\s+l\s+/g, ' | ').replace(/(official|original)?\s*(คาราโอเกะ|karaoke)(\s*\(?ซาวด์(ดนตรี|มาสเตอร์)\)?)?/gi, ' '), ch:p.ch || '' });
  songK.set(p, k = [(a[0] || p.title).replace(/^[^A-Za-z0-9\u0E00-\u0E7F\u3040-\uD7AF]+/, '') || p.title, a[1] || '']); return k;
}
function songSort(items, mode) {      // คืนชุดใหม่ที่เรียงแล้ว · ไม่รู้ศิลปิน → ไปท้าย
  return items.map(function(p){ return { p:p, k:songKey(p) }; }).sort(function(a, b) {
    return (mode === 'art' ? !a.k[1] - !b.k[1] || thCmp(a.k[1], b.k[1]) : 0) || thCmp(a.k[0], b.k[0]) || thCmp(a.k[1], b.k[1]) || (a.p.id < b.p.id ? -1 : a.p.id > b.p.id ? 1 : 0);
  }).map(function(x){ return x.p; });
}
function sortList(l) {      // เรียงในชุดเดิม คืน true ถ้าลำดับเปลี่ยน · เพลงที่เล่นอยู่ยังชี้ถูกเพลง
  if (l.s === 'man') return false;
  var to = songSort(l.items, l.s), diff = to.some(function(p, i){ return p !== l.items[i]; }), o = ords[l.id];
  if (o) {
    var had = new Set(o), at = new Set(l.items.map(function(p){ return p.id; }));
    var n = o.filter(function(id){ return at.has(id); }).concat(l.items.filter(function(p){ return !had.has(p.id); }).map(function(p){ return p.id; }));
    if (n.length !== o.length || n[n.length-1] !== o[o.length-1]) { ords[l.id] = n; lsSet('yp5_ord', ords); }
  } else if (diff) { ords[l.id] = l.items.map(function(p){ return p.id; }); lsSet('yp5_ord', ords); }
  if (!diff) return false;
  var on = window.playlist === l.items, id = on ? curId() : null;
  to.forEach(function(p, i){ l.items[i] = p; });
  if (on && typeof curIdx === 'number') reindexCur(id);
  return true;
}
function ordDrop(id) { if (ords[id]) { delete ords[id]; lsSet('yp5_ord', ords); } }
function setSort(m) {
  var l = activeList(), o = ords[l.id];
  if (m === 'man' && l.s !== 'man' && o) {
    var id = curId(), pos = new Map(o.map(function(x, i){ return [x, i]; })), at = function(p){ return pos.has(p.id) ? pos.get(p.id) : 1e9; };
    playlist.sort(function(a, b){ return at(a) - at(b); }); reindexCur(id);
  }
  if (m === 'man') ordDrop(l.id);
  l.s = sortMode(m); openList(l.id); el('plList').scrollTop = 0;
}
// ลากหรือกดเลื่อนเพลง → ชุดนี้เลิกเรียงอัตโนมัติ ไม่งั้นเพลงจะเด้งกลับที่เดิม
function handSort(quiet) {
  var l = activeList(); if (l.s === 'man') return;
  l.s = 'man'; ordDrop(l.id); if (!quiet) toast('เปลี่ยนเป็นจัดลำดับเองแล้ว');
}
function cenSorted(a) {
  if (cenOrd === 'add' || a.length < 2) return a;
  var c = cenSo.get(a); if (!c || c.m !== cenOrd || c.n !== a.length) cenSo.set(a, c = { m:cenOrd, n:a.length, a:cenOrd.slice(0,3) === 'mix' ? cenShuffle(a) : songSort(a, cenOrd) });
  return c.a;
}
// สุ่มลำดับ = เรียงด้วยเลขสุ่ม เฉพาะที่เครื่องนี้ ไม่เปลี่ยนลำดับของคนอื่น เปิดหน้าใหม่กลับไปเรียงแบบเดิม
function cenShuffle(items) {
  return items.map(function(p){ return { p:p, k:Math.random() }; }).sort(function(a, b){ return a.k - b.k; }).map(function(x){ return x.p; });
}
function cenSetSort(m) {
  var mix = m === 'mix'; cenOrd = mix ? 'mix' + Math.random() : m; if (!mix) lsSet('yp5_censort', m);
  cenFollow(mix); renderCen(); el('cenList').scrollTop = 0;
  if (mix) toast('สุ่มลำดับแล้ว 🔀', 'ok');
}
// กำลังเล่นทั้งชุดอยู่ → เพลงถัดไปตามลำดับใหม่ · สุ่ม = เริ่มนับจากเพลงที่เล่นอยู่ ทุกเพลงจึงยังได้เล่น
function cenFollow(mix) {
  var l = runSet && cenAll().find(function(x){ return x.id === runSet.id; }); if (!l) return;
  var at = new Set(runSet.items.map(function(p){ return p.id; })), now = runSet.items[runSet.i].id;
  var a = cenSorted(l.add).concat(cenSorted(l.items)).filter(function(p){ return at.has(p.id); }), i = a.findIndex(function(p){ return p.id === now; });
  if (i < 0) return;
  if (mix) { a = a.slice(i).concat(a.slice(0, i)); i = 0; }
  runSet.items = a; runSet.i = i; sendStrip();
}

// ── ลบเพลงซ้ำ ── ซ้ำแน่ = ชื่อเพลงและศิลปินตรงกัน แบบเดียวกัน · อาจซ้ำ = ชื่อเพลงตรงกันแต่ไม่ได้เขียนศิลปินไว้
// คาราโอเกะกับเสียงร้อง และเวอร์ชันพิเศษ (สด อะคูสติก รีมิกซ์ ฯลฯ) ถือเป็นคนละเพลง
var DUP_VER = /\blive\b|แสดงสด|บันทึกสด|concert|คอนเสิร์ต|acousti\w*|joox|\bbeh\b|unseen|สามช่า|มีเสียงร้อง|อะคูสติก|unplugged|remix|รีมิกซ์|\bmix\b|\bver(sion|\.)?(?![a-z])|เวอร์ชั่?น|บรรเลง|instrumental|\bcover\b|piano|orchestra|ซาวด์ดนตรี|ซาวด์มาสเตอร์|\b\d\s*รอบ|reimagined|medley|เมดเล่ย์|lo-?fi|\bdemo\b|\bdance\b|เบื้องหลัง|behind|teaser|\bep\.?\s*\d+|\bpart\s*\d+|ภาค\s*\d+/gi;
// วงเล็บภาษาไทยหรือเลขกำกับ เช่น (ดนตรีเดิม) (2) ก็แยกเป็นคนละแบบ
function dupVer(t) {
  var b = (t.match(/[(\[【][^)\]】]*/g) || []).map(function(s){ return s.replace(/คาราโอเกะ|ลิขสิทธิ์/g, ''); }).filter(function(s){ return !/ost/i.test(s) && (/[ก-ฮ]/.test(s) || /^.\s*\d+\s*$/.test(s)); });
  return (t.replace(/[(\[【][^)\]】]*[ก-ฮ][^)\]】]*/g, function(s){ return b.indexOf(s) >= 0 ? ' ' : s; }).match(DUP_VER) || []).concat(b).map(dupNorm).filter(Boolean).sort().join('+');
}
var dup = null;      // { cen, id, tab, sure:[{keep:[เพลง], x:[{p, on}]}], may:[...] }
function dupNorm(s) { return s.toLowerCase().replace(/[^a-z0-9\u0E01-\u0E4E\u3040-\uD7AF]/g, ''); }
function dupFind(items, now) {
  var g = new Map(), sure = [], may = [];
  items.forEach(function(p) {
    var k = songKey(p), s = dupNorm(k[0]); if (s.length < 2) return;
    var ver = dupVer(p.title), key = (isKarV(p) ? 'k' : '') + '|' + s + '|' + ver;
    // เก็บคลิปเต็มไว้ก่อนเพลงที่ตัดจากคลิปรวม แล้วจึงดูที่มีชื่อศิลปินและเป็นทางการ
    var e = { p:p, a:dupNorm(k[1]), w:(p.id === now ? 8 : 0) + (p.id.length === 11 ? 4 : 0) + (k[1] ? 2 : 0) + (/official|original/i.test(p.title) ? 1 : 0) };
    if (g.has(key)) g.get(key).push(e); else g.set(key, [e]);
  });
  function same(a, b) { return a === b || (Math.min(a.length, b.length) > 3 && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0)); }
  function rest(a, on) { return a.map(function(e){ return { p:e.p, on:on }; }); }
  g.forEach(function(q) {
    if (q.length < 2) return;
    q.sort(function(a, b){ return b.w - a.w; });
    var who = [], un = [];
    q.forEach(function(e) {
      if (!e.a) { un.push(e); return; }
      var c = who.find(function(w){ return same(w[0].a, e.a); }); if (c) c.push(e); else who.push([e]);
    });
    who.forEach(function(w){ if (w.length > 1) sure.push({ keep:[w[0].p], x:rest(w.slice(1), true) }); });
    if (un.length && !who.length) who.push([un.shift()]);
    un = un.filter(function(e){ return e.p.id !== now; });
    if (un.length) may.push({ keep:who.map(function(w){ return w[0].p; }), x:rest(un, false) });
  });
  var by = function(a, b){ return thCmp(songKey(a.keep[0])[0], songKey(b.keep[0])[0]); };
  return { sure:sure.sort(by), may:may.sort(by) };
}
function openDup(cen) {
  var l = cen ? cenCur() : activeList(); if (!l) return;
  var del = new Set(l.del || []), items = cen ? l.items.filter(function(p){ return !del.has(p.id); }).concat(l.add) : playlist;
  dup = dupFind(items, cen ? '' : curId());
  if (!dup.sure.length && !dup.may.length) { dup = null; toast('ไม่พบเพลงซ้ำใน "' + l.name + '"', 'ok'); return; }
  dup.cen = cen; dup.id = l.id;
  el('dupTitle').textContent = 'ลบเพลงซ้ำใน "' + l.name + '"'; el('dupQ').value = '';
  [['dupSure', 'sure', 'ซ้ำแน่'], ['dupMay', 'may', 'อาจซ้ำ']].forEach(function(b) {
    var n = dupN(b[1]); el(b[0]).textContent = b[2] + ' (' + n.toLocaleString() + ')'; el(b[0]).disabled = !n;
  });
  el('dupDlg').showModal(); dupTab(dup.sure.length ? 'sure' : 'may');
}
function dupN(t, on) { return dup[t].reduce(function(n, g){ return n + g.x.filter(function(x){ return !on || x.on; }).length; }, 0); }
function dupTab(t) {
  dup.tab = t;
  ['sure','may'].forEach(function(k){ var b = el(k === 'sure' ? 'dupSure' : 'dupMay'); b.classList.toggle('on', k === t); b.setAttribute('aria-pressed', k === t); });
  el('dupNote').textContent = t === 'sure' ? 'ชื่อเพลงและศิลปินตรงกัน เพลงที่ติ๊กไว้จะถูกลบ' : 'ชื่อเพลงตรงกันแต่ไม่ได้เขียนศิลปินไว้ อาจเป็นคนละคนร้อง ติ๊กเฉพาะที่ต้องการลบ';
  function name(p) { return '<span>' + esc(p.title) + '<small style="display:block">' + esc(p.ch || '') + (p.id.length > 11 ? ' · ตัดจากคลิปรวม' : '') + '</small></span>'; }
  el('dupList').innerHTML = dup[t].map(function(g, i) {
    return '<div class="dup-g" data-g="' + i + '">' + g.keep.map(function(p){ return '<div class="dup-k">' + name(p) + '<small>เก็บไว้</small></div>'; }).join('')
      + g.x.map(function(x){ return '<label><input type="checkbox"' + (x.on ? ' checked' : '') + '>' + name(x.p) + '</label>'; }).join('') + '</div>';
  }).join('');
  el('dupList').scrollTop = 0; dupShow();
}
function dupShow() {
  var w = el('dupQ').value.toLowerCase().split(/\s+/).filter(Boolean), box = el('dupList').children;
  dup[dup.tab].forEach(function(g, i) {
    var t = g.keep.concat(g.x.map(function(x){ return x.p; })).map(function(p){ return p.title + ' ' + p.ch; }).join(' ').toLowerCase();
    g.vis = w.every(function(k){ return t.indexOf(k) >= 0; }); box[i].hidden = !g.vis;
  });
  dupCount();
}
function dupSeen() { return [].concat.apply([], dup[dup.tab].filter(function(g){ return g.vis; }).map(function(g){ return g.x; })); }
function dupCount() {
  var a = dupSeen(), n = dupN('sure', true) + dupN('may', true);
  el('dupAll').textContent = a.length && a.every(function(x){ return x.on; }) ? 'ไม่เลือกทั้งหมด' : 'เลือกทั้งหมด'; el('dupAll').disabled = !a.length;
  el('dupGo').textContent = n ? 'ลบ ' + n.toLocaleString() + ' เพลง' : 'ยังไม่ได้เลือกเพลง'; el('dupGo').disabled = !n;
}
function dupPick() {
  var a = dupSeen(), on = !a.every(function(x){ return x.on; }); a.forEach(function(x){ x.on = on; });
  dup[dup.tab].forEach(function(g, i){ el('dupList').children[i].querySelectorAll('input').forEach(function(c, j){ c.checked = g.x[j].on; }); });
  dupCount();
}
function dupTick(e) {
  var b = e.target.closest('.dup-g'), g = b && dup[dup.tab][b.dataset.g]; if (!g) return;
  g.x[[].indexOf.call(b.querySelectorAll('input'), e.target)].on = e.target.checked; dupCount();
}
function dupDel() {
  var ids = new Set(); dup.sure.concat(dup.may).forEach(function(g){ g.x.forEach(function(x){ if (x.on) ids.add(x.p.id); }); });
  var n = ids.size.toLocaleString(), from = dup.id, cen = dup.cen; el('dupDlg').close(); dup = null;
  if (cen) {
    var c = cenAll().find(function(l){ return l.id === from; }); if (!c || c.drop) return;
    var e = cenEd(from), was = new Set(e.del), add = e.add.filter(function(p){ return ids.has(p.id); });
    e.add = e.add.filter(function(p){ return !ids.has(p.id); });
    var fresh = c.items.filter(function(p){ return ids.has(p.id) && !was.has(p.id); }).map(function(p){ return p.id; }); e.del = e.del.concat(fresh); cenDraft();
    toast('เลือกลบเพลงซ้ำ ' + n + ' เพลงแล้ว กดบันทึกเพื่อลบจริง', 'ok', function() {
      if (!cenBase(from) && !cenDr[from]) return;
      var u = cenEd(from), f = new Set(fresh); u.del = u.del.filter(function(x){ return !f.has(x); }); u.add = u.add.concat(add.filter(function(p){ return !cenHas(u.add, p.id); })); cenDraft();
    });
    return;
  }
  var l = lists.find(function(x){ return x.id === from; }); if (!l) return;
  var cur = l.id === activeId ? curId() : null, gone = l.items.filter(function(p){ return ids.has(p.id) && p.id !== cur; }), old = l.items.map(function(p){ return p.id; });
  var put = function(a){ l.items = a; if (l.id === activeId) { playlist = a; openList(l.id); } else { saveState(); renderPl(); } };
  put(l.items.filter(function(p){ return !ids.has(p.id) || p.id === cur; }));
  toast('ลบเพลงซ้ำ ' + gone.length.toLocaleString() + ' เพลงแล้ว', 'ok', function() {
    l = lists.find(function(x){ return x.id === from; }); if (!l) return;
    var at = new Set(l.items.map(function(p){ return p.id; })), pos = new Map(old.map(function(id, i){ return [id, i]; })), k = function(p){ return pos.has(p.id) ? pos.get(p.id) : 1e9; };
    put(l.items.concat(gone.filter(function(p){ return !at.has(p.id); })).sort(function(a, b){ return k(a) - k(b); }));
  });
}

// ── ซิงก์ playlist ข้ามเครื่อง ──
// แต่ละชุดมีเวลาแก้ล่าสุด (u) · ชุดเดียวกันถูกแก้สองเครื่อง → ใช้ที่แก้ทีหลัง · ชุดที่ลบจำไว้ใน gone
var SYNC_RE = /^[a-hjkmnp-z2-9]{20}$/, syncS = lsGet('yp5_sync', null), gone = lsGet('yp5_gone', {}), listSigs = {};
if (!syncS || !SYNC_RE.test(syncS.code)) syncS = null;
var syncBusy = false, syncAgain = false, syncTimer = null, syncEdits = 0, syncAt = 0, syncErr = '';
function canSync() { return !!window.YP_API; }
function listSig(l) { return l.name + '\n' + (l.s || '') + '\n' + l.items.map(function(p){ return p.id; }).join(); }
function resetSigs() { lists.forEach(sortList); sortNames(lists); listSigs = {}; lists.forEach(function(l){ listSigs[l.id] = listSig(l); }); }
function stampLists() {      // เรียกจาก saveState — หาว่าชุดไหนเปลี่ยนหรือถูกลบ
  var changed = false, ids = {};
  lists.forEach(function(l) {
    var s = listSig(l); ids[l.id] = 1;
    if (listSigs[l.id] !== s) { if (sortList(l)) s = listSig(l); l.u = Date.now(); listSigs[l.id] = s; changed = true; }
  });
  Object.keys(listSigs).forEach(function(id){ if (!ids[id]) { gone[id] = Date.now(); delete listSigs[id]; changed = true; } });
  if (!changed) return;
  sortNames(lists); lsSet('yp5_gone', gone); renderListSelects();
  if (shareId && (reqOn || remKey)) syncReq();
  if (syncS) { syncEdits++; syncS.dirty = true; lsSet('yp5_sync', syncS); syncSoon(1500); }
}
function syncSoon(ms) { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, ms); }
function packLists() {
  return { gone:gone, lists:lists.map(function(l){ return { id:l.id, name:l.name, s:l.s, u:l.u||1, items:l.items.map(function(p){ return { id:p.id, title:p.title, ch:p.ch }; }) }; }) };
}
function mergeLists(data) {      // คืน true ถ้าเครื่องนี้มีอะไรที่บนคลาวด์ยังไม่มี
  var theirs = {}, mine = {}, out = [], ahead = false, g = {}, old = Date.now() - 180*86400000;
  [data.gone||{}, gone].forEach(function(s, k) { Object.keys(s).forEach(function(id){ var t = Number(s[id]); if (t > old) { if (k && !(t <= g[id])) ahead = true; g[id] = Math.max(g[id]||0, t); } }); });
  (Array.isArray(data.lists) ? data.lists : []).forEach(function(l) {
    if (l && typeof l.id === 'string' && l.id) theirs[l.id] = { id:l.id.slice(0,40), name:String(l.name||'รายการเพลง').slice(0,60), s:sortMode(l.s), items:cleanItems(l.items), u:Number(l.u)||1 };
  });
  lists.forEach(function(l) {
    mine[l.id] = 1; var t = theirs[l.id], u = l.u||1;
    if (t && t.u > u) l = t; else if (!t || u > t.u) { if (!(g[l.id] >= u)) ahead = true; }
    if (!(g[l.id] >= (l.u||1))) out.push(l);
  });
  Object.keys(theirs).forEach(function(id){ if (!mine[id]) { if (g[id] >= theirs[id].u) ahead = true; else out.push(theirs[id]); } });
  if (!out.length) { out.push({ id:newId(), name:'รายการเพลง', items:[], u:1 }); }
  gone = g; lsSet('yp5_gone', gone);
  var before = activeList(), sig = before && listSig(before);
  lists = out; resetSigs();
  var now = activeList();
  if (!now) openList(lists[0].id);
  else if (listSig(now) !== sig) openList(now.id);
  else { playlist = now.items; plName = now.name; saveState(); renderListPicker(); }
  return ahead;
}
async function syncPost(body) {
  var r = await fetch(apiUrl('api/sync'), { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
  var d = await r.json(); d.status = r.status;
  if ([200,404,409,413].indexOf(r.status) < 0) throw new Error(r.status);
  return d;
}
async function syncNow() {
  clearTimeout(syncTimer);
  if (!syncS || !canSync()) return;
  if (syncBusy) { syncAgain = true; return; }
  if (dragSrc >= 0 || document.querySelector('.pl-name-inp')) { syncSoon(2000); return; }   // กำลังลากหรือแก้ชื่ออยู่ → รอก่อน
  syncBusy = true; syncAgain = false;
  var s = syncS, edits = syncEdits;
  try {
    var d = await syncPost(s.dirty ? { code:s.code, rev:s.rev, data:packLists() } : { code:s.code, rev:s.rev });
    if (syncS === s) {
      syncErr = d.status === 404 ? 'ไม่พบรหัสนี้แล้ว เลิกซิงก์แล้วสร้างรหัสใหม่' : d.status === 413 ? 'รายการเพลงรวมกันใหญ่เกินกว่าจะซิงก์ได้ ลบชุดที่ไม่ใช้ออก' : '';
      if (!syncErr) {
        s.rev = d.rev; syncAt = Date.now();
        if (d.data) { s.dirty = mergeLists(d.data); syncAgain = syncAgain || s.dirty; }
        else if (edits === syncEdits) s.dirty = false;
        else syncAgain = true;
        lsSet('yp5_sync', s);
      }
    }
  } catch(_) { if (syncS === s) syncErr = 'เชื่อมต่อไม่ได้ จะลองใหม่เอง'; }
  syncBusy = false; renderSync();
  if (syncS) syncSoon(syncAgain && !syncErr ? 100 : 30000);
}
function makeCode() {
  var abc = 'abcdefghjkmnpqrstuvwxyz23456789', out = '';
  while (out.length < 20) crypto.getRandomValues(new Uint8Array(32)).forEach(function(b){ if (b < 248 && out.length < 20) out += abc[b%31]; });
  return out;
}
function showCode(c) { return c.match(/.{5}/g).join('-'); }
async function startSync() {
  var b = el('syncNew'); b.disabled = true;
  try {
    lists.forEach(function(l){ l.u = l.u || Date.now(); });
    var code = makeCode(), d = await syncPost({ code:code, create:true, data:packLists() });
    if (d.status !== 200) throw new Error(d.status);
    syncS = { code:code, rev:d.rev, dirty:false }; lsSet('yp5_sync', syncS); syncErr = ''; syncAt = Date.now(); saveState(); syncSoon(30000);
    toast('เปิดซิงก์แล้ว นำรหัสนี้ไปใส่ในอีกเครื่อง', 'ok');
  } catch(_) { toast('เปิดซิงก์ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่', 'err'); }
  b.disabled = false; renderSync();
}
async function joinSync() {
  var code = el('syncInp').value.toLowerCase().replace(/^.*#sync=/, '').replace(/[^a-z0-9]/g, '');
  if (!SYNC_RE.test(code)) { toast('รหัสไม่ครบหรือมีตัวที่ผิด รหัสมี 20 ตัว', 'err'); el('syncInp').focus(); return; }
  var b = el('syncJoin'); b.disabled = true;
  try {
    var d = await syncPost({ code:code, rev:-1 });
    if (d.status === 404) toast('ไม่พบรหัสนี้ ตรวจว่าพิมพ์ครบทุกตัว', 'err');
    else {
      // playlist ว่างที่แอปสร้างให้ตอนเปิดครั้งแรก ไม่ต้องส่งไปรวม
      if (d.data.lists.length) lists = lists.filter(function(l){ return l.items.length || l.name !== 'Playlist' && l.name !== 'รายการเพลง'; });
      lists.forEach(function(l){ l.u = l.u || Date.now(); });
      syncS = { code:code, rev:d.rev, dirty:false }; syncErr = ''; syncAt = Date.now();
      syncS.dirty = mergeLists(d.data); lsSet('yp5_sync', syncS);
      syncSoon(syncS.dirty ? 100 : 30000);
      toast('เชื่อมแล้ว มีรายการเพลง ' + lists.length + ' ชุด', 'ok');
    }
  } catch(_) { toast('เชื่อมไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่', 'err'); }
  b.disabled = false; renderSync();
}
async function stopSync() {
  if (!await ask('เลิกซิงก์บนเครื่องนี้?\nรายการเพลงในเครื่องนี้ยังอยู่ครบ และเครื่องอื่นยังซิงก์กันต่อได้', 'เลิกซิงก์')) return;
  syncS = null; lsSet('yp5_sync', null); clearTimeout(syncTimer); renderSync();
}
function copySync() {
  navigator.clipboard.writeText(new URL('#sync=' + syncS.code, location.href.split('#')[0]).href)
    .then(function(){ toast('คัดลอกลิงก์แล้ว เปิดในอีกเครื่องได้เลย', 'ok'); }, function(){ toast('คัดลอกไม่ได้ ใช้รหัสแทน', 'err'); });
}
function renderSync() {
  el('syncNo').hidden = canSync();
  el('syncOff').hidden = !canSync() || !!syncS;
  el('syncOn').hidden = !canSync() || !syncS;
  if (!syncS) return;
  el('syncCode').textContent = showCode(syncS.code);
  el('syncSt').textContent = syncErr || (syncS.dirty ? 'กำลังส่งการเปลี่ยนแปลง...' : syncAt ? 'ตรงกันแล้ว เมื่อ ' + new Date(syncAt).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'}) : 'กำลังตรวจ...');
  el('syncSt').className = syncErr ? 'sync-err' : '';
}

// ── playlist กลาง (ทุกคนที่เปิดเว็บเห็นชุดเดียวกัน แก้ได้เมื่อมีรหัส) ──
// เพิ่ม/ลบได้อิสระ เก็บเป็นรายการรอบันทึกในเครื่องก่อน แล้วถามรหัสตอนกดบันทึก
// มีได้หลายชุด · cenL = ชุดที่บันทึกแล้ว · cenDr = สิ่งที่แก้แต่ยังไม่บันทึก แยกตามชุด {name, made, drop, add:[เพลง], del:[id]}
var cenKey = lsGet('yp5_cenkey', '') || ssKey(), cenAt = 0, cenBusy = false, CEN_STEP = 5000, cenV = 0, cenL = [], cenNo = null, NOT_ID = 'notsong', cenDr = {}, cenSel = lsGet('yp5_censel', '') || '';
var CEN_ERR = { key:'รหัสไม่ถูกต้อง ลองใส่อีกครั้ง', nokey:'ยังไม่ได้ตั้งรหัสเพลงทั้งหมดใน Cloudflare', busy:'ใส่รหัสผิดหลายครั้ง รอ 1 นาทีแล้วลองใหม่', full:'เพลงทั้งหมดเก็บได้รวม 200,000 เพลง ลบเพลงที่ไม่ใช้ก่อน', lists:'มีชุดเพลงได้ไม่เกิน 50 ชุด ลบชุดที่ไม่ใช้ก่อน', big:'เพลงที่รอบันทึกมากเกินไป เอาออกบางส่วนแล้วบันทึกทีละรอบ' };
// cenNo = ชุด "ไม่ใช่เพลง" แยกจาก cenL → ไม่ขึ้นในผลค้นหา ศิลปิน สุ่ม และหน้าแรก · ยังอยู่ใน cenAll จึงไม่ถูกนำเข้าซ้ำ
function isNot(id) {
  if (!cenNo || !cenNo.items.length) return false;
  return cenHas(cenNo.items, id) || id.length > 11 && cenHas(cenNo.items, vidOf(id));
}
function cenBase(id) { return id === NOT_ID ? cenNo : cenL.find(function(l){ return l.id === id; }); }
function cenEd(id) { return cenDr[id] || (cenDr[id] = { add:[], del:[] }); }
// ทุกชุดตามที่จะเป็นหลังบันทึก
function cenAll() {
  function row(l){ var d = cenDr[l.id] || {}; return { id:l.id, name:d.name || l.name, items:l.items, add:d.add || [], del:d.del || [], drop:!!d.drop }; }
  var a = cenL.map(row);
  Object.keys(cenDr).forEach(function(id){ if (!cenBase(id)) a.push({ id:id, name:cenDr[id].name, items:[], add:cenDr[id].add, del:[], drop:false }); });
  return sortNames(a).concat(cenNo ? [row(cenNo)] : []);
}
function cenCur() { var a = cenAll(); return a.find(function(l){ return l.id === cenSel; }) || a[0] || null; }
// เพลงกลางมีได้ถึง 200,000 เพลง → จำชุดรหัสและชื่อตัวพิมพ์เล็กของแต่ละรายการไว้ ไม่ไล่หาใหม่ทุกครั้ง
var cenIds = new WeakMap(), cenLow = new WeakMap();
function cenHas(a, id) {
  if (a.length < 40) return a.some(function(p){ return p.id === id; });
  var s = cenIds.get(a); if (!s || s.n !== a.length) cenIds.set(a, s = { n:a.length, at:new Set(a.map(function(p){ return p.id; })) });
  return s.at.has(id);
}
function lowOf(a) { var s = cenLow.get(a); if (!s || s.length !== a.length) cenLow.set(a, s = a.map(function(p){ return YPA.am((p.title + ' ' + p.ch).toLowerCase()); })); return s; }
function cenSlim(a) { return a.map(function(p){ return { id:p.id, title:p.title, ch:p.ch }; }); }
function cenCount() {      // จำนวนสิ่งที่ยังไม่บันทึก
  var c = { add:0, del:0, made:0, name:0, drop:0, n:0 };
  Object.keys(cenDr).forEach(function(id) {
    var d = cenDr[id], b = cenBase(id);
    if (d.drop) { c.drop++; return; }
    c.add += d.add.length; c.del += d.del.length; if (!b) { c.made++; if (d.add.length) c.n--; } else if (d.name) c.name++;
  });
  c.n += c.add + c.del + c.made + c.name + c.drop; return c;
}
// ตัดสิ่งที่ตรงกับของจริงแล้วออกจากรายการรอบันทึก แล้ววาดใหม่
function cenDraft() {
  Object.keys(cenDr).forEach(function(id) {
    var d = cenDr[id], b = cenBase(id);
    if (!b) { if (d.drop || (!d.made && !d.add.length)) delete cenDr[id]; else { d.made = true; d.del = []; d.name = d.name || 'ชุดใหม่'; } return; }
    d.made = false;
    if (d.add.length || d.del.length) {
      if (d.add.some(function(p){ return cenHas(b.items, p.id); })) d.add = d.add.filter(function(p){ return !cenHas(b.items, p.id); });
      d.del = d.del.filter(function(x){ return cenHas(b.items, x); });
    }
    if (d.name === b.name) delete d.name;
    if (!d.drop && !d.name && !d.add.length && !d.del.length) delete cenDr[id];
  });
  cenKeep(); renderCen();
}
// ── ที่เก็บในเครื่อง (IndexedDB) — localStorage เก็บได้ราว 5 ล้านตัวอักษร ไม่พอสำหรับเพลงกลาง ──
// 'cen' = { v, lists:[{id,name,c}] } · 'c<เลขส่วน>' = { ver, items } · 'draft' = รายการรอบันทึก
var kvP = null;
function kvDb() {
  return kvP || (kvP = new Promise(function(ok, no) {
    var r = indexedDB.open('youplay', 1);
    r.onupgradeneeded = function(){ r.result.createObjectStore('kv'); };
    r.onsuccess = function(){ ok(r.result); }; r.onerror = r.onblocked = function(){ no(r.error || new Error('blocked')); };
  }));
}
async function kvGet(keys) {
  var s = (await kvDb()).transaction('kv').objectStore('kv');
  return Promise.all(keys.map(function(k){ return new Promise(function(ok, no){ var r = s.get(k); r.onsuccess = function(){ ok(r.result); }; r.onerror = function(){ no(r.error); }; }); }));
}
async function kvPut(put, del) {
  var t = (await kvDb()).transaction('kv', 'readwrite'), s = t.objectStore('kv');
  Object.keys(put).forEach(function(k){ s.put(put[k], k); }); (del || []).forEach(function(k){ s.delete(k); });
  return new Promise(function(ok, no){ t.oncomplete = ok; t.onerror = t.onabort = function(){ no(t.error); }; });
}
var keepBusy = false, keepAgain = false, keepBad = false;
async function cenKeep() {      // เก็บรายการรอบันทึก · เขียนทีละครั้ง แก้ระหว่างเขียน → เขียนล่าสุดอีกรอบ
  if (keepBusy) { keepAgain = true; return; }
  keepBusy = true;
  do {
    keepAgain = false;
    var s = {}; Object.keys(cenDr).forEach(function(id){ s[id] = Object.assign({}, cenDr[id], { add:cenSlim(cenDr[id].add) }); });
    try { await kvPut({ draft:{ lists:s } }); localStorage.removeItem('yp5_cendraft'); keepBad = false; }
    catch(_) { if (!lsSet('yp5_cendraft', { lists:s }) && !keepBad) { keepBad = true; toast('เครื่องนี้เก็บรายการรอบันทึกไม่ได้ กดบันทึกเพลงทั้งหมดก่อนปิดหน้านี้', 'err'); } }
  } while (keepAgain);
  keepBusy = false;
}
function cenClean(a) { return (Array.isArray(a) ? a : []).filter(function(l){ return l && /^[a-z0-9]{1,24}$/.test(l.id); }).map(function(l){ return { id:l.id, name:String(l.name || 'ชุดใหม่'), items:cleanItems(l.items) }; }); }
var cenAl = {};      // ชื่อศิลปินที่รวมไว้ { รหัส: ชื่อที่ถูกต้อง | '' = ไม่ใช่ศิลปิน }
var cenReady = false, cenC = new Map();      // cenC = เลขส่วน → { ver, items }
async function cenInit() {
  var c = lsGet('yp5_cen', null), d = lsGet('yp5_cendraft', null), k = [];      // มีใน localStorage = จากรุ่นก่อน หรือเครื่องที่ใช้ IndexedDB ไม่ได้
  try {
    k = await kvGet(['cen', 'draft']);
    if (k[0]) {
      var ids = [].concat.apply([], k[0].lists.map(function(l){ return l.c.map(function(p){ return p[0]; }); }));
      (await kvGet(ids.map(function(i){ return 'c' + i; }))).forEach(function(p, i){ if (p) cenC.set(ids[i], { ver:p.ver, items:cleanItems(p.items) }); });
      if (!cenBuild(k[0])) k[0] = null;
    }
  } catch(_) {}
  if (!k[0] && c) { cenV = -1; cenL = sortNames(cenClean(c.lists)); }      // ใช้ของเดิมไปก่อนจนกว่าจะโหลดแบบใหม่
  d = d || k[1] || {}; var s = d.lists || {};
  if (Array.isArray(d.add) && d.add.length) s = { main:{ name:'ชุดใหม่', made:true, add:d.add } };      // รายการรอบันทึกจากรุ่นที่มีชุดเดียว
  Object.keys(s).forEach(function(id) {
    var x = s[id]; if (!x || !/^[a-z0-9]{1,24}$/.test(id)) return;
    cenDr[id] = { add:cleanItems(x.add), del:Array.isArray(x.del) ? x.del : [], made:!!x.made, drop:!!x.drop };
    if (x.name) cenDr[id].name = String(x.name);
  });
  cenReady = true; cenShow(); return cenLoad();
}
// เปิดครั้งแรกในเครื่องนี้ → รอเพลงกลางมาก่อน (ไม่เกิน 4 วินาที) จะได้ไม่ค้น YouTube โดยไม่จำเป็น
var cenBoot = null;
function cenSoon() { return cenBoot && !cenL.length ? Promise.race([cenBoot, new Promise(function(ok){ setTimeout(ok, 4000); })]) : Promise.resolve(); }
function cenShow() { cenDraft(); renderListSelects(); renderHome(); if (!el('searchArea').hidden) renderFound(); }
// ประกอบแต่ละชุดจากส่วนย่อย · คืน false ถ้ายังมีส่วนที่ขาด
function cenBuild(d) {
  if (!d.lists.every(function(l){ return l.c.every(function(p){ var h = cenC.get(p[0]); return h && h.ver === p[1]; }); })) return false;
  YPA.alias(d.al); cenAl = d.al || {};
  var old = {}; cenL.concat(cenNo || []).forEach(function(l){ if (l.k) old[l.id] = l; });
  cenL = d.lists.map(function(l) {
    var k = JSON.stringify(l.c), o = old[l.id];
    return { id:l.id, name:l.name, k:k, items:o && o.k === k ? o.items : [].concat.apply([], l.c.map(function(p){ return cenC.get(p[0]).items; })) };
  });
  cenNo = cenL.find(function(l){ return l.id === NOT_ID; }) || null; if (cenNo) cenL = cenL.filter(function(l){ return l !== cenNo; });
  sortNames(cenL); cenV = d.v; return true;
}
async function cenGet(q) { var r = await fetch(apiUrl('api/central?' + q)); if (!r.ok) throw new Error(r.status); return r.json(); }
// โหลดเฉพาะส่วนที่เปลี่ยน · มีคนบันทึกแทรกระหว่างโหลด → อ่านรายการส่วนใหม่แล้วโหลดเฉพาะที่ขาด
var cenQueue = Promise.resolve();
function cenPull() { return cenQueue = cenQueue.catch(function(){}).then(cenPullNow); }      // ทีละครั้ง ของเก่าจะได้ไม่ทับของใหม่
async function cenPullNow() {
  for (var t = 0; t < 4; t++) {
    var d = await cenGet('i=1&v=' + (cenV > 0 ? cenV : ''));
    if (!Array.isArray(d.lists)) return;                                      // ไม่มีอะไรเปลี่ยน
    var all = [].concat.apply([], d.lists.map(function(l){ return l.c; })), need = all.filter(function(p){ var h = cenC.get(p[0]); return !h || h.ver !== p[1]; }), put = { cen:d }, jobs = [];
    for (var i = 0; i < need.length; i += 10) jobs.push(need.slice(i, i+10).map(function(p){ return p[0]; }).join());
    await Promise.all([0,1,2].map(async function() {
      while (jobs.length) {
        var c = (await cenGet('c=' + jobs.shift())).c;
        Object.keys(c).forEach(function(id){ var a = cleanItems(c[id][1]); cenC.set(+id, { ver:c[id][0], items:a }); put['c' + id] = { ver:c[id][0], items:cenSlim(a) }; });
      }
    }));
    if (!cenBuild(d)) continue;
    var live = new Set(all.map(function(p){ return p[0]; })), del = [];
    cenC.forEach(function(_, id){ if (!live.has(id)) { cenC.delete(id); del.push('c' + id); } });
    kvPut(put, del).then(function(){ localStorage.removeItem('yp5_cen'); }, function(){});      // เก็บไม่ได้ → ครั้งหน้าโหลดใหม่
    cenShow(); return;
  }
  throw new Error('busy');
}
async function cenLoad() {
  if (!canSync() || !cenReady || cenBusy || Date.now() - cenAt < 60000) return;
  cenAt = Date.now();
  try { await cenPull(); } catch(_) { cenAt = 0; }
}
function cenMatch(raw) {
  var w = raw.toLowerCase().split(/\s+/).filter(Boolean);
  return function(p){ var t = (p.title + ' ' + p.ch).toLowerCase(); return w.every(function(x){ return t.indexOf(x) >= 0; }); };
}
// หาจากทุกชุดกลาง → [{item, names}] ไม่รวมเพลงที่มีใน playlist ของตัวเองแล้ว
function findCentral(raw) {
  var at = new Map(), out = [], w = YPA.am(raw.toLowerCase()).split(/\s+/).filter(Boolean), art = findArtKey();
  if (!w.length || isYtUrl(raw)) return out;
  lists.forEach(function(l){ l.items.forEach(function(p){ at.set(p.id, null); }); });
  cenL.forEach(function(l){ var low = lowOf(l.items); l.items.forEach(function(p, i) {
    if (art) { if (!art.ids.has(p.id)) return; }
    else for (var j = 0; j < w.length; j++) if (low[i].indexOf(w[j]) < 0) return;
    var h = at.get(p.id);
    if (h) h.names.push(l.name); else if (h !== null) { h = { item:p, names:[l.name] }; at.set(p.id, h); out.push(h); }
  }); });
  return out;
}
// ── คำค้นเป็นชื่อศิลปินหรือชื่อเพลง ── ชื่อคลิปมีทั้ง "เพลง - ศิลปิน" และ "ศิลปิน - เพลง" จึงดูจากเพลงทั้งหมด:
// ส่วนที่จับคู่กับชื่ออื่นหลายชื่อกว่า = ศิลปิน · ช่องที่เขียนแบบเดียวกันเสมอ → ใช้ตำแหน่งประจำของช่องนั้น
var artSeg = new WeakMap(), artN = null, artPos = null, artSig = '';
function artSplit(p) {      // → [ส่วนแรก, ส่วนที่สอง] (ดู artist.js)
  var a = artSeg.get(p); if (a && a.t === p.title) return a;
  a = YPA.split(p.title); a.t = p.title; artSeg.set(p, a); return a;
}
function artNames(x) { return YPA.names(x); }
function artBuild() {
  var sig = cenV + '|' + cenL.length + '|' + lists.reduce(function(n, l){ return n + l.items.length; }, 0); if (artN && sig === artSig) return;
  artSig = sig; artN = new Map(); artPos = new Map(); var seen = new Set(), all = [], at = new Set();
  cenL.concat(lists).forEach(function(l){ l.items.forEach(function(p) {
    if (at.has(p.id)) return; at.add(p.id); var a = artSplit(p); if (a.length < 2) return; all.push(p);
    [0, 1].forEach(function(i){ var k = a[i] + '\n' + a[1-i]; if (seen.has(k)) return; seen.add(k); artNames(a[i]).forEach(function(n){ artN.set(n, (artN.get(n) || 0) + 1); }); });
  }); });
  if (Object.keys(cenAl).some(function(k){ return !cenAl[k]; })) artN.forEach(function(_, n){ if (!YPA.key(n)) artN.delete(n); });      // ระบุไว้ว่าไม่ใช่ศิลปิน
  all.forEach(function(p) {
    var a = artSplit(p); if (a.fix) return;      // รู้ฝั่งแน่อยู่แล้ว ไม่ได้บอกว่าช่องนี้ปกติเขียนแบบไหน
    var x = artScore(a[0]), y = artScore(a[1]); if (x === y || Math.max(x, y) < 3) return;
    var c = artPos.get(p.ch); if (!c) artPos.set(p.ch, c = [0, 0]); c[x > y ? 0 : 1]++;
  });
}
function artScore(x) { return artNames(x).reduce(function(n, k){ return Math.max(n, artN.get(k) || 0); }, 0); }
function artSide(p, a, me) {      // ส่วนที่ me เป็นศิลปิน (ไม่ใช่ชื่อเพลง) ใช่ไหม
  if (a.fix) return me === 1;
  var x = artScore(a[me]), y = artScore(a[1-me]), c = artPos.get(p.ch), n = c ? c[0] + c[1] : 0, ch = p.ch.toLowerCase(), u = ch.indexOf(a[me]) >= 0, v = ch.indexOf(a[1-me]) >= 0;
  if (u !== v) return u;
  if (Math.max(x, y) >= 20 && Math.min(x, y) * 5 <= Math.max(x, y)) return x > y;
  if (n >= 10 && Math.max(c[0], c[1]) >= n * .85) return me === (c[0] > c[1] ? 0 : 1);
  return x === y ? me === 1 : x > y;
}
function artHit(p, w) {      // w = คำค้นแยกคำ ตัวพิมพ์เล็ก
  function has(t) { return w.every(function(x){ return t.indexOf(x) >= 0; }); }
  var f = YPA.am(YPA.feat(p.title)); if (has(p.ch.toLowerCase()) || (f && has(f))) return true;
  var a = artSplit(p), i = has(a[0] || ''), j = has(a[1] || ''), q = w.join(' ');
  if (a.length < 2) return i && a[0].endsWith(' ' + q) && artScore(q) >= 15;      // "10 ความรัก Bodyslam"
  if (!i && !j) return false;
  return i && j ? true : artSide(p, a, i ? 0 : 1);
}
// ── รายชื่อศิลปินทั้งหมด ── [{ k:รหัส, name, n:จำนวนเพลง, kar:คาราโอเกะ }] เรียงตามชื่อ
var artEvery = [];      // ทุกชื่อที่น่าจะเป็นศิลปิน รวมคนที่มีไม่ถึง 3 เพลง (ใช้ตอนรวมชื่อ)
var artL = null, artLSig = '';
var ART_NO = /^[\d\s.]+$|^.$|official|karaoke|คาราโอเก|รวม(ศิลปิน|เพลง|ดาว|นักร้อง|ฮิต)|ศิลปิน|เพลง|อัลบั้ม|ต้นฉบับ|version|เวอร์ชั่?น|\b(mv|ep|live|audio|lyrics?|original|master|cover|remix|teaser|ost|vol|album|full|hd|4k|instrumental|music video|sound|music|records?)\b|ละคร|ซีรีส์|คอนเสิร์ต|ชุดที่|ซาวด์|ดนตรี|คีย์|ตอนที่|#/i;
function artList() {
  artBuild(); if (artL && artLSig === artSig) return artL;
  var by = new Map(), at = new Set(), pick = new Map();
  cenL.concat(lists).forEach(function(l){ if (!/คั่น/.test(l.name)) l.items.forEach(function(p) {
    if (at.has(p.id)) return; at.add(p.id);
    var a = artSplit(p), kar = findIsKar(p) ? 1 : 0, f = YPA.feat(p.title);
    var side = a.length > 1 ? artSide(p, a, 1) ? 1 : 0 : 1, more = a.more ? [].concat.apply([], a.more.map(artNames)).map(YPA.key) : [], in2 = a.more && [].concat(artNames(a[0]), artNames(a[1])).map(YPA.key);
    YPA.keys(p.title).forEach(function(k){ var e = by.get(k); if (!e) by.set(k, e = { k:k, n:0, kar:0, ids:new Set() }); if (!(more.indexOf(k) >= 0 && in2.indexOf(k) < 0)) e.n++; e.kar += kar; e.ids.add(p.id); });
    if (a.length < 2 && !f) return;
    var T = YPA.am(p.title), low = T.toLowerCase();
    (a.length > 1 ? artNames(a[side]) : []).concat(f ? artNames(f) : []).forEach(function(n) {
      var k = YPA.key(n); if (!k) return; var i = low.indexOf(n), t = YPA.bare(i < 0 ? n : T.slice(i, i + n.length)), c = pick.get(k); if (!c) pick.set(k, c = { n:0, as:{}, ex:p });
      c.n++; c.as[t] = (c.as[t] || 0) + 1;
    });
  }); });
  artL = []; artEvery = []; artLSig = artSig;
  pick.forEach(function(c, k) {
    var e = by.get(k); var fix = YPA.nameOf(k); if (!e || (!fix && c.n * 2 < e.n) || k.length < 2) return;      // ส่วนใหญ่เป็นชื่อเพลง → ไม่ใช่ศิลปิน
    e.n = e.ids.size;
    e.ex = c.ex; e.name = fix || Object.keys(c.as).sort(function(x, y){ return c.as[y] - c.as[x]; })[0].replace(/(\s*(อาร์\s*สยาม|rsiam)|\s+(karaoke|คาราโอเกะ|ต้นฉบับเดิม|original|music video|mv))+\s*$/i, '');
    if (!fix && (e.name.length > 40 || ART_NO.test(e.name))) return;
    artEvery.push(e); if (fix || c.n >= 3) artL.push(e);
  });
  sortNames(artL.forEach(function(e){ e.id = e.k; }) || artL);
  return artL;
}
var artQ = '', artC = new Map();
function findIsArt(p) {
  var x = findArtKey(); if (x) return x.ids.has(p.id) || YPA.keys(p.title).indexOf(x.k) >= 0;      // เลือกจากรายชื่อศิลปิน → ตรงชื่อเท่านั้น
  artBuild(); var q = findText + '\n' + artSig; if (q !== artQ) { artQ = q; artC = new Map(); }
  var r = artC.get(p.id); if (r === undefined) artC.set(p.id, r = artHit(p, YPA.am(findText.toLowerCase()).split(/\s+/).filter(Boolean)));
  return r;
}
// ผลค้นหาที่มาจาก playlist กลาง
function cenRow(h) {
  var item = h.item, d = document.createElement('div'), has = playlist.some(function(p){ return p.id === item.id; }); d.className = 'pf-row';
  d.innerHTML = '<img src="' + item.thumb + '" alt="" loading="lazy"><div><div class="q-singer" title="' + esc(item.title) + '">' + esc(item.title) + '</div><div class="q-song">🎶 ' + esc(h.names.join(', ')) + '</div></div>'
    + '<button class="btn-sm cen-play">▶ เล่น</button><button class="btn-sm">' + (has ? '✓ เพิ่มแล้ว' : '+ เพิ่ม') + '</button><button class="btn-sm">🎤 เข้าคิว</button>' + (canSync() ? '<button class="micbtn nm-b" title="แก้หมวด ชื่อเพลง และศิลปิน">✏️</button>' : '');
  var b = d.querySelectorAll('button:not(.cen-play)'), pl = d.querySelector('.cen-play'); pl.setAttribute('aria-label', 'เล่นทันที: ' + item.title); pl.onclick = function(){ playOne(item); };
  if (b[2]) { b[2].setAttribute('aria-label', 'แก้หมวด ชื่อเพลง และศิลปิน: ' + item.title); b[2].onclick = function(){ openMove(item); }; }
  b[0].disabled = has;
  b[0].setAttribute('aria-label', 'เพิ่มเข้ารายการเพลง: ' + item.title); b[1].setAttribute('aria-label', 'เข้าคิวร้อง: ' + item.title);
  b[0].onclick = function(){ if (addToPl(item)) addQueueCard(item); };
  b[1].onclick = function(){ askSinger({ item:item }); };
  return d;
}
// ปุ่ม 🎶 ที่เพลงต่างๆ — กดเพื่อใส่ในรายการรอบันทึก กดซ้ำเพื่อเอาออก
function cenBtn(item) {
  var b = document.createElement('button'); b.className = 'micbtn cenb'; b.textContent = '🎶'; b.dataset.cen = item.id; b.dataset.t = item.title;
  b.onclick = function(e) {
    e.stopPropagation(); if (!cenReady) return;
    var l = cenCur();
    if (l && l.drop) { toast('ชุด "' + l.name + '" กำลังจะถูกลบ เลือกชุดอื่นในแท็บ 🎶 เพลงทั้งหมดก่อน', 'err'); return; }
    if (!l) l = cenMake('ชุดใหม่');
    if (cenHas(l.items, item.id)) { toast('เพลงนี้อยู่ในเพลงทั้งหมด ชุด "' + l.name + '" แล้ว'); return; }
    var d = cenEd(l.id);
    if (cenHas(d.add, item.id)) d.add = d.add.filter(function(p){ return p.id !== item.id; });
    else { d.add.push(cleanItems([item])[0]); toast('รอบันทึกในเพลงทั้งหมด ชุด "' + l.name + '" กดบันทึกได้ที่แท็บ 🎶 เพลงทั้งหมด', 'ok'); }
    cenDraft();
  };
  cenBtnState(b, cenCur()); return b;
}
function cenBtnState(b, l) {
  var id = b.dataset.cen, inn = !!l && cenHas(l.items, id), w = !!l && !inn && cenHas(l.add, id), n = l ? ' ชุด "' + l.name + '"' : '';
  b.classList.toggle('in', inn); b.classList.toggle('wait', w); b.setAttribute('aria-pressed', w);
  b.title = inn ? 'อยู่ในเพลงทั้งหมด' + n + ' แล้ว' : w ? 'รอบันทึก — กดเพื่อเอาออก' : 'เพิ่มเข้าเพลงทั้งหมด' + n;
  b.setAttribute('aria-label', b.title + ': ' + b.dataset.t);
}
function cenOpen(id) { cenSel = id; lsSet('yp5_censel', id); el('cenQ').value = ''; renderCen(); el('cenList').scrollTop = 0; }
function cenFree(name, except) {
  var a = cenAll(), n = name, i = 2;
  while (a.some(function(l){ return l.id !== except && l.name === n; })) n = name + ' (' + (i++) + ')';
  return n;
}
function cenMake(name) {
  var id = cenAll().length ? newId() : 'main', d = cenEd(id);
  d.made = true; d.name = cenFree(name); cenOpen(id); cenDraft(); return cenCur();
}
// สร้างชุดใหม่ / เปลี่ยนชื่อ — พิมพ์ชื่อตรงช่องเลือกชุดได้เลย
function cenName(isNew) {
  var box = el('cenNameBox'), sel = el('cenSelect'), l = cenCur(), off = false;
  if (box.querySelector('input') || (!isNew && !l)) return;
  var inp = document.createElement('input');
  inp.className = 'pl-name-inp'; inp.maxLength = 40; inp.value = isNew ? '' : l.name; inp.placeholder = 'ชื่อชุดเพลง เช่น ลูกทุ่ง';
  inp.setAttribute('aria-label', isNew ? 'ชื่อชุดเพลงใหม่' : 'ชื่อชุดเพลง');
  sel.style.display = 'none'; box.appendChild(inp); inp.focus(); inp.select();
  inp.onblur = function() {
    var name = inp.value.trim(); inp.remove(); sel.style.display = '';
    if (off || !name) return;
    if (isNew) cenMake(name); else if (name !== l.name) { cenEd(l.id).name = cenFree(name, l.id); cenDraft(); }
  };
  inp.onkeydown = function(e){ if (e.key === 'Enter') inp.blur(); if (e.key === 'Escape') { off = true; inp.blur(); } };
}
async function cenDropList() {      // ชุดที่บันทึกแล้วจะลบจริงเมื่อกดบันทึก
  var l = cenCur(); if (!l) return;
  if (!cenBase(l.id)) { if (l.add.length && !await ask('ลบชุด "' + l.name + '" ที่ยังไม่บันทึก?\n' + l.add.length.toLocaleString() + ' เพลง', 'ลบชุด', true)) return; delete cenDr[l.id]; }
  else if (l.drop) cenDr[l.id].drop = false; else cenEd(l.id).drop = true;
  cenDraft();
}
function cenCopy() {
  var l = cenCur(), a = l ? l.items.concat(l.add) : [];
  if (!a.length) { toast('ชุดนี้ยังไม่มีเพลง'); return; }
  addList(l.name, cleanItems(a)); showTab('pl'); toast('คัดลอกมาเป็นรายการเพลง "' + plName + '" ' + a.length.toLocaleString() + ' เพลงแล้ว', 'ok');
}
function cenAddAll() {
  if (!playlist.length) { toast('รายการเพลงนี้ยังไม่มีเพลง'); return; }
  var l = cenCur() || cenMake(plName);
  var at = new Set(l.items.concat(l.add).map(function(p){ return p.id; })), add = playlist.filter(function(p){ return !at.has(p.id); });
  if (!add.length) { toast('ทุกเพลงใน "' + plName + '" อยู่ในชุดเพลงนี้แล้ว'); return; }
  var d = cenEd(l.id); d.add = d.add.concat(cleanItems(add)); cenDraft();
}
function cenReset() { cenDr = {}; cenDraft(); }
// เพลงในชุดที่เลือก ตามลำดับและคำค้นที่แสดงอยู่
function cenShown(l) { var all = l ? cenSorted(l.add).concat(cenSorted(l.items)) : [], q = el('cenQ').value.trim(); return { all:all, hit:q ? all.filter(cenMatch(q)) : all, q:q }; }
async function cenPlayAll() {
  var l = cenCur(); if (!l || l.drop) return;
  var x = cenShown(l), off = new Set(l.del), a = x.hit.filter(function(p){ return !off.has(p.id); });
  if (!a.length || !await playAllOk(l.name + (x.q ? ' · ' + x.q : ''), a.length)) return;
  runSet = { id:l.id, items:a, i:0 }; runPlay(0);
}
function renderCen() {
  var l = cenCur(), c = cenCount();
  document.querySelectorAll('.cenb').forEach(function(b){ cenBtnState(b, l); });
  renderNowCat();
  el('tabC').hidden = !cenReady;
  el('tabC').innerHTML = '<span class="ti">🎶 </span>เพลงทั้งหมด' + (c.n ? ' •' + c.n : '');
  if (el('paneC').hidden) return;
  srcCount();
  el('cenSelect').innerHTML = cenAll().map(function(x){ return '<option value="' + esc(x.id) + '">' + esc(x.name) + ' (' + (x.items.length + x.add.length - x.del.length).toLocaleString() + ')' + (x.drop ? ' — จะลบ' : cenBase(x.id) ? '' : ' — ใหม่') + '</option>'; }).join('') || '<option value="">ยังไม่มีชุดเพลง</option>';
  if (l) el('cenSelect').value = l.id;
  el('cenSort').value = cenOrd.slice(0,3) === 'mix' ? 'mix' : cenOrd; el('cenDup').disabled = !l || l.drop;
  el('cenRen').disabled = !l || l.drop; el('cenCopy').disabled = el('cenDel').disabled = !l;
  el('cenDel').textContent = l && l.drop ? '↩' : '🗑'; el('cenDel').title = l && l.drop ? 'ไม่ลบชุดนี้แล้ว' : 'ลบชุดเพลงนี้'; el('cenDel').setAttribute('aria-label', el('cenDel').title);
  el('cenBar').hidden = !c.n;
  el('cenWait').textContent = 'ยังไม่บันทึก: ' + [['ชุดใหม่ ', c.made, ' ชุด'], ['เพิ่ม ', c.add.toLocaleString(), ' เพลง', c.add], ['ลบ ', c.del.toLocaleString(), ' เพลง', c.del], ['เปลี่ยนชื่อ ', c.name, ' ชุด'], ['ลบ ', c.drop, ' ชุด']].filter(function(x){ return x.length > 3 ? x[3] : x[1]; }).map(function(x){ return x.slice(0,3).join(''); }).join(' · ');
  el('cenAll').textContent = '+ เพิ่มทั้งชุด "' + plName + '" (' + playlist.length.toLocaleString() + ')'; el('cenAll').disabled = !!l && l.drop;
  el('cenForget').hidden = !cenKey;
  var box = el('cenList'), top = box.scrollTop, x = cenShown(l), all = x.all, hit = x.hit;
  el('cenPlay').disabled = !hit.length || l.drop; el('cenMix').disabled = all.length < 2; el('cenPlay').title = x.q ? 'เล่นเพลงที่หาเจอทั้งหมด ' + hit.length.toLocaleString() + ' เพลง' : 'เล่นชุดนี้ตั้งแต่เพลงแรกจนจบ';
  box.innerHTML = hit.length ? '' : '<div class="pl-empty"><span style="font-size:36px">🎶</span><span>'
    + (all.length ? 'ไม่พบเพลงนี้ในชุดนี้' : 'เพลงในแท็บนี้ทุกคนเห็นร่วมกัน<br>ไปที่แท็บรายการเพลงแล้วกด 🎶 ที่เพลง<br>หรือกดเพิ่มทั้งชุดด้านบน') + '</span></div>';
  hit.slice(0,200).forEach(function(p) {
    var wait = cenHas(l.add, p.id), del = l.drop || l.del.indexOf(p.id) >= 0, has = playlist.some(function(x){ return x.id === p.id; }), d = document.createElement('div');
    d.className = 'pl-item c-item' + (del ? ' del' : '');
    d.innerHTML = '<div class="pl-thumb"><img src="' + p.thumb + '" alt="" loading="lazy"></div><div class="pl-info"><div class="pl-title" title="' + esc(p.title) + '">' + esc(p.title) + '</div>'
      + (wait || del ? '<div class="c-tag">' + (del ? 'จะลบเมื่อบันทึก' : 'รอบันทึก') + '</div>' : '<div class="pl-ch">' + esc(p.ch) + '</div>') + '</div><div class="pl-two"></div>';
    var two = d.querySelector('.pl-two');
    function btn(t, label, fn, into) { var b = document.createElement('button'); b.className = 'micbtn'; b.textContent = t; b.title = label; b.setAttribute('aria-label', label + ': ' + p.title); b.onclick = fn; into.appendChild(b); return b; }
    if (l.id === NOT_ID) btn('🏷️', 'เป็นเพลง: ย้ายกลับไปหมวดเพลง', function(){ openMove(p); }, two);
    else btn('🎤', 'เพิ่มเข้าคิวร้อง', function(){ askSinger({ item:p }); }, two);
    if (!has) btn('+', 'เพิ่มเข้ารายการเพลงของฉัน', function(){ if (addToPl(p)) addQueueCard(p); }, two).style.color = 'var(--txt)';
    if (!l.drop) btn(del ? '↩' : '✕', wait ? 'เอาออกจากรายการรอบันทึก' : del ? 'ไม่ลบแล้ว' : 'ลบออกจากชุดเพลงนี้', function() {
      var e = cenEd(l.id);
      if (wait) e.add = e.add.filter(function(x){ return x.id !== p.id; });
      else if (del) e.del = e.del.filter(function(x){ return x !== p.id; });
      else e.del.push(p.id);
      cenDraft();
    }, d).style.color = 'var(--txt)';
    box.appendChild(d);
  });
  if (hit.length > 200) box.insertAdjacentHTML('beforeend', '<div class="pl-empty">แสดง 200 เพลงแรก พิมพ์ชื่อเพื่อหาต่อ</div>');
  box.scrollTop = top;
}
function cenSave() {
  if (cenKey) { cenCommit(cenKey); return; }
  el('cenPw').value = ''; el('cenPwErr').textContent = ''; el('cenRem').checked = false;
  el('cenPwSum').textContent = el('cenWait').textContent.replace('ยังไม่บันทึก: ', '') + ' — ทุกคนจะเห็นการเปลี่ยนแปลงนี้';
  el('cenPwDlg').showModal(); el('cenPw').focus();
}
async function cenPwOk() {
  var k = el('cenPw').value.trim();
  if (!k) { el('cenPwErr').textContent = 'ใส่รหัสก่อน'; el('cenPw').focus(); return; }
  if (await cenCommit(k)) { if (el('cenRem').checked) { cenKey = k; lsSet('yp5_cenkey', k); } el('cenPwDlg').close(); el('cenPw').value = ''; renderCen(); }
}
async function cenCommit(key) {
  if (cenBusy) return false;
  cenBusy = true; el('cenPwBtn').disabled = el('cenSaveBtn').disabled = true;
  var r, d = {}, ops = [], added = 0, removed = 0;
  Object.keys(cenDr).forEach(function(id) {
    var x = cenDr[id], b = cenBase(id);
    if (x.drop) { ops.push({ t:'drop', id:id }); return; }
    if (!b || x.add.length) for (var i = 0; i === 0 || i < x.add.length; i += CEN_STEP) ops.push({ t:'add', id:id, name:x.name || b.name, items:cenSlim(x.add.slice(i, i+CEN_STEP)) });
    if (b && x.name) ops.push({ t:'name', id:id, name:x.name });
    for (var j = 0; j < x.del.length; j += CEN_STEP) ops.push({ t:'del', id:id, ids:x.del.slice(j, j+CEN_STEP) });
  });
  var size = function(o){ return (o.items || o.ids || []).length; }, all = ops.reduce(function(n, o){ return n + size(o); }, 0), sent = 0, any = false;
  // เพลงเยอะ → ทยอยส่งทีละรอบ รอบที่สำเร็จแล้วไม่ต้องส่งซ้ำ
  while (ops.length) {
    var part = [], n = 0; r = null; d = {};
    do { n += size(ops[0]); part.push(ops.shift()); } while (ops.length && part.length < 400 && n + size(ops[0]) <= CEN_STEP);
    if (all > CEN_STEP) el('cenWait').textContent = el('cenPwErr').textContent = 'กำลังบันทึก ' + sent.toLocaleString() + ' จาก ' + all.toLocaleString() + ' เพลง อย่าเพิ่งปิดหน้านี้';
    try {
      r = await fetch(apiUrl('api/central'), { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ key:key, ops:part, slim:1 }) });
      d = await r.json();
    } catch(_) { r = null; }
    if (!r || !r.ok) break;
    added += d.added || 0; removed += d.removed || 0; sent += n; any = true;
  }
  if (any) try { await cenPull(); } catch(_) { cenAt = 0; }      // โหลดไม่ได้ → รายการรอบันทึกค้างไว้ บันทึกซ้ำได้ไม่เกิดเพลงซ้ำ
  cenBusy = false; renderCen(); el('cenPwBtn').disabled = el('cenSaveBtn').disabled = false;
  if (r && r.ok) {
    toast('บันทึกเพลงทั้งหมดแล้ว' + (added ? ' เพิ่ม ' + added.toLocaleString() + ' เพลง' : '') + (removed ? ' ลบ ' + removed.toLocaleString() + ' เพลง' : ''), 'ok');
    return true;
  }
  if (d.error === 'key' && cenKey) { cenLock(); cenSave(); }      // รหัสที่จำไว้ถูกเปลี่ยนแล้ว → ถามใหม่
  var m = CEN_ERR[d.error] || 'บันทึกไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่ รายการที่เลือกยังอยู่';
  if (el('cenPwDlg').open) { el('cenPwErr').textContent = m; el('cenPw').select(); } else toast(m, 'err');
  return false;
}
// ═══ 🏷️ ย้ายหมวด ═══ เพลงที่กำลังเล่นอยู่ผิดชุด → ย้ายไปชุดที่ถูก บันทึกให้ทุกเครื่องทันที (เฉพาะเพลงนี้ ไม่รวมรายการรอบันทึกอื่น)
var moveP = null, moveQ = Promise.resolve();
function moveFrom(id) { return cenAll().filter(function(l){ return !l.drop && (cenHas(l.items, id) && l.del.indexOf(id) < 0 || cenHas(l.add, id)); }); }
function openMove(p) {
  p = p || nowItem; if (!p || !cenReady) return;
  if (!cenKey && !cenL.concat(cenNo || []).some(function(l){ return cenHas(l.items, p.id); })) {      // เพิ่มเพลงใหม่ยังต้องเข้าสู่ระบบ
    toast('เพลงนี้ยังไม่อยู่ในเพลงทั้งหมด เข้าสู่ระบบเพื่อเพิ่มเข้าหมวด'); ytAsk(function(){ openMove(p); }); return;
  }
  moveP = cleanItems([p])[0]; moveTo = null; artBuild();
  var at = moveFrom(p.id), a = artSplit(p), x = YPA.parts(p.title, a.length > 1 && artSide(p, a, 0) ? 0 : 1);
  el('moveSong').textContent = 'ชื่อตอนนี้: ' + p.title; el('nmSong').value = x.song; nmArt0 = x.artist; nmSet(YPA.people(x.artist)); nmAt = -1; el('nmTail').value = x.tail; nm0 = JSON.stringify(nmVal());
  el('moveNo').hidden = at.some(function(l){ return l.id === NOT_ID; });
  el('moveNo').onclick = function(){ el('moveDlg').close(); moveSong(moveP, NOT_ID, '🚫 ไม่ใช่เพลง'); };
  renderMove(); nmShow(); el('nmSaveB').disabled = false; el('moveDlg').showModal(); el('moveDlg').scrollTop = 0;
}
var moveTo = null, nm0 = '';      // หมวดใหม่ที่เลือก (null = อยู่ที่เดิม) · ชื่อตอนเปิดกล่อง
function renderMove() {
  var at = moveFrom(moveP.id), box = el('moveList'), g = '', was = document.activeElement && document.activeElement.dataset.to; box.innerHTML = '';
  el('moveNow').textContent = at.length ? 'หมวดตอนนี้: ' + at.map(function(l){ return l.name; }).join(', ') : 'ยังไม่อยู่ในเพลงทั้งหมด เลือกหมวดเพื่อเพิ่มเข้าไป';
  cenL.filter(function(l){ return !(cenDr[l.id] || {}).drop; }).map(function(l){ return { l:l, kar:/คาราโอเกะ/.test(l.name) }; }).sort(function(a, b){ return a.kar - b.kar; }).forEach(function(x) {
    var h = x.kar ? 'คาราโอเกะ (ไม่มีเสียงร้อง)' : 'เพลง (มีเสียงร้อง)', b = document.createElement('button'), here = at.some(function(l){ return l.id === x.l.id; }), on = moveTo ? moveTo.id === x.l.id : here;
    if (h !== g) { var t = document.createElement('h5'); t.textContent = g = h; box.appendChild(t); }
    b.type = 'button'; b.className = 'btn-sm' + (on ? ' on' : ''); b.textContent = (on ? '✓ ' : '') + x.l.name; b.dataset.to = x.l.id; b.setAttribute('aria-pressed', on);
    b.onclick = function(){ moveTo = here && at.length === 1 || moveTo && moveTo.id === x.l.id ? null : { id:x.l.id, name:x.l.name }; renderMove(); nmShow(); }; box.appendChild(b);
    if (was === x.l.id) b.focus({ preventScroll:true });
  });
}
async function moveSave() {
  var v = nmVal(), p = moveP, to = moveTo, title = YPA.compose(v), named = JSON.stringify(v) !== nm0, saved = cenL.concat(cenNo || []).some(function(l){ return cenHas(l.items, p.id); });
  if (!named && !to) { el('moveDlg').close(); return; }
  if (named && !v.song) { el('nmErr').textContent = 'ใส่ชื่อเพลงก่อน'; el('nmSong').focus(); return; }
  if (named && title.length > 120) { el('nmErr').textContent = 'ชื่อรวมกันยาวเกิน 120 ตัวอักษร ตัดข้อความท้ายชื่อออกบ้าง'; el('nmTail').focus(); return; }
  if (!saved && !to) { el('nmErr').textContent = 'เพลงนี้ยังไม่อยู่ในเพลงทั้งหมด เลือกหมวดก่อน'; return; }
  if (!named || !saved) { el('moveDlg').close(); return moveSong(named ? Object.assign({}, p, { title:title }) : p, to.id, to.name); }
  el('nmSaveB').disabled = true; v.id = p.id;
  return moveQ = moveQ.catch(function(){}).then(async function() {      // แก้ชื่อก่อน แล้วย้ายหมวดต่อ · เอากลับทีเดียวได้ทั้งคู่
    var err = await movePost({ edit:v }), no = moveD.n, same = moveD.error === 'same', item = moveD.item || p; el('nmSaveB').disabled = false;
    if (err && !(same && to)) { el('nmErr').textContent = same ? 'ชื่อเหมือนเดิม ยังไม่มีอะไรเปลี่ยน' : nameErr(err); return; }
    el('moveDlg').close(); moveName(item);
    if (to) { await moveGo(cleanItems([item])[0], to.id, to.name, same ? 0 : no); artReshow(); return; }
    artReshow(); toast('แก้ชื่อแล้ว: ' + item.title.slice(0, 50), 'ok', function(){ moveQ = moveQ.then(function(){ return nameBack(no); }); });
  });
}
async function nameBack(no) {
  var e = await movePost({ undo:no }); if (e) { toast(nameErr(moveBack(e)), 'err'); return; }
  moveName(moveD.item); artReshow(); toast('เอาชื่อเดิมกลับแล้ว', 'ok');
}
async function movePost(body) {      // → '' = สำเร็จ
  while (cenBusy) await new Promise(function(ok){ setTimeout(ok, 200); });
  cenBusy = true; el('cenSaveBtn').disabled = true;
  var r = null, d = {};
  try { r = await fetch(apiUrl('api/central'), { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) }); d = await r.json(); } catch(_) { r = null; }
  moveD = d || {};
  if (r && (r.ok || d.error === 'gone')) try { await cenPull(); } catch(_) { cenAt = 0; }
  cenBusy = false; el('cenSaveBtn').disabled = false;
  if (r && r.ok) return '';
  if (d.error === 'key') { cenLock(); return 'รหัสผ่านถูกเปลี่ยนแล้ว เข้าสู่ระบบแล้วย้ายอีกครั้ง'; }
  if (d.error === 'slow') return 'ย้ายไม่ได้ มีการย้ายถี่เกินไป รอ 1 นาทีแล้วลองใหม่ เพลงยังอยู่หมวดเดิม';
  if (d.error === 'gone') return 'ย้ายไม่ได้ มีคนย้ายหรือลบเพลงนี้ไปแล้ว';
  return CEN_ERR[d.error] || 'ย้ายไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่ เพลงยังอยู่หมวดเดิม';
}
// แก้ชื่อเพลงเดียวกันที่อยู่ในรายการเพลงของตัวเอง คิว และที่กำลังเล่น
function moveName(p) {
  var n = 0;
  lists.forEach(function(l){ l.items.forEach(function(x){ if (x.id === p.id) { x.title = p.title; x.ch = p.ch; n++; } }); });
  queue.forEach(function(e){ if (e.item.id === p.id) e.item.title = p.title; });
  if (nowItem && nowItem.id === p.id) { nowItem.title = p.title; nowItem.ch = p.ch; if (!gap) showNowBar(); }
  if (n) saveState(); renderPl();
}
function moveSkip(id) {      // ไม่ใช่เพลง → เอาออกจากทุกที่ที่จะเล่นเจออีก แล้วเล่นเพลงถัดไป · คืนสิ่งที่เอาออกจากรายการเพลง
  var was = [], on = nowItem && nowItem.id === id && !nowEntry && !finished;
  lists.forEach(function(l){ var i = l.items.findIndex(function(x){ return x.id === id; }); if (i >= 0 && l.id !== activeId) { was.push({ l:l.id, i:i, p:l.items[i] }); l.items.splice(i, 1); } });
  var k = playlist.findIndex(function(x){ return x.id === id; });
  if (k >= 0) { was.push({ l:activeId, i:k, p:playlist[k] }); removeItem(k, true); } else if (was.length) { saveState(); renderPl(); }
  autoDrop(id); fillBag = fillBag.filter(function(x){ return x !== id; });
  if (runSet) { var j = runSet.items.findIndex(function(x){ return x.id === id; }); if (j >= 0) { runSet.items = runSet.items.filter(function(x){ return x.id !== id; }); if (j <= runSet.i) runSet.i--; } }
  if (on && !playNext()) doStop();
  return was;
}
// เพลงที่อยู่ในเพลงทั้งหมดแล้ว → ทุกคนย้ายได้ ไม่ต้องใช้รหัส เซิร์ฟเวอร์เป็นคนตั้งชื่อใหม่และจดประวัติไว้ (body = { move:{id,to} } หรือ { undo:เลขประวัติ })
var moveD = {};      // คำตอบล่าสุดของเซิร์ฟเวอร์
function moveSong(p, to, name) { return moveQ = moveQ.then(function(){ return moveGo(p, to, name); }, function(){ return moveGo(p, to, name); }); }
async function moveGo(p, to, name, pre) {      // pre = เลขประวัติของการแก้ชื่อที่ทำพร้อมกัน
  var no = to === NOT_ID, at = moveFrom(p.id), old = { id:p.id, title:p.title, ch:p.ch }, item = no ? old : Object.assign({ id:p.id }, YPA.retitle(p, /คาราโอเกะ/.test(name)));
  var saved = cenL.concat(cenNo || []).some(function(l){ return cenHas(l.items, p.id); });
  var wait = at.filter(function(l){ return l.id !== to && cenHas(l.add, p.id); }).map(function(l){ return l.id; });
  setSt('ok', 'กำลังย้ายไป "' + name + '"...');
  var err = await movePost(saved ? { move:{ id:p.id, to:to } } : { key:cenKey, ops:[{ t:'add', id:to, name:name, items:[item] }], slim:1 }), n = moveD.n;
  if (err) { if (pre) err = 'แก้ชื่อแล้ว แต่' + err; setSt('err', err); toast(err, 'err'); if (!saved && !cenKey) openLogin(); return; }
  if (saved && moveD.item && !no) item = moveD.item;
  wait.forEach(function(id){ if (cenDr[id]) cenDr[id].add = cenDr[id].add.filter(function(x){ return x.id !== p.id; }); });
  cenDraft();
  var was = no ? moveSkip(p.id) : []; if (no) renderFound(); else { autoDrop(p.id); moveName(item); }
  setSt('ok', nowItem && !finished ? 'กำลังเล่น: ' + nowItem.title : 'ย้ายแล้ว');
  toast((no ? 'ซ่อนแล้ว และจะไม่นำเข้าอีก: ' : (pre ? 'แก้ชื่อและ' : '') + 'ย้ายไป "' + name + '" แล้ว: ') + old.title.slice(0, 40), 'ok', function() {
    moveQ = moveQ.then(async function() {
      var e = await movePost(saved ? { undo:n } : { key:cenKey, ops:[{ t:'del', id:to, ids:[p.id] }], slim:1 });
      if (e) { toast(moveBack(e), 'err'); return; }
      wait.forEach(function(id){ if (cenDr[id] || cenBase(id)) cenEd(id).add.push(cleanItems([old])[0]); }); cenDraft();
      was.forEach(function(w) {
        var l = lists.find(function(x){ return x.id === w.l; }); if (!l || l.items.some(function(x){ return x.id === p.id; })) return;
        var id = curId(); l.items.splice(Math.min(w.i, l.items.length), 0, w.p); if (l.id === activeId) reindexCur(id);
      });
      if (was.length) { saveState(); renderPl(); } if (!no) moveName(old);
      if (pre) { await nameBack(pre); return; }
      toast('เอากลับหมวดเดิมแล้ว', 'ok');
    });
  });
}
function moveBack(e) { return e.replace('ย้ายไม่ได้', 'เอากลับไม่ได้').replace('หมวดเดิม', 'หมวดใหม่'); }
// ── ย้ายหมวดเพลงของศิลปินทั้งหมดในครั้งเดียว ── เพลง → เพลงแนวใหม่ · คาราโอเกะ → คาราโอเกะแนวใหม่ · ตามตัวกรองที่เลือกอยู่
var artMv = null;       // { name, src:[{ l, items, ids, on }], pick:null = ทั้งหมด | Set ของเพลงที่ติ๊ก }
function setKind(name) { var m = /^(เพลง|คาราโอเกะ)\s*(.+)$/.exec(name); return { kar:/คาราโอเกะ/.test(name), g:m ? m[2] : name }; }
function artSrc() {
  var w = YPA.am(findText.toLowerCase()).split(/\s+/).filter(Boolean), art = findArtKey();
  return cenL.map(function(l) {
    var low = art ? null : lowOf(l.items), del = (cenDr[l.id] || {}).del || [];
    var a = l.items.filter(function(p, i){ return (art ? art.ids.has(p.id) : w.every(function(x){ return low[i].indexOf(x) >= 0; }) && findIsArt(p)) && findFitK(p) && del.indexOf(p.id) < 0; });
    return { l:l, items:a, ids:a.map(function(p){ return p.id; }) };
  }).filter(function(x){ return x.ids.length; });
}
function openArtMove() {
  if (!findArtOn() || !cenReady) return;
  artMv = { name:findText, src:artSrc(), pick:null };
  artMv.src.forEach(function(x){ x.on = !/มิดี้|คั่น/.test(x.l.name); });      // มิดี้เป็นชนิดของไฟล์เสียง ไม่ใช่แนวเพลง
  var k = findKind(), box = el('artMvFrom'); box.innerHTML = '';
  el('artMvName').textContent = '👤 ' + findText + (k === 'kar' ? ' · เฉพาะคาราโอเกะ' : k === 'song' ? ' · เฉพาะเพลง' : '');
  artMv.src.forEach(function(x) {
    var b = document.createElement('label'); b.className = 'cen-rem'; b.innerHTML = '<input type="checkbox"><span>' + esc(x.l.name) + '</span><small>' + x.ids.length.toLocaleString() + ' เพลง</small>';
    b.firstChild.checked = x.on; b.firstChild.onchange = function(){ x.on = this.checked; renderArtPick(); renderArtMove(); }; box.appendChild(b);
  });
  el('artMvQ').value = ''; renderArtPick(); renderArtMove(); el('artMvDlg').showModal(); el('artMvDlg').scrollTop = box.scrollTop = 0;
}
// ── ติ๊กเลือกทีละเพลง ── ศิลปินที่ร้องหลายแนวย้ายทั้งหมดไม่ได้ · เพลงเดียวกันที่อยู่หลายหมวดเป็นแถวเดียว
function artPickOn() { artMv.pick = artMv.pick ? null : new Set(); el('artMvQ').value = ''; renderArtPick(); renderArtMove(); if (artMv.pick) el('artMvQ').focus(); }
function renderArtPick() {
  var on = !!artMv.pick, box = el('artMvSongs'), at = new Map(), q = YPA.am(el('artMvQ').value.toLowerCase()).split(/\s+/).filter(Boolean);
  el('artMvPick').hidden = !on; el('artMvMode').textContent = on ? '← กลับไปแบบทั้งศิลปิน' : '☑ เลือกทีละเพลง'; box.innerHTML = ''; if (!on) return;
  artMv.src.forEach(function(x){ if (x.on) x.items.forEach(function(p){ var e = at.get(p.id); if (e) e.at.push(x.l.name); else at.set(p.id, { p:p, at:[x.l.name] }); }); });
  artMv.pick.forEach(function(id){ if (!at.has(id)) artMv.pick.delete(id); });      // หมวดที่เอาติ๊กออกแล้ว
  var a = Array.from(at.values()).filter(function(e){ var t = YPA.am((e.p.title + ' ' + e.p.ch).toLowerCase()); return q.every(function(w){ return t.indexOf(w) >= 0; }); });
  a.sort(function(x, y){ return x.p.title.localeCompare(y.p.title, 'th'); });
  box.innerHTML = a.map(function(e){ return '<label class="art-song"><input type="checkbox" value="' + esc(e.p.id) + '"' + (artMv.pick.has(e.p.id) ? ' checked' : '') + '><span><b>' + esc(e.p.title) + '</b><small>' + esc(e.at.join(', ') + ' · ' + e.p.ch) + '</small></span></label>'; }).join('') || '<p class="src-none">ไม่พบเพลงนี้ในรายชื่อ</p>';
  box.scrollTop = 0; artPickN();
}
function artPickN() {
  var b = el('artMvSongs').querySelectorAll('input'), all = b.length && Array.prototype.every.call(b, function(x){ return x.checked; });
  el('artMvCnt').textContent = 'เลือกแล้ว ' + artMv.pick.size.toLocaleString() + ' เพลง';
  el('artMvAll').textContent = all ? 'ไม่เลือกเลย' : 'เลือกที่แสดงทั้งหมด'; el('artMvAll').disabled = !b.length;
}
function artPickOne(x) { if (x.checked) artMv.pick.add(x.value); else artMv.pick.delete(x.value); artPickN(); renderArtMove(); }
function artPickAll() {
  var b = Array.from(el('artMvSongs').querySelectorAll('input')), on = b.some(function(x){ return !x.checked; });
  b.forEach(function(x){ x.checked = on; if (on) artMv.pick.add(x.value); else artMv.pick.delete(x.value); }); artPickN(); renderArtMove();
}
// เพลงที่จะย้ายถ้าเลือกแนวนี้ · null = แนวนี้ไม่มีชุดที่ต้องใช้
function artPlan(g) {
  var out = [], ok = true;
  artMv.src.forEach(function(x) {
    var ids = artMv.pick ? x.ids.filter(function(id){ return artMv.pick.has(id); }) : x.ids; if (!x.on || !ids.length) return;
    var s = setKind(x.l.name), to = cenL.find(function(l){ var t = setKind(l.name); return t.g === g && t.kar === s.kar; });
    if (!to) ok = false; else if (to !== x.l) out.push({ from:x.l, to:to, ids:ids });
  });
  return ok ? out : null;
}
function planN(a) { var s = new Set(); a.forEach(function(x){ x.ids.forEach(function(id){ s.add(id); }); }); return s.size; }
function renderArtMove() {
  var box = el('artMvTo'), seen = [], sets = artMv.src.some(function(x){ return x.on; }), any = sets && (!artMv.pick || artMv.pick.size > 0); box.innerHTML = '';
  cenL.forEach(function(l) {
    var g = setKind(l.name).g, a; if (seen.indexOf(g) >= 0 || /คั่น/.test(g)) return; seen.push(g);
    a = any ? artPlan(g) : null; if (any && !a) return;
    var b = document.createElement('button'), n = a ? planN(a) : 0; b.type = 'button'; b.className = 'btn-sm'; b.disabled = !n;
    b.innerHTML = esc(g) + '<small>' + (n ? 'ย้าย ' + n.toLocaleString() + ' เพลง' : any ? 'อยู่แนวนี้แล้ว' : '') + '</small>';
    b.onclick = function(){ artGo(g, a, n); }; box.appendChild(b);
  });
  el('artMvNone').hidden = any; el('artMvNone').textContent = sets ? 'ติ๊กเพลงที่จะย้ายก่อน แล้วเลือกแนวใหม่' : 'เลือกหมวดที่จะย้ายอย่างน้อยหนึ่งหมวด';
}
async function artGo(g, a, n) {
  if (!await ask('ย้าย ' + n.toLocaleString() + ' เพลงของ ' + artMv.name + ' ไปแนว' + g + '?\n' + a.map(function(x){ return x.from.name + ' → ' + x.to.name + ' ' + x.ids.length.toLocaleString() + ' เพลง'; }).join('\n') + '\nทุกเครื่องจะเห็นเหมือนกัน และเอากลับได้', 'ย้ายเลย')) return;
  el('artMvDlg').close();
  var name = artMv.name, body = { bulk:{ name:name, groups:a.map(function(x){ return { from:x.from.id, to:x.to.id, ids:x.ids }; }) } };
  toast('กำลังย้าย ' + n.toLocaleString() + ' เพลง...');
  return moveQ = moveQ.catch(function(){}).then(async function() {
    var err = await movePost(body), no = moveD.n; if (err) { toast(err, 'err'); return; }
    renderFindBar();
    toast('ย้าย ' + n.toLocaleString() + ' เพลงของ ' + name + ' ไปแนว' + g + 'แล้ว', 'ok', function() {
      moveQ = moveQ.then(async function(){ var e = await movePost({ undo:no }); if (e) toast(moveBack(e), 'err'); else { toast('เอากลับหมวดเดิมแล้ว', 'ok'); renderFindBar(); } });
    });
  });
}
// ═══ ✏️ แก้ชื่อเพลงและศิลปินของคลิปเดียว ═══ ชื่อคลิปแต่ละช่องเขียนไม่เหมือนกัน แอปจึงเดาผิดได้ · ทุกคนแก้ได้ เอากลับได้จากประวัติ
function nameErr(e) { return e.replace('ย้ายไม่ได้', 'แก้ชื่อไม่ได้').replace('มีการย้าย', 'มีการแก้').replace('มีคนย้าย', 'มีคนแก้').replace(/เพลงยังอยู่หมวด(เดิม|ใหม่)/, 'ชื่อยังเป็นแบบเดิม'); }
function nmVal() { return { song:el('nmSong').value.trim(), artist:nmJoin(), tail:el('nmTail').value.trim() }; }
// ร้องคู่/ร้องหมู่: หนึ่งช่องต่อหนึ่งคน เก็บเป็น "ชาย / หญิง" เพลงจึงอยู่ในชื่อของทุกคน
var nmArt0 = '', nmAt = -1, NM_MAX = 6;
function nmIns() { return [].slice.call(el('nmArts').querySelectorAll('input')); }
function nmJoin() {      // ไม่ได้แก้ใคร → คงตัวคั่นเดิม (LIFT & OIL)
  var a = nmIns().map(function(i){ return i.value.trim(); }).filter(Boolean); return a.join('\n') === YPA.people(nmArt0).join('\n') ? nmArt0 : a.join(' / ');
}
function nmSet(a) {
  var box = el('nmArts'); box.innerHTML = ''; if (!a.length) a = [''];
  a.forEach(function(n, i) {
    var d = document.createElement('div'), inp = document.createElement('input'); d.className = 'nm-one'; inp.value = n; inp.maxLength = 80; inp.autocomplete = 'off'; if (!i) inp.id = 'nmArt';
    inp.setAttribute('aria-label', a.length > 1 ? 'ศิลปินคนที่ ' + (i + 1) : 'ศิลปิน'); inp.oninput = nmShow; inp.onfocus = function(){ if (nmAt !== i) { nmAt = i; nmShow(); } }; d.appendChild(inp);
    if (a.length > 1) { var b = document.createElement('button'); b.type = 'button'; b.className = 'btn-sm'; b.textContent = '✕'; b.title = 'เอาคนนี้ออก'; b.setAttribute('aria-label', 'เอาศิลปินคนที่ ' + (i + 1) + ' ออก'); b.onclick = function(){ var v = nmIns().map(function(x){ return x.value; }); v.splice(i, 1); nmAt = -1; nmSet(v); nmShow(); nmIns()[Math.max(0, i - 1)].focus(); }; d.appendChild(b); }
    box.appendChild(d);
  });
  el('nmArtL').textContent = a.length > 1 ? 'ศิลปิน (ร้องด้วยกัน ' + a.length + ' คน)' : 'ศิลปิน'; el('nmArtAdd').hidden = a.length >= NM_MAX;
}
function nmAdd() { nmSet(nmIns().map(function(x){ return x.value; }).concat('')); nmShow(); nmIns().pop().focus(); }
function nmSwap() { var s = el('nmSong').value.trim(), a = nmJoin(); el('nmSong').value = a; nmArt0 = s; nmSet(YPA.people(s)); nmAt = -1; nmShow(); }
function nmShow() {
  var v = nmVal(), box = el('nmHint'); el('nmErr').textContent = ''; el('nmNew').textContent = [JSON.stringify(v) !== nm0 ? 'ชื่อใหม่: ' + YPA.compose(v) : '', moveTo ? 'หมวดใหม่: ' + moveTo.name : ''].filter(Boolean).join(' · ');
  box.innerHTML = ''; var ins = nmIns(), know = new Set(artList().map(function(e){ return e.k; })), i = nmAt, k = i >= 0 && ins[i] ? YPA.key(ins[i].value) : '';
  if (i < 0) { i = ins.findIndex(function(x){ var q = YPA.key(x.value); return q && !know.has(q); }); k = i < 0 ? '' : YPA.key(ins[i].value); }      // เปิดกล่อง: ช่วยเฉพาะชื่อที่ยังไม่รู้จัก · กำลังพิมพ์: ช่วยช่องนั้น
  if (!k) return;
  artLike(k).filter(function(e){ return e.k !== k; }).slice(0, 4).forEach(function(e){ var b = document.createElement('button'); b.type = 'button'; b.className = 'btn-sm'; b.textContent = e.name; b.onclick = function(){ ins[i].value = e.name; nmAt = i; nmShow(); ins[i].focus(); }; box.appendChild(b); });
  if (box.firstChild) box.insertAdjacentHTML('afterbegin', '<span>ชื่อที่มีอยู่แล้ว:</span>');
}
// ═══ 👤 แก้ชื่อศิลปิน ═══ คนเดียวกันที่แต่ละช่องเขียนต่างกัน (ชรัม / ชรัมภ์ เทพชัย) → รวมเป็นชื่อเดียว · ชื่อคลิปไม่เปลี่ยน
var anE = null, anOn = new Set(), anWas = [];
function strDist(a, b, max) {      // จำนวนตัวอักษรที่ต่างกัน เกิน max → หยุด
  if (Math.abs(a.length - b.length) > max) return max + 1;
  var p = [], i, j; for (j = 0; j <= b.length; j++) p[j] = j;
  for (i = 1; i <= a.length; i++) { var q = [i], m = i; for (j = 1; j <= b.length; j++) { q[j] = Math.min(p[j] + 1, q[j-1] + 1, p[j-1] + (a[i-1] === b[j-1] ? 0 : 1)); m = Math.min(m, q[j]); } if (m > max) return max + 1; p = q; }
  return p[b.length];
}
function artLike(k) {      // ชื่อที่คล้ายกัน: ขึ้นต้นเหมือนกัน หรือสะกดต่างกันไม่กี่ตัว
  artList(); var d = k.length >= 8 ? 2 : k.length >= 5 ? 1 : 0;
  return artEvery.map(function(e) {
    var s = e.k === k ? 0 : e.k.indexOf(k) === 0 && k.length >= 3 || k.indexOf(e.k) === 0 && e.k.length >= 3 ? 2 : d && strDist(k, e.k, d) <= d ? 1 : 0; return { e:e, s:s };
  }).filter(function(x){ return x.s; }).sort(function(x, y){ return x.s - y.s || y.e.n - x.e.n; }).map(function(x){ return x.e; });
}
function openArtName() {
  anE = findArtKey(); if (!anE || !cenReady) { toast('เลือกศิลปินจากปุ่ม 👤 ศิลปิน ก่อน แล้วกดแก้ชื่ออีกครั้ง'); return; }
  anOn = new Set(); anWas = YPA.also(anE.k).filter(function(k){ return k !== anE.k && typeof cenAl[k] === 'string'; }); anWas.forEach(function(k){ anOn.add(k); });
  el('anName').value = anE.name; el('anQ').value = ''; el('anErr').textContent = ''; renderArtName(); el('anDlg').showModal(); el('anDlg').scrollTop = 0;
}
function renderArtName() {
  var q = YPA.raw(el('anQ').value), box = el('anList'), at = {}, rows = anWas.filter(function(k){ return !q || k.indexOf(q) >= 0; }).map(function(k){ return { k:k, name:k, sub:'รวมไว้แล้ว เอาติ๊กออกเพื่อแยก' }; });
  artEvery.forEach(function(e){ at[e.k] = e; });
  var more = q ? artEvery.filter(function(e){ return e.k.indexOf(q) >= 0; }).sort(function(a, b){ return b.n - a.n; }) : artLike(anE.k);
  Array.from(anOn).map(function(k){ return at[k]; }).concat(more).forEach(function(e) {      // ที่ติ๊กไว้อยู่บนสุดเสมอ
    if (!e || e.k === anE.k || rows.length >= 60 || rows.some(function(r){ return r.k === e.k; })) return; rows.push({ k:e.k, name:e.name, sub:e.n.toLocaleString() + ' เพลง · เช่น ' + e.ex.title });
  });
  box.innerHTML = rows.map(function(r){ return '<label class="art-song"><input type="checkbox" value="' + esc(r.k) + '"' + (anOn.has(r.k) ? ' checked' : '') + '><span><b>' + esc(r.name) + '</b><small>' + esc(r.sub) + '</small></span></label>'; }).join('') || '<p class="src-none">' + (q ? 'ไม่พบชื่อนี้' : 'ไม่พบชื่อที่คล้ายกัน พิมพ์หาชื่ออื่นได้') + '</p>';
  box.scrollTop = 0;
}
function anTick(x) { if (x.checked) anOn.add(x.value); else anOn.delete(x.value); el('anErr').textContent = ''; }
function anSave() {
  var to = el('anName').value.replace(/\s+/g, ' ').trim(), rk = YPA.raw(to), keys = Array.from(anOn).filter(function(k){ return anWas.indexOf(k) < 0; }), off = anWas.filter(function(k){ return !anOn.has(k); });
  if (!rk) { el('anErr').textContent = 'ใส่ชื่อศิลปินก่อน'; el('anName').focus(); return; }
  if (to !== anE.name || rk !== anE.k) keys = keys.concat(anE.k, anWas.filter(function(k){ return anOn.has(k); }));
  if (!keys.length && !off.length) { el('anDlg').close(); return; }
  return anPost({ to:to, keys:keys, off:off }, rk, 'บันทึกชื่อศิลปินแล้ว: ' + to);
}
async function anNot() {
  if (!await ask('"' + anE.name + '" ไม่ใช่ศิลปิน?\nชื่อนี้จะหายจากรายชื่อศิลปินของทุกเครื่อง เพลงยังอยู่ครบ และเอากลับได้\nถ้าเป็นทั้งชื่อเพลงและชื่อศิลปิน ให้กด ✏️ แก้เฉพาะคลิปที่ผิดแทน', 'ไม่ใช่ศิลปิน', true)) return;
  return anPost({ to:'', keys:YPA.also(anE.k) }, '', '"' + anE.name + '" ไม่อยู่ในรายชื่อศิลปินแล้ว');
}
function anPost(names, k, msg) {
  var was = anE.k; el('anSave').disabled = el('anNo').disabled = true;
  return moveQ = moveQ.catch(function(){}).then(async function() {
    var err = await movePost({ names:names }), no = moveD.n; el('anSave').disabled = el('anNo').disabled = false;
    if (err && moveD.error !== 'same') { el('anErr').textContent = moveD.error === 'full' ? 'รวมชื่อไว้เต็ม 5,000 ชื่อแล้ว' : nameErr(err); return; }
    el('anDlg').close(); artReshow(k); if (err) return;
    toast(msg, 'ok', function() {
      moveQ = moveQ.then(async function(){ var e = await movePost({ undo:no }); if (e) toast(nameErr(moveBack(e)), 'err'); else { artReshow(was); toast('เอาชื่อเดิมกลับแล้ว', 'ok'); } });
    });
  });
}
function artReshow(k) {      // ชื่อเปลี่ยน → แสดงผลของศิลปินที่เปิดอยู่ใหม่ · k = รหัสใหม่ ('' = ไม่ใช่ศิลปินแล้ว)
  if (!findArtOn() || !findArtK) { if (!el('searchArea').hidden && !el('searchArea').classList.contains('live')) renderFound(); return; }
  if (k === undefined) k = YPA.key(findArtK);
  var e = k && artList().find(function(x){ return x.k === k; }), u = findUser, y = el('plFound').scrollTop; if (!e) { closeSearch(); return; }
  showArt(e); findUser = u; renderFound(); el('plFound').scrollTop = y;
}
// ── ชื่อที่แก้ไว้ทั้งหมด ──
function openArtAl() {
  var box = el('anAll'), by = {}; Object.keys(cenAl).forEach(function(k){ var n = cenAl[k]; if (n && YPA.raw(n) === k && !Object.keys(cenAl).some(function(x){ return x !== k && cenAl[x] === n; })) { (by[n] = by[n] || []).push(k); return; } if (!n || YPA.raw(n) !== k) (by[n] = by[n] || []).push(k); });
  var ns = Object.keys(by).sort(function(a, b){ return !a - !b || thCmp(a, b); }); box.innerHTML = ns.length ? '' : '<p class="src-none">ยังไม่มีชื่อที่แก้ไว้ เลือกศิลปินแล้วกด ✏️ แก้ชื่อศิลปิน</p>';
  ns.forEach(function(n){ by[n].forEach(function(k) {
    var r = document.createElement('div'); r.className = 'pf-row'; r.innerHTML = '<div><div class="q-singer">' + esc(k) + '</div><div class="q-song">' + esc(n ? '→ ' + n : '🚫 ไม่ใช่ศิลปิน') + '</div></div><button type="button" class="btn-sm">เลิกใช้</button>';
    var b = r.querySelector('button'); b.setAttribute('aria-label', 'เลิกใช้ชื่อที่แก้ไว้: ' + k); b.onclick = function() {
      b.disabled = true; moveQ = moveQ.catch(function(){}).then(function(){ return movePost({ names:{ off:[k] } }); }).then(function(e){ if (e) { toast(nameErr(e), 'err'); b.disabled = false; return; } openArtAl(); if (el('artDlg').open) renderArt(); artReshow(); });
    }; box.appendChild(r);
  }); });
  if (!el('anAllDlg').open) el('anAllDlg').showModal();
}
// ── ประวัติการย้าย ── ทุกคนย้ายได้ จึงต้องดูย้อนหลังและเอากลับได้
async function openMoveLog() {
  var box = el('mlogList'), d; if (el('moveDlg').open) el('moveDlg').close();
  box.innerHTML = '<p class="src-none">กำลังโหลด...</p>'; if (!el('mlogDlg').open) el('mlogDlg').showModal();
  try { d = (await cenGet('log=1')).log; } catch(_) {}
  if (!Array.isArray(d)) { box.innerHTML = '<p class="src-none">โหลดประวัติไม่ได้ ปิดแล้วเปิดใหม่อีกครั้ง</p>'; return; }
  box.innerHTML = d.length ? '' : '<p class="src-none">ยังไม่มีการย้ายหมวด</p>';
  var name = {}; cenAll().forEach(function(l){ name[l.id] = l.name; });
  d.forEach(function(x) {
    var r = document.createElement('div'), t = new Date(x.at); r.className = 'pf-row';
    r.innerHTML = '<div><div class="q-singer">' + esc(x.kind === 'al' ? '👤 ' + x.names.join(', ') : x.cnt ? '👤 ' + x.title + ' · ' + x.cnt.toLocaleString() + ' เพลง' : x.title) + '</div><div class="q-song">' + (x.kind ? esc(x.kind === 'al' ? (x.how === 'off' ? 'เลิกใช้ชื่อที่แก้ไว้' : x.how === 'no' ? 'ระบุว่าไม่ใช่ศิลปิน' : 'แก้ชื่อศิลปินเป็น: ' + x.title) : 'แก้ชื่อเป็น: ' + x.now) : esc(x.from.map(function(i){ return name[i] || 'ชุดที่ลบแล้ว'; }).join(', ')) + ' → ' + esc((x.tos || [x.to]).map(function(i){ return name[i] || (i === NOT_ID ? '🚫 ไม่ใช่เพลง' : 'ชุดที่ลบแล้ว'); }).join(', '))) + ' · ' + t.toLocaleDateString('th-TH', { day:'numeric', month:'short' }) + ' ' + t.toLocaleTimeString('th-TH', { hour:'2-digit', minute:'2-digit' }) + '</div></div><button type="button" class="btn-sm"></button>';
    var b = r.querySelector('button'); b.textContent = x.undone ? 'เอากลับแล้ว' : '↩ เอากลับ'; b.disabled = x.undone; b.setAttribute('aria-label', b.textContent + ': ' + x.title);
    b.onclick = function() {
      b.disabled = true; b.textContent = 'กำลังเอากลับ...';
      moveQ = moveQ.then(function(){ return movePost({ undo:x.n }); }).then(function(e) {
        if (e) { toast(x.kind ? nameErr(moveBack(e)) : moveBack(e), 'err'); b.disabled = false; b.textContent = '↩ เอากลับ'; return; }
        b.textContent = 'เอากลับแล้ว'; if (moveD.item) moveName(moveD.item); if (x.kind === 'al') artReshow();
      });
    };
    box.appendChild(r);
  });
}
function cenLock() { cenKey = ''; lsSet('yp5_cenkey', ''); ssKey(''); renderCen(); renderLogin(); }

// ── เข้าสู่ระบบ ── ค้น YouTube และอ่านช่องใช้โควตา → ต้องมีรหัส (เซิร์ฟเวอร์เป็นคนตรวจ) · ไม่เข้าสู่ระบบใช้ได้เฉพาะเพลงที่มีอยู่
// เปิดในเครื่องผ่าน server.js → ไม่ต้องเข้าสู่ระบบ
var loginNext = null;
function ssKey(v) { try { if (v !== undefined) sessionStorage.setItem('yp5_cenkey', v); return sessionStorage.getItem('yp5_cenkey') || ''; } catch(_) { return ''; } }      // ไม่ได้ให้จำ → อยู่จนปิดแท็บ
function ytOk() { return !canSync() || !!cenKey; }
async function ytFetch(p) {
  var k = canSync() ? cenKey : '', r = await fetch(apiUrl(p), k ? { headers:{ 'X-YP-Key':encodeURIComponent(k) } } : undefined);
  if (canSync() && r.status === 403) { if (k && k === cenKey) { cenLock(); toast('รหัสผ่านถูกเปลี่ยนแล้ว เข้าสู่ระบบอีกครั้งเพื่อค้น YouTube', 'err'); } throw new Error('login'); }
  return r;
}
function ytAsk(next) { openLogin(); loginNext = next; }      // เข้าสู่ระบบสำเร็จแล้วทำต่อให้เลย
function openLogin() {
  var on = !!cenKey; loginNext = null;
  el('loginIn').hidden = on; el('loginOn').hidden = !on;
  el('loginPw').value = ''; el('loginErr').textContent = ''; el('loginRem').checked = true;
  if (!el('loginDlg').open) el('loginDlg').showModal();
  if (!on) el('loginPw').focus();
}
function closeLogin() { loginNext = null; lsSet('yp5_guest', 1); el('loginDlg').close(); }
async function loginGo() {
  var k = el('loginPw').value.trim(), r, d = {}; if (el('loginBtn').disabled) return;
  if (!k) { el('loginErr').textContent = 'ใส่รหัสผ่านก่อน'; el('loginPw').focus(); return; }
  el('loginBtn').disabled = true; el('loginErr').textContent = '';
  try { r = await fetch(apiUrl('api/central'), { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ key:k, ops:[], slim:1 }) }); d = await r.json(); } catch(_) { r = null; }
  el('loginBtn').disabled = false;
  if (!r || !r.ok) { el('loginErr').textContent = r && CEN_ERR[d.error] || 'เข้าสู่ระบบไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่'; el('loginPw').select(); return; }
  cenKey = k; if (el('loginRem').checked) lsSet('yp5_cenkey', k); else ssKey(k);
  var next = loginNext; closeLogin(); el('loginPw').value = ''; renderCen(); renderLogin(); toast('เข้าสู่ระบบแล้ว ค้น YouTube ได้เลย', 'ok');
  if (next) next();
}
function logout() { cenLock(); closeLogin(); toast('ออกจากระบบแล้ว ยังค้นและเล่นเพลงที่มีอยู่ได้', 'ok'); }
function renderLogin() {
  var b = el('userBtn'), ok = ytOk(); b.hidden = !canSync(); if (b.hidden) return;
  b.textContent = ok ? '👤' : '🔑 เข้าสู่ระบบ'; b.title = ok ? 'เข้าสู่ระบบแล้ว กดเพื่อออกจากระบบ' : 'เข้าสู่ระบบเพื่อค้นเพลงจาก YouTube'; b.setAttribute('aria-label', b.title);
  el('urlInput').placeholder = ok ? 'ค้นจากรายการเพลงและ YouTube หรือวาง URL' : 'ค้นจากเพลงที่มีอยู่ หรือวาง URL';
  el('haveMore').textContent = ok ? '🔍 ค้นเพิ่มจาก YouTube' : '🔑 เข้าสู่ระบบเพื่อค้น YouTube';
}
// ไม่ได้เข้าสู่ระบบและไม่มีเพลงที่ตรง
function noYt(raw, kar) {
  searchSeq++; searchRaw = raw; haveRaw = ''; findText = kar || raw; if (kar) findKar = true; searchItems = [];
  el('searchArea').classList.remove('live'); el('searchArea').hidden = false; el('queueArea').hidden = true; renderFound();
  el('searchTitle').textContent = 'ค้นหา "' + raw + '" ในเพลงที่มีอยู่';
  el('searchList').innerHTML = '<div class="search-msg">' + (el('plFound').hidden ? 'ไม่พบเพลงนี้ ลองใช้คำอื่น หรือใส่ชื่อศิลปิน' : 'เพลงที่มีอยู่แสดงด้านบน') + '<br><button class="btn-sm" id="noYtBtn">🔑 เข้าสู่ระบบเพื่อค้น YouTube</button></div>';
  el('noYtBtn').onclick = function(){ ytAsk(function(){ searchSongs(raw, kar); }); };
}

function initExtras() {
  if (canSync()) {
    cenBoot = cenInit();
    if (!cenKey && !lsGet('yp5_guest', 0) && !/^#sync=/i.test(location.hash)) openLogin();      // เปิดครั้งแรกในเครื่องนี้
  }
  resetSigs(); renderListSelects(); renderRemote(); renderLogin();
  el('fxSel').value = fxMode; if (!el('fxSel').value) el('fxSel').value = fxMode = '3';
  if (fxMode !== '0') loadSound(fxSound());
  var m = /^#sync=([a-z0-9]+)$/i.exec(location.hash);
  if (m) {
    history.replaceState(null, '', location.pathname + location.search);
    if (canSync() && !(syncS && syncS.code === m[1])) {
      if (syncS) toast('เครื่องนี้ซิงก์กับรหัสอื่นอยู่ เลิกซิงก์ก่อนแล้วเปิดลิงก์อีกครั้ง', 'err');
      else { openData(); el('syncInp').value = m[1]; el('syncJoin').focus(); }
    }
  }
  if (syncS) syncNow();
  document.addEventListener('visibilitychange', function(){ if (!document.hidden) { syncNow(); cenLoad(); } });
  if (remKey && !reqOn) syncReq();
}

// ═══ 👤 ศิลปินทั้งหมด ═══ เปิดดูรายชื่อ กดแล้วเห็นทุกเพลงของคนนั้นในหน้าค้นหา ไม่ใช้โควตา YouTube
var artTab = 'top', artUse = '', ART_TOP = 120;
var findArtK = '';       // รหัสศิลปินที่เลือกจากรายชื่อ ('' = กรองด้วยคำที่พิมพ์)
function findArtKey() { return findArtK && findArtOn() ? artList().find(function(e){ return e.k === findArtK; }) || null : null; }
function artLetter(n) { var c = n.replace(/^[เแโใไ"'(\s]+/, '').charAt(0).toUpperCase(); return /[ก-ฮ]/.test(c) ? c : /[A-Z]/.test(c) ? 'A-Z' : 'อื่นๆ'; }
var ART_ABC = 'กขฃคฅฆงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ'.split('');      // ครบ 44 ตัวเสมอ ตัวที่ยังไม่มีศิลปินกดไม่ได้
async function openArt() {
  el('artQ').value = ''; el('artGrid').innerHTML = '<p class="src-none">กำลังเตรียมรายชื่อศิลปิน...</p>'; el('artTabs').innerHTML = '';
  el('artDlg').showModal(); artUse = isKaraoke ? 'kar' : '';
  await cenSoon(); await new Promise(function(r){ setTimeout(r, 30); });      // ให้ข้อความขึ้นก่อน การแยกชื่อใช้เวลาราว 1 วินาที
  if (el('artDlg').open) renderArt();
}
function renderArt(keep) {
  var cnt = function(e){ return artUse === 'kar' ? e.kar : artUse ? e.n - e.kar : e.n; }, all = artList().filter(function(e){ return cnt(e) > 0; }), q = YPA.raw(el('artQ').value), at = {};
  all.forEach(function(e){ at[artLetter(e.name)] = 1; });
  var tabs = ['top'].concat(ART_ABC, at['ฤ'] ? ['ฤ'] : [], at['A-Z'] ? ['A-Z'] : [], at['อื่นๆ'] ? ['อื่นๆ'] : []);
  if (!at[artTab]) artTab = 'top';
  el('artTabs').innerHTML = '';
  tabs.forEach(function(c) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'btn-sm' + (!q && c === artTab ? ' on' : ''); b.textContent = c === 'top' ? '⭐ เพลงเยอะสุด' : c; b.setAttribute('aria-pressed', !q && c === artTab);
    if (c !== 'top' && !at[c]) { b.disabled = true; b.title = 'ยังไม่มีศิลปินที่ขึ้นต้นด้วย ' + c; }
    b.onclick = function(){ artTab = c; el('artQ').value = ''; renderArt(); el('artTabs').querySelector('.on').focus(); }; el('artTabs').appendChild(b);
  });
  [['artAll', ''], ['artS', 'song'], ['artK', 'kar']].forEach(function(x){ el(x[0]).classList.toggle('on', artUse === x[1]); el(x[0]).setAttribute('aria-pressed', artUse === x[1]); });
  var a = q ? all.filter(function(e){ return YPA.also(e.k).some(function(k){ return k.indexOf(q) >= 0; }); }) : artTab === 'top' ? all.slice().sort(function(x, y){ return cnt(y) - cnt(x); }).slice(0, ART_TOP) : all.filter(function(e){ return artLetter(e.name) === artTab; });
  el('artSum').textContent = all.length ? all.length.toLocaleString() + ' ศิลปิน' + (q ? ' · พบ ' + a.length.toLocaleString() : '') : '';
  el('artGrid').innerHTML = a.length ? '' : '<p class="src-none">' + (all.length ? 'ไม่พบชื่อนี้ ลองพิมพ์บางส่วนของชื่อ' : 'ยังไม่มีศิลปินที่มีเพลงตั้งแต่ 3 เพลงขึ้นไป') + '</p>';
  a.forEach(function(e) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'btn-sm'; b.innerHTML = '<span>' + esc(e.name) + '</span><small>' + cnt(e).toLocaleString() + '</small>'; b.title = e.name + ' ' + cnt(e).toLocaleString() + (artUse === 'kar' ? ' คาราโอเกะ' : ' เพลง');
    b.onclick = function(){ el('artDlg').close(); showArt(e); }; el('artGrid').appendChild(b);
  });
  if (!keep) el('artGrid').scrollTop = 0;
}
function showArt(e) {
  el('urlInput').value = findText = findArt = e.name; findArtK = e.k; findKar = false; findUser = artUse;
  renderFound(); showHave('👤 ' + e.name, e.name); haveRaw = e.name; el('plFound').scrollTop = 0; el('plFound').focus({ preventScroll:true });
}
// เล่นทุกเพลงที่กรองอยู่ ต่อกันจนจบ โดยไม่ต้องเพิ่มเข้ารายการเพลงก่อน
async function findPlay() {
  var a = findAllItems().filter(findFits); if (!a.length || !await playAllOk(findText, a.length)) return;
  runSet = { id:'find', name:findText, items:a, i:0 }; runPlay(0);
}

// ═══ คลิปสำรอง ═══ เล่นไม่ได้ → หาเพลงเดียวกันของศิลปินเดียวกันจากเพลงที่มีอยู่ (คาราโอเกะแทนด้วยคาราโอเกะเท่านั้น)
var altBad = new Set(), altN = 0;
function altKeys(p) {      // → [รหัสชื่อเพลง, [รหัสศิลปิน]] · ไม่รู้ศิลปิน → null
  var a = artSplit(p); if (a.length < 2) return null;
  var me = artSide(p, a, 1) ? 1 : 0; return [YPA.raw(a[1-me]).replace(/[…!?,~*#\-–—()]/g, ''), artNames(a[me]).map(YPA.key).filter(Boolean)];
}
function altFor(item) {
  altBad.add(vidOf(item.id)); artBuild();
  var w = altKeys(item), kar = findIsKar(item), voc = /มีเสียงร้อง/.test(item.title), best = null, bs = -1; if (!w || !w[0]) return null;
  lists.concat(cenL).forEach(function(l){ l.items.forEach(function(p) {
    if (altBad.has(vidOf(p.id)) || findIsKar(p) !== kar || AUTO_BAD.test(p.title) || (AUTO_COVER.test(p.title) && !AUTO_COVER.test(item.title))) return;
    var k = altKeys(p); if (!k || k[0] !== w[0] || !k[1].some(function(n){ return w[1].indexOf(n) >= 0; })) return;
    var s = (/มีเสียงร้อง/.test(p.title) === voc ? 4 : 0) + (p.ch !== item.ch ? 1 : 0) + (k[1].length === w[1].length ? 2 : 0); if (s > bs) { bs = s; best = p; }
  }); });
  return best;
}

// ═══ 🎲 สุ่มเพลงให้ร้อง ═══ คาราโอเกะ 3 เพลงจากเพลงที่มีอยู่ ไม่ซ้ำกับที่เพิ่งสุ่ม
var rndSeen = [], RND_NO = /รวม\s*(เพลง|ฮิต|\d)|\d+\s*เพลง|long ?play|non-?stop|medley|playlist/i;
function rndSets() { return cenL.concat(lists).filter(function(l){ return !/คั่น/.test(l.name); }).map(function(l){ return { id:l.id, name:l.name, a:l.items.filter(function(p){ return findIsKar(p) && !AUTO_BAD.test(p.title) && !RND_NO.test(p.title); }) }; }).filter(function(s){ return s.a.length >= 3; }); }
async function openRnd() {
  el('rndDlg').showModal(); el('rndList').innerHTML = '<p class="src-none">กำลังเตรียมเพลง...</p>'; await cenSoon(); await new Promise(function(r){ setTimeout(r, 30); });
  var s = rndSets(), was = lsGet('yp5_rnd', ''), sel = el('rndSel');
  sel.innerHTML = '<option value="">ทุกแนว</option>' + s.map(function(x){ return '<option value="' + esc(x.id) + '">' + esc(x.name.replace(/^คาราโอเกะ(?=.)/, '')) + ' (' + x.a.length.toLocaleString() + ')</option>'; }).join('');
  sel.value = s.some(function(x){ return x.id === was; }) ? was : ''; rndGo();
}
function rndGo() {
  var id = el('rndSel').value, s = rndSets().filter(function(x){ return !id || x.id === id; }), out = [], names = {}, box = el('rndList'); lsSet('yp5_rnd', id); box.innerHTML = '';
  for (var t = 0; t < 400 && out.length < 3 && s.length; t++) {      // ทุกแนว → สุ่มชุดก่อน ชุดเล็กจึงมีโอกาสเท่าชุดใหญ่
    var l = s[Math.floor(Math.random() * s.length)], p = l.a[Math.floor(Math.random() * l.a.length)], k = songKey(p)[0].toLowerCase();
    if (names[k] || (t < 200 && rndSeen.indexOf(p.id) >= 0) || (t < 200 && queueDup(p.id))) continue;
    names[k] = 1; out.push(p);
  }
  rndSeen = rndSeen.concat(out.map(function(p){ return p.id; })).slice(-60);
  if (!out.length) { box.innerHTML = '<p class="src-none">ยังไม่มีคาราโอเกะให้สุ่ม เพิ่มเพลงคาราโอเกะก่อน</p>'; return; }
  cleanItems(out).forEach(function(p) {
    var k = songKey(p), d = document.createElement('div'); d.className = 'pf-row';
    d.innerHTML = '<img src="' + p.thumb + '" alt="" loading="lazy"><div><div class="q-singer">' + esc(k[0]) + '</div><div class="q-song">' + esc(k[1] || p.ch) + '</div></div><button class="btn-sm">🎤 เข้าคิว</button>';
    var b = d.querySelector('button'); b.setAttribute('aria-label', 'เข้าคิวร้อง: ' + p.title); b.onclick = function(){ el('rndDlg').close(); askSinger({ item:p }); }; box.appendChild(d);
  });
}
// รายชื่อศิลปินให้มือถือแขกเลือก (ราว 150 KB ส่งครั้งเดียวต่อห้อง)
var ART_SHARE = 3000, artOut = null, artOutOf = null;
function shareArts() {
  if (!canSync() || !cenReady) return null;
  var l = artList(); if (artOutOf === l) return artOut;
  var a = l.slice().sort(function(x, y){ return y.n - x.n; }).slice(0, ART_SHARE).map(function(e){ return [e.name, e.n, e.kar]; });
  artOutOf = l; return artOut = { v:a.length ? hashOf(JSON.stringify(a)) : '', a:a };
}
