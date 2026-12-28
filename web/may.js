// Vỏ để chạy server.js ngay trong trình duyệt, cho trang web không cần laptop.
// Ổ đĩa được thay bằng bộ nhớ của trình duyệt, mạng nội bộ được thay bằng lời gọi ngay trong trang.
// Tệp này do tao-trang-web.js tạo ra, đừng sửa tay.
(() => {
  const BOX = 'trinh-phat-nhac', none = () => {};
  let serve, saveNow = none, draft = '', dead = false, group = null, far = null; // far: máy khác trong nhóm mà trang này đang điều khiển
  const makeGroup = (module => {
// Nhóm máy: các máy đã ghép thấy nhau, điều khiển nhau và dùng chung thư viện, khác mạng vẫn được.
// Chạy y như nhau trong server.js trên laptop và trong trang web. Tin nhắn đi qua Firebase Realtime Database của chủ máy,
// luật ở đó chỉ cho máy đã ghép đọc và ghi. Khóa dưới đây là khóa công khai của trang web, không phải mật khẩu.
const KEY = 'AIzaSyBOu6oeLM_fMdlRvMOjSC4MCpMdLHHRlG4';
const DB = (typeof process === 'object' && process.env.NHOM_DB) || 'https://trinh-phat-nhac-default-rtdb.asia-southeast1.firebasedatabase.app/';
const SIGNUP = (typeof process === 'object' && process.env.NHOM_VAO) || 'https://identitytoolkit.googleapis.com/v1/accounts:signUp';
const RENEW = (typeof process === 'object' && process.env.NHOM_LAI) || 'https://securetoken.googleapis.com/v1/token';
const BEAT = 25000, GONE = 70000; // mỗi 25 giây báo một lần, im quá 70 giây coi như đã tắt
const TIME = { '.sv': 'timestamp' };

const rand = n => Array.from({ length: n }, () => Math.floor(Math.random() * 36).toString(36)).join('');
// Dấu ngắn của thư viện, để biết máy kia có gì mới mà chưa cần tải về
const digest = text => { let h = 5381; for (let i = 0; i < text.length; i++) h = (Math.imul(h, 33) ^ text.charCodeAt(i)) >>> 0; return h.toString(36) + '-' + text.length; };
const put = (tree, at, v) => {
  const keys = at.split('/').filter(Boolean), last = keys.pop();
  if (!last) return v || {};
  let o = tree;
  for (const k of keys) o = o[k] ??= {};
  if (v === null) delete o[last]; else o[last] = v;
  return tree;
};

// Chạy một yêu cầu ngay trong chương trình, như thể nó đến từ chính máy này
function inside(handler, url, { headers = {}, body } = {}, reply, push = () => {}) {
  const on = {}, head = {}; let status = 200;
  const req = { method: body === undefined ? 'GET' : 'POST', url, headers: { host: 'localhost', ...(body !== undefined && { 'content-type': 'application/json' }), ...headers }, socket: { remoteAddress: '127.0.0.1' }, on(name, fn) { on[name] = fn; return req; }, destroy() {} };
  const res = {
    writableLength: 0, headersSent: false, destroy() {}, write: push,
    on(name, fn) { if (name === 'finish') setTimeout(fn, 500); }, // lệnh tắt: để câu trả lời kịp đi rồi mới tắt
    setHeader(k, v) { head[k] = v; }, writeHead(code, more) { status = code; Object.assign(head, more); res.headersSent = true; return res; },
    end(text = '') { reply?.(status, text, head); return res; },
  };
  handler(req, res); on.data?.(body ?? ''); on.end?.();
  return () => on.close?.();
}

// Đọc một luồng tin cho tới khi nó đứt. Trình duyệt dùng EventSource, vì Safari giữ lại các mẩu tin nhỏ nếu đọc bằng fetch; Node chưa có nên tự đọc
async function read(url, signal, news) {
  if (typeof EventSource === 'function') return new Promise(done => {
    const es = new EventSource(url), end = () => { es.close(); done(); };
    for (const name of ['put', 'patch', 'keep-alive', 'cancel', 'auth_revoked']) es.addEventListener(name, e => news(name, e.data));
    es.onerror = end; signal.addEventListener('abort', end);
  });
  const r = await fetch(url, { headers: { Accept: 'text/event-stream' }, signal });
  if (!r.ok) return;
  const decode = new TextDecoder(); let rest = '';
  for await (const chunk of r.body) {
    const parts = (rest + decode.decode(chunk, { stream: true })).split('\n\n'); rest = parts.pop();
    for (const part of parts) { const [, name, data] = /^event: (\S+)\ndata: ([^]*)$/.exec(part) || []; if (name) news(name, data); }
  }
}

module.exports = ({ saved, save, changed, serve, now: playingNow, bag, take, called }) => {
  let me = saved() || {}; // { uid, refresh, group, name, kind }
  let token = '', until = 0, skew = 0, code = null, problem = '', tree = {}, shown = '', lines = [], timers = [], over = false;
  const base = () => `nhom/${me.group}`, keep = more => { me = { ...me, ...more }; if (!over) save(me); };
  const clock = () => Date.now() + skew;
  const online = p => !!p && clock() - (p.luc || 0) < GONE;

  // ---- Nói chuyện với Firebase ----
  let signing = null;
  const auth = () => (Date.now() < until ? token : signing ??= sign().finally(() => { signing = null; }));
  async function sign() {
    const r = me.refresh ? await fetch(`${RENEW}?key=${KEY}`, { method: 'POST', signal: AbortSignal.timeout(10000), body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: me.refresh }) })
      : await fetch(`${SIGNUP}?key=${KEY}`, { method: 'POST', signal: AbortSignal.timeout(10000), headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' });
    const j = await r.json();
    if (!r.ok) {
      if (me.refresh && r.status === 400) { stop(); keep({ uid: null, refresh: null, group: null }); show(); } // tài khoản ẩn danh đã bị xóa: phải nối lại
      throw new Error(j.error?.message || 'Firebase ' + r.status);
    }
    keep({ uid: j.localId || j.user_id, refresh: j.refreshToken || j.refresh_token });
    token = j.idToken || j.id_token; until = Date.now() + ((j.expiresIn || j.expires_in) - 300) * 1000;
    return token;
  }
  async function db(method, at, value, { keepalive, echo } = {}) {
    // Gửi kiểu POST đơn giản kèm tên lệnh trong địa chỉ thì trình duyệt không phải hỏi trước, nhanh gấp đôi
    const write = method !== 'GET', url = `${DB}${at}.json?auth=${await auth()}${write ? `${echo ? '' : '&print=silent'}&x-http-method-override=${method}` : ''}`;
    const go = async ms => {
      const r = await fetch(url, { signal: AbortSignal.timeout(ms), ...(write && { method: 'POST', body: JSON.stringify(value ?? null), keepalive }) });
      if (!r.ok) throw Object.assign(new Error('Firebase ' + r.status), { denied: r.status === 401 || r.status === 403 });
      return r.status === 204 ? null : r.json();
    };
    // Rớt gói mở đầu thì Windows đợi tới 9 giây mới gửi lại, nên quá 3 giây là hỏi lại trên đường khác. Mọi lệnh ở đây ghi hai lần cũng như một
    return go(3000).catch(e => { if ('denied' in e) throw e; return go(10000); });
  }
  const quiet = (...a) => db(...a).catch(() => {});
  function listen(at, got, refused) { // luồng tin thời gian thực, tự nối lại khi rớt mạng
    let on = true, open = false, hurry = false, halt = null, heard = 0, skip = () => {};
    const guard = setInterval(() => { if (halt && Date.now() - heard > (open ? 45000 : 10000)) halt.abort(); }, 5000); // Firebase gửi nhịp 30 giây một lần
    const news = (name, data) => {
      heard = Date.now(); open = true;
      if (!on) return;
      if (name === 'put') { const m = JSON.parse(data); got(m.path, m.data); }
      else if (name === 'patch') { const m = JSON.parse(data); for (const k in m.data) got(m.path.replace(/\/?$/, '/') + k, m.data[k]); }
      else if (name === 'auth_revoked' || name === 'cancel') { until = 0; halt.abort(); }
    };
    (async () => {
      for (let pause = 1000; on; pause = open ? 1000 : Math.min(pause * 2, 5000)) {
        halt = new AbortController(); heard = Date.now(); open = false;
        try { await read(`${DB}${at}.json?auth=${await auth()}`, halt.signal, news); } catch { /* rớt mạng, hết hạn hoặc tự ngắt: nối lại bên dưới */ }
        if (on && !open) refused?.(); // chưa nhận được gì đã đóng: có thể vì không còn quyền
        if (on && !hurry) await new Promise(done => { skip = done; setTimeout(done, pause); });
        hurry = false;
      }
    })();
    return { stop() { on = false; clearInterval(guard); halt?.abort(); skip(); }, kick() { hurry = true; halt?.abort(); skip(); } };
  }

  // ---- Vào nhóm bằng mã 6 số ----
  async function join({ name, kind }) {
    if (me.group || code) return;
    keep({ name, kind }); problem = '';
    try {
      await auth();
      let group = await db('GET', 'thanh-vien/' + me.uid);
      if (!group) try { // chưa ai có nhóm thì máy này mở nhóm; có rồi thì luật không cho ghi
        await db('PUT', 'chu', me.uid); await db('PUT', 'thanh-vien/' + me.uid, me.uid); group = me.uid;
      } catch (e) { if (!e.denied) throw e; }
      if (group) enter(group); else await offer();
    } catch { problem = 'Chưa kết nối được. Kiểm tra mạng rồi thử lại.'; show(); }
  }
  async function offer() { // hiện mã, chờ một máy đã ghép gõ mã này
    for (let left = 5; ; left--) {
      code = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
      try { await db('PUT', 'ma/' + code, { uid: me.uid, ten: me.name, luc: TIME }); break; } catch (e) { if (!e.denied || !left) { code = null; throw e; } } // mã đang có máy khác dùng
    }
    show();
    if (!lines.length) lines = [listen('thanh-vien/' + me.uid, (at, v) => { if (v) enter(v); })];
    timers.push(setTimeout(() => { if (code) { quiet('DELETE', 'ma/' + code); offer().catch(() => cancel()); } }, 540000)); // mã sống 10 phút
  }
  function cancel() { if (code) quiet('DELETE', 'ma/' + code); stop(); show(); }
  async function pair(text) {
    const c = String(text).replace(/\D/g, '');
    if (c.length !== 6) return { bad: true };
    const who = await db('GET', 'ma/' + c);
    if (!who || clock() - who.luc > 600000) return { wrong: true };
    await db('PUT', 'thanh-vien/' + who.uid, me.group).catch(e => { if (!e.denied) throw e; }); // đã ở trong nhóm thì thôi
    quiet('DELETE', 'ma/' + c);
    return { ok: true, name: who.ten };
  }
  function enter(group) { stop(); keep({ group }); start(); show(); }
  function out(text) { stop(); keep({ group: null }); problem = text; show(); } // bị gỡ khỏi nhóm, hoặc tự rời
  async function remove(uid) {
    if (!me.group || !/^\w+$/.test(uid)) return;
    const mine = uid === me.uid, card = () => db('DELETE', 'thanh-vien/' + uid);
    if (!mine) await card(); // gỡ thẻ trước để máy đó không kịp ghi lại gì; tự rời thì xóa đồ của mình trước
    await Promise.all(['may', 'kho', 'hop'].map(part => quiet('DELETE', `${base()}/${part}/${uid}`)));
    if (mine) { await card().catch(() => {}); out(''); }
  }

  // ---- Đã ở trong nhóm ----
  function stop() {
    for (const l of lines) l.stop();
    for (const t of timers) clearTimeout(t);
    for (const g of guests.values()) g.close();
    lines = []; timers = []; tree = {}; code = null; guests.clear(); merged.clear(); sent = '';
  }
  async function start() {
    const lost = async () => { if (me.group && await db('GET', 'thanh-vien/' + me.uid).then(g => g !== me.group, () => false)) out('Máy này đã được gỡ khỏi nhóm.'); };
    const mine = me.uid; let first = true;
    await quiet('DELETE', `${base()}/hop/${mine}`); // lệnh cũ từ lúc máy này tắt thì bỏ
    if (lines.length || !me.group) return;
    lines = [listen(`${base()}/may`, (at, v) => {
      tree = put(tree, at, v);
      look();
      pull().then(() => { if (first) { first = false; push(); } });
    }, lost), listen(`${base()}/hop/${mine}`, (at, v) => {
      if (at === '/') { for (const box in v || {}) for (const id in v[box]) mail(box, id, v[box][id]); return; }
      const [, box, id, more] = at.split('/'); if (id && !more) mail(box, id, v);
    }, lost)];
    timers.push(setInterval(look, 10000)); // máy im lâu quá thì chuyển thành đã tắt
    beat();
  }
  let beating = null, soon = null, said = '';
  function beat() {
    clearTimeout(beating); clearTimeout(soon); soon = null;
    if (!me.group) return Promise.resolve();
    beating = setTimeout(beat, BEAT);
    const p = playingNow(); said = JSON.stringify(p);
    return quiet('PUT', `${base()}/may/${me.uid}`, { ten: me.name, loai: me.kind, luc: TIME, bai: p.song.slice(0, 200), phat: p.playing, xem: watching?.key || null, kho: sent || null }, { echo: true })
      .then(r => { if (r?.luc) skew = r.luc - Date.now(); }); // đồng hồ máy này lệch bao nhiêu so với Firebase
  }
  const touch = () => { if (me.group && !soon && JSON.stringify(playingNow()) !== said) soon = setTimeout(beat, 300); }; // đổi bài thì báo ngay
  function look() { seat(); show(); }
  function show() { const now = JSON.stringify(state()); if (now !== shown) { shown = now; changed(); } }
  const state = () => ({
    on: !!me.group, me: me.uid, name: me.name, code, problem,
    list: Object.entries(tree).filter(([, p]) => p.ten).map(([uid, p]) => ({ uid, name: p.ten, kind: p.loai, online: uid === me.uid || online(p), song: p.bai || '', playing: !!p.phat && online(p), away: !!p.xem })).sort((a, b) => (b.uid === me.uid) - (a.uid === me.uid) || b.online - a.online || a.name.localeCompare(b.name)),
  });

  // ---- Cho máy khác điều khiển máy này ----
  const guests = new Map(), did = new Set(); // guests: uid -> { key, close }; did: mã các lệnh vừa làm
  function seat() {
    for (const uid of new Set([...guests.keys(), ...Object.keys(tree)])) {
      const p = tree[uid], key = uid !== me.uid && online(p) && p.xem?.startsWith(me.uid + ' ') ? p.xem : '', g = guests.get(uid);
      if ((g?.key || '') === key) continue;
      g?.close(); guests.delete(uid);
      if (key) { const seatOf = { key, close() {} }; guests.set(uid, seatOf); seatOf.close = follow(uid, key); }
    }
  }
  function follow(uid, key) {
    const late = {}, busy = {}; let last = 0, was = '';
    const send = async (name, d) => { // mạng chậm thì chỉ gửi tin mới nhất của mỗi loại
      late[name] = d; if (busy[name]) return;
      busy[name] = true;
      while (name in late && guests.get(uid)?.key === key) {
        const v = late[name]; delete late[name];
        try { await db('PUT', `${base()}/hop/${uid}/sk/${name}`, { key, d: v, n: rand(4) }); } catch { late[name] ??= v; await new Promise(done => setTimeout(done, 5000)); }
      }
      busy[name] = false;
    };
    return serve('/events?id=' + key.split(' ')[1], {}, null, text => {
      const [, name, d] = /^event: (\S+)\ndata: ([^]*)\n\n$/.exec(text) || [];
      if (name === 'pos') { // máy ở xa tự đếm giây, 3 giây chỉnh lại một lần là đủ, và đủ dày để Node không đóng đường truyền rồi mở lại
        const { position, duration, ...flags } = JSON.parse(d), mark = JSON.stringify(flags);
        if (mark === was && Date.now() - last < 2900) return;
        was = mark; last = Date.now();
      }
      if (['state', 'lib', 'pos'].includes(name)) send(name, d);
    });
  }
  function mail(box, id, v) {
    if (!v) return;
    if (box === 'sk') { if (watching && v.key === watching.key) watching.push(id, v.d); return; }
    quiet('DELETE', `${base()}/hop/${me.uid}/${box}/${id}`);
    if (box === 'dap') { waiting.get(id)?.(v); return; }
    if (box !== 'goi' || did.has(id) || clock() - v.luc > 15000 || !/^\/(api$|tim\?)/.test(v.url)) return; // lệnh để lâu mới tới thì bỏ, kẻo nhạc tự bật
    did.add(id); setTimeout(() => did.delete(id), 60000); // lệnh được gửi lại vì mất câu trả lời thì chỉ làm một lần
    called?.(v);
    serve(v.url, { body: v.than }, (status, text) => quiet('PUT', `${base()}/hop/${v.tu}/dap/${id}`, { ma: status, than: text }));
  }

  // ---- Điều khiển máy khác ----
  const waiting = new Map(); let watching = null;
  function call(uid, url, { body } = {}) {
    const id = rand(10);
    if (!me.group) return Promise.reject(new Error('Máy này chưa vào nhóm'));
    return new Promise((ok, no) => {
      const end = fn => v => { clearTimeout(timer); waiting.delete(id); fn(v); }, timer = setTimeout(end(no), 8000, new Error('Máy kia không trả lời'));
      waiting.set(id, end(ok));
      db('PUT', `${base()}/hop/${uid}/goi/${id}`, { tu: me.uid, url, than: body ?? null, luc: TIME }).catch(end(no));
    });
  }
  function watch(uid, id, push) {
    const w = watching = { key: `${uid} ${id} ${rand(4)}`, push }; beat();
    return () => { if (watching === w) { watching = null; beat(); } };
  }

  // ---- Dùng chung thư viện: mỗi máy để một bản của mình, máy khác thấy mới thì gộp vào ----
  let sent = '', later = null;
  const merged = new Map();
  async function push() {
    clearTimeout(later);
    if (!me.group) return;
    const text = JSON.stringify(bag()), mark = digest(text);
    if (mark === sent) return;
    try { await db('PUT', `${base()}/kho/${me.uid}`, text); sent = mark; beat(); } catch { later = setTimeout(push, 30000); }
  }
  async function pull() {
    for (const [uid, p] of Object.entries(tree)) {
      if (uid === me.uid || !p.kho || merged.get(uid) === p.kho) continue;
      merged.set(uid, p.kho);
      try { const text = await db('GET', `${base()}/kho/${uid}`); if (text) take(JSON.parse(text)); } catch { merged.delete(uid); }
    }
  }
  const libChanged = () => { if (me.group) { clearTimeout(later); later = setTimeout(push, 3000); } };

  if (me.group) setTimeout(start, 0);
  return {
    state, join, cancel, pair, remove, call, watch, touch, libChanged, online: uid => online(tree[uid]),
    rename(name) { keep({ name }); beat(); show(); },
    hide: () => (me.group ? quiet('PUT', `${base()}/may/${me.uid}/luc`, 0, { keepalive: true }) : Promise.resolve()),
    halt() { stop(); clearTimeout(beating); clearTimeout(soon); clearTimeout(later); over = true; me = {}; }, // thẻ khác vừa giành quyền, thẻ này thôi hẳn
    wake(long) { if (me.group) { beat(); if (long) for (const l of lines) l.kick(); } }, // long: trang ngủ lâu thì đường truyền cũ coi như đã đứt
  };
};
module.exports.inside = inside;

    return module.exports;
  })({});

  // Kho file nhạc của máy này: IndexedDB giữ file, files giữ địa chỉ phát để lúc hết bài đổi bài được ngay, không phải chờ
  const files = new Map(), TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg' };
  const store = work => new Promise((ok, no) => {
    const r = indexedDB.open(BOX, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('file');
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const t = r.result.transaction('file', 'readwrite'), out = work(t.objectStore('file'));
      t.oncomplete = () => { r.result.close(); ok(out.result); }; t.onabort = () => { r.result.close(); no(t.error); };
    };
  });
  const keep = (name, v) => { URL.revokeObjectURL(files.get(name)); files.set(name, URL.createObjectURL(v.data ? new Blob([v.data], v) : v)); };
  const save = (name, f, type) => store(s => s.put(f.slice(0, f.size, type), name)).catch(async e => { // Safari ẩn danh, đôi khi cả Safari thường, không chịu cất Blob: cất nguyên dữ liệu
    if (e?.name === 'QuotaExceededError') throw e;
    const data = await f.arrayBuffer(); await store(s => s.put({ type, data }, name));
  });
  const loadFiles = () => store(s => { const all = s.openCursor(); all.onsuccess = () => { const c = all.result; if (c) { keep(c.key, c.value); c.continue(); } }; return all; });

  const hex = bytes => Object.assign(bytes, { toString: () => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('') });
  const modules = {
    http: { createServer(handler) { serve = handler; let up; return { on(name, fn) { if (name === 'listening') up = fn; }, listen: () => up() }; } },
    fs: { // như một ổ đĩa có đúng một file dữ liệu và thư mục nhạc
      mkdirSync: none, rmSync: none, existsSync: () => false, readdirSync: () => [...files.keys()], statSync() { throw new Error('không có file'); },
      readFileSync() { const text = localStorage.getItem(BOX); if (text === null) throw new Error('chưa có dữ liệu'); return text; },
      writeFileSync(file, text) { draft = text; },
      renameSync(from) {
        if (dead) return; // thẻ khác đang giữ thư viện
        if (from.endsWith('.tmp')) localStorage.setItem(BOX, draft); else localStorage.setItem(BOX + '-hong', localStorage.getItem(BOX));
      },
    },
    os: { networkInterfaces: () => ({}), hostname: () => 'trang-web' },
    net: { isIP: () => 0 },
    path: { sep: '/', join: (...parts) => parts.filter(Boolean).join('/'), extname: f => /\.[^./]*$/.exec(f)?.[0] || '', basename: (f, ext = '') => f.split('/').pop().slice(0, -ext.length || undefined) },
    crypto: { randomInt: n => Math.floor(Math.random() * n), randomBytes: n => hex(crypto.getRandomValues(new Uint8Array(n))) },
    readline: {}, child_process: {},
    './nhom.js': Object.assign(options => (group = makeGroup({ ...options, called(v) { if (far && v.than && JSON.parse(v.than).action !== 'hello') window.trangWeb.home(); } })), makeGroup), // máy khác gọi tới thì quay về làm loa của chính mình
  };
  const proc = { platform: 'web', env: { KHONG_APPLE_HOME: '1' }, on(name, fn) { if (name === 'luu') saveNow = fn; }, exit: none };

  const start = () => (function (require, process, __dirname, console) {
// Trình phát nhạc nội bộ. Chạy: node server.js (Node 18.17 trở lên, không cần npm install)
const http = require('http');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');
const { spawn, fork, execFileSync } = require('child_process');
const makeGroup = require('./nhom.js');

const PORT = Number(process.env.PORT) || 3000;
const DATA = process.env.DU_LIEU || __dirname; // nơi lưu dữ liệu, đổi được khi chạy thử
const YT_API = process.env.YT_API || 'https://www.googleapis.com/youtube/v3/';
const WEB = path.join(__dirname, 'web');
const MUSIC = path.join(DATA, 'nhac');
const SAVE = path.join(DATA, 'danh-sach.json');
const STEP = 5; // mỗi lần bấm nút âm lượng
const MIME = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.flac': 'audio/flac', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.aac': 'audio/aac' };
const WEB_MIME = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webmanifest': 'application/manifest+json' };
const CODE = ['server.js', 'nhom.js', 'homekit.js', 'am-thanh.ps1', 'index.html', 'dong-ho.html', 'web/app.js', 'web/style.css'].map(f => path.join(__dirname, f));
const stamp = () => String(Math.max(...CODE.map(f => { try { return Math.floor(fs.statSync(f).mtimeMs); } catch { return 0; } })));
const edition = stamp(); // bản đang chạy
let version = edition;   // bản mà các trang mở từ trước đang hiện

fs.mkdirSync(MUSIC, { recursive: true });

// ---- Dữ liệu được lưu lại ----
const rand = (chars, n) => Array.from({ length: n }, () => chars[crypto.randomInt(chars.length)]).join('');
const newHome = () => ({
  id: Array.from(crypto.randomBytes(6), (b, i) => (i ? b : (b & 0xfe) | 2).toString(16).padStart(2, '0').toUpperCase()).join(':'),
  code: `${rand('0123456789', 3)}-${rand('0123456789', 2)}-${rand('0123456789', 3)}`,
  setup: rand('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 4),
});
const db = {
  songs: {}, queue: [], playlists: [], days: {}, current: null, position: 0, nextId: 1,
  volume: 70, limit: 100, loop: 'all', rate: 1, fade: false, awake: false,
  alarm: { on: false, time: '06:30', days: [1, 2, 3, 4, 5], list: 'liked', volume: 40 }, pin: null, other: '', nhom: null, gone: {}, // gone: thứ đã xóa và lúc xóa, để máy khác trong nhóm xóa theo
  key: crypto.randomBytes(5).toString('hex'), ytKey: '', home: newHome(),
};
const newSong = (title, artist = '', duration = 0) => ({ title, artist, duration, liked: 0, plays: 0, seconds: 0, last: 0, added: Date.now() });

// Bỏ phần quảng bá trong tên video: "(Official MV)", "| Official Music Video", "[NCS Release]"...
const NOISE = /official|music video|lyrics?|visuali[sz]er|\bm\/?v\b|\baudio\b|ncs release|copyright free|\b(4k|hd)\b/i;
function cleanTitle(t) {
  const out = t.replace(/\s*[[(【][^\])】]*[\])】]/g, m => (NOISE.test(m) ? '' : m))
    .split(/\s*[|｜]\s*/).filter((part, i) => !i || !NOISE.test(part)).join(' | ').trim();
  return out || t;
}

function load() {
  let text;
  try { text = fs.readFileSync(SAVE, 'utf8'); } catch { return; }
  try {
    const old = JSON.parse(text);
    if (old.songs) {
      Object.assign(db, old);
      for (const s of Object.values(db.songs)) s.title = String(s.title ?? '').replace(/^file:/, ''); // bản trước để sót chữ này trong tên file
      return;
    }
    // Bản đầu tiên lưu thẳng tên bài trong hàng chờ
    for (const q of old.queue) {
      const key = `${q.type}:${q.src}`;
      db.songs[key] ??= newSong(cleanTitle(q.title), q.artist);
      db.queue.push({ id: db.nextId++, key });
    }
    db.current = db.queue[0]?.id ?? null;
    db.loop = old.loop ? 'all' : 'off';
  } catch (e) {
    fs.renameSync(SAVE, SAVE.replace('.json', `-hong-${Date.now()}.json`));
    console.error('Khong doc duoc danh-sach.json, da cat file cu sang mot ben:', e.message);
  }
}

let saveTimer = null, saveAt = 0;
function save() {
  clearTimeout(saveTimer); saveTimer = null;
  try {
    fs.writeFileSync(SAVE + '.tmp', JSON.stringify(db));
    fs.renameSync(SAVE + '.tmp', SAVE); // ghi xong mới thay, mất điện giữa chừng không hỏng file
  } catch (e) { console.error('Chua luu duoc danh sach, se thu lai:', e.message); saveSoon(5000); }
}
function saveSoon(ms = 500) {
  const at = Date.now() + ms;
  if (saveTimer && at >= saveAt) return;
  clearTimeout(saveTimer); saveAt = at; saveTimer = setTimeout(save, ms);
}

// ---- Trạng thái lúc chạy ----
const devices = new Map(); // id -> { name, speaker, visible, local, res, timer }
let playing = false, duration = 0, seek = 0, ab = null, target = null, ad = false, stuck = false; // ad: YouTube đang chiếu quảng cáo trước bài; stuck: trình duyệt của loa đang chặn tiếng
let heard = 0, counted = false;          // để đếm lượt nghe
let sleep = null;                        // { at } hoặc { song: true }
let undoState = null;
let home = {};                           // tình trạng ghép với Apple Home
let host = 'nhac.local';

const entryNow = () => db.queue.find(q => q.id === db.current);
const songNow = () => db.songs[entryNow()?.key];

function send(event, data, only) {
  for (const d of devices.values()) if (d.res && (!only || only(d))) d.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}
const isPrivate = ip => { ip = ip.replace(/^::ffff:/, ''); return ip === '::1' || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|fe80:)/i.test(ip); };
const lanIps = () => Object.values(os.networkInterfaces()).flat().filter(i => i.family === 'IPv4' && !i.internal && isPrivate(i.address)).map(i => i.address);
const isHost = ip => { ip = ip.replace(/^::ffff:/, ''); return ip === '::1' || ip.startsWith('127.') || lanIps().includes(ip); };

function snapshot() {
  return {
    v: version, edition, update, owner: true, pin: !!db.pin, autorun, current: db.current, playing, position: db.position, duration, ad, stuck, seek, ab, rate: db.rate, loop: db.loop, fade: db.fade,
    target, level: laptopOut() ? 100 : db.volume, volume: volumeNow(), laptop: laptopOut(), muted: laptopOut() && system.muted, limit: db.limit,
    outputs: system?.outputs, output: system?.output, silent: silent && playing, sleep, alarm: db.alarm, awake: db.awake, hasKey: !!db.ytKey, other: db.other, group: group?.state(), canOpen: process.platform === 'win32',
    urls: [`http://${host}:${PORT}`, ...lanIps().map(ip => `http://${ip}:${PORT}`)], key: db.key, home,
    devices: [...devices].map(([id, d]) => ({ id, name: d.name, speaker: d.speaker, local: d.local, fixed: d.fixed })),
  };
}
function publish() {
  const full = snapshot();
  send('state', full, isOwner);
  if (db.pin) send('state', { ...full, owner: false, key: '', home: {}, group: null }, d => !isOwner(d)); // khách không thấy mã ghép và khóa phím tắt
  tellHome(); group?.touch();
}

// ---- Chủ và khách: đã đặt mã PIN thì máy lạ chỉ thêm được bài ----
const pinHash = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');
const tokenOf = req => /(?:^|;\s*)chu=(\w+)/.exec(req.headers.cookie || '')?.[1];
const isOwner = d => !db.pin || d.local || d.token === db.pin.token; // chính laptop luôn là chủ, quên mã thì đặt lại ở đó
const GUEST_MAY = ['hello', 'login', 'add', 'addFound', 'enqueue'];
const letIn = (res, id) => { // máy này được nhớ là của chủ
  res.setHeader('Set-Cookie', `chu=${db.pin.token}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict`);
  if (devices.has(id)) devices.get(id).token = db.pin.token;
};
let wrongPins = 0, pinWait = 0;

// ---- Tự chạy khi mở laptop, và cập nhật ----
const AUTORUN = process.platform === 'win32' && process.env.APPDATA && path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'trinh-phat-nhac.cmd');
let autorun = AUTORUN ? fs.existsSync(AUTORUN) : null;
function setAutorun(on) {
  if (on) fs.writeFileSync(AUTORUN, ['@echo off', 'rem Trinh phat nhac tu chay khi mo laptop. Xoa file nay de tat.', 'chcp 65001 >nul', `cd /d "${__dirname.replace(/%/g, '%%')}"`, 'set TU_CHAY=1', 'start "" /min cmd /c CHAY.bat', ''].join('\r\n'));
  else fs.rmSync(AUTORUN, { force: true });
  autorun = on;
}
let update = false, lastStamp = edition; // file trên đĩa đã mới hơn bản đang chạy
setInterval(() => {
  const now = stamp(), ready = now !== edition && now === lastStamp; // chờ chép xong hết mới báo
  lastStamp = now;
  if (ready !== update) { update = ready; publish(); }
}, 5000);

