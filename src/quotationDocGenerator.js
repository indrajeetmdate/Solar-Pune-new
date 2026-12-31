// ==============================================================================
// Commercial Quotation Document Generator (Slot #13)
// Official Datlion Cnergy Pvt. Ltd. Letterhead — 30% / 60% / 10% Payment Terms
// ==============================================================================

import {
  DCR_DEFAULTS,
  formatDashedDate,
  formatDottedDate,
} from './dcrDeclarationGenerator.js';

function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatIndianRupeesPlain(amount) {
  const n = Math.max(0, Math.round(Number(amount) || 0));
  return n.toLocaleString('en-IN');
}

export function calculateQuotation306010(grossAmount) {
  const total = Math.max(0, Math.round(Number(grossAmount) || 0));
  const phase1 = Math.round(total * 0.30);
  const phase2 = Math.round(total * 0.60);
  const phase3 = Math.max(0, total - phase1 - phase2);
  return { total, phase1, phase2, phase3 };
}

export function normalizeQuotationData(raw = {}) {
  const panelCount = Math.max(1, Math.round(Number(raw.panelCount) || 6));
  const panelWp = Math.max(1, Math.round(Number(raw.panelWp) || 590));
  const capacityKw = Number(raw.capacityKw) > 0
    ? Number(raw.capacityKw)
    : Math.round(((panelCount * panelWp) / 1000) * 100) / 100;
  const grossCost = Math.max(0, Math.round(Number(raw.grossCost) || 0));
  const subsidyAmount = Math.max(0, Math.round(Number(raw.subsidyAmount) || 0));
  const netCost = Math.max(0, grossCost - subsidyAmount);
  const payment = calculateQuotation306010(grossCost);

  const dateStr = String(raw.date || formatDashedDate()).trim();
  const signDateStr = String(raw.signDate || formatDottedDate()).trim();
  const isSubsidy = raw.isSubsidy !== false && subsidyAmount > 0;

  return {
    date: dateStr,
    signDate: signDateStr,
    customerName: String(raw.customerName || '').trim() || 'Customer Name',
    customerAddress: String(raw.customerAddress || '').trim() || 'Pune, Maharashtra',
    consumerNo: String(raw.consumerNo || '').trim() || 'N/A',
    capacityKw,
    systemTypeLabel: String(raw.systemTypeLabel || 'On-Grid Rooftop Solar PV System').trim(),
    schemeName: String(raw.schemeName || (isSubsidy ? 'PM - Surya Ghar: Muft Bijli Yojana' : 'Standard Rooftop Solar PV Installation')).trim(),
    discomName: String(raw.discomName || 'MSEDCL (Maharashtra State Electricity Distribution Co. Ltd.)').trim(),
    grossCost,
    subsidyAmount,
    netCost,
    isSubsidy,
    payment,
    panelMake: String(raw.panelMake || 'Sova Solar').trim(),
    panelCount,
    panelWp,
    moduleSpec: String(
      raw.moduleSpec || `${String(raw.panelMake || 'Sova Solar').trim()} High-Efficiency Mono-PERC / TOPCon Modules (ALMM List I Compliant)`
    ).trim(),
    inverterPhaseLabel: String(raw.inverterPhaseLabel || 'Single-Phase').trim(),
    inverterSpec: String(
      raw.inverterSpec || `${String(raw.inverterPhaseLabel || 'Single-Phase').trim()} On-Grid String Inverter (BIS Certified: IS 16221 / IS 16169, IP65 Rated with Wi-Fi Telemetry)`
    ).trim(),
    inverterQty: String(raw.inverterQty || '1 Unit').trim(),
    structureSpec: String(
      raw.structureSpec || 'High-Grade Galvanized Iron (GI) Fast-Fix Roof Mounting Structure (Wind Load Rated)'
    ).trim(),
    electricalSpec: String(
      raw.electricalSpec || 'ACDB / DCDB with Surge Protection Devices (SPD), MCB, UV-Resistant Solar Cables, Earthing Kits, and Lightning Arrester'
    ).trim(),
    netMeterSpec: String(
      raw.netMeterSpec || 'Bi-Directional Net Meter procurement & DISCOM coordination'
    ).trim(),
    includeStamp: raw.includeStamp !== false,
    logoUrl: String(raw.logoUrl || DCR_DEFAULTS.logoUrl),
    stampUrl: String(raw.stampUrl || DCR_DEFAULTS.dcStampUrl),
    signUrl: String(raw.signUrl || DCR_DEFAULTS.signUrl),
  };
}

