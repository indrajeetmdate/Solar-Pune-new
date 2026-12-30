import { getPanelSpecificationText, GROUP_ENTITIES, PAYMENT_BANK_DETAILS, calculatePaymentSchedule, resolvePartnerCompany, buildDistributedFinancialBreakup } from "./config.js";

// Helper to load image and get compact base64 data (keeps PDF well under 1 MB)
const loadImage = (url, maxDim = 400, format = 'JPEG', quality = 0.74) => {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.src = url;
    img.onload = () => {
      let scale = 1;
      if (!img.width || !img.height) {
        console.warn(`Image loaded but has no dimensions: ${url}`);
        resolve(null);
        return;
      }
      if (img.width > maxDim || img.height > maxDim) {
        scale = Math.min(maxDim / img.width, maxDim / img.height);
      }
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (format === 'JPEG') {
        if (ctx) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
      } else if (typeof ctx?.clearRect === 'function') {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const isJpeg = format === 'JPEG';
      resolve({
        data: isJpeg ? canvas.toDataURL('image/jpeg', quality) : canvas.toDataURL('image/png'),
        format: isJpeg ? 'JPEG' : 'PNG',
        width: canvas.width,
        height: canvas.height
      });
    };
    img.onerror = () => {
      console.warn(`Failed to load image: ${url}`);
      resolve(null);
    };
  });
};

// Helper to get canvas as image data
const canvasToImageData = (canvasId) => {
  try {
    const canvas = document.getElementById(canvasId);
    if (!canvas) {
      console.warn("Canvas not found:", canvasId);
      return null;
    }
    // Check if canvas has content by checking width
    if (canvas.width === 0 || canvas.height === 0) {
      console.warn("Canvas not drawn yet - empty dimensions");
      return null;
    }
    // Encode CAD snapshot as compact JPEG on white background to keep PDF under 1 MB
    let dataUrl;
    if (typeof document !== "undefined" && canvas.width > 0 && canvas.height > 0) {
      const tmp = document.createElement("canvas");
      const maxDim = 1200;
      const scale = (canvas.width > maxDim || canvas.height > maxDim)
        ? Math.min(maxDim / canvas.width, maxDim / canvas.height)
        : 1;
      tmp.width = Math.max(1, Math.round(canvas.width * scale));
      tmp.height = Math.max(1, Math.round(canvas.height * scale));
      const tctx = tmp.getContext("2d");
      if (tctx) {
        tctx.fillStyle = "#FFFFFF";
        tctx.fillRect(0, 0, tmp.width, tmp.height);
        tctx.drawImage(canvas, 0, 0, tmp.width, tmp.height);
        dataUrl = tmp.toDataURL("image/jpeg", 0.78);
      } else {
        dataUrl = canvas.toDataURL("image/png");
      }
    } else {
      dataUrl = canvas.toDataURL("image/png");
    }
    // Check if canvas is empty (might not be drawn yet)
    if (!dataUrl || dataUrl.length < 100 || dataUrl === 'data:,') {
      console.warn("Canvas appears empty");
      return null;
    }
    return dataUrl;
  } catch (e) {
    console.warn("Canvas conversion failed:", e);
    return null;
  }
};

export function sanitizeSystemIncludes(text) {
  let s = (text || "")
    .replace(/,?\s+and\s+contingency/gi, "")
    .replace(/,?\s+contingency/gi, "")
    .replace(/,\s*\./g, ".")
    .replace(/\s*,\s*,/g, ",")
    .replace(/,\s*GST\b/gi, ", and GST")
    .replace(/and\s+and\b/gi, "and")
    .replace(/\s+/g, " ")
    .replace(/\s+\./g, ".")
    .trim();
  if (s && !s.endsWith(".")) s += ".";
  return s;
}

export function getScopeOfWorkItems(option, input = {}) {
  let mainInverterPrefix = "On-grid";
  if (option && option.systemType === "hybrid") mainInverterPrefix = "Hybrid";
  if (option && option.systemType === "offgrid") mainInverterPrefix = "Off-grid";

  const structType = (input && input.structureType) || "hotDip";
  let structLabel = "Hot-dip galvanized";
  if (structType === "galvalume") structLabel = "Galvalume";
  else if (structType === "gpPurlin") structLabel = "GP purlin";
  else if (structType === "elevated") structLabel = "Elevated GI structure";

  // 1. If custom systemIncludesText was explicitly supplied and has sufficient items
  if (option && option.systemIncludesText && typeof option.systemIncludesText === "string") {
    let raw = option.systemIncludesText
      .replace(/^(?:System Includes|Scope of Work):\s*/i, "")
      .replace(/,?\s*(?:and\s+)?contingency\.?/gi, "")
      .trim();
    if (raw.endsWith(".")) raw = raw.slice(0, -1).trim();

    const parts = raw
      .split(/(?:,\s*(?:and\s+)?|;\s*|\n+)/i)
      .map(s => s.replace(/^\s*(?:and|•|-)\s+/i, "").trim())
      .filter(Boolean);

    if (parts.length >= 5) {
      if (!parts.some(it => /\bgst\b/i.test(it))) {
        parts.push("GST");
      }
      return parts;
    }
  }

  // 2. Next, use costBreakupList if present
  if (option && option.costBreakupList && Array.isArray(option.costBreakupList) && option.costBreakupList.length > 0) {
    const rawItems = option.costBreakupList
      .filter(it => !it.isHidden && !it.isHeader && it.label)
      .map(it => it.label.trim())
      .filter(Boolean);

    const cBreakup = (option && option.costBreakup) || {};
    const hasCabling = Boolean(cBreakup.includeCabling || input?.includeCabling);
    const acLen = cBreakup.acCableLengthM ?? (Number(input?.acCableLengthM) || 0);
    const dcLen = cBreakup.dcCableLengthM ?? (Number(input?.dcCableLengthM) || 0);
    const cablingText = `AC & DC Solar Cabling (${acLen}m AC, ${dcLen}m DC)`;

    const items = [];
    rawItems.forEach(lbl => {
      if (/electrical\s*safety\s*(?:and|&)\s*wiring/i.test(lbl)) {
        if (!items.includes("Safety and earthing")) items.push("Safety and earthing");
        if (hasCabling) {
          if (!items.includes(cablingText)) items.push(cablingText);
        } else {
          if (!items.includes("Wiring excluding cable cost")) items.push("Wiring excluding cable cost");
        }
      } else if (hasCabling && /wiring\s*excluding\s*cable/i.test(lbl)) {
        // Omit "Wiring excluding cable cost" when cabling is included
      } else {
        items.push(lbl);
      }
    });

    if (!items.some(it => /solar\s*panels/i.test(it))) items.unshift("Solar Panels");
    if (!items.some(it => /mounting\s*structure/i.test(it))) items.splice(1, 0, `Mounting Structure (${structLabel})`);
    if (!items.some(it => /inverter/i.test(it))) items.splice(2, 0, `${mainInverterPrefix} Inverter`);
    if (!items.some(it => /safety\s*(?:and|&)\s*earthing/i.test(it))) items.push("Safety and earthing");
    if (hasCabling) {
      if (!items.some(it => /cabling/i.test(it))) items.push(cablingText);
    } else {
      if (!items.some(it => /wiring\s*excluding\s*cable/i.test(it))) items.push("Wiring excluding cable cost");
    }
    if (!items.some(it => /installation\s*(?:and|&)\s*commissioning/i.test(it))) items.push("Installation & Commissioning");
    if (!items.some(it => /consultancy/i.test(it))) items.push("Consultancy");
    if (!items.some(it => /\bgst\b/i.test(it))) items.push("GST");
    return items;
  }

  // 3. Canonical default 8-item list
  const cBreakup = (option && option.costBreakup) || {};
  const hasCabling = Boolean(cBreakup.includeCabling || input?.includeCabling);
  const acLen = cBreakup.acCableLengthM ?? (Number(input?.acCableLengthM) || 0);
  const dcLen = cBreakup.dcCableLengthM ?? (Number(input?.dcCableLengthM) || 0);
  const items = [
    "Solar Panels",
    `Mounting Structure (${structLabel})`,
    `${mainInverterPrefix} Inverter`,
    "Safety and earthing",
    hasCabling ? `AC & DC Solar Cabling (${acLen}m AC, ${dcLen}m DC)` : "Wiring excluding cable cost",
    "Installation & Commissioning",
    "Consultancy"
  ];
  if (cBreakup.backupInverter > 0) items.push("Backup Off-grid Inverter");
  if (cBreakup.battery > 0) items.push("Battery Storage");
  items.push("GST");
  return items;
}

export function buildSystemIncludesText(option, input = {}) {
  const cBreakup = option.costBreakup || {};
  const hasCabling = Boolean(cBreakup.includeCabling || input?.includeCabling);
  const acLen = cBreakup.acCableLengthM ?? (Number(input?.acCableLengthM) || 0);
  const dcLen = cBreakup.dcCableLengthM ?? (Number(input?.dcCableLengthM) || 0);
  let mainInverterPrefix = "On-grid";
  if (option.systemType === "hybrid") mainInverterPrefix = "Hybrid";
  if (option.systemType === "offgrid") mainInverterPrefix = "Off-grid";

  let rawText;
  if (option.systemIncludesText) {
    rawText = option.systemIncludesText.replace(/^(?:System Includes|Scope of Work):\s*/i, "");
  } else {
    const includedItems = [];
    if (option.costBreakupList && option.costBreakupList.length > 0) {
      option.costBreakupList.forEach(it => {
        if (!it.isHidden && !it.isHeader) {
          if (hasCabling && it.id === "wiringExcludingCable") return;
          includedItems.push(it.label);
        }
      });
    } else {
      // Fallback if list not found
      const structLabel = (input && input.structureType === "elevated") ? "Elevated GI structure" : "Hot-dip galvanized";
      includedItems.push(
        "Solar Panels",
        `Mounting Structure (${structLabel})`,
        `${mainInverterPrefix} Inverter`,
        "Safety and earthing",
        hasCabling ? `AC & DC Solar Cabling (${acLen}m AC, ${dcLen}m DC)` : "Wiring excluding cable cost",
        "Installation & Commissioning",
        "Consultancy"
      );
      if (cBreakup.backupInverter > 0) includedItems.push("Backup Off-grid Inverter");
      if (cBreakup.battery > 0) includedItems.push("Battery Storage");
    }
    rawText = includedItems.join(", ") + ", and GST.";
  }
  return "System Includes: " + sanitizeSystemIncludes(rawText);
}

export const PROPOSAL_TERMS_CATEGORIES = [
  {
    categoryTitle: "A. System Design & Generation Feasibility Terms",
    terms: [
      {
        title: "1. Simulated Solar Generation & Yield Engineering:",
        desc: "Projections and carbon offsets are computer-simulated engineering estimations based on standard test conditions (STC) and historical Pune irradiance data (NASA/Meteonorm). Actual yield reflects real-time sunlight, seasonal weather, grid availability, and routine module washing."
      },
      {
        title: "2. Grid Synchronization & Statutory Anti-Islanding:",
        desc: "As mandated by Central Electricity Authority (CEA) and MSEDCL safety regulations, on-grid inverters automatically disconnect during utility power cuts or voltage/frequency trips (anti-islanding protection). Standby during utility outages is a regulatory safety feature."
      },
      {
        title: "3. Future Shading Obstructions & Property Alterations:",
        desc: "Array design is optimized for site conditions at the time of survey. Subsequent construction, foliage growth, or architectural changes on adjoining properties that cast shade are beyond the installer's scope."
      }
    ]
  },
  {
    categoryTitle: "B. Rooftop Layout, Civil & Structural Responsibilities",
    terms: [
      {
        title: "1. Roof Structural Soundness & Load Capacity:",
        desc: "Mounting structures are engineered for wind speeds up to 150 km/h. The client confirms the roof slab or support structure possesses adequate structural load-bearing capacity for the solar installation."
      },
      {
        title: "2. Fastener Sealing & Roof Water Ingress:",
        desc: "Aditya Cnergy (Cnergy Group) employs standard chemical anchoring and weatherproofing sealant at base fixings. General roof slab waterproofing and structural maintenance remain the client's responsibility."
      },
      {
        title: "3. Rooftop Access & Routine Module Washing:",
        desc: "The client provides safe roof access and a soft-water tap connection. Fortnightly module washing with clean, non-abrasive water preserves peak power output and maintains manufacturer's warranties."
      },
      {
        title: "4. Indicative Blueprint & Site Adaptations:",
        desc: "The CAD layout is an indicative engineering blueprint. Minor string routing or walkway adjustments may be made during physical installation to best accommodate site conduits without reducing contracted DC capacity."
      }
    ]
  },
  {
    categoryTitle: "C. Commercial, Pricing & Milestone Payment Terms",
    terms: [
      {
        title: "1. Quotation Validity & Milestone Progress:",
        desc: `Pricing is valid for 15 days from issue date. Payment Schedule: Phase 1 — 30% Advance, Phase 2 — 60% After Installation, Phase 3 — 10% After Commissioning. All payments are handled by Aditya Cnergy (Cnergy Group). Bank Details: ${PAYMENT_BANK_DETAILS.accountHolder}, ${PAYMENT_BANK_DETAILS.bankName} Bank, A/c ${PAYMENT_BANK_DETAILS.accountNumber}, IFSC ${PAYMENT_BANK_DETAILS.ifscCode}.`
      },
      {
        title: "2. Cabling, Wiring & Civil Works at Actuals:",
        desc: "Standard bill of materials (BOM) allowances are included. Cabling and wiring charges will be at actual measured length of DC and AC cabling required on site, ensuring client pays transparently for exact site requirements."
      },
      {
        title: "3. Statutory Taxes & On-Site Material Custody:",
        desc: "Pricing reflects prevailing GST rates (effective composite 8.9%). Delivered materials stored safely at site transition to client custody, with ownership title transferring upon final milestone settlement."
      }
    ]
  },
  {
    categoryTitle: "D. MSEDCL Net Metering, Grid Interconnection & PM Surya Ghar Subsidy Terms (MNRE 07.06.2024)",
    terms: [
      {
        title: "1. PM Surya Ghar Central Subsidy (Direct Benefit Transfer) & CFA Eligibility:",
        desc: "Central subsidy under PM Surya Ghar applies strictly to Capex mode (self-funded or loan financed) and is credited directly to the consumer's bank account via National Portal DBT. RESCO and off-grid configurations are strictly excluded (Rs 0 CFA). Sizing follows pro-rata slabs (0 to 2 kWp: Rs 30,000/kWp / >2 to 3 kWp: Rs 18,000/kWp / >3 kWp: Rs 0 additional; max CFA cap of Rs 78,000 per consumer). Maharashtra falls under General/Standard Category States (eligible DISCOMs: MSEDCL, BEST, Adani Electricity, Tata Power). Datlion Cnergy Pvt. Ltd. (Cnergy Group) handles subsidies, MNRE registrations, DISCOM documentation & legal agreements; payments to Aditya Cnergy remain independent of DBT processing."
      },
      {
        title: "2. Mandatory Equipment & Mounting Compliance:",
        desc: "Per MNRE universal hard constraints, CFA strictly requires 100% Domestic Content Requirement (DCR) ALMM-listed modules and BIS-compliant inverters. Mounting is permitted on rooftops, terraces, balconies, BIPV, or elevated structures (>= 8 ft ground clearance). Ground-mounted systems receive Rs 0 CFA."
      },
      {
        title: "3. Grid Feasibility & Housing Society Sizing:",
        desc: "Capacities <= 10 kW enjoy deemed grid feasibility approval under simplified DISCOM rules. In Group Housing Societies / multi-meter buildings (Category B/C), aggregate CFA capacity is capped at min(3 kWp x Total Houses, 500 kWp), and common utility generation is prohibited from powering individual residential flats."
      }
    ]
  },
  {
    categoryTitle: "E. Bank Partner Financing Facilitation Terms",
    terms: [
      {
        title: "1. Illustrative EMI Projections & Underwriting:",
        desc: "All bank EMI figures, interest rates (e.g. 9.5% p.a.), and payback timelines are illustrative estimates. Final loan sanction, interest rates, and loan tenure are determined by the partner lending bank (SBI, Canara Bank, Union Bank, etc.) under PM Surya Ghar nationalized schemes."
      },
      {
        title: "2. EPC Facilitation Role & Independent Milestones:",
        desc: "Aditya Cnergy (Cnergy Group) handles order banking and loan coordination, while Datlion Cnergy Pvt. Ltd. handles required registrations and legal documentation. Project milestone payments proceed in coordination with bank disbursement schedules."
      }
    ]
  },
  {
    categoryTitle: "F. Terms and Conditions for Manufacturer's Warranty & OEM Pass-Through",
    terms: [
      {
        title: "1. Original Equipment Manufacturer (OEM) Pass-Through:",
        desc: "Solar panels (12-year manufacturer's product / 30-year manufacturer's performance warranty), inverters (8-10 year manufacturer's warranty), and switchgear/components carry direct manufacturer's warranties. Cnergy Group acts solely as your single-point facilitator for manufacturer's warranty claims and RMA processing."
      },
      {
        title: "2. Operation, Maintenance & Pass-Through Warranty:",
        desc: "All product warranties for components not made by Cnergy Group are original equipment manufacturer (OEM) pass-through manufacturer's warranties. Standard manufacturer's warranty remains valid when the system is operated within rated electrical parameters, cleaned regularly with soft water, and serviced by authorized personnel."
      },
      {
        title: "3. Natural Calamity & Force Majeure Protections:",
        desc: "Manufacturer's warranties cover equipment manufacturing and performance defects. Damages caused by Natural Calamity events (cyclones exceeding design rating, hailstorms, flooding, earthquakes) or Force Majeure disruptions (civil unrest, grid-level anomalies) are covered under comprehensive plant insurance rather than manufacturer's equipment warranties."
      },
      {
        title: "4. Change in Government Policies & Regulatory Framework:",
        desc: "Savings and payback models are based on current MERC net metering regulations and MSEDCL tariffs. Any future Change in Government Policies, tariff revisions, or DISCOM grid-banking rules are external regulatory updates."
      }
    ]
  },
  {
    categoryTitle: "G. Proposal-Wide General EPC Terms & Conditions",
    terms: [
      {
        title: "1. Limitation of EPC Liability (Capped at 5%):",
        desc: "To the extent permitted by law, the total cumulative aggregate liability of Cnergy Group (Aditya Cnergy & Datlion Cnergy Pvt. Ltd.) for any claim or dispute arising under this proposal shall be subject to a Limitation of EPC Liability (Capped at 5%) of the total contract value actually received, excluding indirect or consequential downtime losses."
      },
      {
        title: "2. Mutual Good Faith & Exclusive Jurisdiction:",
        desc: "Both parties agree to resolve any operational questions through mutual consultation and good-faith cooperation. Unresolved legal disputes shall be subject to the exclusive jurisdiction of the competent courts in Pune, Maharashtra, India."
      }
    ]
  }
];

