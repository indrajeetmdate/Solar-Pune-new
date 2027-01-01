// ==============================================================================
// Solar CRM Vendor Document Tracker — Flat Resolver & Iframe HTML Builder
// ==============================================================================

import {
  MAX_DOCUMENT_BYTES,
  TEMPLATE_DOC_CODES,
  DOCUMENT_CATALOG,
  extractLast4Digits,
  resolveLinkAccessCode,
  normalizeFlatKey,
  formatBytes,
  buildWhatsAppShareUrl,
  isResidentialMeterCategory,
} from './documentCatalog.js';

/**
 * Resolves the list of flats/sites for a CRM lead (separate 14+ doc checklist &
 * unique upload link for every flat in a multi-flat building proposal).
 */
export function buildLeadDocumentFlats(lead = {}, proposalObj = null) {
  let sData = proposalObj?.stateData || proposalObj?.state_data || null;
  if (typeof sData === 'string') {
    try { sData = JSON.parse(sData); } catch (_) { sData = null; }
  }

  const defaultPhone = String(lead?.mobile_number || sData?.input?.mobileNumber || sData?.formValues?.mobileNumber || '');
  const defaultConsumerNo = String(
    sData?.input?.consumerNumber ||
    sData?.input?.consumerNo ||
    sData?.formValues?.consumerNumber ||
    sData?.extractedBill?.consumerNo ||
    ''
  ).trim();
  const rec = sData?.state?.estimates?.recommended || null;
  const panelType = String(sData?.formValues?.panelType || sData?.input?.panelType || rec?.panelType || '').toLowerCase();
  const explicitLeadFlag = typeof lead?.is_subsidy === 'boolean'
    ? lead.is_subsidy
    : (Array.isArray(lead?.notes)
        ? (() => {
            const found = lead.notes
              .filter((n) => n && n.type === 'subsidy_flag_meta' && typeof n.isSubsidy === 'boolean')
              .sort((a, b) => new Date(b.updatedAt || b.created_at || 0) - new Date(a.updatedAt || a.created_at || 0))[0];
            return found ? Boolean(found.isSubsidy) : null;
          })()
        : null);
  const meterCategory = String(
    sData?.input?.consumerCategory ||
    sData?.formValues?.consumerCategory ||
    sData?.config?.tariff?.consumerCategory ||
    lead?.consumer_category ||
    ''
  ).trim();
  const defaultIsSubsidy = explicitLeadFlag !== null
    ? explicitLeadFlag
    : (meterCategory
        ? isResidentialMeterCategory(meterCategory)
        : (rec
            ? (Number(rec.subsidy) > 0 && rec.subsidyType !== 'none' && panelType !== 'nondcr')
            : panelType !== 'nondcr'));
  const loanFlagDefault = Boolean(
    Number(sData?.loans?.loanAmount || sData?.state?.loanAmount || 0) > 0 ||
    sData?.formValues?.enableLoan ||
    sData?.input?.enableLoan
  );

  // Helper: ignore untouched default demo building flats on single-customer proposals
  const isDefaultDemoBuildingFlats = (flats) => {
    if (!Array.isArray(flats) || flats.length !== 4) return false;
    const names = flats.map((f) => String(f?.customerName || f?.name || f?.residentName || '').trim().toLowerCase());
    return (
      names[0] === 'rahul sharma' &&
      names[1] === 'priya deshmukh' &&
      names[2] === 'amit kulkarni' &&
      names[3] === 'sunita patil'
    );
  };
  const explicitMode = String(sData?.proposalMode || sData?.state?.proposalMode || '').trim().toLowerCase();
  const isExplicitSingle = explicitMode === 'single';

  // 1. Direct buildingData.flatLedger (only for genuine multi-building proposals)
  const directFlats = sData?.buildingData?.flatLedger || sData?.state?.buildingData?.flatLedger || null;
  if (!isExplicitSingle && Array.isArray(directFlats) && directFlats.length > 0 && !(explicitMode !== 'multi_building' && isDefaultDemoBuildingFlats(directFlats))) {
    return directFlats.map((f, idx) => {
      const rawFlat = String(f.flatNo || f.flat_no || idx + 1).trim();
      const phone = String(f.mobile || f.mobileNumber || f.phone || defaultPhone);
      const consumerNumber = String(f.consumerNumber || f.consumerNo || '').trim();
      const isSubsidy = f.subsidy !== undefined
        ? Number(f.subsidy) > 0
        : (f.flatSubsidy !== undefined ? Number(f.flatSubsidy) > 0 : defaultIsSubsidy);
      return {
        flatKey: normalizeFlatKey(rawFlat),
        flatLabel: rawFlat.toLowerCase().startsWith('flat') ? rawFlat : `Flat ${rawFlat}`,
        customerName: String(f.customerName || f.name || f.residentName || `Resident ${rawFlat}`),
        phone,
        phoneLast4: extractLast4Digits(phone),
        consumerNumber,
        isSubsidy,
        includeLoanDocs: Boolean(f.includeLoanDocs ?? (Number(f.loanAmount || 0) > 0 || loanFlagDefault)),
      };
    });
  }

  // 2. Saved Multi-Customer Building proposal format (buildingFlats)
  const savedFlats = sData?.buildingFlats || sData?.state?.buildingFlats || null;
  const isMultiBldg = !isExplicitSingle && (
    explicitMode === 'multi_building' ||
    (Array.isArray(savedFlats) && savedFlats.length > 0 && !isDefaultDemoBuildingFlats(savedFlats))
  );
  if (isMultiBldg && Array.isArray(savedFlats) && savedFlats.length > 0) {
    return savedFlats.map((f, idx) => {
      const rawFlat = String(f.flatNo || f.flat_no || idx + 1).trim();
      const phone = String(f.mobile || f.mobileNumber || f.phone || defaultPhone);
      const consumerNumber = String(f.consumerNumber || f.consumerNo || '').trim();
      return {
        flatKey: normalizeFlatKey(rawFlat),
        flatLabel: rawFlat.toLowerCase().startsWith('flat') ? rawFlat : `Flat ${rawFlat}`,
        customerName: String(f.customerName || f.residentName || f.name || `Resident ${rawFlat}`),
        phone,
        phoneLast4: extractLast4Digits(phone),
        consumerNumber,
        isSubsidy: Boolean(f.isSubsidy ?? defaultIsSubsidy),
        includeLoanDocs: Boolean(f.includeLoanDocs ?? loanFlagDefault),
      };
    });
  }

  // 3. Single-customer lead
  return [
    {
      flatKey: 'MAIN',
      flatLabel: 'Primary Site',
      customerName: String(lead?.customer_name || sData?.input?.customerName || 'Customer'),
      phone: defaultPhone,
      phoneLast4: extractLast4Digits(defaultPhone),
      consumerNumber: defaultConsumerNo,
      isSubsidy: defaultIsSubsidy,
      includeLoanDocs: loanFlagDefault,
    },
  ];
}

function escapeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Generates self-contained srcdoc HTML for the Vendor Document Tracker iframe.
 */
export function buildDocumentTrackerIframeHtml({
  lead = {},
  flats = [],
  activeFlatKey = 'MAIN',
  link = null,
  checklist = [],
  stats = { total: 17, pending: 17, uploaded: 0, approved: 0, rejected: 0, submitted: 0, progressPct: 0 },
  templates = [],
  unmatchedDriveFiles = [],
  driveSynced = false,
  origin = '',
  errorMessage = '',
  authRequired = false,
  migrationRequired = false,
  loading = false,
} = {}) {
  const activeFlat = flats.find((f) => f.flatKey === activeFlatKey) || flats[0] || {
    flatKey: 'MAIN',
    flatLabel: 'Primary Site',
    customerName: lead?.customer_name || 'Customer',
    phone: lead?.mobile_number || '',
    phoneLast4: extractLast4Digits(lead?.mobile_number || ''),
    includeLoanDocs: false,
  };

  const baseOrigin = origin || 'https://solarcalculator.cnergy.co.in';
  const effectivePasscode = link ? (link.effective_access_code || resolveLinkAccessCode(link)) : '';
  const consumerLinkUrl = link?.token
    ? `${baseOrigin}/docs-upload.html?token=${encodeURIComponent(link.token)}`
    : '';
  const waUrl = consumerLinkUrl
    ? buildWhatsAppShareUrl({
        phone: activeFlat.phone || lead?.mobile_number || '',
        customerName: link?.customer_name || activeFlat.customerName || lead?.customer_name || 'Customer',
        flatLabel: activeFlat.flatLabel,
        linkUrl: consumerLinkUrl,
        includeLoanDocs: Boolean(link?.include_loan_docs),
      })
    : '';

  const templateDefs = DOCUMENT_CATALOG
    .filter((d) => TEMPLATE_DOC_CODES.includes(d.code))
    .map((d) => {
      const tpl = (templates || []).find((t) => t.doc_code === d.code) || null;
      return {
        code: d.code,
        label: d.label,
        referenceUrl: d.referenceUrl || null,
        uploaded: Boolean(tpl),
        filename: tpl?.stored_filename || null,
        sizeLabel: tpl?.size_bytes ? formatBytes(tpl.size_bytes) : null,
      };
    });

  const isSubsidyMode = activeFlat.isSubsidy !== false;
  const docMode = isSubsidyMode ? 'residential' : 'commercial';
  const driveFolderPreview = activeFlat.consumerNumber
    ? `${activeFlat.customerName || lead?.customer_name || 'Customer'} ${activeFlat.consumerNumber}`
    : `${activeFlat.customerName || lead?.customer_name || 'Customer'}`;

  const payload = {
    leadId: lead?.id || '',
    leadName: lead?.customer_name || 'Customer',
    leadStatus: lead?.status || 'won',
    serialNo: lead?.proposal_serial_no || '',
    flats,
    activeFlatKey: activeFlat.flatKey,
    activeFlat,
    isSubsidyMode,
    docMode,
    driveFolderPreview,
    link,
    effectivePasscode,
    consumerLinkUrl,
    waUrl,
    checklist,
    stats,
    templateDefs,
    unmatchedDriveFiles: Array.isArray(unmatchedDriveFiles) ? unmatchedDriveFiles : [],
    driveSynced: Boolean(driveSynced),
    errorMessage,
    authRequired,
    migrationRequired,
    loading,
    maxBytes: MAX_DOCUMENT_BYTES,
  };

  const serialized = escapeJsonForScript(payload);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; background: #f8fafc; color: #0f172a; font-size: 12.5px; }
  .wrap { padding: 14px 16px 28px; }
  .tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px solid #e2e8f0; }
  .tab { padding: 6px 11px; border-radius: 7px; border: 1px solid #cbd5e1; background: #fff; color: #334155; font-size: 12px; font-weight: 700; cursor: pointer; }
  .tab.active { background: #0f766e; border-color: #0f766e; color: #fff; }
  .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; margin-bottom: 12px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; margin-bottom: 10px; }
  .kpi { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; background: #f8fafc; }
  .kpi-val { font-size: 17px; font-weight: 800; }
  .kpi-lbl { font-size: 10px; color: #64748b; text-transform: uppercase; font-weight: 700; }
  .prog-track { height: 8px; background: #e2e8f0; border-radius: 999px; overflow: hidden; }
  .prog-fill { height: 100%; background: linear-gradient(90deg, #14b8a6, #047857); transition: width 0.25s; }
  .link-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 8px; }
  .link-input { flex: 1 1 260px; padding: 6px 9px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 11.5px; background: #f8fafc; color: #0f172a; }
  .btn { display: inline-flex; align-items: center; gap: 4px; padding: 5px 10px; border-radius: 6px; border: 1px solid #cbd5e1; background: #fff; color: #1e293b; font-size: 11.5px; font-weight: 700; cursor: pointer; text-decoration: none; white-space: nowrap; }
  .btn:hover:not(:disabled) { background: #f1f5f9; }
  .btn:disabled { opacity: 0.5; cursor: not-allowed; }
  .btn-primary { background: #0f766e; border-color: #0f766e; color: #fff; }
  .btn-primary:hover:not(:disabled) { background: #115e59; }
  .btn-wa { background: #16a34a; border-color: #16a34a; color: #fff; }
  .btn-wa:hover:not(:disabled) { background: #15803d; }
  .btn-ref { background: #eff6ff; border-color: #bfdbfe; color: #1d4ed8; }
  .btn-danger { background: #fef2f2; border-color: #fecaca; color: #b91c1c; }
  .btn-approve { background: #ecfdf5; border-color: #6ee7b7; color: #047857; }
  .btn-warn { background: #fffbeb; border-color: #fcd34d; color: #b45309; }
  .banner { padding: 9px 12px; border-radius: 8px; font-size: 12px; margin-bottom: 10px; }
  .banner-err { background: #fee2e2; color: #991b1b; border: 1px solid #fecaca; }
  .banner-warn { background: #fef3c7; color: #92400e; border: 1px solid #fde68a; }
  .banner-ok { background: #dcfce7; color: #166534; border: 1px solid #86efac; }
  .section-title { font-size: 13px; font-weight: 800; margin: 0 0 8px; display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.03em; color: #475569; background: #f1f5f9; padding: 7px 8px; border-bottom: 1px solid #cbd5e1; }
  td { padding: 7px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: middle; }
  tr.row-inactive td { opacity: 0.52; background: #f8fafc; }
  .pill { display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 10px; font-weight: 800; text-transform: uppercase; }
  .type-consumer { background: #dcfce7; color: #166534; }
  .type-vendor { background: #e0f2fe; color: #075985; }
  .type-discom { background: #ede9fe; color: #5b21b6; }
  .st-pending { background: #f1f5f9; color: #475569; }
  .st-uploaded { background: #dbeafe; color: #1d4ed8; }
  .st-approved { background: #dcfce7; color: #15803d; }
  .st-rejected { background: #fee2e2; color: #b91c1c; }
  .actions { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
  .meta { font-size: 10.5px; color: #64748b; margin-top: 2px; }
  .reject-txt { font-size: 10.5px; color: #b91c1c; font-weight: 600; margin-top: 2px; }
  .tpl-drawer { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 9px; padding: 10px 12px; margin-bottom: 12px; }
  .tpl-row { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px dashed #cbd5e1; }
  .tpl-row:last-child { border-bottom: 0; }
  .hidden { display: none !important; }
  .toggle-lbl { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 700; cursor: pointer; }
  .toast { position: fixed; bottom: 14px; right: 16px; background: #0f172a; color: #fff; padding: 8px 13px; border-radius: 7px; font-size: 12px; font-weight: 700; z-index: 9999; }
</style>
</head>
<body>
<div class="wrap" id="appRoot"></div>
<input type="file" id="docFileInput" class="hidden" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" />
<input type="file" id="tplFileInput" class="hidden" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" />
<div id="toast" class="toast hidden"></div>

<script>
const DATA = ${serialized};
let pendingDocCode = "";
let pendingTplCode = "";
let tplDrawerOpen = false;
let addPresetDrawerOpen = false;

function esc(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + " B";
  const kb = n / 1024;
  return (kb >= 100 ? Math.round(kb) : kb.toFixed(1)) + " KB";
}

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 2800);
}

function post(payload) {
  window.parent.postMessage(Object.assign({ type: "crm-docs-action", leadId: DATA.leadId, flatKey: DATA.activeFlatKey }, payload), "*");
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Read failed"));
    reader.readAsDataURL(file);
  });
}

function typeClass(type) {
  const t = String(type || "").toLowerCase();
  if (t === "consumer") return "type-consumer";
  if (t === "discom") return "type-discom";
  return "type-vendor";
}

function stClass(st) {
  const s = String(st || "Pending").toLowerCase();
  if (s === "approved") return "st-approved";
  if (s === "uploaded") return "st-uploaded";
  if (s === "rejected") return "st-rejected";
  return "st-pending";
}

function renderRows(docs, dimInactive) {
  return docs.map((d) => {
    const inactive = dimInactive && !d.active;
    const refBtn = d.referenceUrl
      ? '<a class="btn btn-ref" href="' + esc(d.referenceUrl) + '" target="_blank" rel="noopener noreferrer">↗ Ref</a>'
      : "";
    const tplBadge = d.hasTemplate
      ? (d.templateAvailable
          ? '<button type="button" class="btn" data-tpl-dl="' + esc(d.code) + '" title="Download blank format">📄 Format</button>'
          : '<span class="meta">No blank template yet</span>')
      : "";
    const meta = d.hasFile
      ? (d.storageBackend === "gdrive"
          ? '<div class="meta"><strong>☁️ Google Drive:</strong> ' + esc(d.gdrivePath || d.storedFilename || "Archived") + "</div>"
          : '<div class="meta"><strong>' + esc(d.storedFilename || "uploaded") + '</strong>' + (d.sizeBytes ? " · " + fmtBytes(d.sizeBytes) : "") + (d.uploadedBy ? " · by " + esc(d.uploadedBy) : "") + "</div>")
      : '<div class="meta">' + esc(d.description || "") + "</div>";
    const rej = d.status === "Rejected" && d.rejectionReason
      ? '<div class="reject-txt">Reason: ' + esc(d.rejectionReason) + "</div>"
      : (d.archiveError ? '<div class="reject-txt">Drive archive error: ' + esc(d.archiveError) + "</div>" : "");
    const dlBtn = d.hasFile && (d.storageBackend !== "gdrive" || d.gdriveFileId)
      ? '<button type="button" class="btn" data-dl-code="' + esc(d.code) + '" title="Download">↓</button>'
      : (d.storageBackend === "gdrive" ? (d.gdriveWebViewLink ? '<a class="btn" href="' + esc(d.gdriveWebViewLink) + '" target="_blank" rel="noopener noreferrer">☁️ Drive</a>' : '<span class="pill" style="background:#ccfbf1; color:#0f766e;">On Drive</span>') : "");
    const approveBtn = d.hasFile && d.status !== "Approved"
      ? '<button type="button" class="btn btn-approve" data-approve-code="' + esc(d.code) + '" title="Approve document">✓</button>'
      : "";
    const rejectBtn = d.hasFile && d.status !== "Rejected"
      ? '<button type="button" class="btn btn-warn" data-reject-code="' + esc(d.code) + '" title="Reject with reason">✕</button>'
      : "";
    const delBtn = d.hasFile
      ? '<button type="button" class="btn btn-danger" data-del-code="' + esc(d.code) + '" title="Delete file">🗑</button>'
      : "";
    const genBtn = d.code === "dcr_declaration"
      ? '<button type="button" class="btn btn-ref" data-gen-dcr="1" title="Generate Annexure-I DCR Declaration PDF">📝 Create</button>'
      : (d.code === "quotation_document" || d.code === "ci_quotation_po"
          ? '<button type="button" class="btn btn-ref" data-gen-quo="1" title="Generate Commercial Quotation PDF (30/60/10)">📝 Create</button>'
          : (d.code === "vendor_customer_agreement" || d.code === "ci_vendor_customer_agreement"
              ? '<button type="button" class="btn btn-ref" data-gen-agr="1" title="Generate Vendor &amp; Customer Agreement PDF (30/60/10)">📝 Create</button>'
              : (d.code === "work_completion_report"
                  ? '<button type="button" class="btn btn-ref" data-gen-wcr="1" title="Generate Work Completion Report PDF (No letterhead)">📝 Create</button>'
                  : (d.code === "installation_report_re"
                      ? '<button type="button" class="btn btn-ref" data-gen-ire="1" title="Generate Annexure-I Installation Report &amp; Proforma-A PDF (No letterhead)">📝 Create</button>'
                      : (d.code === "ci_annexure2_net_metering_app"
                          ? '<button type="button" class="btn btn-ref" data-gen-annx2="1" title="Generate Annexure-2 Net Metering Application Form PDF (No letterhead)">📝 Create</button>'
                          : "")))));
    const customBadge = d.isCustom
      ? ' <span class="pill" style="background:#fef9c3; color:#854d0e; font-size:9.5px;">Custom</span>'
      : "";
    const delPresetBtn = d.isCustom
      ? '<button type="button" class="btn btn-danger" data-del-preset="' + esc(d.code) + '" title="Remove custom preset document from checklist">Remove</button>'
      : "";
    return (
      '<tr class="' + (inactive ? "row-inactive" : "") + '">' +
        "<td><strong>" + esc(d.srNo) + "</strong></td>" +
        "<td><strong>" + esc(d.label) + "</strong>" + customBadge + (inactive ? ' <span class="meta">(Loan off)</span>' : "") + meta + rej + "</td>" +
        '<td><span class="pill ' + typeClass(d.type) + '">' + esc(d.type) + "</span></td>" +
        '<td><span class="pill ' + stClass(d.status) + '">' + esc(d.status || "Pending") + "</span></td>" +
        '<td><div class="actions">' + refBtn + tplBadge + "</div></td>" +
        '<td><div class="actions">' +
          genBtn +
          '<button type="button" class="btn btn-primary" data-up-code="' + esc(d.code) + '">' + (d.hasFile ? "↻ Replace" : "↑ Upload") + "</button>" +
          dlBtn + approveBtn + rejectBtn + delBtn + delPresetBtn +
        "</div></td>" +
      "</tr>"
    );
  }).join("");
}

function render() {
  const root = document.getElementById("appRoot");
  const tabsHtml = DATA.flats.length > 1
    ? '<div class="tabs">' + DATA.flats.map((f) =>
        '<button type="button" class="tab ' + (f.flatKey === DATA.activeFlatKey ? "active" : "") + '" data-flat-key="' + esc(f.flatKey) + '">' +
          esc(f.flatLabel) + " · " + esc(f.customerName) +
        "</button>"
      ).join("") + "</div>"
    : "";

  if (DATA.loading) {
    root.innerHTML = tabsHtml + '<div class="card">Loading site document checklist…</div>';
    bindTabClicks();
    return;
  }

  let banners = "";
  if (DATA.authRequired) {
    banners += '<div class="banner banner-warn"><strong>Vendor Session Required:</strong> Please sign out and sign in once so your session receives a secure document token.</div>';
  }
  if (DATA.migrationRequired) {
    banners += '<div class="banner banner-warn"><strong>Supabase Setup Needed:</strong> Run <code>database_schema_documents.sql</code> in the Supabase SQL Editor to create the document tables &amp; private <code>solar-site-documents</code> bucket (300 KB limit).</div>';
  }
  if (DATA.errorMessage) {
    banners += '<div class="banner banner-err">' + esc(DATA.errorMessage) + "</div>";
  }

  const link = DATA.link;
  const isLocked = Boolean(link?.is_locked);
  const isRevoked = Boolean(link?.is_revoked);
  const includeLoan = Boolean(link?.include_loan_docs);

  if (isLocked) {
    banners += '<div class="banner banner-ok"><strong>Site Complete &amp; Locked:</strong> Consumer upload link is locked. Click Unlock below to reopen uploads.</div>';
  }
  if (link?.archive_status === "pending_gdrive") {
    banners += '<div class="banner banner-warn"><strong>☁️ Queued for Google Drive Archive:</strong> Lead is marked Finished. The VPS archiver (<code>scripts/gdrive_solar_docs_archiver.cjs</code>) will move all files to <code>' + esc(link.gdrive_folder_path || "gdrive://Solar_Site_Documents/...") + '</code> and remove Supabase copies after verifying integrity.</div>';
  } else if (link?.archive_status === "archived") {
    banners += '<div class="banner banner-ok"><strong>☁️ Archived to Google Drive:</strong> Files have been moved from Supabase to <code>' + esc(link.gdrive_folder_path || "gdrive://Solar_Site_Documents/...") + '</code>.</div>';
  } else if (link?.archive_status === "error") {
    banners += '<div class="banner banner-err"><strong>Google Drive Archive Error:</strong> Some files could not be moved and remain safely in Supabase. Click Finish &amp; Move to Drive to retry.</div>';
  }
  if (isRevoked) {
    banners += '<div class="banner banner-err"><strong>Link Revoked:</strong> The consumer cannot access this link until you Restore or Regenerate it.</div>';
  }

  const stats = DATA.stats || { total: 17, submitted: 0, approved: 0, rejected: 0, pending: 17, progressPct: 0 };
  const isCommercial = DATA.docMode === "commercial" || !DATA.isSubsidyMode;
  const allDocs = Array.isArray(DATA.checklist) ? DATA.checklist : [];
  const coreDocs = allDocs.filter((d) => d.group === "core_site");
  const commercialDocs = allDocs.filter((d) => d.group === "commercial_site");
  const subsidyDocs = allDocs.filter((d) => d.group === "subsidy_disbursal");
  const loanDocs = allDocs.filter((d) => d.group === "loan_application");
  const customDocs = allDocs.filter((d) => d.group === "custom_additional");
  const sharedSummary = subsidyDocs.map((d) => esc(d.label) + ": <strong>" + esc(d.status) + "</strong>").join(" · ");

  const addPresetHtml = addPresetDrawerOpen
    ? '<div class="tpl-drawer" style="background:#f8fafc; border:1px solid #cbd5e1;">' +
        '<div class="section-title"><span>+ Add Document to Preset Checklist</span><button type="button" class="btn" id="closeAddPresetBtn">Close</button></div>' +
        '<div style="display:grid; grid-template-columns:1.5fr 1fr 1fr; gap:8px; margin-bottom:8px;">' +
          '<input type="text" id="presetLabelInput" class="link-input" placeholder="Document name (e.g. Structural Stability Certificate)" />' +
          '<select id="presetCategoryInput" class="link-input" style="font-family:inherit;">' +
            '<option value="' + (isCommercial ? "commercial" : "residential") + '">' + (isCommercial ? "Commercial/Industrial" : "Residential") + '</option>' +
            '<option value="' + (isCommercial ? "residential" : "commercial") + '">' + (isCommercial ? "Residential" : "Commercial/Industrial") + '</option>' +
            '<option value="both">Both Presets</option>' +
          '</select>' +
          '<select id="presetTypeInput" class="link-input" style="font-family:inherit;">' +
            '<option value="Consumer">Consumer (Shows in Upload Link)</option>' +
            '<option value="Vendor">Vendor (Internal only)</option>' +
            '<option value="Discom">Discom (Internal only)</option>' +
          '</select>' +
        '</div>' +
        '<div style="display:grid; grid-template-columns:1.3fr 1fr auto; gap:8px;">' +
          '<input type="text" id="presetDescInput" class="link-input" placeholder="Short description (optional)" />' +
          '<input type="url" id="presetRefInput" class="link-input" placeholder="Reference link https://... (optional)" />' +
          '<button type="button" class="btn btn-primary" id="submitAddPresetBtn">+ Save Preset</button>' +
        '</div>' +
        '<div class="meta" style="margin-top:6px;">Tip: Documents tagged <strong>Consumer</strong> automatically appear on the consumer upload portal link for matching Residential / Commercial/Industrial sites.</div>' +
      '</div>'
    : "";

  const tplHtml = tplDrawerOpen
    ? '<div class="tpl-drawer">' +
        '<div class="section-title"><span>Reusable Blank Templates ("Format available") — Max 300 KB each</span><button type="button" class="btn" id="closeTplDrawerBtn">Close</button></div>' +
        DATA.templateDefs.map((t) =>
          '<div class="tpl-row">' +
            "<div><strong>" + esc(t.label) + '</strong><div class="meta">' + (t.uploaded ? esc(t.filename) + " (" + esc(t.sizeLabel || "") + ")" : "Not uploaded yet") + "</div></div>" +
            '<div class="actions">' +
              (t.referenceUrl ? '<a class="btn btn-ref" href="' + esc(t.referenceUrl) + '" target="_blank" rel="noopener noreferrer">↗ Drive Ref</a>' : "") +
              (t.uploaded ? '<button type="button" class="btn" data-tpl-dl="' + esc(t.code) + '">↓ Download</button>' : "") +
              '<button type="button" class="btn btn-primary" data-tpl-up="' + esc(t.code) + '">' + (t.uploaded ? "↻ Replace" : "↑ Upload Template") + "</button>" +
              (t.uploaded ? '<button type="button" class="btn btn-danger" data-tpl-del="' + esc(t.code) + '">🗑</button>' : "") +
            "</div>" +
          "</div>"
        ).join("") +
      "</div>"
    : "";

  const linkControls = link
    ? '<div class="link-row">' +
        '<input type="text" class="link-input" id="consumerLinkInput" readonly value="' + esc(DATA.consumerLinkUrl) + '" />' +
        '<button type="button" class="btn btn-primary" id="copyLinkBtn">📋 Copy Link</button>' +
        (DATA.waUrl ? '<a class="btn btn-wa" href="' + esc(DATA.waUrl) + '" target="_blank" rel="noopener noreferrer">💬 WhatsApp</a>' : "") +
        '<button type="button" class="btn" id="regenLinkBtn" title="Invalidate old link and generate a new token">↻ Regenerate</button>' +
        '<button type="button" class="btn ' + (isRevoked ? "btn-approve" : "btn-danger") + '" id="revokeLinkBtn">' + (isRevoked ? "Restore Link" : "Revoke") + "</button>" +
        '<button type="button" class="btn ' + (isLocked ? "btn-warn" : "btn-approve") + '" id="lockLinkBtn">' + (isLocked ? "🔓 Unlock Site" : "✓ Mark Complete & Lock") + "</button>" +
        (link.archive_status !== "archived"
          ? '<button type="button" class="btn btn-primary" id="finishArchiveBtn" title="Verify all payments &amp; docs are complete, mark lead Finished, and move docs from Supabase to Google Drive" style="background:#0f766e;">🏁 Finish &amp; Move to Drive</button>'
          : "") +
      "</div>" +
      '<div class="link-row" style="margin-top:8px; justify-content:space-between;">' +
        '<div style="display:flex; flex-wrap:wrap; align-items:center; gap:12px;">' +
          '<span class="meta" style="color:#0f766e; font-weight:700;">🔓 Passwordless secure link</span>' +
          '<button type="button" class="btn ' + (DATA.isSubsidyMode ? "btn-approve" : "btn-warn") + '" id="subsidyToggleBtn" title="Click to switch preset &amp; Google Drive folder between Residential and Commercial/Industrial">' +
            (DATA.isSubsidyMode ? "🏠 Residential" : "🏭 Commercial/Industrial") +
          "</button>" +
          '<span class="meta">Drive folder: <strong>' + (DATA.isSubsidyMode ? "Residential" : "Commercial/Industrial") + " / " + esc(DATA.driveFolderPreview || "") + "</strong></span>" +
          (DATA.isSubsidyMode ? '<label class="toggle-lbl"><input type="checkbox" id="loanToggle" ' + (includeLoan ? "checked" : "") + " /> Include Loan Application Docs</label>" : "") +
        "</div>" +
        '<div class="actions">' +
          '<button type="button" class="btn btn-primary" id="toggleAddPresetBtn">+ Add Document</button>' +
          '<button type="button" class="btn" id="toggleTplBtn">📁 Blank Templates</button>' +
          '<button type="button" class="btn" id="zipBtn">↓ Download All ZIP</button>' +
          '<button type="button" class="btn btn-ref" id="syncDriveBtn" title="2-way sync with Google Drive folder">↻ Sync Drive</button>' +
          '<button type="button" class="btn" id="refreshBtn">↻ Refresh</button>' +
        "</div>" +
      "</div>"
    : '<div class="meta">Link will be created once connected to Supabase.</div>';

  root.innerHTML =
    tabsHtml +
    banners +
    '<div class="card">' +
      '<div class="kpis">' +
        '<div class="kpi"><div class="kpi-val">' + esc(stats.total) + '</div><div class="kpi-lbl">Active Docs</div></div>' +
        '<div class="kpi"><div class="kpi-val" style="color:#1d4ed8;">' + esc(stats.submitted) + '</div><div class="kpi-lbl">Uploaded</div></div>' +
        '<div class="kpi"><div class="kpi-val" style="color:#15803d;">' + esc(stats.approved) + '</div><div class="kpi-lbl">Approved</div></div>' +
        '<div class="kpi"><div class="kpi-val" style="color:#b91c1c;">' + esc(stats.rejected) + '</div><div class="kpi-lbl">Rejected</div></div>' +
        '<div class="kpi"><div class="kpi-val">' + esc(stats.progressPct) + '%</div><div class="kpi-lbl">Progress</div></div>' +
      "</div>" +
      '<div class="prog-track"><div class="prog-fill" style="width:' + esc(stats.progressPct) + '%"></div></div>' +
      linkControls +
    "</div>" +
    tplHtml +
    addPresetHtml +
    (isCommercial
      ? '<div class="card">' +
          '<div class="section-title"><span>1. Commercial / Industrial Solar Processing Documents (' + esc(commercialDocs.length) + ' Documents)</span><span class="meta">Max 300 KB · PDF / JPG / PNG / WEBP · Overwrite latest</span></div>' +
          "<table><thead><tr><th>#</th><th>Document</th><th>Type</th><th>Status</th><th>Reference / Format</th><th>Actions</th></tr></thead><tbody>" +
            renderRows(commercialDocs, false) +
          "</tbody></table>" +
        "</div>"
      : '<div class="card">' +
          '<div class="section-title"><span>1. Residential Solar Site Processing Documents (' + esc(coreDocs.length) + ' Documents)</span><span class="meta">Max 300 KB · PDF / JPG / PNG / WEBP · Overwrite latest</span></div>' +
          "<table><thead><tr><th>#</th><th>Document</th><th>Type</th><th>Status</th><th>Reference / Format</th><th>Actions</th></tr></thead><tbody>" +
            renderRows(coreDocs, false) +
          "</tbody></table>" +
        "</div>" +
        '<div class="card">' +
          '<div class="section-title"><span>2. For Subsidy Disbursal (Consumer Required)</span><span class="meta">Shared with Loan Application</span></div>' +
          "<table><thead><tr><th>#</th><th>Document</th><th>Type</th><th>Status</th><th>Ref</th><th>Actions</th></tr></thead><tbody>" +
            renderRows(subsidyDocs, false) +
          "</tbody></table>" +
        "</div>" +
        '<div class="card">' +
          '<div class="section-title"><span>3. For Application With Loan</span><span class="meta">' + (includeLoan ? "Active for this flat" : "Turn on Loan toggle above to require") + "</span></div>" +
          '<div class="banner" style="background:#f0f9ff; border:1px dashed #7dd3fc; color:#0c4a6e;">Also required for Loan (reused from Section 2 — no duplicate upload): ' + sharedSummary + "</div>" +
          "<table><thead><tr><th>#</th><th>Document</th><th>Type</th><th>Status</th><th>Ref</th><th>Actions</th></tr></thead><tbody>" +
            renderRows(loanDocs, true) +
          "</tbody></table>" +
        "</div>") +
    (customDocs.length > 0
      ? '<div class="card">' +
          '<div class="section-title"><span>Additional Preset Documents (' + esc(customDocs.length) + ')</span><span class="meta">Consumer-tagged docs appear automatically in the consumer upload link</span></div>' +
          "<table><thead><tr><th>#</th><th>Document</th><th>Type</th><th>Status</th><th>Ref</th><th>Actions</th></tr></thead><tbody>" +
            renderRows(customDocs, false) +
          "</tbody></table>" +
        "</div>"
      : "") +
    (Array.isArray(DATA.unmatchedDriveFiles) && DATA.unmatchedDriveFiles.length > 0
      ? '<div class="card">' +
          '<div class="section-title"><span>☁️ Additional Files Found on Google Drive</span><span class="meta">Synced live from customer folder</span></div>' +
          '<table><thead><tr><th>File Name</th><th>Size</th><th>Link</th></tr></thead><tbody>' +
            DATA.unmatchedDriveFiles.map((f) =>
              '<tr><td><strong>' + esc(f.name) + '</strong></td><td>' + fmtBytes(f.sizeBytes || 0) + '</td><td><a class="btn btn-ref" href="' + esc(f.webViewLink) + '" target="_blank" rel="noopener noreferrer">↗ Open on Drive</a></td></tr>'
            ).join("") +
          '</tbody></table>' +
        '</div>'
      : "");

  bindEvents();
}

function bindTabClicks() {
  document.querySelectorAll("[data-flat-key]").forEach((btn) => {
    btn.addEventListener("click", () => post({ op: "switch_flat", flatKey: btn.getAttribute("data-flat-key") }));
  });
}

function bindEvents() {
  bindTabClicks();
  const copyBtn = document.getElementById("copyLinkBtn");
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      const val = document.getElementById("consumerLinkInput").value;
      try { await navigator.clipboard.writeText(val); } catch (_) {
        const inp = document.getElementById("consumerLinkInput");
        inp.select();
        try { document.execCommand("copy"); } catch (__) {}
      }
      toast("✓ Unique consumer link copied!");
    });
  }
  const regenBtn = document.getElementById("regenLinkBtn");
  if (regenBtn) regenBtn.addEventListener("click", () => {
    if (confirm("Generate a new unique link? The previous link will stop working immediately.")) {
      post({ op: "regenerate_link" });
    }
  });
  const revokeBtn = document.getElementById("revokeLinkBtn");
  if (revokeBtn) revokeBtn.addEventListener("click", () => post({ op: "revoke_link", revoked: !DATA.link?.is_revoked }));
  const lockBtn = document.getElementById("lockLinkBtn");
  if (lockBtn) lockBtn.addEventListener("click", () => post({ op: "set_lock", locked: !DATA.link?.is_locked }));
  const finishBtn = document.getElementById("finishArchiveBtn");
  if (finishBtn) finishBtn.addEventListener("click", () => {
    if (confirm("Mark this CRM lead as Finished and move all documents from Supabase to Google Drive? (Checks that all payments and documents are complete first.)")) {
      post({ op: "finish_and_archive" });
    }
  });
  const editPasscodeBtn = document.getElementById("editPasscodeBtn");
  if (editPasscodeBtn) editPasscodeBtn.addEventListener("click", () => {
    const val = prompt("Enter a simple passcode for this customer (e.g. ROHAN-1186 or A101-1186):", DATA.effectivePasscode || "");
    if (val !== null && val.trim()) post({ op: "update_access_code", accessCode: val.trim() });
  });
  const loanToggle = document.getElementById("loanToggle");
  if (loanToggle) loanToggle.addEventListener("change", (e) => post({ op: "toggle_loan_docs", includeLoanDocs: e.target.checked }));
  const subsidyToggleBtn = document.getElementById("subsidyToggleBtn");
  if (subsidyToggleBtn) subsidyToggleBtn.addEventListener("click", () => {
    const nextVal = !DATA.isSubsidyMode;
    toast("Switching preset & Drive folder to " + (nextVal ? "Residential" : "Commercial/Industrial") + "…");
    post({ op: "toggle_subsidy_mode", isSubsidy: nextVal });
  });
  const toggleAddPresetBtn = document.getElementById("toggleAddPresetBtn");
  if (toggleAddPresetBtn) toggleAddPresetBtn.addEventListener("click", () => { addPresetDrawerOpen = !addPresetDrawerOpen; render(); });
  const closeAddPresetBtn = document.getElementById("closeAddPresetBtn");
  if (closeAddPresetBtn) closeAddPresetBtn.addEventListener("click", () => { addPresetDrawerOpen = false; render(); });
  const submitAddPresetBtn = document.getElementById("submitAddPresetBtn");
  if (submitAddPresetBtn) submitAddPresetBtn.addEventListener("click", () => {
    const label = (document.getElementById("presetLabelInput")?.value || "").trim();
    const category = document.getElementById("presetCategoryInput")?.value || (DATA.isSubsidyMode ? "residential" : "commercial");
    const type = document.getElementById("presetTypeInput")?.value || "Consumer";
    const description = (document.getElementById("presetDescInput")?.value || "").trim();
    const referenceUrl = (document.getElementById("presetRefInput")?.value || "").trim();
    if (!label) { toast("Please enter a document name."); return; }
    submitAddPresetBtn.disabled = true;
    addPresetDrawerOpen = false;
    post({ op: "add_preset", label, category, type, description, referenceUrl });
  });
  document.querySelectorAll("[data-del-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (confirm("Remove this custom preset document from the checklist? Existing uploaded files stay on Drive.")) {
        post({ op: "delete_preset", docCode: btn.getAttribute("data-del-preset") });
      }
    });
  });
  const zipBtn = document.getElementById("zipBtn");
  if (zipBtn) zipBtn.addEventListener("click", () => post({ op: "download_zip" }));
  const syncDriveBtn = document.getElementById("syncDriveBtn");
  if (syncDriveBtn) syncDriveBtn.addEventListener("click", () => {
    toast("Syncing with Google Drive…");
    post({ op: "sync_drive" });
  });
  const refreshBtn = document.getElementById("refreshBtn");
  if (refreshBtn) refreshBtn.addEventListener("click", () => post({ op: "refresh" }));
  const toggleTplBtn = document.getElementById("toggleTplBtn");
  if (toggleTplBtn) toggleTplBtn.addEventListener("click", () => { tplDrawerOpen = !tplDrawerOpen; render(); });
  const closeTplBtn = document.getElementById("closeTplDrawerBtn");
  if (closeTplBtn) closeTplBtn.addEventListener("click", () => { tplDrawerOpen = false; render(); });

  document.querySelectorAll("[data-gen-dcr]").forEach((btn) => {
    btn.addEventListener("click", () => post({ op: "generate_dcr" }));
  });
  document.querySelectorAll("[data-gen-quo]").forEach((btn) => {
    btn.addEventListener("click", () => post({ op: "generate_quotation" }));
  });
  document.querySelectorAll("[data-gen-agr]").forEach((btn) => {
    btn.addEventListener("click", () => post({ op: "generate_agreement" }));
  });
  document.querySelectorAll("[data-gen-wcr]").forEach((btn) => {
    btn.addEventListener("click", () => post({ op: "generate_wcr" }));
  });
  document.querySelectorAll("[data-gen-ire]").forEach((btn) => {
    btn.addEventListener("click", () => post({ op: "generate_ire" }));
  });
  document.querySelectorAll("[data-gen-annx2]").forEach((btn) => {
    btn.addEventListener("click", () => post({ op: "generate_annx2" }));
  });
  document.querySelectorAll("[data-up-code]").forEach((btn) => {
    btn.addEventListener("click", () => {
      pendingDocCode = btn.getAttribute("data-up-code") || "";
      const inp = document.getElementById("docFileInput");
      inp.value = "";
      inp.click();
    });
  });
  document.querySelectorAll("[data-dl-code]").forEach((btn) => {
    btn.addEventListener("click", () => post({ op: "download", docCode: btn.getAttribute("data-dl-code") }));
  });
  document.querySelectorAll("[data-approve-code]").forEach((btn) => {
    btn.addEventListener("click", () => post({ op: "review", docCode: btn.getAttribute("data-approve-code"), status: "Approved" }));
  });
  document.querySelectorAll("[data-reject-code]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = btn.getAttribute("data-reject-code");
      const reason = prompt("Reason for rejecting this document (shown to consumer to re-upload):");
      if (reason && reason.trim()) {
        post({ op: "review", docCode: code, status: "Rejected", rejectionReason: reason.trim() });
      }
    });
  });
  document.querySelectorAll("[data-del-code]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (confirm("Delete this uploaded document permanently?")) {
        post({ op: "delete", docCode: btn.getAttribute("data-del-code") });
      }
    });
  });
  document.querySelectorAll("[data-tpl-up]").forEach((btn) => {
    btn.addEventListener("click", () => {
      pendingTplCode = btn.getAttribute("data-tpl-up") || "";
      const inp = document.getElementById("tplFileInput");
      inp.value = "";
      inp.click();
    });
  });
  document.querySelectorAll("[data-tpl-dl]").forEach((btn) => {
    btn.addEventListener("click", () => post({ op: "download_template", docCode: btn.getAttribute("data-tpl-dl") }));
  });
  document.querySelectorAll("[data-tpl-del]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (confirm("Delete this reusable blank template?")) {
        post({ op: "delete_template", docCode: btn.getAttribute("data-tpl-del") });
      }
    });
  });
}

document.getElementById("docFileInput").addEventListener("change", async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file || !pendingDocCode) return;
  if (file.size > DATA.maxBytes) {
    toast("File too large (" + fmtBytes(file.size) + "). Max allowed is 300 KB.");
    return;
  }
  try {
    const fileBase64 = await fileToBase64(file);
    toast("Uploading " + file.name + "…");
    post({ op: "upload", docCode: pendingDocCode, filename: file.name, mimeType: file.type, fileBase64 });
  } catch (_) {
    toast("Could not read file.");
  }
});

document.getElementById("tplFileInput").addEventListener("change", async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file || !pendingTplCode) return;
  if (file.size > DATA.maxBytes) {
    toast("Template too large (" + fmtBytes(file.size) + "). Max allowed is 300 KB.");
    return;
  }
  try {
    const fileBase64 = await fileToBase64(file);
    toast("Uploading template…");
    post({ op: "upload_template", docCode: pendingTplCode, filename: file.name, mimeType: file.type, fileBase64 });
  } catch (_) {
    toast("Could not read template file.");
  }
});

render();
</script>
</body>
</html>`;
}
