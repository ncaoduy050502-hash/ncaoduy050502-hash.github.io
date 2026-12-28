'use strict';
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null && k !== false)); return e; };
const icon = name => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<use href="#i-${name}"/>`; return s; };
const setIcon = (box, name) => box.querySelector('use').setAttribute('href', '#i-' + name);
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* chế độ riêng tư */ } } };
const clock = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const span = s => { const m = Math.round(s / 60), h = Math.floor(m / 60); return h ? `${h} giờ${m % 60 ? ` ${m % 60} phút` : ''}` : `${m} phút`; };
const plain = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
const wide = matchMedia('(min-width: 1000px)');
const ua = navigator.userAgent, ios = /iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), handheld = ios || /Android/.test(ua); // iPad tự nhận là máy Mac

const me = Date.now().toString(36) + Math.random().toString(36).slice(2);
let S = null, L = null, posAt = 0, heardAt = 0;
const site = !!window.trangWeb, net = window.trangWeb || { fetch: (...a) => fetch(...a), EventSource: window.EventSource }; // site: trang đặt trên mạng, có sẵn máy phát chạy trong trang
let web = site; // đang dùng máy phát trong trang này; false khi đang điều khiển máy khác hoặc laptop
const auto = new URLSearchParams(location.search).has('loa'); // cửa sổ do CHAY.bat mở tự nhận làm loa
let speaker = auto || site, showPair = auto;
const playingOn = () => (web ? 'Đang phát' : `Đang phát trên ${away ? nameOf(away) : 'laptop'}`);
// Safari và app trên MH chính là hai máy riêng, nên đặt tên khác nhau
$('name').value = store.get('ten') || (/iPhone/.test(ua) ? 'iPhone' : ios ? 'iPad' : /Android/.test(ua) ? 'Điện thoại Android' : site ? 'Trình duyệt máy tính' : 'Laptop') + (site && navigator.standalone === false && ios ? ' (Safari)' : '');

// ---- Nói chuyện với laptop ----
async function call(action, data = {}) {
  try {
    const r = await net.fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, id: me, ...data }) });
    if (r.status === 403) toast('Chỉ chủ máy mới điều khiển được.', 'Nhập mã PIN', pinSheet);
    return r.ok ? await r.json() : { failed: true };
  } catch { if (away && !lost) { lost = true; alertBar(); } return { failed: true }; } // máy kia không trả lời
}
const hello = async () => {
  const r = await call('hello', { name: $('name').value, speaker, auto, visible: !document.hidden, fixed: ios });
  if (r.close) { speaker = false; window.close(); }
};
const guest = () => S?.owner === false; // laptop đã đặt mã PIN mà máy này chưa nhập
let es = null, lost = false, born = null;
function connect() {
  es?.close();
  es = new net.EventSource('/events?id=' + me);
  const on = (name, fn) => es.addEventListener(name, e => { heardAt = Date.now(); if (lost) { lost = false; alertBar(); } fn(JSON.parse(e.data)); });
  es.onopen = () => { lost = false; heardAt = Date.now(); hello(); };
  es.onerror = () => { lost = true; alertBar(); if (web && S) { S.playing = false; sync(); } }; // trang web: thẻ khác vừa giành quyền thì thẻ này im
  on('lib', d => { L = d; if (S) { renderLib(); render(); } carry(); });
  on('state', d => {
    // Laptop vừa cập nhật thì trang của laptop tải lại; loa đang phát thì đợi tới lúc dừng nhạc, đang thu nhỏ thì đợi mở lên (xem onPosition trong server.js)
    const now = d.edition || d.v; born ??= now;
    if (!site && born !== now && !(speaker && d.target === me && (d.playing || document.hidden))) { location.reload(); return; }
    const first = !S;
    S = d; posAt = performance.now(); if (first) renderLib(); render(); sync(); if (first) arrive();
    const old = back && web && !S.playing && S.group.list.find(p => p.uid === back && p.online);
    if (old) goTo(old.uid);
    if (speaker && !S.target) hello(); // loa cũ đã thoát: máy này nhận lại
    // Chưa ghép iPhone thì cửa sổ loa mở sẵn mã QR, một lần
    if (showPair && S.home.code) { showPair = false; if (!S.home.paired) { setTab('connect'); $('set-home').open = true; } }
  });
  on('pos', d => { const was = S.ad + '' + S.stuck; Object.assign(S, d); posAt = performance.now(); if (S.ad + '' + S.stuck !== was) render(); });
  on('lvl', d => { level = d; needleOn(); });
  on('fade', ms => { sleepFade = ms ? { end: Date.now() + ms, ms } : null; });
  on('close', () => { if (auto) window.close(); });
  on('free', () => { speaker = false; hint = ''; }); // nhạc đã chuyển sang máy khác
  on('ping', () => {});
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hidAt = Date.now(); keepOn(); hello(); return; }
  if (Date.now() - heardAt > 20000) connect(); else hello(); // iPhone cắt mạng khi khóa máy
});

const keyOf = id => L?.queue.find(q => q.id === id)?.key;
const cur = () => { const q = L?.queue.find(q => q.id === S?.current); return q && { ...q, ...L.songs[q.key], type: q.key.split(':')[0], src: q.key.slice(q.key.indexOf(':') + 1) }; };
const active = () => speaker && S?.target === me;
const posNow = () => Math.min(S.duration || Infinity, S.position + (S.playing && !S.ad ? (performance.now() - posAt) / 1000 * S.rate : 0));

// ---- Thông báo, bảng chọn ----
let toastTimer;
function toast(text, label, fn) {
  const t = $('toast'), b = t.lastElementChild;
  t.firstElementChild.textContent = text; t.hidden = false;
  b.hidden = !label; b.textContent = label || ''; b.onclick = () => { t.hidden = true; fn(); };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, label ? 7000 : 3000);
}
const undo = text => toast(text, 'Hoàn tác', () => call('undo'));
const sheet = $('sheet');
function openSheet(...nodes) { $('sheet-in').replaceChildren(...nodes.filter(Boolean)); if (!sheet.open) sheet.showModal(); }
sheet.onclick = e => { if (e.target === sheet) sheet.close(); };
const opt = (name, text, fn, { on, sub } = {}) => {
  const b = el('button', { className: 'opt', onclick: () => { sheet.close(); fn(); } }, icon(name), el('span', { className: 'txt' }, el('b', { textContent: text }), sub && el('small', { textContent: sub })));
  if (on !== undefined) { b.role = 'radio'; b.ariaChecked = !!on; if (on) { const t = icon('check'); t.classList.add('tick'); b.append(t); } }
  return b;
};
const title = text => el('h3', { textContent: text });
function askName(heading, value, fn) {
  const input = el('input', { value, maxLength: 80, ariaLabel: heading });
  openSheet(title(heading), el('form', { onsubmit: e => { e.preventDefault(); sheet.close(); if (input.value.trim()) fn(input.value); } }, input, el('div', { className: 'acts', style: 'margin-top:12px' }, el('button', { className: 'main', textContent: 'Lưu' }), el('button', { type: 'button', textContent: 'Hủy', onclick: () => sheet.close() }))));
  input.focus(); input.select();
}

let hint = ''; // lời nhắc riêng của máy đang làm loa
function alertBar() {
  const box = $('alert'), [p, b] = box.children;
  const say = (text, label, fn) => { box.hidden = false; p.textContent = text; b.hidden = !label; b.textContent = label || ''; b.onclick = fn; };
  if (lost) return web || net.dead ? say('Trang này đang mở ở một thẻ khác.', 'Dùng ở thẻ này', net.take) : away ? say(`Chưa nối được với ${nameOf(away)}.`, 'Dùng máy này', () => goTo(null)) : say('Mất kết nối với laptop, đang thử lại.');
  if (!S) return;
  if (guest()) return say('Bạn đang là khách, thêm được bài nhưng chưa điều khiển được.', 'Nhập mã PIN', pinSheet);
  if (hint && active()) return say(hint);
  if (S.playing && S.stuck && !active()) return say('Máy đang phát cần được chạm nút phát trên khung video một lần.');
  if (!S.target) return S.canOpen ? say('Laptop chưa mở loa.', 'Mở loa', () => { call('openSpeaker'); toast('Đang mở loa trên laptop'); }) : say('Chưa có máy nào làm loa.', 'Dùng máy này', playHere);
  if (S.playing && S.muted) return say('Laptop đang tắt tiếng.', 'Bật tiếng', () => call('mute', { on: false }));
  if (S.playing && S.volume === 0) return say('Âm lượng đang ở mức 0.', 'Đặt 25%', () => call('volume', { value: 25 }));
  if (S.silent) return say('Đang phát nhưng laptop chưa ra tiếng. Thử đổi đầu ra, hoặc xem Chrome có bị tắt tiếng trong Windows không.', 'Đổi đầu ra', whereSheet);
  if (S.update) return say('Laptop có bản mới.', 'Cập nhật', restart);
  const other = web && !S.playing && S.group.list.find(p => p.playing && p.uid !== S.group.me);
  if (other) return say(`${other.name} đang phát ${other.song}.`, 'Điều khiển', () => goTo(other.uid));
  if (navigator.standalone === false && ios && !store.get('mh')) return say(site ? 'Bấm Chia sẻ, chọn Thêm vào MH chính. Trang sẽ mở như app và iPhone không tự xóa thư viện.' : 'Muốn mở như một app: bấm Chia sẻ, chọn Thêm vào MH chính.', 'Đã hiểu', () => { store.set('mh', '1'); alertBar(); });
  box.hidden = true;
}
function restart() { call('restart'); toast('Đang cập nhật, nhạc không bị ngắt'); }
function pinSheet() {
  const input = el('input', { type: 'password', inputMode: 'numeric', maxLength: 8, ariaLabel: 'Mã PIN', autocomplete: 'off' }), note = el('p', { className: 'dim', role: 'status', textContent: 'Mã do chủ laptop đặt trong mục Kết nối.' });
  openSheet(title('Nhập mã PIN'), note, el('form', { onsubmit: async e => {
    e.preventDefault();
    const r = await call('login', { pin: input.value });
    if (r.ok) { sheet.close(); toast('Đã mở khóa, máy này điều khiển được'); return; }
    note.textContent = r.wait ? `Nhập sai nhiều lần. Chờ ${r.wait} giây rồi thử lại.` : r.wrong ? 'Mã chưa đúng.' : 'Chưa gửi được, thử lại.';
    input.value = ''; input.focus();
  } }, input, el('div', { className: 'acts', style: 'margin-top:12px' }, el('button', { className: 'main', textContent: 'Mở khóa' }))));
  input.focus();
}

// ---- Các mục ----
function setTab(tab) {
  if (wide.matches && tab === 'now') tab = 'queue';
  document.body.dataset.tab = tab;
  for (const b of $('nav').children) b.toggleAttribute('aria-current', b.dataset.tab === tab);
  (wide.matches ? $('page') : window).scrollTo(0, 0);
  if (tab === 'connect') renderConnect();
}
$('nav').onclick = e => { const b = e.target.closest('button'); if (b) { if (b.dataset.tab === 'library') openList(null); setTab(b.dataset.tab); } };
$('mini-open').onclick = () => setTab('now');
wide.onchange = () => setTab(document.body.dataset.tab);

// ---- Bài hát ----
const art = key => (key?.startsWith('yt:') ? el('img', { className: 'art', alt: '', loading: 'lazy', src: `https://i.ytimg.com/vi/${key.slice(3)}/mqdefault.jpg` }) : el('span', { className: 'art' }, icon('note')));
function songRow(key, onpick, menu = {}) {
  const s = L.songs[key], q = menu.entry;
  const info = q?.error ? el('small', { className: 'bad', textContent: q.error }) : el('small', { textContent: [s.artist, menu.note || s.duration && clock(s.duration)].filter(Boolean).join(', ') });
  const li = el('li', { className: 'song' }, el('button', { className: 'song-main', onclick: onpick }, art(key), el('span', { className: 'txt' }, el('b', { textContent: s.title }), info)),
    el('button', { className: 'icon', ariaLabel: 'Lựa chọn cho bài ' + s.title, onclick: () => songMenu(key, menu) }, icon('more')));
  li.dataset.key = key; if (q) li.dataset.id = q.id;
  return li;
}
function songMenu(key, { entry, list } = {}) {
  const s = L.songs[key], yt = key.startsWith('yt:');
  openSheet(title(s.title),
    !entry && opt('play', 'Phát ngay', () => call('enqueue', { keys: [key], where: 'now' })),
    entry?.id !== S.current && opt('queue', 'Phát tiếp theo', () => { if (entry) call('move', { item: entry.id, to: after(entry.id) }); else call('enqueue', { keys: [key], where: 'next' }); toast('Sẽ phát ngay sau bài này'); }),
    !entry && opt('plus', 'Thêm vào cuối hàng chờ', () => { call('enqueue', { keys: [key] }); toast('Đã thêm vào hàng chờ'); }),
    opt('heart', s.liked ? 'Bỏ yêu thích' : 'Yêu thích', () => call('like', { key })),
    opt('list-plus', 'Thêm vào playlist', () => setTimeout(() => playlistSheet([key]))),
    yt && opt('out', 'Mở trên YouTube', () => window.open('https://www.youtube.com/watch?v=' + key.slice(3), '_blank', 'noopener')),
    entry && opt('trash', 'Xóa khỏi hàng chờ', () => { call('remove', { item: entry.id }); undo('Đã xóa khỏi hàng chờ'); }),
    list?.startsWith('p') && opt('trash', 'Xóa khỏi playlist này', () => { call('plRemove', { id: list, key }); undo('Đã xóa khỏi playlist'); }),
    !entry && yt && !list?.startsWith('p') && opt('trash', 'Xóa khỏi thư viện', () => call('forget', { key })),
    !entry && !yt && web && !list?.startsWith('p') && opt('trash', 'Xóa file khỏi máy này', () => { net.dropFile(key.slice(5)); call('forget', { key }); }));
}
const after = id => { const q = L.queue, now = q.findIndex(x => x.id === S.current), i = q.findIndex(x => x.id === id); return i < now ? now : now + 1; };
function playlistSheet(keys) {
  openSheet(title('Thêm vào playlist'),
    opt('plus', 'Tạo playlist mới', () => setTimeout(() => askName('Tên playlist', '', name => { call('plCreate', { name, keys }); toast('Đã tạo playlist ' + name); }))),
    ...L.playlists.map(p => opt('library', p.name, () => { call('plAdd', { id: p.id, keys }); toast('Đã thêm vào ' + p.name); }, { sub: `${p.keys.length} bài` })));
}

