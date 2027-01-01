-- ==============================================================================
-- Solar Site Document Tracking System — Supabase SQL Migration
-- Run this once in Supabase SQL Editor (https://supabase.cnergy.co.in)
-- ==============================================================================

-- 1. Unique per-lead / per-flat consumer upload links (with mobile last-4 gate)
CREATE TABLE IF NOT EXISTS solar_document_links (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  lead_id TEXT NOT NULL,
  proposal_serial_no VARCHAR(100),
  flat_key VARCHAR(64) NOT NULL DEFAULT 'MAIN',
  flat_label VARCHAR(128) NOT NULL DEFAULT 'Primary Site',
  customer_name VARCHAR(255) NOT NULL DEFAULT 'Customer',
  phone_last4 VARCHAR(4) NOT NULL DEFAULT '',
  token VARCHAR(128) UNIQUE NOT NULL,
  include_loan_docs BOOLEAN NOT NULL DEFAULT FALSE,
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  locked_at TIMESTAMPTZ,
  locked_by VARCHAR(255),
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_solar_doc_links_lead_flat UNIQUE (lead_id, flat_key)
);

CREATE INDEX IF NOT EXISTS idx_solar_doc_links_lead_id ON solar_document_links(lead_id);
CREATE INDEX IF NOT EXISTS idx_solar_doc_links_token ON solar_document_links(token);
CREATE INDEX IF NOT EXISTS idx_solar_doc_links_serial ON solar_document_links(proposal_serial_no);

-- 2. Per-lead / per-flat / per-document checklist records (overwrite latest, no version history)
CREATE TABLE IF NOT EXISTS solar_site_documents (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  link_id UUID REFERENCES solar_document_links(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL,
  flat_key VARCHAR(64) NOT NULL DEFAULT 'MAIN',
  doc_code VARCHAR(80) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'Pending', -- 'Pending' | 'Uploaded' | 'Approved' | 'Rejected'
  rejection_reason TEXT,
  storage_path TEXT,
  stored_filename VARCHAR(255),
  original_filename VARCHAR(255),
  mime_type VARCHAR(100),
  size_bytes INTEGER,
  uploaded_by VARCHAR(24), -- 'vendor' | 'consumer'
  uploaded_by_name VARCHAR(255),
  uploaded_at TIMESTAMPTZ,
  reviewed_by VARCHAR(255),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_solar_site_docs_lead_flat_code UNIQUE (lead_id, flat_key, doc_code),
  CONSTRAINT chk_solar_site_docs_status CHECK (status IN ('Pending', 'Uploaded', 'Approved', 'Rejected')),
  CONSTRAINT chk_solar_site_docs_size CHECK (size_bytes IS NULL OR (size_bytes >= 0 AND size_bytes <= 1048576))
);

CREATE INDEX IF NOT EXISTS idx_solar_site_docs_lead_flat ON solar_site_documents(lead_id, flat_key);
CREATE INDEX IF NOT EXISTS idx_solar_site_docs_link_id ON solar_site_documents(link_id);
CREATE INDEX IF NOT EXISTS idx_solar_site_docs_status ON solar_site_documents(status);

-- 3. Reusable blank document format templates ("Format available" docs)
CREATE TABLE IF NOT EXISTS solar_document_templates (
  doc_code VARCHAR(80) PRIMARY KEY,
  doc_label VARCHAR(255) NOT NULL,
  storage_path TEXT NOT NULL,
  stored_filename VARCHAR(255) NOT NULL,
  original_filename VARCHAR(255),
  mime_type VARCHAR(100) NOT NULL,
  size_bytes INTEGER NOT NULL,
  uploaded_by_name VARCHAR(255),
  uploaded_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_solar_doc_templates_size CHECK (size_bytes >= 0 AND size_bytes <= 1048576)
);

-- 4. Auto-update updated_at triggers (reuses update_modified_column if already present)
CREATE OR REPLACE FUNCTION update_modified_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_solar_doc_links_modtime ON solar_document_links;
CREATE TRIGGER update_solar_doc_links_modtime
BEFORE UPDATE ON solar_document_links
FOR EACH ROW EXECUTE PROCEDURE update_modified_column();

DROP TRIGGER IF EXISTS update_solar_site_docs_modtime ON solar_site_documents;
CREATE TRIGGER update_solar_site_docs_modtime
BEFORE UPDATE ON solar_site_documents
FOR EACH ROW EXECUTE PROCEDURE update_modified_column();

DROP TRIGGER IF EXISTS update_solar_doc_templates_modtime ON solar_document_templates;
CREATE TRIGGER update_solar_doc_templates_modtime
BEFORE UPDATE ON solar_document_templates
FOR EACH ROW EXECUTE PROCEDURE update_modified_column();

-- 5. Enable Row Level Security (strictly server-side service_role access only!)
-- Consumers and vendors interact exclusively through /api/public-docs and /api/documents
-- so private storage paths, tokens, and phone digits are never exposed directly to anon clients.
ALTER TABLE solar_document_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_site_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE solar_document_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role full access solar_document_links" ON solar_document_links;
CREATE POLICY "Service role full access solar_document_links"
  ON solar_document_links FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role full access solar_site_documents" ON solar_site_documents;
CREATE POLICY "Service role full access solar_site_documents"
  ON solar_site_documents FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role full access solar_document_templates" ON solar_document_templates;
CREATE POLICY "Service role full access solar_document_templates"
  ON solar_document_templates FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

-- 6. Private Supabase Storage bucket: solar-site-documents (1 MB limit per file)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'solar-site-documents',
  'solar-site-documents',
  false,
  1048576,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 1048576,
  allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

-- 7. Google Drive Archival Columns (run safely on new or existing DBs)
-- When a CRM lead is marked 'finished' (all payments & docs done), files move
-- safely from Supabase Storage to /mnt/gdrive/Solar_Site_Documents/<Folder>/
-- using Copy -> Verify Size -> Update DB -> Delete from Supabase.
ALTER TABLE solar_document_links ADD COLUMN IF NOT EXISTS archive_status VARCHAR(24) NOT NULL DEFAULT 'active';
ALTER TABLE solar_document_links ADD COLUMN IF NOT EXISTS archived_to_gdrive_at TIMESTAMPTZ;
ALTER TABLE solar_document_links ADD COLUMN IF NOT EXISTS gdrive_folder_path TEXT;

ALTER TABLE solar_site_documents ADD COLUMN IF NOT EXISTS storage_backend VARCHAR(24) NOT NULL DEFAULT 'supabase';
ALTER TABLE solar_site_documents ADD COLUMN IF NOT EXISTS gdrive_path TEXT;
ALTER TABLE solar_site_documents ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
ALTER TABLE solar_site_documents ADD COLUMN IF NOT EXISTS archive_error TEXT;

CREATE INDEX IF NOT EXISTS idx_solar_doc_links_archive_status ON solar_document_links(archive_status);
CREATE INDEX IF NOT EXISTS idx_solar_site_docs_storage_backend ON solar_site_documents(storage_backend);

-- 8. Human-friendly passcode gate (e.g. ROHAN-1186 or A101-1186) replacing 4-digit mobile PIN
ALTER TABLE solar_document_links ADD COLUMN IF NOT EXISTS access_code VARCHAR(64);

-- 9. Increase per-file document size limit from 300 KB to 1 MB (1048576 bytes)
ALTER TABLE solar_site_documents DROP CONSTRAINT IF EXISTS chk_solar_site_docs_size;
ALTER TABLE solar_site_documents ADD CONSTRAINT chk_solar_site_docs_size CHECK (size_bytes IS NULL OR (size_bytes >= 0 AND size_bytes <= 1048576));
ALTER TABLE solar_document_templates DROP CONSTRAINT IF EXISTS chk_solar_doc_templates_size;
ALTER TABLE solar_document_templates ADD CONSTRAINT chk_solar_doc_templates_size CHECK (size_bytes >= 0 AND size_bytes <= 1048576);
UPDATE storage.buckets SET file_size_limit = 1048576 WHERE id = 'solar-site-documents';