function songFiles() {
  return fs.readdirSync(MUSIC, { recursive: true }).filter(f => MIME[path.extname(f).toLowerCase()]).map(f => f.split(path.sep).join('/')).sort((a, b) => a.localeCompare(b, 'vi'));
}
let mix = { at: 0, keys: [] };
function lists() {
  const files = songFiles().map(f => 'file:' + f);
  for (const key of files) db.songs[key] ??= newSong(path.basename(key.slice(5), path.extname(key)), process.platform === 'web' ? 'File trong máy này' : 'File trên laptop');
  const have = new Set(files);
  const all = Object.keys(db.songs).filter(k => !k.startsWith('file:') || have.has(k));
  const top = (field, n = 200) => all.filter(k => db.songs[k][field]).sort((a, b) => db.songs[b][field] - db.songs[a][field]).slice(0, n);
  if (Date.now() - mix.at > 3600e3 || mix.keys.some(k => !db.songs[k])) {
    // Trộn: ưu tiên bài thích và hay nghe, tránh bài vừa nghe trong một giờ
    const weight = k => { const s = db.songs[k]; return Date.now() - s.last < 3600e3 ? 0.1 : (s.liked ? 3 : 1) + Math.min(s.plays, 5); };
    mix = { at: Date.now(), keys: all.map(k => [k, Math.random() ** (1 / weight(k))]).sort((a, b) => b[1] - a[1]).slice(0, 30).map(x => x[0]) };
  }
  return { all: top('added', Infinity), liked: top('liked'), top: top('plays', 50), recent: top('last', 50), mix: mix.keys, files };
}
const listKeys = list => lists()[list] || db.playlists.find(p => p.id === list)?.keys || [];

