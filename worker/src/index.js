// ═══════════════════════════════════════════════════════════
// YouPlay API สำหรับ Cloudflare Workers — ทำงานเหมือน /api/ ใน server.js
//   GET  /api/search?q=[&new=1][&keep=1[&page=2|3]]   POST /api/room   GET|POST /api/request   POST /api/remote
//   GET  /api/list?list=<playlist>|v=<วิดีโอ>  (รายการคลิป + บรรทัดเวลาในคำอธิบาย ใช้แยกคลิปรวมเพลงเป็นรายเพลง)
//   GET|POST /api/central  (playlist กลาง — อ่านได้ทุกคน แก้ได้เมื่อมีรหัส CENTRAL_KEY · มีเฉพาะที่นี่)
//   POST /api/sync  (ซิงก์ playlist ข้ามเครื่อง — มีเฉพาะที่นี่)
// แก้กติกาที่นี่แล้วต้องแก้ใน server.js ด้วย (และกลับกัน)
// ใส่ YouTube API key (ไม่บังคับ):  npx wrangler secret put YOUTUBE_API_KEY
// ═══════════════════════════════════════════════════════════
import { DurableObject } from 'cloudflare:workers';

// keep=1 (เล่นเพลงต่อเนื่อง) → จำผล 7 วัน เพราะใช้คำค้นชุดเดิมวนซ้ำ · ค้นหาปกติ 1 วัน
const CACHE_MS = 10 * 60 * 1000, KEY_CACHE_MS = 24 * 3600 * 1000, KEEP_MS = 7 * KEY_CACHE_MS, RATE_MAX = 60;   // ใช้ API key → จำผลนานขึ้นเพื่อประหยัดโควตา
const ROOM_IDLE = 150 * 1000, ROOM_TTL = 6 * 3600 * 1000;
const WAIT_MAX = 50, MINE_MAX = 3, KEEP_MAX = 300, BODY_MAX = 200000;
const RE_ROOM = /^[a-z0-9]{10}$/, RE_HEX = /^[a-f0-9]{32}$/;
const RE_VID = /^[A-Za-z0-9_-]{11}(~\d{1,5}-\d{1,5})?$/;      // ~เริ่ม-จบ = เพลงที่เป็นช่วงหนึ่งของคลิป (ดู seg.js)
const text = (v, n) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, n);
const json = (obj, status = 200) => Response.json(obj, { status, headers: { 'Cache-Control': 'no-store' } });

const raw = (s) => new Response(s, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function fetchJson(url, body) {
  const r = await fetch(url, { signal: AbortSignal.timeout(10000),
    ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body } : {}) });
  if (r.status !== 200) {
    let why = ''; try { const e = (await r.json()).error; why = [e.status, e.errors && e.errors[0] && e.errors[0].reason, e.message].filter(Boolean).join(' | ').slice(0, 300); } catch {}
    throw Object.assign(new Error('YouTube HTTP ' + r.status + (why ? ': ' + why : '')),
      { again: (r.status === 429 || r.status >= 500) && !/quotaExceeded|per day/i.test(why) });     // โควตาวันหมด → ลองใหม่ก็ไม่ได้
  }
  return r.json();
}

// Google ปฏิเสธชั่วคราวเป็นบางครั้ง → เว้นจังหวะแล้วลองใหม่ ไม่เกิน 2 ครั้ง
async function retry(fn) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      if (!e.again || i === 2) throw e;
      console.warn('retry:', e.message);
      await new Promise((r) => setTimeout(r, 500 + i * 1000));
    }
  }
}

// ── ค้นหาเพลง (มีตัวเดียวทั้งระบบ จึงจำผลและจำกัดจำนวนครั้งรวมกันได้) ──
const runs = (t) => !t ? '' : t.simpleText || (t.runs || []).map((x) => x.text).join('');
const unescapeHtml = (s) => String(s || '').replace(/&(amp|lt|gt|quot|#39);/g,
  (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[e]));

// new=1 → เฉพาะคลิปที่ลงไม่เกิน 3 ปี · ใช้ต้นเดือนเป็นจุดตัด
const NEW_YEARS = 3;
const newSince = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear() - NEW_YEARS, d.getUTCMonth(), 1)).toISOString(); };
// ไม่มี API key → อ่านจากข้อความ "2 ปีที่ผ่านมา" (YouTube ปัดลง 3 ปี = เกิน 3 ปีแล้ว) · ไม่บอกอายุ = ไม่เอา
const isNew = (t) => { const m = /(\d+)\s*(ปี|year)/i.exec(t); return !!t && (!m || +m[1] < NEW_YEARS); };

