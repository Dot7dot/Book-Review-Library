import * as db from './db.js?v=4';
import { readFiles, processImage, photoBlob, bufferToDataURL, dataURLToBuffer } from './image.js?v=4';
import {
  icons, esc, el, COLORS, colorHex, textOn, isLight,
  openSheet, confirmSheet, menuSheet, toast, formatDate, formatDateTime,
} from './ui.js?v=4';

const $header = document.getElementById('topbar');
const $main = document.getElementById('main');
const $fab = document.getElementById('fab');
const $wash = document.getElementById('wash');

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- 路由 ---------- */

const routeStack = [];
let currentView = null; // { cleanup?: () => Promise|void }
let renderToken = 0;
let navHint = null; // goUp 觸發的導覽一律視為「返回」
let activeTransition = null;
let shownPath = null;
const scrollMemo = new Map(); // 各頁離開時的捲動位置，返回時還原

function parseRoute() {
  const hash = location.hash.replace(/^#/, '') || '/';
  const [, type, id] = hash.split('/');
  if (type === 'shelf' && id) return { name: 'shelf', id: decodeURIComponent(id), path: hash };
  if (type === 'book' && id) return { name: 'book', id: decodeURIComponent(id), path: hash };
  return { name: 'home', path: '/' };
}

function go(path) {
  location.hash = '#' + path;
}

// 返回上一層：如果上一頁就是父層就用瀏覽器返回，避免歷史紀錄越疊越多
function goUp(parentPath) {
  navHint = 'back';
  if (routeStack.length > 1 && routeStack[routeStack.length - 2] === parentPath) {
    history.back();
  } else {
    routeStack.pop();
    location.replace('#' + parentPath);
  }
}

async function router() {
  const route = parseRoute();
  const n = routeStack.length;
  let dir = 'none';
  if (n > 1 && routeStack[n - 2] === route.path) { routeStack.pop(); dir = 'back'; }
  else if (routeStack[n - 1] !== route.path) { routeStack.push(route.path); if (n) dir = 'forward'; }
  if (navHint) { dir = navHint; navHint = null; }
  if (shownPath) scrollMemo.set(shownPath, window.scrollY);

  const token = ++renderToken;
  const update = async () => {
    if (currentView?.cleanup) await currentView.cleanup();
    currentView = null;
    if (token !== renderToken) return;

    $main.dataset.dir = dir;
    try {
      if (route.name === 'shelf') currentView = await renderShelf(route.id, token);
      else if (route.name === 'book') currentView = await renderBook(route.id, token);
      else currentView = await renderHome(token);
    } catch (err) {
      console.error(err);
      toast('發生錯誤：' + err.message);
    }
    shownPath = route.path;
    window.scrollTo(0, dir === 'back' ? scrollMemo.get(route.path) || 0 : 0);
    syncScroll();
  };

  // 頁面轉場：支援 View Transitions 就用它，否則用簡單的淡入滑動
  const animate = dir !== 'none' && !reduceMotion.matches;
  if (animate && document.startViewTransition) {
    const root = document.documentElement;
    root.dataset.nav = dir;
    const vt = document.startViewTransition(update);
    activeTransition = vt;
    // 快速連續換頁時，前一個轉場會被略過，ready 會 reject：忽略即可
    vt.ready.catch(() => {});
    vt.finished.catch(() => {}).finally(() => {
      if (activeTransition === vt) { activeTransition = null; delete root.dataset.nav; }
    });
    await vt.updateCallbackDone.catch(() => {});
  } else {
    await update();
    if (animate && token === renderToken) playEnter(dir);
  }
}

function playEnter(dir) {
  $main.classList.remove('enter-forward', 'enter-back');
  void $main.offsetWidth;
  $main.classList.add(dir === 'back' ? 'enter-back' : 'enter-forward');
  $main.addEventListener('animationend', () => $main.classList.remove('enter-forward', 'enter-back'), { once: true });
}

/* ---------- 版面工具 ---------- */

function setHeader({ title = '', back = null, backLabel = '返回', menu = null, extra = '' }) {
  $header.classList.remove('is-condensed');
  $header.innerHTML = `
    <div class="topbar__side">
      ${back ? `<button class="nav-back liquid" type="button" data-back aria-label="返回${esc(backLabel)}">${icons.back}<span>${esc(backLabel)}</span></button>` : ''}
    </div>
    <div class="topbar__title" aria-hidden="true">${esc(title)}</div>
    <div class="topbar__side topbar__side--end">
      ${extra}
      ${menu ? `<button class="icon-btn icon-btn--glass" type="button" data-menu aria-label="更多選項">${icons.more}</button>` : ''}
    </div>`;
  if (back) $header.querySelector('[data-back]').addEventListener('click', back);
  if (menu) $header.querySelector('[data-menu]').addEventListener('click', menu);
}

function setHeaderTitle(title) {
  const t = $header.querySelector('.topbar__title');
  if (t) t.textContent = title;
}

function setFab(label, onClick) {
  if (!onClick) { $fab.hidden = true; $fab.onclick = null; return; }
  $fab.hidden = false;
  $fab.classList.remove('is-compact');
  $fab.setAttribute('aria-label', label);
  $fab.querySelector('.fab__label').textContent = label;
  $fab.onclick = onClick;
}

// 書架頁頂部的色彩光暈
function setWash(hex) {
  $wash.hidden = !hex;
  if (hex) $wash.style.setProperty('--c', hex);
}

// 捲動：頂部列變成毛玻璃；往下捲時收合新增按鈕
let lastScrollY = 0;
let scrollQueued = false;
function syncScroll() {
  const y = Math.max(0, window.scrollY);
  $header.classList.toggle('is-scrolled', y > 4);
  if (y < 40) $fab.classList.remove('is-compact');
  else if (Math.abs(y - lastScrollY) > 8) $fab.classList.toggle('is-compact', y > lastScrollY);
  if (y < 40 || Math.abs(y - lastScrollY) > 8) lastScrollY = y;
}
window.addEventListener('scroll', () => {
  if (scrollQueued) return;
  scrollQueued = true;
  requestAnimationFrame(() => { scrollQueued = false; syncScroll(); });
}, { passive: true });

// 大標題捲到頂部列下方時，頂部列淡入精簡標題
let titleObserver = null;
function watchLargeTitle(target) {
  titleObserver?.disconnect();
  titleObserver = null;
  $header.classList.remove('is-condensed');
  if (!target || !('IntersectionObserver' in window)) return;
  titleObserver = new IntersectionObserver(([entry]) => {
    $header.classList.toggle('is-condensed', !entry.isIntersecting && entry.boundingClientRect.top < $header.offsetHeight);
  }, { rootMargin: `-${$header.offsetHeight}px 0px 0px 0px` });
  titleObserver.observe(target);
}

const urlBag = new Set();
function objectURL(blob) {
  const url = URL.createObjectURL(blob);
  urlBag.add(url);
  return url;
}
function revokeAll() {
  urlBag.forEach((u) => URL.revokeObjectURL(u));
  urlBag.clear();
}

function hashNum(id) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}
const hashColor = (id) => COLORS[hashNum(id) % COLORS.length].hex;

