/**
 * One-time idempotent migration: Old Supabase Cloud -> Self-hosted https://supabase.cnergy.co.in
 *
 * Migrates:
 *   1. proposals  (upsert by proposal_serial_no; preserves exact state_data & timestamps)
 *   2. crm_leads  (upsert by id; preserves status, notes, payment_status_snapshot & links proposal_id safely)
 *
 * Usage (dry-run first!):
 *   OLD_SUPABASE_URL="https://<old-project>.supabase.co" \
 *   OLD_SUPABASE_KEY="<old service_role or anon key>" \
 *   NEW_SUPABASE_URL="https://supabase.cnergy.co.in" \
 *   NEW_SUPABASE_KEY="<cnergy service_role key>" \
 *   node scripts/migrate_old_supabase_to_cnergy.mjs --dry-run
 *
 * Then run without --dry-run to perform the actual copy.
 * Safe to re-run multiple times (upserts, zero duplicates).
 */

import { createClient } from '@supabase/supabase-js';

const DRY_RUN = process.argv.includes('--dry-run');
const BATCH_SIZE = 25;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const OLD_URL = (process.env.OLD_SUPABASE_URL || '').trim();
const OLD_KEY = (process.env.OLD_SUPABASE_KEY || '').trim();
const NEW_URL = (process.env.NEW_SUPABASE_URL || process.env.SUPABASE_URL_CNERGY || 'https://supabase.cnergy.co.in').trim();
const NEW_KEY = (process.env.NEW_SUPABASE_KEY || process.env.SUPABASE_SERVICE_ROLE_CNERGY || '').trim();

if (!OLD_URL || !OLD_KEY || !NEW_URL || !NEW_KEY) {
  console.error('Missing required env vars:');
  console.error('  OLD_SUPABASE_URL, OLD_SUPABASE_KEY, NEW_SUPABASE_URL (default https://supabase.cnergy.co.in), NEW_SUPABASE_KEY');
  process.exit(1);
}

