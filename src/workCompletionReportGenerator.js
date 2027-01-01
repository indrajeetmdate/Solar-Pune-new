// ==============================================================================
// Work Completion Report for Solar Power Plant Generator (Residential Slot #15)
// Plain official format — WITHOUT Datlion Cnergy letterhead (exact MSEDCL format)
// Page 1: Technical Table (Sr.No 1–9) + Structural/Islanding Declaration + Sign
// Page 2: Guarantee Certificate Undertaking (5-yr CMC) + Self-Attested Aadhaar box
// Manual signature only (optional DC_Stamp.png seal).
// ==============================================================================

import { DCR_DEFAULTS } from './dcrDeclarationGenerator.js';

export const WCR_DEFAULTS = {
  vendorName: 'DATLION CNERGY PRIVATE LIMITED',
  sectorCategory: 'Private',
  warrantyDetails: '12 + 25 Years',
  mpptType: 'Single MPPT',
  earthingCount: 'Three',
  lightningArrester: 'Single',
};

function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeWcrData(raw = {}) {
  const panelCount = Math.max(1, Math.round(Number(raw.panelCount) || 6));
  const panelWp = Math.max(1, Math.round(Number(raw.panelWp) || 590));
  const calcKw = Math.round(((panelCount * panelWp) / 1000) * 1000) / 1000;
  const sysKwRaw = raw.systemCapacityKw !== undefined && raw.systemCapacityKw !== '' && Number(raw.systemCapacityKw) > 0
    ? Number(raw.systemCapacityKw)
    : calcKw;
  const sancKwRaw = raw.sanctionedCapacityKw !== undefined && raw.sanctionedCapacityKw !== '' && Number(raw.sanctionedCapacityKw) > 0
    ? Number(raw.sanctionedCapacityKw)
    : sysKwRaw;
  const invKw = Number(raw.inverterRatingKw) > 0 ? Number(raw.inverterRatingKw) : Math.ceil(sysKwRaw);
  const invCapKw = Number(raw.inverterCapacityKw) > 0 ? Number(raw.inverterCapacityKw) : invKw;

  return {
    vendorName: String(raw.vendorName || WCR_DEFAULTS.vendorName).trim(),
    consumerName: String(raw.consumerName || '').trim() || 'CONSUMER NAME',
    consumerNumber: String(raw.consumerNumber || '').trim() || '____________',
    siteAddress: String(raw.siteAddress || '').trim() || 'Pune, Maharashtra',
    sectorCategory: String(raw.sectorCategory || WCR_DEFAULTS.sectorCategory).trim(),
    sanctionNumber: String(raw.sanctionNumber || '').trim(),
    sanctionedCapacityKw: parseFloat(sancKwRaw.toFixed(2)),
    systemCapacityKw: parseFloat(sysKwRaw.toFixed(2)),
    panelMake: String(raw.panelMake || 'SOVA SOLAR').trim(),
    almmModelNumber: String(raw.almmModelNumber || '').trim(),
    panelWp,
    panelCount,
    panelCountPadded: String(panelCount).padStart(2, '0'),
    totalCapacityKwp: parseFloat(sysKwRaw.toFixed(2)),
    warrantyDetails: String(raw.warrantyDetails || WCR_DEFAULTS.warrantyDetails).trim(),
    inverterMakeModel: String(raw.inverterMakeModel || 'ENERTECH').trim(),
    inverterRatingKw: invKw,
    mpptType: String(raw.mpptType || WCR_DEFAULTS.mpptType).trim(),
    inverterCapacityKw: invCapKw,
    hpd: String(raw.hpd || '').trim(),
    mfgYear: String(raw.mfgYear || new Date().getFullYear()).trim(),
    earthingCount: String(raw.earthingCount || WCR_DEFAULTS.earthingCount).trim(),
    lightningArrester: String(raw.lightningArrester || WCR_DEFAULTS.lightningArrester).trim(),
    generationMeterNo: String(raw.generationMeterNo || '').trim(),
    aadhaarNumber: String(raw.aadhaarNumber || '').trim(),
    aadhaarImageUrl: raw.aadhaarImageUrl ? String(raw.aadhaarImageUrl) : '',
    includeStamp: raw.includeStamp !== false,
    stampUrl: String(raw.stampUrl || DCR_DEFAULTS.dcStampUrl),
  };
}

