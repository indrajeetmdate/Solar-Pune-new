// ==============================================================================
// Vendor And Customer Agreement Generator — Annexure 2 (Slot #10)
// PM – Surya Ghar: Muft Bijli Yojana — 30% / 60% / 10% Payment Terms
// Official Datlion Cnergy Pvt. Ltd. Letterhead with AC_sign.png & DC_Stamp.png
// ==============================================================================

import {
  DCR_DEFAULTS,
  formatDottedDate,
} from './dcrDeclarationGenerator.js';
import {
  formatIndianRupeesPlain,
  calculateQuotation306010,
} from './quotationDocGenerator.js';

export const AGREEMENT_DEFAULTS = {
  vendorName: 'DATLION CNERGY PRIVATE LIMITED',
  vendorAddress: 'SN. 32/2B PL 4 Erandawana, Shramasaphalya Socy, Deccan Gymkhana, Pune City, Pune- 411004, Maharashtra',
};

const FIRST_PARTY_POINTS = [
  'Submission of online application at National Portal for installation of RTS project/system, Submission of application for net-metering and system inspection and upload of the relevant documents on the National Portal of the scheme.',
  'Provide secure storage of the material of the RTS plant delivered at the premises till handover of the system.',
  'Provide access to the Roof Top during installation of the plant, operation & maintenance, testing of the plant and equipment and for meter reading from solar meter, inverter etc.',
  'Provide electricity during plant installation and water for cleaning of the panels.',
  'Report any malfunctioning of the plant to the Vendor during the warranty period.',
  'Pay the amount as per the payment schedule as mutually agreed with the vendor, including any additional amount to the second party for any additional work / customization required depending upon the building condition.',
];

const SECOND_PARTY_POINTS = [
  ['', 'The Vendor must follow all the standards and safety guidelines prescribed under state regulations and technical standards prescribed by MNRE for RTS projects, failing which the vendor is liable for blacklisting from participation in the govt. project/ scheme and other penal actions in accordance with the law. The responsibility of supply, installation and commissioning of the rooftop solar project/system in complete compliance with MNRE scheme guidelines lies with the Vendor.'],
  ['Site Survey', 'Site visit, survey and development of detailed project report for installation of RTS system. This also includes, feasibility study of roof, strength of roof and shadow free area. If any additional work or customization is involved for the plant installation as per site condition and requirement of the consumer building, the Vendor shall prepare an estimate and can raise separate invoice including GST in addition to the amount towards standard plant cost. The consumer shall pay the amount for such additional work directly to the Vendor.'],
  ['Design & Engineering', 'Design of plant along with drawings and selection of components as per standard provided by the DISCOM/SERC/MNRE for best performance and safety of the plant.'],
  ['Module and Inverter', 'The solar modules, including the solar cells, should be manufactured in India. Both the solar modules and inverters shall conform to the relevant standards and specifications prescribed by MNRE. Any other requirement, viz. star labelling (solar modules), quality control orders and standards & labelling (inverters) etc., shall also be complied.'],
  ['Procurement & Supply', 'Procurement of complete system as per BIS/IS/IEC standard (whatever applicable) & safety guidelines for installation of rooftop solar plants. The supplied materials should comply with all MNRE standards for release of subsidy.'],
  ['Installation & Civil work', 'Complete civil work, structure work and electrical work (including drawings) following all the safety and relevant BIS standards.'],
  ['Documentation (Technical Catalogues/Warranty Certificates/BIS certificates/other test reports etc)', 'All such documents shall be provided to the consumer for online uploading and submission of technical specifications, IEC/BIS report, Sr. Nos, Warranty card of Solar Panel & Inverter, Layout & Electrical SLD, Structure Design and Drawing, Cable and other detailed documents.'],
  ['Project completion report (PCR)', 'Assisting the consumer in filling and uploading of signed documents (Consumer & Vendor) on the national portal.'],
  ['Warranty', 'System warranty certificates should be provided to the consumer. The complete system should be warranted for 5 years from the date of commissioning by DISCOM. Individual component warranty documents provided by the manufacturer shall be provided to the consumer and all possible assistance should be extended to the consumer for claiming the warranty from the manufacturer.'],
  ['NET meter & Grid Connectivity', 'Net meter supply/procurement, testing and approvals shall be in the scope of vendor. Grid connection of the plant shall be in the scope of the vendor.'],
  ['Testing and Commissioning', 'The vendor shall be present at the time of testing and commissioning by the DISCOM.'],
  ['Operation & Maintenance', 'Five (5) years Comprehensive Operation and Maintenance including overhauling, wear and tear and regular checking of healthiness of system at proper interval shall be in the scope of vendor. The vendor shall also educate the consumer on best practices for cleaning of the modules and system maintenance.'],
  ['Insurance', 'Any insurance cost pertaining to material transfer/storage before commissioning of the system shall be in the scope of the vendor.'],
  ['Applicable Standard', 'The system must meet the technical standards and specifications notified by MNRE. The vendor is solely responsible to supply component and service which meets the technical standards and specification prescribed by MNRE and State DISCOMs.'],
  ['Project/system cost & payment terms', 'The cost of the plant and payment schedule should be mutually discussed and decided between the vendor and consumer. The consumer may opt for milestone-based payment to the vendor and the same shall be included in the agreement.'],
  ['Dispute', 'In-case of any dispute between consumer and vendor (in supply/installation/maintenance of system or payment terms), both parties must settle the same mutually or as per law. MNRE/DISCOM shall not be liable for, and would not be a party to any dispute arising between vendor and consumer.'],
  ['Subsidy / Project Related Documents', 'Vendor must provide all the documents to consumer and help in uploading the same to National Portal for smooth release of subsidy.'],
  ['Performance of Plant', 'The Performance Ratio (PR) of Plant must be 75% at the time of commissioning of the project by DISCOM or its authorised agency. Vendor must provide (returnable basis) radiation sensor with valid calibration certificate of any NABL / International laboratory at the time of commissioning / testing of the plant. Vendor must maintain the PR of the plant till warranty of project i.e. 5 years from the date of commissioning.'],
];

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function formatOrdinalDay(dayNum) {
  const n = Math.max(1, Math.min(31, Number(dayNum) || 1));
  if (n >= 11 && n <= 13) return `${n}th`;
  const mod = n % 10;
  if (mod === 1) return `${n}st`;
  if (mod === 2) return `${n}nd`;
  if (mod === 3) return `${n}rd`;
  return `${n}th`;
}

