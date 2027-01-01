import {
  STORAGE_BUCKET,
  getCatalogForMode,
  getDocumentDefinition,
  isConsumerVisibleDoc,
  normalizeDocMode,
  validateUploadFile,
  buildStandardizedFilename,
  sanitizeSlug,
  computeConsumerChecklistStats,
} from '../src/documentCatalog.js';
import { fetchCustomPresetsOnly } from './_docPresets.js';
import {
  isGDriveApiConfigured,
  uploadFileToGDrive,
  downloadFileFromGDrive,
  parseGDriveRef,
  resolveProposalDriveMeta,
} from './_gdriveApi.js';
import {
  getDocsSupabase,
  constantTimeEqual,
  createConsumerSessionToken,
  verifyConsumerSessionToken,
  getConsumerSessionFromRequest,
  decodeBase64Payload,
  isMissingTableError,
  isMissingColumnError,
  formatDocsSupabaseError,
  maskCustomerName,
} from './_docsSecurity.js';

async function fetchConsumerDocs(supabase, leadId, flatKey) {
  let res = await supabase
    .from('solar_site_documents')
    .select('doc_code, status, rejection_reason, storage_path, storage_backend, gdrive_path, stored_filename, size_bytes, uploaded_at, uploaded_by')
    .eq('lead_id', leadId)
    .eq('flat_key', flatKey);
  if (res.error && isMissingColumnError(res.error)) {
    res = await supabase
      .from('solar_site_documents')
      .select('doc_code, status, rejection_reason, storage_path, stored_filename, size_bytes, uploaded_at, uploaded_by')
      .eq('lead_id', leadId)
      .eq('flat_key', flatKey);
  }
  return res;
}

const MAX_FAILED_ATTEMPTS = 10;

function buildConsumerChecklist(docs = [], includeLoanDocs = false, docMode = 'residential', customPresets = []) {
  const byCode = new Map();
  for (const row of Array.isArray(docs) ? docs : []) {
    if (row && row.doc_code) byCode.set(row.doc_code, row);
  }
  const mode = normalizeDocMode(docMode);
  // Strictly return ONLY consumer-uploaded, non-system-generated documents for this category
  // (plus any manually added custom preset docs tagged Consumer for this category / Both).
  // Vendor docs, Discom docs, and System Generated docs are never exposed to consumers.
  return getCatalogForMode(mode, customPresets)
    .filter((def) => isConsumerVisibleDoc(def, includeLoanDocs))
    .map((def) => {
      const row = byCode.get(def.code) || null;
      const gdriveRef = parseGDriveRef(row?.gdrive_path || '');
      const hasFile = Boolean(row?.storage_path || gdriveRef.fileId || row?.gdrive_path);
      const canDownloadNow = Boolean(row?.storage_path || gdriveRef.fileId);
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
        requiredFor: def.requiredFor || [],
        consumerCanUpload: true,
        consumerCanDownload: true,
        status: row?.status || 'Pending',
        rejectionReason: row?.status === 'Rejected' ? (row?.rejection_reason || null) : null,
        hasFile,
        storageBackend: row?.storage_backend || (gdriveRef.fileId ? 'gdrive' : 'supabase'),
        canDownloadNow,
        storedFilename: hasFile ? (row?.stored_filename || null) : null,
        sizeBytes: hasFile ? (row?.size_bytes || null) : null,
        uploadedAt: row?.uploaded_at || null,
        uploadedBy: row?.uploaded_by || null,
      };
    });
}

async function resolveLinkDocMode(supabase, link) {
  try {
    const meta = await resolveProposalDriveMeta(supabase, {
      leadId: link?.lead_id || '',
      proposalSerialNo: link?.proposal_serial_no || '',
      flatKey: link?.flat_key || 'MAIN',
      customerName: link?.customer_name || 'Customer',
    });
    return meta.isSubsidy === false ? 'commercial' : 'residential';
  } catch (_) {
    return 'residential';
  }
}

async function fetchLinkByToken(supabase, token) {
  const clean = String(token || '').trim();
  if (!clean || clean.length < 16) return { link: null, error: null };
  const { data, error } = await supabase
    .from('solar_document_links')
    .select('*')
    .eq('token', clean)
    .maybeSingle();
  return { link: data || null, error: error || null };
}

