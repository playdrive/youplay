// ═══════════════════════════════════════════════════════════
// YouPlay — Node static server (zero-dependency)
// เสิร์ฟไฟล์ static ของ /play/ เพื่อให้ nginx proxy_pass เข้ามา
// (pattern เดียวกับแอปอื่นบน server: 1 แอป = 1 process = 1 port)
//   PRD: PORT=8007   DEV: PORT=8107
// nginx: location /play/ { proxy_pass http://127.0.0.1:<PORT>/; }
//        → prefix /play/ ถูก strip ก่อนถึง server นี้ (เสิร์ฟจาก root)
// ═══════════════════════════════════════════════════════════
'use strict';
const http = require('http');
const https = require('https');
const fs   = require('fs');
const path = require('path');
const dgram = require('dgram');
const crypto = require('crypto');

const PORT = parseInt(process.env.PORT || '8007', 10);
// ปกติเข้าถึงได้เฉพาะ nginx บนเครื่อง · ใช้เครื่องตัวเองแล้วอยากให้มือถือใน WiFi เข้าได้ → ตั้ง HOST=0.0.0.0
const HOST = process.env.HOST || '127.0.0.1';
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'text/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.svg':  'image/svg+xml',
  '.png':  'image/png',
  '.mp3':  'audio/mpeg',
  '.jpg':  'image/jpeg',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.ico':  'image/x-icon',
  '.woff2': 'font/woff2',
};

// ไฟล์ที่ห้ามเสิร์ฟออกไป (source/secret)
const BLOCK = new Set(['server.js', 'run.sh', 'package.json', 'package-lock.json']);
function isBlocked(rel) {
  const base = path.basename(rel);
  return BLOCK.has(base) || base === '.env' || base.startsWith('.env') || rel.endsWith('.log');
}

// ═══════════════════════════════════════════════════════════
// ค้นหาเพลงจาก YouTube:  GET /api/search?q=...[&new=1][&keep=1[&page=2|3]]
//   - ตั้ง env YOUTUBE_API_KEY → ใช้ YouTube Data API ทางการ (โควตาฟรีราว 100 ครั้ง/วัน)
//   - ไม่ตั้ง → ใช้ช่องทางค้นหาของหน้าเว็บ YouTube (ไม่เป็นทางการ อาจหยุดทำงานถ้า YouTube เปลี่ยน)
// ═══════════════════════════════════════════════════════════
const YT_KEY    = process.env.YOUTUBE_API_KEY || '';
const CACHE_MS  = 10 * 60 * 1000;
const CACHE_MAX = 200;
const RATE_MAX  = 60;               // ค้นใหม่ได้ไม่เกินนี้ต่อนาที (รวมทุกคน) กันถูกยิงรัว
const cache     = new Map();        // คำค้น → { at, items }
let   hits      = [];

function requestJson(url, body) {
  return new Promise((resolve, reject) => {
    const r = https.request(url, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {},
    }, (res) => {
      const parts = []; let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > 8e6) return r.destroy(new Error('response too large'));
        parts.push(c);
      });
      res.on('error', reject);
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error('YouTube HTTP ' + res.statusCode));
        try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8'))); } catch (e) { reject(e); }
      });
    });
    r.setTimeout(10000, () => r.destroy(new Error('timeout')));
    r.on('error', reject);
    r.end(body);
  });
}

const runs = (t) => !t ? '' : t.simpleText || (t.runs || []).map((x) => x.text).join('');
const unescapeHtml = (s) => String(s || '').replace(/&(amp|lt|gt|quot|#39);/g,
  (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[e]));

// new=1 → เฉพาะคลิปที่ลงไม่เกิน 3 ปี · ใช้ต้นเดือนเป็นจุดตัด
const NEW_YEARS = 3;
const newSince = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear() - NEW_YEARS, d.getUTCMonth(), 1)).toISOString(); };
// ไม่มี API key → อ่านจากข้อความ "2 ปีที่ผ่านมา" (YouTube ปัดลง 3 ปี = เกิน 3 ปีแล้ว) · ไม่บอกอายุ = ไม่เอา
const isNew = (t) => { const m = /(\d+)\s*(ปี|year)/i.exec(t); return !!t && (!m || +m[1] < NEW_YEARS); };

