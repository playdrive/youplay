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
// เสียงปรบมือสังเคราะห์ (ไม่ต้องโหลดไฟล์เสียง) — คืนฟังก์ชันสำหรับหยุด
var fxAudio = null;
function applause(level, sec) {
  var C = window.AudioContext || window.webkitAudioContext;
  if (!C || level <= 0) return function(){};
  try {
    fxAudio = fxAudio || new C(); fxAudio.resume();
    var rate = fxAudio.sampleRate, n = Math.floor(rate*sec), buf = fxAudio.createBuffer(2, n, rate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch), claps = Math.floor(sec*90), len = Math.floor(rate*.018);
      for (var k = 0; k < claps; k++) {
        var at = Math.floor(Math.random()*(n-len)), p = at/n, amp = (.15+Math.random()*.35)*Math.min(1,p*8)*Math.min(1,(1-p)*2.5);
        for (var i = 0; i < len; i++) d[at+i] += (Math.random()*2-1)*amp*Math.exp(-i/(len*.22));
      }
    }
    var src = fxAudio.createBufferSource(), f = fxAudio.createBiquadFilter(), v = fxAudio.createGain();
    f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = .6; v.gain.value = level/100*.8;
    src.buffer = buf; src.connect(f); f.connect(v); v.connect(fxAudio.destination); src.start();
    return function(){ try { src.stop(); } catch(_) {} };
  } catch(_) { return function(){}; }
}
