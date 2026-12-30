// ─── Tariff Profiles per MSEDCL Consumer Category ───────────────────────────
// Based on Comprehensive_MSEDCL_Reference.md & Group_Housing_Solar_Subsidy_Rules.md
// Rates approximate FY 2024-25 MERC tariff order for Pune / Maharashtra.

export const TARIFF_PROFILES = {
  "LT-I": {
    label: "LT-I Residential",
    connectionType: "LT",
    billingUnit: "kWh",
    telescopic: true,
    slabs: [
      { upto: 100, rate: 5.56 },
      { upto: 300, rate: 12.40 },
      { upto: 500, rate: 16.64 },
      { upto: Infinity, rate: 19.13 },
    ],
    fixedChargePerConn: 130,
    fixedChargePerKw: 0,
    meterRent: { "1-phase": 35, "3-phase": 75 },
    dutyRate: 16,
    todRebatePerUnit: 0.80,   // ₹/unit rebate 09:00–17:00
    todRebatePct: null,
    todPeakPenaltyPct: 0,
    bankedEnergyPeakRestricted: false, // Residential can use banked any time
    bankingExemptUptoKw: 10,
    bankingChargePctLT: 12,
    bankingChargePctHT: 7.5,
    subsidyType: "individual",
    pfIncentiveApplicable: false,
  },

  "LT-I-GHS": {
    label: "LT-I Group Housing",
    connectionType: "LT",
    billingUnit: "kWh",
    telescopic: true,
    slabs: [
      { upto: 100, rate: 5.56 },
      { upto: 300, rate: 12.40 },
      { upto: 500, rate: 16.64 },
      { upto: Infinity, rate: 19.13 },
    ],
    fixedChargePerConn: 130,
    fixedChargePerKw: 0,
    meterRent: { "1-phase": 35, "3-phase": 75 },
    dutyRate: 16,
    todRebatePerUnit: 0.80,
    todRebatePct: null,
    todPeakPenaltyPct: 0,
    bankedEnergyPeakRestricted: false,
    bankingExemptUptoKw: 10,
    bankingChargePctLT: 12,
    bankingChargePctHT: 7.5,
    subsidyType: "ghs",       // ₹18,000/kW flat, up to 500kW
    pfIncentiveApplicable: false,
  },

  "LT-II": {
    label: "LT-II Commercial",
    connectionType: "LT",
    billingUnit: "kWh",
    telescopic: false,
    slabs: [
      { upto: Infinity, rate: 13.92 },
    ],
    fixedChargePerKw: 550,
    meterRent: { "1-phase": 35, "3-phase": 75 },
    dutyRate: 21,
    todRebatePerUnit: 0,
    todRebatePct: { summer: 20, winter: 30 }, // % of energy charge
    todPeakPenaltyPct: 25,
    bankedEnergyPeakRestricted: true, // Cannot offset 17:00–24:00 with banked
    bankingExemptUptoKw: 10,
    bankingChargePctLT: 12,
    bankingChargePctHT: 7.5,
    subsidyType: "none",
    pfIncentiveApplicable: false,
  },

  "LT-III": {
    label: "LT-III Industrial",
    connectionType: "LT",
    billingUnit: "kWh",
    telescopic: false,
    slabs: [
      { upto: Infinity, rate: 9.19 },
    ],
    fixedChargePerKw: 420,
    meterRent: { "1-phase": 35, "3-phase": 75 },
    dutyRate: 9.3,
    todRebatePerUnit: 0,
    todRebatePct: { summer: 20, winter: 30 },
    todPeakPenaltyPct: 25,
    bankedEnergyPeakRestricted: true,
    bankingExemptUptoKw: 10,
    bankingChargePctLT: 12,
    bankingChargePctHT: 7.5,
    subsidyType: "none",
    pfIncentiveApplicable: false,
  },

  "LT-AG": {
    label: "LT-AG Agricultural",
    connectionType: "LT",
    billingUnit: "kWh",
    telescopic: false,
    slabs: [
      { upto: Infinity, rate: 4.02 },
    ],
    fixedChargePerKw: 94,
    meterRent: { "1-phase": 0, "3-phase": 0 },
    dutyRate: 9.3,
    todRebatePerUnit: 0,
    todRebatePct: null,
    todPeakPenaltyPct: 0,
    bankedEnergyPeakRestricted: false,
    bankingExemptUptoKw: Infinity,
    bankingChargePctLT: 0,
    bankingChargePctHT: 0,
    subsidyType: "none",
    pfIncentiveApplicable: false,
  },

  "HT-I": {
    label: "HT-I Industrial",
    connectionType: "HT",
    billingUnit: "kVAh",
    telescopic: false,
    slabs: [
      { upto: Infinity, rate: 9.25 },
    ],
    demandChargePerKva: 650,
    fixedChargePerKw: 650,
    meterRent: { "3-phase": 200 },
    dutyRate: 9.3,
    todRebatePerUnit: 0,
    todRebatePct: { summer: 20, winter: 30 },
    todPeakPenaltyPct: 25,
    bankedEnergyPeakRestricted: true,
    bankingExemptUptoKw: 10,
    bankingChargePctLT: 12,
    bankingChargePctHT: 7.5,
    subsidyType: "none",
    pfIncentiveApplicable: true,
  },

  "HT-II": {
    label: "HT-II Commercial",
    connectionType: "HT",
    billingUnit: "kVAh",
    telescopic: false,
    slabs: [
      { upto: Infinity, rate: 14.53 },
    ],
    demandChargePerKva: 650,
    fixedChargePerKw: 650,
    meterRent: { "3-phase": 200 },
    dutyRate: 21,
    todRebatePerUnit: 0,
    todRebatePct: { summer: 20, winter: 30 },
    todPeakPenaltyPct: 25,
    bankedEnergyPeakRestricted: true,
    bankingExemptUptoKw: 10,
    bankingChargePctLT: 12,
    bankingChargePctHT: 7.5,
    subsidyType: "none",
    pfIncentiveApplicable: true,
  },
};