// keep = เล่นเพลงต่อเนื่อง → ขอ 50 คลิปต่อครั้ง และขอหน้าถัดไปได้ (หน้าถัดไปต้องมี API key)
async function searchYouTube(q, fresh, keep, token) {
  let items = [], next = '';
  if (YT_KEY) {
    const d = await requestJson('https://www.googleapis.com/youtube/v3/search?' + new URLSearchParams({
      part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: keep ? '50' : '20',
      regionCode: 'TH', relevanceLanguage: 'th', q, key: YT_KEY,
      ...(token ? { pageToken: token } : {}), ...(fresh ? { publishedAfter: newSince() } : {}) }));
    next = d.nextPageToken || '';
    items = (d.items || []).map((v) => ({ id: v.id && v.id.videoId,
      title: unescapeHtml(v.snippet.title), ch: unescapeHtml(v.snippet.channelTitle), len: '' }));
  } else {
    const d = await requestJson('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', JSON.stringify({
      context: { client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'th', gl: 'TH' } },
      query: q, params: 'EgIQAQ==' }));             // params = เฉพาะวิดีโอ
    (function walk(n) {
      if (!n || typeof n !== 'object') return;
      const v = n.videoRenderer;
      if (v) (!fresh || isNew(runs(v.publishedTimeText))) && items.push({ id: v.videoId, title: runs(v.title), ch: runs(v.ownerText), len: runs(v.lengthText) });
      else for (const k in n) walk(n[k]);
    })(d.contents);
    if (!d.contents) throw new Error('unexpected YouTube response');
  }
  const seen = new Set();
  return { items: items.filter((v) => /^[A-Za-z0-9_-]{11}$/.test(v.id || '') && !seen.has(v.id) && seen.add(v.id)).slice(0, keep ? 50 : 24), next };
}

async function handleSearch(req, res) {
  const send = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(obj));
  };
  const sp = new URL(req.url, 'http://x').searchParams, fresh = sp.get('new') === '1', keep = sp.get('keep') === '1';
  const q = (sp.get('q') || '').trim().slice(0, 100);
  if (!q) return send(400, { error: 'empty' });
  const n = keep && /^[23]$/.test(sp.get('page')) ? +sp.get('page') : 1;
  const at = (i) => (keep ? 'k' + i : '') + (fresh ? 'n:' : 'q:') + q.toLowerCase(), key = at(n), now = Date.now(), hit = cache.get(key);
  if (hit && now - hit.at < CACHE_MS) return send(200, { items: hit.items });
  let token = '';
  if (n > 1) { const prev = cache.get(at(n - 1)); token = (prev && prev.next) || ''; if (!token) return send(200, { items: [] }); }
  hits = hits.filter((t) => now - t < 60000);
  if (hits.length >= RATE_MAX) return send(429, { error: 'busy' });
  hits.push(now);
  try {
    const { items, next } = await searchYouTube(q, fresh, keep, token);
    cache.delete(key); cache.set(key, { at: now, items, next });
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    send(200, { items });
  } catch (e) {
    console.error('search failed:', e.message);
    send(502, { error: 'upstream' });
  }
}