const day = (back = 0) => { const d = new Date(Date.now() - back * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const library = () => {
  const days = Array.from({ length: 14 }, (_, i) => [day(13 - i), Math.round(db.days[day(13 - i)] || 0)]);
  return { songs: db.songs, queue: db.queue, playlists: db.playlists, lists: lists(), days, week: days.slice(7).reduce((a, d) => a + d[1], 0) };
};
let libDirty = false, libTimer = null;
function publishLib() { clearTimeout(libTimer); libTimer = null; libDirty = false; send('lib', library()); group?.libChanged(); }
const libSoon = () => { libTimer ??= setTimeout(publishLib, 300); };

// ---- Âm thanh Windows của laptop chủ ----
let system = null, sound = null, silent = false, quietSince = 0;
const asked = []; // lệnh đã gửi, câu trả lời về đúng thứ tự
const ask = line => { if (sound?.stdin.writable) { asked.push(line); sound.stdin.write(line + '\n'); } };
const laptopOut = () => !!system && (devices.get(target)?.local ?? true);
const volumeNow = () => (laptopOut() ? system.volume : db.volume);

function startSound() {
  if (process.platform !== 'win32') return;
  sound = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'am-thanh.ps1')], { windowsHide: true });
  let warned = false;
  const warn = m => { if (!warned) console.error('Khong dieu khien duoc am thanh Windows:', String(m).trim()); warned = true; };
  const off = () => { sound = null; asked.length = 0; if (system) { system = null; publish(); } };
  sound.on('error', e => { warn(e.message); off(); });
  sound.on('exit', () => { off(); setTimeout(startSound, 10000); });
  sound.stdin.on('error', () => {});
  sound.stderr.on('data', warn);
  readline.createInterface({ input: sound.stdout }).on('line', line => {
    asked.shift();
    let r;
    try { r = JSON.parse(line); } catch { return; }
    if (r.error) { warn(r.error); return; }
    if ('l' in r) { onLevel(r.l); return; }
    if (system && asked.some(c => c.startsWith('vol'))) delete r.volume; // còn lệnh mới hơn đang chờ
    const next = { ...system, ...r };
    if (!next.outputs || JSON.stringify(next) === JSON.stringify(system)) return;
    system = next; publish();
  });
  ask('get');
  keepAwake();
}
// Hỏi lại định kỳ để thấy tai nghe mới cắm hoặc âm lượng chỉnh ngay trên laptop
setInterval(() => ask('get'), 3000);
setInterval(() => { if (playing && laptopOut() && asked.length < 4) ask('lvl'); }, 80);
function onLevel(l) {
  send('lvl', l, d => d.visible && d.res.writableLength < 1e4);
  const now = Date.now();
  if (l > 0.002 || !playing || system.muted || !system.volume) quietSince = now;
  const was = silent;
  silent = now - (quietSince || now) > 8000;
  if (was !== silent) publish();
}
const keepAwake = () => ask('awake ' + (db.awake || db.alarm.on ? 1 : 0));