export const PANEL_COST_CATEGORIES = [
  {
    tier: "A",
    label: "Category A",
    brands: "Adani / Waaree / Premier / Usha",
    defaultDcrRate: 25.5,
    defaultNonDcrRate: 15,
    defaultWp: 550,
  },
  {
    tier: "B",
    label: "Category B",
    brands: "UTL / Gautam",
    defaultDcrRate: 23,
    defaultNonDcrRate: 14,
    defaultWp: 550,
  },
  {
    tier: "C",
    label: "Category C",
    brands: "Sova",
    defaultDcrRate: 22,
    defaultNonDcrRate: 13.5,
    defaultWp: 550,
  },
];

// ─── Panel Make & Rate / Default Wp Catalog ────────────────────────────────────
export const PANEL_MAKE_CATALOG = [
  { id: "adani",   name: "Adani",   aliases: ["adani", "adani solar"],         ratePerWp: 25.5,  defaultWp: 630 },
  { id: "waaree",  name: "Waaree",  aliases: ["waaree", "waaree energies"],    ratePerWp: 24.7,  defaultWp: 615 },
  { id: "premier", name: "Premier", aliases: ["premier", "premier energies"],  ratePerWp: 24.5,  defaultWp: 620 },
  { id: "usha",    name: "Usha",    aliases: ["usha", "usha solar"],           ratePerWp: 24.25, defaultWp: 585 },
  { id: "sova",    name: "Sova",    aliases: ["sova", "sova solar"],           ratePerWp: 22,    defaultWp: 590 },
  { id: "utl",     name: "UTL",     aliases: ["utl", "utl solar"],             ratePerWp: 23,    defaultWp: 600 },
  { id: "gautam",  name: "Gautam",  aliases: ["gautam", "gautam solar"],       ratePerWp: 23,    defaultWp: 600 },
];

export function findPanelMakePreset(makeName = "") {
  const norm = String(makeName || "").trim().toLowerCase();
  if (!norm) return null;
  return PANEL_MAKE_CATALOG.find(
    (p) => p.name.toLowerCase() === norm || p.aliases.includes(norm)
  ) || null;
}

