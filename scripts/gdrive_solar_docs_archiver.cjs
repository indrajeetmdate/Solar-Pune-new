/**
 * VPS Archival Daemon: Moves Finished Solar Lead Documents from Supabase -> Google Drive
 * Mirrors the exact /mnt/gdrive convention used by DC_Inventory_190526.
 *
 * Guarantees safe ordering per file:
 *   1. Download from private Supabase bucket (solar-site-documents)
 *   2. Write to /mnt/gdrive/Solar_Site_Documents/<Ref>_<Customer>/<Flat>/<Filename>
 *   3. Verify byte size on disk matches downloaded buffer
 *   4. Update solar_site_documents row (storage_backend='gdrive', storage_path=null, gdrive_path)
 *   5. Delete original object from Supabase Storage
 *
 * Usage:
 *   SUPABASE_URL=https://supabase.cnergy.co.in \
 *   SUPABASE_SERVICE_ROLE_KEY=... \
 *   node scripts/gdrive_solar_docs_archiver.cjs --once
 *
 * Or run continuously via systemd / pm2:
 *   node scripts/gdrive_solar_docs_archiver.cjs --interval=60000
 */

const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const STORAGE_BUCKET = 'solar-site-documents';
const GDRIVE_ROOT = process.env.GDRIVE_SOLAR_DOCS_DIR || '/mnt/gdrive/Solar_Site_Documents';
const SUPABASE_URL = process.env.SUPABASE_INTERNAL_URL || process.env.SUPABASE_URL || 'https://supabase.cnergy.co.in';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

const args = process.argv.slice(2);
const runOnce = args.includes('--once');
const intervalArg = args.find((a) => a.startsWith('--interval='));
const INTERVAL_MS = intervalArg ? Math.max(10000, Number(intervalArg.split('=')[1]) || 60000) : 60000;

if (!SUPABASE_SERVICE_ROLE_KEY) {
  console.error('[Solar Docs Archiver] Missing SUPABASE_SERVICE_ROLE_KEY env var.');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function sanitizeSlug(input, fallback) {
  const cleaned = String(input || '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned ? cleaned.slice(0, 48) : (fallback || 'ITEM');
}

function buildFolderName(link) {
  const ref = sanitizeSlug(link.proposal_serial_no || link.lead_id, 'LEAD');
  const name = sanitizeSlug(link.customer_name || 'Customer', 'Customer');
  return `${ref}_${name}`;
}

async function processPendingArchives() {
  const parentDir = path.dirname(GDRIVE_ROOT);
  if (!fs.existsSync(parentDir)) {
    console.warn(`[Solar Docs Archiver] Google Drive mount ${parentDir} not found. Skipping pass.`);
    return;
  }

  const { data: pendingLinks, error: linkErr } = await supabase
    .from('solar_document_links')
    .select('*')
    .eq('archive_status', 'pending_gdrive')
    .limit(50);

  if (linkErr) {
    console.error('[Solar Docs Archiver] Query error:', linkErr.message);
    return;
  }

  if (!pendingLinks || pendingLinks.length === 0) {
    return;
  }

  console.log(`[Solar Docs Archiver] Found ${pendingLinks.length} finished site link(s) queued for Google Drive move.`);

  for (const link of pendingLinks) {
    const nowIso = new Date().toISOString();
    const folderName = buildFolderName(link);
    const flatSlug = sanitizeSlug(link.flat_key || 'MAIN', 'MAIN');
    const targetDir = path.join(GDRIVE_ROOT, folderName, flatSlug);
    const gdriveFolderUri = `gdrive://Solar_Site_Documents/${folderName}/${flatSlug}`;

    const { data: docs, error: docErr } = await supabase
      .from('solar_site_documents')
      .select('*')
      .eq('lead_id', link.lead_id)
      .eq('flat_key', link.flat_key);

    if (docErr) {
      console.error(`[Solar Docs Archiver] Error reading docs for ${link.id}:`, docErr.message);
      continue;
    }

    const toMove = (docs || []).filter((d) => d && d.storage_path && d.storage_backend !== 'gdrive');
    let hadError = false;
    let moved = 0;

    for (const doc of toMove) {
      try {
        const { data: blob, error: dlErr } = await supabase.storage
          .from(STORAGE_BUCKET)
          .download(doc.storage_path);
        if (dlErr || !blob) throw new Error(dlErr ? dlErr.message : 'Empty download');

        const buf = Buffer.from(await blob.arrayBuffer());
        if (buf.length === 0) throw new Error('Zero-byte file received');

        fs.mkdirSync(targetDir, { recursive: true });
        const safeName = String(doc.stored_filename || `${doc.doc_code}.pdf`).replace(/[\/\\?%*:|"<>]/g, '_');
        const targetPath = path.join(targetDir, safeName);
        fs.writeFileSync(targetPath, buf);

        const stat = fs.statSync(targetPath);
        if (!stat || stat.size !== buf.length) {
          throw new Error(`Size mismatch after Drive write (${stat ? stat.size : 0} vs ${buf.length})`);
        }

        const gdriveUri = `${gdriveFolderUri}/${safeName}`;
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

        const { error: remErr } = await supabase.storage
          .from(STORAGE_BUCKET)
          .remove([doc.storage_path]);
        if (remErr) {
          console.warn(`[Solar Docs Archiver] Moved ${gdriveUri} but failed Supabase cleanup for ${doc.storage_path}:`, remErr.message);
        }

        moved += 1;
        console.log(`[Solar Docs Archiver] Moved -> ${gdriveUri} (${buf.length} bytes)`);
      } catch (err) {
        hadError = true;
        console.error(`[Solar Docs Archiver] Failed ${doc.stored_filename || doc.doc_code}:`, err.message);
        await supabase
          .from('solar_site_documents')
          .update({ archive_error: err.message, updated_at: nowIso })
          .eq('id', doc.id);
      }
    }

    await supabase
      .from('solar_document_links')
      .update({
        archive_status: hadError ? 'error' : 'archived',
        archived_to_gdrive_at: hadError ? null : nowIso,
        gdrive_folder_path: gdriveFolderUri,
        is_locked: true,
        updated_at: nowIso,
      })
      .eq('id', link.id);

    console.log(`[Solar Docs Archiver] Finished link ${link.flat_key} (${link.customer_name}): moved=${moved}, status=${hadError ? 'error' : 'archived'}`);
  }
}

async function main() {
  if (runOnce) {
    await processPendingArchives();
    return;
  }
  console.log(`[Solar Docs Archiver] Running every ${INTERVAL_MS / 1000}s -> ${GDRIVE_ROOT}`);
  await processPendingArchives();
  setInterval(() => {
    processPendingArchives().catch((e) => console.error('[Solar Docs Archiver] Pass error:', e.message));
  }, INTERVAL_MS);
}

main().catch((err) => {
  console.error('[Solar Docs Archiver] Fatal error:', err);
  process.exit(1);
});