// ═══════════════════════════════════════════════════════════
// รายการในเพลย์ลิสต์ YouTube:  GET /api/list?list=<รหัส playlist>  หรือ  ?v=<รหัสวิดีโอ>  หรือ  ?ch=<@ช่อง|UC…>
//   ยังมีต่อ → next เอาไปใส่ &at= ในครั้งถัดไป (ใช้คู่กับ list ที่ตอบกลับไป)
//   → { title, items:[{ id, title, ch, sec, embed, times:[บรรทัดในคำอธิบายที่มีเวลา] }], more:ยังมีต่อ, miss:จำนวนที่อ่านไม่ได้ }
//   ใช้โควตา 1 หน่วยต่อ 50 คลิป (คนละก้อนกับการค้นหา)
// ═══════════════════════════════════════════════════════════
const LIST_MAX = 500, FEW_MAX = 100, PLS_MAX = 1000, RE_LIST = /^[A-Za-z0-9_-]{10,64}$/, RE_ONE = /^[A-Za-z0-9_-]{11}$/;
// ลิงก์ช่อง: ch=@ชื่อ, รหัส UC… หรือลิงก์แบบเก่า /c/ชื่อ /user/ชื่อ /ชื่อ → รายการวิดีโอทั้งช่องคือรหัสเดียวกันที่ขึ้นต้นด้วย UU · at=ต่อจากหน้าก่อน "<โทเคน>.<เวลาที่อ่านหน้าแรก>"
const RE_CH = /^(UC[A-Za-z0-9_-]{22}|@[^\s/?#&]{2,60}|\/(c\/|user\/)?[^\s/?#&]{1,80})$/, RE_AT = /^([A-Za-z0-9_=%-]{2,3000})\.(\d{10,15})$/;
const upName = (t) => String(t || '').replace(/^Uploads from /, '').trim();
// ลิงก์ช่องแบบเก่าไม่มีใน API → ให้ YouTube บอกรหัสช่องเอง (ลิงก์อาจชี้ต่อไปอีกลิงก์หนึ่ง)
async function chanId(path) {
  for (let i = 0; i < 3 && path; i++) {
    const d = await requestJson('https://www.youtube.com/youtubei/v1/navigation/resolve_url?prettyPrint=false', JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'th', gl: 'TH' } }, url: 'https://www.youtube.com' + encodeURI(path) }));
    const e = d.endpoint || {}, id = (e.browseEndpoint || {}).browseId || '';
    if (/^UC/.test(id)) return id;
    path = (/^https:\/\/www\.youtube\.com(\/.+)/.exec((e.urlEndpoint || {}).url || '') || [])[1];
    if (path) try { path = decodeURI(path); } catch (_) {}
  }
  return '';
}
const timeLines = (t) => String(t || '').split('\n').filter((x) => /\d:[0-5]\d/.test(x)).slice(0, 200).map((x) => x.trim().slice(0, 200));
const isoSec = (t) => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(t || ''); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };
const gone = (e) => /HTTP (403|404|400)/.test(e.message);