const isEmptyBook = (b) => !b.title.trim() && !b.author.trim() && !b.notes.trim() && !b.photoIds.length;
const bookTitle = (b) => b.title.trim() || '未命名的書';
const firstChar = (s) => [...s.trim()][0] || '書';

/* ---------- 首頁：書架列表 ---------- */

async function renderHome(token) {
  const [shelves, books] = await Promise.all([db.getAll('shelves'), db.getAll('books')]);
  if (token !== renderToken) return null;
  revokeAll();

  shelves.sort((a, b) => a.createdAt - b.createdAt);
  const byShelf = new Map(shelves.map((s) => [s.id, []]));
  for (const b of books) byShelf.get(b.shelfId)?.push(b);

  setHeader({ title: '我的書房', menu: homeMenu });
  setFab('新增書架', addShelf);
  setWash(colorHex('maple'));

  $main.innerHTML = `
    <header class="page-header">
      <p class="eyebrow">閱讀心得圖書館</p>
      <h1 class="large-title" data-large-title>我的書房</h1>
      <p class="page-header__meta">${shelves.length} 個書架 · ${books.length} 本書</p>
    </header>
    ${showIOSTip() ? `
      <aside class="tip">
        <span class="tip__icon" aria-hidden="true">${icons.share}</span>
        <p><strong>小提醒</strong>資料只存在這台手機的 Safari 裡，若超過 7 天沒開啟，系統可能會清除。建議點「分享 → 加入主畫面」使用，並定期從右上角選單匯出備份。</p>
        <button class="icon-btn" type="button" data-tip-close aria-label="關閉提醒">${icons.close}</button>
      </aside>` : ''}
    ${shelves.length ? `
      <label class="search">
        <span class="icon">${icons.search}</span>
        <input type="search" placeholder="搜尋書名、作者或心得" aria-label="搜尋書名、作者或心得" autocomplete="off" enterkeyhint="search">
        <button type="button" class="search__clear" data-clear aria-label="清除搜尋" hidden>${icons.close}</button>
      </label>` : ''}
    <div class="home-content"></div>`;

  const $content = $main.querySelector('.home-content');
  $main.querySelector('[data-tip-close]')?.addEventListener('click', (e) => {
    try { localStorage.setItem('ios-tip-dismissed', '1'); } catch {}
    e.currentTarget.closest('.tip').remove();
  });

  const renderShelves = () => {
    if (!shelves.length) {
      $content.innerHTML = emptyState('還沒有任何書架', '點右下角的「新增書架」，像資料夾一樣把書分類收好。');
      return;
    }
    $content.innerHTML = `<div class="shelf-grid stagger">${shelves.map((s, i) => shelfCard(s, byShelf.get(s.id), i)).join('')}</div>`;
  };

  const renderSearch = (q) => {
    const kw = q.toLowerCase();
    const shelfName = new Map(shelves.map((s) => [s.id, s.name]));
    const hits = books
      .filter((b) => byShelf.has(b.shelfId) && [b.title, b.author, b.notes].some((t) => t.toLowerCase().includes(kw)))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    $content.innerHTML = hits.length
      ? `<p class="section-label">找到 ${hits.length} 本書</p>
         <div class="list">${hits.map((b) => {
          const bg = hashColor(b.id);
          return `
          <a class="row" href="#/book/${encodeURIComponent(b.id)}">
            <span class="row__thumb" style="--c:${bg};--fg:${textOn(bg)}" aria-hidden="true">${esc(firstChar(bookTitle(b)))}</span>
            <span class="row__body">
              <strong>${highlight(bookTitle(b), kw)}</strong>
              <small>${esc(shelfName.get(b.shelfId))}${b.author ? ' · ' + highlight(b.author, kw) : ''}</small>
              ${b.notes ? `<span class="row__snippet">${highlight(snippet(b.notes, kw), kw)}</span>` : ''}
            </span>
            <span class="row__chev" aria-hidden="true">${icons.chevron}</span>
          </a>`;
        }).join('')}</div>`
      : emptyState('找不到相符的書', '換個關鍵字試試看。');
  };

  renderShelves();
  const $search = $main.querySelector('.search input');
  const $clear = $main.querySelector('[data-clear]');
  $search?.addEventListener('input', () => {
    const q = $search.value.trim();
    $clear.hidden = !$search.value;
    q ? renderSearch(q) : renderShelves();
  });
  $clear?.addEventListener('click', () => {
    $search.value = '';
    $search.dispatchEvent(new Event('input'));
    $search.focus();
  });
  watchLargeTitle($main.querySelector('[data-large-title]'));
  return {};
}

