// ═══════════════════════════════════════════════════════════
// YouPlay API สำหรับ Cloudflare Workers — ทำงานเหมือน /api/ ใน server.js
//   GET  /api/search?q=   POST /api/room   GET|POST /api/request
// แก้กติกาที่นี่แล้วต้องแก้ใน server.js ด้วย (และกลับกัน)
// ใส่ YouTube API key (ไม่บังคับ):  npx wrangler secret put YOUTUBE_API_KEY
// ═══════════════════════════════════════════════════════════
import { DurableObject } from 'cloudflare:workers';

const CACHE_MS = 10 * 60 * 1000, KEY_CACHE_MS = 24 * 3600 * 1000, RATE_MAX = 60;   // ใช้ API key → จำผลนานขึ้นเพื่อประหยัดโควตา
const ROOM_IDLE = 150 * 1000, ROOM_TTL = 6 * 3600 * 1000;
const WAIT_MAX = 50, MINE_MAX = 3, KEEP_MAX = 300, BODY_MAX = 200000;
const RE_ROOM = /^[a-z0-9]{10}$/, RE_HEX = /^[a-f0-9]{32}$/, RE_VID = /^[A-Za-z0-9_-]{11}$/;
const text = (v, n) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, n);
const json = (obj, status = 200) => Response.json(obj, { status, headers: { 'Cache-Control': 'no-store' } });

async function fetchJson(url, body) {
  const r = await fetch(url, { signal: AbortSignal.timeout(10000),
    ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body } : {}) });
  if (r.status !== 200) throw new Error('YouTube HTTP ' + r.status);
  return r.json();
}

// ── ค้นหาเพลง (มีตัวเดียวทั้งระบบ จึงจำผลและจำกัดจำนวนครั้งรวมกันได้) ──
const runs = (t) => !t ? '' : t.simpleText || (t.runs || []).map((x) => x.text).join('');
const unescapeHtml = (s) => String(s || '').replace(/&(amp|lt|gt|quot|#39);/g,
  (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[e]));

export class Search extends DurableObject {
  hits = [];

  async query(raw) {
    const q = String(raw || '').trim().slice(0, 100);
    if (!q) return { status: 400, error: 'empty' };
    const store = this.ctx.storage, key = 'q:' + q.toLowerCase(), now = Date.now(), hit = await store.get(key);
    if (hit && now - hit.at < (this.env.YOUTUBE_API_KEY ? KEY_CACHE_MS : CACHE_MS)) return { status: 200, items: hit.items };
    this.hits = this.hits.filter((t) => now - t < 60000);
    if (this.hits.length >= RATE_MAX) return { status: 429, error: 'busy' };
    this.hits.push(now);
    try {
      const items = await this.youtube(q);
      await store.put(key, { at: now, items });
      if (!(await store.getAlarm())) await store.setAlarm(now + KEY_CACHE_MS);   // ล้างผลค้นเก่าวันละครั้ง
      return { status: 200, items };
    } catch (e) {
      console.error('search failed:', e.message);
      return { status: 502, error: 'upstream' };
    }
  }

  async alarm() { await this.ctx.storage.deleteAll(); }

  async youtube(q) {
    let items = [];
    if (this.env.YOUTUBE_API_KEY) {
      const d = await fetchJson('https://www.googleapis.com/youtube/v3/search?' + new URLSearchParams({
        part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: '20',
        regionCode: 'TH', relevanceLanguage: 'th', q, key: this.env.YOUTUBE_API_KEY }));
      items = (d.items || []).map((v) => ({ id: v.id && v.id.videoId,
        title: unescapeHtml(v.snippet.title), ch: unescapeHtml(v.snippet.channelTitle), len: '' }));
    } else {
      const d = await fetchJson('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'th', gl: 'TH' } },
        query: q, params: 'EgIQAQ==' }));             // params = เฉพาะวิดีโอ
      if (!d.contents) throw new Error('unexpected YouTube response');
      (function walk(n) {
        if (!n || typeof n !== 'object') return;
        const v = n.videoRenderer;
        if (v) items.push({ id: v.videoId, title: runs(v.title), ch: runs(v.ownerText), len: runs(v.lengthText) });
        else for (const k in n) walk(n[k]);
      })(d.contents);
    }
    const seen = new Set();
    return items.filter((v) => RE_VID.test(v.id || '') && !seen.has(v.id) && seen.add(v.id)).slice(0, 24);
  }
}

