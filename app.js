import { CATEGORY_PALETTE, DRIVE_BACKUP_FILENAME } from './config.js';
import {
  exportPlainText,
  generateId,
  loadData,
  loadSettings,
  mergeDatasets,
  saveData,
  saveSettings
} from './storage.js';
import {
  clearToken,
  hasActiveToken,
  syncWithGoogleDrive
} from './drive-sync.js';

// Application State
let appData = loadData();
let settings = loadSettings();

const uiState = {
  activeCategory: 'ALL', // 'ALL' | 'FAVORITES' | categoryId
  searchQuery: '',
  sortBy: 'newest',
  selectedFormCategoryId: '',
  selectedColorHex: CATEGORY_PALETTE[0].hex,
  syncStatus: 'idle', // 'idle' | 'syncing' | 'synced' | 'pending' | 'error'
  syncMessage: '',
  deferredInstallPrompt: null
};

let autoSyncTimer = null;
let toastTimer = null;

// DOM References
const els = {
  brandHomeBtn: document.getElementById('brand-home-btn'),
  totalCountLabel: document.getElementById('total-count-label'),
  headerSyncBtn: document.getElementById('header-sync-btn'),
  headerSyncDot: document.getElementById('header-sync-dot'),
  headerSyncText: document.getElementById('header-sync-text'),
  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  themeIconSun: document.getElementById('theme-icon-sun'),
  themeIconMoon: document.getElementById('theme-icon-moon'),
  openSettingsBtn: document.getElementById('open-settings-btn'),
  searchInput: document.getElementById('search-input'),
  searchClearBtn: document.getElementById('search-clear-btn'),
  categoryPickerBtn: document.getElementById('category-picker-btn'),
  categoryPickerDot: document.getElementById('category-picker-dot'),
  categoryPickerLabel: document.getElementById('category-picker-label'),
  categoryPickerCount: document.getElementById('category-picker-count'),
  favoriteFilterBtn: document.getElementById('favorite-filter-btn'),
  favoriteFilterCount: document.getElementById('favorite-filter-count'),
  openCategoryManagerBtn: document.getElementById('open-category-manager-btn'),
  categoryPickerModal: document.getElementById('category-picker-modal'),
  pickerManageCatsBtn: document.getElementById('picker-manage-cats-btn'),
  catSearchWrap: document.getElementById('cat-search-wrap'),
  catSearchInput: document.getElementById('cat-search-input'),
  categoryGridList: document.getElementById('category-grid-list'),
  resultSummary: document.getElementById('result-summary'),
  sortSelect: document.getElementById('sort-select'),
  quotesList: document.getElementById('quotes-list'),
  emptyState: document.getElementById('empty-state'),
  emptyTitle: document.getElementById('empty-title'),
  emptyDesc: document.getElementById('empty-desc'),
  emptyActionBtn: document.getElementById('empty-action-btn'),
  addQuoteFab: document.getElementById('add-quote-fab'),

  // Quote Modal
  quoteModal: document.getElementById('quote-modal'),
  quoteModalTitle: document.getElementById('quote-modal-title'),
  quoteForm: document.getElementById('quote-form'),
  quoteIdInput: document.getElementById('quote-id-input'),
  quoteTextInput: document.getElementById('quote-text-input'),
  formCategoryPicker: document.getElementById('form-category-picker'),
  inlineAddCatToggle: document.getElementById('inline-add-cat-toggle'),
  inlineCatAdder: document.getElementById('inline-cat-adder'),
  inlineCatName: document.getElementById('inline-cat-name'),
  inlineCatSave: document.getElementById('inline-cat-save'),
  quoteSourceInput: document.getElementById('quote-source-input'),
  quoteNoteInput: document.getElementById('quote-note-input'),
  quoteFavoriteInput: document.getElementById('quote-favorite-input'),
  deleteQuoteBtn: document.getElementById('delete-quote-btn'),

  // Category Modal
  categoryModal: document.getElementById('category-modal'),
  categoryForm: document.getElementById('category-form'),
  categoryEditId: document.getElementById('category-edit-id'),
  categoryFormLabel: document.getElementById('category-form-label'),
  categoryNameInput: document.getElementById('category-name-input'),
  categorySubmitBtn: document.getElementById('category-submit-btn'),
  categoryCancelEditBtn: document.getElementById('category-cancel-edit-btn'),
  categoryColorPalette: document.getElementById('category-color-palette'),
  categoryManageList: document.getElementById('category-manage-list'),

  // Sync Modal
  syncModal: document.getElementById('sync-modal'),
  syncStatusText: document.getElementById('sync-status-text'),
  syncLastTime: document.getElementById('sync-last-time'),
  syncFilenameLabel: document.getElementById('sync-filename-label'),
  googleClientIdInput: document.getElementById('google-client-id-input'),
  saveClientIdBtn: document.getElementById('save-client-id-btn'),
  autoSyncCheckbox: document.getElementById('auto-sync-checkbox'),
  syncNowBtn: document.getElementById('sync-now-btn'),
  disconnectDriveBtn: document.getElementById('disconnect-drive-btn'),
  currentOriginText: document.getElementById('current-origin-text'),
  copyOriginBtn: document.getElementById('copy-origin-btn'),
  exportJsonBtn: document.getElementById('export-json-btn'),
  importJsonBtn: document.getElementById('import-json-btn'),
  exportTxtBtn: document.getElementById('export-txt-btn'),
  importFileInput: document.getElementById('import-file-input'),
  pwaInstallBtn: document.getElementById('pwa-install-btn'),

  toast: document.getElementById('toast')
};

