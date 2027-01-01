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

import { isResidentialMeterCategory } from '../src/documentCatalog.js';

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
  const subsidyRootFolderId = clean(process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID_SUBSIDY) || rootFolderId || null;
  const nonSubsidyRootFolderId = clean(process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID_NON_SUBSIDY) || rootFolderId || null;
  const accountEmail = clean(process.env.GOOGLE_DRIVE_ACCOUNT_EMAIL) || 'adityacnergy.p@gmail.com';
  return {
    clientId,
    clientSecret,
    refreshToken,
    rootFolderId,
    subsidyRootFolderId,
    nonSubsidyRootFolderId,
    accountEmail,
  };
}

/**
 * Resolves the target Google Drive root folder ID based on subsidy eligibility:
 *   - isSubsidy === false -> GOOGLE_DRIVE_ROOT_FOLDER_ID_NON_SUBSIDY
 *   - otherwise           -> GOOGLE_DRIVE_ROOT_FOLDER_ID_SUBSIDY
 */
export function resolveGDriveRootFolderId(isSubsidy = true) {
  const cfg = getGDriveConfig();
  return isSubsidy === false ? cfg.nonSubsidyRootFolderId : cfg.subsidyRootFolderId;
}

/**
 * Exact Drive folder naming scheme:
 *   - With consumer number:    "Vikas Panse 170018204897"
 *   - Without consumer number: "Vikas Panse"
 */
