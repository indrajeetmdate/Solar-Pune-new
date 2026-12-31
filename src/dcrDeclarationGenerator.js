// ==============================================================================
// DCR Declaration (Annexure-I) Generator — Official Datlion Cnergy Pvt. Ltd. Letterhead
// PM Surya Ghar: Muft Bijli Yojana — Declaration by Empanelled Vendor
// Matches the official Ministry of New and Renewable Energy format verbatim.
// ==============================================================================

export const DCR_DEFAULTS = {
  letterheadTitle: 'DATLION CNERGY PVT. LTD.',
  letterheadTagline: 'Clean Energy Solutions',
  cin: 'U27201PN2025PTC243879',
  phone: '(+91) 8956340980',
  email: 'datlioncnergy@gmail.com',
  footerOfficeLine: 'Office : SN. 32/2B PL 4 Erandawana, Shramasaphalya Socy, Deccan Gymkhana, Pune \u2013 411004',
  footerFactoryLine: 'Manufacturing Unit: S.No. 2/1, Shed No. 1, Shashitara Pratishthan BJP Office, Mahadeo Nagar, Hingane, Pune\u2013 411051',
  vendorName: 'DATLION CNERGY PRIVATE LIMITED',
  vendorAddress: 'SN 32/2B PL 4 Erandwana, Shramasaphalya Socy, Deccan Gymkhana, Pune - 411004',
  signatoryName: 'Agneya Date',
  signatoryDesignation: 'Director',
  recipientLines: [
    'To,',
    'Mission Director',
    'PM Surya Ghar: Muft Bijli Yojana',
    'Ministry of New and Renewable Energy',
    'Atal Akshay Urja Bhawan',
    'Lodi Road, New Delhi 110003',
  ],
  subject: 'Declaration Regarding Non-Usage of Solar Module/ Inverter Serial Numbers Elsewhere',
  logoUrl: 'logo.png',
  logoFallbackUrl: 'https://bfkxdpripwjxenfvwpfu.supabase.co/storage/v1/object/public/Logo/DC_Energy.png',
  dcStampUrl: 'src/assets/DC_Stamp.png',
  dcStampFallbackUrl: 'https://supabase.cnergy.co.in/storage/v1/object/public/Logo/DC_Stamp.png',
  signUrl: 'https://supabase.cnergy.co.in/storage/v1/object/public/Logo/AC_sign.png',
};

export function formatDottedDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

export function formatDashedDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

