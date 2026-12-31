// ==============================================================================
// Zero-Dependency Google Drive v3 REST API Client (OAuth2 Refresh Token)
// Stores Solar Site Documents directly on adityacnergy.p@gmail.com's Google Drive
//
// Required Vercel / Server Env Vars:
//   GOOGLE_DRIVE_CLIENT_ID
//   GOOGLE_DRIVE_CLIENT_SECRET
//   GOOGLE_DRIVE_REFRESH_TOKEN
// Optional:
//   GOOGLE_DRIVE_ROOT_FOLDER_ID  (defaults to creating/reusing "Solar_Site_Documents")
// ==============================================================================

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

let cachedAccessToken = null;
let cachedAccessTokenExp = 0;
const folderIdCache = new Map();

function clean(val) {
  return String(val || '').trim().replace(/^['"]|['"]$/g, '');
}

export function getGDriveConfig() {
  const clientId = clean(process.env.GOOGLE_DRIVE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID);
  const clientSecret = clean(process.env.GOOGLE_DRIVE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET);
  const refreshToken = clean(process.env.GOOGLE_DRIVE_REFRESH_TOKEN);
  const rootFolderId = clean(process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID) || null;
  const accountEmail = clean(process.env.GOOGLE_DRIVE_ACCOUNT_EMAIL) || 'adityacnergy.p@gmail.com';
  return { clientId, clientSecret, refreshToken, rootFolderId, accountEmail };
}

export function isGDriveApiConfigured() {
  const { clientId, clientSecret, refreshToken } = getGDriveConfig();
  return Boolean(clientId && clientSecret && refreshToken);
}

/**
 * Encodes a Google Drive fileId + optional webViewLink inside the existing
 * gdrive_path TEXT column without requiring an extra SQL column.
 */
export function encodeGDriveRef({ fileId, webViewLink = '', folderPath = '' } = {}) {
  if (!fileId) return folderPath || '';
  return `gdrive-id:${fileId}|${webViewLink || ''}|${folderPath || ''}`;
}

export function parseGDriveRef(gdrivePath = '') {
  const raw = String(gdrivePath || '');
  if (!raw.startsWith('gdrive-id:')) {
    return { fileId: null, webViewLink: null, folderPath: raw || null };
  }
  const rest = raw.slice('gdrive-id:'.length);
  const [fileId, webViewLink, folderPath] = rest.split('|');
  return {
    fileId: fileId || null,
    webViewLink: webViewLink || null,
    folderPath: folderPath || null,
  };
}

function escapeDriveQueryValue(str) {
  return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function getAccessToken(fetchImpl = fetch) {
  if (cachedAccessToken && Date.now() < cachedAccessTokenExp - 30000) {
    return cachedAccessToken;
  }
  const { clientId, clientSecret, refreshToken } = getGDriveConfig();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('Google Drive API credentials are not configured.');
  }
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });
  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    throw new Error(`Google Drive OAuth refresh failed: ${json.error_description || json.error || `HTTP ${res.status}`}`);
  }
  cachedAccessToken = json.access_token;
  cachedAccessTokenExp = Date.now() + (Number(json.expires_in) || 3600) * 1000;
  return cachedAccessToken;
}