// Utilities
function getActiveCategories() {
  return appData.categories
    .filter((c) => !c.deleted)
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
}

function getActiveQuotes() {
  return appData.quotes.filter((q) => !q.deleted);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function highlightText(rawText, query) {
  const escaped = escapeHtml(rawText);
  const q = (query || '').trim();
  if (!q) return escaped;
  const escapedRegex = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return escaped.replace(new RegExp(`(${escapedRegex})`, 'gi'), '<mark>$1</mark>');
}

function formatDate(timestamp) {
  if (!timestamp) return '';
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}/${m}/${day}`;
}

function formatDateTime(timestamp) {
  if (!timestamp) return '從未同步';
  return new Date(timestamp).toLocaleString('zh-TW', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function hexToRgba(hex, alpha) {
  const clean = (hex || '#4B4A48').replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0');
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function showToast(message, duration = 2600) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, duration);
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Theme Handling
function applyTheme() {
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved = settings.theme === 'auto' ? (prefersDark ? 'dark' : 'light') : settings.theme;
  document.documentElement.setAttribute('data-theme', resolved);
  els.themeIconSun.classList.toggle('hidden', resolved !== 'dark');
  els.themeIconMoon.classList.toggle('hidden', resolved === 'dark');
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme');
  settings.theme = current === 'dark' ? 'light' : 'dark';
  saveSettings(settings);
  applyTheme();
}

// Persist + Trigger Auto Sync
function commitDataChange() {
  appData = saveData(appData);
  renderAll();

  if (settings.googleClientId && settings.driveConnected) {
    uiState.syncStatus = 'pending';
    renderSyncUI();

    if (settings.autoSync && navigator.onLine && hasActiveToken()) {
      clearTimeout(autoSyncTimer);
      autoSyncTimer = setTimeout(() => {
        runGoogleDriveSync({ interactive: false, silentToast: true });
      }, 1500);
    }
  }
}

// Rendering
function renderAll() {
  renderHeaderStats();
  renderCategoryTabs();
  renderQuotes();
  renderSyncUI();
}

function renderHeaderStats() {
  const count = getActiveQuotes().length;
  els.totalCountLabel.textContent = count > 0 ? `已收藏 ${count} 則佳句` : '隨身佳句集';
}

function renderCategoryTabs() {
  const categories = getActiveCategories();
  const quotes = getActiveQuotes();
  const favoriteCount = quotes.filter((q) => q.favorite).length;

  const countByCat = new Map();
  for (const q of quotes) {
    countByCat.set(q.categoryId, (countByCat.get(q.categoryId) || 0) + 1);
  }

  // If currently selected category was deleted, fall back to ALL
  if (
    uiState.activeCategory !== 'ALL' &&
    uiState.activeCategory !== 'FAVORITES' &&
    !categories.some((c) => c.id === uiState.activeCategory)
  ) {
    uiState.activeCategory = 'ALL';
  }

  // Update top dropdown trigger button
  if (uiState.activeCategory === 'ALL') {
    els.categoryPickerDot.style.background = 'var(--accent)';
    els.categoryPickerLabel.textContent = '全部分類';
    els.categoryPickerCount.textContent = String(quotes.length);
    els.categoryPickerBtn.classList.remove('has-filter');
  } else if (uiState.activeCategory === 'FAVORITES') {
    els.categoryPickerDot.style.background = '#D1922D';
    els.categoryPickerLabel.textContent = '★ 精選收藏';
    els.categoryPickerCount.textContent = String(favoriteCount);
    els.categoryPickerBtn.classList.add('has-filter');
  } else {
    const activeCat = categories.find((c) => c.id === uiState.activeCategory);
    els.categoryPickerDot.style.background = activeCat?.color || 'var(--accent)';
    els.categoryPickerLabel.textContent = activeCat?.name || '未分類';
    els.categoryPickerCount.textContent = String(countByCat.get(uiState.activeCategory) || 0);
    els.categoryPickerBtn.classList.add('has-filter');
  }

  // Update quick favorites toggle
  const isFavActive = uiState.activeCategory === 'FAVORITES';
  els.favoriteFilterBtn.classList.toggle('active', isFavActive);
  els.favoriteFilterBtn.setAttribute('aria-pressed', String(isFavActive));
  els.favoriteFilterCount.textContent = String(favoriteCount);

  // If category picker modal is currently open, refresh its grid too
  if (!els.categoryPickerModal.classList.contains('hidden')) {
    renderCategoryPickerGrid();
  }
}

function renderCategoryPickerGrid() {
  const categories = getActiveCategories();
  const quotes = getActiveQuotes();
  const favoriteCount = quotes.filter((q) => q.favorite).length;
  const countByCat = new Map();
  for (const q of quotes) {
    countByCat.set(q.categoryId, (countByCat.get(q.categoryId) || 0) + 1);
  }

  // Show search bar automatically when there are 6+ categories
  const showSearch = categories.length >= 6;
  els.catSearchWrap.classList.toggle('hidden', !showSearch);
  const keyword = showSearch ? (els.catSearchInput.value || '').trim().toLowerCase() : '';

  const tiles = [];

  if (!keyword || '全部分類'.includes(keyword)) {
    const active = uiState.activeCategory === 'ALL';
    tiles.push(`<button type="button" class="cat-grid-tile ${active ? 'active' : ''}" data-pick-filter="ALL">
      <div class="cat-grid-tile-top">
        <span class="cat-grid-dot" style="background:var(--accent)"></span>
        ${active ? '<span class="cat-grid-check">✓</span>' : ''}
      </div>
      <span class="cat-grid-name">全部分類</span>
      <span class="cat-grid-count">${quotes.length} 則</span>
    </button>`);
  }

  if (!keyword || '精選收藏'.includes(keyword)) {
    const active = uiState.activeCategory === 'FAVORITES';
    tiles.push(`<button type="button" class="cat-grid-tile ${active ? 'active' : ''}" data-pick-filter="FAVORITES">
      <div class="cat-grid-tile-top">
        <span class="cat-grid-dot" style="background:#D1922D"></span>
        ${active ? '<span class="cat-grid-check">✓</span>' : ''}
      </div>
      <span class="cat-grid-name">★ 精選收藏</span>
      <span class="cat-grid-count">${favoriteCount} 則</span>
    </button>`);
  }

  const filteredCats = keyword
    ? categories.filter((c) => c.name.toLowerCase().includes(keyword))
    : categories;

  for (const cat of filteredCats) {
    const active = uiState.activeCategory === cat.id;
    const count = countByCat.get(cat.id) || 0;
    tiles.push(`<button type="button" class="cat-grid-tile ${active ? 'active' : ''}" data-pick-filter="${escapeHtml(cat.id)}">
      <div class="cat-grid-tile-top">
        <span class="cat-grid-dot" style="background:${escapeHtml(cat.color)}"></span>
        ${active ? '<span class="cat-grid-check">✓</span>' : ''}
      </div>
      <span class="cat-grid-name">${escapeHtml(cat.name)}</span>
      <span class="cat-grid-count">${count} 則</span>
    </button>`);
  }

  els.categoryGridList.innerHTML = tiles.length > 0
    ? tiles.join('')
    : `<div class="cat-grid-empty">找不到包含「${escapeHtml(keyword)}」的分類</div>`;
}

function openCategoryPickerModal() {
  els.catSearchInput.value = '';
  renderCategoryPickerGrid();
  els.categoryPickerBtn.setAttribute('aria-expanded', 'true');
  openModal(els.categoryPickerModal);
}

function getFilteredQuotes() {
  const categories = getActiveCategories();
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const query = uiState.searchQuery.trim().toLowerCase();

  let list = getActiveQuotes();

  if (uiState.activeCategory === 'FAVORITES') {
    list = list.filter((q) => q.favorite);
  } else if (uiState.activeCategory !== 'ALL') {
    list = list.filter((q) => q.categoryId === uiState.activeCategory);
  }

  if (query) {
    list = list.filter((q) => {
      const catName = catMap.get(q.categoryId)?.name || '';
      return (
        q.text.toLowerCase().includes(query) ||
        q.source.toLowerCase().includes(query) ||
        q.note.toLowerCase().includes(query) ||
        catName.toLowerCase().includes(query)
      );
    });
  }

  list.sort((a, b) => {
    if (uiState.sortBy === 'updated') return (b.updatedAt || 0) - (a.updatedAt || 0);
    if (uiState.sortBy === 'oldest') return (a.createdAt || 0) - (b.createdAt || 0);
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  return { list, catMap };
}

function renderQuotes() {
  const { list, catMap } = getFilteredQuotes();
  const q = uiState.searchQuery.trim();

  if (q) {
    els.resultSummary.textContent = `找到 ${list.length} 則符合「${q}」的佳句`;
  } else if (uiState.activeCategory === 'FAVORITES') {
    els.resultSummary.textContent = `精選收藏共 ${list.length} 則`;
  } else if (uiState.activeCategory !== 'ALL') {
    const catName = catMap.get(uiState.activeCategory)?.name || '未分類';
    els.resultSummary.textContent = `「${catName}」共 ${list.length} 則佳句`;
  } else {
    els.resultSummary.textContent = `共 ${list.length} 則佳句`;
  }

  if (list.length === 0) {
    els.quotesList.innerHTML = '';
    els.emptyState.classList.remove('hidden');

    if (q) {
      els.emptyTitle.textContent = '找不到相符的佳句';
      els.emptyDesc.textContent = `沒有包含「${q}」的佳句、出處或心得。`;
      els.emptyActionBtn.textContent = '清除搜尋條件';
      els.emptyActionBtn.dataset.action = 'clear-search';
    } else if (uiState.activeCategory === 'FAVORITES') {
      els.emptyTitle.textContent = '還沒有精選收藏';
      els.emptyDesc.textContent = '點擊佳句卡片右上角的星號，即可把最喜歡的句子加入收藏。';
      els.emptyActionBtn.textContent = '回到全部佳句';
      els.emptyActionBtn.dataset.action = 'show-all';
    } else if (uiState.activeCategory !== 'ALL') {
      const catName = catMap.get(uiState.activeCategory)?.name || '';
      els.emptyTitle.textContent = `「${catName}」還沒有佳句`;
      els.emptyDesc.textContent = '看到打動人心的好句時，隨時記在這裡吧。';
      els.emptyActionBtn.textContent = `在「${catName}」記一句`;
      els.emptyActionBtn.dataset.action = 'add-quote';
    } else {
      els.emptyTitle.textContent = '還沒有記下佳句';
      els.emptyDesc.textContent = '點擊右下角「記一句」，隨時收藏好句與心得。';
      els.emptyActionBtn.textContent = '記下第一句';
      els.emptyActionBtn.dataset.action = 'add-quote';
    }
    return;
  }

  els.emptyState.classList.add('hidden');

  els.quotesList.innerHTML = list
    .map((quote) => {
      const cat = catMap.get(quote.categoryId);
      const catName = cat ? cat.name : '未分類';
      const catColor = cat ? cat.color : '#6E685F';
      const badgeStyle = `color:${catColor};background:${hexToRgba(catColor, 0.11)};border-color:${hexToRgba(catColor, 0.24)}`;

      const sourceHtml = quote.source.trim()
        ? `<div class="quote-source">—— ${highlightText(quote.source.trim(), q)}</div>`
        : '';

      const noteHtml = quote.note.trim()
        ? `<div class="quote-note"><span class="quote-note-label">心得</span>${highlightText(quote.note.trim(), q)}</div>`
        : '';

      const badgeHtml = cat
        ? `<button type="button" class="quote-cat-badge clickable" data-action="filter-category" data-cat-id="${escapeHtml(cat.id)}" style="${badgeStyle}" title="查看「${escapeHtml(catName)}」分類">
            <span class="dot" style="background:${escapeHtml(catColor)}"></span>
            ${escapeHtml(catName)}
          </button>`
        : `<span class="quote-cat-badge" style="${badgeStyle}">
            <span class="dot" style="background:${escapeHtml(catColor)}"></span>
            ${escapeHtml(catName)}
          </span>`;

      return `<article class="quote-card" data-quote-id="${escapeHtml(quote.id)}">
        <div class="quote-card-head">
          ${badgeHtml}
          <div class="quote-head-right">
            <span class="quote-date">${formatDate(quote.createdAt)}</span>
            <button type="button" class="star-btn ${quote.favorite ? 'active' : ''}" data-action="toggle-favorite" aria-label="${quote.favorite ? '取消收藏' : '加入收藏'}" title="${quote.favorite ? '取消收藏' : '加入收藏'}">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="${quote.favorite ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
              </svg>
            </button>
          </div>
        </div>
        <p class="quote-text">${highlightText(quote.text, q)}</p>
        ${sourceHtml}
        ${noteHtml}
        <div class="quote-card-actions">
          <button type="button" class="card-action-btn" data-action="copy">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect width="14" height="14" x="8" y="8" rx="2" ry="2"></rect>
              <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"></path>
            </svg>
            複製
          </button>
          <button type="button" class="card-action-btn" data-action="edit">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 20h9"></path>
              <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z"></path>
            </svg>
            編輯
          </button>
        </div>
      </article>`;
    })
    .join('');
}

function renderSyncUI() {
  els.syncFilenameLabel.textContent = DRIVE_BACKUP_FILENAME;
  els.syncLastTime.textContent = formatDateTime(settings.lastSyncedAt);
  els.googleClientIdInput.value = settings.googleClientId || '';
  els.autoSyncCheckbox.checked = Boolean(settings.autoSync);
  els.currentOriginText.textContent = window.location.origin;

  const isConfigured = Boolean((settings.googleClientId || '').trim());
  const isConnected = Boolean(settings.driveConnected && isConfigured);
  els.disconnectDriveBtn.classList.toggle('hidden', !isConnected);

  els.headerSyncDot.className = 'sync-dot';

  if (uiState.syncStatus === 'syncing') {
    els.headerSyncDot.classList.add('syncing');
    els.headerSyncText.textContent = '同步中…';
    els.syncStatusText.textContent = '正在與 Google 雲端硬碟同步…';
    els.syncNowBtn.disabled = true;
    els.syncNowBtn.textContent = '同步中…';
    return;
  }

  els.syncNowBtn.disabled = false;

  if (!navigator.onLine) {
    els.headerSyncText.textContent = '離線模式';
    els.syncStatusText.textContent = '目前離線（已儲存於手機本機）';
    els.syncNowBtn.textContent = '目前離線';
    return;
  }

  if (uiState.syncStatus === 'error') {
    els.headerSyncDot.classList.add('error');
    els.headerSyncText.textContent = '同步異常';
    els.syncStatusText.textContent = uiState.syncMessage || '同步失敗，請再試一次';
    els.syncNowBtn.textContent = '重新同步 Google 雲端硬碟';
    return;
  }

  if (!isConfigured) {
    els.headerSyncText.textContent = '設定雲端';
    els.syncStatusText.textContent = '尚未填入 Google Client ID（僅存本機）';
    els.syncNowBtn.textContent = '連接並同步 Google 雲端硬碟';
    return;
  }

  if (uiState.syncStatus === 'pending') {
    els.headerSyncDot.classList.add('pending');
    els.headerSyncText.textContent = '待同步';
    els.syncStatusText.textContent = '有新變更尚未上傳至 Google 雲端硬碟';
    els.syncNowBtn.textContent = '立即同步（雙向合併）';
    return;
  }

  if (isConnected) {
    els.headerSyncDot.classList.add('synced');
    els.headerSyncText.textContent = '已同步';
    els.syncStatusText.textContent = hasActiveToken()
      ? '已連接 Google 雲端硬碟'
      : '已設定（點選「立即同步」更新雲端）';
    els.syncNowBtn.textContent = '立即同步（雙向合併）';
  } else {
    els.headerSyncText.textContent = '連接雲端';
    els.syncStatusText.textContent = '已填入 Client ID，尚未首次同步';
    els.syncNowBtn.textContent = '連接並立即同步 Google 雲端硬碟';
  }
}

// Modals
function openModal(modalEl) {
  modalEl.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeModal(modalEl) {
  modalEl.classList.add('hidden');
  if (modalEl === els.categoryPickerModal) {
    els.categoryPickerBtn.setAttribute('aria-expanded', 'false');
  }
  const anyOpen = document.querySelector('.modal-backdrop:not(.hidden)');
  if (!anyOpen) {
    document.body.style.overflow = '';
  }
}

// Quote Add / Edit Flow
function renderFormCategoryPicker(selectedId) {
  const categories = getActiveCategories();
  uiState.selectedFormCategoryId =
    selectedId && categories.some((c) => c.id === selectedId)
      ? selectedId
      : categories[0]?.id || '';

  els.formCategoryPicker.innerHTML = categories
    .map((cat) => {
      const selected = cat.id === uiState.selectedFormCategoryId ? 'selected' : '';
      return `<button type="button" class="picker-chip ${selected}" data-pick-cat="${escapeHtml(cat.id)}">
        <span class="dot" style="background:${escapeHtml(cat.color)}"></span>
        <span>${escapeHtml(cat.name)}</span>
      </button>`;
    })
    .join('');
}

function openQuoteModal(quote = null) {
  els.inlineCatAdder.classList.add('hidden');
  els.inlineCatName.value = '';

  if (quote) {
    els.quoteModalTitle.textContent = '編輯佳句';
    els.quoteIdInput.value = quote.id;
    els.quoteTextInput.value = quote.text;
    els.quoteSourceInput.value = quote.source || '';
    els.quoteNoteInput.value = quote.note || '';
    els.quoteFavoriteInput.checked = Boolean(quote.favorite);
    els.deleteQuoteBtn.classList.remove('hidden');
    renderFormCategoryPicker(quote.categoryId);
  } else {
    els.quoteModalTitle.textContent = '記下好句';
    els.quoteIdInput.value = '';
    els.quoteTextInput.value = '';
    els.quoteSourceInput.value = '';
    els.quoteNoteInput.value = '';
    els.quoteFavoriteInput.checked = uiState.activeCategory === 'FAVORITES';
    els.deleteQuoteBtn.classList.add('hidden');
    const preselect =
      uiState.activeCategory !== 'ALL' && uiState.activeCategory !== 'FAVORITES'
        ? uiState.activeCategory
        : getActiveCategories()[0]?.id || '';
    renderFormCategoryPicker(preselect);
  }

  openModal(els.quoteModal);
  setTimeout(() => els.quoteTextInput.focus(), 80);
}

function handleQuoteFormSubmit(e) {
  e.preventDefault();
  const text = els.quoteTextInput.value.trim();
  if (!text) {
    showToast('請輸入佳句內容');
    els.quoteTextInput.focus();
    return;
  }

  const now = Date.now();
  const id = els.quoteIdInput.value;
  const payload = {
    text,
    categoryId: uiState.selectedFormCategoryId || getActiveCategories()[0]?.id || '',
    source: els.quoteSourceInput.value.trim(),
    note: els.quoteNoteInput.value.trim(),
    favorite: els.quoteFavoriteInput.checked,
    updatedAt: now
  };

  if (id) {
    const existing = appData.quotes.find((q) => q.id === id);
    if (existing) {
      Object.assign(existing, payload);
    }
    showToast('已更新佳句');
  } else {
    appData.quotes.unshift({
      id: generateId('q'),
      ...payload,
      createdAt: now,
      deleted: false
    });
    showToast('已記下這則佳句');
  }

  commitDataChange();
  closeModal(els.quoteModal);
}

function handleDeleteQuote() {
  const id = els.quoteIdInput.value;
  if (!id) return;
  if (!window.confirm('確定要刪除這則佳句嗎？')) return;

  const existing = appData.quotes.find((q) => q.id === id);
  if (existing) {
    existing.deleted = true;
    existing.updatedAt = Date.now();
    commitDataChange();
    showToast('已刪除佳句');
  }
  closeModal(els.quoteModal);
}

function handleInlineCategoryAdd() {
  const name = els.inlineCatName.value.trim();
  if (!name) return;

  const duplicate = getActiveCategories().find((c) => c.name === name);
  if (duplicate) {
    renderFormCategoryPicker(duplicate.id);
    els.inlineCatAdder.classList.add('hidden');
    els.inlineCatName.value = '';
    showToast(`已選擇既有分類「${name}」`);
    return;
  }

  const activeCats = getActiveCategories();
  const color = CATEGORY_PALETTE[activeCats.length % CATEGORY_PALETTE.length].hex;
  const newCat = {
    id: generateId('cat'),
    name,
    color,
    order: activeCats.length,
    updatedAt: Date.now(),
    deleted: false
  };
  appData.categories.push(newCat);
  commitDataChange();
  renderFormCategoryPicker(newCat.id);
  els.inlineCatAdder.classList.add('hidden');
  els.inlineCatName.value = '';
  showToast(`已新增分類「${name}」`);
}

// Category Manager Flow
function renderColorPalette() {
  els.categoryColorPalette.innerHTML = CATEGORY_PALETTE.map((c) => {
    const selected = c.hex === uiState.selectedColorHex ? 'selected' : '';
    return `<button
      type="button"
      class="color-swatch ${selected}"
      data-color="${c.hex}"
      style="background:${c.hex}"
      title="${c.name}"
      aria-label="${c.name}"
    ></button>`;
  }).join('');
}

function resetCategoryForm() {
  els.categoryEditId.value = '';
  els.categoryFormLabel.textContent = '新增分類';
  els.categoryNameInput.value = '';
  els.categorySubmitBtn.textContent = '新增';
  els.categoryCancelEditBtn.classList.add('hidden');
  const nextColor = CATEGORY_PALETTE[getActiveCategories().length % CATEGORY_PALETTE.length].hex;
  uiState.selectedColorHex = nextColor;
  renderColorPalette();
}

function renderCategoryManageList() {
  const categories = getActiveCategories();
  const quotes = getActiveQuotes();
  const countByCat = new Map();
  for (const q of quotes) {
    countByCat.set(q.categoryId, (countByCat.get(q.categoryId) || 0) + 1);
  }

  els.categoryManageList.innerHTML = categories
    .map((cat) => {
      const count = countByCat.get(cat.id) || 0;
      return `<div class="category-row" data-cat-id="${escapeHtml(cat.id)}">
        <div class="category-row-info">
          <span class="category-row-dot" style="background:${escapeHtml(cat.color)}"></span>
          <span class="category-row-name">${escapeHtml(cat.name)}</span>
          <span class="category-row-count">${count} 則</span>
        </div>
        <div class="category-row-actions">
          <button type="button" class="btn btn-ghost btn-sm" data-cat-action="edit">編輯</button>
          <button type="button" class="btn btn-danger-ghost btn-sm" data-cat-action="delete">刪除</button>
        </div>
      </div>`;
    })
    .join('');
}

function openCategoryModal() {
  resetCategoryForm();
  renderCategoryManageList();
  openModal(els.categoryModal);
}

function handleCategoryFormSubmit(e) {
  e.preventDefault();
  const name = els.categoryNameInput.value.trim();
  if (!name) return;

  const editId = els.categoryEditId.value;
  const now = Date.now();

  if (editId) {
    const existing = appData.categories.find((c) => c.id === editId && !c.deleted);
    if (existing) {
      existing.name = name;
      existing.color = uiState.selectedColorHex;
      existing.updatedAt = now;
      commitDataChange();
      showToast(`已更新分類「${name}」`);
    }
  } else {
    const dup = getActiveCategories().find((c) => c.name === name);
    if (dup) {
      showToast('已經有相同名稱的分類了');
      return;
    }
    appData.categories.push({
      id: generateId('cat'),
      name,
      color: uiState.selectedColorHex,
      order: getActiveCategories().length,
      updatedAt: now,
      deleted: false
    });
    commitDataChange();
    showToast(`已新增分類「${name}」`);
  }

  resetCategoryForm();
  renderCategoryManageList();
}

function handleCategoryListClick(e) {
  const btn = e.target.closest('[data-cat-action]');
  if (!btn) return;
  const row = btn.closest('[data-cat-id]');
  const catId = row?.dataset.catId;
  const cat = appData.categories.find((c) => c.id === catId && !c.deleted);
  if (!cat) return;

  if (btn.dataset.catAction === 'edit') {
    els.categoryEditId.value = cat.id;
    els.categoryFormLabel.textContent = `編輯分類「${cat.name}」`;
    els.categoryNameInput.value = cat.name;
    els.categorySubmitBtn.textContent = '儲存';
    els.categoryCancelEditBtn.classList.remove('hidden');
    uiState.selectedColorHex = cat.color || CATEGORY_PALETTE[0].hex;
    renderColorPalette();
    els.categoryNameInput.focus();
  } else if (btn.dataset.catAction === 'delete') {
    const activeCats = getActiveCategories();
    if (activeCats.length <= 1) {
      showToast('至少需保留一個分類');
      return;
    }
    const affectedCount = getActiveQuotes().filter((q) => q.categoryId === cat.id).length;
    const msg = affectedCount > 0
      ? `「${cat.name}」內有 ${affectedCount} 則佳句，刪除分類後這些佳句會保留並標示為「未分類」，確定要刪除嗎？`
      : `確定要刪除分類「${cat.name}」嗎？`;
    if (!window.confirm(msg)) return;

    cat.deleted = true;
    cat.updatedAt = Date.now();
    commitDataChange();
    renderCategoryManageList();
    showToast(`已刪除分類「${cat.name}」`);
  }
}

// Google Drive Sync Flow
async function runGoogleDriveSync({ interactive = true, silentToast = false } = {}) {
  const clientId = (els.googleClientIdInput.value || settings.googleClientId || '').trim();
  if (!clientId) {
    openModal(els.syncModal);
    showToast('請先填入 Google OAuth Client ID');
    els.googleClientIdInput.focus();
    return;
  }

  if (clientId !== settings.googleClientId) {
    settings.googleClientId = clientId;
    saveSettings(settings);
  }

  uiState.syncStatus = 'syncing';
  uiState.syncMessage = '';
  renderSyncUI();

  try {
    const result = await syncWithGoogleDrive(appData, {
      clientId,
      cachedFileId: settings.driveFileId,
      interactive
    });

    appData = saveData(result.mergedData);
    settings.driveFileId = result.fileId;
    settings.lastSyncedAt = result.syncedAt;
    settings.driveConnected = true;
    saveSettings(settings);

    uiState.syncStatus = 'synced';
    uiState.syncMessage = '';
    renderAll();

    if (!silentToast) {
      showToast(result.createdNew ? '已在 Google 雲端硬碟建立備份檔！' : 'Google 雲端硬碟雙向同步完成！');
    }
  } catch (err) {
    console.error('Google Drive sync failed:', err);
    uiState.syncStatus = 'error';
    uiState.syncMessage = err.message || '同步失敗';
    renderSyncUI();
    if (!silentToast) {
      showToast(err.message || '同步失敗，請檢查設定', 3800);
    }
  }
}

function handleDisconnectDrive() {
  if (!window.confirm('確定要中斷 Google 雲端硬碟連線嗎？（手機與雲端已儲存的資料都不會被刪除）')) {
    return;
  }
  clearToken();
  settings.driveConnected = false;
  saveSettings(settings);
  uiState.syncStatus = 'idle';
  uiState.syncMessage = '';
  renderSyncUI();
  showToast('已中斷 Google 雲端硬碟連線');
}

// Local Export & Import
function handleExportJson() {
  const dateStr = new Date().toISOString().slice(0, 10);
  downloadFile(
    `拾句集_備份_${dateStr}.json`,
    JSON.stringify(appData, null, 2),
    'application/json;charset=utf-8'
  );
  showToast('已匯出 JSON 備份檔');
}

function handleExportTxt() {
  const dateStr = new Date().toISOString().slice(0, 10);
  downloadFile(
    `拾句集_${dateStr}.txt`,
    exportPlainText(appData),
    'text/plain;charset=utf-8'
  );
  showToast('已匯出純文字檔');
}

function handleImportJson(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || ''));
      if (!parsed || (!Array.isArray(parsed.quotes) && !Array.isArray(parsed.categories))) {
        throw new Error('備份檔格式不正確');
      }
      const beforeCount = getActiveQuotes().length;
      appData = mergeDatasets(appData, parsed);
      commitDataChange();
      const afterCount = getActiveQuotes().length;
      showToast(`匯入完成！目前共 ${afterCount} 則佳句（原 ${beforeCount} 則）`);
    } catch (err) {
      showToast(`匯入失敗：${err.message || '檔案無法解析'}`, 3500);
    } finally {
      els.importFileInput.value = '';
    }
  };
  reader.readAsText(file, 'utf-8');
}

// Quote Card Actions
async function handleQuotesListClick(e) {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const card = btn.closest('[data-quote-id]');
  const quoteId = card?.dataset.quoteId;
  const quote = appData.quotes.find((q) => q.id === quoteId && !q.deleted);
  if (!quote) return;

  const action = btn.dataset.action;

  if (action === 'filter-category') {
    const targetCatId = btn.dataset.catId;
    if (targetCatId && getActiveCategories().some((c) => c.id === targetCatId)) {
      uiState.activeCategory = targetCatId;
      uiState.searchQuery = '';
      els.searchInput.value = '';
      els.searchClearBtn.classList.add('hidden');
      renderCategoryTabs();
      renderQuotes();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    return;
  }

  if (action === 'toggle-favorite') {
    quote.favorite = !quote.favorite;
    quote.updatedAt = Date.now();
    commitDataChange();
    showToast(quote.favorite ? '已加入精選收藏 ★' : '已取消收藏');
  } else if (action === 'edit') {
    openQuoteModal(quote);
  } else if (action === 'copy') {
    const formatted = quote.source.trim()
      ? `「${quote.text.trim()}」\n—— ${quote.source.trim()}`
      : quote.text.trim();
    try {
      await navigator.clipboard.writeText(formatted);
      showToast('已複製佳句到剪貼簿');
    } catch {
      // Fallback for older browsers / non-HTTPS local preview
      const temp = document.createElement('textarea');
      temp.value = formatted;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand('copy');
      temp.remove();
      showToast('已複製佳句到剪貼簿');
    }
  }
}

// Event Listeners
function bindEvents() {
  // Header controls
  els.brandHomeBtn.addEventListener('click', () => {
    document.querySelectorAll('.modal-backdrop:not(.hidden)').forEach(closeModal);
    uiState.activeCategory = 'ALL';
    uiState.searchQuery = '';
    els.searchInput.value = '';
    els.searchClearBtn.classList.add('hidden');
    renderCategoryTabs();
    renderQuotes();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  els.themeToggleBtn.addEventListener('click', toggleTheme);
  els.openSettingsBtn.addEventListener('click', () => {
    renderSyncUI();
    openModal(els.syncModal);
  });
  els.headerSyncBtn.addEventListener('click', () => {
    if (settings.googleClientId && navigator.onLine) {
      runGoogleDriveSync({ interactive: true });
    } else {
      renderSyncUI();
      openModal(els.syncModal);
    }
  });

  // Search
  els.searchInput.addEventListener('input', (e) => {
    uiState.searchQuery = e.target.value;
    els.searchClearBtn.classList.toggle('hidden', !uiState.searchQuery);
    renderQuotes();
  });

  els.searchClearBtn.addEventListener('click', () => {
    uiState.searchQuery = '';
    els.searchInput.value = '';
    els.searchClearBtn.classList.add('hidden');
    renderQuotes();
    els.searchInput.focus();
  });

  // Sort
  els.sortSelect.addEventListener('change', (e) => {
    uiState.sortBy = e.target.value;
    renderQuotes();
  });

  // Category Filter Bar & Grid Picker Modal
  els.categoryPickerBtn.addEventListener('click', openCategoryPickerModal);
  els.openCategoryManagerBtn.addEventListener('click', openCategoryModal);
  els.favoriteFilterBtn.addEventListener('click', () => {
    uiState.activeCategory = uiState.activeCategory === 'FAVORITES' ? 'ALL' : 'FAVORITES';
    renderCategoryTabs();
    renderQuotes();
  });

  els.catSearchInput.addEventListener('input', renderCategoryPickerGrid);

  els.categoryGridList.addEventListener('click', (e) => {
    const tile = e.target.closest('[data-pick-filter]');
    if (!tile) return;
    uiState.activeCategory = tile.dataset.pickFilter;
    closeModal(els.categoryPickerModal);
    renderCategoryTabs();
    renderQuotes();
  });

  els.pickerManageCatsBtn.addEventListener('click', () => {
    closeModal(els.categoryPickerModal);
    openCategoryModal();
  });

  // Quote List Actions
  els.quotesList.addEventListener('click', handleQuotesListClick);

  // Empty State CTA
  els.emptyActionBtn.addEventListener('click', () => {
    const action = els.emptyActionBtn.dataset.action;
    if (action === 'clear-search') {
      uiState.searchQuery = '';
      els.searchInput.value = '';
      els.searchClearBtn.classList.add('hidden');
      renderQuotes();
    } else if (action === 'show-all') {
      uiState.activeCategory = 'ALL';
      renderCategoryTabs();
      renderQuotes();
    } else {
      openQuoteModal(null);
    }
  });

  // FAB
  els.addQuoteFab.addEventListener('click', () => openQuoteModal(null));

  // Quote Form Modal
  els.quoteForm.addEventListener('submit', handleQuoteFormSubmit);
  els.deleteQuoteBtn.addEventListener('click', handleDeleteQuote);

  els.formCategoryPicker.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-pick-cat]');
    if (!chip) return;
    renderFormCategoryPicker(chip.dataset.pickCat);
  });

  els.inlineAddCatToggle.addEventListener('click', () => {
    els.inlineCatAdder.classList.toggle('hidden');
    if (!els.inlineCatAdder.classList.contains('hidden')) {
      els.inlineCatName.focus();
    }
  });
  els.inlineCatSave.addEventListener('click', handleInlineCategoryAdd);
  els.inlineCatName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleInlineCategoryAdd();
    }
  });

  // Category Manager Modal
  els.categoryForm.addEventListener('submit', handleCategoryFormSubmit);
  els.categoryCancelEditBtn.addEventListener('click', resetCategoryForm);
  els.categoryColorPalette.addEventListener('click', (e) => {
    const swatch = e.target.closest('[data-color]');
    if (!swatch) return;
    uiState.selectedColorHex = swatch.dataset.color;
    renderColorPalette();
  });
  els.categoryManageList.addEventListener('click', handleCategoryListClick);

  // Sync & Backup Modal
  els.saveClientIdBtn.addEventListener('click', () => {
    settings.googleClientId = els.googleClientIdInput.value.trim();
    saveSettings(settings);
    renderSyncUI();
    showToast(settings.googleClientId ? '已儲存 Google Client ID' : '已清除 Google Client ID');
  });

  els.autoSyncCheckbox.addEventListener('change', (e) => {
    settings.autoSync = e.target.checked;
    saveSettings(settings);
  });

  els.syncNowBtn.addEventListener('click', () => runGoogleDriveSync({ interactive: true }));
  els.disconnectDriveBtn.addEventListener('click', handleDisconnectDrive);

  els.copyOriginBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      showToast('已複製網址來源');
    } catch {
      showToast('請手動選取複製上方網址');
    }
  });

  els.exportJsonBtn.addEventListener('click', handleExportJson);
  els.exportTxtBtn.addEventListener('click', handleExportTxt);
  els.importJsonBtn.addEventListener('click', () => els.importFileInput.click());
  els.importFileInput.addEventListener('change', (e) => handleImportJson(e.target.files?.[0]));

  // Generic Modal Closing (close buttons, backdrop tap, Escape key)
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.closeModal);
      if (target) closeModal(target);
    });
  });

  [els.quoteModal, els.categoryPickerModal, els.categoryModal, els.syncModal].forEach((modal) => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal(modal);
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop:not(.hidden)').forEach(closeModal);
    }
  });

  // Online / Offline listeners
  window.addEventListener('online', () => {
    renderSyncUI();
    showToast('已恢復網路連線');
  });
  window.addEventListener('offline', () => {
    renderSyncUI();
    showToast('目前離線，佳句將自動暫存於手機本機');
  });

  // System theme change
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (settings.theme === 'auto') applyTheme();
  });

  // PWA Install Prompt (Android Chrome / Desktop Edge & Chrome)
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    uiState.deferredInstallPrompt = e;
    els.pwaInstallBtn.classList.remove('hidden');
  });

  els.pwaInstallBtn.addEventListener('click', async () => {
    if (!uiState.deferredInstallPrompt) return;
    uiState.deferredInstallPrompt.prompt();
    const { outcome } = await uiState.deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      showToast('正在將「拾句」安裝到主畫面！');
    }
    uiState.deferredInstallPrompt = null;
    els.pwaInstallBtn.classList.add('hidden');
  });
}

// Register Service Worker for Offline PWA
function registerServiceWorker() {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    let refreshed = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshed) return;
      refreshed = true;
      window.location.reload();
    });
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.update().catch(() => {});
    }).catch((err) => {
      console.warn('Service Worker registration failed:', err);
    });
  }
}

// Initialize App
applyTheme();
bindEvents();
renderAll();
registerServiceWorker();