let ramp = null; // tăng dần âm lượng khi báo thức
function setVolume(v, fromRamp) {
  if (!Number.isFinite(v)) return;
  if (!fromRamp) { clearInterval(ramp); ramp = null; }
  v = Math.round(Math.max(0, Math.min(db.limit, v)));
  if (!laptopOut()) { db.volume = v; return; }
  system.volume = v; ask('vol ' + v);
  if (v && system.muted) setMute(false);
}
function setMute(on) { if (laptopOut()) { system.muted = on; ask('mute ' + (on ? 1 : 0)); } }

// ---- Cửa sổ loa trên laptop: mở riêng để tự phát được, không cần bấm lần nào ----
let openedAt = 0;
function openSpeaker() {
  if (process.platform !== 'win32' || process.env.KHONG_MO_LOA || Date.now() - openedAt < 15000) return;
  openedAt = Date.now();
  const url = `http://localhost:${PORT}/?loa=1`;
  const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
  const exe = ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe'].flatMap(f => roots.map(r => path.join(r, f))).find(f => fs.existsSync(f));
  const p = exe ? spawn(exe, [`--app=${url}`, `--user-data-dir=${path.join(process.env.LOCALAPPDATA, 'TrinhPhatNhac')}`, '--autoplay-policy=no-user-gesture-required',
    '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--window-size=1200,860'], { detached: true, stdio: 'ignore' })
    : spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', windowsHide: true });
  p.on('error', e => console.error('Khong mo duoc cua so loa:', e.message));
  p.unref();
}

