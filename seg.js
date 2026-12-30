// ═══════════════════════════════════════════
// เพลงที่เป็นช่วงหนึ่งของคลิปรวมเพลง — ใช้ร่วมกันทั้งจอหลักและจอ 2
//   รหัสเพลงปกติ  = รหัสวิดีโอ 11 ตัว
//   รหัสช่วงเพลง   = รหัสวิดีโอ~เริ่ม-จบ (วินาที)  เช่น qTcHc8vHwj0~197-383 · จบ 0 = ถึงท้ายคลิป
// ส่วนอื่นของแอปมองช่วงเพลงเป็นเพลงธรรมดาได้เลย: เวลาเริ่มที่ 0 ความยาวเท่าช่วง และมีเหตุการณ์ "จบ" ตามปกติ
// ═══════════════════════════════════════════
var SONG_ID = /^[A-Za-z0-9_-]{11}(~\d{1,5}-\d{1,5})?$/;
function vidOf(id) { return String(id).split('~')[0]; }
function segOf(id) {
  var m = /~(\d+)-(\d+)$/.exec(id); if (!m) return null;
  var s = +m[1], e = +m[2]; return { s:s, e:e > s ? e : 0 };
}
function segId(vid, s, e) { return vid + '~' + Math.max(0, Math.round(s)) + '-' + Math.max(0, Math.round(e || 0)); }

// ครอบ player ของ YouTube (เรียกใน onReady) · onState = ตัวรับ onStateChange เดิม
function segPlayer(p, onState) {
  var seg = null, inside = false, ended = false, mute2 = 0;
  var load = p.loadVideoById, time = p.getCurrentTime, dur = p.getDuration, seek = p.seekTo;
  function end() { var d = dur.call(p) || 0; return seg.e && (!d || seg.e < d) ? seg.e : d; }
  p.loadVideoById = function(o) {
    seg = segOf(o.videoId); inside = ended = false;
    load.call(p, { videoId:vidOf(o.videoId), startSeconds:(seg ? seg.s : 0) + (o.startSeconds || 0) });
  };
  p.getCurrentTime = function() {
    var t = time.call(p) || 0; return seg ? Math.max(0, Math.min(t, end() || t) - seg.s) : t;
  };
  p.getDuration = function() { var d = dur.call(p) || 0; return seg && d ? Math.max(0, end() - seg.s) : d; };
  p.seekTo = function(t, a) { if (seg) { ended = false; t += seg.s; } seek.call(p, t, a); };
  // กรองเหตุการณ์ก่อนส่งให้ตัวรับเดิม — คืน false = ไม่ต้องทำอะไร
  p.segState = function(n) {
    if (n === 2 && Date.now() < mute2) { mute2 = 0; return false; }      // หยุดเพราะจบช่วง ไม่ใช่ผู้ใช้กดพัก
    if (!seg) return true;
    if (n === 0) { if (ended) return false; ended = true; }
    if (n === 1 && ended) { ended = inside = false; seek.call(p, seg.s, true); }      // กดเล่นซ้ำหลังจบ → เริ่มต้นช่วงใหม่
    return true;
  };
  setInterval(function() {
    if (!seg || !seg.e || ended || p.getPlayerState() !== 1) return;      // ระหว่างโฆษณาสถานะไม่ใช่ 1
    var t = time.call(p) || 0;
    if (t < seg.e) { if (t >= seg.s - 3) inside = true; return; }
    if (!inside) return;                                                   // เวลาของเพลงก่อนหน้าที่ยังค้างอยู่
    mute2 = Date.now() + 1500;                                             // ended ตั้งใน segState
    p.pauseVideo(); onState({ data:0, seg:true });
  }, 200);
}

// ── อ่านรายชื่อเพลงจากคำอธิบายคลิป ──
// lines = บรรทัดที่มีเวลา → [{s, e, title, odd}] · ไม่ถึง 3 เพลงหรือเวลาส่วนใหญ่ไม่เรียงกัน = ไม่ใช่รายการเพลง
// พิมพ์เวลาผิดบางเพลง (ไม่เรียง หรือเกินความยาวคลิป) → กะเวลาจากเพลงข้างเคียง · odd = เวลาไม่น่าเชื่อถือ ให้ผู้ใช้ตรวจ
function songTimes(lines, dur) {
  var out = [], T = /(?:(\d{1,2}):(\d{1,2}):([0-5]?\d)|(\d{1,3}):([0-5]\d))(?!\d)/g;
  (lines || []).forEach(function(x) {
    T.lastIndex = 0; var m = T.exec(x); if (!m) return;
    var t = x.replace(T, ' ').replace(/[\[(（【]\s*[-–—~]?\s*[\])）】]/g, ' ')
      .replace(/^[\s\-–—:|.,•►▶●*~>]+/, '').replace(/^(?:#|no\.?|เพลงที่|ลำดับที่)?\s*\d{1,3}\s*[.)\]:\-–]\s*/i, '')
      .replace(/^[\s\-–—:|.,•►▶●*~>]+|[\s\-–—:|,•~>]+$/g, '').replace(/\s+/g, ' ');
    if (t) out.push({ s:m[1] ? +m[1]*3600 + +m[2]*60 + +m[3] : +m[4]*60 + +m[5], title:t.slice(0, 120) });
  });
  if (out.length < 3) return [];
  // ชุดเวลาที่เรียงกันยาวที่สุดคือเวลาที่ถูก ที่เหลือคือพิมพ์ผิด
  var best = -1, n = out.map(function(){ return 0; }), from = [];
  out.forEach(function(x, i) {
    if (dur && x.s >= dur) return;
    n[i] = 1; from[i] = -1;
    for (var j = 0; j < i; j++) if (n[j] && out[j].s < x.s && n[j] + 1 > n[i]) { n[i] = n[j] + 1; from[i] = j; }
    if (best < 0 || n[i] > n[best]) best = i;
  });
  if (best < 0 || out.length - n[best] > Math.max(1, out.length * 0.1)) return [];
  for (var good = {}, k = best; k >= 0; k = from[k]) good[k] = 1;
  for (var i = 0; i < out.length; i++) {
    if (good[i]) continue;
    var a = i ? out[i-1].s : 0, z = i + 1; while (z < out.length && !good[z]) z++;
    var end = z < out.length ? out[z].s : dur; if (!end) return [];
    out[i].s = i ? Math.round(a + (end - a) / (z - i + 1)) : 0; out[i].odd = true; if (i) out[i-1].odd = true;
  }
  if (out.some(function(x, i){ return i && x.s <= out[i-1].s; })) return [];
  out.forEach(function(x, i) {
    x.e = i < out.length-1 ? out[i+1].s : 0;
    if (x.e && x.e - x.s < 45) { x.odd = true; out[i+1].odd = true; }
  });
  return out;
}