async function getOrCreateFolder(name, parentId = null, fetchImpl = fetch) {
  const cleanName = String(name || 'Folder').replace(/[\/\\]+/g, '_').trim() || 'Folder';
  const cacheKey = `${parentId || 'ROOT'}::${cleanName}`;
  if (folderIdCache.has(cacheKey)) {
    return folderIdCache.get(cacheKey);
  }
  const token = await getAccessToken(fetchImpl);
  const parentClause = parentId
    ? `'${escapeDriveQueryValue(parentId)}' in parents`
    : `'root' in parents`;
  const q = `mimeType = 'application/vnd.google-apps.folder' and name = '${escapeDriveQueryValue(cleanName)}' and ${parentClause} and trashed = false`;
  const searchUrl = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1`;
  const searchRes = await fetchImpl(searchUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const searchJson = await searchRes.json().catch(() => ({}));
  if (searchRes.ok && Array.isArray(searchJson.files) && searchJson.files[0]?.id) {
    const existingId = searchJson.files[0].id;
    folderIdCache.set(cacheKey, existingId);
    return existingId;
  }

  const createMeta = {
    name: cleanName,
    mimeType: 'application/vnd.google-apps.folder',
    ...(parentId ? { parents: [parentId] } : {}),
  };
  const createRes = await fetchImpl(`${DRIVE_API_BASE}/files?fields=id,name`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(createMeta),
  });
  const createJson = await createRes.json().catch(() => ({}));
  if (!createRes.ok || !createJson.id) {
    throw new Error(`Could not create Google Drive folder "${cleanName}": ${createJson.error?.message || `HTTP ${createRes.status}`}`);
  }
  folderIdCache.set(cacheKey, createJson.id);
  return createJson.id;
}

export async function ensureFolderPath(folderParts = [], fetchImpl = fetch) {
  const { rootFolderId } = getGDriveConfig();
  let parentId = rootFolderId || (await getOrCreateFolder('Solar_Site_Documents', null, fetchImpl));
  const cleanParts = [];
  for (const part of folderParts) {
    const safe = String(part || '').replace(/[\/\\]+/g, '_').trim();
    if (!safe) continue;
    cleanParts.push(safe);
    parentId = await getOrCreateFolder(safe, parentId, fetchImpl);
  }
  return { folderId: parentId, folderPath: `gdrive://Solar_Site_Documents/${cleanParts.join('/')}` };
}

export async function deleteFileFromGDrive(fileId, fetchImpl = fetch) {
  if (!fileId) return;
  try {
    const token = await getAccessToken(fetchImpl);
    await fetchImpl(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (_) {
    // Non-fatal cleanup error
  }
}

export async function uploadFileToGDrive({
  folderParts = [],
  filename,
  mimeType,
  buffer,
  existingFileId = null,
  fetchImpl = fetch,
} = {}) {
  const token = await getAccessToken(fetchImpl);
  const { folderId, folderPath } = await ensureFolderPath(folderParts, fetchImpl);

  const boundary = '----SolarDriveBoundary' + Date.now().toString(16);
  const metadata = JSON.stringify({
    name: filename,
    parents: [folderId],
    mimeType,
  });

  const head = Buffer.from(
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`,
    'utf8'
  );
  const tail = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const bodyBuf = Buffer.concat([head, Buffer.from(buffer), tail]);

  const res = await fetchImpl(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,webViewLink,size`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
        'Content-Length': String(bodyBuf.length),
      },
      body: bodyBuf,
    }
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.id) {
    throw new Error(`Google Drive upload failed: ${json.error?.message || `HTTP ${res.status}`}`);
  }

  // Overwrite policy: remove previous version from Google Drive after successful upload
  if (existingFileId && existingFileId !== json.id) {
    await deleteFileFromGDrive(existingFileId, fetchImpl);
  }

  const fullPath = `${folderPath}/${filename}`;
  return {
    fileId: json.id,
    filename: json.name || filename,
    webViewLink: json.webViewLink || `https://drive.google.com/file/d/${json.id}/view`,
    folderPath,
    gdriveRef: encodeGDriveRef({
      fileId: json.id,
      webViewLink: json.webViewLink || `https://drive.google.com/file/d/${json.id}/view`,
      folderPath: fullPath,
    }),
  };
}

export async function downloadFileFromGDrive(fileId, fetchImpl = fetch) {
  if (!fileId) throw new Error('Missing Google Drive file ID.');
  const token = await getAccessToken(fetchImpl);
  const res = await fetchImpl(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`Google Drive download failed: HTTP ${res.status}`);
  }
  const ab = await res.arrayBuffer();
  return Buffer.from(ab);
}
