import { DRIVE_BACKUP_FILENAME } from './config.js';
import { mergeDatasets } from './storage.js';

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

let gisLoadPromise = null;
let accessToken = null;
let tokenExpiresAt = 0;

function loadGisScript() {
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => {
        gisLoadPromise = null;
        reject(new Error('無法載入 Google 登入元件，請確認網路連線。'));
      }, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('無法載入 Google 登入元件，請確認目前有網路連線。'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export function hasActiveToken() {
  return Boolean(accessToken && Date.now() < tokenExpiresAt - 30_000);
}

export function clearToken() {
  if (accessToken && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(accessToken);
    } catch {
      // Ignore revoke errors
    }
  }
  accessToken = null;
  tokenExpiresAt = 0;
}

export async function requestAccessToken(clientId, { interactive = true } = {}) {
  const trimmedId = (clientId || '').trim();
  if (!trimmedId) {
    throw new Error('請先填入 Google OAuth Client ID。');
  }
  if (!navigator.onLine) {
    throw new Error('目前處於離線狀態，已將資料保存在手機本機，連網後即可同步。');
  }

  await loadGisScript();

  if (!window.google?.accounts?.oauth2) {
    throw new Error('Google 授權服務尚未就緒，請稍後再試。');
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: trimmedId,
      scope: DRIVE_SCOPE,
      callback: (response) => {
        if (settled) return;
        settled = true;
        if (response.error) {
          reject(new Error(translateGoogleAuthError(response.error, response.error_description)));
          return;
        }
        accessToken = response.access_token;
        const expiresInSec = Number(response.expires_in) || 3500;
        tokenExpiresAt = Date.now() + expiresInSec * 1000;
        resolve(accessToken);
      },
      error_callback: (err) => {
        if (settled) return;
        settled = true;
        if (err?.type === 'popup_closed') {
          reject(new Error('已取消 Google 登入視窗。'));
        } else if (err?.type === 'popup_failed_to_open') {
          reject(new Error('登入視窗被瀏覽器阻擋，請允許彈出視窗後再試一次。'));
        } else {
          reject(new Error('Google 授權失敗，請確認 Client ID 與已授權網域設定正確。'));
        }
      }
    });

    tokenClient.requestAccessToken({ prompt: interactive ? '' : 'none' });
  });
}

function translateGoogleAuthError(code, desc) {
  switch (code) {
    case 'access_denied':
      return '你取消了 Google 雲端硬碟存取授權。';
    case 'invalid_client':
      return 'Google OAuth Client ID 無效，請檢查是否複製完整。';
    case 'interaction_required':
    case 'login_required':
    case 'consent_required':
      return 'Google 登入授權已過期，請點選「立即同步」重新登入。';
    default:
      return desc ? `Google 授權失敗：${desc}` : `Google 授權失敗（${code}）`;
  }
}

async function driveFetch(url, options = {}) {
  if (!accessToken) {
    throw new Error('尚未取得 Google 雲端硬碟授權。');
  }
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.headers || {})
    }
  });

  if (res.status === 401) {
    accessToken = null;
    tokenExpiresAt = 0;
    throw new Error('Google 登入憑證已過期，請重新點選同步以登入。');
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google 雲端硬碟存取失敗（HTTP ${res.status}）${errText ? '：' + errText.slice(0, 120) : ''}`);
  }

  return res;
}

async function findBackupFile(cachedFileId) {
  // 1. Verify cached fileId if available
  if (cachedFileId) {
    try {
      const checkRes = await driveFetch(
        `${DRIVE_FILES_API}/${encodeURIComponent(cachedFileId)}?fields=id,name,trashed`
      );
      const file = await checkRes.json();
      if (file && file.id && !file.trashed) {
        return file.id;
      }
    } catch {
      // Fall through to search by filename
    }
  }

  // 2. Search by filename in app-created files
  const escapedName = DRIVE_BACKUP_FILENAME.replace(/'/g, "\\'");
  const query = `name='${escapedName}' and trashed=false`;
  const params = new URLSearchParams({
    q: query,
    spaces: 'drive',
    orderBy: 'modifiedTime desc',
    pageSize: '5',
    fields: 'files(id,name,modifiedTime)'
  });

  const listRes = await driveFetch(`${DRIVE_FILES_API}?${params.toString()}`);
  const listData = await listRes.json();
  if (Array.isArray(listData.files) && listData.files.length > 0) {
    return listData.files[0].id;
  }
  return null;
}

async function downloadFileJson(fileId) {
  const res = await driveFetch(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`);
  return await res.json();
}

async function createBackupFile(data) {
  const boundary = 'shiju_boundary_' + Date.now();
  const metadata = {
    name: DRIVE_BACKUP_FILENAME,
    mimeType: 'application/json',
    description: '拾句（隨身佳句集）自動同步備份檔'
  };

  const body =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${JSON.stringify(data, null, 2)}\r\n` +
    `--${boundary}--`;

  const res = await driveFetch(`${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,modifiedTime`, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`
    },
    body
  });
  const created = await res.json();
  return created.id;
}

async function updateBackupFile(fileId, data) {
  await driveFetch(`${DRIVE_UPLOAD_API}/${encodeURIComponent(fileId)}?uploadType=media`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8'
    },
    body: JSON.stringify(data, null, 2)
  });
  return fileId;
}

/**
 * Full two-way sync with Google Drive:
 * 1. Ensure valid OAuth token
 * 2. Find existing backup file on Drive
 * 3. Download & merge with local dataset (LWW by updatedAt)
 * 4. Upload merged dataset back to Drive
 */
export async function syncWithGoogleDrive(localData, { clientId, cachedFileId, interactive = true }) {
  if (!hasActiveToken()) {
    await requestAccessToken(clientId, { interactive });
  }

  let fileId = await findBackupFile(cachedFileId);
  let mergedData = localData;
  let createdNew = false;

  if (fileId) {
    const remoteData = await downloadFileJson(fileId);
    mergedData = mergeDatasets(localData, remoteData);
    await updateBackupFile(fileId, mergedData);
  } else {
    fileId = await createBackupFile(mergedData);
    createdNew = true;
  }

  return {
    mergedData,
    fileId,
    createdNew,
    syncedAt: Date.now()
  };
}
