// ==============================================================================
// DCR Declaration (Annexure-I) Generator
// PM Surya Ghar: Muft Bijli Yojana — Declaration by Empanelled Vendor
// Matches the official Ministry of New and Renewable Energy format verbatim.
// ==============================================================================

export const DCR_DEFAULTS = {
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
  dcStampUrl: 'https://supabase.cnergy.co.in/storage/v1/object/public/Logo/DC_stamp.png',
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
    includeStamp: Boolean(raw.includeStamp),
    stampUrl: String(raw.stampUrl || DCR_DEFAULTS.dcStampUrl),
  };
}

/**
 * Generates clean A4 print-ready HTML matching Annexure-I verbatim.
 */
export function buildDcrDeclarationHtml(raw = {}) {
  const d = normalizeDcrData(raw);
  const moduleRowsHtml = d.modules.map((m, idx) => `
    <tr>
      <td style="text-align:center;">${idx + 1}.</td>
      <td style="text-align:center;">${m.capacityWp ? esc(m.capacityWp) : ''}</td>
      <td>${esc(m.make)}</td>
      <td style="font-family: 'Courier New', monospace; font-weight: 600;">${esc(m.serial)}</td>
    </tr>
  `).join('');

  const inverterRowsHtml = d.inverters.map((inv, idx) => `
    <tr>
      <td style="text-align:center;">${idx + 1}.</td>
      <td style="text-align:center;">${inv.capacityKw ? esc(inv.capacityKw) : ''}</td>
      <td>${esc(inv.make)}</td>
      <td style="font-family: 'Courier New', monospace; font-weight: 600;">${esc(inv.serial)}</td>
    </tr>
  `).join('');

  return `
  <div class="dcr-sheet" style="font-family: 'Times New Roman', Georgia, serif; color: #000; background: #fff; padding: 26px 34px; font-size: 11.5px; line-height: 1.45; max-width: 794px; margin: 0 auto; box-sizing: border-box;">
    <div style="text-align: center; margin-bottom: 10px;">
      <div style="font-weight: 700; font-size: 13px;">Annexure-I</div>
      <div style="font-weight: 700; font-size: 12.5px; margin-top: 2px;">Declaration Format</div>
      <div style="font-weight: 700; font-size: 12.5px; text-decoration: underline; margin-top: 2px;">Declaration by Empanelled Vendor</div>
    </div>

    <div style="text-align: right; font-weight: 700; margin-bottom: 10px;">Dated: ${esc(d.dated)}</div>

    <div style="margin-bottom: 10px; line-height: 1.38;">
      ${DCR_DEFAULTS.recipientLines.map((l) => `<div>${esc(l)}</div>`).join('')}
    </div>

    <div style="margin-bottom: 6px;"><strong>Subject:</strong> ${esc(DCR_DEFAULTS.subject)}</div>
    <div style="margin-bottom: 10px;"><strong>Reference:</strong> PM Surya Ghar Application- <strong>${esc(d.referenceCombined)}</strong></div>

    <p style="margin: 6px 0;">Sir/Madam,</p>
    <p style="margin: 6px 0; text-align: justify;">
      I, the undersigned, <strong>${esc(d.vendorName)}</strong>, having our registered office at
      ${esc(d.vendorAddress)}, hereby declare and confirm the following:
    </p>
    <p style="margin: 6px 0; text-align: justify;">
      2. The solar modules &amp; Inverter supplied by us under PM Surya Ghar Muft Bijli Yojana for
      application number <strong>${esc(d.referenceCombined)}</strong> for the consumer
      <strong>${esc(d.consumerName)}</strong> having Consumer Number:
      <strong>${esc(d.consumerNumber)}</strong> are new and unused.
    </p>
    <p style="margin: 6px 0; text-align: justify;">
      3. The serial numbers of the solar modules/ inverters, which the portal indicates as repeated, as
      listed below, have not been used in any other project, supply, or installation previously. They
      are provided below in the exact format as recorded in the National Portal for PMSG:MBY.
    </p>
    <p style="margin: 6px 0; text-align: justify;">
      A. The serial numbers entered in Surya Ghar portal are matching with the actual module
      serial numbers at site, which are as follows:
    </p>

    <div style="font-weight: 700; margin: 8px 0 4px;">
      i. List of Solar Module Serial Numbers (All the SPV modules are DCR compliant as per scheme norms):
    </div>
    <div style="font-size: 10.5px; font-style: italic; margin-bottom: 3px;">Sr. no. entered in portal</div>
    <table style="width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 4px;">
      <thead>
        <tr>
          <th style="border: 1px solid #000; padding: 4px 6px; width: 42px; text-align: center;">Sr.</th>
          <th style="border: 1px solid #000; padding: 4px 6px; width: 120px; text-align: center;">Module capacities (Wp)</th>
          <th style="border: 1px solid #000; padding: 4px 6px; text-align: left;">Make</th>
          <th style="border: 1px solid #000; padding: 4px 6px; text-align: left;">Module Serial number</th>
        </tr>
      </thead>
      <tbody>
        ${moduleRowsHtml.replace(/<td /g, '<td style="border: 1px solid #000; padding: 4px 6px;" ')}
        <tr>
          <td colspan="3" style="border: 1px solid #000; padding: 4px 6px; font-weight: 700;">Total module capacity of the plant</td>
          <td style="border: 1px solid #000; padding: 4px 6px; font-weight: 700;">${esc(formatPlantKw(d.totalModuleKw))}</td>
        </tr>
      </tbody>
    </table>

    <div style="font-weight: 700; margin: 10px 0 4px;">ii. List of Solar Inverter Serial Number/s</div>
    <div style="font-size: 10.5px; font-style: italic; margin-bottom: 3px;">Sr. no. entered in portal</div>
    <table style="width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 10px;">
      <thead>
        <tr>
          <th style="border: 1px solid #000; padding: 4px 6px; width: 42px; text-align: center;">Sr.</th>
          <th style="border: 1px solid #000; padding: 4px 6px; width: 135px; text-align: center;">Inverter capacity (in kW)</th>
          <th style="border: 1px solid #000; padding: 4px 6px; text-align: left;">Make</th>
          <th style="border: 1px solid #000; padding: 4px 6px; text-align: left;">Inverter Serial number</th>
        </tr>
      </thead>
      <tbody>
        ${inverterRowsHtml.replace(/<td /g, '<td style="border: 1px solid #000; padding: 4px 6px;" ')}
      </tbody>
    </table>

    <p style="margin: 6px 0; text-align: justify;">
      4. I understand that any discrepancy or falsification in this declaration may result in penal actions
      as deemed appropriate by the Ministry of New and Renewable Energy.
    </p>
    <p style="margin: 6px 0; text-align: justify;">
      5. I affirm that the information provided herein is true and correct to the best of my knowledge
      and belief.
    </p>

    <div style="margin-top: 14px;">
      <div>Yours sincerely,</div>
      <div style="display: flex; align-items: flex-end; gap: 18px; margin-top: 8px;">
        <div style="flex: 1;">
          <div style="margin: 14px 0 4px;"><strong>Signature:</strong> ________________________</div>
          <div><strong>Name:</strong> ${esc(d.signatoryName)}</div>
          <div><strong>Designation:</strong> ${esc(d.signatoryDesignation)}</div>
          <div><strong>Company/firm name:</strong> ${esc(d.vendorName)}</div>
          <div><strong>Address:</strong> ${esc(d.vendorAddress)}</div>
        </div>
        ${d.includeStamp
          ? `<div style="text-align: center;">
               <img src="${esc(d.stampUrl)}" alt="Company Stamp" style="width: 78px; height: 78px; object-fit: contain;" />
             </div>`
          : ''}
      </div>
    </div>
  </div>`;
}