function showIOSTip() {
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  let dismissed = false;
  try { dismissed = localStorage.getItem('ios-tip-dismissed') === '1'; } catch {}
  return ios && !standalone && !dismissed;
}

function snippet(text, kw) {
  const i = text.toLowerCase().indexOf(kw);
  if (i < 0) return text.slice(0, 60);
  const start = Math.max(0, i - 20);
  return (start > 0 ? '…' : '') + text.slice(start, start + 60).replace(/\s+/g, ' ');
}

// 跳脫文字並標示出關鍵字
function highlight(text, kw) {
  if (!kw) return esc(text);
  const lower = text.toLowerCase();
  let out = '';
  let i = 0;
  let j;
  while ((j = lower.indexOf(kw, i)) !== -1) {
    out += esc(text.slice(i, j)) + '<mark>' + esc(text.slice(j, j + kw.length)) + '</mark>';
    i = j + kw.length;
  }
  return out + esc(text.slice(i));
}

// 書架卡片上的書背：與卡片同色調，以透明度區分
function spine(book, lean) {
  const h = hashNum(book.id);
  const o = [0.46, 0.26, 0.6, 0.34, 0.2][h % 5];
  return `<span class="spine ${lean ? 'is-lean' : ''}" style="--o:${o};--w:${14 + ((h >> 3) % 9)}px;--h:${60 + ((h >> 6) % 38)}%"></span>`;
}

function shelfCard(shelf, books, i) {
  const hex = colorHex(shelf.color);
  const list = books.slice().sort((a, b) => a.createdAt - b.createdAt).slice(0, 14);
  const spines = list.map((b, k) => spine(b, k === list.length - 1 && list.length > 2 && list.length < 14)).join('');
  return `
    <a class="shelf-card pressable ${isLight(hex) ? 'is-light' : ''}" href="#/shelf/${encodeURIComponent(shelf.id)}" style="--c:${hex};--fg:${textOn(hex)};--i:${i}">
      <span class="frame" aria-hidden="true"></span>
      <span class="shelf-card__tag" aria-hidden="true">Shelf · ${String(i + 1).padStart(2, '0')}</span>
      <div class="shelf-card__head">
        <h2 class="shelf-card__name">${esc(shelf.name)}</h2>
        <span class="shelf-card__count">${books.length} 本</span>
      </div>
      <div class="shelf-card__rack" aria-hidden="true">${spines || '<span class="shelf-card__empty">空書架</span>'}</div>
    </a>`;
}

function emptyState(title, text) {
  return `<div class="empty">
      <div class="empty__art" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
      <h3>${esc(title)}</h3>
      <p>${esc(text)}</p>
    </div>`;
}

async function homeMenu() {
  const key = await menuSheet([
    { key: 'export', label: '匯出備份', icon: 'download', hint: '把所有書架、心得與照片存成一個檔案' },
    { key: 'import', label: '匯入備份', icon: 'upload', hint: '從備份檔還原，不會刪除現有資料' },
  ]);
  if (key === 'export') exportBackup();
  if (key === 'import') importBackup();
}