export function getTodayAgreementDateParts(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return {
    day: formatOrdinalDay(d.getDate()),
    month: MONTH_NAMES[d.getMonth()] || 'January',
    year: String(d.getFullYear()),
    signDate: formatDottedDate(d),
  };
}

function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeAgreementData(raw = {}) {
  const today = getTodayAgreementDateParts();
  const grossCost = Math.max(0, Math.round(Number(raw.grossCost) || 0));
  const payment = calculateQuotation306010(grossCost);

  return {
    execDay: String(raw.execDay || today.day).trim(),
    execMonth: String(raw.execMonth || today.month).trim(),
    execYear: String(raw.execYear || today.year).trim(),
    signDate: String(raw.signDate || today.signDate).trim(),
    consumerName: String(raw.consumerName || '').trim() || 'CONSUMER NAME',
    consumerAddress: String(raw.consumerAddress || '').trim() || 'Pune, Maharashtra',
    vendorName: String(raw.vendorName || AGREEMENT_DEFAULTS.vendorName).trim(),
    vendorAddress: String(raw.vendorAddress || AGREEMENT_DEFAULTS.vendorAddress).trim(),
    grossCost,
    payment,
    includeVendorSignSeal: raw.includeVendorSignSeal !== false,
    logoUrl: String(raw.logoUrl || DCR_DEFAULTS.logoUrl),
    stampUrl: String(raw.stampUrl || DCR_DEFAULTS.dcStampUrl),
    signUrl: String(raw.signUrl || DCR_DEFAULTS.signUrl),
  };
}

