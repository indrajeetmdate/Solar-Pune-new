// ==============================================================================
// ANNEXURE-2 — Application Form for installation of Roof-top Solar PV System
// under Net Metering arrangement (Non-Residential / Commercial-Industrial Slot #9)
// Plain official MSEDCL format — WITHOUT Datlion Cnergy letterhead.
// Manual signature only (NO AC_sign.png).
// ==============================================================================

import { formatDashedDate } from './dcrDeclarationGenerator.js';

export const ANNX2_DEFAULTS = {
  licenseeName: 'Maharashtra State Electricity Distribution Co. Ltd (MSEDCL)',
  connectionCategory: 'LT',
  supplyVoltage: '240 volts',
  inverterVoltage: '240 volts',
};

function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function defaultRegistrationFeeText(sanctionedKw = 5) {
  const kw = Number(sanctionedKw) || 0;
  return kw > 5 ? '1180.00 Rs Paid' : '590.00 Rs Paid';
}

export function normalizeAnnexure2Data(raw = {}) {
  const proposedKw = Number(raw.proposedAcKw) > 0 ? parseFloat(Number(raw.proposedAcKw).toFixed(2)) : 5;
  const sancKw = Number(raw.sanctionedLoadKw) > 0 ? parseFloat(Number(raw.sanctionedLoadKw).toFixed(2)) : proposedKw;
  const today = formatDashedDate();
  const isThreePhase = String(raw.inverterPhaseLabel || '').toLowerCase().includes('three') ||
    String(raw.inverterPhaseLabel || '').toLowerCase().includes('3') ||
    proposedKw > 5;
  const defaultVolt = isThreePhase ? '415 volts' : ANNX2_DEFAULTS.supplyVoltage;
  const installAddr = String(raw.installAddress || '').trim() || 'Pune, Maharashtra';

  return {
    licenseeName: String(raw.licenseeName || ANNX2_DEFAULTS.licenseeName).trim(),
    adminOffice: String(raw.adminOffice || '').trim(),
    applicationNo: String(raw.applicationNo || '').trim(),
    receiptDate: String(raw.receiptDate || today).trim(),
    signDate: String(raw.signDate || today).trim(),
    applicantName: String(raw.applicantName || '').trim() || 'APPLICANT NAME',
    installAddress: installAddr,
    alternateAddress: String(raw.alternateAddress || installAddr).trim(),
    mobileNumber: String(raw.mobileNumber || '').trim(),
    emailAddress: String(raw.emailAddress || '').trim(),
    connectionCategory: String(raw.connectionCategory || ANNX2_DEFAULTS.connectionCategory).trim(),
    consumerNumber: String(raw.consumerNumber || '').trim() || '____________',
    sanctionedLoadKw: sancKw,
    supplyVoltage: String(raw.supplyVoltage || defaultVolt).trim(),
    proposedAcKw: proposedKw,
    inverterVoltage: String(raw.inverterVoltage || defaultVolt).trim(),
    registrationFee: String(raw.registrationFee || defaultRegistrationFeeText(sancKw)).trim(),
    availingRpo: String(raw.availingRpo || '').trim(),
    authorizeMsedclRpo: String(raw.authorizeMsedclRpo || 'Yes').trim(),
    ackReceiptDate: String(raw.ackReceiptDate || '').trim(),
  };
}

/**
 * Plain A4 HTML preview (NO letterhead) matching the attached 2-page ANNEXURE-2 PDF.
 */