async function plsByKey(ch) {
  const api = (path, q) => requestJson('https://www.googleapis.com/youtube/v3/' + path + '?' + new URLSearchParams({ ...q, key: YT_KEY }));
  const id = ch[0] === '@' ? (((await api('channels', { part: 'id', forHandle: ch })).items || [])[0] || {}).id : ch[0] === '/' ? await chanId(ch) : ch;
  if (!id) return { items: [] };
  const lists = []; let title = '', token = '';
  do {
    const d = await api('playlists', { part: 'snippet,contentDetails', channelId: id, maxResults: '50', ...(token ? { pageToken: token } : {}) });
    for (const x of d.items || []) { title = title || x.snippet.channelTitle; if (x.contentDetails.itemCount) lists.push({ id: x.id, title: x.snippet.title, n: x.contentDetails.itemCount }); }
    token = d.nextPageToken || '';
  } while (token && lists.length < PLS_MAX);
  return { title, lists, more: !!token };
}
async function listByKey(list, v, ch, from, max) {
  const api = (path, q) => requestJson('https://www.googleapis.com/youtube/v3/' + path + '?' + new URLSearchParams({ ...q, key: YT_KEY }));
  if (ch) {
    const id = ch[0] === '@' ? (((await api('channels', { part: 'id', forHandle: ch })).items || [])[0] || {}).id : ch[0] === '/' ? await chanId(ch) : ch;
    if (!id) return { items: [] };
    list = 'UU' + id.slice(2);
  }
  let ids = v ? [v] : [], title = '', more = false, token = from || '', total = 0;
  if (list) {
    do {
      const d = await api('playlistItems', { part: 'contentDetails', maxResults: '50', playlistId: list, ...(token ? { pageToken: token } : {}) });
      ids.push(...(d.items || []).map((x) => x.contentDetails.videoId)); token = d.nextPageToken || ''; total = (d.pageInfo || {}).totalResults || 0;
    } while (token && ids.length < max);
    more = !!token; if (!from) title = upName((((await api('playlists', { part: 'snippet', id: list })).items || [])[0] || { snippet: {} }).snippet.title);
  }
  ids = [...new Set(ids)];
  const parts = []; for (let i = 0; i < ids.length; i += 50) parts.push(ids.slice(i, i + 50));
  const got = await Promise.all(parts.map((p) => api('videos', { part: 'snippet,contentDetails,status', id: p.join(','), maxResults: '50' })));
  const by = new Map(got.flatMap((d) => d.items || []).map((x) => [x.id, x]));
  return { title, list, total, more, next: token, miss: ids.length - by.size, items: ids.filter((id) => by.has(id)).map((id) => { const x = by.get(id);      // คลิปที่ถูกลบหรือเป็นส่วนตัวจะไม่มีในนี้
    return { id, title: x.snippet.title, ch: x.snippet.channelTitle, sec: isoSec(x.contentDetails.duration), embed: x.status.embeddable !== false, times: timeLines(x.snippet.description) }; }) };
}
// ไม่มี API key → อ่านจากช่องทางของหน้าเว็บ (มีเฉพาะที่นี่ Worker ต้องมี key)
async function plsByWeb(ch) {
  const api = (q) => requestJson('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'th', gl: 'TH' } }, ...q }));
  const id = /^UC/.test(ch) ? ch : await chanId(ch[0] === '@' ? '/' + ch : ch).catch((e) => { if (gone(e)) return ''; throw e; });
  if (!id) return { items: [] };
  let d = await api({ browseId: id, params: 'EglwbGF5bGlzdHPyBgQKAkIA' }), token = ''; const lists = new Map(), title = ((d.metadata || {}).channelMetadataRenderer || {}).title || '';
  for (;;) {
    token = '';
    (function walk(n) {
      if (!n || typeof n !== 'object') return;
      const l = n.lockupViewModel;
      if (l) { if (/^(PL|OL)/.test(l.contentId)) lists.set(l.contentId, { id: l.contentId, title: (((l.metadata || {}).lockupMetadataViewModel || {}).title || {}).content || '', n: 0 }); return; }
      if (n.continuationCommand && n.continuationCommand.token) token = n.continuationCommand.token;
      for (const k in n) walk(n[k]);
    })(d.contents || d.onResponseReceivedActions);
    if (!token || lists.size >= PLS_MAX) break;
    d = await api({ continuation: token }); if (!d.onResponseReceivedActions) break;
  }
  return { title, lists: [...lists.values()], more: !!token && lists.size >= PLS_MAX };
}
async function listByWeb(list, v, ch, from, max) {
  const api = (path, q) => requestJson('https://www.youtube.com/youtubei/v1/' + path + '?prettyPrint=false', JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'th', gl: 'TH' } }, ...q }));
  if (ch) {
    const id = /^UC/.test(ch) ? ch : await chanId(ch[0] === '@' ? '/' + ch : ch).catch((e) => { if (gone(e)) return ''; throw e; });
    if (!/^UC/.test(id)) return { items: [] };
    list = 'UU' + id.slice(2);
  }
  let ids = v ? [v] : [], title = '', token = '';
  if (list) {
    let d = await api('browse', from ? { continuation: from } : { browseId: 'VL' + list });
    title = upName((d.metadata && d.metadata.playlistMetadataRenderer || {}).title);
    for (;;) {
      token = '';
      (function walk(n) {
        if (!n || typeof n !== 'object') return;
        if (n.playlistVideoRenderer) { ids.push(n.playlistVideoRenderer.videoId); return; }
        if (n.lockupViewModel) { if (RE_ONE.test(n.lockupViewModel.contentId)) ids.push(n.lockupViewModel.contentId); return; }
        if (n.continuationCommand && n.continuationCommand.token) token = n.continuationCommand.token;
        for (const k in n) walk(n[k]);
      })(d.contents || d.onResponseReceivedActions);
      if (!token || ids.length >= max) break;
      const before = new Set(ids).size; d = await api('browse', { continuation: token });
      if (!d.onResponseReceivedActions) break;
      if (new Set(ids).size === before && ids.length > before) break;
    }
  }
  ids = [...new Set(ids)].slice(0, max);
  const out = []; let at = 0, stop = false;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (at < ids.length && !stop) {
      const i = at++, d = await api('player', { videoId: ids[i] }).catch(() => api('player', { videoId: ids[i] })).catch((e) => ({ err: e.message })), x = d.videoDetails;
      if (!x) { console.error('list: no details', ids[i], d.err || (d.playabilityStatus || {}).status); stop = stop || (d.playabilityStatus || {}).status === 'LOGIN_REQUIRED'; continue; }   // YouTube ขอให้หยุดเรียกอัตโนมัติ → หยุด
      out[i] = { id: ids[i], title: x.title, ch: x.author, sec: +x.lengthSeconds || 0, embed: (d.playabilityStatus || {}).playableInEmbed !== false, times: timeLines(x.shortDescription) };
    }
  }));
  const next = ids.length >= max ? token : '';
  return { title, list, more: !!next, next, miss: ids.length - out.filter(Boolean).length, items: out.filter(Boolean) };
}
async function handleList(req, res) {
  const sp = new URL(req.url, 'http://x').searchParams, list = sp.get('list') || '', ch = sp.get('ch') || '', at = sp.get('at') || '', page = at ? RE_AT.exec(at) : null, v = list || ch ? '' : sp.get('v') || '';
  if ((ch ? !RE_CH.test(ch) : !(list ? RE_LIST : RE_ONE).test(list || v)) || (at && (!page || !list))) return sendJson(res, 400, { error: 'bad' });
  const pl = !!ch && sp.get('pl') === '1', few = !!ch && sp.get('few') === '1', key = (pl ? 'p:' : 'l:') + (ch ? ch.toLowerCase() : list || v) + (few ? ':few' : '') + (page ? ':' + at : ''), now = Date.now(), hit = cache.get(key);
  if (hit && now - hit.at < CACHE_MS) return sendJson(res, 200, hit.items);
  hits = hits.filter((t) => now - t < 60000);
  if (hits.length >= RATE_MAX) return sendJson(res, 429, { error: 'busy' });
  hits.push(now);
  try {
    const d = pl ? await (YT_KEY ? plsByKey : plsByWeb)(ch) : await (YT_KEY ? listByKey : listByWeb)(list, v, ch, page ? page[1] : '', few ? FEW_MAX : LIST_MAX);
    if (d.next) d.next += '.' + (page ? page[2] : now);
    if (d.items && !d.items.length && !page) return sendJson(res, 404, { error: 'none' });
    cache.set(key, { at: now, items: d }); if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    sendJson(res, 200, d);
  } catch (e) {
    console.error('list failed:', e.message);
    sendJson(res, gone(e) ? 404 : 502, { error: gone(e) ? 'none' : 'upstream' });
  }
}

