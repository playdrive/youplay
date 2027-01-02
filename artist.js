// แยกชื่อศิลปินจากชื่อคลิป — ใช้ร่วมกันทั้งหน้าหลักและ Worker (มือถือเลือกตามศิลปิน) จึงนับตรงกัน
(function(g) {
var B = /[\[【「『(][^\]】」』)]*[\]】」』)]/g, FT = /[\s(\[](?:feat|ft)[.\s]\s*([^()\[\]【】「」|]+)/;
// คนแก้ชื่อเองแล้ว = "เพลง⁣ - ศิลปิน (ท้ายชื่อ)" มีอักขระที่มองไม่เห็นหน้าขีด → รู้แน่ว่าฝั่งไหนเป็นศิลปิน ไม่ต้องเดา
var MARK = '\u2063';
function cut(t) {
  return t.replace(/\s(เพลง(ลูกกรุง|ลูกทุ่ง|ใต้|ใหม่)|official|ost)(\s.*)?$/, '').split(/\s+[-–—_|:：~≠]+\s*|[|:：≠]\s*|[-–—]\s+/).map(function(x){ return x.replace(/\s+/g, ' ').trim(); })
    .filter(function(x){ return x && !/^(official|karaoke|คาราโอเกะ|mv|m\/v|lyrics?|audio|อัลบั้ม|ชุด|ost)/.test(x); });
}
// "เพลง คาราโอเกะเพลงคู่ ชาย - หญิง" = ชื่อหลังคำว่าเพลงคู่เป็นศิลปินทั้งคู่
var DUO = /^(\S.*?)\s*(?:[-–—]\s*)?(?:คาราโอเกะ|karaoke)\s*เพลงคู่\s+(?!สำหรับ|จังหวะ|version|ver\.|ผสาน|ดนตรี|mashup|cover)([^\s\-–—].*)$/;
// → [ส่วนแรก, ส่วนที่สอง] + .more = ส่วนที่เหลือ เช่น "เพลง - วินัย - ศรีสุดา" · ตัวพิมพ์เล็ก ตัดวงเล็บและคำบอกชนิดคลิปออก
function split(title) {
  var m = title.indexOf(MARK); if (m >= 0) { var f = [title.slice(0, m), title.slice(m + 1).replace(/^\s*-\s*/, '')].map(function(x){ return am(x.toLowerCase()).replace(B, ' ').replace(/\s+/g, ' ').trim(); }); if (f[0] && f[1]) { f.fix = true; return f; } }
  var s = am(title.toLowerCase()).replace(/^\s*(dvd\s*)?(karaoke|คาราโอเกะ|mv|official\s*mv)\s*[:：]?\s+/, ''), c = s.replace(B, ' ').replace(/\s+/g, ' ').trim(), a, d = c.match(DUO);
  if (d) { a = [d[1].trim(), d[2].trim()]; a.fix = a.duo = true; return a; }
  a = cut(s.replace(B, ' ')); if (a.length < 2) a = cut(s.replace(B, ' | ')).slice(0, 2);
  var o = a.slice(0, 2); if (a.length > 2) { var q = cut(c.split(/[|:：≠~]/)[0]); if (q.length > 2 && q[0] === a[0] && q[1] === a[1]) o.more = q.slice(2, 6); }      // หลัง | มักเป็นชื่อช่อง ไม่ใช่คนร้อง
  return o;      // "เพลง (Pleng) ศิลปิน" ไม่มีขีดคั่น
}
function names(x) { return x.split(/\s*[,&\/+]\s*|\s+[-–—]\s*|\s*[-–—]\s+|\s+(?:x|และ|กับ|vs\.?)\s+|\s+(?:feat|ft)(?:\.\s*|\s+)/).map(function(n){ return n.trim(); }).filter(Boolean); }
// ชื่อทุกคนที่ร้องด้วยกัน ตัวพิมพ์เดิม
function people(s) { var low = s.toLowerCase(), at = 0; return names(low).map(function(n){ var i = low.indexOf(n, at); if (i < 0) return n; at = i + n.length; return s.slice(i, at); }); }
function feat(title) { var f = title.toLowerCase().match(FT); return f ? f[1].trim() : ''; }
// ชื่อเดียวกันที่เขียนต่างกันเล็กน้อย → รหัสเดียวกัน (เว้นวรรค, "วง", "อาร์ สยาม")
function am(s) { return s.replace(/\u0e4d\u0e32/g, '\u0e33'); }      // ํ + า พิมพ์แยก = ำ
var END = /\s*(อาร์\s*สยาม|rsiam|ท็อปไลน์|official)\s*$|\s+(karaoke|คาราโอเกะ|ต้นฉบับเดิม|original|music video|mv)\s*$/;
function raw(n) { var k = am(n.toLowerCase()).split(MARK).join('').replace(/^วง\s*(?!จันทร์|เดือน|ศ์|ดนตรี)(?=\S{2})/, ''), t; while ((t = k.replace(END, '')) !== k && t.trim()) k = t; return k.replace(/[\s."'“”]/g, ''); }
// ชื่อที่คนรวมไว้ว่าเป็นคนเดียวกัน: { รหัส: 'ชื่อที่ถูกต้อง' } · '' = ไม่ใช่ศิลปิน
var AL = new Map(), NM = new Map();
function alias(o) {
  AL = new Map(); NM = new Map(); o = o || {};
  Object.keys(o).forEach(function(k) {
    var n = o[k], to = raw(n), i = 0; if (n) NM.set(to, n);
    while (to && to !== k && typeof o[to] === 'string' && raw(o[to]) !== to && i++ < 5) { n = o[to]; to = raw(n); }
    if (to !== k) AL.set(k, to);
  });
}
// คำที่ติดท้ายชื่อศิลปิน ("ทศพล หิมพานต์ ชุด ปากหวาน", "หนู มิเตอร์ คีย์ G", "สุเทพ วงศ์กำแหง #เพลงดัง") → ตัดตั้งแต่คำนั้นไปจนจบ
// ใช้กับชื่อเพลงด้วย จึงเลือกเฉพาะคำที่ไม่ใช่เนื้อชื่อเพลง เช่น live ต้องตามด้วย ver และ l / i ต้องอยู่หลังอักษรไทย
var TAIL = /(\S)(?:\s*[#❤🎤♥【]|\s+ชุด(?:ที่)?\s*\S|\s+(?:l\s+)?คีย์\s*(?:ผู้|ชาย|หญิง|[a-g](?![a-z]{2}))|\s+(?:คาราโอเกะ|karaoke)\s|\s+live\s+ver|\s+cover(?:$|\s+(?:ver|by|โดย|คาราโอเกะ|karaoke|[li]\s))|\s+ลิขสิทธิ์|\s+ต้นฉบับ|\s+(?:official|lyrics?|full hd|hd|4k|master|mv)(?:\s|\]|$)|\s+เพลง(?:ใต้|เพื่อชีวิต|ใหม่|ฮิต)|\s+ลูกทุ่งเพลงฮิต|\s+เสียงคมชัด|\s+(?:มิดี้|midi)(?:\s|$)|\s+backing track).*$/u, SEP = /([ก-๙])\s+[li]\s+\S.*$/;
function bare(n) { var t = n.replace(MARK, ''), low = t.toLowerCase(), b = low.length === t.length ? low.replace(TAIL, '$1').replace(SEP, '$1').trim() : t; if (b === low.trim() || /^(#|midi|มิดี้|คีย์|ดนตรี|คาราโอเกะ|karaoke|cover|piano|mv|beh|by|ver|[\d(])/.test(b)) return n; b = b.replace(/\s+[li]$/, ''); return raw(b).length >= 2 ? t.slice(0, t.length - t.trimStart().length + b.length).trim() : n; }
function key(n) { var k = raw(n), t = AL.get(k), b; if (t === undefined && (b = bare(n)) !== n) { k = raw(b); t = AL.get(k); } return t === undefined ? k : t; }      // '' = ไม่ใช่ศิลปิน
function also(k) { var o = [k]; AL.forEach(function(t, x){ if (t === k) o.push(x); }); return o; }      // ทุกรหัสที่รวมเป็นคนนี้
// รหัสของทุกชื่อที่ปรากฏในชื่อคลิป (ทั้งสองส่วนและ feat.)
function keys(title) {
  var a = split(title), f = feat(title), o = [];
  if (a.length > 1 || f) (a.fix ? [a[1]] : a.length > 1 ? a : []).concat(a.more || [], f ? [f] : []).forEach(function(s){ names(s).forEach(function(n){ var k = key(n); if (k && o.indexOf(k) < 0) o.push(k); }); });
  return o;
}
// ทั้งแอปดูคาราโอเกะจากชื่อคลิป → ย้ายหมวดข้ามฝั่งแล้วชื่อต้องตรงกับหมวดใหม่ด้วย · KW = คำใน AUTO_KAR และ KAR_T (extras.js) รวมกัน
var KW = /(?:karaoke|カラオケ|ｶﾗｵｹ|노래방|가라오케|卡拉\s*ok|伴奏|คาราโอเก|คาราโอะเก|backing track|instrumental|minus ?one|ตัดเสียงร้อง|ดนตรีล้วน|k+a+r?a*o+k+e|คารา?โอ?เก|カラオケ|ｶﾗｵｹ|(tj|태진|금영)\s*노래방|卡拉\s*ok|伴奏|ฝึกร้อง|sing[\s-]?along)ะ?/gi;
function unkar(s) { return s.replace(KW, ' ').replace(/[\[(【]\s*(official|version|ver\.?|ฉบับ|เวอร์ชั่?น|video|hd|4k)?\s*[\])】]/gi, ' ').replace(/#(?=\s|$)/g, ' ').replace(/([\[(【])\s+/g, '$1').replace(/\s+([\])】])/g, '$1').replace(/\s+/g, ' ').replace(/^[\s\-–—:|]+|[\s\-–—:|]+$/g, ''); }
function retitle(p, kar) {
  if (kar) return { title:/karaoke|คาราโอเก/i.test(p.title) ? p.title : p.title.slice(0, 105) + ' (คาราโอเกะ)', ch:p.ch };
  return { title:unkar(p.title) || p.title, ch:p.ch.search(KW) < 0 ? p.ch : unkar(p.ch) || p.ch };
}
// แยกชื่อเพื่อแก้ไข → { song, artist, tail } ตัวพิมพ์เดิม · side = ฝั่งที่เป็นศิลปิน (0/1)
function parts(title, side) {
  var T = am(title), low = T.toLowerCase(), a = split(T), org = function(x){ var i = low.replace(MARK, ' ').indexOf(x); return i < 0 ? x : T.slice(i, i + x.length); };
  var tail = (T.match(new RegExp(B.source, 'g')) || []).filter(function(x){ var y = x.slice(1, -1).toLowerCase().replace(/\s+/g, ' ').trim(); return a.indexOf(y) < 0; }).join(' ');
  if (a.length < 2) return { song:T.replace(B, ' ').replace(/\s+/g, ' ').trim(), artist:'', tail:tail };
  if (a.fix) side = 1; if (a.duo) tail = ('(คาราโอเกะเพลงคู่) ' + tail).trim();
  var more = (a.more || []).map(org).join(' / ');      // ส่วนที่สามขึ้นไป: เพลงอยู่หน้า → คนร้องคนอื่น · ศิลปินอยู่หน้า → ข้อความท้ายชื่อ
  return { song:org(a[1-side]), artist:org(a[side]) + (more && side ? ' / ' + more : ''), tail:more && !side ? ('(' + more + ') ' + tail).trim() : tail };
}
function compose(p) {
  var c = function(x){ return String(x || '').split(MARK).join('').replace(/\s+/g, ' ').trim(); }, s = c(p.song), a = c(p.artist), t = c(p.tail);
  if (t && t.replace(B, '').trim()) t = '(' + t.replace(/[\[\]()【】]/g, ' ').replace(/\s+/g, ' ').trim() + ')';
  return s + (a ? MARK + ' - ' + a : '') + (t ? ' ' + t : '');
}
g.YPA = { raw:raw, alias:alias, also:also, nameOf:function(k){ return NM.get(k) || ''; }, parts:parts, compose:compose, isKar:function(t){ return String(t).search(KW) >= 0; },  am:am, split:split, names:names, people:people, feat:feat, key:key, bare:bare, keys:keys, retitle:retitle };
})(globalThis);