function shelfForm(initial = {}) {
  const current = initial.color || COLORS[(Math.random() * 6) | 0].id;
  const hex = colorHex(current);
  return openSheet({
    title: initial.name ? '編輯書架' : '新增書架',
    className: 'sheet--form',
    html: `
      <div class="shelf-preview" aria-hidden="true" style="--c:${hex};--fg:${textOn(hex)}">
        <span class="shelf-preview__name ${initial.name ? '' : 'is-placeholder'}">${esc(initial.name || '書架名稱')}</span>
        <span class="shelf-preview__rack"><i></i><i></i><i></i></span>
      </div>
      <label class="field">
        <span>書架名稱</span>
        <input type="text" name="name" maxlength="40" placeholder="例如：文學小說、商業理財" value="${esc(initial.name || '')}" enterkeyhint="done">
      </label>
      <div class="field">
        <span>顏色</span>
        <div class="swatches" role="radiogroup" aria-label="顏色">${COLORS.map((c) => `
          <button type="button" role="radio" class="swatch ${c.id === current ? 'is-on' : ''}" data-color="${c.id}"
            style="--c:${c.hex};--fg:${textOn(c.hex)}" aria-checked="${c.id === current}">
            <span class="swatch__dot">${icons.check}</span>${c.name}
          </button>`).join('')}
        </div>
      </div>`,
    actions: [
      { label: '取消', getValue: () => null },
      {
        label: initial.name ? '儲存' : '建立書架',
        kind: 'wood',
        getValue: ({ root }) => {
          const input = root.querySelector('[name=name]');
          const name = input.value.trim();
          if (!name) {
            input.classList.remove('is-error');
            void input.offsetWidth;
            input.focus();
            input.classList.add('is-error');
            return false;
          }
          return { name, color: root.querySelector('.swatch.is-on').dataset.color };
        },
      },
    ],
    onMount: ({ root }) => {
      const input = root.querySelector('[name=name]');
      const preview = root.querySelector('.shelf-preview');
      const previewName = root.querySelector('.shelf-preview__name');
      setTimeout(() => input.focus(), 250);
      input.addEventListener('input', () => {
        const v = input.value.trim();
        previewName.textContent = v || '書架名稱';
        previewName.classList.toggle('is-placeholder', !v);
        if (v) input.classList.remove('is-error');
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); root.querySelector('.sheet__actions .btn--wood').click(); }
      });
      root.querySelectorAll('.swatch').forEach((sw) => sw.addEventListener('click', () => {
        root.querySelectorAll('.swatch').forEach((x) => { x.classList.remove('is-on'); x.setAttribute('aria-checked', 'false'); });
        sw.classList.add('is-on');
        sw.setAttribute('aria-checked', 'true');
        const c = colorHex(sw.dataset.color);
        preview.style.setProperty('--c', c);
        preview.style.setProperty('--fg', textOn(c));
      }));
    },
  });
}

async function addShelf() {
  const v = await shelfForm();
  if (!v) return;
  const now = Date.now();
  const shelf = { id: db.uid(), name: v.name, color: v.color, createdAt: now, updatedAt: now };
  await db.put('shelves', shelf);
  go('/shelf/' + encodeURIComponent(shelf.id));
}

/* ---------- 書架頁：書本列表 ---------- */

async function renderShelf(shelfId, token) {
  const [shelf, books] = await Promise.all([db.get('shelves', shelfId), db.getBooksByShelf(shelfId)]);
  if (token !== renderToken) return null;
  if (!shelf) { toast('找不到這個書架'); location.replace('#/'); return null; }

  // 先載入封面縮圖
  const coverIds = books.map((b) => b.photoIds[0]).filter(Boolean);
  const covers = new Map((await db.getPhotos(coverIds)).map((p) => [p.id, p]));
  if (token !== renderToken) return null;
  revokeAll();

  books.sort((a, b) => b.updatedAt - a.updatedAt);
  const hex = colorHex(shelf.color);

  setHeader({ title: shelf.name, back: () => goUp('/'), backLabel: '書房', menu: () => shelfMenu(shelf, books.length) });
  setFab('新增書本', () => addBook(shelf.id));
  setWash(hex);

  $main.innerHTML = `
    <header class="page-header">
      <p class="eyebrow"><span class="eyebrow__dot" style="--c:${hex}"></span>書架</p>
      <h1 class="large-title" data-large-title>${esc(shelf.name)}</h1>
      <p class="page-header__meta">${books.length} 本書${books.length ? ` · 最近更新 ${formatDate(books[0].updatedAt)}` : ''}</p>
    </header>
    ${books.length ? `<div class="book-grid stagger">${books.map((b, i) => {
      const blob = photoBlob(covers.get(b.photoIds[0]), 'thumb');
      const bg = hashColor(b.id);
      return `
        <a class="book-card" href="#/book/${encodeURIComponent(b.id)}" style="--i:${i}">
          <div class="cover" style="--c:${bg};--fg:${textOn(bg)}">
            ${blob
              ? `<img src="${objectURL(blob)}" alt="" loading="lazy">`
              : `<span class="cover__ph">
                  <span class="cover__title">${esc(bookTitle(b))}</span>
                  <span class="cover__rule"></span>
                  ${b.author ? `<span class="cover__author">${esc(b.author)}</span>` : ''}
                </span>`}
            ${b.photoIds.length > 1 ? `<span class="cover__badge">${icons.image}${b.photoIds.length}</span>` : ''}
          </div>
          <div class="book-card__title">${esc(bookTitle(b))}</div>
          <div class="book-card__meta">${b.author ? esc(b.author) + ' · ' : ''}${formatDate(b.updatedAt)}</div>
        </a>`;
    }).join('')}</div>`
    : emptyState('書架還是空的', '點右下角的「新增書本」放進第一本書，拍下書的封面或內頁，寫下你的心得。')}`;
  watchLargeTitle($main.querySelector('[data-large-title]'));
  return {};
}