// ── รายการใน playlist ของ YouTube ── ใช้โควตา 1 หน่วยต่อ 50 คลิป (คนละก้อนกับการค้นหา)
const LIST_MAX = 500, RE_PL = /^[A-Za-z0-9_-]{10,64}$/, RE_ONE = /^[A-Za-z0-9_-]{11}$/;
const timeLines = (t) => String(t || '').split('\n').filter((x) => /\d:[0-5]\d/.test(x)).slice(0, 200).map((x) => x.trim().slice(0, 200));
const isoSec = (t) => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(t || ''); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };

export class Search extends DurableObject {
  hits = [];

  async list(list, v) {
    if (!(list ? RE_PL : RE_ONE).test(list || v || '')) return { status: 400, error: 'bad' };
    if (!this.env.YOUTUBE_API_KEY) return { status: 502, error: 'upstream' };
    const store = this.ctx.storage, now = Date.now(), key = 'l:' + (list || v), hit = await store.get(key);
    if (hit && now - hit.at < KEY_CACHE_MS) return { status: 200, ...hit.d };
    this.hits = this.hits.filter((t) => now - t < 60000);
    if (this.hits.length >= RATE_MAX) return { status: 429, error: 'busy' };
    this.hits.push(now);
    try {
      const d = await this.videos(list, v);
      if (!d.items.length) return { status: 404, error: 'none' };
      try { await store.put(key, { at: now, d }); if (!(await store.getAlarm())) await store.setAlarm(now + KEY_CACHE_MS); } catch (_) {}   // ใหญ่เกินเก็บ → ไม่จำ
      return { status: 200, ...d };
    } catch (e) {
      console.error('list failed:', e.message);
      return /HTTP (400|404)|playlistNotFound|playlistItemsNotAccessible/.test(e.message) ? { status: 404, error: 'none' } : { status: 502, error: 'upstream' };
    }
  }

  async videos(list, v) {
    const api = (path, q) => retry(() => fetchJson('https://www.googleapis.com/youtube/v3/' + path + '?' + new URLSearchParams({ ...q, key: this.env.YOUTUBE_API_KEY })));
    let ids = v && !list ? [v] : [], title = '', more = false, token = '';
    if (list) {
      do {
        const d = await api('playlistItems', { part: 'contentDetails', maxResults: '50', playlistId: list, ...(token ? { pageToken: token } : {}) });
        ids.push(...(d.items || []).map((x) => x.contentDetails.videoId)); token = d.nextPageToken || '';
      } while (token && ids.length < LIST_MAX);
      const h = await api('playlists', { part: 'snippet', id: list });
      more = !!token; title = ((h.items || [])[0] || { snippet: {} }).snippet.title || '';
    }
    ids = [...new Set(ids)];
    const parts = []; for (let i = 0; i < ids.length; i += 50) parts.push(ids.slice(i, i + 50));
    const got = await Promise.all(parts.map((p) => api('videos', { part: 'snippet,contentDetails,status', id: p.join(','), maxResults: '50' })));
    const by = new Map(got.flatMap((d) => d.items || []).map((x) => [x.id, x]));
    return { title, more, miss: ids.length - by.size, items: ids.filter((id) => by.has(id)).map((id) => { const x = by.get(id);      // คลิปที่ถูกลบหรือเป็นส่วนตัวจะไม่มีในนี้
      return { id, title: x.snippet.title, ch: x.snippet.channelTitle, sec: isoSec(x.contentDetails.duration), embed: x.status.embeddable !== false, times: timeLines(x.snippet.description) }; }) };
  }