export function buildAnnexure2Html(raw = {}) {
  const d = normalizeAnnexure2Data(raw);
  const c = 'border:1px solid #000; padding:5px 7px; vertical-align:top;';
  const cc = 'border:1px solid #000; padding:5px 5px; text-align:center; vertical-align:top;';
  const rpoText = d.availingRpo.toLowerCase() === 'yes'
    ? 'Yes- &#10003; &nbsp;&nbsp;&nbsp;&nbsp; No-'
    : (d.availingRpo.toLowerCase() === 'no'
        ? 'Yes- &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; No- &#10003;'
        : 'Yes- &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; No-');

  return `
  <div class="annx2-wrapper" style="display:flex; flex-direction:column; gap:18px; background:#e2e8f0;">
    <!-- PAGE 1 -->
    <div class="annx2-page" style="font-family:'Times New Roman',Georgia,serif; color:#000; background:#fff; padding:40px 44px 32px; font-size:12.5px; line-height:1.42; max-width:794px; min-height:1100px; margin:0 auto; box-sizing:border-box; width:100%;">
      <div style="text-align:center; font-weight:700; font-size:13.5px; margin-bottom:16px;">ANNEXURE-2</div>
      <div style="text-align:center; font-weight:700; font-size:13px; margin-bottom:24px; line-height:1.35;">
        Application Form for installation of Roof-top Solar PV System under Net Metering<br/>arrangement
      </div>

      <div style="font-size:12.5px; line-height:1.48; margin-bottom:14px;">
        <div style="display:grid; grid-template-columns:215px 1fr;">
          <div>Name of Distribution Licensee:</div>
          <div>${esc(d.licenseeName)}</div>
        </div>
        <div style="display:grid; grid-template-columns:215px 1fr;">
          <div>Name of Administrative Office:</div>
          <div>${esc(d.adminOffice)}</div>
        </div>
        <div style="display:grid; grid-template-columns:215px 1fr;">
          <div>Application No.</div>
          <div>: ${esc(d.applicationNo)}</div>
        </div>
        <div style="display:grid; grid-template-columns:215px 1fr;">
          <div>Date of Receipt</div>
          <div>: ${esc(d.receiptDate)}</div>
        </div>
      </div>

      <div style="margin:12px 0 18px; font-size:12.5px;">(To be filled by the Applicant in Block Letters)</div>

      <table style="width:100%; border-collapse:collapse; font-size:12px; line-height:1.36;">
        <tbody>
          <tr>
            <td style="${cc} width:36px;">1</td>
            <td style="${c} width:245px;">Applicant&rsquo;s Full Name</td>
            <td style="${c}">: ${esc(d.applicantName)}</td>
          </tr>
          <tr>
            <td style="${cc}">2</td>
            <td style="${c}">Address of the premises at which Roof-top Solar PV System is to be installed</td>
            <td style="${c}">${esc(d.installAddress)}</td>
          </tr>
          <tr>
            <td style="${cc}">3</td>
            <td style="${c}">Telephone/Mobile No.</td>
            <td style="${c}">: ${esc(d.mobileNumber)}</td>
          </tr>
          <tr>
            <td style="${cc}">4</td>
            <td style="${c}">E-mail ID (if available)</td>
            <td style="${c}">${esc(d.emailAddress)}</td>
          </tr>
          <tr>
            <td style="${cc}">5</td>
            <td style="${c}">Alternate Address for communication (if any)</td>
            <td style="${c}">: ${esc(d.alternateAddress)}</td>
          </tr>
          <tr>
            <td style="${cc}">6</td>
            <td style="${c}">Category of existing electricity connection</td>
            <td style="${c}">: ${esc(d.connectionCategory)}</td>
          </tr>
          <tr>
            <td style="${cc}">7</td>
            <td style="${c}">Consumer No.</td>
            <td style="${c}">: ${esc(d.consumerNumber)}</td>
          </tr>
          <tr>
            <td style="${cc}">8</td>
            <td style="${c}">Sanctioned Load / Contract Demand (in kW /kVA/ HP)</td>
            <td style="${c}">: ${esc(d.sanctionedLoadKw)} Kw</td>
          </tr>
          <tr>
            <td style="${cc}">9</td>
            <td style="${c}">Voltage at which existing supply has been given (in volts)</td>
            <td style="${c}">: ${esc(d.supplyVoltage)}</td>
          </tr>
          <tr>
            <td style="${cc}">10</td>
            <td style="${c}">Proposed AC capacity of Roof-top Solar PV System to be installed (in kW)</td>
            <td style="${c}">: ${esc(d.proposedAcKw)} Kw</td>
          </tr>
          <tr>
            <td style="${cc}">11</td>
            <td style="${c}">Voltage at the output of Solar inverter (in volts)</td>
            <td style="${c}">: ${esc(d.inverterVoltage)}</td>
          </tr>
          <tr>
            <td style="${cc}">12</td>
            <td style="${c}">
              Details of Registration Fee paid<br/>
              (For consumers with Sanctioned Load-upto 5 kW: Rs. 500;<br/><br/>
              For consumers with Sanctioned Load/Contract Demand above 5 kW: Rs.1,000).
            </td>
            <td style="${c}">: ${esc(d.registrationFee)}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- PAGE 2 -->
    <div class="annx2-page" style="font-family:'Times New Roman',Georgia,serif; color:#000; background:#fff; padding:48px 44px 36px; font-size:12.5px; line-height:1.45; max-width:794px; min-height:1100px; margin:0 auto; box-sizing:border-box; width:100%; page-break-before:always;">
      <table style="width:100%; border-collapse:collapse; font-size:12px; margin-bottom:78px;">
        <tbody>
          <tr>
            <td style="${cc} width:36px;">13</td>
            <td style="${c} width:245px;">Whether consumer availing solar RPO</td>
            <td style="${c}">${rpoText}</td>
          </tr>
          <tr>
            <td style="${cc}">14</td>
            <td style="${c}">If not authorized MSEDCL to avail Solar RPO</td>
            <td style="${c}">${esc(d.authorizeMsedclRpo)}-</td>
          </tr>
        </tbody>
      </table>

      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:34px; font-size:12.5px;">
        <div>Date: ${esc(d.signDate)}</div>
        <div>Signature of Applicant.</div>
      </div>

      <div style="font-weight:700; font-size:12.5px; margin-bottom:10px;">List of documents attached with Application Form:</div>
      <ol style="margin:0 0 22px 18px; padding:0; font-size:12px; line-height:1.42;">
        <li style="margin-bottom:4px;">Copy of the latest paid electricity bill.</li>
        <li style="margin-bottom:10px;">General Power of Attorney in favor of signatory in case of Partnership Firms; certified true copy of the Resolution, authorizing the signatory to deal with the concerned Distribution Licensee, passed by the Board of Directors in case of Companies (as applicable).</li>
        <li style="margin-bottom:10px;">Technical details of PV modules, Inverter and other equipment of system proposed to be installed.</li>
        <li>Proof of payment of Registration Fee.</li>
      </ol>

      <div style="border-top:2px dotted #000; margin:16px 0 20px;"></div>

      <div style="font-weight:700; font-size:12.5px; margin-bottom:12px;">ACKNOWLEDGEMENT</div>
      <p style="margin:0 0 20px; text-align:justify; font-size:12.2px;">
        Received an Application from <strong>${esc(d.applicantName)}</strong> for connectivity / installation of Roof-top Solar PV System of capacity of <strong>${esc(d.proposedAcKw)} kW</strong> as per details below :&mdash;
      </p>

      <table style="width:100%; border-collapse:collapse; font-size:11.8px; margin-bottom:46px;">
        <thead>
          <tr>
            <th style="${c} width:78px; font-weight:400;">Date of Receipt</th>
            <th style="${c} font-weight:400;">Applicant&rsquo;s Name</th>
            <th style="${c} width:120px; font-weight:400;">Application Number</th>
            <th style="${c} width:120px; font-weight:400;">Existing Consumer No.</th>
            <th style="${c} width:132px; font-weight:400;">Capacity of Roof-top Solar PV System</th>
          </tr>
          <tr>
            <td style="${c}">(1)</td>
            <td style="${c}">(2)</td>
            <td style="${c}">(3)</td>
            <td style="${c}">(4)</td>
            <td style="${c}">(5)</td>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="${cc} min-height:40px;">${esc(d.ackReceiptDate)}</td>
            <td style="${cc}">${esc(d.applicantName)}</td>
            <td style="${cc}">${esc(d.applicationNo)}${d.receiptDate ? `<br/>${esc(d.receiptDate)}` : ''}</td>
            <td style="${cc}">${esc(d.consumerNumber)}</td>
            <td style="${cc}">${esc(d.proposedAcKw)} kW</td>
          </tr>
        </tbody>
      </table>

      <div style="display:flex; justify-content:space-between; align-items:center; font-size:12.5px;">
        <div>Date:</div>
        <div>(Signature and Designation of Authorized Officer)</div>
      </div>
    </div>
  </div>`;
}

