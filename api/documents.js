import {
  STORAGE_BUCKET,
  DOCUMENT_CATALOG,
  TEMPLATE_DOC_CODES,
  getCatalogForMode,
  getDocumentDefinition,
  normalizeDocMode,
  validateUploadFile,
  buildStandardizedFilename,
  extractLast4Digits,
  generateDefaultAccessCode,
  resolveLinkAccessCode,
  normalizeAccessCode,
  normalizeFlatKey,
  sanitizeSlug,
  computeChecklistStats,
  buildZipUint8Array,
} from '../src/documentCatalog.js';
import {
  fetchTemplatesAndPresets,
  fetchCustomPresetsOnly,
  saveCustomPreset,
  deleteCustomPreset,
} from './_docPresets.js';
import {
  getDocsSupabase,
  getVendorFromRequest,
  generateHighEntropyLinkToken,
  decodeBase64Payload,
  isMissingTableError,
  isMissingColumnError,
  formatDocsSupabaseError,
} from './_docsSecurity.js';
import { archiveLeadDocumentsToGDrive } from './_gdriveArchiver.js';
import {
  isGDriveApiConfigured,
  ensureFolderPath,
  uploadFileToGDrive,
  downloadFileFromGDrive,
  deleteFileFromGDrive,
  listCustomerGDriveFiles,
  encodeGDriveRef,
  parseGDriveRef,
  resolveProposalDriveMeta,
} from './_gdriveApi.js';
import { matchDriveFileToDocCode } from '../src/documentCatalog.js';

function mergeChecklist(docs = [], templates = [], includeLoanDocs = false, docMode = 'residential', customPresets = []) {
  const byCode = new Map();
  for (const row of Array.isArray(docs) ? docs : []) {
    if (row && row.doc_code) byCode.set(row.doc_code, row);
  }
  const tplByCode = new Map();
  for (const tpl of Array.isArray(templates) ? templates : []) {
    if (tpl && tpl.doc_code) tplByCode.set(tpl.doc_code, tpl);
  }
  const mode = normalizeDocMode(docMode);
  const catalog = getCatalogForMode(mode, customPresets);
  return catalog.map((def) => {
    const row = byCode.get(def.code) || null;
    const tpl = tplByCode.get(def.code) || null;
    const active = def.group !== 'loan_application' || Boolean(includeLoanDocs);
    return {
      srNo: def.srNo,
      code: def.code,
      label: def.label,
      type: def.type,
      group: def.group,
      category: def.category || mode,
      isCustom: Boolean(def.isCustom),
      description: def.description,
      referenceUrl: def.referenceUrl || null,
      hasTemplate: Boolean(def.hasTemplate),
      templateAvailable: Boolean(tpl),
      templateFilename: tpl?.stored_filename || null,
      templateSizeBytes: tpl?.size_bytes || null,
      consumerCanUpload: Boolean(def.consumerCanUpload),
      consumerCanDownload: Boolean(def.consumerCanDownload),
      requiredFor: def.requiredFor || [],
      active,
      status: row?.status || 'Pending',
      rejectionReason: row?.rejection_reason || null,
      hasFile: Boolean(row?.storage_path || row?.gdrive_path),
      storageBackend: row?.storage_backend || (row?.gdrive_path ? 'gdrive' : 'supabase'),
      gdrivePath: parseGDriveRef(row?.gdrive_path || '').folderPath || row?.gdrive_path || null,
      gdriveWebViewLink: parseGDriveRef(row?.gdrive_path || '').webViewLink || null,
      gdriveFileId: parseGDriveRef(row?.gdrive_path || '').fileId || null,
      archivedAt: row?.archived_at || null,
      archiveError: row?.archive_error || null,
      storedFilename: row?.stored_filename || null,
      originalFilename: row?.original_filename || null,
      mimeType: row?.mime_type || null,
      sizeBytes: row?.size_bytes || null,
      uploadedBy: row?.uploaded_by || null,
      uploadedByName: row?.uploaded_by_name || null,
      uploadedAt: row?.uploaded_at || null,
      reviewedBy: row?.reviewed_by || null,
      reviewedAt: row?.reviewed_at || null,
    };
  });
}

async function fetchTemplates(supabase) {
  return fetchTemplatesAndPresets(supabase);
}

/**
 * 2-way Google Drive <-> Supabase metadata sync:
 *   - Files deleted/trashed on Drive -> removed from solar_site_documents (flips back to Pending!)
 *   - Files added directly on Drive -> matched to doc_code and added to solar_site_documents
 *   - Unmatched files on Drive -> returned in unmatchedDriveFiles so every Drive file is visible!
 */