async function shelfMenu(shelf, count) {
  const key = await menuSheet([
    { key: 'edit', label: '編輯書架名稱與顏色', icon: 'edit' },
    { key: 'delete', label: '刪除書架', icon: 'trash', danger: true, hint: count ? `包含 ${count} 本書與所有照片` : '' },
  ], shelf.name);
  if (key === 'edit') {
    const v = await shelfForm(shelf);
    if (!v) return;
    await db.put('shelves', { ...shelf, ...v, updatedAt: Date.now() });
    router();
  }
  if (key === 'delete') {
    const ok = await confirmSheet({
      title: `刪除「${shelf.name}」？`,
      message: count ? `書架中的 ${count} 本書、心得與照片都會一起刪除，且無法復原。` : '這個動作無法復原。',
      ok: '刪除',
      danger: true,
    });
    if (!ok) return;
    await db.deleteShelf(shelf.id);
    toast('已刪除書架');
    goUp('/');
  }
}

async function addBook(shelfId) {
  const now = Date.now();
  const book = { id: db.uid(), shelfId, title: '', author: '', notes: '', photoIds: [], createdAt: now, updatedAt: now, isNew: true };
  await db.put('books', book);
  go('/book/' + encodeURIComponent(book.id));
}

/* ---------- 書本頁：照片 + 心得 ---------- */

