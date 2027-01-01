// ==============================================================================
// Solar Site Document Catalog, Validation & Zero-Dependency ZIP Builder
// Shared across API handlers, Solar CRM Vendor Tracker & Consumer Upload Portal
// ==============================================================================

export const STORAGE_BUCKET = 'solar-site-documents';
export const MAX_DOCUMENT_BYTES = 300 * 1024; // 300 KB strict limit per file
export const MAX_DOCUMENT_LABEL = '300 KB';

export const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
];

export const ALLOWED_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png', 'webp'];

export const MIME_TO_EXT = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const EXT_TO_MIME = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export const DOC_STATUSES = ['Pending', 'Uploaded', 'Approved', 'Rejected'];
export const DOC_TYPES = ['Consumer', 'Vendor', 'Discom'];
export const DOC_MODES = ['residential', 'commercial'];
export const PRESET_TEMPLATE_PREFIX = '__custom_preset__:';

export function normalizeDocMode(val) {
  if (val === false) return 'commercial';
  if (val === true) return 'residential';
  const s = String(val || '').trim().toLowerCase();
  if (s === 'commercial' || s === 'industrial' || s === 'commercial/industrial' || s === 'non_subsidy' || s === 'non-subsidy' || s === 'ci') {
    return 'commercial';
  }
  return 'residential';
}

export function normalizeDocType(val) {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'consumer' || s === 'customer') return 'Consumer';
  if (s === 'discom' || s === 'msedcl') return 'Discom';
  return 'Vendor';
}

export function normalizePresetCategory(val) {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'both' || s === 'all') return 'both';
  if (s === 'commercial' || s === 'industrial' || s === 'commercial/industrial' || s === 'non_subsidy' || s === 'non-subsidy' || s === 'ci') {
    return 'commercial';
  }
  return 'residential';
}

export const DOC_GROUPS = [
  {
    id: 'core_site',
    title: 'Solar Site Processing Documents',
    subtitle: 'All 14 mandatory site documents with sample reference links',
  },
  {
    id: 'subsidy_disbursal',
    title: 'For Subsidy Disbursal (Consumer Required)',
    subtitle: 'Required to disburse PM Surya Ghar subsidy directly to consumer bank account',
  },
  {
    id: 'loan_application',
    title: 'For Application With Loan',
    subtitle: 'Additional documents required when applying with bank loan financing',
  },
  {
    id: 'commercial_site',
    title: 'Commercial / Industrial Solar Processing Documents',
    subtitle: 'Mandatory MSEDCL net-metering, KYC, engineering & commissioning documents',
  },
  {
    id: 'custom_additional',
    title: 'Additional Preset Documents',
    subtitle: 'Manually added preset documents for this category',
  },
];

