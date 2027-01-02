// ═══════════════════════════════════════════════════════════
// YouPlay API สำหรับ Cloudflare Workers — ทำงานเหมือน /api/ ใน server.js
//   GET  /api/search?q=[&new=1][&keep=1[&page=2|3]]   POST /api/room   GET|POST /api/request   POST /api/remote   POST /api/wait
//   GET  /api/list?list=<playlist>|v=<วิดีโอ>|ch=<ช่อง>  (รายการคลิป + บรรทัดเวลาในคำอธิบาย ใช้แยกคลิปรวมเพลงเป็นรายเพลง)
//   search และ list ใช้โควตา YouTube → ต้องส่งหัวข้อ X-YP-Key = CENTRAL_KEY
//   GET|POST /api/central  (playlist กลาง — อ่านได้ทุกคน แก้ได้เมื่อมีรหัส CENTRAL_KEY · มีเฉพาะที่นี่)
//   POST /api/sync  (ซิงก์ playlist ข้ามเครื่อง — มีเฉพาะที่นี่)
// แก้กติกาที่นี่แล้วต้องแก้ใน server.js ด้วย (และกลับกัน)
// ใส่ YouTube API key (ไม่บังคับ):  npx wrangler secret put YOUTUBE_API_KEY
// ═══════════════════════════════════════════════════════════
import { DurableObject } from 'cloudflare:workers';
import '../../artist.js';      // ตั้ง globalThis.YPA — แยกชื่อศิลปินแบบเดียวกับหน้าหลัก

// keep=1 (เล่นเพลงต่อเนื่อง) → จำผล 7 วัน เพราะใช้คำค้นชุดเดิมวนซ้ำ · ค้นหาปกติ 1 วัน
const CACHE_MS = 10 * 60 * 1000, KEY_CACHE_MS = 24 * 3600 * 1000, KEEP_MS = 7 * KEY_CACHE_MS, RATE_MAX = 60;   // ใช้ API key → จำผลนานขึ้นเพื่อประหยัดโควตา
const ROOM_IDLE = 150 * 1000, ROOM_TTL = 6 * 3600 * 1000;
const WAIT_MAX = 50, MINE_MAX = 3, KEEP_MAX = 300, BODY_MAX = 500000;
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
const LIST_MAX = 500, FEW_MAX = 100, PLS_MAX = 1000, RE_PL = /^[A-Za-z0-9_-]{10,64}$/, RE_ONE = /^[A-Za-z0-9_-]{11}$/;
// ลิงก์ช่อง: ch=@ชื่อ, รหัส UC… หรือลิงก์แบบเก่า /c/ชื่อ /user/ชื่อ /ชื่อ → รายการวิดีโอทั้งช่องคือรหัสเดียวกันที่ขึ้นต้นด้วย UU · at=ต่อจากหน้าก่อน "<โทเคน>.<เวลาที่อ่านหน้าแรก>"
const RE_CH = /^(UC[A-Za-z0-9_-]{22}|@[^\s/?#&]{2,60}|\/(c\/|user\/)?[^\s/?#&]{1,80})$/, RE_AT = /^([A-Za-z0-9_=%-]{2,3000})\.(\d{10,15})$/;
const upName = (t) => String(t || '').replace(/^Uploads from /, '').trim();
// ลิงก์ช่องแบบเก่าไม่มีใน API → ให้ YouTube บอกรหัสช่องเอง (ลิงก์อาจชี้ต่อไปอีกลิงก์หนึ่ง)
async function chanId(path) {
  for (let i = 0; i < 3 && path; i++) {
    const d = await fetchJson('https://www.youtube.com/youtubei/v1/navigation/resolve_url?prettyPrint=false', JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'th', gl: 'TH' } }, url: 'https://www.youtube.com' + encodeURI(path) }));
    const e = d.endpoint || {}, id = (e.browseEndpoint || {}).browseId || '';
    if (/^UC/.test(id)) return id;
    path = (/^https:\/\/www\.youtube\.com(\/.+)/.exec((e.urlEndpoint || {}).url || '') || [])[1];
    if (path) try { path = decodeURI(path); } catch (_) {}
  }
  return '';
}
const timeLines = (t) => String(t || '').split('\n').filter((x) => /\d:[0-5]\d/.test(x)).slice(0, 200).map((x) => x.trim().slice(0, 200));
const isoSec = (t) => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(t || ''); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };

export class Search extends DurableObject {
  hits = [];

  async list(list, v, ch, at, pl, few) {      // few → ขอแค่ 100 คลิปล่าสุดของช่อง (หาเพลงใหม่)
    const page = at ? RE_AT.exec(at) : null;
    if (ch ? !RE_CH.test(ch) : !(list ? RE_PL : RE_ONE).test(list || v || '')) return { status: 400, error: 'bad' };
    if (at && (!page || !list)) return { status: 400, error: 'bad' };
    if (!this.env.YOUTUBE_API_KEY) return { status: 502, error: 'upstream' };
    const store = this.ctx.storage, now = Date.now(), key = (ch && pl ? 'p2:' : 'l2:') + (ch ? ch.toLowerCase() : list || v) + (ch && few ? ':few' : '') + (page ? ':' + page[2] + ':' + page[1].slice(-300) : ''), hit = await store.get(key);
    const out = (d, t) => ({ status: 200, ...d, next: d.next ? d.next + '.' + (page ? page[2] : t) : '' });
    if (hit && now - hit.at < KEY_CACHE_MS) return out(hit.d, hit.at);
    this.hits = this.hits.filter((t) => now - t < 60000);
    if (this.hits.length >= RATE_MAX) return { status: 429, error: 'busy' };
    this.hits.push(now);
    try {
      const d = ch && pl ? await this.lists(ch) : await this.videos(list, v, ch, page ? page[1] : '', ch && few ? FEW_MAX : LIST_MAX);
      if (d.items && !d.items.length && !page) return { status: 404, error: 'none' };
      try { await store.put(key, { at: now, d }); if (!(await store.getAlarm())) await store.setAlarm(now + KEY_CACHE_MS); } catch (_) {}   // ใหญ่เกินเก็บ → ไม่จำ
      return out(d, now);
    } catch (e) {
      console.error('list failed:', e.message);
      return /HTTP (400|404)|playlistNotFound|playlistItemsNotAccessible/.test(e.message) ? { status: 404, error: 'none' } : { status: 502, error: 'upstream' };
    }
  }