export function buildVendorAgreementHtml(raw = {}) {
  const d = normalizeAgreementData(raw);
  const firstPartyHtml = FIRST_PARTY_POINTS
    .map((pt, i) => `<li style="margin:3px 0; text-align:justify;">${esc(pt)}</li>`)
    .join('');
  const secondPartyHtml = SECOND_PARTY_POINTS
    .map(([title, body]) => `<li style="margin:4px 0; text-align:justify;">${title ? `<strong>${esc(title)}:</strong> ` : ''}${esc(body)}</li>`)
    .join('');

  return `
  <div class="agr-sheet" style="font-family:'Times New Roman',Georgia,serif; color:#000; background:#fff; padding:18px 34px 16px; font-size:11.2px; line-height:1.42; max-width:794px; margin:0 auto; box-sizing:border-box;">
    <!-- OFFICIAL LETTERHEAD HEADER -->
    <div style="display:flex; align-items:center; gap:14px; padding-bottom:8px; border-bottom:3.5px solid #65a30d; margin-bottom:14px; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
      <img src="${esc(d.logoUrl)}" onerror="this.onerror=null; this.src='${esc(DCR_DEFAULTS.logoFallbackUrl)}';" alt="DC Energy" style="height:52px; width:auto; object-fit:contain; flex-shrink:0;" />
      <div style="flex:1; text-align:center; line-height:1.22;">
        <div style="font-size:20px; font-weight:900; color:#111827; letter-spacing:0.03em;">${esc(DCR_DEFAULTS.letterheadTitle)}</div>
        <div style="font-size:13px; font-weight:800; color:#5ea337; margin-top:1px;">${esc(DCR_DEFAULTS.letterheadTagline)}</div>
        <div style="font-size:9.8px; color:#1e293b; font-weight:600; margin-top:2px; white-space:nowrap;">
          CIN : ${esc(DCR_DEFAULTS.cin)} &nbsp;&nbsp;&#128222; : ${esc(DCR_DEFAULTS.phone)} &nbsp;&nbsp;&#9993; : ${esc(DCR_DEFAULTS.email)}
        </div>
      </div>
    </div>

    <div style="text-align:center; margin-bottom:10px;">
      <div style="font-weight:800; font-size:13px; text-decoration:underline;">Annexure 2</div>
      <div style="font-weight:700; font-size:12px; margin-top:4px;">
        Agreement between Consumer &amp; Vendor for installation of grid connected rooftop solar (RTS) project under PM &ndash; Surya Ghar: Muft Bijli Yojana
      </div>
    </div>

    <p style="margin:6px 0; text-align:justify;">
      This agreement is executed on <strong>${esc(d.execDay)}</strong> (Day) of <strong>${esc(d.execMonth)}</strong> (Month) <strong>${esc(d.execYear)}</strong> (Year) for design, supply, installation, commissioning and 5-year comprehensive maintenance of RTS project/system along with warranty under PM Surya Ghar: Muft Bijli Yojana
    </p>

    <p style="margin:8px 0 3px; font-weight:700; text-align:center;">Between</p>
    <p style="margin:4px 0; text-align:justify;">
      <strong>${esc(d.consumerName)}</strong> (Name of Consumer) having address at <strong>${esc(d.consumerAddress)}</strong> (hereinafter referred to as first Party i.e. consumer/purchaser/owner of system).
    </p>
    <p style="margin:6px 0 3px; font-weight:700; text-align:center;">And</p>
    <p style="margin:4px 0; text-align:justify;">
      <strong>${esc(d.vendorName)}</strong> (Name of Vendor) having registered office at <strong>${esc(d.vendorAddress)}</strong> (hereinafter referred to as second Party i.e. Vendor/ contractor/ System Integrator).
    </p>

    <p style="margin:8px 0 3px; font-weight:700;">Whereas</p>
    <p style="margin:3px 0; text-align:justify;">
      First Party wishes to install a Grid Connected Rooftop Solar Plant on the rooftop of the residential building of the Consumer under PM Surya Ghar: Muft Bijli Yojana.
    </p>
    <p style="margin:8px 0 3px; font-weight:700;">And whereas</p>
    <p style="margin:3px 0; text-align:justify;">
      Second Party has verified availability of appropriate roof and found it feasible to install a Grid Connected Roof Top Solar plant and that the second party is willing to design, supply, install, test, commission and carry out Operation &amp; Maintenance of the Rooftop Solar plant for 5 year period.
    </p>
    <p style="margin:8px 0 4px;">On this day, the First Party and Second Party agree to the following:</p>

    <div style="font-weight:700; margin:8px 0 4px;">The First Party hereby undertakes to perform the following activities:</div>
    <ol style="margin:0 0 8px 18px; padding:0;">${firstPartyHtml}</ol>

    <div style="font-weight:700; margin:10px 0 4px;">The Second Party hereby undertakes to perform the following activities:</div>
    <ol style="margin:0 0 10px 18px; padding:0;">${secondPartyHtml}</ol>

    <div style="font-weight:700; margin:10px 0 4px; font-size:12px;">Mutually Agreed Terms of Payment</div>
    <p style="margin:4px 0 6px;">Both the parties hereby mutually agree to the total project cost and payment schedule as specified hereinafter:</p>

    <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:14px;">
      <thead>
        <tr>
          <th style="border:1px solid #475569; padding:5px 7px; width:56px; text-align:center;">Sr. No.</th>
          <th style="border:1px solid #475569; padding:5px 7px; text-align:center;">Payment Stage</th>
          <th style="border:1px solid #475569; padding:5px 7px; width:108px; text-align:center;">% of Total Project Cost</th>
          <th style="border:1px solid #475569; padding:5px 7px; width:125px; text-align:center;">Amount</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">1.</td>
          <td style="border:1px solid #475569; padding:5px 7px;"><strong>Phase 1 &mdash; Advance</strong><br/>(On or before signing Consumer-Vendor agreement)</td>
          <td style="border:1px solid #475569; padding:5px 7px; text-align:center; font-weight:700;">30%</td>
          <td style="border:1px solid #475569; padding:5px 7px;">Rs. ${esc(formatIndianRupeesPlain(d.payment.phase1))}/-</td>
        </tr>
        <tr>
          <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">2.</td>
          <td style="border:1px solid #475569; padding:5px 7px;"><strong>Phase 2 &mdash; After Installation</strong><br/>(Upon completion of installation at site)</td>
          <td style="border:1px solid #475569; padding:5px 7px; text-align:center; font-weight:700;">60%</td>
          <td style="border:1px solid #475569; padding:5px 7px;">Rs. ${esc(formatIndianRupeesPlain(d.payment.phase2))}/-</td>
        </tr>
        <tr>
          <td style="border:1px solid #475569; padding:5px 7px; text-align:center;">3.</td>
          <td style="border:1px solid #475569; padding:5px 7px;"><strong>Phase 3 &mdash; After Commissioning</strong><br/>(Upon DISCOM commissioning &amp; net metering)</td>
          <td style="border:1px solid #475569; padding:5px 7px; text-align:center; font-weight:700;">10%</td>
          <td style="border:1px solid #475569; padding:5px 7px;">Rs. ${esc(formatIndianRupeesPlain(d.payment.phase3))}/-</td>
        </tr>
        <tr>
          <td style="border:1px solid #475569; padding:5px 7px;"></td>
          <td style="border:1px solid #475569; padding:5px 7px; text-align:center; font-weight:700;">Total</td>
          <td style="border:1px solid #475569; padding:5px 7px; text-align:center; font-weight:700;">100%</td>
          <td style="border:1px solid #475569; padding:5px 7px; font-weight:700;">Rs. ${esc(formatIndianRupeesPlain(d.payment.total))}/-</td>
        </tr>
      </tbody>
    </table>

    <!-- SIGNATURE BLOCK -->
    <div style="display:grid; grid-template-columns:1fr 1fr; gap:20px; margin-top:16px; page-break-inside:avoid;">
      <div style="border:1px solid #cbd5e1; border-radius:6px; padding:10px 12px;">
        <div style="font-weight:700; margin-bottom:4px;">First Party</div>
        <div><strong>Name:</strong> ${esc(d.consumerName)}</div>
        <div style="margin-top:2px;"><strong>Address:</strong> ${esc(d.consumerAddress)}</div>
        <div style="margin-top:28px;">Sign: _______________________</div>
        <div style="margin-top:6px;">Date: ${esc(d.signDate)}</div>
      </div>
      <div style="border:1px solid #cbd5e1; border-radius:6px; padding:10px 12px;">
        <div style="font-weight:700; margin-bottom:4px;">Second Party</div>
        <div><strong>Name:</strong> ${esc(d.vendorName)}</div>
        <div style="margin-top:2px;"><strong>Address:</strong> ${esc(d.vendorAddress)}</div>
        <div style="display:flex; align-items:center; gap:10px; min-height:64px; margin-top:8px;">
          ${d.includeVendorSignSeal
            ? `<img src="${esc(d.signUrl)}" alt="Signature" style="height:36px; width:auto; object-fit:contain;" />
               <img src="${esc(d.stampUrl)}" onerror="this.onerror=null; this.src='${esc(DCR_DEFAULTS.dcStampFallbackUrl)}';" alt="Company Seal" style="height:62px; width:62px; object-fit:contain;" />`
            : `<div style="margin-top:20px;">Sign: ___________________ (Company Seal)</div>`}
        </div>
        <div style="margin-top:2px; font-size:10px; color:#475569;">${d.includeVendorSignSeal ? '(Authorized Signatory &amp; Company Seal)' : ''}</div>
        <div style="margin-top:4px;">Date: ${esc(d.signDate)}</div>
      </div>
    </div>

    <!-- OFFICIAL LETTERHEAD FOOTER -->
    <div style="margin-top:16px; padding-top:6px; border-top:1px solid #334155; text-align:center; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif; font-size:9.3px; color:#111827; line-height:1.35;">
      <div>${esc(DCR_DEFAULTS.footerOfficeLine)}</div>
      <div>${esc(DCR_DEFAULTS.footerFactoryLine)}</div>
    </div>
  </div>`;
}

