# YouPlay

เครื่องเล่น YouTube สำหรับคาราโอเกะ: หลายรายการเพลง, คิวร้อง, จอ 2 และขอเพลงผ่าน QR รีโมตมือถือ และซิงก์รายการเพลงข้ามเครื่อง

## ใช้ในเครื่อง

```powershell
node server.js
```

เปิด http://127.0.0.1:8007 — ถ้าต้องการให้มือถือใน WiFi เดียวกันเข้าได้ ตั้ง `$env:HOST="0.0.0.0"` ก่อนรัน

## ขึ้น GitHub Pages + Cloudflare Workers

หน้าเว็บอยู่บน GitHub Pages ส่วนค้นเพลงและขอเพลงผ่าน QR อยู่ใน `worker/`

1. แก้ `ALLOW_ORIGINS` ใน `worker/wrangler.toml` เป็นโดเมนของคุณ เช่น `https://ชื่อบัญชี.github.io` (ตัวพิมพ์เล็ก ไม่มี `/` ท้าย)
2. ติดตั้ง Worker จากโฟลเดอร์ `worker`

   ```powershell
   npx wrangler login
   npx wrangler deploy
   ```

3. นำที่อยู่ `https://youplay-api.….workers.dev` ที่ได้ ใส่ใน `YP_WORKER` ของ `config.js`
4. push ขึ้น GitHub แล้วเปิด Settings → Pages → Deploy from a branch → `main` / `(root)`

YouTube ปฏิเสธการค้นหาแบบไม่มี key จาก Cloudflare จึงต้องใส่ YouTube Data API key (เก็บฝั่ง Worker คนอื่นมองไม่เห็น ค้นได้ราว 100 ครั้งต่อวัน คำค้นซ้ำใน 24 ชั่วโมงไม่เสียโควตา):

```powershell
npx wrangler secret put YOUTUBE_API_KEY
```

ถ้าใช้โดเมนของตัวเองแทน `github.io` ต้องเพิ่มโดเมนนั้นทั้งใน `ALLOW_ORIGINS` และเงื่อนไขใน `config.js`

เพลงทั้งหมด (`/api/central`) ให้ทุกคนที่เปิดเว็บค้นเพลงชุดเดียวกันได้โดยไม่ใช้โควตา YouTube ตั้งรหัสสำหรับเพิ่ม/ลบเพลงจากโฟลเดอร์ `worker`:

```powershell
npx wrangler secret put CENTRAL_KEY
```

เพลงทั้งหมดเก็บได้รวม 100,000 เพลง แบ่งเก็บเป็นส่วนละ 1,000 เพลง หน้าเว็บโหลดเฉพาะส่วนที่เปลี่ยนและจำไว้ใน IndexedDB หน้าขอเพลงบนมือถือให้ Worker ค้นแทน อัปเดต Worker ก่อนหน้าเว็บเสมอ

การซิงก์รายการเพลง (`/api/sync`) มีเฉพาะใน Worker ใช้จากเว็บจริงเท่านั้น

กติกาของ API อยู่สองที่ คือ `server.js` และ `worker/src/index.js` แก้ที่หนึ่งแล้วต้องแก้อีกที่ด้วย

วางลิงก์ playlist หรือลิงก์ช่อง YouTube (ใช้ได้ทุกแบบ เช่น `youtube.com/@ชื่อช่อง`, `/c/`, `/user/`, `/channel/`) ในช่องค้นหาเพื่อเลือกเพลงเข้าทีเดียวได้สูงสุด 20,000 คลิป กรองเฉพาะคาราโอเกะหรือ MV ได้ และเลือกเฉพาะ playlist ของช่องได้ (ลิงก์ที่ลงท้ายด้วย `/playlists`) (`/api/list` ตอบครั้งละ 500 คลิป แล้วหน้าเว็บขอต่อเอง)