// ─── Discrete Inverter Pricing Catalog ────────────────────────────────────────
// Standard discrete string & micro inverter price list by capacity & connection phase.
// price1: Standard List Price, price2: Cash / Discounted Price.
export const INVERTER_PRICE_CATALOG = [
  // Single Phase (1-Phase) - Micro Inverters
  { id: "feston_micro_1kw",   capacityKw: 1.0, phase: "1-phase", type: "micro", label: "FESTON MICRO 1 KW 1 PHASE",             price1: 8500,  price2: 8500 },
  { id: "feston_micro_2_2kw", capacityKw: 2.2, phase: "1-phase", type: "micro", label: "FESTON 2.2 KW 1 PHASE MICRO INVERTER", price1: 14200, price2: 14200 },

  // Single Phase (1-Phase) - String Inverters
  { capacityKw: 2.2, phase: "1-phase", label: "2.2Kw Single Phase", price1: 14429, price2: 13944 },
  { capacityKw: 2.7, phase: "1-phase", label: "2.7Kw Single Phase", price1: 14573, price2: 14083 },
  { capacityKw: 3.0, phase: "1-phase", label: "3kw Single Phase",   price1: 14862, price2: 14362 },
  { capacityKw: 3.3, phase: "1-phase", label: "3.3Kw Single Phase", price1: 15006, price2: 14502 },
  { capacityKw: 3.6, phase: "1-phase", label: "3.6Kw Single Phase", price1: 16016, price2: 15478 },
  { capacityKw: 4.0, phase: "1-phase", label: "4Kw Single Phase",   price1: 16449, price2: 15896 },
  { capacityKw: 5.0, phase: "1-phase", label: "5kw Single Phase",   price1: 25683, price2: 24820 },

  // Three Phase (3-Phase)
  { capacityKw: 5.0,   phase: "3-phase", label: "5Kw Three Phase",     price1: 40384,  price2: 39059 },
  { capacityKw: 6.0,   phase: "3-phase", label: "6kw Three Phase",     price1: 41863,  price2: 40490 },
  { capacityKw: 8.0,   phase: "3-phase", label: "8kw Three Phase",     price1: 43490,  price2: 42064 },
  { capacityKw: 10.0,  phase: "3-phase", label: "10kw Three Phase",    price1: 44378,  price2: 42923 },
  { capacityKw: 12.0,  phase: "3-phase", label: "12kw Three Phase",    price1: 45117,  price2: 43638 },
  { capacityKw: 15.0,  phase: "3-phase", label: "15kw Three Phase",    price1: 51653,  price2: 49931 },
  { capacityKw: 18.0,  phase: "3-phase", label: "18kw Three Phase",    price1: 56745,  price2: 54854 },
  { capacityKw: 20.0,  phase: "3-phase", label: "20kw Three Phase",    price1: 60383,  price2: 58370 },
  { capacityKw: 25.0,  phase: "3-phase", label: "25kw Three Phase",    price1: 65475,  price2: 63293 },
  { capacityKw: 33.0,  phase: "3-phase", label: "30/33KW Three Phase", price1: 75951,  price2: 73419 },
  { capacityKw: 35.0,  phase: "3-phase", label: "35KW Three Phase",    price1: 80316,  price2: 77639 },
  { capacityKw: 40.0,  phase: "3-phase", label: "40KW Three Phase",    price1: 98213,  price2: 94939 },
  { capacityKw: 50.0,  phase: "3-phase", label: "50KW Three Phase",    price1: 108398, price2: 104784 },
  { capacityKw: 60.0,  phase: "3-phase", label: "60KW Three Phase",    price1: 122220, price2: 118146 },
  { capacityKw: 80.0,  phase: "3-phase", label: "80KW Three Phase",    price1: 203700, price2: 196910 },
  { capacityKw: 90.0,  phase: "3-phase", label: "90KW Three Phase",    price1: 237505, price2: 229454 },
  { capacityKw: 100.0, phase: "3-phase", label: "100KW Three Phase",   price1: 244658, price2: 236365 },
  { capacityKw: 110.0, phase: "3-phase", label: "110KW Three Phase",   price1: 251812, price2: 243276 },
  { capacityKw: 125.0, phase: "3-phase", label: "125KW Three Phase",   price1: 294735, price2: 284744 },
  { capacityKw: 136.0, phase: "3-phase", label: "136KW Three Phase",   price1: 309042, price2: 298566 },
];

