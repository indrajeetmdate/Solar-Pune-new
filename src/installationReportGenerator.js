// ==============================================================================
// Annexure-I Installation Report of RE Gen. System Generator (Residential Slot #16)
// Plain official format — WITHOUT Datlion Cnergy letterhead (exact MSEDCL format)
// Page 1: Renewable Energy Generating System — Annexure-I (Commissioning Report)
// Page 2: Proforma-A — Commissioning Report (Provisional) + MSEDCL Officer sign
// Manual signature only (optional DC_Stamp.png seal).
// ==============================================================================

import { DCR_DEFAULTS, formatDashedDate } from './dcrDeclarationGenerator.js';

export const IRE_DEFAULTS = {
  vendorName: 'DATLION CNERGY PRIVATE LIMITED',
  reArrangementType: 'Net Metering Arrangement',
  reSource: 'Solar',
  capacityType: 'Residential Subsidize',
  projectModel: 'Capex',
};

function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtKw3(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return '0.000';
  return n.toFixed(3);
}

export function normalizeIreData(raw = {}) {
  const panelCount = Math.max(1, Math.round(Number(raw.panelCount) || 6));
  const panelWp = Math.max(1, Math.round(Number(raw.panelWp) || 590));
  const calcKw = Math.round(((panelCount * panelWp) / 1000) * 1000) / 1000;
  const rooftopKw = raw.rooftopKw !== undefined && raw.rooftopKw !== '' && Number(raw.rooftopKw) >= 0
    ? Number(raw.rooftopKw)
    : calcKw;
  const groundKw = raw.groundKw !== undefined && raw.groundKw !== '' && Number(raw.groundKw) >= 0
    ? Number(raw.groundKw)
    : 0;
  const totalKw = raw.sanctionedCapacityKw !== undefined && raw.sanctionedCapacityKw !== '' && Number(raw.sanctionedCapacityKw) > 0
    ? Number(raw.sanctionedCapacityKw)
    : (rooftopKw + groundKw || calcKw);
  const rooftopPlusGroundKw = raw.rooftopPlusGroundKw !== undefined && raw.rooftopPlusGroundKw !== '' && Number(raw.rooftopPlusGroundKw) >= 0
    ? Number(raw.rooftopPlusGroundKw)
    : (rooftopKw + groundKw);
  const invKw = Number(raw.inverterCapacityKw) > 0 ? Number(raw.inverterCapacityKw) : Math.ceil(totalKw);
  const installDate = String(raw.installationDate || formatDashedDate()).trim();

  return {
    vendorName: String(raw.vendorName || IRE_DEFAULTS.vendorName).trim(),
    consumerName: String(raw.consumerName || '').trim() || 'CONSUMER NAME',
    consumerNumber: String(raw.consumerNumber || '').trim() || '____________',
    mobileNumber: String(raw.mobileNumber || '').trim(),
    emailAddress: String(raw.emailAddress || '').trim(),
    installationAddress: String(raw.installationAddress || '').trim() || 'Pune, Maharashtra',
    reArrangementType: String(raw.reArrangementType || IRE_DEFAULTS.reArrangementType).trim(),
    reSource: String(raw.reSource || '').trim(),
    sanctionedCapacityKw: totalKw,
    capacityType: String(raw.capacityType || IRE_DEFAULTS.capacityType).trim(),
    projectModel: String(raw.projectModel || IRE_DEFAULTS.projectModel).trim(),
    rooftopKw,
    rooftopPlusGroundKw,
    groundKw,
    installationDate: installDate,
    inverterDetails: String(raw.inverterDetails || 'Enertech On-Grid String Inverter').trim(),
    inverterCapacityKw: invKw,
    panelMake: String(raw.panelMake || 'SOVA SOLAR').trim(),
    panelCount,
    panelWp,
    inspectionDate: String(raw.inspectionDate || installDate).trim(),
    ceLetterNo: String(raw.ceLetterNo || '').trim(),
    ceLetterDate: String(raw.ceLetterDate || '').trim(),
    includeStamp: raw.includeStamp !== false,
    stampUrl: String(raw.stampUrl || DCR_DEFAULTS.dcStampUrl),
  };
}

/**
 * Plain A4 HTML preview (NO letterhead) matching the attached 2-page Annexure-I + Proforma-A PDF.
 */