// ---- Bài hát và hàng chờ ----
function youtubeLink(text) {
  try {
    const u = new URL(/^https?:/i.test(text) ? text : 'https://' + text);
    const site = u.hostname.replace(/^(www|m|music)\./, '');
    let id = null;
    if (site === 'youtu.be') id = u.pathname.split('/')[1];
    else if (site === 'youtube.com' || site === 'youtube-nocookie.com') id = u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1];
    else return {};
    const list = u.searchParams.get('list');
    return { id: /^[\w-]{11}$/.test(id || '') ? id : null, list: /^[\w-]{10,60}$/.test(list || '') ? list : null };
  } catch { return {}; }
}
async function oembed(link) {
  const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link)}`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
const untitled = []; let fetching = 0;
function fetchTitles() {
  while (fetching < 4 && untitled.length) {
    const key = untitled.shift(); fetching++;
    oembed('https://www.youtube.com/watch?v=' + key.slice(3)).then(j => {
      if (db.songs[key]) { db.songs[key].title = cleanTitle(String(j.title)); db.songs[key].artist = String(j.author_name || ''); saveSoon(); libSoon(); }
    }).catch(() => { /* không lấy được tên thì vẫn phát bình thường */ }).finally(() => { fetching--; fetchTitles(); });
  }
}
function songKeys(ids) {
  return ids.map(id => {
    const key = 'yt:' + id;
    if (!db.songs[key]) { db.songs[key] = newSong('YouTube ' + id); untitled.push(key); fetchTitles(); }
    return key;
  });
}
function select(id, at = 0) {
  db.current = id; db.position = at; duration = songNow()?.duration || 0;
  seek++; ab = null; ad = stuck = false; heard = 0; counted = false; quietSince = Date.now();
}
function insert(keys, where) {
  if (!keys.length) return;
  const items = keys.map(key => ({ id: db.nextId++, key }));
  const at = db.queue.findIndex(q => q.id === db.current) + 1;
  db.queue.splice(where === 'end' ? db.queue.length : at, 0, ...items);
  if (where === 'now') { select(items[0].id); play(); } else if (db.current === null) select(items[0].id);
}
function step(dir, auto) {
  const n = db.queue.length, from = db.queue.findIndex(q => q.id === db.current), d = devices.get(target);
  const dark = d?.fixed && !d.visible; // iPhone đang tắt màn hình: YouTube không phát được, chỉ đi tiếp trong các bài từ file
  for (let k = 1; k <= n; k++) {
    const i = from + dir * k, q = db.queue[((i % n) + n) % n];
    if (auto && i >= n && db.loop === 'off') { playing = false; select(db.queue[0].id); return; }
    if (!q.error && !(dark && q.key.startsWith('yt:'))) { select(q.id); return; }
  }
  playing = false; // hàng chờ trống hoặc bài nào cũng lỗi
}
function play() {
  if (!entryNow()) fixCurrent(0);
  if (db.current === null) return;
  playing = true; quietSince = Date.now();
  if (!target) openSpeaker(); // chưa có loa thì laptop tự mở
}
const shuffled = keys => keys.map(k => [Math.random(), k]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
const remember = () => { undoState = JSON.stringify({ queue: db.queue, playlists: db.playlists, current: db.current, position: db.position }); };
function fixCurrent(i) {
  if (entryNow()) return;
  const next = db.queue[i] || db.queue[0];
  if (next) select(next.id); else { db.current = null; playing = false; db.position = duration = 0; }
}
function drop(key, at) {
  delete db.songs[key]; db.gone[key] = at;
  db.queue = db.queue.filter(q => q.key !== key); fixCurrent(0);
  for (const p of db.playlists) p.keys = p.keys.filter(k => k !== key);
}
const known = keys => (Array.isArray(keys) ? keys.filter(k => Object.hasOwn(db.songs, k)) : []);
const label = (s, n = 80) => String(s ?? '').trim().slice(0, n);

const actions = {
  hello({ id, name, speaker, visible, auto, fixed }) {
    const d = devices.get(id);
    if (!d) return;
    const twin = auto && speaker && [...devices.values()].find(o => o !== d && o.auto && o.speaker && o.res);
    if (twin && (twin.visible || !wanted)) return { close: true }; // laptop đã có một cửa sổ loa tự mở thì cửa sổ thừa tự đóng
    if (twin) { twin.auto = twin.speaker = false; for (const word of ['free', 'close']) send(word, 0, o => o === twin); } // cửa sổ này mở ra để thay cửa sổ bị kẹt
    d.auto = !!auto; d.fixed = !!fixed; // iPhone không cho trang web chỉnh âm lượng
    d.name = label(name, 40) || 'Thiết bị'; d.speaker = !!speaker; d.visible = visible !== false;
    if (d.speaker && !devices.get(target)?.res) target = id; // chưa có loa, hoặc loa cũ vừa tải lại trang
    if (d.speaker && (d.local ? wanted : id === away && !playing)) moveTo(id); // cửa sổ laptop vừa được gọi mở, hoặc iPhone vừa mở khóa lại
    if (!d.speaker && target === id) leave(id);
  },
  target({ device }) { if (devices.get(device)?.speaker) moveTo(device); },
  openSpeaker() { wanted = true; openSpeaker(); }, // cửa sổ sắp mở sẽ nhận nhạc, kể cả khi iPhone đang phát

  login({ pin, id }, res) {
    if (!db.pin) return;
    if (Date.now() < pinWait) return { wait: Math.ceil((pinWait - Date.now()) / 1000) };
    if (pinHash(pin, db.pin.salt) !== db.pin.hash) {
      if (++wrongPins >= 5) { wrongPins = 0; pinWait = Date.now() + 60000; } // đoán mò thì phải chờ
      return { wrong: true };
    }
    wrongPins = 0; letIn(res, id);
    return { ok: true };
  },
  setPin({ pin, id }, res) { // mã mới thì mọi máy khác phải nhập lại
    if (pin === '') { db.pin = null; return { ok: true }; }
    if (!/^\d{4,8}$/.test(pin)) return { bad: true };
    const salt = crypto.randomBytes(8).toString('hex');
    db.pin = { salt, hash: pinHash(pin, salt), token: crypto.randomBytes(16).toString('hex') };
    letIn(res, id);
    for (const [other, d] of devices) if (d.speaker && !isOwner(d)) { d.speaker = false; leave(other); }
    return { ok: true };
  },
  autorun({ on }) {
    if (!AUTORUN) return;
    try { setAutorun(!!on); } catch (e) { return { error: e.message }; }
  },
  restart() { // mở lại CHAY.bat, bản mới tự nhận nhạc đang phát rồi thay bản này
    const { TU_CHAY, ...env } = process.env;
    if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', '/min', 'cmd', '/c', 'CHAY.bat'], { cwd: __dirname, env, stdio: 'ignore', windowsHide: true, detached: true }).on('error', e => console.error('Khong mo lai duoc:', e.message)).unref();
  },

  play, pause() { playing = false; },
  toggle() { if (playing) playing = false; else play(); },
  next() {
    // Hàng chờ chỉ còn bài này: lấy thêm từ thư viện, để nút Bài sau luôn đổi được bài
    if (!db.queue.some(q => q.id !== db.current && !q.error)) {
      const have = new Set(db.queue.map(q => q.key));
      insert(lists().mix.filter(k => !have.has(k)), 'end'); libDirty = true;
    }
    step(1); play();
  },
  prev() { if (db.position > 4) { db.position = 0; seek++; } else step(-1); play(); },
  seek({ to }) { if (Number.isFinite(to) && to >= 0) { db.position = to; seek++; } },
  pick({ item }) { const q = db.queue.find(q => q.id === item); if (q) { delete q.error; select(item); play(); libDirty = true; } },
  loop({ mode }) { if (['off', 'all', 'one'].includes(mode)) db.loop = mode; },
  rate({ value }) { if (value >= 0.25 && value <= 2) db.rate = value; },
  ab({ a, b }) { ab = Number.isFinite(a) ? [a, Number.isFinite(b) && b > a + 1 ? b : null] : null; },
  fade({ on }) { db.fade = !!on; },

  volume({ value }) { setVolume(value); },
  volumeBy({ by }) { setVolume(volumeNow() + by); },
  mute({ on }) { setMute(!!on); },
  output({ output }) { if (system?.outputs.some(o => o.id === output)) ask('out ' + output); },
  limit({ value }) { if (value >= 10 && value <= 100) { db.limit = Math.round(value); if (volumeNow() > db.limit) setVolume(db.limit); } },
  awake({ on }) { db.awake = !!on; keepAwake(); },

  add({ text, where = 'end' }) {
    const ids = []; let bad = 0, list = null;
    for (const word of String(text).split(/\s+/).filter(Boolean)) {
      const link = youtubeLink(word);
      if (link.id) ids.push(link.id); else if (!link.list) bad++;
      list ??= link.list;
    }
    insert(songKeys(ids), where); libDirty = true;
    return { added: ids.length, bad, list };
  },
  addFound({ song, where = 'end' }) { // bài chọn từ kết quả tìm kiếm
    if (!/^[\w-]{11}$/.test(song?.id)) return;
    db.songs['yt:' + song.id] ??= newSong(cleanTitle(label(song.title, 200)), label(song.artist), Number(song.duration) || 0);
    insert(['yt:' + song.id], where); libDirty = true;
  },
  importList({ ids, list }) { // playlist YouTube, danh sách video do trình phát chính thức đọc ra
    const good = (Array.isArray(ids) ? ids : []).filter(id => /^[\w-]{11}$/.test(id)).slice(0, 500);
    if (!good.length) return;
    const p = { id: 'p' + db.nextId++, name: 'Playlist YouTube', keys: [...new Set(songKeys(good))], at: Date.now() };
    db.playlists.push(p); libDirty = true;
    oembed('https://www.youtube.com/playlist?list=' + list).then(j => { p.name = label(j.title) || p.name; saveSoon(); libSoon(); }).catch(() => {});
    return { playlist: p.id, added: p.keys.length };
  },
  files() { libDirty = true; }, // trang web vừa thêm hoặc bớt file nhạc
  enqueue({ keys, where = 'end' }) { insert(known(keys), where); libDirty = true; },
  playList({ list, start, shuffle }) {
    let keys = listKeys(list);
    if (!keys.length) return { empty: true };
    remember();
    if (shuffle) keys = shuffled(keys);
    db.queue = keys.map(key => ({ id: db.nextId++, key }));
    select((db.queue.find(q => q.key === start) || db.queue[0]).id); play(); libDirty = true;
  },
  remove({ item }) {
    const i = db.queue.findIndex(q => q.id === item);
    if (i < 0) return;
    remember(); db.queue.splice(i, 1); fixCurrent(i); libDirty = true;
  },
  move({ item, to }) {
    const i = db.queue.findIndex(q => q.id === item);
    if (i < 0 || !(to >= 0 && to < db.queue.length)) return;
    db.queue.splice(to, 0, ...db.queue.splice(i, 1)); libDirty = true;
  },
  shuffle() {
    remember();
    const now = entryNow();
    db.queue = [...(now ? [now] : []), ...shuffled(db.queue.filter(q => q !== now))]; libDirty = true;
  },
  clear() { remember(); db.queue = []; fixCurrent(0); libDirty = true; },
  undo() {
    if (!undoState) return;
    const old = JSON.parse(undoState); undoState = null;
    db.queue = old.queue; db.playlists = old.playlists;
    for (const p of db.playlists) if (db.gone['pl:' + p.name]) { delete db.gone['pl:' + p.name]; p.at = Date.now(); }
    if (old.current !== db.current) select(old.current, old.position);
    libDirty = true;
  },

  like({ key = entryNow()?.key }) { const s = Object.hasOwn(db.songs, key) && db.songs[key]; if (s) { s.likeAt = Date.now(); s.liked = s.liked ? 0 : s.likeAt; libDirty = true; } },
  forget({ key }) {
    if (!known([key]).length) return;
    drop(key, Date.now()); undoState = null; libDirty = true;
  },
  plCreate({ name, keys }) {
    const p = { id: 'p' + db.nextId++, name: label(name) || 'Playlist mới', keys: [...new Set(known(keys))], at: Date.now() };
    db.playlists.push(p); libDirty = true;
    return { playlist: p.id };
  },
  plRename({ id, name }) { const p = db.playlists.find(p => p.id === id); if (p && label(name)) { db.gone['pl:' + p.name] = Date.now(); p.name = label(name); p.at = Date.now() + 1; libDirty = true; } },
  plDelete({ id }) { const p = db.playlists.find(p => p.id === id); if (p) { remember(); db.playlists = db.playlists.filter(x => x !== p); db.gone['pl:' + p.name] = Date.now(); libDirty = true; } },
  plAdd({ id, keys }) { const p = db.playlists.find(p => p.id === id); if (p) { p.keys = [...new Set([...p.keys, ...known(keys)])]; p.at = Date.now(); libDirty = true; } },
  plRemove({ id, key }) { const p = db.playlists.find(p => p.id === id); if (p) { remember(); p.keys = p.keys.filter(k => k !== key); p.at = Date.now(); libDirty = true; } },

  sleep({ minutes, song }) {
    clearTimeout(sleepTimer); send('fade', 0);
    sleep = song ? { song: true } : minutes > 0 && minutes <= 600 ? { at: Date.now() + minutes * 60000 } : null;
    if (sleep?.at) sleepTimer = setTimeout(fallAsleep, Math.max(0, sleep.at - Date.now() - FADE_OUT));
  },
  alarm({ on, time, days, list, volume }) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !Array.isArray(days)) return;
    db.alarm = { on: !!on, time, days: days.filter(d => d >= 0 && d <= 6), list: String(list), volume: Math.max(5, Math.min(100, Number(volume) || 40)) };
    rangOn = ''; keepAwake();
  },
  ytKey({ key }) { db.ytKey = label(key, 100); },
  // Trình phát này có hai nơi: laptop ở nhà và trang web. Mỗi bên nhớ địa chỉ của bên kia
  other({ url }) {
    if (url === '') { db.other = ''; return { ok: true }; }
    try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) throw 0; db.other = u.origin + u.pathname; return { ok: true }; } catch { return { bad: true }; }
  },
  merge({ songs, playlists, queue, gone }) { // thư viện từ máy khác: gộp vào, thứ nào sửa sau thì theo thứ đó
    const list = v => (Array.isArray(v) ? v : []), keys = ids => list(ids).filter(id => /^[\w-]{11}$/.test(id)).map(id => 'yt:' + id), now = Date.now();
    let added = 0;
    for (const [key, at] of Object.entries(gone || {}).slice(0, 5000)) { // bên kia đã xóa
      if (!/^(yt:[\w-]{11}|pl:[^]{1,80})$/.test(key) || !(at > (db.gone[key] || 0)) || key === entryNow()?.key) continue;
      const p = db.playlists.find(p => 'pl:' + p.name === key);
      if (p && (p.at || 0) < at) db.playlists.splice(db.playlists.indexOf(p), 1);
      if (Object.hasOwn(db.songs, key) && db.songs[key].added < at) drop(key, at);
      db.gone[key] = at;
    }
    list(songs).slice(0, 5000).forEach(([id, title, artist, duration, mark, at], i) => { // mark: lúc bấm thích, số âm là lúc bỏ thích; 1 là thích mà không rõ lúc nào
      const [key] = keys([id]), since = at || now - i;
      if (!key) return;
      if (!Object.hasOwn(db.songs, key)) {
        if (db.gone[key] >= since) return;
        db.songs[key] = { ...newSong(label(title, 200) || 'YouTube ' + id, label(artist), Number(duration) || 0), added: since }; added++;
      }
      const s = db.songs[key], when = mark === 1 ? (s.liked ? 0 : now - i) : Math.abs(mark || 0);
      if (s.title === 'YouTube ' + id && title) { s.title = label(title, 200); s.artist = label(artist); }
      s.duration ||= Number(duration) || 0;
      if (when > Math.max(s.liked, s.likeAt || 0)) { s.likeAt = when; s.liked = mark > 0 ? when : 0; }
    });
    for (const [name, ids, at] of list(playlists).slice(0, 200)) {
      const n = label(name) || 'Playlist', mine = db.playlists.find(p => p.name === n), more = [...new Set(known(keys(ids)))];
      if (!mine) { if (at === undefined ? more.length : !(db.gone['pl:' + n] >= at)) db.playlists.push({ id: 'p' + db.nextId++, name: n, keys: more, at: at ?? now }); }
      else if (at === undefined || !(at || mine.at)) mine.keys = [...new Set([...mine.keys, ...more])];
      else if (at > (mine.at || 0)) { mine.keys = [...more, ...mine.keys.filter(k => k.startsWith('file:'))]; mine.at = at; } // file chỉ có ở máy này, máy khác không biết
    }
    if (!db.queue.length) insert(known(keys(queue)), 'end');
    libDirty = true;
    return { added };
  },
  take({ songs, now, position, go }) { // nhạc đang nghe ở máy khác chuyển sang máy này, tiếp đúng chỗ
    const all = (Array.isArray(songs) ? songs : []).slice(0, 1000).map(s => [].concat(s).slice(0, 4));
    actions.merge({ songs: all });
    const keys = known(all.map(s => 'yt:' + s[0]));
    if (!keys.length) return { empty: true };
    remember();
    db.queue = keys.map(key => ({ id: db.nextId++, key }));
    select((db.queue.find(q => q.key === 'yt:' + now) || db.queue[0]).id, Number(position) || 0);
    if (go) play(); else playing = false;
  },

  groupJoin({ name, kind }) { group.join({ name: label(name, 40) || 'Thiết bị', kind: label(kind, 10) }); },
  groupCancel() { group.cancel(); },
  groupPair({ code }) { return group.pair(code); },
  groupRemove({ uid }) { return group.remove(String(uid)); },
  groupName({ name }) { if (label(name, 40)) group.rename(label(name, 40)); },
  homeReset() {
    const old = homeProc, fresh = () => { fs.rmSync(HOME_DIR, { recursive: true, force: true }); db.home = newHome(); startHome(); };
    homeProc = null; home = {};
    if (old) { old.once('exit', fresh); old.kill(); } else fresh();
  },

  ended({ id, item }) {
    if (id !== target || item !== db.current) return;
    if (sleep?.song) { sleep = null; step(1, true); playing = false; } else if (db.loop === 'one') select(db.current); else step(1, true);
  },
  failed({ id, item, reason }) {
    const q = entryNow();
    if (id !== target || item !== db.current || !q) return;
    q.error = label(reason, 120); libDirty = true;
    step(1, true);
  },
};

function onPosition({ id, item, seek: s, position, duration: d, ad: isAd, stuck: isStuck }) {
  if (id !== target || item !== db.current || s !== seek) return;
  const dt = (Number(position) || 0) - db.position, song = songNow();
  db.position = Number(position) || 0; duration = Number(d) || 0; ad = !!isAd; stuck = !!isStuck;
  const from = devices.get(id);
  if (stuck && from.auto && !from.visible) actions.openSpeaker(); // trang tải lại lúc cửa sổ đang thu nhỏ thì Chrome không nạp video: mở cửa sổ khác thay
  if (dt > 0 && dt < 5 && song) {
    heard += dt; song.seconds += dt; db.days[day()] = (db.days[day()] || 0) + dt;
    if (duration && song.duration !== Math.round(duration)) { song.duration = Math.round(duration); libSoon(); }
    if (!counted && (heard >= 30 || (duration && heard >= duration / 2))) { counted = true; song.plays++; song.last = Date.now(); libSoon(); }
  }
  send('pos', { position: db.position, duration, ad, stuck }, d => d.visible || d.id === target);
  saveSoon(10000);
}

function run(action, msg = {}, res) {
  const out = actions[action](msg, res) || {};
  saveSoon(); if (libDirty) publishLib(); publish();
  return out;
}

// ---- Hẹn giờ ngủ và báo thức ----
const FADE_OUT = 20000;
let sleepTimer = null;
function fallAsleep() {
  send('fade', FADE_OUT);
  sleepTimer = setTimeout(() => { sleep = null; run('pause'); send('fade', 0); }, FADE_OUT);
}
let rangOn = '';
function checkAlarm() {
  const now = new Date(), a = db.alarm;
  if (!a.on || rangOn === day() || !a.days.includes(now.getDay())) return;
  if (a.time !== `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`) return;
  rangOn = day();
  const room = [...devices].find(([, d]) => d.local && d.speaker && d.res)?.[0];
  if (room) moveTo(room); // iPhone đang làm loa thì báo thức vẫn reo ở laptop
  let v = Math.min(8, a.volume);
  clearInterval(ramp); setMute(false); setVolume(v, true); // hạ tiếng trước rồi mới phát
  if (run('playList', { list: a.list, shuffle: true }).empty) run('play');
  ramp = setInterval(() => { v = Math.min(a.volume, v + 1); setVolume(v, true); publish(); if (v >= a.volume) { clearInterval(ramp); ramp = null; } }, 2000);
}

// ---- Apple Home: nút âm lượng iPhone, Apple Watch, Siri ----
const HOME_DIR = path.join(DATA, 'du-lieu-apple-home');
let homeProc = null, homeSaid = '', homeTries = 0;
function startHome() {
  if (process.env.KHONG_APPLE_HOME) return;
  const p = homeProc = fork(path.join(__dirname, 'homekit.js'), { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  homeSaid = '';
  p.on('message', m => {
    if (m.act) { if (Object.hasOwn(actions, m.act)) run(m.act, m.arg); return; }
    if (m.host) host = m.host; else home = m;
    publish();
  });
  p.on('error', () => {}); // nó tắt đúng lúc đang được nhắn, 'exit' bên dưới lo phần còn lại
  p.on('exit', () => {
    if (homeProc !== p) return;
    homeProc = null; home = { error: true }; publish();
    if (homeTries++ < 3) setTimeout(startHome, 10000);
  });
  p.send({ start: { ...db.home, lists: homeLists(), dir: HOME_DIR, port: PORT, homePort: Number(process.env.HOME_PORT) || PORT + 88, step: STEP } });
  tellHome();
}
// Danh sách chọn được từ Apple Watch, bỏ những cái đang trống
const homeLists = () => [
  { id: 'mix', name: 'Trộn cho bạn', ok: Object.keys(db.songs).length > 1 },
  { id: 'liked', name: 'Yêu thích', ok: Object.values(db.songs).some(s => s.liked) },
  ...db.playlists.slice(0, 10).map(p => ({ id: p.id, name: p.name, ok: p.keys.length })),
].filter(l => l.ok).map(({ id, name }) => ({ id, name }));
function tellHome() {
  const now = JSON.stringify({ playing, volume: volumeNow(), muted: laptopOut() && system.muted, liked: !!songNow()?.liked, lists: homeLists() });
  if (homeProc?.connected && now !== homeSaid) { homeSaid = now; homeProc.send(JSON.parse(now)); }
}

// ---- Màn hình nhỏ trên Apple Watch (/w) ----
function glance() {
  const s = songNow(), i = Math.max(0, db.queue.findIndex(q => q.id === db.current)), queued = new Set(db.queue.map(q => q.key)), all = lists();
  const row = key => ({ key, title: db.songs[key].title, artist: db.songs[key].artist });
  return {
    title: s?.title || '', artist: s?.artist || '', liked: !!s?.liked, playing, volume: volumeNow(), muted: laptopOut() && system.muted, limit: db.limit, sleep: !!sleep,
    next: [...db.queue.slice(i + 1), ...db.queue.slice(0, i)].filter(q => !q.error && db.songs[q.key]).slice(0, 20).map(q => ({ id: q.id, ...row(q.key) })),
    lists: homeLists(),
    more: [...new Set([...all.liked, ...all.all])].filter(k => !queued.has(k)).slice(0, 40).map(row), // bài trong thư viện chưa có ở hàng chờ
  };
}

// ---- Mở bài theo tên, gõ hoặc đọc bằng giọng nói ----
const words = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
async function openByName(text) {
  const bare = text.replace(/^\s*(hãy |làm ơn )?((mở|phát|bật|nghe|chơi) )?(cho (tôi|mình|em|anh) )?(bài hát |bài |nhạc |danh sách |playlist )?/i, '').trim() || text;
  const ask = words(bare), same = t => [text, bare].some(x => words(x).join() === words(t).join());
  if (!ask.length) return 'Chưa nghe rõ tên bài.';
  const list = homeLists().find(l => same(l.name));
  if (list) { run('playList', { list: list.id, shuffle: !list.id.startsWith('p') }); return `Đang phát danh sách ${list.name}.`; }
  // Khớp hẳn tên thì lấy ngay, không thì lấy bài trúng nhiều chữ nhất. Tên dài mà chỉ trúng vài chữ thì không tính là khớp
  const score = s => {
    const name = words(s.title), has = new Set([...name, ...words(s.artist)]), hit = ask.filter(w => has.has(w)).length;
    return same(s.title) ? 2 : hit / ask.length * (0.7 + 0.3 * Math.min(1, hit / (name.length || 1))) + Math.min(s.plays, 50) / 1e5;
  };
  const [best] = lists().all.map(key => ({ key, n: score(db.songs[key]) })).sort((a, b) => b.n - a.n);
  if (best?.n >= 0.6) { run('enqueue', { keys: [best.key], where: 'now' }); return `Đang phát: ${db.songs[best.key].title}.`; }
  const [hit] = await search(bare).catch(() => []); // chỉ tìm được khi đã có khóa YouTube
  if (hit) { run('addFound', { song: hit, where: 'now' }); return `Đang phát từ YouTube: ${hit.title}.`; }
  return `Không thấy bài “${label(text, 40)}” trong thư viện.`;
}

// ---- Link cho app Phím tắt (iPhone, Apple Watch, nút Chia sẻ) ----
async function shortcut(cmd, url) {
  const by = {
    'phat-dung': () => run('toggle'), phat: () => run('play'), dung: () => run('pause'), 'bai-sau': () => run('next'), 'bai-truoc': () => run('prev'),
    tang: () => run('volumeBy', { by: STEP }), giam: () => run('volumeBy', { by: -STEP }), 'tat-tieng': () => run('mute', { on: !system?.muted }),
    thich: () => run('like'), 'dang-phat': () => {},
    'am-luong': () => { const v = parseFloat((url.searchParams.get('muc') || '').replace(',', '.')); run('volume', { value: v <= 1 ? v * 100 : v }); }, // iPhone trả 0–1
    ngu: () => run('sleep', { minutes: Number(url.searchParams.get('phut')) || 30 }),
    'danh-sach': () => [...new Set([...homeLists().map(l => l.name), ...lists().liked.concat(lists().all).map(k => db.songs[k].title)])].slice(0, 150).join('\n') || 'Chưa có bài nào',
    mo: () => openByName(url.searchParams.get('ten') || ''),
    them: () => {
      const raw = url.search.split('link=')[1] || ''; // link YouTube có thể chứa dấu & chưa mã hóa
      return run('add', { text: /%3a/i.test(raw) ? decodeURIComponent(raw) : raw, where: playing ? 'next' : 'now' }).added ? 'Đã gửi bài sang laptop.' : 'Đây không phải link bài hát YouTube.';
    },
  }[cmd];
  if (!by) return null;
  const said = await by();
  return typeof said === 'string' ? said : `${playing ? 'Đang phát' : 'Đang dừng'}: ${songNow()?.title || 'chưa có bài'}. Âm lượng ${volumeNow()}%.`;
}

// ---- Tìm nhạc bằng YouTube Data API (khóa do người dùng tự nhập) ----
async function youtube(name, params) {
  const r = await fetch(`${YT_API}${name}?${new URLSearchParams({ ...params, key: db.ytKey })}`, { signal: AbortSignal.timeout(8000) });
  const j = await r.json();
  if (r.ok) return j;
  const why = j.error?.errors?.[0]?.reason || '';
  throw new Error({ quotaExceeded: 'Đã hết lượt tìm hôm nay.', rateLimitExceeded: 'Đã hết lượt tìm hôm nay.', accessNotConfigured: 'Khóa này chưa bật YouTube Data API v3.' }[why] || 'YouTube không nhận khóa API này.');
}
const found = new Map();
async function search(q) {
  if (!q || !db.ytKey) return [];
  if (found.has(q)) return found.get(q);
  const hits = await youtube('search', { part: 'id', type: 'video', videoEmbeddable: 'true', maxResults: '20', regionCode: 'VN', q });
  const ids = hits.items.map(i => i.id.videoId).filter(Boolean);
  const info = ids.length ? await youtube('videos', { part: 'snippet,contentDetails', id: ids.join(',') }) : { items: [] };
  const out = info.items.map(v => {
    const [, h = 0, m = 0, s = 0] = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(v.contentDetails.duration) || [];
    return { id: v.id, title: cleanTitle(v.snippet.title), artist: v.snippet.channelTitle, duration: h * 3600 + m * 60 + +s };
  });
  found.set(q, out);
  return out;
}

// ---- Máy chủ web ----
let wanted = false, away = null;
function moveTo(id) {
  const old = devices.get(target);
  if (target === id) { wanted = false; return; }
  if (old && !old.local) { old.speaker = false; send('free', 0, d => d === old); } // điện thoại vừa bị thay thì thôi làm loa
  if (devices.get(id).local) wanted = false;
  target = id; away = null; seek++; quietSince = Date.now();
}
function leave(id, phone) {
  if (target !== id) return;
  target = [...devices].find(([other, d]) => other !== id && d.speaker && d.res)?.[0] ?? null;
  if (phone) { away = id; playing = false; } // iPhone khóa máy thì dừng, không tự dội ra loa laptop
  if (target) seek++; else playing = false;
}
function events(req, res, id) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  const d = devices.get(id) || { id, name: 'Thiết bị', speaker: false, visible: true, local: isHost(req.socket.remoteAddress) };
  clearTimeout(d.timer);
  d.res = res; d.token = tokenOf(req);
  devices.set(id, d);
  res.write(`event: lib\ndata: ${JSON.stringify(library())}\n\n`);
  publish();
  req.on('close', () => {
    if (d.res !== res) return;
    d.res = null;
    // Chờ 10 giây phòng khi máy chỉ rớt Wi-Fi thoáng qua
    d.timer = setTimeout(() => { devices.delete(id); leave(id, !d.local); publish(); }, 10000);
  });
}
setInterval(() => send('ping', 0), 15000);

function sendFile(req, res, file, type, cache = 'no-cache') {
  let size;
  try { size = fs.statSync(file).size; } catch { res.writeHead(404).end(); return; }
  const head = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': cache };
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
  let start = 0, end = size - 1;
  if (m) {
    start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2]));
    if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return; }
    head['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  head['Content-Length'] = end - start + 1;
  res.writeHead(m ? 206 : 200, head);
  fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
}
const reply = (res, data, code = 200) => res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data));

function api(req, res) {
  // Bắt buộc JSON để trang web lạ không gửi lệnh lén qua trình duyệt của bạn
  if (!/^application\/json/.test(req.headers['content-type'] || '')) { res.writeHead(415).end(); return; }
  let body = '';
  req.on('data', c => { body += c; if (body.length > 2e6) req.destroy(); });
  req.on('end', () => safely(res, () => {
    let msg;
    try { msg = JSON.parse(body); } catch { res.writeHead(400).end(); return; }
    if (!msg || typeof msg !== 'object') { res.writeHead(400).end(); return; }
    if (!isOwner({ local: isHost(req.socket.remoteAddress), token: tokenOf(req) })) {
      if (!GUEST_MAY.includes(msg.action)) { reply(res, { locked: true }, 403); return; }
      msg.where = 'end'; msg.speaker = false;
    }
    if (msg.action === 'quit') {
      if (msg.id) send('close', 0); // tắt từ iPhone thì đóng luôn cửa sổ loa
      reply(res, {}); res.on('finish', stop); return;
    }
    if (msg.action === 'position') { onPosition(msg); reply(res, {}); return; }
    if (msg.action === 'glance') { reply(res, glance()); return; }
    if (msg.action === 'openByName') { openByName(label(msg.text, 100)).then(said => reply(res, { said }), () => res.writeHead(500).end()); return; }
    if (!Object.hasOwn(actions, msg.action)) { res.writeHead(400).end(); return; }
    const out = run(msg.action, msg, res);
    if (out.then) out.then(v => reply(res, v || {}), () => reply(res, { failed: true }, 502)); else reply(res, out);
  }));
}

function safely(res, fn) {
  try { fn(); } catch (e) { console.error('Loi khi xu ly yeu cau:', e); if (!res.headersSent) res.writeHead(500); res.end(); }
}
const handler = (req, res) => safely(res, () => {
  const name = (req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();
  const okName = name === 'localhost' || name === host || name === `${os.hostname().toLowerCase()}.local` || (net.isIP(name) && isPrivate(name));
  if (!isPrivate(req.socket.remoteAddress || '') || !okName) { res.writeHead(403).end('Chi dung trong mang noi bo'); return; }
  let url, file;
  try { url = new URL(req.url, 'http://localhost'); file = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end(); return; }
  if (req.method === 'POST' && file === '/api') return api(req, res);
  const cmd = file.match(/^\/dk\/(\w+)\/([\w-]+)$/);
  if (cmd) {
    if (cmd[1] !== db.key || req.headers['sec-fetch-site'] === 'cross-site') { res.writeHead(403).end(); return; }
    // link sai định dạng cũng trả lời như lệnh không có
    shortcut(cmd[2], url).catch(() => null).then(text => res.writeHead(text ? 200 : 404, { 'Content-Type': 'text/plain; charset=utf-8' }).end(text || 'Khong co lenh nay')); return;
  }
  if (file === '/events' && url.searchParams.get('id')) return events(req, res, url.searchParams.get('id').slice(0, 60));
  if (file === '/tim') { search(label(url.searchParams.get('q'), 100)).then(list => reply(res, list), e => reply(res, { error: e.name === 'Error' ? e.message : 'Không kết nối được YouTube.' }, 502)); return; }
  if (file.startsWith('/nhac/')) return songFiles().includes(file.slice(6)) ? sendFile(req, res, path.join(MUSIC, file.slice(6)), MIME[path.extname(file).toLowerCase()]) : res.writeHead(404).end();
  if (/^\/web\/[\w-]+(\/[\w-]+)?\.\w+$/.test(file) && WEB_MIME[path.extname(file)]) return sendFile(req, res, path.join(__dirname, file), WEB_MIME[path.extname(file)], file.endsWith('.woff2') ? 'max-age=31536000' : undefined);
  if (file === '/w') {
    if (db.pin && url.searchParams.get('k') === db.key) letIn(res); // link trong mục Kết nối đã kèm khóa, khỏi gõ mã trên màn hình nhỏ
    return sendFile(req, res, path.join(__dirname, 'dong-ho.html'), 'text/html; charset=utf-8');
  }
  if (file === '/') {
    // YouTube cần biết trang nhúng đến từ đâu, thiếu Referrer sẽ báo lỗi 153
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    return sendFile(req, res, path.join(__dirname, 'index.html'), 'text/html; charset=utf-8');
  }
  res.writeHead(404).end();
});
const server = http.createServer(handler);

// ---- Nhóm máy: máy đã ghép điều khiển được máy này dù ở mạng khác ----
let group = null;
const yt = keys => keys.filter(k => k.startsWith('yt:')).map(k => k.slice(3)), inOrder = entries => entries.sort((a, b) => (a[0] < b[0] ? -1 : 1));
const openGroup = () => makeGroup({
  saved: () => db.nhom, save(me) { db.nhom = me; saveSoon(); }, changed: () => publish(),
  serve: (...a) => makeGroup.inside(handler, ...a), now: () => ({ song: songNow()?.title || '', playing }),
  take: bag => run('merge', bag),
  bag: () => ({ // sắp theo thứ tự cố định để hai máy có cùng thư viện thì ra cùng một bản
    songs: inOrder(yt(Object.keys(db.songs)).map(id => { const s = db.songs['yt:' + id]; return [id, s.title, s.artist, s.duration, s.liked || -(s.likeAt || 0), s.added]; })),
    playlists: inOrder(db.playlists.map(p => [p.name, yt(p.keys), p.at || 0])), gone: Object.fromEntries(inOrder(Object.entries(db.gone))),
  }),
});

// Mở CHAY.bat lần nữa thì bản mới thay bản đang chạy
let replacing = false, was = null;
async function peek(self) { // bản đang chạy đang phát gì, ở loa nào
  const halt = new AbortController(), timer = setTimeout(() => halt.abort(), 3000), read = new TextDecoder();
  try {
    let text = '';
    for await (const part of (await fetch(self + 'events?id=ban-moi', { signal: halt.signal })).body) {
      text += read.decode(part, { stream: true });
      const m = /event: state\ndata: (.*)\n\n/.exec(text);
      if (m) return JSON.parse(m[1]);
    }
  } catch { /* không hỏi được thì mở lại ở trạng thái dừng */ } finally { clearTimeout(timer); }
  return null;
}
async function takeOver() {
  const self = `http://localhost:${PORT}/`;
  const page = await fetch(self).then(r => r.text()).catch(() => '');
  if (replacing || !page.includes('<title>Trình phát nhạc</title>')) { console.error(`Cong ${PORT} dang duoc chuong trinh khac dung.`); process.exit(1); }
  replacing = true;
  console.log('Dang thay ban dang chay bang ban moi...');
  was = await peek(self);
  const quit = await fetch(self + 'api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"action":"quit"}' }).then(r => r.ok).catch(() => true);
  if (!quit) { // bản đầu tiên chưa biết lệnh này: dừng đúng tiến trình đang giữ cổng
    const pid = execFileSync('netstat', ['-ano']).toString().match(new RegExp(`TCP\\s+\\S+:${PORT}\\s+(?:0\\.0\\.0\\.0|\\[::\\]):0\\s+\\S+\\s+(\\d+)`))?.[1];
    if (pid) process.kill(Number(pid));
  }
  setTimeout(() => server.listen(PORT), 2000);
}
function stop() { // báo cho các máy khác là đã tắt, chờ nửa giây là cùng
  save(); homeProc?.kill();
  const bye = group?.hide(); group?.halt();
  Promise.race([bye, new Promise(done => setTimeout(done, 500))]).then(() => process.exit(0));
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, stop);
process.on('luu', save); // trang web gọi ngay trước khi bị đóng