// ═══════════════════════════════════════════════════════════
// ขอเพลงผ่านมือถือ — เก็บในหน่วยความจำ ไม่เขียนลงดิสก์
//   จอหลัก  POST /api/room     { room, key, open, now, queue, handled } → คำขอที่รออยู่ (เรียกทุก 3 วินาที)
//   มือถือ   GET  /api/request  ?room=&me=   → สถานะห้อง + เพลงที่ตัวเองขอ
//   มือถือ   POST /api/request  { room, me, singer, id, title, ch }
//   จอหลัก  POST /api/wait     { room, key, rq } → ตอบเมื่อมีคำสั่งรีโมตหรือคำขอใหม่ (ไม่เกิน 20 วินาที)
//   รีโมต   POST /api/remote   { room, rk, c, v } → สถานะเครื่องเล่น (rk อยู่ใน QR รีโมตเท่านั้น)
// จอหลักสร้าง room/key เอง (QR มีแค่ room) · เซิร์ฟเวอร์รีสตาร์ตแล้วห้องกลับมาเองเมื่อจอหลักเรียกครั้งถัดไป
// ═══════════════════════════════════════════════════════════
const ROOM_IDLE  = 150 * 1000;          // จอหลักเงียบเกินนี้ = ปิดรับ (เผื่อแท็บถูกเบราว์เซอร์หน่วงเวลา)
const ROOM_TTL   = 6 * 3600 * 1000;
const ROOMS_MAX  = 200, WAIT_MAX = 50, MINE_MAX = 3, KEEP_MAX = 300;
const rooms      = new Map();           // room → { key, seen, open, now, queue, reqs }
const RE_ROOM = /^[a-z0-9]{10}$/, RE_HEX = /^[a-f0-9]{32}$/;
const RE_VID = /^[A-Za-z0-9_-]{11}(~\d{1,5}-\d{1,5})?$/;      // ~เริ่ม-จบ = เพลงที่เป็นช่วงหนึ่งของคลิป (ดู seg.js)
const text = (v, n) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, n);
// เพลงแนะนำ + รีโมต (ใช้ร่วมกันทุกเส้นทางของห้อง)
const CMDS = new Set(['toggle', 'play', 'pause', 'next', 'vol', 'mute', 'again', 'del', 'move']), CMD_TTL = 15000, SONGS_MAX = 200, NAMES_MAX = 40;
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
  m.rs = { playing: s.playing === true, gap: s.gap === true, vol: Math.min(100, Math.max(0, Math.round(Number(s.vol)) || 0)), title: text(s.title, 200), cur: text(s.cur, 40), done: Number(s.done) || 0 };
  m.names = (Array.isArray(d.names) ? d.names : []).slice(0, NAMES_MAX).map((x) => text(x, 40)).filter(Boolean);      // ชื่อคนร้องให้มือถือกดเลือก
  newState(m);
  const cmds = m.rk ? (m.cmds || []).filter((x) => now - x.at < CMD_TTL).map(({ at, ...x }) => x) : [];
  m.cmds = [];
  return { songsV: m.songsV || '', cmds, rq: m.rq || 0 };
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
const isOpen = (m) => !!m && m.open && Date.now() - m.seen < ROOM_IDLE;