// Core 14 Solar Site Documents (exact Sr.No., names, types, descriptions & Google Drive reference links)
export const CORE_SITE_DOCUMENTS = [
  {
    srNo: 1,
    code: 'etoken',
    label: 'EToken',
    type: 'Consumer',
    group: 'core_site',
    description: 'System Generated',
    referenceUrl: 'https://drive.google.com/open?id=1ePJxYNq8IYtBF04bLp711QAPsjszfEA1&usp=drive_copy',
    consumerCanUpload: true,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['site'],
  },
  {
    srNo: 2,
    code: 'application_acknowledgement',
    label: 'Application Acknowledgement',
    type: 'Consumer',
    group: 'core_site',
    description: 'System Generated',
    referenceUrl: 'https://drive.google.com/open?id=1EggPcC5VKvBUEvDSUq-TQUog0weIQirM&usp=drive_copy',
    consumerCanUpload: true,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['site'],
  },
  {
    srNo: 3,
    code: 'net_metering_agreement',
    label: 'Net Metering Agreement',
    type: 'Consumer',
    group: 'core_site',
    description: 'System Generated',
    referenceUrl: 'https://drive.google.com/open?id=1NpcnEQO_UfYCkPrh28CmSGm82NkQiRAL&usp=drive_copy',
    consumerCanUpload: true,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['site'],
  },
  {
    srNo: 4,
    code: 'electricity_bill',
    label: 'Electricity bill',
    type: 'Consumer',
    group: 'core_site',
    description: 'To be uploaded by consumer',
    referenceUrl: 'https://drive.google.com/open?id=1lZkv_EDxg91H1zQVYgASoHZB1LZr0et1&usp=drive_copy',
    consumerCanUpload: true,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['site'],
  },
  {
    srNo: 5,
    code: 'photo_solar_pv_plant',
    label: 'Photo of Solar PV Plant',
    type: 'Vendor',
    group: 'core_site',
    description: 'Geo tagged photo',
    referenceUrl: 'https://drive.google.com/open?id=1zjHcK2DYeVWZX3CV3WZNagfVuszdkKFj&usp=drive_copy',
    consumerCanUpload: false,
    consumerCanDownload: false,
    hasTemplate: false,
    requiredFor: ['site'],
  },
  {
    srNo: 6,
    code: 'meter_installation_certificate',
    label: 'Meter Installation Certificate',
    type: 'Vendor',
    group: 'core_site',
    description: 'Generation Meter Test Report provided with the meter',
    referenceUrl: 'https://drive.google.com/open?id=1VCnfS-NWsC4_5gBRU45G16rrEj7GHTGQ&usp=drive_copy',
    consumerCanUpload: false,
    consumerCanDownload: false,
    hasTemplate: false,
    requiredFor: ['site'],
  },
  {
    srNo: 7,
    code: 'dcr_declaration',
    label: 'DCR Declaration',
    type: 'Vendor',
    group: 'core_site',
    description: 'Format available',
    referenceUrl: 'https://drive.google.com/open?id=1gQOp1ut4WB0bncd0hBG_XURVxFAKp0DB&usp=drive_copy',
    consumerCanUpload: false,
    consumerCanDownload: false,
    hasTemplate: true,
    requiredFor: ['site'],
  },
  {
    srNo: 8,
    code: 'solar_invertor_warranty',
    label: 'Solar Invertor Warranty',
    type: 'Vendor',
    group: 'core_site',
    description: 'Datasheet with Warranty',
    referenceUrl: 'https://drive.google.com/open?id=1tvMjhANdiS3wm79vxQyiknFpBzw62Pwl&usp=drive_copy',
    consumerCanUpload: false,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['site'],
  },
  {
    srNo: 9,
    code: 'solar_module_warranty',
    label: 'Solar Module Warranty',
    type: 'Vendor',
    group: 'core_site',
    description: 'Datasheet with Warranty',
    referenceUrl: 'https://drive.google.com/open?id=1Ea4NxcZq_YGKDy2qliHmzFijDNb_1jFc&usp=drive_copy',
    consumerCanUpload: false,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['site'],
  },
  {
    srNo: 10,
    code: 'vendor_customer_agreement',
    label: 'Vendor And Customer Agreement',
    type: 'Vendor',
    group: 'core_site',
    description: 'Format available',
    referenceUrl: 'https://drive.google.com/open?id=1jicQ9NEy45BgHSlIzut4GB26Ixnb51dS&usp=drive_copy',
    consumerCanUpload: false,
    consumerCanDownload: true,
    hasTemplate: true,
    requiredFor: ['site'],
  },
  {
    srNo: 11,
    code: 'site_feasibility_report',
    label: 'Site Feasibility Report',
    type: 'Vendor',
    group: 'core_site',
    description: 'System Generated',
    referenceUrl: 'https://drive.google.com/open?id=11rRVv4ualMEG0JIwDhdr_AxFAS4n2_-e&usp=drive_copy',
    consumerCanUpload: false,
    consumerCanDownload: false,
    hasTemplate: false,
    requiredFor: ['site'],
  },
  {
    srNo: 12,
    code: 'feasibility_site_photo',
    label: 'Feasibility Site Photo',
    type: 'Vendor',
    group: 'core_site',
    description: 'Pre-Installation Photo',
    referenceUrl: 'https://drive.google.com/open?id=1YPgw2UPIHzsQCDeVecbfggoit6Pa8dVP&usp=drive_copy',
    consumerCanUpload: false,
    consumerCanDownload: false,
    hasTemplate: false,
    requiredFor: ['site'],
  },
  {
    srNo: 13,
    code: 'quotation_document',
    label: 'Quotation Document',
    type: 'Vendor',
    group: 'core_site',
    description: 'Format available',
    referenceUrl: 'https://drive.google.com/open?id=1Oq5e7Tf1vy-TtZy_aK1EaJJ69My4e6tN&usp=drive_copy',
    consumerCanUpload: false,
    consumerCanDownload: true,
    hasTemplate: true,
    requiredFor: ['site'],
  },
  {
    srNo: 14,
    code: 'feasibility_document',
    label: 'Feasibility Document',
    type: 'Discom',
    group: 'core_site',
    description: 'System Generated',
    referenceUrl: 'https://drive.google.com/open?id=1Mv7LS7tOHaMjib9UTMeh3b_1CJUtL8qh&usp=drive_copy',
    consumerCanUpload: false,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['site'],
  },
  {
    srNo: 15,
    code: 'work_completion_report',
    label: 'Work Completion Report',
    type: 'Vendor',
    group: 'core_site',
    description: 'Format available',
    referenceUrl: null,
    consumerCanUpload: false,
    consumerCanDownload: false,
    hasTemplate: true,
    requiredFor: ['site'],
  },
  {
    srNo: 16,
    code: 'installation_report_re',
    label: 'Annexure-I Installation Report of RE Gen. System',
    type: 'Vendor',
    group: 'core_site',
    description: 'Format available',
    referenceUrl: null,
    consumerCanUpload: false,
    consumerCanDownload: false,
    hasTemplate: true,
    requiredFor: ['site'],
  },
];

// Additional consumer-required documents for Subsidy Disbursal (also shared with Loan Application)
export const SUBSIDY_DISBURSAL_DOCUMENTS = [
  {
    srNo: 17,
    code: 'aadhaar_card',
    label: 'Aadhaar Card',
    type: 'Consumer',
    group: 'subsidy_disbursal',
    description: 'Required for Subsidy Disbursal & Loan Application',
    referenceUrl: null,
    consumerCanUpload: true,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['subsidy', 'loan'],
  },
  {
    srNo: 18,
    code: 'pan_card',
    label: 'Pan Card',
    type: 'Consumer',
    group: 'subsidy_disbursal',
    description: 'Required for Subsidy Disbursal & Loan Application',
    referenceUrl: null,
    consumerCanUpload: true,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['subsidy', 'loan'],
  },
  {
    srNo: 19,
    code: 'bank_account_details',
    label: 'Bank Account Details (Subsidy Disbursal)',
    type: 'Consumer',
    group: 'subsidy_disbursal',
    description: 'Cancelled cheque / passbook front page — Required for Subsidy Disbursal & Loan',
    referenceUrl: null,
    consumerCanUpload: true,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['subsidy', 'loan'],
  },
];