  // keep → ขอ 50 คลิปต่อครั้ง (โควตาเท่าเดิม) และขอหน้า 2-3 ได้ ถ้าหน้าก่อนหน้ายังจำไว้อยู่
  async query(raw, fresh, keep, page) {
    const q = String(raw || '').trim().slice(0, 100);
    if (!q) return { status: 400, error: 'empty' };
    const store = this.ctx.storage, now = Date.now(), n = keep && (page === 2 || page === 3) ? page : 1;
    const at = (i) => (keep ? 'k' + i : '') + (fresh ? 'n:' : 'q:') + q.toLowerCase(), key = at(n), hit = await store.get(key);
    if (hit && now - hit.at < (keep ? KEEP_MS : this.env.YOUTUBE_API_KEY ? KEY_CACHE_MS : CACHE_MS)) return { status: 200, items: hit.items };
    let token = '';
    if (n > 1) { const prev = await store.get(at(n - 1)); token = (prev && prev.next) || ''; if (!token) return { status: 200, items: [] }; }
    this.hits = this.hits.filter((t) => now - t < 60000);
    if (this.hits.length >= RATE_MAX) return { status: 429, error: 'busy' };
    this.hits.push(now);
    try {
      const { items, next } = await retry(() => this.youtube(q, fresh, keep, token));
      await store.put(key, { at: now, items, ...(keep ? { keep: true, next } : {}) });
      if (!(await store.getAlarm())) await store.setAlarm(now + KEY_CACHE_MS);   // ล้างผลค้นเก่าวันละครั้ง
      return { status: 200, items };
    } catch (e) {
      console.error('search failed:', e.message);
      return { status: 502, error: 'upstream' };
    }
  }

  async alarm() {          // ลบเฉพาะผลที่หมดอายุ
    const store = this.ctx.storage, now = Date.now(), all = await store.list(), old = [];
    for (const [k, v] of all) if (now - v.at >= (v.keep ? KEEP_MS : KEY_CACHE_MS)) old.push(k);
    for (let i = 0; i < old.length; i += 128) await store.delete(old.slice(i, i + 128));
    if (old.length < all.size) await store.setAlarm(now + KEY_CACHE_MS);
  }

  async youtube(q, fresh, keep, token) {
    let items = [], next = '';
    if (this.env.YOUTUBE_API_KEY) {
      const d = await fetchJson('https://www.googleapis.com/youtube/v3/search?' + new URLSearchParams({
        part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: keep ? '50' : '20',
        regionCode: 'TH', relevanceLanguage: 'th', q, key: this.env.YOUTUBE_API_KEY,
        ...(token ? { pageToken: token } : {}), ...(fresh ? { publishedAfter: newSince() } : {}) }));
      next = d.nextPageToken || '';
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
        if (v) (!fresh || isNew(runs(v.publishedTimeText))) && items.push({ id: v.videoId, title: runs(v.title), ch: runs(v.ownerText), len: runs(v.lengthText) });
        else for (const k in n) walk(n[k]);
      })(d.contents);
    }
    const seen = new Set();
    return { items: items.filter((v) => RE_VID.test(v.id || '') && !seen.has(v.id) && seen.add(v.id)).slice(0, keep ? 50 : 24), next };
  }
}