async function syncDocsWithGoogleDrive({ supabase, link, docs = [], driveMeta, customPresets = [] }) {
  if (!isGDriveApiConfigured() || !link || !driveMeta?.folderName) {
    return { docs, unmatchedDriveFiles: [], driveSynced: false, driveFolderName: driveMeta?.folderName || null };
  }
  try {
    const { folderId, files } = await listCustomerGDriveFiles({
      folderName: driveMeta.folderName,
      isSubsidy: driveMeta.isSubsidy,
    });
    const liveByFileId = new Map((files || []).map((f) => [f.id, f]));
    const keptDocs = [];
    const trackedFileIds = new Set();

    // 1. Remove DB rows whose Google Drive file was deleted/trashed
    for (const row of docs) {
      const ref = parseGDriveRef(row?.gdrive_path || '');
      if (ref.fileId) {
        if (!liveByFileId.has(ref.fileId)) {
          await supabase.from('solar_site_documents').delete().eq('id', row.id);
          continue;
        }
        trackedFileIds.add(ref.fileId);
      }
      keptDocs.push(row);
    }

    // 2. Discover new files added directly on Google Drive
    const occupiedCodes = new Set(keptDocs.map((d) => d.doc_code));
    const unmatchedDriveFiles = [];
    const bucketLabel = driveMeta.isSubsidy ? 'Residential' : 'Commercial/Industrial';
    const docMode = driveMeta.isSubsidy ? 'residential' : 'commercial';

    for (const file of files || []) {
      if (trackedFileIds.has(file.id)) continue;
      const matchedCode = matchDriveFileToDocCode(file.name, docMode, customPresets);
      if (matchedCode && !occupiedCodes.has(matchedCode)) {
        const nowIso = file.modifiedTime || new Date().toISOString();
        const upsertRow = {
          link_id: link.id,
          lead_id: link.lead_id,
          flat_key: link.flat_key,
          doc_code: matchedCode,
          status: 'Uploaded',
          rejection_reason: null,
          storage_path: null,
          storage_backend: 'gdrive',
          gdrive_path: encodeGDriveRef({
            fileId: file.id,
            webViewLink: file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`,
            folderPath: `gdrive://${bucketLabel}/${driveMeta.folderName}/${file.name}`,
          }),
          stored_filename: String(file.name || `${matchedCode}.pdf`).slice(0, 255),
          original_filename: String(file.name || `${matchedCode}.pdf`).slice(0, 255),
          mime_type: file.mimeType || 'application/pdf',
          size_bytes: Math.min(1048576, Number(file.size) || 0),
          uploaded_by: 'drive',
          uploaded_by_name: 'Google Drive Sync',
          uploaded_at: nowIso,
          updated_at: new Date().toISOString(),
        };
        const { data: synced, error: sErr } = await supabase
          .from('solar_site_documents')
          .upsert(upsertRow, { onConflict: 'lead_id,flat_key,doc_code' })
          .select()
          .single();
        if (!sErr && synced) {
          keptDocs.push(synced);
          occupiedCodes.add(matchedCode);
          continue;
        }
      }
      unmatchedDriveFiles.push({
        fileId: file.id,
        name: file.name,
        mimeType: file.mimeType || '',
        sizeBytes: Number(file.size) || 0,
        webViewLink: file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`,
      });
    }

    return {
      docs: keptDocs,
      unmatchedDriveFiles,
      driveSynced: true,
      driveFolderId: folderId,
      driveFolderName: driveMeta.folderName,
    };
  } catch (err) {
    return {
      docs,
      unmatchedDriveFiles: [],
      driveSynced: false,
      driveSyncError: err?.message || 'Drive sync error',
      driveFolderName: driveMeta?.folderName || null,
    };
  }
}

export function createDocumentsHandler({ getSupabase = getDocsSupabase, archiverOptions = {} } = {}) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Vendor-Token, Authorization');

    if (req.method === 'OPTIONS') return res.status(204).end();

    const vendor = getVendorFromRequest(req);
    if (!vendor) {
      return res.status(401).json({
        success: false,
        authRequired: true,
        error: 'Vendor authentication required. Please sign in to Solar Calculator again.',
      });
    }

    const supabase = getSupabase();
    if (!supabase) {
      return res.status(503).json({
        success: false,
        offline: true,
        error: 'Supabase storage is not configured on the server (missing SUPABASE_SERVICE_ROLE_KEY).',
      });
    }

    try {
      // ======================================================================
      // GET endpoints
      // ======================================================================
      if (req.method === 'GET') {
        const query = req.query || {};
        const action = String(query.action || 'get_site');

        if (action === 'list_presets') {
          const { customPresets, migrationRequired } = await fetchTemplates(supabase);
          if (migrationRequired) {
            return res.status(200).json({ success: false, migrationRequired: true, customPresets: [] });
          }
          return res.status(200).json({ success: true, customPresets });
        }

        if (action === 'list_templates') {
          const { templates, migrationRequired } = await fetchTemplates(supabase);
          if (migrationRequired) {
            return res.status(200).json({
              success: false,
              migrationRequired: true,
              error: 'Document tables are not yet created. Run database_schema_documents.sql in Supabase.',
              templates: [],
            });
          }
          return res.status(200).json({ success: true, templates });
        }

        if (action === 'download_template') {
          const docCode = String(query.docCode || '');
          if (!TEMPLATE_DOC_CODES.includes(docCode)) {
            return res.status(400).json({ success: false, error: 'Invalid template document code.' });
          }
          const { data: tpl, error } = await supabase
            .from('solar_document_templates')
            .select('*')
            .eq('doc_code', docCode)
            .maybeSingle();
          if (error) {
            if (isMissingTableError(error)) {
              return res.status(503).json({ success: false, migrationRequired: true, error: 'Run database_schema_documents.sql first.' });
            }
            throw error;
          }
          if (!tpl || !tpl.storage_path) {
            return res.status(404).json({ success: false, error: 'Template not uploaded yet.' });
          }
          const { data: signed, error: signErr } = await supabase.storage
            .from(STORAGE_BUCKET)
            .createSignedUrl(tpl.storage_path, 300, { download: tpl.stored_filename });
          if (signErr) throw signErr;
          return res.status(200).json({
            success: true,
            url: signed.signedUrl,
            filename: tpl.stored_filename,
            mimeType: tpl.mime_type,
          });
        }

        if (action === 'readiness') {
          const leadId = String(query.leadId || '').trim();
          if (!leadId) return res.status(400).json({ success: false, error: 'leadId is required.' });
          const [{ data: links, error: linkErr }, { data: docs, error: docErr }] = await Promise.all([
            supabase.from('solar_document_links').select('*').eq('lead_id', leadId),
            supabase.from('solar_site_documents').select('*').eq('lead_id', leadId),
          ]);
          const firstErr = linkErr || docErr;
          if (firstErr) {
            if (isMissingTableError(firstErr)) {
              return res.status(200).json({
                success: false,
                migrationRequired: true,
                ready: false,
                error: 'Document tables are not yet created. Run database_schema_documents.sql in Supabase.',
              });
            }
            throw firstErr;
          }
          const linkList = Array.isArray(links) ? links : [];
          if (linkList.length === 0) {
            return res.status(200).json({
              success: true,
              ready: false,
              flatsCount: 0,
              incompleteFlats: [{ flatLabel: 'Primary Site', pending: 17, rejected: 0, submitted: 0, total: 17 }],
              archiveStatuses: [],
            });
          }
          const incompleteFlats = [];
          const archiveStatuses = [];
          for (const link of linkList) {
            const flatDocs = (docs || []).filter((d) => d.flat_key === link.flat_key);
            const st = computeChecklistStats(flatDocs, Boolean(link.include_loan_docs));
            archiveStatuses.push({
              flatKey: link.flat_key,
              flatLabel: link.flat_label,
              archiveStatus: link.archive_status || 'active',
              gdriveFolderPath: link.gdrive_folder_path || null,
            });
            if (st.pending > 0 || st.rejected > 0) {
              incompleteFlats.push({
                flatKey: link.flat_key,
                flatLabel: link.flat_label,
                pending: st.pending,
                rejected: st.rejected,
                submitted: st.submitted,
                total: st.total,
              });
            }
          }
          return res.status(200).json({
            success: true,
            ready: incompleteFlats.length === 0,
            flatsCount: linkList.length,
            incompleteFlats,
            archiveStatuses,
          });
        }

        if (action === 'list_lead') {
          const leadId = String(query.leadId || '').trim();
          if (!leadId) return res.status(400).json({ success: false, error: 'leadId is required.' });
          const { data: links, error } = await supabase
            .from('solar_document_links')
            .select('*')
            .eq('lead_id', leadId)
            .order('created_at', { ascending: true });
          if (error) {
            if (isMissingTableError(error)) {
              return res.status(200).json({
                success: false,
                migrationRequired: true,
                error: 'Document tables are not yet created. Run database_schema_documents.sql in Supabase.',
                links: [],
              });
            }
            throw error;
          }
          return res.status(200).json({ success: true, links: links || [] });
        }

        if (action === 'get_site') {
          const leadId = String(query.leadId || '').trim();
          const flatKey = normalizeFlatKey(query.flatKey || 'MAIN');
          if (!leadId) return res.status(400).json({ success: false, error: 'leadId is required.' });

          const [{ data: link, error: linkErr }, { data: docs, error: docErr }, tplRes] = await Promise.all([
            supabase
              .from('solar_document_links')
              .select('*')
              .eq('lead_id', leadId)
              .eq('flat_key', flatKey)
              .maybeSingle(),
            supabase
              .from('solar_site_documents')
              .select('*')
              .eq('lead_id', leadId)
              .eq('flat_key', flatKey),
            fetchTemplates(supabase),
          ]);
          const firstErr = linkErr || docErr;
          if (firstErr) {
            if (isMissingTableError(firstErr)) {
              return res.status(200).json({
                success: false,
                migrationRequired: true,
                error: 'Document tables are not yet created. Run database_schema_documents.sql in Supabase.',
              });
            }
            throw firstErr;
          }
          const includeLoanDocs = Boolean(link?.include_loan_docs);
          const customPresets = tplRes.customPresets || [];
          const docMode = normalizeDocMode(query.docMode !== undefined ? query.docMode : (query.isSubsidy !== undefined ? query.isSubsidy !== 'false' : 'residential'));
          const checklist = mergeChecklist(docs || [], tplRes.templates, includeLoanDocs, docMode, customPresets);
          const stats = computeChecklistStats(docs || [], includeLoanDocs, docMode, customPresets);
          const enrichedLink = link ? { ...link, effective_access_code: resolveLinkAccessCode(link) } : null;
          return res.status(200).json({
            success: true,
            link: enrichedLink,
            docMode,
            checklist,
            stats,
            templates: tplRes.templates,
            customPresets,
          });
        }

        if (action === 'download') {
          const leadId = String(query.leadId || '').trim();
          const flatKey = normalizeFlatKey(query.flatKey || 'MAIN');
          const docCode = String(query.docCode || '').trim();
          if (!leadId || !docCode) {
            return res.status(400).json({ success: false, error: 'leadId and docCode are required.' });
          }
          const { data: row, error } = await supabase
            .from('solar_site_documents')
            .select('*')
            .eq('lead_id', leadId)
            .eq('flat_key', flatKey)
            .eq('doc_code', docCode)
            .maybeSingle();
          if (error) throw error;
          if (!row || (!row.storage_path && !row.gdrive_path)) {
            return res.status(404).json({ success: false, error: 'File not uploaded yet.' });
          }
          const gdriveRef = parseGDriveRef(row.gdrive_path || '');
          if (gdriveRef.fileId) {
            const buf = await downloadFileFromGDrive(gdriveRef.fileId);
            return res.status(200).json({
              success: true,
              storageBackend: 'gdrive',
              filename: row.stored_filename || `${docCode}.pdf`,
              mimeType: row.mime_type || 'application/pdf',
              sizeBytes: buf.length,
              webViewLink: gdriveRef.webViewLink,
              dataUrl: `data:${row.mime_type || 'application/pdf'};base64,${buf.toString('base64')}`,
            });
          }
          if (row.storage_backend === 'gdrive' || (!row.storage_path && row.gdrive_path)) {
            return res.status(200).json({
              success: true,
              archived: true,
              storageBackend: 'gdrive',
              gdrivePath: row.gdrive_path,
              filename: row.stored_filename,
              message: `Archived to Google Drive: ${row.gdrive_path}`,
            });
          }
          const { data: signed, error: signErr } = await supabase.storage
            .from(STORAGE_BUCKET)
            .createSignedUrl(row.storage_path, 300, { download: row.stored_filename || true });
          if (signErr) throw signErr;
          return res.status(200).json({
            success: true,
            url: signed.signedUrl,
            filename: row.stored_filename,
            mimeType: row.mime_type,
            sizeBytes: row.size_bytes,
          });
        }

        if (action === 'download_zip') {
          const leadId = String(query.leadId || '').trim();
          const flatKey = normalizeFlatKey(query.flatKey || 'MAIN');
          if (!leadId) return res.status(400).json({ success: false, error: 'leadId is required.' });
          const { data: docs, error } = await supabase
            .from('solar_site_documents')
            .select('*')
            .eq('lead_id', leadId)
            .eq('flat_key', flatKey);
          if (error) throw error;
          const uploadedRows = (docs || []).filter((d) => d && (d.storage_path || parseGDriveRef(d.gdrive_path || '').fileId));
          if (uploadedRows.length === 0) {
            return res.status(404).json({ success: false, error: 'No uploaded documents to bundle yet.' });
          }
          const entries = [];
          for (const row of uploadedRows) {
            const gdriveRef = parseGDriveRef(row.gdrive_path || '');
            let bytes = null;
            if (gdriveRef.fileId) {
              try {
                bytes = new Uint8Array(await downloadFileFromGDrive(gdriveRef.fileId));
              } catch (_) { continue; }
            } else if (row.storage_path) {
              const { data: blob, error: dlErr } = await supabase.storage
                .from(STORAGE_BUCKET)
                .download(row.storage_path);
              if (dlErr || !blob) continue;
              bytes = new Uint8Array(await blob.arrayBuffer());
            }
            if (!bytes) continue;
            entries.push({
              name: row.stored_filename || `${row.doc_code}.pdf`,
              data: bytes,
              date: row.uploaded_at ? new Date(row.uploaded_at) : new Date(),
            });
          }
          if (entries.length === 0) {
            return res.status(404).json({ success: false, error: 'Could not download any stored files for ZIP.' });
          }
          const zipBytes = buildZipUint8Array(entries);
          const zipName = `${sanitizeSlug(flatKey, 'SITE')}_Solar_Documents.zip`;
          res.setHeader('Content-Type', 'application/zip');
          res.setHeader('Content-Disposition', `attachment; filename="${zipName}"`);
          res.setHeader('Content-Length', String(zipBytes.length));
          return res.status(200).send(Buffer.from(zipBytes));
        }

        return res.status(400).json({ success: false, error: `Unknown GET action: ${action}` });
      }

      // ======================================================================
      // POST endpoints
      // ======================================================================
      if (req.method === 'POST') {
        const body = req.body || {};
        const action = String(body.action || '');

        // Fast single-round-trip open_site: ensures link + fetches checklist + templates + optional Drive sync in 1 call!
        if (action === 'open_site') {
          const leadId = String(body.leadId || '').trim();
          const flatKey = normalizeFlatKey(body.flatKey || 'MAIN');
          if (!leadId) return res.status(400).json({ success: false, error: 'leadId is required.' });

          const [{ data: existingLink, error: exErr }, { data: rawDocs, error: docErr }, tplRes] = await Promise.all([
            supabase.from('solar_document_links').select('*').eq('lead_id', leadId).eq('flat_key', flatKey).maybeSingle(),
            supabase.from('solar_site_documents').select('*').eq('lead_id', leadId).eq('flat_key', flatKey),
            fetchTemplates(supabase),
          ]);
          const firstErr = exErr || docErr;
          if (firstErr) {
            if (isMissingTableError(firstErr)) {
              return res.status(200).json({
                success: false,
                migrationRequired: true,
                error: 'Document tables are not yet created. Run database_schema_documents.sql in Supabase.',
              });
            }
            throw firstErr;
          }

          let link = existingLink || null;
          if (!link) {
            const defaultPhoneLast4 = extractLast4Digits(body.phone || body.phoneLast4 || '');
            const defaultFlatLabel = String(body.flatLabel || (flatKey === 'MAIN' ? 'Primary Site' : `Flat ${flatKey}`)).slice(0, 128);
            const defaultCustomerName = String(body.customerName || 'Customer').slice(0, 255);
            const defaultProposalSerial = body.proposalSerialNo ? String(body.proposalSerialNo).slice(0, 100) : null;
            const newRecord = {
              lead_id: leadId,
              proposal_serial_no: defaultProposalSerial,
              flat_key: flatKey,
              flat_label: defaultFlatLabel,
              customer_name: defaultCustomerName,
              phone_last4: defaultPhoneLast4,
              token: generateHighEntropyLinkToken(),
              include_loan_docs: Boolean(body.includeLoanDocs),
              is_revoked: false,
              is_locked: false,
            };
            const ins = await supabase.from('solar_document_links').insert([newRecord]).select().single();
            if (ins.error) throw ins.error;
            link = ins.data;
          }

          let docs = rawDocs || [];
          let unmatchedDriveFiles = [];
          let driveSynced = false;
          const customPresets = tplRes.customPresets || [];
          let resolvedIsSubsidy = typeof body.isSubsidy === 'boolean' ? body.isSubsidy : undefined;
          if (resolvedIsSubsidy === undefined) {
            try {
              const metaProbe = await resolveProposalDriveMeta(supabase, {
                leadId,
                proposalSerialNo: body.proposalSerialNo || link.proposal_serial_no || '',
                flatKey,
                customerName: body.customerName || link.customer_name || 'Customer',
                consumerNumber: body.consumerNumber || '',
              });
              resolvedIsSubsidy = metaProbe.isSubsidy;
            } catch (_) {
              resolvedIsSubsidy = true;
            }
          }
          const docMode = normalizeDocMode(body.docMode || resolvedIsSubsidy);
          if (body.syncDrive === true && isGDriveApiConfigured()) {
            const driveMeta = await resolveProposalDriveMeta(supabase, {
              leadId,
              proposalSerialNo: body.proposalSerialNo || link.proposal_serial_no || '',
              flatKey,
              customerName: body.customerName || link.customer_name || 'Customer',
              consumerNumber: body.consumerNumber || '',
              isSubsidy: docMode === 'residential',
            });
            const syncRes = await syncDocsWithGoogleDrive({ supabase, link, docs, driveMeta, customPresets });
            docs = syncRes.docs;
            unmatchedDriveFiles = syncRes.unmatchedDriveFiles;
            driveSynced = syncRes.driveSynced;
          }

          const includeLoanDocs = Boolean(link?.include_loan_docs);
          return res.status(200).json({
            success: true,
            link: link ? { ...link, effective_access_code: resolveLinkAccessCode(link) } : null,
            docMode,
            checklist: mergeChecklist(docs, tplRes.templates, includeLoanDocs, docMode, customPresets),
            stats: computeChecklistStats(docs, includeLoanDocs, docMode, customPresets),
            templates: tplRes.templates,
            customPresets,
            unmatchedDriveFiles,
            driveSynced,
          });
        }

        if (action === 'sync_drive') {
          const leadId = String(body.leadId || '').trim();
          const flatKey = normalizeFlatKey(body.flatKey || 'MAIN');
          if (!leadId) return res.status(400).json({ success: false, error: 'leadId is required.' });
          const [{ data: link }, { data: rawDocs }, tplRes] = await Promise.all([
            supabase.from('solar_document_links').select('*').eq('lead_id', leadId).eq('flat_key', flatKey).maybeSingle(),
            supabase.from('solar_site_documents').select('*').eq('lead_id', leadId).eq('flat_key', flatKey),
            fetchTemplates(supabase),
          ]);
          if (!link) return res.status(404).json({ success: false, error: 'Document link not found.' });
          const customPresets = tplRes.customPresets || [];
          const driveMeta = await resolveProposalDriveMeta(supabase, {
            leadId,
            proposalSerialNo: body.proposalSerialNo || link.proposal_serial_no || '',
            flatKey,
            customerName: body.customerName || link.customer_name || 'Customer',
            consumerNumber: body.consumerNumber || '',
            isSubsidy: typeof body.isSubsidy === 'boolean' ? body.isSubsidy : undefined,
          });
          const docMode = normalizeDocMode(body.docMode || driveMeta.isSubsidy);
          const syncRes = await syncDocsWithGoogleDrive({ supabase, link, docs: rawDocs || [], driveMeta, customPresets });
          const includeLoanDocs = Boolean(link.include_loan_docs);
          return res.status(200).json({
            success: true,
            link: { ...link, effective_access_code: resolveLinkAccessCode(link) },
            docMode,
            checklist: mergeChecklist(syncRes.docs, tplRes.templates, includeLoanDocs, docMode, customPresets),
            stats: computeChecklistStats(syncRes.docs, includeLoanDocs, docMode, customPresets),
            templates: tplRes.templates,
            customPresets,
            unmatchedDriveFiles: syncRes.unmatchedDriveFiles,
            driveSynced: syncRes.driveSynced,
            driveSyncError: syncRes.driveSyncError || null,
            driveFolderName: syncRes.driveFolderName || null,
          });
        }

        if (action === 'add_preset') {
          try {
            const preset = await saveCustomPreset(supabase, {
              label: body.label,
              type: body.type,
              category: body.category,
              description: body.description,
              referenceUrl: body.referenceUrl,
              createdBy: vendor.name || vendor.username || 'Vendor',
            });
            const tplRes = await fetchTemplates(supabase);
            const customPresets = tplRes.customPresets || [];
            const docMode = normalizeDocMode(body.docMode !== undefined ? body.docMode : body.isSubsidy);
            let docs = [];
            let link = null;
            if (body.leadId) {
              const fk = normalizeFlatKey(body.flatKey || 'MAIN');
              const [lRes, dRes] = await Promise.all([
                supabase.from('solar_document_links').select('*').eq('lead_id', String(body.leadId)).eq('flat_key', fk).maybeSingle(),
                supabase.from('solar_site_documents').select('*').eq('lead_id', String(body.leadId)).eq('flat_key', fk),
              ]);
              link = lRes.data || null;
              docs = dRes.data || [];
            }
            const includeLoanDocs = Boolean(link?.include_loan_docs);
            return res.status(200).json({
              success: true,
              preset,
              customPresets,
              docMode,
              checklist: body.leadId ? mergeChecklist(docs, tplRes.templates, includeLoanDocs, docMode, customPresets) : undefined,
              stats: body.leadId ? computeChecklistStats(docs, includeLoanDocs, docMode, customPresets) : undefined,
            });
          } catch (pErr) {
            return res.status(400).json({ success: false, error: pErr?.message || 'Could not add document preset.' });
          }
        }

        if (action === 'delete_preset') {
          try {
            await deleteCustomPreset(supabase, body.docCode || body.code);
            const tplRes = await fetchTemplates(supabase);
            const customPresets = tplRes.customPresets || [];
            const docMode = normalizeDocMode(body.docMode !== undefined ? body.docMode : body.isSubsidy);
            let docs = [];
            let link = null;
            if (body.leadId) {
              const fk = normalizeFlatKey(body.flatKey || 'MAIN');
              const [lRes, dRes] = await Promise.all([
                supabase.from('solar_document_links').select('*').eq('lead_id', String(body.leadId)).eq('flat_key', fk).maybeSingle(),
                supabase.from('solar_site_documents').select('*').eq('lead_id', String(body.leadId)).eq('flat_key', fk),
              ]);
              link = lRes.data || null;
              docs = dRes.data || [];
            }
            const includeLoanDocs = Boolean(link?.include_loan_docs);
            return res.status(200).json({
              success: true,
              customPresets,
              docMode,
              checklist: body.leadId ? mergeChecklist(docs, tplRes.templates, includeLoanDocs, docMode, customPresets) : undefined,
              stats: body.leadId ? computeChecklistStats(docs, includeLoanDocs, docMode, customPresets) : undefined,
            });
          } catch (pErr) {
            return res.status(400).json({ success: false, error: pErr?.message || 'Could not delete document preset.' });
          }
        }

        if (action === 'ensure_link') {
          const leadId = String(body.leadId || '').trim();
          const flatKey = normalizeFlatKey(body.flatKey || 'MAIN');
          if (!leadId) return res.status(400).json({ success: false, error: 'leadId is required.' });

          const { data: existing, error: exErr } = await supabase
            .from('solar_document_links')
            .select('*')
            .eq('lead_id', leadId)
            .eq('flat_key', flatKey)
            .maybeSingle();
          if (exErr) {
            if (isMissingTableError(exErr)) {
              return res.status(200).json({
                success: false,
                migrationRequired: true,
                error: 'Document tables are not yet created. Run database_schema_documents.sql in Supabase.',
              });
            }
            throw exErr;
          }
          const phoneLast4 = body.phone !== undefined ? extractLast4Digits(body.phone) : undefined;
          if (existing) {
            const updates = {};
            if (phoneLast4 !== undefined && phoneLast4.length === 4 && phoneLast4 !== existing.phone_last4) {
              updates.phone_last4 = phoneLast4;
            }
            if (body.customerName && body.customerName !== existing.customer_name) {
              updates.customer_name = String(body.customerName).slice(0, 255);
            }
            if (body.flatLabel && body.flatLabel !== existing.flat_label) {
              updates.flat_label = String(body.flatLabel).slice(0, 128);
            }
            if (body.proposalSerialNo && body.proposalSerialNo !== existing.proposal_serial_no) {
              updates.proposal_serial_no = String(body.proposalSerialNo).slice(0, 100);
            }
            if (Object.keys(updates).length > 0) {
              updates.updated_at = new Date().toISOString();
              const { data: updated, error: updErr } = await supabase
                .from('solar_document_links')
                .update(updates)
                .eq('id', existing.id)
                .select()
                .single();
              if (updErr) throw updErr;
              return res.status(200).json({ success: true, link: updated, created: false });
            }
            return res.status(200).json({ success: true, link: existing, created: false });
          }

          const defaultPhoneLast4 = extractLast4Digits(body.phone || body.phoneLast4 || '');
          const defaultFlatLabel = String(body.flatLabel || (flatKey === 'MAIN' ? 'Primary Site' : `Flat ${flatKey}`)).slice(0, 128);
          const defaultCustomerName = String(body.customerName || 'Customer').slice(0, 255);
          const defaultProposalSerial = body.proposalSerialNo ? String(body.proposalSerialNo).slice(0, 100) : null;
          const newRecord = {
            lead_id: leadId,
            proposal_serial_no: defaultProposalSerial,
            flat_key: flatKey,
            flat_label: defaultFlatLabel,
            customer_name: defaultCustomerName,
            phone_last4: defaultPhoneLast4,
            token: generateHighEntropyLinkToken(),
            include_loan_docs: Boolean(body.includeLoanDocs),
            is_revoked: false,
            is_locked: false,
          };
          const { data: inserted, error: insErr } = await supabase
            .from('solar_document_links')
            .insert([newRecord])
            .select()
            .single();
          if (insErr) throw insErr;
          return res.status(200).json({
            success: true,
            link: { ...inserted, effective_access_code: resolveLinkAccessCode(inserted) },
            created: true,
          });
        }

        if (action === 'ensure_drive_folder') {
          const leadId = String(body.leadId || '').trim();
          const flatKey = normalizeFlatKey(body.flatKey || 'MAIN');
          if (!isGDriveApiConfigured()) {
            return res.status(200).json({
              success: true,
              created: false,
              message: 'Google Drive OAuth not configured; folder will be created once Drive env vars are set.',
            });
          }
          const driveMeta = await resolveProposalDriveMeta(supabase, {
            leadId,
            proposalSerialNo: body.proposalSerialNo || '',
            flatKey,
            customerName: body.customerName || 'Customer',
            consumerNumber: body.consumerNumber || '',
            isSubsidy: typeof body.isSubsidy === 'boolean' ? body.isSubsidy : undefined,
          });
          const ensured = await ensureFolderPath([driveMeta.folderName], fetch, { isSubsidy: driveMeta.isSubsidy });
          return res.status(200).json({
            success: true,
            created: true,
            folderId: ensured.folderId,
            folderPath: ensured.folderPath,
            folderName: driveMeta.folderName,
            isSubsidy: driveMeta.isSubsidy,
          });
        }

        if (action === 'toggle_loan_docs') {
          const leadId = String(body.leadId || '').trim();
          const flatKey = normalizeFlatKey(body.flatKey || 'MAIN');
          if (!leadId) return res.status(400).json({ success: false, error: 'leadId is required.' });
          const { data: updated, error } = await supabase
            .from('solar_document_links')
            .update({
              include_loan_docs: Boolean(body.includeLoanDocs),
              updated_at: new Date().toISOString(),
            })
            .eq('lead_id', leadId)
            .eq('flat_key', flatKey)
            .select()
            .single();
          if (error) throw error;
          return res.status(200).json({ success: true, link: updated });
        }

        if (action === 'update_access_code') {
          const leadId = String(body.leadId || '').trim();
          const flatKey = normalizeFlatKey(body.flatKey || 'MAIN');
          const rawCode = String(body.accessCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
          if (normalizeAccessCode(rawCode).length < 4) {
            return res.status(400).json({ success: false, error: 'Passcode must have at least 4 letters or numbers (e.g. ROHAN-1186 or A101-1186).' });
          }
          const { data: updated, error } = await supabase
            .from('solar_document_links')
            .update({
              access_code: rawCode,
              failed_attempts: 0,
              updated_at: new Date().toISOString(),
            })
            .eq('lead_id', leadId)
            .eq('flat_key', flatKey)
            .select()
            .single();
          if (error) {
            if (isMissingColumnError(error)) {
              return res.status(400).json({
                success: false,
                error: 'Run: ALTER TABLE solar_document_links ADD COLUMN IF NOT EXISTS access_code VARCHAR(64); in Supabase to save custom passcodes.',
              });
            }
            throw error;
          }
          return res.status(200).json({
            success: true,
            link: { ...updated, effective_access_code: resolveLinkAccessCode(updated) },
          });
        }

        if (action === 'update_phone_last4') {
          const leadId = String(body.leadId || '').trim();
          const flatKey = normalizeFlatKey(body.flatKey || 'MAIN');
          const last4 = extractLast4Digits(body.phoneLast4 || body.phone || '');
          if (last4.length !== 4) {
            return res.status(400).json({ success: false, error: 'Please provide exactly 4 digits for verification.' });
          }
          const { data: updated, error } = await supabase
            .from('solar_document_links')
            .update({
              phone_last4: last4,
              failed_attempts: 0,
              updated_at: new Date().toISOString(),
            })
            .eq('lead_id', leadId)
            .eq('flat_key', flatKey)
            .select()
            .single();
          if (error) throw error;
          return res.status(200).json({ success: true, link: updated });
        }

        if (action === 'regenerate_link') {
          const leadId = String(body.leadId || '').trim();
          const flatKey = normalizeFlatKey(body.flatKey || 'MAIN');
          if (!leadId) return res.status(400).json({ success: false, error: 'leadId is required.' });
          const { data: updated, error } = await supabase
            .from('solar_document_links')
            .update({
              token: generateHighEntropyLinkToken(),
              is_revoked: false,
              failed_attempts: 0,
              updated_at: new Date().toISOString(),
            })
            .eq('lead_id', leadId)
            .eq('flat_key', flatKey)
            .select()
            .single();
          if (error) throw error;
          return res.status(200).json({ success: true, link: updated });
        }

        if (action === 'revoke_link') {
          const leadId = String(body.leadId || '').trim();
          const flatKey = normalizeFlatKey(body.flatKey || 'MAIN');
          if (!leadId) return res.status(400).json({ success: false, error: 'leadId is required.' });
          const { data: updated, error } = await supabase
            .from('solar_document_links')
            .update({
              is_revoked: Boolean(body.revoked),
              updated_at: new Date().toISOString(),
            })
            .eq('lead_id', leadId)
            .eq('flat_key', flatKey)
            .select()
            .single();
          if (error) throw error;
          return res.status(200).json({ success: true, link: updated });
        }

        if (action === 'set_lock') {
          const leadId = String(body.leadId || '').trim();
          const flatKey = normalizeFlatKey(body.flatKey || 'MAIN');
          const locked = Boolean(body.locked);
          if (!leadId) return res.status(400).json({ success: false, error: 'leadId is required.' });
          const { data: updated, error } = await supabase
            .from('solar_document_links')
            .update({
              is_locked: locked,
              locked_at: locked ? new Date().toISOString() : null,
              locked_by: locked ? (vendor.name || vendor.username) : null,
              updated_at: new Date().toISOString(),
            })
            .eq('lead_id', leadId)
            .eq('flat_key', flatKey)
            .select()
            .single();
          if (error) throw error;
          return res.status(200).json({ success: true, link: updated });
        }

        if (action === 'upload') {
          const leadId = String(body.leadId || '').trim();
          const flatKey = normalizeFlatKey(body.flatKey || 'MAIN');
          const docCode = String(body.docCode || '').trim();
          let docDef = getDocumentDefinition(docCode);
          if (!docDef && docCode.startsWith('custom_')) {
            const customPresets = await fetchCustomPresetsOnly(supabase);
            docDef = getDocumentDefinition(docCode, customPresets);
          }
          if (!leadId || !docDef) {
            return res.status(400).json({ success: false, error: 'Valid leadId and docCode are required.' });
          }

          const fileBuf = decodeBase64Payload(body.fileBase64);
          if (!fileBuf) {
            return res.status(400).json({ success: false, error: 'Missing or invalid base64 file content.' });
          }

          const check = validateUploadFile({
            filename: body.filename || '',
            mimeType: body.mimeType || '',
            sizeBytes: fileBuf.length,
            bytes: fileBuf,
          });
          if (!check.valid) {
            return res.status(400).json({ success: false, error: check.error });
          }

          // Lookup existing doc row to delete old object (no version history!)
          const { data: existingDoc } = await supabase
            .from('solar_site_documents')
            .select('storage_path, gdrive_path')
            .eq('lead_id', leadId)
            .eq('flat_key', flatKey)
            .eq('doc_code', docCode)
            .maybeSingle();

          // Lookup link row id + metadata if present
          const { data: linkRow } = await supabase
            .from('solar_document_links')
            .select('id, proposal_serial_no, customer_name')
            .eq('lead_id', leadId)
            .eq('flat_key', flatKey)
            .maybeSingle();

          const storedFilename = buildStandardizedFilename({
            flatKey,
            docCode,
            mimeType: check.mimeType,
            filename: body.filename || `file.${check.extension}`,
          });

          const nowIso = new Date().toISOString();
          let storagePath = null;
          let storageBackend = 'supabase';
          let gdrivePath = null;

          if (isGDriveApiConfigured()) {
            const driveMeta = await resolveProposalDriveMeta(supabase, {
              leadId,
              proposalSerialNo: linkRow?.proposal_serial_no || body.proposalSerialNo || '',
              flatKey,
              customerName: body.customerName || linkRow?.customer_name || 'Customer',
              consumerNumber: body.consumerNumber || '',
              isSubsidy: typeof body.isSubsidy === 'boolean' ? body.isSubsidy : undefined,
            });
            const prevDriveRef = parseGDriveRef(existingDoc?.gdrive_path || '');
            const uploaded = await uploadFileToGDrive({
              folderParts: [driveMeta.folderName],
              filename: storedFilename,
              mimeType: check.mimeType,
              buffer: fileBuf,
              existingFileId: prevDriveRef.fileId,
              isSubsidy: driveMeta.isSubsidy,
            });
            storageBackend = 'gdrive';
            gdrivePath = uploaded.gdriveRef;
            if (existingDoc?.storage_path) {
              try { await supabase.storage.from(STORAGE_BUCKET).remove([existingDoc.storage_path]); } catch (_) {}
            }
          } else {
            storagePath = `leads/${sanitizeSlug(leadId, 'lead')}/${sanitizeSlug(flatKey, 'MAIN')}/${storedFilename}`;
            if (existingDoc?.storage_path && existingDoc.storage_path !== storagePath) {
              try {
                await supabase.storage.from(STORAGE_BUCKET).remove([existingDoc.storage_path]);
              } catch (_) {}
            }
            const { error: uploadErr } = await supabase.storage
              .from(STORAGE_BUCKET)
              .upload(storagePath, fileBuf, {
                contentType: check.mimeType,
                upsert: true,
              });
            if (uploadErr) throw uploadErr;
          }

          const upsertRow = {
            link_id: linkRow?.id || null,
            lead_id: leadId,
            flat_key: flatKey,
            doc_code: docCode,
            status: 'Uploaded',
            rejection_reason: null,
            storage_path: storagePath,
            storage_backend: storageBackend,
            gdrive_path: gdrivePath,
            archived_at: null,
            archive_error: null,
            stored_filename: storedFilename,
            original_filename: String(body.filename || storedFilename).slice(0, 255),
            mime_type: check.mimeType,
            size_bytes: fileBuf.length,
            uploaded_by: 'vendor',
            uploaded_by_name: vendor.name || vendor.username,
            uploaded_at: nowIso,
            reviewed_by: null,
            reviewed_at: null,
            updated_at: nowIso,
          };

          let { data: saved, error: saveErr } = await supabase
            .from('solar_site_documents')
            .upsert(upsertRow, { onConflict: 'lead_id,flat_key,doc_code' })
            .select()
            .single();
          if (saveErr && isMissingColumnError(saveErr)) {
            const { storage_backend, gdrive_path, archived_at, archive_error, ...baseRow } = upsertRow;
            const retry = await supabase
              .from('solar_site_documents')
              .upsert(baseRow, { onConflict: 'lead_id,flat_key,doc_code' })
              .select()
              .single();
            saved = retry.data;
            saveErr = retry.error;
          }
          if (saveErr) throw saveErr;
          return res.status(200).json({ success: true, document: saved });
        }

        if (action === 'review') {
          const leadId = String(body.leadId || '').trim();
          const flatKey = normalizeFlatKey(body.flatKey || 'MAIN');
          const docCode = String(body.docCode || '').trim();
          const status = String(body.status || '').trim();
          if (!leadId || !getDocumentDefinition(docCode)) {
            return res.status(400).json({ success: false, error: 'Valid leadId and docCode are required.' });
          }
          if (status !== 'Approved' && status !== 'Rejected') {
            return res.status(400).json({ success: false, error: 'Status must be Approved or Rejected.' });
          }
          const reason = status === 'Rejected' ? String(body.rejectionReason || '').trim() : null;
          if (status === 'Rejected' && !reason) {
            return res.status(400).json({ success: false, error: 'Please provide a reason when rejecting a document.' });
          }

          const { data: updated, error } = await supabase
            .from('solar_site_documents')
            .update({
              status,
              rejection_reason: reason,
              reviewed_by: vendor.name || vendor.username,
              reviewed_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq('lead_id', leadId)
            .eq('flat_key', flatKey)
            .eq('doc_code', docCode)
            .select()
            .single();
          if (error) throw error;
          return res.status(200).json({ success: true, document: updated });
        }

        if (action === 'delete') {
          const leadId = String(body.leadId || '').trim();
          const flatKey = normalizeFlatKey(body.flatKey || 'MAIN');
          const docCode = String(body.docCode || '').trim();
          if (!leadId || !getDocumentDefinition(docCode)) {
            return res.status(400).json({ success: false, error: 'Valid leadId and docCode are required.' });
          }
          const { data: existingDoc } = await supabase
            .from('solar_site_documents')
            .select('storage_path, gdrive_path')
            .eq('lead_id', leadId)
            .eq('flat_key', flatKey)
            .eq('doc_code', docCode)
            .maybeSingle();
          const prevDriveRef = parseGDriveRef(existingDoc?.gdrive_path || '');
          if (prevDriveRef.fileId) {
            await deleteFileFromGDrive(prevDriveRef.fileId);
          }
          if (existingDoc?.storage_path) {
            try {
              await supabase.storage.from(STORAGE_BUCKET).remove([existingDoc.storage_path]);
            } catch (_) {}
          }
          const { error } = await supabase
            .from('solar_site_documents')
            .delete()
            .eq('lead_id', leadId)
            .eq('flat_key', flatKey)
            .eq('doc_code', docCode);
          if (error) throw error;
          return res.status(200).json({ success: true, deleted: true });
        }

        if (action === 'archive_to_gdrive') {
          const leadId = String(body.leadId || '').trim();
          if (!leadId) return res.status(400).json({ success: false, error: 'leadId is required.' });
          const archiveRes = await archiveLeadDocumentsToGDrive({
            supabase,
            leadId,
            lead: body.lead || {},
            actorName: vendor.name || vendor.username,
            ...archiverOptions,
          });
          return res.status(archiveRes.success ? 200 : 500).json(archiveRes);
        }

        if (action === 'upload_template') {
          const docCode = String(body.docCode || '').trim();
          const docDef = getDocumentDefinition(docCode);
          if (!docDef || !TEMPLATE_DOC_CODES.includes(docCode)) {
            return res.status(400).json({ success: false, error: 'Invalid template document code.' });
          }
          const fileBuf = decodeBase64Payload(body.fileBase64);
          if (!fileBuf) {
            return res.status(400).json({ success: false, error: 'Missing or invalid template file content.' });
          }
          const check = validateUploadFile({
            filename: body.filename || '',
            mimeType: body.mimeType || '',
            sizeBytes: fileBuf.length,
            bytes: fileBuf,
          });
          if (!check.valid) {
            return res.status(400).json({ success: false, error: check.error });
          }
          const { data: existingTpl } = await supabase
            .from('solar_document_templates')
            .select('storage_path')
            .eq('doc_code', docCode)
            .maybeSingle();
          const storedFilename = buildStandardizedFilename({
            flatKey: 'TEMPLATE',
            docCode,
            mimeType: check.mimeType,
            filename: body.filename || `template.${check.extension}`,
          });
          const storagePath = `templates/${docCode}/${storedFilename}`;
          if (existingTpl?.storage_path && existingTpl.storage_path !== storagePath) {
            try {
              await supabase.storage.from(STORAGE_BUCKET).remove([existingTpl.storage_path]);
            } catch (_) {}
          }
          const { error: uploadErr } = await supabase.storage
            .from(STORAGE_BUCKET)
            .upload(storagePath, fileBuf, {
              contentType: check.mimeType,
              upsert: true,
            });
          if (uploadErr) throw uploadErr;

          const nowIso = new Date().toISOString();
          const { data: saved, error: saveErr } = await supabase
            .from('solar_document_templates')
            .upsert({
              doc_code: docCode,
              doc_label: docDef.label,
              storage_path: storagePath,
              stored_filename: storedFilename,
              original_filename: String(body.filename || storedFilename).slice(0, 255),
              mime_type: check.mimeType,
              size_bytes: fileBuf.length,
              uploaded_by_name: vendor.name || vendor.username,
              uploaded_at: nowIso,
              updated_at: nowIso,
            }, { onConflict: 'doc_code' })
            .select()
            .single();
          if (saveErr) throw saveErr;
          return res.status(200).json({ success: true, template: saved });
        }

        if (action === 'delete_template') {
          const docCode = String(body.docCode || '').trim();
          if (!TEMPLATE_DOC_CODES.includes(docCode)) {
            return res.status(400).json({ success: false, error: 'Invalid template document code.' });
          }
          const { data: existingTpl } = await supabase
            .from('solar_document_templates')
            .select('storage_path')
            .eq('doc_code', docCode)
            .maybeSingle();
          if (existingTpl?.storage_path) {
            try {
              await supabase.storage.from(STORAGE_BUCKET).remove([existingTpl.storage_path]);
            } catch (_) {}
          }
          const { error } = await supabase
            .from('solar_document_templates')
            .delete()
            .eq('doc_code', docCode);
          if (error) throw error;
          return res.status(200).json({ success: true, deleted: true });
        }

        return res.status(400).json({ success: false, error: `Unknown POST action: ${action}` });
      }

      return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    } catch (err) {
      return res.status(500).json({
        success: false,
        error: formatDocsSupabaseError(err),
      });
    }
  };
}

export default createDocumentsHandler();
