// ═══════════════════════════════════════════
// ฟีเจอร์เสริมของจอหลัก — โหลดก่อนสคริปต์ใน index.html แล้วถูกเรียกจากที่นั่น
// ประวัติ · เพลงคั่นเวลา · เอฟเฟกต์ร้องจบ · ประกาศบนจอ 2 · เพลงแนะนำ · รีโมต · สำรองไฟล์ · ซิงก์
// ═══════════════════════════════════════════
function el(id) { return document.getElementById(id); }
function lsGet(k, def) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch(_) { return def; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch(_) { return false; } }

// ── ประวัติเพลงที่ร้องแล้ว ──
var songLog = cleanLog(lsGet('yp5_log', []));   // [{at, singer, item}] เก่า → ใหม่
function cleanLog(a) {
  return (Array.isArray(a) ? a : []).filter(function(h){ return h && h.item && /^[A-Za-z0-9_-]{11}$/.test(h.item.id) && h.at > 0; }).map(function(h){
    return { at:Number(h.at), singer:String(h.singer||'').slice(0,40), item:{ id:h.item.id, title:String(h.item.title||''), ch:String(h.item.ch||'') } };
  }).slice(-500);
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
  songLog = songLog.slice(-500); saveLog();
}
function openLog() { renderLog(); el('logDlg').showModal(); }
function renderLog() {
  var people = {}, box = el('logList');
  songLog.forEach(function(h){ people[singerKey(h.singer)] = 1; });
  el('logSum').textContent = songLog.length ? 'ร้องไปแล้ว ' + songLog.length + ' เพลง · ' + Object.keys(people).length + ' คน' : 'ยังไม่มีเพลงที่ร้อง เพลงจากคิวร้องจะมาอยู่ที่นี่เอง';
  el('logActs').hidden = !songLog.length;
  box.innerHTML = '';
  var today = new Date().toDateString();
  songLog.slice().reverse().forEach(function(h) {
    var t = new Date(h.at), d = document.createElement('div'); d.className = 'log-row';
    var when = (t.toDateString() === today ? '' : t.toLocaleDateString('th-TH',{day:'numeric',month:'short'}) + ' ') + t.toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'});
    d.innerHTML = '<div><div class="q-singer">' + esc(h.singer) + ' <small>' + esc(when) + '</small></div><div class="q-song" title="' + esc(h.item.title) + '">' + esc(h.item.title) + '</div></div>'
      + '<button class="btn-sm">🎤 ร้องอีก</button><button class="btn-sm">+ เพิ่ม</button>';
    var b = d.querySelectorAll('button'), item = cleanItems([h.item])[0];
    b[0].title = 'เข้าคิวให้ ' + h.singer + ' อีกครั้ง'; b[1].title = 'เพิ่มเข้า playlist "' + plName + '"';
    b[0].setAttribute('aria-label', 'ร้องอีกครั้ง: ' + h.item.title); b[1].setAttribute('aria-label', 'เพิ่มเข้า playlist: ' + h.item.title);
    b[0].onclick = function(){ el('logDlg').close(); addToQueue({ qid:newId(), singer:h.singer, item:item }); renderLog(); };
    b[1].onclick = function(){ if (addToPl(item)) addQueueCard(item); };
    box.appendChild(d);
  });
}
function logToList() {
  var seen = {}, items = cleanItems(songLog.map(function(h){ return h.item; })).filter(function(p){ return !seen[p.id] && (seen[p.id] = 1); });
  el('logDlg').close();
  addList('เพลงที่ร้อง ' + new Date().toLocaleDateString('th-TH',{day:'numeric',month:'short'}), items);
  showTab('pl'); toast('สร้าง "' + plName + '" ' + items.length + ' เพลงแล้ว', 'ok');
}
function clearLog() {
  if (!confirm('ลบประวัติทั้งหมด ' + songLog.length + ' เพลง?')) return;
  songLog = []; saveLog(); renderLog();
}