/**
 * Generates a compact A4 PDF (well under 300 KB) using jsPDF + jspdf-autotable.
 * Pass jsPdfCtor explicitly in Node tests, or omit in browser to use window.jspdf.jsPDF.
 */
export function buildDcrDeclarationPdf(raw = {}, jsPdfCtor = null) {
  const d = normalizeDcrData(raw);
  const Ctor = jsPdfCtor || (typeof window !== 'undefined' ? window.jspdf?.jsPDF : null);
  if (!Ctor) {
    throw new Error('jsPDF library is not loaded.');
  }

  const doc = new Ctor({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = 210;
  const margin = 16;
  const contentW = pageW - margin * 2;
  let y = 16;

  // Header
  doc.setFont('times', 'bold');
  doc.setFontSize(12);
  doc.text('Annexure-I', pageW / 2, y, { align: 'center' });
  y += 5.5;
  doc.setFontSize(11);
  doc.text('Declaration Format', pageW / 2, y, { align: 'center' });
  y += 5.5;
  doc.text('Declaration by Empanelled Vendor', pageW / 2, y, { align: 'center' });
  const titleW = doc.getTextWidth('Declaration by Empanelled Vendor');
  doc.setLineWidth(0.3);
  doc.line((pageW - titleW) / 2, y + 0.8, (pageW + titleW) / 2, y + 0.8);
  y += 8;

  // Dated
  doc.setFontSize(10.5);
  doc.text(`Dated: ${d.dated}`, pageW - margin, y, { align: 'right' });
  y += 7;

  // Recipient block
  doc.setFont('times', 'normal');
  for (const line of DCR_DEFAULTS.recipientLines) {
    doc.text(line, margin, y);
    y += 4.6;
  }
  y += 3;

  // Subject & Reference
  const writeWrapped = (text, bold = false, gapAfter = 3) => {
    doc.setFont('times', bold ? 'bold' : 'normal');
    const lines = doc.splitTextToSize(text, contentW);
    for (const ln of lines) {
      if (y > 276) { doc.addPage(); y = 16; }
      doc.text(ln, margin, y);
      y += 4.6;
    }
    y += gapAfter;
  };

  writeWrapped(`Subject: ${DCR_DEFAULTS.subject}`, true, 1.5);
  writeWrapped(`Reference: PM Surya Ghar Application- ${d.referenceCombined}`, true, 3);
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
    false,
    2.5
  );

  // Module table
  writeWrapped('i. List of Solar Module Serial Numbers (All the SPV modules are DCR compliant as per scheme norms):', true, 0.5);
  doc.setFont('times', 'italic');
  doc.setFontSize(9.5);
  doc.text('Sr. no. entered in portal', margin, y);
  y += 2.5;

  const moduleBody = d.modules.map((m, idx) => [
    `${idx + 1}.`,
    m.capacityWp ? String(m.capacityWp) : '',
    m.make,
    m.serial,
  ]);
  moduleBody.push([
    { content: 'Total module capacity of the plant', colSpan: 3, styles: { fontStyle: 'bold' } },
    { content: formatPlantKw(d.totalModuleKw), styles: { fontStyle: 'bold' } },
  ]);

  if (typeof doc.autoTable === 'function') {
    doc.autoTable({
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Sr.', 'Module capacities (Wp)', 'Make', 'Module Serial number']],
      body: moduleBody,
      theme: 'grid',
      styles: { font: 'times', fontSize: 9.5, textColor: [0, 0, 0], lineColor: [0, 0, 0], lineWidth: 0.2, cellPadding: 1.8 },
      headStyles: { fillColor: [245, 245, 245], textColor: [0, 0, 0], fontStyle: 'bold', halign: 'left' },
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 34, halign: 'center' },
        2: { cellWidth: 52 },
        3: { cellWidth: 'auto', font: 'courier' },
      },
    });
    y = doc.lastAutoTable.finalY + 5;
  } else {
    // Minimal fallback table rendering if autoTable plugin isn't attached (e.g., plain Node test)
    doc.setFont('times', 'normal');
    doc.setFontSize(9);
    for (const row of moduleBody) {
      const txt = Array.isArray(row) && typeof row[0] === 'string'
        ? row.join(' | ')
        : `${row[0].content}: ${row[1].content}`;
      doc.text(txt, margin, y);
      y += 4.2;
    }
    y += 3;
  }

  // Inverter table
  if (y > 235) { doc.addPage(); y = 16; }
  doc.setFontSize(10.5);
  writeWrapped('ii. List of Solar Inverter Serial Number/s', true, 0.5);
  doc.setFont('times', 'italic');
  doc.setFontSize(9.5);
  doc.text('Sr. no. entered in portal', margin, y);
  y += 2.5;

  const invBody = d.inverters.map((inv, idx) => [
    `${idx + 1}.`,
    inv.capacityKw ? String(inv.capacityKw) : '',
    inv.make,
    inv.serial,
  ]);

  if (typeof doc.autoTable === 'function') {
    doc.autoTable({
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Sr.', 'Inverter capacity (in kW)', 'Make', 'Inverter Serial number']],
      body: invBody,
      theme: 'grid',
      styles: { font: 'times', fontSize: 9.5, textColor: [0, 0, 0], lineColor: [0, 0, 0], lineWidth: 0.2, cellPadding: 1.8 },
      headStyles: { fillColor: [245, 245, 245], textColor: [0, 0, 0], fontStyle: 'bold', halign: 'left' },
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 38, halign: 'center' },
        2: { cellWidth: 48 },
        3: { cellWidth: 'auto', font: 'courier' },
      },
    });
    y = doc.lastAutoTable.finalY + 6;
  } else {
    doc.setFont('times', 'normal');
    doc.setFontSize(9);
    for (const row of invBody) {
      doc.text(row.join(' | '), margin, y);
      y += 4.2;
    }
    y += 4;
  }

  // Closing clauses
  doc.setFontSize(10.5);
  writeWrapped(
    '4. I understand that any discrepancy or falsification in this declaration may result in penal actions as deemed appropriate by the Ministry of New and Renewable Energy.',
    false,
    2
  );
  writeWrapped(
    '5. I affirm that the information provided herein is true and correct to the best of my knowledge and belief.',
    false,
    5
  );

  // Signature Block
  if (y > 245) { doc.addPage(); y = 16; }
  doc.text('Yours sincerely,', margin, y);
  y += 14;
  doc.setFont('times', 'bold');
  doc.text('Signature: ________________________', margin, y);
  y += 5.5;
  doc.setFont('times', 'normal');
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

  return doc;
}