export function buildInstallationReportHtml(raw = {}) {
  const d = normalizeIreData(raw);
  const c = 'border:1px solid #000; padding:4px 7px; vertical-align:middle;';
  const cc = 'border:1px solid #000; padding:4px 5px; text-align:center; vertical-align:middle;';

  const rows = [
    ['1', 'Name of the Consumer', d.consumerName],
    ['2', 'Consumer Number', d.consumerNumber],
    ['3', 'Mobile Number', d.mobileNumber],
    ['4', 'E-mail', d.emailAddress],
    ['6', 'Address of Installation', d.installationAddress],
    ['8', 'RE Arrangement Type', d.reArrangementType],
    ['9', 'RE Source', d.reSource],
    ['10', 'Sanctioned Capacity(KW)', `${fmtKw3(d.sanctionedCapacityKw)} Kw`],
    ['11', 'Capacity Type', d.capacityType],
    ['12', 'Project Model', d.projectModel],
    ['13', 'RE installed Capacity(Rooftop)(KW)', `${fmtKw3(d.rooftopKw)} Kw`],
    ['14', 'RE installed Capacity(Rooftop + Ground)(KW)', `${fmtKw3(d.rooftopPlusGroundKw)} Kw`],
    ['15', 'RE installed Capacity(Ground)(KW)', `${fmtKw3(d.groundKw)} Kw`],
    ['16', 'Installation date', d.installationDate],
    ['18', 'SolarPV Details', '', true],
    ['19', 'Inverter', d.inverterDetails],
    ['20', 'Capacity(KW)', `${d.inverterCapacityKw} Kw`],
    ['21', 'PV Module Make', d.panelMake],
    ['22', 'No .of PV Modules', String(d.panelCount)],
    ['23', 'Module Capacity (KW)', `${d.panelWp} W`],
  ];

  const rowsHtml = rows.map(([sr, part, val, isBold]) => `
    <tr>
      <td style="${cc}">${esc(sr)}</td>
      <td style="${c}${isBold ? ' font-weight:700;' : ''}">${esc(part)}</td>
      <td style="${c}">${esc(val)}</td>
    </tr>
  `).join('');

  return `
  <div class="ire-wrapper" style="display:flex; flex-direction:column; gap:18px; background:#e2e8f0;">
    <!-- PAGE 1: Annexure-I -->
    <div class="ire-page" style="font-family:Arial,Helvetica,sans-serif; color:#000; background:#fff; padding:38px 36px 32px; font-size:12px; line-height:1.38; max-width:794px; min-height:1100px; margin:0 auto; box-sizing:border-box; width:100%;">
      <table style="width:100%; border-collapse:collapse; font-size:12px;">
        <thead>
          <tr>
            <th colspan="3" style="border:1px solid #000; padding:12px 10px; text-align:center; font-size:15px; line-height:1.45;">
              <div>Renewable Energy Generating System</div>
              <div>Annexure-I</div>
              <div>(Commissioning Report for RE System)</div>
            </th>
          </tr>
          <tr>
            <th style="${cc} width:48px; font-weight:700;">SNo</th>
            <th style="${c} width:215px; font-weight:700; text-align:center;">Particulars</th>
            <th style="${c} font-weight:700;">As Commissioned</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      <div style="margin-top:88px; font-weight:700; font-size:12.5px;">Signature of Consumer</div>
    </div>

    <!-- PAGE 2: Proforma-A -->
    <div class="ire-page" style="font-family:Arial,Helvetica,sans-serif; color:#000; background:#fff; padding:54px 44px 36px; font-size:12.5px; line-height:1.65; max-width:794px; min-height:1100px; margin:0 auto; box-sizing:border-box; width:100%; page-break-before:always;">
      <div style="text-align:center; font-weight:700; font-size:13px; margin-bottom:26px;">Proforma-A</div>
      <div style="text-align:center; font-weight:700; font-size:12.5px; line-height:1.6; margin-bottom:24px;">
        COMMISSIONING REPORT (PROVISIONAL) FOR GRID CONNECTED SOLAR<br/>
        PHOTOVOLTAIC POWER PLANT (with Net-metering facility)
      </div>

      <p style="text-align:justify; margin:0 0 88px;">
        Certified that a Grid Connected SPV Power Plant of <strong>${esc(fmtKw3(d.sanctionedCapacityKw))} KWp</strong> capacity has been installed at the
        site <strong>${esc(d.installationAddress)}</strong> which has been installed by <strong>${esc(d.vendorName)}</strong> on dated
        <strong>${esc(d.installationDate)}</strong>. The system is as per BIS/MNRE specifications. The system has been checked for its performance and
        found in order for further commissioning.
      </p>

      <div style="display:flex; justify-content:space-between; align-items:flex-end; font-weight:700; font-size:12px; margin-bottom:96px; padding:0 6px;">
        <div>Signature of the beneficiary</div>
        <div style="text-align:center;">
          ${d.includeStamp
            ? `<img src="${esc(d.stampUrl)}" onerror="this.onerror=null; this.src='${esc(DCR_DEFAULTS.dcStampFallbackUrl)}';" alt="Company Seal" style="height:68px; width:68px; object-fit:contain; display:block; margin:0 auto 6px;" />`
            : `<div style="height:44px;"></div>`}
          <div>Signature of the agency with name, seal and date</div>
        </div>
      </div>

      <p style="text-align:justify; text-indent:28px; margin:0 0 88px;">
        The above RTS installation has been inspected by me for Pre-Commissioning Testing of
        Roof Top Solar Connection on date <strong>${esc(d.inspectionDate)}</strong> as per guidelines issued by the office of The Chief
        Engineer vide letter no <strong>${esc(d.ceLetterNo || '______')}</strong> on date <strong>${esc(d.ceLetterDate || '_______________')}</strong> and found in order for commissioning.
      </p>

      <div style="font-weight:700; font-size:12px; line-height:1.45;">
        <div>Signature of the MSEDCL Officer</div>
        <div>Name,</div>
        <div>Designation Date</div>
        <div>and seal</div>
      </div>
    </div>
  </div>`;
}