function drawLetterhead(doc, pageW, pageH, margin, logoImg) {
  const headerTop = 9;
  if (logoImg && logoImg.dataUrl) {
    const logoH = 15.5;
    const logoW = logoH * ((logoImg.width || 1) / (logoImg.height || 1));
    doc.addImage(logoImg.dataUrl, 'JPEG', margin, headerTop, Math.min(34, logoW), logoH, 'agr_lh_logo', 'FAST');
  }
  const textCenterX = logoImg ? (margin + 36 + (pageW - margin)) / 2 : pageW / 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(17, 24, 39);
  doc.text(DCR_DEFAULTS.letterheadTitle, textCenterX, headerTop + 6, { align: 'center' });

  doc.setFontSize(10);
  doc.setTextColor(94, 163, 55);
  doc.text(DCR_DEFAULTS.letterheadTagline, textCenterX, headerTop + 10.8, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `CIN : ${DCR_DEFAULTS.cin}   |   Ph : ${DCR_DEFAULTS.phone}   |   Email : ${DCR_DEFAULTS.email}`,
    textCenterX,
    headerTop + 15.2,
    { align: 'center' }
  );

  doc.setDrawColor(101, 163, 13);
  doc.setLineWidth(1.0);
  doc.line(margin, headerTop + 18, pageW - margin, headerTop + 18);

  const footerY = pageH - 12;
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.35);
  doc.line(margin, footerY - 3, pageW - margin, footerY - 3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(17, 24, 39);
  doc.text(DCR_DEFAULTS.footerOfficeLine, pageW / 2, footerY + 0.5, { align: 'center' });
  doc.text(DCR_DEFAULTS.footerFactoryLine, pageW / 2, footerY + 4.1, { align: 'center' });
  doc.setTextColor(0, 0, 0);
}