// ── เพลงคั่นเวลา ──
var fillId = String(lsGet('yp5_fill', '')), filling = false, fillBag = [];
function fillList() { var l = fillId && lists.find(function(x){ return x.id === fillId; }); return l && l.items.length ? l : null; }
function startFill() {      // สุ่มไม่ซ้ำจนครบทั้งชุด
  var l = fillList(); if (!l) return false;
  fillBag = fillBag.filter(function(id){ return l.items.some(function(p){ return p.id === id; }); });
  if (!fillBag.length) {
    fillBag = l.items.map(function(p){ return p.id; });
    for (var i = fillBag.length-1; i > 0; i--) { var j = Math.floor(Math.random()*(i+1)), x = fillBag[i]; fillBag[i] = fillBag[j]; fillBag[j] = x; }
    if (fillBag.length > 1 && nowItem && fillBag[0] === nowItem.id) fillBag.push(fillBag.shift());
  }
  var id = fillBag.shift();
  curIdx = -1; curRemoved = true; removedNextId = null; nowEntry = null;
  nowItem = l.items.find(function(p){ return p.id === id; });
  filling = true;
  playNow(0); renderQueue();
  setSt('ok', 'เพลงคั่นเวลา: ' + nowItem.title);
  return true;
}
function endOrFill() { if (!startFill()) setFinished(); }
function setFill(id) {
  fillId = id; fillBag = []; lsSet('yp5_fill', id);
  if (!id) { if (filling) doStop(); return; }
  if (!fillList()) { toast('playlist นี้ยังไม่มีเพลง เพิ่มเพลงก่อนแล้วจะเล่นคั่นให้', 'err'); return; }
  if (filling || (!queue.length && !gap && (!nowItem || finished))) startFill();
  else toast('จะเล่นคั่นให้เองเมื่อไม่มีเพลงเล่นและไม่มีคิว', 'ok');
}

// ── เอฟเฟกต์ร้องจบ ──
var fxMode = String(lsGet('yp5_fx', '0')), fx = null, FX_MS = 6000;
function startFx() {
  fx = { id:newId(), singer:nowEntry.singer, score:fxMode === '2' ? 80 + Math.floor(Math.random()*21) : 0 };
  var hush = applause(effVol(), 6), calm = null, box = el('inlineFx');
  if (!isPopped) { box.innerHTML = fxHtml(fx, esc); box.hidden = false; calm = confetti(box.querySelector('canvas'), FX_MS); }
  var timer = setTimeout(function(){ clearFx(); autoAdvance(); }, FX_MS);
  fx.stop = function(){ clearTimeout(timer); hush(); if (calm) calm(); box.hidden = true; box.innerHTML = ''; };
  sendStrip();
}
function clearFx() { if (!fx) return; var f = fx; fx = null; f.stop(); sendStrip(); }
function setFx(v) { fxMode = v; lsSet('yp5_fx', v); if (v !== '0') loadApplause(); }

// ── ประกาศบนจอ 2 ──
var annText = '';
function openAnn() { el('annInp').value = annText; el('annOff').hidden = !annText; el('annDlg').showModal(); el('annInp').select(); }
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
    if (x.c === 'toggle') doPlayPause();
    else if (x.c === 'next') { if (gap) playNow(0); else doNext(); }
    else if (x.c === 'mute') muteToggle();
    else if (x.c === 'vol' && x.v >= 0 && x.v <= 100) { setVol(x.v); el('volSlider').value = vol; }
  });
  return cmds.length > 0;
}