export function getProposalTermsCategories(costBreakup = {}, { hideBankDetails = false, partnerCompany = null } = {}) {
  const partner = resolvePartnerCompany(partnerCompany);
  const hasCabling = Boolean(costBreakup && costBreakup.includeCabling);
  const acLen = Number(costBreakup?.acCableLengthM) || 0;
  const dcLen = Number(costBreakup?.dcCableLengthM) || 0;
  const isCustomPartner = !partner.isDefault;
  if (!hasCabling && !hideBankDetails && !isCustomPartner) return PROPOSAL_TERMS_CATEGORIES;
  const partnerRef = isCustomPartner ? partner.name : "Aditya Cnergy (Cnergy Group)";
  const groupOrPartner = isCustomPartner ? partner.name : "Cnergy Group";
  const bank = partner.bankDetails || PAYMENT_BANK_DETAILS;
  return PROPOSAL_TERMS_CATEGORIES.map((cat) => {
    return {
      ...cat,
      terms: cat.terms.map((t) => {
        if (cat.categoryTitle.startsWith("B.") && isCustomPartner && t.title.startsWith("2.")) {
          return {
            title: t.title,
            desc: `${partnerRef} employs standard chemical anchoring and weatherproofing sealant at base fixings. General roof slab waterproofing and structural maintenance remain the client's responsibility.`
          };
        }
        if (cat.categoryTitle.startsWith("C.") && t.title.startsWith("1.")) {
          const bankClause = hideBankDetails
            ? ""
            : ` Bank Details: ${bank.accountHolder}, ${bank.bankName}${bank.bankName ? " Bank" : ""}, A/c ${bank.accountNumber}, IFSC ${bank.ifscCode}.`;
          return {
            title: t.title,
            desc: `Pricing is valid for 15 days from issue date. Payment Schedule: Phase 1 — 30% Advance, Phase 2 — 60% After Installation, Phase 3 — 10% After Commissioning. All payments are handled by ${partnerRef}.${bankClause}`
          };
        }
        if (cat.categoryTitle.startsWith("C.") && hasCabling && t.title.startsWith("2.")) {
          return {
            title: "2. Cabling, Wiring & Civil Works:",
            desc: `Specified AC (${acLen}m, 2 Core 4 sq mm) and DC (${dcLen}m, 4 sq mm Red & Black) solar cabling is included in this proposal. Any additional cabling length beyond the included allowance will be billed at actual measured site length.`
          };
        }
        if (cat.categoryTitle.startsWith("D.") && isCustomPartner && t.title.startsWith("1.")) {
          return {
            title: t.title,
            desc: `Central subsidy under PM Surya Ghar applies strictly to Capex mode (self-funded or loan financed) and is credited directly to the consumer's bank account via National Portal DBT. RESCO and off-grid configurations are strictly excluded (Rs 0 CFA). Sizing follows pro-rata slabs (0 to 2 kWp: Rs 30,000/kWp / >2 to 3 kWp: Rs 18,000/kWp / >3 kWp: Rs 0 additional; max CFA cap of Rs 78,000 per consumer). Maharashtra falls under General/Standard Category States (eligible DISCOMs: MSEDCL, BEST, Adani Electricity, Tata Power). Datlion Cnergy Pvt. Ltd. handles subsidies, MNRE registrations, DISCOM documentation & legal agreements; payments to ${partner.name} remain independent of DBT processing.`
          };
        }
        if (cat.categoryTitle.startsWith("E.") && isCustomPartner && t.title.startsWith("2.")) {
          return {
            title: t.title,
            desc: `${partnerRef} handles order banking and loan coordination, while Datlion Cnergy Pvt. Ltd. handles required registrations and legal documentation. Project milestone payments proceed in coordination with bank disbursement schedules.`
          };
        }
        if (cat.categoryTitle.startsWith("F.") && isCustomPartner && t.title.startsWith("1.")) {
          return {
            title: t.title,
            desc: `Solar panels (12-year manufacturer's product / 30-year manufacturer's performance warranty), inverters (8-10 year manufacturer's warranty), and switchgear/components carry direct manufacturer's warranties. ${groupOrPartner} acts solely as your single-point facilitator for manufacturer's warranty claims and RMA processing.`
          };
        }
        if (cat.categoryTitle.startsWith("F.") && isCustomPartner && t.title.startsWith("2.")) {
          return {
            title: t.title,
            desc: `All product warranties for components not made by ${groupOrPartner} are original equipment manufacturer (OEM) pass-through manufacturer's warranties. Standard manufacturer's warranty remains valid when the system is operated within rated electrical parameters, cleaned regularly with soft water, and serviced by authorized personnel.`
          };
        }
        if (cat.categoryTitle.startsWith("G.") && isCustomPartner && t.title.startsWith("1.")) {
          return {
            title: t.title,
            desc: `To the extent permitted by law, the total cumulative aggregate liability of ${partner.name} & Datlion Cnergy Pvt. Ltd. for any claim or dispute arising under this proposal shall be subject to a Limitation of EPC Liability (Capped at 5%) of the total contract value actually received, excluding indirect or consequential downtime losses.`
          };
        }
        return t;
      })
    };
  });
}

export function getProposalWarrantyMaterialRows({ inverterLabel = "ONGRID INVERTER", inverterSpec = "Grid-Tied Solar Inverter (IP65)", isBuilding = false, selectedPanelCategory = "C", hideOtherPanelCategories = false, selectedPanelMake = "" } = {}) {
  const catBrands = {
    A: "Cat A: Adani / Waaree / Premier / Usha",
    B: "Cat B: UTL / Gautam",
    C: "Cat C: Sova",
  };
  const normCat = String(selectedPanelCategory || "C").trim().toUpperCase();
  const activeCatKey = (normCat === "A" || normCat === "B" || normCat === "C") ? normCat : "C";
  const cleanSelectedMake = String(selectedPanelMake || "").trim();
  if (cleanSelectedMake && !/^tier[\s-]*1\b/i.test(cleanSelectedMake)) {
    catBrands[activeCatKey] = `Cat ${activeCatKey}: ${cleanSelectedMake}`;
  }
  const panelBrandsSummary = hideOtherPanelCategories
    ? catBrands[activeCatKey]
    : `${catBrands.A} | ${catBrands.B} | ${catBrands.C}`;
  const invMake = inverterSpec && !/feston/i.test(inverterSpec) ? `Feston / ${inverterSpec}` : (inverterSpec || "Feston");
  return [
    ["1", "SOLAR PANELS", panelBrandsSummary, "12-Year Manufacturer's Product /\n30-Year Manufacturer's Performance Warranty"],
    ["2", isBuilding ? "INVERTER ARCHITECTURE" : inverterLabel, invMake, isBuilding ? "8-Year Manufacturer's Comprehensive Replacement Warranty" : "10-Year Manufacturer's Warranty"],
    ["3", "MOUNTING STRUCTURE", "Elevated Hot-dip Galvanized Structure (HDG 80-120 micron)", "25-Year Manufacturer's Structural Integrity Warranty"],
    ["4", "EARTHING KIT", "Kraman — 3 copper-bonded rods (16 MM EARTHING ALU. CONDUCTOR ROD; 14 MM × 1 MTR COPPER ROD), 1 lightning arrester, 15 kg compound & 3 pit covers", "10-Year Manufacturer's System Life Warranty"],
    ["5", "GENERATION METER", "L&T / HPL — Single/Three-phase generation & net meter", "Statutory DISCOM Standard (Manufacturer's Warranty)"],
    ["6", "ACDB + DCDB COMBO", "Havells + Sighter — ACDB + DCDB combo with Type-2 SPDs", "5-Year Manufacturer's Warranty"],
    ["7", "EARTHING CABLE", "Sky Elite — 16 sq. mm green earthing cable, 45 strands", "20-Year Manufacturer's Warranty"],
    ["8", "AC CABLE", "Polycab — 4 sq. mm AC cable", "20-Year Manufacturer's Warranty"],
    ["9", "DC SOLAR CABLE (RED & BLACK)", "Polycab / HPL — 4 sq. mm Red & Black DC solar cable (Copper Tin)", "20-Year Manufacturer's Warranty"],
    ["10", "CONDUIT PIPE", "Greatwhite — 25 mm conduit pipe", "Standard Manufacturer's Warranty"],
    ["11", "MC4 SOLAR CONNECTOR", "Worldsun / Ningbo — MC4-type solar connector", "Standard Manufacturer's Warranty"],
    ["12", "CABLE LUGS (16 SQ. MM)", "Kenbrook — Lugs for 16 sq. mm cable", "Standard Manufacturer's Warranty"],
    ["13", "INSULATION TAPE", "Steelgrip — Electrical insulation tape", "Standard Manufacturer's Warranty"],
    ["14", "CIVIL CHAMBER", "ISI Standard — Heavy duty precast concrete chamber", "10-Year Manufacturer's Warranty"],
    ["15", "BOS & MOUNTING HARDWARE", "Industry Standard — 25 mm saddle box, 8×35 mm Rawl plug, 35×8 black screws, flexible conduit, cable tray, tee & elbow fittings", "Standard Manufacturer's Warranty (BOM)"],
  ];
}

/**
 * Generate Multi-Customer Building Solar Proposal PDF
 * Produces:
 * 1. Building Executive Summary (Page 1)
 * 2. Shared Rooftop CAD Map with demarcated flat panels & legend (Page 2)
 * 3. Building Master Financial Ledger with dense flat rows & totals (Page 3+)
 * 4. Comprehensive Warranty & Details and Contractual Terms & Conditions
 * 5. (Optional) Full Individual Resident Sheets for each flat
 */