// เพลงแนะนำ + รีโมต (ใช้ร่วมกันทุกเส้นทางของห้อง)
const CMDS = new Set(['toggle', 'next', 'vol', 'mute']), CMD_TTL = 15000, SONGS_MAX = 200;
function hostExtras(m, d, now) {
  if (typeof d.songsV === 'string') {
    if (!d.songsV) { m.songsV = ''; m.songs = []; }
    else if (Array.isArray(d.songs)) {
      m.songsV = text(d.songsV, 40);
      m.songs = d.songs.slice(0, SONGS_MAX).filter((x) => x && RE_VID.test(x.id)).map((x) => ({ id: x.id, title: text(x.title, 200), ch: text(x.ch, 100) }));
    }
  }
  m.rk = RE_HEX.test(d.rk) ? d.rk : '';
  const s = d.rs && typeof d.rs === 'object' ? d.rs : {};
  m.rs = { playing: s.playing === true, gap: s.gap === true, vol: Math.min(100, Math.max(0, Math.round(Number(s.vol)) || 0)), title: text(s.title, 200) };
  const cmds = m.rk ? (m.cmds || []).filter((x) => now - x.at < CMD_TTL).map(({ c, v }) => ({ c, v })) : [];
  m.cmds = [];
  return { songsV: m.songsV || '', cmds };
}
function remote(m, d) {
  if (!m || !m.rk || m.rk !== d.rk || Date.now() - m.seen > ROOM_IDLE) return { on: false };
  if (CMDS.has(d.c)) {
    m.cmds = (m.cmds || []).filter((x) => d.c !== 'vol' || x.c !== 'vol').slice(-9);
    m.cmds.push({ c: d.c, v: Math.min(100, Math.max(0, Math.round(Number(d.v)) || 0)), at: Date.now() });
  }
  return { on: true, now: m.now, queue: m.queue, ...m.rs };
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
    return { status: 200, lan: null, ...hostExtras(m, d, now),
      requests: m.reqs.filter((x) => x.st === 'wait').map((x) => ({ id: x.id, singer: x.singer, vid: x.vid, title: x.title, ch: x.ch })) };
  }
  async alarm() { await this.ctx.storage.deleteAll(); this.m = null; this.alarmAt = 0; }

  remote(d) { return { status: 200, ...remote(this.m, d) }; }
  state(me, v) {
    if (!this.isOpen()) return { status: 200, open: false };
    const songsV = this.m.songsV || '';
    return { status: 200, open: true, now: this.m.now, queue: this.m.queue, songsV, ...(v !== songsV ? { songs: this.m.songs || [] } : {}),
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
      const v = await fetchJson('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + d.id.slice(0, 11)));
      if (d.id.length === 11) title = text(v.title, 200) || title;      // ช่วงเพลง → ชื่อคลิปคือชื่ออัลบั้ม ใช้ชื่อเพลงที่ส่งมา
      ch = text(v.author_name, 100) || ch;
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

// ── ซิงก์ playlist (1 รหัส = 1 ตัว) ──
// ส่ง rev ที่เครื่องนั้นรู้จักมาด้วย · ตรงกับที่เก็บ → เขียนได้ · ไม่ตรง → 409 พร้อมข้อมูลล่าสุดให้เครื่องรวมเองแล้วส่งใหม่
const RE_CODE = /^[a-hjkmnp-z2-9]{20}$/, SYNC_MAX = 600000, SYNC_TTL = 400 * 86400000;
export class Sync extends DurableObject {
  async sync(d) {
    const store = this.ctx.storage, has = d.data && typeof d.data === 'object' && Array.isArray(d.data.lists) && d.data.lists.length <= 300;
    if (d.data && !has) return { status: 400, error: 'bad' };
    const cur = await store.get('s'), now = Date.now();
    if (!cur && !(d.create === true && has)) return { status: 404, error: 'nocode' };
    if (cur && d.create === true) return { status: 409, error: 'exists' };
    const alarm = await store.getAlarm();       // ไม่มีเครื่องไหนใช้เกิน 400 วัน → ลบ
    if (!alarm || alarm - now < SYNC_TTL - 30 * 86400000) await store.setAlarm(now + SYNC_TTL);
    if (has && (!cur || cur.rev === d.rev)) {
      const rev = cur ? cur.rev + 1 : 1;
      await store.put('s', { rev, data: JSON.stringify({ lists: d.data.lists, gone: d.data.gone || {} }) });
      return { status: 200, rev };
    }
    if (cur.rev === d.rev) return { status: 200, rev: cur.rev };
    return { status: has ? 409 : 200, rev: cur.rev, data: JSON.parse(cur.data) };
  }
  async alarm() { await this.ctx.storage.deleteAll(); }
}

// ── playlist กลาง (มีตัวเดียวทั้งระบบ) ──
// รหัสแก้ไข:  npx wrangler secret put CENTRAL_KEY · มีได้หลายชุด ส่งมาเป็นรายการแก้ทีละอย่าง (ops) จึงช่วยกันแก้หลายคนได้โดยไม่ทับกัน
const CENTRAL_MAX = 10000, CENTRAL_LISTS = 50, RE_LIST = /^[a-z0-9]{1,24}$/;
const sameKey = async (a, b) => {
  const h = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  return x.reduce((n, v, i) => n | (v ^ y[i]), 0) === 0;
};
export class Central extends DurableObject {
  wrong = [];
  // เก็บแยกตามชุด: 'i' = { v, lists:[{id,name,n}] } · 'l:<id>' = JSON ของเพลงในชุด
  // อ่าน = ต่อข้อความที่เก็บไว้เลย ไม่แกะ JSON · แก้ = แกะเฉพาะชุดที่แก้ (แผนฟรีมีเวลา CPU น้อย)
  async index() {
    const st = this.ctx.storage, i = await st.get('i');
    if (i) return i;
    const s = await st.get('s');                                              // ข้อมูลรุ่นก่อน เก็บทุกชุดในก้อนเดียว ('s' ยังอยู่เป็นสำรอง)
    let lists = [];
    if (s && s.lists) lists = JSON.parse(s.lists);
    else if (s) { const items = JSON.parse(s.items); if (items.length) lists = [{ id: 'main', name: 'เพลงกลาง', items }]; }
    const n = { v: s ? s.v : 0, lists: lists.map((l) => ({ id: l.id, name: l.name, n: l.items.length })) };
    await st.put({ i: n, ...Object.fromEntries(lists.map((l) => ['l:' + l.id, JSON.stringify(l.items)])) });
    return n;
  }
  async full(i, extra = '') {
    const m = i.lists.length ? await this.ctx.storage.get(i.lists.map((l) => 'l:' + l.id)) : new Map();
    return raw(`{"v":${i.v},"lists":[${i.lists.map((l) => `{"id":"${l.id}","name":${JSON.stringify(l.name)},"items":${m.get('l:' + l.id) || '[]'}}`).join(',')}]${extra}}`);
  }
  async fetch(req) {
    if (req.method === 'GET') {
      const i = await this.index();
      return String(i.v) === new URL(req.url).searchParams.get('v') ? json({ v: i.v }) : this.full(i);
    }
    const t = await req.text();
    if (t.length > SYNC_MAX) return json({ error: 'big' }, 413);
    let d; try { d = JSON.parse(t); } catch (_) {}
    return d && typeof d === 'object' ? this.edit(d) : json({ error: 'bad' }, 400);
  }
  async edit(d) {
    const now = Date.now(), st = this.ctx.storage;
    this.wrong = this.wrong.filter((t) => now - t < 60000);
    if (!this.env.CENTRAL_KEY) return json({ error: 'nokey' }, 403);
    if (this.wrong.length >= 10) return json({ error: 'busy' }, 429);        // กันไล่เดารหัส
    if (typeof d.key !== 'string' || !(await sameKey(d.key, this.env.CENTRAL_KEY))) { this.wrong.push(now); return json({ error: 'key' }, 403); }
    const c = structuredClone(await this.index()), open = {}, dirty = new Set(), gone = new Set();
    const items = async (id) => open[id] || (open[id] = JSON.parse((await st.get('l:' + id)) || '[]'));
    let added = 0, removed = 0, changed = false, total = c.lists.reduce((n, l) => n + l.n, 0);
    for (const o of Array.isArray(d.ops) ? d.ops.slice(0, 500) : []) {
      if (!o || !RE_LIST.test(o.id)) continue;
      let l = c.lists.find((x) => x.id === o.id);
      if (o.t === 'add') {                                                     // ยังไม่มีชุดนี้ → สร้างให้
        if (!l) {
          if (c.lists.length >= CENTRAL_LISTS) return json({ error: 'lists' }, 409);
          c.lists.push(l = { id: o.id, name: text(o.name, 40) || 'เพลงกลาง', n: 0 });
          open[l.id] = []; dirty.add(l.id); gone.delete(l.id); changed = true;
        }
        if (!Array.isArray(o.items) || !o.items.length) continue;
        const a = await items(l.id), has = new Set(a.map((x) => x.id));
        for (const x of o.items) {
          if (!x || !RE_VID.test(x.id) || has.has(x.id)) continue;
          if (total >= CENTRAL_MAX) return json({ error: 'full' }, 409);
          has.add(x.id); added++; total++; l.n++; dirty.add(l.id);
          a.push({ id: x.id, title: text(x.title, 120) || 'YouTube Video', ch: text(x.ch, 60) });
        }
      } else if (l && o.t === 'del') {
        const del = new Set(Array.isArray(o.ids) ? o.ids : []), a = await items(l.id), b = a.filter((x) => !del.has(x.id)), n = a.length - b.length;
        if (n) { open[l.id] = b; l.n = b.length; removed += n; total -= n; dirty.add(l.id); }
      } else if (l && o.t === 'name') { const n = text(o.name, 40); if (n && n !== l.name) { l.name = n; changed = true; } }
      else if (l && o.t === 'drop') { c.lists = c.lists.filter((x) => x !== l); total -= l.n; delete open[l.id]; dirty.delete(l.id); gone.add(l.id); changed = true; }
    }
    if (changed || dirty.size) {
      c.v++;
      const put = { i: c }; for (const id of dirty) put['l:' + id] = JSON.stringify(open[id]);
      if (gone.size) st.delete([...gone].map((id) => 'l:' + id));              // ไม่คั่นด้วย await → บันทึกพร้อมกันทั้งหมดหรือไม่บันทึกเลย
      await st.put(put);
    }
    return this.full(c, `,"added":${added},"removed":${removed}`);
  }
}

// ── เส้นทาง ──
async function route(req, env, url) {
  const p = url.pathname, one = (ns, name) => ns.get(ns.idFromName(name));
  const reply = ({ status, ...body }) => json(body, status);
  const central = async (q) => { const r = await one(env.CENTRAL, 'all').fetch(q); return new Response(r.body, r); };   // ส่งผ่านทั้งก้อน ไม่แกะซ้ำ
  if (req.method === 'GET') {
    if (p === '/api/health') return json({ status: 'ok', app: 'play', ts: Date.now() });
    if (p === '/api/search') return reply(await one(env.SEARCH, 'all').query(url.searchParams.get('q'), url.searchParams.get('new') === '1', url.searchParams.get('keep') === '1', +url.searchParams.get('page')));
    if (p === '/api/list') return reply(await one(env.SEARCH, 'all').list(url.searchParams.get('list'), url.searchParams.get('v')));
    if (p === '/api/central') return central(req);
    if (p === '/api/request') {
      const room = url.searchParams.get('room') || '';
      return RE_ROOM.test(room) ? reply(await one(env.ROOM, room).state(url.searchParams.get('me'), url.searchParams.get('v') || '')) : json({ open: false });
    }
  }
  if (req.method === 'POST' && (p === '/api/room' || p === '/api/request' || p === '/api/remote')) {
    if (Number(req.headers.get('Content-Length') || 0) > BODY_MAX) return json({ error: 'bad' }, 413);
    let d; try { const t = await req.text(); d = t.length <= BODY_MAX && JSON.parse(t); } catch (_) {}
    if (!d || typeof d !== 'object' || !RE_ROOM.test(d.room)) return json({ error: 'bad' }, 400);
    const room = one(env.ROOM, d.room);
    if (p === '/api/room') return RE_HEX.test(d.key) ? reply(await room.host(d)) : json({ error: 'bad' }, 400);
    if (p === '/api/remote') return RE_HEX.test(d.rk) ? reply(await room.remote(d)) : json({ error: 'bad' }, 400);
    return RE_HEX.test(d.me) && RE_VID.test(d.id) ? reply(await room.ask(d)) : json({ error: 'bad' }, 400);
  }
  if (req.method === 'POST' && p === '/api/central') {
    if (Number(req.headers.get('Content-Length') || 0) > SYNC_MAX * 3) return json({ error: 'big' }, 413);
    return central(req);
  }
  if (req.method === 'POST' && p === '/api/sync') {
    if (Number(req.headers.get('Content-Length') || 0) > SYNC_MAX * 3) return json({ error: 'big' }, 413);
    const t = await req.text();
    if (t.length > SYNC_MAX) return json({ error: 'big' }, 413);
    let d; try { d = JSON.parse(t); } catch (_) {}
    if (!d || typeof d !== 'object' || !RE_CODE.test(d.code)) return json({ error: 'bad' }, 400);
    return reply(await one(env.SYNC, d.code).sync(d));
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
