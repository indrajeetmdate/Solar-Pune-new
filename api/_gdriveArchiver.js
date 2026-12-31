import fs from 'node:fs';
import path from 'node:path';
import { STORAGE_BUCKET, sanitizeSlug } from '../src/documentCatalog.js';
import { buildGDriveCustomerFolderName } from './_gdriveApi.js';

export const DEFAULT_GDRIVE_ROOT = process.env.GDRIVE_SOLAR_DOCS_DIR || '/mnt/gdrive/Solar_Site_Documents';

export function buildGDriveLeadFolderName(link = {}, lead = {}) {
  return buildGDriveCustomerFolderName({
    customerName: link.customer_name || lead.customer_name || 'Customer',
    consumerNumber: link.consumer_number || lead.consumer_number || '',
  });
}

export function buildGDriveRelativePath({ link = {}, lead = {}, doc = {} } = {}) {
  const folder = buildGDriveLeadFolderName(link, lead);
  const flat = sanitizeSlug(doc.flat_key || link.flat_key || 'MAIN', 'MAIN');
  const fname = String(doc.stored_filename || `${doc.doc_code || 'document'}.pdf`).replace(/[\/\\?%*:|"<>]/g, '_');
  return `Solar_Site_Documents/${folder}/${flat}/${fname}`;
}

export function isGDriveMounted(gdriveRoot = DEFAULT_GDRIVE_ROOT, fsImpl = fs) {
  try {
    const parentDir = path.dirname(gdriveRoot);
    return fsImpl.existsSync(parentDir);
  } catch (_) {
    return false;
  }
}

/**
 * Moves a single lead's (or specific flat's) documents from Supabase Storage to Google Drive.
 * Guarantees Copy -> Verify Byte Size -> Update DB -> Delete from Supabase order.
 * When /mnt/gdrive is NOT mounted (e.g., Vercel serverless), queues archive_status='pending_gdrive'
 * so the VPS daemon (scripts/gdrive_solar_docs_archiver.cjs) performs the safe move.
 */
export async function archiveLeadDocumentsToGDrive({
  supabase,
  leadId,
  lead = {},
  actorName = 'System',
  gdriveRoot = DEFAULT_GDRIVE_ROOT,
  fsImpl = fs,
  forceQueueOnly = false,
} = {}) {
  const cleanLeadId = String(leadId || lead.id || '').trim();
  if (!cleanLeadId) {
    throw new Error('leadId is required for archival');
  }

  const nowIso = new Date().toISOString();

  // Fetch all flat links for this lead
  const { data: links, error: linkErr } = await supabase
    .from('solar_document_links')
    .select('*')
    .eq('lead_id', cleanLeadId);
  if (linkErr) throw linkErr;

  const linkList = Array.isArray(links) ? links : [];
  if (linkList.length === 0) {
    return {
      success: true,
      mode: 'none',
      archiveStatus: 'archived',
      movedCount: 0,
      queuedCount: 0,
      failedCount: 0,
      message: 'No document links exist for this lead yet.',
    };
  }

  // Always lock every consumer upload link once finished
  for (const link of linkList) {
    await supabase
      .from('solar_document_links')
      .update({
        is_locked: true,
        locked_at: link.locked_at || nowIso,
        locked_by: link.locked_by || actorName,
        updated_at: nowIso,
      })
      .eq('id', link.id);
  }

  const mounted = !forceQueueOnly && isGDriveMounted(gdriveRoot, fsImpl);
  if (!mounted) {
    for (const link of linkList) {
      if (link.archive_status === 'archived') continue;
      const folderName = buildGDriveLeadFolderName(link, lead);
      const flatSlug = sanitizeSlug(link.flat_key || 'MAIN', 'MAIN');
      await supabase
        .from('solar_document_links')
        .update({
          archive_status: 'pending_gdrive',
          gdrive_folder_path: `gdrive://Solar_Site_Documents/${folderName}/${flatSlug}`,
          updated_at: nowIso,
        })
        .eq('id', link.id);
    }
    return {
      success: true,
      mode: 'queued',
      archiveStatus: 'pending_gdrive',
      movedCount: 0,
      queuedCount: linkList.length,
      failedCount: 0,
      message: 'Lead marked finished and links locked. Documents queued for VPS move to Google Drive (/mnt/gdrive/Solar_Site_Documents).',
    };
  }

  // Direct Copy -> Verify -> Update DB -> Delete from Supabase
  let movedCount = 0;
  let failedCount = 0;
  const errors = [];

  for (const link of linkList) {
    const folderName = buildGDriveLeadFolderName(link, lead);
    const flatSlug = sanitizeSlug(link.flat_key || 'MAIN', 'MAIN');
    const gdriveFolderUri = `gdrive://Solar_Site_Documents/${folderName}/${flatSlug}`;
    const targetDir = path.join(gdriveRoot, folderName, flatSlug);

    const { data: docs, error: docErr } = await supabase
      .from('solar_site_documents')
      .select('*')
      .eq('lead_id', cleanLeadId)
      .eq('flat_key', link.flat_key);
    if (docErr) {
      failedCount += 1;
      errors.push(`${link.flat_label || link.flat_key}: ${docErr.message}`);
      continue;
    }

    const toMove = (docs || []).filter((d) => d && d.storage_path && d.storage_backend !== 'gdrive');
    if (toMove.length === 0) {
      // All files are already stored directly on Google Drive (zero Supabase copies left)
      await supabase
        .from('solar_document_links')
        .update({
          archive_status: 'archived',
          archived_to_gdrive_at: link.archived_to_gdrive_at || nowIso,
          gdrive_folder_path: gdriveFolderUri,
          updated_at: nowIso,
        })
        .eq('id', link.id);
      continue;
    }
    let flatFailed = false;

    for (const doc of toMove) {
      try {
        const { data: blob, error: dlErr } = await supabase.storage
          .from(STORAGE_BUCKET)
          .download(doc.storage_path);
        if (dlErr || !blob) throw new Error(dlErr?.message || 'Could not download file from Supabase Storage');

        const buf = Buffer.from(await blob.arrayBuffer());
        if (buf.length === 0) throw new Error('Downloaded file buffer is empty');

        fsImpl.mkdirSync(targetDir, { recursive: true });
        const safeName = String(doc.stored_filename || `${doc.doc_code}.pdf`).replace(/[\/\\?%*:|"<>]/g, '_');
        const targetPath = path.join(targetDir, safeName);
        fsImpl.writeFileSync(targetPath, buf);

        // Verify byte size matches before updating DB & deleting from Supabase
        const stat = fsImpl.statSync(targetPath);
        if (!stat || stat.size !== buf.length) {
          throw new Error(`Size verification failed on Google Drive (expected ${buf.length}, got ${stat?.size || 0})`);
        }

        const gdriveUri = `gdrive://Solar_Site_Documents/${folderName}/${flatSlug}/${safeName}`;
        const { error: updErr } = await supabase
          .from('solar_site_documents')
          .update({
            storage_backend: 'gdrive',
            gdrive_path: gdriveUri,
            storage_path: null,
            archived_at: nowIso,
            archive_error: null,
            updated_at: nowIso,
          })
          .eq('id', doc.id);
        if (updErr) throw updErr;

        // Safe delete from Supabase Storage only AFTER Drive write + verify + DB update succeed
        const { error: remErr } = await supabase.storage
          .from(STORAGE_BUCKET)
          .remove([doc.storage_path]);
        if (remErr) {
          console.warn(`[GDrive Archiver] Moved ${gdriveUri} but could not remove Supabase object ${doc.storage_path}:`, remErr.message);
        }

        movedCount += 1;
      } catch (err) {
        flatFailed = true;
        failedCount += 1;
        const msg = err?.message || 'Archival error';
        errors.push(`${doc.stored_filename || doc.doc_code}: ${msg}`);
        await supabase
          .from('solar_site_documents')
          .update({ archive_error: msg, updated_at: nowIso })
          .eq('id', doc.id);
      }
    }

    await supabase
      .from('solar_document_links')
      .update({
        archive_status: flatFailed ? 'error' : 'archived',
        archived_to_gdrive_at: flatFailed ? null : nowIso,
        gdrive_folder_path: gdriveFolderUri,
        updated_at: nowIso,
      })
      .eq('id', link.id);
  }

  return {
    success: failedCount === 0,
    mode: 'direct',
    archiveStatus: failedCount === 0 ? 'archived' : 'error',
    movedCount,
    queuedCount: 0,
    failedCount,
    errors,
    message: failedCount === 0
      ? `Moved ${movedCount} document(s) from Supabase to Google Drive and removed Supabase copies.`
      : `Moved ${movedCount} document(s), ${failedCount} failed. Failed files were safely kept in Supabase.`,
  };
}
