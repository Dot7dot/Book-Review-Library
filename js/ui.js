// 共用 UI：圖示、跳出面板、確認框、提示訊息

const svg = (body, extra = '') =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" ${extra}>${body}</svg>`;

export const icons = {
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  back: svg('<path d="M14.5 5.5L8 12l6.5 6.5"/>'),
  more: svg('<circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/>', 'class="fill"'),
  camera: svg('<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.6-2.2h5.8L16.5 7h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="12.8" r="3.3"/>'),
  image: svg('<rect x="4" y="4.5" width="16" height="15" rx="3"/><circle cx="9.2" cy="9.6" r="1.5"/><path d="M20 15.5l-4.6-4.6a1 1 0 0 0-1.4 0L6.5 18.4"/>'),
  search: svg('<circle cx="11" cy="11" r="6.2"/><path d="M20 20l-4.4-4.4"/>'),
  close: svg('<path d="M7 7l10 10M17 7L7 17"/>'),
  left: svg('<path d="M14.5 5.5L8 12l6.5 6.5"/>'),
  right: svg('<path d="M9.5 5.5L16 12l-6.5 6.5"/>'),
  chevron: svg('<path d="M10 6.5l5.5 5.5-5.5 5.5"/>'),
  check: svg('<path d="M5.5 12.5l4 4 9-9"/>'),
  trash: svg('<path d="M5 7h14M10 7V5.5A1.5 1.5 0 0 1 11.5 4h1A1.5 1.5 0 0 1 14 5.5V7M7 7l.8 11.2A2 2 0 0 0 9.8 20h4.4a2 2 0 0 0 2-1.8L17 7"/>'),
  edit: svg('<path d="M14.5 5.5l4 4M4.5 19.5l1-4.2L15.8 5a1.4 1.4 0 0 1 2 0l1.2 1.2a1.4 1.4 0 0 1 0 2L8.7 18.5z"/>'),
  move: svg('<path d="M4 7.5h11M4 12h7M4 16.5h5M15 13.5l3.5 3-3.5 3M18.5 16.5H13"/>'),
  palette: svg('<path d="M12 4a8 8 0 1 0 0 16c1.1 0 1.5-.8 1.2-1.6-.4-1 .2-2 1.3-2H17a3 3 0 0 0 3-3c0-5-3.6-9.4-8-9.4z"/><circle cx="8" cy="11" r="1"/><circle cx="12" cy="8" r="1"/><circle cx="16" cy="11" r="1"/>'),
  cover: svg('<path d="M7 4.5h10a1 1 0 0 1 1 1v14l-6-3.8-6 3.8v-14a1 1 0 0 1 1-1z"/>'),
  download: svg('<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>'),
  upload: svg('<path d="M12 15.5v-11M7.5 9L12 4.5 16.5 9M5 19.5h14"/>'),
  share: svg('<path d="M12 14.5V4M8.5 7.5L12 4l3.5 3.5M8 10.5H6.5A1.5 1.5 0 0 0 5 12v6.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V12a1.5 1.5 0 0 0-1.5-1.5H16"/>'),
  book: svg('<path d="M5 5.5A1.5 1.5 0 0 1 6.5 4H18v13H6.5A1.5 1.5 0 0 0 5 18.5z"/><path d="M5 18.5A1.5 1.5 0 0 0 6.5 20H18v-3"/>'),
};

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC_MAP[c]);

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

// 木質調色票（id 存在資料中，不可更改；色碼微調為低彩度的自然色，文字對比皆達 WCAG AA）
export const COLORS = [
  { id: 'maple', hex: '#D7BC97', name: '楓木' },
  { id: 'oak', hex: '#C49A6E', name: '橡木' },
  { id: 'teak', hex: '#93694A', name: '柚木' },
  { id: 'walnut', hex: '#5F4535', name: '胡桃木' },
  { id: 'moss', hex: '#97A58A', name: '苔綠' },
  { id: 'clay', hex: '#A2624D', name: '陶土' },
  { id: 'linen', hex: '#E5DACA', name: '亞麻' },
  { id: 'ink', hex: '#48535D', name: '墨灰' },
];

export function colorHex(id) {
  return (COLORS.find((c) => c.id === id) || COLORS[1]).hex;
}

export function colorName(id) {
  return (COLORS.find((c) => c.id === id) || COLORS[1]).name;
}

const INK_DARK = '#2A211B';
const INK_LIGHT = '#FFFAF2';

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

// 根據底色選對比較高的文字顏色
export function textOn(hex) {
  const l = luminance(hex);
  const onDark = (luminance(INK_LIGHT) + 0.05) / (l + 0.05);
  const onLight = (l + 0.05) / (luminance(INK_DARK) + 0.05);
  return onLight >= onDark ? INK_DARK : INK_LIGHT;
}

export const isLight = (hex) => textOn(hex) === INK_DARK;

let openSheets = 0;