export function parseBulkSerials(rawText = '') {
  return String(rawText || '')
    .split(/[\r\n,;\t]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function computeTotalModuleKw(modules = []) {
  const totalWp = (Array.isArray(modules) ? modules : []).reduce((sum, m) => {
    const wp = Number(m?.capacityWp) || 0;
    return sum + Math.max(0, wp);
  }, 0);
  return Math.round((totalWp / 1000) * 1000) / 1000;
}

export function formatPlantKw(kw) {
  const n = Number(kw) || 0;
  return Number.isInteger(n) ? `${n}KW` : `${parseFloat(n.toFixed(2))}KW`;
}

function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeDcrData(raw = {}) {
  const modules = Array.isArray(raw.modules) && raw.modules.length > 0
    ? raw.modules.map((m) => ({
        capacityWp: Number(m?.capacityWp) || 0,
        make: String(m?.make || '').trim(),
        serial: String(m?.serial || '').trim(),
      }))
    : [{ capacityWp: 590, make: 'Sova Solar Ltd.', serial: '' }];

  const inverters = Array.isArray(raw.inverters) && raw.inverters.length > 0
    ? raw.inverters.map((inv) => ({
        capacityKw: Number(inv?.capacityKw) || 0,
        make: String(inv?.make || '').trim(),
        serial: String(inv?.serial || '').trim(),
      }))
    : [{ capacityKw: 4, make: 'ENERTECH', serial: '' }];

  const appNo = String(raw.applicationNo || '').trim();
  const appDate = String(raw.applicationDate || '').trim();
  const refText = appNo && appDate
    ? `${appNo} / ${appDate}`
    : (appNo || appDate || 'NP-MHSED26-________ / __-__-____');

  return {
    dated: String(raw.dated || formatDottedDate()).trim(),
    applicationNo: appNo,
    applicationDate: appDate,
    referenceCombined: refText,
    vendorName: String(raw.vendorName || DCR_DEFAULTS.vendorName).trim(),
    vendorAddress: String(raw.vendorAddress || DCR_DEFAULTS.vendorAddress).trim(),
    consumerName: String(raw.consumerName || '').trim() || 'CONSUMER NAME',
    consumerNumber: String(raw.consumerNumber || '').trim() || '____________',
    modules,
    inverters,
    totalModuleKw: computeTotalModuleKw(modules),
    signatoryName: String(raw.signatoryName || DCR_DEFAULTS.signatoryName).trim(),
    signatoryDesignation: String(raw.signatoryDesignation || DCR_DEFAULTS.signatoryDesignation).trim(),
    includeStamp: raw.includeStamp !== false,
    logoUrl: String(raw.logoUrl || DCR_DEFAULTS.logoUrl),
    stampUrl: String(raw.stampUrl || DCR_DEFAULTS.dcStampUrl),
    signUrl: String(raw.signUrl || DCR_DEFAULTS.signUrl),
  };
}

/**
 * Generates clean A4 print-ready HTML on the official Datlion Cnergy Pvt. Ltd. letterhead.
 */
export function buildDcrDeclarationHtml(raw = {}) {
  const d = normalizeDcrData(raw);
  const moduleRowsHtml = d.modules.map((m, idx) => `
    <tr>
      <td style="border:1px solid #000; padding:5px 7px; text-align:center;">${idx + 1}.</td>
      <td style="border:1px solid #000; padding:5px 7px; text-align:center;">${m.capacityWp ? esc(m.capacityWp) : ''}</td>
      <td style="border:1px solid #000; padding:5px 7px;">${esc(m.make)}</td>
      <td style="border:1px solid #000; padding:5px 7px; font-family:'Courier New',monospace; font-weight:600;">${esc(m.serial)}</td>
    </tr>
  `).join('');

  const inverterRowsHtml = d.inverters.map((inv, idx) => `
    <tr>
      <td style="border:1px solid #000; padding:5px 7px; text-align:center;">${idx + 1}.</td>
      <td style="border:1px solid #000; padding:5px 7px; text-align:center;">${inv.capacityKw ? esc(inv.capacityKw) : ''}</td>
      <td style="border:1px solid #000; padding:5px 7px;">${esc(inv.make)}</td>
      <td style="border:1px solid #000; padding:5px 7px; font-family:'Courier New',monospace; font-weight:600;">${esc(inv.serial)}</td>
    </tr>
  `).join('');

  return `
  <div class="dcr-sheet" style="font-family:'Times New Roman',Georgia,serif; color:#000; background:#fff; padding:18px 34px 16px; font-size:12px; line-height:1.45; max-width:794px; min-height:1100px; margin:0 auto; box-sizing:border-box; display:flex; flex-direction:column;">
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
      <div style="text-align:right; font-weight:700; font-size:12.5px; text-decoration:underline; margin-bottom:4px;">Annexure-I</div>
      <div style="text-align:center; margin-bottom:10px;">
        <div style="font-weight:700; font-size:13px;">Declaration Format</div>
        <div style="font-weight:700; font-size:13px; margin-top:2px;">Declaration by Empanelled Vendor</div>
      </div>

      <div style="text-align:right; margin-bottom:10px; font-size:11.5px;">Dated:${esc(d.dated)}</div>

      <div style="margin-bottom:11px; line-height:1.4; font-size:11.5px;">
        ${DCR_DEFAULTS.recipientLines.map((l) => `<div>${esc(l)}</div>`).join('')}
      </div>

      <div style="margin-bottom:7px; font-size:11.5px;"><strong>Subject: ${esc(DCR_DEFAULTS.subject)}</strong></div>
      <div style="margin-bottom:10px; font-size:11.5px;"><strong>Reference: PM Surya Ghar Application- ${esc(d.referenceCombined)}</strong></div>

      <p style="margin:6px 0; font-size:11.5px;">Sir/Madam,</p>
      <p style="margin:6px 0; text-align:justify; font-size:11.5px; text-indent:28px;">
        I, the undersigned, <strong>${esc(d.vendorName)}</strong>, having our registered office at
        <strong>${esc(d.vendorAddress)}</strong>, hereby declare and confirm the following:
      </p>
      <p style="margin:7px 0; text-align:justify; font-size:11.5px;">
        2. &nbsp;&nbsp;&nbsp;&nbsp;The solar modules &amp; Inverter supplied by us under PM Surya Ghar Muft Bijli Yojana for
        application number <strong>${esc(d.referenceCombined)}</strong> for the consumer
        <strong>${esc(d.consumerName)}</strong> having Consumer Number:
        <strong>${esc(d.consumerNumber)}</strong> are new and unused.
      </p>
      <p style="margin:7px 0; text-align:justify; font-size:11.5px;">
        3. &nbsp;&nbsp;&nbsp;&nbsp;The serial numbers of the solar modules/ inverters, which the portal indicates as repeated, as
        listed below, have not been used in any other project, supply, or installation previously. They
        are provided below in the exact format as recorded in the National Portal for PMSG:MBY.
      </p>
      <p style="margin:8px 0 4px 20px; text-align:justify; font-size:11.5px;">
        <strong>A. The serial numbers entered in Surya Ghar portal are matching with the actual module serial numbers at site, which are as follows:</strong>
      </p>

      <div style="font-weight:700; margin:6px 0 6px 36px; font-size:11.5px;">
        i. &nbsp;&nbsp;&nbsp;&nbsp;List of Solar Module Serial Numbers (All the SPV modules are DCR compliant as per scheme norms):
      </div>

      <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:10px;">
        <thead>
          <tr>
            <th colspan="4" style="border:1px solid #000; padding:4px 6px; text-align:center; font-weight:600;">Sr. no. entered in portal</th>
          </tr>
          <tr>
            <th style="border:1px solid #000; padding:4px 6px; width:46px; text-align:center; font-weight:600;">Sr..</th>
            <th style="border:1px solid #000; padding:4px 6px; width:145px; text-align:center; font-weight:600;">Module capacities (Wp)</th>
            <th style="border:1px solid #000; padding:4px 6px; text-align:center; font-weight:600;">Make</th>
            <th style="border:1px solid #000; padding:4px 6px; text-align:center; font-weight:600;">Module Serial number</th>
          </tr>
        </thead>
        <tbody>
          ${moduleRowsHtml}
          <tr>
            <td colspan="2" style="border:1px solid #000; padding:5px 7px;">Total module capacity of the plant</td>
            <td style="border:1px solid #000; padding:5px 7px;"></td>
            <td style="border:1px solid #000; padding:5px 7px; font-weight:700;">${esc(formatPlantKw(d.totalModuleKw))}</td>
          </tr>
        </tbody>
      </table>

      <div style="margin:10px 0 6px 36px; font-size:11.5px;">
        ii. &nbsp;&nbsp;&nbsp;&nbsp;List of Solar Inverter Serial Number/s
      </div>

      <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:12px;">
        <thead>
          <tr>
            <th colspan="4" style="border:1px solid #000; padding:4px 6px; text-align:center; font-weight:600;">Sr. no. entered in portal</th>
          </tr>
          <tr>
            <th style="border:1px solid #000; padding:4px 6px; width:46px; text-align:center; font-weight:600;">Sr.</th>
            <th style="border:1px solid #000; padding:4px 6px; width:165px; text-align:center; font-weight:600;">Inverter capacity (in kW)</th>
            <th style="border:1px solid #000; padding:4px 6px; text-align:center; font-weight:600;">Make</th>
            <th style="border:1px solid #000; padding:4px 6px; text-align:center; font-weight:600;">Inverter Serial number</th>
          </tr>
        </thead>
        <tbody>
          ${inverterRowsHtml}
        </tbody>
      </table>

      <p style="margin:7px 0; text-align:justify; font-size:11.5px;">
        4. &nbsp;&nbsp;&nbsp;&nbsp;I understand that any discrepancy or falsification in this declaration may result in penal actions
        as deemed appropriate by the Ministry of New and Renewable Energy.
      </p>
      <p style="margin:7px 0; text-align:justify; font-size:11.5px;">
        5. &nbsp;&nbsp;&nbsp;&nbsp;I affirm that the information provided herein is true and correct to the best of my knowledge
        and belief.
      </p>

      <div style="margin-top:12px; font-size:11.5px;">
        <div style="margin-bottom:14px;">Yours sincerely,</div>
        <div style="margin-bottom:4px;">Signature:</div>
        <div style="min-height:42px; margin-bottom:4px;">
          <img src="${esc(d.signUrl)}" alt="Authorized Signature" style="height:40px; width:auto; object-fit:contain; display:block;" />
        </div>
        <div>Name: ${esc(d.signatoryName)}</div>
        <div>Designation: ${esc(d.signatoryDesignation)}</div>
        <div>Company/firm name: ${esc(d.vendorName)}</div>
        <div>Address: ${esc(d.vendorAddress)}</div>
        ${d.includeStamp
          ? `<div style="margin-top:12px;">
               <div style="margin-bottom:4px;">Stamp:</div>
               <img src="${esc(d.stampUrl)}" onerror="this.onerror=null; this.src='${esc(DCR_DEFAULTS.dcStampFallbackUrl)}';" alt="Datlion Cnergy Stamp" style="width:86px; height:86px; object-fit:contain;" />
             </div>`
          : ''}
      </div>
    </div>

    <!-- OFFICIAL LETTERHEAD FOOTER -->
    <div style="margin-top:16px; padding-top:6px; border-top:1px solid #334155; text-align:center; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif; font-size:9.5px; color:#111827; line-height:1.35;">
      <div>${esc(DCR_DEFAULTS.footerOfficeLine)}</div>
      <div>${esc(DCR_DEFAULTS.footerFactoryLine)}</div>
    </div>
  </div>`;
}

/**
 * Loads an image URL and returns a compact JPEG data URL (keeps PDF well under 300 KB).
 */
export async function loadCompactImageDataUrl(urls = [], maxWidth = 240, quality = 0.78) {
  if (typeof Image === 'undefined' || typeof document === 'undefined') return null;
  for (const url of urls) {
    if (!url) continue;
    const loaded = await new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const scale = Math.min(1, maxWidth / (img.naturalWidth || maxWidth));
          const w = Math.max(1, Math.round((img.naturalWidth || maxWidth) * scale));
          const h = Math.max(1, Math.round((img.naturalHeight || maxWidth) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve({ dataUrl: canvas.toDataURL('image/jpeg', quality), width: w, height: h });
        } catch (_) {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
    if (loaded) return loaded;
  }
  return null;
}

function drawLetterheadOnPage(doc, pageW, pageH, margin, logoImg) {
  // Header top
  const headerTop = 9;
  if (logoImg && logoImg.dataUrl) {
    const logoH = 16;
    const logoW = logoH * ((logoImg.width || 1) / (logoImg.height || 1));
    doc.addImage(logoImg.dataUrl, 'JPEG', margin, headerTop, Math.min(34, logoW), logoH, 'dc_lh_logo', 'FAST');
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

  // Thick green accent bar
  doc.setDrawColor(101, 163, 13);
  doc.setLineWidth(1.1);
  doc.line(margin, headerTop + 18.5, pageW - margin, headerTop + 18.5);

  // Footer
  const footerY = pageH - 12.5;
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.35);
  doc.line(margin, footerY - 3, pageW - margin, footerY - 3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(17, 24, 39);
  doc.text(DCR_DEFAULTS.footerOfficeLine, pageW / 2, footerY + 0.5, { align: 'center' });
  doc.text(DCR_DEFAULTS.footerFactoryLine, pageW / 2, footerY + 4.2, { align: 'center' });

  // Reset text color to pure black for body
  doc.setTextColor(0, 0, 0);
}

/**
 * Generates an official Datlion Cnergy Pvt. Ltd. letterhead A4 PDF (well under 300 KB).
 * Pass jsPdfCtor explicitly in Node tests, or omit in browser to use window.jspdf.jsPDF.
 */
export function buildDcrDeclarationPdf(raw = {}, jsPdfCtor = null, assets = {}) {
  const d = normalizeDcrData(raw);
  const Ctor = jsPdfCtor || (typeof window !== 'undefined' ? window.jspdf?.jsPDF : null);
  if (!Ctor) {
    throw new Error('jsPDF library is not loaded.');
  }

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

  drawLetterheadOnPage(doc, pageW, pageH, margin, logoImg);
  let y = bodyTop;

  const ensureSpace = (neededMm = 8) => {
    if (y + neededMm > bodyBottom) {
      doc.addPage();
      drawLetterheadOnPage(doc, pageW, pageH, margin, logoImg);
      y = bodyTop;
    }
  };

  // Annexure-I top-right underlined
  doc.setFont('times', 'bold');
  doc.setFontSize(11.5);
  doc.text('Annexure-I', pageW - margin, y, { align: 'right' });
  const anxW = doc.getTextWidth('Annexure-I');
  doc.setLineWidth(0.35);
  doc.setDrawColor(0, 0, 0);
  doc.line(pageW - margin - anxW, y + 0.7, pageW - margin, y + 0.7);
  y += 6;

  doc.setFontSize(11.5);
  doc.text('Declaration Format', pageW / 2, y, { align: 'center' });
  y += 5.5;
  doc.text('Declaration by Empanelled Vendor', pageW / 2, y, { align: 'center' });
  y += 8;

  // Dated
  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  doc.text(`Dated:${d.dated}`, pageW - margin, y, { align: 'right' });
  y += 6;

  // Recipient
  for (const line of DCR_DEFAULTS.recipientLines) {
    doc.text(line, margin, y);
    y += 4.5;
  }
  y += 2.5;

  const writeWrapped = (text, bold = false, gapAfter = 2.5, indentX = 0) => {
    doc.setFont('times', bold ? 'bold' : 'normal');
    doc.setFontSize(10.5);
    const lines = doc.splitTextToSize(text, contentW - indentX);
    for (const ln of lines) {
      ensureSpace(5);
      doc.text(ln, margin + indentX, y);
      y += 4.5;
    }
    y += gapAfter;
  };

  writeWrapped(`Subject: ${DCR_DEFAULTS.subject}`, true, 1.5);
  writeWrapped(`Reference: PM Surya Ghar Application- ${d.referenceCombined}`, true, 2.5);
  writeWrapped('Sir/Madam,', false, 1.5);
  writeWrapped(
    `I, the undersigned, ${d.vendorName}, having our registered office at ${d.vendorAddress}, hereby declare and confirm the following:`,
    false,
    2
  );
  writeWrapped(
    `2. The solar modules & Inverter supplied by us under PM Surya Ghar Muft Bijli Yojana for application number ${d.referenceCombined} for the consumer ${d.consumerName} having Consumer Number: ${d.consumerNumber} are new and unused.`,
    false,
    2
  );
  writeWrapped(
    '3. The serial numbers of the solar modules/ inverters, which the portal indicates as repeated, as listed below, have not been used in any other project, supply, or installation previously. They are provided below in the exact format as recorded in the National Portal for PMSG:MBY.',
    false,
    2
  );
  writeWrapped(
    'A. The serial numbers entered in Surya Ghar portal are matching with the actual module serial numbers at site, which are as follows:',
    true,
    2,
    6
  );
  writeWrapped(
    'i. List of Solar Module Serial Numbers (All the SPV modules are DCR compliant as per scheme norms):',
    true,
    1.5,
    11
  );

  // Module table with merged "Sr. no. entered in portal" header row
  const moduleBody = d.modules.map((m, idx) => [
    `${idx + 1}.`,
    m.capacityWp ? String(m.capacityWp) : '',
    m.make,
    m.serial,
  ]);
  moduleBody.push([
    { content: 'Total module capacity of the plant', colSpan: 2 },
    '',
    { content: formatPlantKw(d.totalModuleKw), styles: { fontStyle: 'bold' } },
  ]);

  if (typeof doc.autoTable === 'function') {
    doc.autoTable({
      startY: y,
      margin: { top: bodyTop, bottom: 22, left: margin, right: margin },
      head: [
        [{ content: 'Sr. no. entered in portal', colSpan: 4, styles: { halign: 'center', fontStyle: 'normal' } }],
        ['Sr..', 'Module capacities (Wp)', 'Make', 'Module Serial number'],
      ],
      body: moduleBody,
      theme: 'grid',
      styles: { font: 'times', fontSize: 9.8, textColor: [0, 0, 0], lineColor: [0, 0, 0], lineWidth: 0.25, cellPadding: 2.0 },
      headStyles: { fillColor: [255, 255, 255], textColor: [0, 0, 0], fontStyle: 'normal', halign: 'center' },
      columnStyles: {
        0: { cellWidth: 14, halign: 'center' },
        1: { cellWidth: 38, halign: 'center' },
        2: { cellWidth: 50 },
        3: { cellWidth: 'auto' },
      },
      didDrawPage: () => {
        drawLetterheadOnPage(doc, pageW, pageH, margin, logoImg);
      },
    });
    y = doc.lastAutoTable.finalY + 5;
  } else {
    for (const row of moduleBody) {
      ensureSpace(4.5);
      const txt = Array.isArray(row) && typeof row[0] === 'string'
        ? row.join(' | ')
        : `${row[0].content}: ${row[2].content}`;
      doc.text(txt, margin, y);
      y += 4.2;
    }
    y += 3;
  }

  // Inverter table
  ensureSpace(26);
  writeWrapped('ii. List of Solar Inverter Serial Number/s', false, 1.5, 11);

  const invBody = d.inverters.map((inv, idx) => [
    `${idx + 1}.`,
    inv.capacityKw ? String(inv.capacityKw) : '',
    inv.make,
    inv.serial,
  ]);

  if (typeof doc.autoTable === 'function') {
    doc.autoTable({
      startY: y,
      margin: { top: bodyTop, bottom: 22, left: margin, right: margin },
      head: [
        [{ content: 'Sr. no. entered in portal', colSpan: 4, styles: { halign: 'center', fontStyle: 'normal' } }],
        ['Sr.', 'Inverter capacity (in kW)', 'Make', 'Inverter Serial number'],
      ],
      body: invBody,
      theme: 'grid',
      styles: { font: 'times', fontSize: 9.8, textColor: [0, 0, 0], lineColor: [0, 0, 0], lineWidth: 0.25, cellPadding: 2.0 },
      headStyles: { fillColor: [255, 255, 255], textColor: [0, 0, 0], fontStyle: 'normal', halign: 'center' },
      columnStyles: {
        0: { cellWidth: 14, halign: 'center' },
        1: { cellWidth: 42, halign: 'center' },
        2: { cellWidth: 46 },
        3: { cellWidth: 'auto' },
      },
      didDrawPage: () => {
        drawLetterheadOnPage(doc, pageW, pageH, margin, logoImg);
      },
    });
    y = doc.lastAutoTable.finalY + 6;
  } else {
    for (const row of invBody) {
      ensureSpace(4.5);
      doc.text(row.join(' | '), margin, y);
      y += 4.2;
    }
    y += 4;
  }

  // Closing clauses
  writeWrapped(
    '4. I understand that any discrepancy or falsification in this declaration may result in penal actions as deemed appropriate by the Ministry of New and Renewable Energy.',
    false,
    2.5
  );
  writeWrapped(
    '5. I affirm that the information provided herein is true and correct to the best of my knowledge and belief.',
    false,
    5
  );

  // Signature + Stamp block
  ensureSpace(d.includeStamp ? 64 : 38);
  doc.text('Yours sincerely,', margin, y);
  y += 7;
  doc.text('Signature:', margin, y);
  y += 2;
  if (signImg && signImg.dataUrl) {
    const signH = 12;
    const signW = Math.min(46, signH * ((signImg.width || 3) / (signImg.height || 1)));
    doc.addImage(signImg.dataUrl, 'JPEG', margin, y, signW, signH, 'dc_lh_sign', 'FAST');
    y += signH + 3;
  } else {
    y += 12;
  }
  doc.text(`Name: ${d.signatoryName}`, margin, y);
  y += 4.8;
  doc.text(`Designation: ${d.signatoryDesignation}`, margin, y);
  y += 4.8;
  doc.text(`Company/firm name: ${d.vendorName}`, margin, y);
  y += 4.8;
  const addrLines = doc.splitTextToSize(`Address: ${d.vendorAddress}`, contentW);
  for (const ln of addrLines) {
    doc.text(ln, margin, y);
    y += 4.6;
  }

  if (d.includeStamp) {
    y += 5;
    doc.text('Stamp:', margin, y);
    y += 3;
    if (stampImg && stampImg.dataUrl) {
      const sz = 24;
      doc.addImage(stampImg.dataUrl, 'JPEG', margin, y, sz, sz, 'dc_lh_stamp', 'FAST');
    }
  }

  return doc;
}