// ─── Default Config (backwards-compatible with existing LT-I Residential) ────

export const DEFAULT_CONFIG = {
  pricing: {
    panelDcrRatePerWp: 22,      // Default / Category C DCR (Sova - lowest tier)
    panelNonDcrRatePerWp: 13.5, // Default / Category C Non-DCR (lowest tier)
    tierADcrRatePerWp: 25.5,    // Category A DCR (Adani / Waaree / Premier / Usha)
    tierANonDcrRatePerWp: 15,   // Category A Non-DCR
    tierBDcrRatePerWp: 23,      // Category B DCR (UTL / Gautam)
    tierBNonDcrRatePerWp: 14,   // Category B Non-DCR
    tierCDcrRatePerWp: 22,      // Category C DCR (Sova)
    tierCNonDcrRatePerWp: 13.5, // Category C Non-DCR
    tierAWp: 550,               // Category A panel wattage (Wp)
    tierBWp: 550,               // Category B panel wattage (Wp)
    tierCWp: 550,               // Category C panel wattage (Wp)
    inverterPriceTier: "price1", // 'price1' (Standard / List Price) or 'price2' (Cash / Discounted Price)
    batteryRatePerWh: 17.5,
    structureRates: {
      hotDip: 6,
      galvalume: 5.3,
      gpPurlin: 4.8,
      ground: 4.5,
    },
    wiringRatePerW: 0,
    acCableRatePerM: 131,      // 2 Core 4 sq mm AC Cable (Rs/m)
    dcRedCableRatePerM: 59,    // 4 sq mm DC Cable Red (Rs/m)
    dcBlackCableRatePerM: 59,  // 4 sq mm DC Cable Black (Rs/m)
    installationRatePerW: 2.5,
    consultancyRatePerW: 1,
    transportCost: 3000,       // Default Rs 3,000 transport cost
    contingencyRate: 0,
    marginRate: 25, // Default 25% margin on pre-tax component costs & contingency
  },
  performance: {
    panelWp: 550,
    panelEfficiency: 21.5,
    dailyGenerationPerKw: 5,

    shadingLoss: 5,
    orientationLoss: 4,
    systemLoss: 8,
    degradationRate: 0.5,
    batteryDod: 90,
    inverterEfficiency: 92,
  },
  tariff: {
    financialYear: "FY 2026-27",
    consumerCategory: "LT-I",
    fixedCharge: 130,
    electricityDuty: 7,        // Corrected: 7% per MSEDCL reference (was 16%)
    tariffEscalation: 3,
    slabs: TARIFF_PROFILES["LT-I"].slabs,
  },
  policy: {
    subsidyFirstTwoKw: 30000,
    subsidyNextOneKw: 18000,
    subsidyCap: 78000,
    ghsSubsidyPerKw: 18000,
    ghsSubsidyMaxKw: 500,
    ghsPerFlatCapKw: 3,
    // MNRE 07.06.2024 Guidelines: Special Category States (+10% CFA)
    // Uttarakhand, HP, J&K, Ladakh, NE States (incl. Sikkim), A&N Islands, Lakshadweep
    isSpecialCategoryState: false,
    specialStateSubsidyFirstTwoKw: 33000,
    specialStateSubsidyNextOneKw: 19800,
    specialStateSubsidyCap: 85800,
    specialStateGhsSubsidyPerKw: 19800,
    minElevatedClearanceFt: 8,
    deemedApprovalMaxKw: 10,
  },
  financing: {
    defaultInterestRatePct: 7,
    defaultDownPaymentPct: 10,
    defaultPaymentMode: "upfront", // 'upfront' | 'loan'
  },
};

export const SYSTEM_LABELS = {
  ongrid: "On-grid",
  ongrid_basic_backup: "Semi-hybrid (1100VA)",
  ongrid_standard_backup: "Semi-hybrid (2100VA)",
  hybrid: "Hybrid",
  offgrid: "Off-grid with grid charging",
};