/**
 * Plain A4 HTML preview (NO letterhead) matching the attached 2-page Work Completion Report.
 */
export function buildWorkCompletionReportHtml(raw = {}) {
  const d = normalizeWcrData(raw);
  const cell = 'border:1px solid #000; padding:4px 6px; vertical-align:middle;';
  const cellCenter = 'border:1px solid #000; padding:4px 6px; text-align:center; vertical-align:middle;';

  return `
  <div class="wcr-wrapper" style="display:flex; flex-direction:column; gap:18px; background:#e2e8f0;">
    <!-- PAGE 1 -->
    <div class="wcr-page" style="font-family:Calibri,Arial,Helvetica,sans-serif; color:#000; background:#fff; padding:32px 38px 28px; font-size:11.5px; line-height:1.38; max-width:794px; min-height:1100px; margin:0 auto; box-sizing:border-box; width:100%;">
      <div style="text-align:center; font-weight:700; font-size:17px; margin-bottom:14px;">
        Work Completion Report for Solar Power Plant
      </div>

      <table style="width:100%; border-collapse:collapse; font-size:11.5px; margin-bottom:14px;">
        <thead>
          <tr>
            <th style="${cellCenter} width:48px; font-weight:700;">Sr.No</th>
            <th style="${cellCenter} width:245px; font-weight:700;">Component</th>
            <th style="${cellCenter} font-weight:700;">Observation</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="${cellCenter}">1</td>
            <td style="${cell}">Name</td>
            <td style="${cell}">${esc(d.consumerName)}</td>
          </tr>
          <tr>
            <td style="${cellCenter}">2</td>
            <td style="${cell}">Consumer number</td>
            <td style="${cell}">${esc(d.consumerNumber)}</td>
          </tr>
          <tr>
            <td style="${cellCenter}">3</td>
            <td style="${cell}">Site/Location With Complete Address</td>
            <td style="${cell}">${esc(d.siteAddress)}</td>
          </tr>
          <tr>
            <td style="${cellCenter}">4</td>
            <td style="${cell}">Category: Govt/Private Sector</td>
            <td style="${cell}">${esc(d.sectorCategory)}</td>
          </tr>
          <tr>
            <td style="${cellCenter}">5</td>
            <td style="${cell}">Sanction number</td>
            <td style="${cell}">${esc(d.sanctionNumber)}</td>
          </tr>
          <tr>
            <td rowspan="2" style="${cellCenter}">6</td>
            <td style="${cell}">Sanctioned Capacity of solar PV system (KW) Installed</td>
            <td style="${cell}">${esc(d.sanctionedCapacityKw)} Kw</td>
          </tr>
          <tr>
            <td style="${cell}">Capacity of solar PV system (KW)</td>
            <td style="${cell}">${esc(d.systemCapacityKw)} Kw</td>
          </tr>

          <!-- 7. Specification of the Modules -->
          <tr>
            <td rowspan="7" style="${cellCenter}">7</td>
            <td colspan="2" style="${cellCenter} font-weight:700;">Specification of the Modules</td>
          </tr>
          <tr>
            <td style="${cell}">Make of Module</td>
            <td style="${cell}">${esc(d.panelMake)}</td>
          </tr>
          <tr>
            <td style="${cell}">ALMM Model Number</td>
            <td style="${cell}">${esc(d.almmModelNumber)}</td>
          </tr>
          <tr>
            <td style="${cell}">Wattage per module</td>
            <td style="${cell}">${esc(d.panelWp)}Wp</td>
          </tr>
          <tr>
            <td style="${cell}">No. of Module</td>
            <td style="${cell}">${esc(d.panelCountPadded)}</td>
          </tr>
          <tr>
            <td style="${cell}">Total Capacity (KWP)</td>
            <td style="${cell}">${esc(d.totalCapacityKwp)} kwp</td>
          </tr>
          <tr>
            <td style="${cell}">Warrantee Details (Product + Performance)</td>
            <td style="${cell}">${esc(d.warrantyDetails)}</td>
          </tr>

          <!-- 8. PCU -->
          <tr>
            <td rowspan="7" style="${cellCenter}">8</td>
            <td colspan="2" style="${cellCenter} font-weight:700;">PCU</td>
          </tr>
          <tr>
            <td style="${cell}">Make &amp; Model number of Inverter</td>
            <td style="${cell}">${esc(d.inverterMakeModel)}</td>
          </tr>
          <tr>
            <td style="${cell}">Rating</td>
            <td style="${cell}">${esc(d.inverterRatingKw)} kw</td>
          </tr>
          <tr>
            <td style="${cell}">Type of charge controller/ MPPT</td>
            <td style="${cell}">${esc(d.mpptType)}</td>
          </tr>
          <tr>
            <td style="${cell}">Capacity of Inverter</td>
            <td style="${cell}">${esc(d.inverterCapacityKw)} Kw</td>
          </tr>
          <tr>
            <td style="${cell}">HPD</td>
            <td style="${cell}">${esc(d.hpd)}</td>
          </tr>
          <tr>
            <td style="${cell}">Year of manufacturing</td>
            <td style="${cell}">${esc(d.mfgYear)}</td>
          </tr>

          <!-- 9. Earthing and Protections -->
          <tr>
            <td rowspan="5" style="${cellCenter}">9</td>
            <td colspan="2" style="${cellCenter} font-weight:700;">Earthing and Protections</td>
          </tr>
          <tr>
            <td style="${cell}">No of Separate Earthings with earth Resistance</td>
            <td style="${cell}">${esc(d.earthingCount)}</td>
          </tr>
          <tr>
            <td colspan="2" style="${cell} font-size:11px;">
              It is certified that the Earth Resistance measure in presence of Licensed Electrical Contractor/ Supervisor and found in order i.e. &lt; 5 Ohms as per MNRE OM Dtd. 01-12-26 for CFA Component.
            </td>
          </tr>
          <tr>
            <td style="${cell}">Lightening Arrester</td>
            <td style="${cell}">${esc(d.lightningArrester)}</td>
          </tr>
          <tr>
            <td style="${cell}">Generation Meter No</td>
            <td style="${cell}">${esc(d.generationMeterNo)}</td>
          </tr>
        </tbody>
      </table>

      <p style="text-align:justify; font-size:11.5px; line-height:1.5; margin:16px 0 36px;">
        We ${esc(d.vendorName)} &amp; M/S ;- <strong>${esc(d.consumerName)}</strong> bearing Consumer Number
        <strong>${esc(d.consumerNumber)}</strong> Ensured structural stability of installed solar power plant and obtained requisite
        permissions from the concerned authority. If in future, by virtue of any means due to collapsing or
        damage to installed solar power plant, MSEDCL will not be held responsible for any loss to property or
        human life, if any.This is to Certified above Installed Solar PV System is working properly with electrical
        safety &amp; Islanding switch in case of any presence of backup inverter an arrangement should be made
        in such way the backup inverter supply should never be synchronized with solar inverter to avoid any
        electrical accident due to back feeding. We will be held responsible for non-working of islanding
        mechanism and back feed to the de-energized grid.
      </p>

      <div style="display:flex; justify-content:space-between; align-items:flex-end; margin-top:40px; padding:0 12px;">
        <div style="text-align:left;">
          ${d.includeStamp
            ? `<img src="${esc(d.stampUrl)}" onerror="this.onerror=null; this.src='${esc(DCR_DEFAULTS.dcStampFallbackUrl)}';" alt="Company Seal" style="height:64px; width:64px; object-fit:contain; display:block; margin-bottom:4px;" />`
            : `<div style="height:44px;"></div>`}
          <div>Signature [Vendor],</div>
        </div>
        <div style="text-align:right; padding-top:44px;">Signature [Consumer]</div>
      </div>
    </div>

    <!-- PAGE 2 -->
    <div class="wcr-page" style="font-family:Calibri,Arial,Helvetica,sans-serif; color:#000; background:#fff; padding:68px 46px 36px; font-size:12px; line-height:1.55; max-width:794px; min-height:1100px; margin:0 auto; box-sizing:border-box; width:100%; page-break-before:always;">
      <div style="font-weight:700; font-size:13px; margin-bottom:10px;">
        Guarantee Certificate Undertaking to be submitted by VENDOR
      </div>
      <p style="margin:0 0 80px 14px; text-align:justify;">
        The undersigned will provide the services to the consumers for repairs/maintenance of the RTS plant
        free of cost for 5 years of the comprehensive Maintenance Contract (CMC) period from the date of
        commissioning of the plant. Non performing/under-performing system component will be replaced/
        repaired free of cost in the CMC period
      </p>

      <div style="margin-left:14px; margin-bottom:44px;">
        <div style="min-height:48px;"></div>
        <div style="margin-bottom:8px;">Signature [Vendor]</div>
        <div style="display:flex; align-items:center; gap:14px;">
          <span>Stamp &amp; Seal</span>
          ${d.includeStamp
            ? `<img src="${esc(d.stampUrl)}" onerror="this.onerror=null; this.src='${esc(DCR_DEFAULTS.dcStampFallbackUrl)}';" alt="Company Seal" style="height:76px; width:76px; object-fit:contain;" />`
            : ''}
        </div>
      </div>

      <div style="margin-left:14px; margin-bottom:18px;">
        <div style="margin-bottom:10px;">Identity Details of Consumer: -</div>
        <div>Aadhar Number: ${esc(d.aadhaarNumber || '____________')}</div>
      </div>

      <div style="border:1.5px solid #000; width:82%; height:235px; margin:24px auto 0; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; gap:12px; font-size:15px; overflow:hidden; padding:6px; box-sizing:border-box;">
        ${d.aadhaarImageUrl
          ? `<img src="${esc(d.aadhaarImageUrl)}" alt="Aadhaar Card Copy" style="max-width:100%; max-height:100%; width:auto; height:auto; object-fit:contain; display:block;" />`
          : `<div>Upload Xerox of AADHAR CARD</div>
             <div>HERE SHOULD BE SELF ATTESTED</div>
             <div>BY CONSUMER</div>`}
      </div>
    </div>
  </div>`;
}