export function createPublicDocsHandler({ getSupabase = getDocsSupabase } = {}) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Docs-Session');

    if (req.method === 'OPTIONS') return res.status(204).end();

    const supabase = getSupabase();
    if (!supabase) {
      return res.status(503).json({
        success: false,
        error: 'Document portal is temporarily unavailable.',
      });
    }

    try {
      // ======================================================================
      // GET endpoints
      // ======================================================================
      if (req.method === 'GET') {
        const query = req.query || {};
        const token = String(query.token || '').trim();
        const action = String(query.action || 'status');

        if (!token) {
          return res.status(400).json({ success: false, error: 'Missing document upload link token.' });
        }

        const { link, error: linkErr } = await fetchLinkByToken(supabase, token);
        if (linkErr) {
          if (isMissingTableError(linkErr)) {
            return res.status(503).json({ success: false, error: 'Document portal tables are not yet initialized.' });
          }
          throw linkErr;
        }
        if (!link) {
          return res.status(404).json({
            success: false,
            invalid: true,
            error: 'This document link is invalid or has been replaced. Please request the latest link from your solar team.',
          });
        }
        if (link.is_revoked) {
          return res.status(403).json({
            success: false,
            revoked: true,
            error: 'This document link has been revoked. Please contact your solar coordinator for a new link.',
          });
        }

        // Link-token-only passwordless access (protected by 192-bit secret URL token, revoke & lock controls)
        if (action === 'status') {
          return res.status(200).json({
            success: true,
            flatLabel: link.flat_label,
            customerDisplay: maskCustomerName(link.customer_name),
            proposalSerialNo: link.proposal_serial_no || null,
            includeLoanDocs: Boolean(link.include_loan_docs),
            isLocked: Boolean(link.is_locked),
            requiresVerification: false,
          });
        }

        if (action === 'checklist') {
          const [{ data: docs, error: docErr }, docMode, customPresets] = await Promise.all([
            fetchConsumerDocs(supabase, link.lead_id, link.flat_key),
            resolveLinkDocMode(supabase, link),
            fetchCustomPresetsOnly(supabase),
          ]);
          if (docErr) throw docErr;
          const checklist = buildConsumerChecklist(docs || [], Boolean(link.include_loan_docs), docMode, customPresets);
          const stats = computeConsumerChecklistStats(docs || [], Boolean(link.include_loan_docs), docMode, customPresets);
          return res.status(200).json({
            success: true,
            site: {
              flatLabel: link.flat_label,
              customerName: link.customer_name,
              proposalSerialNo: link.proposal_serial_no || null,
              docMode,
              includeLoanDocs: Boolean(link.include_loan_docs),
              isLocked: Boolean(link.is_locked),
            },
            checklist,
            stats,
          });
        }

        if (action === 'download') {
          const docCode = String(query.docCode || '').trim();
          const customPresets = await fetchCustomPresetsOnly(supabase);
          const docDef = getDocumentDefinition(docCode, customPresets);
          if (!docDef || !isConsumerVisibleDoc(docDef, Boolean(link.include_loan_docs))) {
            return res.status(403).json({ success: false, error: 'This document is not accessible from the consumer upload portal.' });
          }
          const { data: row, error: rowErr } = await supabase
            .from('solar_site_documents')
            .select('storage_path, storage_backend, gdrive_path, stored_filename, mime_type, size_bytes')
            .eq('lead_id', link.lead_id)
            .eq('flat_key', link.flat_key)
            .eq('doc_code', docCode)
            .maybeSingle();
          if (rowErr) throw rowErr;
          const gdriveRef = parseGDriveRef(row?.gdrive_path || '');
          if (row && (row.storage_backend === 'gdrive' || gdriveRef.fileId) && gdriveRef.fileId) {
            const buf = await downloadFileFromGDrive(gdriveRef.fileId);
            return res.status(200).json({
              success: true,
              filename: row.stored_filename || `${docCode}.pdf`,
              mimeType: row.mime_type || 'application/pdf',
              sizeBytes: buf.length,
              dataUrl: `data:${row.mime_type || 'application/pdf'};base64,${buf.toString('base64')}`,
            });
          }
          if (!row || !row.storage_path) {
            return res.status(404).json({ success: false, error: 'Document has not been uploaded yet.' });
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

        return res.status(400).json({ success: false, error: `Unknown GET action: ${action}` });
      }

      // ======================================================================
      // POST endpoints
      // ======================================================================
      if (req.method === 'POST') {
        const body = req.body || {};
        const token = String(body.token || '').trim();
        const action = String(body.action || '');

        if (!token) {
          return res.status(400).json({ success: false, error: 'Missing document upload link token.' });
        }

        const { link, error: linkErr } = await fetchLinkByToken(supabase, token);
        if (linkErr) {
          if (isMissingTableError(linkErr)) {
            return res.status(503).json({ success: false, error: 'Document portal tables are not yet initialized.' });
          }
          throw linkErr;
        }
        if (!link) {
          return res.status(404).json({ success: false, invalid: true, error: 'This document link is invalid or replaced.' });
        }
        if (link.is_revoked) {
          return res.status(403).json({ success: false, revoked: true, error: 'This document link has been revoked.' });
        }

        if (action === 'verify') {
          // Passwordless mode: return checklist directly for any already-open legacy tab
          const [{ data: docs, error: docErr }, docMode, customPresets] = await Promise.all([
            fetchConsumerDocs(supabase, link.lead_id, link.flat_key),
            resolveLinkDocMode(supabase, link),
            fetchCustomPresetsOnly(supabase),
          ]);
          if (docErr) throw docErr;

          const sessionToken = createConsumerSessionToken(link);
          const checklist = buildConsumerChecklist(docs || [], Boolean(link.include_loan_docs), docMode, customPresets);
          const stats = computeConsumerChecklistStats(docs || [], Boolean(link.include_loan_docs), docMode, customPresets);

          return res.status(200).json({
            success: true,
            sessionToken,
            site: {
              flatLabel: link.flat_label,
              customerName: link.customer_name,
              proposalSerialNo: link.proposal_serial_no || null,
              docMode,
              includeLoanDocs: Boolean(link.include_loan_docs),
              isLocked: Boolean(link.is_locked),
            },
            checklist,
            stats,
          });
        }

        if (action === 'upload') {
          if (link.is_locked) {
            return res.status(403).json({
              success: false,
              isLocked: true,
              error: 'Document collection is complete and locked for this site. Contact your solar coordinator if changes are needed.',
            });
          }

          const docCode = String(body.docCode || '').trim();
          const customPresets = await fetchCustomPresetsOnly(supabase);
          const docDef = getDocumentDefinition(docCode, customPresets);
          if (!docDef || !isConsumerVisibleDoc(docDef, Boolean(link.include_loan_docs))) {
            return res.status(403).json({
              success: false,
              error: 'Only consumer-uploaded documents can be submitted from this portal.',
            });
          }

          const fileBuf = decodeBase64Payload(body.fileBase64);
          if (!fileBuf) {
            return res.status(400).json({ success: false, error: 'Missing or invalid file content.' });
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

          // Delete previous object when replacing (no version history!)
          const { data: existingDoc } = await supabase
            .from('solar_site_documents')
            .select('storage_path, gdrive_path')
            .eq('lead_id', link.lead_id)
            .eq('flat_key', link.flat_key)
            .eq('doc_code', docCode)
            .maybeSingle();

          const storedFilename = buildStandardizedFilename({
            flatKey: link.flat_key,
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
              leadId: link.lead_id,
              proposalSerialNo: link.proposal_serial_no || '',
              flatKey: link.flat_key,
              customerName: link.customer_name || 'Customer',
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
            storagePath = `leads/${sanitizeSlug(link.lead_id, 'lead')}/${sanitizeSlug(link.flat_key, 'MAIN')}/${storedFilename}`;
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

          const upsertPayload = {
            link_id: link.id,
            lead_id: link.lead_id,
            flat_key: link.flat_key,
            doc_code: docCode,
            status: 'Uploaded',
            rejection_reason: null,
            storage_path: storagePath,
            storage_backend: storageBackend,
            gdrive_path: gdrivePath,
            stored_filename: storedFilename,
            original_filename: String(body.filename || storedFilename).slice(0, 255),
            mime_type: check.mimeType,
            size_bytes: fileBuf.length,
            uploaded_by: 'consumer',
            uploaded_by_name: link.customer_name || 'Consumer',
            uploaded_at: nowIso,
            reviewed_by: null,
            reviewed_at: null,
            updated_at: nowIso,
          };

          let { data: saved, error: saveErr } = await supabase
            .from('solar_site_documents')
            .upsert(upsertPayload, { onConflict: 'lead_id,flat_key,doc_code' })
            .select('doc_code, status, rejection_reason, stored_filename, size_bytes, uploaded_at, uploaded_by')
            .single();
          if (saveErr && isMissingColumnError(saveErr)) {
            const { storage_backend, gdrive_path, ...basePayload } = upsertPayload;
            const retry = await supabase
              .from('solar_site_documents')
              .upsert(basePayload, { onConflict: 'lead_id,flat_key,doc_code' })
              .select('doc_code, status, rejection_reason, stored_filename, size_bytes, uploaded_at, uploaded_by')
              .single();
            saved = retry.data;
            saveErr = retry.error;
          }
          if (saveErr) throw saveErr;

          return res.status(200).json({
            success: true,
            document: {
              ...saved,
              storageBackend,
              hasFile: true,
              canDownloadNow: true,
            },
          });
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

export default createPublicDocsHandler();