function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    const parts = []; let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 200000) { reject(new Error('too large')); req.destroy(); return; }
      parts.push(c);
    });
    req.on('error', reject);
    req.on('end', () => {
      try {
        const d = JSON.parse(Buffer.concat(parts).toString('utf8'));
        if (!d || typeof d !== 'object') throw new Error('bad json');
        resolve(d);
      } catch (e) { reject(e); }
    });
  });
}

// ที่อยู่ที่มือถือใน WiFi เดียวกันเปิดได้ (null = เปิดเฉพาะในเครื่องนี้)
let lan = { at: 0, url: null };
function lanUrl() {
  if (/^(127\.|localhost$|::1$)/.test(HOST)) return Promise.resolve(null);
  if (HOST !== '0.0.0.0' && HOST !== '::') return Promise.resolve('http://' + HOST + ':' + PORT + '/');
  if (Date.now() - lan.at < 60000) return Promise.resolve(lan.url);
  return new Promise((resolve) => {
    const s = dgram.createSocket('udp4');    // ดูว่าเครื่องออกเน็ตด้วย IP ไหน — UDP connect ไม่ส่งข้อมูลจริง
    const done = (ip) => { try { s.close(); } catch (_) {} lan = { at: Date.now(), url: ip ? 'http://' + ip + ':' + PORT + '/' : null }; resolve(lan.url); };
    s.on('error', () => done(null));
    s.connect(53, '8.8.8.8', () => done(s.address().address));
  });
}