export function buildGDriveCustomerFolderName({ customerName = 'Customer', consumerNumber = '' } = {}) {
  const cleanName = String(customerName || 'Customer')
    .replace(/[\/\\:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Customer';
  const cleanConsumer = String(consumerNumber || '')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .trim();
  return cleanConsumer ? `${cleanName} ${cleanConsumer}` : cleanName;
}

/**
 * Looks up consumerNumber & subsidy eligibility from the linked proposal
 * (without needing extra columns on solar_document_links).
 */
export async function resolveProposalDriveMeta(supabase, {
  leadId = '',
  proposalSerialNo = '',
  flatKey = 'MAIN',
  customerName = 'Customer',
  consumerNumber = '',
  isSubsidy = undefined,
} = {}) {
  let resolvedName = String(customerName || 'Customer').trim() || 'Customer';
  let resolvedConsumerNo = String(consumerNumber || '').trim();
  let resolvedIsSubsidy = isSubsidy !== undefined ? Boolean(isSubsidy) : undefined;

  // 1. Respect explicit Subsidy / Non-Subsidy toggle saved on CRM lead notes first
  if (supabase && leadId && resolvedIsSubsidy === undefined) {
    try {
      const { data: leadRow } = await supabase
        .from('crm_leads')
        .select('notes, customer_name, proposal_serial_no')
        .eq('id', leadId)
        .maybeSingle();
      if (leadRow) {
        if ((!resolvedName || resolvedName === 'Customer') && leadRow.customer_name) {
          resolvedName = String(leadRow.customer_name).trim();
        }
        if (!proposalSerialNo && leadRow.proposal_serial_no) {
          proposalSerialNo = String(leadRow.proposal_serial_no).trim();
        }
        const notes = Array.isArray(leadRow.notes) ? leadRow.notes : [];
        const flagNote = notes
          .filter((n) => n && n.type === 'subsidy_flag_meta' && typeof n.isSubsidy === 'boolean')
          .sort((a, b) => new Date(b.updatedAt || b.created_at || 0) - new Date(a.updatedAt || a.created_at || 0))[0];
        if (flagNote) {
          resolvedIsSubsidy = Boolean(flagNote.isSubsidy);
        }
      }
    } catch (_) {}
  }

  if (supabase && proposalSerialNo && (!resolvedConsumerNo || resolvedIsSubsidy === undefined)) {
    try {
      const { data: prop } = await supabase
        .from('proposals')
        .select('customer_name, state_data')
        .eq('proposal_serial_no', proposalSerialNo)
        .maybeSingle();
      if (prop) {
        let sData = prop.state_data || {};
        if (typeof sData === 'string') {
          try { sData = JSON.parse(sData); } catch (_) { sData = {}; }
        }
        const rec = sData?.state?.estimates?.recommended || null;
        const panelType = String(sData?.formValues?.panelType || sData?.input?.panelType || rec?.panelType || '').toLowerCase();
        const isFlat = flatKey && String(flatKey).toUpperCase() !== 'MAIN';
        if (isFlat) {
          const flats = sData?.buildingData?.flatLedger || sData?.state?.buildingData?.flatLedger || sData?.buildingFlats || sData?.state?.buildingFlats || [];
          const match = (Array.isArray(flats) ? flats : []).find((f) => {
            const k = String(f.flatNo || f.flat_no || '').trim().replace(/[^a-zA-Z0-9_-]+/g, '_');
            return k && k.toLowerCase() === String(flatKey).toLowerCase();
          });
          if (match) {
            if (!resolvedName || resolvedName === 'Customer') {
              resolvedName = String(match.customerName || match.residentName || match.name || resolvedName).trim();
            }
            if (!resolvedConsumerNo) {
              resolvedConsumerNo = String(match.consumerNumber || match.consumerNo || '').trim();
            }
            if (resolvedIsSubsidy === undefined) {
              if (match.subsidy !== undefined) resolvedIsSubsidy = Number(match.subsidy) > 0;
              else if (match.flatSubsidy !== undefined) resolvedIsSubsidy = Number(match.flatSubsidy) > 0;
            }
          }
        }
        if (!resolvedConsumerNo && !isFlat) {
          resolvedConsumerNo = String(
            sData?.input?.consumerNumber ||
            sData?.input?.consumerNo ||
            sData?.formValues?.consumerNumber ||
            sData?.extractedBill?.consumerNo ||
            ''
          ).trim();
        }
        if (resolvedIsSubsidy === undefined) {
          const meterCat = String(
            sData?.input?.consumerCategory ||
            sData?.formValues?.consumerCategory ||
            sData?.config?.tariff?.consumerCategory ||
            ''
          ).trim();
          if (meterCat) {
            resolvedIsSubsidy = isResidentialMeterCategory(meterCat);
          } else if (rec) {
            resolvedIsSubsidy = Number(rec.subsidy) > 0 && rec.subsidyType !== 'none' && panelType !== 'nondcr';
          } else {
            resolvedIsSubsidy = panelType !== 'nondcr';
          }
        }
        if ((!resolvedName || resolvedName === 'Customer') && prop.customer_name) {
          resolvedName = String(prop.customer_name).trim();
        }
      }
    } catch (_) {
      // Safe fallback to provided name / subsidy default
    }
  }

  if (resolvedIsSubsidy === undefined) resolvedIsSubsidy = true;
  const folderName = buildGDriveCustomerFolderName({
    customerName: resolvedName,
    consumerNumber: resolvedConsumerNo,
  });
  return {
    customerName: resolvedName,
    consumerNumber: resolvedConsumerNo,
    isSubsidy: resolvedIsSubsidy,
    folderName,
  };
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

export async function ensureFolderPath(folderParts = [], fetchImpl = fetch, options = {}) {
  const isSubsidy = options?.isSubsidy !== false;
  const targetRootId = resolveGDriveRootFolderId(isSubsidy);
  const bucketLabel = isSubsidy ? 'Subsidy' : 'Non-Subsidy';
  let parentId = targetRootId || (await getOrCreateFolder('Solar_Site_Documents', null, fetchImpl));
  const cleanParts = [];
  for (const part of folderParts) {
    const safe = String(part || '').replace(/[\/\\:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!safe) continue;
    cleanParts.push(safe);
    parentId = await getOrCreateFolder(safe, parentId, fetchImpl);
  }
  return { folderId: parentId, folderPath: `gdrive://${bucketLabel}/${cleanParts.join('/')}` };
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
  isSubsidy = true,
  fetchImpl = fetch,
} = {}) {
  const token = await getAccessToken(fetchImpl);
  const { folderId, folderPath } = await ensureFolderPath(folderParts, fetchImpl, { isSubsidy });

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

/**
 * Finds an existing customer folder without creating one (fast read-only lookup for sync).
 */
export async function findFolderIdByName(name, parentId = null, fetchImpl = fetch) {
  const cleanName = String(name || '').replace(/[\/\\:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleanName) return null;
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
  const res = await fetchImpl(searchUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const json = await res.json().catch(() => ({}));
  const id = res.ok && Array.isArray(json.files) && json.files[0]?.id ? json.files[0].id : null;
  if (id) folderIdCache.set(cacheKey, id);
  return id;
}

/**
 * Lists all non-trashed files inside a Google Drive folder (for 2-way Drive <-> App sync).
 */
export async function listFilesInGDriveFolder(folderId, fetchImpl = fetch) {
  if (!folderId) return [];
  const token = await getAccessToken(fetchImpl);
  const q = `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'`;
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)&pageSize=100`;
  const res = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Google Drive list failed: ${json.error?.message || `HTTP ${res.status}`}`);
  }
  return Array.isArray(json.files) ? json.files : [];
}

/**
 * Looks up a customer folder inside Subsidy or Non-Subsidy root and lists all its files.
 */
export async function listCustomerGDriveFiles({ folderName, isSubsidy = true, fetchImpl = fetch } = {}) {
  const rootId = resolveGDriveRootFolderId(isSubsidy);
  const effectiveRoot = rootId || (await findFolderIdByName('Solar_Site_Documents', null, fetchImpl));
  if (!effectiveRoot) return { folderId: null, files: [] };
  const folderId = await findFolderIdByName(folderName, effectiveRoot, fetchImpl);
  if (!folderId) return { folderId: null, files: [] };
  const files = await listFilesInGDriveFolder(folderId, fetchImpl);
  return { folderId, files };
}
