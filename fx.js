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
// พลุขึ้นฟ้าแล้วแตกเป็นดวง — คืนฟังก์ชันสำหรับหยุด
function fireworks(cv, ms) {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return function(){};
  var g = cv.getContext('2d'), W, H, u;
  function fit() { if (W === cv.offsetWidth && H === cv.offsetHeight) return; W = cv.width = cv.offsetWidth; H = cv.height = cv.offsetHeight; u = Math.max(2, Math.min(W,H)/170); }
  fit();
  var colors = ['#ff4d6d','#2dd4bf','#fbbf24','#a78bfa','#7dd3fc','#ffffff'], shells = [], sparks = [], raf, t0 = performance.now(), last = t0;
  for (var i = 0; i*.38 < ms/1000-1.9; i++)      // ลูกสุดท้ายแตกและจางหมดก่อนจบ · สลับซ้ายขวาให้ไม่ทับคะแนนตรงกลาง
    shells.push({ at:i*.38, x:i%2 ? .66+Math.random()*.26 : .08+Math.random()*.26, y:.15+Math.random()*.35, c:colors[i%6], c2:colors[(i+2)%6] });
  function burst(s) {
    var n = 90, R = Math.min(W,H)*(.55+Math.random()*.3);
    for (var k = 0; k < n; k++) {
      var a = Math.PI*2*k/n, v = R*(k%3 ? .8+Math.random()*.3 : .4+Math.random()*.2);
      sparks.push({ x:s.x*W, y:s.y*H, vx:Math.cos(a)*v, vy:Math.sin(a)*v, c:k%3 ? s.c : s.c2, t:0, life:1+Math.random()*.5 });
    }
  }
  function draw(now) {
    var dt = Math.min(.05, (now-last)/1000), t = (now-t0)/1000; last = now; fit();      // ลากขยายจอระหว่างพลุ → วาดตามขนาดใหม่
    g.clearRect(0,0,W,H); g.lineCap = 'round'; g.lineWidth = u;
    shells = shells.filter(function(s) {
      var p = (t-s.at)/.6; if (p < 0) return true;
      if (p >= 1) { burst(s); return false; }
      var x = s.x*W, y = H-(H-s.y*H)*(1-(1-p)*(1-p));
      g.globalAlpha = .9; g.strokeStyle = '#ffe9b0'; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y+H*.06*(1-p)+u); g.stroke();
      return true;
    });
    sparks = sparks.filter(function(b) {
      b.t += dt; if (b.t >= b.life) return false;
      var drag = Math.exp(-2.2*dt); b.vx *= drag; b.vy = b.vy*drag + H*.22*dt; b.x += b.vx*dt; b.y += b.vy*dt;
      g.globalAlpha = Math.min(1, 1.6*(1-b.t/b.life)); g.strokeStyle = b.c; g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x-b.vx*.09, b.y-b.vy*.09); g.stroke();
      return true;
    });
    g.globalAlpha = 1;
    if (now-t0 < ms) raf = requestAnimationFrame(draw); else g.clearRect(0,0,W,H);
  }
  raf = requestAnimationFrame(draw);
  return function(){ cancelAnimationFrame(raf); g.clearRect(0,0,W,H); };
}
function fxDraw(fx, cv, ms) { return (fx.fire ? fireworks : confetti)(cv, ms); }
function fxHtml(fx, esc) {
  return '<canvas></canvas><div class="fx-t">' + (fx.fire ? '🎆' : '👏') + ' ขอบคุณ<b>' + esc(fx.singer) + '</b>'
    + (fx.score ? '<span class="fx-s">' + Number(fx.score) + '</span>คะแนน' : '') + '</div>';
}
// เสียงจริงของเอฟเฟกต์ (CC0 จาก freesound.org)
//   applause.mp3  — "cheering and clapping crowd 1" โดย AlaskaRobotics, /s/221568
//   fireworks.mp3 — "Firework Show (Short)" โดย RyanKingArt, /s/525157 (ตัด 6 วินาทีแรก)
var fxAudio = null, fxBuf = {}, fxLoad = {};
// โหลดไว้ล่วงหน้าเมื่อเลือกเอฟเฟกต์ เพลงจบแล้วเสียงจะได้ขึ้นทันที
function loadSound(name) {
  var O = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (fxLoad[name] || !O) return;
  fxLoad[name] = fetch(name + '.mp3').then(function(r){ if (!r.ok) throw 0; return r.arrayBuffer(); })
    .then(function(b){ return new O(1, 1, 44100).decodeAudioData(b); })
    .then(function(b){ fxBuf[name] = b; }).catch(function(){ fxLoad[name] = null; });   // โหลดไม่ได้ → ลองใหม่ครั้งหน้า
}
// เล่นเสียง sec วินาที แล้วค่อยๆ เบาลง — คืนฟังก์ชันสำหรับหยุด
function playSound(name, level, sec) {
  var C = window.AudioContext || window.webkitAudioContext, off = false, src = null;
  if (!C || level <= 0) return function(){};
  loadSound(name);
  var began = Date.now();
  Promise.resolve(fxLoad[name]).then(function() {
    var late = (Date.now()-began)/1000, buf = fxBuf[name];
    if (off || !buf || late > 2) return;
    fxAudio = fxAudio || new C(); fxAudio.resume();
    var t = fxAudio.currentTime, len = Math.min(sec-late, buf.duration), v = fxAudio.createGain();
    src = fxAudio.createBufferSource(); src.buffer = buf;
    v.gain.setValueAtTime(level/100, t);
    v.gain.setValueAtTime(level/100, t+Math.max(0,len-1.5));
    v.gain.linearRampToValueAtTime(0, t+len);
    src.connect(v); v.connect(fxAudio.destination); src.start(t, 0, len);
  }).catch(function(){});
  return function(){ off = true; try { src.stop(); } catch(_) {} };
}