/**
 * Generates compact 2-page plain A4 PDF (NO letterhead, manual signature) under 300 KB.
 */
export function buildWorkCompletionReportPdf(raw = {}, JsPdfClass = null, assets = {}) {
  const Ctor = JsPdfClass || (typeof window !== 'undefined' ? window.jspdf?.jsPDF : null);
  if (!Ctor) throw new Error('jsPDF library is not loaded yet.');
  const d = normalizeWcrData(raw);
  const stampImg = assets?.stampImg || null;
  const aadhaarImg = assets?.aadhaarImg || null;

  const doc = new Ctor({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = 210;
  const margin = 15;
  const contentW = pageW - margin * 2;
  const colSr = 13;
  const colComp = 62;
  const colObs = contentW - colSr - colComp;

  doc.setDrawColor(0, 0, 0);
  doc.setTextColor(0, 0, 0);
  doc.setLineWidth(0.25);

  // ==========================================================================
  // PAGE 1 — Work Completion Report Table & Declaration
  // ==========================================================================
  let y = 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text('Work Completion Report for Solar Power Plant', pageW / 2, y, { align: 'center' });
  y += 7;

  const drawCell = (x, cy, w, h, text, opts = {}) => {
    doc.rect(x, cy, w, h);
    doc.setFont('helvetica', opts.bold ? 'bold' : 'normal');
    doc.setFontSize(opts.fontSize || 9.1);
    const padX = opts.padX !== undefined ? opts.padX : 2;
    const lines = doc.splitTextToSize(String(text == null ? '' : text), Math.max(4, w - padX * 2));
    const lineH = opts.lineH || 4;
    const totalH = lines.length * lineH;
    let ty = cy + (h - totalH) / 2 + lineH * 0.78;
    if (opts.align === 'center') {
      doc.text(lines, x + w / 2, ty, { align: 'center' });
    } else {
      doc.text(lines, x + padX, ty);
    }
  };

  const rowHFor = (comp, obs, minH = 6.2) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.1);
    const cLines = doc.splitTextToSize(String(comp || ''), colComp - 4);
    const oLines = doc.splitTextToSize(String(obs || ''), colObs - 4);
    return Math.max(minH, Math.max(cLines.length, oLines.length) * 4 + 2.4);
  };

  // Header
  drawCell(margin, y, colSr, 7.2, 'Sr.No', { bold: true, align: 'center', fontSize: 9.2 });
  drawCell(margin + colSr, y, colComp, 7.2, 'Component', { bold: true, align: 'center', fontSize: 9.2 });
  drawCell(margin + colSr + colComp, y, colObs, 7.2, 'Observation', { bold: true, align: 'center', fontSize: 9.2 });
  y += 7.2;

  const simpleRows = [
    ['1', 'Name', d.consumerName],
    ['2', 'Consumer number', d.consumerNumber],
    ['3', 'Site/Location With Complete Address', d.siteAddress],
    ['4', 'Category: Govt/Private Sector', d.sectorCategory],
    ['5', 'Sanction number', d.sanctionNumber],
  ];
  for (const [sr, comp, obs] of simpleRows) {
    const rh = rowHFor(comp, obs, 6.2);
    drawCell(margin, y, colSr, rh, sr, { align: 'center' });
    drawCell(margin + colSr, y, colComp, rh, comp);
    drawCell(margin + colSr + colComp, y, colObs, rh, obs);
    y += rh;
  }

  // Row 6 (2 sub-rows)
  const r6a = rowHFor('Sanctioned Capacity of solar PV system (KW) Installed', `${d.sanctionedCapacityKw} Kw`, 6.8);
  const r6b = rowHFor('Capacity of solar PV system (KW)', `${d.systemCapacityKw} Kw`, 6.2);
  drawCell(margin, y, colSr, r6a + r6b, '6', { align: 'center' });
  drawCell(margin + colSr, y, colComp, r6a, 'Sanctioned Capacity of solar PV system (KW) Installed');
  drawCell(margin + colSr + colComp, y, colObs, r6a, `${d.sanctionedCapacityKw} Kw`);
  y += r6a;
  drawCell(margin + colSr, y, colComp, r6b, 'Capacity of solar PV system (KW)');
  drawCell(margin + colSr + colComp, y, colObs, r6b, `${d.systemCapacityKw} Kw`);
  y += r6b;

  const drawGroupedSection = (sr, title, items) => {
    const hdrH = 6.4;
    const itemHeights = items.map((it) => {
      if (it.merged) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.6);
        const lines = doc.splitTextToSize(it.text, colComp + colObs - 4);
        return Math.max(8.5, lines.length * 3.8 + 2.8);
      }
      return rowHFor(it.label, it.val, 6.0);
    });
    const totalH = hdrH + itemHeights.reduce((a, b) => a + b, 0);
    drawCell(margin, y, colSr, totalH, sr, { align: 'center' });
    drawCell(margin + colSr, y, colComp + colObs, hdrH, title, { bold: true, align: 'center', fontSize: 9.4 });
    let iy = y + hdrH;
    items.forEach((it, idx) => {
      const h = itemHeights[idx];
      if (it.merged) {
        drawCell(margin + colSr, iy, colComp + colObs, h, it.text, { fontSize: 8.5, lineH: 3.7 });
      } else {
        drawCell(margin + colSr, iy, colComp, h, it.label);
        drawCell(margin + colSr + colComp, iy, colObs, h, it.val);
      }
      iy += h;
    });
    y += totalH;
  };

  drawGroupedSection('7', 'Specification of the Modules', [
    { label: 'Make of Module', val: d.panelMake },
    { label: 'ALMM Model Number', val: d.almmModelNumber },
    { label: 'Wattage per module', val: `${d.panelWp}Wp` },
    { label: 'No. of Module', val: d.panelCountPadded },
    { label: 'Total Capacity (KWP)', val: `${d.totalCapacityKwp} kwp` },
    { label: 'Warrantee Details (Product + Performance)', val: d.warrantyDetails },
  ]);

  drawGroupedSection('8', 'PCU', [
    { label: 'Make & Model number of Inverter', val: d.inverterMakeModel },
    { label: 'Rating', val: `${d.inverterRatingKw} kw` },
    { label: 'Type of charge controller/ MPPT', val: d.mpptType },
    { label: 'Capacity of Inverter', val: `${d.inverterCapacityKw} Kw` },
    { label: 'HPD', val: d.hpd },
    { label: 'Year of manufacturing', val: d.mfgYear },
  ]);

  drawGroupedSection('9', 'Earthing and Protections', [
    { label: 'No of Separate Earthings with earth Resistance', val: d.earthingCount },
    {
      merged: true,
      text: 'It is certified that the Earth Resistance measure in presence of Licensed Electrical Contractor/ Supervisor and found in order i.e. < 5 Ohms as per MNRE OM Dtd. 01-12-26 for CFA Component.',
    },
    { label: 'Lightening Arrester', val: d.lightningArrester },
    { label: 'Generation Meter No', val: d.generationMeterNo },
  ]);

  // Declaration paragraph
  y += 8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.4);
  const declText =
    `We ${d.vendorName} & M/S ;- ${d.consumerName} bearing Consumer Number ${d.consumerNumber} ` +
    'Ensured structural stability of installed solar power plant and obtained requisite permissions from the concerned authority. ' +
    'If in future, by virtue of any means due to collapsing or damage to installed solar power plant, MSEDCL will not be held responsible for any loss to property or human life, if any. ' +
    'This is to Certified above Installed Solar PV System is working properly with electrical safety & Islanding switch in case of any presence of backup inverter an arrangement should be made in such way the backup inverter supply should never be synchronized with solar inverter to avoid any electrical accident due to back feeding. ' +
    'We will be held responsible for non-working of islanding mechanism and back feed to the de-energized grid.';
  const declLines = doc.splitTextToSize(declText, contentW);
  for (const ln of declLines) {
    doc.text(ln, margin, y);
    y += 4.55;
  }

  // Page 1 signatures (manual signature + optional stamp on vendor side)
  const sigY = Math.min(272, Math.max(y + 18, 252));
  if (d.includeStamp && stampImg && stampImg.dataUrl) {
    doc.addImage(stampImg.dataUrl, 'JPEG', margin + 2, sigY - 22, 18, 18, 'wcr_stamp_1', 'FAST');
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('Signature [Vendor],', margin, sigY);
  doc.text('Signature [Consumer]', pageW - margin, sigY, { align: 'right' });

  // ==========================================================================
  // PAGE 2 — Guarantee Certificate Undertaking & Aadhaar Box
  // ==========================================================================
  doc.addPage();
  let y2 = 34;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Guarantee Certificate Undertaking to be submitted by VENDOR', margin + 2, y2);
  y2 += 9;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.2);
  const cmcText =
    'The undersigned will provide the services to the consumers for repairs/maintenance of the RTS plant ' +
    'free of cost for 5 years of the comprehensive Maintenance Contract (CMC) period from the date of ' +
    'commissioning of the plant. Non performing/under-performing system component will be replaced/ ' +
    'repaired free of cost in the CMC period';
  const cmcLines = doc.splitTextToSize(cmcText, contentW - 8);
  for (const ln of cmcLines) {
    doc.text(ln, margin + 6, y2);
    y2 += 5.4;
  }

  y2 += 34;
  doc.setFontSize(10.2);
  doc.text('Signature [Vendor]', margin + 6, y2);
  y2 += 12;
  doc.text('Stamp & Seal', margin + 6, y2);
  if (d.includeStamp && stampImg && stampImg.dataUrl) {
    doc.addImage(stampImg.dataUrl, 'JPEG', margin + 36, y2 - 12, 22, 22, 'wcr_stamp_2', 'FAST');
  }

  y2 += 24;
  doc.text('Identity Details of Consumer: -', margin + 6, y2);
  y2 += 9;
  doc.text(`Aadhar Number: ${d.aadhaarNumber || '____________'}`, margin + 6, y2);

  y2 += 16;
  const boxX = margin + 16;
  const boxW = contentW - 32;
  const boxH = 68;
  doc.setLineWidth(0.35);
  doc.rect(boxX, y2, boxW, boxH);
  if (aadhaarImg && aadhaarImg.dataUrl) {
    const pad = 2.5;
    const maxW = boxW - pad * 2;
    const maxH = boxH - pad * 2;
    const ratio = (aadhaarImg.width || 1.6) / (aadhaarImg.height || 1);
    let imgW = maxW;
    let imgH = imgW / ratio;
    if (imgH > maxH) {
      imgH = maxH;
      imgW = imgH * ratio;
    }
    const imgX = boxX + (boxW - imgW) / 2;
    const imgY = y2 + (boxH - imgH) / 2;
    doc.addImage(aadhaarImg.dataUrl, 'JPEG', imgX, imgY, imgW, imgH, 'wcr_aadhaar_img', 'FAST');
  } else {
    doc.setFontSize(12);
    doc.text('Upload Xerox of AADHAR CARD', pageW / 2, y2 + 24, { align: 'center' });
    doc.text('HERE SHOULD BE SELF ATTESTED', pageW / 2, y2 + 37, { align: 'center' });
    doc.text('BY CONSUMER', pageW / 2, y2 + 50, { align: 'center' });
  }

  return doc;
}