  api(path, q) { return retry(() => fetchJson('https://www.googleapis.com/youtube/v3/' + path + '?' + new URLSearchParams({ ...q, key: this.env.YOUTUBE_API_KEY }))); }
  async chan(ch) { return ch[0] === '@' ? (((await this.api('channels', { part: 'id', forHandle: ch })).items || [])[0] || {}).id : ch[0] === '/' ? chanId(ch) : ch; }

  // playlist ทั้งหมดที่ช่องทำไว้ → { title:ชื่อช่อง, lists:[{ id, title, n }] }
  async lists(ch) {
    const id = await this.chan(ch); if (!id) return { items: [] };
    const lists = []; let title = '', token = '';
    do {
      const d = await this.api('playlists', { part: 'snippet,contentDetails', channelId: id, maxResults: '50', ...(token ? { pageToken: token } : {}) });
      for (const x of d.items || []) { title = title || x.snippet.channelTitle; if (x.contentDetails.itemCount) lists.push({ id: x.id, title: x.snippet.title, n: x.contentDetails.itemCount }); }
      token = d.nextPageToken || '';
    } while (token && lists.length < PLS_MAX);
    return { title, lists, more: !!token };
  }

  async videos(list, v, ch, from, max) {
    const api = (path, q) => this.api(path, q);
    if (ch) {
      const id = await this.chan(ch);
      if (!id) return { items: [] };
      list = 'UU' + id.slice(2);
    }
    let ids = v && !list ? [v] : [], title = '', more = false, token = from || '', total = 0;
    if (list) {
      do {
        const d = await api('playlistItems', { part: 'contentDetails', maxResults: '50', playlistId: list, ...(token ? { pageToken: token } : {}) });
        ids.push(...(d.items || []).map((x) => x.contentDetails.videoId)); token = d.nextPageToken || ''; total = (d.pageInfo || {}).totalResults || 0;
      } while (token && ids.length < max);
      more = !!token;
      if (!from) title = upName((((await api('playlists', { part: 'snippet', id: list })).items || [])[0] || { snippet: {} }).snippet.title);
    }
    ids = [...new Set(ids)];
    const parts = []; for (let i = 0; i < ids.length; i += 50) parts.push(ids.slice(i, i + 50));
    const got = await Promise.all(parts.map((p) => api('videos', { part: 'snippet,contentDetails,status', id: p.join(','), maxResults: '50' })));
    const by = new Map(got.flatMap((d) => d.items || []).map((x) => [x.id, x]));
    return { title, list, total, more, next: token, miss: ids.length - by.size, items: ids.filter((id) => by.has(id)).map((id) => { const x = by.get(id);      // คลิปที่ถูกลบหรือเป็นส่วนตัวจะไม่มีในนี้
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
const CMDS = new Set(['toggle', 'play', 'pause', 'next', 'vol', 'mute', 'again', 'del', 'move']), CMD_TTL = 15000, SONGS_MAX = 200, ARTS_MAX = 3000, NAMES_MAX = 40;
function hostExtras(m, d, now) {
  if (typeof d.songsV === 'string') {
    if (!d.songsV) { m.songsV = ''; m.songs = []; }
    else if (Array.isArray(d.songs)) {
      m.songsV = text(d.songsV, 40);
      m.songs = d.songs.slice(0, SONGS_MAX).filter((x) => x && RE_VID.test(x.id)).map((x) => ({ id: x.id, title: text(x.title, 200), ch: text(x.ch, 100) }));
    }
  }
  if (typeof d.artsV === 'string' && Array.isArray(d.arts)) {      // รายชื่อศิลปินให้มือถือเลือก [ชื่อ, จำนวนเพลง, คาราโอเกะ] · มีเฉพาะที่นี่
    const num = (v) => Math.max(0, Math.round(Number(v)) || 0);
    m.artsV = text(d.artsV, 40); m.arts = d.arts.slice(0, ARTS_MAX).filter((x) => Array.isArray(x) && text(x[0], 40)).map((x) => [text(x[0], 40), num(x[1]), num(x[2])]);
  }
  m.rk = RE_HEX.test(d.rk) ? d.rk : '';
  const s = d.rs && typeof d.rs === 'object' ? d.rs : {};
  m.rs = { playing: s.playing === true, gap: s.gap === true, vol: Math.min(100, Math.max(0, Math.round(Number(s.vol)) || 0)), title: text(s.title, 200), cur: text(s.cur, 40), done: Number(s.done) || 0 };
  m.names = (Array.isArray(d.names) ? d.names : []).slice(0, NAMES_MAX).map((x) => text(x, 40)).filter(Boolean);      // ชื่อคนร้องให้มือถือกดเลือก
  newState(m);
  const cmds = m.rk ? (m.cmds || []).filter((x) => now - x.at < CMD_TTL).map(({ at, ...x }) => x) : [];
  m.cmds = [];
  return { songsV: m.songsV || '', artsV: m.artsV || '', cmds, rq: m.rq || 0 };
}
function remote(m, d) {
  if (!m || !m.rk || m.rk !== d.rk || Date.now() - m.seen > ROOM_IDLE) return { on: false };
  let n = 0;
  if (CMDS.has(d.c)) {
    m.cmds = (m.cmds || []).filter((x) => d.c !== 'vol' || x.c !== 'vol').slice(-29);
    n = m.cn = Math.max((m.cn || 0) + 1, Date.now());                          // เลขคำสั่ง ไม่ถอยหลังแม้เซิร์ฟเวอร์เริ่มใหม่
    m.cmds.push({ n, c: d.c, v: Math.min(100, Math.max(0, Math.round(Number(d.v)) || 0)), id: text(d.id, 40), to: text(d.to, 40), at: Date.now() });
    wake(m.hostW);
  }
  return { on: true, now: m.now, queue: m.queue, ...m.rs, sv: m.sv, ...(n ? { n } : {}) };
}
// ── รอจนมีเรื่องใหม่ ── จอหลักรอคำสั่งหรือคำขอ รีโมตรอสถานะใหม่ → ถึงกันทันที ไม่ต้องถามซ้ำทุกวินาที
const HOLD_MS = 20000, HOLD_MAX = 40;
const wake = (set) => { for (const f of [...(set || [])]) f(); };
const hold = (m, k) => new Promise((ok) => {
  const set = m[k] = m[k] || new Set(), f = () => { clearTimeout(t); set.delete(f); ok(); }, t = setTimeout(f, HOLD_MS);
  set.add(f); if (set.size > HOLD_MAX) [...set][0]();
});
const hasNews = (m, d) => !m || !m.seen || (m.rq || 0) !== d.rq || (!!m.rk && (m.cmds || []).some((x) => Date.now() - x.at < CMD_TTL));
const sameState = (m, d) => !CMDS.has(d.c) && d.hold === 1 && !!m && !!m.rk && m.rk === d.rk && d.sv === m.sv && Date.now() - m.seen < ROOM_IDLE;
// จอหลักส่งสถานะมา → ต่างจากเดิมจึงนับเป็นรุ่นใหม่และปลุกรีโมตที่รออยู่
function newState(m) {
  const s = JSON.stringify([m.now, m.queue, m.rs, m.rk]);
  if (s === m.sig) return;
  m.sig = s; m.sv = Math.max((m.sv || 0) + 1, Date.now()); wake(m.remW);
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
    const entry = (e) => e && typeof e === 'object' ? { singer: text(e.singer, 40), title: text(e.title, 200), req: text(e.req, 32), id: text(e.id, 40) } : null;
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

  async remote(d) { if (sameState(this.m, d)) await hold(this.m, 'remW'); return { status: 200, ...remote(this.m, d) }; }
  async wait(d) {
    if (this.m && this.m.key !== d.key) return { status: 403, error: 'key' };
    if (!hasNews(this.m, d)) await hold(this.m, 'hostW');
    return { status: 200, wake: hasNews(this.m, d) };
  }
  state(me, v, arts) {
    if (!this.isOpen()) return { status: 200, open: false };
    const songsV = this.m.songsV || '';
    return { status: 200, open: true, now: this.m.now, queue: this.m.queue, songsV, names: this.m.names || [], artsV: this.m.artsV || '', ...(arts ? { arts: this.m.arts || [] } : {}), ...(v !== songsV ? { songs: this.m.songs || [] } : {}),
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
    this.m.rq = (this.m.rq || 0) + 1; wake(this.m.hostW);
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
const NOT_SONG = 'notsong';      // ชุด "ไม่ใช่เพลง" — เก็บไว้กันนำเข้าซ้ำ ไม่แสดงให้ใครเลือก
const MOVE_MAX = 30, MOVE_ALL = 120, MOVE_LOG = 300, MOVE_BULK = 6, BULK_MAX = 5000, ALIAS_MAX = 5000;      // ย้ายหมวดได้กี่ครั้งต่อนาที ต่อคน / รวมทุกคน · จำนวนประวัติที่เก็บ
const ART_MAX = 400, CENTRAL_MAX = 200000, CENTRAL_LISTS = 50, CENTRAL_PART = 1000, CENTRAL_BODY = 2000000, RE_LIST = /^[a-z0-9]{1,24}$/;
const sameKey = async (a, b) => {
  const h = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  return x.reduce((n, v, i) => n | (v ^ y[i]), 0) === 0;
};
export class Central extends DurableObject {
  wrong = [];
  // เก็บเป็นส่วนย่อย ส่วนละไม่เกิน 1,000 เพลง: 'x' = { v, next, lists:[{id,name,n,c:[[เลขส่วน, รุ่น, จำนวนเพลง]]}] } · 'c:<เลขส่วน>' = JSON ของเพลง
  // แก้ = เขียนเฉพาะส่วนที่เปลี่ยน · หน้าเว็บโหลดเฉพาะส่วนที่รุ่นเปลี่ยน
  async index() {
    const st = this.ctx.storage, x = await st.get('x');
    if (x) return x;
    // ข้อมูลรุ่นก่อน ('i' + 'l:<id>' = ชุดละก้อน · 's' = ทุกชุดในก้อนเดียว) ไม่ลบ เก็บไว้เป็นสำรอง
    const i = await st.get('i'), s = i ? null : await st.get('s');
    let lists = [];
    if (i) for (const l of i.lists) lists.push({ id: l.id, name: l.name, items: JSON.parse((await st.get('l:' + l.id)) || '[]') });
    else if (s && s.lists) lists = JSON.parse(s.lists);
    else if (s) { const items = JSON.parse(s.items); if (items.length) lists = [{ id: 'main', name: 'เพลงกลาง', items }]; }
    const n = { v: i ? i.v : s ? s.v : 0, next: 1, lists: [] }, put = {};
    for (const l of lists) { const e = { id: l.id, name: l.name, n: 0, c: [] }; n.lists.push(e); this.append(n, e, l.items, put); }
    await this.write({ ...put, x: n });
    return n;
  }
  write(put) {                                                                 // storage รับครั้งละไม่เกิน 128 ช่อง · ไม่คั่นด้วย await → บันทึกพร้อมกันทั้งหมดหรือไม่บันทึกเลย
    const e = Object.entries(put), w = [];
    for (let i = 0; i < e.length; i += 100) w.push(this.ctx.storage.put(Object.fromEntries(e.slice(i, i + 100))));
    return Promise.all(w);
  }
  async parts(c) {                                                             // [[เลขส่วน, ...]] → [ข้อความ JSON] เรียงตามลำดับ
    const out = [];
    for (let i = 0; i < c.length; i += 100) {
      const k = c.slice(i, i + 100).map((x) => 'c:' + x[0]), m = await this.ctx.storage.get(k);
      for (const x of k) out.push(m.get(x) || '[]');
    }
    return out;
  }
  append(x, l, items, put, tail = []) {                                        // tail = เพลงในส่วนสุดท้ายที่ยังไม่เต็ม
    let a = tail.concat(items);
    if (tail.length) l.c.pop();
    for (let i = 0; i < a.length; i += CENTRAL_PART) {
      const p = a.slice(i, i + CENTRAL_PART), id = i === 0 && tail.length ? tail.id : x.next++;
      l.c.push([id, x.v, p.length]); put['c:' + id] = JSON.stringify(p);
    }
    l.n = l.c.reduce((n, c) => n + c[2], 0);
  }
  // ทั้งหมดในก้อนเดียว (หน้าเว็บรุ่นก่อน) — ทยอยส่ง ไม่ต่อข้อความ 200,000 เพลงในหน่วยความจำ
  full(i, extra = '') {
    const me = this, enc = new TextEncoder();
    async function* gen() {
      yield `{"v":${i.v},"lists":[`;
      for (let k = 0; k < i.lists.length; k++) {
        const l = i.lists[k]; let first = true;
        yield `${k ? ',' : ''}{"id":"${l.id}","name":${JSON.stringify(l.name)},"items":[`;
        for (let j = 0; j < l.c.length; j += 10) for (const t of await me.parts(l.c.slice(j, j + 10))) if (t.length > 2) { yield (first ? '' : ',') + t.slice(1, -1); first = false; }
        yield ']}';
      }
      yield `]${extra}}`;
    }
    const g = gen();
    return raw(new ReadableStream({ async pull(c) { const { value, done } = await g.next(); if (done) c.close(); else c.enqueue(enc.encode(value)); } }));
  }
  // เฉพาะส่วนที่ขอ → {"c":{"เลขส่วน":[รุ่น,[เพลง]]}} · ส่วนที่ไม่มีแล้วไม่ส่ง
  async some(i, ids) {
    const want = new Set(ids.split(',').slice(0, 20).map(Number)), c = i.lists.flatMap((l) => l.c).filter((x) => want.has(x[0])), t = await this.parts(c);
    return raw(`{"c":{${c.map((x, k) => `"${x[0]}":[${x[1]},${t[k]}]`).join(',')}}}`);
  }
  // ค้นชื่อเพลงให้หน้าขอเพลงบนมือถือ ไม่ต้องโหลดทั้งหมดลงเครื่อง
  async find(i, q, kar) {                                                       // kar = เฉพาะคาราโอเกะ
    const w = q.slice(0, 100).toLowerCase().split(/\s+/).filter(Boolean), quick = w.filter((x) => !/["\\]/.test(x)), seen = new Set(), out = [];
    const ls = i.lists.filter((l) => l.id !== NOT_SONG), c = ls.flatMap((l) => l.c), n = ls.reduce((s, l) => s + l.n, 0);
    for (let j = 0; j < c.length && out.length < 60; j += 10) for (const t of await this.parts(c.slice(j, j + 10))) {
      const low = t.toLowerCase(); if (!quick.every((x) => low.includes(x))) continue;
      for (const p of JSON.parse(t)) {
        const s = (p.title + ' ' + p.ch).toLowerCase();
        if (out.length < 60 && !seen.has(p.id) && (!kar || /karaoke|คาราโอเก/i.test(p.title)) && w.every((x) => s.includes(x))) { seen.add(p.id); out.push(p); }
      }
    }
    return json({ n, items: out });
  }
  async artist(i, name, kar) {                                                  // ทุกเพลงของศิลปินคนเดียว (ชื่อตรงกัน)
    YPA.alias(i.al); const k = YPA.key(name.slice(0, 60)), all = YPA.also(k), seen = new Set(), out = [], flat = (s) => YPA.am(s.toLowerCase()).replace(/[\s."'“”]/g, '');
    const c = i.lists.filter((l) => l.id !== NOT_SONG && !/คั่น/.test(l.name)).flatMap((l) => l.c);
    for (let j = 0; k.length > 1 && j < c.length && out.length < ART_MAX; j += 10) for (const t of await this.parts(c.slice(j, j + 10))) {
      const low = flat(t); if (!all.some((x) => low.includes(x))) continue;
      for (const p of JSON.parse(t)) if (out.length < ART_MAX && !seen.has(p.id) && (!kar || /karaoke|คาราโอเก/i.test(p.title)) && YPA.keys(p.title).includes(k)) { seen.add(p.id); out.push(p); }
    }
    return json({ items: out });
  }
  async fetch(req) {
    if (req.method === 'GET') {
      const i = await this.index(), q = new URL(req.url).searchParams;
      if (q.has('log')) return this.log();
      if (q.has('q')) return this.find(i, q.get('q'), q.get('k') === '1');
      if (q.has('a')) return this.artist(i, q.get('a'), q.get('k') === '1');
      if (q.has('c')) return this.some(i, q.get('c'));
      if (String(i.v) === q.get('v')) return json({ v: i.v });
      return q.has('i') ? json({ v: i.v, al: i.al || {}, lists: i.lists.map((l) => ({ id: l.id, name: l.name, c: l.c })) }) : this.full(i);
    }
    const t = await req.text();
    if (t.length > CENTRAL_BODY) return json({ error: 'big' }, 413);
    let d; try { d = JSON.parse(t); } catch (_) {}
    if (!d || typeof d !== 'object') return json({ error: 'bad' }, 400);
    return d.move || d.bulk || d.undo || d.names || d.edit ? this.move(d, req.headers.get('CF-Connecting-IP') || '') : this.edit(d);
  }
  // ── ย้ายหมวด ── ทุกคนทำได้โดยไม่ต้องมีรหัส จึงรับแค่รหัสเพลงที่มีอยู่แล้วกับชุดที่มีอยู่แล้ว ชื่อเพลงเซิร์ฟเวอร์คิดเอง · จดไว้ 300 ครั้งล่าสุด เอากลับได้
  moves = [];
  async log() {
    const i = await this.index(), a = (await this.ctx.storage.get('mv')) || [];
    return json({ v: i.v, log: a.slice(-60).reverse().map((e) => ({ n: e.n, at: e.at, undone: !!e.undone, ...(e.al ? { kind: 'al', how: e.al.how, title: e.title, names: Object.keys(e.al.now), from: [], to: '' } : e.ren ? { kind: 'ren', title: e.ren.was, now: e.ren.now, from: [], to: '' } : e.g ? { title: e.title, cnt: e.cnt, from: e.g.map((g) => g.from), to: e.g[0].to, tos: [...new Set(e.g.map((g) => g.to))] } : { title: e.old[0].p.title, from: e.old.map((o) => o.l), to: e.to }) })) });
  }
  async move(d, ip) {
    const now = Date.now(); this.moves = this.moves.filter((x) => now - x.at < 60000);
    if (this.moves.length >= MOVE_ALL || this.moves.filter((x) => x.ip === ip).length >= MOVE_MAX) return json({ error: 'slow' }, 429);
    this.moves.push({ at: now, ip });
    const st = this.ctx.storage, i = await this.index(), log = (await st.get('mv')) || [], find = async (id) => {
      const out = [], tag = '{"id":"' + id + '"';
      for (const l of i.lists) for (let j = 0; j < l.c.length; j += 10) for (const t of await this.parts(l.c.slice(j, j + 10))) if (t.includes(tag) && !out.some((o) => o.l === l.id)) out.push({ l: l.id, p: JSON.parse(t).find((p) => p.id === id) });
      return out;
    };
    const run = async (ops, e, item) => {
      const r = await this.apply({ ops, slim: 1 }), b = await r.json(); if (!r.ok) return json(b, r.status);
      for (const x of log.slice(0, -MOVE_LOG)) if (x.g) await st.delete('mb:' + x.n);
      await st.put('mv', log.slice(-MOVE_LOG)); return json({ v: b.v, n: e.n, item });
    };
    // หลายเพลงพร้อมกัน (เพลงของศิลปิน) · รายชื่อเพลงเก็บแยกที่ mb:เลขประวัติ เพราะยาวเกินจะรวมไว้ในประวัติ
    const pick = async (l, ids) => { const has = new Set(ids), out = []; for (let j = 0; j < l.c.length; j += 10) for (const t of await this.parts(l.c.slice(j, j + 10))) for (const p of JSON.parse(t)) if (has.has(p.id)) out.push(p); return out; };
    const list = (id) => i.lists.find((l) => l.id === id);
    if (d.bulk) {
      const g = Array.isArray(d.bulk.groups) ? d.bulk.groups.slice(0, CENTRAL_LISTS) : [], kar = (l) => /คาราโอเกะ/.test(l.name), ops = [], add = [], done = [];
      if (this.moves.filter((x) => x.ip === ip && x.bulk).length >= MOVE_BULK) return json({ error: 'slow' }, 429);
      let cnt = 0;
      for (const x of g) {      // ชื่อเพลงไม่เปลี่ยน จึงย้ายได้เฉพาะเพลง→เพลง และคาราโอเกะ→คาราโอเกะ
        const a = x && list(x.from), b = x && list(x.to);
        if (!a || !b || a === b || a.id === NOT_SONG || b.id === NOT_SONG || kar(a) !== kar(b) || !Array.isArray(x.ids) || (cnt += x.ids.length) > BULK_MAX) return json({ error: 'bad' }, 400);
        const items = await pick(a, x.ids); if (!items.length) continue;
        const ids = items.map((p) => p.id);
        ops.push({ t: 'del', id: a.id, ids }); add.push({ t: 'add', id: b.id, items });
        done.push({ from: a.id, to: b.id, ids, had: (await pick(b, ids)).map((p) => p.id) });
      }
      if (!done.length) return json({ error: 'gone' }, 409);
      this.moves[this.moves.length - 1].bulk = true;
      const e = { n: Math.max(now, log.length ? log[log.length - 1].n + 1 : 0), at: now, title: text(d.bulk.name, 60) || 'ศิลปิน', cnt: new Set(done.flatMap((x) => x.ids)).size, g: done.map(({ from, to }) => ({ from, to })) };
      log.push(e); await st.put('mb:' + e.n, done);
      return run(ops.concat(add), e);
    }
    // ── ชื่อศิลปิน ── { to:'ชื่อที่ถูกต้อง', keys:[รหัสที่เป็นคนเดียวกัน], off:[รหัสที่เลิกรวม] } · to ว่าง = ไม่ใช่ศิลปิน · เก็บใน x.al ชื่อคลิปไม่เปลี่ยน
    const num = () => Math.max(now, log.length ? log[log.length - 1].n + 1 : 0);
    const keep = async (e, put) => {
      i.v++; for (const x of log.slice(0, -MOVE_LOG)) if (x.g) await st.delete('mb:' + x.n);
      await this.write({ ...put, x: i, mv: log.slice(-MOVE_LOG) }); return json({ v: i.v, n: e.n, item: e.item });
    };
    const setAl = (o) => { const al = { ...(i.al || {}) }; for (const k in o) if (o[k] === null) delete al[k]; else al[k] = o[k]; i.al = al; return Object.keys(al).length <= ALIAS_MAX; };
    if (d.names) {
      const ks = (a) => (Array.isArray(a) ? a.slice(0, 60) : []).filter((k) => typeof k === 'string' && k.length <= 60 && k && YPA.raw(k) === k), to = text(d.names.to, 60).replace(/\s+/g, ' '), rk = YPA.raw(to), set = {}, was = {}, al = i.al || {};
      for (const k of ks(d.names.off)) if (k in al) set[k] = null;
      const a = ks(d.names.keys); for (const k of a) set[k] = to;
      if (to && !rk) return json({ error: 'bad' }, 400);
      if (to && a.length) set[rk] = to;
      for (const k in set) { if ((k in al ? al[k] : null) === set[k]) delete set[k]; else was[k] = k in al ? al[k] : null; }
      if (!Object.keys(set).length) return json({ error: 'same' }, 409);
      if (!setAl(set)) return json({ error: 'full' }, 409);
      const e = { n: num(), at: now, title: to || a[0] || Object.keys(set)[0], al: { was, now: set, how: !a.length ? 'off' : to ? 'to' : 'no' } }; log.push(e);
      return keep(e, {});
    }
    // ── ชื่อคลิป ── เซิร์ฟเวอร์ประกอบชื่อเอง คาราโอเกะยังต้องเป็นคาราโอเกะ เพราะทั้งแอปดูจากชื่อ
    const retitle = async (id, title, only) => {                                // แก้ในทุกชุดที่มีเพลงนี้ · only = เฉพาะที่ยังเป็นชื่อนี้
      const put = {}, tag = '{"id":"' + id + '"'; let item = null;
      for (const l of i.lists) for (let j = 0; j < l.c.length; j += 10) { const c = l.c.slice(j, j + 10), t = await this.parts(c); c.forEach((x, k) => {
        if (!t[k].includes(tag)) return; const a = JSON.parse(t[k]), p = a.find((y) => y.id === id); if (!p || p.title === title || (only && p.title !== only)) return;
        p.title = title; item = p; x[1] = i.v + 1; put['c:' + x[0]] = JSON.stringify(a);
      }); }
      return { put, item };
    };
    if (d.edit) {
      const song = text(d.edit.song, 100), at = song && RE_VID.test(d.edit.id) ? await find(d.edit.id) : null;
      if (!at) return json({ error: 'bad' }, 400); if (!at.length) return json({ error: 'gone' }, 409);
      const old = at[0].p, kar = at.some((o) => { const l = i.lists.find((x) => x.id === o.l); return l && /คาราโอเกะ/.test(l.name); });
      let title = YPA.compose({ song, artist: text(d.edit.artist, 80), tail: text(d.edit.tail, 80) });
      if (kar || !YPA.isKar(old.title)) title = YPA.retitle({ title, ch: '' }, kar).title;
      if (title.length > 120) return json({ error: 'long' }, 400);
      const r = await retitle(old.id, title); if (!r.item) return json({ error: 'same' }, 409);
      const e = { n: num(), at: now, id: old.id, ren: { was: old.title, now: title }, item: r.item }; log.push(e);
      return keep(e, r.put);
    }
    const nm = d.undo && log.find((x) => x.n === d.undo && (x.al || x.ren) && !x.undone);
    if (nm && nm.al) {      // เอากลับเฉพาะชื่อที่ยังไม่มีใครแก้ต่อ
      const al = i.al || {}, o = {}; for (const k in nm.al.now) if ((k in al ? al[k] : null) === nm.al.now[k]) o[k] = nm.al.was[k];
      if (!Object.keys(o).length) return json({ error: 'gone' }, 409);
      setAl(o); nm.undone = true; return keep(nm, {});
    }
    if (nm) { const r = await retitle(nm.id, nm.ren.was, nm.ren.now); if (!r.item) return json({ error: 'gone' }, 409); nm.undone = true; nm.item = r.item; return keep(nm, r.put); }
    const big = d.undo && log.find((x) => x.n === d.undo && x.g);
    if (big) {      // เอากลับเฉพาะเพลงที่ยังอยู่หมวดที่ย้ายไป
      const ops = [], add = [];
      if (!big.undone) for (const x of (await st.get('mb:' + big.n)) || []) {
        const a = list(x.from), b = list(x.to), items = a && b ? await pick(b, x.ids) : [], had = new Set(x.had); if (!items.length) continue;
        add.push({ t: 'add', id: a.id, items }); ops.push({ t: 'del', id: b.id, ids: items.map((p) => p.id).filter((id) => !had.has(id)) });
      }
      if (!add.length) return json({ error: 'gone' }, 409);
      big.undone = true; return run(ops.concat(add), big);
    }
    if (d.undo) {
      const e = log.find((x) => x.n === d.undo && !x.undone && x.old), at = e ? await find(e.id) : [], back = e ? e.old.filter((o) => i.lists.some((l) => l.id === o.l)) : [];
      if (!back.length || !at.some((o) => o.l === e.to)) return json({ error: 'gone' }, 409);
      e.undone = true;
      return run(back.map((o) => ({ t: 'add', id: o.l, items: [o.p] })).concat(e.had ? [] : [{ t: 'del', id: e.to, ids: [e.id] }]), e, back[0].p);
    }
    const m = d.move, to = m && (m.to === NOT_SONG ? { id: NOT_SONG, name: '🚫 ไม่ใช่เพลง' } : i.lists.find((l) => l.id === m.to));
    if (!to || !RE_VID.test(m.id)) return json({ error: 'bad' }, 400);
    const at = await find(m.id), old = at.filter((o) => o.l !== to.id), had = at.length > old.length;
    if (!old.length) return json({ error: 'gone' }, 409);
    const p = old[0].p, item = to.id === NOT_SONG ? p : { id: p.id, ...YPA.retitle(p, /คาราโอเกะ/.test(to.name)) }, e = { n: Math.max(now, log.length ? log[log.length - 1].n + 1 : 0), at: now, id: p.id, to: to.id, had, old };
    log.push(e);
    return run([{ t: 'add', id: to.id, name: to.name, items: [item] }].concat(old.map((o) => ({ t: 'del', id: o.l, ids: [p.id] }))), e, item);
  }
  // รหัสถูก → null · ไม่ถูก → คำตอบที่ต้องส่งกลับ (ใช้ร่วมกันทั้งบันทึกเพลงและค้น YouTube จึงนับครั้งที่ผิดรวมกัน)
  async deny(key) {
    const now = Date.now();
    this.wrong = this.wrong.filter((t) => now - t < 60000);
    if (!this.env.CENTRAL_KEY) return { status: 403, error: 'nokey' };
    if (this.wrong.length >= 10) return { status: 429, error: 'busy' };        // กันไล่เดารหัส
    if (typeof key !== 'string' || !(await sameKey(key, this.env.CENTRAL_KEY))) { this.wrong.push(now); return { status: 403, error: 'key' }; }
    return null;
  }
  async edit(d) {
    const no = await this.deny(d.key);
    return no ? json({ error: no.error }, no.status) : this.apply(d);
  }
  async apply(d) {                                                             // ผู้เรียกตรวจสิทธิ์มาแล้ว
    const st = this.ctx.storage, c = structuredClone(await this.index()), put = {}, gone = [];
    c.v++;                                                                     // ส่วนที่แก้ในรอบนี้ได้รุ่นใหม่ · ไม่มีอะไรเปลี่ยน → ไม่บันทึก
    const load = async (l) => { const t = l.c.map((x) => put['c:' + x[0]]), miss = l.c.filter((x, k) => !t[k]), m = await this.parts(miss); return t.map((x) => x || m.shift()); };
    const drop = (l) => { for (const x of l.c) { delete put['c:' + x[0]]; gone.push('c:' + x[0]); } l.c = []; l.n = 0; };
    let added = 0, removed = 0, changed = false, total = c.lists.reduce((n, l) => n + l.n, 0);
    for (const o of Array.isArray(d.ops) ? d.ops.slice(0, 500) : []) {
      if (!o || !RE_LIST.test(o.id)) continue;
      let l = c.lists.find((x) => x.id === o.id);
      if (o.t === 'add') {                                                     // ยังไม่มีชุดนี้ → สร้างให้
        if (!l) {
          if (c.lists.length >= CENTRAL_LISTS) return json({ error: 'lists' }, 409);
          c.lists.push(l = { id: o.id, name: text(o.name, 40) || 'เพลงกลาง', n: 0, c: [] }); changed = true;
        }
        if (!Array.isArray(o.items) || !o.items.length) continue;
        const t = await load(l), has = new Set(), a = [];
        for (const s of t) for (const m of s.matchAll(/\{"id":"([^"]+)"/g)) has.add(m[1]);      // เอาแค่รหัส เร็วกว่าแกะทั้งก้อน
        for (const x of o.items) {
          if (!x || !RE_VID.test(x.id) || has.has(x.id)) continue;
          if (total >= CENTRAL_MAX) return json({ error: 'full' }, 409);
          has.add(x.id); added++; total++;
          a.push({ id: x.id, title: text(x.title, 120) || 'YouTube Video', ch: text(x.ch, 60) });
        }
        if (!a.length) continue;
        const last = l.c[l.c.length - 1], tail = last && last[2] < CENTRAL_PART ? JSON.parse(t[t.length - 1]) : [];
        if (tail.length) tail.id = last[0];
        this.append(c, l, a, put, tail); changed = true;
      } else if (l && o.t === 'del') {
        const del = new Set(Array.isArray(o.ids) ? o.ids : []), t = await load(l), keep = [];
        let n = 0;
        l.c = l.c.filter((x, k) => {
          const a = JSON.parse(t[k]), b = a.filter((p) => !del.has(p.id)); keep.push(...b);
          if (b.length === a.length) return true;
          n += a.length - b.length; x[1] = c.v; x[2] = b.length;
          if (b.length) { put['c:' + x[0]] = JSON.stringify(b); return true; }
          delete put['c:' + x[0]]; gone.push('c:' + x[0]); return false;
        });
        if (!n) continue;
        l.n -= n; removed += n; total -= n; changed = true;
        if (l.c.length > 2 * Math.ceil(l.n / CENTRAL_PART) + 2) { drop(l); this.append(c, l, keep, put); }      // ลบไปมากจนส่วนย่อยโหว่ → จัดใหม่
      } else if (l && o.t === 'name') { const n = text(o.name, 40); if (n && n !== l.name) { l.name = n; changed = true; } }
      else if (l && o.t === 'drop') { c.lists = c.lists.filter((x) => x !== l); total -= l.n; drop(l); changed = true; }
    }
    if (changed) {
      for (let i = 0; i < gone.length; i += 100) st.delete(gone.slice(i, i + 100));
      await this.write({ ...put, x: c });
    } else c.v--;
    return d.slim ? json({ v: c.v, added, removed }) : this.full(c, `,"added":${added},"removed":${removed}`);
  }
}

// ── เส้นทาง ──
async function route(req, env, url) {
  const p = url.pathname, one = (ns, name) => ns.get(ns.idFromName(name));
  const reply = ({ status, ...body }) => json(body, status);
  const central = async (q) => { const r = await one(env.CENTRAL, 'all').fetch(q); return new Response(r.body, r); };   // ส่งผ่านทั้งก้อน ไม่แกะซ้ำ
  if (req.method === 'GET') {
    if (p === '/api/health') return json({ status: 'ok', app: 'play', ts: Date.now() });
    if (p === '/api/search' || p === '/api/list') {      // ใช้โควตา YouTube → ต้องเข้าสู่ระบบ (รหัสเดียวกับที่ใช้บันทึกเพลงทั้งหมด)
      let key = ''; try { key = decodeURIComponent(req.headers.get('X-YP-Key') || ''); } catch (_) {}
      const no = key ? await one(env.CENTRAL, 'all').deny(key) : { status: 403, error: 'login' };
      if (no) return reply(no);
    }
    if (p === '/api/search') return reply(await one(env.SEARCH, 'all').query(url.searchParams.get('q'), url.searchParams.get('new') === '1', url.searchParams.get('keep') === '1', +url.searchParams.get('page')));
    if (p === '/api/list') return reply(await one(env.SEARCH, 'all').list(url.searchParams.get('list'), url.searchParams.get('v'), url.searchParams.get('ch'), url.searchParams.get('at'), url.searchParams.get('pl') === '1', url.searchParams.get('few') === '1'));
    if (p === '/api/central') return central(req);
    if (p === '/api/request') {
      const room = url.searchParams.get('room') || '';
      return RE_ROOM.test(room) ? reply(await one(env.ROOM, room).state(url.searchParams.get('me'), url.searchParams.get('v') || '', url.searchParams.get('arts') === '1')) : json({ open: false });
    }
  }
  if (req.method === 'POST' && (p === '/api/room' || p === '/api/wait' || p === '/api/request' || p === '/api/remote')) {
    if (Number(req.headers.get('Content-Length') || 0) > BODY_MAX) return json({ error: 'bad' }, 413);
    let d; try { const t = await req.text(); d = t.length <= BODY_MAX && JSON.parse(t); } catch (_) {}
    if (!d || typeof d !== 'object' || !RE_ROOM.test(d.room)) return json({ error: 'bad' }, 400);
    const room = one(env.ROOM, d.room);
    if (p === '/api/room') return RE_HEX.test(d.key) ? reply(await room.host(d)) : json({ error: 'bad' }, 400);
    if (p === '/api/wait') return RE_HEX.test(d.key) ? reply(await room.wait(d)) : json({ error: 'bad' }, 400);
    if (p === '/api/remote') return RE_HEX.test(d.rk) ? reply(await room.remote(d)) : json({ error: 'bad' }, 400);
    return RE_HEX.test(d.me) && RE_VID.test(d.id) ? reply(await room.ask(d)) : json({ error: 'bad' }, 400);
  }
  if (req.method === 'POST' && p === '/api/central') {
    if (Number(req.headers.get('Content-Length') || 0) > CENTRAL_BODY * 3) return json({ error: 'big' }, 413);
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
      res = new Response(null, { status: 204, headers: { 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type, X-YP-Key', 'Access-Control-Max-Age': '7200' } });
    } else {
      try { res = await route(req, env, url); }
      catch (e) { console.error(e.message); res = json({ error: 'server' }, 500); }
    }
    if (okOrigin) res.headers.set('Access-Control-Allow-Origin', origin);
    res.headers.set('Vary', 'Origin');
    return res;
  },
};