/**
 * Generates clean A4 print-ready HTML for the Commercial Quotation on Datlion Cnergy Pvt. Ltd. letterhead.
 */
export function buildQuotationDocHtml(raw = {}) {
  const d = normalizeQuotationData(raw);
  const capFmt = parseFloat(d.capacityKw.toFixed(2));
  const qtyText = `${capFmt} kWp total (${d.panelCount} x ${d.panelWp} Wp)`;
  const grossFmt = formatIndianRupeesPlain(d.grossCost);
  const subFmt = formatIndianRupeesPlain(d.subsidyAmount);
  const netFmt = formatIndianRupeesPlain(d.netCost);

  return `
  <div class="quo-sheet" style="font-family:'Times New Roman',Georgia,serif; color:#000; background:#fff; padding:18px 34px 16px; font-size:12px; line-height:1.42; max-width:794px; min-height:1100px; margin:0 auto; box-sizing:border-box; display:flex; flex-direction:column;">
    <!-- OFFICIAL LETTERHEAD HEADER -->
    <div style="display:flex; align-items:center; gap:14px; padding-bottom:8px; border-bottom:3.5px solid #65a30d; margin-bottom:14px; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
      <img src="${esc(d.logoUrl)}" onerror="this.onerror=null; this.src='${esc(DCR_DEFAULTS.logoFallbackUrl)}';" alt="DC Energy" style="height:54px; width:auto; object-fit:contain; flex-shrink:0;" />
      <div style="flex:1; text-align:center; line-height:1.22;">
        <div style="font-size:21px; font-weight:900; color:#111827; letter-spacing:0.03em;">${esc(DCR_DEFAULTS.letterheadTitle)}</div>
        <div style="font-size:13.5px; font-weight:800; color:#5ea337; margin-top:1px;">${esc(DCR_DEFAULTS.letterheadTagline)}</div>
        <div style="font-size:10px; color:#1e293b; font-weight:600; margin-top:3px; white-space:nowrap;">
          CIN : ${esc(DCR_DEFAULTS.cin)} &nbsp;&nbsp;&#128222; : ${esc(DCR_DEFAULTS.phone)} &nbsp;&nbsp;&#9993; : ${esc(DCR_DEFAULTS.email)}
        </div>
      </div>
    </div>

    <!-- BODY -->
    <div style="flex:1;">
      <div style="text-align:center; font-weight:800; font-size:13px; letter-spacing:0.02em; margin-bottom:8px; font-family:'Times New Roman',Georgia,serif;">
        COMMERCIAL QUOTATION FOR ROOFTOP SOLAR PV SYSTEM
      </div>
      <div style="text-align:right; font-size:11.5px; margin-bottom:8px;">Date: ${esc(d.date)}</div>

      <div style="margin-bottom:10px; font-size:11.5px; line-height:1.4;">
        <div><strong>To,</strong></div>
        <div>${esc(d.customerName)}</div>
        <div>${esc(d.customerAddress).replace(/\n/g, '<br/>')}</div>
        <div style="margin-top:4px;"><strong>Application / Consumer No:</strong> ${esc(d.consumerNo)}</div>
      </div>

      <!-- 1. Project Overview & Commercial Summary -->
      <div style="font-weight:700; font-size:12px; margin:12px 0 6px;">1. Project Overview &amp; Commercial Summary</div>
      <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:12px;">
        <thead>
          <tr>
            <th style="border:1px solid #475569; padding:5px 7px; width:56px; text-align:center;">Sr. No.</th>
            <th style="border:1px solid #475569; padding:5px 7px; width:215px; text-align:center;">Particulars</th>
            <th style="border:1px solid #475569; padding:5px 7px; text-align:center;">Specifications / Details</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">1.</td>
            <td style="border:1px solid #475569; padding:5px 7px;">System Capacity</td>
            <td style="border:1px solid #475569; padding:5px 7px;">${esc(capFmt)} kWp ${esc(d.systemTypeLabel)}</td>
          </tr>
          <tr>
            <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">2.</td>
            <td style="border:1px solid #475569; padding:5px 7px;">Scheme Name</td>
            <td style="border:1px solid #475569; padding:5px 7px;">${esc(d.schemeName)}</td>
          </tr>
          <tr>
            <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">3.</td>
            <td style="border:1px solid #475569; padding:5px 7px;">Electricity Utility (DISCOM)</td>
            <td style="border:1px solid #475569; padding:5px 7px;">${esc(d.discomName)}</td>
          </tr>
          <tr>
            <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">4.</td>
            <td style="border:1px solid #475569; padding:5px 7px;">Total Gross Contract Value</td>
            <td style="border:1px solid #475569; padding:5px 7px;">${esc(grossFmt)}/- (Inclusive of design, supply, installation, testing, commissioning, GST, and 5-year O&amp;M)</td>
          </tr>
          <tr>
            <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">5.</td>
            <td style="border:1px solid #475569; padding:5px 7px;">Estimated Central Subsidy (CFA)</td>
            <td style="border:1px solid #475569; padding:5px 7px;">${d.subsidyAmount > 0 ? `${esc(subFmt)}/- (Direct Bank Transfer to Consumer upon Commissioning)` : 'Not Applicable (Non-Subsidy)'}</td>
          </tr>
          <tr>
            <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">6.</td>
            <td style="border:1px solid #475569; padding:5px 7px;">Net Effective System Cost</td>
            <td style="border:1px solid #475569; padding:5px 7px;"><strong>${esc(netFmt)}/-</strong> ${d.subsidyAmount > 0 ? '(After Subsidy Disbursal)' : '(Turnkey Net Payable)'}</td>
          </tr>
        </tbody>
      </table>

      <!-- 2. Technical Specifications of Major Equipment -->
      <div style="font-weight:700; font-size:12px; margin:12px 0 6px;">2. Technical Specifications of Major Equipment</div>
      <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:12px;">
        <thead>
          <tr>
            <th style="border:1px solid #475569; padding:5px 7px; width:46px; text-align:center;">Item</th>
            <th style="border:1px solid #475569; padding:5px 7px; width:145px; text-align:center;">Component</th>
            <th style="border:1px solid #475569; padding:5px 7px; text-align:center;">Specification / Compliance</th>
            <th style="border:1px solid #475569; padding:5px 7px; width:96px; text-align:center;">Quantity</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">1.</td>
            <td style="border:1px solid #475569; padding:5px 7px;">Solar PV Modules</td>
            <td style="border:1px solid #475569; padding:5px 7px;">${esc(d.moduleSpec)}</td>
            <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">${esc(qtyText)}</td>
          </tr>
          <tr>
            <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">2.</td>
            <td style="border:1px solid #475569; padding:5px 7px;">Grid-Tied Inverter</td>
            <td style="border:1px solid #475569; padding:5px 7px;">${esc(d.inverterSpec)}</td>
            <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">${esc(d.inverterQty)}</td>
          </tr>
          <tr>
            <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">3.</td>
            <td style="border:1px solid #475569; padding:5px 7px;">Mounting Structure</td>
            <td style="border:1px solid #475569; padding:5px 7px;">${esc(d.structureSpec)}</td>
            <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">1 Set</td>
          </tr>
          <tr>
            <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">4.</td>
            <td style="border:1px solid #475569; padding:5px 7px;">Electrical Accessories</td>
            <td style="border:1px solid #475569; padding:5px 7px;">${esc(d.electricalSpec)}</td>
            <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">1 Lot</td>
          </tr>
          <tr>
            <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">5.</td>
            <td style="border:1px solid #475569; padding:5px 7px;">Net Metering</td>
            <td style="border:1px solid #475569; padding:5px 7px;">${esc(d.netMeterSpec)}</td>
            <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">1 Unit</td>
          </tr>
        </tbody>
      </table>

      <!-- 3. Payment Terms (30 / 60 / 10) -->
      <div style="font-weight:700; font-size:12px; margin:12px 0 6px;">3. Payment Terms</div>
      <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:12px;">
        <thead>
          <tr>
            <th style="border:1px solid #cbd5e1; padding:5px 7px; width:56px; text-align:center;">Sr. No.</th>
            <th style="border:1px solid #cbd5e1; padding:5px 7px; text-align:center;">Payment Stage</th>
            <th style="border:1px solid #cbd5e1; padding:5px 7px; width:108px; text-align:center;">% of Total Project Cost</th>
            <th style="border:1px solid #cbd5e1; padding:5px 7px; width:125px; text-align:center;">Amount</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border:1px solid #cbd5e1; padding:5px 7px; text-align:center;">1.</td>
            <td style="border:1px solid #cbd5e1; padding:5px 7px;"><u>Phase 1 — Advance</u><br/>(On or before signing Consumer-Vendor agreement)</td>
            <td style="border:1px solid #cbd5e1; padding:5px 7px; text-align:center; font-weight:700;">30%</td>
            <td style="border:1px solid #cbd5e1; padding:5px 7px;">Rs. ${esc(formatIndianRupeesPlain(d.payment.phase1))}/-</td>
          </tr>
          <tr>
            <td style="border:1px solid #cbd5e1; padding:5px 7px; text-align:center;">2.</td>
            <td style="border:1px solid #cbd5e1; padding:5px 7px;"><u>Phase 2 — After Installation</u><br/>(Upon completion of installation at site)</td>
            <td style="border:1px solid #cbd5e1; padding:5px 7px; text-align:center; font-weight:700;">60%</td>
            <td style="border:1px solid #cbd5e1; padding:5px 7px;">Rs. ${esc(formatIndianRupeesPlain(d.payment.phase2))}/-</td>
          </tr>
          <tr>
            <td style="border:1px solid #cbd5e1; padding:5px 7px; text-align:center;">3.</td>
            <td style="border:1px solid #cbd5e1; padding:5px 7px;"><u>Phase 3 — After Commissioning</u><br/>(Upon DISCOM commissioning &amp; net metering)</td>
            <td style="border:1px solid #cbd5e1; padding:5px 7px; text-align:center; font-weight:700;">10%</td>
            <td style="border:1px solid #cbd5e1; padding:5px 7px;">Rs. ${esc(formatIndianRupeesPlain(d.payment.phase3))}/-</td>
          </tr>
          <tr>
            <td style="border:1px solid #cbd5e1; padding:5px 7px;"></td>
            <td style="border:1px solid #cbd5e1; padding:5px 7px; text-align:center; font-weight:700;">Total</td>
            <td style="border:1px solid #cbd5e1; padding:5px 7px; text-align:center; font-weight:700;">100%</td>
            <td style="border:1px solid #cbd5e1; padding:5px 7px; font-weight:700;">Rs. ${esc(formatIndianRupeesPlain(d.payment.total))}/-</td>
          </tr>
        </tbody>
      </table>

      <!-- 4. Terms & Warranties -->
      <div style="font-weight:700; font-size:12px; margin:12px 0 6px;">4. Terms &amp; Warranties</div>
      <div style="font-size:11.5px; line-height:1.45;">
        <p style="margin:4px 0;"><strong>Comprehensive System Warranty:</strong> 5 Years covering complete operation &amp; maintenance from the date of DISCOM commissioning.</p>
        <p style="margin:4px 0;"><strong>Performance Warranty:</strong> Solar Module performance warranty as per manufacturer standard (10-year product warranty, 25-year linear power output warranty).</p>
        <p style="margin:4px 0;"><strong>Subsidy Processing:</strong> Datlion Cnergy will assist in generating and uploading all required inspection, test, and completion reports to the PM Surya Ghar portal for prompt subsidy credit.</p>
      </div>

      <!-- Signatory & Seal Block -->
      <div style="margin-top:20px; font-size:11.5px;">
        <div style="font-weight:700; margin-bottom:6px;">For Datlion Cnergy Private Limited</div>
        <div style="display:flex; align-items:center; gap:18px; min-height:76px;">
          <img src="${esc(d.signUrl)}" alt="Authorized Signature" style="height:44px; width:auto; object-fit:contain;" />
          ${d.includeStamp
            ? `<img src="${esc(d.stampUrl)}" onerror="this.onerror=null; this.src='${esc(DCR_DEFAULTS.dcStampFallbackUrl)}';" alt="Datlion Cnergy Seal" style="height:82px; width:82px; object-fit:contain;" />`
            : ''}
        </div>
        <div style="margin-top:4px;">(Authorized Signatory &amp; Seal)</div>
        <div style="margin-top:8px;">Date: ${esc(d.signDate)}</div>
      </div>
    </div>

    <!-- OFFICIAL LETTERHEAD FOOTER -->
    <div style="margin-top:16px; padding-top:6px; border-top:1px solid #334155; text-align:center; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif; font-size:9.5px; color:#111827; line-height:1.35;">
      <div>${esc(DCR_DEFAULTS.footerOfficeLine)}</div>
      <div>${esc(DCR_DEFAULTS.footerFactoryLine)}</div>
    </div>
  </div>`;
}

