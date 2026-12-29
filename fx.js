// เอฟเฟกต์ร้องจบ (ใช้ทั้งจอหลักและจอ 2)
// พลุกระดาษบน canvas — คืนฟังก์ชันสำหรับหยุด
function confetti(cv, ms) {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return function(){};
  var g = cv.getContext('2d'), W = cv.width = cv.offsetWidth, H = cv.height = cv.offsetHeight, u = Math.max(5, W/130);
  var colors = ['#ff4d6d','#2dd4bf','#fbbf24','#a78bfa','#fff'], bits = [], raf, t0 = performance.now(), last = t0;
  for (var i = 0; i < 160; i++) {
    var left = i % 2;
    bits.push({ x:left?0:W, y:H*.75, vx:(left?1:-1)*(.15+Math.random()*.6)*W, vy:-(.5+Math.random()*.9)*H,
      r:Math.random()*6, s:(Math.random()-.5)*12, c:colors[i%5], w:u*(.7+Math.random()), wait:Math.random()*1.2 });
  }
  function draw(now) {
    var dt = Math.min(.05, (now-last)/1000), t = (now-t0)/1000; last = now;
    g.clearRect(0,0,W,H);
    g.globalAlpha = Math.max(0, Math.min(1, (ms/1000-t)));
    bits.forEach(function(b){
      if (t < b.wait) return;
      b.vy += H*1.1*dt; b.vx *= 1-.6*dt; b.x += b.vx*dt; b.y += Math.min(b.vy, H*.35)*dt; b.r += b.s*dt;
      g.save(); g.translate(b.x,b.y); g.rotate(b.r); g.fillStyle = b.c; g.fillRect(-b.w/2,-b.w/4,b.w,b.w/2); g.restore();
    });
    if (now-t0 < ms) raf = requestAnimationFrame(draw); else g.clearRect(0,0,W,H);
  }
  raf = requestAnimationFrame(draw);
  return function(){ cancelAnimationFrame(raf); g.clearRect(0,0,W,H); };
}
function fxHtml(fx, esc) {
  return '<canvas></canvas><div class="fx-t">👏 ขอบคุณ<b>' + esc(fx.singer) + '</b>'
    + (fx.score ? '<span class="fx-s">' + Number(fx.score) + '</span>คะแนน' : '') + '</div>';
}
// เสียงปรบมือจริง (applause.mp3: "cheering and clapping crowd 1" โดย AlaskaRobotics, CC0, freesound.org/s/221568)
var fxAudio = null, clapBuf = null, clapLoad = null;
// โหลดไว้ล่วงหน้าเมื่อเปิดเอฟเฟกต์ เพลงจบแล้วเสียงจะได้ขึ้นทันที
function loadApplause() {
  var O = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (clapLoad || !O) return;
  clapLoad = fetch('applause.mp3').then(function(r){ if (!r.ok) throw 0; return r.arrayBuffer(); })
    .then(function(b){ return new O(1, 1, 44100).decodeAudioData(b); })
    .then(function(b){ clapBuf = b; }).catch(function(){ clapLoad = null; });   // โหลดไม่ได้ → ลองใหม่ครั้งหน้า
}
// เล่นเสียงปรบมือ sec วินาที — คืนฟังก์ชันสำหรับหยุด
function applause(level, sec) {
  var C = window.AudioContext || window.webkitAudioContext, off = false, src = null;
  if (!C || level <= 0) return function(){};
  loadApplause();
  var began = Date.now();
  Promise.resolve(clapLoad).then(function() {
    var late = (Date.now()-began)/1000;
    if (off || !clapBuf || late > 2) return;
    fxAudio = fxAudio || new C(); fxAudio.resume();
    var t = fxAudio.currentTime, len = Math.min(sec-late, clapBuf.duration), v = fxAudio.createGain();
    src = fxAudio.createBufferSource(); src.buffer = clapBuf;
    v.gain.setValueAtTime(level/100, t);
    v.gain.setValueAtTime(level/100, t+Math.max(0,len-1.5));
    v.gain.linearRampToValueAtTime(0, t+len);
    src.connect(v); v.connect(fxAudio.destination); src.start(t, 0, len);
  }).catch(function(){});
  return function(){ off = true; try { src.stop(); } catch(_) {} };
}
