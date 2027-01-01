// ==============================================================================
// Shared Custom Document Preset Persistence Helper
// Uses `solar_custom_doc_presets` when present, and falls back transparently
// to the already-existing `solar_document_templates` table using the reserved
// prefix `__custom_preset__:` so zero manual SQL migration is required!
// ==============================================================================

import {
  PRESET_TEMPLATE_PREFIX,
  normalizeDocType,
  normalizePresetCategory,
  sanitizeSlug,
} from '../src/documentCatalog.js';
import { isMissingTableError } from './_docsSecurity.js';

function parsePresetFromTemplateRow(row) {
  if (!row || !String(row.doc_code || '').startsWith(PRESET_TEMPLATE_PREFIX)) return null;
  const code = String(row.doc_code).slice(PRESET_TEMPLATE_PREFIX.length);
  let meta = {};
  try {
    meta = JSON.parse(String(row.storage_path || '{}'));
  } catch (_) {
    meta = {};
  }
  return {
    code,
    label: String(row.doc_label || code).trim(),
    type: normalizeDocType(meta.type || 'Vendor'),
    category: normalizePresetCategory(meta.category || 'both'),
    description: String(meta.description || row.original_filename || '').trim(),
    referenceUrl: meta.referenceUrl ? String(meta.referenceUrl).trim() : null,
    createdBy: meta.createdBy || row.uploaded_by_name || '',
    createdAt: row.uploaded_at || row.updated_at || null,
    isCustom: true,
  };
}

export function makeCustomPresetCode(label = '') {
  const slug = sanitizeSlug(label, 'DOC').toLowerCase().slice(0, 42);
  const rand = Math.random().toString(36).slice(2, 6);
  return `custom_${slug}_${rand}`;
}

export async function fetchTemplatesAndPresets(supabase) {
  const { data, error } = await supabase
    .from('solar_document_templates')
    .select('doc_code, doc_label, storage_path, stored_filename, original_filename, mime_type, size_bytes, uploaded_by_name, uploaded_at, updated_at');
  if (error) {
    if (isMissingTableError(error)) {
      return { templates: [], customPresets: [], migrationRequired: true };
    }
    throw error;
  }
  const templates = [];
  const customPresets = [];
  for (const row of data || []) {
    if (String(row?.doc_code || '').startsWith(PRESET_TEMPLATE_PREFIX)) {
      const parsed = parsePresetFromTemplateRow(row);
      if (parsed) customPresets.push(parsed);
    } else {
      templates.push(row);
    }
  }
  customPresets.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  return { templates, customPresets, migrationRequired: false };
}

export async function fetchCustomPresetsOnly(supabase) {
  try {
    const res = await fetchTemplatesAndPresets(supabase);
    return res.customPresets || [];
  } catch (_) {
    return [];
  }
}

export async function saveCustomPreset(supabase, {
  label,
  type = 'Vendor',
  category = 'both',
  description = '',
  referenceUrl = '',
  createdBy = '',
} = {}) {
  const cleanLabel = String(label || '').trim().slice(0, 120);
  if (!cleanLabel) throw new Error('Document name is required.');
  const cleanType = normalizeDocType(type);
  const cleanCategory = normalizePresetCategory(category);
  const cleanDesc = String(description || '').trim().slice(0, 240);
  const cleanRef = String(referenceUrl || '').trim();
  if (cleanRef && !/^https?:\/\//i.test(cleanRef)) {
    throw new Error('Reference URL must start with http:// or https://');
  }
  const code = makeCustomPresetCode(cleanLabel);
  const nowIso = new Date().toISOString();
  const metaJson = JSON.stringify({
    type: cleanType,
    category: cleanCategory,
    description: cleanDesc,
    referenceUrl: cleanRef || null,
    createdBy: String(createdBy || 'Vendor').slice(0, 120),
  });

  const row = {
    doc_code: `${PRESET_TEMPLATE_PREFIX}${code}`,
    doc_label: cleanLabel,
    storage_path: metaJson,
    stored_filename: 'preset_meta.json',
    original_filename: cleanDesc || null,
    mime_type: 'application/json',
    size_bytes: 0,
    uploaded_by_name: String(createdBy || 'Vendor').slice(0, 120),
    uploaded_at: nowIso,
    updated_at: nowIso,
  };

  const { error } = await supabase
    .from('solar_document_templates')
    .upsert(row, { onConflict: 'doc_code' });
  if (error) throw error;

  return {
    code,
    label: cleanLabel,
    type: cleanType,
    category: cleanCategory,
    description: cleanDesc,
    referenceUrl: cleanRef || null,
    createdBy: String(createdBy || 'Vendor'),
    createdAt: nowIso,
    isCustom: true,
  };
}

export async function deleteCustomPreset(supabase, code) {
  const clean = String(code || '').trim();
  if (!clean || !clean.startsWith('custom_')) {
    throw new Error('Only custom preset documents can be deleted.');
  }
  const { error } = await supabase
    .from('solar_document_templates')
    .delete()
    .eq('doc_code', `${PRESET_TEMPLATE_PREFIX}${clean}`);
  if (error) throw error;
  return { deleted: clean };
}