function drawLetterhead(doc, pageW, pageH, margin, logoImg) {
  const headerTop = 9;
  if (logoImg && logoImg.dataUrl) {
    const logoH = 16;
    const logoW = logoH * ((logoImg.width || 1) / (logoImg.height || 1));
    doc.addImage(logoImg.dataUrl, 'JPEG', margin, headerTop, Math.min(34, logoW), logoH, 'quo_lh_logo', 'FAST');
  }
  const textCenterX = logoImg ? (margin + 36 + (pageW - margin)) / 2 : pageW / 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.setTextColor(17, 24, 39);
  doc.text(DCR_DEFAULTS.letterheadTitle, textCenterX, headerTop + 6, { align: 'center' });

  doc.setFontSize(10.5);
  doc.setTextColor(94, 163, 55);
  doc.text(DCR_DEFAULTS.letterheadTagline, textCenterX, headerTop + 11, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `CIN : ${DCR_DEFAULTS.cin}   |   Ph : ${DCR_DEFAULTS.phone}   |   Email : ${DCR_DEFAULTS.email}`,
    textCenterX,
    headerTop + 15.5,
    { align: 'center' }
  );

  doc.setDrawColor(101, 163, 13);
  doc.setLineWidth(1.1);
  doc.line(margin, headerTop + 18.5, pageW - margin, headerTop + 18.5);

  const footerY = pageH - 12.5;
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.35);
  doc.line(margin, footerY - 3, pageW - margin, footerY - 3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(17, 24, 39);
  doc.text(DCR_DEFAULTS.footerOfficeLine, pageW / 2, footerY + 0.5, { align: 'center' });
  doc.text(DCR_DEFAULTS.footerFactoryLine, pageW / 2, footerY + 4.2, { align: 'center' });

  doc.setTextColor(0, 0, 0);
}