// Additional consumer-required documents only when applying with Loan
// (Aadhaar Card, Pan Card, Bank Account Details are cross-referenced from SUBSIDY_DISBURSAL_DOCUMENTS)
export const LOAN_APPLICATION_DOCUMENTS = [
  {
    srNo: 20,
    code: 'property_tax_receipt',
    label: 'Property Tax Receipt',
    type: 'Consumer',
    group: 'loan_application',
    description: 'Latest paid property tax receipt (for Application With Loan)',
    referenceUrl: null,
    consumerCanUpload: true,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['loan'],
  },
  {
    srNo: 21,
    code: 'it_return_3yr',
    label: '3 Year IT Return',
    type: 'Consumer',
    group: 'loan_application',
    description: 'Last 3 financial years Income Tax Return (for Application With Loan)',
    referenceUrl: null,
    consumerCanUpload: true,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['loan'],
  },
];

// Shared doc codes required for Loan Application (reused from Subsidy Disbursal to avoid duplicate uploads)
export const LOAN_SHARED_DOC_CODES = ['aadhaar_card', 'pan_card', 'bank_account_details'];

export const DOCUMENT_CATALOG = [
  ...CORE_SITE_DOCUMENTS,
  ...SUBSIDY_DISBURSAL_DOCUMENTS,
  ...LOAN_APPLICATION_DOCUMENTS,
];