/**
 * Generates compact multi-page A4 PDF for Annexure 2 (Vendor And Customer Agreement)
 * with 30% / 60% / 10% payment terms (well under 300 KB).
 */
export function buildVendorAgreementPdf(raw = {}, jsPdfCtor = null, assets = {}) {
  const d = normalizeAgreementData(raw);
  const Ctor = jsPdfCtor || (typeof window !== 'undefined' ? window.jspdf?.jsPDF : null);
  if (!Ctor) throw new Error('jsPDF library is not loaded.');

  const doc = new Ctor({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = 210;
  const pageH = 297;
  const margin = 15;
  const contentW = pageW - margin * 2;
  const bodyTop = 33;
  const bodyBottom = pageH - 20;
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

  const writeParagraph = (text, { bold = false, fontSize = 9.6, align = 'left', gap = 2.0, indent = 0 } = {}) => {
    doc.setFont('times', bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    const lines = doc.splitTextToSize(text, contentW - indent);
    const lineH = fontSize * 0.42;
    for (const ln of lines) {
      ensureSpace(lineH + 1);
      const x = align === 'center' ? pageW / 2 : margin + indent;
      doc.text(ln, x, y, align === 'center' ? { align: 'center' } : undefined);
      y += lineH;
    }
    y += gap;
  };

  // Header Title
  doc.setFont('times', 'bold');
  doc.setFontSize(12);
  doc.text('Annexure 2', pageW / 2, y, { align: 'center' });
  const anxW = doc.getTextWidth('Annexure 2');
  doc.setLineWidth(0.3);
  doc.line((pageW - anxW) / 2, y + 0.7, (pageW + anxW) / 2, y + 0.7);
  y += 5.5;

  writeParagraph(
    'Agreement between Consumer & Vendor for installation of grid connected rooftop solar (RTS) project under PM - Surya Ghar: Muft Bijli Yojana',
    { bold: true, fontSize: 10.5, align: 'center', gap: 3.5 }
  );

  writeParagraph(
    `This agreement is executed on ${d.execDay} (Day) of ${d.execMonth} (Month) ${d.execYear} (Year) for design, supply, installation, commissioning and 5-year comprehensive maintenance of RTS project/system along with warranty under PM Surya Ghar: Muft Bijli Yojana`,
    { gap: 2.2 }
  );

  writeParagraph('Between', { bold: true, align: 'center', gap: 1.5 });
  writeParagraph(
    `${d.consumerName} (Name of Consumer) having address at ${d.consumerAddress} (hereinafter referred to as first Party i.e. consumer/purchaser/owner of system).`,
    { gap: 2 }
  );
  writeParagraph('And', { bold: true, align: 'center', gap: 1.5 });
  writeParagraph(
    `${d.vendorName} (Name of Vendor) having registered office at ${d.vendorAddress} (hereinafter referred to as second Party i.e. Vendor/ contractor/ System Integrator).`,
    { gap: 2.5 }
  );

  writeParagraph('Whereas', { bold: true, gap: 0.8 });
  writeParagraph(
    'First Party wishes to install a Grid Connected Rooftop Solar Plant on the rooftop of the residential building of the Consumer under PM Surya Ghar: Muft Bijli Yojana.',
    { gap: 2 }
  );
  writeParagraph('And whereas', { bold: true, gap: 0.8 });
  writeParagraph(
    'Second Party has verified availability of appropriate roof and found it feasible to install a Grid Connected Roof Top Solar plant and that the second party is willing to design, supply, install, test, commission and carry out Operation & Maintenance of the Rooftop Solar plant for 5 year period.',
    { gap: 2 }
  );
  writeParagraph('On this day, the First Party and Second Party agree to the following:', { gap: 2.5 });

  // First Party
  writeParagraph('The First Party hereby undertakes to perform the following activities:', { bold: true, fontSize: 9.8, gap: 1.5 });
  FIRST_PARTY_POINTS.forEach((pt, idx) => {
    writeParagraph(`${idx + 1}. ${pt}`, { fontSize: 9.3, indent: 4, gap: 1.4 });
  });

  y += 1.5;
  // Second Party
  writeParagraph('The Second Party hereby undertakes to perform the following activities:', { bold: true, fontSize: 9.8, gap: 1.5 });
  SECOND_PARTY_POINTS.forEach(([title, body], idx) => {
    const full = title ? `${idx + 1}. ${title}: ${body}` : `${idx + 1}. ${body}`;
    writeParagraph(full, { fontSize: 9.2, indent: 4, gap: 1.5 });
  });

  // Payment Terms (30 / 60 / 10)
  ensureSpace(48);
  y += 2;
  writeParagraph('Mutually Agreed Terms of Payment', { bold: true, fontSize: 10.5, gap: 1.5 });
  writeParagraph('Both the parties hereby mutually agree to the total project cost and payment schedule as specified hereinafter:', { fontSize: 9.5, gap: 2.5 });

  const payBody = [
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
      body: payBody,
      theme: 'grid',
      styles: { font: 'times', fontSize: 9.5, textColor: [0, 0, 0], lineColor: [60, 60, 60], lineWidth: 0.25, cellPadding: 2.2 },
      headStyles: { fillColor: [255, 255, 255], textColor: [0, 0, 0], fontStyle: 'bold', halign: 'center' },
      columnStyles: {
        0: { cellWidth: 16, halign: 'center' },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 28, halign: 'center' },
        3: { cellWidth: 34 },
      },
      didDrawPage: () => drawLetterhead(doc, pageW, pageH, margin, logoImg),
    });
    y = doc.lastAutoTable.finalY + 8;
  } else {
    for (const r of payBody) {
      ensureSpace(4.5);
      doc.text(`${r[0]} ${typeof r[1] === 'string' ? r[1].replace(/\n/g, ' ') : r[1].content}`, margin, y);
      y += 4.2;
    }
    y += 5;
  }

  // Dual Signature Block (First Party & Second Party)
  ensureSpace(64);
  const colW = (contentW - 8) / 2;
  const leftX = margin;
  const rightX = margin + colW + 8;
  const boxTop = y;
  const boxH = 54;

  doc.setDrawColor(180, 180, 180);
  doc.setLineWidth(0.3);
  doc.rect(leftX, boxTop, colW, boxH);
  doc.rect(rightX, boxTop, colW, boxH);

  // First Party
  let ly = boxTop + 6;
  doc.setFont('times', 'bold');
  doc.setFontSize(10);
  doc.text('First Party', leftX + 4, ly);
  ly += 5;
  doc.setFont('times', 'normal');
  doc.setFontSize(9);
  doc.text(`Name: ${d.consumerName}`, leftX + 4, ly);
  ly += 4.5;
  const fpAddr = doc.splitTextToSize(`Address: ${d.consumerAddress}`, colW - 8);
  for (const ln of fpAddr.slice(0, 3)) { doc.text(ln, leftX + 4, ly); ly += 4; }
  doc.text('Sign: _______________________', leftX + 4, boxTop + boxH - 10);
  doc.text(`Date: ${d.signDate}`, leftX + 4, boxTop + boxH - 4.5);

  // Second Party
  let ry = boxTop + 6;
  doc.setFont('times', 'bold');
  doc.setFontSize(10);
  doc.text('Second Party', rightX + 4, ry);
  ry += 5;
  doc.setFont('times', 'normal');
  doc.setFontSize(9);
  doc.text(`Name: ${d.vendorName}`, rightX + 4, ry);
  ry += 4.5;
  const spAddr = doc.splitTextToSize(`Address: ${d.vendorAddress}`, colW - 8);
  for (const ln of spAddr.slice(0, 3)) { doc.text(ln, rightX + 4, ry); ry += 4; }

  if (d.includeVendorSignSeal) {
    if (signImg && signImg.dataUrl) {
      const sH = 10;
      const sW = Math.min(34, sH * ((signImg.width || 3) / (signImg.height || 1)));
      doc.addImage(signImg.dataUrl, 'JPEG', rightX + 4, boxTop + boxH - 22, sW, sH, 'agr_lh_sign', 'FAST');
    }
    if (stampImg && stampImg.dataUrl) {
      const stSz = 20;
      doc.addImage(stampImg.dataUrl, 'JPEG', rightX + colW - stSz - 6, boxTop + boxH - 27, stSz, stSz, 'agr_lh_stamp', 'FAST');
    }
    doc.setFontSize(7.5);
    doc.text('(Authorized Signatory & Company Seal)', rightX + 4, boxTop + boxH - 9);
  } else {
    doc.text('Sign: ________________ (Company Seal)', rightX + 4, boxTop + boxH - 10);
  }
  doc.setFontSize(9);
  doc.text(`Date: ${d.signDate}`, rightX + 4, boxTop + boxH - 4.5);

  return doc;
}
