import { DEFAULT_GOOGLE_CLIENT_ID } from './config.js';

const DATA_KEY = 'shiju_data_v1';
const SETTINGS_KEY = 'shiju_settings_v1';
const SCHEMA_VERSION = 1;

export function generateId(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getDefaultCategories() {
  const baseTime = 1700000000000;
  return [
    {
      id: 'cat-diamond-sutra',
      name: '金剛經',
      color: '#9B6B3B',
      order: 0,
      updatedAt: baseTime,
      deleted: false
    },
    {
      id: 'cat-tao-te-ching',
      name: '道德經',
      color: '#3B627A',
      order: 1,
      updatedAt: baseTime,
      deleted: false
    },
    {
      id: 'cat-celebrity',
      name: '名人語錄',
      color: '#B84A39',
      order: 2,
      updatedAt: baseTime,
      deleted: false
    }
  ];
}

function getStarterQuotes() {
  const baseTime = 1700000000000;
  return [
    {
      id: 'sample-diamond-1',
      text: '應無所住，而生其心。',
      categoryId: 'cat-diamond-sutra',
      source: '金剛經・第十品',
      note: '在忙碌與得失之間，提醒自己保持內心清澈自在，不被執念束縛。',
      favorite: true,
      createdAt: baseTime + 3000,
      updatedAt: baseTime + 3000,
      deleted: false
    },
    {
      id: 'sample-tao-1',
      text: '上善若水。水善利萬物而不爭，處眾人之所惡，故幾於道。',
      categoryId: 'cat-tao-te-ching',
      source: '道德經・第八章',
      note: '真正的力量往往是柔和而包容的，順勢而為、不急於爭鋒。',
      favorite: false,
      createdAt: baseTime + 2000,
      updatedAt: baseTime + 2000,
      deleted: false
    },
    {
      id: 'sample-celebrity-1',
      text: '凡是過去，皆為序章。',
      categoryId: 'cat-celebrity',
      source: '莎士比亞《暴風雨》',
      note: '每一次結束，都是下一段旅程的起點。',
      favorite: false,
      createdAt: baseTime + 1000,
      updatedAt: baseTime + 1000,
      deleted: false
    }
  ];
}

export function createInitialData() {
  return {
    version: SCHEMA_VERSION,
    categories: getDefaultCategories(),
    quotes: getStarterQuotes()
  };
}

export function loadData() {
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (!raw) {
      const initial = createInitialData();
      saveData(initial);
      return initial;
    }
    const parsed = JSON.parse(raw);
    return normalizeData(parsed);
  } catch (err) {
    console.error('Failed to load data from localStorage:', err);
    return createInitialData();
  }
}

export function saveData(data) {
  const normalized = normalizeData(data);
  localStorage.setItem(DATA_KEY, JSON.stringify(normalized));
  return normalized;
}

export function normalizeData(raw) {
  const categories = Array.isArray(raw?.categories) ? raw.categories : getDefaultCategories();
  const quotes = Array.isArray(raw?.quotes) ? raw.quotes : [];

  return {
    version: SCHEMA_VERSION,
    categories: categories
      .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string')
      .map((c, index) => ({
        id: c.id,
        name: c.name.trim() || '未命名分類',
        color: typeof c.color === 'string' && c.color ? c.color : '#4B4A48',
        order: typeof c.order === 'number' ? c.order : index,
        updatedAt: typeof c.updatedAt === 'number' ? c.updatedAt : Date.now(),
        deleted: Boolean(c.deleted)
      })),
    quotes: quotes
      .filter((q) => q && typeof q.id === 'string')
      .map((q) => ({
        id: q.id,
        text: typeof q.text === 'string' ? q.text : '',
        categoryId: typeof q.categoryId === 'string' ? q.categoryId : '',
        source: typeof q.source === 'string' ? q.source : '',
        note: typeof q.note === 'string' ? q.note : '',
        favorite: Boolean(q.favorite),
        createdAt: typeof q.createdAt === 'number' ? q.createdAt : Date.now(),
        updatedAt: typeof q.updatedAt === 'number' ? q.updatedAt : (typeof q.createdAt === 'number' ? q.createdAt : Date.now()),
        deleted: Boolean(q.deleted)
      }))
  };
}

export function loadSettings() {
  const defaults = {
    theme: 'auto', // 'auto' | 'light' | 'dark'
    googleClientId: DEFAULT_GOOGLE_CLIENT_ID || '',
    autoSync: true,
    driveFileId: '',
    lastSyncedAt: 0,
    driveConnected: false
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      ...defaults,
      ...parsed,
      googleClientId: parsed.googleClientId || DEFAULT_GOOGLE_CLIENT_ID || ''
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  return settings;
}

/**
 * Last-Write-Wins (LWW) two-way merge by item ID and updatedAt timestamp.
 * Preserves soft-deleted tombstones so deletions sync accurately across devices.
 */
export function mergeDatasets(localRaw, remoteRaw) {
  const local = normalizeData(localRaw);
  const remote = normalizeData(remoteRaw);

  const mergeCollection = (localItems, remoteItems) => {
    const map = new Map();
    for (const item of localItems) {
      map.set(item.id, item);
    }
    for (const item of remoteItems) {
      const existing = map.get(item.id);
      if (!existing || (item.updatedAt || 0) > (existing.updatedAt || 0)) {
        map.set(item.id, item);
      }
    }
    return Array.from(map.values());
  };

  const mergedCategories = mergeCollection(local.categories, remote.categories)
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));

  const mergedQuotes = mergeCollection(local.quotes, remote.quotes)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  return {
    version: SCHEMA_VERSION,
    categories: mergedCategories,
    quotes: mergedQuotes
  };
}

export function exportPlainText(data) {
  const activeCategories = data.categories
    .filter((c) => !c.deleted)
    .sort((a, b) => a.order - b.order);
  const activeQuotes = data.quotes
    .filter((q) => !q.deleted)
    .sort((a, b) => b.createdAt - a.createdAt);

  const catMap = new Map(activeCategories.map((c) => [c.id, c.name]));
  const grouped = new Map();

  for (const cat of activeCategories) {
    grouped.set(cat.name, []);
  }

  for (const quote of activeQuotes) {
    const name = catMap.get(quote.categoryId) || '未分類';
    if (!grouped.has(name)) grouped.set(name, []);
    grouped.get(name).push(quote);
  }

  const lines = [
    '拾句 — 我的佳句集',
    `匯出時間：${new Date().toLocaleString('zh-TW')}`,
    `共 ${activeQuotes.length} 則佳句`,
    '========================================',
    ''
  ];

  for (const [catName, items] of grouped.entries()) {
    if (items.length === 0) continue;
    lines.push(`【${catName}】（${items.length}）`);
    lines.push('');
    for (const q of items) {
      lines.push(`「${q.text.trim()}」`);
      if (q.source.trim()) {
        lines.push(`  —— ${q.source.trim()}`);
      }
      if (q.note.trim()) {
        lines.push(`  心得：${q.note.trim()}`);
      }
      lines.push('');
    }
    lines.push('----------------------------------------');
    lines.push('');
  }

  return lines.join('\n');
}