// Commercial / Industrial (Non-Subsidy) Solar Site Documents
export const COMMERCIAL_SITE_DOCUMENTS = [
  {
    srNo: 1,
    code: 'ci_electricity_bill',
    label: 'Latest Electricity Bill (3–6 Months)',
    type: 'Consumer',
    group: 'commercial_site',
    description: 'To be uploaded by consumer (HT/LT commercial or industrial bill)',
    referenceUrl: null,
    consumerCanUpload: true,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 2,
    code: 'ci_gst_certificate',
    label: 'GST Registration Certificate',
    type: 'Consumer',
    group: 'commercial_site',
    description: 'To be uploaded by consumer (Form GST REG-06)',
    referenceUrl: null,
    consumerCanUpload: true,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 3,
    code: 'ci_pan_company',
    label: 'Company / Firm PAN Card',
    type: 'Consumer',
    group: 'commercial_site',
    description: 'To be uploaded by consumer (entity / proprietor PAN)',
    referenceUrl: null,
    consumerCanUpload: true,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 4,
    code: 'ci_incorporation_cert',
    label: 'Certificate of Incorporation / Shop Act / Udyam',
    type: 'Consumer',
    group: 'commercial_site',
    description: 'To be uploaded by consumer (business registration proof)',
    referenceUrl: null,
    consumerCanUpload: true,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 5,
    code: 'ci_auth_letter',
    label: 'Board Resolution / Authorization Letter & Signatory ID',
    type: 'Consumer',
    group: 'commercial_site',
    description: 'To be uploaded by consumer (authorized signatory letter + Aadhaar/PAN)',
    referenceUrl: null,
    consumerCanUpload: true,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 6,
    code: 'ci_ownership_proof',
    label: 'Property Ownership Proof / Index II / Lease Agreement',
    type: 'Consumer',
    group: 'commercial_site',
    description: 'To be uploaded by consumer (roof usage right / tax receipt)',
    referenceUrl: null,
    consumerCanUpload: true,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 7,
    code: 'ci_application_acknowledgement',
    label: 'MSEDCL Application Acknowledgement',
    type: 'Consumer',
    group: 'commercial_site',
    description: 'System Generated',
    referenceUrl: null,
    consumerCanUpload: false,
    consumerCanDownload: false,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 8,
    code: 'ci_net_metering_agreement',
    label: 'Net Metering Agreement',
    type: 'Consumer',
    group: 'commercial_site',
    description: 'System Generated',
    referenceUrl: null,
    consumerCanUpload: false,
    consumerCanDownload: false,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 9,
    code: 'ci_quotation_po',
    label: 'Quotation / Purchase Order (PO)',
    type: 'Vendor',
    group: 'commercial_site',
    description: 'Format available / Signed PO',
    referenceUrl: null,
    consumerCanUpload: false,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 10,
    code: 'ci_vendor_customer_agreement',
    label: 'EPC Contract / Vendor-Customer Agreement',
    type: 'Vendor',
    group: 'commercial_site',
    description: 'Format available',
    referenceUrl: null,
    consumerCanUpload: false,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 11,
    code: 'ci_sld_layout',
    label: 'Electrical SLD & Roof Layout Drawing',
    type: 'Vendor',
    group: 'commercial_site',
    description: 'Single Line Diagram & module array layout',
    referenceUrl: null,
    consumerCanUpload: false,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 12,
    code: 'ci_site_feasibility_report',
    label: 'Site Feasibility Report',
    type: 'Vendor',
    group: 'commercial_site',
    description: 'System Generated / Engineering Survey Report',
    referenceUrl: null,
    consumerCanUpload: false,
    consumerCanDownload: false,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 13,
    code: 'ci_feasibility_site_photo',
    label: 'Pre-Installation Site Photo',
    type: 'Vendor',
    group: 'commercial_site',
    description: 'Geo-tagged pre-installation site photo',
    referenceUrl: null,
    consumerCanUpload: false,
    consumerCanDownload: false,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 14,
    code: 'ci_photo_solar_pv_plant',
    label: 'Photo of Installed Solar PV Plant',
    type: 'Vendor',
    group: 'commercial_site',
    description: 'Geo-tagged completion photo',
    referenceUrl: null,
    consumerCanUpload: false,
    consumerCanDownload: false,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 15,
    code: 'ci_meter_installation_certificate',
    label: 'Meter Testing & Installation Certificate',
    type: 'Vendor',
    group: 'commercial_site',
    description: 'Net / Generation Meter Test Report',
    referenceUrl: null,
    consumerCanUpload: false,
    consumerCanDownload: false,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 16,
    code: 'ci_solar_invertor_warranty',
    label: 'Solar Inverter Datasheet & Warranty',
    type: 'Vendor',
    group: 'commercial_site',
    description: 'Datasheet with Warranty',
    referenceUrl: null,
    consumerCanUpload: false,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 17,
    code: 'ci_solar_module_warranty',
    label: 'Solar Module Datasheet & Warranty',
    type: 'Vendor',
    group: 'commercial_site',
    description: 'Datasheet with Warranty',
    referenceUrl: null,
    consumerCanUpload: false,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 18,
    code: 'ci_cei_approval',
    label: 'Electrical Inspector (CEI / PWD) Approval',
    type: 'Discom',
    group: 'commercial_site',
    description: 'Statutory safety approval (HT / applicable capacity)',
    referenceUrl: null,
    consumerCanUpload: false,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 19,
    code: 'ci_feasibility_document',
    label: 'MSEDCL Technical Feasibility Approval',
    type: 'Discom',
    group: 'commercial_site',
    description: 'System Generated',
    referenceUrl: null,
    consumerCanUpload: false,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
  {
    srNo: 20,
    code: 'ci_commissioning_report',
    label: 'Synchronization / Commissioning Certificate (WCR)',
    type: 'Discom',
    group: 'commercial_site',
    description: 'Work Completion & Grid Sync Certificate',
    referenceUrl: null,
    consumerCanUpload: false,
    consumerCanDownload: true,
    hasTemplate: false,
    requiredFor: ['commercial'],
  },
];

export const ALL_STATIC_DOCUMENTS = [
  ...DOCUMENT_CATALOG,
  ...COMMERCIAL_SITE_DOCUMENTS,
];

export const TEMPLATE_DOC_CODES = DOCUMENT_CATALOG
  .filter((d) => d.hasTemplate)
  .map((d) => d.code);

const DOC_MAP = new Map(ALL_STATIC_DOCUMENTS.map((d) => [d.code, d]));

export function buildCustomPresetDef(preset = {}, srNo = 1) {
  const code = String(preset.code || preset.doc_code || '').trim();
  const type = normalizeDocType(preset.type || preset.doc_type || 'Vendor');
  const category = normalizePresetCategory(preset.category || preset.doc_category || 'both');
  const isConsumer = type === 'Consumer';
  return {
    srNo,
    code,
    label: String(preset.label || preset.doc_label || code).trim(),
    type,
    group: 'custom_additional',
    category,
    description: String(preset.description || (isConsumer ? 'To be uploaded by consumer' : `${type} document`)).trim(),
    referenceUrl: preset.referenceUrl || preset.reference_url || null,
    consumerCanUpload: isConsumer,
    consumerCanDownload: isConsumer,
    hasTemplate: false,
    isCustom: true,
    requiredFor: category === 'both' ? ['residential', 'commercial'] : [category],
  };
}

export function filterCustomPresetsForMode(customPresets = [], docMode = 'residential') {
  const mode = normalizeDocMode(docMode);
  return (Array.isArray(customPresets) ? customPresets : []).filter((p) => {
    const cat = normalizePresetCategory(p?.category || p?.doc_category || 'both');
    return cat === 'both' || cat === mode;
  });
}

export function getCatalogForMode(docMode = 'residential', customPresets = []) {
  const mode = normalizeDocMode(docMode);
  const base = mode === 'commercial' ? COMMERCIAL_SITE_DOCUMENTS : DOCUMENT_CATALOG;
  const matchingCustom = filterCustomPresetsForMode(customPresets, mode);
  const customDefs = matchingCustom.map((p, idx) => buildCustomPresetDef(p, base.length + idx + 1));
  return [...base, ...customDefs];
}

export function getDocumentDefinition(docCode, customPresets = []) {
  const clean = String(docCode || '').trim();
  const builtIn = DOC_MAP.get(clean);
  if (builtIn) return builtIn;
  const found = (Array.isArray(customPresets) ? customPresets : []).find(
    (p) => String(p?.code || p?.doc_code || '').trim() === clean
  );
  return found ? buildCustomPresetDef(found, 99) : null;
}

/**
 * Matches a Google Drive filename (either standardized or human-uploaded)
 * back to its checklist doc_code for 2-way Drive <-> App sync.
 */
export function matchDriveFileToDocCode(filename = '', docMode = 'residential', customPresets = []) {
  const lower = String(filename || '').toLowerCase().replace(/[_-]+/g, ' ');
  if (!lower.trim()) return null;
  const mode = normalizeDocMode(docMode);
  const catalog = getCatalogForMode(mode, customPresets);

  // 1. Exact standardized label match (active mode + custom presets first)
  for (const def of catalog) {
    const lbl = def.label.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (lbl && lower.includes(lbl)) return def.code;
  }

  if (mode === 'commercial') {
    if (/electricity|mseb|msedcl|light\s*bill|\bbill\b/.test(lower)) return 'ci_electricity_bill';
    if (/\bgst\b|gst\s*reg/.test(lower)) return 'ci_gst_certificate';
    if (/\bpan\b|pancard/.test(lower)) return 'ci_pan_company';
    if (/incorporation|shop\s*act|udyam|msme/.test(lower)) return 'ci_incorporation_cert';
    if (/board\s*res|authoriz|signatory/.test(lower)) return 'ci_auth_letter';
    if (/ownership|index\s*ii|lease\s*agree|property\s*tax/.test(lower)) return 'ci_ownership_proof';
    if (/acknowledg/.test(lower)) return 'ci_application_acknowledgement';
    if (/net\s*meter/.test(lower)) return 'ci_net_metering_agreement';
    if (/quotation|\bquote\b|\bpo\b|purchase\s*order/.test(lower)) return 'ci_quotation_po';
    if (/epc|vendor.*agreement|customer.*agreement/.test(lower)) return 'ci_vendor_customer_agreement';
    if (/\bsld\b|single\s*line|roof\s*layout/.test(lower)) return 'ci_sld_layout';
    if (/sit(e)?\s*feasibility\s*report/.test(lower)) return 'ci_site_feasibility_report';
    if (/pre[\s-]*install|feasibility.*photo/.test(lower)) return 'ci_feasibility_site_photo';
    if (/geo|pv\s*system|pv\s*plant|installed\s*pv/.test(lower)) return 'ci_photo_solar_pv_plant';
    if (/meter\s*(test|install)|testing\s*cert/.test(lower)) return 'ci_meter_installation_certificate';
    if (/invert(o|e)r/.test(lower)) return 'ci_solar_invertor_warranty';
    if (/module\s*warranty|panel\s*warranty/.test(lower)) return 'ci_solar_module_warranty';
    if (/\bcei\b|electrical\s*inspector|\bpwd\b/.test(lower)) return 'ci_cei_approval';
    if (/feasibility\s*(letter|doc|approval)/.test(lower)) return 'ci_feasibility_document';
    if (/commission|\bwcr\b|sync.*cert/.test(lower)) return 'ci_commissioning_report';
    return null;
  }

  // 2. Residential keyword rules matching common real-world filenames
  if (/\be\s*token\b|etoken/.test(lower)) return 'etoken';
  if (/acknowledg/.test(lower)) return 'application_acknowledgement';
  if (/net\s*meter/.test(lower)) return 'net_metering_agreement';
  if (/electricity|mseb|msedcl|light\s*bill|\bbill\b/.test(lower)) return 'electricity_bill';
  if (/meter\s*(test|install)|testing\s*cert/.test(lower)) return 'meter_installation_certificate';
  if (/\bdcr\b/.test(lower)) return 'dcr_declaration';
  if (/invert(o|e)r/.test(lower)) return 'solar_invertor_warranty';
  if (/module\s*warranty|panel\s*warranty/.test(lower)) return 'solar_module_warranty';
  if (/vendor.*agreement|customer.*agreement/.test(lower)) return 'vendor_customer_agreement';
  if (/sit(e)?\s*feasibility\s*report/.test(lower)) return 'site_feasibility_report';
  if (/pre[\s-]*install|feasibility.*photo/.test(lower)) return 'feasibility_site_photo';
  if (/feasibility\s*(letter|doc)/.test(lower)) return 'feasibility_document';
  if (/quotation|\bquote\b/.test(lower)) return 'quotation_document';
  if (/geo|pv\s*system|pv\s*plant|installed\s*pv/.test(lower)) return 'photo_solar_pv_plant';
  if (/aadha?ar|adhar/.test(lower)) return 'aadhaar_card';
  if (/\bpan\b|pancard/.test(lower)) return 'pan_card';
  if (/cheque|passbook|bank\s*account|bank\s*detail/.test(lower)) return 'bank_account_details';
  if (/property\s*tax|tax\s*receipt/.test(lower)) return 'property_tax_receipt';
  if (/\bitr\b|it\s*return|income\s*tax/.test(lower)) return 'it_return_3yr';
  if (/work\s*completion|\bwcr\b/.test(lower)) return 'work_completion_report';
  if (/installation\s*report|commissioning\s*report|proforma[\s-]*a|re\s*gen/.test(lower)) return 'installation_report_re';
  return null;
}

export function isDocActiveForLink(docDef, includeLoanDocs = false) {
  if (!docDef) return false;
  if (docDef.group === 'loan_application') {
    return Boolean(includeLoanDocs);
  }
  return true;
}

/**
 * Consumer upload portal visibility rule:
 * ONLY documents to be uploaded by consumers that are NOT system-generated.
 * (Hides ALL Vendor docs, ALL Discom docs, and ALL System Generated docs.)
 */
export function isConsumerVisibleDoc(docDef, includeLoanDocs = false) {
  if (!isDocActiveForLink(docDef, includeLoanDocs)) return false;
  if (docDef.type !== 'Consumer') return false;
  if (!docDef.isCustom && /system generated/i.test(String(docDef.description || ''))) return false;
  return Boolean(docDef.consumerCanUpload);
}

export function getConsumerVisibleDocuments(includeLoanDocs = false, docMode = 'residential', customPresets = []) {
  return getCatalogForMode(docMode, customPresets).filter((d) => isConsumerVisibleDoc(d, includeLoanDocs));
}

export function getActiveDocuments(includeLoanDocs = false, docMode = 'residential', customPresets = []) {
  return getCatalogForMode(docMode, customPresets).filter((d) => isDocActiveForLink(d, includeLoanDocs));
}

export function sanitizeSlug(input, fallback = 'DOC') {
  const cleaned = String(input || '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned ? cleaned.slice(0, 48) : fallback;
}

export function formatDateStamp(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

export function extractExtension(filename, mimeType = '') {
  const name = String(filename || '').trim();
  const dot = name.lastIndexOf('.');
  if (dot >= 0 && dot < name.length - 1) {
    const ext = name.slice(dot + 1).toLowerCase();
    if (ext === 'jpeg') return 'jpg';
    if (ALLOWED_EXTENSIONS.includes(ext)) return ext;
  }
  if (mimeType && MIME_TO_EXT[String(mimeType).toLowerCase()]) {
    return MIME_TO_EXT[String(mimeType).toLowerCase()];
  }
  return '';
}

export function normalizeMimeType(mimeType = '', filename = '') {
  const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase();
  if (cleanMime === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_MIME_TYPES.includes(cleanMime)) return cleanMime;
  const ext = extractExtension(filename, '');
  if (ext && EXT_TO_MIME[ext]) return EXT_TO_MIME[ext];
  return '';
}

export function detectMimeFromMagicBytes(bytes) {
  if (!bytes || bytes.length < 4) return null;
  // PDF: %PDF (0x25 0x50 0x44 0x46)
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return 'application/pdf';
  }
  // PNG: 0x89 0x50 0x4E 0x47
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) {
    return 'image/png';
  }
  // JPEG: 0xFF 0xD8 0xFF
  if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) {
    return 'image/jpeg';
  }
  // WEBP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  const kb = n / 1024;
  if (kb < 1024) return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function validateUploadFile({ filename = '', mimeType = '', sizeBytes = 0, bytes = null } = {}) {
  const numBytes = Number(sizeBytes);
  if (!Number.isFinite(numBytes) || numBytes <= 0) {
    return { valid: false, error: 'File appears to be empty.' };
  }
  if (numBytes > MAX_DOCUMENT_BYTES) {
    return {
      valid: false,
      error: `File size (${formatBytes(numBytes)}) exceeds the maximum allowed limit of ${MAX_DOCUMENT_LABEL}. Please compress the file and try again.`,
    };
  }
  const normalizedMime = normalizeMimeType(mimeType, filename);
  if (!normalizedMime) {
    return {
      valid: false,
      error: 'Unsupported file format. Please upload PDF, JPG, JPEG, PNG, or WEBP only.',
    };
  }
  if (bytes && bytes.length >= 4) {
    const detected = detectMimeFromMagicBytes(bytes);
    if (!detected) {
      return {
        valid: false,
        error: 'File content does not match a valid PDF, JPG, PNG, or WEBP file.',
      };
    }
    return {
      valid: true,
      mimeType: detected,
      extension: MIME_TO_EXT[detected] || 'pdf',
      sizeBytes: numBytes,
    };
  }
  return {
    valid: true,
    mimeType: normalizedMime,
    extension: MIME_TO_EXT[normalizedMime] || extractExtension(filename, normalizedMime) || 'pdf',
    sizeBytes: numBytes,
  };
}

export function buildStandardizedFilename({ flatKey = 'MAIN', docCode = '', mimeType = '', filename = '', date = new Date() } = {}) {
  const docDef = getDocumentDefinition(docCode);
  const flatPart = sanitizeSlug(flatKey || 'MAIN', 'MAIN');
  const docPart = sanitizeSlug(docDef ? docDef.label : docCode, 'Document');
  const datePart = formatDateStamp(date);
  const ext = extractExtension(filename, mimeType) || MIME_TO_EXT[normalizeMimeType(mimeType, filename)] || 'pdf';
  return `${flatPart}_${docPart}_${datePart}.${ext}`;
}

export function extractLast4Digits(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 4) return digits;
  return digits.slice(-4);
}