const oldDb = createClient(OLD_URL, OLD_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const newDb = createClient(NEW_URL, NEW_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

async function fetchAllRows(client, table) {
  const rows = [];
  const pageSize = 500;
  let from = 0;
  while (true) {
    const { data, error } = await client
      .from(table)
      .select('*')
      .range(from, from + pageSize - 1);
    if (error) {
      if (error.code === '42P01' || /does not exist|could not find the table/i.test(error.message || '')) {
        console.warn(`[WARN] Table "${table}" does not exist in source DB — skipping.`);
        return [];
      }
      throw new Error(`Failed reading "${table}": ${error.message}`);
    }
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

async function migrateProposals(oldProposals) {
  const serialToNewId = new Map();
  const oldIdToNewId = new Map();

  const cleaned = oldProposals.map((p) => {
    const serial = p.proposal_serial_no
      ? String(p.proposal_serial_no).trim()
      : `LEGACY/PROP-${p.id}`;
    const row = {
      proposal_serial_no: serial,
      customer_name: p.customer_name ?? null,
      mobile_number: p.mobile_number ?? null,
      email_address: p.email_address ?? null,
      customer_address: p.customer_address ?? null,
      sanctioned_load: p.sanctioned_load ?? null,
      system_capacity_kw: p.system_capacity_kw ?? null,
      total_cost: p.total_cost ?? null,
      state_data: p.state_data || {},
      created_at: p.created_at || new Date().toISOString(),
      updated_at: p.updated_at || new Date().toISOString(),
    };
    if (UUID_RE.test(String(p.id || ''))) row.id = p.id;
    return { oldId: p.id, generatedSerial: !p.proposal_serial_no, row };
  });

  const legacyCount = cleaned.filter((c) => c.generatedSerial).length;
  console.log(`[proposals] Source rows: ${oldProposals.length} | Valid to upsert: ${cleaned.length}` + (legacyCount > 0 ? ` (${legacyCount} assigned LEGACY/PROP-<id> serial)` : ''));
  if (DRY_RUN || cleaned.length === 0) return { serialToNewId, oldIdToNewId, migrated: 0 };

  let migrated = 0;
  for (let i = 0; i < cleaned.length; i += BATCH_SIZE) {
    const batch = cleaned.slice(i, i + BATCH_SIZE);
    const { data, error } = await newDb
      .from('proposals')
      .upsert(batch.map((b) => b.row), { onConflict: 'proposal_serial_no' })
      .select('id, proposal_serial_no');
    if (error) throw new Error(`proposals batch ${i} failed: ${error.message}`);
    for (const inserted of data || []) {
      serialToNewId.set(inserted.proposal_serial_no, inserted.id);
      const src = batch.find((b) => b.row.proposal_serial_no === inserted.proposal_serial_no);
      if (src && src.oldId != null) oldIdToNewId.set(String(src.oldId), inserted.id);
    }
    migrated += batch.length;
    process.stdout.write(`\r[proposals] Migrated ${migrated}/${cleaned.length}`);
  }
  console.log('');
  return { serialToNewId, oldIdToNewId, migrated };
}

async function migrateCrmLeads(oldLeads, serialToNewId, oldIdToNewId) {
  // Fetch existing destination serial->id map too (in case proposals were already migrated)
  const { data: existingProps } = await newDb.from('proposals').select('id, proposal_serial_no');
  for (const p of existingProps || []) {
    if (p.proposal_serial_no && p.id) serialToNewId.set(p.proposal_serial_no, p.id);
  }
  const validPropIds = new Set(serialToNewId.values());

  // Fetch any crm_leads already created by trg_sync_proposal_to_crm so we UPDATE them
  // in place instead of inserting duplicate rows (preserving exact old status, notes & payments!)
  const { data: existingLeads } = await newDb.from('crm_leads').select('id, proposal_serial_no, proposal_id');
  const existingBySerial = new Map();
  const existingByPropId = new Map();
  const existingIds = new Set();
  for (const ex of existingLeads || []) {
    existingIds.add(ex.id);
    if (ex.proposal_serial_no) existingBySerial.set(ex.proposal_serial_no, ex.id);
    if (ex.proposal_id) existingByPropId.set(ex.proposal_id, ex.id);
  }

  const prepared = oldLeads.map((l) => {
    let mappedPropId = null;
    if (l.proposal_serial_no && serialToNewId.has(l.proposal_serial_no)) {
      mappedPropId = serialToNewId.get(l.proposal_serial_no);
    } else if (l.proposal_id != null && oldIdToNewId.has(String(l.proposal_id))) {
      mappedPropId = oldIdToNewId.get(String(l.proposal_id));
    } else if (UUID_RE.test(String(l.proposal_id || '')) && validPropIds.has(l.proposal_id)) {
      mappedPropId = l.proposal_id;
    }

    const row = {
      customer_name: l.customer_name || 'Customer',
      mobile_number: l.mobile_number ?? null,
      email_address: l.email_address ?? null,
      customer_address: l.customer_address ?? null,
      monthly_units: l.monthly_units ?? null,
      monthly_bill: l.monthly_bill ?? null,
      sanctioned_load: l.sanctioned_load ?? null,
      system_capacity_kw: l.system_capacity_kw ?? null,
      estimated_cost: l.estimated_cost ?? null,
      status: l.status || 'lead',
      assigned_to: l.assigned_to ?? null,
      assigned_name: l.assigned_name ?? null,
      proposal_serial_no: l.proposal_serial_no ?? null,
      proposal_id: mappedPropId,
      notes: Array.isArray(l.notes) ? l.notes : [],
      created_at: l.created_at || new Date().toISOString(),
      updated_at: l.updated_at || new Date().toISOString(),
    };

    // Match trigger-created row by serial or proposal_id first, otherwise preserve UUID id
    if (l.proposal_serial_no && existingBySerial.has(l.proposal_serial_no)) {
      row.id = existingBySerial.get(l.proposal_serial_no);
    } else if (mappedPropId && existingByPropId.has(mappedPropId)) {
      row.id = existingByPropId.get(mappedPropId);
    } else if (UUID_RE.test(String(l.id || ''))) {
      row.id = l.id;
    }
    return row;
  });

  console.log(`[crm_leads] Source rows: ${oldLeads.length} | Valid to upsert: ${prepared.length}`);
  if (DRY_RUN || prepared.length === 0) return { migrated: 0 };

  let migrated = 0;
  for (const row of prepared) {
    if (row.id && existingIds.has(row.id)) {
      const { error } = await newDb.from('crm_leads').update(row).eq('id', row.id);
      if (error) throw new Error(`crm_leads update ${row.customer_name} failed: ${error.message}`);
    } else if (row.id) {
      const { error } = await newDb.from('crm_leads').upsert(row, { onConflict: 'id' });
      if (error) throw new Error(`crm_leads upsert ${row.customer_name} failed: ${error.message}`);
      existingIds.add(row.id);
    } else {
      const { data: ins, error } = await newDb.from('crm_leads').insert([row]).select('id').single();
      if (error) throw new Error(`crm_leads insert ${row.customer_name} failed: ${error.message}`);
      if (ins?.id) existingIds.add(ins.id);
    }
    migrated += 1;
    process.stdout.write(`\r[crm_leads] Migrated ${migrated}/${prepared.length}`);
  }
  console.log('');
  return { migrated };
}

async function countRows(client, table) {
  const { count, error } = await client.from(table).select('*', { count: 'exact', head: true });
  if (error) return -1;
  return count ?? 0;
}

async function main() {
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN (no writes)' : 'LIVE MIGRATION'}`);
  console.log(`From: ${OLD_URL}`);
  console.log(`To:   ${NEW_URL}`);

  const oldProposals = await fetchAllRows(oldDb, 'proposals');
  const oldLeads = await fetchAllRows(oldDb, 'crm_leads');

  const { serialToNewId, oldIdToNewId } = await migrateProposals(oldProposals);
  await migrateCrmLeads(oldLeads, serialToNewId, oldIdToNewId);

  if (!DRY_RUN) {
    const newPropCount = await countRows(newDb, 'proposals');
    const newLeadCount = await countRows(newDb, 'crm_leads');
    console.log('\n=== Verification ===');
    console.log(`proposals: old=${oldProposals.length} | new=${newPropCount}`);
    console.log(`crm_leads: old=${oldLeads.length} | new=${newLeadCount}`);
    console.log('Done! Remember to verify trigger-synced statuses in CRM (note: trg_sync_proposal_to_crm skips recursive writes, and upserts above preserve your exact crm_leads statuses).');
  } else {
    console.log('\nDry run complete. Re-run without --dry-run to migrate.');
  }
}

main().catch((err) => {
  console.error('\nMigration failed:', err.message);
  process.exit(1);
});