// ── เลือก playlist ในช่องตั้งค่า ──
function renderListSelects() {
  [['fillSel', fillId, 'ไม่เล่น'], ['shareSel', shareId, 'ไม่แสดง']].forEach(function(c) {
    var s = el(c[0]), h = '<option value="">' + c[2] + '</option>' + lists.map(function(l){
      return '<option value="' + esc(l.id) + '">' + esc(l.name) + ' (' + l.items.length + ')</option>'; }).join('');
    if (s.dataset.h !== h) { s.innerHTML = h; s.dataset.h = h; }
    s.value = lists.some(function(l){ return l.id === c[1]; }) ? c[1] : '';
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
    lists:lists.map(function(l){ return { name:l.name, items:l.items }; }), singers:singerNames(), log:songLog });
  toast('สำรอง ' + lists.length + ' playlist แล้ว', 'ok');
}
function sameItems(a, b) { return a.length === b.length && a.every(function(p,i){ return p.id === b[i].id; }); }
function restoreAll(d) {
  var added = [], skipped = 0;
  (Array.isArray(d.lists) ? d.lists : []).slice(0,300).forEach(function(l) {
    if (!l) return;
    var name = String(l.name||'Playlist').slice(0,40), items = cleanItems(l.items);
    if (lists.some(function(x){ return x.name === name && sameItems(x.items, items); })) { skipped++; return; }
    var n = { id:newId(), name:uniqueName(name), items:items }; lists.push(n); added.push(n);
  });
  var names = singerNames();
  (Array.isArray(d.singers) ? d.singers : []).forEach(function(n){ if (typeof n === 'string' && n && names.indexOf(n) < 0) names.push(n.slice(0,40)); });
  lsSet('yp5_singers', names.slice(0,50));
  var have = {}; songLog.forEach(function(h){ have[h.at + h.item.id] = 1; });
  songLog = cleanLog(songLog.concat(cleanLog(d.log).filter(function(h){ return !have[h.at + h.item.id]; })).sort(function(a,b){ return a.at-b.at; })); saveLog();
  if (added.length) openList(added[0].id);
  toast(added.length ? 'เพิ่ม ' + added.length + ' playlist แล้ว' + (skipped ? ' (มีอยู่แล้ว ' + skipped + ')' : '') : 'ทุก playlist ในไฟล์นี้มีอยู่แล้ว', 'ok');
}