export function normalizeAccessCode(val) {
  return String(val || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Generates a simple, memorable default passcode for a consumer upload link:
 *   - Multi-flat building: <FLAT>-<PROPOSAL_NUM> (e.g. A101-1186)
 *   - Single customer:     <FIRSTNAME>-<PROPOSAL_NUM> (e.g. ROHAN-1186)
 *   - Fallback (no prop#): <PREFIX>-<PHONE_LAST4> (e.g. ROHAN-8765)
 */
export function generateDefaultAccessCode({
  customerName = '',
  flatKey = 'MAIN',
  flatLabel = '',
  proposalSerialNo = '',
  phoneLast4 = '',
} = {}) {
  const isFlat = flatKey && String(flatKey).toUpperCase() !== 'MAIN';
  const rawPrefix = isFlat
    ? String(flatKey || flatLabel).replace(/^flat\s*/i, '')
    : String(customerName || 'SOLAR').trim().split(/\s+/)[0];
  let prefix = rawPrefix.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  if (prefix.length < 2) prefix = isFlat ? 'FLAT' : 'SOLAR';

  const propMatch = String(proposalSerialNo || '').match(/(\d{3,})$/);
  const propDigits = propMatch ? propMatch[1].slice(-4) : '';
  const suffix = propDigits || String(phoneLast4 || '').replace(/\D/g, '').slice(-4) || '2026';
  return `${prefix}-${suffix}`;
}

export function resolveLinkAccessCode(link = {}) {
  const explicit = String(link?.access_code || '').trim();
  if (explicit) return explicit.toUpperCase();
  return generateDefaultAccessCode({
    customerName: link?.customer_name || '',
    flatKey: link?.flat_key || 'MAIN',
    flatLabel: link?.flat_label || '',
    proposalSerialNo: link?.proposal_serial_no || '',
    phoneLast4: link?.phone_last4 || '',
  });
}

export function normalizeFlatKey(flatKey) {
  const cleaned = String(flatKey || 'MAIN')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (cleaned || 'MAIN').slice(0, 60);
}

export function computeChecklistStats(documents = [], includeLoanDocs = false, docMode = 'residential', customPresets = []) {
  const activeDefs = getActiveDocuments(includeLoanDocs, docMode, customPresets);
  return computeStatsForDefs(documents, activeDefs);
}

export function computeConsumerChecklistStats(documents = [], includeLoanDocs = false, docMode = 'residential', customPresets = []) {
  const consumerDefs = getConsumerVisibleDocuments(includeLoanDocs, docMode, customPresets);
  return computeStatsForDefs(documents, consumerDefs);
}

function computeStatsForDefs(documents = [], activeDefs = []) {
  const byCode = new Map();
  for (const row of Array.isArray(documents) ? documents : []) {
    if (row && row.doc_code) byCode.set(row.doc_code, row);
  }
  let pending = 0;
  let uploaded = 0;
  let approved = 0;
  let rejected = 0;
  for (const def of activeDefs) {
    const row = byCode.get(def.code);
    const st = row?.status || 'Pending';
    if (st === 'Approved') approved += 1;
    else if (st === 'Uploaded') uploaded += 1;
    else if (st === 'Rejected') rejected += 1;
    else pending += 1;
  }
  const total = activeDefs.length;
  const submitted = uploaded + approved;
  return {
    total,
    pending,
    uploaded,
    approved,
    rejected,
    submitted,
    progressPct: total > 0 ? Math.round((submitted / total) * 100) : 0,
    approvedPct: total > 0 ? Math.round((approved / total) * 100) : 0,
    allApproved: total > 0 && approved === total,
  };
}

/**
 * Checks whether all Phase 1 (30%), Phase 2 (60%), and Phase 3 (10%) payments
 * are fully received for every row/flat of a CRM lead.
 */
export function checkLeadPaymentsComplete(paymentRows = [], savedRows = {}) {
  const rows = Array.isArray(paymentRows) ? paymentRows : [];
  if (rows.length === 0) {
    return { complete: false, totalDue: 0, totalReceived: 0, pendingAmount: 0, incompleteRows: ['No payment schedule found'] };
  }
  let totalDue = 0;
  let totalReceived = 0;
  const incompleteRows = [];
  for (const row of rows) {
    const saved = (savedRows && savedRows[row.rowKey]) || {};
    const due1 = Math.max(0, Math.round(Number(row.phase1Amount) || 0));
    const due2 = Math.max(0, Math.round(Number(row.phase2Amount) || 0));
    const due3 = Math.max(0, Math.round(Number(row.phase3Amount) || 0));
    const rec1 = Math.max(0, Math.round(Number(saved.p1Received ?? (saved.p1Paid ? due1 : 0)) || 0));
    const rec2 = Math.max(0, Math.round(Number(saved.p2Received ?? (saved.p2Paid ? due2 : 0)) || 0));
    const rec3 = Math.max(0, Math.round(Number(saved.p3Received ?? (saved.p3Paid ? due3 : 0)) || 0));
    const rowDue = due1 + due2 + due3;
    const rowRec = Math.min(rowDue, rec1 + rec2 + rec3);
    totalDue += rowDue;
    totalReceived += rowRec;
    if (rowDue <= 0 || rowRec < rowDue) {
      const rem = Math.max(0, rowDue - rowRec);
      incompleteRows.push(`${row.flatNo || row.customerName || 'Site'}: Rs ${rem.toLocaleString('en-IN')} pending`);
    }
  }
  const pendingAmount = Math.max(0, totalDue - totalReceived);
  return {
    complete: totalDue > 0 && pendingAmount === 0 && incompleteRows.length === 0,
    totalDue,
    totalReceived,
    pendingAmount,
    incompleteRows,
  };
}

export function buildWhatsAppShareUrl({ phone = '', customerName = 'Customer', flatLabel = '', linkUrl = '', passcode = '', includeLoanDocs = false } = {}) {
  const digits = String(phone || '').replace(/\D/g, '');
  let waPhone = digits;
  if (digits.length === 10) waPhone = `91${digits}`;
  const flatSuffix = flatLabel && flatLabel !== 'Primary Site' ? ` (${flatLabel})` : '';
  const loanLine = includeLoanDocs
    ? '\n• Loan Application Docs: Property Tax Receipt, 3 Year IT Return'
    : '';
  const unlockLine = passcode
    ? `Please upload your solar site documents using your secure personal link below:\n${linkUrl}\nPasscode: ${passcode}`
    : `Please upload your solar site documents using your secure personal link below (no password needed):\n${linkUrl}`;
  const text = [
    `Hello ${customerName}${flatSuffix},`,
    '',
    unlockLine,
    '',
    'Documents to upload:',
    '• Electricity Bill',
    '• Subsidy Disbursal: Aadhaar Card, PAN Card, Bank Account Details' + loanLine,
    '',
    'Max file size: 300 KB per file (PDF / JPG / PNG / WEBP). Reference samples are linked next to each document.',
    'Thank you!',
  ].join('\n');
  const base = waPhone.length >= 10 ? `https://wa.me/${waPhone}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(text)}`;
}

// ==============================================================================
// Pure-JS Zero-Dependency ZIP Builder (STORE method 0 + CRC32)
// Works identically in Node.js (Buffer) and Browser (Blob / Uint8Array)
// ==============================================================================

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function encodeUtf8(str) {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  return Uint8Array.from(Buffer.from(str, 'utf8'));
}

function writeU16(arr, offset, val) {
  arr[offset] = val & 0xff;
  arr[offset + 1] = (val >>> 8) & 0xff;
}

function writeU32(arr, offset, val) {
  arr[offset] = val & 0xff;
  arr[offset + 1] = (val >>> 8) & 0xff;
  arr[offset + 2] = (val >>> 16) & 0xff;
  arr[offset + 3] = (val >>> 24) & 0xff;
}

function toDosDateTime(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const year = Math.max(1980, d.getFullYear()) - 1980;
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hours = d.getHours();
  const minutes = d.getMinutes();
  const seconds = Math.floor(d.getSeconds() / 2);
  return {
    dosTime: (hours << 11) | (minutes << 5) | seconds,
    dosDate: (year << 9) | (month << 5) | day,
  };
}

/**
 * Builds a valid ZIP Uint8Array from [{ name: string, data: Uint8Array|ArrayBuffer, date?: Date }].
 */
export function buildZipUint8Array(entries = []) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const rawName = String(entry.name || 'file').replace(/^[/\\]+/, '');
    const nameBytes = encodeUtf8(rawName);
    const dataBytes = entry.data instanceof Uint8Array
      ? entry.data
      : new Uint8Array(entry.data || []);
    const checksum = crc32(dataBytes);
    const { dosTime, dosDate } = toDosDateTime(entry.date);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    writeU32(localHeader, 0, 0x04034b50); // signature
    writeU16(localHeader, 4, 20); // version needed
    writeU16(localHeader, 6, 0x0800); // UTF-8 flag
    writeU16(localHeader, 8, 0); // method: STORE
    writeU16(localHeader, 10, dosTime);
    writeU16(localHeader, 12, dosDate);
    writeU32(localHeader, 14, checksum);
    writeU32(localHeader, 18, dataBytes.length);
    writeU32(localHeader, 22, dataBytes.length);
    writeU16(localHeader, 26, nameBytes.length);
    writeU16(localHeader, 28, 0); // extra length
    localHeader.set(nameBytes, 30);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    writeU32(centralHeader, 0, 0x02014b50); // signature
    writeU16(centralHeader, 4, 20); // version made by
    writeU16(centralHeader, 6, 20); // version needed
    writeU16(centralHeader, 8, 0x0800); // UTF-8 flag
    writeU16(centralHeader, 10, 0); // method: STORE
    writeU16(centralHeader, 12, dosTime);
    writeU16(centralHeader, 14, dosDate);
    writeU32(centralHeader, 16, checksum);
    writeU32(centralHeader, 20, dataBytes.length);
    writeU32(centralHeader, 24, dataBytes.length);
    writeU16(centralHeader, 28, nameBytes.length);
    writeU16(centralHeader, 30, 0); // extra length
    writeU16(centralHeader, 32, 0); // comment length
    writeU16(centralHeader, 34, 0); // disk number start
    writeU16(centralHeader, 36, 0); // internal attrs
    writeU32(centralHeader, 38, 0); // external attrs
    writeU32(centralHeader, 42, offset); // relative offset of local header
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, dataBytes);
    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  writeU32(eocd, 0, 0x06054b50); // signature
  writeU16(eocd, 4, 0);
  writeU16(eocd, 6, 0);
  writeU16(eocd, 8, entries.length);
  writeU16(eocd, 10, entries.length);
  writeU32(eocd, 12, centralSize);
  writeU32(eocd, 16, offset);
  writeU16(eocd, 20, 0);

  const totalSize = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

export function createZipBlob(entries = []) {
  const bytes = buildZipUint8Array(entries);
  return new Blob([bytes], { type: 'application/zip' });
}