/**
 * Generates compact 2-page plain A4 PDF (NO letterhead, manual signature) under 300 KB.
 */
export function buildInstallationReportPdf(raw = {}, JsPdfClass = null, assets = {}) {
  const Ctor = JsPdfClass || (typeof window !== 'undefined' ? window.jspdf?.jsPDF : null);
  if (!Ctor) throw new Error('jsPDF library is not loaded yet.');
  const d = normalizeIreData(raw);
  const stampImg = assets?.stampImg || null;

  const doc = new Ctor({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = 210;
  const margin = 15;
  const contentW = pageW - margin * 2;
  const colSr = 13;
  const colPart = 54;
  const colVal = contentW - colSr - colPart;

  doc.setDrawColor(0, 0, 0);
  doc.setTextColor(0, 0, 0);
  doc.setLineWidth(0.25);

  // ==========================================================================
  // PAGE 1 — Renewable Energy Generating System Annexure-I
  // ==========================================================================
  let y = 18;
  const titleH = 26;
  doc.rect(margin, y, contentW, titleH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text('Renewable Energy Generating System', pageW / 2, y + 8.5, { align: 'center' });
  doc.text('Annexure-I', pageW / 2, y + 15.2, { align: 'center' });
  doc.text('(Commissioning Report for RE System)', pageW / 2, y + 22, { align: 'center' });
  y += titleH;

  const drawCell = (x, cy, w, h, text, opts = {}) => {
    doc.rect(x, cy, w, h);
    doc.setFont('helvetica', opts.bold ? 'bold' : 'normal');
    doc.setFontSize(opts.fontSize || 9.8);
    const lines = doc.splitTextToSize(String(text == null ? '' : text), Math.max(4, w - 4));
    const lineH = 4.2;
    const totalH = lines.length * lineH;
    const ty = cy + (h - totalH) / 2 + lineH * 0.78;
    if (opts.align === 'center') {
      doc.text(lines, x + w / 2, ty, { align: 'center' });
    } else {
      doc.text(lines, x + 2.2, ty);
    }
  };

  drawCell(margin, y, colSr, 8, 'SNo', { bold: true, align: 'center' });
  drawCell(margin + colSr, y, colPart, 8, 'Particulars', { bold: true, align: 'center' });
  drawCell(margin + colSr + colPart, y, colVal, 8, 'As Commissioned', { bold: true });
  y += 8;

  const rows = [
    ['1', 'Name of the Consumer', d.consumerName],
    ['2', 'Consumer Number', d.consumerNumber],
    ['3', 'Mobile Number', d.mobileNumber],
    ['4', 'E-mail', d.emailAddress],
    ['6', 'Address of Installation', d.installationAddress],
    ['8', 'RE Arrangement Type', d.reArrangementType],
    ['9', 'RE Source', d.reSource],
    ['10', 'Sanctioned Capacity(KW)', `${fmtKw3(d.sanctionedCapacityKw)} Kw`],
    ['11', 'Capacity Type', d.capacityType],
    ['12', 'Project Model', d.projectModel],
    ['13', 'RE installed Capacity(Rooftop)(KW)', `${fmtKw3(d.rooftopKw)} Kw`],
    ['14', 'RE installed Capacity(Rooftop + Ground)(KW)', `${fmtKw3(d.rooftopPlusGroundKw)} Kw`],
    ['15', 'RE installed Capacity(Ground)(KW)', `${fmtKw3(d.groundKw)} Kw`],
    ['16', 'Installation date', d.installationDate],
    ['18', 'SolarPV Details', '', true],
    ['19', 'Inverter', d.inverterDetails],
    ['20', 'Capacity(KW)', `${d.inverterCapacityKw} Kw`],
    ['21', 'PV Module Make', d.panelMake],
    ['22', 'No .of PV Modules', String(d.panelCount)],
    ['23', 'Module Capacity (KW)', `${d.panelWp} W`],
  ];

  for (const [sr, part, val, isBold] of rows) {
    doc.setFont('helvetica', isBold ? 'bold' : 'normal');
    doc.setFontSize(9.6);
    const pLines = doc.splitTextToSize(String(part || ''), colPart - 4.4);
    const vLines = doc.splitTextToSize(String(val || ''), colVal - 4.4);
    const rh = Math.max(7.2, Math.max(pLines.length, vLines.length) * 4.3 + 2.8);
    drawCell(margin, y, colSr, rh, sr, { align: 'center', fontSize: 9.2 });
    drawCell(margin + colSr, y, colPart, rh, part, { bold: Boolean(isBold), fontSize: 9.6 });
    drawCell(margin + colSr + colPart, y, colVal, rh, val, { fontSize: 9.6 });
    y += rh;
  }

  y += 28;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Signature of Consumer', margin, Math.min(272, y));

  // ==========================================================================
  // PAGE 2 — Proforma-A (Commissioning Report Provisional)
  // ==========================================================================
  doc.addPage();
  let y2 = 28;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Proforma-A', pageW / 2, y2, { align: 'center' });
  y2 += 12;
  doc.setFontSize(10.4);
  doc.text('COMMISSIONING REPORT (PROVISIONAL) FOR GRID CONNECTED SOLAR', pageW / 2, y2, { align: 'center' });
  y2 += 6.5;
  doc.text('PHOTOVOLTAIC POWER PLANT (with Net-metering facility)', pageW / 2, y2, { align: 'center' });
  y2 += 14;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  const p1 =
    `Certified that a Grid Connected SPV Power Plant of ${fmtKw3(d.sanctionedCapacityKw)} KWp capacity has been installed at the ` +
    `site ${d.installationAddress} which has been installed by ${d.vendorName} on dated ${d.installationDate}. ` +
    'The system is as per BIS/MNRE specifications. The system has been checked for its performance and found in order for further commissioning.';
  const p1Lines = doc.splitTextToSize(p1, contentW);
  for (const ln of p1Lines) {
    doc.text(ln, margin, y2);
    y2 += 6;
  }

  y2 += 40;
  if (d.includeStamp && stampImg && stampImg.dataUrl) {
    doc.addImage(stampImg.dataUrl, 'JPEG', pageW - margin - 52, y2 - 26, 22, 22, 'ire_stamp_1', 'FAST');
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Signature of the beneficiary', margin + 2, y2);
  doc.text('Signature of the agency with name, seal and date', pageW - margin, y2, { align: 'right' });

  y2 += 42;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  const p2 =
    `The above RTS installation has been inspected by me for Pre-Commissioning Testing of Roof Top Solar Connection on date ${d.inspectionDate} ` +
    `as per guidelines issued by the office of The Chief Engineer vide letter no ${d.ceLetterNo || '______'} ` +
    `on date ${d.ceLetterDate || '_______________'} and found in order for commissioning.`;
  const p2Lines = doc.splitTextToSize(p2, contentW);
  for (const ln of p2Lines) {
    doc.text(ln, margin, y2);
    y2 += 6;
  }

  y2 += 42;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Signature of the MSEDCL Officer', margin, y2);
  y2 += 5.2;
  doc.text('Name,', margin, y2);
  y2 += 5.2;
  doc.text('Designation Date', margin, y2);
  y2 += 5.2;
  doc.text('and seal', margin, y2);

  return doc;
}