// ── ซิงก์ playlist ข้ามเครื่อง ──
// แต่ละชุดมีเวลาแก้ล่าสุด (u) · ชุดเดียวกันถูกแก้สองเครื่อง → ใช้ที่แก้ทีหลัง · ชุดที่ลบจำไว้ใน gone
var SYNC_RE = /^[a-hjkmnp-z2-9]{20}$/, syncS = lsGet('yp5_sync', null), gone = lsGet('yp5_gone', {}), listSigs = {};
if (!syncS || !SYNC_RE.test(syncS.code)) syncS = null;
var syncBusy = false, syncAgain = false, syncTimer = null, syncEdits = 0, syncAt = 0, syncErr = '';
function canSync() { return !!window.YP_API; }
function listSig(l) { return l.name + '\n' + l.items.map(function(p){ return p.id; }).join(); }
function resetSigs() { listSigs = {}; lists.forEach(function(l){ listSigs[l.id] = listSig(l); }); }
function stampLists() {      // เรียกจาก saveState — หาว่าชุดไหนเปลี่ยนหรือถูกลบ
  var changed = false, ids = {};
  lists.forEach(function(l) {
    var s = listSig(l); ids[l.id] = 1;
    if (listSigs[l.id] !== s) { l.u = Date.now(); listSigs[l.id] = s; changed = true; }
  });
  Object.keys(listSigs).forEach(function(id){ if (!ids[id]) { gone[id] = Date.now(); delete listSigs[id]; changed = true; } });
  if (!changed) return;
  lsSet('yp5_gone', gone); renderListSelects();
  if (shareId && (reqOn || remKey)) syncReq();
  if (syncS) { syncEdits++; syncS.dirty = true; lsSet('yp5_sync', syncS); syncSoon(1500); }
}
function syncSoon(ms) { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, ms); }
function packLists() {
  return { gone:gone, lists:lists.map(function(l){ return { id:l.id, name:l.name, u:l.u||1, items:l.items.map(function(p){ return { id:p.id, title:p.title, ch:p.ch }; }) }; }) };
}
function mergeLists(data) {      // คืน true ถ้าเครื่องนี้มีอะไรที่บนคลาวด์ยังไม่มี
  var theirs = {}, mine = {}, out = [], ahead = false, g = {}, old = Date.now() - 180*86400000;
  [data.gone||{}, gone].forEach(function(s, k) { Object.keys(s).forEach(function(id){ var t = Number(s[id]); if (t > old) { if (k && !(t <= g[id])) ahead = true; g[id] = Math.max(g[id]||0, t); } }); });
  (Array.isArray(data.lists) ? data.lists : []).forEach(function(l) {
    if (l && typeof l.id === 'string' && l.id) theirs[l.id] = { id:l.id.slice(0,40), name:String(l.name||'Playlist').slice(0,60), items:cleanItems(l.items), u:Number(l.u)||1 };
  });
  lists.forEach(function(l) {
    mine[l.id] = 1; var t = theirs[l.id], u = l.u||1;
    if (t && t.u > u) l = t; else if (!t || u > t.u) { if (!(g[l.id] >= u)) ahead = true; }
    if (!(g[l.id] >= (l.u||1))) out.push(l);
  });
  Object.keys(theirs).forEach(function(id){ if (!mine[id]) { if (g[id] >= theirs[id].u) ahead = true; else out.push(theirs[id]); } });
  if (!out.length) { out.push({ id:newId(), name:'Playlist', items:[], u:1 }); }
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
      syncErr = d.status === 404 ? 'ไม่พบรหัสนี้แล้ว เลิกซิงก์แล้วสร้างรหัสใหม่' : d.status === 413 ? 'playlist รวมกันใหญ่เกินกว่าจะซิงก์ได้ ลบชุดที่ไม่ใช้ออก' : '';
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
      if (d.data.lists.length) lists = lists.filter(function(l){ return l.items.length || l.name !== 'Playlist'; });
      lists.forEach(function(l){ l.u = l.u || Date.now(); });
      syncS = { code:code, rev:d.rev, dirty:false }; syncErr = ''; syncAt = Date.now();
      syncS.dirty = mergeLists(d.data); lsSet('yp5_sync', syncS);
      syncSoon(syncS.dirty ? 100 : 30000);
      toast('เชื่อมแล้ว มี ' + lists.length + ' playlist', 'ok');
    }
  } catch(_) { toast('เชื่อมไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่', 'err'); }
  b.disabled = false; renderSync();
}
function stopSync() {
  if (!confirm('เลิกซิงก์บนเครื่องนี้? playlist ในเครื่องนี้ยังอยู่ครบ และเครื่องอื่นยังซิงก์กันต่อได้')) return;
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
var cenD = lsGet('yp5_cen', null) || {}, cenKey = lsGet('yp5_cenkey', '') || '', cenAt = 0;
var cenV = Number(cenD.v) || 0, cenItems = [];
var CEN_ERR = { key:'รหัสไม่ถูกต้อง', nokey:'ยังไม่ได้ตั้งรหัส playlist กลางใน Cloudflare', busy:'ใส่รหัสผิดหลายครั้ง รอ 1 นาทีแล้วลองใหม่', full:'playlist กลางเต็มแล้ว (2,000 เพลง) ลบเพลงที่ไม่ใช้ก่อน', big:'เพลงในชุดนี้มากเกินไป แบ่งเป็นชุดเล็กลงแล้วส่งใหม่' };
function cenTake(d) {
  if (!Array.isArray(d.items)) return;
  cenV = d.v; cenItems = cleanItems(d.items);
  lsSet('yp5_cen', { v:cenV, items:cenItems.map(function(p){ return { id:p.id, title:p.title, ch:p.ch }; }) });
  renderCen(); if (!el('searchArea').hidden) renderFound();
}
async function cenLoad() {
  if (!canSync() || Date.now() - cenAt < 60000) return;
  cenAt = Date.now();
  try { var r = await fetch(apiUrl('api/central?v=' + (cenItems.length ? cenV : ''))); if (r.ok) cenTake(await r.json()); } catch(_) { cenAt = 0; }
}
function findCentral(raw) {
  var w = raw.toLowerCase().split(/\s+/).filter(Boolean), mine = {};
  if (!w.length || isYtUrl(raw)) return [];
  lists.forEach(function(l){ l.items.forEach(function(p){ mine[p.id] = 1; }); });
  return cenItems.filter(function(p){ var t = (p.title + ' ' + p.ch).toLowerCase(); return !mine[p.id] && w.every(function(x){ return t.indexOf(x) >= 0; }); });
}
function cenRow(item, del) {
  var d = document.createElement('div'), has = playlist.some(function(p){ return p.id === item.id; }); d.className = 'pf-row';
  d.innerHTML = '<img src="' + item.thumb + '" alt="" loading="lazy"><div><div class="q-singer" title="' + esc(item.title) + '">' + esc(item.title) + '</div><div class="q-song">' + esc(item.ch) + '</div></div>'
    + '<button class="btn-sm">' + (has ? '✓ เพิ่มแล้ว' : '+ เพิ่ม') + '</button><button class="btn-sm">🎤 เข้าคิว</button>' + (del ? '<button class="btn-sm" title="ลบออกจาก playlist กลาง">🗑</button>' : '');
  var b = d.querySelectorAll('button');
  b[0].disabled = has;
  b[0].setAttribute('aria-label', 'เพิ่มเข้า playlist: ' + item.title); b[1].setAttribute('aria-label', 'เข้าคิวร้อง: ' + item.title);
  b[0].onclick = function(){ if (addToPl(item)) { addQueueCard(item); renderCen(); } };
  b[1].onclick = function(){ askSinger({ item:item }); };
  if (del) { b[2].setAttribute('aria-label', 'ลบออกจาก playlist กลาง: ' + item.title);
    b[2].onclick = function(){ if (confirm('ลบ "' + item.title + '" ออกจาก playlist กลาง? ทุกคนจะไม่เห็นเพลงนี้')) cenEdit({ del:[item.id] }); }; }
  return d;
}
function openCen() { el('cenQ').value = ''; el('cenDlg').showModal(); renderCen(); cenLoad(); }
function renderCen() {
  el('cenBtn').hidden = !canSync();
  el('cenBtn').textContent = '🌐 playlist กลาง' + (cenItems.length ? ' (' + cenItems.length + ')' : '');
  if (!el('cenDlg').open) return;
  var w = el('cenQ').value.toLowerCase().split(/\s+/).filter(Boolean), box = el('cenList');
  var hit = cenItems.filter(function(p){ var t = (p.title + ' ' + p.ch).toLowerCase(); return w.every(function(x){ return t.indexOf(x) >= 0; }); });
  el('cenSum').textContent = !cenItems.length ? 'ยังไม่มีเพลงกลาง' : !hit.length ? 'ไม่พบเพลงนี้ใน playlist กลาง'
    : (w.length ? 'พบ ' + hit.length : 'ทุกคนใช้ร่วมกัน ' + hit.length) + ' เพลง' + (hit.length > 200 ? ' แสดง 200 เพลงแรก พิมพ์ชื่อเพื่อหาต่อ' : '');
  box.innerHTML = '';
  hit.slice(0,200).forEach(function(p){ box.appendChild(cenRow(p, !!cenKey)); });
  el('cenLogin').hidden = !!cenKey; el('cenTools').hidden = !cenKey;
  el('cenPush').textContent = 'ส่ง "' + plName + '" (' + playlist.length + ' เพลง) ขึ้นกลาง';
}
async function cenEdit(body, key) {
  var r, d = {};
  try {
    r = await fetch(apiUrl('api/central'), { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(Object.assign({ key:key || cenKey }, body)) });
    d = await r.json();
  } catch(_) {}
  if (r && r.ok) { cenTake(d); return d; }
  if (d.error === 'key' && !key) cenLock();
  toast(CEN_ERR[d.error] || 'แก้ playlist กลางไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่', 'err');
  return null;
}
async function cenUnlock() {
  var k = el('cenPw').value.trim();
  if (!k) { el('cenPw').focus(); return; }
  if (await cenEdit({}, k)) { cenKey = k; lsSet('yp5_cenkey', k); el('cenPw').value = ''; renderCen(); toast('แก้ playlist กลางได้แล้ว', 'ok'); }
}
function cenLock() { cenKey = ''; lsSet('yp5_cenkey', ''); renderCen(); }
async function cenPush() {
  if (!playlist.length) { toast('playlist นี้ยังไม่มีเพลง', 'err'); return; }
  el('cenPush').disabled = true;
  var d = await cenEdit({ add:playlist.map(function(p){ return { id:p.id, title:p.title, ch:p.ch }; }) });
  el('cenPush').disabled = false;
  if (d) toast(d.added ? 'ส่งขึ้นกลาง ' + d.added + ' เพลงแล้ว' : 'ทุกเพลงในชุดนี้อยู่ใน playlist กลางแล้ว', 'ok');
}

function initExtras() {
  if (canSync()) cenItems = cleanItems(cenD.items);
  renderCen(); cenLoad();
  resetSigs(); renderListSelects(); renderRemote();
  el('fxSel').value = fxMode; if (!el('fxSel').value) el('fxSel').value = fxMode = '0';
  if (fxMode !== '0') loadApplause();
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
