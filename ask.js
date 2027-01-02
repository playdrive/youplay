// กล่องถามยืนยันและข้อความเตือนช่องกรอก แบบของแอป แทนของเบราว์เซอร์ — ใช้ทั้งจอหลักและรีโมต
//   if (!await ask('ลบเพลงนี้?\nรายละเอียด', 'ลบ', true)) return;      บรรทัดแรก = หัวข้อ · true = ลบหรือล้างข้อมูล (ปุ่มแดง เริ่มที่ปุ่มยกเลิก)
(function() {
  var css = document.createElement('style');
  css.textContent = '#askDlg{margin:auto;width:min(420px,92vw);max-height:90vh;overflow-y:auto;box-sizing:border-box;background:#0d0d1a;color:#dde8ff;border:1px solid #3a3a70;border-radius:14px;padding:22px;font-family:Sarabun,sans-serif;}'
    + '#askDlg::backdrop{background:rgba(0,0,0,.65);}'
    + '#askDlg h3{font-size:19px;line-height:1.5;font-weight:700;margin:0;overflow-wrap:anywhere;} #askDlg p{font-size:16px;line-height:1.55;color:#a9b6dd;margin:8px 0 0;overflow-wrap:anywhere;white-space:pre-line;} #askDlg p[hidden]{display:none;}'
    + '#askDlg div{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:10px;margin-top:20px;}'
    + '#askDlg button{font:600 16px/1.3 Sarabun,sans-serif;min-height:46px;min-width:96px;padding:8px 18px;border-radius:10px;border:1px solid #3a3a70;background:#1a1a36;color:#dde8ff;cursor:pointer;} #askDlg button:hover{background:#2a2a55;}'
    + '#askDlg #askOk{background:#0f766e;border-color:#0f766e;color:#fff;} #askDlg #askOk:hover{background:#0d9488;} #askDlg.bad #askOk{background:#c81e4a;border-color:#c81e4a;} #askDlg.bad #askOk:hover{background:#dc2c58;}'
    + '#askDlg button:focus-visible{outline:3px solid #2dd4bf;outline-offset:2px;}'
    + '.inv-msg{flex-basis:100%;margin:6px 0 0!important;color:#ff8fa3!important;font-size:15px!important;} [aria-invalid=true]{border-color:#ff8fa3!important;}';
  document.head.appendChild(css);
  var d = document.createElement('dialog'), done = null;
  d.id = 'askDlg'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-labelledby', 'askT'); d.setAttribute('aria-describedby', 'askP');
  d.innerHTML = '<h3 id="askT"></h3><p id="askP"></p><div><button type="button" id="askNo">ยกเลิก</button><button type="button" id="askOk"></button></div>';
  document.body.appendChild(d);
  var q = function(i){ return d.querySelector('#' + i); };
  function end(v) { var f = done; done = null; if (d.open) d.close(); if (f) f(v); }
  q('askOk').onclick = function(){ end(true); };
  q('askNo').onclick = function(){ end(false); };
  d.addEventListener('close', function(){ if (!d.open) end(false); });      // Esc
  var down = false;                                   // กดที่ว่างนอกกล่อง = ยกเลิก (ต้องเริ่มกดข้างนอกด้วย)
  d.addEventListener('pointerdown', function(e){ down = out(e); });
  d.addEventListener('click', function(e){ if (down && out(e)) end(false); });
  function out(e) { var r = d.getBoundingClientRect(); return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); }
  window.ask = function(text, ok, bad) {
    end(false);
    var i = text.indexOf('\n');
    q('askT').textContent = i < 0 ? text : text.slice(0, i); q('askP').textContent = i < 0 ? '' : text.slice(i + 1); q('askP').hidden = i < 0;
    q('askOk').textContent = ok; d.classList.toggle('bad', !!bad);
    return new Promise(function(f) { done = f; d.showModal(); q(bad ? 'askNo' : 'askOk').focus(); });
  };
  // ช่องกรอกไม่ถูก → บอกใต้ช่อง แทนกล่องลอยของเบราว์เซอร์ · ข้อความมาจาก data-inv
  function clean(f) { var m = f.querySelector('.inv-msg'), x = f.querySelector('[aria-invalid]'); if (m) m.remove(); if (x) { x.removeAttribute('aria-invalid'); x.removeAttribute('aria-errormessage'); } }
  document.addEventListener('invalid', function(e) {
    var x = e.target, f = x.form; e.preventDefault(); if (!f || f.querySelector(':invalid') !== x) return;      // บอกทีละช่อง
    clean(f);
    var m = document.createElement('p'); m.className = 'inv-msg'; m.id = 'invMsg'; m.setAttribute('role', 'alert'); m.textContent = x.dataset.inv || 'กรอกช่องนี้ก่อน';
    if (getComputedStyle(x.parentNode).display === 'flex') x.parentNode.appendChild(m); else x.after(m);
    x.setAttribute('aria-invalid', 'true'); x.setAttribute('aria-errormessage', 'invMsg'); x.focus();
  }, true);
  document.addEventListener('input', function(e){ if (e.target.form) clean(e.target.form); });
  document.addEventListener('close', function(e){ if (e.target.querySelectorAll) e.target.querySelectorAll('form').forEach(clean); }, true);
})();