server.on('error', e => { if (e.code === 'EADDRINUSE') takeOver(); else { console.error(e.message); process.exit(1); } });
server.on('listening', () => {
  load(); duration = songNow()?.duration || 0; // đọc lúc này để không mất thay đổi cuối của bản vừa thay
  group = openGroup();
  save();
  if (was && was.current === db.current) { // cửa sổ loa vẫn đang phát, chỉ cần nhận lại đúng trạng thái
    ({ playing, seek, target, ab } = was); quietSince = Date.now();
    if (playing) version = was.v; // đang phát thì chưa bắt cửa sổ loa tải lại trang, lần mở sau mới dùng giao diện mới
    if (was.sleep) actions.sleep(was.sleep.song ? was.sleep : { minutes: (was.sleep.at - Date.now()) / 60000 });
  }
  startSound(); startHome();
  setInterval(checkAlarm, 5000);
  if (autorun) try { setAutorun(true); } catch { /* ghi lại phòng khi thư mục đã dời chỗ */ }
  // Cửa sổ loa cũ còn mở thì nó tự nối lại; không thấy thì mở cửa sổ mới. Tự chạy lúc mở laptop thì chờ tới khi bấm phát
  setTimeout(() => { if (!devices.get(target)?.res) { target = null; if (!process.env.TU_CHAY) openSpeaker(); } }, 8000);
  console.log(`\nTrinh phat nhac dang chay.\n  Tren laptop nay:  http://localhost:${PORT}\n  Tu iPhone:        http://${host}:${PORT}`);
  for (const ip of lanIps()) console.log(`                    http://${ip}:${PORT}`);
  console.log('\nGiu cua so nay mo. Nhan Ctrl+C de tat.\n');
});
server.listen(PORT);

  })(name => modules[name], proc, '', { log: none, error: (...a) => window.console.error(...a) });

  let settle; const ready = new Promise(done => { settle = done; });
  const streams = new Set(), open = (...a) => makeGroup.inside(serve, ...a);
  class Stream { // thay cho EventSource
    constructor(url) {
      this.on = {};
      ready.then(ok => {
        if (this.closed) return;
        if (!ok) { this.onerror?.(); return; }
        streams.add(this); this.onopen?.();
        this.close_ = open(url, {}, null, text => { const [, name, data] = /^event: (.*)\ndata: ([^]*)\n\n$/.exec(text); Promise.resolve().then(() => { if (!this.closed) this.on[name]?.({ data }); }); });
      });
    }
    addEventListener(name, fn) { this.on[name] = fn; }
    close() { this.closed = true; streams.delete(this); this.close_?.(); }
  }
  class FarStream { // như trên, nhưng tin đến từ máy khác trong nhóm
    constructor(url) {
      const uid = far, on = this.on = {}; let up = false;
      const down = () => { if (!this.closed) { up = false; this.onerror?.(); } };
      const stop = group.watch(uid, new URLSearchParams(url.split('?')[1]).get('id'), (name, data) => {
        if (!up) { up = true; clearTimeout(wait); this.onopen?.(); }
        on[name]?.({ data });
      });
      const wait = setTimeout(down, 9000), check = setInterval(() => { if (up && !group.online(uid)) down(); }, 3000);
      streams.add(this);
      this.close = () => { this.closed = true; streams.delete(this); clearTimeout(wait); clearInterval(check); stop(); };
    }
    addEventListener(name, fn) { this.on[name] = fn; }
  }
  const answer = (status, text) => new Response(text, { status });
  window.trangWeb = {
    EventSource: function (url) { return far ? new FarStream(url) : new Stream(url); },
    fetch: (url, options) => (far ? group.call(far, url, options).then(r => answer(r.ma, r.than))
      : ready.then(ok => { if (!ok) throw new Error('thẻ khác đang mở'); return new Promise(done => open(url, options, (status, text) => done(answer(status, text)))); })),
    to(uid) { far = uid; },
    ask: (uid, action, data) => group.call(uid, '/api', { body: JSON.stringify({ action, ...data }) }), // nhắn một lệnh cho máy khác mà không chuyển sang nó
    here: (action, data) => new Promise(done => open('/api', { body: JSON.stringify({ action, ...data }) }, (status, text) => done(JSON.parse(text)))), // luôn là máy phát trong trang này
    group: () => group?.state(),
    file: name => files.get(name),
    async addFiles(list) { // file người dùng chọn: chép vào kho của trình duyệt, tắt trang vẫn còn
      let added = 0;
      for (const f of list) {
        const name = f.name.replace(/[\\/]/g, '-'), type = TYPES[/[^.]*$/.exec(name)[0].toLowerCase()];
        if (!type) continue;
        try { await save(name, f, type); keep(name, await store(s => s.get(name))); added++; }
        catch (e) { return { added, full: e?.name === 'QuotaExceededError', failed: true }; }
      }
      navigator.storage?.persist?.().catch(none); // xin trình duyệt đừng tự dọn
      return { added };
    },
    dropFile(name) { URL.revokeObjectURL(files.get(name)); files.delete(name); return store(s => s.delete(name)).catch(none); },
    home: none, // app.js đặt: quay về dùng máy phát trong trang này
    take() { sessionStorage.setItem('gianh-quyen', '1'); location.reload(); },
  };

  addEventListener('online', () => group?.wake(true));
  addEventListener('pagehide', () => { saveNow(); if (!dead) group?.hide(); });
  let hiddenAt = 0; const phone = /iPhone|iPad|Android/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); saveNow(); asleep(); }
    else group?.wake(Date.now() - hiddenAt > 5000);
  });
  const audio = document.getElementById('audio');
  const asleep = () => { if (!dead && phone && document.hidden && audio.paused) group?.hide(); }; // điện thoại tắt màn hình là trang ngủ, trừ khi đang phát file; máy tính thì vẫn chạy
  audio.addEventListener('pause', asleep);

  // Mỗi lúc chỉ một thẻ được chạy, để hai thẻ không ghi đè thư viện của nhau
  const hold = async () => {
    await Promise.race([loadFiles().catch(none), new Promise(done => setTimeout(done, 3000))]); // kho hỏng thì vẫn phải mở được trang
    start(); settle(true); return new Promise(none);
  };
  const lose = () => { saveNow(); dead = window.trangWeb.dead = true; group?.halt(); settle(false); for (const s of streams) s.onerror?.(); };
  if (!navigator.locks) { hold(); return; }
  const grab = sessionStorage.getItem('gianh-quyen'); sessionStorage.removeItem('gianh-quyen');
  navigator.locks.request(BOX, grab ? { steal: true } : { signal: AbortSignal.timeout(1500) }, async () => {
    if (grab) await new Promise(done => setTimeout(done, 300)); // chờ thẻ cũ lưu xong
    return hold();
  }).catch(lose);
})();