export const PANEL_LABELS = {
  dcr: "DCR Mono PERC",
  nonDcr: "Non-DCR Mono PERC",
  mono_bifacial: "Mono Bifacial",
  dcr_bifacial: "DCR Mono Bifacial",
  nondcr_bifacial: "Non-DCR Mono Bifacial",
  topcon_bifacial: "TOPCon Bifacial",
  dcr_topcon: "DCR TOPCon",
  poly: "Polycrystalline",
};

export const STRUCTURE_LABELS = {
  hotDip: "Hot-dip galvanized elevated (≥ 8 ft clearance)",
  galvalume: "Galvalume (Rooftop / Terrace)",
  gpPurlin: "GP purlin (Rooftop / Balcony)",
  ground: "Ground-mounted (Ineligible for MNRE CFA)",
};

export function getPanelSpecificationText(panelType, customSpec, panelWp = 550, panelMake = "") {
  if (customSpec && typeof customSpec === "string" && customSpec.trim()) {
    return customSpec.trim();
  }
  const wp = panelWp || 550;
  const p = (panelType || "").toLowerCase();
  const prefix = (panelMake && typeof panelMake === "string" && panelMake.trim())
    ? panelMake.trim()
    : "Tier-1";

  if (p === "dcr_bifacial") {
    return `${prefix} DCR Mono Bifacial Glass-to-Glass (${wp} Wp)`;
  }
  if (p === "mono_bifacial" || p === "nondcr_bifacial") {
    return `${prefix} Mono Bifacial (Non-DCR, ${wp} Wp)`;
  }
  if (p === "dcr_topcon") {
    return `${prefix} DCR N-Type TOPCon Bifacial (${wp} Wp)`;
  }
  if (p === "topcon_bifacial") {
    return `${prefix} N-Type TOPCon Bifacial (Non-DCR, ${wp} Wp)`;
  }
  if (p === "poly") {
    return `${prefix} Multi-Crystalline / Polycrystalline (${wp < 400 ? wp : 335} Wp)`;
  }
  if (p === "nondcr" || p === "non_dcr") {
    return `${prefix} Non-DCR Mono PERC (${wp} Wp)`;
  }
  if (p === "dcr") {
    return `${prefix} DCR Mono PERC / TOPCon (${wp} Wp)`;
  }
  return `${prefix} Mono PERC / TOPCon (${wp} Wp)`;
}

export const GROUP_ENTITIES = {
  groupName: "Cnergy Group",
  aditya: {
    name: "Aditya Cnergy",
    type: "Partnership Firm",
    role: "Execution, payments, banking & loans",
    gstin: "27ABSFM7400P1ZJ",
  },
  datlion: {
    name: "Datlion Cnergy Pvt. Ltd.",
    type: "Private Limited Company",
    role: "Subsidies, MNRE, DISCOM docs & legal agreements",
  },
  summaryLine:
    "Under Cnergy Group, Aditya Cnergy (partnership firm) handles execution, payments, banking & loans, while Datlion Cnergy Pvt. Ltd. handles subsidies, MNRE registrations, DISCOM docs & legal agreements. Together, both execute your solar order.",
};

export const PAYMENT_BANK_DETAILS = {
  bankName: "HDFC",
  accountNumber: "50200128113112",
  ifscCode: "HDFC0001115",
  accountHolder: "ADITYA CNERGY",
};

export const DEFAULT_PARTNER_COMPANY = {
  id: "default_aditya_cnergy",
  name: "Aditya Cnergy",
  groupHeading: "CNERGY GROUP",
  entityType: "Partnership Firm",
  role: "Execution, payments, banking & loans",
  gstin: "27ABSFM7400P1ZJ",
  address: "No. 45/1/2, Gharkul Lawns, D P Road, Karve Nagar, Pune",
  email: "adityacnergy.p@gmail.com",
  phone: "+91 8956340980",
  bankName: PAYMENT_BANK_DETAILS.bankName,
  accountHolder: PAYMENT_BANK_DETAILS.accountHolder,
  accountNumber: PAYMENT_BANK_DETAILS.accountNumber,
  ifscCode: PAYMENT_BANK_DETAILS.ifscCode,
  stampUrl: "https://supabase.cnergy.co.in/storage/v1/object/public/Logo/AC_stamp.png",
  isDefault: true,
};

