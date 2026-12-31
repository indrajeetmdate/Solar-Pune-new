import {
  STORAGE_BUCKET,
  DOCUMENT_CATALOG,
  getDocumentDefinition,
  isDocActiveForLink,
  validateUploadFile,
  buildStandardizedFilename,
  sanitizeSlug,
  computeChecklistStats,
  resolveLinkAccessCode,
  normalizeAccessCode,
} from '../src/documentCatalog.js';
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

function buildConsumerChecklist(docs = [], includeLoanDocs = false) {
  const byCode = new Map();
  for (const row of Array.isArray(docs) ? docs : []) {
    if (row && row.doc_code) byCode.set(row.doc_code, row);
  }
  return DOCUMENT_CATALOG
    .filter((def) => isDocActiveForLink(def, includeLoanDocs))
    .map((def) => {
      const row = byCode.get(def.code) || null;
      const hasFile = Boolean(row?.storage_path || row?.gdrive_path);
      return {
        srNo: def.srNo,
        code: def.code,
        label: def.label,
        type: def.type,
        group: def.group,
        description: def.description,
        referenceUrl: def.referenceUrl || null,
        requiredFor: def.requiredFor || [],
        consumerCanUpload: Boolean(def.consumerCanUpload),
        consumerCanDownload: Boolean(def.consumerCanDownload),
        status: row?.status || 'Pending',
        rejectionReason: row?.status === 'Rejected' ? (row?.rejection_reason || null) : null,
        hasFile,
        storageBackend: row?.storage_backend || (row?.gdrive_path ? 'gdrive' : 'supabase'),
        canDownloadNow: Boolean(def.consumerCanDownload && row?.storage_path),
        storedFilename: hasFile && def.consumerCanDownload ? (row?.stored_filename || null) : null,
        sizeBytes: hasFile && def.consumerCanDownload ? (row?.size_bytes || null) : null,
        uploadedAt: row?.uploaded_at || null,
        uploadedBy: row?.uploaded_by || null,
      };
    });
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

        // Public non-sensitive metadata only (no docs, no files until passcode verified!)
        if (action === 'status') {
          const sessionToken = getConsumerSessionFromRequest(req);
          const alreadyVerified = Boolean(verifyConsumerSessionToken(sessionToken, link));
          const isFlat = link.flat_key && String(link.flat_key).toUpperCase() !== 'MAIN';
          const accessHint = link.proposal_serial_no
            ? (isFlat ? 'Flat number + proposal number (e.g. A101-1186)' : 'First name + proposal number (e.g. ROHAN-1186)')
            : (isFlat ? 'Flat number + code shared by your solar team' : 'Passcode shared by your solar team');
          return res.status(200).json({
            success: true,
            flatLabel: link.flat_label,
            customerDisplay: maskCustomerName(link.customer_name),
            proposalSerialNo: link.proposal_serial_no || null,
            includeLoanDocs: Boolean(link.include_loan_docs),
            isLocked: Boolean(link.is_locked),
            requiresVerification: !alreadyVerified,
            tooManyAttempts: Number(link.failed_attempts || 0) >= MAX_FAILED_ATTEMPTS,
            hasPhoneLast4: Boolean(link.phone_last4 && link.phone_last4.length === 4),
            accessHint,
          });
        }

        // Protected consumer endpoints require valid HMAC session token from last-4 verification
        const sessionToken = getConsumerSessionFromRequest(req);
        if (!verifyConsumerSessionToken(sessionToken, link)) {
          return res.status(401).json({
            success: false,
            requiresVerification: true,
            error: 'Please verify the last 4 digits of your registered mobile number first.',
          });
        }

        if (action === 'checklist') {
          const { data: docs, error: docErr } = await fetchConsumerDocs(supabase, link.lead_id, link.flat_key);
          if (docErr) throw docErr;
          const checklist = buildConsumerChecklist(docs || [], Boolean(link.include_loan_docs));
          const stats = computeChecklistStats(docs || [], Boolean(link.include_loan_docs));
          return res.status(200).json({
            success: true,
            site: {
              flatLabel: link.flat_label,
              customerName: link.customer_name,
              proposalSerialNo: link.proposal_serial_no || null,
              includeLoanDocs: Boolean(link.include_loan_docs),
              isLocked: Boolean(link.is_locked),
            },
            checklist,
            stats,
          });
        }

        if (action === 'download') {
          const docCode = String(query.docCode || '').trim();
          const docDef = getDocumentDefinition(docCode);
          if (!docDef || !isDocActiveForLink(docDef, Boolean(link.include_loan_docs))) {
            return res.status(400).json({ success: false, error: 'Invalid document code.' });
          }
          if (!docDef.consumerCanDownload) {
            return res.status(403).json({ success: false, error: 'This document is for internal vendor processing only.' });
          }
          const { data: row, error: rowErr } = await supabase
            .from('solar_site_documents')
            .select('storage_path, stored_filename, mime_type, size_bytes')
            .eq('lead_id', link.lead_id)
            .eq('flat_key', link.flat_key)
            .eq('doc_code', docCode)
            .maybeSingle();
          if (rowErr) throw rowErr;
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
          if (Number(link.failed_attempts || 0) >= MAX_FAILED_ATTEMPTS) {
            return res.status(429).json({
              success: false,
              tooManyAttempts: true,
              error: 'Too many failed verification attempts. Please ask your solar coordinator to regenerate the link.',
            });
          }
          const rawInput = String(body.passcode ?? body.last4 ?? '').trim();
          const normInput = normalizeAccessCode(rawInput);
          if (normInput.length < 4) {
            return res.status(400).json({
              success: false,
              error: 'Please enter your passcode (e.g. your name or flat number + proposal number).',
            });
          }

          const effectiveCode = resolveLinkAccessCode(link);
          const normExpected = normalizeAccessCode(effectiveCode);
          const matchesAccessCode = normExpected.length >= 4 && constantTimeEqual(normInput, normExpected);
          // Backwards compatibility: allow mobile last-4 for links without a custom access_code saved
          const matchesLegacyLast4 =
            !link.access_code &&
            link.phone_last4 &&
            link.phone_last4.length === 4 &&
            /^\d{4}$/.test(normInput) &&
            constantTimeEqual(normInput, link.phone_last4);

          if (!matchesAccessCode && !matchesLegacyLast4) {
            const nextAttempts = Number(link.failed_attempts || 0) + 1;
            await supabase
              .from('solar_document_links')
              .update({ failed_attempts: nextAttempts, updated_at: new Date().toISOString() })
              .eq('id', link.id);
            return res.status(401).json({
              success: false,
              error: 'Incorrect passcode. Check the passcode shared with your link (spaces/hyphens and letter case are ignored).',
              attemptsRemaining: Math.max(0, MAX_FAILED_ATTEMPTS - nextAttempts),
            });
          }

          await supabase
            .from('solar_document_links')
            .update({
              failed_attempts: 0,
              last_verified_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq('id', link.id);

          const { data: docs, error: docErr } = await fetchConsumerDocs(supabase, link.lead_id, link.flat_key);
          if (docErr) throw docErr;

          const sessionToken = createConsumerSessionToken(link);
          const checklist = buildConsumerChecklist(docs || [], Boolean(link.include_loan_docs));
          const stats = computeChecklistStats(docs || [], Boolean(link.include_loan_docs));

          return res.status(200).json({
            success: true,
            sessionToken,
            site: {
              flatLabel: link.flat_label,
              customerName: link.customer_name,
              proposalSerialNo: link.proposal_serial_no || null,
              includeLoanDocs: Boolean(link.include_loan_docs),
              isLocked: Boolean(link.is_locked),
            },
            checklist,
            stats,
          });
        }

        if (action === 'upload') {
          const sessionToken = getConsumerSessionFromRequest(req);
          if (!verifyConsumerSessionToken(sessionToken, link)) {
            return res.status(401).json({
              success: false,
              requiresVerification: true,
              error: 'Session expired. Please verify the last 4 digits of your mobile number again.',
            });
          }
          if (link.is_locked) {
            return res.status(403).json({
              success: false,
              isLocked: true,
              error: 'Document collection is complete and locked for this site. Contact your solar coordinator if changes are needed.',
            });
          }

          const docCode = String(body.docCode || '').trim();
          const docDef = getDocumentDefinition(docCode);
          if (!docDef || !isDocActiveForLink(docDef, Boolean(link.include_loan_docs))) {
            return res.status(400).json({ success: false, error: 'Invalid or inactive document slot.' });
          }
          if (!docDef.consumerCanUpload) {
            return res.status(403).json({
              success: false,
              error: 'Only the solar vendor team can upload this document.',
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
            .select('storage_path')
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
          const storagePath = `leads/${sanitizeSlug(link.lead_id, 'lead')}/${sanitizeSlug(link.flat_key, 'MAIN')}/${storedFilename}`;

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

          const nowIso = new Date().toISOString();
          const { data: saved, error: saveErr } = await supabase
            .from('solar_site_documents')
            .upsert({
              link_id: link.id,
              lead_id: link.lead_id,
              flat_key: link.flat_key,
              doc_code: docCode,
              status: 'Uploaded',
              rejection_reason: null,
              storage_path: storagePath,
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
            }, { onConflict: 'lead_id,flat_key,doc_code' })
            .select('doc_code, status, rejection_reason, stored_filename, size_bytes, uploaded_at, uploaded_by')
            .single();
          if (saveErr) throw saveErr;

          return res.status(200).json({
            success: true,
            document: {
              ...saved,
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
