// คำแนะนำปุ่ม (hint) แบบของแอป แทน title ของเบราว์เซอร์
// โค้ดส่วนอื่นใช้ title ตามปกติ · ชี้ที่ปุ่ม → เก็บ title ไว้ชั่วคราวแล้วแสดงกล่องนี้แทน · เลิกชี้ → คืน title ให้เหมือนเดิม
(function() {
  var WAIT = 450, box = document.createElement('div'), cur = null, text = '', timer = 0, watch = 0, shut = 0, tab = false, at = null, named = false;
  box.id = 'tip'; box.setAttribute('role', 'tooltip'); if (box.showPopover) box.popover = 'manual'; else box.hidden = true;
  document.body.appendChild(box);
  // โค้ดเปลี่ยน title ระหว่างชี้อยู่ (เช่น ปุ่มเล่นซ้ำ) → เปลี่ยนข้อความตาม
  var seen = new MutationObserver(function(){ if (cur && cur.title) { take(); if (shown()) show(); } });
  function shown() { return box.popover ? box.matches(':popover-open') : !box.hidden; }
  function take() {
    text = cur.title; cur.removeAttribute('title'); seen.takeRecords();
    if (named) cur.removeAttribute('aria-label');
    named = !cur.hasAttribute('aria-label') && !/[A-Za-z\u0E00-\u0E7F]/.test(cur.textContent) && !cur.labels;      // ปุ่มไอคอนล้วน → โปรแกรมอ่านจอยังอ่านชื่อได้
    if (named) cur.setAttribute('aria-label', text);
  }
  function enter(e, key) {
    if (e === cur) return;
    leave(); if (!e) return;
    cur = e; take(); seen.observe(e, { attributes:true, attributeFilter:['title'] });
    timer = setTimeout(show, key || Date.now() - shut < 250 ? 60 : WAIT);
  }
  function leave() {
    if (!cur) return;
    hide(); seen.disconnect();
    if (named) cur.removeAttribute('aria-label');
    if (!cur.hasAttribute('title')) cur.title = text;
    cur = null; named = false;
  }
  function hide() {
    clearTimeout(timer); clearInterval(watch);
    if (shown()) { shut = Date.now(); if (box.popover) box.hidePopover(); else box.hidden = true; }
  }
  function show() {
    if (!cur || !cur.isConnected || !text) { leave(); return; }
    hide(); box.textContent = text;
    if (box.popover) box.showPopover(); else box.hidden = false;      // popover = อยู่เหนือกล่องโต้ตอบและโหมดเต็มจอ
    var r = cur.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, W = document.documentElement.clientWidth, H = window.innerHeight;
    if (at && (r.width > 320 || r.height > 120)) r = { left:at.x, right:at.x, top:at.y - 4, bottom:at.y + 16 };      // ของชิ้นใหญ่ → แสดงใกล้เมาส์
    var y = r.bottom + 8; if (y + h > H - 6) y = r.top - h - 8;
    box.style.left = Math.max(6, Math.min((r.left + r.right - w) / 2, W - w - 6)) + 'px'; box.style.top = Math.max(6, y) + 'px';
    watch = setInterval(function(){ if (!cur || !cur.isConnected || !cur.getClientRects().length) leave(); }, 250);
  }
  function find(t) { return t && t.closest ? (cur && cur.contains(t) && !(t.closest('[title]') && cur.contains(t.closest('[title]'))) ? cur : t.closest('[title]')) : null; }
  document.addEventListener('pointerover', function(e) {
    if (e.pointerType === 'touch') return;
    tab = false; at = { x:e.clientX, y:e.clientY }; enter(find(e.target));
  }, true);
  document.addEventListener('pointermove', function(e){ if (e.pointerType !== 'touch') at = { x:e.clientX, y:e.clientY }; }, { capture:true, passive:true });
  document.documentElement.addEventListener('pointerleave', leave);
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('scroll', hide, true);
  document.addEventListener('dragstart', hide, true);
  window.addEventListener('blur', leave);
  document.addEventListener('keydown', function(e){ tab = e.key === 'Tab'; if (!tab) hide(); }, true);
  // เลื่อนด้วยปุ่ม Tab ก็เห็นคำแนะนำ
  document.addEventListener('focusin', function(e){ if (tab) { at = null; enter(find(e.target), true); } });
  document.addEventListener('focusout', function(){ if (tab) leave(); });
})();
