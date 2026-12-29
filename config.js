// ที่อยู่ API (ค้นเพลง + ขอเพลงผ่าน QR)
//   เปิดจาก github.io → ใช้ Cloudflare Worker ตามที่อยู่ด้านล่าง
//   เปิดจากที่อื่น (ในเครื่อง หรือหลัง nginx) → ใช้ server.js ที่เสิร์ฟหน้าเว็บนี้อยู่
var YP_WORKER = 'https://youplay-api.youplay.workers.dev';
window.YP_API = /\.github\.io$/i.test(location.hostname) ? YP_WORKER : '';