// ── ห้องขอเพลง (1 ห้อง = 1 ตัว) · คำขอเก็บลง storage, คิวเก็บในหน่วยความจำ (จอหลักส่งซ้ำทุก 3 วินาที) ──
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => { this.m = (await ctx.storage.get('room')) || null; });
  }
  save() { return this.ctx.storage.put('room', { key: this.m.key, reqs: this.m.reqs }); }
  isOpen() { return !!this.m && this.m.open === true && Date.now() - this.m.seen < ROOM_IDLE; }

  async host(d) {
    if (this.m && this.m.key !== d.key) return { status: 403, error: 'key' };
    let dirty = false;
    if (!this.m) { this.m = { key: d.key, reqs: [] }; dirty = true; }
    const m = this.m, now = Date.now();
    const entry = (e) => e && typeof e === 'object' ? { singer: text(e.singer, 40), title: text(e.title, 200), req: text(e.req, 32) } : null;
    m.seen = now; m.open = d.open === true;
    m.now = entry(d.now);
    m.queue = (Array.isArray(d.queue) ? d.queue : []).slice(0, 100).map(entry).filter(Boolean);
    for (const h of (Array.isArray(d.handled) ? d.handled : []).slice(0, 200)) {
      const q = h && m.reqs.find((x) => x.id === h.id), st = h && h.ok ? 'ok' : 'no';
      if (q && q.st !== st) { q.st = st; dirty = true; }
    }
    if (dirty) await this.save();
    // ลบห้องเมื่อไม่มีใครใช้ 6 ชั่วโมง (เลื่อนเวลาอย่างมากชั่วโมงละครั้ง)
    if (!this.alarmAt || this.alarmAt - now < ROOM_TTL - 3600000) {
      this.alarmAt = now + ROOM_TTL; await this.ctx.storage.setAlarm(this.alarmAt);
    }
    return { status: 200, lan: null,
      requests: m.reqs.filter((x) => x.st === 'wait').map((x) => ({ id: x.id, singer: x.singer, vid: x.vid, title: x.title, ch: x.ch })) };
  }
  async alarm() { await this.ctx.storage.deleteAll(); this.m = null; this.alarmAt = 0; }

  state(me) {
    if (!this.isOpen()) return { status: 200, open: false };
    return { status: 200, open: true, now: this.m.now, queue: this.m.queue,
      mine: this.m.reqs.filter((x) => x.me === me).slice(-20).map((x) => ({ id: x.id, vid: x.vid, title: x.title, st: x.st })) };
  }
  check(d) {
    if (!this.isOpen()) return 'closed';
    const wait = this.m.reqs.filter((x) => x.st === 'wait'), mine = wait.filter((x) => x.me === d.me);
    return mine.some((x) => x.vid === d.id) ? 'dup' : mine.length >= MINE_MAX ? 'many' : wait.length >= WAIT_MAX ? 'full' : '';
  }
  async ask(d) {
    const singer = text(d.singer, 40);
    if (!singer) return { status: 400, error: 'bad' };
    let err = this.check(d);
    if (err) return { status: 409, error: err };
    // ใช้ชื่อคลิปจริงจาก YouTube ไม่เชื่อชื่อที่ส่งมา · YouTube ไม่ตอบ → ใช้ชื่อที่ส่งมาแทน
    let title = text(d.title, 200), ch = text(d.ch, 100);
    try {
      const v = await fetchJson('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + d.id));
      title = text(v.title, 200) || title; ch = text(v.author_name, 100) || ch;
    } catch (e) {
      if (/HTTP (400|401|403|404)$/.test(e.message)) return { status: 409, error: 'novideo' };
    }
    err = this.check(d);                       // สถานะอาจเปลี่ยนระหว่างรอ YouTube
    if (err) return { status: 409, error: err };
    const reqs = this.m.reqs;
    reqs.push({ id: crypto.randomUUID().replace(/-/g, '').slice(0, 16), me: d.me, singer, vid: d.id, title: title || 'YouTube Video', ch, st: 'wait' });
    if (reqs.length > KEEP_MAX) reqs.splice(reqs.findIndex((x) => x.st !== 'wait'), 1);
    await this.save();
    return { status: 200, ok: true };
  }
}

// ── เส้นทาง ──
async function route(req, env, url) {
  const p = url.pathname, one = (ns, name) => ns.get(ns.idFromName(name));
  const reply = ({ status, ...body }) => json(body, status);
  if (req.method === 'GET') {
    if (p === '/api/health') return json({ status: 'ok', app: 'play', ts: Date.now() });
    if (p === '/api/search') return reply(await one(env.SEARCH, 'all').query(url.searchParams.get('q')));
    if (p === '/api/request') {
      const room = url.searchParams.get('room') || '';
      return RE_ROOM.test(room) ? reply(await one(env.ROOM, room).state(url.searchParams.get('me'))) : json({ open: false });
    }
  }
  if (req.method === 'POST' && (p === '/api/room' || p === '/api/request')) {
    if (Number(req.headers.get('Content-Length') || 0) > BODY_MAX) return json({ error: 'bad' }, 413);
    let d; try { const t = await req.text(); d = t.length <= BODY_MAX && JSON.parse(t); } catch (_) {}
    if (!d || typeof d !== 'object' || !RE_ROOM.test(d.room)) return json({ error: 'bad' }, 400);
    const room = one(env.ROOM, d.room);
    if (p === '/api/room') return RE_HEX.test(d.key) ? reply(await room.host(d)) : json({ error: 'bad' }, 400);
    return RE_HEX.test(d.me) && RE_VID.test(d.id) ? reply(await room.ask(d)) : json({ error: 'bad' }, 400);
  }
  return json({ error: 'not found' }, 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get('Origin');
    const allowed = String(env.ALLOW_ORIGINS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    const okOrigin = !!origin && allowed.includes(origin.toLowerCase());
    if (url.pathname !== '/api/health' && !okOrigin) return json({ error: 'origin' }, 403);
    let res;
    if (req.method === 'OPTIONS') {
      res = new Response(null, { status: 204, headers: { 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '7200' } });
    } else {
      try { res = await route(req, env, url); }
      catch (e) { console.error(e.message); res = json({ error: 'server' }, 500); }
    }
    if (okOrigin) res.headers.set('Access-Control-Allow-Origin', origin);
    res.headers.set('Vary', 'Origin');
    return res;
  },
};
