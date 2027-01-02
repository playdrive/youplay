// แยกชื่อศิลปินจากชื่อคลิป — ใช้ร่วมกันทั้งหน้าหลักและ Worker (มือถือเลือกตามศิลปิน) จึงนับตรงกัน
(function(g) {
var B = /[\[【「『(][^\]】」』)]*[\]】」』)]/g, FT = /[\s(\[](?:feat|ft)[.\s]\s*([^)\]】」|]+)/;
function cut(t) {
  return t.replace(/\s(เพลง(ลูกกรุง|ลูกทุ่ง|ใต้|ใหม่)|official|ost)(\s.*)?$/, '').split(/\s+[-–—_|:：~≠]+\s*|[|:：≠]\s*|[-–—]\s+/).map(function(x){ return x.replace(/\s+/g, ' ').trim(); })
    .filter(function(x){ return x && !/^(official|karaoke|คาราโอเกะ|mv|m\/v|lyrics?|audio|อัลบั้ม|ชุด|ost)/.test(x); }).slice(0, 2);
}
// → [ส่วนแรก, ส่วนที่สอง] ตัวพิมพ์เล็ก ตัดวงเล็บและคำบอกชนิดคลิปออก
function split(title) {
  var s = am(title.toLowerCase()).replace(/^\s*(dvd\s*)?(karaoke|คาราโอเกะ|mv|official\s*mv)\s*[:：]?\s+/, ''), a = cut(s.replace(B, ' '));
  return a.length < 2 ? cut(s.replace(B, ' | ')) : a;      // "เพลง (Pleng) ศิลปิน" ไม่มีขีดคั่น
}
function names(x) { return x.split(/\s*[,&\/+]\s*|\s+(?:x|และ|feat\.?|ft\.?)\s+/).map(function(n){ return n.trim(); }).filter(Boolean); }
function feat(title) { var f = title.toLowerCase().match(FT); return f ? f[1].trim() : ''; }
// ชื่อเดียวกันที่เขียนต่างกันเล็กน้อย → รหัสเดียวกัน (เว้นวรรค, "วง", "อาร์ สยาม")
function am(s) { return s.replace(/\u0e4d\u0e32/g, '\u0e33'); }      // ํ + า พิมพ์แยก = ำ
function key(n) { return am(n.toLowerCase()).replace(/^วง\s*(?!จันทร์|เดือน|ศ์|ดนตรี)(?=\S{2})/, '').replace(/\s*(อาร์\s*สยาม|rsiam|ท็อปไลน์|official)\s*$/, '').replace(/[\s."'“”]/g, ''); }
// รหัสของทุกชื่อที่ปรากฏในชื่อคลิป (ทั้งสองส่วนและ feat.)
function keys(title) {
  var a = split(title), f = feat(title), o = [];
  if (a.length > 1 || f) (a.length > 1 ? a : []).concat(f ? [f] : []).forEach(function(s){ names(s).forEach(function(n){ var k = key(n); if (k && o.indexOf(k) < 0) o.push(k); }); });
  return o;
}
// ทั้งแอปดูคาราโอเกะจากชื่อคลิป → ย้ายหมวดข้ามฝั่งแล้วชื่อต้องตรงกับหมวดใหม่ด้วย · KW = คำใน AUTO_KAR และ KAR_T (extras.js) รวมกัน
var KW = /(?:karaoke|カラオケ|ｶﾗｵｹ|노래방|가라오케|卡拉\s*ok|伴奏|คาราโอเก|คาราโอะเก|backing track|instrumental|minus ?one|ตัดเสียงร้อง|ดนตรีล้วน|k+a+r?a*o+k+e|คารา?โอ?เก|カラオケ|ｶﾗｵｹ|(tj|태진|금영)\s*노래방|卡拉\s*ok|伴奏|ฝึกร้อง|sing[\s-]?along)ะ?/gi;
function unkar(s) { return s.replace(KW, ' ').replace(/[\[(【]\s*(official|version|ver\.?|ฉบับ|เวอร์ชั่?น|video|hd|4k)?\s*[\])】]/gi, ' ').replace(/#(?=\s|$)/g, ' ').replace(/([\[(【])\s+/g, '$1').replace(/\s+([\])】])/g, '$1').replace(/\s+/g, ' ').replace(/^[\s\-–—:|]+|[\s\-–—:|]+$/g, ''); }
function retitle(p, kar) {
  if (kar) return { title:/karaoke|คาราโอเก/i.test(p.title) ? p.title : p.title.slice(0, 105) + ' (คาราโอเกะ)', ch:p.ch };
  return { title:unkar(p.title) || p.title, ch:p.ch.search(KW) < 0 ? p.ch : unkar(p.ch) || p.ch };
}
g.YPA = { am:am, split:split, names:names, feat:feat, key:key, keys:keys, retitle:retitle };
})(globalThis);