async function handleRoom(req, res) {
  let d; try { d = await readJson(req); } catch (_) { return sendJson(res, 400, { error: 'bad' }); }
  if (!RE_ROOM.test(d.room) || !RE_HEX.test(d.key)) return sendJson(res, 400, { error: 'bad' });
  const now = Date.now();
  let m = rooms.get(d.room);
  if (m && m.key !== d.key) return sendJson(res, 403, { error: 'key' });
  if (!m) {
    for (const [k, v] of rooms) if (now - v.seen > ROOM_TTL) rooms.delete(k);
    if (rooms.size >= ROOMS_MAX) {
      const dead = [...rooms].find(([, v]) => !isOpen(v));
      if (!dead) return sendJson(res, 503, { error: 'full' });
      rooms.delete(dead[0]);
    }
    rooms.set(d.room, m = { key: d.key, reqs: [] });
  }
  const entry = (e) => e && typeof e === 'object' ? { singer: text(e.singer, 40), title: text(e.title, 200), req: text(e.req, 32), id: text(e.id, 40) } : null;
  m.seen = now; m.open = d.open === true;
  m.now = entry(d.now);
  m.queue = (Array.isArray(d.queue) ? d.queue : []).slice(0, 100).map(entry).filter(Boolean);
  for (const h of (Array.isArray(d.handled) ? d.handled : []).slice(0, 200)) {
    const q = h && m.reqs.find((x) => x.id === h.id);
    if (q) q.st = h.ok ? 'ok' : 'no';
  }
  sendJson(res, 200, { lan: await lanUrl(), ...hostExtras(m, d, now),
    requests: m.reqs.filter((x) => x.st === 'wait').map((x) => ({ id: x.id, singer: x.singer, vid: x.vid, title: x.title, ch: x.ch })) });
}