async function renderBook(bookId, token) {
  let book = await db.get('books', bookId);
  if (token !== renderToken) return null;
  if (!book) { toast('找不到這本書'); location.replace('#/'); return null; }
  const shelf = await db.get('shelves', book.shelfId);
  let photos = await db.getPhotos(book.photoIds);
  if (token !== renderToken) return null;
  revokeAll();

  const parentPath = '/shelf/' + encodeURIComponent(book.shelfId);
  const wasNew = !!book.isNew;
  if (wasNew) { delete book.isNew; await db.put('books', book); }

  setHeader({
    title: bookTitle(book),
    back: () => goUp(parentPath),
    backLabel: shelf ? shelf.name : '書架',
    menu: () => bookMenu(),
    extra: '<span class="save-state" aria-live="polite"></span>',
  });
  setFab(null);
  setWash(null);

  $main.innerHTML = `
    <article class="book">
      <header class="book__head">
        <input class="book__title" name="title" placeholder="書名" aria-label="書名" maxlength="120" value="${esc(book.title)}" autocomplete="off" enterkeyhint="next" data-large-title>
        <input class="book__author" name="author" placeholder="作者（選填）" aria-label="作者" maxlength="80" value="${esc(book.author)}" autocomplete="off" enterkeyhint="next">
      </header>

      <section class="section">
        <header class="section__head">
          <h2>照片記錄</h2>
          <span class="section__count" data-photo-count></span>
        </header>
        <div class="photo-strip" data-photos></div>
        <div class="photo-actions">
          <label class="btn btn--wood">
            <span class="icon">${icons.camera}</span>拍照
            <input type="file" accept="image/*" capture="environment" data-file class="sr-only">
          </label>
          <label class="btn btn--tinted">
            <span class="icon">${icons.image}</span>上傳照片
            <input type="file" accept="image/*" multiple data-file class="sr-only">
          </label>
        </div>
      </section>

      <section class="section section--notes">
        <header class="section__head"><h2>閱讀心得</h2><span class="section__count" data-char-count></span></header>
        <textarea class="notes" name="notes" aria-label="閱讀心得" placeholder="寫下你的閱讀心得、喜歡的句子、想記住的觀點…">${esc(book.notes)}</textarea>
      </section>

      <p class="book__dates" data-dates></p>
    </article>`;

  const $title = $main.querySelector('[name=title]');
  const $author = $main.querySelector('[name=author]');
  const $notes = $main.querySelector('[name=notes]');
  const $photos = $main.querySelector('[data-photos]');
  const $saveState = $header.querySelector('.save-state');
  const $dates = $main.querySelector('[data-dates]');

  /* 自動儲存 */
  let saveTimer = null;
  let dirty = false;
  const updateDates = () => {
    $dates.textContent = `建立於 ${formatDateTime(book.createdAt)} · 最後編輯 ${formatDateTime(book.updatedAt)}`;
    $main.querySelector('[data-char-count]').textContent = book.notes.length ? `${book.notes.length} 字` : '';
  };
  const save = async () => {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!dirty) return;
    dirty = false;
    book.updatedAt = Date.now();
    await db.put('books', book);
    $saveState.textContent = '已儲存';
    $saveState.classList.add('is-on');
    updateDates();
  };
  const scheduleSave = () => {
    dirty = true;
    $saveState.textContent = '編輯中…';
    $saveState.classList.remove('is-on');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 600);
  };

  $title.addEventListener('input', () => { book.title = $title.value; setHeaderTitle(bookTitle(book)); scheduleSave(); });
  $author.addEventListener('input', () => { book.author = $author.value; scheduleSave(); });
  $notes.addEventListener('input', () => { book.notes = $notes.value; autosize($notes); scheduleSave(); });
  $title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $author.focus(); } });
  $author.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $notes.focus(); } });
  const onHide = () => { if (document.visibilityState === 'hidden') save(); };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', save);

  /* 照片 */
  let shownCount = 0; // 已顯示過的照片數，只有新加入的照片播放進場動畫
  const renderPhotos = (pending = 0) => {
    revokeAll();
    $photos.innerHTML = photos.map((p, i) => {
      const blob = photoBlob(p, 'thumb');
      return `
      <button type="button" class="photo ${blob ? '' : 'is-broken'} ${i >= shownCount ? 'is-new' : ''}" data-i="${i}" aria-label="查看第 ${i + 1} 張照片">
        ${blob ? `<img src="${objectURL(blob)}" alt="">` : '<span class="photo__broken">無法讀取<br>請重新上傳</span>'}
        ${i === 0 && blob ? `<span class="photo__badge">${icons.cover}封面</span>` : ''}
      </button>`;
    }).join('') + '<div class="photo is-loading" aria-label="處理中"><span></span></div>'.repeat(pending);
    shownCount = photos.length;
    $photos.hidden = !photos.length && !pending;
    $main.querySelector('[data-photo-count]').textContent = photos.length ? `${photos.length} 張` : '';
    $photos.querySelectorAll('[data-i]').forEach((b) =>
      b.addEventListener('click', () => openViewer(+b.dataset.i)));
  };

  $main.querySelectorAll('[data-file]').forEach((input) => input.addEventListener('change', async () => {
    const files = [...input.files];
    if (!files.length) return;
    let remaining = files.length;
    renderPhotos(remaining);
    // 捲到膠卷最後，讓使用者看到處理進度
    $photos.scrollTo({ left: $photos.scrollWidth, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    // iOS 的 File 指向暫存檔，下次選檔就會被刪除：先把所有位元組複製到記憶體再處理
    const sources = await readFiles(files);
    input.value = '';
    requestPersistentStorage();
    let failed = 0;
    for (const src of sources) {
      try {
        if (!src) throw new Error('讀不到檔案內容');
        const img = await processImage(src);
        const photo = { id: db.uid(), bookId: book.id, ...img, createdAt: Date.now() };
        book.photoIds.push(photo.id);
        book.updatedAt = Date.now();
        // 照片與書的照片清單在同一個交易中寫入
        await db.commit({ puts: [['photos', photo], ['books', book]] });
        photos.push(photo);
      } catch (err) {
        console.error(err);
        failed++;
      }
      renderPhotos(--remaining);
    }
    updateDates();
    if (failed) toast(`有 ${failed} 張照片無法讀取`);
    else toast(files.length > 1 ? `已加入 ${files.length} 張照片` : '已加入照片');
  }));

  async function openViewer(start) {
    await save();
    await photoViewer({
      photos,
      start,
      onSetCover: async (i) => {
        const [p] = photos.splice(i, 1);
        photos.unshift(p);
        book.photoIds = photos.map((x) => x.id);
        book.updatedAt = Date.now();
        await db.commit({ puts: [['books', book]] });
        renderPhotos();
        $photos.scrollTo({ left: 0 });
        toast('已設為封面');
        return 0;
      },
      onDelete: async (i) => {
        const [p] = photos.splice(i, 1);
        book.photoIds = photos.map((x) => x.id);
        book.updatedAt = Date.now();
        await db.commit({ puts: [['books', book]], dels: [['photos', p.id]] });
        renderPhotos();
        updateDates();
        toast('已刪除照片');
      },
    });
  }

  async function bookMenu() {
    await save();
    const key = await menuSheet([
      { key: 'move', label: '移動到其他書架', icon: 'move' },
      { key: 'delete', label: '刪除這本書', icon: 'trash', danger: true },
    ], bookTitle(book));
    if (key === 'move') {
      const shelves = (await db.getAll('shelves')).filter((s) => s.id !== book.shelfId).sort((a, b) => a.createdAt - b.createdAt);
      if (!shelves.length) { toast('目前沒有其他書架'); return; }
      const target = await menuSheet(shelves.map((s) => ({ key: s.id, label: s.name, color: colorHex(s.color) })), '移動到…');
      if (!target) return;
      book.shelfId = target;
      book.updatedAt = Date.now();
      await db.put('books', book);
      toast('已移動到「' + shelves.find((s) => s.id === target).name + '」');
      router();
    }
    if (key === 'delete') {
      const ok = await confirmSheet({ title: `刪除「${bookTitle(book)}」？`, message: '心得與所有照片都會一起刪除，且無法復原。', ok: '刪除', danger: true });
      if (!ok) return;
      deleted = true;
      await db.deleteBook(book.id);
      toast('已刪除');
      goUp('/shelf/' + encodeURIComponent(book.shelfId));
    }
  }

  let deleted = false;
  renderPhotos();
  updateDates();
  autosize($notes);
  watchLargeTitle($title);
  if (wasNew) setTimeout(() => $title.focus(), 50);

  return {
    async cleanup() {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', save);
      if (deleted) return;
      await save();
      // 什麼都沒寫的新書就自動移除，避免留下空白項目
      if (isEmptyBook(book)) await db.deleteBook(book.id);
    },
  };
}

function autosize(ta) {
  if (CSS.supports?.('field-sizing', 'content')) return;
  ta.style.height = 'auto';
  ta.style.height = Math.max(ta.scrollHeight, 240) + 'px';
}

/* ---------- 全螢幕照片檢視 ---------- */

function photoViewer({ photos, start, onSetCover, onDelete }) {
  return new Promise((resolve) => {
    let index = start;
    let url = null;
    const root = el(`
      <div class="viewer" role="dialog" aria-modal="true" aria-label="照片檢視">
        <div class="viewer__bar">
          <button class="icon-btn" type="button" data-close aria-label="關閉">${icons.close}</button>
          <span class="viewer__count"></span>
          <span></span>
        </div>
        <div class="viewer__stage">
          <button class="viewer__nav is-prev" type="button" data-prev aria-label="上一張">${icons.left}</button>
          <img alt="">
          <p class="viewer__broken" hidden>這張照片無法讀取，請刪除後重新上傳。</p>
          <button class="viewer__nav is-next" type="button" data-next aria-label="下一張">${icons.right}</button>
        </div>
        <div class="viewer__tools">
          <button class="btn btn--ghost" type="button" data-cover><span class="icon">${icons.cover}</span>設為封面</button>
          <button class="btn btn--ghost is-danger" type="button" data-delete><span class="icon">${icons.trash}</span>刪除</button>
        </div>
      </div>`);
    document.body.appendChild(root);
    document.body.classList.add('has-sheet');
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('is-open')));
    const $img = root.querySelector('img');
    const $broken = root.querySelector('.viewer__broken');

    // dir：1 = 下一張、-1 = 上一張，用來決定滑入方向
    const show = (dir = 0) => {
      if (!photos.length) return close();
      index = Math.max(0, Math.min(index, photos.length - 1));
      if (url) URL.revokeObjectURL(url);
      const blob = photoBlob(photos[index]);
      url = blob ? URL.createObjectURL(blob) : null;
      $img.hidden = !url;
      $broken.hidden = !!url;
      if (url) $img.src = url;
      else $img.removeAttribute('src');
      $img.classList.remove('from-next', 'from-prev');
      if (dir && url && !reduceMotion.matches) {
        void $img.offsetWidth;
        $img.classList.add(dir > 0 ? 'from-next' : 'from-prev');
      }
      root.querySelector('.viewer__count').textContent = `${index + 1} / ${photos.length}`;
      root.querySelector('[data-prev]').hidden = index === 0;
      root.querySelector('[data-next]').hidden = index === photos.length - 1;
      root.querySelector('[data-cover]').disabled = index === 0 || !url;
    };
    const step = (d) => { const n = index + d; if (n >= 0 && n < photos.length) { index = n; show(d); } };
    const onKey = (e) => {
      if (document.querySelector('.sheet-backdrop')) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    };
    const close = () => {
      document.removeEventListener('keydown', onKey);
      root.classList.remove('is-open');
      setTimeout(() => {
        root.remove();
        if (url) URL.revokeObjectURL(url);
        if (!document.querySelector('.sheet-backdrop')) document.body.classList.remove('has-sheet');
      }, 220);
      resolve();
    };

    root.querySelector('[data-close]').addEventListener('click', close);
    root.querySelector('[data-prev]').addEventListener('click', () => step(-1));
    root.querySelector('[data-next]').addEventListener('click', () => step(1));
    root.querySelector('[data-cover]').addEventListener('click', async () => { index = await onSetCover(index); show(); });
    root.querySelector('[data-delete]').addEventListener('click', async () => {
      const ok = await confirmSheet({ title: '刪除這張照片？', message: '刪除後無法復原。', ok: '刪除', danger: true });
      if (!ok) return;
      await onDelete(index);
      show();
    });
    document.addEventListener('keydown', onKey);

    // 左右滑動切換
    let sx = null, sy = 0;
    const stage = root.querySelector('.viewer__stage');
    stage.addEventListener('touchstart', (e) => { if (e.touches.length === 1) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
    stage.addEventListener('touchend', (e) => {
      if (sx === null) return;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      sx = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
    });

    show();
    root.querySelector('[data-close]').focus({ preventScroll: true });
  });
}

/* ---------- 備份 ---------- */

async function exportBackup() {
  try {
    toast('正在準備備份…');
    const [shelves, books, photos] = await Promise.all([db.getAll('shelves'), db.getAll('books'), db.getAll('photos')]);
    const outPhotos = [];
    let skipped = 0;
    for (const p of photos) {
      if (p.broken || !p.data) { skipped++; continue; }
      outPhotos.push({
        id: p.id, bookId: p.bookId, createdAt: p.createdAt,
        data: await bufferToDataURL(p.data, p.type),
        thumb: p.thumb ? await bufferToDataURL(p.thumb, p.type) : null,
      });
    }
    const payload = { app: 'reading-library', version: 2, exportedAt: Date.now(), shelves, books, photos: outPhotos };
    const d = new Date();
    const name = `reading-library-backup-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
    const file = new File([JSON.stringify(payload)], name, { type: 'application/json' });
    const mb = (file.size / 1048576).toFixed(1);

    // 準備備份要花一點時間，iOS 需要使用者再點一次才允許分享 / 下載
    await openSheet({
      title: '備份已準備好',
      html: `<p class="sheet__text">${shelves.length} 個書架、${books.length} 本書、${outPhotos.length} 張照片（約 ${mb} MB）。${skipped ? `<br>有 ${skipped} 張無法讀取的照片未包含在內。` : ''}<br>iPhone 可選「儲存到檔案」。</p>`,
      actions: [
        { label: '取消', getValue: () => null },
        { label: '儲存備份檔', kind: 'wood', getValue: () => { saveFile(file); return true; } },
      ],
    });
  } catch (err) {
    console.error(err);
    toast('匯出失敗：' + err.message);
  }
}

async function saveFile(file) {
  // iOS Safari：用分享面板（可「儲存到檔案」），不在新分頁開 blob: 網址
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.warn('分享失敗，改用下載', err);
    }
  }
  const a = el(`<a download="${esc(file.name)}"></a>`);
  a.href = URL.createObjectURL(file);
  document.body.appendChild(a);
  a.click();
  // 太早釋放網址，Safari 會出現 WebKitBlobResource 錯誤，所以保留久一點
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
}

function importBackup() {
  const input = el('<input type="file" accept="application/json,.json" hidden>');
  document.body.appendChild(input);
  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.remove();
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== 'reading-library' || !Array.isArray(data.shelves) || !Array.isArray(data.books)) {
        throw new Error('這不是閱讀心得圖書館的備份檔');
      }
      const ok = await confirmSheet({
        title: '匯入備份？',
        message: `將匯入 ${data.shelves.length} 個書架、${data.books.length} 本書。相同的項目會以備份檔內容覆蓋，其餘資料保留不變。`,
        ok: '匯入',
      });
      if (!ok) return;
      toast('正在匯入…');
      const entries = [];
      for (const s of data.shelves) entries.push(['shelves', s]);
      for (const b of data.books) entries.push(['books', { ...b, photoIds: b.photoIds || [] }]);
      for (const p of data.photos || []) {
        if (!p.data) continue;
        const full = dataURLToBuffer(p.data);
        const thumb = p.thumb ? dataURLToBuffer(p.thumb).data : full.data;
        entries.push(['photos', { id: p.id, bookId: p.bookId, createdAt: p.createdAt, data: full.data, thumb, type: full.type }]);
      }
      await db.commit({ puts: entries });
      toast('匯入完成');
      router();
    } catch (err) {
      console.error(err);
      toast('匯入失敗：' + err.message);
    }
  });
  input.click();
}

/* ---------- 啟動 ---------- */

// 請求瀏覽器保留資料，降低被系統自動清除的機會（第一次上傳照片時也會再請求一次）
let persistAsked = false;
function requestPersistentStorage() {
  if (persistAsked) return;
  persistAsked = true;
  navigator.storage?.persist?.().catch(() => {});
}

async function start() {
  try {
    // 舊版本把照片存成 Blob，在 iOS 上可能失效：轉成 ArrayBuffer，讀不到的標記為損壞
    const { broken } = await db.migratePhotos();
    if (broken) toast(`有 ${broken} 張舊照片無法讀取，請重新上傳`);
  } catch (err) {
    console.error('資料轉換失敗', err);
  }
  window.addEventListener('hashchange', router);
  router();
  requestPersistentStorage();
}

start();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