// 向下拖曳面板頂部即可關閉
function enableDragToClose(handle, sheet, close) {
  let startY = null, dy = 0, lastY = 0, lastT = 0, speed = 0;
  handle.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || e.target.closest('button, input, a, textarea')) return;
    startY = lastY = e.clientY;
    lastT = e.timeStamp;
    dy = speed = 0;
    handle.setPointerCapture?.(e.pointerId);
    sheet.classList.add('is-dragging');
  });
  handle.addEventListener('pointermove', (e) => {
    if (startY === null) return;
    const d = e.clientY - startY;
    // 往上拉時加阻尼
    dy = d > 0 ? d : -Math.sqrt(-d) * 2;
    const dt = e.timeStamp - lastT;
    if (dt > 0) speed = (e.clientY - lastY) / dt;
    lastY = e.clientY;
    lastT = e.timeStamp;
    sheet.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (startY === null) return;
    startY = null;
    sheet.classList.remove('is-dragging');
    sheet.style.transform = '';
    if (dy > 110 || (dy > 24 && speed > 0.55)) close(undefined);
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}

export function openSheet({ title, html = '', actions = [], onMount, className = '' }) {
  return new Promise((resolve) => {
    const root = el(`
      <div class="sheet-backdrop">
        <div class="sheet ${className}" role="dialog" aria-modal="true" tabindex="-1" ${title ? `aria-label="${esc(title)}"` : ''}>
          <div class="sheet__drag">
            <div class="sheet__grip" aria-hidden="true"></div>
            ${title ? `<h2 class="sheet__title">${esc(title)}</h2>` : ''}
          </div>
          <div class="sheet__body">${html}</div>
          ${actions.length ? `<div class="sheet__actions ${actions.length === 1 ? 'sheet__actions--single' : ''}">${actions
            .map((a, i) => `<button type="button" class="btn btn--${a.kind || 'light'}" data-action="${i}">${esc(a.label)}</button>`)
            .join('')}</div>` : ''}
        </div>
      </div>`);
    const sheet = root.querySelector('.sheet');
    const prevFocus = document.activeElement;
    document.body.appendChild(root);
    openSheets++;
    document.body.classList.add('has-sheet');
    // 先讓瀏覽器畫出初始位置，再加上 is-open 觸發彈簧動畫
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('is-open')));
    sheet.focus({ preventScroll: true });

    let closed = false;
    const onKey = (e) => { if (e.key === 'Escape') close(undefined); };
    const close = (value) => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey);
      root.classList.add('is-closing');
      setTimeout(() => {
        root.remove();
        if (--openSheets === 0) document.body.classList.remove('has-sheet');
        // 焦點沒有去處時，回到開啟面板的按鈕（不重新聚焦輸入框，避免手機鍵盤跳出）
        const lost = !document.activeElement || document.activeElement === document.body;
        if (lost && prevFocus?.matches?.('button') && prevFocus.isConnected) prevFocus.focus({ preventScroll: true });
      }, 240);
      resolve(value);
    };
    const api = { root, close };

    document.addEventListener('keydown', onKey);
    root.addEventListener('click', (e) => { if (e.target === root) close(undefined); });
    root.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const a = actions[+btn.dataset.action];
        const value = a.getValue ? a.getValue(api) : a.value;
        if (value !== false) close(value);
      });
    });
    enableDragToClose(root.querySelector('.sheet__drag'), sheet, close);
    onMount && onMount(api);
  });
}

export function confirmSheet({ title, message, ok = '確定', danger = false }) {
  return openSheet({
    title,
    className: 'sheet--confirm',
    html: message ? `<p class="sheet__text">${esc(message)}</p>` : '',
    actions: [
      { label: '取消', value: false, getValue: () => null },
      { label: ok, kind: danger ? 'danger' : 'wood', value: true },
    ],
  }).then((v) => v === true);
}

// items: [{ key, label, icon, color, danger, hint }]（color 為色碼時以色塊代替圖示）
export function menuSheet(items, title) {
  return openSheet({
    title,
    className: 'sheet--menu',
    html: `<div class="menu-list">${items
      .map((it) => `<button type="button" class="menu-item ${it.danger ? 'is-danger' : ''}" data-key="${esc(it.key)}">
          ${it.color
            ? `<span class="icon is-color" style="--c:${esc(it.color)}"></span>`
            : `<span class="icon">${icons[it.icon] || ''}</span>`}
          <span class="menu-item__label">${esc(it.label)}${it.hint ? `<small>${esc(it.hint)}</small>` : ''}</span>
        </button>`)
      .join('')}</div>`,
    actions: [{ label: '取消', getValue: () => null }],
    onMount: ({ root, close }) => {
      root.querySelectorAll('[data-key]').forEach((b) => b.addEventListener('click', () => close(b.dataset.key)));
    },
  });
}

let toastTimer;
export function toast(message) {
  let t = document.querySelector('.toast');
  if (!t) {
    t = el('<div class="toast" role="status" aria-live="polite"></div>');
    document.body.appendChild(t);
  }
  t.textContent = message;
  // 重新觸發進場動畫
  t.classList.remove('is-show');
  void t.offsetWidth;
  t.classList.add('is-show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-show'), 2400);
}

export function formatDate(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
}

export function formatDateTime(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${formatDate(ts)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