export async function generateBuildingProposalPDF({
  doc,
  pageWidth,
  pageHeight,
  margin,
  COLORS,
  estimates,
  selectedOption,
  hideFlags,
  logoResult,
  dcStampResult,
  acStampResult,
  sysDiffResult,
  proposalSerialNo,
  proposalDate,
  customerAddress,
}) {
  const buildingData = hideFlags.buildingData || estimates.buildingData || {};
  const summary = buildingData.summary || {};
  const flatLedger = buildingData.flatLedger || [];
  const includeIndividualSheets = hideFlags.includeIndividualSheets || false;
  const hideBankDetails = Boolean(hideFlags.hideBankDetails);
  const hideDcLogo = Boolean(hideFlags.hideDcLogo);
  const hideOtherPanelCategories = Boolean(hideFlags.hideOtherPanelCategories);
  const showFinancialBreakup = Boolean(hideFlags.showFinancialBreakup);
  const partner = resolvePartnerCompany(hideFlags.partnerCompany);
  const partnerBank = partner.bankDetails || PAYMENT_BANK_DETAILS;
  const showCadDiagram = hideFlags.showCadDiagram !== undefined 
    ? Boolean(hideFlags.showCadDiagram) 
    : (hideFlags.hideCadDiagram !== undefined ? !hideFlags.hideCadDiagram : true);

  const formatCurrency = (val) =>
    "Rs " + Number(val || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });

  const addBuildingHeader = (title) => {
    doc.setFillColor(COLORS.primary);
    doc.rect(0, 0, pageWidth, 2.5, "F");

    doc.setFillColor(COLORS.white);
    doc.rect(0, 2.5, pageWidth, 18, "F");

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.4);
    doc.line(margin, 20.5, pageWidth - margin, 20.5);

    const textStartX = margin;

    doc.setFontSize(10.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(COLORS.primary);
    doc.text(partner.mainHeading, textStartX, 11);

    doc.setFontSize(7.2);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(COLORS.textLight);
    doc.text(partner.subHeading, textStartX, 15.5);

    doc.setFontSize(8.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(COLORS.primary);
    doc.text(title, pageWidth - margin, 11, { align: "right" });

    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(COLORS.textLight);
    doc.text(`Ref: ${proposalSerialNo}`, pageWidth - margin, 15.5, { align: "right" });
  };

  // ================= PAGE 1: Building Executive Summary =================
  addBuildingHeader("Building Solar Proposal");
  let yPos = 25;

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(COLORS.primary);
  doc.text(`PROPOSAL REF: ${proposalSerialNo}`, margin, yPos);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(COLORS.textLight);
  doc.text(`DATE: ${proposalDate}`, pageWidth - margin, yPos, { align: "right" });
  yPos += 5;

  // Corporate From & To Side-by-Side Cards
  const colW = (pageWidth - margin * 2 - 8) / 2;
  const cardH = 48;

  // FROM CARD
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, yPos, colW, cardH, 2, 2, "F");
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, yPos, colW, cardH, 2, 2, "S");

  let bFromY = yPos + 5.5;
  doc.setFontSize(7.2);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(2, 132, 199);
  doc.text(partner.issuedByLabel, margin + 4.5, bFromY);
  bFromY += 4.6;

  doc.setFontSize(9.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(partner.mainHeading, margin + 4.5, bFromY);
  bFromY += 3.8;

  doc.setFontSize(6.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(30, 64, 175);
  const bRole1 = doc.splitTextToSize(partner.roleLine, colW - 9);
  doc.text(bRole1, margin + 4.5, bFromY);
  bFromY += bRole1.length * 2.8 + 0.6;
  const bRole2 = doc.splitTextToSize("Datlion Cnergy Pvt. Ltd.: Subsidies, MNRE, DISCOM docs & legal agreements.", colW - 9);
  doc.text(bRole2, margin + 4.5, bFromY);
  bFromY += bRole2.length * 2.8 + 1.6;

  doc.setFontSize(6.8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(71, 85, 105);
  const bAddr = doc.splitTextToSize(partner.address || "—", colW - 9);
  doc.text(bAddr, margin + 4.5, bFromY);
  bFromY += bAddr.length * 3.0 + 0.8;
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(`GSTIN: ${partner.gstin || "—"}`, margin + 4.5, bFromY);
  bFromY += 3.1;
  doc.setFont("helvetica", "normal");
  doc.setTextColor(71, 85, 105);
  doc.text(partner.combinedEmail, margin + 4.5, bFromY);
  bFromY += 3.0;
  doc.text(`Phone: ${partner.phone || "—"} | www.cnergy.co.in`, margin + 4.5, bFromY);

  // TO CARD (Building / Society)
  const toX = margin + colW + 8;
  doc.setFillColor(240, 253, 244);
  doc.roundedRect(toX, yPos, colW, cardH, 2, 2, "F");
  doc.setDrawColor(187, 247, 208);
  doc.roundedRect(toX, yPos, colW, cardH, 2, 2, "S");

  doc.setFontSize(7.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(22, 163, 74);
  doc.text("PREPARED FOR (BUILDING / SOCIETY)", toX + 5, yPos + 6);

  doc.setFontSize(9.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  const bldgName = buildingData.buildingName || "Building Society Solar Project";
  doc.text(bldgName, toX + 5, yPos + 12);

  doc.setFontSize(7.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(71, 85, 105);
  const bldgAddr = buildingData.buildingAddress || customerAddress || "Pune, Maharashtra";
  doc.text(bldgAddr, toX + 5, yPos + 17);
  doc.text(`Total Flats / Meters: ${summary.totalFlats || flatLedger.length} Units`, toX + 5, yPos + 22);
  doc.text(`Total Sanction Load: ${summary.totalSanctionedLoad || 0} kW`, toX + 5, yPos + 26);
  doc.text(`Total Monthly Consumption: ${(summary.totalMonthlyUnits || 0).toLocaleString("en-IN")} kWh/mo`, toX + 5, yPos + 30);

  yPos += cardH + 8;

  // Title: 1. Executive Summary & Key Indicators
  doc.setTextColor(COLORS.black);
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text("1. Building Executive Summary & Financial Indicators", margin, yPos);
  yPos += 5;

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(COLORS.text);
  doc.text("Turnkey solar PV system economics, aggregate capacity, and PM Surya Ghar subsidy benefits for the society.", margin, yPos);
  yPos += 5;

  // KPI Grid Table
  const kpiData = [
    [
      { content: "Total Solar PV Capacity", styles: { fontStyle: "bold" } },
      `${(summary.totalBuildingCapacityKw || 0).toFixed(1)} kWp (${summary.totalBuildingPanels || 0} Modules)`,
      { content: "Estimated Monthly Generation", styles: { fontStyle: "bold" } },
      `${(summary.monthlyGenerationTotal || 0).toLocaleString("en-IN")} kWh / mo`
    ],
    [
      { content: "Turnkey Project Value (Gross)", styles: { fontStyle: "bold" } },
      formatCurrency(summary.totalBuildingGrossCost),
      { content: "Estimated Annual Generation", styles: { fontStyle: "bold" } },
      `${(summary.annualGenerationTotal || 0).toLocaleString("en-IN")} kWh / yr`
    ],
    [
      { content: "Total PM Surya Ghar Subsidies", styles: { fontStyle: "bold", textColor: [21, 128, 61] } },
      { content: formatCurrency(summary.totalSubsidy), styles: { fontStyle: "bold", textColor: [21, 128, 61] } },
      { content: "Annual Electricity Savings", styles: { fontStyle: "bold", textColor: [21, 128, 61] } },
      { content: `${formatCurrency(summary.totalAnnualSavings)} / yr`, styles: { fontStyle: "bold", textColor: [21, 128, 61] } }
    ],
    [
      { content: "Net Investment (Society)", styles: { fontStyle: "bold", textColor: [2, 132, 199] } },
      { content: formatCurrency(summary.totalNetCost), styles: { fontStyle: "bold", textColor: [2, 132, 199] } },
      { content: "Blended Payback Period", styles: { fontStyle: "bold" } },
      `${summary.buildingPaybackYears || 0} Years`
    ]
  ];

  if (doc.autoTable) {
    doc.autoTable({
      startY: yPos,
      body: kpiData,
      theme: "grid",
      styles: { fontSize: 8.5, cellPadding: 3, textColor: [15, 23, 42] },
      columnStyles: {
        0: { cellWidth: 50, fillColor: [248, 250, 252] },
        1: { cellWidth: 40 },
        2: { cellWidth: 50, fillColor: [248, 250, 252] },
        3: { cellWidth: 40 }
      },
      margin: { left: margin, right: margin }
    });
    yPos = (doc.lastAutoTable?.finalY || yPos + 35) + 6;
  } else {
    yPos += 45;
  }

  // Panel Brand Category Cost Options (A / B / C - Total System Cost only)
  if (Array.isArray(summary.panelTierOptions) && summary.panelTierOptions.length > 0 && doc.autoTable) {
    const visibleBldgTiers = hideOtherPanelCategories
      ? (() => {
          const sel = summary.panelTierOptions.filter((t) =>
            t.isSelected !== undefined ? Boolean(t.isSelected) : Boolean(t.isDefault)
          );
          return sel.length > 0 ? sel : [summary.panelTierOptions[summary.panelTierOptions.length - 1]];
        })()
      : summary.panelTierOptions;
    const selectedBldgTierIndex = visibleBldgTiers.findIndex((t) =>
      t.isSelected !== undefined ? Boolean(t.isSelected) : Boolean(t.isDefault)
    );
    doc.setTextColor(COLORS.primary);
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.text(
      hideOtherPanelCategories ? "Selected Panel Brand Category" : "Panel Brand Category Options (Total System Cost)",
      margin,
      yPos
    );
    yPos += 4;
    const tierBody = visibleBldgTiers.map((t) => {
      const isSel = t.isSelected !== undefined ? Boolean(t.isSelected) : Boolean(t.isDefault);
      const brandsWithWp = t.panelWp ? `${t.brands} (${t.panelWp} Wp)` : t.brands;
      return [
        `${t.label}${isSel ? " (Selected)" : ""}`,
        brandsWithWp,
        formatCurrency(t.totalPreSubsidy),
      ];
    });
    doc.autoTable({
      startY: yPos,
      head: [["Category", "Panel Brands", "Total System Cost (Inc. GST)"]],
      body: tierBody,
      theme: "grid",
      headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7.5 },
      styles: { fontSize: 7.5, cellPadding: 2, textColor: [51, 65, 85] },
      columnStyles: {
        0: { cellWidth: 42, fontStyle: "bold" },
        1: { cellWidth: 88 },
        2: { cellWidth: 50, halign: "right", fontStyle: "bold" },
      },
      didParseCell: function (data) {
        if (data.section === "body" && data.row.index === selectedBldgTierIndex) {
          data.cell.styles.fillColor = [240, 253, 244];
          data.cell.styles.fontStyle = "bold";
          data.cell.styles.textColor = [22, 101, 52];
        }
      },
      margin: { left: margin, right: margin },
    });
    yPos = (doc.lastAutoTable?.finalY || yPos + 20) + 6;
  }

  // Payment Schedule & Banking Details (Building Proposal)
  {
    const bldgSchedule = calculatePaymentSchedule(summary.totalBuildingGrossCost);
    const boxGap = 4;
    const contentW = pageWidth - margin * 2;
    const leftW = hideBankDetails ? contentW : contentW * 0.58;
    const rightW = contentW - leftW - boxGap;
    const boxH = hideBankDetails ? 21 : 25;

    // Left: Highlighted Payment Schedule
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(253, 230, 138);
    doc.setLineWidth(0.35);
    doc.roundedRect(margin, yPos, leftW, boxH, 1.5, 1.5, "FD");
    doc.setFillColor(245, 158, 11);
    doc.roundedRect(margin, yPos, 2.2, boxH, 0.8, 0.8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.8);
    doc.setTextColor(146, 64, 14);
    doc.text("PAYMENT SCHEDULE (Total Project Value)", margin + 4.5, yPos + 4.8);
    let sy = yPos + 9.2;
    bldgSchedule.forEach((p) => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.2);
      doc.setTextColor(COLORS.black);
      doc.text(`${p.phase}: ${p.pct}% ${p.description}`, margin + 4.5, sy);
      doc.text(formatCurrency(p.amount), margin + leftW - 3.5, sy, { align: "right" });
      sy += 4.3;
    });

    if (!hideBankDetails) {
      // Right: Banking Details for Payment
      const rx = margin + leftW + boxGap;
      doc.setFillColor(239, 246, 255);
      doc.setDrawColor(191, 219, 254);
      doc.roundedRect(rx, yPos, rightW, boxH, 1.5, 1.5, "FD");
      doc.setFillColor(37, 99, 235);
      doc.roundedRect(rx, yPos, 2.2, boxH, 0.8, 0.8, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.8);
      doc.setTextColor(30, 64, 175);
      doc.text("BANKING DETAILS FOR PAYMENT", rx + 4.5, yPos + 4.5);
      doc.setFontSize(7.0);
      doc.setTextColor(COLORS.black);
      doc.setFont("helvetica", "normal");
      doc.text("A/c Name: ", rx + 4.5, yPos + 9.0);
      doc.setFont("helvetica", "bold");
      doc.text(partnerBank.accountHolder, rx + 18.5, yPos + 9.0);
      doc.setFont("helvetica", "normal");
      doc.text("Bank: ", rx + 4.5, yPos + 13.2);
      doc.setFont("helvetica", "bold");
      doc.text(partnerBank.bankName, rx + 18.5, yPos + 13.2);
      doc.setFont("helvetica", "normal");
      doc.text("A/c: ", rx + 4.5, yPos + 17.4);
      doc.setFont("helvetica", "bold");
      doc.text(partnerBank.accountNumber, rx + 18.5, yPos + 17.4);
      doc.setFont("helvetica", "normal");
      doc.text("IFSC: ", rx + 4.5, yPos + 21.6);
      doc.setFont("helvetica", "bold");
      doc.text(partnerBank.ifscCode, rx + 18.5, yPos + 21.6);
    }

    yPos += boxH + 5;
  }

  // Optional Financial Breakup (Margin distributed equally across active headers)
  if (showFinancialBreakup && doc.autoTable) {
    const fb = buildDistributedFinancialBreakup(summary?.costBreakup, summary?.totalBuildingGrossCost);
    if (fb.rows.length > 0) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.2);
      doc.setTextColor(COLORS.black);
      doc.text("Financial Breakup (Excl. GST, Turnkey Allocation):", margin, yPos + 1.5);
      yPos += 3.2;
      const fbPairs = [];
      for (let idx = 0; idx < fb.rows.length; idx += 2) {
        const left = fb.rows[idx];
        const right = fb.rows[idx + 1];
        fbPairs.push([
          left.label,
          formatCurrency(left.amount),
          right ? right.label : "",
          right ? formatCurrency(right.amount) : "",
        ]);
      }
      fbPairs.push(["Subtotal (Excl. GST)", formatCurrency(fb.taxableAmount), `GST (${fb.effectiveGstRate}% eff.)`, formatCurrency(fb.gst)]);
      doc.autoTable({
        startY: yPos,
        head: [["Component", "Amount", "Component", "Amount"]],
        body: fbPairs,
        foot: [["Total System Cost (Inc. GST)", "", "", formatCurrency(fb.totalGross)]],
        theme: "grid",
        headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 6.7, cellPadding: 1.1 },
        bodyStyles: { fontSize: 6.5, cellPadding: 1.0, textColor: [30, 41, 59] },
        footStyles: { fillColor: [240, 253, 244], textColor: [22, 101, 52], fontStyle: "bold", fontSize: 6.9, cellPadding: 1.2 },
        columnStyles: {
          0: { cellWidth: 64 },
          1: { cellWidth: 26, halign: "right", fontStyle: "bold" },
          2: { cellWidth: 64 },
          3: { cellWidth: 26, halign: "right", fontStyle: "bold" },
        },
        margin: { left: margin, right: margin },
      });
      yPos = (doc.lastAutoTable?.finalY || yPos + 22) + 4;
    }
  }

  // Shared Technical Architecture Box
  doc.setTextColor(COLORS.primary);
  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.text("Shared Technical System Architecture", margin, yPos);
  yPos += 5;

  const bldgCabling = summary.costBreakup || {};
  const bldgCablingText = bldgCabling.includeCabling
    ? `Supply, structural fabrication, AC (${bldgCabling.acCableLengthM || 0}m 2C 4 sq mm) & DC (${bldgCabling.dcCableLengthM || 0}m 4 sq mm R/B) cabling, statutory MSEDCL approvals & commissioning`
    : "Supply, structural fabrication, DC/AC cabling (at actuals), statutory MSEDCL approvals & commissioning";

  const techRows = [
    ["Solar PV Modules", `${buildingData.panelMake || "Tier-1 Mono PERC DCR"} (${buildingData.panelWp || 550} Wp High-efficiency modules)`],
    ["Mounting Structure", "Elevated Hot-dip Galvanized (HDG 80-120 micron, 25+ yr structural durability)"],
    ["Inverter Architecture", summary.inverterModelSummary ? `${summary.inverterModelSummary} (Dedicated Inverter for Each Flat)` : "High-efficiency Multi-MPPT Grid-Tied Inverters with IP65 weatherproofing (Separate inverter per flat)"],
    ["Safety & Earthing", "Dedicated dual copper bonded earthing electrode rods (16mm & 14mm) + Type-2 SPDs"],
    ["Metering & Grid Interconnection", "Individual bi-directional net meters / Group Net Metering under MSEDCL Solar Regulations"],
    ["Turnkey Inclusions", bldgCablingText]
  ];

  if (doc.autoTable) {
    doc.autoTable({
      startY: yPos,
      body: techRows,
      theme: "plain",
      styles: { fontSize: 8, cellPadding: 2, textColor: [51, 65, 85] },
      columnStyles: {
        0: { cellWidth: 55, fontStyle: "bold", textColor: [15, 23, 42] },
        1: { cellWidth: pageWidth - margin * 2 - 55 }
      },
      margin: { left: margin, right: margin }
    });
  }

  // ================= PAGE 2 (OPTIONAL): Shared Rooftop CAD Layout & Demarcation =================
  if (showCadDiagram) {
    doc.addPage();
    addBuildingHeader("Rooftop Layout & CAD Blueprint");
    yPos = 25;

    doc.setTextColor(COLORS.black);
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("2. Shared Rooftop Layout & Demarcated Flat Panel Allocation", margin, yPos);
    yPos += 5;

    doc.setFontSize(8.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(COLORS.text);
    doc.text("Architectural CAD layout displaying physical panel allocations, color boundaries per flat, and maintenance pathways.", margin, yPos);
    yPos += 6;

    // Capture CAD Snapshot image from canvas
    let cadImage = null;
    try {
      const canvas = (typeof document !== "undefined") ? document.getElementById("panelDiagramCanvas") : null;
      if (canvas && canvas.width > 0 && canvas.height > 0) {
        cadImage = canvas.toDataURL("image/png");
      }
    } catch (e) {
      console.warn("Could not capture CAD canvas:", e);
    }

    if (cadImage) {
      const maxImgW = pageWidth - margin * 2;
      const maxImgH = 95;
      const drawW = maxImgW;
      const drawH = Math.min(maxImgH, drawW * 0.55);
      const imgX = margin;

      doc.setFillColor(15, 23, 42);
      doc.roundedRect(imgX - 0.5, yPos - 0.5, drawW + 1, drawH + 1, 1.5, 1.5, "F");
      try {
        doc.addImage(cadImage, cadImage.includes("image/jpeg") ? "JPEG" : "PNG", imgX, yPos, drawW, drawH, "cad_img", "FAST");
      } catch (err) {
        console.warn("Failed to add CAD image to building proposal PDF:", err);
      }
      yPos += drawH + 6;
    }

    // CAD Spatial & Allocation Summary Table
    const cadMetrics = [
      ["Total Roof Area", `${buildingData.roofAreaSqft || 2000} sq.ft.`, "Solar Array Area", `${Math.round((summary.totalBuildingPanels || 0) * 27.5)} sq.ft.`],
      ["Walkways & Pathways", `${Math.max(0, (buildingData.roofAreaSqft || 2000) - Math.round((summary.totalBuildingPanels || 0) * 27.5))} sq.ft.`, "Orientation & Tilt", "South Facing, Optimal 18° Tilt"],
      ["Allocated Modules", `${summary.totalBuildingPanels || 0} Modules`, "Allocation Strategy", "Proportional to Monthly Consumption"]
    ];

    if (doc.autoTable) {
      doc.autoTable({
        startY: yPos,
        body: cadMetrics,
        theme: "grid",
        styles: { fontSize: 7.5, cellPadding: 2 },
        columnStyles: {
          0: { cellWidth: 40, fontStyle: "bold", fillColor: [248, 250, 252] },
          1: { cellWidth: 50 },
          2: { cellWidth: 40, fontStyle: "bold", fillColor: [248, 250, 252] },
          3: { cellWidth: 50 }
        },
        margin: { left: margin, right: margin }
      });
      yPos = (doc.lastAutoTable?.finalY || yPos + 25) + 6;
    } else {
      yPos += 30;
    }

    // Demarcation Legend Table
    doc.setFontSize(9.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(COLORS.primary);
    doc.text("Demarcated Resident Panel Allocation Legend", margin, yPos);
    yPos += 4;

    const legendHead = [["Flat No", "Resident Name", "Monthly Units", "Assigned Panels", "Solar kWp", "Array Share (%)"]];
    const totalP = summary.totalBuildingPanels || 1;
    const legendRows = flatLedger.map((f) => [
      f.flatNo || "-",
      f.customerName || "-",
      `${f.monthlyUnits || 0} kWh`,
      `${f.panels || 0}`,
      `${(f.allocatedKw || 0).toFixed(2)} kWp`,
      `${Math.round(((f.panels || 0) / totalP) * 100)}%`
    ]);

    if (doc.autoTable) {
      doc.autoTable({
        startY: yPos,
        head: legendHead,
        body: legendRows,
        theme: "striped",
        headStyles: { fillColor: COLORS.primary, fontSize: 7.5, cellPadding: 2 },
        bodyStyles: { fontSize: 7.2, cellPadding: 1.8, halign: "center" },
        columnStyles: {
          1: { halign: "left" }
        },
        margin: { left: margin, right: margin }
      });
    }
  }

  // ================= Building Master Financial Ledger =================
  doc.addPage();
  addBuildingHeader("Building Master Financial Ledger");
  yPos = 25;

  const ledgerTableWidth = 175;
  const ledgerMarginLeft = Math.max(10, (pageWidth - ledgerTableWidth) / 2); // 17.5 mm centered on A4

  const ledgerSectionNum = showCadDiagram ? "3" : "2";
  doc.setTextColor(COLORS.black);
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text(`${ledgerSectionNum}. Resident-Wise Financial Allocation & Solar Ledger`, ledgerMarginLeft, yPos);
  yPos += 5;

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(COLORS.text);
  doc.text("Comprehensive allocation of solar capacity, PM Surya Ghar subsidy, gross investment share, monthly generation, and net bills.", ledgerMarginLeft, yPos);
  yPos += 5;

  const ledgerHeaders = [[
    "#",
    "Flat No",
    "Resident Name",
    "Load\n(kW)",
    "Units\n/mo",
    "Panels",
    "kWp",
    "Inverter",
    "Gross\nShare (Rs)",
    "PM Surya\nSubsidy (Rs)",
    "Net Cost\n(Rs)",
    "Gen/mo\n(kWh)",
    "Savings\n/mo (Rs)",
    "Post Bill\n(Rs)",
    "Payback\n(Yrs)",
    "Loan\nOpt"
  ]];

  const ledgerBody = flatLedger.map((f, i) => [
    String(i + 1),
    f.flatNo || "-",
    f.customerName || "-",
    String(f.sanctionedLoad || 0),
    String(f.monthlyUnits || 0),
    String(f.panels || 0),
    Number(f.allocatedKw || 0).toFixed(2),
    f.inverterModel || `${f.allocatedKw || 0} kW Inv`,
    Number(f.grossCost || 0).toLocaleString("en-IN"),
    Number(f.subsidy || 0).toLocaleString("en-IN"),
    Number(f.netCost || 0).toLocaleString("en-IN"),
    String(f.monthlyGeneration || 0),
    Number(f.monthlySavings || 0).toLocaleString("en-IN"),
    Number(f.postSolarBill || 0).toLocaleString("en-IN"),
    `${f.paybackYears || 0}`,
    f.loanMode ? "Yes" : "No"
  ]);

  const ledgerFoot = [[
    "TOTALS",
    `${summary.totalFlats || flatLedger.length} Flats`,
    "—",
    `${summary.totalSanctionedLoad || 0}`,
    `${(summary.totalMonthlyUnits || 0).toLocaleString("en-IN")}`,
    `${summary.totalBuildingPanels || 0}`,
    `${(summary.totalBuildingCapacityKw || 0).toFixed(2)}`,
    `${summary.totalInverters || flatLedger.length} Inverters`,
    Number(summary.totalBuildingGrossCost || 0).toLocaleString("en-IN"),
    Number(summary.totalSubsidy || 0).toLocaleString("en-IN"),
    Number(summary.totalNetCost || 0).toLocaleString("en-IN"),
    `${(summary.monthlyGenerationTotal || 0).toLocaleString("en-IN")}`,
    Number(summary.totalMonthlySavings || 0).toLocaleString("en-IN"),
    "—",
    `${summary.buildingPaybackYears || 0}`,
    "—"
  ]];

  if (doc.autoTable) {
    doc.autoTable({
      startY: yPos,
      head: ledgerHeaders,
      body: ledgerBody,
      foot: ledgerFoot,
      theme: "grid",
      tableWidth: ledgerTableWidth,
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize: 5.8,
        cellPadding: 0.8,
        halign: "center",
        valign: "middle"
      },
      bodyStyles: {
        fontSize: 5.6,
        cellPadding: 0.7,
        halign: "center",
        textColor: [15, 23, 42]
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: "bold",
        fontSize: 5.8,
        cellPadding: 0.8,
        halign: "center"
      },
      columnStyles: {
        0: { cellWidth: 5.5 },
        1: { cellWidth: 9.5 },
        2: { cellWidth: 20, halign: "left" },
        3: { cellWidth: 8 },
        4: { cellWidth: 9 },
        5: { cellWidth: 7.5 },
        6: { cellWidth: 8.5 },
        7: { cellWidth: 15, halign: "left", fontSize: 5.2 },
        8: { cellWidth: 14.5, halign: "right" },
        9: { cellWidth: 14.5, halign: "right", textColor: [21, 128, 61], fontStyle: "bold" },
        10: { cellWidth: 14.5, halign: "right", textColor: [2, 132, 199], fontStyle: "bold" },
        11: { cellWidth: 9 },
        12: { cellWidth: 13.5, halign: "right", textColor: [21, 128, 61] },
        13: { cellWidth: 10.5, halign: "right" },
        14: { cellWidth: 8.5 },
        15: { cellWidth: 7 }
      },
      margin: { left: ledgerMarginLeft, right: ledgerMarginLeft },
      didParseCell: function (data) {
        if (data.section === "body") {
          if (data.column.index === 9) {
            data.cell.styles.fillColor = [240, 253, 244];
          }
          if (data.column.index === 10) {
            data.cell.styles.fillColor = [240, 249, 255];
          }
        }
      }
    });
  }

  // ================= IF CHECKED: INDIVIDUAL RESIDENT PROPOSAL SHEETS =================
  if (includeIndividualSheets && flatLedger.length > 0) {
    for (const flat of flatLedger) {
      doc.addPage();
      addBuildingHeader(`Individual Proposal — Flat ${flat.flatNo}`);
      let iyPos = 25;

      doc.setTextColor(COLORS.black);
      doc.setFontSize(13);
      doc.setFont("helvetica", "bold");
      doc.text(`Official Solar Proposal — Flat ${flat.flatNo} (${flat.customerName})`, margin, iyPos);
      iyPos += 5;

      doc.setFontSize(8.5);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(COLORS.text);
      doc.text(`Dedicated turnkey solar PV system share for Flat ${flat.flatNo} at ${buildingData.buildingName}.`, margin, iyPos);
      iyPos += 6;

      const dpPct = flat.financing?.downPaymentPct ?? (Number(flat.loanDownPaymentPct) || 10);
      // Selected panel brand & wattage (no per-Wp rates)
      const selectedTierInfo = Array.isArray(summary.panelTierOptions)
        ? summary.panelTierOptions.find((t) => (t.isSelected !== undefined ? Boolean(t.isSelected) : Boolean(t.isDefault)))
        : null;
      const flatPanelBrandText = selectedTierInfo?.brands
        ? `${selectedTierInfo.label}: ${selectedTierInfo.brands}`
        : (buildingData.panelMake || "Tier-1 DCR Mono PERC");
      const flatPanelWp = Number(selectedTierInfo?.panelWp) || Number(summary.panelWp) || Number(buildingData.panelWp) || 550;

      // Exact individual base + GST breakdown (70% goods @ 5% + 30% services @ 18% = 8.9% effective)
      const flatGross = Math.round(Number(flat.grossCost) || 0);
      const flatTaxable = Math.round(flatGross / 1.089);
      const flatGstTotal = Math.max(0, flatGross - flatTaxable);
      const flatGoodsBase = Math.round(flatTaxable * 0.70);
      const flatServicesBase = Math.max(0, flatTaxable - flatGoodsBase);
      const flatGoodsGst = Math.round(flatGoodsBase * 0.05);
      const flatServicesGst = Math.max(0, flatGstTotal - flatGoodsGst);
      const flatSched = calculatePaymentSchedule(flatGross);

      const baselineBill = Number(flat.monthlyBill) || ((Number(flat.postSolarBill) || 0) + (Number(flat.monthlySavings) || 0));
      const fixedChg = flat.fixedCharge !== undefined ? Number(flat.fixedCharge) : (baselineBill > 0 ? Math.min(baselineBill, 130) : 0);
      const variableWithout = Math.max(0, baselineBill - fixedChg);
      const postBill = flat.postSolarBill !== undefined
        ? Math.max(fixedChg, Math.min(baselineBill, Number(flat.postSolarBill)))
        : Math.max(fixedChg, baselineBill - (Number(flat.monthlySavings) || 0));
      const variableWith = Math.max(0, postBill - fixedChg);
      const variableBenefit = Math.max(0, variableWithout - variableWith);
      const netBenefit = Math.max(0, baselineBill - postBill);

      // Flat Resident Parameter Strip
      const residentParams = [
        [
          { content: "Resident Name", styles: { fontStyle: "bold" } }, flat.customerName,
          { content: "Flat Number", styles: { fontStyle: "bold" } }, flat.flatNo
        ],
        [
          { content: "Sanctioned Load", styles: { fontStyle: "bold" } }, `${flat.sanctionedLoad} kW (${flat.phase || "1-phase"})`,
          { content: "Consumer Category", styles: { fontStyle: "bold" } }, flat.category || "LT-I Residential"
        ],
        [
          { content: "Baseline Monthly Units", styles: { fontStyle: "bold" } }, `${flat.monthlyUnits} kWh / month`,
          { content: "Baseline Monthly Bill", styles: { fontStyle: "bold" } }, formatCurrency(baselineBill)
        ],
        [
          { content: "Allocated Solar PV System", styles: { fontStyle: "bold", textColor: [2, 132, 199] } },
          { content: `${(flat.allocatedKw || 0).toFixed(2)} kWp (${flat.panels} Modules @ ${flatPanelWp} Wp)`, styles: { fontStyle: "bold", textColor: [2, 132, 199] } },
          { content: "Estimated Monthly Solar Gen", styles: { fontStyle: "bold" } }, `${flat.monthlyGeneration} kWh / month`
        ],
        [
          { content: "Solar Panels (Brand & Wp)", styles: { fontStyle: "bold" } },
          { content: `${flatPanelBrandText} — ${flatPanelWp} Wp (12-Yr Product / 30-Yr Performance Manufacturer's Warranty)`, colSpan: 3 }
        ],
        [
          { content: "Dedicated Solar Inverter", styles: { fontStyle: "bold", textColor: [2, 132, 199] } },
          { content: `${flat.inverterModel || "Dedicated Solar Inverter"} (${flat.inverterPhase || flat.phase || "1-phase"})`, styles: { fontStyle: "bold", textColor: [2, 132, 199] } },
          { content: "Inverter Warranty", styles: { fontStyle: "bold" } }, "8-Year Manufacturer's Comprehensive Replacement Warranty"
        ]
      ];

      if (doc.autoTable) {
        doc.autoTable({
          startY: iyPos,
          body: residentParams,
          theme: "grid",
          styles: { fontSize: 7.4, cellPadding: 1.8 },
          columnStyles: {
            0: { cellWidth: 45, fillColor: [248, 250, 252] },
            1: { cellWidth: 45 },
            2: { cellWidth: 45, fillColor: [248, 250, 252] },
            3: { cellWidth: 45 }
          },
          margin: { left: margin, right: margin }
        });
        iyPos = (doc.lastAutoTable?.finalY || iyPos + 24) + 4;
      } else {
        iyPos += 28;
      }

      // Electricity Bill Comparison Before vs After Solar
      doc.setFontSize(10.5);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(COLORS.primary);
      doc.text("Electricity Bill Comparison: Before vs After Solar", margin, iyPos);
      iyPos += 4;

      const billComparison = [
        ["Bill Parameter", "Without Solar (Baseline)", "With Rooftop Solar", "Monthly Benefit"],
        ["Units Billed", `${flat.monthlyUnits} units`, `${Math.max(0, flat.monthlyUnits - flat.monthlyGeneration)} units`, `Offset ${Math.min(flat.monthlyUnits, flat.monthlyGeneration)} units`],
        ["Fixed Charges", formatCurrency(fixedChg), formatCurrency(fixedChg), "Rs 0 (Mandatory Grid Charge)"],
        ["Energy & Variable Charges", formatCurrency(variableWithout), formatCurrency(variableWith), formatCurrency(variableBenefit)],
        ["Net Monthly Payable", formatCurrency(baselineBill), formatCurrency(postBill), formatCurrency(netBenefit)],
        ["Annual Electricity Cost", formatCurrency(baselineBill * 12), formatCurrency(postBill * 12), formatCurrency(netBenefit * 12)]
      ];

      if (doc.autoTable) {
        doc.autoTable({
          startY: iyPos,
          head: [billComparison[0]],
          body: billComparison.slice(1),
          theme: "striped",
          headStyles: { fillColor: COLORS.primary, fontSize: 8, cellPadding: 2 },
          bodyStyles: { fontSize: 7.5, cellPadding: 2, halign: "center" },
          columnStyles: {
            0: { halign: "left", fontStyle: "bold" },
            3: { textColor: [21, 128, 61], fontStyle: "bold" }
          },
          margin: { left: margin, right: margin }
        });
        iyPos = (doc.lastAutoTable?.finalY || iyPos + 35) + 6;
      } else {
        iyPos += 40;
      }

      // Financial Investment, GST & PM Surya Ghar Subsidy Breakdown
      doc.setFontSize(9.5);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(COLORS.primary);
      doc.text("Investment, GST & PM Surya Ghar Subsidy Breakdown", margin, iyPos);
      iyPos += 3.5;

      let subsidySlabExplanation = "Not eligible for subsidy (ground mount, off-grid, non-DCR, or commercial)";
      if (flat.subsidy > 0) {
        if (flat.allocatedKw <= 2.0) {
          subsidySlabExplanation = `PM Surya Ghar Pro-Rata Slab (Rs 30,000/kWp) = Rs ${flat.subsidy.toLocaleString("en-IN")}`;
        } else if (flat.allocatedKw <= 3.0) {
          subsidySlabExplanation = `PM Surya Ghar Pro-Rata Slab (Rs 60,000 + Rs 18,000/kWp above 2 kWp) = Rs ${flat.subsidy.toLocaleString("en-IN")}`;
        } else {
          subsidySlabExplanation = `PM Surya Ghar Maximum CFA Cap = Rs ${flat.subsidy.toLocaleString("en-IN")}`;
        }
      }

      const finBreakdown = [
        ["Base Value (Excl. GST)", formatCurrency(flatTaxable), `70% Goods (${formatCurrency(flatGoodsBase)}) + 30% Services (${formatCurrency(flatServicesBase)})`],
        ["GST (8.9% Effective Rate)", formatCurrency(flatGstTotal), `70% @ 5% (${formatCurrency(flatGoodsGst)}) + 30% @ 18% (${formatCurrency(flatServicesGst)})`],
        ["Turnkey Gross Cost Share (Inc. GST)", formatCurrency(flatGross), "Proportional share of building solar EPC delivery"],
        ["PM Surya Ghar Subsidy", formatCurrency(flat.subsidy), subsidySlabExplanation],
        ["Net Payable by Resident", formatCurrency(flat.netCost), "Gross cost minus direct central subsidy credit"],
        ["Estimated Payback Period", `${flat.paybackYears} Years`, "Based on annual bill offset savings"],
        ["Return on Investment (ROI)", `${Math.round(((netBenefit * 12) / (flat.netCost || 1)) * 100)}%`, "Annual savings divided by net customer investment"]
      ];

      if (doc.autoTable) {
        doc.autoTable({
          startY: iyPos,
          body: finBreakdown,
          theme: "grid",
          styles: { fontSize: 7, cellPadding: 1.5 },
          columnStyles: {
            0: { cellWidth: 52, fontStyle: "bold", fillColor: [248, 250, 252] },
            1: { cellWidth: 32, fontStyle: "bold" },
            2: { cellWidth: pageWidth - margin * 2 - 84, textColor: [71, 85, 105] }
          },
          margin: { left: margin, right: margin },
          didParseCell: function (data) {
            if (data.row.index === 3) {
              data.cell.styles.textColor = [21, 128, 61];
            }
            if (data.row.index === 4) {
              data.cell.styles.textColor = [2, 132, 199];
            }
          }
        });
        iyPos = (doc.lastAutoTable?.finalY || iyPos + 30) + 3;
      } else {
        iyPos += 32;
      }

      // Equivalent GST note
      doc.setFont("helvetica", "italic");
      doc.setFontSize(6.2);
      doc.setTextColor(100, 116, 139);
      doc.text("* GST Note: 70% supply of goods @ 5% GST + 30% supply of services @ 18% GST = 8.9% effective composite GST rate.", margin, iyPos);
      iyPos += 3.5;

      // Individual Payment Schedule & Bank Details
      {
        const iBoxGap = 4;
        const iLeftW = hideBankDetails ? (pageWidth - margin * 2) : (pageWidth - margin * 2) * 0.57;
        const iRightW = (pageWidth - margin * 2) - iLeftW - iBoxGap;
        const iBoxH = 20;
        doc.setFillColor(255, 251, 235);
        doc.setDrawColor(245, 158, 11);
        doc.setLineWidth(0.35);
        doc.roundedRect(margin, iyPos, iLeftW, iBoxH, 1.5, 1.5, "FD");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7);
        doc.setTextColor(146, 64, 14);
        doc.text(`PAYMENT SCHEDULE (FLAT ${flat.flatNo})`, margin + 3, iyPos + 4.5);
        let psy = iyPos + 8.8;
        doc.setFontSize(6.6);
        doc.setTextColor(15, 23, 42);
        flatSched.forEach((p) => {
          doc.setFont("helvetica", "normal");
          doc.text(`${p.phase}: ${p.pct}% ${p.description}`, margin + 3, psy);
          doc.setFont("helvetica", "bold");
          doc.text(formatCurrency(p.amount), margin + iLeftW - 3, psy, { align: "right" });
          psy += 4.2;
        });

        if (!hideBankDetails) {
          const iBankX = margin + iLeftW + iBoxGap;
          doc.setFillColor(239, 246, 255);
          doc.setDrawColor(37, 99, 235);
          doc.setLineWidth(0.35);
          doc.roundedRect(iBankX, iyPos, iRightW, iBoxH, 1.5, 1.5, "FD");
          doc.setFont("helvetica", "bold");
          doc.setFontSize(7);
          doc.setTextColor(30, 64, 175);
          doc.text("BANKING DETAILS FOR PAYMENT", iBankX + 3, iyPos + 4.5);
          doc.setFontSize(6.4);
          doc.setTextColor(15, 23, 42);
          doc.setFont("helvetica", "normal");
          doc.text(`A/c Name: ${partnerBank.accountHolder}`, iBankX + 3, iyPos + 8.6);
          doc.text(`Bank: ${partnerBank.bankName}`, iBankX + 3, iyPos + 12.2);
          doc.text(`A/c: ${partnerBank.accountNumber}`, iBankX + 3, iyPos + 15.8);
          doc.text(`IFSC: ${partnerBank.ifscCode}`, iBankX + 3, iyPos + 19.2);
        }
        iyPos += iBoxH + 4;
      }

      // If Flat opted for Loan
      if (flat.loanMode && flat.financing) {
        doc.setFontSize(10.5);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(COLORS.primary);
        doc.text("Solar Loan Financing Option (Nationalized Bank Tie-up)", margin, iyPos);
        iyPos += 4;

        const dpPct = flat.financing?.downPaymentPct ?? (Number(flat.loanDownPaymentPct) || 10);
        const loanSchedule = [
          [`Customer Down Payment (${dpPct}%)`, formatCurrency(flat.financing.downPayment || (flat.netCost * (dpPct / 100))), "Initial upfront customer investment"],
          [`Bank Loan Principal (${100 - dpPct}%)`, formatCurrency(flat.financing.principal || (flat.netCost * ((100 - dpPct) / 100))), "Financed by SBI / Canara Bank / Bank of Maharashtra"],
          ["Annual Interest Rate", `${flat.financing.interestRatePct || 7.0}% p.a.`, "Concessional PM Surya Ghar Priority Sector Green Lending"],
          ["Loan Tenure", "5 Years (60 Months)", "Flexible repayment tenure"],
          ["Estimated Monthly EMI", `${formatCurrency(flat.financing.monthlyEmi || Math.round(flat.monthlySavings * 0.85))} / mo`, "Less than or equal to monthly electricity bill savings!"],
          ["Net Monthly Cashflow Gain", `${formatCurrency(Math.max(0, netBenefit - (flat.financing.monthlyEmi || 0)))} / mo`, "Monthly solar bill savings exceed loan EMI immediately!"]
        ];

        if (doc.autoTable) {
          doc.autoTable({
            startY: iyPos,
            body: loanSchedule,
            theme: "grid",
            styles: { fontSize: 7.5, cellPadding: 2 },
            columnStyles: {
              0: { cellWidth: 50, fontStyle: "bold", fillColor: [248, 250, 252] },
              1: { cellWidth: 35, fontStyle: "bold", textColor: [2, 132, 199] },
              2: { cellWidth: pageWidth - margin * 2 - 85, textColor: [71, 85, 105] }
            },
            margin: { left: margin, right: margin }
          });
          iyPos = (doc.lastAutoTable?.finalY || iyPos + 35) + 6;
        } else {
          iyPos += 40;
        }
      }

      // Component Specs & Scope of Work
      doc.setFontSize(9.5);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(COLORS.primary);
      doc.text("System Manufacturer's Warranties & Turnkey Scope of Delivery", margin, iyPos);
      iyPos += 4;

      const warranties = [
        ["Solar Modules", "25-Year Manufacturer's Linear Performance Warranty (>= 84.8% output at 25 yrs)"],
        ["Dedicated Inverter", `${flat.inverterModel || "Dedicated Grid-Tied Inverter"} — 8-Year Manufacturer's Comprehensive Replacement Warranty`],
        ["Mounting Structure", "25-Year Manufacturer's Galvanization & Structural Integrity Warranty (HDG)"],
        ["Safety & Earthing Rods", "Dedicated 16 mm and 14 mm chemical copper bonded earthing electrode rods"],
        ["Turnkey Scope", "Includes Design, Procurement, Structural mounting, Electrical safety, Net Metering & Commissioning"]
      ];

      if (doc.autoTable) {
        doc.autoTable({
          startY: iyPos,
          body: warranties,
          theme: "plain",
          styles: { fontSize: 7.2, cellPadding: 1.6 },
          columnStyles: {
            0: { cellWidth: 45, fontStyle: "bold", textColor: [15, 23, 42] },
            1: { cellWidth: pageWidth - margin * 2 - 45, textColor: [71, 85, 105] }
          },
          margin: { left: margin, right: margin }
        });
        iyPos = (doc.lastAutoTable?.finalY || iyPos + 24) + 5;
      } else {
        iyPos += 28;
      }

      // Individual Client Acceptance & Approval Block
      const iSigBoxH = 22;
      const maxSigBottom = pageHeight - 16;
      if (iyPos + iSigBoxH + 22 > maxSigBottom) {
        iyPos = Math.max(25, maxSigBottom - iSigBoxH - 22);
      }
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.35);
      doc.roundedRect(margin, iyPos, pageWidth - margin * 2, iSigBoxH, 1.5, 1.5, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text("CLIENT ACCEPTANCE & APPROVAL", margin + 4, iyPos + 5);

      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.3);
      doc.line(margin + 4, iyPos + 15.5, pageWidth - margin - 50, iyPos + 15.5);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(51, 65, 85);
      doc.text(`Resident / Client Signature (${flat.customerName || "Resident"}, Flat ${flat.flatNo})`, margin + 4, iyPos + 19.5);
      doc.text("Date:  ____ / ____ / ________", pageWidth - margin - 46, iyPos + 15.5);

      // Compact Authorized Stamps outside highlighted box, right-aligned
      const iStampSize = 13;
      const iStampW = 32;
      const iStampGap = 5;
      const iStampY = iyPos + iSigBoxH + 2.5;
      const iDcX = pageWidth - margin - iStampW;
      const iAcX = iDcX - iStampGap - iStampW;
      if (acStampResult && acStampResult.data) {
        try {
          const w = acStampResult.height ? Math.min(iStampW, (acStampResult.width / acStampResult.height) * iStampSize) : iStampSize;
          doc.addImage(acStampResult.data, acStampResult.format || "JPEG", iAcX + (iStampW - w) / 2, iStampY, w, iStampSize, "ac_stamp_img", "FAST");
        } catch (_) {}
      } else {
        doc.setDrawColor(148, 163, 184);
        if (typeof doc.setLineDashPattern === "function") doc.setLineDashPattern([1, 1], 0);
        doc.roundedRect(iAcX, iStampY, iStampW, iStampSize, 1.5, 1.5, "S");
        if (typeof doc.setLineDashPattern === "function") doc.setLineDashPattern([], 0);
        doc.setFontSize(5);
        doc.setTextColor(100, 116, 139);
        doc.text(partner.stampPendingLabel, iAcX + iStampW / 2, iStampY + 7.2, { align: "center" });
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(5.8);
      doc.setTextColor(51, 65, 85);
      doc.text(partner.stampLabel, iAcX + iStampW / 2, iStampY + iStampSize + 3, { align: "center" });

      if (dcStampResult && dcStampResult.data) {
        try {
          const w = dcStampResult.height ? Math.min(iStampW, (dcStampResult.width / dcStampResult.height) * iStampSize) : iStampSize;
          doc.addImage(dcStampResult.data, dcStampResult.format || "JPEG", iDcX + (iStampW - w) / 2, iStampY, w, iStampSize, "dc_stamp_img", "FAST");
        } catch (_) {}
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(5.8);
      doc.setTextColor(51, 65, 85);
      doc.text("For Datlion Cnergy Pvt. Ltd.", iDcX + iStampW / 2, iStampY + iStampSize + 3, { align: "center" });

      doc.setFont("helvetica", "italic");
      doc.setFontSize(6.2);
      doc.setTextColor(100, 116, 139);
      doc.text("* This is a system-generated proposal.", margin, iStampY + iStampSize + 4.5);
    }
  }


  // ================= SECTION: Terms & Conditions, Warranty and Details =================
  const termsSectionNum = showCadDiagram ? "4" : "3";
  doc.addPage();
  addBuildingHeader("Warranty and Details");
  let tyPos = 26;

  doc.setTextColor(COLORS.black);
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text(`${termsSectionNum}. Terms & Conditions, Warranty and Details`, margin, tyPos);
  tyPos += 5.5;

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(COLORS.text);
  doc.text("Comprehensive component manufacturer's warranties, manufacturer's guarantees, and contractual terms governing this society solar EPC proposal.", margin, tyPos);
  tyPos += 5.5;

  const warrantyPanelSpec = `${buildingData.panelMake || "Tier-1 Mono PERC DCR"} (${buildingData.panelWp || 550} Wp High-efficiency modules)`;
  const warrantyInverterSpec = summary.inverterModelSummary 
    ? `${summary.inverterModelSummary} (Dedicated Inverter for Each Flat)`
    : "High-efficiency Multi-MPPT Grid-Tied Inverters with IP65 weatherproofing (Separate inverter per flat)";

  const warrantyData = getProposalWarrantyMaterialRows({
    inverterLabel: "INVERTER ARCHITECTURE",
    inverterSpec: warrantyInverterSpec,
    isBuilding: true,
    selectedPanelCategory: summary.selectedPanelCategory || "C",
    hideOtherPanelCategories,
  });

  if (doc.autoTable) {
    doc.autoTable({
      startY: tyPos,
      head: [["Sr. No.", "Product", "Make & Specification", "Manufacturer's Warranty"]],
      body: warrantyData,
      theme: "grid",
      headStyles: { fillColor: COLORS.primary, fontStyle: "bold", fontSize: 8.5, halign: "center", cellPadding: 2 },
      bodyStyles: { fontSize: 7.5, cellPadding: 1.8 },
      columnStyles: {
        0: { cellWidth: 14, halign: "center", fontStyle: "bold" },
        1: { cellWidth: 42, fontStyle: "bold" },
        2: { cellWidth: 74 },
        3: { cellWidth: 50, fontStyle: "bold", textColor: COLORS.primary, halign: "center" },
      },
      margin: { left: margin, right: margin },
    });
    tyPos = (doc.lastAutoTable?.finalY || tyPos + 45) + 4;
  } else {
    tyPos += 50;
  }

  doc.setFontSize(7.5);
  doc.setFont("helvetica", "italic");
  doc.setTextColor(COLORS.textLight);
  const otherWarrantyNote = "* Note: Other component warranties not mentioned above are manufacturer's warranties and will be added later / as per project BOM.";
  const splitOtherWarranty = doc.splitTextToSize(otherWarrantyNote, pageWidth - margin * 2);
  doc.text(splitOtherWarranty, margin, tyPos);
  tyPos += splitOtherWarranty.length * 3.2 + 4;

  const SAFE_BOTTOM = pageHeight - 25;
  const ensureBuildingVerticalSpace = (requiredHeight, headerTitle = "Terms and Conditions (Contd.)") => {
    if (tyPos + requiredHeight > SAFE_BOTTOM) {
      doc.addPage();
      tyPos = 26;
      addBuildingHeader(headerTitle);
      return true;
    }
    return false;
  };

  // Terms and Conditions Subtitle
  ensureBuildingVerticalSpace(20, "Warranty and Details (Contd.)");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(COLORS.black);
  doc.text("Terms and Conditions for Manufacturer's Warranty, System Design, Installation & Commercials", margin, tyPos);
  tyPos += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(COLORS.textLight);
  const termsIntro = partner.summaryLine;
  const splitTermsIntro = doc.splitTextToSize(termsIntro, pageWidth - margin * 2);
  doc.text(splitTermsIntro, margin, tyPos);
  tyPos += splitTermsIntro.length * 3.2 + 3;

  const renderBuildingTermsGroup = (categories) => {
    const badgeH = 6.2;
    const badgeMarginBottom = 3.5;

    categories.forEach(cat => {
      const firstTerm = cat.terms && cat.terms[0];
      let firstTermH = 0;
      if (firstTerm) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        const firstSplit = doc.splitTextToSize(firstTerm.desc, pageWidth - margin * 2);
        firstTermH = 3.2 + (firstSplit.length * 2.8) + 2.5;
      }
      const totalHeaderBlockH = badgeH + badgeMarginBottom + firstTermH;
      ensureBuildingVerticalSpace(totalHeaderBlockH, "Terms and Conditions (Contd.)");

      // Draw Category Pill Badge Container
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.roundedRect(margin, tyPos, pageWidth - margin * 2, badgeH, 1.2, 1.2, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(COLORS.primary);
      doc.text(cat.categoryTitle, margin + 3.5, tyPos + 4.2);
      tyPos += badgeH + badgeMarginBottom;

      // Render child terms
      cat.terms.forEach(term => {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        const splitDesc = doc.splitTextToSize(term.desc, pageWidth - margin * 2);
        const termTitleH = 3.2;
        const termDescH = splitDesc.length * 2.8;
        const termSpacing = 2.4;
        const termTotalH = termTitleH + termDescH + termSpacing;

        ensureBuildingVerticalSpace(termTotalH, "Terms and Conditions (Contd.)");

        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.4);
        doc.setTextColor(COLORS.text);
        doc.text(term.title, margin, tyPos);
        tyPos += termTitleH;

        doc.setFont("helvetica", "normal");
        doc.setFontSize(6.8);
        doc.setTextColor(COLORS.textLight);
        doc.text(splitDesc, margin, tyPos);
        tyPos += termDescH + termSpacing;
      });

      tyPos += 1.8;
    });
  };

  renderBuildingTermsGroup(getProposalTermsCategories(summary?.costBreakup, { hideBankDetails, partnerCompany: partner }));

  // Client Acceptance & Signature Block (single-line client signature + date, right-aligned stamps, system-generated note)
  ensureBuildingVerticalSpace(56, "Proposal Acceptance & Sign-Off");
  const bldgSigBoxH = 26;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, tyPos, pageWidth - margin * 2, bldgSigBoxH, 1.5, 1.5, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text("CLIENT ACCEPTANCE & APPROVAL", margin + 4, tyPos + 5.5);

  // Generous single-line Client Signature + Date
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.3);
  doc.line(margin + 4, tyPos + 19, pageWidth - margin - 52, tyPos + 19);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Client / Society Signature (${buildingData.buildingName || customerName || "Authorized Signatory"})`, margin + 4, tyPos + 23.2);
  doc.text("Date:  ____ / ____ / ________", pageWidth - margin - 48, tyPos + 19);

  // Authorized Stamps outside the highlighted box, right-aligned
  const bStampSize = 16;
  const bStampW = 34;
  const bStampGap = 5;
  const bStampY = tyPos + bldgSigBoxH + 3.5;
  const bDcX = pageWidth - margin - bStampW;
  const bAcX = bDcX - bStampGap - bStampW;
  if (acStampResult && acStampResult.data) {
    try {
      const w = acStampResult.height ? Math.min(bStampW, (acStampResult.width / acStampResult.height) * bStampSize) : bStampSize;
      doc.addImage(acStampResult.data, acStampResult.format || 'JPEG', bAcX + (bStampW - w) / 2, bStampY, w, bStampSize, "ac_stamp_img", "FAST");
    } catch (_) {}
  } else {
    doc.setDrawColor(148, 163, 184);
    if (typeof doc.setLineDashPattern === "function") doc.setLineDashPattern([1, 1], 0);
    doc.roundedRect(bAcX, bStampY, bStampW, bStampSize, 1.5, 1.5, "S");
    if (typeof doc.setLineDashPattern === "function") doc.setLineDashPattern([], 0);
    doc.setFontSize(5.5);
    doc.setTextColor(100, 116, 139);
    doc.text(partner.stampPendingLabel, bAcX + bStampW / 2, bStampY + 8.5, { align: "center" });
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.2);
  doc.setTextColor(51, 65, 85);
  doc.text(partner.stampLabel, bAcX + bStampW / 2, bStampY + bStampSize + 3.5, { align: "center" });

  if (dcStampResult && dcStampResult.data) {
    try {
      const w = dcStampResult.height ? Math.min(bStampW, (dcStampResult.width / dcStampResult.height) * bStampSize) : bStampSize;
      doc.addImage(dcStampResult.data, dcStampResult.format || 'JPEG', bDcX + (bStampW - w) / 2, bStampY, w, bStampSize, "dc_stamp_img", "FAST");
    } catch (_) {}
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.2);
  doc.setTextColor(51, 65, 85);
  doc.text("For Datlion Cnergy Pvt. Ltd.", bDcX + bStampW / 2, bStampY + bStampSize + 3.5, { align: "center" });

  doc.setFont("helvetica", "italic");
  doc.setFontSize(6.6);
  doc.setTextColor(100, 116, 139);
  doc.text("* This is a system-generated proposal.", margin, bStampY + bStampSize + 8);

  tyPos = bStampY + bStampSize + 11;


  // ================= APPLY FOOTERS TO ALL PAGES =================
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    const footerY = pageHeight - 10;
    doc.setTextColor(COLORS.text);
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    // Left: DC Energy logo (optional) + URL
    let footTextX = margin;
    if (!hideDcLogo && logoResult && logoResult.data) {
      try {
        const fLogoH = 5.5;
        const fLogoW = (logoResult.width && logoResult.height) ? (logoResult.width / logoResult.height) * fLogoH : 12;
        const fmt = logoResult.format || ((logoResult.data && logoResult.data.includes('image/png')) ? 'PNG' : 'JPEG');
        doc.addImage(logoResult.data, fmt, margin, footerY - 4.4, fLogoW, fLogoH, "dc_energy_logo", "FAST");
        footTextX = margin + fLogoW + 2.5;
      } catch (_) {}
    }
    doc.text("www.cnergy.co.in", footTextX, footerY);
    doc.text(`Page ${i} of ${totalPages}  |  Ref: ${proposalSerialNo}`, pageWidth / 2, footerY, { align: "center" });
    doc.setFontSize(7.5);
    doc.text(partner.mainHeading, pageWidth - margin, footerY - 4, { align: "right" });
    doc.text(partner.footerSubLine, pageWidth - margin, footerY, { align: "right" });
  }

  const cleanSerial = String(proposalSerialNo || "")
    .trim()
    .replaceAll("/", "-")
    .replace(/[^a-zA-Z0-9_-]/g, "");

  const filename = `${cleanSerial || "BUILDING-SOLAR-PROPOSAL"}.pdf`;
  doc.save(filename);
  return doc;
}


export async function generateProposalPDF(estimates, selectedOption, hideFlags = {}) {
  console.log("Starting PDF generation...", estimates);

  // Wait for jsPDF to be available (it loads from CDN)
  let jsPDF = null;
  let attempts = 0;
  while (!jsPDF && attempts < 50) {
    jsPDF = window.jspdf ? window.jspdf.jsPDF : window.jsPDF;
    if (!jsPDF) {
      await new Promise(r => setTimeout(r, 100));
      attempts++;
    }
  }

  if (!jsPDF) {
    console.error("jsPDF not loaded after waiting");
    alert("PDF generator library not loaded. Please refresh the page and try again.");
    return;
  }

  try {
    const partner = resolvePartnerCompany(hideFlags.partnerCompany);
    const partnerBank = partner.bankDetails || PAYMENT_BANK_DETAILS;
    // Load logo, stamps, and system differences image in parallel
    const [logoResultInitial, sysDiffResult, dcStampInitial, acStampInitial] = await Promise.all([
      hideFlags.hideDcLogo ? Promise.resolve(null) : loadImage("https://bfkxdpripwjxenfvwpfu.supabase.co/storage/v1/object/public/Logo/DC_Energy.png", 240, "JPEG", 0.78),
      loadImage("https://solarcalculator.cnergy.co.in/src/system_differences.png", 1100, "JPEG", 0.72),
      loadImage("src/assets/DC_Stamp.png", 240, "JPEG", 0.75),
      partner.stampUrl ? loadImage(partner.stampUrl, 240, "JPEG", 0.75) : Promise.resolve(null),
    ]);
    const logoResult = hideFlags.hideDcLogo ? null : (logoResultInitial || await loadImage("logo.png", 240, "JPEG", 0.78));
    const dcStampResult = dcStampInitial || await loadImage("https://supabase.cnergy.co.in/storage/v1/object/public/Logo/DC_Stamp.png", 240, "JPEG", 0.75);
    const acStampResult = partner.isDefault
      ? (acStampInitial || await loadImage("src/assets/AC_Stamp.png", 240, "JPEG", 0.75))
      : acStampInitial;

  const doc = new jsPDF({ compress: true });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;

  const COLORS = {
    primary: "#63923E",
    secondary: "#92B56B",
    text: "#4C4C4C",
    textLight: "#777777",
    black: "#000000",
    white: "#FFFFFF",
    bgLight: "#eef3ec",
  };

  const { input, sanctionedStatus } = estimates;

  // Use the explicitly selected option (passed from UI), falling back to recommended
  const option = selectedOption || estimates.recommended;

  const { hidePayback, hideAreaFit, hideSubsidy, hideCost, hideFinancing, hideBankDetails, hideDcLogo, hideOtherPanelCategories, showFinancialBreakup, solarInstalled } = hideFlags;
  const proposalSerialNo = hideFlags.proposalSerialNo || 
                           option.proposalSerialNo || 
                           (typeof document !== "undefined" && document.getElementById("proposalSerialNo")?.value) || 
                           "DC/2026-27/PROP-1140";
  const customerAddress = hideFlags.customerAddress || input.customerAddress || "Pune, Maharashtra";
  const proposalDate = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

  // Multi-Customer Building Proposal Branch
  if (hideFlags.isBuildingProposal || estimates.isBuildingProposal) {
    return await generateBuildingProposalPDF({
      doc,
      pageWidth,
      pageHeight,
      margin,
      COLORS,
      estimates,
      selectedOption: option,
      hideFlags,
      logoResult,
      dcStampResult,
      acStampResult,
      sysDiffResult,
      proposalSerialNo,
      proposalDate,
      customerAddress,
    });
  }

  // --- Helpers ---
  const formatCurrency = (val) =>
    "Rs " + Number(val).toLocaleString("en-IN", { maximumFractionDigits: 0 });

  const formatSysType = (t) => {
    if (t === "ongrid") return "On-Grid";
    if (t === "ongrid_basic_backup") return "Semi-Hybrid (1100VA)";
    if (t === "ongrid_standard_backup") return "Semi-Hybrid (2100VA)";
    if (t === "offgrid") return "Off-Grid";
    if (t === "hybrid") return "Hybrid";
    return t;
  };

  const addHeader = (title) => {
    // Elegant, corporate header banner
    // Full width top accent stripe in primary solar green
    doc.setFillColor(COLORS.primary);
    doc.rect(0, 0, pageWidth, 2.5, "F");

    // Clean white header background
    doc.setFillColor(COLORS.white);
    doc.rect(0, 2.5, pageWidth, 18, "F");

    // Sleek divider line separating header from page content
    doc.setDrawColor(226, 232, 240); // #e2e8f0 border
    doc.setLineWidth(0.4);
    doc.line(margin, 20.5, pageWidth - margin, 20.5);

    const textStartX = margin;

    // Top Left Branding text (DC Energy logo moved to footer next to website)
    doc.setTextColor(30, 41, 59); // Slate-800 (#1e293b)
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(partner.mainHeading, textStartX, 11.5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(COLORS.primary);
    doc.text(partner.subHeading, textStartX, 15.5);

    // Top Right: Section Title & Proposal Reference
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(COLORS.primary);
    doc.text(title, pageWidth - margin, 11.5, { align: "right" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(COLORS.textLight);
    doc.text(`Ref: ${proposalSerialNo}`, pageWidth - margin, 15.5, { align: "right" });
  };

  // Global layout safe bottom limit (272 mm on A4, leaving a generous 17mm cushion above fixed footer at 285-289mm)
  const SAFE_BOTTOM = pageHeight - 25;

  const ensureVerticalSpace = (requiredHeight, headerTitle = "Solar Proposal (Contd.)") => {
    if (yPos + requiredHeight > SAFE_BOTTOM) {
      doc.addPage();
      yPos = 30;
      addHeader(headerTitle);
      return true;
    }
    return false;
  };

  // ================= PAGE 1: System Design Considerations =================
  addHeader("Solar System Proposal");
  let yPos = 25;

  // Metadata ribbon: Proposal Reference & Date
  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(COLORS.primary);
  doc.text(`PROPOSAL REF: ${proposalSerialNo}`, margin, yPos);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(COLORS.textLight);
  doc.text(`DATE: ${proposalDate}`, pageWidth - margin, yPos, { align: "right" });
  yPos += 4;

  const isMultiMeter = input.meters && Array.isArray(input.meters) && input.meters.length > 1;

  // --- Side-by-Side Corporate Cards: FROM (Cnergy Group) and TO (Customer) ---
  const cardWidth = (pageWidth - margin * 2 - 6) / 2;
  const cardHeight = 48;
  const leftCardX = margin;
  const rightCardX = margin + cardWidth + 6;

  // Left Card: FROM (Cnergy Group)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(leftCardX, yPos, cardWidth, cardHeight, 1.5, 1.5, "FD");

  let fromY = yPos + 4.5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);
  doc.setTextColor(COLORS.primary);
  doc.text(partner.proposalFromLabel, leftCardX + 4, fromY);
  fromY += 4.2;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.2);
  doc.setTextColor(COLORS.black);
  doc.text(partner.mainHeading, leftCardX + 4, fromY);
  fromY += 3.4;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.3);
  doc.setTextColor(30, 64, 175);
  const sRole1 = doc.splitTextToSize(partner.roleLine, cardWidth - 8);
  doc.text(sRole1, leftCardX + 4, fromY);
  fromY += sRole1.length * 2.6 + 0.6;
  const sRole2 = doc.splitTextToSize("Datlion Cnergy Pvt. Ltd.: Subsidies, MNRE, DISCOM docs & legal agreements.", cardWidth - 8);
  doc.text(sRole2, leftCardX + 4, fromY);
  fromY += sRole2.length * 2.6 + 1.3;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.setTextColor(COLORS.text);
  const companyAddr = partner.address || "—";
  const splitCompAddr = doc.splitTextToSize(companyAddr, cardWidth - 8);
  doc.text(splitCompAddr, leftCardX + 4, fromY);
  fromY += splitCompAddr.length * 2.6 + 1.0;

  doc.setFont("helvetica", "bold");
  doc.setTextColor(COLORS.black);
  doc.text(`GSTIN: ${partner.gstin || "—"}`, leftCardX + 4, fromY);
  fromY += 2.9;

  doc.setFont("helvetica", "normal");
  doc.setTextColor(COLORS.textLight);
  doc.text(partner.combinedEmail, leftCardX + 4, fromY);
  fromY += 2.7;
  doc.text(`Phone: ${partner.phone || "—"} | www.cnergy.co.in`, leftCardX + 4, fromY);

  // Right Card: TO (Customer)
  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(187, 247, 208);
  doc.setLineWidth(0.3);
  doc.roundedRect(rightCardX, yPos, cardWidth, cardHeight, 1.5, 1.5, "FD");

  let toY = yPos + 4.5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(COLORS.primary);
  doc.text("PREPARED FOR (VALUED CLIENT):", rightCardX + 4, toY);
  toY += 4;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(COLORS.black);
  const custName = input.customerName || (isMultiMeter ? "Apartment Society" : "Valued Customer");
  doc.text(custName, rightCardX + 4, toY);
  toY += 3.8;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(COLORS.text);
  const splitCustAddr = doc.splitTextToSize(`Site Address: ${customerAddress}`, cardWidth - 8);
  doc.text(splitCustAddr, rightCardX + 4, toY);
  toY += splitCustAddr.length * 3 + 1.5;

  doc.setTextColor(COLORS.textLight);
  const contactText = `Phone: ${input.mobileNumber || "—"}${input.emailAddress ? " | " + input.emailAddress : ""}`;
  doc.text(doc.splitTextToSize(contactText, cardWidth - 8), rightCardX + 4, toY);
  toY += 3.2;

  doc.setFont("helvetica", "normal");
  doc.setTextColor(COLORS.text);
  doc.text(`Sanctioned Load: ${input.sanctionedLoad} kW  |  Category: ${input.consumerCategory || "LT-I Residential"}`, rightCardX + 4, toY);
  toY += 3;
  doc.text(`Monthly Usage: ${input.monthlyUnits} units  |  Avg Bill: ${formatCurrency(input.monthlyBill || 0)}`, rightCardX + 4, toY);
  toY += 3;
  doc.text(`Usable Roof Area: ${input.roofArea} sq ft`, rightCardX + 4, toY);

  yPos += cardHeight + 7;

  // Section 1 Heading
  doc.setTextColor(COLORS.black);
  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text("1. System Design Considerations", margin, yPos);
  yPos += 8;

  if (input.coordinates || input.tiltAngle !== null || input.orientationDir) {
    const geoInfo = [];
    if (input.coordinates) geoInfo.push(`Coordinates: ${input.coordinates}`);
    if (input.tiltAngle !== null) geoInfo.push(`Tilt: ${input.tiltAngle} deg`);
    if (input.orientationDir) geoInfo.push(`Orientation: ${input.orientationDir}`);
    if (geoInfo.length > 0) {
      doc.setFontSize(8.5);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(COLORS.textLight);
      doc.text(geoInfo.join(" | "), margin, yPos);
      yPos += 5;
    }
  }

  // If multi-meter, add the meter-wise breakdown table
  if (isMultiMeter) {
    doc.setTextColor(COLORS.black);
    doc.setFontSize(13);
    doc.setFont("helvetica", "bold");
    doc.text("Multi-Meter Breakdown & Subsidy Allocation", margin, yPos);
    yPos += 6;

    const mmHeaders = [["Flat / Name", "Consumer No.", "Load", "Units/Mo", "Solar (kWp)", "Dedicated Inverter", "PM Surya Ghar Subsidy"]];
    const mmRows = input.meters.map((m) => {
      const match = option.meterBreakdown?.find(b => b.id === m.id || b.consumerNumber === m.consumerNumber);
      const sub = match?.subsidy ?? 0;
      const invModel = match?.inverterModel || `${m.allocatedKw || 0} kW Inverter`;
      return [
        m.label || m.consumerName || "Flat",
        m.consumerNumber || "N/A",
        `${m.sanctionedLoad || 0} kW`,
        `${m.monthlyUnits || 0}`,
        `${m.allocatedKw || 0} kWp`,
        invModel,
        formatCurrency(sub),
      ];
    });

    const totalAlloc = round(input.meters.reduce((s, m) => s + (Number(m.allocatedKw) || 0), 0), 1);
    const totalSub = round(option.subsidy || 0, 0);
    mmRows.push([
      "Total / Building",
      "-",
      `${input.sanctionedLoad || 0} kW`,
      `${input.monthlyUnits || 0}`,
      `${totalAlloc} kWp`,
      `${input.meters.length} Separate Inverters`,
      formatCurrency(totalSub),
    ]);

    doc.autoTable({
      startY: yPos,
      head: mmHeaders,
      body: mmRows,
      theme: "grid",
      headStyles: { fillColor: COLORS.primary, fontSize: 9 },
      bodyStyles: { fontSize: 8.5 },
      didParseCell: function (data) {
        if (data.row.index === mmRows.length - 1) {
          data.cell.styles.fontStyle = "bold";
          data.cell.styles.fillColor = COLORS.bgLight;
        }
      },
      margin: { left: margin, right: margin },
    });

    yPos = doc.lastAutoTable.finalY + 8;
  }

  // Selected system type label
  doc.setTextColor(COLORS.primary);
  doc.setFontSize(12);
  doc.setFont("helvetica", "bold");
  doc.text(`Selected System: ${formatSysType(option.systemType)} (${option.dcCapacityKw} kWp)`, margin, yPos);
  yPos += 10;

  // Sizing Requirements
  doc.setTextColor(COLORS.black);
  doc.setFontSize(12.5);
  doc.setFont("helvetica", "bold");
  doc.text("Capacity Requirements", margin, yPos);
  yPos += 5.5;

  const dailyGenKwh = option.dailyGeneration !== undefined
    ? option.dailyGeneration
    : Math.round(((option.monthlyGeneration || 0) / 30) * 10) / 10;
  const monthlyGenKwh = option.monthlyGeneration || 0;
  const dailyPerKw = option.dcCapacityKw > 0 ? (dailyGenKwh / option.dcCapacityKw).toFixed(2) : "0.00";
  const monthlyPerKw = option.dcCapacityKw > 0 ? (monthlyGenKwh / option.dcCapacityKw).toFixed(1) : "0.0";

  const reqData = [
    ["Required by Consumption", `${(option.sizing?.byConsumptionKw ?? option.dcCapacityKw ?? 0)} kW`],
    ["Supported by Roof Area", `${(option.sizing?.byAreaKw ?? option.dcCapacityKw ?? 0)} kW`],
    ["Sanctioned Load Limit", option.sizing?.byLoadKw ? `${option.sizing.byLoadKw} kW` : (input.sanctionedLoad ? `${input.sanctionedLoad} kW` : "N/A")],
    [solarInstalled ? "Installed Solar Capacity" : "Recommended Solar Capacity", `${option.dcCapacityKw} kWp`],
    ["Daily Solar Generation", `${dailyGenKwh.toLocaleString("en-IN")} kWh (${dailyPerKw} kWh/kW)`],
    ["Monthly Solar Generation", `${monthlyGenKwh.toLocaleString("en-IN")} kWh (${monthlyPerKw} kWh/kW)`],
    ["Sanction Status", sanctionedStatus?.label || "Within sanctioned load"]
  ];

  doc.autoTable({
    startY: yPos,
    body: reqData,
    theme: "grid",
    headStyles: { fillColor: COLORS.primary },
    bodyStyles: { fontSize: 8, cellPadding: 1.8 },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 80, fillColor: COLORS.bgLight },
    },
    margin: { left: margin, right: margin },
  });
  yPos = doc.lastAutoTable.finalY + 5;

  // Panel Layout Configuration
  const panelLayout = estimates.panelLayout;
  if (panelLayout) {
    ensureVerticalSpace(38, "System Design Considerations (Contd.)");
    doc.setTextColor(COLORS.black);
    doc.setFontSize(12.5);
    doc.setFont("helvetica", "bold");
    doc.text("Panel Configuration", margin, yPos);
    yPos += 5.5;

    const panelSpec = option.panelSpec || input.panelSpec || getPanelSpecificationText(option.panelType, input.panelSpecCustom, panelLayout.panelWp);

    const panelData = [
      ["Panel Specification", `${panelLayout.panelDimensions} (${panelLayout.panelWp} Wp each) · ${panelSpec}`],
      ["Number of Panels", `${panelLayout.numPanels ?? panelLayout.panelCount ?? 0} panels`],
      ["Total Area Required", `${panelLayout.totalAreaSqft} sq ft (${panelLayout.totalAreaSqm} sq m)`],
      ["Available Installation Area", `${panelLayout.availableAreaSqft} sq ft`],
    ];

    // Conditionally include "Fits in Available Area"
    if (!hideAreaFit) {
      const fitStatus = panelLayout.fitsInArea === null
        ? "Area not specified"
        : panelLayout.fitsInArea
          ? `Yes - fits in ${panelLayout.availableAreaSqft} sq ft`
          : `No - needs ${panelLayout.totalAreaSqft - panelLayout.availableAreaSqft} sq ft more`;
      panelData.push(["Fits in Available Area", fitStatus]);
    }

    doc.autoTable({
      startY: yPos,
      body: panelData,
      theme: "grid",
      headStyles: { fillColor: COLORS.primary },
      bodyStyles: { fontSize: 8, cellPadding: 1.8 },
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 80, fillColor: COLORS.bgLight },
      },
      margin: { left: margin, right: margin },
    });
    yPos = doc.lastAutoTable.finalY + 5;
  }

  // Battery and Inverter Specifications
  ensureVerticalSpace(32, "System Design Considerations (Contd.)");
  doc.setTextColor(COLORS.black);
  doc.setFontSize(12.5);
  doc.setFont("helvetica", "bold");
  doc.text("Battery and Inverter Specifications", margin, yPos);
  yPos += 5.5;

  let mainInverterPrefix = "On-grid";
  if (option.systemType === "hybrid") mainInverterPrefix = "Hybrid";
  if (option.systemType === "offgrid") mainInverterPrefix = "Off-grid";

  const invCapStr = option.inverterModel
    ? `${option.inverterRatingKw || option.inverterCapacityKw} kW (${option.inverterModel})`
    : `${option.inverterRatingKw || option.inverterCapacityKw} kW`;
  const inverterSpecs = [
    [`${mainInverterPrefix} Inverter Capacity`, invCapStr],
  ];
  
  if (option.systemType === "ongrid_basic_backup") {
    inverterSpecs.push(["Backup Off-grid Inverter", "1.1 kVA"]);
    inverterSpecs.push(["Backup Battery Capacity", `${option.batteryCapacityKwh} kWh`]);
  } else if (option.systemType === "ongrid_standard_backup") {
    inverterSpecs.push(["Backup Off-grid Inverter", "2.1 kVA"]);
    inverterSpecs.push(["Backup Battery Capacity", `${option.batteryCapacityKwh} kWh`]);
  } else if (option.batteryCapacityKwh > 0) {
    inverterSpecs.push(["Battery Capacity", `${option.batteryCapacityKwh} kWh`]);
  } else {
    inverterSpecs.push(["Battery Capacity", "No battery (Grid-tied system)"]);
  }

  doc.autoTable({
    startY: yPos,
    body: inverterSpecs,
    theme: "grid",
    headStyles: { fillColor: COLORS.primary },
    bodyStyles: { fontSize: 8, cellPadding: 1.8 },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 80, fillColor: COLORS.bgLight },
    },
    margin: { left: margin, right: margin },
  });
  yPos = doc.lastAutoTable.finalY + 4;

  // System Design Disclaimer Note (Minimized in words, safely above page footer)
  ensureVerticalSpace(18, "System Design Considerations (Contd.)");
  const sysNoteW = pageWidth - margin * 2;
  const sysNoteText = "• Design & Generation Note: Simulated yield based on NASA/Meteonorm irradiance data. Actual output varies with weather, grid uptime, and routine soft-water module washing.";
  const splitSysNote = doc.splitTextToSize(sysNoteText, sysNoteW - 8);
  const sysPillH = 3.5 + splitSysNote.length * 3.2;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, yPos, sysNoteW, sysPillH, 1.2, 1.2, "FD");
  doc.setFillColor(99, 146, 62);
  doc.roundedRect(margin, yPos, 2.2, sysPillH, 0.8, 0.8, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.2);
  doc.setTextColor(51, 65, 85);
  doc.text(splitSysNote, margin + 5, yPos + 3.4);
  yPos += sysPillH + 4;

  let sectionNumber = 2;

  // ================= SECTION 2: Rooftop Layout & Solar Array CAD Plan =================
  const showCadDiagram = hideFlags.showCadDiagram !== undefined ? hideFlags.showCadDiagram : !hideFlags.hideCadDiagram;
  if (showCadDiagram) {
    doc.addPage();
    yPos = 30;
    addHeader("Rooftop Layout & CAD Blueprint");

    doc.setTextColor(COLORS.black);
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text(`${sectionNumber}. Rooftop Layout & Solar Array CAD Plan`, margin, yPos);
    yPos += 8;
    sectionNumber++;

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(COLORS.text);
    doc.text("Dimensioned rooftop architectural layout, module placement, maintenance pathways, and shadow obstruction analysis.", margin, yPos);
    yPos += 7;

    // Get snapshot image from RooftopCAD or canvas
    let cadImage = null;
    let cad = null;
    try {
      if (typeof window !== "undefined") {
        cad = window.cad || (typeof window.getActiveRooftopCAD === "function" ? window.getActiveRooftopCAD() : null);
      }
      if (cad && typeof cad.getReportSnapshot === "function") {
        cadImage = cad.getReportSnapshot();
      }
      if (!cadImage) {
        cadImage = canvasToImageData("panelDiagramCanvas");
      }
    } catch (e) {
      console.warn("Could not capture CAD snapshot:", e);
    }

    if (cadImage) {
      const maxImgW = pageWidth - margin * 2;
      const maxImgH = 105;
      let imgProps = null;
      try {
        imgProps = doc.getImageProperties(cadImage);
      } catch (e) {
        imgProps = { width: 800, height: 460 };
      }
      const aspect = (imgProps && imgProps.width && imgProps.height)
        ? (imgProps.width / imgProps.height)
        : (800 / 460);

      let drawW = maxImgW;
      let drawH = drawW / aspect;
      if (drawH > maxImgH) {
        drawH = maxImgH;
        drawW = drawH * aspect;
      }
      const imgX = margin + (maxImgW - drawW) / 2;

      // Dark CAD canvas border/fill
      doc.setFillColor(15, 23, 42);
      doc.roundedRect(imgX - 0.5, yPos - 0.5, drawW + 1, drawH + 1, 1.5, 1.5, "F");
      try {
        doc.addImage(cadImage, cadImage.includes("image/jpeg") ? "JPEG" : "PNG", imgX, yPos, drawW, drawH, "cad_img", "FAST");
      } catch (err) {
        console.warn("Failed to add CAD image to PDF:", err);
      }
      yPos += drawH + 8;
    }

    // Architectural layout & array metrics table
    let cadStats = null;
    let placedPanelsCount = 0;
    let reqPanelsCount = option.sizing ? Math.ceil(option.dcCapacityKw / 0.55) : 0;
    let northAngle = 0;
    let bldgHeight = 18;
    let shadingEst = "0.0%";
    let roofL = 30;
    let roofB = 20;

    if (cad) {
      cadStats = cad.getAreaStats ? cad.getAreaStats() : null;
      placedPanelsCount = cad.panels ? cad.panels.length : 0;
      reqPanelsCount = cad.requiredPanels || reqPanelsCount;
      northAngle = cad.northAngleDeg ?? 0;
      bldgHeight = cad.buildingHeightFt ?? 18;
      roofL = cad.roofLengthFt || 30;
      roofB = cad.roofBreadthFt || 20;
      if (cad.sunSim && cad.sunSim.enabled && typeof cad.getShadingLossStats === "function") {
        const lossStats = cad.getShadingLossStats();
        if (lossStats) shadingEst = `${lossStats.lossPercent.toFixed(1)}%`;
      }
    }

    const cadTableData = [
      ["Roof Dimensions", `${roofL} ft × ${roofB} ft (${cadStats ? cadStats.grossSqft : roofL * roofB} sq ft)`],
      ["Net Usable Roof Space", `${cadStats ? cadStats.netUsableSqft : roofL * roofB} sq ft (${cadStats ? cadStats.netUsableSqm : ((roofL * roofB) * 0.0929).toFixed(1)} sq m)`],
      ["Solar Module Placement", `${placedPanelsCount} / ${reqPanelsCount} Modules Placed (${placedPanelsCount === reqPanelsCount ? "Complete Array" : `${Math.max(0, reqPanelsCount - placedPanelsCount)} Latent`})`],
      ["Orientation & True North", `${northAngle}° Azimuth (${northAngle === 0 ? "True North Aligned" : `${northAngle}° from North`}) | Height: ${bldgHeight} ft`],
      ["Simulated Shading Impact", `${shadingEst} Solar Shading Loss (Astronomical solar trajectory & obstacle model)`]
    ];

    doc.autoTable({
      startY: yPos,
      body: cadTableData,
      theme: "grid",
      headStyles: { fillColor: COLORS.primary },
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 75, fillColor: COLORS.bgLight },
        1: { fontStyle: "normal" }
      },
      margin: { left: margin, right: margin },
    });
    yPos = doc.lastAutoTable.finalY + 4;

    const cadNoteW = pageWidth - margin * 2;
    const cadNoteText = "• Structural & Layout Note: Rooftop CAD array layout is preliminary and subject to minor adjustments during physical installation. The client warrants that the roof slab possesses adequate structural load-bearing capacity; roof waterproofing and sealing integrity remain the client's sole responsibility.";
    const splitCadNote = doc.splitTextToSize(cadNoteText, cadNoteW - 8);
    const cadPillH = 4 + splitCadNote.length * 3.3;
    ensureVerticalSpace(cadPillH + 4, "Rooftop Layout & CAD Blueprint");
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, yPos, cadNoteW, cadPillH, 1.2, 1.2, "FD");
    doc.setFillColor(99, 146, 62);
    doc.roundedRect(margin, yPos, 2.2, cadPillH, 0.8, 0.8, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.3);
    doc.setTextColor(51, 65, 85);
    doc.text(splitCadNote, margin + 5, yPos + 3.8);
    yPos += cadPillH + 8;
  }

  // ================= FINANCIAL QUOTE & SCOPE OF WORK SECTION =================
  if (!hideCost) {
    doc.addPage();
    yPos = 30;
    addHeader("Financial Quote & Scope of Work");
  
    doc.setTextColor(COLORS.black);
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text(`${sectionNumber}. Financial Quote & Scope of Work`, margin, yPos);
    yPos += 8;
    sectionNumber++;
  
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(COLORS.primary);
    doc.text(`Selected Option: ${formatSysType(option.systemType)} (${option.dcCapacityKw} kWp)`, margin, yPos);
    yPos += 7;

    // Scope of Work Card (Turnkey EPC Delivery)
    const sowItems = getScopeOfWorkItems(option, estimates.input || {});
    const notesW = pageWidth - margin * 2;
    const colWidth = (notesW - 12) / 2;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.6);

    // Calculate height dynamically
    let sowHeight = 28;
    let col1 = [];
    let col2 = [];

    if (sowItems.length > 1) {
      const mid = Math.ceil(sowItems.length / 2);
      col1 = sowItems.slice(0, mid);
      col2 = sowItems.slice(mid);
      
      const col1H = col1.reduce((acc, it) => acc + doc.splitTextToSize(`• ${it}`, colWidth).length * 3.8 + 0.5, 0);
      const col2H = col2.reduce((acc, it) => acc + doc.splitTextToSize(`• ${it}`, colWidth).length * 3.8 + 0.5, 0);
      sowHeight = Math.max(26, 9 + Math.max(col1H, col2H) + 3);
    } else if (sowItems.length === 1) {
      const singleLines = doc.splitTextToSize(`• ${sowItems[0]}`, notesW - 8);
      sowHeight = Math.max(22, 9 + singleLines.length * 3.8 + 3);
    }

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, yPos, notesW, sowHeight, 1.5, 1.5, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(COLORS.black);
    doc.text("Scope of Work (Turnkey EPC Delivery):", margin + 4, yPos + 5.2);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.6);
    doc.setTextColor(COLORS.text);

    if (sowItems.length > 1) {
      let c1Y = yPos + 9.8;
      col1.forEach(item => {
        const lines = doc.splitTextToSize(`• ${item}`, colWidth);
        doc.text(lines, margin + 4, c1Y);
        c1Y += lines.length * 3.8 + 0.5;
      });

      let c2Y = yPos + 9.8;
      col2.forEach(item => {
        const lines = doc.splitTextToSize(`• ${item}`, colWidth);
        doc.text(lines, margin + colWidth + 8, c2Y);
        c2Y += lines.length * 3.8 + 0.5;
      });
    } else if (sowItems.length === 1) {
      const lines = doc.splitTextToSize(`• ${sowItems[0]}`, notesW - 8);
      doc.text(lines, margin + 4, yPos + 9.8);
    }

    yPos += sowHeight + 4;

    // --- 3 Prominently Highlighted Project Notes ---
    const pillH = 6.8;
    const pillGap = 2;

    // 1. MNRE Guidelines Note (Emerald Green Highlight Pill)
    doc.setFillColor(236, 253, 245); // #ecfdf5
    doc.setDrawColor(167, 243, 208); // #a7f3d0
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, yPos, notesW, pillH, 1.2, 1.2, "FD");
    doc.setFillColor(16, 185, 129);  // #10b981 left accent
    doc.roundedRect(margin, yPos, 2.2, pillH, 0.8, 0.8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.4);
    doc.setTextColor(6, 95, 70);     // #065f46 dark emerald
    const mnreLines = doc.splitTextToSize("Note: All of the above are in line with MNRE guidelines (100% DCR, elevated >= 8 ft clearance).", notesW - 10);
    doc.text(mnreLines, margin + 5, yPos + 4.5);
    yPos += pillH + pillGap;

    const cbPdf = option?.costBreakup || {};
    const hasCablingPdf = Boolean(cbPdf.includeCabling || input?.includeCabling);
    const acLenPdf = cbPdf.acCableLengthM ?? (Number(input?.acCableLengthM) || 0);
    const dcLenPdf = cbPdf.dcCableLengthM ?? (Number(input?.dcCableLengthM) || 0);

    // 2. Cabling/Wiring Charges Note (Amber Highlight Pill)
    doc.setFillColor(255, 251, 235); // #fffbeb
    doc.setDrawColor(253, 230, 138); // #fde68a
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, yPos, notesW, pillH, 1.2, 1.2, "FD");
    doc.setFillColor(245, 158, 11);  // #f59e0b left accent
    doc.roundedRect(margin, yPos, 2.2, pillH, 0.8, 0.8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(hasCablingPdf ? 7.4 : 8);
    doc.setTextColor(146, 64, 14);   // #92400e dark amber
    const pdfCablingNote = hasCablingPdf
      ? `Note: AC (${acLenPdf}m, 2C 4 sq mm) & DC (${dcLenPdf}m, 4 sq mm Red+Black) cabling included; extra length at actuals.`
      : "Note: Cabling/wiring charges will be at actual length of DC and AC cabling required.";
    doc.text(doc.splitTextToSize(pdfCablingNote, notesW - 10), margin + 5, yPos + 4.5);
    yPos += pillH + pillGap;

    // 3. Liaisoning & Discom Support Note (Blue Highlight Pill)
    doc.setFillColor(239, 246, 255); // #eff6ff
    doc.setDrawColor(191, 219, 254); // #bfdbfe
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, yPos, notesW, pillH, 1.2, 1.2, "FD");
    doc.setFillColor(59, 130, 246);  // #3b82f6 left accent
    doc.roundedRect(margin, yPos, 2.2, pillH, 0.8, 0.8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(30, 64, 175);   // #1e40af dark blue
    doc.text(doc.splitTextToSize("Note: MSEDCL Net Metering Liaisoning & Discom Documentation Support charges at actuals.", notesW - 10), margin + 5, yPos + 4.5);
    yPos += pillH + 5;

    const costData = [];
    const selectedTierObj = Array.isArray(option.panelTierOptions)
      ? option.panelTierOptions.find((t) => (t.isSelected !== undefined ? Boolean(t.isSelected) : Boolean(t.isDefault)))
      : null;
    const totalCostLabel = selectedTierObj
      ? `Total System Cost (Inc. GST) (as payable to ${partner.name}) [${selectedTierObj.label}]`
      : `Total System Cost (Inc. GST) (as payable to ${partner.name})`;
    costData.push([totalCostLabel, formatCurrency(option.totalPreSubsidy)]);
    if (hasCablingPdf) {
      costData.push([`  Includes AC (${acLenPdf}m 2C 4 sq mm) & DC (${dcLenPdf}m 4 sq mm Red+Black) Solar Cabling`, "Included"]);
    }

    // Conditionally include subsidy
    if (!hideSubsidy && (option.subsidy || 0) > 0) {
      const isMulti = input.meters && Array.isArray(input.meters) && input.meters.length > 1;
      const subLabel = isMulti
        ? `Expected Subsidy (PM Surya Ghar Direct bank transfer to Customers bank account across ${input.meters.length} flats)`
        : "Expected Subsidy (PM Surya Ghar Direct bank transfer to Customers bank account)";
      costData.push([subLabel, `- ${formatCurrency(option.subsidy)}`]);
    }
    const finalNet = (hideSubsidy || !(option.subsidy > 0))
      ? option.totalPreSubsidy
      : Math.max(0, (option.totalPreSubsidy || 0) - (option.subsidy || 0));
    costData.push(["Net Payable Cost to customer", formatCurrency(finalNet)]);

    const costStartY = yPos;
    const costTableW = 104;
    const schedGap = 4;
    const schedBoxX = margin + costTableW + schedGap;
    const schedBoxW = (pageWidth - margin * 2) - costTableW - schedGap;

    doc.autoTable({
      startY: costStartY,
      body: costData,
      theme: "plain",
      styles: { fontSize: 7.4, cellPadding: 1.5, textColor: [15, 23, 42] },
      columnStyles: {
        0: { fontStyle: "normal", cellWidth: 74 },
        1: { halign: "right", cellWidth: 30 },
      },
      didParseCell: function (data) {
        if (
          data.row.raw[0].includes("Total System Cost") ||
          data.row.raw[0].includes("Net Payable")
        ) {
          data.cell.styles.fontStyle = "bold";
        }
        if (data.row.raw[0].includes("Expected Subsidy")) {
          data.cell.styles.textColor = COLORS.primary;
          data.cell.styles.fontStyle = "bold";
        }
      },
      margin: { left: margin, right: margin },
    });

    const costEndY = doc.lastAutoTable.finalY;

    // Highlighted Payment Schedule box directly next to Total System Cost
    const singleSchedule = calculatePaymentSchedule(option.totalPreSubsidy);
    const schedMinH = 22;
    const schedH = Math.max(schedMinH, costEndY - costStartY);
    doc.setFillColor(255, 251, 235); // #fffbeb
    doc.setDrawColor(245, 158, 11); // #f59e0b
    doc.setLineWidth(0.35);
    doc.roundedRect(schedBoxX, costStartY, schedBoxW, schedH, 1.4, 1.4, "FD");
    doc.setFillColor(245, 158, 11);
    doc.roundedRect(schedBoxX, costStartY, 2.2, schedH, 0.8, 0.8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    doc.setTextColor(146, 64, 14);
    doc.text("PAYMENT SCHEDULE", schedBoxX + 4, costStartY + 4.5);
    let psy = costStartY + 8.8;
    singleSchedule.forEach((p) => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.6);
      doc.setTextColor(15, 23, 42);
      doc.text(`${p.phase}: ${p.pct}% ${p.description}`, schedBoxX + 4, psy);
      doc.text(formatCurrency(p.amount), schedBoxX + schedBoxW - 2.8, psy, { align: "right" });
      psy += 4.3;
    });

    yPos = Math.max(costEndY, costStartY + schedH) + 3;

    if (!hideBankDetails) {
      // Banking Details strip directly below Total System Cost & Payment Schedule
      const bankBarH = 7.6;
      doc.setFillColor(239, 246, 255); // #eff6ff
      doc.setDrawColor(191, 219, 254); // #bfdbfe
      doc.setLineWidth(0.3);
      doc.roundedRect(margin, yPos, pageWidth - margin * 2, bankBarH, 1.2, 1.2, "FD");
      doc.setFillColor(37, 99, 235);
      doc.roundedRect(margin, yPos, 2.2, bankBarH, 0.8, 0.8, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.9);
      doc.setTextColor(30, 64, 175);
      doc.text(
        `Banking Details  |  A/c Name: ${partnerBank.accountHolder}  |  Bank: ${partnerBank.bankName}  |  A/c: ${partnerBank.accountNumber}  |  IFSC: ${partnerBank.ifscCode}`,
        margin + 4.5,
        yPos + 4.9
      );
      yPos += bankBarH + 3.5;
    }

    // Additional costs note
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(COLORS.textLight);
    doc.text("* GST: 70% goods @ 5% + 30% services @ 18% = 8.9% effective rate.", margin, yPos);
    yPos += 3.8;
    const validityNote = `* Quotation validity: 15 days. Full contract value is payable to ${partner.isDefault ? "Aditya Cnergy (Cnergy Group)" : partner.name} regardless of central subsidy disbursement.`;
    const splitValidityNote = doc.splitTextToSize(validityNote, pageWidth - margin * 2 - 14);
    splitValidityNote.forEach((line) => {
      doc.text(line, margin, yPos);
      yPos += 3.8;
    });
    yPos += 2;

    // Panel Brand Category Options (A / B / C - Total System Cost only, no per-Wp rates)
    if (Array.isArray(option.panelTierOptions) && option.panelTierOptions.length > 0 && doc.autoTable) {
      const visibleTiers = hideOtherPanelCategories
        ? (() => {
            const sel = option.panelTierOptions.filter((t) =>
              t.isSelected !== undefined ? Boolean(t.isSelected) : Boolean(t.isDefault)
            );
            return sel.length > 0 ? sel : [option.panelTierOptions[option.panelTierOptions.length - 1]];
          })()
        : option.panelTierOptions;
      const selectedTierIndex = visibleTiers.findIndex((t) =>
        t.isSelected !== undefined ? Boolean(t.isSelected) : Boolean(t.isDefault)
      );
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(COLORS.black);
      doc.text(
        hideOtherPanelCategories ? "Selected Panel Brand Category:" : "Panel Brand Category Options (Total System Cost):",
        margin,
        yPos + 1.5
      );
      yPos += 3.5;
      const tierHead = [["Category", "Panel Brands", "Total System Cost (Inc. GST)"]];
      const tierRows = visibleTiers.map((t) => {
        const isSel = t.isSelected !== undefined ? Boolean(t.isSelected) : Boolean(t.isDefault);
        const brandsWithWp = t.panelWp ? `${t.brands} (${t.panelWp} Wp)` : t.brands;
        return [`${t.label}${isSel ? " (Selected)" : ""}`, brandsWithWp, formatCurrency(t.totalPreSubsidy)];
      });
      doc.autoTable({
        startY: yPos,
        head: tierHead,
        body: tierRows,
        theme: "grid",
        headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7.2 },
        styles: { fontSize: 7.2, cellPadding: 1.6, textColor: [51, 65, 85] },
        columnStyles: {
          0: { cellWidth: 42, fontStyle: "bold" },
          1: { cellWidth: 88 },
          2: { cellWidth: 50, halign: "right", fontStyle: "bold" },
        },
        didParseCell: function (data) {
          if (data.section === "body" && data.row.index === selectedTierIndex) {
            data.cell.styles.fillColor = [240, 253, 244];
            data.cell.styles.fontStyle = "bold";
            data.cell.styles.textColor = [22, 101, 52];
          }
        },
        margin: { left: margin, right: margin },
      });
      yPos = doc.lastAutoTable.finalY + 3;
    }

    // Optional Financial Breakup (Margin distributed equally across active headers)
    if (showFinancialBreakup && doc.autoTable) {
      const fb = buildDistributedFinancialBreakup(option?.costBreakup, option?.totalPreSubsidy);
      if (fb.rows.length > 0) {
        ensureVerticalSpace(38, "Financial Quote (Contd.)");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.5);
        doc.setTextColor(COLORS.black);
        doc.text("Financial Breakup (Excl. GST, Turnkey Allocation):", margin, yPos + 1.5);
        yPos += 3.5;
        const fbPairs = [];
        for (let idx = 0; idx < fb.rows.length; idx += 2) {
          const left = fb.rows[idx];
          const right = fb.rows[idx + 1];
          fbPairs.push([
            left.label,
            formatCurrency(left.amount),
            right ? right.label : "",
            right ? formatCurrency(right.amount) : "",
          ]);
        }
        fbPairs.push(["Subtotal (Excl. GST)", formatCurrency(fb.taxableAmount), `GST (${fb.effectiveGstRate}% eff.)`, formatCurrency(fb.gst)]);
        doc.autoTable({
          startY: yPos,
          head: [["Component", "Amount", "Component", "Amount"]],
          body: fbPairs,
          foot: [["Total System Cost (Inc. GST)", "", "", formatCurrency(fb.totalGross)]],
          theme: "grid",
          headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 6.9, cellPadding: 1.2 },
          bodyStyles: { fontSize: 6.7, cellPadding: 1.1, textColor: [30, 41, 59] },
          footStyles: { fillColor: [240, 253, 244], textColor: [22, 101, 52], fontStyle: "bold", fontSize: 7.1, cellPadding: 1.3 },
          columnStyles: {
            0: { cellWidth: 64 },
            1: { cellWidth: 26, halign: "right", fontStyle: "bold" },
            2: { cellWidth: 64 },
            3: { cellWidth: 26, halign: "right", fontStyle: "bold" },
          },
          margin: { left: margin, right: margin },
        });
        yPos = doc.lastAutoTable.finalY + 3;
      }
    }
  } else {
    doc.addPage();
    yPos = 30;
    addHeader("Scope of Work & System Inclusions");

    doc.setTextColor(COLORS.black);
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text(`${sectionNumber}. Scope of Work & System Inclusions`, margin, yPos);
    yPos += 8;
    sectionNumber++;

    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(COLORS.primary);
    doc.text(`Selected Option: ${formatSysType(option.systemType)} (${option.dcCapacityKw} kWp)`, margin, yPos);
    yPos += 7;

    // Scope of Work Card (Turnkey EPC Delivery)
    const sowItems = getScopeOfWorkItems(option, estimates.input || {});
    const notesW = pageWidth - margin * 2;
    const colWidth = (notesW - 12) / 2;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.6);

    let sowHeight = 28;
    let col1 = [];
    let col2 = [];

    if (sowItems.length > 1) {
      const mid = Math.ceil(sowItems.length / 2);
      col1 = sowItems.slice(0, mid);
      col2 = sowItems.slice(mid);
      
      const col1H = col1.reduce((acc, it) => acc + doc.splitTextToSize(`• ${it}`, colWidth).length * 3.8 + 0.5, 0);
      const col2H = col2.reduce((acc, it) => acc + doc.splitTextToSize(`• ${it}`, colWidth).length * 3.8 + 0.5, 0);
      sowHeight = Math.max(26, 9 + Math.max(col1H, col2H) + 3);
    } else if (sowItems.length === 1) {
      const singleLines = doc.splitTextToSize(`• ${sowItems[0]}`, notesW - 8);
      sowHeight = Math.max(22, 9 + singleLines.length * 3.8 + 3);
    }

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, yPos, notesW, sowHeight, 1.5, 1.5, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(COLORS.black);
    doc.text("Scope of Work (Turnkey EPC Delivery):", margin + 4, yPos + 5.2);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.6);
    doc.setTextColor(COLORS.text);

    if (sowItems.length > 1) {
      let c1Y = yPos + 9.8;
      col1.forEach(item => {
        const lines = doc.splitTextToSize(`• ${item}`, colWidth);
        doc.text(lines, margin + 4, c1Y);
        c1Y += lines.length * 3.8 + 0.5;
      });

      let c2Y = yPos + 9.8;
      col2.forEach(item => {
        const lines = doc.splitTextToSize(`• ${item}`, colWidth);
        doc.text(lines, margin + colWidth + 8, c2Y);
        c2Y += lines.length * 3.8 + 0.5;
      });
    } else if (sowItems.length === 1) {
      const lines = doc.splitTextToSize(`• ${sowItems[0]}`, notesW - 8);
      doc.text(lines, margin + 4, yPos + 9.8);
    }

    yPos += sowHeight + 6;
  }

  // ================= POSSIBLE SAVINGS BREAKDOWN (SOLAR OFFSET) =================
  ensureVerticalSpace(90, "Estimated Savings");
  const saveEnergyCharges = hideFlags.saveEnergyCharges !== false;
  const saveElectricityDuty = hideFlags.saveElectricityDuty !== false;
  const saveWheelingFac = hideFlags.saveWheelingFac !== false;
  const saveTodRebate = hideFlags.saveTodRebate !== false;

  doc.setTextColor(COLORS.black);
  doc.setFontSize(13);
  doc.setFont("helvetica", "bold");
  doc.text("Possible Savings Breakdown (Solar Offset)", margin, yPos);
  yPos += 5;

  doc.setFontSize(8);
  doc.setFont("helvetica", "italic");
  doc.setTextColor(COLORS.textLight);
  doc.text("Electricity bill components offset & reduced through rooftop solar generation:", margin, yPos);
  yPos += 5.5;

  // Authentic MSEDCL Electricity Bill Comparison (Side-by-Side: Current Bill vs With Solar)
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(COLORS.primary);
  doc.text("MSEDCL Electricity Bill Comparison & Projected Savings:", margin, yPos);
  yPos += 4.5;

  const tableColWidth = (pageWidth - margin * 2 - 5) / 2;
  const startComparisonY = yPos;

  const units = input.monthlyUnits || 0;
  const cb = option.currentBillBreakdown || {};
  const fixedCharge = cb.fixedCharge !== undefined ? cb.fixedCharge : 130;
  const energyCharge = cb.energyCharge || 0;
  const wheelingCharge = cb.wheelingCharge !== undefined ? cb.wheelingCharge : (cb.wheelingFac || 0);
  const facCharge = cb.facCharge || 0;
  const duty = cb.duty || 0;
  const totalCurrentBill = cb.total || input.monthlyBill || (fixedCharge + energyCharge + wheelingCharge + facCharge + duty);

  const genUnits = option.monthlyGeneration || 0;
  const bankedUnits = Math.max(0, genUnits - units);
  const ps = option.postSolarBillBreakdown || {};
  const postSolarFixed = ps.fixedCharge !== undefined ? ps.fixedCharge : fixedCharge;
  const postSolarEnergy = ps.energyCharge !== undefined ? ps.energyCharge : Math.max(0, energyCharge - (option.savingsBreakdown?.energyChargeOffset || 0));
  const postSolarWheeling = ps.wheelingCharge !== undefined ? ps.wheelingCharge : Math.max(0, wheelingCharge - (option.savingsBreakdown?.wheelingFacOffset || 0));
  const postSolarFac = ps.facCharge !== undefined ? ps.facCharge : 0;
  const postSolarDuty = ps.duty !== undefined ? ps.duty : Math.max(0, duty - (option.savingsBreakdown?.dutyOffset || 0));
  const postSolarPayable = ps.netPayable !== undefined ? ps.netPayable : (postSolarFixed + postSolarEnergy + postSolarWheeling + postSolarFac + postSolarDuty);
  const monthlySavings = ps.monthlySavings !== undefined ? ps.monthlySavings : Math.max(0, totalCurrentBill - postSolarPayable);
  const annualSavings = ps.annualSavings !== undefined ? ps.annualSavings : (monthlySavings * 12);

  const currentBillRows = [
    ["Units Consumed", `${units} kWh`],
  ];

  if (cb.items && Array.isArray(cb.items) && cb.items.length > 0) {
    cb.items.forEach(item => {
      let label = item.label || "Charge";
      if (/demand/i.test(label) && !/fixed/i.test(label)) {
        label = label.replace(/demand\s*charges/i, "Fixed Charges").replace(/demand/i, "Fixed");
      }
      currentBillRows.push([label, formatCurrency(item.amount)]);
    });
  } else {
    currentBillRows.push(
      ["Fixed Charges", formatCurrency(fixedCharge)],
      ["Energy Charges", formatCurrency(energyCharge)],
      ["Wheeling Charges (@ 1.60/U)", formatCurrency(wheelingCharge)],
      ["Fuel Adjustment (FAC)", formatCurrency(facCharge)],
      ["Electricity Duty", formatCurrency(duty)],
      ["Other Charges / Tax", formatCurrency(0)]
    );
  }
  currentBillRows.push(
    ["Total Current Bill", formatCurrency(totalCurrentBill)],
    ["Net Bill Payable", formatCurrency(totalCurrentBill)]
  );

  doc.autoTable({
    startY: startComparisonY,
    tableWidth: tableColWidth,
    head: [["Current MSEDCL Bill (Before Solar)", "Amount"]],
    body: currentBillRows,
    theme: "grid",
    headStyles: { fillColor: [51, 65, 85], fontSize: 8, textColor: COLORS.white, halign: "left" },
    bodyStyles: { fontSize: 7, cellPadding: 1.4 },
    columnStyles: {
      0: { cellWidth: tableColWidth - 25 },
      1: { halign: "right", fontStyle: "bold", cellWidth: 25 },
    },
    didParseCell: function (data) {
      if (data.row.raw[0] === "Net Bill Payable") {
        data.cell.styles.fillColor = [254, 226, 226];
        data.cell.styles.textColor = [185, 28, 28];
        data.cell.styles.fontStyle = "bold";
      } else if (data.row.raw[0] === "Total Current Bill") {
        data.cell.styles.fillColor = COLORS.bgLight;
        data.cell.styles.fontStyle = "bold";
      }
    },
    margin: { left: margin, right: margin },
  });
  const leftTableFinalY = doc.lastAutoTable.finalY;

  const postSolarRows = [
    ["Solar Generation", `${genUnits} kWh`],
    ["Banked Solar Units", `${bankedUnits} kWh`],
    ["Fixed Charges", formatCurrency(postSolarFixed)],
    ["Energy Charges", formatCurrency(postSolarEnergy)],
    ["Wheeling Charges", formatCurrency(postSolarWheeling)],
    ["Fuel Adjustment (FAC)", formatCurrency(postSolarFac)],
    ["Electricity Duty", formatCurrency(postSolarDuty)],
    ["Net Bill Payable", formatCurrency(postSolarPayable)],
    ["Net Monthly Savings", `${formatCurrency(monthlySavings)}/mo`],
    ["Projected Annual Savings", `${formatCurrency(annualSavings)}/yr`],
  ];

  doc.autoTable({
    startY: startComparisonY,
    tableWidth: tableColWidth,
    head: [["With Rooftop Solar (After Solar)", "Amount"]],
    body: postSolarRows,
    theme: "grid",
    headStyles: { fillColor: COLORS.primary, fontSize: 8, textColor: COLORS.white, halign: "left" },
    bodyStyles: { fontSize: 7, cellPadding: 1.4 },
    columnStyles: {
      0: { cellWidth: tableColWidth - 25 },
      1: { halign: "right", fontStyle: "bold", cellWidth: 25 },
    },
    didParseCell: function (data) {
      if (data.row.raw[0] === "Net Monthly Savings") {
        data.cell.styles.fillColor = [236, 253, 245];
        data.cell.styles.textColor = [5, 150, 105];
        data.cell.styles.fontStyle = "bold";
      } else if (data.row.raw[0] === "Projected Annual Savings") {
        data.cell.styles.fillColor = [209, 250, 229];
        data.cell.styles.textColor = [4, 120, 87];
        data.cell.styles.fontStyle = "bold";
      } else if (data.row.raw[0] === "Net Bill Payable") {
        data.cell.styles.fillColor = [240, 253, 244];
        data.cell.styles.textColor = [21, 128, 61];
        data.cell.styles.fontStyle = "bold";
      }
    },
    margin: { left: margin + tableColWidth + 5 },
  });
  const rightTableFinalY = doc.lastAutoTable.finalY;

  yPos = Math.max(leftTableFinalY, rightTableFinalY) + 7;

  // Conditionally include payback
  if (!hidePayback) {
    doc.setFont("helvetica", "bold");
    doc.setTextColor(COLORS.text);
    doc.setFontSize(10);
    doc.text("Estimated Payback Period: ", margin, yPos);
    doc.setFont("helvetica", "normal");
    const safePaybackYears = Number.isFinite(Number(option.paybackYears))
      ? Number(option.paybackYears).toFixed(1)
      : "2.0";
    doc.text(`${safePaybackYears} Years`, margin + 50, yPos);
    yPos += 5.5;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(COLORS.text);
  doc.text("25-Year Lifetime Savings: ", margin, yPos);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(COLORS.primary);
  doc.text(`${formatCurrency(option.lifetimeSavings)}`, margin + 50, yPos);
  yPos += 5.5;

  doc.setFont("helvetica", "italic");
  doc.setFontSize(7.5);
  doc.setTextColor(COLORS.textLight);
  const paybackNote = "* Note: Financial payback and bill savings projections are modeled on prevailing MSEDCL tariffs and MERC net metering regulations; subject to customer consumption patterns and grid availability.";
  const splitPaybackNote = doc.splitTextToSize(paybackNote, pageWidth - margin * 2 - 14);
  splitPaybackNote.forEach((line) => {
    doc.text(line, margin, yPos);
    yPos += 3.8;
  });
  yPos += 2;

  // ================= SECTION 3 (or dynamic): Bank Partner Loan Proposal =================
  if (!hideFinancing && !hideCost && option.financing) {
    const fin = option.financing;
    doc.addPage();
    yPos = 30;
    addHeader("Bank Partner Loan Proposal");

    doc.setTextColor(COLORS.black);
    doc.setFontSize(13);
    doc.setFont("helvetica", "bold");
    const loanProposalTitle = `${sectionNumber}. Bank Partner Loan Proposal (For illustrative purposes only actual cost depends on actual loan rates)`;
    const splitLoanTitle = doc.splitTextToSize(loanProposalTitle, pageWidth - margin * 2);
    doc.text(splitLoanTitle, margin, yPos);
    yPos += splitLoanTitle.length * 5.5 + 2.5;
    sectionNumber++;

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(COLORS.text);
    doc.text("Convert your monthly electricity bill into an appreciating rooftop solar asset with zero incremental budget.", margin, yPos);
    yPos += 7;

    // Zero Out-of-Pocket Hero Box
    const bannerHeight = 24;
    doc.setFillColor(242, 248, 238); // Soft green background
    doc.setDrawColor(99, 146, 62);  // Primary border
    doc.setLineWidth(0.4);
    doc.roundedRect(margin, yPos, pageWidth - margin * 2, bannerHeight, 2, 2, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(COLORS.primary);
    doc.text("Zero Out-of-Pocket Principle & Strategic Capital Advantage", margin + 5, yPos + 6);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(COLORS.text);
    const zeroPocketDesc = fin.isZeroOutOfPocket
      ? `Instead of paying your current MSEDCL electricity bill of Rs ${formatCurrency(fin.targetBillAmount)}/mo, you redirect that exact amount as a bank EMI (${formatCurrency(fin.monthlyEmi)}/mo). You incur Rs 0 extra monthly burden, and in just ${fin.tenureFormatted}, the entire system is 100% free and fully owned, giving you free electricity for the next ${fin.freeElectricityYears} years!`
      : `Finance your solar plant with an affordable bank EMI of ${formatCurrency(fin.monthlyEmi)}/mo for ${fin.tenureFormatted}, after which you enjoy 100% free solar power for the remaining ${fin.freeElectricityYears} years of system life.`;
    const splitFinDesc = doc.splitTextToSize(zeroPocketDesc, pageWidth - margin * 2 - 10);
    doc.text(splitFinDesc, margin + 5, yPos + 12);
    yPos += bannerHeight + 8;

    // 3 Mini KPI Summary Cards
    const totalW = pageWidth - margin * 2;
    const cardW = (totalW - 8) / 3;
    const cardH = 20;

    // Card 1: Monthly EMI
    doc.setFillColor(COLORS.bgLight);
    doc.setDrawColor(220, 220, 220);
    doc.roundedRect(margin, yPos, cardW, cardH, 2, 2, "FD");
    doc.setFontSize(8);
    doc.setTextColor(COLORS.textLight);
    doc.text("Monthly Installment (EMI)", margin + 4, yPos + 5);
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(COLORS.primary);
    doc.text(`${formatCurrency(fin.monthlyEmi)} / mo`, margin + 4, yPos + 12);
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(COLORS.textLight);
    doc.text("(Matches electricity bill)", margin + 4, yPos + 17);

    // Card 2: Payoff Tenure
    const card2X = margin + cardW + 4;
    doc.setFillColor(COLORS.bgLight);
    doc.roundedRect(card2X, yPos, cardW, cardH, 2, 2, "FD");
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(COLORS.textLight);
    doc.text("Loan Payoff Period", card2X + 4, yPos + 5);
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(COLORS.black);
    doc.text(fin.tenureFormatted, card2X + 4, yPos + 12);
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(COLORS.textLight);
    doc.text("(Time to 100% free solar)", card2X + 4, yPos + 17);

    // Card 3: Free Solar Life
    const card3X = card2X + cardW + 4;
    doc.setFillColor(COLORS.bgLight);
    doc.roundedRect(card3X, yPos, cardW, cardH, 2, 2, "FD");
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(COLORS.textLight);
    doc.text("100% Free Electricity", card3X + 4, yPos + 5);
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(COLORS.primary);
    doc.text(`${fin.freeElectricityYears} Years`, card3X + 4, yPos + 12);
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(COLORS.textLight);
    doc.text("(Post-loan generation)", card3X + 4, yPos + 17);

    yPos += cardH + 8;

    // Commercial Comparison Table
    const downPaymentLabel = `Upfront Customer Payment (${fin.downPaymentPct !== undefined ? fin.downPaymentPct : 10}% Down Payment)`;
    const finTableBody = [
      [downPaymentLabel, formatCurrency(fin.totalPreSubsidy), formatCurrency(fin.downPayment)],
      ["Loan Principal Amount (Bank Funded)", "-", formatCurrency(fin.principal)],
      ["Bank Partner Interest Rate", "-", `${fin.interestRatePct}% p.a.`],
      ["Monthly Installment (EMI)", "Rs 0 / mo", `${formatCurrency(fin.monthlyEmi)} / mo`],
      ["Loan Repayment Period (Payoff Duration)", "Immediate", fin.tenureFormatted],
      ["Total Interest Paid to Bank", "Rs 0", formatCurrency(fin.totalInterest)],
      ["Total Outflow over Life", formatCurrency(fin.upfrontNetCost), formatCurrency(fin.totalLoanCost)],
      ["100% Free Solar Electricity Period", "25.0 Years", `${fin.freeElectricityYears} Years`],
      ["25-Year Net Financial Gain", formatCurrency(fin.lifetimeNetGainUpfront), formatCurrency(fin.lifetimeNetGainWithLoan)],
    ];

    doc.autoTable({
      startY: yPos,
      head: [["Commercial Feature", "Option A: Upfront Cash", "Option B: Bank Loan (Zero Out-of-Pocket)"]],
      body: finTableBody,
      theme: "grid",
      headStyles: { fillColor: COLORS.primary, fontSize: 8.5, cellPadding: 2.5 },
      bodyStyles: { fontSize: 8, cellPadding: 2.2 },
      columnStyles: {
        0: { fontStyle: "normal", cellWidth: 85 },
        1: { halign: "right", cellWidth: 45 },
        2: { halign: "right", cellWidth: 50, fontStyle: "bold", textColor: COLORS.primary },
      },
      didParseCell: function (data) {
        if (data.row.index === finTableBody.length - 1) {
          data.cell.styles.fontStyle = "bold";
          data.cell.styles.fillColor = COLORS.bgLight;
        }
      },
      margin: { left: margin, right: margin },
    });

    yPos = doc.lastAutoTable.finalY + 5;

    // Strategic EMI & Opportunity Cost Advantage Card
    const optCostCardW = pageWidth - margin * 2;
    const bulletIndent = 6;
    const emiSubstText = `Paying EMI (${formatCurrency(fin.monthlyEmi)}/mo) to the bank instead of electricity bill payments (current bill) will make the solar system 100% free in just ${fin.tenureFormatted} (Option B vs Upfront Cash comparison). You incur zero extra monthly burden, and after payoff, you enjoy ${fin.freeElectricityYears} years of 100% free electricity!`;
    const oppCostText = `Save upfront cash (${formatCurrency(fin.totalPreSubsidy)}) and invest it in your business or high-yield assets (opportunity cost advantage). Keeping capital liquid for business expansion or working capital while letting your existing utility bill budget pay off the solar plant is the smartest financial leverage.`;

    const textWrapW = optCostCardW - 14;
    const lineSpacing = 3.5;
    const splitEmi = doc.splitTextToSize(emiSubstText, textWrapW);
    const splitOpp = doc.splitTextToSize(oppCostText, textWrapW);
    const optCostBoxH = 8.7 + 5.8 + (splitEmi.length * lineSpacing) + 3.3 + (splitOpp.length * lineSpacing) + 5.5;
    ensureVerticalSpace(optCostBoxH + 5, "Bank Partner Loan Proposal (Contd.)");

    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(187, 247, 208);
    doc.setLineWidth(0.35);
    doc.roundedRect(margin, yPos, optCostCardW, optCostBoxH, 1.5, 1.5, "FD");
    doc.setFillColor(16, 185, 129);
    doc.roundedRect(margin, yPos, 2.5, optCostBoxH, 0.8, 0.8, "F");

    let cardTextY = yPos + 4.5;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(6, 95, 70);
    doc.text("Strategic Opportunity Cost & Loan EMI Note (Option B vs Upfront Cash):", margin + bulletIndent, cardTextY);
    cardTextY += 4.2;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(22, 101, 52);
    doc.text("1. Loan EMI vs Current Bill Substitution:", margin + bulletIndent, cardTextY);
    cardTextY += 3.3;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.3);
    doc.setTextColor(51, 65, 85);
    doc.text(splitEmi, margin + bulletIndent + 3, cardTextY);
    cardTextY += splitEmi.length * lineSpacing + 2.5;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(22, 101, 52);
    doc.text("2. Save Upfront Cash & Invest in Business (Opportunity Cost):", margin + bulletIndent, cardTextY);
    cardTextY += 3.3;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.3);
    doc.setTextColor(51, 65, 85);
    doc.text(splitOpp, margin + bulletIndent + 3, cardTextY);

    yPos += optCostBoxH + 5;

    // Loan Advantages Box
    ensureVerticalSpace(38, "Bank Partner Loan Proposal (Contd.)");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(COLORS.black);
    doc.text("Key Advantages of Bank Partner Solar Financing:", margin, yPos);
    yPos += 4.5;

    const benefits = [
      `Zero Incremental Monthly Budget: Paying EMI to the bank instead of bill payments makes the system free in just ${fin.tenureFormatted}.`,
      `Save Upfront Cash for Business: Preserve ${formatCurrency(fin.totalPreSubsidy)} liquidity for business working capital, inventory, or investment opportunity cost.`,
      "Nationalized Bank Schemes: Easy processing under PM Surya Ghar with subsidized interest rates.",
      "Asset Creation & Long-Term Wealth: Switch from a perpetual utility expense to owning a high-ROI power plant.",
      "No Prepayment Penalty: Option to prepay or foreclose at any time to eliminate interest and accelerate free power."
    ];

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(COLORS.text);
    benefits.forEach((benefit) => {
      doc.text(`- ${benefit}`, margin + 2, yPos);
      yPos += 4.2;
    });

    yPos += 2;
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7.5);
    doc.setTextColor(COLORS.textLight);
    const loanNote = `* Note: Loan approval, interest rates, and final terms are governed exclusively by the lending bank. Financing delays or rejections do not alter payment milestone obligations to ${partner.isDefault ? "Aditya Cnergy (Cnergy Group)" : partner.name}.`;
    const splitLoanNote = doc.splitTextToSize(loanNote, pageWidth - margin * 2 - 14);
    splitLoanNote.forEach((line) => {
      doc.text(line, margin + 2, yPos);
      yPos += 3.8;
    });
    yPos += 2;
  }

  // ================= SECTION: Terms & Conditions, Warranty and Details =================
  doc.addPage();
  yPos = 30;
  addHeader("Warranty and Details");

  doc.setTextColor(COLORS.black);
  doc.setFontSize(18);
  doc.setFont("helvetica", "bold");
  doc.text(`${sectionNumber}. Terms & Conditions, Warranty and Details`, margin, yPos);
  yPos += 8;
  sectionNumber++;

  doc.setFontSize(8.8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(COLORS.text);
  const warrSubtitleLines = doc.splitTextToSize(
    "Comprehensive component manufacturer's warranties, manufacturer's guarantees, and contractual terms governing this EPC proposal.",
    pageWidth - margin * 2
  );
  doc.text(warrSubtitleLines, margin, yPos);
  yPos += warrSubtitleLines.length * 4 + 2;

  const warrantyPanelSpec = option.panelSpec || input.panelSpec || getPanelSpecificationText(option.panelType, input.panelSpecCustom, estimates.panelLayout?.panelWp);

  const warrantyInverterLabel = option.systemType === "hybrid"
    ? "HYBRID INVERTER"
    : option.systemType === "offgrid"
      ? "OFF-GRID INVERTER"
      : "ONGRID INVERTER";
  const warrantyInverterSpec = option.inverterModel
    ? `${option.inverterModel} (Grid-Tied IP65)`
    : "Grid-Tied Solar Inverter (IP65)";

  const warrantyData = getProposalWarrantyMaterialRows({
    inverterLabel: warrantyInverterLabel,
    inverterSpec: warrantyInverterSpec,
    isBuilding: false,
    selectedPanelCategory: option.selectedPanelCategory || "C",
    hideOtherPanelCategories: Boolean(hideOtherPanelCategories),
    selectedPanelMake: hideFlags.isSeparateIndividualProposal ? (hideFlags.panelMake || input.panelMake || "") : "",
  });

  doc.autoTable({
    startY: yPos,
    head: [["Sr. No.", "Product", "Make & Specification", "Manufacturer's Warranty"]],
    body: warrantyData,
    theme: "grid",
    headStyles: { fillColor: COLORS.primary, fontStyle: "bold", fontSize: 8, halign: "center", cellPadding: 2 },
    bodyStyles: { fontSize: 7.2, cellPadding: 1.6, overflow: "linebreak" },
    columnStyles: {
      0: { cellWidth: 14, halign: "center", fontStyle: "bold" },
      1: { cellWidth: 40, fontStyle: "bold" },
      2: { cellWidth: 76 },
      3: { cellWidth: 50, fontStyle: "bold", textColor: COLORS.primary, halign: "center" },
    },
    margin: { left: margin, right: margin },
  });

  yPos = doc.lastAutoTable.finalY + 4;
  doc.setFontSize(8);
  doc.setFont("helvetica", "italic");
  doc.setTextColor(COLORS.textLight);
  const otherWarrantyNote = "* Note: Other component warranties not mentioned above are manufacturer's warranties and will be added later / as per project BOM.";
  const splitOtherWarranty = doc.splitTextToSize(otherWarrantyNote, pageWidth - margin * 2);
  doc.text(splitOtherWarranty, margin, yPos);
  yPos += splitOtherWarranty.length * 3.6 + 4;

  // Terms and Conditions Section Title
  ensureVerticalSpace(20, "Warranty and Details (Contd.)");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.setTextColor(COLORS.black);
  doc.text("Terms and Conditions for Manufacturer's Warranty, System Design, Installation & Commercials", margin, yPos);
  yPos += 5.2;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.setTextColor(COLORS.textLight);
  const termsIntro = partner.summaryLine;
  const splitTermsIntro = doc.splitTextToSize(termsIntro, pageWidth - margin * 2);
  doc.text(splitTermsIntro, margin, yPos);
  yPos += splitTermsIntro.length * 3.6 + 3;

  const renderTermsGroup = (categories) => {
    const badgeH = 6.8;
    const badgeMarginBottom = 4.8; // ~15px clear margin-bottom below badge container

    categories.forEach(cat => {
      // 1. Orphan Protection: measure badge + margin + first term
      const firstTerm = cat.terms && cat.terms[0];
      let firstTermH = 0;
      if (firstTerm) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        const firstSplit = doc.splitTextToSize(firstTerm.desc, pageWidth - margin * 2);
        firstTermH = 3.6 + (firstSplit.length * 3.1) + 2.8;
      }
      const totalHeaderBlockH = badgeH + badgeMarginBottom + firstTermH;
      ensureVerticalSpace(totalHeaderBlockH, "Terms and Conditions (Contd.)");

      // 2. Draw Category Pill Badge Container
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.roundedRect(margin, yPos, pageWidth - margin * 2, badgeH, 1.2, 1.2, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.2);
      doc.setTextColor(COLORS.primary);
      doc.text(cat.categoryTitle, margin + 3.5, yPos + 4.5);
      yPos += badgeH + badgeMarginBottom;

      // 3. Render child terms with atomic break-inside: avoid
      cat.terms.forEach(term => {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        const splitDesc = doc.splitTextToSize(term.desc, pageWidth - margin * 2);
        const termTitleH = 3.6;
        const termDescH = splitDesc.length * 3.1;
        const termSpacing = 2.8;
        const termTotalH = termTitleH + termDescH + termSpacing;

        // Break-inside avoid: ensure whole term fits above SAFE_BOTTOM
        ensureVerticalSpace(termTotalH, "Terms and Conditions (Contd.)");

        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.6);
        doc.setTextColor(COLORS.text);
        doc.text(term.title, margin, yPos);
        yPos += termTitleH;

        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.setTextColor(COLORS.textLight);
        doc.text(splitDesc, margin, yPos);
        yPos += termDescH + termSpacing;
      });

      yPos += 2.0;
    });
  };

  renderTermsGroup(getProposalTermsCategories(option?.costBreakup, { hideBankDetails, partnerCompany: partner }));

  // Client Acceptance & Signature Block (single-line client signature + date, right-aligned stamps, system-generated note)
  ensureVerticalSpace(58, "Proposal Acceptance & Sign-Off");
  const sigY = yPos + 2;
  const sigBoxH = 27;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, sigY, pageWidth - margin * 2, sigBoxH, 1.5, 1.5, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text("CLIENT ACCEPTANCE & APPROVAL", margin + 4, sigY + 6);

  // Generous single-line Client Signature + Date
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.3);
  doc.line(margin + 4, sigY + 20, pageWidth - margin - 54, sigY + 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Client Signature (${input.customerName || "Valued Customer"})`, margin + 4, sigY + 24.5);
  doc.text("Date:  ____ / ____ / ________", pageWidth - margin - 50, sigY + 20);

  // Authorized Stamps outside the highlighted box, right-aligned
  const sStampSize = 16.5;
  const sStampW = 35;
  const sStampGap = 5;
  const sStampY = sigY + sigBoxH + 3.5;
  const sDcX = pageWidth - margin - sStampW;
  const sAcX = sDcX - sStampGap - sStampW;
  if (acStampResult && acStampResult.data) {
    try {
      const w = acStampResult.height ? Math.min(sStampW, (acStampResult.width / acStampResult.height) * sStampSize) : sStampSize;
      doc.addImage(acStampResult.data, acStampResult.format || 'JPEG', sAcX + (sStampW - w) / 2, sStampY, w, sStampSize, "ac_stamp_img", "FAST");
    } catch (_) {}
  } else {
    doc.setDrawColor(148, 163, 184);
    if (typeof doc.setLineDashPattern === "function") doc.setLineDashPattern([1, 1], 0);
    doc.roundedRect(sAcX, sStampY, sStampW, sStampSize, 1.5, 1.5, "S");
    if (typeof doc.setLineDashPattern === "function") doc.setLineDashPattern([], 0);
    doc.setFontSize(5.8);
    doc.setTextColor(100, 116, 139);
    doc.text(partner.stampPendingLabel, sAcX + sStampW / 2, sStampY + 9, { align: "center" });
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.4);
  doc.setTextColor(51, 65, 85);
  doc.text(partner.stampLabel, sAcX + sStampW / 2, sStampY + sStampSize + 3.6, { align: "center" });

  if (dcStampResult && dcStampResult.data) {
    try {
      const w = dcStampResult.height ? Math.min(sStampW, (dcStampResult.width / dcStampResult.height) * sStampSize) : sStampSize;
      doc.addImage(dcStampResult.data, dcStampResult.format || 'JPEG', sDcX + (sStampW - w) / 2, sStampY, w, sStampSize, "dc_stamp_img", "FAST");
    } catch (_) {}
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.4);
  doc.setTextColor(51, 65, 85);
  doc.text("For Datlion Cnergy Pvt. Ltd.", sDcX + sStampW / 2, sStampY + sStampSize + 3.6, { align: "center" });

  doc.setFont("helvetica", "italic");
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text("* This is a system-generated proposal.", margin, sStampY + sStampSize + 8);

  yPos = sStampY + sStampSize + 11;

  // ================= SECTION: Solar System Types =================
  doc.addPage();
  yPos = 30;
  addHeader("Solar System Types");

  doc.setTextColor(COLORS.black);
  doc.setFontSize(18);
  doc.setFont("helvetica", "bold");
  doc.text(`${sectionNumber}. Solar System Types`, margin, yPos);
  yPos += 8;

  doc.setFontSize(11);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(COLORS.text);
  doc.text("Understanding the different solar system configurations to choose the right solution for your needs.", margin, yPos);
  yPos += 10;

  // Insert system_differences.png image
  if (sysDiffResult) {
    // Ensure image doesn't overflow the page
    const maxWidth = pageWidth - margin * 2;
    const maxHeight = pageHeight - yPos - 30;
    const imgRatio = (sysDiffResult.width > 0) ? sysDiffResult.height / sysDiffResult.width : 1;
    const imgWidth = maxWidth;
    const imgHeight = imgWidth * imgRatio;

    const finalWidth = imgHeight > maxHeight ? maxHeight / imgRatio : imgWidth;
    const finalHeight = imgHeight > maxHeight ? maxHeight : imgHeight;

    if (!isNaN(finalWidth) && !isNaN(finalHeight)) {
      doc.addImage(sysDiffResult.data, sysDiffResult.format || 'JPEG', margin, yPos, finalWidth, finalHeight, "sys_diff_img", "FAST");
      yPos += finalHeight + 10;
    } else {
      yPos += 10;
    }
  } else {
    // Fallback: text descriptions
    const systemDescriptions = [
      ["On-Grid", "Connected to utility grid. Solar panels generate power during day, excess is exported via net metering. No battery backup - system shuts down during power cuts. Lowest cost, best ROI."],
      ["Semi-Hybrid", "On-grid with a small backup inverter and battery. Provides basic backup during outages while maintaining net metering benefits. Good balance of savings and reliability."],
      ["Hybrid", "Grid-connected with full battery storage. Solar charges batteries during the day, batteries provide backup during outages. Higher cost but complete energy independence."],
      ["Off-Grid", "Fully independent - no grid connection. Requires larger battery banks. Best for locations without reliable grid access. Highest cost, no net metering."],
    ];

    systemDescriptions.forEach(([type, desc]) => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(COLORS.primary);
      doc.text(type, margin, yPos);
      yPos += 6;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(COLORS.text);
      const lines = doc.splitTextToSize(desc, pageWidth - margin * 2);
      doc.text(lines, margin, yPos);
      yPos += lines.length * 5 + 6;
    });
  }

  // ================= APPLY DYNAMIC FOOTERS TO ALL PAGES =================
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    const footerY = pageHeight - 10;
    doc.setTextColor(COLORS.text);
    doc.setFontSize(8.5);
    doc.setFont("helvetica", "normal");

    // Left: URL
    // Left: DC Energy logo (optional) + URL
    let footTextX = margin;
    if (!hideDcLogo && logoResult && logoResult.data) {
      try {
        const fLogoH = 5.5;
        const fLogoW = (logoResult.width && logoResult.height) ? (logoResult.width / logoResult.height) * fLogoH : 12;
        const fmt = logoResult.format || ((logoResult.data && logoResult.data.includes('image/png')) ? 'PNG' : 'JPEG');
        doc.addImage(logoResult.data, fmt, margin, footerY - 4.4, fLogoW, fLogoH, "dc_energy_logo", "FAST");
        footTextX = margin + fLogoW + 2.5;
      } catch (_) {}
    }
    doc.text("www.cnergy.co.in", footTextX, footerY);

    // Center: Page X of Y | Ref: proposalSerialNo
    doc.text(`Page ${i} of ${totalPages}  |  Ref: ${proposalSerialNo}`, pageWidth / 2, footerY, { align: "center" });

    // Right: Company Name & Location
    doc.setFontSize(7.5);
    doc.text(partner.mainHeading, pageWidth - margin, footerY - 4, { align: "right" });
    doc.text(partner.footerSubLine, pageWidth - margin, footerY, { align: "right" });
  }

  // Dynamic PDF naming based on proposal serial number (slashes sanitized to dashes)
  const cleanSerial = String(proposalSerialNo || "")
    .trim()
    .replaceAll("/", "-")
    .replace(/[^a-zA-Z0-9_-]/g, "");

  const filename = `${cleanSerial || "DC-2026-27-PROP-1140"}.pdf`;

  doc.save(filename);
  } catch (error) {
    console.error("PDF generation error:", error);
    alert("Error generating PDF: " + error.message);
  }
}

// Make available globally for both module and non-module usage
if (typeof window !== 'undefined') {
  window.generateProposalPDF = generateProposalPDF;
}