/**
 * Generates an official Commercial Quotation A4 PDF on Datlion Cnergy Pvt. Ltd. letterhead
 * using 30% / 60% / 10% payment terms (well under 300 KB).
 */
export function buildQuotationDocPdf(raw = {}, jsPdfCtor = null, assets = {}) {
  const d = normalizeQuotationData(raw);
  const Ctor = jsPdfCtor || (typeof window !== 'undefined' ? window.jspdf?.jsPDF : null);
  if (!Ctor) throw new Error('jsPDF library is not loaded.');

  const doc = new Ctor({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = 210;
  const pageH = 297;
  const margin = 15;
  const contentW = pageW - margin * 2;
  const bodyTop = 34;
  const bodyBottom = pageH - 22;
  const logoImg = assets?.logoImg || null;
  const stampImg = assets?.stampImg || null;
  const signImg = assets?.signImg || null;

  drawLetterhead(doc, pageW, pageH, margin, logoImg);
  let y = bodyTop;

  const ensureSpace = (neededMm = 8) => {
    if (y + neededMm > bodyBottom) {
      doc.addPage();
      drawLetterhead(doc, pageW, pageH, margin, logoImg);
      y = bodyTop;
    }
  };

  const capFmt = parseFloat(d.capacityKw.toFixed(2));
  const qtyText = `${capFmt} kWp total (${d.panelCount} x ${d.panelWp} Wp)`;
  const grossFmt = formatIndianRupeesPlain(d.grossCost);
  const subFmt = formatIndianRupeesPlain(d.subsidyAmount);
  const netFmt = formatIndianRupeesPlain(d.netCost);

  // Title & Date
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('COMMERCIAL QUOTATION FOR ROOFTOP SOLAR PV SYSTEM', pageW / 2, y, { align: 'center' });
  y += 6.5;

  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  doc.text(`Date: ${d.date}`, pageW - margin, y, { align: 'right' });
  y += 5;

  // To block
  doc.setFont('times', 'bold');
  doc.text('To,', margin, y);
  y += 4.5;
  doc.setFont('times', 'normal');
  doc.text(d.customerName, margin, y);
  y += 4.5;
  const addrLines = doc.splitTextToSize(d.customerAddress, contentW - 20);
  for (const ln of addrLines) {
    doc.text(ln, margin, y);
    y += 4.5;
  }
  doc.setFont('times', 'bold');
  doc.text(`Application / Consumer No: ${d.consumerNo}`, margin, y);
  y += 8;

  // Section 1
  doc.setFont('times', 'bold');
  doc.setFontSize(10.8);
  doc.text('1. Project Overview & Commercial Summary', margin, y);
  y += 2.8;

  const s1Body = [
    ['1.', 'System Capacity', `${capFmt} kWp ${d.systemTypeLabel}`],
    ['2.', 'Scheme Name', d.schemeName],
    ['3.', 'Electricity Utility (DISCOM)', d.discomName],
    ['4.', 'Total Gross Contract Value', `${grossFmt}/- (Inclusive of design, supply, installation, testing, commissioning, GST, and 5-year O&M)`],
    ['5.', 'Estimated Central Subsidy (CFA)', d.subsidyAmount > 0 ? `${subFmt}/- (Direct Bank Transfer to Consumer upon Commissioning)` : 'Not Applicable (Non-Subsidy)'],
    ['6.', 'Net Effective System Cost', `${netFmt}/- ${d.subsidyAmount > 0 ? '(After Subsidy Disbursal)' : '(Turnkey Net Payable)'}`],
  ];

  if (typeof doc.autoTable === 'function') {
    doc.autoTable({
      startY: y,
      margin: { top: bodyTop, bottom: 22, left: margin, right: margin },
      head: [['Sr. No.', 'Particulars', 'Specifications / Details']],
      body: s1Body,
      theme: 'grid',
      styles: { font: 'times', fontSize: 9.8, textColor: [0, 0, 0], lineColor: [60, 60, 60], lineWidth: 0.25, cellPadding: 2.2 },
      headStyles: { fillColor: [255, 255, 255], textColor: [0, 0, 0], fontStyle: 'bold', halign: 'center' },
      columnStyles: {
        0: { cellWidth: 16, halign: 'center' },
        1: { cellWidth: 58 },
        2: { cellWidth: 'auto' },
      },
      didDrawPage: () => drawLetterhead(doc, pageW, pageH, margin, logoImg),
    });
    y = doc.lastAutoTable.finalY + 7;
  } else {
    for (const r of s1Body) { doc.text(r.join(' | '), margin, y); y += 4.5; }
    y += 4;
  }

  // Section 2
  ensureSpace(40);
  doc.setFont('times', 'bold');
  doc.setFontSize(10.8);
  doc.text('2. Technical Specifications of Major Equipment', margin, y);
  y += 2.8;

  const s2Body = [
    ['1.', 'Solar PV Modules', d.moduleSpec, qtyText],
    ['2.', 'Grid-Tied Inverter', d.inverterSpec, d.inverterQty],
    ['3.', 'Mounting Structure', d.structureSpec, '1 Set'],
    ['4.', 'Electrical Accessories', d.electricalSpec, '1 Lot'],
    ['5.', 'Net Metering', d.netMeterSpec, '1 Unit'],
  ];

  if (typeof doc.autoTable === 'function') {
    doc.autoTable({
      startY: y,
      margin: { top: bodyTop, bottom: 22, left: margin, right: margin },
      head: [['Item', 'Component', 'Specification / Compliance', 'Quantity']],
      body: s2Body,
      theme: 'grid',
      styles: { font: 'times', fontSize: 9.8, textColor: [0, 0, 0], lineColor: [60, 60, 60], lineWidth: 0.25, cellPadding: 2.2 },
      headStyles: { fillColor: [255, 255, 255], textColor: [0, 0, 0], fontStyle: 'bold', halign: 'center' },
      columnStyles: {
        0: { cellWidth: 14, halign: 'center' },
        1: { cellWidth: 40 },
        2: { cellWidth: 'auto' },
        3: { cellWidth: 28, halign: 'center' },
      },
      didDrawPage: () => drawLetterhead(doc, pageW, pageH, margin, logoImg),
    });
    y = doc.lastAutoTable.finalY + 7;
  } else {
    for (const r of s2Body) { doc.text(r.join(' | '), margin, y); y += 4.5; }
    y += 4;
  }

  // Section 3: Payment Terms (30 / 60 / 10)
  ensureSpace(44);
  doc.setFont('times', 'bold');
  doc.setFontSize(10.8);
  doc.text('3. Payment Terms', margin, y);
  y += 2.8;

  const s3Body = [
    ['1.', 'Phase 1 - Advance\n(On or before signing Consumer-Vendor agreement)', '30%', `Rs. ${formatIndianRupeesPlain(d.payment.phase1)}/-`],
    ['2.', 'Phase 2 - After Installation\n(Upon completion of installation at site)', '60%', `Rs. ${formatIndianRupeesPlain(d.payment.phase2)}/-`],
    ['3.', 'Phase 3 - After Commissioning\n(Upon DISCOM commissioning & net metering)', '10%', `Rs. ${formatIndianRupeesPlain(d.payment.phase3)}/-`],
    ['', { content: 'Total', styles: { halign: 'center', fontStyle: 'bold' } }, { content: '100%', styles: { fontStyle: 'bold' } }, { content: `Rs. ${formatIndianRupeesPlain(d.payment.total)}/-`, styles: { fontStyle: 'bold' } }],
  ];

  if (typeof doc.autoTable === 'function') {
    doc.autoTable({
      startY: y,
      margin: { top: bodyTop, bottom: 22, left: margin, right: margin },
      head: [['Sr. No.', 'Payment Stage', '% of Total\nProject Cost', 'Amount']],
      body: s3Body,
      theme: 'grid',
      styles: { font: 'times', fontSize: 9.8, textColor: [0, 0, 0], lineColor: [180, 180, 180], lineWidth: 0.25, cellPadding: 2.3 },
      headStyles: { fillColor: [255, 255, 255], textColor: [0, 0, 0], fontStyle: 'bold', halign: 'center' },
      columnStyles: {
        0: { cellWidth: 16, halign: 'center' },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 28, halign: 'center' },
        3: { cellWidth: 34 },
      },
      didDrawPage: () => drawLetterhead(doc, pageW, pageH, margin, logoImg),
    });
    y = doc.lastAutoTable.finalY + 7;
  } else {
    for (const r of s3Body) { doc.text(String(r[0]) + ' ' + String(typeof r[1] === 'string' ? r[1] : r[1].content) + ' ' + String(typeof r[2] === 'string' ? r[2] : r[2].content), margin, y); y += 4.5; }
    y += 4;
  }

  // Section 4: Terms & Warranties
  ensureSpace(40);
  doc.setFont('times', 'bold');
  doc.setFontSize(10.8);
  doc.text('4. Terms & Warranties', margin, y);
  y += 5.2;

  const writeClause = (lead, bodyText) => {
    doc.setFont('times', 'normal');
    doc.setFontSize(10.2);
    const lines = doc.splitTextToSize(`${lead}: ${bodyText}`, contentW);
    for (const ln of lines) {
      ensureSpace(4.8);
      doc.text(ln, margin, y);
      y += 4.6;
    }
    y += 1.6;
  };
  writeClause('Comprehensive System Warranty', '5 Years covering complete operation & maintenance from the date of DISCOM commissioning.');
  writeClause('Performance Warranty', 'Solar Module performance warranty as per manufacturer standard (10-year product warranty, 25-year linear power output warranty).');
  writeClause('Subsidy Processing', 'Datlion Cnergy will assist in generating and uploading all required inspection, test, and completion reports to the PM Surya Ghar portal for prompt subsidy credit.');

  // Signature & Seal block
  ensureSpace(48);
  y += 6;
  doc.setFont('times', 'bold');
  doc.setFontSize(10.8);
  doc.text('For Datlion Cnergy Private Limited', margin, y);
  y += 4;

  let sigBlockH = 22;
  if (signImg && signImg.dataUrl) {
    const signH = 12;
    const signW = Math.min(44, signH * ((signImg.width || 3) / (signImg.height || 1)));
    doc.addImage(signImg.dataUrl, 'JPEG', margin, y + 6, signW, signH, 'quo_lh_sign', 'FAST');
  }
  if (d.includeStamp && stampImg && stampImg.dataUrl) {
    const stSize = 24;
    doc.addImage(stampImg.dataUrl, 'JPEG', margin + 48, y, stSize, stSize, 'quo_lh_stamp', 'FAST');
    sigBlockH = Math.max(sigBlockH, stSize + 2);
  }
  y += sigBlockH + 2;

  doc.setFont('times', 'normal');
  doc.setFontSize(10.2);
  doc.text('(Authorized Signatory & Seal)', margin, y);
  y += 6;
  doc.text(`Date: ${d.signDate}`, margin, y);

  return doc;
}
