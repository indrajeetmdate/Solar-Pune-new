import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import os from "node:os";
import {
  MAX_DOCUMENT_BYTES,
  STORAGE_BUCKET,
  CORE_SITE_DOCUMENTS,
  SUBSIDY_DISBURSAL_DOCUMENTS,
  LOAN_APPLICATION_DOCUMENTS,
  DOCUMENT_CATALOG,
  COMMERCIAL_SITE_DOCUMENTS,
  TEMPLATE_DOC_CODES,
  getCatalogForMode,
  getConsumerVisibleDocuments,
  validateUploadFile,
  buildStandardizedFilename,
  computeChecklistStats,
  computeConsumerChecklistStats,
  isConsumerVisibleDoc,
  isResidentialMeterCategory,
  matchDriveFileToDocCode,
  checkLeadPaymentsComplete,
  generateDefaultAccessCode,
  normalizeAccessCode,
  buildWhatsAppShareUrl,
  buildZipUint8Array,
} from "../src/documentCatalog.js";
import {
  calculateQuotation306010,
  buildQuotationDocHtml,
  buildQuotationDocPdf,
} from "../src/quotationDocGenerator.js";
import {
  formatOrdinalDay,
  buildVendorAgreementHtml,
  buildVendorAgreementPdf,
} from "../src/vendorAgreementGenerator.js";
import {
  extractProposalSpecsForDocument,
  extractInverterMake,
} from "../src/proposalDocSpecs.js";
import {
  buildWorkCompletionReportHtml,
  buildWorkCompletionReportPdf,
} from "../src/workCompletionReportGenerator.js";
import {
  buildInstallationReportHtml,
  buildInstallationReportPdf,
} from "../src/installationReportGenerator.js";
import {
  defaultRegistrationFeeText,
  buildAnnexure2Html,
  buildAnnexure2Pdf,
} from "../src/annexure2AppGenerator.js";
import { jsPDF } from "jspdf";
import {
  parseBulkSerials,
  computeTotalModuleKw,
  formatPlantKw,
  buildDcrDeclarationHtml,
  buildDcrDeclarationPdf,
} from "../src/dcrDeclarationGenerator.js";
import {
  encodeGDriveRef,
  parseGDriveRef,
  buildGDriveCustomerFolderName,
  resolveGDriveRootFolderId,
} from "../api/_gdriveApi.js";
import { CRM_STATUS_MAP, getLeadSubsidyFlag } from "../src/crm.js";
import { archiveLeadDocumentsToGDrive } from "../api/_gdriveArchiver.js";
import {
  buildLeadDocumentFlats,
  buildDocumentTrackerIframeHtml,
} from "../src/documentTrackerView.js";
import {
  createVendorToken,
  verifyVendorToken,
  formatDocsSupabaseError,
  isMissingColumnError,
} from "../api/_docsSecurity.js";
import { createDocumentsHandler } from "../api/documents.js";
import { createPublicDocsHandler } from "../api/public-docs.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

// Minimal in-memory Supabase mock covering tables + storage bucket used by both API handlers
function createMockSupabase() {
  const tables = {
    solar_document_links: [],
    solar_site_documents: [],
    solar_document_templates: [],
  };
  const storageFiles = new Map(); // path -> Buffer
  const removedPaths = [];
  let seq = 1;

  function applyFilters(rows, filters) {
    return rows.filter((row) => filters.every((f) => row[f.col] === f.val));
  }

  function makeQuery(tableName) {
    const filters = [];
    let action = "select";
    let payload = null;
    let onConflict = null;
    let sortCol = null;
    let sortAsc = true;

    const api = {
      select() { return api; },
      eq(col, val) { filters.push({ col, val }); return api; },
      order(col, opts = {}) { sortCol = col; sortAsc = opts.ascending !== false; return api; },
      insert(rows) { action = "insert"; payload = rows; return api; },
      update(vals) { action = "update"; payload = vals; return api; },
      upsert(vals, opts = {}) { action = "upsert"; payload = vals; onConflict = opts.onConflict || null; return api; },
      delete() { action = "delete"; return api; },
      async maybeSingle() {
        const res = await exec();
        if (res.error) return res;
        return { data: Array.isArray(res.data) ? (res.data[0] || null) : res.data, error: null };
      },
      async single() {
        const res = await exec();
        if (res.error) return res;
        const item = Array.isArray(res.data) ? res.data[0] : res.data;
        if (!item) return { data: null, error: { message: "No row found" } };
        return { data: item, error: null };
      },
      then(resolve, reject) {
        return exec().then(resolve, reject);
      },
    };

    async function exec() {
      const store = tables[tableName];
      if (!store) return { data: null, error: { code: "42P01", message: `relation "${tableName}" does not exist` } };

      if (action === "select") {
        let rows = applyFilters(store, filters).map((r) => ({ ...r }));
        if (sortCol) {
          rows.sort((a, b) => {
            const av = String(a[sortCol] || "");
            const bv = String(b[sortCol] || "");
            return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
          });
        }
        return { data: rows, error: null };
      }
      if (action === "insert") {
        const inserted = payload.map((item) => {
          const row = {
            id: item.id || `uuid-${seq++}`,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            failed_attempts: 0,
            ...item,
          };
          store.push(row);
          return { ...row };
        });
        return { data: inserted, error: null };
      }
      if (action === "update") {
        const matched = applyFilters(store, filters);
        matched.forEach((row) => Object.assign(row, payload));
        return { data: matched.map((r) => ({ ...r })), error: null };
      }
      if (action === "upsert") {
        const keys = onConflict ? onConflict.split(",").map((k) => k.trim()) : ["id"];
        const existing = store.find((r) => keys.every((k) => r[k] === payload[k]));
        if (existing) {
          Object.assign(existing, payload);
          return { data: [{ ...existing }], error: null };
        }
        const row = { id: `uuid-${seq++}`, created_at: new Date().toISOString(), ...payload };
        store.push(row);
        return { data: [{ ...row }], error: null };
      }
      if (action === "delete") {
        const matched = new Set(applyFilters(store, filters));
        tables[tableName] = store.filter((r) => !matched.has(r));
        return { data: [], error: null };
      }
      return { data: null, error: null };
    }
    return api;
  }

  return {
    tables,
    storageFiles,
    removedPaths,
    from: (t) => makeQuery(t),
    storage: {
      from(bucket) {
        assert.equal(bucket, STORAGE_BUCKET, "Must always target private solar-site-documents bucket");
        return {
          async upload(storagePath, buffer) {
            storageFiles.set(storagePath, Buffer.from(buffer));
            return { data: { path: storagePath }, error: null };
          },
          async remove(paths) {
            for (const p of paths) {
              removedPaths.push(p);
              storageFiles.delete(p);
            }
            return { data: paths, error: null };
          },
          async createSignedUrl(storagePath, ttl, opts) {
            if (!storageFiles.has(storagePath)) return { data: null, error: { message: "Object not found" } };
            return {
              data: { signedUrl: `https://supabase.cnergy.co.in/storage/v1/object/sign/${bucket}/${storagePath}?ttl=${ttl}&dl=${encodeURIComponent(opts?.download || "")}` },
              error: null,
            };
          },
          async download(storagePath) {
            const buf = storageFiles.get(storagePath);
            if (!buf) return { data: null, error: { message: "Not found" } };
            return { data: new Blob([buf]), error: null };
          },
        };
      },
    },
  };
}

function createMockRes() {
  const headers = {};
  const res = {
    statusCode: 200,
    body: null,
    headers,
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    status(code) { res.statusCode = code; return res; },
    json(data) { res.body = data; return res; },
    send(data) { res.body = data; return res; },
    end() { return res; },
  };
  return res;
}

const SAMPLE_PDF_BUF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const SAMPLE_PDF_B64 = `data:application/pdf;base64,${SAMPLE_PDF_BUF.toString("base64")}`;