/**
 * Generates compact 2-page plain A4 PDF (NO letterhead, manual signature) under 300 KB.
 */
export function buildAnnexure2Pdf(raw = {}, JsPdfClass = null) {
  const Ctor = JsPdfClass || (typeof window !== 'undefined' ? window.jspdf?.jsPDF : null);
  if (!Ctor) throw new Error('jsPDF library is not loaded yet.');
  const d = normalizeAnnexure2Data(raw);

  const doc = new Ctor({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = 210;
  const margin = 18;
  const contentW = pageW - margin * 2;
  const colSr = 10;
  const colLabel = 65;
  const colVal = contentW - colSr - colLabel;

  doc.setDrawColor(0, 0, 0);
  doc.setTextColor(0, 0, 0);
  doc.setLineWidth(0.25);

  const drawCell = (x, cy, w, h, text, opts = {}) => {
    doc.rect(x, cy, w, h);
    doc.setFont('times', opts.bold ? 'bold' : 'normal');
    doc.setFontSize(opts.fontSize || 10);
    const lines = doc.splitTextToSize(String(text == null ? '' : text), Math.max(4, w - 4));
    const lineH = opts.lineH || 4.4;
    let ty = cy + 4.8;
    if (opts.align === 'center') {
      doc.text(lines, x + w / 2, ty, { align: 'center' });
    } else {
      doc.text(lines, x + 2, ty);
    }
  };

  // ==========================================================================
  // PAGE 1
  // ==========================================================================
  let y = 24;
  doc.setFont('times', 'bold');
  doc.setFontSize(12);
  doc.text('ANNEXURE-2', pageW / 2, y, { align: 'center' });
  y += 9;
  doc.setFontSize(11.5);
  doc.text('Application Form for installation of Roof-top Solar PV System under Net Metering', pageW / 2, y, { align: 'center' });
  y += 5.5;
  doc.text('arrangement', pageW / 2, y, { align: 'center' });
  y += 12;

  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  const metaPairs = [
    ['Name of Distribution Licensee:', d.licenseeName],
    ['Name of Administrative Office:', d.adminOffice],
    ['Application No.', `: ${d.applicationNo}`],
    ['Date of Receipt', `: ${d.receiptDate}`],
  ];
  for (const [k, v] of metaPairs) {
    doc.text(k, margin, y);
    const vLines = doc.splitTextToSize(String(v || ''), contentW - 58);
    doc.text(vLines, margin + 58, y);
    y += Math.max(5.5, vLines.length * 4.8);
  }

  y += 5;
  doc.text('(To be filled by the Applicant in Block Letters)', margin, y);
  y += 8;

  const p1Rows = [
    ['1', "Applicant's Full Name", `: ${d.applicantName}`],
    ['2', 'Address of the premises at which Roof-top Solar PV System is to be installed', d.installAddress],
    ['3', 'Telephone/Mobile No.', `: ${d.mobileNumber}`],
    ['4', 'E-mail ID (if available)', d.emailAddress],
    ['5', 'Alternate Address for communication (if any)', `: ${d.alternateAddress}`],
    ['6', 'Category of existing electricity connection', `: ${d.connectionCategory}`],
    ['7', 'Consumer No.', `: ${d.consumerNumber}`],
    ['8', 'Sanctioned Load / Contract Demand (in kW /kVA/ HP)', `: ${d.sanctionedLoadKw} Kw`],
    ['9', 'Voltage at which existing supply has been given (in volts)', `: ${d.supplyVoltage}`],
    ['10', 'Proposed AC capacity of Roof-top Solar PV System to be installed (in kW)', `: ${d.proposedAcKw} Kw`],
    ['11', 'Voltage at the output of Solar inverter (in volts)', `: ${d.inverterVoltage}`],
    [
      '12',
      'Details of Registration Fee paid\n(For consumers with Sanctioned Load-upto 5 kW: Rs. 500;\n\nFor consumers with Sanctioned Load/Contract Demand above 5 kW: Rs.1,000).',
      `: ${d.registrationFee}`,
    ],
  ];

  for (const [sr, lbl, val] of p1Rows) {
    doc.setFont('times', 'normal');
    doc.setFontSize(9.8);
    const lLines = doc.splitTextToSize(lbl, colLabel - 4);
    const vLines = doc.splitTextToSize(val, colVal - 4);
    const rh = Math.max(7.4, Math.max(lLines.length, vLines.length) * 4.4 + 3.2);
    drawCell(margin, y, colSr, rh, sr, { align: 'center', fontSize: 9.8 });
    drawCell(margin + colSr, y, colLabel, rh, lbl, { fontSize: 9.8 });
    drawCell(margin + colSr + colLabel, y, colVal, rh, val, { fontSize: 9.8 });
    y += rh;
  }

  // ==========================================================================
  // PAGE 2
  // ==========================================================================
  doc.addPage();
  let y2 = 24;
  const rpoPdf = d.availingRpo.toLowerCase() === 'yes'
    ? 'Yes- [X]        No- [ ]'
    : (d.availingRpo.toLowerCase() === 'no' ? 'Yes- [ ]        No- [X]' : 'Yes-            No-');

  const p2Rows = [
    ['13', 'Whether consumer availing solar RPO', rpoPdf],
    ['14', 'If not authorized MSEDCL to avail Solar RPO', `${d.authorizeMsedclRpo}-`],
  ];
  for (const [sr, lbl, val] of p2Rows) {
    const rh = 12;
    drawCell(margin, y2, colSr, rh, sr, { align: 'center', fontSize: 9.8 });
    drawCell(margin + colSr, y2, colLabel, rh, lbl, { fontSize: 9.8 });
    drawCell(margin + colSr + colLabel, y2, colVal, rh, val, { fontSize: 9.8 });
    y2 += rh;
  }

  y2 += 24;
  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  doc.text(`Date: ${d.signDate}`, margin, y2);
  doc.text('Signature of Applicant.', pageW - margin, y2, { align: 'right' });

  y2 += 16;
  doc.setFont('times', 'bold');
  doc.text('List of documents attached with Application Form:', margin, y2);
  y2 += 7;
  doc.setFont('times', 'normal');
  doc.setFontSize(10);
  const attachItems = [
    '1. Copy of the latest paid electricity bill.',
    '2. General Power of Attorney in favor of signatory in case of Partnership Firms; certified true copy of the Resolution, authorizing the signatory to deal with the concerned Distribution Licensee, passed by the Board of Directors in case of Companies (as applicable).',
    '3. Technical details of PV modules, Inverter and other equipment of system proposed to be installed.',
    '4. Proof of payment of Registration Fee.',
  ];
  for (const item of attachItems) {
    const lines = doc.splitTextToSize(item, contentW - 4);
    doc.text(lines, margin + 2, y2);
    y2 += lines.length * 4.6 + 3.5;
  }

  y2 += 6;
  doc.setLineDashPattern([1, 1.5], 0);
  doc.line(margin, y2, pageW - margin, y2);
  doc.setLineDashPattern([], 0);

  y2 += 11;
  doc.setFont('times', 'bold');
  doc.setFontSize(10.8);
  doc.text('ACKNOWLEDGEMENT', margin, y2);
  y2 += 8;

  doc.setFont('times', 'normal');
  doc.setFontSize(10.2);
  const ackText =
    `Received an Application from ${d.applicantName} for connectivity / installation of Roof-top Solar PV System of capacity of ${d.proposedAcKw} kW as per details below :-`;
  const ackLines = doc.splitTextToSize(ackText, contentW);
  doc.text(ackLines, margin, y2);
  y2 += ackLines.length * 5 + 6;

  const widths = [22, 46, 36, 36, contentW - 140];
  const headers = ['Date of Receipt', "Applicant's Name", 'Application Number', 'Existing Consumer No.', 'Capacity of Roof-top Solar PV System'];
  let x = margin;
  for (let i = 0; i < headers.length; i += 1) {
    drawCell(x, y2, widths[i], 14, headers[i], { fontSize: 9.2 });
    x += widths[i];
  }
  y2 += 14;
  x = margin;
  for (let i = 0; i < widths.length; i += 1) {
    drawCell(x, y2, widths[i], 6.5, `(${i + 1})`, { fontSize: 9.2 });
    x += widths[i];
  }
  y2 += 6.5;

  const vals = [
    d.ackReceiptDate,
    d.applicantName,
    `${d.applicationNo}${d.receiptDate ? `\n${d.receiptDate}` : ''}`,
    d.consumerNumber,
    `${d.proposedAcKw} kW`,
  ];
  x = margin;
  const valH = 16;
  for (let i = 0; i < vals.length; i += 1) {
    drawCell(x, y2, widths[i], valH, vals[i], { align: 'center', fontSize: 9.2 });
    x += widths[i];
  }
  y2 += valH + 18;

  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  doc.text('Date:', margin, y2);
  doc.text('(Signature and Designation of Authorized Officer)', pageW - margin, y2, { align: 'right' });

  return doc;
}