async function handleRequest(req, res) {
  if (req.method === 'GET') {
    const p = new URL(req.url, 'http://x').searchParams, m = rooms.get(p.get('room')), me = p.get('me');
    if (!isOpen(m)) return sendJson(res, 200, { open: false });
    const songsV = m.songsV || '';
    return sendJson(res, 200, { open: true, now: m.now, queue: m.queue, songsV, names: m.names || [], ...((p.get('v') || '') !== songsV ? { songs: m.songs || [] } : {}),
      mine: m.reqs.filter((x) => x.me === me).slice(-20).map((x) => ({ id: x.id, vid: x.vid, title: x.title, st: x.st })) });
  }
  let d; try { d = await readJson(req); } catch (_) { return sendJson(res, 400, { error: 'bad' }); }
  const singer = text(d.singer, 40);
  if (!RE_HEX.test(d.me) || !RE_VID.test(d.id) || !singer) return sendJson(res, 400, { error: 'bad' });
  const check = () => {
    const m = rooms.get(d.room);
    if (!isOpen(m)) return 'closed';
    const wait = m.reqs.filter((x) => x.st === 'wait'), mine = wait.filter((x) => x.me === d.me);
    return mine.some((x) => x.vid === d.id) ? 'dup' : mine.length >= MINE_MAX ? 'many' : wait.length >= WAIT_MAX ? 'full' : '';
  };
  let err = check();
  if (err) return sendJson(res, 409, { error: err });
  // ใช้ชื่อคลิปจริงจาก YouTube ไม่เชื่อชื่อที่ส่งมา · YouTube ไม่ตอบ → ใช้ชื่อที่ส่งมาแทน
  let title = text(d.title, 200), ch = text(d.ch, 100);
  try {
    const v = await requestJson('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + d.id.slice(0, 11)));
    if (d.id.length === 11) title = text(v.title, 200) || title;      // ช่วงเพลง → ชื่อคลิปคือชื่ออัลบั้ม ใช้ชื่อเพลงที่ส่งมา
    ch = text(v.author_name, 100) || ch;
  } catch (e) {
    if (/HTTP (400|401|403|404)$/.test(e.message)) return sendJson(res, 409, { error: 'novideo' });
  }
  err = check();                             // สถานะอาจเปลี่ยนระหว่างรอ YouTube
  if (err) return sendJson(res, 409, { error: err });
  const m = rooms.get(d.room);
  m.reqs.push({ id: crypto.randomBytes(8).toString('hex'), me: d.me, singer, vid: d.id, title: title || 'YouTube Video', ch, st: 'wait' });
  if (m.reqs.length > KEEP_MAX) m.reqs.splice(m.reqs.findIndex((x) => x.st !== 'wait'), 1);
  m.rq = (m.rq || 0) + 1; wake(m.hostW);
  sendJson(res, 200, { ok: true });
}

async function handleRemote(req, res) {
  let d; try { d = await readJson(req); } catch (_) { return sendJson(res, 400, { error: 'bad' }); }
  if (!RE_ROOM.test(d.room) || !RE_HEX.test(d.rk)) return sendJson(res, 400, { error: 'bad' });
  if (sameState(rooms.get(d.room), d)) await hold(rooms.get(d.room), 'remW');
  sendJson(res, 200, remote(rooms.get(d.room), d));
}
async function handleWait(req, res) {
  let d; try { d = await readJson(req); } catch (_) { return sendJson(res, 400, { error: 'bad' }); }
  if (!RE_ROOM.test(d.room) || !RE_HEX.test(d.key)) return sendJson(res, 400, { error: 'bad' });
  const m = rooms.get(d.room);
  if (m && m.key !== d.key) return sendJson(res, 403, { error: 'key' });
  if (!hasNews(m, d)) await hold(m, 'hostW');
  sendJson(res, 200, { wake: hasNews(rooms.get(d.room), d) });
}

const server = http.createServer((req, res) => {
  let urlPath;
  try { urlPath = decodeURIComponent(req.url.split('?')[0]); }
  catch (_) { res.writeHead(400); return res.end('Bad request'); }

  // health check (parity กับแอปอื่น)
  if (urlPath === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ status: 'ok', app: 'play', ts: Date.now() }));
  }

  if (urlPath === '/api/search') return handleSearch(req, res);
  if (urlPath === '/api/list') return handleList(req, res);
  if (urlPath === '/api/room' && req.method === 'POST') return handleRoom(req, res);
  if (urlPath === '/api/request' && (req.method === 'POST' || req.method === 'GET')) return handleRequest(req, res);

  if (urlPath === '/api/wait' && req.method === 'POST') return handleWait(req, res);
  if (urlPath === '/api/remote' && req.method === 'POST') return handleRemote(req, res);

  if (urlPath === '/' || urlPath === '') urlPath = '/index.html';

  // กัน path traversal
  const rel = path.normalize(urlPath).replace(/^([/\\]|\.\.([/\\]|$))+/g, '');
  if (isBlocked(rel) || /^(worker|\.git|\.gitignore)([/\\]|$)/i.test(rel)) { res.writeHead(404); return res.end('Not found'); }

  const filePath = path.join(ROOT, rel);
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
    res.writeHead(403); return res.end('Forbidden');
  }

  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' || rel === 'config.js' ? 'no-cache' : 'public, max-age=604800',
    });
    res.end(data);
  });
});

server.listen(PORT, HOST, () => {
  console.log('YouPlay static server → http://' + HOST + ':' + PORT + '  (root: ' + ROOT + ')');
});