/**
 * Resolve an active partner company (defaulting to Aditya Cnergy / CNERGY GROUP).
 * Returns normalized display strings for headers, cards, terms, bank blocks, stamps, and footers.
 */
export function resolvePartnerCompany(rawPartner = null) {
  const isCustom = Boolean(
    rawPartner &&
    typeof rawPartner === "object" &&
    !rawPartner.isDefault &&
    rawPartner.id !== DEFAULT_PARTNER_COMPANY.id &&
    String(rawPartner.name || "").trim().length > 0
  );

  if (!isCustom) {
    const p = DEFAULT_PARTNER_COMPANY;
    return {
      ...p,
      isDefault: true,
      mainHeading: "CNERGY GROUP",
      subHeading: "ADITYA CNERGY & DATLION CNERGY PVT. LTD.",
      issuedByLabel: "ISSUED BY (CNERGY GROUP)",
      proposalFromLabel: "PROPOSAL FROM (CNERGY GROUP):",
      groupClauseName: "Cnergy Group",
      footerSubLine: "Aditya Cnergy & Datlion Cnergy Pvt. Ltd. | Pune",
      combinedEmail: `${p.email} | datlioncnergy@gmail.com`,
      roleLine: `${p.name} (${p.entityType}): ${p.role}.`,
      summaryLine: GROUP_ENTITIES.summaryLine,
      stampLabel: `For ${p.name}`,
      stampPendingLabel: "AC Stamp Pending",
      bankDetails: {
        bankName: p.bankName,
        accountHolder: p.accountHolder,
        accountNumber: p.accountNumber,
        ifscCode: p.ifscCode,
      },
    };
  }

  const name = String(rawPartner.name || "").trim();
  const entityType = String(rawPartner.entityType || "Partner Company").trim();
  const role = String(rawPartner.role || "Execution, payments, banking & loans").trim();
  const email = String(rawPartner.email || "").trim();
  const bankName = String(rawPartner.bankName || "").trim();
  const accountHolder = String(rawPartner.accountHolder || name.toUpperCase()).trim();
  const accountNumber = String(rawPartner.accountNumber || "").trim();
  const ifscCode = String(rawPartner.ifscCode || "").trim();
  const mainHeading = name.toUpperCase();

  return {
    id: String(rawPartner.id || `partner_${name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`),
    name,
    groupHeading: mainHeading,
    entityType,
    role,
    gstin: String(rawPartner.gstin || "").trim(),
    address: String(rawPartner.address || "").trim(),
    email,
    phone: String(rawPartner.phone || "+91 8956340980").trim(),
    bankName,
    accountHolder,
    accountNumber,
    ifscCode,
    stampUrl: String(rawPartner.stampUrl || "").trim(),
    isDefault: false,
    mainHeading,
    subHeading: `${mainHeading} & DATLION CNERGY PVT. LTD.`,
    issuedByLabel: `ISSUED BY (${mainHeading})`,
    proposalFromLabel: `PROPOSAL FROM (${mainHeading}):`,
    groupClauseName: name,
    footerSubLine: `${name} & Datlion Cnergy Pvt. Ltd. | Pune`,
    combinedEmail: email ? `${email} | datlioncnergy@gmail.com` : "datlioncnergy@gmail.com",
    roleLine: `${name} (${entityType}): ${role}.`,
    summaryLine: `${name} (${entityType.toLowerCase()}) handles ${role.toLowerCase()}, while Datlion Cnergy Pvt. Ltd. handles subsidies, MNRE registrations, DISCOM docs & legal agreements. Together, both execute your solar order.`,
    stampLabel: `For ${name}`,
    stampPendingLabel: "Partner Stamp",
    bankDetails: {
      bankName,
      accountHolder,
      accountNumber,
      ifscCode,
    },
  };
}

export const PAYMENT_SCHEDULE_PHASES = [
  { phase: "Phase 1", pct: 30, description: "Advance" },
  { phase: "Phase 2", pct: 60, description: "After Installation" },
  { phase: "Phase 3", pct: 10, description: "After Commissioning" },
];