// ---- Hàng chờ và thư viện ----
let dragging = false, view = null;
const playSong = key => { call('enqueue', { keys: [key], where: 'now' }); if (guest()) toast('Đã thêm vào hàng chờ'); };
const LISTS = [['liked', 'Yêu thích', 'heart'], ['mix', 'Trộn cho bạn', 'mix'], ['top', 'Nghe nhiều', 'top'], ['recent', 'Vừa nghe', 'clock'], ['all', 'Tất cả bài hát', 'library'], ['files', 'File nhạc', 'folder']];
const total = keys => keys.reduce((t, k) => t + (L.songs[k]?.duration || 0), 0);
const count = keys => `${keys.length} bài${total(keys) >= 60 ? ', ' + span(total(keys)) : ''}`;
const empty = (text, label, fn) => el('li', { className: 'empty' }, text, label && el('br'), label && el('button', { textContent: label, onclick: fn }));

function renderLib() {
  if (!L) return;
  document.body.classList.toggle('empty-queue', !L.queue.length);
  if (!dragging) {
    $('queue').replaceChildren(...(L.queue.length ? L.queue.map(q => {
      const li = songRow(q.key, () => call('pick', { item: q.id }), { entry: q });
      const grip = el('span', { className: 'grip' }, icon('grip')); grip.onpointerdown = e => drag(e, li, q.id);
      li.prepend(grip); return li;
    }) : [empty('Hàng chờ đang trống.', 'Thêm nhạc', () => setTab('add'))]));
  }
  $('queue-sum').textContent = L.queue.length ? count(L.queue.map(q => q.key)) : '';
  for (const id of ['q-shuffle', 'q-save', 'q-clear']) $(id).disabled = L.queue.length < (id === 'q-shuffle' ? 3 : 1);
  $('week').hidden = !L.days || L.week < 60; $('week').firstChild.textContent = `7 ngày qua bạn đã nghe ${span(L.week)}`;
  const shelf = (id, name, cover, keys) => el('li', {}, el('button', { onclick: () => openList(id) }, cover, el('span', { className: 'txt' }, el('b', { textContent: name }), el('small', { textContent: count(keys) }))));
  $('lists').replaceChildren(...LISTS.map(([id, name, ic]) => shelf(id, name, el('span', { className: 'art' }, icon(ic)), L.lists[id])));
  $('playlists').replaceChildren(...(L.playlists.length ? L.playlists.map(p => shelf(p.id, p.name, art(p.keys[0]), p.keys)) : [empty('Chưa có playlist. Tạo một cái, hoặc dán link playlist YouTube ở mục Thêm nhạc.')]));
  renderHits(); renderDetail(); renderStats(); renderFound(); renderNext(); mark();
  const pick = $('alarm').elements.list, was = pick.value;
  pick.replaceChildren(...LISTS.map(([id, name]) => new Option(name, id)), ...L.playlists.map(p => new Option(p.name, p.id)));
  pick.value = was || S?.alarm.list || 'liked';
}
function mark() { // tô bài đang phát
  const key = keyOf(S?.current);
  document.querySelectorAll('.song').forEach(li => li.classList.toggle('on', li.dataset.id ? +li.dataset.id === S.current : li.dataset.key === key));
}
function renderHits() {
  const q = plain($('filter').value.trim());
  $('lists').hidden = $('own').hidden = !!q;
  const keys = q ? L.lists.all.filter(k => plain(L.songs[k].title + ' ' + L.songs[k].artist).includes(q)).slice(0, 60) : [];
  $('hits').replaceChildren(...(q && !keys.length ? [empty('Không có bài nào khớp.')] : keys.map(k => songRow(k, () => playSong(k)))));
}
$('filter').oninput = () => { renderHits(); mark(); };
const viewKeys = () => L.lists[view] || L.playlists.find(p => p.id === view)?.keys;
function openList(id) { view = id; renderDetail(); renderStats(); if (L) mark(); (wide.matches ? $('page') : window).scrollTo(0, 0); }
function renderDetail() {
  const keys = view && viewKeys();
  $('shelves').hidden = !!keys || view === 'nghe'; $('detail').hidden = !keys;
  if (!keys) return;
  const own = L.playlists.find(p => p.id === view);
  $('d-name').textContent = own?.name || LISTS.find(l => l[0] === view)[1];
  $('d-sum').textContent = count(keys);
  $('d-play').disabled = $('d-shuffle').disabled = $('d-more').disabled = !keys.length && !own;
  const none = { liked: 'Bấm hình trái tim ở bài đang phát để lưu vào đây.', files: web ? 'Thêm file MP3, M4A, FLAC có trong máy. Nhạc từ file không có quảng cáo và tắt màn hình vẫn phát.' : 'Chép file MP3, M4A, FLAC vào thư mục nhac cạnh CHAY.bat. Nhạc từ file không có quảng cáo.', top: 'Nghe vài bài, danh sách này sẽ tự đầy lên.', recent: 'Bài bạn nghe sẽ hiện ở đây.' }[view] || 'Chưa có bài nào.';
  $('d-songs').replaceChildren(...(keys.length ? keys.map(k => songRow(k, () => (guest() ? playSong(k) : playList(view, { start: k })), { list: view })) : [view === 'files' && web ? empty(none, 'Chọn file trong máy', () => $('pick').click()) : empty(none)]));
}
// Tổng kết: bảy cột là bảy ngày, cột hôm nay tô đậm; chạm cột nào hiện số của cột đó
$('week').onclick = () => openList('nghe');
$('s-back').onclick = () => openList(null);
function renderStats() {
  const on = view === 'nghe' && !!L?.days; $('stats').hidden = !on;
  if (!on) return;
  const week = L.days.slice(7), sum = days => days.reduce((t, d) => t + d[1], 0), now = sum(week), gap = now - sum(L.days.slice(0, 7)), max = Math.max(60, ...week.map(d => d[1]));
  $('s-total').textContent = span(now);
  $('s-diff').textContent = 'trong 7 ngày qua' + (now - gap < 60 ? '' : Math.abs(gap) < 60 ? ', bằng 7 ngày trước đó' : `, ${gap > 0 ? 'nhiều hơn' : 'ít hơn'} 7 ngày trước đó ${span(Math.abs(gap))}`);
  const rows = week.map(([iso, secs]) => { const [y, m, d] = iso.split('-').map(Number), t = new Date(y, m - 1, d); return { secs, name: ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][t.getDay()], full: t.toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric' }) }; });
  const brief = s => { const m = Math.round(s / 60), h = Math.floor(m / 60); return h ? `${h}g${String(m % 60).padStart(2, '0')}` : m + 'p'; };
  $('chart').replaceChildren(...rows.map((r, i) => el('button', { className: 'col' + (i === 6 ? ' today' : '') + (r.secs === max || i === 6 ? ' say' : ''), ariaLabel: `${r.full}: ${span(r.secs)}` },
    el('span', { className: 'plot' }, el('b', { textContent: brief(r.secs) }), el('i', { style: `height:${r.secs / max * 100}%` })), el('small', { textContent: i === 6 ? 'Nay' : r.name }))));
  $('s-table').replaceChildren(...rows.map(r => el('tr', {}, el('td', { textContent: r.full }), el('td', { textContent: span(r.secs) }))));
  const heard = Object.keys(L.songs).filter(k => L.songs[k].seconds >= 60).sort((a, b) => L.songs[b].seconds - L.songs[a].seconds), by = {};
  $('s-songs').replaceChildren(...heard.slice(0, 5).map(k => songRow(k, () => playSong(k), { note: 'nghe ' + span(L.songs[k].seconds) })));
  for (const k of heard) if (k.startsWith('yt:') && L.songs[k].artist) by[L.songs[k].artist] = (by[L.songs[k].artist] || 0) + L.songs[k].seconds;
  const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 5);
  $('s-artists').replaceChildren(...top.map(([name, secs]) => el('li', {}, el('b', { textContent: name }), el('span', { textContent: span(secs) }), el('i', { style: `width:${secs / top[0][1] * 100}%` }))));
}
async function playList(list, more = {}) {
  const r = await call('playList', { list, ...more });
  if (!r.empty && !r.failed) undo('Đã thay hàng chờ');
}
$('d-back').onclick = () => openList(null);
$('d-play').onclick = () => playList(view);
$('d-shuffle').onclick = () => playList(view, { shuffle: true });
$('d-more').onclick = () => {
  const id = view, keys = viewKeys(), own = L.playlists.find(p => p.id === id);
  openSheet(title($('d-name').textContent),
    opt('queue', 'Thêm tất cả vào hàng chờ', () => { call('enqueue', { keys }); toast(`Đã thêm ${keys.length} bài`); }),
    !own && opt('list-plus', 'Lưu thành playlist', () => setTimeout(() => askName('Tên playlist', $('d-name').textContent, name => call('plCreate', { name, keys })))),
    own && opt('edit', 'Đổi tên', () => setTimeout(() => askName('Tên playlist', own.name, name => call('plRename', { id, name })))),
    own && opt('trash', 'Xóa playlist', () => { call('plDelete', { id }); openList(null); undo('Đã xóa playlist ' + own.name); }));
};
$('pl-new').onclick = () => askName('Tên playlist', '', async name => { const r = await call('plCreate', { name }); if (r.playlist) openList(r.playlist); });
$('q-shuffle').onclick = $('shuffle').onclick = () => { if (L.queue.length < 3) { toast('Cần ít nhất 3 bài để xáo trộn'); return; } call('shuffle'); undo('Đã xáo trộn hàng chờ'); };
$('q-clear').onclick = () => { call('clear'); undo('Đã xóa hết hàng chờ'); };
$('q-save').onclick = () => askName('Tên playlist', '', name => { call('plCreate', { name, keys: L.queue.map(q => q.key) }); toast('Đã lưu playlist ' + name); });

function drag(e, li, item) {
  e.preventDefault(); dragging = true;
  const rows = [...$('queue').children], from = rows.indexOf(li), h = li.offsetHeight, box = wide.matches ? $('page') : document.scrollingElement, y0 = e.clientY + box.scrollTop;
  let to = from, y = e.clientY, raf;
  li.classList.add('lift'); li.setPointerCapture(e.pointerId);
  const paint = () => {
    if (y < 110) box.scrollTop -= 8; else if (y > innerHeight - 150) box.scrollTop += 8;
    const dy = y + box.scrollTop - y0;
    to = Math.max(0, Math.min(rows.length - 1, from + Math.round(dy / h)));
    rows.forEach((r, i) => { r.style.transform = r === li ? `translateY(${dy}px)` : i > from && i <= to ? `translateY(${-h}px)` : i < from && i >= to ? `translateY(${h}px)` : ''; });
    raf = requestAnimationFrame(paint);
  };
  li.onpointermove = ev => { y = ev.clientY; };
  li.onpointerup = li.onpointercancel = ev => {
    cancelAnimationFrame(raf); dragging = false; li.onpointermove = li.onpointerup = li.onpointercancel = null;
    if (ev.type === 'pointerup' && to !== from) { L.queue.splice(to, 0, ...L.queue.splice(from, 1)); call('move', { item, to }); }
    renderLib();
  };
  paint();
}

// ---- Thêm nhạc ----
let results = null; // kết quả tìm trên YouTube
$('links').oninput = () => { results = null; renderFound(); };
function renderFound() {
  const text = $('links').value.trim(), isLink = /youtu\.?be|#nhap=/i.test(text), q = plain(text);
  $('paste').hidden = !!text || !navigator.clipboard?.readText; // chỉ có ở trang https và ngay trên laptop
  const [now, end] = $('add').querySelectorAll('.acts button');
  now.lastChild.textContent = isLink || !text ? 'Phát ngay' : 'Tìm trên YouTube'; setIcon(now, isLink || !text ? 'play' : 'search');
  end.hidden = !!text && !isLink;
  if (!text || isLink) { $('found').replaceChildren(); return; }
  const mine = L.lists.all.filter(k => plain(L.songs[k].title + ' ' + L.songs[k].artist).includes(q)).slice(0, 8).map(k => songRow(k, () => playSong(k)));
  $('found').replaceChildren(...mine, ...(results || []).map(foundRow));
}
function foundRow(song) {
  const add = where => { call('addFound', { song, where }); toast(where === 'now' && !guest() ? playingOn() : 'Đã thêm vào hàng chờ'); };
  return el('li', { className: 'song' }, el('button', { className: 'song-main', onclick: () => add('now') }, art('yt:' + song.id), el('span', { className: 'txt' }, el('b', { textContent: song.title }), el('small', { textContent: [song.artist, clock(song.duration)].join(', ') }))),
    el('button', { className: 'icon', ariaLabel: 'Thêm vào hàng chờ: ' + song.title, onclick: () => add('end') }, icon('plus')));
}
$('add').onsubmit = async e => {
  e.preventDefault();
  const text = $('links').value.trim(), note = $('add-note'), where = e.submitter?.value || 'now';
  if (!text) { $('links').focus(); return; }
  if (bagIn(text)) { $('links').value = ''; renderFound(); receive(bagIn(text)); return; }
  if (!/youtu\.?be/i.test(text)) {
    if (!S.hasKey) { window.open('https://www.youtube.com/results?search_query=' + encodeURIComponent(text), '_blank', 'noopener'); note.textContent = 'Đã mở YouTube. Chép link bài hát rồi quay lại dán vào đây.'; return; }
    note.textContent = 'Đang tìm…';
    const r = await net.fetch('/tim?q=' + encodeURIComponent(text)).then(r => r.json()).catch(() => ({ error: 'Mất kết nối với laptop.' }));
    note.textContent = r.error || (r.length ? `${r.length} kết quả từ YouTube` : 'Không tìm thấy bài nào.');
    results = r.error ? null : r; renderFound(); return;
  }
  const r = await call('add', { text, where });
  if (r.failed) { note.textContent = 'Chưa gửi được. Kiểm tra kết nối rồi thử lại.'; return; }
  note.textContent = r.bad ? `${r.bad} mục không phải link YouTube nên đã bỏ qua.` : 'Dán được nhiều link một lúc, cả link playlist.';
  if (r.added) { $('links').value = ''; renderFound(); }
  if (r.list && !r.added) importList(r.list);
  else if (r.list) toast(`Đã thêm ${r.added} bài. Link này thuộc một playlist.`, 'Nhập cả playlist', () => importList(r.list));
  else if (r.added) toast(where === 'now' && !guest() ? playingOn() : `Đã thêm ${r.added} bài vào hàng chờ`);
};
$('paste').onclick = async () => {
  const text = await navigator.clipboard.readText().catch(() => '');
  if (!text) { toast('Chưa chép link nào, hoặc trình duyệt không cho dán'); return; }
  $('links').value = text; results = null; renderFound();
};
$('files').onclick = () => $('pick').click();
$('pick').onchange = async e => {
  const list = [...e.target.files], note = $('add-note'); e.target.value = '';
  if (!list.length) return;
  note.textContent = `Đang chép ${list.length} file vào máy…`;
  const r = await net.addFiles(list); await call('files');
  note.textContent = r.full ? 'Máy đã hết chỗ cho trang này. Xóa bớt file rồi thêm tiếp.' : r.failed ? 'Trình duyệt không cho lưu file này. Thử đóng trang rồi mở lại.' : r.added < list.length ? `${list.length - r.added} file không phải nhạc nên đã bỏ qua.` : '';
  if (r.added) { toast(`Đã thêm ${r.added} bài`); setTab('library'); openList('files'); }
};
async function importList(list) {
  const note = $('add-note'); note.textContent = 'Đang đọc playlist từ YouTube…';
  try {
    const ids = await readPlaylist(list), r = await call('importList', { ids, list });
    if (!r.playlist) throw new Error();
    note.textContent = `Đã nhập ${r.added} bài.`; $('links').value = ''; setTab('library'); openList(r.playlist);
  } catch { note.textContent = 'Không đọc được playlist này. Playlist phải ở chế độ công khai hoặc không công khai, không phải riêng tư.'; }
}

// ---- Mặt máy ----
const LOOPS = { all: ['loop', 'Đang lặp cả hàng chờ', 'one'], one: ['loop1', 'Đang lặp một bài', 'off'], off: ['loop', 'Không lặp', 'all'] };
const outName = n => { const [, a, b] = /^(.*?)\s*\((.*)\)$/.exec(n || '') || [, n || '', '']; return { name: /headphone|headset|earphone/i.test(a) ? 'Tai nghe' : /^speakers?$/i.test(a) ? 'Loa' : a, sub: b, icon: /headphone|headset|earphone/i.test(a) ? 'headphones' : 'volume' }; };
const output = () => outName(S.outputs?.find(o => o.id === S.output)?.name);
let shownKey = null;
function render() {
  if (!L) return;
  const c = cur(), t = S.devices.find(d => d.id === S.target), b = document.body.classList;
  if (shownKey !== c?.key) {
    shownKey = c?.key;
    for (const id of ['cover', 'thumb', 'mini-art']) $(id).replaceChildren(art(c?.key));
    if (!c) $('cover').replaceChildren(el('button', { className: 'main', onclick: () => setTab('add') }, icon('plus'), 'Thêm nhạc'));
    $('glow').style.backgroundImage = c?.type === 'yt' ? `url(https://i.ytimg.com/vi/${c.src}/mqdefault.jpg)` : '';
  }
  $('title').textContent = $('mini-title').textContent = c ? c.title : 'Chưa có bài nào';
  $('artist').textContent = $('mini-artist').textContent = !c ? 'Thêm nhạc để bắt đầu' : S.ad ? 'YouTube đang chiếu quảng cáo' : c.artist;
  document.title = 'Trình phát nhạc' + (c && S.playing ? ': ' + c.title : '');
  for (const id of ['toggle', 'mini-toggle']) { setIcon($(id), S.playing ? 'pause' : 'play'); $(id).ariaLabel = S.playing ? 'Tạm dừng' : 'Phát'; }
  $('like').ariaPressed = !!c?.liked; $('like').disabled = $('more').disabled = !c;
  const [ic, say] = LOOPS[S.loop]; setIcon($('loop'), ic); $('loop').ariaLabel = say; $('loop').ariaPressed = S.loop !== 'off';
  b.toggle('fixed-vol', !!t?.fixed); b.toggle('guest', guest()); b.toggle('yt', active() && c?.type === 'yt'); b.toggle('web', web); b.toggle('far', !!away); b.toggle('no-vu', !!away || !S.laptop || !S.outputs); b.toggle('quiet', !S.playing || S.muted);
  $('where-text').textContent = away ? nameOf(away) + (S.laptop && S.outputs ? ', ' + output().name : '') : t ? (S.laptop && S.outputs ? `${t.name}, ${output().name}` : t.name) : 'Chưa có loa';
  setIcon($('where'), t && !t.local ? 'phone' : S.laptop && S.outputs ? output().icon : 'volume');
  $('vu-name').textContent = S.outputs ? output().name : '';
  if (!held.volume) paintVolume(S.volume);
  const left = S.sleep?.at && Math.max(1, Math.round((S.sleep.at - Date.now()) / 60000));
  const tool = (id, on, text) => { $(id).classList.toggle('on', !!on); $(id).lastElementChild.textContent = text; };
  tool('t-sleep', S.sleep, S.sleep ? (S.sleep.song ? 'Hết bài' : `${left} phút`) : 'Hẹn giờ');
  tool('t-speed', S.rate !== 1, S.rate === 1 ? 'Tốc độ' : String(S.rate).replace('.', ',') + '×');
  tool('t-ab', S.ab, !S.ab ? 'Lặp đoạn' : S.ab[1] ? `${clock(S.ab[0])}–${clock(S.ab[1])}` : 'Chốt điểm cuối');
  alertBar(); renderNext(); mark(); paintSeek(); syncLock(); desk();
  if (document.body.dataset.tab === 'connect') renderConnect();
}
function renderNext() {
  if (!S || !L) return;
  const i = L.queue.findIndex(q => q.id === S.current), next = L.queue.slice(i + 1, i + 5);
  $('upnext').hidden = !next.length;
  $('upnext').lastElementChild.replaceChildren(...next.map(q => songRow(q.key, () => call('pick', { item: q.id }), { entry: q })));
}
function paintVolume(v) {
  $('volume').value = v; $('vol-slide').style.setProperty('--p', v + '%');
  for (const lay of $('vol-slide').querySelectorAll('.lay')) { lay.firstChild.textContent = S.muted ? 'Đang tắt tiếng' : S.laptop ? 'Âm lượng laptop' : 'Âm lượng'; lay.lastChild.textContent = v; }
  $('vu-note').textContent = S.muted ? 'Đang tắt tiếng' : v + '%';
}
function paintSeek() {
  if (!S || held.seek) return;
  const p = posNow(), d = S.duration;
  $('seek').max = Math.floor(d); $('seek').value = p; $('seek').ariaValueText = clock(p);
  $('at').textContent = clock(p); $('total').textContent = clock(d);
  $('seek-slide').style.setProperty('--p', (d ? p / d * 100 : 0) + '%'); $('mini-bar').style.width = (d ? p / d * 100 : 0) + '%';
  const m = $('ab-mark'); m.hidden = !S.ab || !d;
  if (!m.hidden) { m.style.left = S.ab[0] / d * 100 + '%'; m.style.width = Math.max(.6, ((S.ab[1] || p) - S.ab[0]) / d * 100) + '%'; }
}
setInterval(() => { if (!document.hidden) paintSeek(); }, 250);

// Thanh trượt: chạm đâu cũng kéo được. Âm lượng kéo tương đối để không bị nhảy to đột ngột
const held = {};
function slide(box, input, { relative, move, end }) {
  let x0, v0, moved;
  const val = e => { const r = box.getBoundingClientRect(), max = +input.max; return Math.max(0, Math.min(max, relative ? v0 + (e.clientX - x0) / r.width * max : (e.clientX - r.left) / r.width * max)); };
  box.onpointerdown = e => { if (e.button) return; box.setPointerCapture(e.pointerId); held[input.id] = true; box.classList.add('held'); x0 = e.clientX; v0 = +input.value; moved = !relative; if (moved) move(val(e)); };
  box.onpointermove = e => { if (held[input.id] && (moved ||= Math.abs(e.clientX - x0) > 4)) move(val(e)); };
  box.onpointerup = e => { if (!held[input.id]) return; if (moved) end(val(e)); done(); };
  box.onpointercancel = () => done();
  const done = () => { box.classList.remove('held'); setTimeout(() => { held[input.id] = false; }, 400); };
  input.oninput = () => { move(+input.value); end(+input.value); }; // bàn phím
}
let volSent = 0, volTimer;
const sendVolume = v => { clearTimeout(volTimer); const wait = (away ? 250 : 60) - (Date.now() - volSent); volTimer = setTimeout(() => { volSent = Date.now(); call('volume', { value: Math.round(v) }); }, Math.max(0, wait)); };
slide($('vol-slide'), $('volume'), { relative: true, move: v => { v = Math.min(S.limit, Math.round(v)); paintVolume(v); sendVolume(v); }, end: sendVolume });
slide($('seek-slide'), $('seek'), {
  move: v => { $('at').textContent = clock(v); $('seek').value = v; $('seek-slide').style.setProperty('--p', v / (S.duration || 1) * 100 + '%'); },
  end: v => { S.position = v; posAt = performance.now(); call('seek', { to: v }); },
});
$('up').onclick = () => call('volumeBy', { by: 5 });
$('down').onclick = () => call('volumeBy', { by: -5 });
$('toggle').onclick = $('mini-toggle').onclick = () => { if (!L.queue.length) { setTab('add'); return; } call(S.playing ? 'pause' : 'play'); };
$('next').onclick = () => call('next');
$('prev').onclick = () => call('prev');
$('loop').onclick = () => { const next = LOOPS[S.loop][2]; call('loop', { mode: next }); toast(LOOPS[next][1]); };
$('like').onclick = () => call('like');
$('more').onclick = () => { const c = cur(); if (c) songMenu(c.key, { entry: L.queue.find(q => q.id === c.id) }); };
$('t-sleep').onclick = () => openSheet(title('Hẹn giờ tắt nhạc'), el('p', { className: 'dim', textContent: 'Nhạc nhỏ dần trong 20 giây cuối rồi dừng.' }), ...[15, 30, 45, 60, 90].map(m => opt('moon', `${m} phút`, () => call('sleep', { minutes: m }))), opt('note', 'Khi hết bài này', () => call('sleep', { song: true })), S.sleep && opt('close', 'Bỏ hẹn giờ', () => call('sleep')));
$('t-speed').onclick = () => openSheet(title('Tốc độ phát'), ...[.5, .75, 1, 1.25, 1.5, 2].map(v => opt('speed', v === 1 ? 'Bình thường' : String(v).replace('.', ',') + '×', () => call('rate', { value: v }), { on: S.rate === v })));
$('t-ab').onclick = () => {
  if (!S.ab) { call('ab', { a: posNow() }); toast('Đã đặt điểm đầu. Tới cuối đoạn thì bấm lần nữa.'); } else if (!S.ab[1]) { if (posNow() < S.ab[0] + 2) toast('Đoạn lặp cần dài ít nhất 2 giây'); else call('ab', { a: S.ab[0], b: posNow() }); } else call('ab');
};

// Vuốt ngang để chuyển bài, như lật đĩa. Chỉ nhận ngón tay, chuột đã có nút
function swipe(box, slip, up) {
  let x0 = null, y0, dx = 0, done = false;
  const move = (x, ease) => { slip.style.transition = ease ? 'transform .18s, opacity .18s' : 'none'; slip.style.transform = x ? `translateX(${x}px)` : ''; slip.style.opacity = x ? Math.max(.25, 1 - Math.abs(x) / 260) : ''; };
  box.addEventListener('pointerdown', e => { done = false; if (e.pointerType === 'mouse' || guest() || e.target.closest('.icon, .slide')) return; x0 = e.clientX; y0 = e.clientY; dx = 0; });
  box.addEventListener('pointermove', e => { if (x0 === null) return; dx = e.clientX - x0; if (Math.abs(dx) > 10) { done = true; move(dx); } });
  box.addEventListener('pointerup', e => {
    if (x0 === null) return;
    x0 = null;
    if (up && y0 - e.clientY > 30 && Math.abs(dx) < 40) { done = true; move(0); up(); return; }
    if (Math.abs(dx) < 70) { move(0, true); return; }
    const way = Math.sign(dx); // bài cũ trượt ra, bài mới trượt vào từ phía kia
    move(way * 240, true); call(way < 0 ? 'next' : 'prev');
    setTimeout(() => { move(-way * 120); requestAnimationFrame(() => requestAnimationFrame(() => move(0, true))); }, 190);
  });
  box.addEventListener('pointercancel', () => { x0 = null; move(0, true); });
  box.addEventListener('click', e => { if (done) { e.preventDefault(); e.stopPropagation(); done = false; } }, true);
}
for (const id of ['vu', 'track', 'cover']) swipe($(id), id === 'cover' ? $('cover') : $('track'));
swipe($('mini'), $('mini-open'), () => setTab('now'));

// ---- Màn hình để bàn: đồng hồ lớn và nút to, tự bật khi xoay ngang điện thoại ----
const lying = matchMedia('(orientation: landscape) and (max-height: 520px) and (pointer: coarse)');
let deskOn = null, awake = null, film = null; // null: theo chiều cầm máy
const isDesk = () => !!S && (web || !active()) && (deskOn ?? lying.matches);
function desk() {
  const on = isDesk(), was = document.body.classList.contains('desk');
  document.body.classList.toggle('desk', on);
  $('desk').hidden = active() && !web; // máy đang phát phải để khung video hiện ra
  setIcon($('desk'), on ? 'close' : 'desk'); $('desk').ariaLabel = on ? 'Thoát màn hình để bàn' : 'Màn hình để bàn';
  if (on) tick(); else $('now').style.translate = '';
  if (on !== was) stayAwake(on);
}
$('desk').onclick = () => { deskOn = !isDesk(); if (deskOn === lying.matches) deskOn = null; desk(); if (isDesk()) stayAwake(true); };
lying.onchange = () => { deskOn = null; desk(); };
// Trang http không dùng được wakeLock, nên iPhone giữ sáng nhờ một video đen có tiếng im lặng. Không đặt loop: video lặp thì iOS vẫn tắt màn hình
async function stayAwake(on) {
  if (navigator.wakeLock) {
    if (!on) { awake?.release(); awake = null; } else if (!awake || awake.released) awake = await navigator.wakeLock.request('screen').catch(() => null);
    return;
  }
  if (!film) {
    film = el('video', { src: 'web/giu-sang.mp4', ontimeupdate() { if (film.currentTime > 8) film.currentTime = 1; } });
    film.setAttribute('playsinline', '');
  }
  if (on) film.play().catch(() => {}); else film.pause();
}
document.addEventListener('click', () => { if (isDesk()) stayAwake(true); }); // xoay máy không tính là chạm, nên bật ở lần chạm kế tiếp
function tick() {
  if (!isDesk()) return;
  const t = new Date(), a = S.alarm, [big, small] = $('clock').children;
  big.textContent = `${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}`;
  small.textContent = t.toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long' }) + (S.sleep?.at ? `, tắt nhạc sau ${Math.max(1, Math.round((S.sleep.at - t) / 60000))} phút` : a.on ? `, báo thức ${a.time}` : '');
  $('now').style.translate = `${t.getMinutes() % 5 * 2 - 4}px ${t.getMinutes() % 3 * 2 - 2}px`; // xê dịch vài điểm ảnh mỗi phút để không lưu bóng trên màn OLED
}
setInterval(tick, 5000);

// Đồng hồ kim: mức âm thanh thật Windows đang đưa ra loa
let level = 0, shown = 0, spinning = false;
{
  const at = v => 10 ** (v / 20) / 10 ** (3 / 20), xy = (d, r) => { const a = (-48 + 96 * d) * Math.PI / 180; return `${(180 + r * Math.sin(a)).toFixed(1)} ${(196 - r * Math.cos(a)).toFixed(1)}`; };
  const labels = [-20, -10, -7, -5, -3, -1, 0, 3];
  const tick = v => { const d = at(v), big = labels.includes(v), [x, y] = xy(d, 166).split(' '); return `<path class="${v > 0 ? 'red' : ''}" style="stroke-width:${big ? 2 : 1.2}" d="M${xy(d, 146)}L${xy(d, big ? 157 : 152)}"/>` + (big ? `<text class="${v > 0 ? 'over' : ''}" x="${x}" y="${+y + 3}" text-anchor="middle">${v > 0 ? '+' + v : Math.abs(v)}</text>` : ''); };
  $('vu-scale').innerHTML = `<path d="M${xy(0, 146)}A146 146 0 0 1 ${xy(at(0), 146)}"/><path class="red" d="M${xy(at(0), 144)}A144 144 0 0 1 ${xy(1, 144)}"/>` + [-20, -10, -7, -5, -4, -3, -2, -1, 0, 1, 2, 3].map(tick).join('');
}
const turn = () => $('needle').setAttribute('transform', `rotate(${(-48 + 96 * Math.min(1.02, shown)).toFixed(2)} 180 196)`);
function needleOn() { if (!spinning && !document.hidden) { spinning = true; requestAnimationFrame(swing); } }
function swing() {
  const goal = S?.playing && !S.muted ? level * 1.1 : 0; // nhạc bình thường dao động quanh -7 đến 0
  shown += (goal - shown) * (goal > shown ? .16 : .07); turn();
  if (goal || shown > .002) requestAnimationFrame(swing); else { shown = 0; turn(); spinning = false; }
}
turn();

// ---- Chọn loa ----
function speakerRows() {
  const list = S.devices.filter(d => d.speaker);
  return list.length ? list.map(d => opt(d.local ? 'laptop' : 'phone', d.name + (d.id === me ? ' (máy này)' : ''), () => call('target', { device: d.id }), { on: d.id === S.target })) : [el('p', { className: 'dim', textContent: 'Chưa có máy nào mở loa.' })];
}
const outputRows = () => (S.outputs || []).map(o => { const n = outName(o.name); return opt(n.icon, n.name, () => call('output', { output: o.id }), { on: o.id === S.output, sub: n.sub }); });
const canOpen = () => S.canOpen && !S.devices.some(d => d.local && d.speaker);
const thisName = () => (/iPhone/.test(ua) ? 'iPhone này' : ios ? 'iPad này' : 'Máy này');
async function playHere() {
  if (active()) { speaker = false; hint = ''; await hello(); return; }
  speaker = true; hint = ''; hush.pause(); startYT();
  // iOS chỉ cho phát tiếng từ một lần chạm, nên mở khóa trình phát file ngay trong lần chạm này
  if (audio.paused) { loaded = null; audio.src = 'web/im-lang.wav'; audio.play().then(() => { if (loaded === null || cur()?.type !== 'file') audio.pause(); }).catch(() => {}); }
  setTab('now'); // để thấy khung video
  await hello(); call('target', { device: me });
}
// ---- Nhóm máy: chọn máy phát, chuyển nhạc qua lại ----
let away = null, back = site && store.get('dieu-khien'); // away: máy đang điều khiển, null là máy này; back: máy điều khiển ở lần mở trước
setTimeout(() => { back = null; }, 8000);
const nameOf = uid => net.group().list.find(p => p.uid === uid)?.name || 'máy kia';
function goTo(uid) {
  away = uid; back = null; net.to(uid); web = !uid; speaker = web; hint = ''; born = null; lost = false;
  store.set('dieu-khien', uid || '');
  connect();
}
async function playOn(uid) { // đang phát thì chuyển nhạc sang máy đó, nghe tiếp đúng chỗ; đang dừng thì chỉ chuyển sang điều khiển
  const from = away, c = S.playing && cur(), keys = L.queue.map(q => q.key).filter(k => k.startsWith('yt:'));
  const data = c?.type === 'yt' && { songs: keys.map(k => { const s = L.songs[k]; return [k.slice(3), s.title, s.artist, s.duration]; }), now: c.src, position: posNow(), go: true };
  if (S.playing && uid && (data || !from)) await call('pause');
  goTo(uid);
  if (!data) { if (uid) toast(c ? 'Bài này là file trên máy cũ, không chuyển đi được' : `Đang điều khiển ${nameOf(uid)}`); return; }
  const done = call('take', data); // về máy này thì phát ngay trong lần chạm, iPhone mới cho ra tiếng
  if (!uid) net.ask(from, 'pause').catch(() => {});
  toast((await done).failed ? 'Chưa chuyển được, thử lại' : `Đã chuyển sang ${uid ? nameOf(uid) : 'máy này'}`);
}
if (site) net.home = () => goTo(null);
const openGroup = () => { setTab('connect'); $('set-group').open = true; };
const doing = p => (p.playing ? 'Đang phát: ' + p.song : p.away ? 'Đang điều khiển máy khác' : p.online ? 'Đang mở' : 'Chưa mở');
function siteSheet() {
  const g = net.group(), here = away && S.playing;
  openSheet(title('Phát ở đâu'),
    opt(handheld ? 'phone' : 'laptop', thisName(), () => { if (away) playOn(null); }, { on: !away, sub: here ? `Nghe tiếp ở đây, ${nameOf(away)} dừng` : '' }),
    ...g.list.filter(p => p.uid !== g.me).map(p => Object.assign(opt(p.kind === 'phone' ? 'phone' : 'laptop', p.name, () => { if (p.uid !== away) playOn(p.uid); }, { on: p.uid === away, sub: p.online && !p.playing && S.playing && p.uid !== away ? 'Chuyển nhạc đang nghe sang đây' : doing(p) }), { disabled: !p.online })),
    here && opt('close', `Thôi điều khiển ${nameOf(away)}`, () => goTo(null), { sub: 'Nhạc ở đó vẫn phát tiếp' }),
    !g.on && opt('plus', 'Nối máy khác', openGroup, { sub: 'Để phát và điều khiển trên máy đó' }),
    !g.on && S.other && opt('laptop', 'Laptop ở nhà', () => window.open(S.other, '_blank', 'noopener'), { sub: 'Cần cùng Wi-Fi và laptop đang bật' }),
    away && S.outputs && title('Đầu ra của laptop'), ...(away ? outputRows() : []), away && S.outputs && opt(S.muted ? 'volume' : 'mute', S.muted ? 'Bật lại tiếng laptop' : 'Tắt tiếng laptop', () => call('mute', { on: !S.muted })));
}
function whereSheet() {
  if (site) { siteSheet(); return; }
  // cửa sổ laptop mới nhất, phòng khi cửa sổ cũ vừa tải lại còn trong danh sách
  const there = S.devices.findLast(d => d.local && d.speaker), others = S.devices.filter(d => d.speaker && !d.local && d.id !== me), mine = S.devices.find(d => d.id === me);
  openSheet(title('Phát ở đâu'),
    (there || S.canOpen) && opt('laptop', 'Laptop', () => { if (there) call('target', { device: there.id }); else { call('openSpeaker'); toast('Đang mở loa trên laptop'); } }, { on: !!there && there.id === S.target, sub: there ? S.outputs && output().name : 'Sẽ mở cửa sổ loa' }),
    !mine?.local && opt('phone', thisName(), playHere, { on: active(), sub: ios ? 'Bài YouTube cần giữ màn hình mở' : '' }),
    ...others.map(d => opt('phone', d.name, () => call('target', { device: d.id }), { on: d.id === S.target })),
    S.outputs && title('Đầu ra của laptop'), ...outputRows(), S.outputs && opt(S.muted ? 'volume' : 'mute', S.muted ? 'Bật lại tiếng laptop' : 'Tắt tiếng laptop', () => call('mute', { on: !S.muted })));
}
$('where').onclick = () => { if (S && !guest()) whereSheet(); };

// ---- Mục Kết nối ----
const drawn = {};
function qr(id, text) {
  if (drawn[id] === text || !text) return;
  if (!window.qrcode) { if (!drawn.lib) { drawn.lib = true; document.head.append(el('script', { src: 'web/qr.js', onload: renderConnect })); } return; }
  drawn[id] = text;
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  $(id).innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}
async function copy(text) {
  if (await navigator.clipboard?.writeText(text).then(() => true, () => false)) { toast('Đã chép link'); return; }
  const box = el('textarea', { value: text, style: 'position:fixed;opacity:0' });
  document.body.append(box); box.select(); box.setSelectionRange(0, text.length);
  const ok = document.execCommand('copy'); box.remove(); // trang http không dùng được navigator.clipboard
  toast(ok ? 'Đã chép link' : 'Chưa chép được, hãy giữ vào link để chép');
}
const copyRow = (name, link) => el('div', { className: 'copy' }, name && el('span', { textContent: name }), el('code', { textContent: link }), el('button', { className: 'icon', ariaLabel: 'Chép link ' + (name || ''), onclick: () => copy(link) }, icon('copy')));
// ---- Chép thư viện sang nơi khác bằng một link: laptop ở nhà, trang web, máy khác ----
const bagIn = text => /#nhap=([\w-]+)/.exec(text)?.[1], tail = code => code.length + code.slice(-16);
const AT_HOME = /^http:\/\/([\w-]+\.local|(10|192\.168|172\.(1[6-9]|2\d|3[01]))(\.\d+)+)(:\d+)?\/$/; // link có thể do người khác gửi: chỉ nhận địa chỉ laptop trong mạng nhà
const myUrl = () => (site ? location.origin + location.pathname : S.urls[0] + '/');
async function pack() {
  const ids = keys => keys.filter(k => k.startsWith('yt:')).map(k => k.slice(3)); // file nhạc không chép theo link được
  const data = { songs: ids(L.lists.all).map(id => { const s = L.songs['yt:' + id]; return [id, s.title, s.artist, s.duration, s.liked ? 1 : 0]; }), playlists: L.playlists.map(p => [p.name, ids(p.keys)]), queue: ids(L.queue.map(q => q.key)), home: site ? S.other : myUrl() };
  const zip = await new Response(new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
  return btoa(Array.from(new Uint8Array(zip), b => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function unpack(code) {
  const zip = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  return new Response(new Blob([zip]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).json();
}
async function receive(code) {
  let data;
  try { data = await unpack(code); if (!Array.isArray(data.songs)) throw 0; } catch { toast('Link thư viện bị thiếu hoặc hỏng, hãy chép lại'); return; }
  store.set('nhap', tail(code)); // mở lại đúng link này thì không hỏi nữa
  openSheet(title('Chép thư viện vào đây?'), el('p', { className: 'dim', textContent: `${data.songs.length} bài${data.playlists?.length ? `, ${data.playlists.length} playlist` : ''}. Bài đang có ở đây vẫn giữ nguyên.` }),
    opt('library', 'Chép vào', async () => { const r = await call('merge', data); if (site && AT_HOME.test(data.home)) call('other', { url: data.home }); toast(r.failed ? 'Chưa chép được, thử lại' : r.added ? `Đã thêm ${r.added} bài` : 'Ở đây đã có đủ các bài này'); if (r.added) { openList(null); setTab('library'); } }), opt('close', 'Bỏ qua', () => {}));
}
const arrive = () => { const code = bagIn(location.hash); if (code && store.get('nhap') !== tail(code)) receive(code); };
addEventListener('hashchange', arrive);
// Thêm vào MH chính thì iPhone cấp cho app một bộ nhớ trống. Giữ thư viện ngay trong địa chỉ trang để app mới mở ra vẫn có đủ bài
let carryTimer;
function carry() {
  renderCopy();
  if (!web || !ios || navigator.standalone !== false || !L.lists.all.length) return;
  clearTimeout(carryTimer);
  carryTimer = setTimeout(async () => { if (bagIn(location.hash) && store.get('nhap') !== tail(bagIn(location.hash))) return; const code = await pack(); store.set('nhap', tail(code)); history.replaceState(null, '', '#nhap=' + code); }, 1000);
}
async function renderCopy() {
  if (!S || !L || !$('set-copy').open) return;
  const code = await pack(), go = $('copy-go');
  go.hidden = !S.other; go.href = S.other + '#nhap=' + code; go.textContent = site ? 'Chép sang laptop ở nhà' : 'Mở trang web với thư viện này';
  const share = ios && navigator.share, url = (site ? myUrl() : S.other) + '#nhap=' + code, link = $('copy-link');
  link.hidden = !site && !S.other; link.textContent = share ? 'Gửi link thư viện' : 'Chép link thư viện'; link.onclick = () => (share ? navigator.share({ url }).catch(() => {}) : copy(url));
}

const DAYS = [[1, 'T2'], [2, 'T3'], [3, 'T4'], [4, 'T5'], [5, 'T6'], [6, 'T7'], [0, 'CN']];
document.querySelector('.days').append(...DAYS.map(([d, name]) => el('label', {}, el('input', { type: 'checkbox', name: 'day', value: d }), el('span', { textContent: name }))));
const note = (id, text) => { $(id).querySelector('small').textContent = text; };
document.querySelectorAll('.set').forEach(d => d.addEventListener('toggle', () => {
  if (!d.open) return;
  renderConnect(); renderCopy();
  const box = d.getBoundingClientRect(); // phần vừa mở bị che thì đưa tiêu đề lên đầu màn hình
  if (box.top < 0 || box.bottom > innerHeight - 140) d.firstElementChild.scrollIntoView({ block: 'start' });
}));
const setIf = (input, key, v) => { if (document.activeElement !== input) input[key] = v; };
function renderConnect() {
  if (!S || !L) return;
  const h = S.home, a = S.alarm, last = S.edition, urls = site ? [myUrl()] : S.urls; // laptop chưa mở lại CHAY.bat thì chưa có các mục mới
  note('set-home', h.error ? 'Chưa chạy được' : h.paired ? 'Đã ghép với app Nhà' : 'Chưa ghép, làm một lần');
  note('set-watch', 'Chọn bài và xoay núm chỉnh tiếng'); $('set-watch').hidden = !last;
  note('set-lock', locked ? 'Đang bật' : 'Đang tắt');
  note('set-share', 'Bấm Chia sẻ là phát trên laptop');
  note('set-where', $('where-text').textContent);
  note('set-sound', S.outputs ? output().name + (S.limit < 100 ? `, không quá ${S.limit}%` : '') : '');
  note('set-alarm', a.on ? `${a.time}, ${a.days.length === 7 ? 'mỗi ngày' : DAYS.filter(d => a.days.includes(d[0])).map(d => d[1]).join(' ')}` : 'Đang tắt');
  note('set-url', urls[0].replace(/^https?:\/\/|\/$/g, ''));
  renderGroup();
  note('set-copy', site ? 'Sang máy khác bằng một link' : S.other ? S.other.replace(/^https?:\/\/|\/$/g, '') : 'Nghe ở đâu cũng được, không cần laptop bật'); $('set-copy').hidden = S.other === undefined || !!machines()?.on; setIf($('other').elements.url, 'value', S.other || '');
  note('set-pin', S.pin ? 'Đang bật, khách chỉ thêm được bài' : 'Đang tắt'); $('set-pin').hidden = !last;
  note('set-laptop', S.update ? 'Có bản mới' : S.autorun ? 'Tự chạy khi mở laptop' : 'Tự chạy, không ngủ, tắt trình phát');
  note('set-key', S.hasKey ? 'Gõ tên bài ở mục Thêm nhạc' : 'Chưa có khóa YouTube');
  $('pin').querySelector('button').textContent = S.pin ? 'Đổi mã' : 'Đặt mã'; $('pin-off').hidden = !S.pin;
  $('autorun-row').hidden = !last || S.autorun === null; $('autorun').checked = !!S.autorun;
  $('restart').hidden = !last || !S.canOpen; $('restart').textContent = S.update ? 'Cập nhật bản mới' : 'Khởi động lại'; $('quit').hidden = !last;
  $('home-new').hidden = !h.code || h.paired; $('home-done').hidden = !h.paired; $('home-error').hidden = !h.error;
  $('home-code').textContent = h.code || ''; qr('home-qr', h.uri); qr('url-qr', urls[1] || urls[0]);
  $('set-lock').hidden = active() || wide.matches || !('mediaSession' in navigator); $('lock').checked = locked;
  $('speakers').replaceChildren(...speakerRows());
  $('use-me').textContent = active() ? 'Ngừng phát trên máy này' : 'Phát trên máy này'; $('open-speaker').hidden = !canOpen();
  $('set-sound').hidden = !S.outputs; $('outputs').replaceChildren(...outputRows());
  setIf($('limit'), 'value', S.limit); $('limit-now').textContent = S.limit + '%';
  $('fade').checked = S.fade; $('awake').checked = S.awake;
  const f = $('alarm').elements;
  f.on.checked = a.on; setIf(f.time, 'value', a.time); setIf(f.list, 'value', a.list); setIf(f.volume, 'value', a.volume); $('alarm-vol').textContent = a.volume + '%';
  for (const d of f.day) d.checked = a.days.includes(+d.value);
  $('urls').replaceChildren(...urls.map(u => el('li', {}, el('b', { textContent: u }))));
  const base = `${S.urls[0]}/dk/${S.key}/`;
  if (drawn.base !== base) {
    drawn.base = base;
    $('w-link').replaceChildren(copyRow('', `${S.urls[0]}/w?k=${S.key}`)); $('w-list').replaceChildren(copyRow('', base + 'danh-sach')); $('w-open').replaceChildren(copyRow('', base + 'mo?ten='));
    $('share-link').replaceChildren(copyRow('', base + 'them?link='));
    $('commands').replaceChildren(...[['Phát, dừng', 'phat-dung'], ['Bài sau', 'bai-sau'], ['Bài trước', 'bai-truoc'], ['Tăng tiếng', 'tang'], ['Giảm tiếng', 'giam'], ['Tắt tiếng', 'tat-tieng'], ['Đặt mức', 'am-luong?muc='], ['Yêu thích', 'thich'], ['Tắt sau 30’', 'ngu?phut=30'], ['Đang phát gì', 'dang-phat']].map(([n, c]) => copyRow(n, base + c)));
  }
}
// Nhóm máy: trên trang web luôn là máy phát trong trang này, kể cả khi đang điều khiển máy khác
const machines = () => (site ? net.group() : S.group), own = (action, data) => (site ? net.here(action, data) : call(action, data)).catch(() => ({ failed: true }));
function renderGroup() {
  const g = machines(), others = g?.list.filter(p => p.uid !== g.me) || [];
  $('set-group').hidden = !g; // laptop bản cũ, hoặc khách chưa nhập mã PIN
  if (!g) return;
  note('set-group', g.code ? 'Đang chờ nhập mã' : !g.on ? 'Phát và điều khiển qua lại' : others.length ? `${others.filter(p => p.online).length} trên ${others.length} máy khác đang mở` : 'Chưa có máy nào khác');
  $('g-off').hidden = g.on || !!g.code; $('g-wait').hidden = !g.code; $('g-on').hidden = !g.on;
  $('g-problem').textContent = g.problem; $('g-code').textContent = g.code ? g.code.slice(0, 3) + ' ' + g.code.slice(3) : '';
  $('g-join').textContent = site ? 'Nối máy này' : 'Nối laptop này'; setIf($('g-name'), 'value', g.name || '');
  $('g-list').replaceChildren(...g.list.map(p => {
    const mine = p.uid === g.me, info = [icon(p.kind === 'phone' ? 'phone' : 'laptop'), el('span', { className: 'txt' }, el('b', { textContent: p.name + (mine && site ? ' (máy này)' : '') }), el('small', { textContent: mine && !p.playing ? 'Đang mở' : doing(p) }))];
    return el('li', { className: 'song' + (p.online ? '' : ' off') }, site && !mine && p.online ? el('button', { className: 'song-main', onclick: () => { if (p.uid !== away) playOn(p.uid); setTab('now'); } }, ...info) : el('div', { className: 'song-main' }, ...info),
      !mine && el('button', { className: 'icon', ariaLabel: `Gỡ ${p.name} khỏi nhóm`, onclick: () => openSheet(title(`Gỡ ${p.name}?`), el('p', { className: 'dim', textContent: 'Máy đó không còn thấy và điều khiển các máy khác. Muốn dùng lại thì ghép bằng mã mới.' }), opt('trash', 'Gỡ khỏi nhóm', async () => { const r = await own('groupRemove', { uid: p.uid }); toast(r.failed ? 'Chưa gỡ được, thử lại' : `Đã gỡ ${p.name}`); }), opt('close', 'Thôi', () => {})) }, icon('trash')));
  }));
}
$('g-join').onclick = async e => { e.target.disabled = true; await own('groupJoin', site ? { name: $('name').value, kind: handheld ? 'phone' : 'laptop' } : { name: 'Laptop', kind: 'laptop' }); setTimeout(() => { e.target.disabled = false; }, 1500); };
$('g-cancel').onclick = () => own('groupCancel');
$('g-add').onsubmit = async e => {
  e.preventDefault();
  const f = e.target.elements.code, r = await own('groupPair', { code: f.value });
  if (r.ok) f.value = '';
  toast(r.ok ? `Đã thêm ${r.name}` : r.bad ? 'Mã gồm 6 số' : r.wrong ? 'Mã không đúng hoặc đã hết hạn. Xem lại mã trên máy kia.' : 'Chưa kết nối được, thử lại');
};
$('g-name').onchange = e => { own('groupName', { name: e.target.value }); if (site) { $('name').value = e.target.value; store.set('ten', e.target.value); if (web) hello(); } };
$('g-leave').onclick = () => openSheet(title('Rời nhóm?'), el('p', { className: 'dim', textContent: `${site ? 'Máy này' : 'Laptop'} sẽ không thấy và không điều khiển được các máy khác nữa. Thư viện ở đây vẫn giữ nguyên.` }), opt('close', 'Rời nhóm', () => { if (away) goTo(null); own('groupRemove', { uid: machines().me }); }), opt('back', 'Ở lại', () => {}));
$('home-reset').onclick = () => { call('homeReset'); toast('Hãy xóa Laptop nhạc trong app Nhà rồi ghép lại'); };
$('pin').onsubmit = async e => { e.preventDefault(); const f = e.target.elements.pin, r = await call('setPin', { pin: f.value }); if (r.ok) f.value = ''; toast(r.ok ? 'Đã khóa. Máy khác cần mã này để điều khiển.' : 'Mã PIN cần 4 đến 8 số'); };
$('pin-off').onclick = async () => { const r = await call('setPin', { pin: '' }); if (r.ok) toast('Đã bỏ khóa'); };
$('autorun').onchange = async e => { const on = e.target.checked, r = await call('autorun', { on }); toast(r.error || r.failed ? 'Windows không cho ghi vào thư mục khởi động' : on ? 'Trình phát sẽ tự chạy khi mở laptop' : 'Đã tắt tự chạy'); };
$('other').onsubmit = async e => { e.preventDefault(); const r = await call('other', { url: e.target.elements.url.value.trim() }); toast(r.ok ? 'Đã lưu địa chỉ trang web' : 'Địa chỉ cần bắt đầu bằng https://'); renderCopy(); };
$('restart').onclick = restart;
$('quit').onclick = () => openSheet(title('Tắt trình phát trên laptop?'), el('p', { className: 'dim', textContent: 'Nhạc sẽ dừng. Muốn dùng lại phải mở CHAY.bat trên laptop.' }), opt('close', 'Tắt', () => call('quit')));
$('use-me').onclick = playHere;
$('open-speaker').onclick = () => call('openSpeaker');
$('name').onchange = () => { store.set('ten', $('name').value); hello(); };
$('limit').oninput = e => { $('limit-now').textContent = e.target.value + '%'; };
$('limit').onchange = e => call('limit', { value: +e.target.value });
$('fade').onchange = e => call('fade', { on: e.target.checked });
$('awake').onchange = e => call('awake', { on: e.target.checked });
$('alarm').oninput = e => { if (e.target.name === 'volume') $('alarm-vol').textContent = e.target.value + '%'; };
$('alarm').onchange = async () => {
  const f = $('alarm').elements, on = f.on.checked;
  if (!f.time.value) return;
  await call('alarm', { on, time: f.time.value, days: [...f.day].filter(d => d.checked).map(d => +d.value), list: f.list.value, volume: +f.volume.value });
  toast(on ? `Báo thức lúc ${f.time.value}` : 'Đã tắt báo thức');
};
$('alarm').onsubmit = e => e.preventDefault();
$('yt-key').onsubmit = async e => { e.preventDefault(); const f = e.target.elements.key; await call('ytKey', { key: f.value }); toast(f.value ? 'Đã lưu khóa' : 'Đã xóa khóa'); f.value = ''; };

// ---- Màn hình khóa iPhone và Đang phát trên Apple Watch ----
const hush = $('hush'); let locked = store.get('khoa') === '1', hushOn = false;
$('lock').onchange = e => { locked = e.target.checked; store.set('khoa', locked ? '1' : ''); if (locked) { wakeLock(); toast('Khóa iPhone để xem nút điều khiển'); } else { hush.pause(); navigator.mediaSession.metadata = null; } };
// Safari chỉ cho phát sau một lần chạm, nên bật lại ở lần chạm đầu tiên
function wakeLock() { if (locked && S && !active() && hush.paused) hush.play().then(() => { hushOn = true; setTimeout(syncLock, 300); }).catch(() => {}); }
document.addEventListener('click', wakeLock);
let lockShown = '';
function syncLock() {
  const c = cur(), ms = navigator.mediaSession, mine = active() && !auto && c?.type === 'file'; // chính máy này đang phát file
  if (!ms || !c || !(mine || (locked && hushOn && !active()))) return;
  if (lockShown !== c.key + c.title) {
    lockShown = c.key + c.title;
    ms.metadata = new MediaMetadata({ title: c.title, artist: c.artist, album: mine ? 'Trình phát nhạc' : 'Phát trên laptop', artwork: [{ src: c.type === 'yt' ? `https://i.ytimg.com/vi/${c.src}/hqdefault.jpg` : new URL('web/icon-512.png', document.baseURI).href }] });
    // Bỏ hẳn tua 10 giây: có nó thì iOS thay nút chuyển bài bằng nút tua
    for (const [a, fn] of [['seekbackward', null], ['seekforward', null], ['play', () => call('play')], ['pause', () => call('pause')], ['nexttrack', () => call('next')], ['previoustrack', () => call('prev')], ['seekto', d => call('seek', { to: d.seekTime })]]) try { ms.setActionHandler(a, fn); } catch { /* iOS cũ thiếu vài lệnh */ }
  }
  if (!mine) { if (S.playing && hush.paused) hush.play().catch(() => {}); else if (!S.playing && !hush.paused) hush.pause(); }
  ms.playbackState = S.playing ? 'playing' : 'paused';
  if (S.duration) try { ms.setPositionState({ duration: S.duration, position: Math.min(posNow(), S.duration), playbackRate: S.rate }); } catch { /* vị trí lệch nhất thời */ }
}

// ---- Phần phát nhạc: chỉ chạy trên máy đang được chọn làm loa ----
const audio = $('audio');
let yt = null, ytReady = false, loaded = null, began = false, seekSeen = -1, startedAt = 0, sleepFade = null, lastVol = -1, beat = 0, clockWas = 0;
let ytApi = null;
const loadApi = () => (ytApi ??= new Promise((ok, fail) => {
  window.onYouTubeIframeAPIReady = () => ok();
  document.head.append(el('script', { src: 'https://www.youtube.com/iframe_api', onerror: () => { ytApi = null; fail(new Error('Không tải được trình phát YouTube. Kiểm tra mạng của máy này.')); } }));
}));
let starting = false;
async function startYT() {
  if (yt || starting) return;
  starting = true;
  try { await loadApi(); } catch (e) { hint = e.message; alertBar(); setTimeout(() => { starting = false; startYT(); }, 10000); return; }
  starting = false;
  if (ios && active() && cur()?.type === 'file') return;
  yt = new YT.Player('yt', { width: '100%', height: '100%', playerVars: { playsinline: 1, rel: 0, origin: location.origin }, events: {
    onReady() { ytReady = !!yt; sync(); },
    onStateChange(e) {
      const item = loaded;
      if (!yt) return;
      if (e.data === 0 && active() && cur()?.type === 'yt') call('ended', { item });
      if (e.data === 1) { began = true; yt.unMute(); yt.setPlaybackRate(S.rate); lastVol = -1; setLevel(); hint = ''; alertBar(); }
      // Người dùng bấm thẳng vào khung video: báo lại cho các máy khác
      if (e.data === 1 || e.data === 2) setTimeout(() => {
        if (!yt || !active() || item !== loaded || cur()?.type !== 'yt') return;
        const now = yt.getPlayerState();
        if (now === 2 && S.playing) call('pause'); else if (now === 1 && !S.playing) call('play');
      }, 600);
    },
    onError(e) {
      const why = { 100: 'Video đã bị xóa hoặc để riêng tư', 101: 'Chủ video không cho phát ngoài YouTube', 150: 'Chủ video không cho phát ngoài YouTube', 153: 'YouTube từ chối trình duyệt này' };
      if (active()) call('failed', { item: loaded, reason: why[e.data] || `Không phát được (lỗi ${e.data})` });
    },
  } });
}
// Trong trang còn khung YouTube thì lúc khóa màn hình iOS có thể dừng luôn cả tiếng của file, nên nghe file là gỡ hẳn nó ra
function dropYT() { if (yt) { yt.destroy(); yt = null; ytReady = false; } }
function gain() {
  let g = 1;
  const t = tell().position, d = tell().duration;
  if (S.fade && d > 20 && !S.ab) g = Math.min(1, t / 2.5, (d - t) / 4);
  if (sleepFade) g *= (sleepFade.end - Date.now()) / sleepFade.ms;
  return Math.max(0, Math.min(1, g));
}
const tell = () => (cur()?.type === 'yt' ? { position: ytReady && yt.getCurrentTime() || 0, duration: ytReady && yt.getDuration() || 0 } : { position: audio.currentTime, duration: audio.duration || 0 });
function setLevel() {
  const v = Math.round(S.level * gain());
  if (v === lastVol) return;
  lastVol = v; if (ytReady) yt.setVolume(v); audio.volume = v / 100;
}
function sync() {
  if (!S || !L) return;
  const c = cur(), on = active();
  if (!on || !c) { audio.pause(); if (ytReady && ![0, 2, 5].includes(yt.getPlayerState())) yt.pauseVideo(); loaded = null; return; }
  const jump = S.seek !== seekSeen;
  if (c.type === 'yt') {
    audio.pause();
    if (!ytReady) { startYT(); return; }
    if (loaded !== c.id) {
      loaded = c.id; began = false; startedAt = Date.now(); lastVol = -1;
      yt[S.playing ? 'loadVideoById' : 'cueVideoById']({ videoId: c.src, startSeconds: S.position });
    } else {
      if (jump) yt.seekTo(S.position, true);
      const st = yt.getPlayerState();
      if (S.playing && st !== 1 && st !== 3) { startedAt = Date.now(); yt.playVideo(); }
      if (!S.playing && ![0, 2, 5].includes(st)) yt.pauseVideo(); // kể cả lúc đang quảng cáo
      if (yt.getPlaybackRate() !== S.rate) yt.setPlaybackRate(S.rate);
    }
  } else {
    if (ios) dropYT(); else if (ytReady) yt.pauseVideo();
    if (loaded !== c.id) {
      audio.pause(); loaded = null;
      if (S.playing) { // nạp sát lúc phát: app trên MH chính của iPhone mở lại mà nạp sẵn từ trước thì có lúc phát không ra tiếng
        loaded = c.id; wentAt = Date.now(); if (navigator.audioSession) navigator.audioSession.type = 'playback';
        audio.src = site ? net.file(c.src) : '/nhac/' + c.src.split('/').map(encodeURIComponent).join('/'); audio.currentTime = S.position;
        audio.loop = ios; // hết bài tự nhiên thì iOS thu quyền phát lúc tắt màn hình, bài sau câm; để lặp rồi đổi bài ngay lúc nhảy về đầu
      }
    } else if (jump) { wentAt = Date.now(); audio.currentTime = S.position; }
    audio.playbackRate = S.rate;
    if (S.playing && audio.paused) audio.play().catch(e => { if (e.name === 'NotAllowedError') { hint = site ? 'Bấm nút phát một lần để máy này được ra tiếng.' : 'Trình duyệt đang chặn tiếng. Bấm Phát trên máy này một lần.'; alertBar(); if (site) call('pause'); } });
    if (!S.playing) audio.pause();
  }
  seekSeen = S.seek; setLevel();
}
audio.onended = () => active() && call('ended', { item: loaded });
let wentAt = 0, lastTime = 0; // wentAt: lúc app tự tua hoặc nạp bài, để không nhầm với nhảy về đầu vì hết bài
audio.ontimeupdate = audio.onseeking = () => { // Safari báo giờ mới trước, Chrome báo tua trước, nên nghe cả hai
  const was = lastTime; lastTime = audio.currentTime;
  if (audio.loop && was > Math.min(3, audio.duration / 2) && lastTime < 1.5 && Date.now() - wentAt > 1000) audio.onended();
};
audio.onplaying = () => { hint = ''; alertBar(); lockShown = ''; syncLock(); }; // iOS chỉ nhận nút chuyển bài đăng ký sau khi nhạc đã chạy
const cut = () => audio.paused && S?.playing && active() && loaded && cur()?.id === loaded && cur().type === 'file'; // nhạc dừng mà không phải do app
let hidAt = 0;
const keepOn = () => { if (document.hidden && Date.now() - hidAt < 4000 && cut()) audio.play().catch(() => {}); }; // đúng lúc khóa màn hình có khi iOS dừng nhầm
// Có cuộc gọi, rút tai nghe: iOS tự dừng nhạc, báo lại để nút ở màn hình khóa hiện đúng
audio.onpause = () => { keepOn(); setTimeout(() => { if (cut()) call('pause'); }, 600); };
audio.onerror = () => active() && cur()?.type === 'file' && call('failed', { item: loaded, reason: 'Không đọc được file này' });
setInterval(() => {
  const c = S && L && cur();
  if (!c || !active() || loaded !== c.id || !S.playing) return;
  const now = tell(), isYT = c.type === 'yt', st = isYT && ytReady ? yt.getPlayerState() : 1;
  setLevel();
  if (S.ab?.[1] && now.position >= S.ab[1]) { if (isYT) yt.seekTo(S.ab[0], true); else audio.currentTime = S.ab[0]; return; }
  if (++beat % 5) return; // mỗi giây báo vị trí một lần
  // Chưa vào bài mà đồng hồ vẫn chạy là YouTube đang chiếu quảng cáo; đồng hồ đứng yên là trình duyệt đang chặn tiếng
  const waiting = isYT && [-1, 5].includes(st), ad = waiting && now.position > clockWas && now.position < clockWas + 3; clockWas = now.position;
  if (waiting) {
    const text = !ad && Date.now() - startedAt > (ios ? 2000 : 6000) ? 'Bấm nút phát trên khung video một lần để máy này được phát tiếng.' : '';
    if (text !== hint) { hint = text; alertBar(); }
  }
  if (waiting || (isYT && !began)) { now.position = S.position; now.duration ||= S.duration; } // đồng hồ lúc này còn là của quảng cáo hoặc của bài trước
  call('position', { item: c.id, seek: seekSeen, ...now, ad, stuck: waiting && !!hint });
}, 200);
// Danh sách video trong một playlist, đọc bằng trình phát chính thức
async function readPlaylist(list) {
  await loadApi();
  const box = el('div', { style: 'position:fixed;left:-999px;width:200px;height:200px' }, el('div'));
  document.body.append(box);
  try {
    return await new Promise((ok, fail) => {
      const p = new YT.Player(box.firstChild, { width: 200, height: 200, events: { onReady: () => p.cuePlaylist({ list, listType: 'playlist' }), onStateChange: e => { if (e.data === 5) ok(p.getPlaylist() || []); }, onError: fail } });
      setTimeout(fail, 15000);
    });
  } finally { box.remove(); }
}

// ---- Phím tắt trên laptop ----
document.addEventListener('keydown', e => {
  if (e.target.closest('input, textarea, select, dialog') || e.ctrlKey || e.metaKey || e.altKey || !S) return;
  const act = { ' ': () => $('toggle').click(), ArrowUp: () => $('up').click(), ArrowDown: () => $('down').click(), ArrowRight: () => (e.shiftKey ? call('next') : call('seek', { to: posNow() + 5 })), ArrowLeft: () => (e.shiftKey ? call('prev') : call('seek', { to: Math.max(0, posNow() - 5) })), m: () => call('mute', { on: !S.muted }), l: () => call('like') }[e.key];
  if (!act || (e.key === ' ' && e.target.closest('button'))) return;
  e.preventDefault(); act();
});

setTab(document.body.dataset.tab);
if (speaker) startYT();
connect();