test("Solar Site Document Tracking System Suite", async (t) => {
  await t.test("1. Exact 16 core documents (incl. WCR & Installation Report), Drive reference links, subsidy & loan groups", () => {
    assert.equal(CORE_SITE_DOCUMENTS.length, 16, "Must have all 16 core residential solar site documents");
    assert.equal(SUBSIDY_DISBURSAL_DOCUMENTS.length, 3, "Must have 3 subsidy disbursal consumer docs");
    assert.equal(LOAN_APPLICATION_DOCUMENTS.length, 2, "Must have 2 additional loan-only docs (Aadhaar/PAN/Bank reused)");
    assert.equal(DOCUMENT_CATALOG.length, 21);
    assert.deepEqual(TEMPLATE_DOC_CODES, [
      "dcr_declaration",
      "vendor_customer_agreement",
      "quotation_document",
      "work_completion_report",
      "installation_report_re",
      "ci_annexure2_net_metering_app",
    ]);

    const expectedRefs = [
      "https://drive.google.com/open?id=1ePJxYNq8IYtBF04bLp711QAPsjszfEA1&usp=drive_copy",
      "https://drive.google.com/open?id=1EggPcC5VKvBUEvDSUq-TQUog0weIQirM&usp=drive_copy",
      "https://drive.google.com/open?id=1NpcnEQO_UfYCkPrh28CmSGm82NkQiRAL&usp=drive_copy",
      "https://drive.google.com/open?id=1lZkv_EDxg91H1zQVYgASoHZB1LZr0et1&usp=drive_copy",
      "https://drive.google.com/open?id=1zjHcK2DYeVWZX3CV3WZNagfVuszdkKFj&usp=drive_copy",
      "https://drive.google.com/open?id=1VCnfS-NWsC4_5gBRU45G16rrEj7GHTGQ&usp=drive_copy",
      "https://drive.google.com/open?id=1gQOp1ut4WB0bncd0hBG_XURVxFAKp0DB&usp=drive_copy",
      "https://drive.google.com/open?id=1tvMjhANdiS3wm79vxQyiknFpBzw62Pwl&usp=drive_copy",
      "https://drive.google.com/open?id=1Ea4NxcZq_YGKDy2qliHmzFijDNb_1jFc&usp=drive_copy",
      "https://drive.google.com/open?id=1jicQ9NEy45BgHSlIzut4GB26Ixnb51dS&usp=drive_copy",
      "https://drive.google.com/open?id=11rRVv4ualMEG0JIwDhdr_AxFAS4n2_-e&usp=drive_copy",
      "https://drive.google.com/open?id=1YPgw2UPIHzsQCDeVecbfggoit6Pa8dVP&usp=drive_copy",
      "https://drive.google.com/open?id=1Oq5e7Tf1vy-TtZy_aK1EaJJ69My4e6tN&usp=drive_copy",
      "https://drive.google.com/open?id=1Mv7LS7tOHaMjib9UTMeh3b_1CJUtL8qh&usp=drive_copy",
    ];
    CORE_SITE_DOCUMENTS.forEach((doc, idx) => {
      assert.equal(doc.srNo, idx + 1);
      if (idx < expectedRefs.length) {
        assert.equal(doc.referenceUrl, expectedRefs[idx], `Reference URL mismatch for ${doc.label}`);
      }
    });

    const consumerCore = CORE_SITE_DOCUMENTS.filter((d) => d.consumerCanUpload).map((d) => d.code);
    assert.deepEqual(consumerCore, ["etoken", "application_acknowledgement", "net_metering_agreement", "electricity_bill"]);
    assert.deepEqual(
      SUBSIDY_DISBURSAL_DOCUMENTS.map((d) => d.label),
      ["Aadhaar Card", "Pan Card", "Bank Account Details (Subsidy Disbursal)"]
    );
    assert.deepEqual(
      LOAN_APPLICATION_DOCUMENTS.map((d) => d.label),
      ["Property Tax Receipt", "3 Year IT Return"]
    );
  });

  await t.test("2. Strict 1 MB cap, MIME/magic-bytes check, auto-rename & ZIP builder", () => {
    assert.equal(MAX_DOCUMENT_BYTES, 1024 * 1024);

    // Reject 1 MB + 1 byte
    const tooBig = validateUploadFile({ filename: "bill.pdf", mimeType: "application/pdf", sizeBytes: MAX_DOCUMENT_BYTES + 1 });
    assert.equal(tooBig.valid, false);
    assert.match(tooBig.error, /1 MB/);

    // Accept exact 1 MB
    const exactLimit = validateUploadFile({ filename: "bill.pdf", mimeType: "application/pdf", sizeBytes: MAX_DOCUMENT_BYTES });
    assert.equal(exactLimit.valid, true);

    // Reject disguised executable claiming .pdf
    const fakePdf = Buffer.from("MZ\x90\x00not a real pdf");
    const fakeCheck = validateUploadFile({ filename: "evil.pdf", mimeType: "application/pdf", sizeBytes: fakePdf.length, bytes: fakePdf });
    assert.equal(fakeCheck.valid, false);

    // Accept real PDF magic bytes
    const realCheck = validateUploadFile({ filename: "bill.pdf", mimeType: "application/pdf", sizeBytes: SAMPLE_PDF_BUF.length, bytes: SAMPLE_PDF_BUF });
    assert.equal(realCheck.valid, true);
    assert.equal(realCheck.mimeType, "application/pdf");

    // Standardized filename
    const renamed = buildStandardizedFilename({
      flatKey: "A-101",
      docCode: "etoken",
      mimeType: "application/pdf",
      filename: "14696159_e_token_3.pdf",
      date: new Date("2026-12-31T00:00:00Z"),
    });
    assert.equal(renamed, "A_101_EToken_20261231.pdf");

    // Stats with loan off vs on
    assert.equal(computeChecklistStats([], false).total, 19);
    assert.equal(computeChecklistStats([], true).total, 21);

    // WhatsApp share URL includes passcode
    const wa = buildWhatsAppShareUrl({
      phone: "9822012345",
      customerName: "Amit Kulkarni",
      flatLabel: "Flat 101",
      linkUrl: "https://solarcalculator.cnergy.co.in/docs-upload.html?token=abc",
      passcode: "101-1186",
      includeLoanDocs: true,
    });
    assert.ok(wa.startsWith("https://wa.me/919822012345?text="));
    assert.ok(decodeURIComponent(wa).includes("Passcode: 101-1186"));
    assert.ok(decodeURIComponent(wa).includes("Property Tax Receipt"));

    // ZIP builder produces valid PK header and EOCD signature
    const zip = buildZipUint8Array([
      { name: "A_101_EToken_20261231.pdf", data: SAMPLE_PDF_BUF },
      { name: "A_101_Aadhaar_Card_20261231.pdf", data: SAMPLE_PDF_BUF },
    ]);
    assert.equal(zip[0], 0x50);
    assert.equal(zip[1], 0x4b);
    assert.equal(zip[2], 0x03);
    assert.equal(zip[3], 0x04);
    assert.ok(zip.length > SAMPLE_PDF_BUF.length * 2 + 50);
  });

  await t.test("3. Vendor & Consumer API end-to-end (auth, last-4 gate, 1 MB cap, overwrite, approve/reject, ZIP, templates)", async () => {
    const mockDb = createMockSupabase();
    const vendorHandler = createDocumentsHandler({ getSupabase: () => mockDb });
    const publicHandler = createPublicDocsHandler({ getSupabase: () => mockDb });

    const vendorToken = createVendorToken({ username: "indrajeet.date@cnergy.co.in", name: "Indrajeet Date", role: "admin" });
    assert.ok(verifyVendorToken(vendorToken));

    // Reject unauthenticated vendor request
    const unauthRes = createMockRes();
    await vendorHandler({ method: "GET", query: { action: "get_site", leadId: "lead-1" }, headers: {} }, unauthRes);
    assert.equal(unauthRes.statusCode, 401);

    // Ensure unique link for Flat 101
    const linkRes = createMockRes();
    await vendorHandler({
      method: "POST",
      headers: { "x-vendor-token": vendorToken },
      body: {
        action: "ensure_link",
        leadId: "lead-bldg-1",
        flatKey: "101",
        flatLabel: "Flat 101",
        customerName: "Sneha Joshi",
        phone: "9822098765",
        proposalSerialNo: "DC/2026-27/PROP-1201",
        includeLoanDocs: true,
      },
    }, linkRes);
    assert.equal(linkRes.statusCode, 200);
    assert.equal(linkRes.body.success, true);
    const linkToken = linkRes.body.link.token;
    assert.ok(linkToken.length >= 24, "Token must be high-entropy");
    assert.equal(linkRes.body.link.phone_last4, "8765");

    // Passwordless mode: status reports requiresVerification: false and invalid token is still 404
    const invalidRes = createMockRes();
    await publicHandler({ method: "GET", query: { action: "checklist", token: "invalid_token_1234567890" }, headers: {} }, invalidRes);
    assert.equal(invalidRes.statusCode, 404);

    const statusRes = createMockRes();
    await publicHandler({ method: "GET", query: { action: "status", token: linkToken }, headers: {} }, statusRes);
    assert.equal(statusRes.statusCode, 200);
    assert.equal(statusRes.body.requiresVerification, false);

    // Direct checklist access with valid 192-bit URL token (no password needed!)
    // Consumer portal MUST ONLY show consumer-uploaded, non-system-generated docs (6 with loan, 4 without)
    const directChecklist = createMockRes();
    await publicHandler({ method: "GET", query: { action: "checklist", token: linkToken }, headers: {} }, directChecklist);
    assert.equal(directChecklist.statusCode, 200);
    assert.deepEqual(
      directChecklist.body.checklist.map((d) => d.code),
      ["electricity_bill", "aadhaar_card", "pan_card", "bank_account_details", "property_tax_receipt", "it_return_3yr"]
    );
    assert.equal(directChecklist.body.checklist[0].referenceUrl, CORE_SITE_DOCUMENTS[3].referenceUrl);
    assert.equal(computeConsumerChecklistStats([], false).total, 4);
    assert.equal(computeConsumerChecklistStats([], true).total, 6);
    assert.equal(isConsumerVisibleDoc(CORE_SITE_DOCUMENTS[0], true), false, "EToken (System Generated) must be hidden from consumer");
    assert.equal(isConsumerVisibleDoc(CORE_SITE_DOCUMENTS[1], true), false, "Application Acknowledgement must be hidden");
    assert.equal(isConsumerVisibleDoc(CORE_SITE_DOCUMENTS[2], true), false, "Net Metering Agreement must be hidden");
    assert.equal(isConsumerVisibleDoc(CORE_SITE_DOCUMENTS[13], true), false, "Feasibility Document (Discom) must be hidden");
    const sessionToken = "";

    // Consumer CANNOT upload Vendor or System Generated doc
    const blockedUp = createMockRes();
    await publicHandler({
      method: "POST",
      headers: { "x-docs-session": sessionToken },
      body: { action: "upload", token: linkToken, docCode: "dcr_declaration", filename: "dcr.pdf", mimeType: "application/pdf", fileBase64: SAMPLE_PDF_B64 },
    }, blockedUp);
    assert.equal(blockedUp.statusCode, 403);

    const blockedSysGen = createMockRes();
    await publicHandler({
      method: "POST",
      headers: { "x-docs-session": sessionToken },
      body: { action: "upload", token: linkToken, docCode: "etoken", filename: "etoken.pdf", mimeType: "application/pdf", fileBase64: SAMPLE_PDF_B64 },
    }, blockedSysGen);
    assert.equal(blockedSysGen.statusCode, 403);

    // Consumer CANNOT upload file > 1 MB
    const bigBuf = Buffer.alloc(MAX_DOCUMENT_BYTES + 100, 0x41);
    bigBuf.set(Buffer.from("%PDF-1.4"), 0);
    const bigUp = createMockRes();
    await publicHandler({
      method: "POST",
      headers: { "x-docs-session": sessionToken },
      body: { action: "upload", token: linkToken, docCode: "electricity_bill", filename: "huge.pdf", mimeType: "application/pdf", fileBase64: bigBuf.toString("base64") },
    }, bigUp);
    assert.equal(bigUp.statusCode, 400);
    assert.match(bigUp.body.error, /1 MB/);

    // Consumer uploads Electricity Bill (<= 1 MB), Aadhaar & 3 Year IT Return
    for (const code of ["electricity_bill", "aadhaar_card", "it_return_3yr"]) {
      const upRes = createMockRes();
      await publicHandler({
        method: "POST",
        headers: { "x-docs-session": sessionToken },
        body: { action: "upload", token: linkToken, docCode: code, filename: `${code}.pdf`, mimeType: "application/pdf", fileBase64: SAMPLE_PDF_B64 },
      }, upRes);
      assert.equal(upRes.statusCode, 200, `Upload failed for ${code}: ${upRes.body?.error}`);
      assert.equal(upRes.body.document.status, "Uploaded");
    }

    // Vendor uploads Quotation & Photo of Solar PV Plant
    for (const code of ["quotation_document", "photo_solar_pv_plant"]) {
      const vUp = createMockRes();
      await vendorHandler({
        method: "POST",
        headers: { "x-vendor-token": vendorToken },
        body: { action: "upload", leadId: "lead-bldg-1", flatKey: "101", docCode: code, filename: `${code}.pdf`, mimeType: "application/pdf", fileBase64: SAMPLE_PDF_B64 },
      }, vUp);
      assert.equal(vUp.statusCode, 200);
    }

    // Consumer CAN download their own uploaded Electricity Bill, CANNOT download Vendor/Discom/System Generated docs
    const dlOk = createMockRes();
    await publicHandler({ method: "GET", query: { action: "download", token: linkToken, docCode: "electricity_bill" }, headers: { "x-docs-session": sessionToken } }, dlOk);
    assert.equal(dlOk.statusCode, 200);
    assert.ok(dlOk.body.url.includes("sign/solar-site-documents"));

    const dlVendorBlocked = createMockRes();
    await publicHandler({ method: "GET", query: { action: "download", token: linkToken, docCode: "quotation_document" }, headers: { "x-docs-session": sessionToken } }, dlVendorBlocked);
    assert.equal(dlVendorBlocked.statusCode, 403);

    const dlDenied = createMockRes();
    await publicHandler({ method: "GET", query: { action: "download", token: linkToken, docCode: "photo_solar_pv_plant" }, headers: { "x-docs-session": sessionToken } }, dlDenied);
    assert.equal(dlDenied.statusCode, 403);

    // Vendor rejects Electricity Bill with reason -> consumer sees reason
    const rejRes = createMockRes();
    await vendorHandler({
      method: "POST",
      headers: { "x-vendor-token": vendorToken },
      body: { action: "review", leadId: "lead-bldg-1", flatKey: "101", docCode: "electricity_bill", status: "Rejected", rejectionReason: "Blurry scan" },
    }, rejRes);
    assert.equal(rejRes.statusCode, 200);
    assert.equal(rejRes.body.document.status, "Rejected");

    const checkAfterRej = createMockRes();
    await publicHandler({ method: "GET", query: { action: "checklist", token: linkToken }, headers: { "x-docs-session": sessionToken } }, checkAfterRej);
    const billItem = checkAfterRej.body.checklist.find((d) => d.code === "electricity_bill");
    assert.equal(billItem.status, "Rejected");
    assert.equal(billItem.rejectionReason, "Blurry scan");

    // Verify Google Drive ref encoding/decoding roundtrip
    const encoded = encodeGDriveRef({
      fileId: "1abcXYZ_fileId",
      webViewLink: "https://drive.google.com/file/d/1abcXYZ_fileId/view",
      folderPath: "gdrive://Solar_Site_Documents/PROP_1201/101/file.pdf",
    });
    const parsed = parseGDriveRef(encoded);
    assert.equal(parsed.fileId, "1abcXYZ_fileId");
    assert.equal(parsed.webViewLink, "https://drive.google.com/file/d/1abcXYZ_fileId/view");
    assert.equal(parsed.folderPath, "gdrive://Solar_Site_Documents/PROP_1201/101/file.pdf");

    // Verify exact Google Drive folder naming scheme & Subsidy / Non-Subsidy root routing
    assert.equal(
      buildGDriveCustomerFolderName({ customerName: "Vikas Panse", consumerNumber: "170018204897" }),
      "Vikas Panse 170018204897"
    );
    assert.equal(
      buildGDriveCustomerFolderName({ customerName: "Milind Date", consumerNumber: "160260022510" }),
      "Milind Date 160260022510"
    );
    assert.equal(
      buildGDriveCustomerFolderName({ customerName: "Vikas Panse", consumerNumber: "" }),
      "Vikas Panse"
    );
    const prevSub = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID_SUBSIDY;
    const prevNonSub = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID_NON_SUBSIDY;
    process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID_SUBSIDY = "SUB_FOLDER_ID_123";
    process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID_NON_SUBSIDY = "NONSUB_FOLDER_ID_456";
    try {
      assert.equal(resolveGDriveRootFolderId(true), "SUB_FOLDER_ID_123");
      assert.equal(resolveGDriveRootFolderId(false), "NONSUB_FOLDER_ID_456");
    } finally {
      if (prevSub === undefined) delete process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID_SUBSIDY;
      else process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID_SUBSIDY = prevSub;
      if (prevNonSub === undefined) delete process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID_NON_SUBSIDY;
      else process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID_NON_SUBSIDY = prevNonSub;
    }

    // Vendor uploads & downloads blank template
    const tplUp = createMockRes();
    await vendorHandler({
      method: "POST",
      headers: { "x-vendor-token": vendorToken },
      body: { action: "upload_template", docCode: "dcr_declaration", filename: "dcr_blank.pdf", mimeType: "application/pdf", fileBase64: SAMPLE_PDF_B64 },
    }, tplUp);
    assert.equal(tplUp.statusCode, 200);

    // Vendor downloads ZIP archive of all uploaded docs
    const zipRes = createMockRes();
    await vendorHandler({
      method: "GET",
      query: { action: "download_zip", leadId: "lead-bldg-1", flatKey: "101" },
      headers: { "x-vendor-token": vendorToken },
    }, zipRes);
    assert.equal(zipRes.statusCode, 200);
    assert.equal(zipRes.headers["content-type"], "application/zip");
    assert.equal(zipRes.body[0], 0x50);
    assert.equal(zipRes.body[1], 0x4b);

    // Auto-lock blocks further consumer uploads
    const lockRes = createMockRes();
    await vendorHandler({
      method: "POST",
      headers: { "x-vendor-token": vendorToken },
      body: { action: "set_lock", leadId: "lead-bldg-1", flatKey: "101", locked: true },
    }, lockRes);
    assert.equal(lockRes.statusCode, 200);

    const lockedUp = createMockRes();
    await publicHandler({
      method: "POST",
      headers: { "x-docs-session": sessionToken },
      body: { action: "upload", token: linkToken, docCode: "electricity_bill", filename: "reupload.pdf", mimeType: "application/pdf", fileBase64: SAMPLE_PDF_B64 },
    }, lockedUp);
    assert.equal(lockedUp.statusCode, 403);
    assert.equal(lockedUp.body.isLocked, true);
  });

  await t.test("4. Multi-flat scoping, iframe JS syntax & consumer portal HTML syntax", () => {
    const flats = buildLeadDocumentFlats(
      { id: "lead-soc", customer_name: "Heights CHS", mobile_number: "9822001122" },
      {
        stateData: {
          proposalMode: "multi_building",
          buildingFlats: [
            { flatNo: "A-101", customerName: "Patil", mobile: "9822001111" },
            { flatNo: "A-102", customerName: "Desai", mobile: "9822002222" },
          ],
        },
      }
    );
    assert.equal(flats.length, 2);
    assert.equal(flats[0].flatKey, "A-101");
    assert.equal(flats[0].phoneLast4, "1111");
    assert.equal(flats[1].flatKey, "A-102");
    assert.equal(flats[1].phoneLast4, "2222");

    const iframeHtml = buildDocumentTrackerIframeHtml({
      lead: { id: "lead-soc", customer_name: "Heights CHS", proposal_serial_no: "DC/2026-27/PROP-1300" },
      flats,
      activeFlatKey: "A-101",
      link: { token: "abcdefghijklmnopqrstuvwxyz123456", phone_last4: "1111", include_loan_docs: true, is_locked: false, is_revoked: false },
      checklist: DOCUMENT_CATALOG.map((d) => ({ ...d, active: true, status: "Pending", hasFile: false })),
      stats: computeChecklistStats([], true),
    });
    const iframeScriptMatch = iframeHtml.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(iframeScriptMatch, "Vendor docs iframe must include inline script");
    assert.doesNotThrow(() => new Function(iframeScriptMatch[1]), "Vendor docs iframe script must be valid JS");
    assert.ok(iframeHtml.includes("A-101") && iframeHtml.includes("A-102"), "Iframe must render per-flat tabs");
    assert.ok(iframeHtml.includes("Property Tax Receipt"), "Iframe must show Loan Application docs");
    assert.ok(iframeHtml.includes("1ePJxYNq8IYtBF04bLp711QAPsjszfEA1"), "Iframe must include Google Drive ref links");

    // Verify standalone consumer portal HTML & inline script
    const consumerHtml = fs.readFileSync(path.join(projectRoot, "docs-upload.html"), "utf-8");
    const consumerDom = new JSDOM(consumerHtml);
    assert.ok(consumerDom.window.document.getElementById("verifyForm"), "Consumer portal must have last-4 verification form");
    assert.ok(consumerDom.window.document.getElementById("subsidyDocsList"), "Consumer portal must have Subsidy Disbursal section");
    assert.ok(consumerDom.window.document.getElementById("loanDocsList"), "Consumer portal must have Loan Application section");
    const consumerScriptMatch = consumerHtml.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(consumerScriptMatch, "Consumer portal must include inline script");
    assert.doesNotThrow(() => new Function(consumerScriptMatch[1]), "Consumer portal script must be valid JS");

    // Verify index.html has crmDocumentTrackerDialog
    const indexHtml = fs.readFileSync(path.join(projectRoot, "index.html"), "utf-8");
    assert.ok(indexHtml.includes('id="crmDocumentTrackerDialog"'));
    assert.ok(indexHtml.includes('id="crmDocumentTrackerIframe"'));

    // Verify Lead Manager & Docs Tracker Subsidy / Non-Subsidy toggle markers & flag reading
    assert.equal(getLeadSubsidyFlag({ notes: [] }, true), true);
    assert.equal(getLeadSubsidyFlag({ notes: [{ type: "subsidy_flag_meta", isSubsidy: false }] }, true), false);
    assert.equal(getLeadSubsidyFlag({ notes: [{ type: "subsidy_flag_meta", isSubsidy: true }] }, false), true);
    assert.ok(iframeHtml.includes("subsidyToggleBtn"));
    assert.ok(iframeHtml.includes("syncDriveBtn"));

    // Verify 2-way Google Drive filename matcher
    assert.equal(matchDriveFileToDocCode("A_101_EToken_20261231.pdf"), "etoken");
    assert.equal(matchDriveFileToDocCode("Aadhaar_Card_scan.jpg"), "aadhaar_card");
    assert.equal(matchDriveFileToDocCode("Adobe_Scan_Electricity_Bill.pdf"), "electricity_bill");
    assert.equal(matchDriveFileToDocCode("Meter Testing Certificate.pdf"), "meter_installation_certificate");
    assert.equal(matchDriveFileToDocCode("Property tax receipt 2026.pdf"), "property_tax_receipt");
    assert.equal(matchDriveFileToDocCode("3 Year ITR.pdf"), "it_return_3yr");
    assert.equal(matchDriveFileToDocCode("random_unmatched_note.txt"), null);

    // Verify homeLandingBanner is hidden and Add Docs shortcut + picker exist
    const indexHtmlCheck = fs.readFileSync(path.join(projectRoot, "index.html"), "utf-8");
    assert.ok(indexHtmlCheck.includes('id="homeLandingBanner" class="home-landing-banner" style="display: none;"'));
    assert.ok(indexHtmlCheck.includes('id="crmAddDocsShortcutBtn"'));
    assert.ok(indexHtmlCheck.includes('id="crmQuickDocsPickerDialog"'));

    // Verify Won-only Docs button in src/app.js
    const appJs = fs.readFileSync(path.join(projectRoot, "src/app.js"), "utf-8");
    assert.ok(appJs.includes("crm-docs-tracker-btn"));
    assert.ok(appJs.includes("crm-subsidy-toggle-btn"));
    assert.ok(appJs.includes("📄 Docs"));
  });

  await t.test("5. Finished CRM flag, payment/doc readiness gate & Supabase -> Google Drive archival", async () => {
    assert.ok(CRM_STATUS_MAP.finished, "CRM_STATUS_MAP must include 'finished' status");
    assert.equal(CRM_STATUS_MAP.finished.label, "Finished / Archived");

    // Payment completeness checks
    const payRows = [
      { rowKey: "flat:101", flatNo: "101", phase1Amount: 30000, phase2Amount: 60000, phase3Amount: 10000 },
      { rowKey: "flat:102", flatNo: "102", phase1Amount: 30000, phase2Amount: 60000, phase3Amount: 10000 },
    ];
    const partialCheck = checkLeadPaymentsComplete(payRows, {
      "flat:101": { p1Received: 30000, p2Received: 60000, p3Received: 10000 },
      "flat:102": { p1Received: 30000, p2Received: 30000, p3Received: 0 },
    });
    assert.equal(partialCheck.complete, false);
    assert.equal(partialCheck.pendingAmount, 40000);

    const paidCheck = checkLeadPaymentsComplete(payRows, {
      "flat:101": { p1Received: 30000, p2Received: 60000, p3Received: 10000 },
      "flat:102": { p1Received: 30000, p2Received: 60000, p3Received: 10000 },
    });
    assert.equal(paidCheck.complete, true);
    assert.equal(paidCheck.pendingAmount, 0);

    // Build mock DB with all 17 non-loan docs uploaded for lead-fin
    const mockDb = createMockSupabase();
    const vendorToken = createVendorToken({ username: "indrajeet.date@cnergy.co.in", name: "Indrajeet Date", role: "admin" });
    const tempDriveRoot = path.join(os.tmpdir(), `solar_gdrive_test_${Date.now()}`);
    const vendorHandler = createDocumentsHandler({
      getSupabase: () => mockDb,
      archiverOptions: { gdriveRoot: tempDriveRoot },
    });

    // Ensure link
    const lr = createMockRes();
    await vendorHandler({
      method: "POST",
      headers: { "x-vendor-token": vendorToken },
      body: {
        action: "ensure_link",
        leadId: "lead-fin",
        flatKey: "MAIN",
        customerName: "Rohan Kale",
        phone: "9822055555",
        proposalSerialNo: "DC/2026-27/PROP-1400",
        includeLoanDocs: false,
      },
    }, lr);
    assert.equal(lr.statusCode, 200);

    // Readiness must be FALSE when docs are missing
    const notReady = createMockRes();
    await vendorHandler({
      method: "GET",
      query: { action: "readiness", leadId: "lead-fin" },
      headers: { "x-vendor-token": vendorToken },
    }, notReady);
    assert.equal(notReady.body.ready, false);
    assert.equal(notReady.body.incompleteFlats[0].pending, 19);

    // Upload all 19 required non-loan docs
    const activeDefs = DOCUMENT_CATALOG.filter((d) => d.group !== "loan_application");
    for (const def of activeDefs) {
      const up = createMockRes();
      await vendorHandler({
        method: "POST",
        headers: { "x-vendor-token": vendorToken },
        body: {
          action: "upload",
          leadId: "lead-fin",
          flatKey: "MAIN",
          docCode: def.code,
          filename: `${def.code}.pdf`,
          mimeType: "application/pdf",
          fileBase64: SAMPLE_PDF_B64,
        },
      }, up);
      assert.equal(up.statusCode, 200, `Upload failed for ${def.code}`);
    }

    // Readiness must now be TRUE
    const readyRes = createMockRes();
    await vendorHandler({
      method: "GET",
      query: { action: "readiness", leadId: "lead-fin" },
      headers: { "x-vendor-token": vendorToken },
    }, readyRes);
    assert.equal(readyRes.body.ready, true);

    // Queued mode when /mnt/gdrive is absent keeps files safely in Supabase
    const queueRes = await archiveLeadDocumentsToGDrive({
      supabase: mockDb,
      leadId: "lead-fin",
      lead: { id: "lead-fin", customer_name: "Rohan Kale", proposal_serial_no: "DC/2026-27/PROP-1400" },
      forceQueueOnly: true,
    });
    assert.equal(queueRes.mode, "queued");
    assert.equal(queueRes.archiveStatus, "pending_gdrive");
    assert.equal(mockDb.storageFiles.size, 19, "Supabase files must stay intact when queued");

    // Direct move copies to Drive, verifies byte size, updates DB, and deletes Supabase copies
    try {
      const archRes = createMockRes();
      await vendorHandler({
        method: "POST",
        headers: { "x-vendor-token": vendorToken },
        body: {
          action: "archive_to_gdrive",
          leadId: "lead-fin",
          lead: { id: "lead-fin", customer_name: "Rohan Kale", proposal_serial_no: "DC/2026-27/PROP-1400" },
        },
      }, archRes);
      assert.equal(archRes.statusCode, 200);
      assert.equal(archRes.body.mode, "direct");
      assert.equal(archRes.body.archiveStatus, "archived");
      assert.equal(archRes.body.movedCount, 19);
      assert.equal(mockDb.storageFiles.size, 0, "Supabase copies must be removed after verified Drive write");

      // Check archived file exists on Drive with exact size
      const archivedRows = mockDb.tables.solar_site_documents;
      assert.ok(archivedRows.every((r) => r.storage_backend === "gdrive" && !r.storage_path && r.gdrive_path.startsWith("gdrive://Solar_Site_Documents/")));
      const rel = archivedRows[0].gdrive_path.replace("gdrive://Solar_Site_Documents/", "");
      const onDisk = fs.statSync(path.join(tempDriveRoot, rel));
      assert.equal(onDisk.size, SAMPLE_PDF_BUF.length);

      // Download endpoint reports archived Google Drive location cleanly
      const dlArch = createMockRes();
      await vendorHandler({
        method: "GET",
        query: { action: "download", leadId: "lead-fin", flatKey: "MAIN", docCode: "etoken" },
        headers: { "x-vendor-token": vendorToken },
      }, dlArch);
      assert.equal(dlArch.statusCode, 200);
      assert.equal(dlArch.body.archived, true);
      assert.equal(dlArch.body.storageBackend, "gdrive");
    } finally {
      fs.rmSync(tempDriveRoot, { recursive: true, force: true });
    }

    // UI markers
    const indexHtml = fs.readFileSync(path.join(projectRoot, "index.html"), "utf-8");
    assert.ok(indexHtml.includes('id="crmTabCountFinished"'));
    const appJs = fs.readFileSync(path.join(projectRoot, "src/app.js"), "utf-8");
    assert.ok(appJs.includes('lead.status === "won" || lead.status === "finished"'));

    // Regression: Invalid API key formatting names host without leaking any key
    const origUrl = process.env.SUPABASE_URL;
    process.env.SUPABASE_URL = "https://old-cloud-test.supabase.co";
    try {
      const msg = formatDocsSupabaseError({ message: "Invalid API key" });
      assert.ok(msg.includes("old-cloud-test.supabase.co"), "Must expose host for quick diagnosis");
      assert.ok(msg.includes("SUPABASE_URL_CNERGY"), "Must point admin to Cnergy env vars");
    } finally {
      if (origUrl === undefined) delete process.env.SUPABASE_URL;
      else process.env.SUPABASE_URL = origUrl;
    }
    assert.equal(isMissingColumnError({ code: "42703", message: "column foo does not exist" }), true);
    assert.equal(isMissingColumnError({ code: "PGRST204", message: "Could not find the 'access_code' column of 'solar_document_links' in the schema cache" }), true);
  });

  await t.test("6. DCR Declaration (Annexure-I) generator matches official format and stays < 300 KB", () => {
    const serials = parseBulkSerials("144GT152605095131\n144GT152605095130, 144GT152605095091\t144GT152604178564\n144GT152604178535\n144GT152605095133");
    assert.equal(serials.length, 6);

    const sampleDcr = {
      dated: "30.11.2026",
      applicationNo: "NP-MHSED26-14696159",
      applicationDate: "01-09-2026",
      consumerName: "SHRI DATE MILIND YASHWANT",
      consumerNumber: "160260022510",
      modules: serials.map((serial) => ({ capacityWp: 590, make: "Sova Solar Ltd.", serial })),
      inverters: [{ capacityKw: 4, make: "ENERTECH", serial: "6202605086" }],
      includeStamp: true,
    };

    assert.equal(computeTotalModuleKw(sampleDcr.modules), 3.54);
    assert.equal(formatPlantKw(3.54), "3.54KW");

    const html = buildDcrDeclarationHtml(sampleDcr);
    [
      "Annexure-I",
      "DATLION CNERGY PVT. LTD.",
      "Clean Energy Solutions",
      "U27201PN2025PTC243879",
      "datlioncnergy@gmail.com",
      "Mahadeo Nagar, Hingane",
      "Declaration by Empanelled Vendor",
      "Mission Director",
      "PM Surya Ghar: Muft Bijli Yojana",
      "Atal Akshay Urja Bhawan",
      "Lodi Road, New Delhi 110003",
      "NP-MHSED26-14696159 / 01-09-2026",
      "DATLION CNERGY PRIVATE LIMITED",
      "SHRI DATE MILIND YASHWANT",
      "160260022510",
      "144GT152605095131",
      "3.54KW",
      "ENERTECH",
      "6202605086",
      "Agneya Date",
      "Director",
      "DC_Stamp.png",
    ].forEach((phrase) => assert.ok(html.includes(phrase), `HTML missing required phrase: ${phrase}`));
    assert.ok(!html.includes("AC_sign.png"), "DCR HTML must NOT include AC_sign.png");

    const pdf = buildDcrDeclarationPdf(sampleDcr, jsPDF);
    const pdfBuf = Buffer.from(pdf.output("arraybuffer"));
    assert.equal(pdfBuf.subarray(0, 4).toString("utf8"), "%PDF");
    assert.ok(pdfBuf.length > 1000 && pdfBuf.length <= MAX_DOCUMENT_BYTES, `PDF must be <= 300 KB (got ${pdfBuf.length} bytes)`);

    const indexHtml = fs.readFileSync(path.join(projectRoot, "index.html"), "utf-8");
    assert.ok(indexHtml.includes('id="dcrGeneratorDialog"'));
    assert.ok(indexHtml.includes('id="dcrSaveToDriveBtn"'));
    const trackerSrc = fs.readFileSync(path.join(projectRoot, "src/documentTrackerView.js"), "utf-8");
    assert.ok(trackerSrc.includes("data-gen-dcr"));
    assert.ok(trackerSrc.includes("data-gen-quo"));
  });

  await t.test("7. Commercial Quotation Document generator uses 30/60/10 payment terms & stays < 300 KB", () => {
    const pay = calculateQuotation306010(220000);
    assert.deepEqual(pay, { total: 220000, phase1: 66000, phase2: 132000, phase3: 22000 });

    const sampleQuo = {
      date: "08-09-2026",
      signDate: "08.09.2026",
      customerName: "Shri Date Milind Yashwant",
      customerAddress: "SN. 32/2B, PL 4, Erandawana, Shramasaphalya Socy.,\nPune, Maharashtra - 411004",
      consumerNo: "160250022510",
      grossCost: 220000,
      subsidyAmount: 78000,
      panelMake: "Sova Solar",
      panelCount: 6,
      panelWp: 590,
      inverterPhaseLabel: "Single-Phase",
    };

    const html = buildQuotationDocHtml(sampleQuo);
    [
      "DATLION CNERGY PVT. LTD.",
      "COMMERCIAL QUOTATION FOR ROOFTOP SOLAR PV SYSTEM",
      "1. Project Overview &amp; Commercial Summary",
      "2. Technical Specifications of Major Equipment",
      "3. Payment Terms",
      "4. Terms &amp; Warranties",
      "30%",
      "60%",
      "10%",
      "66,000/-",
      "1,32,000/-",
      "22,000/-",
      "1,42,000/-",
      "3.54 kWp total (6 x 590 Wp)",
      "DC_Stamp.png",
      "For Datlion Cnergy Private Limited",
    ].forEach((phrase) => assert.ok(html.includes(phrase), `Quotation HTML missing: ${phrase}`));
    assert.ok(!html.includes("AC_sign.png"), "Quotation HTML must NOT include AC_sign.png");

    const pdf = buildQuotationDocPdf(sampleQuo, jsPDF);
    const pdfBuf = Buffer.from(pdf.output("arraybuffer"));
    assert.equal(pdfBuf.subarray(0, 4).toString("utf8"), "%PDF");
    assert.ok(pdfBuf.length > 1000 && pdfBuf.length <= MAX_DOCUMENT_BYTES, `Quotation PDF must be <= 300 KB (got ${pdfBuf.length})`);

    const indexHtml = fs.readFileSync(path.join(projectRoot, "index.html"), "utf-8");
    assert.ok(indexHtml.includes('id="quotationDocDialog"'));
    assert.ok(indexHtml.includes('id="quoSaveToDriveBtn"'));
  });

  await t.test("8. Vendor And Customer Agreement (Annexure 2) uses 30/60/10 terms & stays < 300 KB", () => {
    assert.equal(formatOrdinalDay(1), "1st");
    assert.equal(formatOrdinalDay(2), "2nd");
    assert.equal(formatOrdinalDay(3), "3rd");
    assert.equal(formatOrdinalDay(8), "8th");
    assert.equal(formatOrdinalDay(11), "11th");
    assert.equal(formatOrdinalDay(22), "22nd");

    const sampleAgr = {
      execDay: "8th",
      execMonth: "August",
      execYear: "2026",
      signDate: "08.09.2026",
      consumerName: "DATE MILIND YASHWANT",
      consumerAddress: "SN.32/2B; PL.4; ERANDAWANA; SHRAMASAPHALYA SOCY.; PUNE 411004",
      grossCost: 220000,
    };

    const html = buildVendorAgreementHtml(sampleAgr);
    [
      "Annexure 2",
      "DATLION CNERGY PVT. LTD.",
      "8th",
      "August",
      "2026",
      "DATE MILIND YASHWANT",
      "Performance Ratio (PR) of Plant must be 75%",
      "30%",
      "60%",
      "10%",
      "66,000/-",
      "1,32,000/-",
      "22,000/-",
      "First Party",
      "Second Party",
      "DC_Stamp.png",
    ].forEach((phrase) => assert.ok(html.includes(phrase), `Agreement HTML missing: ${phrase}`));
    assert.ok(!html.includes("AC_sign.png"), "Agreement HTML must NOT include AC_sign.png");

    const pdf = buildVendorAgreementPdf(sampleAgr, jsPDF);
    const pdfBuf = Buffer.from(pdf.output("arraybuffer"));
    assert.equal(pdfBuf.subarray(0, 4).toString("utf8"), "%PDF");
    assert.ok(pdfBuf.length > 1000 && pdfBuf.length <= MAX_DOCUMENT_BYTES, `Agreement PDF must be <= 300 KB (got ${pdfBuf.length})`);

    const indexHtml = fs.readFileSync(path.join(projectRoot, "index.html"), "utf-8");
    assert.ok(indexHtml.includes('id="vendorAgreementDialog"'));
    assert.ok(indexHtml.includes('id="agrSaveToDriveBtn"'));
    const trackerSrc = fs.readFileSync(path.join(projectRoot, "src/documentTrackerView.js"), "utf-8");
    assert.ok(trackerSrc.includes("data-gen-agr"));
  });

  await t.test("9. Saved proposal specs & per-flat gross amounts populate DCR, Quotation & Agreement", () => {
    // Inverter make extractor skips numeric capacity tokens
    assert.equal(extractInverterMake("4Kw Single Phase"), "ENERTECH");
    assert.equal(extractInverterMake("3.3Kw Single Phase"), "ENERTECH");
    assert.equal(extractInverterMake("Separate Inverters: 2 × 5Kw Three Phase"), "ENERTECH");
    assert.equal(extractInverterMake("FESTON 2.2 KW 1 PHASE MICRO INVERTER"), "FESTON");

    // 9a. Multi-building precomputed flat (exact user example: 4 panels of 600 Wp, gross Rs. 1,70,000)
    const precompProp = {
      proposal_serial_no: "DC/2026-27/PROP-1400",
      total_cost: 900000,
      state_data: {
        proposalMode: "multi_building",
        buildingData: {
          buildingName: "Akash Darshan Apartments",
          buildingAddress: "Karve Nagar, Pune",
          panelMake: "Waaree",
          panelWp: 600,
          summary: {
            panelWp: 600,
            panelMake: "Waaree",
            totalPanels: 16,
            totalCapacityKw: 9.6,
            totalGrossCost: 900000,
            totalSubsidies: 312000,
          },
          flatLedger: [
            {
              flatNo: "101",
              customerName: "Rohan Joshi",
              panels: 4,
              allocatedKw: 2.4,
              grossCost: 170000,
              subsidy: 66000,
              inverterRatingKw: 3,
              inverterPhase: "1-phase",
              inverterModel: "3kw Single Phase",
            },
            {
              flatNo: "102",
              customerName: "Meera Patil",
              panels: 12,
              allocatedKw: 7.2,
              grossCost: 730000,
              subsidy: 78000,
              inverterRatingKw: 8,
              inverterPhase: "3-phase",
              inverterModel: "8kw Three Phase",
            },
          ],
        },
        buildingFlats: [
          { flatNo: "101", customerName: "Rohan Joshi", consumerNumber: "160260099101" },
          { flatNo: "102", customerName: "Meera Patil", consumerNumber: "160260099102" },
        ],
      },
    };
    const flat101 = extractProposalSpecsForDocument({
      lead: { customer_name: "Akash Darshan Apartments", proposal_serial_no: "DC/2026-27/PROP-1400" },
      proposalObj: precompProp,
      flatKey: "101",
    });
    assert.equal(flat101.source, "multi_building_flat");
    assert.equal(flat101.panelCount, 4);
    assert.equal(flat101.panelWp, 600);
    assert.equal(flat101.capacityKw, 2.4);
    assert.equal(flat101.grossCost, 170000);
    assert.equal(flat101.subsidyAmount, 66000);
    assert.equal(flat101.netCost, 104000);
    assert.equal(flat101.panelMake, "Waaree");
    assert.equal(flat101.consumerNumber, "160260099101");
    assert.equal(flat101.inverterKw, 3);
    assert.equal(flat101.inverterMake, "ENERTECH");
    assert.ok(flat101.customerAddress.includes("Flat 101"));

    // Verify all 3 generated HTML docs reflect Flat 101 exact specs & 30/60/10 of 1,70,000
    const dcrHtml = buildDcrDeclarationHtml({
      consumerName: flat101.customerName,
      consumerNumber: flat101.consumerNumber,
      modules: Array.from({ length: flat101.panelCount }, () => ({ capacityWp: flat101.panelWp, make: flat101.panelMake, serial: "" })),
      inverters: [{ capacityKw: flat101.inverterKw, make: flat101.inverterMake, serial: "" }],
    });
    assert.ok(dcrHtml.includes("2.4KW"));
    assert.ok(dcrHtml.includes("Waaree"));

    const quoHtml = buildQuotationDocHtml({
      customerName: flat101.customerName,
      customerAddress: flat101.customerAddress,
      consumerNo: flat101.consumerNumber,
      capacityKw: flat101.capacityKw,
      panelCount: flat101.panelCount,
      panelWp: flat101.panelWp,
      panelMake: flat101.panelMake,
      grossCost: flat101.grossCost,
      subsidyAmount: flat101.subsidyAmount,
    });
    assert.ok(quoHtml.includes("4 x 600 Wp"));
    assert.ok(quoHtml.includes("1,70,000/-"));
    assert.ok(quoHtml.includes("51,000/-"));
    assert.ok(quoHtml.includes("1,02,000/-"));
    assert.ok(quoHtml.includes("17,000/-"));

    const agrHtml = buildVendorAgreementHtml({
      consumerName: flat101.customerName,
      consumerAddress: flat101.customerAddress,
      grossCost: flat101.grossCost,
    });
    assert.ok(agrHtml.includes("1,70,000/-"));
    assert.ok(agrHtml.includes("51,000/-"));
    assert.ok(agrHtml.includes("1,02,000/-"));
    assert.ok(agrHtml.includes("17,000/-"));

    // 9b. Raw saved Supabase multi-building state_data (NO buildingData saved!)
    const rawSavedMulti = {
      proposal_serial_no: "DC/2026-27/PROP-1401",
      total_cost: 500000,
      state_data: {
        proposalMode: "multi_building",
        buildingConfig: {
          buildingName: "Sunita Towers",
          buildingAddress: "Kothrud, Pune",
          panelMake: "Sova Solar Ltd.",
          panelType: "dcr",
          panelWp: 590,
          selectedPanelCategory: "C",
          structureType: "hotDip",
        },
        buildingFlats: [
          { flatNo: "A-201", customerName: "Anil Kulkarni", consumerNumber: "170011223344", monthlyUnits: 250, monthlyBill: 2600, sanctionedLoad: 3, phase: "1-phase", category: "LT-I", kwpOverride: 2.36 },
          { flatNo: "A-202", customerName: "Seema Rao", consumerNumber: "170011223355", monthlyUnits: 600, monthlyBill: 6800, sanctionedLoad: 5, phase: "1-phase", category: "LT-I" },
        ],
      },
    };
    const f201 = extractProposalSpecsForDocument({ proposalObj: rawSavedMulti, flatKey: "A-201" });
    const f202 = extractProposalSpecsForDocument({ proposalObj: rawSavedMulti, flatKey: "A-202" });
    assert.equal(f201.source, "multi_building_flat");
    assert.equal(f202.source, "multi_building_flat");
    assert.equal(f201.panelWp, 590);
    assert.equal(f201.panelCount, 4);
    assert.equal(f201.consumerNumber, "170011223344");
    assert.ok(f201.grossCost > 0 && f202.grossCost > f201.grossCost, `Expected Flat A-202 (${f202.grossCost}) > Flat A-201 (${f201.grossCost})`);

    // 9c. Raw saved Supabase single-customer state_data (NO state.estimates saved; total_cost holds netCost!)
    const rawSavedSingle = {
      proposal_serial_no: "DC/2026-27/PROP-1402",
      total_cost: 120000, // saved netCost after subsidy
      state_data: {
        proposalMode: "single",
        input: {
          customerName: "Milind Date",
          customerAddress: "Erandwana, Pune",
          consumerNumber: "160260022510",
          monthlyUnits: 350,
          monthlyBill: 3800,
          sanctionedLoad: 4,
          roofArea: 500,
          panelType: "dcr",
          panelMake: "Sova Solar Ltd.",
          panelWp: 590,
          selectedPanelCategory: "C",
          goal: "ongrid",
        },
        formValues: {
          panelMake: "Sova Solar Ltd.",
          panelWp: 590,
          panelType: "dcr",
        },
      },
    };
    const single = extractProposalSpecsForDocument({ proposalObj: rawSavedSingle, flatKey: "MAIN" });
    assert.equal(single.source, "single_proposal");
    assert.equal(single.panelWp, 590);
    assert.ok(single.panelCount >= 4 && single.panelCount <= 12);
    assert.ok(single.grossCost > 120000, `Expected recomputed grossCost (${single.grossCost}) > saved netCost (120000)`);
    assert.equal(single.netCost, Math.max(0, single.grossCost - single.subsidyAmount));
    assert.equal(single.consumerNumber, "160260022510");

    // Verify UI wiring in index.html & src/app.js
    const indexHtml = fs.readFileSync(path.join(projectRoot, "index.html"), "utf-8");
    const appSrc = fs.readFileSync(path.join(projectRoot, "src/app.js"), "utf-8");
    assert.ok(indexHtml.includes('id="dcrSourceBadge"'));
    assert.ok(indexHtml.includes('id="quoSourceBadge"'));
    assert.ok(indexHtml.includes('id="agrSourceBadge"'));
    assert.ok(appSrc.includes("extractProposalSpecsForDocument"));
  });

  await t.test("10. Non-Residential 12-doc catalog, Residential rename & custom presets sync to consumer link", async () => {
    // 10a. Non-Residential catalog has exact 12 docs; only 2 consumer-upload docs visible (Aadhaar & Electricity bill)
    assert.equal(COMMERCIAL_SITE_DOCUMENTS.length, 12);
    const ciConsumerDocs = getConsumerVisibleDocuments(false, "commercial");
    assert.equal(ciConsumerDocs.length, 2);
    assert.deepEqual(ciConsumerDocs.map((d) => d.code).sort(), ["aadhaar_card", "electricity_bill"]);
    assert.ok(!ciConsumerDocs.some((d) => d.code === "ci_sanction_letter")); // System Generated hidden
    assert.ok(!ciConsumerDocs.some((d) => d.code === "ci_annexure2_net_metering_app")); // Vendor hidden
    assert.ok(!ciConsumerDocs.some((d) => d.code === "net_metering_agreement")); // Vendor hidden

    // Verify all Commercial/Industrial Drive reference links & types
    const ciBySr = new Map(COMMERCIAL_SITE_DOCUMENTS.map((d) => [d.srNo, d]));
    assert.equal(ciBySr.get(2).referenceUrl, "https://drive.google.com/file/d/1oOJZJ5_PHqlwUvYQ4SN4eC89yo51qqRL/view?usp=drive_link");
    assert.equal(ciBySr.get(3).type, "Vendor");
    assert.equal(ciBySr.get(9).referenceUrl, "https://docs.google.com/document/d/1mxHVR9xFmTT_7jpwGorzyPHaJ7sH5_Ep/edit?usp=sharing&ouid=105673743385820335107&rtpof=true&sd=true");
    assert.equal(ciBySr.get(10).type, "Consumer");
    assert.equal(ciBySr.get(10).referenceUrl, "https://drive.google.com/file/d/1QJvv4NI6VdqhnBSvnKHENsopMg43cGQR/view?usp=drive_link");
    assert.equal(ciBySr.get(11).referenceUrl, "https://docs.google.com/document/d/11SAaQJPfMKj9F6-5huI70lXUlC0PqwpN/edit?usp=drive_link&ouid=105673743385820335107&rtpof=true&sd=true");
    assert.equal(ciBySr.get(12).referenceUrl, "https://docs.google.com/document/d/1vpy3Mkcmb4BFFFc5yHCZvbfxkgxJs_lF/edit?usp=drive_link&ouid=105673743385820335107&rtpof=true&sd=true");

    // 10b. Drive filename matching in Non-Residential mode
    assert.equal(matchDriveFileToDocCode("Annexure_2_Form.pdf", "commercial"), "ci_annexure2_net_metering_app");
    assert.equal(matchDriveFileToDocCode("Sanction_Letter.pdf", "commercial"), "ci_sanction_letter");
    assert.equal(matchDriveFileToDocCode("Generation_Meter_Testing_App.pdf", "commercial"), "ci_gen_meter_testing_app");

    // 10c. End-to-end custom preset creation: Consumer tag reflects in consumer upload link, Vendor/Discom hidden & blocked
    const db = createMockSupabase();
    db.tables.crm_leads = [
      { id: "lead-ci-1", customer_name: "Apex Factory Pvt Ltd", notes: [{ type: "subsidy_flag_meta", isSubsidy: false, updatedAt: new Date().toISOString() }] },
    ];
    const vendorHandler = createDocumentsHandler({ getSupabase: () => db });
    const publicHandler = createPublicDocsHandler({ getSupabase: () => db });
    const vendorToken = createVendorToken({ username: "admin", name: "Admin", role: "admin" });

    // Create site link for Commercial/Industrial lead
    const openRes = createMockRes();
    await vendorHandler({
      method: "POST",
      headers: { "x-vendor-token": vendorToken },
      body: { action: "open_site", leadId: "lead-ci-1", flatKey: "MAIN", customerName: "Apex Factory Pvt Ltd", isSubsidy: false },
    }, openRes);
    assert.equal(openRes.statusCode, 200);
    assert.equal(openRes.body.docMode, "commercial");
    assert.equal(openRes.body.checklist.length, 12);
    const linkToken = openRes.body.link.token;

    // Add custom preset tagged Consumer for Commercial/Industrial
    const addConsumerPreset = createMockRes();
    await vendorHandler({
      method: "POST",
      headers: { "x-vendor-token": vendorToken },
      body: {
        action: "add_preset",
        leadId: "lead-ci-1",
        flatKey: "MAIN",
        docMode: "commercial",
        label: "Fire Safety NOC",
        category: "commercial",
        type: "Consumer",
        description: "Upload fire safety clearance certificate",
      },
    }, addConsumerPreset);
    assert.equal(addConsumerPreset.statusCode, 200);
    const consumerPresetCode = addConsumerPreset.body.preset.code;
    assert.ok(addConsumerPreset.body.checklist.some((d) => d.code === consumerPresetCode && d.type === "Consumer"));

    // Add custom preset tagged Vendor for Both
    const addVendorPreset = createMockRes();
    await vendorHandler({
      method: "POST",
      headers: { "x-vendor-token": vendorToken },
      body: {
        action: "add_preset",
        leadId: "lead-ci-1",
        flatKey: "MAIN",
        docMode: "commercial",
        label: "Structural Stability Certificate",
        category: "both",
        type: "Vendor",
      },
    }, addVendorPreset);
    assert.equal(addVendorPreset.statusCode, 200);
    const vendorPresetCode = addVendorPreset.body.preset.code;
    assert.equal(addVendorPreset.body.checklist.length, 14);

    // Templates endpoint must NOT leak __custom_preset__: rows
    const tplRes = createMockRes();
    await vendorHandler({ method: "GET", query: { action: "list_templates" }, headers: { "x-vendor-token": vendorToken } }, tplRes);
    assert.equal(tplRes.body.templates.length, 0);

    // Consumer upload link sees Consumer custom preset (2 + 1 = 3), NOT Vendor custom preset!
    const pubCheck = createMockRes();
    await publicHandler({ method: "GET", query: { action: "checklist", token: linkToken } }, pubCheck);
    assert.equal(pubCheck.statusCode, 200);
    assert.equal(pubCheck.body.site.docMode, "commercial");
    assert.equal(pubCheck.body.checklist.length, 3);
    assert.ok(pubCheck.body.checklist.some((d) => d.code === consumerPresetCode));
    assert.ok(!pubCheck.body.checklist.some((d) => d.code === vendorPresetCode));

    // Consumer CAN upload the Consumer-tagged custom preset doc
    const upConsumerOk = createMockRes();
    await publicHandler({
      method: "POST",
      body: { action: "upload", token: linkToken, docCode: consumerPresetCode, filename: "fire_noc.pdf", mimeType: "application/pdf", fileBase64: SAMPLE_PDF_B64 },
    }, upConsumerOk);
    assert.equal(upConsumerOk.statusCode, 200);
    assert.equal(upConsumerOk.body.document.doc_code, consumerPresetCode);

    // Consumer CANNOT upload the Vendor-tagged custom preset doc (403)
    const upVendorBlocked = createMockRes();
    await publicHandler({
      method: "POST",
      body: { action: "upload", token: linkToken, docCode: vendorPresetCode, filename: "struct.pdf", mimeType: "application/pdf", fileBase64: SAMPLE_PDF_B64 },
    }, upVendorBlocked);
    assert.equal(upVendorBlocked.statusCode, 403);

    // Both-category Vendor preset also appears in Residential catalog
    assert.ok(getCatalogForMode("residential", addVendorPreset.body.customPresets).some((d) => d.code === vendorPresetCode));

    // Delete custom preset removes it cleanly
    const delRes = createMockRes();
    await vendorHandler({
      method: "POST",
      headers: { "x-vendor-token": vendorToken },
      body: { action: "delete_preset", leadId: "lead-ci-1", flatKey: "MAIN", docMode: "commercial", docCode: consumerPresetCode },
    }, delRes);
    assert.equal(delRes.statusCode, 200);
    assert.ok(!delRes.body.checklist.some((d) => d.code === consumerPresetCode));

    // Verify Residential / Commercial/Industrial rename & + Add Document UI exist
    const trackerHtml = buildDocumentTrackerIframeHtml({
      lead: { id: "lead-ci-1", customer_name: "Apex Factory Pvt Ltd" },
      flats: [{ flatKey: "MAIN", flatLabel: "Primary Site", customerName: "Apex Factory Pvt Ltd", isSubsidy: false }],
      checklist: delRes.body.checklist,
      stats: delRes.body.stats,
      link: openRes.body.link,
    });
    assert.ok(trackerHtml.includes("Commercial/Industrial"));
    assert.ok(trackerHtml.includes("+ Add Document"));
  });

  await t.test("11. Work Completion Report & Annexure-I Installation Report (plain format, no letterhead, < 300 KB)", () => {
    const wcrData = {
      consumerName: "SHRI PRAKASH GANESH GAVANDE",
      consumerNumber: "170144039958",
      siteAddress: "SECT NO 28 PL NO 355 NIGDI PCNTDA PUNE, MAHARASHTRA 411044",
      sanctionNumber: "4676 / PRADHIKARAN S/DN / 88248372",
      sanctionedCapacityKw: 5,
      systemCapacityKw: 5,
      panelMake: "WAREE SOLAR",
      panelWp: 615,
      panelCount: 8,
      inverterMakeModel: "SOLAR EDGE",
      inverterRatingKw: 5,
      inverterCapacityKw: 5,
      warrantyDetails: "15 + 18 Years",
      mfgYear: "2025",
      aadhaarNumber: "3427 1842 4176",
    };
    const wcrHtml = buildWorkCompletionReportHtml(wcrData);
    [
      "Work Completion Report for Solar Power Plant",
      "Specification of the Modules",
      "PCU",
      "Earthing and Protections",
      "DATLION CNERGY PRIVATE LIMITED",
      "SHRI PRAKASH GANESH GAVANDE",
      "170144039958",
      "08",
      "Guarantee Certificate Undertaking to be submitted by VENDOR",
      "Upload Xerox of AADHAR CARD",
      "HERE SHOULD BE SELF ATTESTED",
      "BY CONSUMER",
      "3427 1842 4176",
      "DC_Stamp.png",
    ].forEach((phrase) => assert.ok(wcrHtml.includes(phrase), `WCR HTML missing: ${phrase}`));
    assert.ok(!wcrHtml.includes("Clean Energy Solutions"), "WCR must NOT include company letterhead");
    assert.ok(!wcrHtml.includes("AC_sign.png"), "WCR must NOT include AC_sign.png");
    assert.ok(!wcrHtml.includes("Rays Solar Power"), "WCR must replace third-party vendor name");

    const wcrPdf = buildWorkCompletionReportPdf(wcrData, jsPDF);
    const wcrBuf = Buffer.from(wcrPdf.output("arraybuffer"));
    assert.equal(wcrBuf.subarray(0, 4).toString("utf8"), "%PDF");
    assert.equal(wcrPdf.getNumberOfPages(), 2);
    assert.ok(wcrBuf.length > 1000 && wcrBuf.length <= MAX_DOCUMENT_BYTES, `WCR PDF must be <= 300 KB (got ${wcrBuf.length})`);

    const ireData = {
      consumerName: "SHRI DATE MILIND YASHWANT",
      consumerNumber: "160260022510",
      mobileNumber: "9422000067",
      emailAddress: "milindydate@gmail.com",
      installationAddress: "SN.32/2B,PL.4,ERANDAWANA, SHRAMASAPHALYA SOCY., PUNE,411004",
      sanctionedCapacityKw: 3.54,
      rooftopKw: 3.54,
      groundKw: 0,
      installationDate: "04-12-2026",
      inverterDetails: "Enertech Solar Hybrid PCU",
      inverterCapacityKw: 4,
      panelMake: "SOVA SOLAR",
      panelCount: 6,
      panelWp: 590,
    };
    const ireHtml = buildInstallationReportHtml(ireData);
    [
      "Renewable Energy Generating System",
      "Annexure-I",
      "(Commissioning Report for RE System)",
      "SHRI DATE MILIND YASHWANT",
      "160260022510",
      "3.540 Kw",
      "SolarPV Details",
      "Signature of Consumer",
      "Proforma-A",
      "COMMISSIONING REPORT (PROVISIONAL) FOR GRID CONNECTED SOLAR",
      "Signature of the beneficiary",
      "Signature of the agency with name, seal and date",
      "Signature of the MSEDCL Officer",
      "DC_Stamp.png",
    ].forEach((phrase) => assert.ok(ireHtml.includes(phrase), `IRE HTML missing: ${phrase}`));
    assert.ok(!ireHtml.includes("Clean Energy Solutions"), "IRE must NOT include company letterhead");
    assert.ok(!ireHtml.includes("AC_sign.png"), "IRE must NOT include AC_sign.png");

    const irePdf = buildInstallationReportPdf(ireData, jsPDF);
    const ireBuf = Buffer.from(irePdf.output("arraybuffer"));
    assert.equal(ireBuf.subarray(0, 4).toString("utf8"), "%PDF");
    assert.equal(irePdf.getNumberOfPages(), 2);
    assert.ok(ireBuf.length > 1000 && ireBuf.length <= MAX_DOCUMENT_BYTES, `IRE PDF must be <= 300 KB (got ${ireBuf.length})`);

    // Consumer portal must NOT expose either new Vendor doc
    const resConsumer = getConsumerVisibleDocuments(false, "residential");
    assert.ok(!resConsumer.some((d) => d.code === "work_completion_report"));
    assert.ok(!resConsumer.some((d) => d.code === "installation_report_re"));

    // Tracker HTML must include both Create buttons & modals exist in index.html
    const trackerSrc = fs.readFileSync(path.join(projectRoot, "src/documentTrackerView.js"), "utf-8");
    assert.ok(trackerSrc.includes("data-gen-wcr"));
    assert.ok(trackerSrc.includes("data-gen-ire"));
    const indexHtml = fs.readFileSync(path.join(projectRoot, "index.html"), "utf-8");
    assert.ok(indexHtml.includes('id="wcrGeneratorDialog"'));
    assert.ok(indexHtml.includes('id="ireGeneratorDialog"'));
  });

  await t.test("12. ANNEXURE-2 Net Metering Application Form (Non-Residential Slot #9, plain format, < 300 KB)", () => {
    assert.equal(defaultRegistrationFeeText(5), "590.00 Rs Paid");
    assert.equal(defaultRegistrationFeeText(10), "1180.00 Rs Paid");

    const sample = {
      applicationNo: "88248372",
      receiptDate: "27-Nov-2026",
      signDate: "1-12-2026",
      applicantName: "SHRI PRAKASH GANESH GAVANDE",
      installAddress: "SECT NO 28 PL NO 355, NIGDI PCNTDA, PUNE, MAHARASHTRA 411044",
      mobileNumber: "+91 9850048479",
      emailAddress: "prasaadg@gmail.com",
      consumerNumber: "170144039958",
      sanctionedLoadKw: 5,
      proposedAcKw: 5,
    };
    const html = buildAnnexure2Html(sample);
    [
      "ANNEXURE-2",
      "Application Form for installation of Roof-top Solar PV System under Net Metering",
      "Maharashtra State Electricity Distribution Co. Ltd (MSEDCL)",
      "88248372",
      "SHRI PRAKASH GANESH GAVANDE",
      "170144039958",
      "590.00 Rs Paid",
      "Whether consumer availing solar RPO",
      "If not authorized MSEDCL to avail Solar RPO",
      "List of documents attached with Application Form:",
      "ACKNOWLEDGEMENT",
      "(Signature and Designation of Authorized Officer)",
    ].forEach((phrase) => assert.ok(html.includes(phrase), `ANNEXURE-2 HTML missing: ${phrase}`));
    assert.ok(!html.includes("Clean Energy Solutions"), "ANNEXURE-2 must NOT include letterhead");
    assert.ok(!html.includes("AC_sign.png"), "ANNEXURE-2 must NOT include AC_sign.png");

    const pdf = buildAnnexure2Pdf(sample, jsPDF);
    const buf = Buffer.from(pdf.output("arraybuffer"));
    assert.equal(buf.subarray(0, 4).toString("utf8"), "%PDF");
    assert.equal(pdf.getNumberOfPages(), 2);
    assert.ok(buf.length > 1000 && buf.length <= MAX_DOCUMENT_BYTES, `ANNEXURE-2 PDF must be <= 300 KB (got ${buf.length})`);

    const trackerSrc = fs.readFileSync(path.join(projectRoot, "src/documentTrackerView.js"), "utf-8");
    assert.ok(trackerSrc.includes("data-gen-annx2"));
    const indexHtml = fs.readFileSync(path.join(projectRoot, "index.html"), "utf-8");
    assert.ok(indexHtml.includes('id="annx2GeneratorDialog"'));
  });

  await t.test("13. Single-customer proposals ignore default demo buildingFlats (Rahul/Priya/Amit/Sunita)", () => {
    const demoFlats = [
      { id: "flat-1", flatNo: "101", customerName: "Rahul Sharma", sanctionedLoad: 5, monthlyUnits: 450, monthlyBill: 5200 },
      { id: "flat-2", flatNo: "102", customerName: "Priya Deshmukh", sanctionedLoad: 4, monthlyUnits: 380, monthlyBill: 4350 },
      { id: "flat-3", flatNo: "201", customerName: "Amit Kulkarni", sanctionedLoad: 6, monthlyUnits: 620, monthlyBill: 7400 },
      { id: "flat-4", flatNo: "202", customerName: "Sunita Patil", sanctionedLoad: 3, monthlyUnits: 290, monthlyBill: 3100 },
    ];
    const singleLead = { id: "lead-single-1", customer_name: "Milind Date", mobile_number: "9422000067" };

    // Case A: Saved proposalMode = "single" with leaked demo buildingFlats
    const propExplicitSingle = {
      state_data: {
        proposalMode: "single",
        buildingFlats: demoFlats,
        input: { customerName: "Milind Date", monthlyUnits: 350, monthlyBill: 3800, sanctionedLoad: 4, roofArea: 500, panelType: "dcr", panelWp: 590 },
      },
    };
    const flatsA = buildLeadDocumentFlats(singleLead, propExplicitSingle);
    assert.equal(flatsA.length, 1);
    assert.equal(flatsA[0].flatKey, "MAIN");
    assert.equal(flatsA[0].customerName, "Milind Date");

    const specsA = extractProposalSpecsForDocument({ lead: singleLead, proposalObj: propExplicitSingle, flatKey: "MAIN" });
    assert.equal(specsA.source, "single_proposal");
    assert.equal(specsA.isMultiBuilding, false);
    assert.equal(specsA.customerName, "Milind Date");

    // Case B: Legacy proposal with NO proposalMode set and untouched 4 default demo flats
    const propLegacyDemo = {
      state_data: {
        buildingFlats: demoFlats,
        input: { customerName: "Milind Date", monthlyUnits: 350, monthlyBill: 3800, sanctionedLoad: 4, roofArea: 500, panelType: "dcr", panelWp: 590 },
      },
    };
    const flatsB = buildLeadDocumentFlats(singleLead, propLegacyDemo);
    assert.equal(flatsB.length, 1);
    assert.equal(flatsB[0].flatKey, "MAIN");
    assert.equal(flatsB[0].customerName, "Milind Date");
    const specsB = extractProposalSpecsForDocument({ lead: singleLead, proposalObj: propLegacyDemo, flatKey: "MAIN" });
    assert.equal(specsB.isMultiBuilding, false);
  });

  await t.test("14. WCR embeds Aadhaar card directly, OCR bill uploader in required form & meter-type category rule", () => {
    // 14a. Meter category -> Residential (true) vs Commercial/Industrial (false)
    assert.equal(isResidentialMeterCategory("LT-I"), true);
    assert.equal(isResidentialMeterCategory("LT-I-GHS"), true);
    assert.equal(isResidentialMeterCategory("LT-II"), false);
    assert.equal(isResidentialMeterCategory("LT-III"), false);
    assert.equal(isResidentialMeterCategory("HT-I"), false);
    assert.equal(isResidentialMeterCategory("HT-II"), false);
    assert.equal(isResidentialMeterCategory("LT-AG"), false);
    assert.equal(isResidentialMeterCategory("Commercial"), false);

    // 14b. buildLeadDocumentFlats derives Residential vs Commercial/Industrial from meter type when no manual flag set
    const lt2Flats = buildLeadDocumentFlats(
      { id: "lead-lt2", customer_name: "Om Enterprises" },
      { state_data: { proposalMode: "single", input: { consumerCategory: "LT-II", panelType: "dcr" } } }
    );
    assert.equal(lt2Flats[0].isSubsidy, false);
    const lt1Flats = buildLeadDocumentFlats(
      { id: "lead-lt1", customer_name: "Milind Date" },
      { state_data: { proposalMode: "single", input: { consumerCategory: "LT-I", panelType: "dcr" } } }
    );
    assert.equal(lt1Flats[0].isSubsidy, true);

    // 14c. WCR embeds Aadhaar image directly inside Page 2 bordered box (replacing placeholder text)
    // Minimal 1x1 JPEG data URI
    const tinyJpegDataUrl = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";
    const wcrWithAadhaar = {
      consumerName: "MILIND DATE",
      consumerNumber: "160260022510",
      aadhaarNumber: "3427 1842 4176",
      aadhaarImageUrl: tinyJpegDataUrl,
    };
    const htmlWithImg = buildWorkCompletionReportHtml(wcrWithAadhaar);
    assert.ok(htmlWithImg.includes("Aadhaar Card Copy"), "WCR HTML must render embedded Aadhaar image");
    assert.ok(htmlWithImg.includes(tinyJpegDataUrl), "WCR HTML must embed Aadhaar data URL");
    assert.ok(!htmlWithImg.includes("Upload Xerox of AADHAR CARD"), "Placeholder must be replaced when Aadhaar image is embedded");

    const pdfWithImg = buildWorkCompletionReportPdf(
      wcrWithAadhaar,
      jsPDF,
      { aadhaarImg: { dataUrl: tinyJpegDataUrl, width: 100, height: 60 } }
    );
    const buf = Buffer.from(pdfWithImg.output("arraybuffer"));
    assert.equal(buf.subarray(0, 4).toString("utf8"), "%PDF");
    assert.equal(pdfWithImg.getNumberOfPages(), 2);
    assert.ok(buf.length <= MAX_DOCUMENT_BYTES, `WCR PDF with embedded Aadhaar must be <= 300 KB (got ${buf.length})`);

    // 14d. Required form OCR bill uploader + WCR Aadhaar file picker wired in index.html
    const indexHtml = fs.readFileSync(path.join(projectRoot, "index.html"), "utf-8");
    assert.ok(indexHtml.includes('id="reqFormBillInput"'));
    assert.ok(indexHtml.includes('id="reqFormSaveBillToDrive"'));
    assert.ok(indexHtml.includes('id="wcrAadhaarFileInput"'));
    assert.ok(indexHtml.includes('id="wcrAadhaarStatusBadge"'));
  });
});