export function calculatePaymentSchedule(totalAmount = 0) {
  const total = Math.max(0, Math.round(Number(totalAmount) || 0));
  const phase1 = Math.round(total * 0.30);
  const phase2 = Math.round(total * 0.60);
  const phase3 = Math.max(0, total - phase1 - phase2);
  return [
    { ...PAYMENT_SCHEDULE_PHASES[0], amount: phase1 },
    { ...PAYMENT_SCHEDULE_PHASES[1], amount: phase2 },
    { ...PAYMENT_SCHEDULE_PHASES[2], amount: phase3 },
  ];
}

/**
 * Build proposal-facing Financial Breakup rows with the margin distributed
 * equally across all active (non-zero) component headers.
 * Never exposes a separate margin line; sum(rows) === taxableAmount exactly,
 * and taxableAmount + gst === totalGross.
 */
export function buildDistributedFinancialBreakup(costBreakup = {}, totalPreSubsidy = 0) {
  const cb = costBreakup && typeof costBreakup === "object" ? costBreakup : {};
  const candidates = [
    { label: "Solar Panels (PV Modules)", base: Math.round(Number(cb.panels) || 0) },
    { label: "Mounting Structure", base: Math.round(Number(cb.structure) || 0) },
    { label: "Solar Inverter", base: Math.round(Number(cb.inverter) || 0) },
    { label: "Backup Inverter", base: Math.round(Number(cb.backupInverter) || 0) },
    { label: "Battery Storage", base: Math.round(Number(cb.battery) || 0) },
    { label: "Safety & Earthing", base: Math.round(Number(cb.safetyAndEarthing) || 0) },
    { label: "Wiring (excl. AC/DC Cable)", base: Math.round(Number(cb.wiringExcludingCable ?? cb.wiring) || 0) },
    {
      label: cb.includeCabling
        ? `AC & DC Solar Cabling (AC ${cb.acCableLengthM || 0}m / DC ${cb.dcCableLengthM || 0}m)`
        : "AC & DC Solar Cabling",
      base: cb.includeCabling ? Math.round(Number(cb.cabling) || 0) : 0,
    },
    { label: "Installation & Commissioning", base: Math.round(Number(cb.installation) || 0) },
    { label: "Design, Consultancy & Liaisoning", base: Math.round(Number(cb.consultancy) || 0) },
    { label: "Transport & Logistics", base: Math.round(Number(cb.transport) || 0) },
    { label: "Contingency Allowance", base: Math.round(Number(cb.contingency) || 0) },
  ].filter((item) => item.base > 0);

  const totalGross = Math.round(Number(totalPreSubsidy) || Number(cb.totalBuildingGrossCost) || 0);
  const taxableAmount = Math.round(Number(cb.taxableAmount) || (totalGross > 0 ? totalGross / 1.089 : 0));
  const gst = totalGross > 0
    ? Math.max(0, totalGross - taxableAmount)
    : Math.round(Number(cb.gst) || 0);
  const effectiveGstRate = Number(cb.effectiveGstRate) || 8.9;

  if (candidates.length === 0) {
    return { rows: [], taxableAmount, gst, effectiveGstRate, totalGross, marginDistributed: 0 };
  }

  const baseSum = candidates.reduce((s, it) => s + it.base, 0);
  const totalPool = taxableAmount - baseSum;
  const perHeaderShare = Math.floor(totalPool / candidates.length);
  const remainder = totalPool - perHeaderShare * candidates.length;

  const rows = candidates.map((item, idx) => ({
    label: item.label,
    amount: Math.max(0, item.base + perHeaderShare + (idx === candidates.length - 1 ? remainder : 0)),
  }));

  const sumRows = rows.reduce((s, r) => s + r.amount, 0);
  if (sumRows !== taxableAmount && rows.length > 0) {
    rows[rows.length - 1].amount = Math.max(0, rows[rows.length - 1].amount + (taxableAmount - sumRows));
  }

  return {
    rows,
    taxableAmount,
    gst,
    effectiveGstRate,
    totalGross: totalGross > 0 ? totalGross : (taxableAmount + gst),
    marginDistributed: Math.round(Number(cb.margin) || Math.max(0, totalPool)),
  };
}

