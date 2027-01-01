import { DEFAULT_CONFIG, TARIFF_PROFILES, PANEL_LABELS, STRUCTURE_LABELS, SYSTEM_LABELS, getPanelSpecificationText, INVERTER_PRICE_CATALOG, findPanelMakePreset, calculatePaymentSchedule, DEFAULT_PARTNER_COMPANY, resolvePartnerCompany } from "./config.js";
import { calculateEstimate, calculateSolarFinancing, getPanelConfigurations, calculateSingleMeterSubsidy, distributeCapacityAcrossMeters, calculateLifetimeSavings, calculatePerformanceFactor, findInverterForCapacity, calculatePanelTierOptions, getPanelTierRate, getPanelTierWp, normalizePanelCategory } from "./calculator.js";
import { buildLoanScheduleSummary } from "./loanEngine.js";
import { parseMsebBillFile, parseMultipleMsebBillFiles, mapCategory } from "./billParser.js";
import { isSupportedBillFile } from "./ocrExtractor.js";
import { drawPanelArray, initRooftopCAD, getActiveRooftopCAD } from "./panelDiagram.js";
import { openPdfSampleView, initPdfSampleView, runProposalQualityChecks, openPdfQualityCheckDialog } from "./pdfSampleView.js";
import {
  calculateBuildingLedger,
  generateBuildingCSVTemplate,
  parseBuildingCSV,
  exportBuildingToCSV,
  buildSingleCustomerEstimateForFlat,
  getRecommendedPanelsForFlat,
  FLAT_COLOR_PALETTE
} from "./multiCustomerManager.js";
import {
  CLONED_APP_USERS,
  CRM_STATUS_MAP,
  SAMPLE_CRM_LEADS,
  authenticateInternalUser,
  fetchCrmLeads,
  getLastCrmSyncStatus,
  pushUnsyncedLocalLeadsToServer,
  getLeadSubsidyFlag,
  setLeadSubsidyFlag,
  saveCrmLeadLocallyAndRemote,
  addNoteToLead,
  deleteCrmLeadById,
  syncSavedCustomersWithLeads,
  syncCustomerDataToSavedProposals
} from "./crm.js";
import {
  buildLeadDocumentFlats,
  buildDocumentTrackerIframeHtml
} from "./documentTrackerView.js";
import { checkLeadPaymentsComplete, isResidentialMeterCategory } from "./documentCatalog.js";
import {
  DCR_DEFAULTS,
  formatDottedDate,
  formatDashedDate,
  parseBulkSerials,
  computeTotalModuleKw,
  formatPlantKw,
  buildDcrDeclarationHtml,
  buildDcrDeclarationPdf,
  loadCompactImageDataUrl,
} from "./dcrDeclarationGenerator.js";
import {
  formatIndianRupeesPlain,
  calculateQuotation306010,
  buildQuotationDocHtml,
  buildQuotationDocPdf,
} from "./quotationDocGenerator.js";
import {
  AGREEMENT_DEFAULTS,
  getTodayAgreementDateParts,
  buildVendorAgreementHtml,
  buildVendorAgreementPdf,
} from "./vendorAgreementGenerator.js";
import { extractProposalSpecsForDocument } from "./proposalDocSpecs.js";
import {
  WCR_DEFAULTS,
  buildWorkCompletionReportHtml,
  buildWorkCompletionReportPdf,
} from "./workCompletionReportGenerator.js";
import {
  IRE_DEFAULTS,
  buildInstallationReportHtml,
  buildInstallationReportPdf,
} from "./installationReportGenerator.js";
import {
  ANNX2_DEFAULTS,
  defaultRegistrationFeeText,
  buildAnnexure2Html,
  buildAnnexure2Pdf,
} from "./annexure2AppGenerator.js";

const INTERNAL_PASSPHRASE_KEY = "puneSolarInternalPassphrase";
let pendingNewProposalBill = null;

const $ = (id) => document.getElementById(id);

const state = {
  internalUnlocked: false,
  userMode: "customer", // "customer" | "internal"
  currentUser: null,
  activeTab: "system",
  activeWorkspaceTab: "sizing",
  activeSidebarCategory: "contact",
  activeSidebarSubFilter: "all",
  extractedBill: null,
  ongridBackup: "none",
  selectedSystemIndex: null,
  meteringMode: "single",
  meters: [],
  allocationStrategy: "proportional",
  currentProposalId: null,
  currentServerId: null,
  currentProposalSerialNo: null,
  panelSpec: "",
  panelSpecCustom: "",
  isCustomPanelSpec: false,
  selectedPanelCategory: "C",
  proposalMode: "single", // "single" | "multi_building"
  buildingConfig: {
    buildingName: "Shivaji Heights Co-op Housing Society",
    buildingAddress: "Baner, Pune, Maharashtra - 411045",
    roofArea: 2000,
    panelMake: "Tier-1 Mono PERC DCR",
    panelType: "dcr",
    panelRate: 28,
    panelWp: 550,
    structureType: "hotDip",
    loanRate: 7.0,
    loanUpfront: 10
  },
  buildingFlats: [
    { id: "flat-1", flatNo: "101", customerName: "Rahul Sharma", sanctionedLoad: 5, category: "LT-I", phase: "1-phase", monthlyUnits: 450, monthlyBill: 5200, loanMode: true },
    { id: "flat-2", flatNo: "102", customerName: "Priya Deshmukh", sanctionedLoad: 4, category: "LT-I", phase: "1-phase", monthlyUnits: 380, monthlyBill: 4350, loanMode: true },
    { id: "flat-3", flatNo: "201", customerName: "Amit Kulkarni", sanctionedLoad: 6, category: "LT-I", phase: "3-phase", monthlyUnits: 620, monthlyBill: 7400, loanMode: false },
    { id: "flat-4", flatNo: "202", customerName: "Sunita Patil", sanctionedLoad: 3, category: "LT-I", phase: "1-phase", monthlyUnits: 290, monthlyBill: 3100, loanMode: true },
  ],
  buildingData: null,
  billBreakdownManualOverride: false,
  loanSimMode: "auto",
};

if (typeof window !== "undefined") {
  window.appState = state;
  window.openPdfSampleView = openPdfSampleView;
}

const ASSUMPTION_IDS = [
  "panelType", "structureType", "capacityOverride", "inverterOverride", "inverterModelOverride", "batteryOverride", "backupLoad", "backupHours",
  "tierADcrRate", "tierANonDcrRate", "tierBDcrRate", "tierBNonDcrRate", "panelDcrRate", "panelNonDcrRate", "batteryRate", "inverterPriceTier",
  "hotDipStructureRate", "galvalumeStructureRate", "gpPurlinStructureRate", "wiringRate", "acCableRate", "dcRedCableRate", "dcBlackCableRate", "installationRate", "consultancyRate", "transportCost",
  "contingencyRate", "marginRate",
  "panelWp", "ratesPanelWp", "panelEfficiency",
  "dailyGeneration", "shadingLoss", "orientationLoss", "systemLoss", "degradationRate", "batteryDod", "inverterEfficiency", "selfConsumptionPct",
  "savingsMethod", "fixedCharge", "electricityDuty", "tariffEscalation",
  "slabRate1", "slabRate2", "slabRate3", "slabRate4",
  "internalPaymentMode", "internalLoanInterestRate", "internalLoanAmount", "internalLoanMonthlyEmi", "internalLoanTenureMonths"
];

const PRESETS_STORAGE_KEY = "solar_calculator_presets";

const ids = [
  "customerName",
  "mobileNumber",
  "emailAddress",
  "internalCustomerName",
  "internalMobileNumber",
  "internalEmailAddress",
  "monthlyUnits",
  "monthlyBill",
  "roofArea",
  "sanctionedLoad",
  "consumerCategory",
  "connectionPhase",
  "numFlats",
  "currentPf",
  "peakHourUsagePct",
  "goal",
  "coordinates",
  "tiltAngle",
  "orientationDir",
  "backupNeeded",
  "customerView",
  "paymentMode",
  "internalPaymentMode",
  "loanAmount",
  "internalLoanAmount",
  "loanInterestRate",
  "internalLoanInterestRate",
  "loanMonthlyEmi",
  "internalLoanMonthlyEmi",
  "internalLoanTenureMonths",
  "loanDownPaymentPct",
  "hideFinancing",
  "hideBankDetails",
  "hideDcLogo",
  "panelType",
  "panelMake",
  "panelRate",
  "structureType",
  "isSpecialCategoryState",
  "individualResidentCfaKw",
  "subsidyCategory",
  "capacityOverride",
  "inverterOverride",
  "inverterModelOverride",
  "batteryOverride",
  "backupLoad",
  "backupHours",
  "billFixedCharges",
  "billEnergyCharges",
  "billElectricityDuty",
  "tierADcrRate",
  "tierANonDcrRate",
  "tierBDcrRate",
  "tierBNonDcrRate",
  "panelDcrRate",
  "panelNonDcrRate",
  "batteryRate",
  "hotDipStructureRate",
  "galvalumeStructureRate",
  "gpPurlinStructureRate",
  "wiringRate",
  "acCableRate",
  "dcRedCableRate",
  "dcBlackCableRate",
  "includeCabling",
  "acCableLength",
  "dcCableLength",
  "installationRate",
  "consultancyRate",
  "transportCost",
  "contingencyRate",
  "marginRate",
  "panelWp",
  "ratesPanelWp",
  "panelEfficiency",
  "dailyGeneration",

  "shadingLoss",
  "orientationLoss",
  "systemLoss",
  "degradationRate",
  "batteryDod",
  "inverterEfficiency",
  "selfConsumptionPct",
  "savingsMethod",
  "fixedCharge",
  "electricityDuty",
  "tariffEscalation",
  "slabRate1",
  "slabRate2",
  "slabRate3",
  "slabRate4",
];

function numberValue(id) {
  const el = $(id);
  if (!el) return 0;
  const value = parseFloat(el.value);
  return Number.isFinite(value) ? value : 0;
}

function money(value) {
  return `Rs ${Math.round(value).toLocaleString("en-IN")}`;
}

function units(value) {
  return `${Math.round(value).toLocaleString("en-IN")} units`;
}

function years(value) {
  return Number.isFinite(value) ? `${value.toFixed(1)} yrs` : "Review";
}

function plainValue(value, suffix = "") {
  if (value === null || value === undefined || value === "") return "-";
  return `${value}${suffix}`;
}

const round = (val, decimals = 2) => Number(Math.round(Number(val + "e" + decimals)) + "e-" + decimals);

/**
 * Calculates Indian Financial Year string (e.g., '2026-27') from a date.
 * Fiscal year runs from April 1 to March 31.
 * @param {Date|string|number} [date=new Date()]
 * @returns {string} Financial Year string (e.g. '2026-27')
 */
export function getFinancialYear(date = new Date()) {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = d.getMonth(); // 0 = Jan, 2 = Mar, 3 = Apr
  if (month >= 3) {
    const nextYearTwoDigits = ((year + 1) % 100).toString().padStart(2, "0");
    return `${year}-${nextYearTwoDigits}`;
  } else {
    const curYearTwoDigits = (year % 100).toString().padStart(2, "0");
    return `${year - 1}-${curYearTwoDigits}`;
  }
}

/**
 * Computes the next auto-incrementing proposal serial number in format:
 * DC/{Financial_Year}/PROP-{Number} (starting at 1140, counts up sequentially).
 * Scans provided proposals array, local storage, and server proposals.
 * @param {Array} [existingProposals=null] Optional array of existing proposals to scan
 * @param {Date|string|number} [date=new Date()]
 * @returns {string} e.g. 'DC/2026-27/PROP-1140'
 */
export function getNextProposalSerialNo(existingProposals = null, date = new Date()) {
  const fy = getFinancialYear(date);
  const allProposals = [];

  if (Array.isArray(existingProposals)) {
    allProposals.push(...existingProposals);
  } else {
    // 1. Gather from localStorage
    if (typeof localStorage !== "undefined") {
      try {
        const raw = localStorage.getItem("solar_saved_proposals");
        if (raw) {
          const list = JSON.parse(raw);
          if (Array.isArray(list)) allProposals.push(...list);
        }
      } catch (_) {}
      try {
        const lastRaw = localStorage.getItem("solar_proposal_last_saved");
        if (lastRaw) {
          const lastSaved = JSON.parse(lastRaw);
          if (lastSaved) allProposals.push(lastSaved);
        }
      } catch (_) {}
    }
    // 2. Gather from server proposal cache if available
    if (typeof window !== "undefined" && Array.isArray(window._currentServerProposals)) {
      allProposals.push(...window._currentServerProposals);
    }
  }

  // Regex to match DC/{fy}/PROP-{number} or DC-{fy}-PROP-{number}
  const prefixRegex = new RegExp(`^DC[/-]${fy}[/-]PROP-(\\d+)$`, "i");

  // Starting anchor: 1139 so the first newly generated proposal is 1140
  let maxNum = 1139;

  allProposals.forEach(p => {
    if (!p) return;
    const candidates = [
      p.proposalSerialNo,
      p.proposal_serial_no,
      p.serialNo,
      p.stateData?.reportDisplay?.proposalSerialNo,
      p.state_data?.reportDisplay?.proposalSerialNo,
      p.stateData?.input?.proposalSerialNo,
      p.state_data?.input?.proposalSerialNo,
      p.stateData?.formValues?.proposalSerialNo,
      p.state_data?.formValues?.proposalSerialNo,
    ];
    candidates.forEach(cand => {
      if (typeof cand === "string") {
        const trimmed = cand.trim();
        const otherFyMatch = trimmed.match(/^DC[/-](\d{4}-\d{2})[/-]/i);
        if (otherFyMatch && otherFyMatch[1] !== fy) {
          // Explicitly belongs to a different financial year
          return;
        }
        let num = null;
        const mFy = trimmed.match(prefixRegex);
        if (mFy && mFy[1]) {
          num = parseInt(mFy[1], 10);
        } else {
          const mGeneric = trimmed.match(/PROP-(\d+)/i) || trimmed.match(/^(\d{3,})$/);
          if (mGeneric && mGeneric[1]) {
            num = parseInt(mGeneric[1], 10);
          }
        }
        if (num !== null && !isNaN(num) && num > maxNum) {
          maxNum = num;
        }
      }
    });
  });

  return `DC/${fy}/PROP-${maxNum + 1}`;
}

function readInput() {
  const safeStr = (id) => { const el = $(id); return el ? el.value.trim() : ""; };
  const safeChecked = (id) => { const el = $(id); return el ? el.checked : false; };

  const isMulti = state.meteringMode === "multi" && state.meters.length > 0;
  const multiUnits = isMulti ? state.meters.reduce((s, m) => s + (Number(m.monthlyUnits) || 0), 0) : 0;
  const multiBill = isMulti ? state.meters.reduce((s, m) => s + (Number(m.monthlyBill) || 0), 0) : 0;
  const multiLoad = isMulti ? state.meters.reduce((s, m) => s + (Number(m.sanctionedLoad) || 0), 0) : 0;

  return {
    customerName: safeStr("customerName") || safeStr("internalCustomerName"),
    mobileNumber: safeStr("mobileNumber") || safeStr("internalMobileNumber"),
    emailAddress: safeStr("emailAddress") || safeStr("internalEmailAddress"),
    customerAddress: safeStr("customerAddress") || "Pune, Maharashtra",
    proposalSerialNo: safeStr("proposalSerialNo") || getNextProposalSerialNo(),
    monthlyUnits: isMulti ? multiUnits : numberValue("monthlyUnits"),
    monthlyBill: isMulti ? multiBill : numberValue("monthlyBill"),
    roofArea: numberValue("roofArea"),
    sanctionedLoad: isMulti ? multiLoad : numberValue("sanctionedLoad"),
    consumerCategory: safeStr("consumerCategory") || "LT-I",
    connectionPhase: safeStr("connectionPhase") || "1-phase",
    numFlats: isMulti ? state.meters.length : numberValue("numFlats"),
    meters: isMulti ? state.meters : null,
    meteringMode: state.meteringMode,
    allocationStrategy: state.allocationStrategy || "proportional",
    currentPf: numberValue("currentPf") || null,
    improvedPf: 0.97,  // Smart inverters typically bring PF to 0.97+
    peakHourUsagePct: numberValue("peakHourUsagePct") || 30,
    goal: safeStr("goal"),
    coordinates: safeStr("coordinates"),
    tiltAngle: safeStr("tiltAngle") !== "" ? numberValue("tiltAngle") : null,
    orientationDir: safeStr("orientationDir"),
    optimizationStrategy: safeStr("optimizationStrategy") || "optimum",
    extractedPeakUnits: state.extractedBill?.fields?.peakUnitsKwh || null,
    charges: (state.extractedBill?.charges && Array.isArray(state.extractedBill.charges) && state.extractedBill.charges.length > 0)
      ? state.extractedBill.charges
      : null,
    backupNeeded: true,
    customerView: false,
    panelType: safeStr("panelType") || "dcr",
    panelMake: safeStr("panelMake") || "",
    panelRate: numberValue("panelRate") || null,
    selectedPanelCategory: normalizePanelCategory(state.selectedPanelCategory || $("selectedPanelCategory")?.value || "C"),
    panelWp: numberValue("panelWp") || 550,
    panelSpec: state.panelSpec || "",
    panelSpecCustom: state.panelSpecCustom || "",
    subsidyCategory: safeStr("subsidyCategory"),
    isSpecialCategoryState: Boolean($("isSpecialCategoryState")?.checked),
    individualResidentCfaKw: numberValue("individualResidentCfaKw") || 0,
    structureType: safeStr("structureType"),
    capacityOverride: numberValue("capacityOverride"),
    inverterOverride: numberValue("inverterOverride"),
    inverterModelOverride: $("inverterModelOverride")?.value || "auto",
    billFixedCharges: state.billBreakdownManualOverride && $("billFixedCharges") && $("billFixedCharges").value !== "" ? numberValue("billFixedCharges") : null,
    billEnergyCharges: state.billBreakdownManualOverride && $("billEnergyCharges") && $("billEnergyCharges").value !== "" ? numberValue("billEnergyCharges") : null,
    billElectricityDuty: state.billBreakdownManualOverride && $("billElectricityDuty") && $("billElectricityDuty").value !== "" ? numberValue("billElectricityDuty") : null,
    costOverrides: state.costOverrides || {},
    includeCabling: safeChecked("includeCabling"),
    acCableLengthM: Math.max(0, numberValue("acCableLength") || 0),
    dcCableLengthM: Math.max(0, numberValue("dcCableLength") || 0),
    batteryOverride: numberValue("batteryOverride"),
    backupLoadPercent: numberValue("backupLoad"),
    backupHours: numberValue("backupHours"),
    savingsMethod: safeStr("savingsMethod"),
    ongridBackup: state.ongridBackup,
    paymentMode: state.internalUnlocked
      ? (safeStr("internalPaymentMode") || safeStr("paymentMode") || "upfront")
      : (safeStr("paymentMode") || "upfront"),
    loanAmount: state.internalUnlocked
      ? (numberValue("internalLoanAmount") || numberValue("loanAmount"))
      : numberValue("loanAmount"),
    loanInterestRate: (() => {
      const primEl = state.internalUnlocked ? $("internalLoanInterestRate") : $("loanInterestRate");
      const altEl = state.internalUnlocked ? $("loanInterestRate") : $("internalLoanInterestRate");
      const raw = (primEl && primEl.value !== "")
        ? parseFloat(primEl.value)
        : ((altEl && altEl.value !== "") ? parseFloat(altEl.value) : NaN);
      return Number.isFinite(raw) ? raw : 7;
    })(),
    loanDownPaymentPct: (() => {
      const el = $("loanDownPaymentPct");
      const val = el ? parseFloat(el.value) : NaN;
      return Number.isFinite(val) ? val : 10;
    })(),
    loanMonthlyEmi: state.internalUnlocked
      ? (numberValue("internalLoanMonthlyEmi") || numberValue("loanMonthlyEmi"))
      : numberValue("loanMonthlyEmi"),
    loanTenureMonths: (() => {
      const intVal = numberValue("internalLoanTenureMonths");
      const custVal = numberValue("loanTenureMonths");
      return (state.internalUnlocked ? (intVal || custVal) : (custVal || intVal)) || 0;
    })(),
  };
}

function readConfig() {
  const category = ($("consumerCategory") ? $("consumerCategory").value : "LT-I") || "LT-I";
  const profile = TARIFF_PROFILES[category] || TARIFF_PROFILES["LT-I"];

  // Build slabs: use UI overrides if set, else fall back to profile defaults
  const profileSlabs = profile.slabs || DEFAULT_CONFIG.tariff.slabs;
  const slabs = [];
  for (let i = 0; i < profileSlabs.length; i++) {
    const uiRate = numberValue(`slabRate${i + 1}`);
    slabs.push({ upto: profileSlabs[i].upto, rate: uiRate || profileSlabs[i].rate });
  }
  // If profile has fewer than 4 slabs, pad remaining UI fields to 0
  if (slabs.length === 0) slabs.push({ upto: Infinity, rate: profileSlabs[0]?.rate || 5 });

  return {
    pricing: {
      panelRate: $("panelRate") && $("panelRate").value !== "" ? numberValue("panelRate") : null,
      tierADcrRatePerWp: $("tierADcrRate") && $("tierADcrRate").value !== "" ? numberValue("tierADcrRate") : DEFAULT_CONFIG.pricing.tierADcrRatePerWp,
      tierANonDcrRatePerWp: $("tierANonDcrRate") && $("tierANonDcrRate").value !== "" ? numberValue("tierANonDcrRate") : DEFAULT_CONFIG.pricing.tierANonDcrRatePerWp,
      tierBDcrRatePerWp: $("tierBDcrRate") && $("tierBDcrRate").value !== "" ? numberValue("tierBDcrRate") : DEFAULT_CONFIG.pricing.tierBDcrRatePerWp,
      tierBNonDcrRatePerWp: $("tierBNonDcrRate") && $("tierBNonDcrRate").value !== "" ? numberValue("tierBNonDcrRate") : DEFAULT_CONFIG.pricing.tierBNonDcrRatePerWp,
      panelDcrRatePerWp: $("panelDcrRate") && $("panelDcrRate").value !== "" ? numberValue("panelDcrRate") : DEFAULT_CONFIG.pricing.panelDcrRatePerWp,
      panelNonDcrRatePerWp: $("panelNonDcrRate") && $("panelNonDcrRate").value !== "" ? numberValue("panelNonDcrRate") : DEFAULT_CONFIG.pricing.panelNonDcrRatePerWp,
      tierCDcrRatePerWp: $("panelDcrRate") && $("panelDcrRate").value !== "" ? numberValue("panelDcrRate") : DEFAULT_CONFIG.pricing.tierCDcrRatePerWp,
      tierCNonDcrRatePerWp: $("panelNonDcrRate") && $("panelNonDcrRate").value !== "" ? numberValue("panelNonDcrRate") : DEFAULT_CONFIG.pricing.tierCNonDcrRatePerWp,
      tierAWp: $("tierAWp") && $("tierAWp").value !== "" && numberValue("tierAWp") > 0 ? numberValue("tierAWp") : DEFAULT_CONFIG.pricing.tierAWp,
      tierBWp: $("tierBWp") && $("tierBWp").value !== "" && numberValue("tierBWp") > 0 ? numberValue("tierBWp") : DEFAULT_CONFIG.pricing.tierBWp,
      tierCWp: $("tierCWp") && $("tierCWp").value !== "" && numberValue("tierCWp") > 0 ? numberValue("tierCWp") : DEFAULT_CONFIG.pricing.tierCWp,
      batteryRatePerWh: $("batteryRate") && $("batteryRate").value !== "" ? numberValue("batteryRate") : DEFAULT_CONFIG.pricing.batteryRatePerWh,
      structureRates: {
        hotDip: $("hotDipStructureRate") && $("hotDipStructureRate").value !== "" ? numberValue("hotDipStructureRate") : DEFAULT_CONFIG.pricing.structureRates.hotDip,
        galvalume: $("galvalumeStructureRate") && $("galvalumeStructureRate").value !== "" ? numberValue("galvalumeStructureRate") : DEFAULT_CONFIG.pricing.structureRates.galvalume,
        gpPurlin: $("gpPurlinStructureRate") && $("gpPurlinStructureRate").value !== "" ? numberValue("gpPurlinStructureRate") : DEFAULT_CONFIG.pricing.structureRates.gpPurlin,
      },
      wiringRatePerW: numberValue("wiringRate"),
      acCableRatePerM: $("acCableRate") && $("acCableRate").value !== "" ? numberValue("acCableRate") : DEFAULT_CONFIG.pricing.acCableRatePerM,
      dcRedCableRatePerM: $("dcRedCableRate") && $("dcRedCableRate").value !== "" ? numberValue("dcRedCableRate") : DEFAULT_CONFIG.pricing.dcRedCableRatePerM,
      dcBlackCableRatePerM: $("dcBlackCableRate") && $("dcBlackCableRate").value !== "" ? numberValue("dcBlackCableRate") : DEFAULT_CONFIG.pricing.dcBlackCableRatePerM,
      installationRatePerW: $("installationRate") && $("installationRate").value !== "" ? numberValue("installationRate") : DEFAULT_CONFIG.pricing.installationRatePerW,
      consultancyRatePerW: $("consultancyRate") && $("consultancyRate").value !== "" ? numberValue("consultancyRate") : DEFAULT_CONFIG.pricing.consultancyRatePerW,
      transportCost: $("transportCost") && $("transportCost").value !== "" ? Math.max(0, numberValue("transportCost")) : DEFAULT_CONFIG.pricing.transportCost,
      contingencyRate: $("contingencyRate") && $("contingencyRate").value !== "" ? numberValue("contingencyRate") : 0,
      marginRate: $("marginRate") && $("marginRate").value !== "" ? numberValue("marginRate") : 25,
      inverterPriceTier: $("inverterPriceTier") ? $("inverterPriceTier").value : (DEFAULT_CONFIG.pricing.inverterPriceTier || "price1"),
    },
    performance: {
      panelWp: numberValue("ratesPanelWp") || numberValue("panelWp") || 550,
      panelEfficiency: numberValue("panelEfficiency") || 21.5,
      dailyGenerationPerKw: numberValue("dailyGeneration"),

      shadingLoss: numberValue("shadingLoss"),
      orientationLoss: numberValue("orientationLoss"),
      systemLoss: numberValue("systemLoss"),
      degradationRate: numberValue("degradationRate"),
      batteryDod: numberValue("batteryDod"),
      inverterEfficiency: numberValue("inverterEfficiency"),
      selfConsumptionPct: numberValue("selfConsumptionPct") || 60,
    },
    tariff: {
      consumerCategory: category,
      fixedCharge: numberValue("fixedCharge") || (profile.fixedChargePerConn !== undefined ? profile.fixedChargePerConn : (profile.fixedChargePerKw * (numberValue("sanctionedLoad") || 5))),
      electricityDuty: numberValue("electricityDuty") || profile.dutyRate || 7,
      tariffEscalation: numberValue("tariffEscalation"),
      slabs,
    },
    policy: DEFAULT_CONFIG.policy,
  };
}

function getGoalReason(goal, option) {
  if (goal === "hybrid") {
    return "Prioritizes backup support while keeping solar savings visible.";
  }
  if (goal === "offgrid") {
    return "Fully independent system prioritizing complete grid independence.";
  }
  if (goal === "ongrid") {
    return "Prioritizes maximum ROI and lowest upfront cost.";
  }
  if (option.subsidy > 0) {
    return "Best payback among compared options with current subsidy assumptions.";
  }
  return "Best payback among compared options.";
}

function getOptionNotes(option, input) {
  const notes = [];

  if (option.systemType === "offgrid") {
    notes.push("Off-grid configurations are strictly ineligible for PM Surya Ghar CFA (₹0 subsidy per MNRE guidelines).");
  } else if (input.structureType === "ground" || input.mountingType === "ground") {
    notes.push("Ground-mounted systems are strictly ineligible for PM Surya Ghar CFA (₹0 subsidy per universal hard constraints; elevated or rooftop mounting required).");
  } else if (input.paymentMode === "resco") {
    notes.push("RESCO / third-party owned mode is excluded from PM Surya Ghar CFA (Capex mode only).");
  } else if (option.panelType === "dcr") {
    if (input.isSpecialCategoryState) {
      notes.push("Special Category State (+10% PM Surya Ghar CFA applied: max ₹85,800).");
    } else {
      notes.push("Subsidy shown only for compliant residential grid-connected 100% DCR ALMM systems.");
    }
  } else {
    notes.push("Non-DCR systems are strictly ineligible for PM Surya Ghar subsidy (100% DCR required).");
  }

  if (option.dcCapacityKw <= 10) {
    notes.push("⚡ Deemed grid feasibility approval (system capacity ≤ 10 kW per MNRE guidelines).");
  }

  if (input.structureType === "hotDip") {
    notes.push("Elevated structure complies with ≥ 8 ft minimum ground clearance at lowest point per MNRE CFA rules.");
  }

  if (option.systemType === "hybrid") {
    notes.push("Battery cost is not subsidized; subsidy is considered only on eligible solar capacity.");
  }

  if (option.batteryCapacityKwh > 0) {
    notes.push(`Estimated battery backup: ${option.batteryCapacityKwh} kWh for about ${input.backupHours} hours at ${input.backupLoadPercent}% load.`);
  }

  notes.push("Fixed charges and minimum charges may remain even after solar installation.");
  notes.push("All values are estimates for consultation and should be reviewed before quotation.");

  return notes;
}

function renderComparison(options, recommended) {
  const input = readInput();
  const isLoan = input.paymentMode === "loan";

  $("comparisonRows").innerHTML = options
    .map((option, index) => {
      const isSelected = state.selectedSystemIndex !== null 
        ? state.selectedSystemIndex === index 
        : option.systemType === recommended.systemType;
        
      const selectedClass = isSelected ? "selected-row" : "";
      
      let systemCell = SYSTEM_LABELS[option.systemType] || SYSTEM_LABELS[option.systemType.split('_')[0]];
      
      if (option.systemType === "ongrid" || option.systemType === "ongrid_basic_backup" || option.systemType === "ongrid_standard_backup") {
        const cat = $("consumerCategory")?.value || "LT-I";
        if (cat.startsWith("LT-I")) {
          systemCell = `
            <select class="table-select system-select" onclick="event.stopPropagation()">
              <option value="none" ${state.ongridBackup === 'none' ? 'selected' : ''}>On-grid</option>
              <option value="basic" ${state.ongridBackup === 'basic' ? 'selected' : ''}>Semi-hybrid (1100VA)</option>
              <option value="standard" ${state.ongridBackup === 'standard' ? 'selected' : ''}>Semi-hybrid (2100VA)</option>
            </select>
          `;
        } else {
          systemCell = "On-grid";
        }
      }

      const costDisplay = isLoan && option.financing
        ? `${money(option.netCost)}<br><small style="color:var(--brand-green);font-weight:600;">EMI: ${money(option.financing.monthlyEmi)}/mo</small>`
        : money(option.netCost);

      const savingsDisplay = isLoan && option.financing
        ? `${money(option.financing.monthlyEmi)}<br><small style="color:var(--text-muted);">(EMI)</small>`
        : money(option.monthlySavings);

      const paybackDisplay = isLoan && option.financing
        ? `<span title="Loan Payoff: ${option.financing.tenureFormatted}">${option.financing.tenureFormatted}</span>`
        : years(option.paybackYears);

      return `
        <tr class="${selectedClass}" style="cursor: pointer;" data-index="${index}">
          <td style="text-align: center;"><input type="radio" name="systemSelection" ${isSelected ? 'checked' : ''} style="cursor: pointer;" onclick="event.stopPropagation(); this.closest('tr').click();"></td>
          <td>${systemCell}</td>
          <td>${PANEL_LABELS[option.panelType]}</td>
          <td>${option.inverterCapacityKw} kW</td>
          <td>${option.batteryCapacityKwh > 0 ? option.batteryCapacityKwh + ' kWh' : '—'}</td>
          <td>${costDisplay}</td>
          <td class="subsidy-col">${money(option.subsidy)}</td>
          <td>${savingsDisplay}</td>
          <td class="payback-col">${paybackDisplay}</td>
        </tr>
      `;
    })
    .join("");

  document.querySelectorAll(".system-select").forEach(select => {
    select.addEventListener("change", (e) => {
      state.ongridBackup = e.target.value;
      render();
    });
  });

  document.querySelectorAll("#comparisonRows tr").forEach(row => {
    row.addEventListener("click", () => {
      state.selectedSystemIndex = parseInt(row.dataset.index, 10);
      render();
    });
  });
}

function getMultiFlatInverterList(option) {
  if (option?.inverterSelection?.isSeparateFlatInverters && Array.isArray(option.inverterSelection.perMeterInverters)) {
    return option.inverterSelection.perMeterInverters.map((it, idx) => ({
      flatLabel: it.label || `Flat ${idx + 1}`,
      allocatedKw: Number(it.allocatedKw) || 0,
      modelName: it.inverter?.modelName || "Grid-Tied Inverter",
      phase: it.inverter?.phase || "1-phase",
      ratingKw: it.inverter?.ratingKw || 0,
      cost: Number(it.inverter?.cost) || 0,
    }));
  }
  if (state.proposalMode === "multi_building" && Array.isArray(state.buildingData?.flatLedger) && state.buildingData.flatLedger.length > 1) {
    return state.buildingData.flatLedger.map((f, idx) => ({
      flatLabel: `${f.flatNo || `Flat ${idx + 1}`}${f.customerName ? ` (${f.customerName})` : ""}`,
      allocatedKw: Number(f.allocatedKw) || 0,
      modelName: f.inverterModel || "Grid-Tied Inverter",
      phase: f.inverterPhase || f.phase || "1-phase",
      ratingKw: f.inverterRatingKw || 0,
      cost: Number(f.inverterCost) || 0,
    }));
  }
  if (Array.isArray(option?.meterBreakdown) && option.meterBreakdown.length > 1) {
    return option.meterBreakdown.map((m, idx) => ({
      flatLabel: m.label || m.consumerName || `Flat ${idx + 1}`,
      allocatedKw: Number(m.allocatedKw) || 0,
      modelName: m.inverterModel || "Grid-Tied Inverter",
      phase: m.inverterPhase || m.phase || "1-phase",
      ratingKw: m.inverterRatingKw || 0,
      cost: Number(m.inverterCost) || 0,
    }));
  }
  return [];
}

function renderBreakup(option, input, customerView, config) {
  const isInternal = state.internalUnlocked;
  const sysType = option.systemType;
  const isBuildingMode = state.proposalMode === "multi_building" && Boolean(state.buildingData?.summary);
  const bSummary = isBuildingMode ? state.buildingData.summary : null;

  const displayTotalPreSubsidy = isBuildingMode && bSummary ? bSummary.totalBuildingGrossCost : option.totalPreSubsidy;
  const displaySubsidy = isBuildingMode && bSummary ? bSummary.totalSubsidy : option.subsidy;
  const displayNetCost = isBuildingMode && bSummary ? bSummary.totalNetCost : option.netCost;
  const displayDcWp = isBuildingMode && bSummary ? (bSummary.totalBuildingCapacityKw * 1000) : (option.dcCapacityKw * 1000);
  const costPerWatt = displayDcWp > 0 ? (displayTotalPreSubsidy / displayDcWp) : 0;
  const exceeds60 = costPerWatt > 60;
  const flatInvList = getMultiFlatInverterList(option);

  // Sync Cabling / Wire Cost controls in Financials & Savings
  const cbData = (isBuildingMode && bSummary?.costBreakup) ? bSummary.costBreakup : (option.costBreakup || {});
  const isCablingIncluded = Boolean(input.includeCabling);
  const acLenM = Math.max(0, Number(input.acCableLengthM) || 0);
  const dcLenM = Math.max(0, Number(input.dcCableLengthM) || 0);
  const acRatePerM = cbData.acCableRate ?? (config?.pricing?.acCableRatePerM ?? 131);
  const dcRedRatePerM = cbData.dcRedCableRate ?? (config?.pricing?.dcRedCableRatePerM ?? 59);
  const dcBlackRatePerM = cbData.dcBlackCableRate ?? (config?.pricing?.dcBlackCableRatePerM ?? 59);
  const acCableCostPreviewVal = Math.round(acLenM * acRatePerM);
  const dcCableCostPreviewVal = Math.round(dcLenM * (dcRedRatePerM + dcBlackRatePerM));
  const totalCablingPreTaxVal = acCableCostPreviewVal + dcCableCostPreviewVal;

  if ($("cablingLengthControls")) {
    $("cablingLengthControls").style.display = isCablingIncluded ? "block" : "none";
  }
  if ($("cablingStatusBadge")) {
    if (isCablingIncluded) {
      $("cablingStatusBadge").textContent = `Included: ${money(totalCablingPreTaxVal)} (pre-tax)`;
      $("cablingStatusBadge").style.background = "#dcfce7";
      $("cablingStatusBadge").style.color = "#166534";
      $("cablingStatusBadge").style.borderColor = "#bbf7d0";
    } else {
      $("cablingStatusBadge").textContent = "Excluded (Billed at Actuals)";
      $("cablingStatusBadge").style.background = "#fffbeb";
      $("cablingStatusBadge").style.color = "#92400e";
      $("cablingStatusBadge").style.borderColor = "#fde68a";
    }
  }
  if ($("acCableRateLabel")) $("acCableRateLabel").textContent = `₹${acRatePerM}/m`;
  if ($("dcCableRateLabel")) $("dcCableRateLabel").textContent = `₹${dcRedRatePerM}+₹${dcBlackRatePerM}/m`;
  if ($("acCableCostPreview")) $("acCableCostPreview").textContent = money(acCableCostPreviewVal);
  if ($("dcCableCostPreview")) $("dcCableCostPreview").textContent = money(dcCableCostPreviewVal);
  if ($("totalCablingPreTaxPreview")) $("totalCablingPreTaxPreview").textContent = `Pre-tax Cabling: ${money(totalCablingPreTaxVal)}`;
  document.querySelectorAll(".cable-len-preset").forEach((btn) => {
    const targetId = btn.getAttribute("data-target");
    const len = Number(btn.getAttribute("data-len"));
    const curVal = targetId === "acCableLength" ? acLenM : dcLenM;
    const active = curVal === len;
    btn.style.background = active ? "#16a34a" : "#fff";
    btn.style.color = active ? "#fff" : "#334155";
    btn.style.borderColor = active ? "#16a34a" : "#cbd5e1";
    btn.style.fontWeight = active ? "700" : "500";
  });

  const cablingNoteText = isCablingIncluded
    ? `• Note: AC (${acLenM}m, 2C 4 sq mm) & DC (${dcLenM}m, 4 sq mm Red+Black) cabling included in proposal; extra length at actuals.`
    : "• Note: Cabling/wiring charges will be at actual length of DC and AC cabling required.";

  // Render Panel Brand Category Options (A, B, C - clickable selector, Total System Cost only, no per-Wp rates)
  const activeTier = normalizePanelCategory(state.selectedPanelCategory || option.selectedPanelCategory || "C");
  if ($("selectedPanelCategory") && $("selectedPanelCategory").value !== activeTier) {
    $("selectedPanelCategory").value = activeTier;
  }
  const tierOpts = (isBuildingMode && bSummary?.panelTierOptions) ? bSummary.panelTierOptions : (option.panelTierOptions || []);
  const tierListEl = $("panelTierOptionsList");
  const tierCardEl = $("panelTierOptionsCard");
  if (tierCardEl && tierListEl) {
    if ($("hideCost")?.checked || !tierOpts.length) {
      tierCardEl.style.display = "none";
    } else {
      tierCardEl.style.display = "block";
      const hideSub = Boolean($("hideSubsidy")?.checked);
      tierListEl.innerHTML = tierOpts.map((t) => {
        const showSub = !hideSub && (displaySubsidy || 0) > 0;
        const isSel = t.isSelected !== undefined ? Boolean(t.isSelected) : (t.tier === activeTier);
        const borderCol = isSel ? "#16a34a" : "#cbd5e1";
        const bgCol = isSel ? "#f0fdf4" : "#ffffff";
        const radioIcon = isSel ? "●" : "○";
        const radioColor = isSel ? "#16a34a" : "#94a3b8";
        const badgeHtml = isSel
          ? `<span style="font-size: 10px; font-weight: 700; color: #166534; background: #dcfce7; padding: 1px 6px; border-radius: 999px;">Selected</span>`
          : `<span style="font-size: 10px; font-weight: 600; color: #64748b;">Select</span>`;
        return `
          <div class="panel-tier-option-card" role="button" tabindex="0" data-select-panel-tier="${escapeHtml(t.tier)}" aria-pressed="${isSel ? "true" : "false"}" style="padding: 8px 10px; border-radius: 6px; border: ${isSel ? "2px" : "1px"} solid ${borderCol}; background: ${bgCol}; cursor: pointer; transition: border-color 0.15s, background 0.15s;">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 4px; margin-bottom: 3px;">
              <strong style="font-size: 12px; color: #0f172a; display: inline-flex; align-items: center; gap: 4px;"><span style="color: ${radioColor}; font-size: 13px; line-height: 1;">${radioIcon}</span>${escapeHtml(t.label)}</strong>
              ${badgeHtml}
            </div>
            <div style="font-size: 11px; color: #475569; margin-bottom: 5px;">${escapeHtml(t.brands)}${t.panelWp ? ` <span style="color: #64748b; font-weight: 600;">(${t.panelWp} Wp)</span>` : ""}</div>
            <div style="font-size: 12.5px; font-weight: 700; color: #0f172a;">Total: ${money(t.totalPreSubsidy)}</div>
            ${showSub ? `<div style="font-size: 11px; font-weight: 600; color: #0284c7;">Net Payable: ${money(t.netCost)}</div>` : ""}
          </div>`;
      }).join("");
      tierListEl.querySelectorAll("[data-select-panel-tier]").forEach((card) => {
        card.addEventListener("click", () => selectPanelCategory(card.getAttribute("data-select-panel-tier")));
        card.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            selectPanelCategory(card.getAttribute("data-select-panel-tier"));
          }
        });
      });
    }
  }

  let itemsHtml = "";
  
  if (isInternal) {
    // Use costBreakupList (has computed .value) for display, state.breakupConfig for mutations
    let displayList = option.costBreakupList || [];
    let configList = state.breakupConfig[sysType] || [];

    // Build the default "System Includes" text from visible items
    let visibleLabels = displayList.filter(it => !it.isHidden && !it.isHeader).map(it => it.label);
    let defaultIncludesText = visibleLabels.join(", ") + ", and GST.";
    let currentIncludesText = (state.systemIncludesText && state.systemIncludesText[sysType]) || defaultIncludesText;
    currentIncludesText = currentIncludesText.replace(/,?\s*(?:and\s+)?contingency\.?/gi, "").trim();
    if (!currentIncludesText.endsWith(".")) currentIncludesText += ".";

    // Scope of Work editable textarea
    itemsHtml += `
    <div style="margin-bottom: 10px;">
      <label style="font-size: 12px; font-weight: 600; color: var(--text-muted); display: block; margin-bottom: 4px;">Scope of Work (shown in report)</label>
      <textarea class="system-includes-text" data-sys="${sysType}" rows="2" style="width: 100%; font-size: 12px; padding: 6px 8px; border: 1px solid var(--line); border-radius: var(--radius); resize: vertical; line-height: 1.4; font-family: inherit;">${currentIncludesText}</textarea>
      <div style="display: flex; flex-direction: column; gap: 4px; margin-top: 6px;">
        <div style="font-size: 12px; font-weight: 700; color: #16a34a; background: #ecfdf5; padding: 4px 8px; border-radius: 4px; border-left: 3px solid #10b981;">• Note: All of the above are in line with MNRE guidelines.</div>
        <div style="font-size: 12px; font-weight: 700; color: #92400e; background: #fffbeb; padding: 4px 8px; border-radius: 4px; border-left: 3px solid #f59e0b;">${cablingNoteText}</div>
        <div style="font-size: 12px; font-weight: 700; color: #1e40af; background: #eff6ff; padding: 4px 8px; border-radius: 4px; border-left: 3px solid #3b82f6;">• Note: MSEDCL Net Metering Liaisoning & Discom Documentation Support charges at actuals.</div>
      </div>
    </div>`;

    // Build calculation detail map for each cost item
    const pricing = config?.pricing || {};
    const calcDetails = {};
    const panelRate = option.costBreakup?.appliedPanelRate ?? (input.panelType === 'nonDcr' ? pricing.panelNonDcrRatePerWp : pricing.panelDcrRatePerWp);
    calcDetails['panels'] = `${panelRate} Rs/Wp × ${displayDcWp.toLocaleString('en-IN')} Wp`;
    const structRate = pricing.structureRates?.[input.structureType] || 0;
    calcDetails['structure'] = `${structRate} Rs/W × ${displayDcWp.toLocaleString('en-IN')} W`;
    const invKw = option.inverterCapacityKw;
    const invModel = option.inverterModel || `${invKw} kW Inverter`;
    if (flatInvList.length > 1) {
      const totalInvSum = flatInvList.reduce((s, it) => s + (Number(it.cost) || 0), 0);
      calcDetails['inverter'] = `
        <div>${escapeHtml(invModel)} (Total ₹${money(option.costBreakup.inverter || totalInvSum)})</div>
        <div class="multi-inverter-breakup-box" style="margin-top: 5px; padding: 6px 8px; background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 5px; font-style: normal; display: flex; flex-direction: column; gap: 3px;">
          <div style="font-weight: 700; color: #0369a1; font-size: 10.5px;">⚡ Separate Inverters for ${flatInvList.length} Flats:</div>
          ${flatInvList.map((fi) => `
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 10.5px; color: #0f172a; border-bottom: 1px dashed #e0f2fe; padding-bottom: 2px;">
              <span>• <strong>${escapeHtml(fi.flatLabel)}</strong> (${fi.allocatedKw.toFixed(2)} kWp): <span style="color: #0284c7; font-weight: 600;">${escapeHtml(fi.modelName)}</span></span>
              <span style="font-weight: 700; color: #0369a1; white-space: nowrap;">₹${money(fi.cost)}</span>
            </div>
          `).join("")}
        </div>`;
    } else {
      calcDetails['inverter'] = `${invModel} (₹${money(option.costBreakup.inverter)})`;
    }
    if (option.costBreakup.backupInverter > 0) {
      calcDetails['backupInverter'] = `Fixed cost for backup inverter`;
    }
    if (option.costBreakup.battery > 0) {
      const battKwh = option.batteryCapacityKwh;
      calcDetails['battery'] = `${battKwh} kWh × ${pricing.batteryRatePerWh || 0} Rs/Wh`;
    }
    const wiringRateVal = pricing.wiringRatePerW !== undefined && pricing.wiringRatePerW !== null && !isNaN(pricing.wiringRatePerW)
      ? Number(pricing.wiringRatePerW)
      : 0;
    calcDetails['safetyAndEarthing'] = `Earthing, DCDB, ACDB, LA & surge protection`;
    calcDetails['wiringExcludingCable'] = wiringRateVal > 0
      ? `${wiringRateVal} Rs/W × ${displayDcWp.toLocaleString('en-IN')} W`
      : `0 Rs/W (excluded - cabling at actuals)`;
    calcDetails['cabling'] = isCablingIncluded
      ? `AC: ${acLenM}m × ₹${acRatePerM}/m (${money(acCableCostPreviewVal)}) + DC: ${dcLenM}m × (₹${dcRedRatePerM} Red + ₹${dcBlackRatePerM} Black) (${money(dcCableCostPreviewVal)})`
      : `Excluded (billed at actuals)`;
    calcDetails['electricalSafetyAndWiring'] = wiringRateVal > 0
      ? `${wiringRateVal} Rs/W × ${displayDcWp.toLocaleString('en-IN')} W + protection`
      : `Protection switchgear only`;
    calcDetails['installation'] = `${pricing.installationRatePerW || 0} Rs/W × ${displayDcWp.toLocaleString('en-IN')} W`;
    calcDetails['consultancy'] = `${pricing.consultancyRatePerW || 0} Rs/W × ${displayDcWp.toLocaleString('en-IN')} W`;
    calcDetails['transport'] = `Site delivery, loading & logistics (default ₹3,000)`;

    // Compact cost table
    itemsHtml += `<table style="width: 100%; border-collapse: collapse; font-size: 13px;">`;
    
    displayList.forEach((item, index) => {
      if (item.isHeader) return;
      let displayVal = item.value || 0;
      let formattedVal = money(displayVal);
      let isOverridden = configList[index]?.isOverride;
      let hiddenStyle = item.isHidden ? 'opacity: 0.45; text-decoration: line-through;' : '';
      let rowBg = index % 2 === 0 ? 'background: var(--bg-alt, #fafafa);' : '';
      let detail = calcDetails[item.id] || '';

      itemsHtml += `
      <tr style="${rowBg}">
        <td style="padding: 5px 6px 0; ${hiddenStyle} vertical-align: top;">
          ${item.label}
          ${detail ? `<div style="font-size: 10px; font-style: italic; color: var(--text-muted); padding: 1px 0 4px; ${isOverridden ? 'text-decoration: line-through; opacity: 0.5;' : ''}">${detail}</div>` : ''}
        </td>
        <td style="padding: 5px 2px 0; text-align: right; width: 85px; vertical-align: top;">
          <input type="number" class="override-value" data-sys="${sysType}" data-idx="${index}" value="${Math.round(displayVal)}"
            style="width: 78px; text-align: right; padding: 3px 4px; font-size: 12px; font-variant-numeric: tabular-nums; border: 1px solid ${isOverridden ? 'var(--primary)' : 'var(--line)'}; border-radius: 4px; ${item.isHidden ? 'opacity: 0.45;' : ''}">
        </td>
        <td style="padding: 5px 4px 0; text-align: right; font-size: 11px; color: var(--text-muted); width: 72px; ${hiddenStyle} vertical-align: top;">${formattedVal}</td>
        <td style="width: 28px; text-align: center; padding: 0; vertical-align: top;">
          <button class="icon-btn action-btn" data-action="toggle-hide" data-idx="${index}" title="${item.isHidden ? 'Show' : 'Hide'}" style="cursor:pointer; background:none; border:none; padding:2px; font-size: 14px; margin-top: 3px;">${item.isHidden ? '🙈' : '👁️'}</button>
        </td>
      </tr>`;
    });

    let contVal = state.breakupConfigContingency && state.breakupConfigContingency[sysType] !== undefined
      ? state.breakupConfigContingency[sysType]
      : (option.costBreakup?.contingency !== undefined ? option.costBreakup.contingency : 0);
    let defaultMarginRate = (config && config.pricing && config.pricing.marginRate !== undefined) ? config.pricing.marginRate : 25;
    let marginPct = (state.breakupConfigMarginPct && state.breakupConfigMarginPct[sysType] !== undefined)
      ? state.breakupConfigMarginPct[sysType]
      : (option.costBreakup?.marginRate !== undefined ? option.costBreakup.marginRate : defaultMarginRate);

    let preTaxSubtotal = displayList.reduce((sum, it) => sum + (it.isHidden || it.isHeader ? 0 : (it.value || 0)), 0);
    let costBeforeMargin = preTaxSubtotal + contVal;
    let marginVal = option.costBreakup?.margin !== undefined ? option.costBreakup.margin : Math.round(costBeforeMargin * (marginPct / 100));
    let taxableAmount = costBeforeMargin + marginVal;

    let effectiveGstRate = option.costBreakup?.effectiveGstRate !== undefined ? option.costBreakup.effectiveGstRate : 8.9;
    let gstVal = state.breakupConfigGst && state.breakupConfigGst[sysType] !== undefined
      ? state.breakupConfigGst[sysType]
      : (option.costBreakup?.gst !== undefined ? option.costBreakup.gst : Math.round(taxableAmount * (effectiveGstRate / 100)));

    itemsHtml += `
      <tr style="border-top: 1px solid var(--line);">
        <td style="padding: 5px 6px;">
          Contingency
          <div style="font-size: 10px; font-style: italic; color: var(--text-muted);">${pricing.contingencyRate || 0}% of pre-tax subtotal</div>
        </td>
        <td style="padding: 3px 2px; text-align: right; vertical-align: top;">
          <input type="number" class="override-contingency" data-sys="${sysType}" value="${Math.round(contVal)}"
            style="width: 78px; text-align: right; padding: 3px 4px; font-size: 12px; font-variant-numeric: tabular-nums; border: 1px solid var(--line); border-radius: 4px;">
        </td>
        <td style="padding: 3px 4px; text-align: right; font-size: 11px; color: var(--text-muted); vertical-align: top;">${money(contVal)}</td>
        <td></td>
      </tr>
      <tr>
        <td style="padding: 5px 6px;">
          Margin (${marginPct}%)
          <div style="font-size: 10px; font-style: italic; color: var(--text-muted);">${marginPct}% of component costs & contingency (before GST)</div>
        </td>
        <td style="padding: 3px 2px; text-align: right; vertical-align: top;">
          <div style="display: flex; align-items: center; justify-content: flex-end; gap: 2px;">
            <input type="number" step="0.5" min="0" class="override-margin-pct" data-sys="${sysType}" value="${marginPct}"
              style="width: 58px; text-align: right; padding: 3px 4px; font-size: 12px; font-variant-numeric: tabular-nums; border: 1px solid var(--line); border-radius: 4px;">
            <span style="font-size: 11px; color: var(--text-muted); font-weight: 600;">%</span>
          </div>
        </td>
        <td style="padding: 3px 4px; text-align: right; font-size: 11px; color: var(--text-muted); vertical-align: top;">${money(marginVal)}</td>
        <td></td>
      </tr>
      <tr>
        <td style="padding: 5px 6px;">
          GST (${effectiveGstRate}%)
          <div style="font-size: 10px; font-style: italic; color: var(--text-muted);">70% goods @ 5% + 30% services @ 18% of taxable supply (after margin)</div>
        </td>
        <td style="padding: 3px 2px; text-align: right; vertical-align: top;">
          <input type="number" class="override-gst" data-sys="${sysType}" value="${Math.round(gstVal)}"
            style="width: 78px; text-align: right; padding: 3px 4px; font-size: 12px; font-variant-numeric: tabular-nums; border: 1px solid var(--line); border-radius: 4px;">
        </td>
        <td style="padding: 3px 4px; text-align: right; font-size: 11px; color: var(--text-muted); vertical-align: top;">${money(gstVal)}</td>
        <td></td>
      </tr>
    </table>`;

    // Totals summary (non-editable)
    itemsHtml += `
    <div style="margin-top: 8px; padding-top: 8px; border-top: 2px solid var(--line); font-size: 13px;">
      <div style="display:flex; justify-content:space-between; margin-bottom: 3px;">
        <span style="font-weight: 600;">Total (Inc. GST & Margin)</span>
        <span style="font-weight: 600;">${money(displayTotalPreSubsidy)} <span style="font-size: 11px; font-weight: normal; color: ${exceeds60 ? '#dc2626' : 'var(--text-muted)'};">(₹${costPerWatt.toFixed(1)}/W)</span></span>
      </div>
      <div style="display:flex; justify-content:space-between; margin-bottom: 3px; color: var(--primary);">
        <span>Subsidy</span><span>- ${money(displaySubsidy)}</span>
      </div>
      <div style="display:flex; justify-content:space-between; font-weight: 700; font-size: 14px; padding-top: 4px; border-top: 1px solid var(--line);">
        <span>Net Customer Cost</span><span>${money(displayNetCost)}</span>
      </div>
      ${exceeds60 ? `
      <div class="cost-per-watt-alert" style="margin-top: 8px; padding: 7px 10px; background: #fffbeb; border: 1px solid #fde68a; border-left: 4px solid #f59e0b; border-radius: 4px; color: #92400e; font-size: 12px; font-weight: 600;">
        ⚠️ Warning: Total cost before subsidy after margin is ₹${costPerWatt.toFixed(1)}/W, exceeding the ₹60/W benchmark!
      </div>` : ''}
    </div>`;
  } else {
    let visibleItems = option.costBreakupList.filter(it => !it.isHidden && !it.isHeader);

    // Use custom system includes text if set, otherwise auto-generate
    let includesText;
    if (state.systemIncludesText && state.systemIncludesText[option.systemType]) {
      includesText = state.systemIncludesText[option.systemType];
    } else {
      includesText = visibleItems.map(it => it.label).join(", ") + ", and GST.";
    }
    includesText = includesText.replace(/,?\s*(?:and\s+)?contingency\.?/gi, "").trim();
    if (!includesText.endsWith(".")) includesText += ".";

    itemsHtml = `<div style="margin-bottom: 12px; font-size: 13px; color: var(--text-light); line-height: 1.4;">
      <strong>Scope of Work:</strong> ${includesText}
      <div style="display: flex; flex-direction: column; gap: 4px; margin-top: 6px;">
        <div style="font-size: 12px; font-weight: 700; color: #16a34a; background: #ecfdf5; padding: 4px 8px; border-radius: 4px; border-left: 3px solid #10b981;">• Note: All of the above are in line with MNRE guidelines.</div>
        <div style="font-size: 12px; font-weight: 700; color: #92400e; background: #fffbeb; padding: 4px 8px; border-radius: 4px; border-left: 3px solid #f59e0b;">${cablingNoteText}</div>
        <div style="font-size: 12px; font-weight: 700; color: #1e40af; background: #eff6ff; padding: 4px 8px; border-radius: 4px; border-left: 3px solid #3b82f6;">• Note: MSEDCL Net Metering Liaisoning & Discom Documentation Support charges at actuals.</div>
      </div>
    </div>`;

    if (flatInvList.length > 1) {
      itemsHtml += `
      <div class="multi-inverter-breakup-box" style="margin: 8px 0 12px; padding: 8px 10px; background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 6px;">
        <div style="font-size: 12px; font-weight: 700; color: #0369a1; margin-bottom: 5px;">⚡ Dedicated Inverter per Flat (${flatInvList.length} Separate Inverters)</div>
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 5px;">
          ${flatInvList.map((fi) => `
            <div style="background: #fff; border: 1px solid #e0f2fe; border-radius: 4px; padding: 4px 8px; font-size: 11px; display: flex; justify-content: space-between; gap: 6px;">
              <strong>${escapeHtml(fi.flatLabel)}</strong>
              <span style="color: #0284c7; font-weight: 600;">${escapeHtml(fi.modelName)}</span>
            </div>
          `).join("")}
        </div>
      </div>`;
    }

    const displayFinalTotal = isBuildingMode && bSummary ? bSummary.totalBuildingGrossCost : option.totalPreSubsidy;
    const displayFinalSubsidy = isBuildingMode && bSummary ? bSummary.totalSubsidy : option.subsidy;
    const effNetCost = isBuildingMode && bSummary ? bSummary.totalNetCost : option.netCost;
    const displayNetCost = ($("hideSubsidy")?.checked || !(displayFinalSubsidy > 0)) ? displayFinalTotal : effNetCost;

    itemsHtml += `<div><dt style="font-weight: bold; color: var(--text);">Total System Cost (Inc. GST)</dt><dd style="font-weight: bold;">${money(displayFinalTotal)}</dd></div>`;
    
    if (!$("hideSubsidy")?.checked && (displayFinalSubsidy || 0) > 0) {
      itemsHtml += `<div><dt>Expected Subsidy</dt><dd style="color: var(--primary);">- ${money(displayFinalSubsidy)}</dd></div>`;
    }
    
    itemsHtml += `<div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--line);">
      <dt style="font-weight: bold; color: var(--text); font-size: 1.1em;">Net customer cost</dt>
      <dd style="font-weight: bold; font-size: 1.1em;">${money(displayNetCost)}</dd>
    </div>`;

    if (exceeds60) {
      itemsHtml += `
      <div class="cost-per-watt-alert" style="margin-top: 10px; padding: 7px 10px; background: #fffbeb; border: 1px solid #fde68a; border-left: 4px solid #f59e0b; border-radius: 4px; color: #92400e; font-size: 12px; font-weight: 600;">
        ⚠️ Warning: Total cost before subsidy after margin is ₹${costPerWatt.toFixed(1)}/W, exceeding the ₹60/W benchmark!
      </div>`;
    }
  }

  $("costBreakup").innerHTML = itemsHtml;

  if (isInternal) {
    document.querySelectorAll(".override-value").forEach(el => {
      el.addEventListener("change", (e) => {
        let idx = parseInt(e.target.dataset.idx);
        let val = parseFloat(e.target.value);
        if (isNaN(val)) {
          state.breakupConfig[sysType][idx].isOverride = false;
        } else {
          state.breakupConfig[sysType][idx].isOverride = true;
          state.breakupConfig[sysType][idx].overrideValue = val;
        }
        render();
      });
    });
    document.querySelectorAll(".override-gst").forEach(el => {
      el.addEventListener("change", (e) => {
        let val = parseFloat(e.target.value);
        if (!state.breakupConfigGst) state.breakupConfigGst = {};
        if (isNaN(val)) delete state.breakupConfigGst[sysType];
        else state.breakupConfigGst[sysType] = val;
        render();
      });
    });
    document.querySelectorAll(".override-contingency").forEach(el => {
      el.addEventListener("change", (e) => {
        let val = parseFloat(e.target.value);
        if (!state.breakupConfigContingency) state.breakupConfigContingency = {};
        if (isNaN(val)) delete state.breakupConfigContingency[sysType];
        else state.breakupConfigContingency[sysType] = val;
        render();
      });
    });
    document.querySelectorAll(".override-margin-pct").forEach(el => {
      el.addEventListener("change", (e) => {
        let val = parseFloat(e.target.value);
        if (!state.breakupConfigMarginPct) state.breakupConfigMarginPct = {};
        if (isNaN(val)) delete state.breakupConfigMarginPct[sysType];
        else state.breakupConfigMarginPct[sysType] = val;
        render();
      });
    });
    document.querySelectorAll(".action-btn").forEach(el => {
      el.addEventListener("click", (e) => {
        let btn = e.target.closest("button");
        if (!btn) return;
        let action = btn.dataset.action;
        let idx = parseInt(btn.dataset.idx);
        let list = state.breakupConfig[sysType];

        if (action === "toggle-hide") {
          list[idx].isHidden = !list[idx].isHidden;
        }
        render();
      });
    });
    // System Includes text editor
    document.querySelectorAll(".system-includes-text").forEach(el => {
      el.addEventListener("input", (e) => {
        if (!state.systemIncludesText) state.systemIncludesText = {};
        state.systemIncludesText[e.target.dataset.sys] = e.target.value;
      });
    });
  }
}

function renderFinancing(option, input) {
  const fin = option.financing;
  const container = $("financingBreakdownContent");
  const scheduleContainer = $("loanScheduleContainer");
  const badge = $("financingStatusBadge");
  const card = $("financingProposalCard");
  const statusBanner = $("paneLoanStatusBanner");
  const togglePdfBtn = $("paneLoanTogglePdfBtn");
  const hideFinCheckbox = Boolean($("hideFinancing")?.checked);
  const hideCostCheckbox = Boolean($("hideCost")?.checked);
  const pdfLoanIncluded = (input.paymentMode === "loan") && !hideFinCheckbox && !hideCostCheckbox;

  if (card) {
    card.style.display = "";
  }
  if (statusBanner) {
    statusBanner.style.display = pdfLoanIncluded ? "none" : "flex";
    const bannerSpan = statusBanner.querySelector("span");
    const enableBtn = $("paneLoanEnableBtn");
    if (bannerSpan) {
      if (hideCostCheckbox) {
        bannerSpan.innerHTML = `<strong>Hide Cost Breakup</strong> is enabled in Proposal Export — Bank Loan pages are hidden in PDF until Cost Breakup is shown.`;
        if (enableBtn) enableBtn.style.display = "none";
      } else if (hideFinCheckbox && input.paymentMode === "loan") {
        bannerSpan.innerHTML = `<strong>Hide Loan Options</strong> is checked in Proposal Export — uncheck it or click below to include Bank Loan pages in PDF.`;
        if (enableBtn) {
          enableBtn.textContent = "Include Loan in PDF";
          enableBtn.style.display = "inline-block";
        }
      } else {
        bannerSpan.innerHTML = `<strong>Upfront Cash Mode</strong> is selected in Project Inputs. Preview bank financing scenarios below or switch to With Bank Loan for your Proposal PDF.`;
        if (enableBtn) {
          enableBtn.textContent = "Switch to With Bank Loan";
          enableBtn.style.display = "inline-block";
        }
      }
    }
  }
  if (togglePdfBtn) {
    togglePdfBtn.textContent = pdfLoanIncluded ? "Include in PDF: On ✓" : "Include in PDF: Off";
    togglePdfBtn.style.borderColor = pdfLoanIncluded ? "#16a34a" : "#cbd5e1";
    togglePdfBtn.style.color = pdfLoanIncluded ? "#166534" : "#64748b";
    togglePdfBtn.style.background = pdfLoanIncluded ? "#f0fdf4" : "#fff";
  }

  // Sync interactive controls inside #paneLoan without stomping focused fields
  const setIfIdle = (id, val) => {
    const el = $(id);
    if (el && document.activeElement !== el) {
      el.value = val;
    }
  };
  setIfIdle("paneLoanInterestRate", input.loanInterestRate ?? 7);
  setIfIdle("paneLoanDownPaymentPct", input.loanDownPaymentPct ?? 10);
  setIfIdle("paneLoanTenureMonths", input.loanTenureMonths > 0 ? input.loanTenureMonths : 0);
  setIfIdle("paneLoanMonthlyEmi", input.loanMonthlyEmi > 0 ? input.loanMonthlyEmi : "");

  const derivedMode = (input.loanTenureMonths > 0) ? "tenure" : (input.loanMonthlyEmi > 0 ? "emi" : "auto");
  state.loanSimMode = derivedMode;
  document.querySelectorAll(".loan-mode-pill").forEach((pill) => {
    const isAct = pill.dataset.loanMode === derivedMode;
    pill.classList.toggle("active", isAct);
    pill.style.background = isAct ? "#16a34a" : "#fff";
    pill.style.borderColor = isAct ? "#16a34a" : "#cbd5e1";
    pill.style.color = isAct ? "#fff" : "#334155";
  });

  if (!fin || !container) return;

  if ($("paneLoanAmountPreview")) {
    $("paneLoanAmountPreview").textContent = `Loan Principal: ${money(fin.principal)} (Upfront: ${money(fin.downPayment)})`;
  }

  if (badge) {
    if (fin.principal === 0) {
      badge.textContent = "100% Upfront (₹0 Loan)";
      badge.className = "status-pill";
    } else if (fin.loanModeType === "custom_tenure") {
      badge.textContent = `Fixed Tenure (${fin.tenureMonths}m)`;
      badge.className = "status-pill";
    } else if (fin.isZeroOutOfPocket) {
      badge.textContent = "Zero Out-of-Pocket";
      badge.className = "status-pill";
    } else {
      badge.textContent = "Bank Partner Loan";
      badge.className = "status-pill review";
    }
  }

  // Update customer live preview badge in Step 2 if present
  const custPreview = $("customerLoanTenurePreview");
  if (custPreview) {
    custPreview.textContent = `${fin.tenureFormatted} (at ${money(fin.monthlyEmi)}/mo)`;
  }
  const custLivePreview = $("customerLoanLivePreview");
  if (custLivePreview) {
    custLivePreview.innerHTML = `<span>✨ Upfront: <strong>${money(fin.downPayment)} (${fin.downPaymentPct}%)</strong> | EMI: <strong>${money(fin.monthlyEmi)}/mo</strong> → System free in <strong id="customerLoanTenurePreview">${fin.tenureFormatted}</strong>!</span>`;
  }

  let alertHtml = "";
  if (fin.isFallback) {
    alertHtml += `
    <div style="margin-bottom: 10px; padding: 9px 12px; border-radius: 8px; background: #fffbeb; border: 1px solid #fcd34d; color: #92400e; font-size: 12px; line-height: 1.45;">
      <strong>⚠️ EMI Fallback Applied (60 Months):</strong> Requested EMI of <strong>${money(fin.requestedEmi)}/mo</strong> does not exceed first-month bank interest (<strong>${money(fin.monthlyInterest)}/mo</strong>), so loan tenure cannot converge on that EMI. Increase EMI to at least <strong>${money(fin.suggestedMinEmi)}/mo</strong>, raise Down Payment %, or select Fixed Tenure.
    </div>`;
  } else if (fin.isLongTenure) {
    alertHtml += `
    <div style="margin-bottom: 10px; padding: 9px 12px; border-radius: 8px; background: #eff6ff; border: 1px solid #bfdbfe; color: #1e40af; font-size: 12px; line-height: 1.45;">
      <strong>ℹ️ Extended Payoff Horizon (${fin.tenureFormatted}):</strong> Matching the EMI strictly to the current bill yields a payoff period over 10 years. Increasing down payment % or adding ₹1,000–₹2,000/mo to EMI cuts total interest sharply.
    </div>`;
  }

  // Value proposition hero box
  let html = `${alertHtml}
  <div style="background: var(--surface-soft, #eef3ec); border: 1px solid var(--line); border-radius: var(--radius); padding: 12px 14px; margin-bottom: 12px;">
    <div style="font-weight: 700; color: var(--brand-green, #63923E); font-size: 14px; margin-bottom: 4px;">
      💡 ${fin.principal === 0 ? "100% Self-Funded System (Zero Bank Loan Required)" : `Pay Your Electricity Bill to the Bank &rarr; Free Solar in ${fin.tenureFormatted}`}
    </div>
    <div style="font-size: 12px; color: var(--ink); line-height: 1.5;">
      ${fin.principal === 0
        ? `At 100% upfront payment (<strong>${money(fin.downPayment)}</strong>), no bank loan is drawn, total interest paid is <strong>₹0</strong>, and you enjoy 100% free solar power for the entire <strong>25.0 years</strong>.`
        : (fin.isZeroOutOfPocket
            ? `Your regular monthly electricity bill of <strong>${money(fin.targetBillAmount)}/mo</strong> is redirected to pay the loan installment (<strong>${money(fin.monthlyEmi)}/mo</strong>). You incur <strong>₹0 extra monthly burden</strong>, and after <strong>${fin.tenureFormatted}</strong>, the system is 100% paid off, generating pure free electricity for the remaining <strong>${fin.freeElectricityYears} years</strong> of system life!`
            : `Pay <strong>${money(fin.monthlyEmi)}/mo</strong> EMI for <strong>${fin.tenureFormatted}</strong>, after which you enjoy 100% free solar power for the remaining <strong>${fin.freeElectricityYears} years</strong> of system life.`)}
    </div>
  </div>`;

  // Comparison Table: Upfront Cash vs Bank Partner Loan
  html += `
  <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
    <thead>
      <tr style="border-bottom: 2px solid var(--line); background: var(--surface-alt, #f8f9f7);">
        <th style="text-align: left; padding: 6px 8px;">Commercial Feature</th>
        <th style="text-align: right; padding: 6px 8px;">Option A: Upfront Cash</th>
        <th style="text-align: right; padding: 6px 8px; color: var(--brand-green, #63923E);">Option B: Bank Partner Loan (EMI)</th>
      </tr>
    </thead>
    <tbody>
      <tr style="border-bottom: 1px solid var(--line);">
        <td style="padding: 6px 8px;">Upfront Customer Payment (${fin.downPaymentPct}%)</td>
        <td style="text-align: right; padding: 6px 8px; font-weight: 600;">${money(fin.totalPreSubsidy)}</td>
        <td style="text-align: right; padding: 6px 8px; font-weight: 600; color: var(--brand-green);">${money(fin.downPayment)}</td>
      </tr>
      <tr style="border-bottom: 1px solid var(--line); background: var(--bg-alt, #fafafa);">
        <td style="padding: 6px 8px;">Loan Principal Amount</td>
        <td style="text-align: right; padding: 6px 8px; color: var(--text-muted);">—</td>
        <td style="text-align: right; padding: 6px 8px;">${money(fin.principal)}</td>
      </tr>
      <tr style="border-bottom: 1px solid var(--line);">
        <td style="padding: 6px 8px;">Bank Partner Interest Rate</td>
        <td style="text-align: right; padding: 6px 8px; color: var(--text-muted);">—</td>
        <td style="text-align: right; padding: 6px 8px;">${fin.interestRatePct}% p.a.</td>
      </tr>
      <tr style="border-bottom: 1px solid var(--line); background: var(--bg-alt, #fafafa);">
        <td style="padding: 6px 8px; font-weight: 600;">Monthly Installment (EMI)</td>
        <td style="text-align: right; padding: 6px 8px; color: var(--text-muted); font-weight: 600;">₹0 / mo</td>
        <td style="text-align: right; padding: 6px 8px; font-weight: 700; color: var(--brand-green);">${money(fin.monthlyEmi)} / mo</td>
      </tr>
      <tr style="border-bottom: 1px solid var(--line);">
        <td style="padding: 6px 8px;">Loan Duration (Payoff Period)</td>
        <td style="text-align: right; padding: 6px 8px; color: var(--text-muted);">Immediate</td>
        <td style="text-align: right; padding: 6px 8px; font-weight: 600;">${fin.tenureFormatted}</td>
      </tr>
      <tr style="border-bottom: 1px solid var(--line); background: var(--bg-alt, #fafafa);">
        <td style="padding: 6px 8px;">Total Interest Paid</td>
        <td style="text-align: right; padding: 6px 8px; color: var(--text-muted);">₹0</td>
        <td style="text-align: right; padding: 6px 8px;">${money(fin.totalInterest)}</td>
      </tr>
      <tr style="border-bottom: 1px solid var(--line);">
        <td style="padding: 6px 8px;">Total Outflow over Life</td>
        <td style="text-align: right; padding: 6px 8px;">${money(fin.upfrontNetCost)}</td>
        <td style="text-align: right; padding: 6px 8px;">${money(fin.totalLoanCost)}</td>
      </tr>
      <tr style="border-bottom: 1px solid var(--line); background: var(--bg-alt, #fafafa);">
        <td style="padding: 6px 8px; font-weight: 600;">100% Free Solar Years</td>
        <td style="text-align: right; padding: 6px 8px; font-weight: 600;">25.0 yrs</td>
        <td style="text-align: right; padding: 6px 8px; font-weight: 700; color: var(--brand-green);">${fin.freeElectricityYears} yrs</td>
      </tr>
      <tr style="border-top: 2px solid var(--line); font-weight: bold; background: var(--surface-soft, #eef3ec);">
        <td style="padding: 8px;">25-Year Net Financial Gain</td>
        <td style="text-align: right; padding: 8px; color: var(--brand-green);">${money(fin.lifetimeNetGainUpfront)}</td>
        <td style="text-align: right; padding: 8px; color: var(--brand-green);">${money(fin.lifetimeNetGainWithLoan)}</td>
      </tr>
    </tbody>
  </table>

  <div style="margin-top: 14px; background: #f0fdf4; border: 1px solid #bbf7d0; border-left: 4px solid var(--brand-green, #63923E); border-radius: var(--radius); padding: 12px 14px;">
    <div style="font-weight: 700; color: #166534; font-size: 13.5px; margin-bottom: 5px;">
      💼 Strategic Opportunity Cost & Loan EMI Note (Option B vs Upfront Cash):
    </div>
    <div style="font-size: 12.5px; color: #1e293b; line-height: 1.55;">
      • <strong>Loan EMI vs Current Bill Substitution:</strong> Paying EMI (<strong>${money(fin.monthlyEmi)}/mo</strong>) to the bank instead of current electricity bill payments makes the solar system <strong>100% free in just ${fin.tenureFormatted}</strong>, followed by <strong>${fin.freeElectricityYears} years</strong> of ₹0 electricity bills.<br/>
      • <strong>Save Upfront Cash & Invest in Business (Opportunity Cost):</strong> Preserve <strong>${money(fin.totalPreSubsidy)}</strong> in upfront cash and invest it in your business or commercial expansion (earning 15%–25%+ annual business returns) while your existing electricity bill budget pays off the entire solar power plant!
    </div>
  </div>`;

  if (state.proposalMode === "multi_building" && state.buildingData?.flatLedger?.length > 1) {
    const flats = state.buildingData.flatLedger;
    const loanFlats = flats.filter(f => f.loanMode || f.paymentMode === "loan");
    html += `
    <div style="margin-top: 14px; background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 12px 14px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
        <h4 style="margin: 0; font-size: 13.5px; font-weight: 700; color: #0f172a;">🏢 Resident Financing Mode Breakdown (${loanFlats.length} on Bank Loan, ${flats.length - loanFlats.length} Upfront)</h4>
        <span style="font-size: 11px; background: #e0f2fe; color: #0369a1; padding: 2px 8px; border-radius: 4px; font-weight: 600;">Category B PM Surya Ghar</span>
      </div>
      <div style="max-height: 240px; overflow-y: auto;">
        <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
          <thead>
            <tr style="border-bottom: 1.5px solid #cbd5e1; background: #f8fafc;">
              <th style="padding: 5px; text-align: left;">Flat</th>
              <th style="padding: 5px; text-align: left;">Resident Name</th>
              <th style="padding: 5px; text-align: center;">Mode</th>
              <th style="padding: 5px; text-align: right;">Net Cost</th>
              <th style="padding: 5px; text-align: right;">Down Payment</th>
              <th style="padding: 5px; text-align: right;">Monthly EMI</th>
            </tr>
          </thead>
          <tbody>
            ${flats.map((f, i) => `
              <tr style="border-bottom: 1px solid #e2e8f0; ${i % 2 === 0 ? '' : 'background: #f8fafc;'}">
                <td style="padding: 4px 6px; font-weight: 700;">${f.flatNo}</td>
                <td style="padding: 4px 6px;">${f.customerName}</td>
                <td style="padding: 4px 6px; text-align: center;">
                  <span style="font-size: 10.5px; padding: 1px 6px; border-radius: 3px; font-weight: 600; background: ${f.loanMode || f.paymentMode === 'loan' ? '#dcfce7; color: #15803d;' : '#f1f5f9; color: #475569;'}">
                    ${f.loanMode || f.paymentMode === 'loan' ? 'Bank Loan' : 'Upfront'}
                  </span>
                </td>
                <td style="padding: 4px 6px; text-align: right; font-weight: 600;">₹${Number(f.netCost).toLocaleString('en-IN')}</td>
                <td style="padding: 4px 6px; text-align: right;">₹${Number(f.financing?.downPayment || Math.round(f.grossCost * 0.1)).toLocaleString('en-IN')}</td>
                <td style="padding: 4px 6px; text-align: right; font-weight: 700; color: #15803d;">${f.loanMode || f.paymentMode === 'loan' ? `₹${Number(f.financing?.monthlyEmi || 0).toLocaleString('en-IN')}/mo` : '—'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
  }

  const residualBill = option.postSolarBillBreakdown?.netPayable ?? 0;
  const curBillAmt = option.currentBillBreakdown?.total ?? input.monthlyBill ?? 0;
  const netOutflowDuringLoan = Math.round((fin.monthlyEmi || 0) + residualBill);
  const netDelta = netOutflowDuringLoan - curBillAmt;

  html += `
  <div style="margin-top: 10px; padding: 9px 12px; border-radius: 8px; background: #f8fafc; border: 1px solid #e2e8f0; display: flex; flex-wrap: wrap; gap: 12px; justify-content: space-between; font-size: 12px; color: #334155;">
    <span><strong>Monthly Loan Cashflow Check:</strong> EMI (${money(fin.monthlyEmi)}) + Residual Bill (${money(residualBill)}) = <strong>${money(netOutflowDuringLoan)}/mo</strong></span>
    <span style="font-weight: 700; color: ${netDelta <= 50 ? "#15803d" : "#b45309"};">
      ${netDelta <= 0 ? `Saving ${money(Math.abs(netDelta))}/mo even during loan` : `+${money(netDelta)}/mo vs current ₹${curBillAmt.toLocaleString("en-IN")} bill`}
    </span>
  </div>`;

  container.innerHTML = html;

  if (scheduleContainer) {
    if (fin.principal > 0 && fin.tenureMonths > 0) {
      const yearlyRows = buildLoanScheduleSummary(
        fin.principal,
        fin.interestRatePct,
        fin.tenureMonths,
        fin.monthlyEmi,
        fin.monthlySavings
      );
      scheduleContainer.innerHTML = `
      <details style="border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 12px; background: #fff;">
        <summary style="cursor: pointer; font-size: 12.5px; font-weight: 600; color: #0f172a;">📅 View Year-by-Year Loan Amortization Schedule (${yearlyRows.length} Year${yearlyRows.length === 1 ? "" : "s"}, ${fin.tenureMonths} EMIs)</summary>
        <div style="margin-top: 8px; max-height: 240px; overflow-y: auto;">
          <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
            <thead>
              <tr style="border-bottom: 1.5px solid #cbd5e1; background: #f8fafc;">
                <th style="padding: 5px 6px; text-align: left;">Year</th>
                <th style="padding: 5px 6px; text-align: right;">Opening Balance</th>
                <th style="padding: 5px 6px; text-align: right;">Principal Paid</th>
                <th style="padding: 5px 6px; text-align: right;">Interest Paid</th>
                <th style="padding: 5px 6px; text-align: right;">Closing Balance</th>
              </tr>
            </thead>
            <tbody>
              ${yearlyRows.map((row, idx) => `
              <tr style="border-bottom: 1px solid #e2e8f0; ${idx % 2 === 1 ? "background: #fafafa;" : ""}">
                <td style="padding: 4px 6px; font-weight: 600;">Year ${row.year}</td>
                <td style="padding: 4px 6px; text-align: right;">${money(row.openingBalance)}</td>
                <td style="padding: 4px 6px; text-align: right; color: #15803d; font-weight: 600;">${money(row.principalPaid)}</td>
                <td style="padding: 4px 6px; text-align: right; color: #b45309;">${money(row.interestPaid)}</td>
                <td style="padding: 4px 6px; text-align: right; font-weight: 600;">${money(row.closingBalance)}</td>
              </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </details>`;
    } else {
      scheduleContainer.innerHTML = "";
    }
  }
}

function syncCadPdfBtnVisual() {
  const cadTogglePdfBtn = $("cadTogglePdfReportBtn");
  const showCadCb = $("showCadDiagram");
  if (!cadTogglePdfBtn || !showCadCb) return;
  if (showCadCb.checked) {
    cadTogglePdfBtn.classList.add("active");
    cadTogglePdfBtn.title = "Blueprint will appear in PDF report (Click to hide)";
    cadTogglePdfBtn.style.borderColor = "var(--primary-green, #16a34a)";
    cadTogglePdfBtn.style.color = "var(--primary-green, #16a34a)";
  } else {
    cadTogglePdfBtn.classList.remove("active");
    cadTogglePdfBtn.title = "Blueprint hidden from PDF report (Click to include)";
    cadTogglePdfBtn.style.borderColor = "var(--line, #cbd5e1)";
    cadTogglePdfBtn.style.color = "var(--text-muted, #64748b)";
  }
}

function updateProposalSectionsStatus(option, input) {
  const statusEl = $("proposalSectionsLiveStatus");
  if (statusEl) {
    const isBuilding = state.proposalMode === "multi_building";
    const showCad = $("showCadDiagram") ? $("showCadDiagram").checked : true;
    const hideCost = Boolean($("hideCost")?.checked);
    const hideSubsidy = Boolean($("hideSubsidy")?.checked);
    const hidePayback = Boolean($("hidePayback")?.checked || hideCost);
    const hideFin = (input?.paymentMode !== "loan") || Boolean($("hideFinancing")?.checked) || hideCost;
    const indSheets = isBuilding && Boolean($("includeIndividualSheets")?.checked);

    const pills = [
      { label: isBuilding ? "1. Society Summary" : "1. System Design", active: true },
      { label: `CAD Blueprint: ${showCad ? "Included" : "Hidden"}`, active: showCad },
      { label: hideCost ? "Scope Only (Cost Hidden)" : "Quote & Bill Savings", active: !hideCost },
      { label: hideSubsidy ? "Subsidy: Hidden" : "Subsidy: Shown", active: !hideSubsidy },
      { label: hidePayback ? "Payback: Hidden" : "Payback: Shown", active: !hidePayback },
      { label: hideFin ? "Loan Pages: Off" : "Loan Pages: Included", active: !hideFin },
    ];
    if (isBuilding && indSheets) {
      pills.push({ label: "Resident Sheets: Included", active: true });
    }

    statusEl.innerHTML = `<span style="font-weight: 700; color: #0f172a;">Active PDF Sections:</span> ` +
      pills.map((p) =>
        `<span style="padding: 2px 7px; border-radius: 999px; font-weight: 600; background: ${p.active ? "#dcfce7" : "#f1f5f9"}; color: ${p.active ? "#166534" : "#64748b"}; border: 1px solid ${p.active ? "#bbf7d0" : "#e2e8f0"};">${p.active ? "✓" : "✕"} ${p.label}</span>`
      ).join("");
  }

  const scopeEl = $("proposalScopePillsContainer");
  if (scopeEl && option) {
    let invLabel = "On-grid Inverter";
    if (option.systemType === "hybrid") invLabel = "Hybrid Inverter";
    else if (option.systemType === "offgrid") invLabel = "Off-grid Inverter";
    else if (option.systemType === "ongrid_basic_backup") invLabel = "On-grid Inverter + 1.1 kVA Backup";
    else if (option.systemType === "ongrid_standard_backup") invLabel = "On-grid Inverter + 2.1 kVA Backup";
    if (option.inverterModel) invLabel += ` (${option.inverterModel})`;

    const items = [
      { text: "Solar Panels", green: false },
      { text: `Mounting (${STRUCTURE_LABELS[input?.structureType] || "Hot-dip galvanized"})`, green: false },
      { text: invLabel, green: false },
    ];
    if ((option.batteryCapacityKwh || 0) > 0) {
      items.push({ text: `Battery Bank (${option.batteryCapacityKwh} kWh)`, green: false });
    }
    const hasCabling = Boolean(option.costBreakup?.includeCabling || input?.includeCabling);
    const acLen = option.costBreakup?.acCableLengthM ?? (Number(input?.acCableLengthM) || 0);
    const dcLen = option.costBreakup?.dcCableLengthM ?? (Number(input?.dcCableLengthM) || 0);
    items.push(
      { text: "Safety & Earthing", green: false },
      { text: hasCabling ? `AC & DC Cabling (${acLen}m AC, ${dcLen}m DC)` : "Wiring (excluding extra cable)", green: false },
      { text: "Installation & Commissioning", green: false },
      { text: "Consultancy & Liaisoning", green: false },
      { text: "GST (8.9% Composite)", green: true }
    );
    scopeEl.innerHTML = items.map((it) =>
      `<span style="background: ${it.green ? "#dcfce7" : "#e0f2fe"}; color: ${it.green ? "#166534" : "#0369a1"}; padding: 3px 8px; border-radius: 4px; font-weight: ${it.green ? "700" : "600"};">✓ ${escapeHtml(it.text)}</span>`
    ).join("");
  }
  const propCabNote = $("proposalCablingNote");
  if (propCabNote) {
    const hasCabling = Boolean(option?.costBreakup?.includeCabling || input?.includeCabling);
    const acLen = option?.costBreakup?.acCableLengthM ?? (Number(input?.acCableLengthM) || 0);
    const dcLen = option?.costBreakup?.dcCableLengthM ?? (Number(input?.dcCableLengthM) || 0);
    propCabNote.textContent = hasCabling
      ? `• Note: AC (${acLen}m, 2C 4 sq mm) & DC (${dcLen}m, 4 sq mm Red+Black) cabling included in proposal; extra length at actuals.`
      : "• Note: Cabling/wiring charges will be at actual length of DC and AC cabling required.";
  }
}

function renderNotes(option, input) {
  $("notesList").innerHTML = getOptionNotes(option, input)
    .map((note) => `<li>${note}</li>`)
    .join("");
}

function renderExtractedBill(result) {
  if (!result) {
    $("billExtractPanel").classList.add("hidden");
    return;
  }

  const { fields, charges, history, warnings, confidence, extractionMethod } = result;
  $("billExtractPanel").classList.remove("hidden");
  $("extractedFileName").textContent = plainValue(fields.fileName);
  $("extractedName").textContent = plainValue(fields.name);
  $("extractedAddress").textContent = plainValue(fields.address);
  $("extractedBillMonth").textContent = plainValue(fields.billMonth);
  $("extractedSanctionLoad").textContent = plainValue(fields.sanctionedLoadKw, " kW");
  $("extractedBillAmount").textContent = fields.billAmountRs ? money(fields.billAmountRs) : "-";
  $("extractedUnits").textContent = fields.unitsConsumedKwh ? `${fields.unitsConsumedKwh} kWh` : "-";
  $("extractedYearlyAvg").textContent = fields.yearlyAvgUnitsKwh ? `${fields.yearlyAvgUnitsKwh} kWh` : "-";

  // Extra fields from Gemini
  const extraEl = $("extractedExtra");
  if (extraEl) {
    let pfText = fields.powerFactor ? `PF: ${fields.powerFactor}` : null;
    if (fields.powerFactor && fields.powerFactor < 0.9) {
      pfText += ` <i class="warning-tip" data-tip="Low power factor (<0.9) incurs PF penalties. APFC panels or Solar inverters can improve this.">!</i>`;
    }
    let mdText = fields.maximumDemandKva ? `MD: ${fields.maximumDemandKva} kVA` : null;
    if (fields.maximumDemandKva && fields.sanctionedLoadKw && fields.maximumDemandKva > fields.sanctionedLoadKw) {
      mdText += ` <i class="warning-tip" data-tip="Maximum demand exceeded sanctioned load. This usually attracts excess demand penalties.">!</i>`;
    }

    const extras = [
      fields.tariffCategory && `Category: ${fields.tariffCategory}`,
      fields.connectionPhase && `Phase: ${fields.connectionPhase}`,
      fields.meterNumber && `Meter: ${fields.meterNumber}`,
      fields.dueDate && `Due: ${fields.dueDate}`,
      pfText,
      mdText,
    ].filter(Boolean);
    extraEl.innerHTML = extras.join(" &middot; ") || "";
    extraEl.classList.toggle("hidden", !extras.length);
  }

  // Charge breakdown table
  const chargeEl = $("extractedChargesTable");
  if (chargeEl && charges && charges.length > 0) {
    chargeEl.classList.remove("hidden");
    const chargeDiv = chargeEl.querySelector("div");
    const rows = charges.map(c => {
      const isNeg = c.amount < 0;
      let label = c.label;
      if (/(penalty|pf penalty|tod penalty|excess)/i.test(label) && c.amount > 0) {
          label += ` <i class="warning-tip" data-tip="This penalty increases your bill. It may be mitigated by load management, APFC, or solar installation.">!</i>`;
      }
      return `<tr class="${isNeg ? 'rebate-row' : ''}">
        <td>${label}</td>
        <td style="text-align:right;font-variant-numeric:tabular-nums;">${isNeg ? '−' : ''}${money(Math.abs(c.amount))}</td>
      </tr>`;
    }).join("");

    const totalRow = fields.billAmountRs
      ? `<tr class="total-row"><td><strong>Current Bill Total</strong></td><td style="text-align:right;"><strong>${money(fields.billAmountRs)}</strong></td></tr>`
      : "";

    if (chargeDiv) {
      chargeDiv.innerHTML = `<table style="width:100%;font-size:12px;border-collapse:collapse;">
        <thead><tr><th style="text-align:left;padding:4px 6px;border-bottom:2px solid var(--line);">Charge</th><th style="text-align:right;padding:4px 6px;border-bottom:2px solid var(--line);">Amount (₹)</th></tr></thead>
        <tbody>${rows}${totalRow}</tbody>
      </table>`;
    }
  } else if (chargeEl) {
    chargeEl.classList.add("hidden");
    const cd = chargeEl.querySelector("div");
    if (cd) cd.innerHTML = "";
  }

  // Billing history table
  const histEl = $("extractedHistoryTable");
  if (histEl && history && history.length > 0) {
    histEl.classList.remove("hidden");
    const histDiv = histEl.querySelector("div");
    const hRows = history.map(h => `<tr>
      <td>${h.month || '-'}</td>
      <td style="text-align:right;">${h.units != null ? h.units : '-'}</td>
      <td style="text-align:right;">${h.amount != null ? money(h.amount) : '-'}</td>
    </tr>`).join("");

    if (histDiv) {
      histDiv.innerHTML = `<table style="width:100%;font-size:12px;border-collapse:collapse;">
        <thead><tr><th style="text-align:left;padding:4px 6px;border-bottom:2px solid var(--line);">Month</th><th style="text-align:right;padding:4px 6px;border-bottom:2px solid var(--line);">Units</th><th style="text-align:right;padding:4px 6px;border-bottom:2px solid var(--line);">Amount (₹)</th></tr></thead>
        <tbody>${hRows}</tbody>
      </table>`;
    }
  } else if (histEl) {
    histEl.classList.add("hidden");
    const hd = histEl.querySelector("div");
    if (hd) hd.innerHTML = "";
  }

  const methodLabel = extractionMethod === "gemini-structured" ? "Gemini AI" : "Text regex";
  $("billExtractWarnings").textContent = warnings.length
    ? `${confidence}% · ${methodLabel}. ${warnings.join(" ")}`
    : `${confidence}% · ${methodLabel}. All fields detected.`;
}

function applyExtractedBill() {
  const result = state.extractedBill;
  if (!result?.fields) return;
  const fields = result.fields;

  // Reset billConfig so newly extracted bill items take effect
  state.billConfig = {};

  if (fields.name) {
    if ($("customerName")) $("customerName").value = fields.name;
    if ($("internalCustomerName")) $("internalCustomerName").value = fields.name;
    if ($("proposalToCustomerName")) $("proposalToCustomerName").textContent = fields.name;
  }
  if (fields.address) {
    if ($("customerAddress")) $("customerAddress").value = fields.address;
    if ($("proposalToCustomerAddress")) $("proposalToCustomerAddress").textContent = fields.address;
  }
  if (fields.connectionPhase && $("connectionPhase")) {
    const rawPhase = String(fields.connectionPhase).toLowerCase();
    $("connectionPhase").value = (rawPhase.includes("3") || rawPhase.includes("three")) ? "3-phase" : "1-phase";
  }

  // Prefer the calculated yearly average, fallback to the current month's consumption
  const targetUnits = fields.yearlyAvgUnitsKwh || fields.unitsConsumedKwh;
  if (targetUnits && $("monthlyUnits")) $("monthlyUnits").value = Math.round(targetUnits);
  if (fields.billAmountRs && $("monthlyBill")) $("monthlyBill").value = Math.round(fields.billAmountRs);
  if (fields.sanctionedLoadKw && $("sanctionedLoad")) $("sanctionedLoad").value = fields.sanctionedLoadKw;

  // Auto-set category from extracted tariff (uses boundary-safe mapping so LT-II / LT-III aren't misread as LT-I)
  if (fields.tariffCategory) {
    const cat = $("consumerCategory");
    if (cat) {
      cat.value = mapCategory(fields.tariffCategory);
      cat.dispatchEvent(new Event("change"));
    }
  }

  // Auto-set power factor if extracted
  if (fields.powerFactor) {
    const pfEl = $("currentPf");
    if (pfEl) pfEl.value = fields.powerFactor;
  }

  // Auto-fill Current Bill Breakdown if charges were detected; otherwise re-enable auto-sync
  let hasExplicitBreakdown = false;
  if (result.charges && Array.isArray(result.charges)) {
    const fc = result.charges.find(c => /fixed|स्थिर/i.test(c.label || c.desc));
    const ec = result.charges.find(c => /energy|वीज आकार/i.test(c.label || c.desc));
    const dt = result.charges.find(c => /duty|शुल्क/i.test(c.label || c.desc));
    if (fc && $("billFixedCharges")) {
      $("billFixedCharges").value = Math.round(fc.amount || 0);
      hasExplicitBreakdown = true;
    }
    if (ec && $("billEnergyCharges")) {
      $("billEnergyCharges").value = Math.round(ec.amount || 0);
      hasExplicitBreakdown = true;
    }
    if (dt && $("billElectricityDuty")) {
      $("billElectricityDuty").value = Math.round(dt.amount || 0);
      hasExplicitBreakdown = true;
    }
  }
  state.billBreakdownManualOverride = hasExplicitBreakdown;

  render();
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function updateMultiMeterKPIs() {
  const totalMeters = state.meters.length;
  const totalLoad = state.meters.reduce((s, m) => s + (Number(m.sanctionedLoad) || 0), 0);
  const totalUnits = state.meters.reduce((s, m) => s + (Number(m.monthlyUnits) || 0), 0);
  const totalAllocatedKw = round(state.meters.reduce((s, m) => s + (Number(m.allocatedKw) || 0), 0), 2);
  const isSpecialState = Boolean($("isSpecialCategoryState")?.checked);
  let totalSubsidies = 0;
  state.meters.forEach((m) => {
    totalSubsidies += calculateSingleMeterSubsidy(Number(m.allocatedKw) || 0, m.consumerCategory || "LT-I", { isSpecialCategoryState: isSpecialState });
  });

  if ($("mmTotalMetersCount")) $("mmTotalMetersCount").textContent = `${totalMeters} Flats`;
  if ($("mmTotalSanctionedLoad")) $("mmTotalSanctionedLoad").textContent = `${totalLoad} kW`;
  if ($("mmTotalMonthlyUnits")) $("mmTotalMonthlyUnits").textContent = `${totalUnits.toLocaleString('en-IN')} kWh`;
  if ($("mmTotalSubsidies")) $("mmTotalSubsidies").textContent = `₹${totalSubsidies.toLocaleString('en-IN')}`;
  if ($("mmAllocatedKwSum")) $("mmAllocatedKwSum").textContent = `${totalAllocatedKw.toFixed(1)} kW`;

  const targetCapacity = state.estimates?.recommended?.dcCapacityKw || 0;
  if ($("mmSystemSizeTarget")) $("mmSystemSizeTarget").textContent = `${targetCapacity.toFixed(1)} kW`;

  const badge = $("mmAllocationBalanceBadge");
  if (badge) {
    const diff = round(totalAllocatedKw - targetCapacity, 1);
    if (Math.abs(diff) <= 0.05 || targetCapacity === 0) {
      badge.textContent = "Balanced ✓";
      badge.style.background = "#dcfce7";
      badge.style.color = "#15803d";
    } else if (diff > 0) {
      badge.textContent = `⚠️ Over by ${diff.toFixed(1)} kW`;
      badge.style.background = "#fee2e2";
      badge.style.color = "#b91c1c";
    } else {
      badge.textContent = `⚠️ Under by ${Math.abs(diff).toFixed(1)} kW`;
      badge.style.background = "#fef3c7";
      badge.style.color = "#b45309";
    }
  }

  // Check compulsory fields
  let hasIncomplete = false;
  state.meters.forEach((m) => {
    if (!m.consumerNumber || !m.label || !(Number(m.sanctionedLoad) > 0)) {
      hasIncomplete = true;
    }
  });
  const warningEl = $("mmCompulsoryWarning");
  if (warningEl) {
    warningEl.style.display = hasIncomplete && totalMeters > 0 ? "block" : "none";
  }
}

function renderMultiMeterTable() {
  const tbody = $("mmMetersTableBody");
  if (!tbody) return;

  const totalMeters = state.meters.length;
  const isSpecialState = Boolean($("isSpecialCategoryState")?.checked);
  const activeBreakdown = state.estimates?.recommended?.meterBreakdown || [];
  const config = readConfig();
  const priceTier = config.pricing?.inverterPriceTier || "price1";

  if (tbody.contains(document.activeElement)) {
    updateMultiMeterKPIs();
    state.meters.forEach((meter) => {
      const tr = Array.from(tbody.querySelectorAll("tr")).find((row) => row.getAttribute("data-meter-id") === String(meter.id));
      if (tr) {
        const breakdownMatch = activeBreakdown.find((b) => b.id === meter.id || (meter.consumerNumber && b.consumerNumber === meter.consumerNumber));
        const effectiveAllocKw = Number(meter.allocatedKw) > 0 ? Number(meter.allocatedKw) : (Number(breakdownMatch?.allocatedKw) || 0);
        const sub = calculateSingleMeterSubsidy(effectiveAllocKw, meter.consumerCategory || "LT-I", { isSpecialCategoryState: isSpecialState });
        const inv = findInverterForCapacity(effectiveAllocKw, meter.phase || meter.connectionPhase || (effectiveAllocKw > 5.0 ? "3-phase" : "1-phase"), priceTier, meter.inverterOverride);
        const invBadge = tr.querySelector(".mm-inverter-badge");
        const subBadge = tr.querySelector(".mm-subsidy-badge");
        if (invBadge && inv.modelName) invBadge.textContent = inv.modelName;
        if (subBadge) subBadge.textContent = `₹${sub.toLocaleString('en-IN')}`;
      }
    });
    return;
  }

  let totalSubsidies = 0;
  const rowsHtml = state.meters.map((meter) => {
    const isMissingNo = !meter.consumerNumber;
    const isMissingLabel = !meter.label;
    const isMissingLoad = !(Number(meter.sanctionedLoad) > 0);
    const breakdownMatch = activeBreakdown.find((b) => b.id === meter.id || (meter.consumerNumber && b.consumerNumber === meter.consumerNumber));
    const effectiveAllocKw = Number(meter.allocatedKw) > 0 ? Number(meter.allocatedKw) : (Number(breakdownMatch?.allocatedKw) || 0);
    const sub = calculateSingleMeterSubsidy(effectiveAllocKw, meter.consumerCategory || "LT-I", { isSpecialCategoryState: isSpecialState });
    totalSubsidies += sub;
    const inv = findInverterForCapacity(effectiveAllocKw, meter.phase || meter.connectionPhase || (effectiveAllocKw > 5.0 ? "3-phase" : "1-phase"), priceTier, meter.inverterOverride);

    return `
      <tr data-meter-id="${meter.id}" style="border-bottom: 1px solid #e2e8f0; transition: background 0.15s;">
        <td style="padding: 4px 6px;">
          <input type="text" class="mm-input mm-field-label ${isMissingLabel ? 'input-error' : ''}" data-id="${meter.id}" data-field="label" value="${escapeHtml(meter.label || '')}" placeholder="e.g. Flat 101" style="width: 85px; font-size: 11px; padding: 3px 4px; border: 1px solid ${isMissingLabel ? '#ef4444' : '#cbd5e1'}; border-radius: 4px;">
        </td>
        <td style="padding: 4px 6px;">
          <input type="text" class="mm-input mm-field-cons ${isMissingNo ? 'input-error' : ''}" data-id="${meter.id}" data-field="consumerNumber" value="${escapeHtml(meter.consumerNumber || '')}" placeholder="12-digit No." style="width: 95px; font-size: 11px; padding: 3px 4px; border: 1px solid ${isMissingNo ? '#ef4444' : '#cbd5e1'}; border-radius: 4px;">
        </td>
        <td style="padding: 4px 6px;">
          <input type="number" class="mm-input mm-field-load ${isMissingLoad ? 'input-error' : ''}" data-id="${meter.id}" data-field="sanctionedLoad" min="0.5" step="0.5" value="${meter.sanctionedLoad || ''}" placeholder="kW" style="width: 50px; font-size: 11px; padding: 3px 4px; border: 1px solid ${isMissingLoad ? '#ef4444' : '#cbd5e1'}; border-radius: 4px;">
        </td>
        <td style="padding: 4px 6px;">
          <input type="number" class="mm-input mm-field-units" data-id="${meter.id}" data-field="monthlyUnits" min="0" step="1" value="${meter.monthlyUnits || 0}" style="width: 55px; font-size: 11px; padding: 3px 4px; border: 1px solid #cbd5e1; border-radius: 4px;">
        </td>
        <td style="padding: 4px 6px;">
          <input type="number" class="mm-input mm-field-bill" data-id="${meter.id}" data-field="monthlyBill" min="0" step="50" value="${meter.monthlyBill || 0}" style="width: 60px; font-size: 11px; padding: 3px 4px; border: 1px solid #cbd5e1; border-radius: 4px;">
        </td>
        <td style="padding: 4px 6px;">
          <input type="number" class="mm-input mm-field-alloc" data-id="${meter.id}" data-field="allocatedKw" min="0" max="500" step="0.1" value="${meter.allocatedKw || 0}" style="width: 58px; font-size: 11px; padding: 3px 4px; border: 1px solid #38bdf8; border-radius: 4px; font-weight: 600; color: #0284c7;">
        </td>
        <td style="padding: 4px 6px; white-space: nowrap;">
          <span class="mm-inverter-badge" style="font-size: 10px; font-weight: 600; color: #0369a1; background: #e0f2fe; padding: 2px 5px; border-radius: 4px;" title="Dedicated Inverter for this flat">${inv.modelName}</span>
        </td>
        <td style="padding: 4px 6px; white-space: nowrap;">
          <span class="mm-subsidy-badge" style="font-size: 10.5px; font-weight: 600; color: #16a34a; background: #dcfce7; padding: 2px 5px; border-radius: 4px;">₹${sub.toLocaleString('en-IN')}</span>
        </td>
        <td style="padding: 4px 4px; text-align: center;">
          <button type="button" class="mm-del-meter-btn" data-id="${meter.id}" title="Remove Flat" style="background: none; border: none; color: #ef4444; font-size: 13px; cursor: pointer; padding: 2px 4px;">✕</button>
        </td>
      </tr>
    `;
  }).join("");

  tbody.innerHTML = rowsHtml || `<tr><td colspan="9" style="padding: 14px; text-align: center; color: var(--muted); font-style: italic;">No meters added yet. Click "+ Add Flat / Meter" or upload bills above.</td></tr>`;

  updateMultiMeterKPIs();

  // Attach input event listeners
  tbody.querySelectorAll(".mm-input").forEach((input) => {
    input.addEventListener("input", (e) => {
      const id = e.target.getAttribute("data-id");
      const field = e.target.getAttribute("data-field");
      const meter = state.meters.find((m) => m.id === id);
      if (meter) {
        if (field === "sanctionedLoad" || field === "monthlyUnits" || field === "monthlyBill" || field === "allocatedKw") {
          meter[field] = Number(e.target.value) || 0;
        } else {
          meter[field] = e.target.value;
        }
        // If editing allocatedKw, update subsidy & inverter badges immediately without losing focus
        if (field === "allocatedKw") {
          const row = e.target.closest("tr");
          const subBadge = row?.querySelector(".mm-subsidy-badge");
          const invBadge = row?.querySelector(".mm-inverter-badge");
          const newSub = calculateSingleMeterSubsidy(meter.allocatedKw, meter.consumerCategory || "LT-I");
          const newInv = findInverterForCapacity(Number(meter.allocatedKw) || 0, meter.phase || meter.connectionPhase || (Number(meter.allocatedKw) > 5.0 ? "3-phase" : "1-phase"));
          if (subBadge) subBadge.textContent = `₹${newSub.toLocaleString('en-IN')}`;
          if (invBadge) invBadge.textContent = newInv.modelName;
          updateMultiMeterKPIs();
        }
      }
    });

    input.addEventListener("change", () => {
      render();
    });
  });

  tbody.querySelectorAll(".mm-del-meter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-id");
      state.meters = state.meters.filter((m) => m.id !== id);
      renderMultiMeterTable();
      render();
    });
  });
}

function setMeteringMode(mode) {
  state.meteringMode = mode;
  const singleBtn = $("meteringModeSingleBtn");
  const multiBtn = $("meteringModeMultiBtn");
  const multiSection = $("multiMeterSection");
  const singleGrid = $("singleMeterInputsGrid");

  if (mode === "multi") {
    singleBtn?.classList.remove("active");
    if (singleBtn) {
      singleBtn.style.background = "transparent";
      singleBtn.style.color = "var(--muted)";
      singleBtn.style.boxShadow = "none";
    }
    multiBtn?.classList.add("active");
    if (multiBtn) {
      multiBtn.style.background = "#ffffff";
      multiBtn.style.color = "var(--ink)";
      multiBtn.style.boxShadow = "0 1px 2px rgba(0,0,0,0.08)";
    }
    if (multiSection) multiSection.style.display = "block";
    if (singleGrid) singleGrid.style.display = "none";

    // If no meters exist yet, seed first meter from current single meter inputs
    if (state.meters.length === 0) {
      state.meters.push({
        id: "meter_" + Date.now(),
        label: $("customerName")?.value ? `${$("customerName").value}'s Flat` : "Flat 101",
        consumerNumber: "",
        consumerName: $("customerName")?.value || "",
        sanctionedLoad: Number($("sanctionedLoad")?.value) || 5,
        monthlyUnits: Number($("monthlyUnits")?.value) || 450,
        monthlyBill: Number($("monthlyBill")?.value) || 5200,
        consumerCategory: $("consumerCategory")?.value || "LT-I",
        connectionPhase: $("connectionPhase")?.value || "1-phase",
        allocatedKw: 0,
        subsidy: 0,
      });
    }
    renderMultiMeterTable();
  } else {
    multiBtn?.classList.remove("active");
    if (multiBtn) {
      multiBtn.style.background = "transparent";
      multiBtn.style.color = "var(--muted)";
      multiBtn.style.boxShadow = "none";
    }
    singleBtn?.classList.add("active");
    if (singleBtn) {
      singleBtn.style.background = "#ffffff";
      singleBtn.style.color = "var(--ink)";
      singleBtn.style.boxShadow = "0 1px 2px rgba(0,0,0,0.08)";
    }
    if (multiSection) multiSection.style.display = "none";
    if (singleGrid) singleGrid.style.display = "grid";
  }

  render();
}

let isRendering = false;
let isUpdatingBuildingStudio = false;

function selectPanelCategory(tier) {
  const activeTier = normalizePanelCategory(tier);
  state.selectedPanelCategory = activeTier;
  if ($("selectedPanelCategory")) $("selectedPanelCategory").value = activeTier;

  const isBuilding = state.proposalMode === "multi_building";
  const pType = isBuilding ? "dcr" : ($("panelType")?.value || "dcr");
  const isDcr = isBuilding || (!pType.toLowerCase().includes("nondcr") && !pType.toLowerCase().includes("non_dcr") && (pType.toLowerCase().startsWith("dcr") || pType.toLowerCase().includes("_dcr")));
  const cfgPricing = readConfig().pricing;
  const targetRate = getPanelTierRate(activeTier, isDcr, cfgPricing);
  const fallbackWp = Number($("ratesPanelWp")?.value) || Number($("panelWp")?.value) || 550;
  const targetWp = getPanelTierWp(activeTier, cfgPricing, fallbackWp);

  if ($("panelRate")) $("panelRate").value = targetRate;
  if ($("panelWp")) $("panelWp").value = targetWp;
  if ($("ratesPanelWp")) $("ratesPanelWp").value = targetWp;

  // Clear any manual override on the 'panels' cost line item so category switch always updates final cost
  if (state.breakupConfig && typeof state.breakupConfig === "object") {
    Object.values(state.breakupConfig).forEach((list) => {
      if (!Array.isArray(list)) return;
      const pItem = list.find((it) => it && it.id === "panels");
      if (pItem && pItem.isOverride) {
        pItem.isOverride = false;
      }
    });
  }

  if (isBuilding) {
    state.buildingConfig = { ...(state.buildingConfig || {}), panelRate: targetRate, panelWp: targetWp, selectedPanelCategory: activeTier };
    if ($("buildingPanelRateInput")) $("buildingPanelRateInput").value = targetRate;
    if ($("buildingPanelWpInput")) $("buildingPanelWpInput").value = targetWp;
    updateBuildingStudio({ forceSyncFromLeft: true });
  } else {
    render();
  }
}

function render() {
  if (isRendering) return;
  isRendering = true;
  try {
    const resultsPanel = document.getElementById("resultsPanel") || document.querySelector(".results-panel");
    if (resultsPanel) resultsPanel.classList.remove("blurred-overlay");

    // If in multi-meter mode, sync left-side totals if user was editing them
    if (state.meteringMode === "multi" && state.meters && state.meters.length > 0) {
      const activeId = document.activeElement ? document.activeElement.id : null;
      const isEditingLeftTotals = activeId === "monthlyUnits" || activeId === "monthlyBill" || activeId === "sanctionedLoad";
      if (isEditingLeftTotals) {
        const uVal = numberValue("monthlyUnits");
        const bVal = numberValue("monthlyBill");
        const lVal = numberValue("sanctionedLoad");
        if (state.meters.length === 1) {
          if (uVal > 0) state.meters[0].monthlyUnits = uVal;
          if (bVal > 0) state.meters[0].monthlyBill = bVal;
          if (lVal > 0) state.meters[0].sanctionedLoad = lVal;
        } else {
          const curUnits = state.meters.reduce((s, m) => s + (Number(m.monthlyUnits) || 0), 0);
          if (activeId === "monthlyUnits" && uVal > 0 && curUnits > 0 && uVal !== curUnits) {
            const factor = uVal / curUnits;
            state.meters.forEach((m) => {
              m.monthlyUnits = Math.round((Number(m.monthlyUnits) || 0) * factor);
            });
          }
          const curBill = state.meters.reduce((s, m) => s + (Number(m.monthlyBill) || 0), 0);
          if (activeId === "monthlyBill" && bVal > 0 && curBill > 0 && bVal !== curBill) {
            const factor = bVal / curBill;
            state.meters.forEach((m) => {
              m.monthlyBill = Math.round((Number(m.monthlyBill) || 0) * factor);
            });
          }
          const curLoad = state.meters.reduce((s, m) => s + (Number(m.sanctionedLoad) || 0), 0);
          if (activeId === "sanctionedLoad" && lVal > 0 && curLoad > 0 && lVal !== curLoad) {
            const factor = lVal / curLoad;
            state.meters.forEach((m) => {
              m.sanctionedLoad = Math.max(0.5, Math.round((Number(m.sanctionedLoad) || 0) * factor * 10) / 10);
            });
          }
        }
      }
    }

    // If in building mode, always refresh Building Studio so left rates and configurations propagate immediately
    if (state.proposalMode === "multi_building" || (state.buildingFlats && state.buildingFlats.length > 0)) {
      updateBuildingStudio({ skipRender: true, forceSyncFromLeft: true });
    }

  const input = readInput();
  const config = readConfig();
  const estimate = calculateEstimate(input, config);
  applyBillConfig(estimate, input);
  applySavingsConfig(estimate, input);
  applyBreakupConfig(estimate, input, config);
  state.estimates = estimate;
  const option = (state.selectedSystemIndex !== null && state.selectedSystemIndex >= 0 && state.selectedSystemIndex < estimate.options.length)
    ? estimate.options[state.selectedSystemIndex]
    : estimate.recommended;

  const isOverride = state.selectedSystemIndex !== null && estimate.options[state.selectedSystemIndex] !== estimate.recommended;
  const reasonText = isOverride ? "Manually selected option." : getGoalReason(input.goal, option);

  const isBuildingMode = state.proposalMode === "multi_building" && Boolean(state.buildingData);
  const bSummary = isBuildingMode ? state.buildingData.summary : null;
  const isLoan = input.paymentMode === "loan";
  const fin = option.financing;

  if (isBuildingMode && bSummary) {
    // Keep option fully synchronized with building studio summary
    option.dcCapacityKw = bSummary.totalBuildingCapacityKw;
    option.totalPreSubsidy = bSummary.totalBuildingGrossCost;
    option.subsidy = bSummary.totalSubsidy;
    option.netCost = bSummary.totalNetCost;
    option.monthlySavings = bSummary.totalMonthlySavings;
    option.annualSavings = bSummary.totalAnnualSavings;
    option.lifetimeSavings = bSummary.totalLifetimeSavings;
    option.monthlyGeneration = bSummary.monthlyGenerationTotal;
    option.dailyGeneration = Math.round(((bSummary.monthlyGenerationTotal || 0) / 30) * 10) / 10;
    option.annualGeneration = bSummary.annualGenerationTotal;
    option.lifetimeGeneration = bSummary.lifetimeGeneration;
    if (option.postSolarBillBreakdown) {
      option.postSolarBillBreakdown = {
        ...option.postSolarBillBreakdown,
        solarGeneration: bSummary.monthlyGenerationTotal,
        monthlySavings: bSummary.totalMonthlySavings,
        annualSavings: bSummary.totalAnnualSavings,
      };
    }
    option.paybackYears = bSummary.buildingPaybackYears;
    option.roiPercent = bSummary.totalNetCost > 0 ? (bSummary.totalAnnualSavings / bSummary.totalNetCost) * 100 : 0;
    option.inverterModel = bSummary.inverterModelSummary;
    option.inverterCapacityKw = bSummary.inverterSelection?.ratingKw || bSummary.totalBuildingCapacityKw;
    option.inverterSelection = bSummary.inverterSelection;
    option.selectedPanelCategory = bSummary.selectedPanelCategory || state.selectedPanelCategory || "C";
    if (Array.isArray(bSummary.panelTierOptions)) {
      option.panelTierOptions = bSummary.panelTierOptions;
    }
    if (bSummary.costBreakup) {
      option.costBreakup = { ...option.costBreakup, ...bSummary.costBreakup };
    }

    $("recommendationTitle").textContent = `${SYSTEM_LABELS[option.systemType] || "On-grid"} DCR solar (${bSummary.totalFlats} Flats Combined)`;
    $("recommendationReason").textContent = `Category B PM Surya Ghar shared solar rooftop installation for ${bSummary.totalFlats} residential flats.`;
    $("recommendedCapacity").textContent = `${bSummary.totalBuildingCapacityKw.toFixed(1)} kWp (${bSummary.totalBuildingPanels} Panels)`;
    $("monthlyGeneration").textContent = units(bSummary.monthlyGenerationTotal);
    $("monthlySavings").textContent = money(bSummary.totalMonthlySavings);
    $("payback").textContent = `${bSummary.buildingPaybackYears} yrs`;
  } else {
    $("recommendationTitle").textContent = `${SYSTEM_LABELS[option.systemType] || SYSTEM_LABELS[option.systemType.split('_')[0]]} ${PANEL_LABELS[option.panelType]} solar`;
    $("recommendationReason").textContent = reasonText;
    $("recommendedCapacity").textContent = `${option.dcCapacityKw.toFixed(1)} kWp`;
    $("monthlyGeneration").textContent = units(option.monthlyGeneration);
    
    if (isLoan && fin) {
      $("monthlySavings").textContent = money(fin.monthlyEmi);
      if ($("monthlySavings")?.previousElementSibling) {
        $("monthlySavings").previousElementSibling.innerHTML = `Loan EMI <i class="info-tip" data-tip="Monthly loan installment to bank partner, matched with your average electricity bill.">i</i>`;
      }
      $("payback").textContent = fin.tenureFormatted;
      if ($("payback")?.previousElementSibling) {
        $("payback").previousElementSibling.innerHTML = `Loan Payoff <i class="info-tip" data-tip="Time to 100% free solar system ownership. After this, your electricity is completely free.">i</i>`;
      }
    } else {
      $("monthlySavings").textContent = money(option.monthlySavings);
      if ($("monthlySavings")?.previousElementSibling) {
        $("monthlySavings").previousElementSibling.innerHTML = `Save/mo <i class="info-tip" data-tip="How much your monthly electricity bill will reduce. Includes tariff savings, ToD rebates, and other applicable benefits.">i</i>`;
      }
      $("payback").textContent = years(option.paybackYears);
      if ($("payback")?.previousElementSibling) {
        $("payback").previousElementSibling.innerHTML = `Payback <i class="info-tip" data-tip="Time to recover your investment. After this period, your solar system generates pure profit through bill savings.">i</i>`;
      }
    }
  }

  // Update sticky header quick-stats ribbon KPIs
  const ribbonCap = $("ribbonCapacity");
  if (ribbonCap) ribbonCap.textContent = isBuildingMode && bSummary ? `${bSummary.totalBuildingCapacityKw.toFixed(1)} kWp` : `${option.dcCapacityKw.toFixed(1)} kWp`;
  const ribbonSav = $("ribbonSavings");
  if (ribbonSav) ribbonSav.textContent = money(isBuildingMode && bSummary ? bSummary.totalMonthlySavings : option.monthlySavings);
  const ribbonPay = $("ribbonPayback");
  if (ribbonPay) ribbonPay.textContent = isBuildingMode && bSummary ? `${bSummary.buildingPaybackYears} yrs` : (isLoan && fin ? fin.tenureFormatted : years(option.paybackYears));

  // Update Financials tab summary metrics
  const activeTotalCost = isBuildingMode && bSummary ? bSummary.totalBuildingGrossCost : option.totalPreSubsidy;
  const finTotal = $("financialTotalCost");
  if (finTotal) finTotal.textContent = money(activeTotalCost);
  const finSub = $("financialSubsidy");
  if (finSub) finSub.textContent = `- ${money(isBuildingMode && bSummary ? bSummary.totalSubsidy : option.subsidy)}`;
  const finNet = $("financialNetCost");
  if (finNet) finNet.textContent = money(isBuildingMode && bSummary ? bSummary.totalNetCost : option.netCost);

  // Update Payment Schedule amounts (30% / 60% / 10%) based on Total System Cost & bank details visibility
  const paySchedule = calculatePaymentSchedule(activeTotalCost);
  if ($("paymentPhase1Amt")) $("paymentPhase1Amt").textContent = money(paySchedule[0].amount);
  if ($("paymentPhase2Amt")) $("paymentPhase2Amt").textContent = money(paySchedule[1].amount);
  if ($("paymentPhase3Amt")) $("paymentPhase3Amt").textContent = money(paySchedule[2].amount);
  const hideBank = Boolean($("hideBankDetails")?.checked);
  if ($("bankingDetailsCard")) $("bankingDetailsCard").style.display = hideBank ? "none" : "";
  if ($("paymentScheduleAndBankCard")) $("paymentScheduleAndBankCard").style.gridTemplateColumns = hideBank ? "1fr" : "1.45fr 1fr";

  // Check cost per watt limit (> 60 Rs/W)
  const dcWp = option.dcCapacityKw * 1000;
  const costPerWatt = dcWp > 0 ? (option.totalPreSubsidy / dcWp) : 0;
  const costPerWattWarnEl = $("financialCostPerWattWarning");
  const costPerWattMsgEl = $("financialCostPerWattMsg");
  if (costPerWattWarnEl) {
    if (costPerWatt > 60) {
      costPerWattWarnEl.style.display = "block";
      if (costPerWattMsgEl) {
        costPerWattMsgEl.innerHTML = `Total cost before subsidy after margin is <strong>₹${costPerWatt.toFixed(1)}/W</strong>, which exceeds the benchmark of <strong>₹60/W</strong>. Consider adjusting margin or component rates.`;
      }
    } else {
      costPerWattWarnEl.style.display = "none";
    }
  }

  // Update Multi-Meter Financial Subsidy Card if active
  const multiSubCard = $("financialMultiSubsidyCard");
  const multiSubList = $("financialMultiSubsidyList");
  const multiSubCount = $("financialMultiSubsidyCount");

  if (multiSubCard && multiSubList) {
    if (isBuildingMode && state.buildingData?.flatLedger?.length > 1) {
      multiSubCard.style.display = "block";
      if (multiSubCount) {
        const eligibleCount = state.buildingData.flatLedger.filter((f) => f.subsidy > 0).length;
        multiSubCount.textContent = `${eligibleCount} of ${state.buildingData.flatLedger.length} Flats · ${state.buildingData.flatLedger.length} Separate Inverters`;
      }
      multiSubList.innerHTML = state.buildingData.flatLedger
        .map((f) => `
          <div style="background: #ffffff; border: 1px solid #dcfce7; border-radius: 6px; padding: 6px 10px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2px;">
              <strong style="font-size: 11.5px; color: var(--ink);"><span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: ${f.color || '#2563eb'}; margin-right: 5px;"></span>Flat ${escapeHtml(f.flatNo)} (${escapeHtml(f.customerName || 'Resident')})</strong>
              <span style="font-size: 11px; font-weight: 700; color: #15803d;">₹${Number(f.subsidy).toLocaleString('en-IN')}</span>
            </div>
            <div style="font-size: 10.5px; color: var(--muted); display: flex; justify-content: space-between;">
              <span>${f.panels} Panels · ${Number(f.allocatedKw || 0).toFixed(2)} kWp</span>
              <span>${f.monthlyUnits} kWh/mo</span>
            </div>
            <div style="font-size: 10.5px; color: #0369a1; font-weight: 600; margin-top: 3px; padding-top: 3px; border-top: 1px dashed #dcfce7; display: flex; justify-content: space-between;">
              <span>⚡ ${escapeHtml(f.inverterModel || "Grid-Tied Inverter")}</span>
              ${state.internalUnlocked && f.inverterCost ? `<span>₹${Number(f.inverterCost).toLocaleString('en-IN')}</span>` : ''}
            </div>
          </div>
        `)
        .join("");
    } else if (state.meteringMode === "multi" && option.meterBreakdown && option.meterBreakdown.length > 1) {
      multiSubCard.style.display = "block";
      if (multiSubCount) {
        const eligibleCount = option.meterBreakdown.filter((m) => m.subsidy > 0).length;
        multiSubCount.textContent = `${eligibleCount} of ${option.meterBreakdown.length} Flats · ${option.meterBreakdown.length} Separate Inverters`;
      }
      multiSubList.innerHTML = option.meterBreakdown
        .map((m) => `
          <div style="background: #ffffff; border: 1px solid #dcfce7; border-radius: 6px; padding: 6px 10px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2px;">
              <strong style="font-size: 11.5px; color: var(--ink);">${escapeHtml(m.label || m.consumerName || 'Flat')}</strong>
              <span style="font-size: 11px; font-weight: 600; color: #15803d;">₹${m.subsidy.toLocaleString('en-IN')}</span>
            </div>
            <div style="font-size: 10.5px; color: var(--muted); display: flex; justify-content: space-between;">
              <span>${m.allocatedKw} kWp Allocated</span>
              <span>${m.monthlyUnits} kWh/mo</span>
            </div>
            <div style="font-size: 10.5px; color: #0369a1; font-weight: 600; margin-top: 3px; padding-top: 3px; border-top: 1px dashed #dcfce7; display: flex; justify-content: space-between;">
              <span>⚡ ${escapeHtml(m.inverterModel || "Grid-Tied Inverter")}</span>
              ${state.internalUnlocked && m.inverterCost ? `<span>₹${Number(m.inverterCost).toLocaleString('en-IN')}</span>` : ''}
            </div>
          </div>
        `)
        .join("");
    } else {
      multiSubCard.style.display = "none";
    }
  }

  // Update allocation bar targets, live inverter badges, and meters in multi-meter panel
  if (state.meteringMode === "multi") {
    renderMultiMeterTable();
  }

  $("sanctionStatus").textContent = estimate.sanctionedStatus.label;
  $("sanctionStatus").className = `status-pill ${estimate.sanctionedStatus.level}`;

  const isInstalled = $("solarInstalled")?.checked;
  if (isInstalled) {
    $("recommendationTitle").textContent = `${SYSTEM_LABELS[option.systemType] || SYSTEM_LABELS[option.systemType.split('_')[0]]} ${PANEL_LABELS[option.panelType]} solar`;
    $("recommendedCapacity").previousElementSibling.innerHTML = `Installed capacity <i class="info-tip" data-tip="The capacity of the solar system already installed.">i</i>`;
  } else if (!isBuildingMode) {
    $("recommendationTitle").textContent = `${SYSTEM_LABELS[option.systemType] || SYSTEM_LABELS[option.systemType.split('_')[0]]} ${PANEL_LABELS[option.panelType]} solar`;
    $("recommendedCapacity").previousElementSibling.innerHTML = `Size <i class="info-tip" data-tip="Recommended solar system capacity in kilowatts peak (kWp). Based on your consumption, roof area, and sanctioned load.">i</i>`;
  }

  // Panel layout
  const pl = estimate.panelLayout;
  if ($("panelCount")) $("panelCount").textContent = isBuildingMode && bSummary ? `${bSummary.totalBuildingPanels} panels` : `${pl.numPanels} panels`;
  if ($("panelAreaRequired")) $("panelAreaRequired").textContent = isBuildingMode && bSummary ? `${Math.round(bSummary.totalBuildingPanels * 27.5)} sq ft` : `${pl.totalAreaSqft} sq ft (${pl.totalAreaSqm} m²)`;
  if ($("panelSpec")) $("panelSpec").textContent = isBuildingMode ? `1123 × 2279 mm · ${state.buildingConfig?.panelWp || 550} Wp Tier-1 DCR` : `${pl.panelDimensions} · ${pl.panelWp} Wp`;
  if ($("areaFitStatus")) {
    if (isBuildingMode && bSummary) {
      const avail = state.buildingConfig?.roofArea || bSummary.requiredRoofAreaSqft;
      $("areaFitStatus").textContent = `Fits in ${avail} sq ft`;
      $("areaFitStatus").className = "status-pill";
    } else if (pl.fitsInArea === null) {
      $("areaFitStatus").textContent = "Area not specified";
      $("areaFitStatus").className = "status-pill review";
    } else if (pl.fitsInArea) {
      $("areaFitStatus").textContent = `Fits in ${pl.availableAreaSqft} sq ft`;
      $("areaFitStatus").className = "status-pill";
    } else {
      const deficit = pl.totalAreaSqft - pl.availableAreaSqft;
      $("areaFitStatus").textContent = `Needs ${deficit} sq ft more`;
      $("areaFitStatus").className = "status-pill warn";
    }
  }

  renderComparison(estimate.options, option);
  renderBreakup(option, input, input.customerView, config);
  renderFinancing(option, input);
  renderNotes(option, input);
  updateProposalSectionsStatus(option, input);
  syncCadPdfBtnVisual();
  renderExtractedBill(state.extractedBill);
  renderDiagram(pl, input);

  // Sync Proposal Preview Card: Prepared For (To)
  if ($("proposalToCustomerName")) {
    $("proposalToCustomerName").textContent = isBuildingMode ? (state.buildingConfig?.buildingName || state.buildingData?.buildingName || $("customerName")?.value || "Shivaji Heights Co-op Housing Society") : (input.customerName || "Valued Customer");
  }
  if ($("proposalToCustomerAddress")) {
    $("proposalToCustomerAddress").textContent = isBuildingMode ? (state.buildingConfig?.buildingAddress || state.buildingData?.buildingAddress || $("customerAddress")?.value || "Baner, Pune, Maharashtra - 411045") : (input.customerAddress || "Pune, Maharashtra");
  }
  if ($("proposalToCustomerPhone")) {
    $("proposalToCustomerPhone").textContent = isBuildingMode ? "Society Management Office" : (input.mobileNumber || "—");
  }
  if ($("proposalToCustomerLoad")) {
    $("proposalToCustomerLoad").textContent = isBuildingMode && bSummary ? `${bSummary.totalSanctionedLoad} kW (${bSummary.totalFlats} Flats)` : `${input.sanctionedLoad || 5} kW`;
  }
  if ($("proposalToCustomerCategory")) {
    $("proposalToCustomerCategory").textContent = isBuildingMode ? "Category B Shared Residential (PM Surya Ghar)" : (input.consumerCategory || "LT-I Residential");
  }
  if ($("proposalToCustomerUnits")) {
    $("proposalToCustomerUnits").textContent = isBuildingMode && bSummary ? `${bSummary.totalMonthlyUnits.toLocaleString("en-IN")} units/month` : `${input.monthlyUnits || 450} units`;
  }

  // Update Panel Spec in Material / Warranty Table & Proposal Selector
  const activePanelWp = estimate.panelLayout?.panelWp || 550;
  const currentPanelType = $("panelType")?.value || option.panelType || "dcr";
  const customSpec = state.panelSpecCustom || $("proposalPanelSpecCustom")?.value || "";
  const calculatedPanelSpec = getPanelSpecificationText(currentPanelType, customSpec, activePanelWp);
  const effectivePanelSpec = state.panelSpec || calculatedPanelSpec;

  if ($("warrantyPanelSpec")) {
    $("warrantyPanelSpec").textContent = effectivePanelSpec;
  }
  if ($("proposalPanelTypeSelect")) {
    if (state.isCustomPanelSpec || state.panelSpecCustom) {
      $("proposalPanelTypeSelect").value = "custom";
      if ($("proposalPanelSpecCustom")) {
        $("proposalPanelSpecCustom").style.display = "inline-block";
        if (customSpec && $("proposalPanelSpecCustom").value !== customSpec) {
          $("proposalPanelSpecCustom").value = customSpec;
        }
      }
    } else {
      if (Array.from($("proposalPanelTypeSelect").options).some(o => o.value === currentPanelType)) {
        $("proposalPanelTypeSelect").value = currentPanelType;
      }
      if ($("proposalPanelSpecCustom")) {
        $("proposalPanelSpecCustom").style.display = "none";
      }
    }
  }

  // MSEDCL Electricity Bill Comparison (Side-by-Side Left: Before Solar vs Right: After Solar)
  const currentBillContainer = $("msebCurrentBillContainer");
  const postSolarBillContainer = $("msebPostSolarBillContainer");
  if (currentBillContainer && postSolarBillContainer) {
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
    const postSolarEnergy = ps.energyCharge !== undefined ? ps.energyCharge : 0;
    const postSolarWheeling = ps.wheelingCharge !== undefined ? ps.wheelingCharge : 0;
    const postSolarFac = ps.facCharge !== undefined ? ps.facCharge : 0;
    const postSolarDuty = ps.duty !== undefined ? ps.duty : 0;
    const postSolarPayable = ps.netPayable !== undefined ? ps.netPayable : (postSolarFixed + postSolarEnergy + postSolarWheeling + postSolarFac + postSolarDuty);
    const monthlySavings = ps.monthlySavings !== undefined ? ps.monthlySavings : Math.max(0, totalCurrentBill - postSolarPayable);
    const annualSavings = ps.annualSavings !== undefined ? ps.annualSavings : (monthlySavings * 12);

    let leftHtml = "";
    if (state.internalUnlocked && option.currentBillBreakdownList && option.currentBillBreakdownList.length > 0) {
      leftHtml += `
      <table style="width: 100% !important; min-width: 0 !important; max-width: 100% !important; table-layout: fixed; border-collapse: collapse; font-size: 12px;">
        <colgroup>
          <col style="width: 44%;">
          <col style="width: 25%;">
          <col style="width: 23%;">
          <col style="width: 8%;">
        </colgroup>
        <thead>
          <tr style="border-bottom: 2px solid #cbd5e1; background: #f8fafc;">
            <th style="padding: 5px 6px; text-align: left; color: #475569;">Component</th>
            <th style="padding: 5px 4px; text-align: right; color: #475569;">Override</th>
            <th style="padding: 5px 6px; text-align: right; color: #475569;">Amount</th>
            <th style="text-align: center;"></th>
          </tr>
        </thead>
        <tbody>
          <tr style="border-bottom: 1px solid #e2e8f0; background: #f8fafc;">
            <td colspan="2" style="padding: 5px 6px; color: #475569;">एकूण वीज वापर (Units Consumed)</td>
            <td colspan="2" style="padding: 5px 6px; text-align: right; font-weight: 600;">${units} kWh</td>
          </tr>`;
      option.currentBillBreakdownList.forEach((item, index) => {
        let isOverridden = state.billConfig[option.systemType]?.[index]?.isOverride;
        let hiddenStyle = item.isHidden ? 'opacity: 0.45; text-decoration: line-through;' : '';
        let rowBg = index % 2 === 0 ? 'background: #fafafa;' : '';
        leftHtml += `
          <tr style="border-bottom: 1px solid #e2e8f0; ${rowBg}">
            <td style="padding: 5px 6px; ${hiddenStyle}">${item.label}</td>
            <td style="padding: 5px 2px; text-align: right;">
              <input type="number" class="override-bill" data-sys="${option.systemType}" data-idx="${index}" value="${Math.round(item.value)}"
                style="width: 78px; text-align: right; padding: 3px 4px; font-size: 12px; font-variant-numeric: tabular-nums; border: 1px solid ${isOverridden ? 'var(--primary)' : 'var(--line)'}; border-radius: 4px; ${item.isHidden ? 'opacity: 0.45;' : ''}">
            </td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 600; ${hiddenStyle}">₹${Math.round(item.value).toLocaleString("en-IN")}</td>
            <td style="width: 28px; text-align: center; padding: 0;">
              <button class="icon-btn action-btn bill-toggle-hide" data-idx="${index}" data-sys="${option.systemType}" title="${item.isHidden ? 'Show' : 'Hide'}" style="cursor:pointer; background:none; border:none; padding:2px; font-size: 14px;">${item.isHidden ? '👁️' : '🚫'}</button>
            </td>
          </tr>`;
      });
      leftHtml += `
          <tr style="border-bottom: 2px solid #cbd5e1; background: #f1f5f9;">
            <td colspan="2" style="padding: 6px 6px; font-weight: 700; color: #1e293b;">चालू वीज देयक (Current Monthly Bill)</td>
            <td colspan="2" style="padding: 6px 6px; text-align: right; font-weight: 700; color: #1e293b;">₹${totalCurrentBill.toLocaleString("en-IN")}</td>
          </tr>
          <tr style="background: #fee2e2;">
            <td colspan="2" style="padding: 7px 6px; font-weight: 800; color: #991b1b;">देयकाची निव्वळ रक्कम (Net Bill Payable)</td>
            <td colspan="2" style="padding: 7px 6px; text-align: right; font-weight: 800; font-size: 13px; color: #dc2626;">₹${totalCurrentBill.toLocaleString("en-IN")}</td>
          </tr>
        </tbody>
      </table>`;
      currentBillContainer.innerHTML = leftHtml;

      currentBillContainer.querySelectorAll(".override-bill").forEach(el => {
        el.addEventListener("change", (e) => {
          let sys = e.target.dataset.sys;
          let idx = parseInt(e.target.dataset.idx);
          let val = parseFloat(e.target.value);
          if (!isNaN(val)) {
            state.billConfig[sys][idx].isOverride = true;
            state.billConfig[sys][idx].overrideValue = val;
            render();
          }
        });
      });

      currentBillContainer.querySelectorAll(".bill-toggle-hide").forEach(el => {
        el.addEventListener("click", (e) => {
          let btn = e.target.closest("button");
          if (!btn) return;
          let sys = btn.dataset.sys;
          let idx = parseInt(btn.dataset.idx);
          state.billConfig[sys][idx].isHidden = !state.billConfig[sys][idx].isHidden;
          render();
        });
      });
    } else {
      leftHtml += `
      <table style="width: 100% !important; min-width: 0 !important; max-width: 100% !important; table-layout: fixed; border-collapse: collapse; font-size: 12px;">
        <colgroup>
          <col style="width: 60%;">
          <col style="width: 40%;">
        </colgroup>
        <tbody>
          <tr style="border-bottom: 1px solid #e2e8f0; background: #f8fafc;">
            <td style="padding: 5px 6px; color: #475569;">एकूण वीज वापर (Monthly Units Consumed)</td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 600;">${units} kWh</td>
          </tr>`;
      if (cb.items && Array.isArray(cb.items) && cb.items.length > 0) {
        cb.items.forEach((item, idx) => {
          let label = item.label || "Charge";
          if (/demand/i.test(label) && !/fixed/i.test(label)) {
            label = label.replace(/demand\s*charges/i, "स्थिर आकार (Fixed Charges)").replace(/demand/i, "Fixed");
          }
          let rowBg = idx % 2 === 0 ? '' : 'background: #f8fafc;';
          leftHtml += `
          <tr style="border-bottom: 1px solid #e2e8f0; ${rowBg}">
            <td style="padding: 5px 6px; color: #334155;">${label}</td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 600;">₹${Math.round(item.amount).toLocaleString("en-IN")}</td>
          </tr>`;
        });
      } else {
        leftHtml += `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 5px 6px; color: #334155;">स्थिर आकार (Fixed Charges)</td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 600;">₹${fixedCharge.toLocaleString("en-IN")}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e2e8f0; background: #f8fafc;">
            <td style="padding: 5px 6px; color: #334155;">वीज आकार (Energy Charges)</td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 600;">₹${energyCharge.toLocaleString("en-IN")}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 5px 6px; color: #334155;">वहन आकार (Wheeling Charges @ 1.60/U)</td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 600;">₹${wheelingCharge.toLocaleString("en-IN")}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e2e8f0; background: #f8fafc;">
            <td style="padding: 5px 6px; color: #334155;">इंधन समायोजन (Fuel Adjustment - FAC)</td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 600;">₹${facCharge.toLocaleString("en-IN")}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 5px 6px; color: #334155;">वीज शुल्क (Electricity Duty 16%)</td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 600;">₹${duty.toLocaleString("en-IN")}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e2e8f0; background: #f8fafc;">
            <td style="padding: 5px 6px; color: #334155;">इतर आकार / कर (Other Charges / Tax)</td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 600;">₹0</td>
          </tr>`;
      }
      leftHtml += `
          <tr style="border-bottom: 2px solid #cbd5e1; background: #f1f5f9;">
            <td style="padding: 6px 6px; font-weight: 700; color: #1e293b;">चालू वीज देयक (Current Monthly Bill)</td>
            <td style="padding: 6px 6px; text-align: right; font-weight: 700; color: #1e293b;">₹${totalCurrentBill.toLocaleString("en-IN")}</td>
          </tr>
          <tr style="background: #fee2e2;">
            <td style="padding: 7px 6px; font-weight: 800; color: #991b1b;">देयकाची निव्वळ रक्कम (Net Bill Payable)</td>
            <td style="padding: 7px 6px; text-align: right; font-weight: 800; font-size: 13px; color: #dc2626;">₹${totalCurrentBill.toLocaleString("en-IN")}</td>
          </tr>
        </tbody>
      </table>`;
      currentBillContainer.innerHTML = leftHtml;
    }

    postSolarBillContainer.innerHTML = `
      <table style="width: 100% !important; min-width: 0 !important; max-width: 100% !important; table-layout: fixed; border-collapse: collapse; font-size: 12px;">
        <colgroup>
          <col style="width: 60%;">
          <col style="width: 40%;">
        </colgroup>
        <tbody>
          <tr style="border-bottom: 1px solid #dcfce7; background: #f0fdf4;">
            <td style="padding: 5px 6px; color: #166534;">सौर ऊर्जा निर्मिती (Solar Generation)</td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 700; color: #16a34a;">${genUnits} kWh</td>
          </tr>
          <tr style="border-bottom: 1px solid #dcfce7;">
            <td style="padding: 5px 6px; color: #166534;">साठवलेले सौर युनिट्स (Banked Solar Units)</td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 600; color: #0d9488;">${bankedUnits} kWh</td>
          </tr>
          <tr style="border-bottom: 1px solid #e2e8f0; background: #f8fafc;">
            <td style="padding: 5px 6px; color: #334155;">स्थिर आकार (Fixed Charges)</td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 600;">₹${postSolarFixed.toLocaleString("en-IN")}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 5px 6px; color: #334155;">वीज आकार (Energy Charges)</td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 600; color: #16a34a;">₹${postSolarEnergy.toLocaleString("en-IN")}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e2e8f0; background: #f8fafc;">
            <td style="padding: 5px 6px; color: #334155;">वहन आकार (Wheeling Charges)</td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 600; color: #16a34a;">₹${postSolarWheeling.toLocaleString("en-IN")}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 5px 6px; color: #334155;">इंधन समायोजन (Fuel Adjustment - FAC)</td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 600; color: #16a34a;">₹${postSolarFac.toLocaleString("en-IN")}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e2e8f0; background: #f8fafc;">
            <td style="padding: 5px 6px; color: #334155;">वीज शुल्क (Electricity Duty)</td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 600; color: #16a34a;">₹${postSolarDuty.toLocaleString("en-IN")}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 5px 6px; color: #334155;">इतर आकार / कर (Other Charges / Tax)</td>
            <td style="padding: 5px 6px; text-align: right; font-weight: 600; color: #16a34a;">₹0</td>
          </tr>
          <tr style="border-bottom: 2px solid #86efac; background: #f0fdf4;">
            <td style="padding: 6px 6px; font-weight: 700; color: #166534;">देयकाची निव्वळ रक्कम (Net Bill Payable)</td>
            <td style="padding: 6px 6px; text-align: right; font-weight: 800; font-size: 13px; color: #15803d;">₹${postSolarPayable.toLocaleString("en-IN")}</td>
          </tr>
          <tr style="background: #ecfdf5; border-top: 1px dashed #10b981;">
            <td style="padding: 6px 6px; font-weight: 800; color: #065f46;">निव्वळ मासिक बचत (Net Monthly Savings)</td>
            <td style="padding: 6px 6px; text-align: right; font-weight: 800; font-size: 13.5px; color: #059669;">₹${monthlySavings.toLocaleString("en-IN")}/mo</td>
          </tr>
          <tr style="background: #d1fae5;">
            <td style="padding: 6px 6px; font-weight: 800; color: #064e3b;">वार्षिक वीज बचत (Projected Annual Savings)</td>
            <td style="padding: 6px 6px; text-align: right; font-weight: 800; font-size: 13px; color: #047857;">₹${annualSavings.toLocaleString("en-IN")}/yr</td>
          </tr>
        </tbody>
      </table>`;
  }

  // Sync sidebar current bill breakdown values whenever auto-synced or cleared
  const syncCb = option.currentBillBreakdown || {};
  const syncFixed = syncCb.fixedCharge !== undefined ? syncCb.fixedCharge : 130;
  const syncEnergy = syncCb.energyCharge || 0;
  const syncDuty = syncCb.duty || 0;
  if ($("billFixedCharges") && document.activeElement !== $("billFixedCharges")) {
    if (!state.billBreakdownManualOverride || !$("billFixedCharges").value || !input.billFixedCharges) {
      $("billFixedCharges").value = Math.round(syncFixed);
    }
  }
  if ($("billEnergyCharges") && document.activeElement !== $("billEnergyCharges")) {
    if (!state.billBreakdownManualOverride || !$("billEnergyCharges").value || !input.billEnergyCharges) {
      $("billEnergyCharges").value = Math.round(syncEnergy);
    }
  }
  if ($("billElectricityDuty") && document.activeElement !== $("billElectricityDuty")) {
    if (!state.billBreakdownManualOverride || !$("billElectricityDuty").value || !input.billElectricityDuty) {
      $("billElectricityDuty").value = Math.round(syncDuty);
    }
  }

  // Report Display: toggle visibility of optional sections
  const hidePayback = $("hidePayback")?.checked || $("hideCost")?.checked;
  const hideAreaFit = $("hideAreaFit")?.checked;
  const hideSubsidy = $("hideSubsidy")?.checked;

  if ($("costBreakup")?.closest("details")) {
    $("costBreakup").closest("details").style.display = $("hideCost")?.checked ? "none" : "";
  }

  // Payback card in summary metrics
  if ($("paybackCard")) $("paybackCard").style.display = hidePayback ? "none" : "";
  // Payback column in comparison table
  document.querySelectorAll(".payback-col").forEach(el => el.style.display = hidePayback ? "none" : "");

  // Area fit status pill
  if ($("areaFitStatus")) $("areaFitStatus").style.display = hideAreaFit ? "none" : "";

  // Subsidy column in comparison table + subsidy row in cost breakup
  document.querySelectorAll(".subsidy-col").forEach(el => el.style.display = hideSubsidy ? "none" : "");
  // Live-highlight required proposal items in the form
  try { updateRequiredFieldsHighlights(); } catch (_) {}
  } finally {
    isRendering = false;
  }
}

let cadListenersAttached = false;

function renderLayersPanel(cad, state) {
  const container = $("cadLayersList");
  if (!container || !state) return;

  const isDrawingLocked = !!(state && state.isLocked);

  const totalLayersCount = $("cadLayersTotalCount");
  if (totalLayersCount) {
    const activeElements =
      (state.cutouts?.length || 0) +
      (state.pathways?.length || 0) +
      (state.panelsCount || 0) +
      (state.imageLoaded ? 1 : 0) +
      1;
    totalLayersCount.textContent = `${activeElements} items`;
  }

  // Display topmost layer at the top of the stack (standard CAD hierarchy)
  const displayOrder = [...state.order].reverse();

  let html = "";

  displayOrder.forEach((layerName) => {
    const isVisible = state.visible[layerName] !== false;
    const opacity = state.opacity[layerName] ?? 1.0;
    const opacityPercent = Math.round(opacity * 100);

    let layerIcon = "📄";
    let layerTitle = layerName;
    let countBadge = "";
    let itemsHtml = "";
    let isLayerActive = false;

    if (layerName === "panels") {
      layerIcon = "☀️";
      layerTitle = "Solar Panels";
      countBadge = `${state.panelsCount} placed`;
      isLayerActive = (state.selectedItem && state.selectedItem.type === "panel") ||
        (state.selectedItems && state.selectedItems.some((s) => s.type === "panel"));

      if (state.panels && state.panels.length > 0) {
        itemsHtml = state.panels
          .map((p) => {
            const isItemActive = cad.isSelected ? cad.isSelected("panel", p) : (state.selectedItem && state.selectedItem.id === p.id);
            const pOpPercent = Math.round((p.opacity ?? 1.0) * 100);
            return `
              <div class="cad-component-row ${isItemActive ? "active" : ""}" data-comp-type="panel" data-comp-id="${p.id}" title="Click to select on canvas">
                <div class="cad-component-info">
                  <span>☀️</span>
                  <span>Panel #${p.index}</span>
                  <span style="color: #64748b; font-size: 10px;">(${pOpPercent}%)</span>
                </div>
                <div class="cad-component-actions" ${isDrawingLocked ? 'style="display: none;"' : ''}>
                  <button type="button" class="cad-layer-btn comp-move-up-btn" data-type="panel" data-id="${p.id}" title="Move Up in stack">▲</button>
                  <button type="button" class="cad-layer-btn comp-move-down-btn" data-type="panel" data-id="${p.id}" title="Move Down in stack">▼</button>
                  <button type="button" class="cad-layer-btn comp-del-btn" data-type="panel" data-id="${p.id}" style="color: #f87171;" title="Delete & return to latent pool">✕</button>
                </div>
              </div>
            `;
          })
          .join("");
      } else {
        itemsHtml = `<div style="font-size: 9.5px; color: #64748b; padding: 2px 4px; font-style: italic;">No panels placed yet</div>`;
      }
    } else if (layerName === "cutouts") {
      layerIcon = "➖";
      layerTitle = "Cutout Obstacles";
      countBadge = `${state.cutouts.length} zones`;
      isLayerActive = (state.selectedItem && state.selectedItem.type === "cutout") ||
        (state.selectedItems && state.selectedItems.some((s) => s.type === "cutout"));

      if (state.cutouts && state.cutouts.length > 0) {
        itemsHtml = state.cutouts
          .map((c, idx) => {
            const isItemActive = cad.isSelected ? cad.isSelected("cutout", c) : (state.selectedItem && state.selectedItem.id === c.id);
            const shapeIcon = c.shape === "circle" ? "⚪" : c.shape === "l_shape" ? "⌐" : "▭";
            const cOpPercent = Math.round((c.opacity ?? 1.0) * 100);
            return `
              <div class="cad-component-row ${isItemActive ? "active" : ""}" data-comp-type="cutout" data-comp-id="${c.id}" title="Click to select on canvas">
                <div class="cad-component-info">
                  <span>${shapeIcon}</span>
                  <span>${c.label || "Cutout " + (idx + 1)}</span>
                  <span style="color: #ef4444; font-size: 10px;">(${cOpPercent}%)</span>
                </div>
                <div class="cad-component-actions" ${isDrawingLocked ? 'style="display: none;"' : ''}>
                  <button type="button" class="cad-layer-btn comp-move-up-btn" data-type="cutout" data-id="${c.id}" title="Move Up in stack">▲</button>
                  <button type="button" class="cad-layer-btn comp-move-down-btn" data-type="cutout" data-id="${c.id}" title="Move Down in stack">▼</button>
                  <button type="button" class="cad-layer-btn comp-del-btn" data-type="cutout" data-id="${c.id}" style="color: #f87171;" title="Delete obstacle">✕</button>
                </div>
              </div>
            `;
          })
          .join("");
      } else {
        itemsHtml = `<div style="font-size: 9.5px; color: #64748b; padding: 2px 4px; font-style: italic;">No cutouts drawn</div>`;
      }
    } else if (layerName === "pathways") {
      layerIcon = "🚶";
      layerTitle = "Walkways";
      countBadge = `${state.pathways.length} corridors`;
      isLayerActive = (state.selectedItem && state.selectedItem.type === "pathway") ||
        (state.selectedItems && state.selectedItems.some((s) => s.type === "pathway"));

      if (state.pathways && state.pathways.length > 0) {
        itemsHtml = state.pathways
          .map((pw, idx) => {
            const isItemActive = cad.isSelected ? cad.isSelected("pathway", pw) : (state.selectedItem && state.selectedItem.id === pw.id);
            const pwOpPercent = Math.round((pw.opacity ?? 1.0) * 100);
            return `
              <div class="cad-component-row ${isItemActive ? "active" : ""}" data-comp-type="pathway" data-comp-id="${pw.id}" title="Click to select on canvas">
                <div class="cad-component-info">
                  <span>🚶</span>
                  <span>${pw.label || "Walkway " + (idx + 1)}</span>
                  <span style="color: #eab308; font-size: 10px;">(${pwOpPercent}%)</span>
                </div>
                <div class="cad-component-actions" ${isDrawingLocked ? 'style="display: none;"' : ''}>
                  <button type="button" class="cad-layer-btn comp-move-up-btn" data-type="pathway" data-id="${pw.id}" title="Move Up in stack">▲</button>
                  <button type="button" class="cad-layer-btn comp-move-down-btn" data-type="pathway" data-id="${pw.id}" title="Move Down in stack">▼</button>
                  <button type="button" class="cad-layer-btn comp-del-btn" data-type="pathway" data-id="${pw.id}" style="color: #f87171;" title="Delete walkway">✕</button>
                </div>
              </div>
            `;
          })
          .join("");
      } else {
        itemsHtml = `<div style="font-size: 9.5px; color: #64748b; padding: 2px 4px; font-style: italic;">No walkways placed</div>`;
      }
    } else if (layerName === "roof") {
      layerIcon = "📐";
      layerTitle = "Base Roof Boundary";
      countBadge = `${state.roofLengthFt || 30} × ${state.roofBreadthFt || 20} ft`;
      isLayerActive = (state.selectedItem && state.selectedItem.type === "roof") ||
        (state.selectedItems && state.selectedItems.some((s) => s.type === "roof"));
      itemsHtml = `
        <div class="cad-component-row ${isLayerActive ? "active" : ""}" data-comp-type="roof" data-comp-id="roof_main" title="Click to select base roof">
          <div class="cad-component-info">
            <span>🟢</span>
            <span>Measured Boundary (${(state.roofLengthFt || 30) * (state.roofBreadthFt || 20)} sq ft)</span>
          </div>
        </div>
      `;
    } else if (layerName === "image") {
      layerIcon = "🖼️";
      layerTitle = "Aerial Roof Image";
      countBadge = state.imageLoaded ? "Active" : "None";
      isLayerActive = (state.selectedItem && state.selectedItem.type === "image") ||
        (state.selectedItems && state.selectedItems.some((s) => s.type === "image"));
      itemsHtml = `
        <div class="cad-component-row ${isLayerActive ? "active" : ""}" data-comp-type="image" data-comp-id="roof_image" title="Click to select image">
          <div class="cad-component-info">
            <span>🖼️</span>
            <span>${state.imageLoaded ? "Imported Site Photo" : "No image imported"}</span>
          </div>
        </div>
      `;
    }

    html += `
      <div class="cad-layer-card ${isLayerActive ? "active" : ""}" data-layer-name="${layerName}">
        <div class="cad-layer-top-row">
          <div class="cad-layer-title" data-layer-name="${layerName}" title="Layer: ${layerTitle}">
            <span>${layerIcon}</span>
            <span>${layerTitle}</span>
            <span style="font-size: 10px; color: #94a3b8; font-weight: 500;">(${countBadge})</span>
          </div>
          <div class="cad-layer-actions">
            ${layerName === "panels" ? '<button type="button" class="cad-layer-btn select-all-panels-btn" title="Select All Panels (or drag-select on canvas)" style="font-size: 10px; font-weight: 600; color: #38bdf8;">⊞ All</button>' : ''}
            <button type="button" class="cad-layer-btn layer-vis-btn" data-layer="${layerName}" title="${isVisible ? "Hide Layer" : "Show Layer"}">${isVisible ? "👁️" : "🕶️"}</button>
            <button type="button" class="cad-layer-btn layer-up-btn" data-layer="${layerName}" ${isDrawingLocked ? 'disabled style="opacity: 0.3; cursor: not-allowed;"' : ''} title="Move Layer Up (draw on top of other layers)">🔼</button>
            <button type="button" class="cad-layer-btn layer-down-btn" data-layer="${layerName}" ${isDrawingLocked ? 'disabled style="opacity: 0.3; cursor: not-allowed;"' : ''} title="Move Layer Down (draw below other layers)">🔽</button>
          </div>
        </div>

        <div class="cad-layer-slider-row">
          <span>Layer Opacity:</span>
          <input type="range" class="layer-opacity-slider" data-layer="${layerName}" min="0.1" max="1.0" step="0.05" value="${opacity}" ${isDrawingLocked ? 'disabled style="opacity: 0.4; cursor: not-allowed;"' : ''}>
          <span style="min-width: 28px; text-align: right; font-variant-numeric: tabular-nums;">${opacityPercent}%</span>
        </div>

        <div class="cad-layer-items-list">
          ${itemsHtml}
        </div>
      </div>
    `;
  });

  container.innerHTML = html;

  // Select all panels button
  container.querySelectorAll(".select-all-panels-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      cad.selectAllPanels();
    });
  });

  // Event handlers for layer controls
  container.querySelectorAll(".layer-vis-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const lName = btn.getAttribute("data-layer");
      cad.setLayerVisibility(lName, !state.visible[lName]);
    });
  });

  container.querySelectorAll(".layer-up-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (cad.isLocked) return;
      const lName = btn.getAttribute("data-layer");
      cad.moveLayerUp(lName);
    });
  });

  container.querySelectorAll(".layer-down-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (cad.isLocked) return;
      const lName = btn.getAttribute("data-layer");
      cad.moveLayerDown(lName);
    });
  });

  container.querySelectorAll(".layer-opacity-slider").forEach((slider) => {
    slider.addEventListener("input", (e) => {
      if (cad.isLocked) return;
      const lName = slider.getAttribute("data-layer");
      cad.setLayerOpacity(lName, Number(e.target.value));
    });
  });

  // Layer Card & Title click selection
  container.querySelectorAll(".cad-layer-card").forEach((card) => {
    card.addEventListener("click", (e) => {
      if (
        e.target.closest(".cad-layer-actions") ||
        e.target.closest(".cad-layer-slider-row") ||
        e.target.closest(".cad-component-row")
      ) {
        return;
      }
      const lName = card.getAttribute("data-layer-name");
      if (lName && typeof cad.selectLayer === "function") {
        cad.selectLayer(lName);
      }
    });
  });

  container.querySelectorAll(".cad-layer-title").forEach((titleEl) => {
    titleEl.addEventListener("click", (e) => {
      e.stopPropagation();
      const lName = titleEl.getAttribute("data-layer-name");
      if (lName && typeof cad.selectLayer === "function") {
        cad.selectLayer(lName);
      }
    });
  });

  // Component row selection (supports Shift/Ctrl/Cmd multi-selection)
  container.querySelectorAll(".cad-component-row").forEach((row) => {
    row.addEventListener("click", (e) => {
      if (
        e.target.closest(".comp-move-up-btn") ||
        e.target.closest(".comp-move-down-btn") ||
        e.target.closest(".comp-del-btn")
      ) {
        return;
      }
      e.stopPropagation();
      const cType = row.getAttribute("data-comp-type");
      const cId = row.getAttribute("data-comp-id");
      const isMulti = e.shiftKey || e.ctrlKey || e.metaKey;
      cad.selectComponent(cType, cId, isMulti);
    });
  });

  // Component move up / down
  container.querySelectorAll(".comp-move-up-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (cad.isLocked) return;
      const cType = btn.getAttribute("data-type");
      const cId = btn.getAttribute("data-id");
      cad.moveComponent(cType, cId, "up");
    });
  });

  container.querySelectorAll(".comp-move-down-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (cad.isLocked) return;
      const cType = btn.getAttribute("data-type");
      const cId = btn.getAttribute("data-id");
      cad.moveComponent(cType, cId, "down");
    });
  });

  // Component delete
  container.querySelectorAll(".comp-del-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (cad.isLocked) return;
      const cType = btn.getAttribute("data-type");
      const cId = btn.getAttribute("data-id");
      cad.removeComponent(cType, cId);
    });
  });
}

function setupCadEventListeners(cad) {
  if (cadListenersAttached) return;
  cadListenersAttached = true;

  // Length & Breadth inputs
  const lenInput = $("cadRoofLength");
  const brInput = $("cadRoofBreadth");
  const pwInput = $("cadPathwayWidth");

  const syncDimensions = () => {
    if (cad.isLocked) return;
    const l = Math.max(5, Number(lenInput?.value) || 26);
    const b = Math.max(5, Number(brInput?.value) || 25);
    cad.setRoofDimensions(l, b);
    const stats = cad.getAreaStats();
    const roofInput = $("roofArea");
    if (roofInput && document.activeElement !== roofInput) {
      roofInput.value = stats.netUsableSqft;
      state.lastCadSyncedRoofArea = stats.netUsableSqft;
      render();
    }
  };

  lenInput?.addEventListener("input", syncDimensions);
  brInput?.addEventListener("input", syncDimensions);
  pwInput?.addEventListener("input", () => {
    if (cad.isLocked) return;
    cad.defaultPathwayWidthFt = Math.max(1, Number(pwInput.value) || 2.5);
  });

  // Undo & Redo Toolbar Actions
  const undoBtn = $("cadUndoBtn");
  const redoBtn = $("cadRedoBtn");

  const syncCadInputsFromCad = () => {
    if (lenInput && document.activeElement !== lenInput) lenInput.value = cad.roofLengthFt;
    if (brInput && document.activeElement !== brInput) brInput.value = cad.roofBreadthFt;
    if (pwInput && document.activeElement !== pwInput) pwInput.value = cad.defaultPathwayWidthFt;
    const bldgHInput = $("cadBuildingHeightInput");
    if (bldgHInput && document.activeElement !== bldgHInput) bldgHInput.value = cad.buildingHeightFt;
    const elevBldgHInput = $("cadElevationBldgHeightInput");
    if (elevBldgHInput && document.activeElement !== elevBldgHInput) elevBldgHInput.value = cad.buildingHeightFt;
    const northInput = $("cadNorthAngleInput");
    if (northInput && document.activeElement !== northInput) northInput.value = cad.northAngleDeg;
  };

  const updateUndoRedoUI = (canUndo, canRedo) => {
    if (undoBtn) undoBtn.disabled = !canUndo || !!cad.isLocked;
    if (redoBtn) redoBtn.disabled = !canRedo || !!cad.isLocked;
  };

  cad.onHistoryChange = (canUndo, canRedo) => {
    updateUndoRedoUI(canUndo, canRedo);
    syncCadInputsFromCad();
  };

  // Set initial state
  updateUndoRedoUI(typeof cad.canUndo === "function" ? cad.canUndo() : false, typeof cad.canRedo === "function" ? cad.canRedo() : false);

  undoBtn?.addEventListener("click", () => {
    if (cad.isLocked) return;
    if (cad.undo()) {
      syncCadInputsFromCad();
      const stats = cad.getAreaStats();
      const roofInput = $("roofArea");
      if (roofInput && document.activeElement !== roofInput) {
        roofInput.value = stats.netUsableSqft;
        state.lastCadSyncedRoofArea = stats.netUsableSqft;
      }
      render();
    }
  });

  redoBtn?.addEventListener("click", () => {
    if (cad.isLocked) return;
    if (cad.redo()) {
      syncCadInputsFromCad();
      const stats = cad.getAreaStats();
      const roofInput = $("roofArea");
      if (roofInput && document.activeElement !== roofInput) {
        roofInput.value = stats.netUsableSqft;
        state.lastCadSyncedRoofArea = stats.netUsableSqft;
      }
      render();
    }
  });

  // Tool selection buttons
  const toolBtns = [
    { id: "cadToolSelectBtn", tool: "select" },
    { id: "cadToolPanelBtn", tool: "panel" },
    { id: "cadToolSubtractBtn", tool: "subtract" },
    { id: "cadToolPathwayBtn", tool: "pathway" },
    { id: "cadToolRoofBtn", tool: "roof" },
    { id: "cadToolPanBtn", tool: "image_pan" },
  ];

  toolBtns.forEach(({ id, tool }) => {
    $(id)?.addEventListener("click", () => {
      if (cad.isLocked && tool !== "select") return;
      toolBtns.forEach((t) => $(t.id)?.classList.remove("active"));
      $(id)?.classList.add("active");
      cad.setTool(tool);
    });
  });

  // Shape picker buttons for Cutouts (Rectangle, Circle, L-Shape)
  const shapeBtns = [
    { id: "cadShapeRectBtn", shape: "rectangle" },
    { id: "cadShapeCircleBtn", shape: "circle" },
    { id: "cadShapeLBtn", shape: "l_shape" },
  ];

  // Save & Lock CAD Drawing UI Sync & Controller
  const updateLockUI = (isLocked) => {
    const lockBtn = $("cadLockDrawingBtn");
    const lockText = $("cadLockBtnText");
    const lockIcon = $("cadLockBtnIcon");
    const lockBanner = $("cadLockBanner");
    const inspectorNotice = $("inspectorLockNotice");

    if (lockBtn) {
      lockBtn.classList.toggle("locked", !!isLocked);
      lockBtn.title = isLocked
        ? "Drawing is locked (Click to Unlock)"
        : "Save & Lock CAD Drawing (Freeze all dimensions, placements and components)";
    }
    if (lockText) {
      lockText.textContent = isLocked ? "Locked (Click to Unlock)" : "Save & Lock Drawing";
    }
    if (lockIcon) {
      lockIcon.textContent = isLocked ? "🔒" : "💾";
    }
    if (lockBanner) {
      lockBanner.style.display = isLocked ? "flex" : "none";
    }
    if (inspectorNotice) {
      inspectorNotice.style.display = isLocked ? "inline-flex" : "none";
    }

    const mutateBtnIds = [
      "cadAutoPlaceBtn", "cadClearPanelsBtn", "cadAddSinglePanelBtn", "cadAddBlockBtn",
      "cadAddHorizPathwayBtn", "cadRedoDemarcationBtn", "cadImageRedoDemarcationBtn",
      "cadToolPanelBtn", "cadToolSubtractBtn", "cadToolPathwayBtn", "cadToolRoofBtn",
      "cadShapeRectBtn", "cadShapeCircleBtn", "cadShapeLBtn", "cadClearCutoutsBtn",
      "cadRotateSelectedBtn", "cadScaleUpSelectedBtn", "cadScaleDownSelectedBtn", "cadDeleteSelectedBtn",
      "cadAddTreeBtn", "cadAddPoleBtn", "cadAddNeighborBtn", "cadAddWallBtn", "cadClearObstaclesBtn",
      "cadRemoveImageBtn", "cadFitImageBtn", "cadFitImageContainBtn", "cadFitImageWidthBtn",
      "cadFitImageHeightBtn", "cadFitImageCoverBtn", "cadScaleImageMinusBtn", "cadScaleImagePlusBtn",
      "cadRotateImageMinus1Btn", "cadRotateImagePlus1Btn", "cadRotateImageBtn", "cadRotateImageResetBtn",
      "cadPanImageLeftBtn", "cadPanImageRightBtn", "cadPanImageUpBtn", "cadPanImageDownBtn", "cadPanImageResetBtn",
      "cadNorthMinus15Btn", "cadNorthPlus15Btn", "cadNorthResetBtn",
      "inspectorFitWidthBtn", "inspectorFitHeightBtn", "inspectorFitContainBtn", "inspectorFitCoverBtn",
      "inspectorCenterImageBtn", "inspectorNudgeLeftBtn", "inspectorNudgeRightBtn",
      "inspectorNudgeUpBtn", "inspectorNudgeDownBtn", "inspectorMoveUpBtn", "inspectorMoveDownBtn",
      "inspectorBringToFrontBtn", "inspectorSendToBackBtn", "inspectorDeleteBtn"
    ];

    mutateBtnIds.forEach((id) => {
      const btn = $(id);
      if (btn) btn.disabled = !!isLocked;
    });

    const mutateInputIds = [
      "cadRoofLength", "cadRoofBreadth", "cadPathwayWidth",
      "cadBuildingHeightInput", "cadElevationBldgHeightInput", "cadNorthAngleInput",
      "cadImageInput", "cadZoomSlider", "cadImageRotationInput", "cadImageRotationSlider",
      "cadImageScaleRoofPctInput", "cadImagePhysicalWidthInput", "cadOpacitySlider",
      "inspectorLength", "inspectorBreadth", "inspectorDiameter",
      "inspectorDistX", "inspectorDistXSlider", "inspectorDistY", "inspectorDistYSlider",
      "inspectorHeight", "inspectorLabel", "inspectorOpacity"
    ];

    mutateInputIds.forEach((id) => {
      const el = $(id);
      if (el) el.disabled = !!isLocked;
    });

    if (undoBtn) undoBtn.disabled = !!isLocked || (typeof cad.canUndo === "function" ? !cad.canUndo() : true);
    if (redoBtn) redoBtn.disabled = !!isLocked || (typeof cad.canRedo === "function" ? !cad.canRedo() : true);

    if (isLocked) {
      toolBtns.forEach((t) => $(t.id)?.classList.remove("active"));
      $("cadToolSelectBtn")?.classList.add("active");
      if (typeof cad.setTool === "function") {
        cad.setTool("select");
      }
    }
  };

  const lockDrawingBtn = $("cadLockDrawingBtn");
  lockDrawingBtn?.addEventListener("click", () => {
    const nextLocked = !cad.isLocked;
    cad.setDrawingLocked(nextLocked);
    if (nextLocked) {
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem("solar_cad_is_locked", "true");
          const snap = typeof cad.serialize === "function" ? cad.serialize() : null;
          if (snap) localStorage.setItem("solar_cad_locked_state", JSON.stringify(snap));
        }
      } catch (err) {
        console.warn("Could not save locked CAD state to localStorage:", err);
      }
      showLoadToast("🔒 CAD Drawing Saved & Locked. All dimensions, placements and components are frozen.");
    } else {
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.removeItem("solar_cad_is_locked");
        }
      } catch (err) {
        console.warn("Could not remove locked CAD state from localStorage:", err);
      }
      showLoadToast("🔓 CAD Drawing Unlocked. Editing enabled.");
    }
    updateLockUI(cad.isLocked);
    if (typeof updateInspectorUI === "function") {
      updateInspectorUI(cad.selectedItem, cad.selectedItems);
    }
  });

  $("cadBannerUnlockBtn")?.addEventListener("click", () => {
    if (cad.isLocked) {
      lockDrawingBtn?.click();
    }
  });

  cad.onLockChange = (isLocked) => {
    updateLockUI(isLocked);
    if (typeof updateInspectorUI === "function") {
      updateInspectorUI(cad.selectedItem, cad.selectedItems);
    }
  };

  try {
    if (typeof localStorage !== "undefined" && localStorage.getItem("solar_cad_is_locked") === "true") {
      cad.setDrawingLocked(true);
    }
  } catch (_) {}
  updateLockUI(!!cad.isLocked);

  // Toggle Layers Panel & Collapse Button
  const toggleLayersPanel = () => {
    const panel = $("cadLayersPanel");
    const toggleBtn = $("cadToggleLayersBtn");
    const collapseBtn = $("cadCollapseLayersBtn");
    if (!panel) return;
    const isCollapsed = panel.classList.toggle("collapsed");
    toggleBtn?.classList.toggle("active", !isCollapsed);
    if (collapseBtn) collapseBtn.textContent = isCollapsed ? "◀" : "▶";
  };

  $("cadToggleLayersBtn")?.addEventListener("click", toggleLayersPanel);
  $("cadCollapseLayersBtn")?.addEventListener("click", toggleLayersPanel);

  // Collapsible Minimizable Drawers
  const drawerConfigs = [
    { btnId: "cadToggleMoreToolsBtn", drawerId: "cadMoreToolsDrawer" },
    { btnId: "cadToggleNorthDrawerBtn", drawerId: "cadNorthDrawer" },
    { btnId: "cadToggleSunDrawerBtn", drawerId: "cadSunToolbar" },
    { btnId: "cadToggleRoofDrawerBtn", drawerId: "cadRoofDrawer" },
    { btnId: "cadToggleImageDrawerBtn", drawerId: "cadImageDrawer" },
    { btnId: "cadToggleGridPanBtn", drawerId: "cadGridDrawer" },
  ];

  drawerConfigs.forEach(({ btnId, drawerId }) => {
    const btn = $(btnId);
    const drawer = $(drawerId);
    if (btn && drawer) {
      btn.addEventListener("click", () => {
        const isOpen = drawer.style.display !== "none";
        drawer.style.display = isOpen ? "none" : "flex";
        btn.classList.toggle("active", !isOpen);
      });
    }
  });

  document.querySelectorAll(".cad-drawer-close").forEach((closeBtn) => {
    closeBtn.addEventListener("click", () => {
      const targetId = closeBtn.getAttribute("data-close");
      const target = $(targetId);
      if (target) {
        target.style.display = "none";
        const cfg = drawerConfigs.find((c) => c.drawerId === targetId);
        if (cfg) $(cfg.btnId)?.classList.remove("active");
      }
    });
  });

  // Bulk Multi-Select Action Buttons
  $("cadRotateSelectedBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.rotateSelectedPanels(90);
  });

  $("cadScaleUpSelectedBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.scaleSelectedItems(1.1);
  });

  $("cadScaleDownSelectedBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.scaleSelectedItems(0.9);
  });

  $("cadDeleteSelectedBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.removeSelectedItems();
  });

  // Shape picker buttons for Cutouts (Rectangle, Circle, L-Shape)
  shapeBtns.forEach(({ id, shape }) => {
    $(id)?.addEventListener("click", () => {
      if (cad.isLocked) return;
      shapeBtns.forEach((s) => $(s.id)?.classList.remove("active"));
      $(id)?.classList.add("active");
      cad.setShapeType(shape);
      // Switch active tool to subtract
      toolBtns.forEach((t) => $(t.id)?.classList.remove("active"));
      $("cadToolSubtractBtn")?.classList.add("active");
      cad.setTool("subtract");
    });
  });

  // Contextual Properties Inspector UI sync
  const updateInspectorUI = (sel, selectedItems) => {
    const icon = $("inspectorIcon");
    const title = $("inspectorTypeTitle");
    const labelGroup = $("inspectorLabelGroup");
    const labelInput = $("inspectorLabel");
    const lenGroup = $("inspectorLengthGroup");
    const lenInput = $("inspectorLength");
    const brGroup = $("inspectorBreadthGroup");
    const brInput = $("inspectorBreadth");
    const diaGroup = $("inspectorDiameterGroup");
    const diaInput = $("inspectorDiameter");
    const distXGroup = $("inspectorDistXGroup");
    const distXInput = $("inspectorDistX");
    const distXSlider = $("inspectorDistXSlider");
    const distYGroup = $("inspectorDistYGroup");
    const distYInput = $("inspectorDistY");
    const distYSlider = $("inspectorDistYSlider");
    const heightGroup = $("inspectorHeightGroup");
    const heightInput = $("inspectorHeight");
    const areaVal = $("inspectorAreaValue");
    const delBtn = $("inspectorDeleteBtn");
    const deselectBtn = $("inspectorDeselectBtn");
    const opacityInput = $("inspectorOpacity");
    const opacityVal = $("inspectorOpacityVal");
    const zOrderGroup = $("inspectorZOrderGroup");
    const imgActions = $("inspectorImageActionsGroup");
    const lockNotice = $("inspectorLockNotice");
    if (imgActions) imgActions.style.display = "none";
    const lenLbl = lenGroup?.querySelector("label");
    if (lenLbl) lenLbl.textContent = "L:";
    const brLbl = brGroup?.querySelector("label");
    if (brLbl) brLbl.textContent = "B:";

    const applyInspectorLockState = () => {
      if (cad.isLocked) {
        if (lockNotice) lockNotice.style.display = "inline-flex";
        if (delBtn) delBtn.style.display = "none";
        if (zOrderGroup) zOrderGroup.style.display = "none";
        if (imgActions) imgActions.style.display = "none";
        [lenInput, brInput, diaInput, distXInput, distXSlider, distYInput, distYSlider, heightInput, opacityInput, labelInput].forEach((inp) => {
          if (inp) inp.disabled = true;
        });
      } else {
        if (lockNotice) lockNotice.style.display = "none";
        [lenInput, brInput, diaInput, distXInput, distXSlider, distYInput, distYSlider, heightInput, opacityInput, labelInput].forEach((inp) => {
          if (inp) inp.disabled = false;
        });
      }
    };

    const multi = selectedItems || (cad.selectedItems && cad.selectedItems.length > 1 ? cad.selectedItems : null);

    if (multi && multi.length > 1) {
      if (icon) icon.textContent = "📦";
      if (title) title.textContent = `${multi.length} Items Selected`;
      if (labelGroup) labelGroup.style.display = "none";
      if (lenGroup) lenGroup.style.display = "none";
      if (brGroup) brGroup.style.display = "none";
      if (diaGroup) diaGroup.style.display = "none";
      if (distXGroup) distXGroup.style.display = "flex";
      if (distXInput) { distXInput.value = ""; distXInput.placeholder = "±"; }
      if (distXSlider) distXSlider.style.display = "none";
      if (distYGroup) distYGroup.style.display = "flex";
      if (distYInput) { distYInput.value = ""; distYInput.placeholder = "±"; }
      if (distYSlider) distYSlider.style.display = "none";
      if (heightGroup) heightGroup.style.display = "none";
      if (opacityInput) {
        const firstOp = multi[0]?.item?.opacity ?? 1.0;
        opacityInput.value = firstOp;
        if (opacityVal) opacityVal.textContent = `${Math.round(firstOp * 100)}%`;
      }
      if (zOrderGroup) zOrderGroup.style.display = "none";
      if (delBtn) delBtn.style.display = "inline-flex";
      if (deselectBtn) deselectBtn.style.display = "inline-flex";

      let totalArea = 0;
      multi.forEach((s) => {
        if (s.type === "panel") totalArea += (cad.panelStandardLengthFt * cad.panelStandardBreadthFt);
        else if (s.type === "cutout") {
          if (s.item.shape === "circle") {
            const r = (s.item.radius || s.item.w / 2) / cad.scalePxPerFt;
            totalArea += Math.PI * r * r;
          } else if (s.item.shape === "l_shape") {
            totalArea += (s.item.lengthFt || 10) * (s.item.breadthFt || 10) * 0.75;
          } else {
            totalArea += (s.item.lengthFt || 10) * (s.item.breadthFt || 5);
          }
        } else if (s.type === "obstacle") {
          totalArea += (s.item.lengthFt || 10) * (s.item.breadthFt || 5);
        }
      });
      if (areaVal) areaVal.textContent = `${Math.round(totalArea)} sq ft`;
      applyInspectorLockState();
      return;
    }

    if (!sel || !sel.item || sel.type === "roof") {
      if (icon) icon.textContent = "🟢";
      if (title) title.textContent = "Base Roof";
      if (labelGroup) labelGroup.style.display = "none";
      if (lenGroup) lenGroup.style.display = "flex";
      if (lenInput) lenInput.value = cad.roofLengthFt;
      if (brGroup) brGroup.style.display = "flex";
      if (brInput) brInput.value = cad.roofBreadthFt;
      if (diaGroup) diaGroup.style.display = "none";
      if (distXGroup) distXGroup.style.display = "flex";
      const rxFt = Number((cad.roofX / cad.scalePxPerFt).toFixed(1));
      if (distXInput) { distXInput.value = rxFt; distXInput.placeholder = "ft"; }
      if (distXSlider) { distXSlider.style.display = "inline-block"; distXSlider.min = -50; distXSlider.max = 200; distXSlider.value = rxFt; }
      if (distYGroup) distYGroup.style.display = "flex";
      const ryFt = Number((cad.roofY / cad.scalePxPerFt).toFixed(1));
      if (distYInput) { distYInput.value = ryFt; distYInput.placeholder = "ft"; }
      if (distYSlider) { distYSlider.style.display = "inline-block"; distYSlider.min = -50; distYSlider.max = 200; distYSlider.value = ryFt; }
      if (heightGroup) heightGroup.style.display = "none";
      if (areaVal) areaVal.textContent = `${Math.round(cad.roofLengthFt * cad.roofBreadthFt)} sq ft`;
      if (delBtn) delBtn.style.display = "none";
      if (deselectBtn) deselectBtn.style.display = sel ? "inline-flex" : "none";
      if (opacityInput) opacityInput.value = cad.roofOpacity || 1.0;
      if (opacityVal) opacityVal.textContent = `${Math.round((cad.roofOpacity || 1.0) * 100)}%`;
      if (zOrderGroup) zOrderGroup.style.display = "none";
      applyInspectorLockState();
      return;
    }

    const it = sel.item;
    if (deselectBtn) deselectBtn.style.display = "inline-flex";
    if (delBtn) delBtn.style.display = "inline-flex";

    const itemOpacity = it.opacity ?? 1.0;
    if (opacityInput) opacityInput.value = itemOpacity;
    if (opacityVal) opacityVal.textContent = `${Math.round(itemOpacity * 100)}%`;
    if (zOrderGroup) zOrderGroup.style.display = "flex";

    // Setup X / Y Coordinate Groups for Items
    if (sel.type !== "image") {
      if (distXGroup) distXGroup.style.display = "flex";
      if (distYGroup) distYGroup.style.display = "flex";
      const pos = cad.getSelectedItemPosition();
      if (distXInput) { distXInput.value = pos.xRelFt; distXInput.placeholder = "ft"; }
      if (distYInput) { distYInput.value = pos.yRelFt; distYInput.placeholder = "ft"; }
      if (distXSlider) {
        distXSlider.style.display = "inline-block";
        distXSlider.min = -50;
        distXSlider.max = Math.max(cad.roofLengthFt + 50, 100);
        distXSlider.value = pos.xRelFt;
      }
      if (distYSlider) {
        distYSlider.style.display = "inline-block";
        distYSlider.min = -50;
        distYSlider.max = Math.max(cad.roofBreadthFt + 50, 100);
        distYSlider.value = pos.yRelFt;
      }
    } else {
      if (distXGroup) distXGroup.style.display = "none";
      if (distYGroup) distYGroup.style.display = "none";
    }
    if (heightGroup) heightGroup.style.display = "none";

    if (sel.type === "cutout") {
      if (it.shape === "circle") {
        if (icon) icon.textContent = "⚪";
        if (title) title.textContent = "Obstacle (Circle)";
        if (labelGroup) labelGroup.style.display = "flex";
        if (labelInput) labelInput.value = it.label || "Round Tank";
        if (lenGroup) lenGroup.style.display = "none";
        if (brGroup) brGroup.style.display = "none";
        if (diaGroup) diaGroup.style.display = "flex";
        if (diaInput) diaInput.value = it.diameterFt || Number(((it.radius * 2) / cad.scalePxPerFt).toFixed(1));
        const rFt = (it.radius || it.w / 2) / cad.scalePxPerFt;
        if (areaVal) areaVal.textContent = `${Math.round(Math.PI * rFt * rFt)} sq ft`;
      } else if (it.shape === "l_shape") {
        if (icon) icon.textContent = "⌐";
        if (title) title.textContent = "Obstacle (L-Shape)";
        if (labelGroup) labelGroup.style.display = "flex";
        if (labelInput) labelInput.value = it.label || "L-Obstacle";
        if (lenGroup) lenGroup.style.display = "flex";
        if (lenInput) lenInput.value = it.lengthFt;
        if (brGroup) brGroup.style.display = "flex";
        if (brInput) brInput.value = it.breadthFt;
        if (diaGroup) diaGroup.style.display = "none";
        if (areaVal) areaVal.textContent = `${Math.round(it.lengthFt * it.breadthFt * 0.75)} sq ft`;
      } else {
        if (icon) icon.textContent = "🔴";
        if (title) title.textContent = "Obstacle (Rect)";
        if (labelGroup) labelGroup.style.display = "flex";
        if (labelInput) labelInput.value = it.label || "Obstacle";
        if (lenGroup) lenGroup.style.display = "flex";
        if (lenInput) lenInput.value = it.lengthFt;
        if (brGroup) brGroup.style.display = "flex";
        if (brInput) brInput.value = it.breadthFt;
        if (diaGroup) diaGroup.style.display = "none";
        if (areaVal) areaVal.textContent = `${Math.round(it.lengthFt * it.breadthFt)} sq ft`;
      }
    } else if (sel.type === "pathway") {
      if (icon) icon.textContent = "🚶";
      if (title) title.textContent = "Walkway Corridor";
      if (labelGroup) labelGroup.style.display = "flex";
      if (labelInput) labelInput.value = it.label || "Walkway";
      if (lenGroup) lenGroup.style.display = "flex";
      if (lenInput) lenInput.value = it.lengthFt;
      if (brGroup) brGroup.style.display = "flex";
      if (brInput) brInput.value = it.breadthFt;
      if (diaGroup) diaGroup.style.display = "none";
      if (areaVal) areaVal.textContent = `${Math.round(it.lengthFt * it.breadthFt)} sq ft`;
    } else if (sel.type === "panel") {
      if (icon) icon.textContent = "☀️";
      if (title) title.textContent = "Solar Panel";
      if (labelGroup) labelGroup.style.display = "none";
      if (lenGroup) lenGroup.style.display = "flex";
      if (lenInput) lenInput.value = (it.w / cad.scalePxPerFt).toFixed(1);
      if (brGroup) brGroup.style.display = "flex";
      if (brInput) brInput.value = (it.h / cad.scalePxPerFt).toFixed(1);
      if (diaGroup) diaGroup.style.display = "none";
      if (areaVal) areaVal.textContent = `${Math.round((it.w * it.h) / (cad.scalePxPerFt * cad.scalePxPerFt))} sq ft`;
    } else if (sel.type === "image") {
      if (icon) icon.textContent = "🖼️";
      if (title) title.textContent = "Aerial Image Overlay";
      if (labelGroup) labelGroup.style.display = "none";
      const dims = typeof cad.getImagePhysicalDimensionsFt === "function" ? cad.getImagePhysicalDimensionsFt() : { widthFt: 0, heightFt: 0 };
      const pct = typeof cad.getImageScaleToRoofPercent === "function" ? cad.getImageScaleToRoofPercent() : 100;
      if (lenGroup) {
        lenGroup.style.display = "flex";
        if (lenLbl) lenLbl.textContent = "W:";
      }
      if (lenInput) lenInput.value = dims.widthFt;
      if (brGroup) {
        brGroup.style.display = "flex";
        if (brLbl) brLbl.textContent = "H:";
      }
      if (brInput) brInput.value = dims.heightFt;
      if (diaGroup) diaGroup.style.display = "none";
      if (areaVal) areaVal.textContent = `${pct}% vs Roof (${dims.widthFt}×${dims.heightFt} ft)`;
      if (delBtn) delBtn.style.display = "none";
      if (zOrderGroup) zOrderGroup.style.display = "none";
      if (imgActions) imgActions.style.display = "flex";
    } else if (sel.type === "obstacle") {
      const obsIcons = {
        tree: "🌳",
        pole: "🗼",
        building: "🏢",
        wall: "🧱",
      };
      if (icon) icon.textContent = obsIcons[it.type] || "🌲";
      if (title) title.textContent = `Obstacle (${it.label || it.type})`;
      if (labelGroup) labelGroup.style.display = "flex";
      if (labelInput) labelInput.value = it.label || it.type;

      if (it.shape === "circle") {
        if (lenGroup) lenGroup.style.display = "none";
        if (brGroup) brGroup.style.display = "none";
        if (diaGroup) diaGroup.style.display = "flex";
        if (diaInput) diaInput.value = it.diameterFt || 10;
      } else {
        if (lenGroup) lenGroup.style.display = "flex";
        if (lenInput) lenInput.value = it.lengthFt;
        if (brGroup) brGroup.style.display = "flex";
        if (brInput) brInput.value = it.breadthFt;
        if (diaGroup) diaGroup.style.display = "none";
      }

      if (distXGroup) distXGroup.style.display = "flex";
      if (distXInput) distXInput.value = it.distanceFromRoofX;
      if (distYGroup) distYGroup.style.display = "flex";
      if (distYInput) distYInput.value = it.distanceFromRoofY;
      if (heightGroup) heightGroup.style.display = "flex";
      if (heightInput) heightInput.value = it.heightFt;

      if (areaVal) areaVal.textContent = `${it.lengthFt}×${it.breadthFt} ft (H: ${it.heightFt} ft)`;
      if (zOrderGroup) zOrderGroup.style.display = "none";
    }
    applyInspectorLockState();
  };

  cad.onSelectionChange = (sel, selectedItems) => {
    updateInspectorUI(sel, selectedItems);
  };

  cad.onLayersChange = (layerState) => {
    renderLayersPanel(cad, layerState);
    if (cad.selectedItem || (cad.selectedItems && cad.selectedItems.length > 0)) {
      updateInspectorUI(cad.selectedItem, cad.selectedItems);
    }
  };

  // Two-way Inspector Input Listeners
  $("inspectorLength")?.addEventListener("input", (e) => {
    if (cad.isLocked) return;
    const val = Number(e.target.value);
    if (!cad.selectedItem || cad.selectedItem.type === "roof") {
      cad.setRoofDimensions(val, cad.roofBreadthFt);
      if ($("cadRoofLength")) $("cadRoofLength").value = val;
    } else if (cad.selectedItem.type === "image") {
      cad.setImagePhysicalWidthFt(val);
      syncImageScaleUI();
    } else {
      cad.updateSelectedItem({ lengthFt: val });
    }
  });

  $("inspectorBreadth")?.addEventListener("input", (e) => {
    if (cad.isLocked) return;
    const val = Number(e.target.value);
    if (!cad.selectedItem || cad.selectedItem.type === "roof") {
      cad.setRoofDimensions(cad.roofLengthFt, val);
      if ($("cadRoofBreadth")) $("cadRoofBreadth").value = val;
    } else if (cad.selectedItem.type === "image") {
      cad.setImagePhysicalHeightFt(val);
      syncImageScaleUI();
    } else {
      cad.updateSelectedItem({ breadthFt: val });
    }
  });

  $("inspectorDiameter")?.addEventListener("input", (e) => {
    if (cad.isLocked) return;
    cad.updateSelectedItem({ diameterFt: Number(e.target.value) });
  });

  const updateItemDistX = (val) => {
    if (cad.isLocked) return;
    const num = Number(val);
    if (isNaN(num)) return;
    if (!cad.selectedItem || cad.selectedItem.type === "roof") {
      cad.roofX = num * cad.scalePxPerFt;
      cad.render();
    } else if (cad.selectedItem.type === "obstacle") {
      cad.updateSelectedItem({ distanceFromRoofX: num });
    } else if (cad.selectedItem.item) {
      cad.selectedItem.item.x = cad.roofX + num * cad.scalePxPerFt;
      cad.render();
      cad.notifyChanges();
    }
    const input = $("inspectorDistX");
    const slider = $("inspectorDistXSlider");
    if (input && Number(input.value) !== num) input.value = num;
    if (slider && Number(slider.value) !== num) slider.value = num;
  };

  const updateItemDistY = (val) => {
    if (cad.isLocked) return;
    const num = Number(val);
    if (isNaN(num)) return;
    if (!cad.selectedItem || cad.selectedItem.type === "roof") {
      cad.roofY = num * cad.scalePxPerFt;
      cad.render();
    } else if (cad.selectedItem.type === "obstacle") {
      cad.updateSelectedItem({ distanceFromRoofY: num });
    } else if (cad.selectedItem.item) {
      cad.selectedItem.item.y = cad.roofY + num * cad.scalePxPerFt;
      cad.render();
      cad.notifyChanges();
    }
    const input = $("inspectorDistY");
    const slider = $("inspectorDistYSlider");
    if (input && Number(input.value) !== num) input.value = num;
    if (slider && Number(slider.value) !== num) slider.value = num;
  };

  $("inspectorDistX")?.addEventListener("input", (e) => updateItemDistX(e.target.value));
  $("inspectorDistXSlider")?.addEventListener("input", (e) => updateItemDistX(e.target.value));
  $("inspectorDistY")?.addEventListener("input", (e) => updateItemDistY(e.target.value));
  $("inspectorDistYSlider")?.addEventListener("input", (e) => updateItemDistY(e.target.value));

  // Object Nudge Buttons (0.5 ft step)
  $("inspectorNudgeLeftBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.nudgeSelectedItem(-0.5, 0);
  });
  $("inspectorNudgeRightBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.nudgeSelectedItem(0.5, 0);
  });
  $("inspectorNudgeUpBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.nudgeSelectedItem(0, -0.5);
  });
  $("inspectorNudgeDownBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.nudgeSelectedItem(0, 0.5);
  });

  $("inspectorHeight")?.addEventListener("input", (e) => {
    if (cad.isLocked) return;
    if (cad.selectedItem && cad.selectedItem.type === "obstacle") {
      cad.updateSelectedItem({ heightFt: Number(e.target.value) });
    }
  });

  $("inspectorLabel")?.addEventListener("input", (e) => {
    if (cad.isLocked) return;
    cad.updateSelectedItem({ label: e.target.value });
  });

  $("inspectorOpacity")?.addEventListener("input", (e) => {
    if (cad.isLocked) return;
    const val = Number(e.target.value);
    if ($("inspectorOpacityVal")) $("inspectorOpacityVal").textContent = `${Math.round(val * 100)}%`;
    if (!cad.selectedItem || cad.selectedItem.type === "roof") {
      cad.setLayerOpacity("roof", val);
    } else if (cad.selectedItem.type === "image") {
      cad.setImageOpacity(val);
      if ($("cadOpacitySlider")) $("cadOpacitySlider").value = val;
    } else {
      cad.updateSelectedItem({ opacity: val });
    }
  });

  $("inspectorMoveUpBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.moveSelectedItemUp();
  });
  $("inspectorMoveDownBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.moveSelectedItemDown();
  });
  $("inspectorBringToFrontBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.bringSelectedItemToFront();
  });
  $("inspectorSendToBackBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.sendSelectedItemToBack();
  });

  $("inspectorDeleteBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.removeSelectedItem();
  });

  $("inspectorDeselectBtn")?.addEventListener("click", () => {
    cad.selectItem(null, null);
  });

  // Multi-View Elevation Switcher (Top Plan, Front Elevation, Side Elevation)
  const viewBtns = [
    { id: "cadViewTopBtn", view: "top" },
    { id: "cadViewFrontBtn", view: "front" },
    { id: "cadViewSideBtn", view: "side" },
  ];

  const elevBldgHGroup = $("cadElevationBldgHeightGroup");
  const elevBldgHInput = $("cadElevationBldgHeightInput");

  const updateActiveViewButtons = (currentView) => {
    viewBtns.forEach(({ id, view }) => {
      const btn = $(id);
      if (btn) {
        btn.classList.toggle("active", view === currentView);
      }
    });
    if (elevBldgHGroup) {
      elevBldgHGroup.style.display = (currentView === "front" || currentView === "side") ? "inline-flex" : "none";
    }
  };

  viewBtns.forEach(({ id, view }) => {
    $(id)?.addEventListener("click", () => {
      cad.setActiveView(view);
      updateActiveViewButtons(view);
    });
  });

  cad.onViewChange = (view) => {
    updateActiveViewButtons(view);
  };

  // Viewport Zoom & Total Grid Pan Controls
  $("cadViewZoomInBtn")?.addEventListener("click", () => cad.zoomIn());
  $("cadViewZoomOutBtn")?.addEventListener("click", () => cad.zoomOut());
  $("cadViewResetBtn")?.addEventListener("click", () => cad.resetView());

  let currentGridStep = 50;

  // Directional Total Grid Pan Buttons (Top Bar)
  $("cadGridPanLeftBtn")?.addEventListener("click", () => cad.panView(-currentGridStep, 0));
  $("cadGridPanRightBtn")?.addEventListener("click", () => cad.panView(currentGridStep, 0));
  $("cadGridPanUpBtn")?.addEventListener("click", () => cad.panView(0, -currentGridStep));
  $("cadGridPanDownBtn")?.addEventListener("click", () => cad.panView(0, currentGridStep));

  // Directional Total Grid Buttons in Grid Drawer
  $("cadGridStepLeftBtn")?.addEventListener("click", () => cad.panView(-currentGridStep, 0));
  $("cadGridStepRightBtn")?.addEventListener("click", () => cad.panView(currentGridStep, 0));
  $("cadGridStepUpBtn")?.addEventListener("click", () => cad.panView(0, -currentGridStep));
  $("cadGridStepDownBtn")?.addEventListener("click", () => cad.panView(0, currentGridStep));

  // Step size options
  const setGridStep = (step, activeBtnId) => {
    currentGridStep = step;
    ["cadGridPanStep10Btn", "cadGridPanStep50Btn", "cadGridPanStep100Btn"].forEach((id) => {
      const b = $(id);
      if (b) b.classList.toggle("active", id === activeBtnId);
    });
  };
  $("cadGridPanStep10Btn")?.addEventListener("click", () => setGridStep(10, "cadGridPanStep10Btn"));
  $("cadGridPanStep50Btn")?.addEventListener("click", () => setGridStep(50, "cadGridPanStep50Btn"));
  $("cadGridPanStep100Btn")?.addEventListener("click", () => setGridStep(100, "cadGridPanStep100Btn"));
  $("cadGridPanResetBtn")?.addEventListener("click", () => cad.resetView());

  // Total Grid Slide Bars & Direct Input Entry
  const onGridXPanChange = (val) => {
    const num = Number(val);
    if (!isNaN(num)) cad.setGridPan(num, undefined);
  };
  const onGridYPanChange = (val) => {
    const num = Number(val);
    if (!isNaN(num)) cad.setGridPan(undefined, num);
  };

  $("cadGridPanXSlider")?.addEventListener("input", (e) => onGridXPanChange(e.target.value));
  $("cadGridPanXInput")?.addEventListener("input", (e) => onGridXPanChange(e.target.value));
  $("cadGridPanYSlider")?.addEventListener("input", (e) => onGridYPanChange(e.target.value));
  $("cadGridPanYInput")?.addEventListener("input", (e) => onGridYPanChange(e.target.value));

  // On-Screen Floating Touch Navigation
  $("cadTouchPanUpBtn")?.addEventListener("click", () => cad.panView(0, -currentGridStep));
  $("cadTouchPanDownBtn")?.addEventListener("click", () => cad.panView(0, currentGridStep));
  $("cadTouchPanLeftBtn")?.addEventListener("click", () => cad.panView(-currentGridStep, 0));
  $("cadTouchPanRightBtn")?.addEventListener("click", () => cad.panView(currentGridStep, 0));
  $("cadTouchResetBtn")?.addEventListener("click", () => cad.resetView());
  $("cadTouchZoomInBtn")?.addEventListener("click", () => cad.zoomIn());
  $("cadTouchZoomOutBtn")?.addEventListener("click", () => cad.zoomOut());
  $("cadTouchGridSlidersToggleBtn")?.addEventListener("click", () => {
    $("cadToggleGridPanBtn")?.click();
  });

  cad.onViewportChange = (vp) => {
    const el = $("cadViewZoomLevel");
    if (el) el.textContent = `${vp.zoomPercent}%`;

    const panXSlider = $("cadGridPanXSlider");
    const panXInput = $("cadGridPanXInput");
    const panYSlider = $("cadGridPanYSlider");
    const panYInput = $("cadGridPanYInput");

    const rX = Math.round(vp.viewX);
    const rY = Math.round(vp.viewY);

    if (panXSlider && document.activeElement !== panXSlider) panXSlider.value = rX;
    if (panXInput && document.activeElement !== panXInput) panXInput.value = rX;
    if (panYSlider && document.activeElement !== panYSlider) panYSlider.value = rY;
    if (panYInput && document.activeElement !== panYInput) panYInput.value = rY;
  };

  // True North Alignment Controls
  const northAngleInput = $("cadNorthAngleInput");
  const updateNorth = (deg) => {
    if (cad.isLocked) return;
    cad.setNorthAngle(deg);
    if (northAngleInput) northAngleInput.value = cad.northAngleDeg;
  };

  northAngleInput?.addEventListener("input", (e) => {
    if (cad.isLocked) return;
    cad.setNorthAngle(Number(e.target.value));
  });
  northAngleInput?.addEventListener("change", (e) => {
    if (cad.isLocked) return;
    cad.setNorthAngle(Number(e.target.value));
  });

  $("cadNorthMinus15Btn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.rotateNorth(-15);
    if (northAngleInput) northAngleInput.value = cad.northAngleDeg;
  });

  $("cadNorthPlus15Btn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.rotateNorth(15);
    if (northAngleInput) northAngleInput.value = cad.northAngleDeg;
  });

  $("cadNorthResetBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.setNorthAngle(0);
    if (northAngleInput) northAngleInput.value = 0;
  });

  cad.onNorthChange = (deg) => {
    if (northAngleInput && !northAngleInput.matches(":focus")) {
      northAngleInput.value = deg;
    }
  };

  // Building Height Inputs (Drawer and Quick Elevation Control)
  const bldgHInput = $("cadBuildingHeightInput");
  const updateBldgHeight = (val) => {
    if (cad.isLocked) return;
    const h = Math.max(5, Math.min(150, Number(val) || 18));
    cad.setBuildingHeight(h);
    if (bldgHInput && document.activeElement !== bldgHInput) bldgHInput.value = h;
    if (elevBldgHInput && document.activeElement !== elevBldgHInput) elevBldgHInput.value = h;
  };

  bldgHInput?.addEventListener("input", (e) => updateBldgHeight(e.target.value));
  bldgHInput?.addEventListener("change", (e) => updateBldgHeight(e.target.value));
  elevBldgHInput?.addEventListener("input", (e) => updateBldgHeight(e.target.value));
  elevBldgHInput?.addEventListener("change", (e) => updateBldgHeight(e.target.value));

  cad.onBuildingHeightChange = (heightFt) => {
    if (bldgHInput && document.activeElement !== bldgHInput) {
      bldgHInput.value = heightFt;
    }
    if (elevBldgHInput && document.activeElement !== elevBldgHInput) {
      elevBldgHInput.value = heightFt;
    }
  };

  // Surrounding Obstacles in Yard
  $("cadAddTreeBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.addExternalObstacle("tree");
  });
  $("cadAddPoleBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.addExternalObstacle("pole");
  });
  $("cadAddNeighborBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.addExternalObstacle("building");
  });
  $("cadAddWallBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.addExternalObstacle("wall");
  });
  $("cadClearObstaclesBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.clearAllObstacles();
  });

  // Astronomical 2D Sun Path & Shadow Simulation Controls
  const toggleSunSimBtn = $("cadToggleSunSimBtn");
  const sunControls = $("cadSunControls");
  const playSunBtn = $("cadPlaySunBtn");
  const sunTimeSlider = $("cadSunTimeSlider");
  const sunTimeLabel = $("cadSunTimeLabel");

  const seasonBtns = [
    { id: "cadSeasonWinterBtn", day: 355 },
    { id: "cadSeasonEquinoxBtn", day: 80 },
    { id: "cadSeasonSummerBtn", day: 172 },
  ];

  seasonBtns.forEach(({ id, day }) => {
    $(id)?.addEventListener("click", () => {
      seasonBtns.forEach((s) => $(s.id)?.classList.remove("active"));
      $(id)?.classList.add("active");
      cad.setSunDate(day);
    });
  });

  toggleSunSimBtn?.addEventListener("click", () => {
    const isEnabled = cad.toggleSunSimulation();
    if (toggleSunSimBtn) {
      toggleSunSimBtn.textContent = isEnabled ? "☀️ Sun Simulation: ON" : "☀️ Sun Simulation: OFF";
      toggleSunSimBtn.classList.toggle("active", isEnabled);
    }
    if (sunControls) {
      sunControls.style.display = isEnabled ? "inline-flex" : "none";
    }
  });

  playSunBtn?.addEventListener("click", () => {
    if (cad.sunSim.isPlaying) {
      cad.pauseSunAnimation();
      if (playSunBtn) playSunBtn.textContent = "▶ Play";
    } else {
      cad.playSunAnimation();
      if (playSunBtn) playSunBtn.textContent = "⏸ Pause";
    }
  });

  sunTimeSlider?.addEventListener("input", (e) => {
    cad.setSunTime(Number(e.target.value));
  });

  cad.onSunChange = ({ enabled, isPlaying, timeHour, dayOfYear, solarPos, stats }) => {
    if (toggleSunSimBtn) {
      toggleSunSimBtn.textContent = enabled ? "☀️ Sun Simulation: ON" : "☀️ Sun Simulation: OFF";
      toggleSunSimBtn.classList.toggle("active", enabled);
    }
    if (sunControls) {
      sunControls.style.display = enabled ? "inline-flex" : "none";
    }
    if (playSunBtn) {
      playSunBtn.textContent = isPlaying ? "⏸ Pause" : "▶ Play";
    }
    if (sunTimeSlider && !sunTimeSlider.matches(":active")) {
      sunTimeSlider.value = timeHour.toFixed(2);
    }
    if (sunTimeLabel) {
      const h = Math.floor(timeHour);
      const m = Math.round((timeHour - h) * 60);
      const ampm = h >= 12 ? "PM" : "AM";
      const displayH = h % 12 === 0 ? 12 : h % 12;
      sunTimeLabel.textContent = `${displayH}:${m.toString().padStart(2, "0")} ${ampm}`;
    }
    if ($("cadSolarAlt") && solarPos) {
      $("cadSolarAlt").textContent = `${solarPos.altitudeDeg.toFixed(1)}°`;
    }
    if ($("cadSolarAz") && solarPos) {
      $("cadSolarAz").textContent = `${solarPos.azimuthDeg.toFixed(1)}°`;
    }
    const lossEl = $("cadShadingLossVal");
    if (lossEl && stats) {
      lossEl.textContent = `${stats.arrayShadingLossPct.toFixed(1)}%`;
      if (stats.arrayShadingLossPct > 15) {
        lossEl.style.color = "#f87171";
      } else if (stats.arrayShadingLossPct > 0) {
        lossEl.style.color = "#fbbf24";
      } else {
        lossEl.style.color = "#4ade80";
      }
    }
  };

  // Panel placement actions
  $("cadAddSinglePanelBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.placePanel();
  });
  $("cadAddBlockBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.placePanelBlock(2, 2);
  });
  $("cadAutoPlaceBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.autoPlaceRemainingPanels();
    if (typeof cad.updateAllPanelDimensions === "function") {
      cad.updateAllPanelDimensions();
    }
    if ((state.proposalMode === "multi_building" || state.meteringMode === "multi") && state.buildingData?.flatLedger) {
      if (typeof cad.assignPanelsToFlats === "function") {
        cad.assignPanelsToFlats(state.buildingData.flatLedger);
      }
    }
    if (typeof cad.render === "function") cad.render();
  });
  $("cadRedoDemarcationBtn")?.addEventListener("click", () => resetAndRedoDemarcation(true));
  $("cadImageRedoDemarcationBtn")?.addEventListener("click", () => resetAndRedoDemarcation(true));
  $("cadAddHorizPathwayBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.addDefaultHorizontalPathway();
  });
  $("cadClearPanelsBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.clearAllPanels();
    if (typeof cad.clearMultiCustomerDemarcation === "function") {
      cad.clearMultiCustomerDemarcation();
    }
    if ($("cadInventoryCount")) {
      const total = cad.requiredPanels || 0;
      $("cadInventoryCount").textContent = `0 / ${total} Placed (${total} Remaining)`;
    }
  });
  $("cadClearCutoutsBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.clearAllCutouts();
  });

  // Render initial Layers Panel
  renderLayersPanel(cad, cad.getLayerState());

  // Image import
  const imgInput = $("cadImageInput");
  const imgControls = $("cadImageControls");

  const updateLockBtnUI = () => {
    const lockBtn = $("cadLockImageBtn");
    if (!lockBtn) return;
    if (cad.image.locked) {
      lockBtn.textContent = "🔒 Locked";
      lockBtn.style.color = "#38bdf8";
      lockBtn.title = "Image is locked in place. Click to unlock for editing.";
    } else {
      lockBtn.textContent = "🔓 Unlocked";
      lockBtn.style.color = "#fbbf24";
      lockBtn.title = "Image is unlocked. Click to lock in place.";
    }
  };

  const syncImageRotationUI = () => {
    const rot = Math.round(cad.image.rotation || 0);
    const rotInput = $("cadImageRotationInput");
    const rotSlider = $("cadImageRotationSlider");
    if (rotInput && Number(rotInput.value) !== rot) rotInput.value = rot;
    if (rotSlider && Number(rotSlider.value) !== rot) rotSlider.value = rot;
  };

  const syncImageScaleUI = () => {
    if (!cad.image || (!cad.image.isLoaded && !cad.image.element)) return;
    const pct = typeof cad.getImageScaleToRoofPercent === "function" ? cad.getImageScaleToRoofPercent() : 100;
    const pctInput = $("cadImageScaleRoofPctInput");
    if (pctInput && Number(pctInput.value) !== pct) pctInput.value = pct;

    const dims = typeof cad.getImagePhysicalDimensionsFt === "function" ? cad.getImagePhysicalDimensionsFt() : { widthFt: 0, heightFt: 0 };
    const wInput = $("cadImagePhysicalWidthInput");
    if (wInput && Number(wInput.value) !== dims.widthFt) wInput.value = dims.widthFt;

    const zoomSlider = $("cadZoomSlider");
    if (zoomSlider && Math.abs(Number(zoomSlider.value) - cad.image.scale) > 0.01) {
      zoomSlider.value = cad.image.scale.toFixed(3);
    }
  };

  imgInput?.addEventListener("change", (e) => {
    if (cad.isLocked) return;
    if (e.target.files && e.target.files[0]) {
      cad.loadCustomImage(e.target.files[0]);
      if (imgControls) imgControls.style.display = "flex";
      const drawer = $("cadImageDrawer");
      if (drawer) drawer.style.display = "flex";
      const openBtn = $("cadOpenImageDrawerBtn");
      if (openBtn) openBtn.style.display = "inline-flex";
      updateLockBtnUI();
      syncImageRotationUI();
      syncImageScaleUI();
      const isBldg = state.proposalMode === "multi_building" || state.meteringMode === "multi";
      const imgRedoBtn = $("cadImageRedoDemarcationBtn");
      if (imgRedoBtn) imgRedoBtn.style.display = isBldg ? "inline-flex" : "none";
      if (isBldg) {
        showLoadToast("Aerial rooftop image loaded! Align image to roof, then click 'Reset & Redo Demarcation'.");
      }
      // Switch active tool to move image so user can immediately reposition it
      toolBtns.forEach(t => $(t.id)?.classList.remove("active"));
      $("cadToolPanBtn")?.classList.add("active");
      cad.setTool("image_pan");
    }
  });

  $("cadOpenImageDrawerBtn")?.addEventListener("click", () => {
    const drawer = $("cadImageDrawer");
    if (!drawer) return;
    const isHidden = drawer.style.display === "none" || !drawer.style.display;
    drawer.style.display = isHidden ? "flex" : "none";
    if (imgControls) imgControls.style.display = "flex";
  });

  $("cadLockImageBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.setImageLocked(!cad.image.locked);
    updateLockBtnUI();
  });

  $("cadZoomSlider")?.addEventListener("input", (e) => {
    if (cad.isLocked) return;
    cad.setImageZoom(e.target.value);
    syncImageScaleUI();
  });
  $("cadZoomInBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.setImageZoom(cad.image.scale * 1.02);
    syncImageScaleUI();
  });
  $("cadZoomOutBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.setImageZoom(cad.image.scale * 0.98);
    syncImageScaleUI();
  });

  $("cadFitImageContainBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.fitImageToRoof("contain");
    syncImageScaleUI();
    updateLockBtnUI();
  });
  $("cadFitImageWidthBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.fitImageToRoof("width");
    syncImageScaleUI();
    updateLockBtnUI();
  });
  $("cadFitImageHeightBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.fitImageToRoof("height");
    syncImageScaleUI();
    updateLockBtnUI();
  });
  $("cadFitImageCoverBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.fitImageToRoof("cover");
    syncImageScaleUI();
    updateLockBtnUI();
  });
  $("cadScaleImageMinusBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.scaleImageByFactor(0.95);
    syncImageScaleUI();
  });
  $("cadScaleImagePlusBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.scaleImageByFactor(1.05);
    syncImageScaleUI();
  });
  $("cadImageScaleRoofPctInput")?.addEventListener("input", (e) => {
    if (cad.isLocked) return;
    const val = Number(e.target.value);
    if (val > 0) {
      cad.scaleImageToPercentOfRoof(val);
      syncImageScaleUI();
    }
  });
  $("cadImagePhysicalWidthInput")?.addEventListener("input", (e) => {
    if (cad.isLocked) return;
    const val = Number(e.target.value);
    if (val > 0) {
      cad.setImagePhysicalWidthFt(val);
      syncImageScaleUI();
    }
  });

  // Inspector quick image buttons
  $("inspectorFitWidthBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.fitImageToRoof("width");
    syncImageScaleUI();
    updateLockBtnUI();
  });
  $("inspectorFitHeightBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.fitImageToRoof("height");
    syncImageScaleUI();
    updateLockBtnUI();
  });
  $("inspectorFitContainBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.fitImageToRoof("contain");
    syncImageScaleUI();
    updateLockBtnUI();
  });
  $("inspectorFitCoverBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.fitImageToRoof("cover");
    syncImageScaleUI();
    updateLockBtnUI();
  });
  $("inspectorCenterImageBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.centerImageOnRoof();
    updateLockBtnUI();
  });

  $("cadImageRotationInput")?.addEventListener("input", (e) => {
    if (cad.isLocked) return;
    const val = parseFloat(e.target.value);
    if (!isNaN(val)) {
      if (cad.image.locked) {
        cad.setImageLocked(false);
        updateLockBtnUI();
      }
      cad.setImageRotation(val, true);
      const slider = $("cadImageRotationSlider");
      if (slider) slider.value = ((Math.round(val) % 360) + 360) % 360;
    }
  });

  $("cadImageRotationSlider")?.addEventListener("input", (e) => {
    if (cad.isLocked) return;
    const val = parseFloat(e.target.value);
    if (!isNaN(val)) {
      if (cad.image.locked) {
        cad.setImageLocked(false);
        updateLockBtnUI();
      }
      cad.setImageRotation(val, true);
      const input = $("cadImageRotationInput");
      if (input) input.value = ((Math.round(val) % 360) + 360) % 360;
    }
  });

  $("cadRotateImageMinus1Btn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.rotateImageBy(-1);
    syncImageRotationUI();
  });

  $("cadRotateImagePlus1Btn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.rotateImageBy(1);
    syncImageRotationUI();
  });

  $("cadRotateImageBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.rotateImageBy(90);
    syncImageRotationUI();
  });

  $("cadRotateImageResetBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.setImageRotation(0, true);
    syncImageRotationUI();
  });

  const handlePanImage = (dx, dy, e) => {
    if (cad.isLocked) return;
    const step = (e && e.shiftKey) ? 25 : 5;
    cad.panImage(dx * step, dy * step);
    updateLockBtnUI();
  };

  $("cadPanImageLeftBtn")?.addEventListener("click", (e) => handlePanImage(-1, 0, e));
  $("cadPanImageRightBtn")?.addEventListener("click", (e) => handlePanImage(1, 0, e));
  $("cadPanImageUpBtn")?.addEventListener("click", (e) => handlePanImage(0, -1, e));
  $("cadPanImageDownBtn")?.addEventListener("click", (e) => handlePanImage(0, 1, e));
  $("cadPanImageResetBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.resetImagePan();
    updateLockBtnUI();
  });

  $("cadOpacitySlider")?.addEventListener("input", (e) => {
    if (cad.isLocked) return;
    cad.setImageOpacity(e.target.value);
  });
  $("cadFitImageBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.resetImageTransform();
    if ($("cadZoomSlider")) $("cadZoomSlider").value = cad.image.scale;
    syncImageRotationUI();
  });
  $("cadRemoveImageBtn")?.addEventListener("click", () => {
    if (cad.isLocked) return;
    cad.removeCustomImage();
    if (imgControls) imgControls.style.display = "none";
    const drawer = $("cadImageDrawer");
    if (drawer) drawer.style.display = "none";
    const openBtn = $("cadOpenImageDrawerBtn");
    if (openBtn) openBtn.style.display = "none";
    if (imgInput) imgInput.value = "";
  });

  // Sync Net Area to Calculator
  $("cadSyncNetAreaBtn")?.addEventListener("click", () => {
    const stats = cad.getAreaStats();
    const roofInput = $("roofArea");
    if (roofInput) {
      state.lastCadSyncedRoofArea = stats.netUsableSqft;
      roofInput.value = stats.netUsableSqft;
      roofInput.dispatchEvent(new Event("input", { bubbles: true }));
      roofInput.dispatchEvent(new Event("change", { bubbles: true }));

      const btn = $("cadSyncNetAreaBtn");
      if (btn) {
        const origText = btn.textContent;
        btn.textContent = `✓ ${stats.netUsableSqft} sq ft Applied!`;
        btn.style.background = "var(--brand-green)";
        btn.style.color = "#ffffff";
        setTimeout(() => {
          btn.textContent = origText;
          btn.style.background = "";
          btn.style.color = "var(--brand-green)";
        }, 2500);
      }
    }
  });
}

function solveRoofDimensions(targetGrossSqft, preferredRatio = 1.35) {
  const area = Math.max(25, Number(targetGrossSqft) || 650);
  let bestL = 0, bestB = 0, bestRatioDiff = Infinity;
  const targetL = Math.sqrt(area * preferredRatio);
  const minL = Math.max(5, Math.floor(Math.sqrt(area)));
  const maxL = Math.max(minL, Math.ceil(Math.sqrt(area * 2.5)));

  // 1. Check exact integer factors within a balanced aspect ratio (1.0 to 2.2)
  for (let l = minL; l <= maxL; l++) {
    if (area % l === 0) {
      const b = area / l;
      const ratio = l / b;
      const ratioDiff = Math.abs(ratio - preferredRatio);
      if (ratio >= 1.0 && ratio <= 2.2 && ratioDiff < bestRatioDiff) {
        bestRatioDiff = ratioDiff;
        bestL = l;
        bestB = b;
      }
    }
  }
  if (bestL > 0) return { l: bestL, b: bestB };

  // 2. Try half-integer (0.5 ft) factors
  for (let l2 = Math.floor(minL * 2); l2 <= Math.ceil(maxL * 2); l2++) {
    const l = l2 / 2;
    const b = area / l;
    if (Math.abs(Math.round(b * 2) - b * 2) < 0.001) {
      const bHalf = Math.round(b * 2) / 2;
      const ratio = l / bHalf;
      const ratioDiff = Math.abs(ratio - preferredRatio);
      if (ratio >= 1.0 && ratio <= 2.2 && ratioDiff < bestRatioDiff) {
        bestRatioDiff = ratioDiff;
        bestL = l;
        bestB = bHalf;
      }
    }
  }
  if (bestL > 0) return { l: bestL, b: bestB };

  // 3. Clean integer L, rounded B so that L * B matches targetGrossSqft
  const roundL = Math.max(5, Math.round(targetL));
  const roundB = Math.max(5, Math.round((area / roundL) * 10) / 10);
  return { l: roundL, b: roundB };
}

function renderDiagram(pl, input) {
  const section = $("panelDiagramSection");
  const canvas = $("panelDiagramCanvas");

  if (!section || !canvas) return;
  if (!pl || pl.numPanels <= 0) {
    section.style.display = "none";
    return;
  }

  section.style.display = "block";

  const targetUsableArea = Math.max(25, Number(input.roofArea) || 650);

  const isBuildingMode = state.proposalMode === "multi_building" && Boolean(state.buildingData);
  const effectiveReqPanels = isBuildingMode ? state.buildingData.summary.totalBuildingPanels : pl.numPanels;

  let cad = getActiveRooftopCAD();
  if (!cad || cad.canvas !== canvas) {
    // Initial CAD creation: derive dimensions directly from input.roofArea
    const { l: initialLen, b: initialBr } = solveRoofDimensions(targetUsableArea, 1.35);

    if ($("cadRoofLength")) $("cadRoofLength").value = initialLen;
    if ($("cadRoofBreadth")) $("cadRoofBreadth").value = initialBr;

    cad = initRooftopCAD(canvas, {
      roofLengthFt: initialLen,
      roofBreadthFt: initialBr,
      requiredPanels: effectiveReqPanels,
      panelWidthMm: pl.panelWidthMm,
      panelHeightMm: pl.panelHeightMm,
      onStatsChange: (stats) => {
        if ($("cadGrossArea")) $("cadGrossArea").textContent = stats.grossSqft;
        if ($("cadCutoutArea")) $("cadCutoutArea").textContent = stats.cutoutSqft + stats.pathwaySqft;
        if ($("cadNetArea")) $("cadNetArea").textContent = stats.netUsableSqft;
      },
      onPanelsChange: (pStats) => {
        if ($("cadInventoryCount")) {
          $("cadInventoryCount").textContent = `${pStats.placed} / ${pStats.required} Placed (${pStats.remaining} Remaining)`;
        }
        if ($("cadIslandsCount")) {
          $("cadIslandsCount").textContent = `${pStats.islandsCount} Array Island${pStats.islandsCount === 1 ? "" : "s"}`;
        }
      },
      onLayersChange: (layerState) => {
        renderLayersPanel(cad, layerState);
      },
    });
    setupCadEventListeners(cad);
    if (state.pendingCadState) {
      cad.loadState(state.pendingCadState);
      state.pendingCadState = null;
    }
    state.lastCadSyncedRoofArea = targetUsableArea;
  } else {
    cad.setRequiredPanels(effectiveReqPanels, pl.panelWidthMm, pl.panelHeightMm);
    if (state.pendingCadState) {
      cad.loadState(state.pendingCadState);
      state.pendingCadState = null;
      state.lastCadSyncedRoofArea = targetUsableArea;
    } else if (!state.isRestoringProposal) {
      const currentStats = cad.getAreaStats();
      const isEditingCadDirectly = document.activeElement === $("cadRoofLength") || document.activeElement === $("cadRoofBreadth");
      const roofInputChanged = state.lastCadSyncedRoofArea !== undefined && Math.abs(targetUsableArea - state.lastCadSyncedRoofArea) >= 1;

      // Only resize CAD base roof when the Usable Roof Area input itself was changed (not on tab switches or walkway edits)
      if (!cad.isLocked && !isEditingCadDirectly && !isBuildingMode && roofInputChanged && Math.abs(currentStats.netUsableSqft - targetUsableArea) >= 1) {
        const deductions = (currentStats.cutoutSqft || 0) + (currentStats.pathwaySqft || 0);
        const targetGross = targetUsableArea + deductions;
        let preferredRatio = 1.35;
        if (cad.roofLengthFt > 0 && cad.roofBreadthFt > 0) {
          const r = cad.roofLengthFt / cad.roofBreadthFt;
          if (r >= 0.8 && r <= 2.5) preferredRatio = r;
        }
        const { l, b } = solveRoofDimensions(targetGross, preferredRatio);
        cad.setRoofDimensions(l, b);
      }
      state.lastCadSyncedRoofArea = targetUsableArea;
    }
  }

  // Multi-Customer Building demarcation in CAD
  if (isBuildingMode && state.buildingData?.flatLedger) {
    if (!cad.isLocked && cad.panels && cad.panels.length < effectiveReqPanels && typeof cad.autoPlaceRemainingPanels === "function") {
      cad.autoPlaceRemainingPanels("portrait");
    }
    if (typeof cad.assignPanelsToFlats === "function") {
      cad.assignPanelsToFlats(state.buildingData.flatLedger);
    }
  }

  // Update initial UI stats
  const stats = cad.getAreaStats();
  const isEditingCad = document.activeElement === $("cadRoofLength") || document.activeElement === $("cadRoofBreadth");
  const isEditingPathwayWidth = document.activeElement === $("cadPathwayWidth");
  if ($("cadGrossArea")) $("cadGrossArea").textContent = stats.grossSqft;
  if ($("cadCutoutArea")) $("cadCutoutArea").textContent = stats.cutoutSqft + stats.pathwaySqft;
  if ($("cadNetArea")) $("cadNetArea").textContent = stats.netUsableSqft;
  if ($("cadRoofLength") && !isEditingCad) $("cadRoofLength").value = cad.roofLengthFt;
  if ($("cadRoofBreadth") && !isEditingCad) $("cadRoofBreadth").value = cad.roofBreadthFt;
  if ($("cadPathwayWidth") && !isEditingPathwayWidth) $("cadPathwayWidth").value = cad.defaultPathwayWidthFt;
  if ($("cadNorthAngleInput")) $("cadNorthAngleInput").value = cad.northAngleDeg;
  if ($("cadBuildingHeightInput")) $("cadBuildingHeightInput").value = cad.buildingHeightFt;
  if ($("cadElevationBldgHeightInput")) $("cadElevationBldgHeightInput").value = cad.buildingHeightFt;
  if ($("cadInventoryCount")) {
    const remaining = Math.max(0, effectiveReqPanels - (cad.panels ? cad.panels.length : 0));
    $("cadInventoryCount").textContent = `${cad.panels ? cad.panels.length : 0} / ${effectiveReqPanels} Placed (${remaining} Remaining)`;
  }
  renderLayersPanel(cad, cad.getLayerState());
}


function lockInternal() {
  setCustomerMode();
}

function setCustomerMode() {
  state.internalUnlocked = false;
  state.userMode = "customer";
  state.currentUser = null;
  try {
    localStorage.removeItem("solar_currentUser");
    localStorage.removeItem("solar_vendor_token");
  } catch (_) {}

  // 1. Header session badge & buttons
  const userBadge = $("loggedInUserBadge");
  if (userBadge) userBadge.style.display = "none";

  $("easyModeButton")?.classList.add("active");
  $("internalModeButton")?.classList.remove("active");

  // Landing banner
  const activeUserPill = $("landingActiveUserPill");
  if (activeUserPill) activeUserPill.style.display = "none";
  $("landingMakeEstimateBtn")?.classList.add("active");
  $("landingTeamLoginBtn")?.classList.remove("active");

  // 2. Hide Internal tabs: CAD, Proposal & Export, Building Studio, and CRM
  const cadTab = $("workspaceTabCadBtn");
  if (cadTab) {
    cadTab.style.display = "none";
    cadTab.classList.remove("active");
  }
  const propTab = $("workspaceTabProposalBtn");
  if (propTab) propTab.style.display = "none";
  const crmTab = $("workspaceTabCrmBtn");
  if (crmTab) crmTab.style.display = "none";
  const buildingTab = $("workspaceTabBuildingBtn");
  if (buildingTab) buildingTab.style.display = "none";

  // Customer Mode: Force Sizing & Compare view and strictly hide Rooftop CAD pane
  switchWorkspaceTab("sizing");
  const paneCad = $("paneCad");
  if (paneCad) {
    paneCad.classList.remove("active");
    paneCad.style.display = "none";
  }
  const paneSizing = $("paneSizing");
  if (paneSizing) {
    paneSizing.classList.add("active");
    paneSizing.style.display = "block";
  }
  const sizingTab = $("workspaceTabSizingBtn");
  if (sizingTab) sizingTab.classList.add("active");

  // 3. Hide server sync buttons; show local customer buttons
  const btnSave = $("sidebarSaveProposalBtn");
  if (btnSave) btnSave.style.display = "none";
  const btnLoad = $("openLoadProposalModalButton");
  if (btnLoad) btnLoad.style.display = "none";
  const btnClone = $("sidebarCloneProposalBtn");
  if (btnClone) btnClone.style.display = "none";

  const btnCustSave = $("customerSaveLocalBtn");
  if (btnCustSave) btnCustSave.style.display = "inline-flex";
  const btnCustLoad = $("customerLoadLocalBtn");
  if (btnCustLoad) btnCustLoad.style.display = "inline-flex";

  // 4. In sidebar: hide rates & internal panels, switch to Project Inputs
  $("internalPanel")?.classList.add("hidden");
  const ratesPill = $("ratesPillBtn");
  if (ratesPill) ratesPill.style.display = "none";
  const ratesRail = $("ratesRailBtn");
  if (ratesRail) ratesRail.style.display = "none";

  // Hide Pricing & Settings tab button in customer mode, activate Project Inputs
  const ratesTabBtn = $("sidebarTabRatesBtn");
  if (ratesTabBtn) ratesTabBtn.style.display = "none";
  const inputsTabBtn = $("sidebarTabInputsBtn");
  if (inputsTabBtn) inputsTabBtn.classList.add("active");
  const subFilterRow = $("sidebarSubFilterRow");
  if (subFilterRow) subFilterRow.style.display = "flex";

  applySidebarSubFilter("all");
  switchSidebarCategory("contact");

  // 5. Show customer CTA banner on sizing pane
  const custBanner = $("customerEstimateCtaBanner");
  if (custBanner) custBanner.style.display = "flex";

  // 6. Check compulsory visitor registration gate for customer mode
  checkCustomerVisitorGate();

  document.querySelectorAll('.wizard-actions').forEach(el => el.classList.remove('hidden'));
  render();
}

function checkCustomerVisitorGate() {
  if (state.internalUnlocked || state.userMode === "internal") {
    const gateModal = $("customerRegistrationGateModal");
    if (gateModal) gateModal.style.display = "none";
    return;
  }

  let visitor = null;
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem("solar_customer_visitor") : null;
    if (raw) visitor = JSON.parse(raw);
  } catch (_) {}

  const gateModal = $("customerRegistrationGateModal");

  if (!visitor || !visitor.phone || !visitor.name) {
    if (gateModal) {
      gateModal.style.display = "flex";
      const errEl = $("gateRegistrationError");
      if (errEl) errEl.style.display = "none";
      const nameInput = $("gateCustomerName");
      if (nameInput) nameInput.focus();
    }
  } else {
    // Visitor is already registered! Pre-fill fields if not already populated
    if (gateModal) gateModal.style.display = "none";
    const nameEl = $("customerName");
    if (nameEl && (!nameEl.value || nameEl.value === "Rahul Sharma")) {
      nameEl.value = visitor.name;
    }
    const phoneEl = $("mobileNumber");
    if (phoneEl && !phoneEl.value) {
      phoneEl.value = visitor.phone;
    }
    const addrEl = $("customerAddress");
    if (addrEl && (!addrEl.value || addrEl.value === "Pune, Maharashtra") && visitor.city) {
      addrEl.value = visitor.city;
    }
  }
}

async function submitCustomerVisitorGate() {
  const nameInput = $("gateCustomerName");
  const phoneInput = $("gateCustomerPhone");
  const cityInput = $("gateCustomerCity");
  const errEl = $("gateRegistrationError");

  const name = (nameInput?.value || "").trim();
  let phone = (phoneInput?.value || "").trim().replace(/\D/g, "");
  const city = (cityInput?.value || "Pune, Maharashtra").trim();

  // Strip leading 91 or 0 if user entered them
  if (phone.startsWith("91") && phone.length === 12) {
    phone = phone.slice(2);
  } else if (phone.startsWith("0") && phone.length === 11) {
    phone = phone.slice(1);
  }

  if (!name || name.length < 2) {
    if (errEl) {
      errEl.textContent = "Please enter your full name (minimum 2 characters).";
      errEl.style.display = "block";
    }
    nameInput?.focus();
    return false;
  }

  // Validate 10-digit Indian mobile number
  if (!phone || phone.length !== 10 || !/^[6-9]\d{9}$/.test(phone)) {
    if (errEl) {
      errEl.textContent = "Please enter a valid 10-digit Indian mobile number.";
      errEl.style.display = "block";
    }
    phoneInput?.focus();
    return false;
  }

  if (errEl) errEl.style.display = "none";

  // 1. Save visitor profile to localStorage
  const visitorProfile = {
    name,
    phone,
    city,
    registeredAt: new Date().toISOString()
  };

  try {
    localStorage.setItem("solar_customer_visitor", JSON.stringify(visitorProfile));
  } catch (_) {}

  // 2. Pre-fill customer fields in the application
  if ($("customerName")) $("customerName").value = name;
  if ($("mobileNumber")) $("mobileNumber").value = phone;
  if ($("customerAddress")) $("customerAddress").value = city;
  if ($("proposalToCustomerName")) $("proposalToCustomerName").textContent = name;
  if ($("proposalToCustomerPhone")) $("proposalToCustomerPhone").textContent = "+91 " + phone;
  if ($("proposalToCustomerAddress")) $("proposalToCustomerAddress").textContent = city;

  // 3. Save as a lead in CRM database
  try {
    await saveCrmLeadLocallyAndRemote({
      customer_name: name,
      mobile_number: phone,
      customer_address: city,
      status: "lead",
      notes: [{
        id: "note_" + Date.now(),
        text: "New first-time visitor registered on customer portal gate",
        author: "Customer Portal Gate",
        created_at: new Date().toISOString()
      }]
    });
  } catch (crmErr) {
    console.warn("Could not save visitor to CRM database:", crmErr);
  }

  // 4. Dispatch WhatsApp notification to Admin & external automations
  try {
    fetch("/api/whatsapp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "notify_new_visitor",
        name,
        phone,
        city,
        timestamp: new Date().toISOString()
      })
    }).catch(() => {});
  } catch (_) {}

  // 5. Close gate modal & re-render
  const gateModal = $("customerRegistrationGateModal");
  if (gateModal) gateModal.style.display = "none";

  showLoadToast(`Welcome, ${name}! Your solar estimate is ready.`);
  render();
  return true;
}

function openInternalDialog() {
  if (state.internalUnlocked) {
    openInternal();
    return;
  }
  const dialog = document.getElementById("passwordDialog");
  if (dialog) {
    document.getElementById("passwordError")?.classList.add("hidden");
    const pwdInput = document.getElementById("internalPassword");
    if (pwdInput) pwdInput.value = "";
    dialog.style.display = "flex";
    if (typeof dialog.showModal === "function") {
      try {
        if (!dialog.open) {
          dialog.showModal();
        }
      } catch (err) {
        console.warn("dialog.showModal failed, using open attribute:", err);
        dialog.setAttribute("open", "");
      }
    } else {
      dialog.setAttribute("open", "");
    }
    setTimeout(() => pwdInput?.focus(), 50);
  }
}

function closeInternalDialog() {
  const dialog = document.getElementById("passwordDialog");
  if (dialog) {
    if (typeof dialog.close === "function") {
      try { dialog.close(); } catch (_) { dialog.removeAttribute("open"); }
    }
    dialog.removeAttribute("open");
    dialog.style.display = "none";
  }
  if (state.userMode === "customer" && !state.internalUnlocked) {
    checkCustomerVisitorGate();
  }
}

async function unlockInternal() {
  const pwdInput = document.getElementById("internalPassword");
  const userInput = document.getElementById("internalUsername");
  const userSelect = document.getElementById("loginUserQuickSelect");
  const errEl = document.getElementById("passwordError");

  const pwd = (pwdInput?.value || "").trim();
  const username = (userInput?.value || userSelect?.value || "").trim();

  if (!pwd) {
    if (errEl) {
      errEl.textContent = "Please enter your password.";
      errEl.classList.remove("hidden");
    }
    pwdInput?.focus();
    return;
  }

  // 1. Cloned user credentials verification
  const authRes = await authenticateInternalUser(username, pwd);
  if (authRes && authRes.success && authRes.user) {
    errEl?.classList.add("hidden");
    closeInternalDialog();
    openInternal(authRes.user);
  } else {
    if (errEl) {
      errEl.textContent = authRes?.error || "Incorrect username or password. Please verify credentials.";
      errEl.classList.remove("hidden");
    }
    pwdInput?.focus();
  }
}

function openInternal(user = null) {
  state.internalUnlocked = true;
  state.userMode = "internal";

  // Hide customer registration gate modal for internal team
  const gateModal = $("customerRegistrationGateModal");
  if (gateModal) gateModal.style.display = "none";

  if (user) {
    state.currentUser = user;
    try {
      localStorage.setItem("solar_currentUser", JSON.stringify(user));
    } catch (_) {}
  } else if (!state.currentUser) {
    try {
      const stored = localStorage.getItem("solar_currentUser");
      if (stored) state.currentUser = JSON.parse(stored);
    } catch (_) {}
    if (!state.currentUser) {
      state.currentUser = CLONED_APP_USERS[0];
    }
  }

  // 1. Show user session badge in header
  const userBadge = $("loggedInUserBadge");
  const userNameSpan = $("loggedInUserName");
  if (userBadge && userNameSpan) {
    userBadge.style.display = "inline-flex";
    const displayName = state.currentUser.name || state.currentUser.username || "Team Member";
    const roleTag = state.currentUser.role ? ` (${state.currentUser.role.toUpperCase()})` : "";
    userNameSpan.textContent = `👤 ${displayName}${roleTag}`;
  }

  // Landing banner indicator
  const activeUserPill = $("landingActiveUserPill");
  const landingActiveUserText = $("landingActiveUserText");
  if (activeUserPill && landingActiveUserText) {
    activeUserPill.style.display = "inline-flex";
    landingActiveUserText.textContent = `Signed in: ${state.currentUser.name || state.currentUser.username}`;
  }
  $("landingMakeEstimateBtn")?.classList.remove("active");
  $("landingTeamLoginBtn")?.classList.add("active");

  $("easyModeButton")?.classList.remove("active");
  $("internalModeButton")?.classList.add("active");

  // 2. Show internal tabs: CAD, Proposal, Building (if applicable), and CRM
  const cadTab = $("workspaceTabCadBtn");
  if (cadTab) cadTab.style.display = "inline-flex";
  const propTab = $("workspaceTabProposalBtn");
  if (propTab) propTab.style.display = "inline-flex";
  const crmTab = $("workspaceTabCrmBtn");
  if (crmTab) crmTab.style.display = "inline-flex";
  const buildingTab = $("workspaceTabBuildingBtn");
  if (buildingTab && (state.proposalMode === "multi_building" || state.internalUnlocked)) {
    buildingTab.style.display = "inline-flex";
  }

  // 3. Show Server Save/Load/Clone buttons, hide local customer buttons
  const btnSave = $("sidebarSaveProposalBtn");
  if (btnSave) btnSave.style.display = "inline-flex";
  const btnLoad = $("openLoadProposalModalButton");
  if (btnLoad) btnLoad.style.display = "inline-flex";
  const btnClone = $("sidebarCloneProposalBtn");
  if (btnClone) btnClone.style.display = "inline-flex";

  const btnCustSave = $("customerSaveLocalBtn");
  if (btnCustSave) btnCustSave.style.display = "none";
  const btnCustLoad = $("customerLoadLocalBtn");
  if (btnCustLoad) btnCustLoad.style.display = "none";

  // 4. In sizing pane: hide customer CTA banner
  const custBanner = $("customerEstimateCtaBanner");
  if (custBanner) custBanner.style.display = "none";

  // 5. Sidebar internal controls & rates
  $("internalPanel")?.classList.remove("hidden");
  const resultsPanel = document.querySelector('.results-panel');
  if (resultsPanel) resultsPanel.classList.remove('blurred-overlay');

  const ratesPill = $("ratesPillBtn");
  if (ratesPill) ratesPill.style.display = "inline-flex";
  const ratesRail = $("ratesRailBtn");
  if (ratesRail) ratesRail.style.display = "flex";

  // Mode-aware sidebar navigation controls (Project Inputs vs Pricing & Settings)
  const ratesTabBtn = $("sidebarTabRatesBtn");
  if (ratesTabBtn) ratesTabBtn.style.display = "flex";
  const inputsTabBtn = $("sidebarTabInputsBtn");
  if (inputsTabBtn) inputsTabBtn.classList.add("active");
  const subFilterRow = $("sidebarSubFilterRow");
  if (subFilterRow) subFilterRow.style.display = "flex";

  switchSidebarCategory("contact");
  applySidebarSubFilter("all");

  const intCustName = document.getElementById("internalCustomerName");
  const extCustName = document.getElementById("customerName");
  if (intCustName && extCustName && !intCustName.value) {
    intCustName.value = extCustName.value;
  }
  
  const intMobile = document.getElementById("internalMobileNumber");
  const extMobile = document.getElementById("mobileNumber");
  if (intMobile && extMobile && !intMobile.value) {
    intMobile.value = extMobile.value;
  }

  const intEmail = document.getElementById("internalEmailAddress");
  const extEmail = document.getElementById("emailAddress");
  if (intEmail && extEmail && !intEmail.value) {
    intEmail.value = extEmail.value;
  }

  document.querySelectorAll('.wizard-actions').forEach(el => el.classList.add('hidden'));

  // Switch to CRM homescreen (CRM only — Project Inputs hidden until New Proposal Essentials filled or proposal opened)
  state.proposalEssentialsUnlocked = false;
  switchWorkspaceTab("crm");
  if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  const paneCrm = $("paneCrm");
  if (paneCrm) paneCrm.scrollTop = 0;

  render();
}

function logoutInternal() {
  state.currentUser = null;
  state.internalUnlocked = false;
  try {
    localStorage.removeItem("solar_currentUser");
    localStorage.removeItem("solar_vendor_token");
  } catch (_) {}
  setCustomerMode();
  showLoadToast("Logged out of internal session. Switched to Customer Estimate Mode.");
}

function safeAlert(msg) {
  if (typeof window !== "undefined" && typeof window.alert === "function") {
    window.alert(msg);
  } else if (typeof alert === "function") {
    alert(msg);
  } else {
    showLoadToast(msg);
  }
}

function safeConfirm(msg) {
  if (typeof window !== "undefined" && typeof window.confirm === "function") {
    return window.confirm(msg);
  } else if (typeof confirm === "function") {
    return confirm(msg);
  }
  return true;
}

// Customer Local Estimate Save & Load
function saveCustomerLocalEstimate() {
  try {
    const custData = {
      customerName: $("customerName")?.value || "",
      mobileNumber: $("mobileNumber")?.value || "",
      emailAddress: $("emailAddress")?.value || "",
      customerAddress: $("customerAddress")?.value || "Pune, Maharashtra",
      consumerCategory: $("consumerCategory")?.value || "LT-I",
      connectionPhase: $("connectionPhase")?.value || "1-phase",
      monthlyBill: $("monthlyBill")?.value || "",
      monthlyUnits: $("monthlyUnits")?.value || "",
      sanctionedLoad: $("sanctionedLoad")?.value || "",
      roofArea: $("roofArea")?.value || "",
      goal: $("goal")?.value || "savings",
      structureType: $("structureType")?.value || "hotDip",
      panelType: $("panelType")?.value || "dcr",
      paymentMode: $("paymentMode")?.value || "upfront",
      loanInterestRate: $("loanInterestRate")?.value || "7",
      loanDownPaymentPct: $("loanDownPaymentPct")?.value || "10",
      loanTenureMonths: $("loanTenureMonths")?.value || "0",
      loanMonthlyEmi: $("loanMonthlyEmi")?.value || "",
      batteryHours: $("batteryHours")?.value || "2",
      savedAt: new Date().toISOString()
    };
    localStorage.setItem("solar_customer_estimate", JSON.stringify(custData));
    showLoadToast("Estimate saved locally on this device! 💾");
  } catch (err) {
    console.error("Local save error:", err);
    safeAlert("Could not save locally: " + err.message);
  }
}

function loadCustomerLocalEstimate() {
  try {
    const raw = localStorage.getItem("solar_customer_estimate");
    if (!raw) {
      safeAlert("No saved estimate found on this browser or device.");
      return;
    }
    const data = JSON.parse(raw);
    if ($("customerName")) $("customerName").value = data.customerName || "";
    if ($("mobileNumber")) $("mobileNumber").value = data.mobileNumber || "";
    if ($("emailAddress")) $("emailAddress").value = data.emailAddress || "";
    if ($("customerAddress")) $("customerAddress").value = data.customerAddress || "Pune, Maharashtra";
    if ($("consumerCategory")) {
      const cat = data.consumerCategory === "residential" ? "LT-I" : (data.consumerCategory || "LT-I");
      $("consumerCategory").value = cat;
    }
    if ($("connectionPhase") && data.connectionPhase) $("connectionPhase").value = data.connectionPhase;
    if ($("monthlyBill")) $("monthlyBill").value = data.monthlyBill || "";
    if ($("monthlyUnits")) $("monthlyUnits").value = data.monthlyUnits || "";
    if ($("sanctionedLoad")) $("sanctionedLoad").value = data.sanctionedLoad || "";
    if ($("roofArea")) $("roofArea").value = data.roofArea || "";
    if ($("goal") && (data.goal || data.powerGoal)) $("goal").value = data.goal || data.powerGoal;
    if ($("structureType") && data.structureType) $("structureType").value = data.structureType;
    if ($("panelType") && data.panelType) $("panelType").value = data.panelType;
    if ($("paymentMode") && data.paymentMode) {
      $("paymentMode").value = data.paymentMode;
      $("customerLoanFields")?.classList.toggle("hidden", data.paymentMode !== "loan");
    }
    if ($("loanInterestRate") && data.loanInterestRate !== undefined) $("loanInterestRate").value = data.loanInterestRate;
    if ($("loanDownPaymentPct") && data.loanDownPaymentPct !== undefined) $("loanDownPaymentPct").value = data.loanDownPaymentPct;
    if ($("loanTenureMonths") && data.loanTenureMonths !== undefined) $("loanTenureMonths").value = data.loanTenureMonths;
    if ($("loanMonthlyEmi") && data.loanMonthlyEmi !== undefined) $("loanMonthlyEmi").value = data.loanMonthlyEmi;
    if ($("batteryHours") && data.batteryHours !== undefined) $("batteryHours").value = data.batteryHours;
    state.billBreakdownManualOverride = false;
    render();
    showLoadToast("Locally saved estimate loaded! 📂");
  } catch (err) {
    console.error("Local load error:", err);
    safeAlert("Could not load local estimate: " + err.message);
  }
}

// Customer Request Site Visit Modal
function openCustomerSiteVisitModal() {
  const modal = $("customerSiteVisitModal");
  if (!modal) return;

  if ($("custModalName")) $("custModalName").value = $("customerName")?.value || "";
  if ($("custModalPhone")) $("custModalPhone").value = $("mobileNumber")?.value || "";
  if ($("custModalAddress")) $("custModalAddress").value = $("customerAddress")?.value || "Pune, Maharashtra";
  if ($("custModalNotes")) $("custModalNotes").value = "";

  modal.style.display = "flex";
}

function closeCustomerSiteVisitModal() {
  const modal = $("customerSiteVisitModal");
  if (modal) modal.style.display = "none";
}

async function submitCustomerSiteVisitRequest() {
  const name = $("custModalName")?.value?.trim();
  const phone = $("custModalPhone")?.value?.trim();
  const address = $("custModalAddress")?.value?.trim();
  const notesText = $("custModalNotes")?.value?.trim();

  if (!name || !phone) {
    safeAlert("Please provide your Name and Mobile Number so our engineers can contact you.");
    return;
  }

  const bill = numberValue("monthlyBill") || 5000;
  const units = numberValue("monthlyUnits") || 450;
  const load = numberValue("sanctionedLoad") || 5;
  const cap = state.estimates?.recommended?.dcCapacityKw || 3.3;
  const cost = state.estimates?.recommended?.netCost || 200000;

  const newNote = {
    id: "note_" + Date.now(),
    text: `Customer requested free site survey via online estimate portal. ${notesText ? "Client note: " + notesText : ""}`,
    author: "Customer Portal",
    created_at: new Date().toISOString()
  };

  // Deduplicate against an existing lead with the same phone number (e.g. from first-time visitor gate)
  let existingLead = null;
  try {
    const leads = await fetchCrmLeads();
    const normPhone = phone.replace(/\D/g, "").slice(-10);
    if (normPhone) {
      existingLead = leads.find((l) => (l.mobile_number || "").replace(/\D/g, "").slice(-10) === normPhone) || null;
    }
  } catch (_) {}

  const existingNotes = Array.isArray(existingLead?.notes) ? existingLead.notes : [];
  const lead = {
    ...(existingLead || {}),
    customer_name: name,
    mobile_number: phone,
    email_address: $("emailAddress")?.value || existingLead?.email_address || "",
    customer_address: address || existingLead?.customer_address || "Pune, Maharashtra",
    monthly_units: units,
    monthly_bill: bill,
    sanctioned_load: load,
    system_capacity_kw: cap,
    estimated_cost: cost,
    status: existingLead?.status && existingLead.status !== "lead" ? existingLead.status : "lead",
    assigned_to: existingLead?.assigned_to || "indrajeet.date@cnergy.co.in",
    assigned_name: existingLead?.assigned_name || "Indrajeet Date",
    proposal_serial_no: existingLead?.proposal_serial_no || null,
    notes: [...existingNotes, newNote],
    site_visit_requested: true,
    site_visit_requested_at: new Date().toISOString()
  };

  await saveCrmLeadLocallyAndRemote(lead);
  closeCustomerSiteVisitModal();
  safeAlert("Thank you! Your request for a free solar site visit has been submitted. Our Pune solar engineering team will call you shortly to confirm the appointment. 📞");
}

// ==============================================================================
// INTERNAL SOLAR CRM & PIPELINE TRACKER
// ==============================================================================
const crmState = {
  activeFilter: "all",
  searchTerm: "",
  repFilter: "all",
  activeLeadIdForNotes: null,
  leads: []
};

// Lazy-loader: fetch full state_data for a single proposal ONLY when opening/editing/loading it
async function ensureFullProposalData(prop) {
  if (!prop) return null;
  if (prop.stateData || prop.state_data) return prop;
  if (typeof fetch !== "function") return prop;
  const id = prop.id;
  const serial = prop.proposal_serial_no || prop.proposalSerialNo;
  const qs = id
    ? `id=${encodeURIComponent(id)}`
    : serial
      ? `serial=${encodeURIComponent(serial)}`
      : "";
  if (!qs) return prop;
  try {
    const res = await fetch(`/api/load-proposals?${qs}`);
    if (res.ok) {
      const json = await res.json();
      const fullItem = json?.item || (Array.isArray(json?.data) && json.data.length > 0 ? json.data[0] : null);
      if (fullItem && (fullItem.state_data || fullItem.stateData)) {
        prop.state_data = fullItem.state_data || fullItem.stateData;
        prop.stateData = fullItem.stateData || fullItem.state_data;
        if (!prop.id && fullItem.id) prop.id = fullItem.id;
        return { ...prop, ...fullItem, state_data: prop.state_data, stateData: prop.stateData };
      }
    }
  } catch (err) {
    console.warn("Could not lazy-load full proposal data:", err);
  }
  return prop;
}

async function renderCrmDashboard(filterStatus = null, searchTerm = null, repFilter = null) {
  if (filterStatus !== null) crmState.activeFilter = filterStatus;
  if (searchTerm !== null) crmState.searchTerm = searchTerm;
  if (repFilter !== null) crmState.repFilter = repFilter;

  // Instant first paint from cached localStorage while live data loads in background
  if (!crmState.leads || crmState.leads.length === 0) {
    try {
      const cachedRaw = localStorage.getItem("solar_crm_leads");
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (Array.isArray(cached) && cached.length > 0 && crmState.activeFilter !== "proposals_archive") {
          crmState.leads = cached;
          renderCrmLeadsTable(cached);
        }
      }
    } catch (_) {}
  }

  // Single /api/crm call, reused for lightweight proposal summary sync (zero duplicate fetches)
  const fetchedLeads = await fetchCrmLeads();
  const syncStatus = getLastCrmSyncStatus();
  const syncBanner = $("crmSyncStatusBanner");
  if (syncBanner) {
    if (!syncStatus.ok) {
      syncBanner.style.display = "flex";
      syncBanner.style.background = "#fee2e2";
      syncBanner.style.border = "1px solid #fca5a5";
      syncBanner.style.color = "#991b1b";
      const modeLabel = syncStatus.source === "sample"
        ? "4 sample demo leads"
        : "this browser's local cache only";
      syncBanner.innerHTML = `
        <span><strong>⚠️ CRM Database Disconnected (${escapeHtml(syncStatus.error || "API error")}):</strong> Showing ${modeLabel}. Counts and edits will differ across browsers until the server database connection is fixed.</span>
      `;
    } else if (syncStatus.unsyncedCount > 0) {
      syncBanner.style.display = "flex";
      syncBanner.style.background = "#fef3c7";
      syncBanner.style.border = "1px solid #fcd34d";
      syncBanner.style.color = "#92400e";
      syncBanner.innerHTML = `
        <span><strong>${syncStatus.unsyncedCount} local lead(s) not yet synced to the shared database.</strong> Other browsers will not see them until synced.</span>
        <button type="button" id="crmPushUnsyncedBtn" class="crm-btn-action crm-btn-primary" style="padding: 5px 11px; font-size: 11.5px; font-weight: 700;">⬆ Sync Local Leads to Server</button>
      `;
      $("crmPushUnsyncedBtn")?.addEventListener("click", async () => {
        const res = await pushUnsyncedLocalLeadsToServer();
        showLoadToast(res.success
          ? `Synced ${res.synced} lead(s) to shared database!`
          : `Synced ${res.synced}, failed ${res.failed}: ${res.error || ""}`);
        await renderCrmDashboard();
      });
    } else {
      syncBanner.style.display = "none";
      syncBanner.innerHTML = "";
    }
  }
  let leads = fetchedLeads;
  try {
    const synced = await syncSavedCustomersWithLeads(fetchedLeads);
    if (Array.isArray(synced)) leads = synced;
  } catch (syncErr) {
    console.warn("Could not sync saved proposals into CRM leads:", syncErr);
  }
  crmState.leads = leads;

  // 1. Update KPI Ribbon
  const totalLeads = leads.length;
  const visitsDone = leads.filter(l => l.status === "site_visit_done").length;
  const propsSent = leads.filter(l => l.status === "proposal_sent").length;
  const wonCount = leads.filter(l => l.status === "won").length;
  const finishedCount = leads.filter(l => l.status === "finished").length;
  const totalPipelineVal = leads.reduce((sum, l) => sum + (Number(l.estimated_cost) || 0), 0);

  if ($("crmKpiTotalLeads")) $("crmKpiTotalLeads").textContent = totalLeads;
  if ($("crmKpiVisitsDone")) $("crmKpiVisitsDone").textContent = visitsDone;
  if ($("crmKpiProposalsSent")) $("crmKpiProposalsSent").textContent = propsSent;
  if ($("crmKpiWon")) $("crmKpiWon").textContent = wonCount;
  if ($("crmKpiPipelineVal")) {
    $("crmKpiPipelineVal").textContent = totalPipelineVal >= 10000000 
      ? `₹${(totalPipelineVal / 10000000).toFixed(2)} Cr`
      : totalPipelineVal >= 100000 
        ? `₹${(totalPipelineVal / 100000).toFixed(1)} Lakh`
        : `₹${totalPipelineVal.toLocaleString("en-IN")}`;
  }

  // 2. Update Filter Tab Badges
  if ($("crmTabCountAll")) $("crmTabCountAll").textContent = totalLeads;
  if ($("crmTabCountLead")) $("crmTabCountLead").textContent = leads.filter(l => l.status === "lead").length;
  if ($("crmTabCountVisitSched")) $("crmTabCountVisitSched").textContent = leads.filter(l => l.status === "site_visit_scheduled").length;
  if ($("crmTabCountVisitDone")) $("crmTabCountVisitDone").textContent = visitsDone;
  if ($("crmTabCountPropSent")) $("crmTabCountPropSent").textContent = propsSent;
  if ($("crmTabCountWon")) $("crmTabCountWon").textContent = wonCount;
  if ($("crmTabCountFinished")) $("crmTabCountFinished").textContent = finishedCount;
  if ($("crmTabCountLost")) $("crmTabCountLost").textContent = leads.filter(l => l.status === "lost").length;

  // Count saved proposals for archive badge
  let savedPropsCount = 0;
  try {
    const raw = localStorage.getItem("solar_saved_proposals");
    if (raw) savedPropsCount = JSON.parse(raw).length;
  } catch (_) {}
  if ($("crmTabCountArchive")) $("crmTabCountArchive").textContent = savedPropsCount;

  // Active filter tab styling
  document.querySelectorAll(".crm-filter-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.filter === crmState.activeFilter);
  });

  // 3. Toggle between Leads Table and Proposals Archive Table
  const leadsWrapper = $("crmLeadsTableWrapper");
  const propsWrapper = $("crmProposalsTableWrapper");

  if (crmState.activeFilter === "proposals_archive") {
    if (leadsWrapper) leadsWrapper.style.display = "none";
    if (propsWrapper) propsWrapper.style.display = "block";
    await renderCrmProposalsArchive(crmState.searchTerm);
    return;
  }

  if (leadsWrapper) leadsWrapper.style.display = "block";
  if (propsWrapper) propsWrapper.style.display = "none";

  // 4. Filter Leads
  const q = (crmState.searchTerm || "").toLowerCase().trim();
  const rep = crmState.repFilter;
  const filtered = leads.filter(lead => {
    if (crmState.activeFilter !== "all" && lead.status !== crmState.activeFilter) return false;
    if (rep !== "all" && lead.assigned_to !== rep && lead.assigned_name !== rep) return false;
    if (q) {
      const matchName = (lead.customer_name || "").toLowerCase().includes(q);
      const matchPhone = (lead.mobile_number || "").includes(q);
      const matchAddr = (lead.customer_address || "").toLowerCase().includes(q);
      const matchSerial = (lead.proposal_serial_no || "").toLowerCase().includes(q);
      const matchNotes = Array.isArray(lead.notes) && lead.notes.some(n => (n.text || "").toLowerCase().includes(q));
      if (!matchName && !matchPhone && !matchAddr && !matchSerial && !matchNotes) return false;
    }
    return true;
  });

  renderCrmLeadsTable(filtered);
}

function getCrmLeadDisplayRank(status) {
  switch (String(status || "").toLowerCase()) {
    case "won":
      return 0; // Won leads first on top
    case "proposal_sent":
    case "site_visit_done":
    case "site_visit_scheduled":
    case "lead":
      return 1; // Active leads right after won
    case "finished":
      return 2; // Finished / archived after active
    case "lost":
      return 3; // Lost / dropped at the bottom
    default:
      return 1;
  }
}

function sortCrmLeadsForHome(leads = []) {
  return [...leads].sort((a, b) => {
    const rankDiff = getCrmLeadDisplayRank(a?.status) - getCrmLeadDisplayRank(b?.status);
    if (rankDiff !== 0) return rankDiff;
    const ta = new Date(a?.updated_at || a?.created_at || 0).getTime() || 0;
    const tb = new Date(b?.updated_at || b?.created_at || 0).getTime() || 0;
    return tb - ta;
  });
}

function renderCrmLeadsTable(leads) {
  const tbody = $("crmLeadsTableBody");
  const emptyMsg = $("crmEmptyLeadsMessage");
  if (!tbody) return;

  if (!leads || leads.length === 0) {
    tbody.innerHTML = "";
    if (emptyMsg) emptyMsg.style.display = "block";
    return;
  }
  if (emptyMsg) emptyMsg.style.display = "none";

  const orderedLeads = sortCrmLeadsForHome(leads);

  tbody.innerHTML = orderedLeads.map(lead => {
    const meta = CRM_STATUS_MAP[lead.status] || { label: lead.status, color: "#64748b", bg: "#f1f5f9", icon: "⚪" };
    const notes = Array.isArray(lead.notes) ? lead.notes : [];
    const latestNote = notes.length > 0 ? notes[0] : null;
    const latestNoteSnippet = latestNote ? (latestNote.text.length > 55 ? latestNote.text.substring(0, 52) + "..." : latestNote.text) : "No notes yet";
    const estValStr = lead.estimated_cost ? `₹${Math.round(lead.estimated_cost).toLocaleString("en-IN")}` : "—";
    
    return `
      <tr data-lead-id="${lead.id}">
        <td style="white-space: nowrap; max-width: 240px;">
          <div style="font-weight: 700; color: #0f172a; font-size: 11.5px; line-height: 1.15; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(lead.customer_name || 'Customer')} <span style="font-weight: 500; color: #0284c7; font-size: 10.5px;"><a href="tel:${escapeHtml(lead.mobile_number || '')}" style="color: inherit; text-decoration: none;">${escapeHtml(lead.mobile_number || '')}</a></span></div>
          <div style="font-size: 10px; color: #64748b; line-height: 1.15; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(lead.customer_address || 'Pune')}">${escapeHtml(lead.customer_address || 'Pune')}</div>
        </td>
        <td style="white-space: nowrap;">
          <div style="font-size: 11px; font-weight: 600; color: #0f172a; line-height: 1.15;">${lead.sanctioned_load ? lead.sanctioned_load + ' kW' : '—'} · ${lead.monthly_units ? lead.monthly_units + ' u' : '—'}</div>
          <div style="font-size: 10px; color: #64748b; line-height: 1.15;">${lead.monthly_bill ? '₹' + Math.round(lead.monthly_bill).toLocaleString('en-IN') + '/mo' : ''}</div>
        </td>
        <td>
          <div style="font-size: 11.5px; font-weight: 700; color: #166534; line-height: 1.15;">${lead.system_capacity_kw ? lead.system_capacity_kw + ' kWp' : '—'} <span style="font-size: 11px; font-weight: 600; color: #0f172a;">${estValStr}</span></div>
        </td>
        <td>
          <div style="font-size: 11px; font-weight: 600; color: #334155; white-space: nowrap;">${escapeHtml(lead.assigned_name || lead.assigned_to || 'Unassigned')}</div>
        </td>
        <td>
          <select class="crm-status-select" data-lead-id="${lead.id}" style="padding: 2px 5px; border-radius: 5px; font-size: 10.5px; font-weight: 700; border: 1.5px solid ${meta.color}; color: ${meta.color}; background: ${meta.bg}; cursor: pointer;">
            <option value="lead" ${lead.status === "lead" ? "selected" : ""}>🟡 New Lead</option>
            <option value="site_visit_scheduled" ${lead.status === "site_visit_scheduled" ? "selected" : ""}>🔵 Visit Scheduled</option>
            <option value="site_visit_done" ${lead.status === "site_visit_done" ? "selected" : ""}>🟣 Site Visit Done</option>
            <option value="proposal_sent" ${lead.status === "proposal_sent" ? "selected" : ""}>🟢 Proposal Sent</option>
            <option value="won" ${lead.status === "won" ? "selected" : ""}>🏆 Won / Closed</option>
            <option value="finished" ${lead.status === "finished" ? "selected" : ""}>✅ Finished / Archived</option>
            <option value="lost" ${lead.status === "lost" ? "selected" : ""}>🔴 Lost / Dropped</option>
          </select>
          <div style="margin-top: 3px;">
            <button type="button" class="crm-subsidy-toggle-btn" data-lead-id="${lead.id}" data-is-subsidy="${getLeadSubsidyFlag(lead, true) ? "1" : "0"}" title="Toggle document preset &amp; Drive folder: Residential vs Commercial/Industrial" style="padding: 1px 6px; border-radius: 999px; font-size: 9.5px; font-weight: 700; cursor: pointer; border: 1px solid ${getLeadSubsidyFlag(lead, true) ? "#6ee7b7" : "#cbd5e1"}; background: ${getLeadSubsidyFlag(lead, true) ? "#ecfdf5" : "#f1f5f9"}; color: ${getLeadSubsidyFlag(lead, true) ? "#047857" : "#475569"};">
              ${getLeadSubsidyFlag(lead, true) ? "🏠 Residential" : "🏭 Commercial/Industrial"}
            </button>
          </div>
        </td>
        <td>
          <div style="display: flex; align-items: center; gap: 4px; max-width: 210px;">
            <span style="flex: 1; min-width: 0; font-size: 10.5px; color: #475569; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHtml(latestNote ? latestNote.text : '')}">${escapeHtml(latestNoteSnippet)}</span>
            <button type="button" class="crm-open-notes-btn crm-btn-action" data-lead-id="${lead.id}" style="padding: 2px 5px; font-size: 10px; font-weight: 600; flex-shrink: 0;">💬 ${notes.length}</button>
          </div>
        </td>
        <td>
          ${lead.proposal_serial_no 
            ? `<div style="display: flex; align-items: center; gap: 4px;">
                 <span style="font-size: 11px; font-weight: 600; background: #e0f2fe; color: #0369a1; padding: 2px 6px; border-radius: 4px;">${escapeHtml(lead.proposal_serial_no)}</span>
               </div>`
            : `<span style="font-size: 11px; color: #94a3b8;">None</span>`}
        </td>
        <td style="text-align: right; white-space: nowrap;">
          ${(lead.status === "won" || lead.status === "finished") ? `
            <button type="button" class="crm-payment-status-btn crm-btn-action" data-lead-id="${lead.id}" title="View &amp; track Phase 1/2/3 payment status" style="padding: 5px 9px; font-size: 11px; font-weight: 700; color: #047857; background: #ecfdf5; border-color: #6ee7b7; margin-right: 2px;">
              💰 Payments
            </button>
            <button type="button" class="crm-docs-tracker-btn crm-btn-action" data-lead-id="${lead.id}" title="Track site documents &amp; share unique consumer upload link" style="padding: 5px 9px; font-size: 11px; font-weight: 700; color: #0f766e; background: #f0fdfa; border-color: #5eead4; margin-right: 2px;">
              📄 Docs
            </button>
          ` : ""}
          ${lead.proposal_serial_no ? `
            <button type="button" class="crm-view-proposal-btn crm-btn-action" data-lead-id="${lead.id}" data-proposal-serial="${escapeHtml(lead.proposal_serial_no)}" title="View saved proposal PDF preview" style="padding: 5px 9px; font-size: 11px; font-weight: 700; color: #1d4ed8; background: #eff6ff; border-color: #93c5fd; margin-right: 2px;">
              👁️ View
            </button>
            <button type="button" class="crm-edit-proposal-btn crm-btn-action crm-btn-primary" data-lead-id="${lead.id}" data-proposal-serial="${escapeHtml(lead.proposal_serial_no)}" title="Open & Edit proposal in Proposal Screen" style="padding: 5px 9px; font-size: 11.5px; font-weight: 600;">
              ✏️ Edit Proposal
            </button>
            <button type="button" class="crm-delete-proposal-btn crm-btn-action" data-lead-id="${lead.id}" data-proposal-serial="${escapeHtml(lead.proposal_serial_no)}" title="Delete attached proposal" style="padding: 5px 7px; font-size: 11px; color: #dc2626; border-color: #fecaca; margin-left: 2px;">
              🗑️ Prop
            </button>
          ` : `
            <button type="button" class="crm-load-lead-btn crm-btn-action crm-btn-primary" data-lead-id="${lead.id}" title="Create proposal from customer details" style="padding: 5px 9px; font-size: 11.5px; font-weight: 600;">
              ⚡ Load Proposal
            </button>
          `}
          <button type="button" class="crm-edit-lead-btn crm-btn-action" data-lead-id="${lead.id}" title="Edit customer basic details in CRM" style="padding: 5px 8px; font-size: 11.5px; margin-left: 2px;">
            ✏️ Edit
          </button>
          <button type="button" class="crm-delete-lead-btn crm-btn-action" data-lead-id="${lead.id}" title="Delete lead from CRM" style="padding: 5px 7px; font-size: 11.5px; color: #ef4444; border-color: #fecaca; margin-left: 2px;">
            🗑️
          </button>
        </td>
      </tr>
    `;
  }).join("");

  // Attach row event listeners
  tbody.querySelectorAll(".crm-status-select").forEach(sel => {
    sel.addEventListener("change", async (e) => {
      const id = sel.dataset.leadId;
      const newStatus = e.target.value;
      sel.disabled = true;
      try {
        await handleCrmStatusChange(id, newStatus);
      } finally {
        sel.disabled = false;
      }
    });
  });

  tbody.querySelectorAll(".crm-subsidy-toggle-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.leadId;
      const current = btn.dataset.isSubsidy === "1";
      const nextVal = !current;
      btn.disabled = true;
      try {
        const res = await setLeadSubsidyFlag(id, nextVal);
        const leadObj = res?.lead || (crmState.leads || []).find((l) => l.id === id);
        if (leadObj) {
          leadObj.is_subsidy = nextVal;
          // Proactively create the matching Google Drive folder right away
          try {
            const prop = await resolveProposalForLead(leadObj);
            const flats = buildLeadDocumentFlats(leadObj, prop);
            const targetFlat = flats[0] || { flatKey: "MAIN", customerName: leadObj.customer_name, consumerNumber: "" };
            await fetch("/api/documents", {
              method: "POST",
              headers: getVendorAuthHeaders({ "Content-Type": "application/json" }),
              body: JSON.stringify({
                action: "ensure_drive_folder",
                leadId: leadObj.id,
                flatKey: targetFlat.flatKey,
                customerName: targetFlat.customerName,
                consumerNumber: targetFlat.consumerNumber || "",
                proposalSerialNo: leadObj.proposal_serial_no || "",
                isSubsidy: nextVal,
              }),
            });
          } catch (_) {}
        }
        await renderCrmDashboard();
        showLoadToast(`Category set to ${nextVal ? "Residential" : "Commercial/Industrial"}`);
      } finally {
        btn.disabled = false;
      }
    });
  });

  tbody.querySelectorAll(".crm-open-notes-btn").forEach(btn => {
    btn.addEventListener("click", () => openCrmNotesModal(btn.dataset.leadId));
  });

  tbody.querySelectorAll(".crm-payment-status-btn").forEach(btn => {
    btn.addEventListener("click", () => openCrmPaymentStatusModal(btn.dataset.leadId));
  });

  tbody.querySelectorAll(".crm-docs-tracker-btn").forEach(btn => {
    btn.addEventListener("click", () => openCrmDocumentTrackerModal(btn.dataset.leadId));
  });

  tbody.querySelectorAll(".crm-view-proposal-btn").forEach(btn => {
    btn.addEventListener("click", () => viewLeadProposal(btn.dataset.leadId, btn));
  });

  tbody.querySelectorAll(".crm-edit-proposal-btn").forEach(btn => {
    btn.addEventListener("click", () => openAndEditLeadProposal(btn.dataset.leadId));
  });

  tbody.querySelectorAll(".crm-delete-proposal-btn").forEach(btn => {
    btn.addEventListener("click", () => deleteLeadProposal(btn.dataset.leadId));
  });

  tbody.querySelectorAll(".crm-load-lead-btn").forEach(btn => {
    btn.addEventListener("click", () => loadLeadIntoProposalMaker(btn.dataset.leadId));
  });

  tbody.querySelectorAll(".crm-edit-lead-btn").forEach(btn => {
    btn.addEventListener("click", () => openCrmEditLeadModal(btn.dataset.leadId));
  });

  tbody.querySelectorAll(".crm-delete-lead-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.leadId;
      if (safeConfirm("Are you sure you want to delete this lead?")) {
        await deleteCrmLeadById(id);
        renderCrmDashboard();
      }
    });
  });
}

async function renderCrmProposalsArchive(query = "") {
  const tbody = $("crmProposalsTableBody");
  const emptyMsg = $("crmEmptyProposalsMessage");
  if (!tbody) return;

  // Gather local proposals
  let localList = [];
  try {
    const raw = localStorage.getItem("solar_saved_proposals");
    if (raw) localList = JSON.parse(raw);
  } catch (_) {}

  // Gather server proposal summaries safely (no heavy state_data JSON blobs until Load/PDF click)
  let serverList = [];
  try {
    if (typeof fetch === "function") {
      const res = await fetch("/api/load-proposals?summary=true&search=" + encodeURIComponent(query || ""));
      if (res.ok) {
        const json = await res.json();
        if (json && json.success && Array.isArray(json.data)) {
          serverList = json.data;
        }
      }
    }
  } catch (_) {}

  // Combine and deduplicate
  const combined = [];
  const seen = new Set();

  for (const p of localList) {
    const s = p.proposalSerialNo || p.id;
    if (s && !seen.has(s)) {
      seen.add(s);
      combined.push({ ...p, _source: "local" });
    }
  }

  for (const p of serverList) {
    const s = p.proposal_serial_no || p.id;
    if (s && !seen.has(s)) {
      seen.add(s);
      combined.push({
        proposalSerialNo: p.proposal_serial_no,
        customerName: p.customer_name,
        mobileNumber: p.mobile_number,
        emailAddress: p.email_address,
        customerAddress: p.state_data?.input?.customerAddress || "Pune",
        sanctionedLoad: p.state_data?.input?.sanctionedLoad || "",
        systemCapacityKw: p.system_capacity_kw,
        totalCost: p.total_cost,
        savedAt: p.created_at,
        stateData: p.state_data,
        _source: "server"
      });
    }
  }

  const q = (query || "").toLowerCase().trim();
  const filtered = combined.filter(p => {
    if (!q) return true;
    const name = (p.customerName || "").toLowerCase();
    const phone = (p.mobileNumber || "");
    const serial = (p.proposalSerialNo || "").toLowerCase();
    const addr = (p.customerAddress || "").toLowerCase();
    return name.includes(q) || phone.includes(q) || serial.includes(q) || addr.includes(q);
  });

  if (filtered.length === 0) {
    tbody.innerHTML = "";
    if (emptyMsg) emptyMsg.style.display = "block";
    return;
  }
  if (emptyMsg) emptyMsg.style.display = "none";

  tbody.innerHTML = filtered.map((p, idx) => {
    const serial = p.proposalSerialNo || "Draft";
    const custName = p.customerName || p.stateData?.formValues?.customerName || "Customer";
    const capKw = p.systemCapacityKw || p.stateData?.state?.estimates?.recommended?.dcCapacityKw || "";
    const costVal = p.totalCost || p.stateData?.state?.estimates?.recommended?.netCost || 0;
    const dateStr = p.savedAt ? new Date(p.savedAt).toLocaleDateString("en-IN") : "—";
    const srcTag = p._source === "server" 
      ? `<span style="font-size: 10px; font-weight: 700; background: #e0f2fe; color: #0369a1; padding: 2px 5px; border-radius: 4px; margin-left: 4px;">☁️ Server</span>`
      : `<span style="font-size: 10px; font-weight: 700; background: #dcfce7; color: #166534; padding: 2px 5px; border-radius: 4px; margin-left: 4px;">💾 Local</span>`;

    return `
      <tr>
        <td>
          <span style="font-weight: 700; color: #0284c7; font-size: 12px; background: #e0f2fe; padding: 2px 6px; border-radius: 4px;">${escapeHtml(serial)}</span>
          ${srcTag}
        </td>
        <td><strong style="color: #0f172a; font-size: 13px;">${escapeHtml(custName)}</strong></td>
        <td>
          <div style="font-size: 12px; color: #64748b;">${escapeHtml(p.mobileNumber || '—')}</div>
          <div style="font-size: 11px; color: #94a3b8;">${escapeHtml(p.customerAddress || 'Pune')}</div>
        </td>
        <td><div style="font-size: 12px; font-weight: 600;">${p.sanctionedLoad ? p.sanctionedLoad + ' kW' : '—'}</div></td>
        <td><span style="font-size: 12px; font-weight: 700; color: #166534; background: #dcfce7; padding: 2px 6px; border-radius: 4px;">${capKw ? capKw + ' kWp' : '—'}</span></td>
        <td><div style="font-size: 12.5px; font-weight: 700; color: #0f172a;">${costVal ? '₹' + Math.round(costVal).toLocaleString('en-IN') : '—'}</div></td>
        <td><span style="font-size: 11.5px; color: #64748b;">${dateStr}</span></td>
        <td style="text-align: right; white-space: nowrap;">
          <button type="button" class="crm-archive-load-btn crm-btn-action crm-btn-primary" data-idx="${idx}" style="padding: 5px 10px; font-size: 11.5px; font-weight: 600;">
            📂 Load
          </button>
          <button type="button" class="crm-archive-pdf-btn crm-btn-action" data-idx="${idx}" style="padding: 5px 8px; font-size: 11.5px; margin-left: 4px;">
            📄 PDF
          </button>
          <button type="button" class="crm-archive-delete-btn crm-btn-action" data-idx="${idx}" style="padding: 5px 7px; font-size: 11.5px; color: #ef4444; border-color: #fecaca; margin-left: 4px;">
            🗑️
          </button>
        </td>
      </tr>
    `;
  }).join("");

  window._crmArchivedProposals = filtered;

  tbody.querySelectorAll(".crm-archive-load-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.idx);
      const prop = window._crmArchivedProposals[idx];
      if (!prop) return;
      if (prop.stateData || prop.state_data) {
        if (!state.internalUnlocked) openInternal();
        if (typeof window.loadProposalState === "function") {
          window.loadProposalState(prop);
        }
        switchWorkspaceTab("sizing");
        return;
      }
      const orig = btn.textContent;
      btn.disabled = true;
      btn.textContent = "⏳ Loading...";
      try {
        const fullProp = await ensureFullProposalData(prop);
        if (fullProp && (fullProp.stateData || fullProp.state_data)) {
          if (!state.internalUnlocked) openInternal();
          if (typeof window.loadProposalState === "function") {
            window.loadProposalState(fullProp);
          }
          switchWorkspaceTab("sizing");
        }
      } finally {
        btn.disabled = false;
        btn.textContent = orig;
      }
    });
  });

  tbody.querySelectorAll(".crm-archive-pdf-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.idx);
      const prop = window._crmArchivedProposals[idx];
      if (!prop) return;
      if (prop.stateData || prop.state_data) {
        if (!state.internalUnlocked) openInternal();
        if (typeof window.loadProposalState === "function") {
          window.loadProposalState(prop);
        }
        switchWorkspaceTab("proposal");
        return;
      }
      const orig = btn.textContent;
      btn.disabled = true;
      btn.textContent = "⏳...";
      try {
        const fullProp = await ensureFullProposalData(prop);
        if (fullProp && (fullProp.stateData || fullProp.state_data)) {
          if (!state.internalUnlocked) openInternal();
          if (typeof window.loadProposalState === "function") {
            window.loadProposalState(fullProp);
          }
          switchWorkspaceTab("proposal");
        }
      } finally {
        btn.disabled = false;
        btn.textContent = orig;
      }
    });
  });

  tbody.querySelectorAll(".crm-archive-delete-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.idx);
      const prop = window._crmArchivedProposals[idx];
      const serialLabel = prop?.proposal_serial_no || prop?.proposalSerialNo || "this proposal";
      if (prop && safeConfirm(`Delete proposal ${serialLabel}?`)) {
        await deleteProposal(prop);
        await renderCrmProposalsArchive(crmState.searchTerm);
      }
    });
  });
}

function openCrmNotesModal(leadId) {
  const lead = crmState.leads.find(l => l.id === leadId);
  if (!lead) return;

  crmState.activeLeadIdForNotes = leadId;
  const modal = $("crmNotesModal");
  if (!modal) return;

  if ($("crmNotesCustomerName")) $("crmNotesCustomerName").textContent = lead.customer_name || "Customer";
  if ($("crmNotesCustomerAddress")) $("crmNotesCustomerAddress").textContent = `${lead.mobile_number || "—"} | ${lead.customer_address || "Pune"}`;
  if ($("crmModalLeadName")) $("crmModalLeadName").textContent = lead.customer_name || "Customer";
  if ($("crmModalLeadPhone")) $("crmModalLeadPhone").textContent = `${lead.mobile_number || "—"} | ${lead.customer_address || "Pune"}`;

  const timeline = $("crmNotesTimeline");
  const notes = Array.isArray(lead.notes) ? lead.notes : [];

  if (timeline) {
    if (notes.length === 0) {
      timeline.innerHTML = '<div style="color: #64748b; font-size: 12px; font-style: italic; padding: 12px; text-align: center;">No activity notes recorded yet.</div>';
    } else {
      timeline.innerHTML = notes.map(n => {
        const dateStr = n.created_at ? new Date(n.created_at).toLocaleString("en-IN") : "";
        return `
          <div class="crm-note-item" style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; margin-bottom: 8px; box-shadow: 0 1px 2px rgba(0,0,0,0.03);">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; font-size: 11px;">
              <strong style="color: #0284c7;">👤 ${escapeHtml(n.author || 'Agent')}</strong>
              <span style="color: #94a3b8;">${dateStr}</span>
            </div>
            <div style="font-size: 12.5px; color: #1e293b; line-height: 1.45; white-space: pre-wrap;">${escapeHtml(n.text || '')}</div>
          </div>
        `;
      }).join("");
    }
  }

  const noteInput = $("crmNewNoteTextarea") || $("crmNewNoteText");
  if (noteInput) noteInput.value = "";
  const statusSelect = $("crmNoteNewStatusSelect") || $("crmNewNoteStatusSelect");
  if (statusSelect) statusSelect.value = lead.status || "lead";

  modal.style.display = "flex";
}

function closeCrmNotesModal() {
  const modal = $("crmNotesModal");
  if (modal) modal.style.display = "none";
  crmState.activeLeadIdForNotes = null;
}

async function submitCrmNote() {
  const leadId = crmState.activeLeadIdForNotes;
  if (!leadId) return;

  const noteText = ($("crmNewNoteTextarea") || $("crmNewNoteText"))?.value?.trim();
  const newStatus = ($("crmNoteNewStatusSelect") || $("crmNewNoteStatusSelect"))?.value;
  if (!noteText && !newStatus) {
    safeAlert("Please enter a note or select a new state before submitting.");
    return;
  }

  if (newStatus === "finished") {
    const leads = await fetchCrmLeads();
    const targetLead = leads.find((l) => l.id === leadId) || (crmState.leads || []).find((l) => l.id === leadId);
    const check = await verifyLeadReadyToFinish(targetLead);
    if (!check.ready) {
      safeAlert(
        "Cannot mark lead as Finished yet:\n\n• " + check.reasons.join("\n• ") +
        "\n\nPlease complete all payments and documents first."
      );
      return;
    }
  }

  const authorName = state.currentUser ? (state.currentUser.name || state.currentUser.username) : "Internal Agent";
  const res = await addNoteToLead(leadId, noteText, authorName, newStatus);
  if (res.success) {
    if (res.lead?.id) crmState.activeLeadIdForNotes = res.lead.id;
    let archiveMsg = "";
    if (newStatus === "finished") {
      const archRes = await archiveFinishedLeadDocsToGDrive(res.lead);
      if (archRes?.message) archiveMsg = ` · ${archRes.message}`;
    }
    openCrmNotesModal(crmState.activeLeadIdForNotes); // Refresh timeline
    await renderCrmDashboard();      // Refresh CRM table
    showLoadToast(`Activity note & state saved!${archiveMsg}`);
  }
}

function openCrmNewLeadModal() {
  const modal = $("crmNewLeadModal");
  if (!modal) return;

  if ($("newLeadName")) $("newLeadName").value = "";
  if ($("newLeadPhone")) $("newLeadPhone").value = "";
  if ($("newLeadEmail")) $("newLeadEmail").value = "";
  if ($("newLeadAddress")) $("newLeadAddress").value = "Pune, Maharashtra";
  if ($("newLeadCapacity")) $("newLeadCapacity").value = "";
  if ($("newLeadUnits")) $("newLeadUnits").value = "";
  if ($("newLeadNotes")) $("newLeadNotes").value = "";

  if ($("newLeadAssigned")) {
    $("newLeadAssigned").value = state.currentUser ? state.currentUser.username : "indrajeet.date@cnergy.co.in";
  }

  modal.style.display = "flex";
}

function closeCrmNewLeadModal() {
  const modal = $("crmNewLeadModal");
  if (modal) modal.style.display = "none";
}

async function submitCrmNewLead() {
  const name = $("newLeadName")?.value?.trim();
  const phone = $("newLeadPhone")?.value?.trim();
  if (!name || !phone) {
    safeAlert("Customer Name and Phone Number are required.");
    return;
  }

  const email = $("newLeadEmail")?.value?.trim() || "";
  const address = $("newLeadAddress")?.value?.trim() || "Pune";
  const cap = Number($("newLeadCapacity")?.value) || 3.3;
  const units = Number($("newLeadUnits")?.value) || Math.round(cap * 120);
  const assignedTo = $("newLeadAssigned")?.value || "indrajeet.date@cnergy.co.in";
  const matchedUser = CLONED_APP_USERS.find(u => u.username === assignedTo);
  const assignedName = matchedUser ? matchedUser.name : "Sales Team";
  const initialNoteText = $("newLeadNotes")?.value?.trim();

  const notes = [];
  if (initialNoteText) {
    notes.push({
      id: "note_" + Date.now(),
      text: initialNoteText,
      author: state.currentUser ? (state.currentUser.name || state.currentUser.username) : "Internal Agent",
      created_at: new Date().toISOString()
    });
  }

  const newLead = {
    customer_name: name,
    mobile_number: phone,
    email_address: email,
    customer_address: address,
    monthly_units: units,
    monthly_bill: Math.round(units * 10),
    sanctioned_load: Math.ceil(cap),
    system_capacity_kw: cap,
    estimated_cost: Math.round(cap * 65000),
    status: "lead",
    assigned_to: assignedTo,
    assigned_name: assignedName,
    proposal_serial_no: null,
    notes
  };

  await saveCrmLeadLocallyAndRemote(newLead);
  closeCrmNewLeadModal();
  renderCrmDashboard();
  showLoadToast(`New lead created for ${name}! 👤`);
}

async function getSavedPaymentRowsForLead(lead) {
  const leadKey = getLeadPaymentKey(lead);
  const savedMap = loadCrmPaymentStatusMap();
  const localSnap = savedMap[leadKey] || null;
  const serverSnap = Array.isArray(lead?.notes)
    ? lead.notes.filter((n) => n && n.type === "payment_status_snapshot" && n.rows).sort((a, b) => new Date(b.updatedAt || b.created_at || 0) - new Date(a.updatedAt || a.created_at || 0))[0] || null
    : null;
  const useServer = Boolean(serverSnap && (!localSnap || new Date(serverSnap.updatedAt || serverSnap.created_at || 0) > new Date(localSnap.updatedAt || 0)));
  return (useServer ? serverSnap.rows : localSnap?.rows) || {};
}

async function verifyLeadReadyToFinish(lead) {
  if (!lead) return { ready: false, reasons: ["Lead not found."] };
  const reasons = [];

  // 1. Check all payments complete
  const foundProposal = await resolveProposalForLead(lead);
  const payRows = buildLeadPaymentRows(lead, foundProposal);
  const savedPayRows = await getSavedPaymentRowsForLead(lead);
  const payCheck = checkLeadPaymentsComplete(payRows, savedPayRows);
  if (!payCheck.complete) {
    const sample = payCheck.incompleteRows.slice(0, 3).join("; ");
    reasons.push(`Payments incomplete (Rs ${payCheck.pendingAmount.toLocaleString("en-IN")} pending${sample ? ` — ${sample}` : ""}).`);
  }

  // 2. Check all documents complete via /api/documents?action=readiness
  if (typeof fetch === "function") {
    try {
      const rRes = await fetch(
        "/api/documents?action=readiness&leadId=" + encodeURIComponent(lead.id),
        { headers: getVendorAuthHeaders(), cache: "no-store" }
      );
      const rJson = await rRes.json().catch(() => ({}));
      if (rRes.status === 401 || rJson.authRequired) {
        reasons.push("Vendor authentication required to verify documents. Please sign out and sign in again.");
      } else if (rJson.migrationRequired) {
        reasons.push("Run database_schema_documents.sql in Supabase before marking Finished.");
      } else if (!rRes.ok || !rJson.success) {
        reasons.push(rJson.error || "Could not verify document checklist readiness.");
      } else if (!rJson.ready) {
        const list = (rJson.incompleteFlats || [])
          .slice(0, 3)
          .map((f) => `${f.flatLabel}: ${f.pending} pending, ${f.rejected} rejected`)
          .join("; ");
        reasons.push(`Documents incomplete (${list || "not all active documents uploaded"}).`);
      }
    } catch (_) {
      reasons.push("Could not reach document server to verify all documents are complete.");
    }
  } else {
    reasons.push("Cannot verify documents offline.");
  }

  return { ready: reasons.length === 0, reasons, payCheck };
}

async function archiveFinishedLeadDocsToGDrive(lead) {
  if (!lead || typeof fetch !== "function") return { success: false, message: "Offline" };
  try {
    const res = await fetch("/api/documents", {
      method: "POST",
      headers: getVendorAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        action: "archive_to_gdrive",
        leadId: lead.id,
        lead: {
          id: lead.id,
          customer_name: lead.customer_name,
          proposal_serial_no: lead.proposal_serial_no,
        },
      }),
    });
    const json = await res.json().catch(() => ({}));
    return json;
  } catch (err) {
    return { success: false, message: err?.message || "Archival request failed" };
  }
}

async function handleCrmStatusChange(leadId, newStatus) {
  let lead = (crmState.leads || []).find((l) => l.id === leadId) || null;

  if (newStatus === "finished") {
    const leads = await fetchCrmLeads();
    lead = leads.find((l) => l.id === leadId) || lead;
    const check = await verifyLeadReadyToFinish(lead);
    if (!check.ready) {
      safeAlert(
        "Cannot mark lead as Finished yet:\n\n• " + check.reasons.join("\n• ") +
        "\n\nPlease complete all payments and documents first."
      );
      await renderCrmDashboard();
      return { success: false, blocked: true, reasons: check.reasons };
    }
  }

  const authorName = state.currentUser ? (state.currentUser.name || state.currentUser.username) : "Internal Agent";
  const meta = CRM_STATUS_MAP[newStatus] || { label: newStatus };
  const systemNote = `Status changed to ${meta.label}`;
  const res = await addNoteToLead(leadId, systemNote, authorName, newStatus);
  if (res?.lead?.id && crmState.activeLeadIdForNotes === leadId) {
    crmState.activeLeadIdForNotes = res.lead.id;
  }

  let archiveMsg = "";
  if (newStatus === "finished") {
    const archRes = await archiveFinishedLeadDocsToGDrive(res?.lead || lead);
    if (archRes?.message) archiveMsg = ` · ${archRes.message}`;
  }

  await renderCrmDashboard();
  if ($("crmNotesModal")?.style.display === "flex" && crmState.activeLeadIdForNotes) {
    openCrmNotesModal(crmState.activeLeadIdForNotes);
  }
  showLoadToast(`Updated status to ${meta.label}${archiveMsg}`);
  return { success: true, lead: res?.lead || lead };
}

async function loadLeadIntoProposalMaker(leadId) {
  const leads = await fetchCrmLeads();
  const lead = leads.find(l => l.id === leadId);
  if (!lead) return;

  // Populate project inputs
  if ($("customerName")) $("customerName").value = lead.customer_name || "";
  if ($("internalCustomerName")) $("internalCustomerName").value = lead.customer_name || "";
  if ($("mobileNumber")) $("mobileNumber").value = lead.mobile_number || "";
  if ($("internalMobileNumber")) $("internalMobileNumber").value = lead.mobile_number || "";
  if ($("emailAddress")) $("emailAddress").value = lead.email_address || "";
  if ($("internalEmailAddress")) $("internalEmailAddress").value = lead.email_address || "";
  if ($("customerAddress")) $("customerAddress").value = lead.customer_address || "Pune, Maharashtra";
  if (lead.monthly_units && $("monthlyUnits")) $("monthlyUnits").value = lead.monthly_units;
  if (lead.monthly_bill && $("monthlyBill")) $("monthlyBill").value = lead.monthly_bill;
  if (lead.sanctioned_load && $("sanctionedLoad")) $("sanctionedLoad").value = lead.sanctioned_load;

  if (lead.proposal_serial_no) {
    state.currentProposalSerialNo = lead.proposal_serial_no;
    if ($("proposalSerialNo")) $("proposalSerialNo").value = lead.proposal_serial_no;
    if ($("sidebarProposalSerialNo")) $("sidebarProposalSerialNo").value = lead.proposal_serial_no;
  }

  // Ensure internal mode is unlocked
  if (!state.internalUnlocked) {
    openInternal();
  }

  render();
  switchWorkspaceTab("sizing");
  showLoadToast(`Loaded lead ${lead.customer_name} into Proposal Maker! ⚡`);
}

async function openAndEditLeadProposal(leadId) {
  const leads = await fetchCrmLeads();
  const lead = leads.find(l => l.id === leadId);
  if (!lead) return;

  const serial = lead.proposal_serial_no;
  let foundProposal = null;

  // 1. Search localStorage proposals
  try {
    const raw = localStorage.getItem("solar_saved_proposals");
    if (raw) {
      const list = JSON.parse(raw);
      if (serial) {
        foundProposal = list.find(p => (
          (p.proposalSerialNo && p.proposalSerialNo === serial) ||
          (p.proposal_serial_no && p.proposal_serial_no === serial) ||
          (p.stateData?.reportDisplay?.proposalSerialNo && p.stateData.reportDisplay.proposalSerialNo === serial) ||
          (p.state_data?.reportDisplay?.proposalSerialNo && p.state_data.reportDisplay.proposalSerialNo === serial)
        ));
      }
      if (!foundProposal && lead.mobile_number) {
        const cleanPhone = String(lead.mobile_number).replace(/\D/g, '');
        if (cleanPhone.length >= 7) {
          foundProposal = list.find(p => p.mobileNumber && String(p.mobileNumber).replace(/\D/g, '') === cleanPhone);
        }
      }
      if (!foundProposal && lead.customer_name) {
        const cleanName = lead.customer_name.trim().toLowerCase();
        foundProposal = list.find(p => p.customerName && p.customerName.trim().toLowerCase() === cleanName);
      }
    }
  } catch (_) {}

  // 2. Lazy-load full single proposal from server when Edit Proposal is clicked
  if (!foundProposal && serial && typeof fetch === "function") {
    try {
      const res = await fetch("/api/load-proposals?serial=" + encodeURIComponent(serial));
      if (res.ok) {
        const json = await res.json();
        const item = json?.item || (Array.isArray(json?.data) && json.data.length > 0 ? json.data[0] : null);
        if (json && json.success && item) {
          foundProposal = item;
        }
      }
    } catch (_) {}
  }

  // Ensure internal mode is unlocked
  if (!state.internalUnlocked) {
    openInternal();
  }

  if (foundProposal && typeof window.loadProposalState === "function") {
    window.loadProposalState(foundProposal);
  } else {
    // Populate form fields directly from lead details
    if ($("customerName")) $("customerName").value = lead.customer_name || "";
    if ($("internalCustomerName")) $("internalCustomerName").value = lead.customer_name || "";
    if ($("mobileNumber")) $("mobileNumber").value = lead.mobile_number || "";
    if ($("internalMobileNumber")) $("internalMobileNumber").value = lead.mobile_number || "";
    if ($("emailAddress")) $("emailAddress").value = lead.email_address || "";
    if ($("internalEmailAddress")) $("internalEmailAddress").value = lead.email_address || "";
    if ($("customerAddress")) $("customerAddress").value = lead.customer_address || "Pune, Maharashtra";
    if (lead.monthly_units && $("monthlyUnits")) $("monthlyUnits").value = lead.monthly_units;
    if (lead.monthly_bill && $("monthlyBill")) $("monthlyBill").value = lead.monthly_bill;
    if (lead.sanctioned_load && $("sanctionedLoad")) $("sanctionedLoad").value = lead.sanctioned_load;
    if (serial) {
      state.currentProposalSerialNo = serial;
      if ($("proposalSerialNo")) $("proposalSerialNo").value = serial;
      if ($("sidebarProposalSerialNo")) $("sidebarProposalSerialNo").value = serial;
    }
    render();
  }

  // Switch workspace directly to proposal screen as requested
  switchWorkspaceTab("proposal");
  if (typeof switchSidebarCategory === "function") {
    switchSidebarCategory("contact");
  }

  if (typeof window.scrollTo === "function") {
    try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch (_) {}
  }

  showLoadToast(`Proposal ${serial ? serial + ' ' : ''}loaded in Proposal Studio! ✏️`);
}

function buildCurrentProposalPdfPayload() {
  const isBuilding = state.proposalMode === "multi_building";
  if (isBuilding && !state.buildingData) {
    updateBuildingStudio();
  }
  const est = state.estimates || { input: {}, options: [], recommended: {} };
  const selectedOption = (state.selectedSystemIndex !== null && state.selectedSystemIndex >= 0 && est.options && state.selectedSystemIndex < est.options.length)
    ? est.options[state.selectedSystemIndex]
    : (est.recommended || {});

  if (state.internalUnlocked && state.costBreakupList) {
    selectedOption.costBreakupList = state.costBreakupList;
  }
  if (state.systemIncludesText && state.systemIncludesText[selectedOption.systemType]) {
    selectedOption.systemIncludesText = state.systemIncludesText[selectedOption.systemType];
  }
  const activePayMode = state.internalUnlocked
    ? ($("internalPaymentMode")?.value || $("paymentMode")?.value || "upfront")
    : ($("paymentMode")?.value || "upfront");
  const hideFlags = {
    showCadDiagram: $("showCadDiagram")?.checked !== false,
    hidePayback: $("hidePayback")?.checked || false,
    hideAreaFit: $("hideAreaFit")?.checked || false,
    hideSubsidy: $("hideSubsidy")?.checked || false,
    hideCost: $("hideCost")?.checked || false,
    hideFinancing: (activePayMode !== "loan") || ($("hideFinancing")?.checked || false) || ($("hideCost")?.checked || false),
    hideBankDetails: Boolean($("hideBankDetails")?.checked),
    hideDcLogo: Boolean($("hideDcLogo")?.checked),
    hideOtherPanelCategories: Boolean($("hideOtherPanelCategories")?.checked),
    showFinancialBreakup: Boolean($("showFinancialBreakup")?.checked),
    partnerCompany: getActivePartnerCompany(),
    solarInstalled: $("solarInstalled")?.checked || false,
    proposalSerialNo: $("proposalSerialNo")?.value || getNextProposalSerialNo(),
    customerAddress: isBuilding ? (state.buildingConfig?.buildingAddress || "Pune, Maharashtra") : ($("customerAddress")?.value || "Pune, Maharashtra"),
    saveEnergyCharges: $("saveEnergyCharges")?.checked !== false,
    saveElectricityDuty: $("saveElectricityDuty")?.checked !== false,
    saveWheelingFac: $("saveWheelingFac")?.checked !== false,
    saveTodRebate: $("saveTodRebate")?.checked !== false,
    isBuildingProposal: isBuilding,
    buildingData: isBuilding ? state.buildingData : null,
    includeIndividualSheets: isBuilding ? ($("includeIndividualSheets")?.checked || false) : false,
  };
  return { isBuilding, est, selectedOption, hideFlags };
}

function viewProposalObjectInSampleView(proposalObj) {
  if (!proposalObj) return false;
  if (!state.internalUnlocked) {
    openInternal();
  }
  if (typeof window.loadProposalState === "function") {
    window.loadProposalState(proposalObj);
  }
  if (state.proposalMode === "multi_building") {
    updateBuildingStudio();
  } else if (!state.estimates) {
    render();
  }
  const { est, selectedOption, hideFlags } = buildCurrentProposalPdfPayload();
  openPdfSampleView(est, selectedOption, hideFlags);
  return true;
}

async function viewLeadProposal(leadId, btn = null) {
  let lead = (crmState.leads || []).find((l) => l.id === leadId) || null;
  if (!lead) {
    const leads = await fetchCrmLeads();
    lead = leads.find((l) => l.id === leadId) || null;
  }
  if (!lead) return;

  const origText = btn ? btn.textContent : "";
  if (btn) {
    btn.disabled = true;
    btn.textContent = "⏳ Loading...";
  }
  try {
    const foundProposal = await resolveProposalForLead(lead);
    if (!foundProposal || !(foundProposal.stateData || foundProposal.state_data)) {
      safeAlert(`No saved proposal found for "${lead.customer_name || "this lead"}"${lead.proposal_serial_no ? ` (${lead.proposal_serial_no})` : ""}.`);
      return;
    }
    viewProposalObjectInSampleView(foundProposal);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }
}

window.viewLeadProposal = viewLeadProposal;

async function deleteLeadProposal(leadId) {
  const leads = await fetchCrmLeads();
  const lead = leads.find(l => l.id === leadId);
  if (!lead) return;

  const serial = lead.proposal_serial_no;
  if (!safeConfirm(`Are you sure you want to delete proposal ${serial ? `"${serial}"` : ""} for "${lead.customer_name}"?\nCustomer details will remain in CRM.`)) {
    return;
  }

  // Delete proposal from localStorage and server
  if (serial) {
    try {
      await deleteProposal(serial);
    } catch (e) {
      console.warn("deleteProposal error:", e);
    }
  }

  lead.proposal_serial_no = null;
  if (lead.status === "proposal_sent") {
    lead.status = "lead";
    lead.status_locked = true;
  }
  const authorName = state.currentUser ? (state.currentUser.name || state.currentUser.username) : "Internal Agent";
  const deleteNote = {
    id: "note_" + Date.now(),
    text: `Attached proposal ${serial || ""} was deleted.`,
    author: authorName,
    created_at: new Date().toISOString()
  };
  lead.notes = [deleteNote, ...(lead.notes || [])];
  lead.updated_at = new Date().toISOString();

  await saveCrmLeadLocallyAndRemote(lead);
  await renderCrmDashboard();
  showLoadToast(`Proposal ${serial ? serial + ' ' : ''}deleted successfully.`);
}

async function openCrmEditLeadModal(leadId) {
  const leads = await fetchCrmLeads();
  const lead = leads.find(l => l.id === leadId);
  if (!lead) return;

  if ($("editLeadId")) $("editLeadId").value = lead.id;
  if ($("editLeadName")) $("editLeadName").value = lead.customer_name || "";
  if ($("editLeadPhone")) $("editLeadPhone").value = lead.mobile_number || "";
  if ($("editLeadEmail")) $("editLeadEmail").value = lead.email_address || "";
  if ($("editLeadAddress")) $("editLeadAddress").value = lead.customer_address || "";
  if ($("editLeadLoad")) $("editLeadLoad").value = lead.sanctioned_load !== null && lead.sanctioned_load !== undefined ? lead.sanctioned_load : "";
  if ($("editLeadUnits")) $("editLeadUnits").value = lead.monthly_units !== null && lead.monthly_units !== undefined ? lead.monthly_units : "";
  if ($("editLeadBill")) $("editLeadBill").value = lead.monthly_bill !== null && lead.monthly_bill !== undefined ? lead.monthly_bill : "";
  if ($("editLeadCapacity")) $("editLeadCapacity").value = lead.system_capacity_kw !== null && lead.system_capacity_kw !== undefined ? lead.system_capacity_kw : "";
  if ($("editLeadCost")) $("editLeadCost").value = lead.estimated_cost !== null && lead.estimated_cost !== undefined ? lead.estimated_cost : "";
  if ($("editLeadStatus")) $("editLeadStatus").value = lead.status || "lead";
  if ($("editLeadAssigned")) $("editLeadAssigned").value = lead.assigned_to || "indrajeet.date@cnergy.co.in";

  const banner = $("editLeadProposalBanner");
  const serialText = $("editLeadProposalSerialText");
  const openPropBtn = $("editLeadOpenProposalBtn");

  if (banner && serialText) {
    if (lead.proposal_serial_no) {
      banner.style.display = "flex";
      serialText.textContent = lead.proposal_serial_no;
      if (openPropBtn) {
        openPropBtn.onclick = () => {
          closeCrmEditLeadModal();
          openAndEditLeadProposal(lead.id);
        };
      }
    } else {
      banner.style.display = "none";
    }
  }

  const deleteLeadBtn = $("crmDeleteLeadFromEditModalBtn");
  if (deleteLeadBtn) {
    deleteLeadBtn.onclick = async () => {
      if (safeConfirm(`Permanently delete lead "${lead.customer_name}"?`)) {
        await deleteCrmLeadById(lead.id);
        closeCrmEditLeadModal();
        await renderCrmDashboard();
        showLoadToast(`Lead deleted.`);
      }
    };
  }

  if ($("crmEditLeadModal")) $("crmEditLeadModal").style.display = "flex";
}

function closeCrmEditLeadModal() {
  if ($("crmEditLeadModal")) $("crmEditLeadModal").style.display = "none";
}

async function submitCrmEditLead() {
  const leadId = $("editLeadId")?.value;
  if (!leadId) return;

  const leads = await fetchCrmLeads();
  const lead = leads.find(l => l.id === leadId);
  if (!lead) return;

  const name = $("editLeadName")?.value.trim();
  const phone = $("editLeadPhone")?.value.trim();
  const email = $("editLeadEmail")?.value.trim();
  const address = $("editLeadAddress")?.value.trim();
  const load = $("editLeadLoad")?.value ? parseFloat($("editLeadLoad").value) : null;
  const units = $("editLeadUnits")?.value ? parseFloat($("editLeadUnits").value) : null;
  const bill = $("editLeadBill")?.value ? parseFloat($("editLeadBill").value) : null;
  const capacity = $("editLeadCapacity")?.value ? parseFloat($("editLeadCapacity").value) : null;
  const cost = $("editLeadCost")?.value ? parseFloat($("editLeadCost").value) : null;
  const status = $("editLeadStatus")?.value || lead.status;
  const assignedTo = $("editLeadAssigned")?.value || lead.assigned_to;

  if (!name) {
    safeAlert("Customer Name is required.");
    return;
  }
  if (!phone) {
    safeAlert("Phone / Mobile Number is required.");
    return;
  }

  const assignedUser = CLONED_APP_USERS.find(u => u.username === assignedTo);
  const assignedName = assignedUser ? assignedUser.name : assignedTo;

  // Track status change note if modified
  let shouldArchiveFinished = false;
  if (status !== lead.status) {
    if (status === "finished") {
      const check = await verifyLeadReadyToFinish(lead);
      if (!check.ready) {
        safeAlert(
          "Cannot mark lead as Finished yet:\n\n• " + check.reasons.join("\n• ") +
          "\n\nPlease complete all payments and documents first."
        );
        return;
      }
      shouldArchiveFinished = true;
    }
    const meta = CRM_STATUS_MAP[status] || { label: status };
    const authorName = state.currentUser ? (state.currentUser.name || state.currentUser.username) : "Internal Agent";
    lead.notes = [
      {
        id: "note_" + Date.now(),
        text: `Status changed from ${lead.status} to ${meta.label}`,
        author: authorName,
        created_at: new Date().toISOString()
      },
      ...(lead.notes || [])
    ];
  }

  lead.customer_name = name;
  lead.mobile_number = phone;
  lead.email_address = email;
  lead.customer_address = address;
  lead.sanctioned_load = load;
  lead.monthly_units = units;
  lead.monthly_bill = bill;
  lead.system_capacity_kw = capacity;
  lead.estimated_cost = cost;
  if (status !== lead.status) {
    lead.status_locked = true;
  }
  lead.status = status;
  lead.assigned_to = assignedTo;
  lead.assigned_name = assignedName;
  lead.updated_at = new Date().toISOString();

  const saveEditRes = await saveCrmLeadLocallyAndRemote(lead);
  if (shouldArchiveFinished) {
    await archiveFinishedLeadDocsToGDrive(saveEditRes?.lead || lead);
  }

  // Sync basic data updates to attached saved proposal
  if (lead.proposal_serial_no) {
    syncCustomerDataToSavedProposals(lead.proposal_serial_no, lead);
  }

  closeCrmEditLeadModal();
  await renderCrmDashboard();
  showLoadToast(`Customer details for ${name} updated! ✅`);
}

// Expose internal mode and CRM methods to window early
window.openInternalDialog = openInternalDialog;
window.closeInternalDialog = closeInternalDialog;
window.unlockInternal = unlockInternal;
window.lockInternal = lockInternal;
window.openInternal = openInternal;
window.setCustomerMode = setCustomerMode;
window.logoutInternal = logoutInternal;
window.saveCustomerLocalEstimate = saveCustomerLocalEstimate;
window.loadCustomerLocalEstimate = loadCustomerLocalEstimate;
window.openCustomerSiteVisitModal = openCustomerSiteVisitModal;
window.closeCustomerSiteVisitModal = closeCustomerSiteVisitModal;
window.submitCustomerSiteVisitRequest = submitCustomerSiteVisitRequest;
window.renderCrmDashboard = renderCrmDashboard;
window.openCrmNotesModal = openCrmNotesModal;
window.closeCrmNotesModal = closeCrmNotesModal;
window.submitCrmNote = submitCrmNote;
window.openCrmNewLeadModal = openCrmNewLeadModal;
window.closeCrmNewLeadModal = closeCrmNewLeadModal;
window.submitCrmNewLead = submitCrmNewLead;
window.loadLeadIntoProposalMaker = loadLeadIntoProposalMaker;
window.handleCrmStatusChange = handleCrmStatusChange;
window.openAndEditLeadProposal = openAndEditLeadProposal;
window.deleteLeadProposal = deleteLeadProposal;
window.openCrmEditLeadModal = openCrmEditLeadModal;
window.closeCrmEditLeadModal = closeCrmEditLeadModal;
window.submitCrmEditLead = submitCrmEditLead;
window.syncSavedCustomersWithLeads = syncSavedCustomersWithLeads;
window.syncCustomerDataToSavedProposals = syncCustomerDataToSavedProposals;

function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll(".tab-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.tab === tab);
  });
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("hidden", panel.dataset.panel !== tab);
  });
}

function switchWorkspaceTab(tabId) {
  state.activeWorkspaceTab = tabId;
  const mainLayout = $("mainLayout");
  const isCrmOnly = tabId === "crm" && state.userMode !== "customer";
  if (mainLayout) {
    mainLayout.classList.toggle("crm-only-homescreen", isCrmOnly);
  }
  if (typeof document !== "undefined" && document.body) {
    document.body.classList.toggle("crm-homescreen-active", isCrmOnly);
  }
  const sidebarEl = $("sidebarPanel");
  if (sidebarEl) {
    sidebarEl.style.display = isCrmOnly ? "none" : "";
  }
  if (!isCrmOnly && tabId !== "crm") {
    state.proposalEssentialsUnlocked = true;
  }
  document.querySelectorAll(".workspace-tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabId);
  });
  document.querySelectorAll(".workspace-tab-pane").forEach((pane) => {
    const isActive = pane.dataset.pane === tabId;
    pane.classList.toggle("active", isActive);
    pane.style.display = isActive ? "block" : "none";
  });
  const wsHeader = document.querySelector(".workspace-header");
  if (wsHeader && typeof wsHeader.getBoundingClientRect === "function") {
    const rect = wsHeader.getBoundingClientRect();
    if (rect && rect.top < 55 && typeof wsHeader.scrollIntoView === "function") {
      wsHeader.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
  if (tabId === "building") {
    updateBuildingStudio();
  }
  if (tabId === "crm") {
    renderCrmDashboard();
  }
  if (tabId === "cad") {
    const cad = getActiveRooftopCAD();
    if (cad) {
      if (state.proposalMode === "multi_building" && state.buildingData) {
        if (typeof cad.assignPanelsToFlats === "function") {
          cad.assignPanelsToFlats(state.buildingData.flatLedger);
        }
      }
      setTimeout(() => {
        if (cad.isLocked) {
          if (typeof cad.render === "function") {
            cad.render();
          }
        } else {
          if (typeof cad.resizeCanvas === "function") {
            cad.resizeCanvas();
          } else if (typeof cad.autoFitRoof === "function") {
            cad.autoFitRoof();
          }
          if (typeof cad.render === "function") {
            cad.render();
          }
        }
      }, 50);
    }
  }
}

// ================= MULTI-CUSTOMER BUILDING STUDIO LOGIC =================
function updateBuildingStudio(options = {}) {
  if (isUpdatingBuildingStudio) return;
  isUpdatingBuildingStudio = true;
  try {
    const config = readConfig();
    const activeCat = normalizePanelCategory(state.selectedPanelCategory || $("selectedPanelCategory")?.value || "C");
    const leftPanelRate = $("panelRate") && $("panelRate").value !== ""
      ? Number($("panelRate").value)
      : getPanelTierRate(activeCat, true, config.pricing);
    const leftPanelWp = Number($("ratesPanelWp")?.value) || Number($("panelWp")?.value) || getPanelTierWp(activeCat, config.pricing, 550);
    const leftStructureType = $("structureType")?.value || "hotDip";
    const leftRoofArea = Number($("roofArea")?.value) || 2000;
    const leftLoanInterest = Number($("loanInterestRate")?.value) || 7.0;
    const leftLoanUpfront = Number($("loanDownPaymentPct")?.value) || 10;
    const leftIsSpecial = Boolean($("isSpecialCategoryState")?.checked);
    const leftPanelMake = $("panelMake")?.value || "Tier-1 Mono PERC DCR";
    const leftPanelType = $("panelType")?.value || "dcr";

    // Sync left-side inputs into building input fields unless user is actively editing that building input
    if ($("buildingPanelRateInput") && (options.forceSyncFromLeft || document.activeElement !== $("buildingPanelRateInput"))) {
      $("buildingPanelRateInput").value = leftPanelRate;
    }
    if ($("buildingPanelWpInput") && (options.forceSyncFromLeft || document.activeElement !== $("buildingPanelWpInput"))) {
      $("buildingPanelWpInput").value = leftPanelWp;
    }
    if ($("buildingStructureType") && (options.forceSyncFromLeft || document.activeElement !== $("buildingStructureType"))) {
      $("buildingStructureType").value = leftStructureType;
    }
    if ($("buildingRoofAreaInput") && (options.forceSyncFromLeft || document.activeElement !== $("buildingRoofAreaInput"))) {
      $("buildingRoofAreaInput").value = leftRoofArea;
    }
    if ($("buildingLoanRateInput") && (options.forceSyncFromLeft || document.activeElement !== $("buildingLoanRateInput"))) {
      $("buildingLoanRateInput").value = leftLoanInterest;
    }
    if ($("buildingLoanUpfrontInput") && (options.forceSyncFromLeft || document.activeElement !== $("buildingLoanUpfrontInput"))) {
      $("buildingLoanUpfrontInput").value = leftLoanUpfront;
    }
    if ($("buildingIsSpecialCategoryState") && (options.forceSyncFromLeft || document.activeElement !== $("buildingIsSpecialCategoryState"))) {
      $("buildingIsSpecialCategoryState").checked = leftIsSpecial;
    }
    if ($("buildingPanelMakeInput") && (options.forceSyncFromLeft || document.activeElement !== $("buildingPanelMakeInput"))) {
      $("buildingPanelMakeInput").value = leftPanelMake;
    }

  const buildingName = $("buildingNameInput")?.value || state.buildingConfig?.buildingName || "Shivaji Heights Co-op Housing Society";
  const buildingAddress = $("buildingAddressInput")?.value || state.buildingConfig?.buildingAddress || "Baner, Pune, Maharashtra - 411045";
  const roofAreaSqft = Number($("buildingRoofAreaInput")?.value) || leftRoofArea;
  const roofLength = Number($("cadRoofLength")?.value) || state.buildingConfig?.roofLength || 50;
  const roofBreadth = Number($("cadRoofBreadth")?.value) || state.buildingConfig?.roofBreadth || 40;
  const panelMake = $("buildingPanelMakeInput")?.value || leftPanelMake;
  const panelWp = Number($("buildingPanelWpInput")?.value) || leftPanelWp;
  const panelRate = Number($("buildingPanelRateInput")?.value) || leftPanelRate;
  const rawLoanRate = $("buildingLoanRateInput")?.value;
  const parsedLoanRate = (rawLoanRate !== undefined && rawLoanRate !== "") ? Number(rawLoanRate) : NaN;
  const loanInterestRate = Number.isFinite(parsedLoanRate)
    ? parsedLoanRate
    : leftLoanInterest;
  const rawLoanUpfront = $("buildingLoanUpfrontInput")?.value;
  const parsedLoanUpfront = (rawLoanUpfront !== undefined && rawLoanUpfront !== "") ? Number(rawLoanUpfront) : NaN;
  const loanDownPaymentPct = Number.isFinite(parsedLoanUpfront)
    ? parsedLoanUpfront
    : leftLoanUpfront;
  const structureType = $("buildingStructureType")?.value || leftStructureType;
  const isSpecialCategoryState = Boolean($("buildingIsSpecialCategoryState")?.checked || leftIsSpecial);

  state.buildingConfig = {
    ...(state.buildingConfig || {}),
    buildingName,
    buildingAddress,
    roofArea: roofAreaSqft,
    roofLength,
    roofBreadth,
    panelMake,
    panelType: leftPanelType,
    panelRate,
    selectedPanelCategory: normalizePanelCategory(state.selectedPanelCategory || $("selectedPanelCategory")?.value || "C"),
    panelWp,
    structureType,
    isSpecialCategoryState,
    loanRate: loanInterestRate,
    loanUpfront: loanDownPaymentPct,
  };

  const buildingResult = calculateBuildingLedger({
    buildingName,
    buildingAddress,
    roofAreaSqft,
    panelMake,
    panelType: leftPanelType,
    panelRate,
    selectedPanelCategory: normalizePanelCategory(state.selectedPanelCategory || $("selectedPanelCategory")?.value || "C"),
    panelWp,
    structureType,
    isSpecialCategoryState,
    loanInterestRate,
    loanDownPaymentPct,
    includeCabling: Boolean($("includeCabling")?.checked),
    acCableLengthM: Math.max(0, numberValue("acCableLength") || 0),
    dcCableLengthM: Math.max(0, numberValue("dcCableLength") || 0),
    flats: state.buildingFlats,
    config,
  });

  state.buildingData = buildingResult;

  // Auto-scale roof area input if needed to prevent accidental throttling of recommendations
  if (buildingResult.summary && buildingResult.summary.requiredRoofAreaSqft && buildingResult.summary.requiredRoofAreaSqft > roofAreaSqft) {
    const recommendedRoofArea = Math.ceil(buildingResult.summary.requiredRoofAreaSqft / 100) * 100;
    if ($("buildingRoofAreaInput")) $("buildingRoofAreaInput").value = recommendedRoofArea;
    state.buildingConfig.roofArea = recommendedRoofArea;
  }

  // Update KPI Ribbon
  const summary = buildingResult.summary;
  if ($("bldgKpiFlats")) $("bldgKpiFlats").textContent = `${summary.totalFlats} Flats`;
  if ($("bldgKpiUnits")) $("bldgKpiUnits").textContent = `${summary.totalMonthlyUnits.toLocaleString("en-IN")} kWh`;
  if ($("bldgKpiCapacity")) $("bldgKpiCapacity").textContent = `${summary.totalBuildingCapacityKw.toFixed(1)} kWp (${summary.totalBuildingPanels} Panels)`;
  if ($("bldgKpiCost")) $("bldgKpiCost").textContent = `₹${summary.totalBuildingGrossCost.toLocaleString("en-IN")}`;
  if ($("bldgKpiSubsidy")) $("bldgKpiSubsidy").textContent = `₹${summary.totalSubsidy.toLocaleString("en-IN")}`;
  if ($("bldgKpiNetCost")) $("bldgKpiNetCost").textContent = `₹${summary.totalNetCost.toLocaleString("en-IN")}`;
  if ($("bldgKpiSavings")) $("bldgKpiSavings").textContent = `₹${summary.totalAnnualSavings.toLocaleString("en-IN")} / yr`;
  if ($("bldgKpiPayback")) $("bldgKpiPayback").textContent = `${summary.buildingPaybackYears} yrs`;

  // Helper to update computed cells in-place while typing (preserves active focus & cursor)
  const updateBuildingRowInPlace = (tr, f) => {
    const panelsCell = tr.querySelector(".flat-cell-panels");
    if (panelsCell) panelsCell.textContent = String(f.panels);
    const kwpInput = tr.querySelector(".flat-kwp-override");
    if (kwpInput && document.activeElement !== kwpInput) {
      kwpInput.value = f.isKwOverridden ? f.kwpOverride : (f.allocatedKw || 0).toFixed(2);
    }
    if (kwpInput) {
      kwpInput.title = f.isKwOverridden
        ? `Manual override (Auto: ${(f.autoAllocatedKw || 0).toFixed(2)} kWp). Clear or click ↺ to reset.`
        : `Auto-sized (${(f.autoAllocatedKw || 0).toFixed(2)} kWp). Type to override.`;
      kwpInput.style.border = f.isKwOverridden ? "1.5px solid #0284c7" : "";
      kwpInput.style.background = f.isKwOverridden ? "#f0f9ff" : "";
      kwpInput.style.fontWeight = f.isKwOverridden ? "700" : "600";
      kwpInput.style.color = f.isKwOverridden ? "#0369a1" : "";
    }
    const resetKwpBtn = tr.querySelector(".btn-flat-reset-kwp");
    if (resetKwpBtn) resetKwpBtn.style.display = f.isKwOverridden ? "inline-block" : "none";

    const invSelect = tr.querySelector(".flat-inverter-override");
    if (invSelect) {
      const autoOpt = invSelect.querySelector('option[value="auto"]');
      if (autoOpt) autoOpt.textContent = `Auto (${f.autoInverterModel || f.inverterModel || "Auto"})`;
      if (document.activeElement !== invSelect) {
        invSelect.value = f.isInverterOverridden ? f.inverterOverride : "auto";
      }
      invSelect.style.border = f.isInverterOverridden ? "1.5px solid #0284c7" : "";
      invSelect.style.background = f.isInverterOverridden ? "#f0f9ff" : "";
      invSelect.style.fontWeight = f.isInverterOverridden ? "700" : "600";
      invSelect.style.color = f.isInverterOverridden ? "#0369a1" : "#0284c7";
      invSelect.title = f.isInverterOverridden
        ? `Manual override: ${f.inverterModel} (Auto: ${f.autoInverterModel || "—"})`
        : `Auto-selected: ${f.inverterModel}`;
    }

    const subCell = tr.querySelector(".flat-cell-subsidy");
    if (subCell) subCell.textContent = `₹${Number(f.subsidy || 0).toLocaleString("en-IN")}`;
    const grossCell = tr.querySelector(".flat-cell-gross");
    if (grossCell) grossCell.textContent = `₹${Number(f.grossCost || 0).toLocaleString("en-IN")}`;
    const netCell = tr.querySelector(".flat-cell-net");
    if (netCell) netCell.textContent = `₹${Number(f.netCost || 0).toLocaleString("en-IN")}`;
    const savCell = tr.querySelector(".flat-cell-savings");
    if (savCell) savCell.textContent = `₹${Number(f.monthlySavings || 0).toLocaleString("en-IN")}`;
    const pbCell = tr.querySelector(".flat-cell-payback");
    if (pbCell) pbCell.textContent = `${f.paybackYears} yrs`;
  };

  const activeInvTier = config?.pricing?.inverterPriceTier === "price2" ? "price2" : "price1";
  const buildFlatInverterOptionsHtml = (f) => {
    const autoLabel = escapeHtml(f.autoInverterModel || f.inverterModel || "Auto");
    const opts = [`<option value="auto" ${!f.isInverterOverridden ? "selected" : ""}>Auto (${autoLabel})</option>`];
    INVERTER_PRICE_CATALOG.forEach((inv) => {
      const val = inv.id || inv.label;
      const isSelected = f.isInverterOverridden && (f.inverterOverride === val || f.inverterOverride === inv.label);
      const priceVal = Number(inv[activeInvTier] || inv.price1 || 0).toLocaleString("en-IN");
      const phaseShort = inv.phase === "3-phase" ? "3-Ph" : "1-Ph";
      opts.push(`<option value="${escapeHtml(val)}" ${isSelected ? "selected" : ""}>${escapeHtml(inv.label)} (${phaseShort}, ₹${priceVal})</option>`);
    });
    return opts.join("");
  };

  // Render Table Rows (update in-place while actively editing a cell so realtime calcs never drop focus)
  const tbody = $("buildingFlatsTableBody");
  if (tbody && tbody.contains(document.activeElement) && tbody.querySelectorAll("tr").length === buildingResult.flatLedger.length) {
    buildingResult.flatLedger.forEach((f, i) => {
      const tr = tbody.querySelector(`tr[data-flat-idx="${i}"]`);
      if (tr) updateBuildingRowInPlace(tr, f);
    });
  } else if (tbody) {
    tbody.innerHTML = buildingResult.flatLedger.map((f, i) => `
      <tr data-flat-idx="${i}">
        <td style="text-align: center; vertical-align: middle;">
          <span class="flat-color-badge" style="background: ${f.color || '#2563eb'};"></span>
          <span>${i + 1}</span>
        </td>
        <td>
          <input type="text" class="flat-row-field" data-field="flatNo" data-idx="${i}" value="${escapeHtml(f.flatNo)}" style="width: 55px; font-weight: 700; text-align: center;">
        </td>
        <td>
          <input type="text" class="flat-row-field" data-field="customerName" data-idx="${i}" value="${escapeHtml(f.customerName)}" style="width: 120px;">
        </td>
        <td>
          <input type="number" step="0.5" min="0.5" class="flat-row-field" data-field="sanctionedLoad" data-idx="${i}" value="${f.sanctionedLoad}" style="width: 55px; text-align: right;">
        </td>
        <td>
          <select class="flat-row-field" data-field="category" data-idx="${i}" style="font-size: 10.5px;">
            <option value="LT-I" ${f.category === "LT-I" ? "selected" : ""}>LT-I Res</option>
            <option value="LT-I-GHS" ${f.category === "LT-I-GHS" ? "selected" : ""}>LT-I GHS</option>
            <option value="LT-II" ${f.category === "LT-II" ? "selected" : ""}>LT-II Com</option>
            <option value="LT-III" ${f.category === "LT-III" ? "selected" : ""}>LT-III Ind</option>
          </select>
        </td>
        <td>
          <select class="flat-row-field" data-field="phase" data-idx="${i}" style="font-size: 10.5px;">
            <option value="1-phase" ${f.phase === "1-phase" ? "selected" : ""}>1-Phase</option>
            <option value="3-phase" ${f.phase === "3-phase" ? "selected" : ""}>3-Phase</option>
          </select>
        </td>
        <td>
          <input type="number" step="10" min="0" class="flat-row-field" data-field="monthlyUnits" data-idx="${i}" value="${f.monthlyUnits}" style="width: 60px; text-align: right;">
        </td>
        <td>
          <input type="number" step="50" min="0" class="flat-row-field" data-field="monthlyBill" data-idx="${i}" value="${f.monthlyBill}" style="width: 65px; text-align: right;">
        </td>
        <td class="flat-cell-panels" style="text-align: center; font-weight: 700; color: #0f172a;">${f.panels}</td>
        <td style="text-align: right; white-space: nowrap;">
          <div style="display: inline-flex; align-items: center; gap: 2px; justify-content: flex-end;">
            <input type="number" step="0.05" min="0" class="flat-row-field flat-kwp-override" data-field="kwpOverride" data-idx="${i}" value="${f.isKwOverridden ? f.kwpOverride : (f.allocatedKw || 0).toFixed(2)}" placeholder="${(f.autoAllocatedKw || 0).toFixed(2)}" title="${f.isKwOverridden ? `Manual override (Auto: ${(f.autoAllocatedKw || 0).toFixed(2)} kWp). Clear or click ↺ to reset.` : `Auto-sized (${(f.autoAllocatedKw || 0).toFixed(2)} kWp). Type to override.`}" style="width: 58px; text-align: right; font-weight: ${f.isKwOverridden ? "700" : "600"}; ${f.isKwOverridden ? "border: 1.5px solid #0284c7; background: #f0f9ff; color: #0369a1;" : ""}">
            <button type="button" class="btn-flat-reset-kwp" data-idx="${i}" title="Reset kWp to Auto" style="display: ${f.isKwOverridden ? "inline-block" : "none"}; background: none; border: none; cursor: pointer; color: #0284c7; font-size: 11px; padding: 0 2px; font-weight: 700;">↺</button>
          </div>
        </td>
        <td style="text-align: left;">
          <select class="flat-row-field flat-inverter-override" data-field="inverterOverride" data-idx="${i}" title="${f.isInverterOverridden ? `Manual override: ${escapeHtml(f.inverterModel)} (Auto: ${escapeHtml(f.autoInverterModel || "—")})` : `Auto-selected: ${escapeHtml(f.inverterModel)}`}" style="font-size: 10px; max-width: 185px; width: 100%; color: ${f.isInverterOverridden ? "#0369a1" : "#0284c7"}; font-weight: ${f.isInverterOverridden ? "700" : "600"}; ${f.isInverterOverridden ? "border: 1.5px solid #0284c7; background: #f0f9ff;" : ""}">
            ${buildFlatInverterOptionsHtml(f)}
          </select>
        </td>
        <td class="flat-cell-subsidy" style="text-align: right; font-weight: 700; color: #15803d; background: #f0fdf4;">₹${Number(f.subsidy || 0).toLocaleString("en-IN")}</td>
        <td class="flat-cell-gross" style="text-align: right;">₹${Number(f.grossCost || 0).toLocaleString("en-IN")}</td>
        <td class="flat-cell-net" style="text-align: right; font-weight: 700; color: #0284c7; background: #f0f9ff;">₹${Number(f.netCost || 0).toLocaleString("en-IN")}</td>
        <td class="flat-cell-savings" style="text-align: right; color: #15803d; font-weight: 600;">₹${Number(f.monthlySavings || 0).toLocaleString("en-IN")}</td>
        <td class="flat-cell-payback" style="text-align: center;">${f.paybackYears} yrs</td>
        <td>
          <select class="flat-row-field" data-field="loanMode" data-idx="${i}" style="font-size: 10.5px;">
            <option value="yes" ${f.loanMode ? "selected" : ""}>Yes</option>
            <option value="no" ${!f.loanMode ? "selected" : ""}>No</option>
          </select>
        </td>
        <td style="text-align: center;">
          <div style="display: flex; gap: 2px; justify-content: center;">
            <button type="button" class="btn-flat-clone" data-idx="${i}" title="Copy parameters down (Same as above)" style="background: none; border: none; cursor: pointer; font-size: 12px; padding: 1px 3px;">⬇️</button>
            <button type="button" class="btn-flat-del" data-idx="${i}" title="Remove flat" style="background: none; border: none; cursor: pointer; color: #ef4444; font-size: 12px; padding: 1px 3px;">🗑️</button>
          </div>
        </td>
      </tr>
    `).join("");

    // Wire realtime input & change handlers in table
    const handleFlatRowFieldEvent = (e) => {
      const idx = parseInt(e.target.dataset.idx, 10);
      const field = e.target.dataset.field;
      let val = e.target.value;
      if (field === "sanctionedLoad" || field === "monthlyUnits" || field === "monthlyBill") {
        val = Number(val) || 0;
      } else if (field === "kwpOverride") {
        const trimmed = String(val).trim();
        const num = Number(trimmed);
        val = (trimmed === "" || !Number.isFinite(num) || num <= 0) ? null : Math.round(num * 100) / 100;
      } else if (field === "inverterOverride") {
        val = (!val || String(val).toLowerCase() === "auto") ? "auto" : String(val);
      } else if (field === "loanMode") {
        val = val === "yes";
      }
      if (state.buildingFlats[idx]) {
        state.buildingFlats[idx][field] = val;
        updateBuildingStudio();
      }
    };

    tbody.querySelectorAll(".flat-row-field").forEach((el) => {
      if (el.tagName === "INPUT") {
        el.addEventListener("input", handleFlatRowFieldEvent);
        if (el.dataset.field === "kwpOverride") {
          el.addEventListener("blur", (e) => {
            const idx = parseInt(e.target.dataset.idx, 10);
            const fl = state.buildingData?.flatLedger?.[idx];
            if (fl) {
              e.target.value = fl.isKwOverridden ? fl.kwpOverride : (fl.allocatedKw || 0).toFixed(2);
            }
          });
        }
      }
      el.addEventListener("change", handleFlatRowFieldEvent);
    });

    // Wire reset-kWp-to-auto buttons
    tbody.querySelectorAll(".btn-flat-reset-kwp").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.dataset.idx, 10);
        if (state.buildingFlats[idx]) {
          state.buildingFlats[idx].kwpOverride = null;
          updateBuildingStudio();
        }
      });
    });

    // Wire clone buttons (Same as above)
    tbody.querySelectorAll(".btn-flat-clone").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.dataset.idx, 10);
        const source = state.buildingFlats[idx];
        if (!source) return;
        let nextNo = `${source.flatNo}-copy`;
        const numMatch = String(source.flatNo).match(/\d+/);
        if (numMatch) {
          const nextInt = parseInt(numMatch[0], 10) + 1;
          nextNo = String(source.flatNo).replace(numMatch[0], String(nextInt));
        }
        const cloned = {
          ...source,
          id: `flat-${Date.now()}-${state.buildingFlats.length + 1}`,
          flatNo: nextNo,
          customerName: `Resident ${nextNo}`,
        };
        state.buildingFlats.splice(idx + 1, 0, cloned);
        updateBuildingStudio();
      });
    });

    // Wire delete buttons
    tbody.querySelectorAll(".btn-flat-del").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.dataset.idx, 10);
        if (state.buildingFlats.length <= 1) {
          alert("At least one flat is required for the building proposal.");
          return;
        }
        state.buildingFlats.splice(idx, 1);
        updateBuildingStudio();
      });
    });
  }

  // Update Footer Totals
  if ($("footFlatsCount")) $("footFlatsCount").textContent = String(summary.totalFlats);
  if ($("footSanctionLoad")) $("footSanctionLoad").textContent = `${summary.totalSanctionedLoad} kW`;
  if ($("footUnits")) $("footUnits").textContent = `${summary.totalMonthlyUnits.toLocaleString("en-IN")} kWh`;
  if ($("footBills")) $("footBills").textContent = `₹${summary.totalCurrentBill.toLocaleString("en-IN")}`;
  if ($("footPanels")) $("footPanels").textContent = String(summary.totalBuildingPanels);
  if ($("footKw")) $("footKw").textContent = `${summary.totalBuildingCapacityKw.toFixed(2)} kWp`;
  if ($("footInverters")) {
    $("footInverters").textContent = `${summary.totalInverters || summary.totalFlats} Inverters`;
    $("footInverters").title = summary.inverterModelSummary || "";
  }
  if ($("footSubsidy")) $("footSubsidy").textContent = `₹${summary.totalSubsidy.toLocaleString("en-IN")}`;
  if ($("footGross")) $("footGross").textContent = `₹${summary.totalBuildingGrossCost.toLocaleString("en-IN")}`;
  if ($("footNet")) $("footNet").textContent = `₹${summary.totalNetCost.toLocaleString("en-IN")}`;
  if ($("footSavings")) $("footSavings").textContent = `₹${summary.totalMonthlySavings.toLocaleString("en-IN")}`;
  if ($("footPayback")) $("footPayback").textContent = `${summary.buildingPaybackYears} yrs`;

  // Synchronize building data across all other workspace tabs
    syncBuildingDataToWorkspace(buildingResult, options);
    try { updateRequiredFieldsHighlights(); } catch (_) {}
  } finally {
    isUpdatingBuildingStudio = false;
  }
}

function syncBuildingDataToWorkspace(buildingResult, options = {}) {
  if (!buildingResult || !buildingResult.summary) return;
  if (state.proposalMode !== "multi_building") return;
  const summary = buildingResult.summary;
  const cfg = state.buildingConfig || {};

  // 1. Sidebar Project Details & Inputs
  const activeEl = typeof document !== "undefined" ? document.activeElement : null;
  if ($("customerName") && activeEl !== $("customerName")) $("customerName").value = cfg.buildingName || "Shivaji Heights Co-op Housing Society";
  if ($("internalCustomerName") && activeEl !== $("internalCustomerName")) $("internalCustomerName").value = cfg.buildingName || "Shivaji Heights Co-op Housing Society";
  if ($("customerAddress") && activeEl !== $("customerAddress")) $("customerAddress").value = cfg.buildingAddress || "Baner, Pune, Maharashtra - 411045";
  if ($("monthlyUnits") && activeEl !== $("monthlyUnits")) $("monthlyUnits").value = summary.totalMonthlyUnits;
  if ($("monthlyBill") && activeEl !== $("monthlyBill")) $("monthlyBill").value = summary.totalCurrentBill;
  if ($("sanctionedLoad") && activeEl !== $("sanctionedLoad")) $("sanctionedLoad").value = summary.totalSanctionedLoad;
  
  if ($("roofArea") && activeEl !== $("roofArea")) {
    const roofArea = Math.max(Number($("roofArea")?.value) || 0, summary.requiredRoofAreaSqft || cfg.roofArea || 2000);
    $("roofArea").value = roofArea;
  }
  if ($("panelWp") && activeEl !== $("panelWp")) $("panelWp").value = cfg.panelWp || 550;
  if ($("ratesPanelWp") && activeEl !== $("ratesPanelWp")) $("ratesPanelWp").value = cfg.panelWp || 550;
  if ($("panelRate") && activeEl !== $("panelRate") && cfg.panelRate) $("panelRate").value = cfg.panelRate;
  if ($("selectedPanelCategory") && activeEl !== $("selectedPanelCategory")) {
    $("selectedPanelCategory").value = normalizePanelCategory(cfg.selectedPanelCategory || state.selectedPanelCategory || "C");
  }
  if ($("structureType") && activeEl !== $("structureType")) $("structureType").value = cfg.structureType || "hotDip";
  if ($("panelType") && activeEl !== $("panelType")) $("panelType").value = "dcr";
  if ($("isSpecialCategoryState") && activeEl !== $("isSpecialCategoryState")) $("isSpecialCategoryState").checked = Boolean(cfg.isSpecialCategoryState);
  if ($("loanInterestRate") && activeEl !== $("loanInterestRate")) $("loanInterestRate").value = Number.isFinite(Number(cfg.loanRate)) ? cfg.loanRate : 7.0;
  if ($("loanDownPaymentPct") && activeEl !== $("loanDownPaymentPct")) $("loanDownPaymentPct").value = Number.isFinite(Number(cfg.loanUpfront)) ? cfg.loanUpfront : 10;
  if ($("consumerCategory") && activeEl !== $("consumerCategory")) $("consumerCategory").value = "LT-I";

  // 2. Sync state.meters and meteringMode
  state.meteringMode = "multi";
  state.meters = (buildingResult.flatLedger || []).map((f, i) => ({
    id: f.id || `meter_${i + 1}`,
    label: `${f.flatNo} (${f.customerName || 'Resident'})`,
    flatNo: f.flatNo,
    consumerNumber: f.consumerNumber || `FLAT-${f.flatNo}`,
    consumerName: f.customerName || `Resident ${f.flatNo}`,
    sanctionedLoad: Number(f.sanctionedLoad) || 3,
    consumerCategory: f.category || "LT-I",
    phase: f.phase || "1-phase",
    monthlyUnits: Number(f.monthlyUnits) || 0,
    monthlyBill: Number(f.monthlyBill) || 0,
    allocatedKw: Number(f.allocatedKw) || 0,
    kwpOverride: f.isKwOverridden ? Number(f.kwpOverride) : null,
    inverterOverride: f.isInverterOverridden ? f.inverterOverride : "auto",
    inverterModel: f.inverterModel || "",
    inverterRatingKw: Number(f.inverterRatingKw) || 0,
    inverterPhase: f.inverterPhase || f.phase || "1-phase",
    inverterCost: Number(f.inverterCost) || 0,
    panels: Number(f.panels) || 0,
    subsidy: Number(f.subsidy) || 0,
    grossCost: Number(f.grossCost) || 0,
    netCost: Number(f.netCost) || 0,
    monthlySavings: Number(f.monthlySavings) || 0,
    paybackYears: Number(f.paybackYears) || 0,
    color: f.color,
  }));

  // 3. Sync Rooftop CAD (#paneCad)
  const cad = getActiveRooftopCAD();
  if (cad) {
    if (cad.isLocked) {
      if (typeof cad.assignPanelsToFlats === "function") {
        cad.assignPanelsToFlats(buildingResult.flatLedger);
      }
      if (typeof cad.render === "function") {
        cad.render();
      }
    } else {
      const minNeededArea = summary.requiredRoofAreaSqft || Math.ceil((summary.totalBuildingPanels * 27.5) / 0.70);
      const chosenArea = Math.max(Number(cfg.roofArea) || 0, Number($("buildingRoofAreaInput")?.value) || 0, minNeededArea);
      const curStats = typeof cad.getAreaStats === "function" ? cad.getAreaStats() : { netUsableSqft: 0 };
      if (curStats.netUsableSqft < chosenArea || cad.roofW <= 0) {
        const { l, b } = solveRoofDimensions(chosenArea, 1.35);
        if (typeof cad.setRoofDimensions === "function") cad.setRoofDimensions(l, b);
        if ($("cadRoofLength")) $("cadRoofLength").value = l;
        if ($("cadRoofBreadth")) $("cadRoofBreadth").value = b;
      }
      if (typeof cad.setRequiredPanels === "function") {
        cad.setRequiredPanels(summary.totalBuildingPanels, 1123, 2279);
      }
      // Clear old single-customer or mismatched panels so building panels are placed fresh and uniformly
      if (cad.panels && cad.panels.length !== summary.totalBuildingPanels) {
        cad.panels = [];
      }
      if (cad.panels && cad.panels.length < summary.totalBuildingPanels) {
        if (typeof cad.autoPlaceRemainingPanels === "function") {
          cad.autoPlaceRemainingPanels("portrait");
        }
      }
      if (typeof cad.updateAllPanelDimensions === "function") {
        cad.updateAllPanelDimensions();
      }
      if (typeof cad.assignPanelsToFlats === "function") {
        cad.assignPanelsToFlats(buildingResult.flatLedger);
      }
      if (typeof cad.render === "function") {
        cad.render();
      }
    }
  }

  // 4. Trigger global render() to update Sizing, Financials, Loan, Proposal & Export, and Guide
  if (!options.skipRender) {
    render();
  }

  const redoBtn = $("cadRedoDemarcationBtn");
  if (redoBtn) redoBtn.style.display = "inline-flex";
  const imgRedoBtn = $("cadImageRedoDemarcationBtn");
  if (imgRedoBtn) imgRedoBtn.style.display = "inline-flex";
}

function resetAndRedoDemarcation(notifyUser = true) {
  const cad = getActiveRooftopCAD();
  if (!cad) return;

  if (cad.isLocked) {
    if (notifyUser) {
      showLoadToast("🔒 CAD Drawing is locked. Unlock CAD to re-demarcate.");
    }
    return;
  }

  const isBuilding = state.proposalMode === "multi_building" || state.meteringMode === "multi";
  if (!isBuilding) {
    cad.clearAllPanels();
    if (typeof cad.autoPlaceRemainingPanels === "function") {
      cad.autoPlaceRemainingPanels("portrait");
    }
    if (typeof cad.updateAllPanelDimensions === "function") {
      cad.updateAllPanelDimensions();
    }
    if (typeof cad.render === "function") cad.render();
    if (notifyUser) {
      showLoadToast("Rooftop panel array reset and auto-filled!");
    }
    return;
  }

  // Ensure building data is calculated and current
  if (!state.buildingData || !state.buildingData.flatLedger) {
    updateBuildingStudio();
  }

  const buildingResult = state.buildingData;
  const ledger = buildingResult?.flatLedger || [];
  const totalPanels = buildingResult?.summary?.totalBuildingPanels || (state.buildingFlats ? state.buildingFlats.reduce((sum, f) => sum + (Number(f.panels) || 0), 0) : 0);

  // 1. Clear existing placed panels & selections
  cad.panels = [];
  if (Array.isArray(cad.selectedPanels)) cad.selectedPanels = [];

  // 2. Set required panels so inventory and autoPlace know target count
  if (typeof cad.setRequiredPanels === "function") {
    cad.setRequiredPanels(totalPanels, 1123, 2279);
  }

  // 3. Auto-place panels collision-free onto current roof, respecting cutouts, walkways and aerial image
  if (typeof cad.autoPlaceRemainingPanels === "function") {
    cad.autoPlaceRemainingPanels("portrait");
  }

  // 4. Enforce uniform panel dimensions
  if (typeof cad.updateAllPanelDimensions === "function") {
    cad.updateAllPanelDimensions();
  }

  // 5. Re-run spatial demarcation assigning contiguous panel blocks to flats
  if (typeof cad.assignPanelsToFlats === "function" && ledger.length > 0) {
    cad.assignPanelsToFlats(ledger);
  }

  // 6. Update inventory pill
  if ($("cadInventoryCount")) {
    const remaining = Math.max(0, totalPanels - (cad.panels ? cad.panels.length : 0));
    $("cadInventoryCount").textContent = `${cad.panels ? cad.panels.length : 0} / ${totalPanels} Placed (${remaining} Remaining)`;
  }

  // 7. Render CAD canvas
  if (typeof cad.render === "function") {
    cad.render();
  }

  // 8. User feedback toast
  if (notifyUser) {
    const placed = cad.panels ? cad.panels.length : 0;
    if (placed >= totalPanels) {
      showLoadToast(`Demarcation reset and redone: ${placed} panels allocated across ${ledger.length} flats!`);
    } else {
      showLoadToast(`Demarcation redone: ${placed} of ${totalPanels} panels placed on available rooftop area.`);
    }
  }
}

function setProposalMode(mode) {
  state.proposalMode = mode;
  const isBuilding = mode === "multi_building";

  const singleBtn = $("modeSingleBtn");
  const multiBtn = $("modeMultiBuildingBtn");
  const buildingTabBtn = $("workspaceTabBuildingBtn");
  const includeIndivLabel = $("includeIndividualSheetsLabel");
  const sepIndivBtn = $("downloadSeparateProposalsBtn");

  if (singleBtn) singleBtn.classList.toggle("active", !isBuilding);
  if (multiBtn) multiBtn.classList.toggle("active", isBuilding);
  if (buildingTabBtn) buildingTabBtn.style.display = (isBuilding && state.userMode !== "customer") ? "inline-flex" : "none";
  if (includeIndivLabel) includeIndivLabel.style.display = isBuilding ? "inline-flex" : "none";
  if (sepIndivBtn) sepIndivBtn.style.display = isBuilding ? "inline-flex" : "none";

  const redoDemarcationBtn = $("cadRedoDemarcationBtn");
  if (redoDemarcationBtn) redoDemarcationBtn.style.display = isBuilding ? "inline-flex" : "none";
  const imgRedoDemarcationBtn = $("cadImageRedoDemarcationBtn");
  if (imgRedoDemarcationBtn) imgRedoDemarcationBtn.style.display = isBuilding ? "inline-flex" : "none";

  const cad = getActiveRooftopCAD();
  if (isBuilding) {
    if (!state.singleCustomerBackup) {
      state.singleCustomerBackup = {
        customerName: $("customerName")?.value || "",
        customerAddress: $("customerAddress")?.value || "",
        monthlyUnits: $("monthlyUnits")?.value || "450",
        monthlyBill: $("monthlyBill")?.value || "5200",
        sanctionedLoad: $("sanctionedLoad")?.value || "5",
        roofArea: $("roofArea")?.value || "650",
        panelType: $("panelType")?.value || "dcr",
        panelWp: $("panelWp")?.value || "550",
        panelRate: $("panelRate")?.value || "25",
        structureType: $("structureType")?.value || "hotDip",
        paymentMode: $("paymentMode")?.value || "upfront",
        loanInterestRate: $("loanInterestRate")?.value || "7",
        loanDownPaymentPct: $("loanDownPaymentPct")?.value || "10",
      };
    }
    const activeTierForBldg = normalizePanelCategory(state.selectedPanelCategory || $("selectedPanelCategory")?.value || "C");
    const cfgForBldg = readConfig();
    const bldgTierRate = getPanelTierRate(activeTierForBldg, true, cfgForBldg.pricing);
    const bldgTierWp = getPanelTierWp(activeTierForBldg, cfgForBldg.pricing, Number($("ratesPanelWp")?.value) || Number($("panelWp")?.value) || 550);
    if ($("panelRate")) $("panelRate").value = bldgTierRate;
    if ($("buildingPanelRateInput")) $("buildingPanelRateInput").value = bldgTierRate;
    if ($("panelWp")) $("panelWp").value = bldgTierWp;
    if ($("ratesPanelWp")) $("ratesPanelWp").value = bldgTierWp;
    if ($("buildingPanelWpInput")) $("buildingPanelWpInput").value = bldgTierWp;
    updateBuildingStudio({ forceSyncFromLeft: true });
    switchWorkspaceTab("building");
  } else {
    if (cad && typeof cad.clearMultiCustomerDemarcation === "function") {
      cad.clearMultiCustomerDemarcation();
    }
    state.meteringMode = "single";
    if (state.singleCustomerBackup) {
      const b = state.singleCustomerBackup;
      if ($("customerName")) $("customerName").value = b.customerName;
      if ($("customerAddress")) $("customerAddress").value = b.customerAddress;
      if ($("monthlyUnits")) $("monthlyUnits").value = b.monthlyUnits;
      if ($("monthlyBill")) $("monthlyBill").value = b.monthlyBill;
      if ($("sanctionedLoad")) $("sanctionedLoad").value = b.sanctionedLoad;
      if ($("roofArea")) $("roofArea").value = b.roofArea;
      if ($("panelType")) $("panelType").value = b.panelType;
      if ($("panelWp")) $("panelWp").value = b.panelWp;
      if ($("panelRate")) $("panelRate").value = b.panelRate;
      if ($("structureType")) $("structureType").value = b.structureType;
      if ($("paymentMode")) $("paymentMode").value = b.paymentMode;
      if ($("loanInterestRate")) $("loanInterestRate").value = b.loanInterestRate;
      if ($("loanDownPaymentPct")) $("loanDownPaymentPct").value = b.loanDownPaymentPct;
      state.singleCustomerBackup = null;
    }
    render();
    if (state.activeWorkspaceTab === "building") {
      switchWorkspaceTab("cad");
    }
  }
}

if (typeof window !== "undefined") {
  window.setProposalMode = setProposalMode;
  window.updateBuildingStudio = updateBuildingStudio;
  window.resetAndRedoDemarcation = resetAndRedoDemarcation;
}


function switchSidebarCategory(catId) {
  // Support aliases: 'project' and 'inputs' map to primary Project Inputs category ('contact')
  const targetCat = (!catId || catId === "project" || catId === "inputs" || catId === "contact") ? "contact" : catId;

  if (targetCat === "rates" && !state.internalUnlocked) {
    openInternalDialog();
    return;
  }
  state.activeSidebarCategory = targetCat;

  // Toggle main sidebar segmented buttons
  const inputsBtn = $("sidebarTabInputsBtn");
  const ratesBtn = $("sidebarTabRatesBtn");
  const subFilterRow = $("sidebarSubFilterRow");

  if (targetCat === "contact") {
    inputsBtn?.classList.add("active");
    ratesBtn?.classList.remove("active");
    if (subFilterRow) subFilterRow.style.display = "flex";
  } else if (targetCat === "rates") {
    inputsBtn?.classList.remove("active");
    ratesBtn?.classList.add("active");
    if (subFilterRow) subFilterRow.style.display = "none";
  }

  document.querySelectorAll(".sidebar-pill-btn").forEach((btn) => {
    const isMatch = btn.dataset.cat === targetCat || (targetCat === "contact" && (btn.dataset.cat === "project" || btn.dataset.cat === "contact"));
    btn.classList.toggle("active", isMatch);
  });
  document.querySelectorAll(".rail-icon-btn").forEach((btn) => {
    if (btn.id !== "expandSidebarBtn") {
      const isMatch = btn.dataset.cat === targetCat || (targetCat === "contact" && (btn.dataset.cat === "project" || btn.dataset.cat === "contact"));
      btn.classList.toggle("active", isMatch);
    }
  });
  document.querySelectorAll(".cat-section").forEach((sec) => {
    const isContactMatch = targetCat === "contact" && (sec.dataset.cat === "contact" || sec.id === "catSectionContact");
    const isActive = isContactMatch || sec.dataset.cat === targetCat;
    sec.classList.toggle("active", isActive);
    sec.style.display = isActive ? "block" : "none";
  });
  const layout = $("mainLayout");
  if (layout?.classList.contains("sidebar-collapsed")) {
    toggleSidebar(false);
  } else {
    const body = $("sidebarBody");
    if (body) body.style.display = "block";
    const rail = $("sidebarRail");
    if (rail) rail.style.display = "none";
  }
}

function applySidebarSubFilter(subFilter = "all") {
  state.activeSidebarSubFilter = subFilter;

  const allBtn = $("subFilterAllBtn");
  const reqBtn = $("subFilterReqBtn");
  const notReqBtn = $("subFilterNotReqBtn");
  const moreBtn = $("subFilterMoreBtn");

  const reqGroup = $("requiredFieldsGroup");
  const notReqGroup = $("notRequiredFieldsGroup");
  const advDrawer = $("advancedOptionsDrawer");

  const pills = [
    { name: "all", el: allBtn },
    { name: "required", el: reqBtn },
    { name: "not_required", el: notReqBtn },
    { name: "more", el: moreBtn }
  ];

  pills.forEach(({ name, el }) => {
    if (el) {
      if (name === subFilter) {
        el.classList.add("active");
        el.style.background = "#0284c7";
        el.style.color = "#ffffff";
        el.style.borderColor = "#0284c7";
      } else {
        el.classList.remove("active");
        el.style.background = "#ffffff";
        el.style.borderColor = "#cbd5e1";
        if (name === "required") el.style.color = "#166534";
        else if (name === "not_required") el.style.color = "#475569";
        else if (name === "more") el.style.color = "#0284c7";
        else el.style.color = "#64748b";
      }
    }
  });

  if (subFilter === "required") {
    if (reqGroup) reqGroup.style.display = "block";
    if (notReqGroup) notReqGroup.style.display = "none";
    if (advDrawer) advDrawer.style.display = "none";
    if (reqGroup && typeof reqGroup.scrollIntoView === "function") {
      reqGroup.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  } else if (subFilter === "not_required") {
    if (reqGroup) reqGroup.style.display = "none";
    if (notReqGroup) notReqGroup.style.display = "block";
    if (advDrawer) advDrawer.style.display = "none";
    if (notReqGroup && typeof notReqGroup.scrollIntoView === "function") {
      notReqGroup.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  } else if (subFilter === "more") {
    if (reqGroup) reqGroup.style.display = "none";
    if (notReqGroup) notReqGroup.style.display = "none";
    if (advDrawer) {
      advDrawer.style.display = "block";
      advDrawer.open = true;
      if (typeof advDrawer.scrollIntoView === "function") {
        advDrawer.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  } else {
    // "all"
    if (reqGroup) reqGroup.style.display = "block";
    if (notReqGroup) notReqGroup.style.display = "block";
    if (advDrawer) advDrawer.style.display = "block";
  }
}

function toggleSidebar(collapsed) {
  const layout = $("mainLayout");
  const sidebar = $("sidebarPanel");
  const rail = $("sidebarRail");
  const body = $("sidebarBody");
  const headerPills = $("sidebarNavPills");
  
  const isCurrentlyCollapsed = layout?.classList.contains("sidebar-collapsed");
  const shouldCollapse = collapsed !== undefined ? collapsed : !isCurrentlyCollapsed;
  
  if (layout) layout.classList.toggle("sidebar-collapsed", shouldCollapse);
  if (sidebar) sidebar.classList.toggle("collapsed", shouldCollapse);
  if (rail) rail.style.display = shouldCollapse ? "flex" : "none";
  if (body) body.style.display = shouldCollapse ? "none" : "block";
  if (headerPills) headerPills.style.display = "none";
  
  const cad = getActiveRooftopCAD();
  if (cad) {
    setTimeout(() => {
      cad.resizeCanvas();
      cad.render();
    }, 250);
  }
}

function resetForm() {
  if (typeof window !== "undefined" && window.location && typeof window.location.reload === "function") {
    try {
      window.location.reload();
      return;
    } catch (_) {}
  }
  initProposalSerialNo();
  render();
}

function updateProposalStatusBadge(status, serial) {
  const badge = $("proposalStatusBadge");
  const delBtn = $("deleteCurrentProposalBtn");
  const isEditing = !!(state.currentProposalId || state.currentServerId);
  if (delBtn) delBtn.style.display = isEditing ? "inline-block" : "none";

  if (!badge) return;
  const numText = serial ? serial.replace(/^DC\/\d{4}-\d{2}\/PROP-/, "PROP-") : "";
  if (status === "saved") {
    badge.textContent = `✓ Saved ${numText ? "(" + numText + ")" : ""}`;
    badge.style.background = "#dcfce7";
    badge.style.color = "#166534";
  } else if (status === "editing" || status === "loaded") {
    badge.textContent = `✏️ Editing ${numText ? "(" + numText + ")" : ""}`;
    badge.style.background = "#e0e7ff";
    badge.style.color = "#3730a3";
  } else if (status === "modified") {
    badge.textContent = `${isEditing ? "✏️ Modified" : "● Unsaved"} ${numText ? "(" + numText + ")" : ""}`;
    badge.style.background = "#fef3c7";
    badge.style.color = "#92400e";
  } else {
    badge.textContent = `New Proposal ${numText ? "(" + numText + ")" : ""}`;
    badge.style.background = "#e0f2fe";
    badge.style.color = "#0284c7";
  }
}

/**
 * Auto-recognises the latest proposal serial saved on the server database
 * and ensures the next available sequential number is loaded on the app.
 */
async function autoSyncLatestProposalSerial() {
  if (typeof fetch === "undefined") return null;
  try {
    const res = await fetch("/api/load-proposals?latest=true");
    if (!res.ok) return null;
    const json = await res.json();
    if (json && json.success) {
      if (Array.isArray(json.data) && typeof window !== "undefined") {
        window._currentServerProposals = json.data;
      }
      // If the app is currently on a "New Proposal" (not viewing an existing saved proposal)
      if (!state.currentProposalId && !state.currentServerId) {
        const nextSerial = json.nextProposalSerialNo || getNextProposalSerialNo(json.data);
        if (nextSerial) {
          state.currentProposalSerialNo = nextSerial;
          if ($("proposalSerialNo")) $("proposalSerialNo").value = nextSerial;
          if ($("sidebarProposalSerialNo")) $("sidebarProposalSerialNo").value = nextSerial;
          updateProposalStatusBadge("new", nextSerial);
          render();
          return nextSerial;
        }
      }
    }
  } catch (err) {
    console.debug("Could not auto-sync latest proposal serial from server:", err);
  }
  return null;
}

export function initProposalSerialNo() {
  const el = $("proposalSerialNo");
  const sidebarEl = $("sidebarProposalSerialNo");
  let serial = el?.value || sidebarEl?.value;
  if (!serial || serial === "DC/2026-27/PROP-1001" || serial === "DC/2026-27/PROP-101" || serial === "DC/2026-27/PROP-1140") {
    serial = getNextProposalSerialNo();
  }
  if (el) el.value = serial;
  if (sidebarEl) sidebarEl.value = serial;
  state.currentProposalSerialNo = serial;
  updateProposalStatusBadge("new", serial);

  // Auto-recognise latest proposal from the database in the background
  autoSyncLatestProposalSerial();
}

function createNewProposal() {
  let savedList = [];
  try {
    const raw = localStorage.getItem("solar_saved_proposals");
    if (raw) savedList = JSON.parse(raw);
  } catch (_) {}
  if (!Array.isArray(savedList)) savedList = [];
  if (typeof window !== "undefined" && Array.isArray(window._currentServerProposals)) {
    savedList.push(...window._currentServerProposals);
  }

  const nextSerial = getNextProposalSerialNo(savedList);

  state.currentProposalId = null;
  state.currentServerId = null;
  state.currentProposalSerialNo = nextSerial;
  state.extractedBill = null;
  pendingNewProposalBill = null;
  if ($("reqFormBillStatus")) $("reqFormBillStatus").textContent = "";
  state.billBreakdownManualOverride = false;
  state.selectedSystemIndex = null;

  if ($("proposalSerialNo")) $("proposalSerialNo").value = nextSerial;
  if ($("sidebarProposalSerialNo")) $("sidebarProposalSerialNo").value = nextSerial;

  if ($("showCadDiagram")) $("showCadDiagram").checked = true;
  if ($("hidePayback")) $("hidePayback").checked = false;
  if ($("hideAreaFit")) $("hideAreaFit").checked = false;
  if ($("hideSubsidy")) $("hideSubsidy").checked = false;
  if ($("hideCost")) $("hideCost").checked = false;
  if ($("hideFinancing")) $("hideFinancing").checked = false;
  if ($("hideBankDetails")) $("hideBankDetails").checked = false;
  if ($("hideDcLogo")) $("hideDcLogo").checked = false;
  if ($("hideOtherPanelCategories")) $("hideOtherPanelCategories").checked = false;
  if ($("showFinancialBreakup")) $("showFinancialBreakup").checked = false;
  if ($("solarInstalled")) $("solarInstalled").checked = false;
  if ($("includeIndividualSheets")) $("includeIndividualSheets").checked = false;
  syncCadPdfBtnVisual();

  if ($("customerName")) $("customerName").value = "";
  if ($("internalCustomerName")) $("internalCustomerName").value = "";
  if ($("mobileNumber")) $("mobileNumber").value = "";
  if ($("internalMobileNumber")) $("internalMobileNumber").value = "";
  if ($("emailAddress")) $("emailAddress").value = "";
  if ($("internalEmailAddress")) $("internalEmailAddress").value = "";
  if ($("customerAddress")) $("customerAddress").value = "Pune, Maharashtra";

  if ($("proposalToCustomerName")) $("proposalToCustomerName").textContent = "Valued Customer";
  if ($("proposalToCustomerPhone")) $("proposalToCustomerPhone").textContent = "—";
  if ($("proposalToCustomerAddress")) $("proposalToCustomerAddress").textContent = "Pune, Maharashtra";

  updateProposalStatusBadge("new", nextSerial);
  switchSidebarCategory("contact");
  const cad = getActiveRooftopCAD();
  if (cad && typeof cad.clearHistory === "function") {
    cad.clearHistory();
  }
  render();

  if ($("loadProposalModal")) $("loadProposalModal").style.display = "none";
  setTimeout(() => $("customerName")?.focus(), 50);

  // Background check database for newly added proposals by other sessions
  autoSyncLatestProposalSerial();

  return nextSerial;
}

function updatePresetDropdown() {
  const select = $("presetSelect");
  if (!select) return;
  
  const presets = JSON.parse(window.localStorage.getItem(PRESETS_STORAGE_KEY) || "{}");
  const presetNames = Object.keys(presets);
  
  const currentValue = select.value;
  
  let html = '<option value="">Load Preset...</option>';
  presetNames.forEach(name => {
    html += `<option value="${name}">${name}</option>`;
  });
  
  select.innerHTML = html;
  if (presetNames.includes(currentValue)) {
    select.value = currentValue;
  }
}

function savePreset() {
  const name = prompt("Enter a name for this preset:");
  if (!name || !name.trim()) return;
  
  const presetData = {};
  ASSUMPTION_IDS.forEach(id => {
    const el = $(id);
    if (el) presetData[id] = el.value;
  });
  
  const presets = JSON.parse(window.localStorage.getItem(PRESETS_STORAGE_KEY) || "{}");
  presets[name.trim()] = presetData;
  window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  
  updatePresetDropdown();
  $("presetSelect").value = name.trim();
  alert(`Preset "${name.trim()}" saved successfully!`);
}

function loadPreset(name) {
  if (!name) return;
  const presets = JSON.parse(window.localStorage.getItem(PRESETS_STORAGE_KEY) || "{}");
  const presetData = presets[name];
  if (!presetData) return;
  
  ASSUMPTION_IDS.forEach(id => {
    const el = $(id);
    if (el && presetData[id] !== undefined) {
      el.value = presetData[id];
    }
  });
  
  render();
}

function attachEvents() {
  ids.forEach((id) => {
    const element = $(id);
    if (!element) return;
    element.addEventListener("input", () => {
      if (id === "monthlyUnits" || id === "monthlyBill" || id === "sanctionedLoad") {
        state.billBreakdownManualOverride = false;
      }
      render();
    });
    element.addEventListener("change", () => {
      if (id === "monthlyUnits" || id === "monthlyBill" || id === "sanctionedLoad") {
        state.billBreakdownManualOverride = false;
      }
      render();
    });
  });

  $("resetButton")?.addEventListener("click", resetForm);
  $("applyExtractedBill")?.addEventListener("click", applyExtractedBill);

  $("goal")?.addEventListener("change", () => {
    state.selectedSystemIndex = null;
    render();
  });

  document.querySelectorAll(".cable-len-preset").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-target");
      const len = btn.getAttribute("data-len");
      const inputEl = targetId ? $(targetId) : null;
      if (inputEl && len !== null) {
        inputEl.value = len;
        render();
      }
    });
  });

  $("savePresetButton")?.addEventListener("click", savePreset);
  $("presetSelect")?.addEventListener("change", (e) => loadPreset(e.target.value));

  // Self-consumption slider live label
  $("panelWp")?.addEventListener("input", (e) => {
    $("panelWpLabel").textContent = `${e.target.value} Wp`;
  });

  $("panelEfficiency")?.addEventListener("input", (e) => {
    $("panelEfficiencyLabel").textContent = `${e.target.value}%`;
  });

  $("selfConsumptionPct")?.addEventListener("input", (e) => {
    const label = $("selfConsumptionLabel");
    if (label) label.textContent = `${e.target.value}%`;
    render();
  });

  // Report Display hide toggles
  ["hidePayback", "hideAreaFit", "hideSubsidy", "hideCost", "showFinancialBreakup", "hideFinancing", "hideBankDetails", "hideDcLogo", "hideOtherPanelCategories", "solarInstalled", "showCadDiagram", "includeIndividualSheets"].forEach(id => {
    $(id)?.addEventListener("change", render);
  });

  // Proposal Panel Type selection & custom spec listeners
  $("proposalPanelTypeSelect")?.addEventListener("change", (e) => {
    const val = e.target.value;
    if (val === "custom") {
      state.isCustomPanelSpec = true;
      if ($("proposalPanelSpecCustom")) {
        $("proposalPanelSpecCustom").style.display = "inline-block";
        $("proposalPanelSpecCustom").focus();
        state.panelSpecCustom = $("proposalPanelSpecCustom").value || "";
        state.panelSpec = state.panelSpecCustom || "Custom Tier-1 Solar Panels";
      }
    } else {
      state.isCustomPanelSpec = false;
      state.panelSpecCustom = "";
      if ($("proposalPanelSpecCustom")) {
        $("proposalPanelSpecCustom").style.display = "none";
      }
      if ($("panelType")) {
        $("panelType").value = val;
      }
      const activeWp = state.estimates?.panelLayout?.panelWp || 550;
      state.panelSpec = getPanelSpecificationText(val, "", activeWp);
    }
    if ($("warrantyPanelSpec")) {
      $("warrantyPanelSpec").textContent = state.panelSpec;
    }
    render();
  });

  $("proposalPanelSpecCustom")?.addEventListener("input", (e) => {
    state.panelSpecCustom = e.target.value;
    state.panelSpec = e.target.value || "Custom Tier-1 Solar Panels";
    if ($("warrantyPanelSpec")) {
      $("warrantyPanelSpec").textContent = state.panelSpec;
    }
  });

  $("proposalPanelSpecCustom")?.addEventListener("change", () => {
    render();
  });

  // Payment & Financing sync listeners
  $("paymentMode")?.addEventListener("change", (e) => {
    const isLoan = e.target.value === "loan";
    $("customerLoanFields")?.classList.toggle("hidden", !isLoan);
    if ($("internalPaymentMode")) $("internalPaymentMode").value = e.target.value;
    if (isLoan) {
      if ($("loanInterestRate") && ($("loanInterestRate").value === "" || isNaN(parseFloat($("loanInterestRate").value)))) {
        $("loanInterestRate").value = "7";
      }
      if ($("loanDownPaymentPct") && ($("loanDownPaymentPct").value === "" || isNaN(parseFloat($("loanDownPaymentPct").value)))) {
        $("loanDownPaymentPct").value = "10";
      }
    }
    render();
  });
  $("internalPaymentMode")?.addEventListener("change", (e) => {
    if ($("paymentMode")) {
      const isLoan = e.target.value === "loan";
      $("paymentMode").value = e.target.value;
      $("customerLoanFields")?.classList.toggle("hidden", !isLoan);
      if (isLoan) {
        if ($("loanInterestRate") && ($("loanInterestRate").value === "" || isNaN(parseFloat($("loanInterestRate").value)))) {
          $("loanInterestRate").value = "7";
        }
        if ($("loanDownPaymentPct") && ($("loanDownPaymentPct").value === "" || isNaN(parseFloat($("loanDownPaymentPct").value)))) {
          $("loanDownPaymentPct").value = "10";
        }
      }
    }
    render();
  });
  $("loanInterestRate")?.addEventListener("input", (e) => {
    if ($("internalLoanInterestRate")) $("internalLoanInterestRate").value = e.target.value;
    if ($("paneLoanInterestRate")) $("paneLoanInterestRate").value = e.target.value;
    render();
  });
  $("internalLoanInterestRate")?.addEventListener("input", (e) => {
    if ($("loanInterestRate")) $("loanInterestRate").value = e.target.value;
    if ($("paneLoanInterestRate")) $("paneLoanInterestRate").value = e.target.value;
    render();
  });
  $("loanDownPaymentPct")?.addEventListener("input", (e) => {
    if ($("loanAmount")) $("loanAmount").value = "";
    if ($("internalLoanAmount")) $("internalLoanAmount").value = "";
    if ($("paneLoanDownPaymentPct")) $("paneLoanDownPaymentPct").value = e.target.value;
    render();
  });
  $("loanAmount")?.addEventListener("input", (e) => {
    if ($("internalLoanAmount")) $("internalLoanAmount").value = e.target.value;
    render();
  });
  $("internalLoanAmount")?.addEventListener("input", (e) => {
    if ($("loanAmount")) $("loanAmount").value = e.target.value;
    render();
  });
  $("loanMonthlyEmi")?.addEventListener("input", (e) => {
    if ($("internalLoanMonthlyEmi")) $("internalLoanMonthlyEmi").value = e.target.value;
    if ($("paneLoanMonthlyEmi")) $("paneLoanMonthlyEmi").value = e.target.value;
    render();
  });
  $("internalLoanMonthlyEmi")?.addEventListener("input", (e) => {
    if ($("loanMonthlyEmi")) $("loanMonthlyEmi").value = e.target.value;
    if ($("paneLoanMonthlyEmi")) $("paneLoanMonthlyEmi").value = e.target.value;
    render();
  });
  $("loanTenureMonths")?.addEventListener("input", (e) => {
    if ($("internalLoanTenureMonths")) $("internalLoanTenureMonths").value = e.target.value;
    if ($("paneLoanTenureMonths")) $("paneLoanTenureMonths").value = e.target.value;
    render();
  });
  $("internalLoanTenureMonths")?.addEventListener("input", (e) => {
    if ($("loanTenureMonths")) $("loanTenureMonths").value = e.target.value;
    if ($("paneLoanTenureMonths")) $("paneLoanTenureMonths").value = e.target.value;
    render();
  });

  // Interactive #paneLoan simulator controls (two-way synced with sidebar/internal loan inputs)
  const syncLoanRate = (val) => {
    if ($("loanInterestRate")) $("loanInterestRate").value = val;
    if ($("internalLoanInterestRate")) $("internalLoanInterestRate").value = val;
    if ($("paneLoanInterestRate") && document.activeElement !== $("paneLoanInterestRate")) $("paneLoanInterestRate").value = val;
    render();
  };
  const syncLoanDp = (val) => {
    if ($("loanAmount")) $("loanAmount").value = "";
    if ($("internalLoanAmount")) $("internalLoanAmount").value = "";
    if ($("loanDownPaymentPct")) $("loanDownPaymentPct").value = val;
    if ($("paneLoanDownPaymentPct") && document.activeElement !== $("paneLoanDownPaymentPct")) $("paneLoanDownPaymentPct").value = val;
    render();
  };
  const syncLoanTenure = (val) => {
    if ($("loanTenureMonths")) $("loanTenureMonths").value = val;
    if ($("internalLoanTenureMonths")) $("internalLoanTenureMonths").value = val;
    if ($("paneLoanTenureMonths") && document.activeElement !== $("paneLoanTenureMonths")) $("paneLoanTenureMonths").value = val;
    render();
  };
  const syncLoanEmi = (val) => {
    if ($("loanMonthlyEmi")) $("loanMonthlyEmi").value = val;
    if ($("internalLoanMonthlyEmi")) $("internalLoanMonthlyEmi").value = val;
    if ($("paneLoanMonthlyEmi") && document.activeElement !== $("paneLoanMonthlyEmi")) $("paneLoanMonthlyEmi").value = val;
    render();
  };

  $("paneLoanInterestRate")?.addEventListener("input", (e) => syncLoanRate(e.target.value));
  $("paneLoanDownPaymentPct")?.addEventListener("input", (e) => syncLoanDp(e.target.value));
  $("paneLoanTenureMonths")?.addEventListener("input", (e) => {
    const val = e.target.value;
    if (Number(val) > 0) {
      if ($("loanMonthlyEmi")) $("loanMonthlyEmi").value = "";
      if ($("internalLoanMonthlyEmi")) $("internalLoanMonthlyEmi").value = "";
    }
    syncLoanTenure(val);
  });
  $("paneLoanMonthlyEmi")?.addEventListener("input", (e) => {
    const val = e.target.value;
    if (Number(val) > 0) {
      if ($("loanTenureMonths")) $("loanTenureMonths").value = "0";
      if ($("internalLoanTenureMonths")) $("internalLoanTenureMonths").value = "0";
    }
    syncLoanEmi(val);
  });

  document.querySelectorAll(".loan-rate-preset").forEach((btn) => {
    btn.addEventListener("click", () => syncLoanRate(btn.dataset.rate || "7"));
  });
  document.querySelectorAll(".loan-dp-preset").forEach((btn) => {
    btn.addEventListener("click", () => syncLoanDp(btn.dataset.dp || "10"));
  });
  document.querySelectorAll(".loan-tenure-preset").forEach((btn) => {
    btn.addEventListener("click", () => {
      if ($("loanMonthlyEmi")) $("loanMonthlyEmi").value = "";
      if ($("internalLoanMonthlyEmi")) $("internalLoanMonthlyEmi").value = "";
      syncLoanTenure(btn.dataset.months || "60");
    });
  });
  document.querySelectorAll(".loan-mode-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      const mode = pill.dataset.loanMode;
      if (mode === "auto") {
        if ($("loanTenureMonths")) $("loanTenureMonths").value = "0";
        if ($("internalLoanTenureMonths")) $("internalLoanTenureMonths").value = "0";
        if ($("loanMonthlyEmi")) $("loanMonthlyEmi").value = "";
        if ($("internalLoanMonthlyEmi")) $("internalLoanMonthlyEmi").value = "";
        render();
      } else if (mode === "tenure") {
        if ($("loanMonthlyEmi")) $("loanMonthlyEmi").value = "";
        if ($("internalLoanMonthlyEmi")) $("internalLoanMonthlyEmi").value = "";
        const curT = Number($("paneLoanTenureMonths")?.value || $("internalLoanTenureMonths")?.value || 0);
        syncLoanTenure(curT > 0 ? String(curT) : "60");
      } else if (mode === "emi") {
        if ($("loanTenureMonths")) $("loanTenureMonths").value = "0";
        if ($("internalLoanTenureMonths")) $("internalLoanTenureMonths").value = "0";
        const curBill = Math.round(numberValue("monthlyBill") || 5000);
        const curEmi = Number($("paneLoanMonthlyEmi")?.value || $("loanMonthlyEmi")?.value || 0);
        syncLoanEmi(curEmi > 0 ? String(curEmi) : String(curBill));
        $("paneLoanMonthlyEmi")?.focus();
      }
    });
  });
  $("paneLoanResetAutoBtn")?.addEventListener("click", () => {
    if ($("loanTenureMonths")) $("loanTenureMonths").value = "0";
    if ($("internalLoanTenureMonths")) $("internalLoanTenureMonths").value = "0";
    if ($("loanMonthlyEmi")) $("loanMonthlyEmi").value = "";
    if ($("internalLoanMonthlyEmi")) $("internalLoanMonthlyEmi").value = "";
    if ($("loanAmount")) $("loanAmount").value = "";
    if ($("internalLoanAmount")) $("internalLoanAmount").value = "";
    syncLoanRate("7");
    syncLoanDp("10");
  });
  const enableLoanPdf = () => {
    if ($("paymentMode")) $("paymentMode").value = "loan";
    if ($("internalPaymentMode")) $("internalPaymentMode").value = "loan";
    $("customerLoanFields")?.classList.remove("hidden");
    if ($("hideFinancing")) $("hideFinancing").checked = false;
    render();
  };
  $("paneLoanEnableBtn")?.addEventListener("click", enableLoanPdf);
  $("paneLoanTogglePdfBtn")?.addEventListener("click", () => {
    const pMode = $("paymentMode")?.value || "upfront";
    const hideFin = Boolean($("hideFinancing")?.checked);
    if (pMode !== "loan" || hideFin) {
      enableLoanPdf();
    } else {
      if ($("hideFinancing")) $("hideFinancing").checked = true;
      render();
    }
  });

  // Panel Category Options selector (A / B / C)
  $("selectedPanelCategory")?.addEventListener("change", (e) => {
    selectPanelCategory(e.target.value);
  });

  // Panel rate and specification listeners (two-way synced between Quick Panel Rate & Active Category DCR/Non-DCR rates)
  const getTierInputIds = (tier, isDcr) => {
    const t = normalizePanelCategory(tier);
    if (t === "A") return isDcr ? "tierADcrRate" : "tierANonDcrRate";
    if (t === "B") return isDcr ? "tierBDcrRate" : "tierBNonDcrRate";
    return isDcr ? "panelDcrRate" : "panelNonDcrRate";
  };

  $("panelType")?.addEventListener("change", (e) => {
    const pType = e.target.value || "dcr";
    const isDcr = pType.startsWith("dcr") || pType === "mono_dcr" || pType === "topcon_dcr";
    const targetRate = getPanelTierRate(state.selectedPanelCategory || "C", isDcr, readConfig().pricing);
    if ($("panelRate")) $("panelRate").value = targetRate;
    if ($("buildingPanelRateInput")) $("buildingPanelRateInput").value = targetRate;
    render();
  });
  const invSelectEl = $("inverterModelOverride");
  if (invSelectEl && invSelectEl.options.length <= 3) {
    const existingVals = new Set(Array.from(invSelectEl.options).map((o) => o.value));
    INVERTER_PRICE_CATALOG.forEach((inv) => {
      const val = inv.id || inv.label;
      if (existingVals.has(val)) return;
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = `${inv.label} (${inv.phase}, ₹${inv.price1.toLocaleString("en-IN")})`;
      invSelectEl.appendChild(opt);
    });
  }

  const applyPanelMakeDefaults = (rawMake) => {
    const preset = findPanelMakePreset(rawMake);
    if (!preset) return;
    if ($("panelRate")) {
      $("panelRate").value = preset.ratePerWp;
      const pType = $("panelType")?.value || "dcr";
      const isDcr = pType.startsWith("dcr") || pType === "mono_dcr" || pType === "topcon_dcr";
      const targetRateId = getTierInputIds(state.selectedPanelCategory || "C", isDcr);
      if ($(targetRateId)) $(targetRateId).value = preset.ratePerWp;
    }
    if ($("panelWp")) $("panelWp").value = preset.defaultWp;
    if ($("ratesPanelWp")) $("ratesPanelWp").value = preset.defaultWp;
    const curTierForWp = normalizePanelCategory(state.selectedPanelCategory || "C");
    const activeWpInputId = curTierForWp === "A" ? "tierAWp" : (curTierForWp === "B" ? "tierBWp" : "tierCWp");
    if ($(activeWpInputId)) $(activeWpInputId).value = preset.defaultWp;
  };
  $("panelMake")?.addEventListener("input", (e) => {
    applyPanelMakeDefaults(e.target.value);
    render();
  });
  $("panelMake")?.addEventListener("change", (e) => {
    applyPanelMakeDefaults(e.target.value);
    render();
  });
  $("panelRate")?.addEventListener("input", (e) => {
    const val = e.target.value;
    const isBuilding = state.proposalMode === "multi_building";
    const pType = isBuilding ? "dcr" : ($("panelType")?.value || "dcr");
    const isDcr = isBuilding || pType.startsWith("dcr") || pType === "mono_dcr" || pType === "topcon_dcr";
    if (val !== "" && Number.isFinite(parseFloat(val))) {
      const targetRateId = getTierInputIds(state.selectedPanelCategory || "C", isDcr);
      if ($(targetRateId)) $(targetRateId).value = val;
    }
    if ($("buildingPanelRateInput")) $("buildingPanelRateInput").value = val;
    render();
  });
  [
    { id: "tierADcrRate", tier: "A", isDcr: true },
    { id: "tierANonDcrRate", tier: "A", isDcr: false },
    { id: "tierBDcrRate", tier: "B", isDcr: true },
    { id: "tierBNonDcrRate", tier: "B", isDcr: false },
    { id: "panelDcrRate", tier: "C", isDcr: true },
    { id: "panelNonDcrRate", tier: "C", isDcr: false },
  ].forEach(({ id, tier, isDcr: fieldIsDcr }) => {
    $(id)?.addEventListener("input", (e) => {
      const isBuilding = state.proposalMode === "multi_building";
      const pType = isBuilding ? "dcr" : ($("panelType")?.value || "dcr");
      const curIsDcr = isBuilding || pType.startsWith("dcr") || pType === "mono_dcr" || pType === "topcon_dcr";
      const curTier = normalizePanelCategory(state.selectedPanelCategory || "C");
      if (curTier === tier && curIsDcr === fieldIsDcr && e.target.value !== "") {
        if ($("panelRate")) $("panelRate").value = e.target.value;
        if ($("buildingPanelRateInput")) $("buildingPanelRateInput").value = e.target.value;
      }
      render();
    });
  });
  const getTierWpInputId = (tier) => {
    const t = normalizePanelCategory(tier);
    if (t === "A") return "tierAWp";
    if (t === "B") return "tierBWp";
    return "tierCWp";
  };
  [
    { id: "tierAWp", tier: "A" },
    { id: "tierBWp", tier: "B" },
    { id: "tierCWp", tier: "C" },
  ].forEach(({ id, tier }) => {
    $(id)?.addEventListener("input", (e) => {
      const val = e.target.value;
      const num = parseFloat(val);
      const curTier = normalizePanelCategory(state.selectedPanelCategory || "C");
      if (curTier === tier && Number.isFinite(num) && num > 0) {
        if ($("panelWp")) $("panelWp").value = val;
        if ($("ratesPanelWp")) $("ratesPanelWp").value = val;
        if ($("buildingPanelWpInput")) $("buildingPanelWpInput").value = val;
      }
      if (state.proposalMode === "multi_building") {
        updateBuildingStudio({ forceSyncFromLeft: curTier === tier });
      } else {
        render();
      }
    });
  });
  $("panelWp")?.addEventListener("input", (e) => {
    const val = e.target.value;
    const num = parseFloat(val);
    if (Number.isFinite(num) && num > 0) {
      const wpId = getTierWpInputId(state.selectedPanelCategory || "C");
      if ($(wpId)) $(wpId).value = val;
      if ($("ratesPanelWp")) $("ratesPanelWp").value = val;
      if ($("buildingPanelWpInput")) $("buildingPanelWpInput").value = val;
    }
    if (state.proposalMode === "multi_building") {
      updateBuildingStudio({ forceSyncFromLeft: true });
    } else {
      render();
    }
  });

  // Current Bill Breakdown listeners with auto-sync to total monthly bill
  const onBillBreakdownInput = () => {
    state.billBreakdownManualOverride = true;
    const f = numberValue("billFixedCharges");
    const e = numberValue("billEnergyCharges");
    const d = numberValue("billElectricityDuty");
    const sum = Math.round(f + e + d);
    if (sum > 0 && $("monthlyBill")) {
      $("monthlyBill").value = sum;
    }
    render();
  };
  $("billFixedCharges")?.addEventListener("input", onBillBreakdownInput);
  $("billEnergyCharges")?.addEventListener("input", onBillBreakdownInput);
  $("billElectricityDuty")?.addEventListener("input", onBillBreakdownInput);

  // Customer & Contact Info two-way sync listeners
  $("customerName")?.addEventListener("input", (e) => {
    const val = e.target.value;
    if ($("internalCustomerName")) $("internalCustomerName").value = val;
    if ($("proposalToCustomerName")) $("proposalToCustomerName").textContent = val || "Valued Customer";
    if (state.proposalMode === "multi_building" || state.proposalScope === "building") {
      if (state.buildingConfig) state.buildingConfig.buildingName = val;
      if (state.buildingData) state.buildingData.buildingName = val;
      if ($("buildingNameInput")) $("buildingNameInput").value = val;
    }
    updateProposalStatusBadge("modified", state.currentProposalSerialNo);
  });
  $("internalCustomerName")?.addEventListener("input", (e) => {
    const val = e.target.value;
    if ($("customerName")) $("customerName").value = val;
    if ($("proposalToCustomerName")) $("proposalToCustomerName").textContent = val || "Valued Customer";
    if (state.proposalMode === "multi_building" || state.proposalScope === "building") {
      if (state.buildingConfig) state.buildingConfig.buildingName = val;
      if (state.buildingData) state.buildingData.buildingName = val;
      if ($("buildingNameInput")) $("buildingNameInput").value = val;
    }
    updateProposalStatusBadge("modified", state.currentProposalSerialNo);
  });
  $("mobileNumber")?.addEventListener("input", (e) => {
    const val = e.target.value;
    if ($("internalMobileNumber")) $("internalMobileNumber").value = val;
    if ($("proposalToCustomerPhone")) $("proposalToCustomerPhone").textContent = val || "—";
    updateProposalStatusBadge("modified", state.currentProposalSerialNo);
  });
  $("internalMobileNumber")?.addEventListener("input", (e) => {
    const val = e.target.value;
    if ($("mobileNumber")) $("mobileNumber").value = val;
    if ($("proposalToCustomerPhone")) $("proposalToCustomerPhone").textContent = val || "—";
    updateProposalStatusBadge("modified", state.currentProposalSerialNo);
  });
  $("emailAddress")?.addEventListener("input", (e) => {
    const val = e.target.value;
    if ($("internalEmailAddress")) $("internalEmailAddress").value = val;
    updateProposalStatusBadge("modified", state.currentProposalSerialNo);
  });
  $("internalEmailAddress")?.addEventListener("input", (e) => {
    const val = e.target.value;
    if ($("emailAddress")) $("emailAddress").value = val;
    updateProposalStatusBadge("modified", state.currentProposalSerialNo);
  });
  $("customerAddress")?.addEventListener("input", (e) => {
    const val = e.target.value;
    if ($("proposalToCustomerAddress")) $("proposalToCustomerAddress").textContent = val || "Pune, Maharashtra";
    if (state.proposalMode === "multi_building" || state.proposalScope === "building") {
      if (state.buildingConfig) state.buildingConfig.buildingAddress = val;
      if (state.buildingData) state.buildingData.buildingAddress = val;
      if ($("buildingAddressInput")) $("buildingAddressInput").value = val;
    }
    updateProposalStatusBadge("modified", state.currentProposalSerialNo);
  });

  // Mode & Authentication buttons
  $("easyModeButton")?.addEventListener("click", setCustomerMode);
  $("internalModeButton")?.addEventListener("click", openInternalDialog);
  $("logoutBtn")?.addEventListener("click", logoutInternal);
  $("headerCrmBtn")?.addEventListener("click", () => {
    openInternal();
    switchWorkspaceTab("crm");
  });
  $("landingMakeEstimateBtn")?.addEventListener("click", setCustomerMode);
  $("landingTeamLoginBtn")?.addEventListener("click", openInternalDialog);

  // Customer local estimate save & load
  $("customerSaveLocalBtn")?.addEventListener("click", saveCustomerLocalEstimate);
  $("customerLoadLocalBtn")?.addEventListener("click", loadCustomerLocalEstimate);

  // Customer Free Site Visit Request Modal
  $("custReqSiteVisitBtn")?.addEventListener("click", openCustomerSiteVisitModal);
  $("closeSiteVisitModalBtn")?.addEventListener("click", closeCustomerSiteVisitModal);
  $("cancelSiteVisitModalBtn")?.addEventListener("click", closeCustomerSiteVisitModal);
  $("submitSiteVisitModalBtn")?.addEventListener("click", submitCustomerSiteVisitRequest);

  // Quick select user dropdown & dialog close
  $("loginUserQuickSelect")?.addEventListener("change", (e) => {
    const val = e.target.value;
    if (val && $("internalUsername")) {
      $("internalUsername").value = val;
      $("internalPassword")?.focus();
    }
  });
  $("closeLoginModalXBtn")?.addEventListener("click", closeInternalDialog);

  // Dialog buttons
  $("unlockButton")?.addEventListener("click", unlockInternal);
  $("cancelPasswordButton")?.addEventListener("click", closeInternalDialog);
  $("passwordDialog")?.addEventListener("click", (e) => {
    if (e.target === $("passwordDialog")) closeInternalDialog();
  });
  $("passwordDialog")?.querySelector("form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    unlockInternal();
  });
  
  $("internalPassword")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      unlockInternal();
    }
  });

  // CRM Buttons and Controls
  $("crmAddDocsShortcutBtn")?.addEventListener("click", () => openQuickDocsPickerModal());
  $("crmQuickDocsCloseBtn")?.addEventListener("click", () => closeQuickDocsPickerModal());
  $("crmQuickDocsSearchInput")?.addEventListener("input", (e) => renderQuickDocsPickerList(e.target.value));
  $("crmNewProposalHeaderBtn")?.addEventListener("click", () => startNewProposalFlow());
  $("crmAddNewLeadBtn")?.addEventListener("click", openCrmNewLeadModal);
  $("crmRefreshBtn")?.addEventListener("click", () => renderCrmDashboard());
  $("crmOpenProposalMakerBtn")?.addEventListener("click", () => switchWorkspaceTab("sizing"));
  
  document.querySelectorAll(".crm-filter-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      renderCrmDashboard(btn.dataset.filter);
    });
  });

  $("crmSearchInput")?.addEventListener("input", (e) => {
    renderCrmDashboard(null, e.target.value);
  });

  $("crmRepFilter")?.addEventListener("change", (e) => {
    renderCrmDashboard(null, null, e.target.value);
  });

  // CRM Notes Modal
  $("crmCloseNotesModalBtn")?.addEventListener("click", closeCrmNotesModal);
  $("crmCancelNotesModalBtn")?.addEventListener("click", closeCrmNotesModal);
  $("crmAddNoteSubmitBtn")?.addEventListener("click", submitCrmNote);
  document.querySelectorAll("#crmNotesModal [data-set-status]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const targetLeadId = crmState.activeLeadIdForNotes;
      const nextStatus = btn.dataset.setStatus;
      if (targetLeadId && nextStatus) {
        await handleCrmStatusChange(targetLeadId, nextStatus);
      }
    });
  });

  // CRM New Lead Modal
  $("crmCloseNewLeadModalBtn")?.addEventListener("click", closeCrmNewLeadModal);
  $("crmCancelNewLeadBtn")?.addEventListener("click", closeCrmNewLeadModal);
  $("crmSaveNewLeadBtn")?.addEventListener("click", submitCrmNewLead);

  // CRM Edit Lead Modal
  $("crmCloseEditLeadModalBtn")?.addEventListener("click", closeCrmEditLeadModal);
  $("crmCancelEditLeadBtn")?.addEventListener("click", closeCrmEditLeadModal);
  $("crmSaveEditLeadBtn")?.addEventListener("click", submitCrmEditLead);

  // Mode-Aware Sidebar Navigation Tabs & Sub-Filter Buttons
  $("sidebarTabInputsBtn")?.addEventListener("click", () => switchSidebarCategory("contact"));
  $("sidebarTabRatesBtn")?.addEventListener("click", () => switchSidebarCategory("rates"));
  $("subFilterAllBtn")?.addEventListener("click", () => applySidebarSubFilter("all"));
  $("subFilterReqBtn")?.addEventListener("click", () => applySidebarSubFilter("required"));
  $("subFilterNotReqBtn")?.addEventListener("click", () => applySidebarSubFilter("not_required"));
  $("subFilterMoreBtn")?.addEventListener("click", () => applySidebarSubFilter("more"));

  // CRM Bottom Proposal Action Card
  $("crmBottomEnterProposalsBtn")?.addEventListener("click", () => {
    switchWorkspaceTab("proposal");
    if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });
  $("crmBottomNewProposalBtn")?.addEventListener("click", () => {
    startNewProposalFlow();
  });

  // Compulsory Customer Registration Gate Events
  $("gateSubmitBtn")?.addEventListener("click", submitCustomerVisitorGate);
  $("gateCustomerName")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submitCustomerVisitorGate();
  });
  $("gateCustomerPhone")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submitCustomerVisitorGate();
  });
  $("gateCustomerCity")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submitCustomerVisitorGate();
  });
  $("gateInternalLoginLinkBtn")?.addEventListener("click", () => {
    const gateModal = $("customerRegistrationGateModal");
    if (gateModal) gateModal.style.display = "none";
    openInternalDialog();
  });

  // Consumer category change: toggle conditional fields and update slab defaults
  $("consumerCategory")?.addEventListener("change", () => {
    const cat = $("consumerCategory").value;
    const profile = TARIFF_PROFILES[cat];
    if (!profile) return;

    // Toggle conditional fields
    const sub = $("subsidyCategory")?.value;
    const isGhs = cat === "LT-I-GHS" || sub === "ghs";
    $("numFlatsField")?.classList.toggle("hidden", !isGhs);
    $("ghsResidentCfaField")?.classList.toggle("hidden", !isGhs);
    $("powerFactorField")?.classList.toggle("hidden", !profile.pfIncentiveApplicable);
    $("peakUsageField")?.classList.toggle("hidden", profile.todPeakPenaltyPct <= 0);
    $("subsidyCategoryContainer")?.classList.toggle("hidden", profile.subsidyType === "none");
    $("panelType")?.closest("label")?.classList.toggle("hidden", profile.subsidyType === "none");

    // Update slab rate fields to reflect profile defaults
    const slabs = profile.slabs || [];
    for (let i = 1; i <= 4; i++) {
      const el = $(`slabRate${i}`);
      if (el && slabs[i - 1]) {
        el.value = slabs[i - 1].rate;
      } else if (el) {
        el.value = "";
      }
    }

    // Update fixed charge and duty defaults
    const fcEl = $("fixedCharge");
    if (fcEl) {
      fcEl.value = profile.fixedChargePerConn || Math.round((profile.fixedChargePerKw || 0) * (numberValue("sanctionedLoad") || 5));
    }
    const dutyEl = $("electricityDuty");
    if (dutyEl) dutyEl.value = profile.dutyRate || 7;
    state.billBreakdownManualOverride = false;

    render();
  });

  $("subsidyCategory")?.addEventListener("change", () => {
    const cat = $("consumerCategory")?.value;
    const sub = $("subsidyCategory")?.value;
    const isGhs = cat === "LT-I-GHS" || sub === "ghs";
    $("numFlatsField")?.classList.toggle("hidden", !isGhs);
    $("ghsResidentCfaField")?.classList.toggle("hidden", !isGhs);
    render();
  });

  $("fetchLocationButton")?.addEventListener("click", () => {
    if (!navigator.geolocation) {
      alert("Geolocation is not supported by your browser.");
      return;
    }
    const btn = $("fetchLocationButton");
    btn.textContent = "Fetching...";
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        $("coordinates").value = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
        // Suggest tilt angle = latitude (rounded)
        if ($("tiltAngle").value === "") {
          $("tiltAngle").value = Math.max(0, Math.round(lat));
        }
        btn.textContent = "Auto-fetch";
        render();
      },
      (error) => {
        console.error("Error getting location:", error);
        alert("Failed to fetch location. Please check browser permissions.");
        btn.textContent = "Auto-fetch";
      }
    );
  });


  // Metering Mode Selector Buttons
  $("meteringModeSingleBtn")?.addEventListener("click", () => setMeteringMode("single"));
  $("meteringModeMultiBtn")?.addEventListener("click", () => setMeteringMode("multi"));

  // Multi-Meter Action Buttons
  $("mmAddMeterBtn")?.addEventListener("click", () => {
    const nextIndex = state.meters.length + 1;
    state.meters.push({
      id: "meter_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      label: `Flat ${nextIndex}`,
      consumerNumber: "",
      consumerName: `Flat ${nextIndex}`,
      sanctionedLoad: 3,
      monthlyUnits: 300,
      monthlyBill: 3500,
      consumerCategory: $("consumerCategory")?.value || "LT-I",
      connectionPhase: $("connectionPhase")?.value || "1-phase",
      allocatedKw: 0,
      subsidy: 0,
    });
    const targetCapacity = state.estimates?.recommended?.dcCapacityKw || 0;
    if (targetCapacity > 0) {
      state.meters = distributeCapacityAcrossMeters(targetCapacity, state.meters, state.allocationStrategy || "proportional");
    }
    renderMultiMeterTable();
    render();
  });

  $("mmAutoDistributeBtn")?.addEventListener("click", () => {
    state.allocationStrategy = "proportional";
    const targetCapacity = state.estimates?.recommended?.dcCapacityKw || 0;
    if (targetCapacity > 0 && state.meters.length > 0) {
      state.meters = distributeCapacityAcrossMeters(targetCapacity, state.meters, "proportional");
      renderMultiMeterTable();
      render();
    }
  });

  $("mmEqualDistributeBtn")?.addEventListener("click", () => {
    state.allocationStrategy = "equal";
    const targetCapacity = state.estimates?.recommended?.dcCapacityKw || 0;
    if (targetCapacity > 0 && state.meters.length > 0) {
      state.meters = distributeCapacityAcrossMeters(targetCapacity, state.meters, "equal");
      renderMultiMeterTable();
      render();
    }
  });

  $("billUpload").addEventListener("change", async (event) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) {
      state.extractedBill = null;
      $("billUploadStatus").textContent = "";
      $("billUploadStatus").className = "";
      render();
      return;
    }

    const statusEl = $("billUploadStatus");
    statusEl.className = "upload-status-loading";

    if (files.length > 1 || state.meteringMode === "multi") {
      setMeteringMode("multi");
      statusEl.innerHTML = `<span class="spinner"></span> Processing ${files.length} bill(s)...`;
      try {
        const batchResults = await parseMultipleMsebBillFiles(files, (progress) => {
          statusEl.textContent = `Processing bill ${progress.current} of ${progress.total} (${progress.fileName})…`;
        });

        const newMeters = [];
        batchResults.forEach((res, idx) => {
          if (res.success && res.meter) {
            const m = res.meter;
            newMeters.push({
              id: "meter_" + Date.now() + "_" + idx,
              label: m.label || `Flat ${idx + 1}`,
              consumerNumber: m.consumerNumber || "",
              consumerName: m.consumerName || "",
              sanctionedLoad: m.sanctionedLoad || 5,
              monthlyUnits: m.monthlyUnits || 0,
              monthlyBill: m.monthlyBill || 0,
              consumerCategory: m.consumerCategory || "LT-I",
              connectionPhase: m.connectionPhase || "1-phase",
              allocatedKw: 0,
              subsidy: 0,
            });
          }
        });

        if (newMeters.length > 0) {
          const hasRealMeters = state.meters.some((m) => m.consumerNumber);
          if (!hasRealMeters) {
            state.meters = newMeters;
          } else {
            state.meters = [...state.meters, ...newMeters];
          }

          const targetCapacity = state.estimates?.recommended?.dcCapacityKw || 0;
          if (targetCapacity > 0) {
            state.meters = distributeCapacityAcrossMeters(targetCapacity, state.meters, state.allocationStrategy || "proportional");
          }
        }

        statusEl.className = "upload-status-success";
        const successCount = batchResults.filter((r) => r.success).length;
        statusEl.textContent = `✓ Processed ${successCount} of ${files.length} bill(s) successfully.`;
        renderMultiMeterTable();
        render();
      } catch (err) {
        statusEl.className = "upload-status-error";
        statusEl.textContent = `✗ Batch bill processing failed: ${err.message}`;
      }
      return;
    }

    // Single file processing
    const file = files[0];
    const ext = file.name.split(".").pop()?.toLowerCase();
    const isAI = isSupportedBillFile(file) && ext !== "txt" && ext !== "csv";

    if (isAI) {
      statusEl.innerHTML = `<span class="spinner"></span> Analyzing ${file.name} with Gemini AI… this may take a few seconds.`;
    } else {
      statusEl.textContent = `Extracting ${file.name}…`;
    }

    try {
      state.extractedBill = await parseMsebBillFile(file);
      applyExtractedBill();
      statusEl.className = "upload-status-success";
      const method = state.extractedBill?.extractionMethod === "gemini-structured" ? "Gemini AI" : "text";
      statusEl.textContent = `✓ ${file.name} — extracted via ${method} and applied.`;
    } catch (error) {
      state.extractedBill = null;
      statusEl.className = "upload-status-error";
      statusEl.textContent = `✗ ${file.name}: ${error.message}`;
      render();
    }
  });

  const handleSaveClick = () => {
    if (!state.estimates) {
      try { render(); } catch (_) {}
    }
    saveProposalData();
  };

  $("saveProposalButtonInternal")?.addEventListener("click", handleSaveClick);
  $("sidebarSaveProposalBtn")?.addEventListener("click", handleSaveClick);

  // Delete current proposal button
  $("deleteCurrentProposalBtn")?.addEventListener("click", async () => {
    const serial = state.currentProposalSerialNo || $("proposalSerialNo")?.value || "";
    const cust = $("customerName")?.value || "Customer";
    if (!state.currentProposalId && !state.currentServerId) {
      alert("No saved proposal is currently loaded to delete.");
      return;
    }
    if (confirm(`Are you sure you want to permanently delete proposal ${serial ? `"${serial}"` : ""} for "${cust}"? This cannot be undone.`)) {
      await deleteProposal({
        id: state.currentProposalId,
        server_id: state.currentServerId,
        proposalSerialNo: serial,
        customerName: cust
      });
      alert(`Proposal ${serial ? `"${serial}"` : ""} deleted successfully.`);
    }
  });

  // New Proposal Essentials Iframe Popup Flow
  const buildNewProposalEssentialsIframeHtml = (initialMode = "single") => {
    const serialVal = escapeHtml($("proposalSerialNo")?.value || getNextProposalSerialNo());
    const defaults = {
      customerName: $("customerName")?.value || "",
      sanctionedLoad: $("sanctionedLoad")?.value || "5",
      consumerCategory: $("consumerCategory")?.value || "LT-I",
      connectionPhase: $("connectionPhase")?.value || "1-phase",
      monthlyUnits: $("monthlyUnits")?.value || "",
      monthlyBill: $("monthlyBill")?.value || "",
      goal: $("goal")?.value || "ongrid",
      roofArea: $("roofArea")?.value || "650",
      panelType: $("panelType")?.value || "dcr",
      subsidyCategory: $("subsidyCategory")?.value || "individual",
      panelMake: $("panelMake")?.value || "Tata Power Solar",
      panelWp: $("panelWp")?.value || "550",
      panelRate: $("panelRate")?.value || "22",
      paymentMode: $("paymentMode")?.value || "upfront",
      loanInterestRate: $("loanInterestRate")?.value || "7",
      loanDownPaymentPct: $("loanDownPaymentPct")?.value || "10",
      buildingNameInput: $("buildingNameInput")?.value || "",
      buildingAddressInput: $("buildingAddressInput")?.value || "Pune, Maharashtra",
      buildingRoofAreaInput: $("buildingRoofAreaInput")?.value || "2000",
    };
    const saveBillChecked = $("reqFormSaveBillToDrive") ? Boolean($("reqFormSaveBillToDrive").checked) : true;
    const queuedBillName = escapeHtml(pendingNewProposalBill?.filename || "");
    const safeJson = JSON.stringify(defaults).replace(/</g, "\\u003c");
    const safeMode = initialMode === "multi_building" ? "multi_building" : "single";
    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><style>
*{box-sizing:border-box}body{margin:0;padding:14px 16px 16px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f8fafc;color:#0f172a}
.mode-row{display:flex;gap:8px;margin-bottom:10px}
.mode-btn{flex:1;padding:8px 10px;border-radius:8px;border:1.5px solid #cbd5e1;background:#fff;color:#334155;font-weight:700;font-size:12.5px;cursor:pointer}
.mode-btn.active{border-color:#0284c7;background:#e0f2fe;color:#0369a1}
.banner{padding:8px 11px;border-radius:7px;font-size:12px;font-weight:600;margin-bottom:10px;background:#eff6ff;border:1px solid #bfdbfe;color:#1e40af}
.banner.error{background:#fef2f2;border-color:#fca5a5;color:#991b1b}
.ocr-card{display:flex;flex-direction:column;gap:6px;padding:10px 12px;margin-bottom:12px;border:1.5px dashed #3b82f6;background:linear-gradient(135deg,#eff6ff 0%,#f0f9ff 100%);border-radius:9px}
.ocr-top{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.ocr-title{font-size:12.5px;font-weight:800;color:#1e3a8a}
.ocr-sub{font-size:11px;color:#475569;line-height:1.35;margin-top:2px}
.ocr-btn{display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:7px;background:#1d4ed8;color:#fff;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;border:none;box-shadow:0 2px 6px rgba(29,78,216,.24)}
.ocr-btn:hover{background:#1e40af}
.ocr-btn.busy{opacity:.7;pointer-events:none}
.ocr-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:11px}
.ocr-save{display:inline-flex;align-items:center;gap:5px;color:#334155;font-weight:600;cursor:pointer}
.ocr-status{font-weight:700;color:#0369a1}
.ocr-status.ok{color:#047857}
.ocr-status.warn{color:#b45309}
.ocr-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:2px}
.ocr-chip{font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:999px;background:#ffffff;border:1px solid #bfdbfe;color:#1e40af}
.ocr-chip.res{background:#ecfdf5;border-color:#6ee7b7;color:#047857}
.ocr-chip.ci{background:#fff7ed;border-color:#fdba74;color:#c2410c}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px 12px}
.field{display:flex;flex-direction:column;gap:3px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:7px;background:#fff;transition:border-color .15s,background .15s}
.field.missing{border-color:#dc2626;background:#fef2f2;box-shadow:0 0 0 2px rgba(220,38,38,.12)}
.field.ocr-filled{border-color:#10b981;background:#f0fdf4}
.field label{font-size:11px;font-weight:700;color:#334155;display:flex;justify-content:space-between;align-items:center;gap:6px}
.field.missing label{color:#b91c1c}
.cat-badge{font-size:9.5px;font-weight:800;padding:1px 6px;border-radius:999px}
.cat-badge.res{background:#d1fae5;color:#065f46}
.cat-badge.ci{background:#ffedd5;color:#9a3412}
.field input,.field select{width:100%;padding:6px 8px;border:1px solid #cbd5e1;border-radius:5px;font-size:12.5px;color:#0f172a;background:#fff}
.field.missing input,.field.missing select{border-color:#dc2626}
.actions{display:flex;justify-content:flex-end;gap:10px;margin-top:14px;padding-top:12px;border-top:1px solid #e2e8f0}
.btn{padding:9px 16px;border-radius:7px;font-size:12.5px;font-weight:700;cursor:pointer;border:1px solid #cbd5e1;background:#fff;color:#334155}
.btn.primary{background:#16a34a;border-color:#16a34a;color:#fff}
.hidden{display:none!important}
@media(max-width:540px){.grid{grid-template-columns:1fr}}
</style></head><body>
<div class="mode-row">
  <button type="button" class="mode-btn ${safeMode === "single" ? "active" : ""}" id="mSingle">👤 Single Customer</button>
  <button type="button" class="mode-btn ${safeMode === "multi_building" ? "active" : ""}" id="mBldg">🏢 Multi-Customer Building</button>
</div>
<div id="banner" class="banner">Ref: <strong>${serialVal}</strong> — Fill all required essentials (*) below or scan an electricity bill to auto-fill.</div>
<div class="ocr-card">
  <div class="ocr-top">
    <div style="flex:1;min-width:220px;">
      <div class="ocr-title">📎 Scan Bill &amp; OCR Auto-Fill</div>
      <div class="ocr-sub">Upload MSEB electricity bill (PDF or image) to auto-fill name, load, units, bill, phase &amp; meter type (Residential vs Commercial/Industrial) and save it to Google Drive.</div>
    </div>
    <label class="ocr-btn" id="iframeBillBtn">
      <span>📎 Scan Bill (OCR)</span>
      <input type="file" id="iframeBillUpload" accept=".pdf,.jpg,.jpeg,.png,.webp,.bmp,.tiff,.tif,.txt,.csv" style="display:none;">
    </label>
  </div>
  <div class="ocr-meta">
    <label class="ocr-save">
      <input type="checkbox" id="iframeSaveBillToDrive" ${saveBillChecked ? "checked" : ""}> Save electricity bill to Google Drive when proposal is saved
    </label>
    <span id="iframeBillOcrStatus" class="ocr-status">${queuedBillName ? `Queued: ${queuedBillName}` : ""}</span>
  </div>
  <div id="iframeBillExtractedChips" class="ocr-chips hidden"></div>
</div>
<form id="f" novalidate>
  <div id="singleFields" class="grid ${safeMode === "multi_building" ? "hidden" : ""}">
    <div class="field" data-f="customerName"><label>Customer Name *</label><input id="customerName" type="text" placeholder="e.g. Rahul Sharma"></div>
    <div class="field" data-f="sanctionedLoad"><label>Sanction Load (kW) *</label><input id="sanctionedLoad" type="number" min="0.1" step="0.5"></div>
    <div class="field" data-f="consumerCategory"><label><span>Customer Category *</span><span id="catModeBadge" class="cat-badge res">🏠 Residential</span></label><select id="consumerCategory"><option value="LT-I">LT-I Residential</option><option value="LT-I-GHS">LT-I Group Housing</option><option value="LT-II">LT-II Commercial</option><option value="LT-III">LT-III Industrial</option><option value="LT-AG">LT-AG Agricultural</option><option value="HT-I">HT-I Industrial</option><option value="HT-II">HT-II Commercial</option></select></div>
    <div class="field" data-f="connectionPhase"><label>Phase *</label><select id="connectionPhase"><option value="1-phase">Single Phase</option><option value="3-phase">Three Phase</option></select></div>
    <div class="field" data-f="monthlyUnits"><label>Avg Units / Mo *</label><input id="monthlyUnits" type="number" min="1" step="1" placeholder="e.g. 450"></div>
    <div class="field" data-f="monthlyBill"><label>Monthly Bill (₹) *</label><input id="monthlyBill" type="number" min="1" step="50" placeholder="e.g. 5200"></div>
    <div class="field" data-f="goal"><label>System Preference *</label><select id="goal"><option value="ongrid">On-grid (Max Savings)</option><option value="hybrid">Hybrid (Grid + Battery)</option><option value="offgrid">Off-grid (Independent)</option></select></div>
    <div class="field" data-f="roofArea"><label>Usable Roof Area (sq ft) *</label><input id="roofArea" type="number" min="1" step="10"></div>
    <div class="field" data-f="panelType"><label>Panel Type *</label><select id="panelType"><option value="dcr">DCR Mono PERC / TOPCon</option><option value="nonDcr">Non-DCR Mono PERC</option><option value="dcr_bifacial">DCR Mono Bifacial</option><option value="mono_bifacial">Mono Bifacial</option><option value="dcr_topcon">DCR TOPCon Bifacial</option><option value="topcon_bifacial">TOPCon Bifacial</option><option value="poly">Polycrystalline</option></select></div>
    <div class="field" data-f="subsidyCategory"><label>Subsidy Category *</label><select id="subsidyCategory"><option value="individual">Residential Households</option><option value="ghs">Group Housing Society</option></select></div>
    <div class="field" data-f="panelMake"><label>Panel Make *</label><input id="panelMake" type="text" placeholder="e.g. Adani / Waaree / Sova"></div>
    <div class="field" data-f="panelWp"><label>Panel Watt Peak (Wp) *</label><input id="panelWp" type="number" min="100" max="1000" step="5"></div>
    <div class="field" data-f="panelRate"><label>Panel Rate (₹/Wp) *</label><input id="panelRate" type="number" min="0.1" step="0.1"></div>
    <div class="field" data-f="paymentMode"><label>Loan Option *</label><select id="paymentMode"><option value="upfront">Without Loan</option><option value="loan">With Bank Loan</option></select></div>
    <div class="field hidden" id="loanIntWrap" data-f="loanInterestRate"><label>Bank Interest (% p.a.) *</label><input id="loanInterestRate" type="number" min="0.1" max="30" step="0.1"></div>
    <div class="field hidden" id="loanDpWrap" data-f="loanDownPaymentPct"><label>Upfront Payment (%) *</label><input id="loanDownPaymentPct" type="number" min="0" max="100" step="1"></div>
  </div>
  <div id="bldgFields" class="grid ${safeMode === "multi_building" ? "" : "hidden"}">
    <div class="field" data-f="buildingNameInput" style="grid-column:1/-1"><label>Building / Society Name *</label><input id="buildingNameInput" type="text" placeholder="e.g. Shivaji Heights CHS"></div>
    <div class="field" data-f="buildingAddressInput" style="grid-column:1/-1"><label>Building Address *</label><input id="buildingAddressInput" type="text" placeholder="e.g. Baner, Pune"></div>
    <div class="field" data-f="buildingRoofAreaInput"><label>Usable Roof Area (sq ft) *</label><input id="buildingRoofAreaInput" type="number" min="1" step="10"></div>
    <div class="field" data-f="bPanelMake"><label>Panel Make *</label><input id="bPanelMake" type="text" placeholder="e.g. Sova / Adani"></div>
    <div class="field" data-f="bPanelWp"><label>Panel Watt Peak (Wp) *</label><input id="bPanelWp" type="number" min="100" max="1000" step="5"></div>
    <div class="field" data-f="bPanelRate"><label>Panel Rate (₹/Wp) *</label><input id="bPanelRate" type="number" min="0.1" step="0.1"></div>
  </div>
  <div class="actions">
    <button type="button" class="btn" id="cancelBtn">Cancel</button>
    <button type="submit" class="btn primary">✓ Unlock Project Inputs &amp; Continue →</button>
  </div>
</form>
<script>
const D=${safeJson};let mode="${safeMode}";let scannedConsumerNo="";
Object.keys(D).forEach(k=>{const el=document.getElementById(k);if(el)el.value=D[k];});
document.getElementById("bPanelMake").value=D.panelMake||"";
document.getElementById("bPanelWp").value=D.panelWp||"550";
document.getElementById("bPanelRate").value=D.panelRate||"22";
function isResCat(v){const u=String(v||"").toUpperCase().trim();return u==="LT-I"||u==="LT-I-GHS"||u.includes("RESIDENTIAL")||u.includes("DOMESTIC")||u.includes("GROUP HOUSING");}
function syncCatBadge(){const el=document.getElementById("consumerCategory");const b=document.getElementById("catModeBadge");if(!el||!b)return;const r=isResCat(el.value);b.className="cat-badge "+(r?"res":"ci");b.textContent=r?"🏠 Residential":"🏭 Commercial/Ind.";}
document.getElementById("consumerCategory").addEventListener("change",syncCatBadge);syncCatBadge();
function syncLoan(){const l=document.getElementById("paymentMode").value==="loan";document.getElementById("loanIntWrap").classList.toggle("hidden",!l);document.getElementById("loanDpWrap").classList.toggle("hidden",!l);}
document.getElementById("paymentMode").addEventListener("change",syncLoan);syncLoan();
function setMode(m){mode=m;document.getElementById("mSingle").classList.toggle("active",m==="single");document.getElementById("mBldg").classList.toggle("active",m==="multi_building");document.getElementById("singleFields").classList.toggle("hidden",m!=="single");document.getElementById("bldgFields").classList.toggle("hidden",m!=="multi_building");}
document.getElementById("mSingle").onclick=()=>setMode("single");
document.getElementById("mBldg").onclick=()=>setMode("multi_building");
document.getElementById("cancelBtn").onclick=()=>window.parent.postMessage({type:"dc_energy_essentials_cancel"},"*");
const saveDriveCb=document.getElementById("iframeSaveBillToDrive");
saveDriveCb.addEventListener("change",()=>window.parent.postMessage({type:"dc_energy_essentials_bill_save_toggle",saveToDrive:saveDriveCb.checked},"*"));
function setFieldVal(id,val){if(val===undefined||val===null||val==="")return;const el=document.getElementById(id);if(!el)return;el.value=val;const wrap=el.closest(".field");if(wrap){wrap.classList.remove("missing");wrap.classList.add("ocr-filled");}}
document.getElementById("iframeBillUpload").addEventListener("change",e=>{
  const file=e.target&&e.target.files&&e.target.files[0];
  if(!file)return;
  const statusEl=document.getElementById("iframeBillOcrStatus");
  const btnEl=document.getElementById("iframeBillBtn");
  const chipsEl=document.getElementById("iframeBillExtractedChips");
  statusEl.className="ocr-status";
  statusEl.textContent="⏳ Scanning "+file.name+" (OCR)…";
  btnEl.classList.add("busy");
  if(chipsEl){chipsEl.classList.add("hidden");chipsEl.innerHTML="";}
  window.parent.postMessage({type:"dc_energy_essentials_bill",file,filename:file.name,mimeType:file.type||"application/pdf",sizeBytes:file.size||0,saveToDrive:saveDriveCb.checked,mode},"*");
});
window.addEventListener("message",ev=>{
  const d=ev&&ev.data;if(!d||typeof d!=="object"||d.type!=="dc_energy_essentials_bill_result")return;
  const statusEl=document.getElementById("iframeBillOcrStatus");
  const btnEl=document.getElementById("iframeBillBtn");
  const chipsEl=document.getElementById("iframeBillExtractedChips");
  btnEl.classList.remove("busy");
  if(!d.ok){
    statusEl.className="ocr-status warn";
    statusEl.textContent="⚠ OCR failed ("+(d.error||"fill manually")+") — bill still queued for Drive";
    return;
  }
  const f=d.fields||{};
  if(f.consumerNo)scannedConsumerNo=f.consumerNo;
  if(mode==="multi_building"){
    setFieldVal("buildingNameInput",f.customerName);
    setFieldVal("buildingAddressInput",f.address);
  } else {
    setFieldVal("customerName",f.customerName);
    setFieldVal("sanctionedLoad",f.sanctionedLoad);
    setFieldVal("consumerCategory",f.consumerCategory);
    setFieldVal("connectionPhase",f.connectionPhase);
    setFieldVal("monthlyUnits",f.monthlyUnits);
    setFieldVal("monthlyBill",f.monthlyBill);
    if(f.consumerCategory==="LT-I-GHS")setFieldVal("subsidyCategory","ghs");
    syncCatBadge();
  }
  const banner=document.getElementById("banner");
  if(banner){banner.className="banner";banner.textContent="Bill scanned! Review the green auto-filled fields, complete any remaining (*) items, then continue.";}
  statusEl.className="ocr-status ok";
  statusEl.textContent="✓ Scanned via "+(d.method||"OCR")+" · "+(f.consumerCategory||"LT-I")+" → "+(d.isResidential?"🏠 Residential":"🏭 Commercial/Industrial")+(saveDriveCb.checked?" · Queued for Drive":"");
  if(chipsEl){
    chipsEl.innerHTML="";
    const addChip=(txt,cls)=>{const s=document.createElement("span");s.className="ocr-chip"+(cls?" "+cls:"");s.textContent=txt;chipsEl.appendChild(s);};
    addChip(d.isResidential?"🏠 Residential":"🏭 Commercial/Ind.",d.isResidential?"res":"ci");
    if(f.consumerNo)addChip("Consumer #: "+f.consumerNo);
    if(f.sanctionedLoad)addChip("Load: "+f.sanctionedLoad+" kW");
    if(f.monthlyUnits)addChip("Units: "+f.monthlyUnits+"/mo");
    if(f.monthlyBill)addChip("Bill: ₹"+Number(f.monthlyBill).toLocaleString("en-IN"));
    if(f.connectionPhase)addChip(f.connectionPhase==="3-phase"?"3-Phase":"1-Phase");
    chipsEl.classList.remove("hidden");
  }
});
document.getElementById("f").onsubmit=e=>{
  e.preventDefault();
  document.querySelectorAll(".field.missing").forEach(el=>el.classList.remove("missing"));
  const checks=mode==="multi_building"
    ?[["buildingNameInput",v=>v.trim().length>0],["buildingAddressInput",v=>v.trim().length>0],["buildingRoofAreaInput",v=>Number(v)>0],["bPanelMake",v=>v.trim().length>0],["bPanelWp",v=>Number(v)>0],["bPanelRate",v=>Number(v)>0]]
    :[["customerName",v=>v.trim().length>0],["sanctionedLoad",v=>Number(v)>0],["consumerCategory",v=>v.trim().length>0],["connectionPhase",v=>v.trim().length>0],["monthlyUnits",v=>Number(v)>0],["monthlyBill",v=>Number(v)>0],["goal",v=>v.trim().length>0],["roofArea",v=>Number(v)>0],["panelType",v=>v.trim().length>0],["subsidyCategory",v=>v.trim().length>0],["panelMake",v=>v.trim().length>0],["panelWp",v=>Number(v)>0],["panelRate",v=>Number(v)>0],["paymentMode",v=>v.trim().length>0]];
  if(mode==="single"&&document.getElementById("paymentMode").value==="loan"){
    checks.push(["loanInterestRate",v=>Number(v)>0],["loanDownPaymentPct",v=>v!==""&&Number(v)>=0&&Number(v)<=100]);
  }
  const missing=[];
  checks.forEach(([id,fn])=>{const el=document.getElementById(id);if(!el||!fn(String(el.value||""))){missing.push(id);el?.closest(".field")?.classList.add("missing");}});
  if(missing.length){const b=document.getElementById("banner");b.className="banner error";b.textContent="Please fill "+missing.length+" highlighted required field(s) before continuing.";return;}
  const values={mode,saveBillToDrive:saveDriveCb.checked,consumerNo:scannedConsumerNo};
  if(mode==="multi_building"){
    values.buildingNameInput=document.getElementById("buildingNameInput").value.trim();
    values.buildingAddressInput=document.getElementById("buildingAddressInput").value.trim();
    values.buildingRoofAreaInput=document.getElementById("buildingRoofAreaInput").value;
    values.panelMake=document.getElementById("bPanelMake").value.trim();
    values.panelWp=document.getElementById("bPanelWp").value;
    values.panelRate=document.getElementById("bPanelRate").value;
  } else {
    ["customerName","sanctionedLoad","consumerCategory","connectionPhase","monthlyUnits","monthlyBill","goal","roofArea","panelType","subsidyCategory","panelMake","panelWp","panelRate","paymentMode","loanInterestRate","loanDownPaymentPct"].forEach(id=>{values[id]=document.getElementById(id).value;});
  }
  window.parent.postMessage({type:"dc_energy_essentials_submit",values},"*");
};
</script></body></html>`;
  };

  const closeNewProposalEssentialsIframe = () => {
    const d = $("newProposalIframeDialog");
    if (!d) return;
    if (typeof d.close === "function" && d.open) d.close();
    else { d.removeAttribute("open"); d.style.display = "none"; }
  };

  const openNewProposalEssentialsIframe = (initialMode = state.proposalMode || "single") => {
    const d = $("newProposalIframeDialog");
    const iframe = $("newProposalEssentialsIframe");
    if (!d || !iframe) return;
    iframe.setAttribute("srcdoc", buildNewProposalEssentialsIframeHtml(initialMode));
    if (typeof d.showModal === "function") {
      if (!d.open) d.showModal();
    } else {
      d.setAttribute("open", "");
      d.style.display = "block";
    }
  };

  const processBillForNewProposalEssentials = async (payload = {}) => {
    const file = payload.file;
    const iframe = $("newProposalEssentialsIframe");
    const postResult = (msg) => {
      try {
        if (iframe?.contentWindow?.postMessage) {
          iframe.contentWindow.postMessage({ type: "dc_energy_essentials_bill_result", ...msg }, "*");
        }
      } catch (_) {}
    };
    if (!file) {
      postResult({ ok: false, error: "No file received" });
      return { ok: false, error: "No file received" };
    }
    const saveToDrive = payload.saveToDrive !== false;
    if ($("reqFormSaveBillToDrive")) $("reqFormSaveBillToDrive").checked = saveToDrive;
    const statusEl = $("reqFormBillStatus");
    if (statusEl) {
      statusEl.style.color = "#0369a1";
      statusEl.textContent = "⏳ Scanning electricity bill (OCR)…";
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      pendingNewProposalBill = {
        file,
        dataUrl,
        filename: payload.filename || file.name || "electricity_bill.pdf",
        mimeType: payload.mimeType || file.type || "application/pdf",
        sizeBytes: payload.sizeBytes || file.size || 0,
        saveToDrive,
      };
      const result = await parseMsebBillFile(file);
      state.extractedBill = result;
      applyExtractedBill();
      const rawFields = result?.fields || {};
      const catVal = rawFields.tariffCategory ? mapCategory(rawFields.tariffCategory) : ($("consumerCategory")?.value || "LT-I");
      const isRes = isResidentialMeterCategory(catVal);
      const rawPhase = String(rawFields.connectionPhase || "").toLowerCase();
      const phaseVal = rawPhase
        ? ((rawPhase.includes("3") || rawPhase.includes("three")) ? "3-phase" : "1-phase")
        : "";
      const targetUnits = rawFields.yearlyAvgUnitsKwh || rawFields.unitsConsumedKwh;
      const consumerNo = rawFields.consumerNo || rawFields.consumerNumber || "";
      const mappedFields = {
        customerName: rawFields.name || "",
        address: rawFields.address || "",
        consumerNo,
        sanctionedLoad: rawFields.sanctionedLoadKw ? String(rawFields.sanctionedLoadKw) : "",
        consumerCategory: catVal,
        connectionPhase: phaseVal,
        monthlyUnits: targetUnits ? String(Math.round(targetUnits)) : "",
        monthlyBill: rawFields.billAmountRs ? String(Math.round(rawFields.billAmountRs)) : "",
      };
      if (pendingNewProposalBill) {
        pendingNewProposalBill.consumerCategory = catVal;
        pendingNewProposalBill.consumerNumber = consumerNo;
        pendingNewProposalBill.saveToDrive = saveToDrive;
      }
      if (payload.mode === "multi_building") {
        if (mappedFields.customerName && $("buildingNameInput")) $("buildingNameInput").value = mappedFields.customerName;
        if (mappedFields.address && $("buildingAddressInput")) $("buildingAddressInput").value = mappedFields.address;
      }
      const method = result?.extractionMethod === "gemini-structured" ? "Gemini AI OCR" : "Text Parser";
      if (statusEl) {
        statusEl.style.color = "#047857";
        statusEl.textContent = `✓ Scanned · ${catVal} → ${isRes ? "🏠 Residential" : "🏭 Commercial/Industrial"} · Ready for Drive`;
      }
      showLoadToast(`Bill OCR complete! Auto-selected ${isRes ? "Residential" : "Commercial/Industrial"} (${catVal}).`);
      const out = { ok: true, fields: mappedFields, isResidential: isRes, method };
      postResult(out);
      return out;
    } catch (err) {
      const errMsg = err?.message || "fill manually";
      if (statusEl) {
        statusEl.style.color = "#b45309";
        statusEl.textContent = `⚠ OCR failed (${errMsg}) — bill still queued for Drive`;
      }
      const out = { ok: false, error: errMsg };
      postResult(out);
      return out;
    }
  };

  const applyProposalEssentialsFromIframe = (values = {}) => {
    if (values.saveBillToDrive !== undefined) {
      const saveFlag = Boolean(values.saveBillToDrive);
      if ($("reqFormSaveBillToDrive")) $("reqFormSaveBillToDrive").checked = saveFlag;
      if (pendingNewProposalBill) pendingNewProposalBill.saveToDrive = saveFlag;
    }
    if (values.consumerNo && pendingNewProposalBill && !pendingNewProposalBill.consumerNumber) {
      pendingNewProposalBill.consumerNumber = String(values.consumerNo).trim();
    }
    const isBldg = values.mode === "multi_building";
    if (isBldg) {
      if (!String(values.buildingNameInput || "").trim() || !String(values.buildingAddressInput || "").trim() || !(Number(values.buildingRoofAreaInput) > 0)) {
        return false;
      }
      if ($("buildingNameInput")) $("buildingNameInput").value = values.buildingNameInput;
      if ($("buildingAddressInput")) $("buildingAddressInput").value = values.buildingAddressInput;
      if ($("buildingRoofAreaInput")) $("buildingRoofAreaInput").value = values.buildingRoofAreaInput;
      if ($("panelMake") && values.panelMake) $("panelMake").value = values.panelMake;
      if ($("buildingPanelMakeInput") && values.panelMake) $("buildingPanelMakeInput").value = values.panelMake;
      if ($("panelWp") && values.panelWp) $("panelWp").value = values.panelWp;
      if ($("ratesPanelWp") && values.panelWp) $("ratesPanelWp").value = values.panelWp;
      if ($("buildingPanelWpInput") && values.panelWp) $("buildingPanelWpInput").value = values.panelWp;
      if ($("panelRate") && values.panelRate) $("panelRate").value = values.panelRate;
      if ($("buildingPanelRateInput") && values.panelRate) $("buildingPanelRateInput").value = values.panelRate;
      state.proposalEssentialsUnlocked = true;
      closeNewProposalEssentialsIframe();
      setProposalMode("multi_building");
      updateBuildingStudio({ forceSyncFromLeft: true });
      switchWorkspaceTab("building");
    } else {
      if (!String(values.customerName || "").trim() || !(Number(values.monthlyUnits) > 0) || !(Number(values.monthlyBill) > 0) || !(Number(values.sanctionedLoad) > 0)) {
        return false;
      }
      ["customerName","sanctionedLoad","consumerCategory","connectionPhase","monthlyUnits","monthlyBill","goal","roofArea","panelType","subsidyCategory","panelMake","panelWp","panelRate","paymentMode","loanInterestRate","loanDownPaymentPct"].forEach((id) => {
        if (values[id] !== undefined && $(id)) $(id).value = values[id];
      });
      if ($("ratesPanelWp") && values.panelWp) $("ratesPanelWp").value = values.panelWp;
      if ($("internalCustomerName") && values.customerName) $("internalCustomerName").value = values.customerName;
      state.proposalEssentialsUnlocked = true;
      closeNewProposalEssentialsIframe();
      if (state.proposalMode !== "single") setProposalMode("single");
      switchWorkspaceTab("sizing");
      render();
    }
    updateRequiredFieldsHighlights();
    if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    return true;
  };

  const startNewProposalFlow = () => {
    createNewProposal();
    openNewProposalEssentialsIframe(state.proposalMode || "single");
  };

  $("newProposalIframeCloseBtn")?.addEventListener("click", closeNewProposalEssentialsIframe);
  window.addEventListener("message", (event) => {
    const data = event?.data;
    if (!data || typeof data !== "object") return;
    if (data.type === "dc_energy_essentials_cancel") {
      closeNewProposalEssentialsIframe();
    } else if (data.type === "dc_energy_essentials_submit" && data.values) {
      applyProposalEssentialsFromIframe(data.values);
    } else if (data.type === "dc_energy_essentials_bill") {
      processBillForNewProposalEssentials(data);
    } else if (data.type === "dc_energy_essentials_bill_save_toggle") {
      const saveFlag = Boolean(data.saveToDrive);
      if ($("reqFormSaveBillToDrive")) $("reqFormSaveBillToDrive").checked = saveFlag;
      if (pendingNewProposalBill) pendingNewProposalBill.saveToDrive = saveFlag;
    }
  });

  if (typeof window !== "undefined") {
    window.openNewProposalEssentialsIframe = openNewProposalEssentialsIframe;
    window.applyProposalEssentialsFromIframe = applyProposalEssentialsFromIframe;
    window.processBillForNewProposalEssentials = processBillForNewProposalEssentials;
    window.startNewProposalFlow = startNewProposalFlow;
  }

  // New Proposal buttons
  const handleNewProposal = () => startNewProposalFlow();
  $("newProposalBtn")?.addEventListener("click", handleNewProposal);
  $("sidebarNewProposalBtn")?.addEventListener("click", handleNewProposal);
  $("proposalTabNewProposalBtn")?.addEventListener("click", handleNewProposal);
  $("modalNewProposalBtn")?.addEventListener("click", handleNewProposal);

  // Proposal Serial Number two-way sync
  $("sidebarProposalSerialNo")?.addEventListener("input", (e) => {
    const val = e.target.value;
    if ($("proposalSerialNo")) $("proposalSerialNo").value = val;
    state.currentProposalSerialNo = val;
    updateProposalStatusBadge("modified", val);
  });
  $("proposalSerialNo")?.addEventListener("input", (e) => {
    const val = e.target.value;
    if ($("sidebarProposalSerialNo")) $("sidebarProposalSerialNo").value = val;
    state.currentProposalSerialNo = val;
    updateProposalStatusBadge("modified", val);
  });

  // Change Customer / Clone Proposal Modal Triggers
  $("cloneProposalBtn")?.addEventListener("click", () => openChangeCustomerModal());
  $("sidebarCloneProposalBtn")?.addEventListener("click", () => openChangeCustomerModal());
  $("quickChangeCustomerBtn")?.addEventListener("click", () => openChangeCustomerModal());

  $("closeChangeCustomerModal")?.addEventListener("click", closeChangeCustomerModal);
  $("changeCustomerModal")?.addEventListener("click", (e) => {
    if (e.target === $("changeCustomerModal")) closeChangeCustomerModal();
  });

  $("modalSaveAsNewCustomerBtn")?.addEventListener("click", () => {
    const name = $("modalCustomerName")?.value.trim();
    if (!name) {
      alert("Please enter a customer name.");
      return;
    }
    const mobile = $("modalMobileNumber")?.value.trim() || "";
    const email = $("modalEmailAddress")?.value.trim() || "";
    const address = $("modalCustomerAddress")?.value.trim() || "";
    cloneProposalForCustomer(name, mobile, email, address);
    closeChangeCustomerModal();
  });

  $("modalUpdateCustomerOnlyBtn")?.addEventListener("click", () => {
    const name = $("modalCustomerName")?.value.trim();
    if (!name) {
      alert("Please enter a customer name.");
      return;
    }
    const mobile = $("modalMobileNumber")?.value.trim() || "";
    const email = $("modalEmailAddress")?.value.trim() || "";
    const address = $("modalCustomerAddress")?.value.trim() || "";
    if ($("customerName")) $("customerName").value = name;
    if ($("internalCustomerName")) $("internalCustomerName").value = name;
    if ($("mobileNumber")) $("mobileNumber").value = mobile;
    if ($("internalMobileNumber")) $("internalMobileNumber").value = mobile;
    if ($("emailAddress")) $("emailAddress").value = email;
    if ($("internalEmailAddress")) $("internalEmailAddress").value = email;
    if ($("customerAddress")) $("customerAddress").value = address;
    if ($("proposalToCustomerName")) $("proposalToCustomerName").textContent = name;
    if ($("proposalToCustomerPhone")) $("proposalToCustomerPhone").textContent = mobile || "—";
    if ($("proposalToCustomerAddress")) $("proposalToCustomerAddress").textContent = address || "Pune, Maharashtra";

    const isBuilding = state.proposalMode === "multi_building" || state.proposalScope === "building";
    if (isBuilding || state.buildingConfig || state.buildingData) {
      if (state.buildingConfig) {
        state.buildingConfig.buildingName = name;
        if (address) state.buildingConfig.buildingAddress = address;
      }
      if (state.buildingData) {
        state.buildingData.buildingName = name;
        if (address) state.buildingData.buildingAddress = address;
      }
      if ($("buildingNameInput")) $("buildingNameInput").value = name;
      if (address && $("buildingAddressInput")) $("buildingAddressInput").value = address;
    }

    if (state.currentProposalId || state.currentServerId) {
      saveProposalData();
    } else {
      updateProposalStatusBadge("modified", state.currentProposalSerialNo || $("proposalSerialNo")?.value || "");
    }
    render();
    closeChangeCustomerModal();
  });

  const handleOpenLoadModal = () => {
    const modal = $("loadProposalModal");
    if (modal) {
      modal.style.display = "flex";
      searchProposals("");
    }
  };
  $("openLoadProposalModalButton")?.addEventListener("click", handleOpenLoadModal);
  $("proposalTabOpenLoadModalBtn")?.addEventListener("click", handleOpenLoadModal);

  $("closeLoadProposalModal")?.addEventListener("click", () => {
    const modal = $("loadProposalModal");
    if (modal) modal.style.display = "none";
  });

  $("searchProposalBtn")?.addEventListener("click", () => {
    const query = $("searchProposalInput")?.value || "";
    searchProposals(query);
  });

  $("searchProposalInput")?.addEventListener("keyup", (e) => {
    if (e.key === "Enter") {
      searchProposals(e.target.value);
    }
  });

  $("importJsonProposalBtn")?.addEventListener("click", () => {
    $("loadProposalFileInput")?.click();
  });

  $("loadProposalFileInput")?.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) {
      window.importProposalJSONFile(file);
      e.target.value = "";
    }
  });

  $("exportJsonProposalBtn")?.addEventListener("click", () => {
    window.exportCurrentProposalJSON();
  });

  function getRequiredProposalFieldDefs() {
  const isBuilding = state.proposalMode === "multi_building";
  if (isBuilding) {
    return [
      { id: "buildingNameInput", label: "Building / Society Name", type: "text", required: true, check: (v) => String(v || "").trim().length > 0, msg: "Enter society / building name" },
      { id: "buildingAddressInput", label: "Building Address", type: "text", required: true, check: (v) => String(v || "").trim().length > 0, msg: "Enter building address" },
      { id: "buildingRoofAreaInput", label: "Usable Roof Area (sq ft)", type: "number", min: 1, step: 10, required: true, check: (v) => Number(v) > 0, msg: "Must be greater than 0" },
      { id: "buildingPanelMakeInput", label: "Panel Make", type: "text", required: true, check: (v) => String(v || "").trim().length > 0, msg: "Enter panel make / brand" },
      { id: "buildingPanelWpInput", label: "Panel Watt Peak (Wp)", type: "number", min: 100, max: 1000, step: 5, required: true, check: (v) => Number(v) > 0, msg: "Must be greater than 0" },
      { id: "buildingPanelRateInput", label: "Panel Rate (₹/Wp)", type: "number", min: 0.1, step: 0.1, required: true, check: (v) => Number(v) > 0, msg: "Must be greater than 0" },
    ];
  }
  const defs = [
    { id: "customerName", label: "Customer Name", type: "text", required: true, check: (v) => String(v || "").trim().length > 0, msg: "Enter customer name" },
    { id: "sanctionedLoad", label: "Sanction Load (kW)", type: "number", min: 0.1, step: 0.5, required: true, check: (v) => Number(v) > 0, msg: "Must be greater than 0" },
    { id: "consumerCategory", label: "Customer Category", type: "select", required: true, check: (v) => String(v || "").trim().length > 0, msg: "Select consumer category" },
    { id: "connectionPhase", label: "Phase", type: "select", required: true, check: (v) => String(v || "").trim().length > 0, msg: "Select phase" },
    { id: "monthlyUnits", label: "Avg Units / Mo", type: "number", min: 1, step: 1, required: true, check: (v) => Number(v) > 0, msg: "Must be greater than 0" },
    { id: "monthlyBill", label: "Monthly Bill (₹)", type: "number", min: 1, step: 50, required: true, check: (v) => Number(v) > 0, msg: "Must be greater than 0" },
    { id: "goal", label: "System Preference", type: "select", required: true, check: (v) => String(v || "").trim().length > 0, msg: "Select system preference" },
    { id: "roofArea", label: "Usable Roof Area (sq ft)", type: "number", min: 1, step: 10, required: true, check: (v) => Number(v) > 0, msg: "Must be greater than 0" },
    { id: "panelType", label: "Panel Type", type: "select", required: true, check: (v) => String(v || "").trim().length > 0, msg: "Select panel type" },
    { id: "panelMake", label: "Panel Make", type: "text", required: true, check: (v) => String(v || "").trim().length > 0, msg: "Enter panel make" },
    { id: "panelWp", label: "Panel Watt Peak (Wp)", type: "number", min: 100, max: 1000, step: 5, required: true, check: (v) => Number(v) > 0, msg: "Must be greater than 0" },
    { id: "panelRate", label: "Panel Rate (₹/Wp)", type: "number", min: 0.1, step: 0.1, required: true, check: (v) => Number(v) > 0, msg: "Must be greater than 0" },
    { id: "paymentMode", label: "Loan Option", type: "select", required: true, check: (v) => String(v || "").trim().length > 0, msg: "Select loan option" },
  ];
  const subContainer = $("subsidyCategoryContainer");
  if (!subContainer || !subContainer.classList.contains("hidden")) {
    defs.splice(9, 0, { id: "subsidyCategory", label: "Subsidy Category", type: "select", required: true, check: (v) => String(v || "").trim().length > 0, msg: "Select subsidy category" });
  }
  const activePayMode = $("paymentMode")?.value || "upfront";
  if (activePayMode === "loan") {
    defs.push(
      { id: "loanInterestRate", label: "Bank Interest (% p.a.)", type: "number", min: 0.1, max: 30, step: 0.1, required: true, check: (v) => Number(v) > 0, msg: "Enter valid interest rate" },
      { id: "loanDownPaymentPct", label: "Upfront Payment (%)", type: "number", min: 0, max: 100, step: 1, required: true, check: (v) => v !== "" && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 100, msg: "Must be 0–100%" },
    );
  }
  return defs;
}

function validateRequiredProposalFields() {
  const isBuilding = state.proposalMode === "multi_building";
  const defs = getRequiredProposalFieldDefs();
  const items = defs.map((d) => {
    const el = $(d.id);
    const val = el ? el.value : "";
    const ok = Boolean(el && d.check(val));
    return { ...d, value: val, valid: ok };
  });
  const missingFields = items.filter((it) => !it.valid);

  let invalidFlats = [];
  if (isBuilding) {
    const flats = Array.isArray(state.buildingFlats) ? state.buildingFlats : [];
    invalidFlats = flats.filter((f) =>
      !String(f.flatNo || "").trim() ||
      !String(f.customerName || "").trim() ||
      !(Number(f.sanctionedLoad) > 0) ||
      !(Number(f.monthlyUnits) > 0) ||
      !(Number(f.monthlyBill) > 0)
    );
  }

  const valid = missingFields.length === 0 && invalidFlats.length === 0 && (!isBuilding || (Array.isArray(state.buildingFlats) && state.buildingFlats.length > 0));
  return { valid, isBuilding, items, missingFields, invalidFlats };
}

function updateRequiredFieldsHighlights() {
  const result = validateRequiredProposalFields();
  // Highlight individual required fields in sidebar / building studio
  result.items.forEach((it) => {
    const el = $(it.id);
    const fieldLabel = el?.closest ? el.closest(".field") : null;
    if (!fieldLabel) return;
    fieldLabel.classList.toggle("req-field-missing", !it.valid);
    fieldLabel.classList.toggle("req-field-valid", it.valid);
  });

  // Update live status bar at top of Required Fields card
  const statusBar = $("requiredItemsStatusBar");
  const badge = $("requiredItemsCountBadge");
  if (statusBar) {
    const totalCount = result.items.length + (result.isBuilding && result.invalidFlats.length > 0 ? 1 : 0);
    const missingCount = result.missingFields.length + (result.invalidFlats.length > 0 ? 1 : 0);
    const filledCount = Math.max(0, totalCount - missingCount);
    if (result.valid) {
      statusBar.classList.remove("missing");
      const firstSpan = statusBar.querySelector("span");
      if (firstSpan) firstSpan.textContent = "✓ All required items filled — Ready";
      if (badge) badge.textContent = `${filledCount}/${totalCount}`;
    } else {
      statusBar.classList.add("missing");
      const firstSpan = statusBar.querySelector("span");
      if (firstSpan) firstSpan.textContent = `⚠ ${missingCount} required item${missingCount > 1 ? "s" : ""} missing`;
      if (badge) badge.textContent = `${filledCount}/${totalCount}`;
    }
  }
  return result;
}

let pendingRequiredFormCallback = null;

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const ReaderCtor = (typeof window !== "undefined" && window.FileReader)
      ? window.FileReader
      : (typeof FileReader !== "undefined" ? FileReader : null);
    if (!ReaderCtor) {
      reject(new Error("FileReader is not available."));
      return;
    }
    const reader = new ReaderCtor();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image."));
    img.src = src;
  });
}

async function compressDataUrlImage(dataUrl, maxDim = 680, quality = 0.72) {
  const img = await loadImageElement(dataUrl);
  const w0 = img.naturalWidth || img.width || 600;
  const h0 = img.naturalHeight || img.height || 400;
  const scale = Math.min(1, maxDim / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * scale));
  const h = Math.max(1, Math.round(h0 * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return {
    dataUrl: canvas.toDataURL("image/jpeg", quality),
    width: w,
    height: h,
  };
}

let pdfJsLoadPromise = null;
function loadPdfJsForRendering() {
  if (typeof window === "undefined") return Promise.reject(new Error("Browser required for PDF rendering."));
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (pdfJsLoadPromise) return pdfJsLoadPromise;
  pdfJsLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
    script.onload = () => {
      if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
        resolve(window.pdfjsLib);
      } else {
        reject(new Error("PDF.js failed to initialize."));
      }
    };
    script.onerror = () => reject(new Error("Could not load PDF.js renderer."));
    document.head.appendChild(script);
  });
  return pdfJsLoadPromise;
}

async function rasterizePdfToCompactJpeg(source, maxDim = 680, quality = 0.7) {
  const pdfjs = await loadPdfJsForRendering();
  let loadingArg;
  if (typeof source === "string" && source.startsWith("data:")) {
    const b64 = source.split(",")[1] || "";
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    loadingArg = { data: bytes };
  } else {
    loadingArg = source;
  }
  const pdf = await pdfjs.getDocument(loadingArg).promise;
  const page = await pdf.getPage(1);
  const vp1 = page.getViewport({ scale: 1 });
  const scale = Math.min(2.0, maxDim / Math.max(vp1.width, vp1.height));
  const vp = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(vp.width));
  canvas.height = Math.max(1, Math.round(vp.height));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return {
    dataUrl: canvas.toDataURL("image/jpeg", quality),
    width: canvas.width,
    height: canvas.height,
  };
}

async function prepareAadhaarAssetFromSource(src, mimeType = "") {
  if (!src) return null;
  const isPdf = String(mimeType || "").toLowerCase().includes("pdf") ||
    /^data:application\/pdf/i.test(String(src)) ||
    /\.pdf(\?|$)/i.test(String(src));
  if (isPdf) {
    return rasterizePdfToCompactJpeg(src, 640, 0.68);
  }
  return compressDataUrlImage(src, 640, 0.68);
}

async function uploadPendingElectricityBillToDrive({
  leadId,
  proposalSerialNo,
  customerName,
  mobileNumber,
  consumerCategory,
  consumerNumber,
}) {
  if (!pendingNewProposalBill || !leadId) return false;
  if (pendingNewProposalBill.saveToDrive === false) return false;
  const saveChecked = $("reqFormSaveBillToDrive") ? Boolean($("reqFormSaveBillToDrive").checked) : true;
  if (!saveChecked) return false;
  const isRes = isResidentialMeterCategory(consumerCategory);
  let dataUrl = pendingNewProposalBill.dataUrl;
  let mimeType = pendingNewProposalBill.mimeType || "application/pdf";
  let filename = pendingNewProposalBill.filename || "electricity_bill.pdf";

  // Ensure strict <= 1 MB cap (auto-compress images when larger)
  const approxBytes = Math.floor(((dataUrl.split(",")[1] || "").length * 3) / 4);
  if (approxBytes > 1000 * 1024 && mimeType.startsWith("image/")) {
    try {
      const comp = await compressDataUrlImage(dataUrl, 1100, 0.72);
      dataUrl = comp.dataUrl;
      mimeType = "image/jpeg";
      filename = filename.replace(/\.[^.]+$/, ".jpg");
    } catch (_) {}
  }

  // Ensure document link exists first
  await fetch("/api/documents", {
    method: "POST",
    headers: getVendorAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      action: "open_site",
      leadId,
      flatKey: "MAIN",
      flatLabel: "Primary Site",
      customerName: customerName || "Customer",
      consumerNumber: consumerNumber || "",
      phone: mobileNumber || "",
      proposalSerialNo: proposalSerialNo || "",
      isSubsidy: isRes,
      docMode: isRes ? "residential" : "commercial",
    }),
  }).catch(() => {});

  const upRes = await fetch("/api/documents", {
    method: "POST",
    headers: getVendorAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      action: "upload",
      leadId,
      flatKey: "MAIN",
      docCode: "electricity_bill",
      filename,
      mimeType,
      fileBase64: dataUrl,
      customerName: customerName || "Customer",
      consumerNumber: consumerNumber || "",
      proposalSerialNo: proposalSerialNo || "",
      isSubsidy: isRes,
      docMode: isRes ? "residential" : "commercial",
    }),
  });
  const json = await upRes.json().catch(() => ({}));
  if (upRes.ok && json.success) {
    pendingNewProposalBill = null;
    if ($("reqFormBillStatus")) $("reqFormBillStatus").textContent = "";
    showLoadToast(`✓ Electricity bill saved to Google Drive (${isRes ? "Residential" : "Commercial/Industrial"})!`);
    return true;
  }
  showLoadToast(`⚠ Proposal saved, but bill upload skipped: ${json.error || `HTTP ${upRes.status}`}`);
  return false;
}

function renderRequiredFormModalFields(validation) {
  const grid = $("requiredProposalFormGrid");
  const banner = $("requiredProposalFormBanner");
  const flatsWarn = $("requiredProposalFlatsWarning");
  const goToFlatsBtn = $("reqFormGoToFlatsBtn");
  if (!grid) return;

  const missingCount = validation.missingFields.length;
  if (banner) {
    if (validation.valid) {
      banner.style.borderColor = "#86efac";
      banner.style.background = "#f0fdf4";
      banner.style.color = "#166534";
      banner.textContent = "✓ All required items are complete! Click below to continue to the proposal.";
    } else {
      banner.style.borderColor = "#fca5a5";
      banner.style.background = "#fef2f2";
      banner.style.color = "#991b1b";
      const flatMsg = validation.invalidFlats.length > 0 ? ` and ${validation.invalidFlats.length} resident flat row(s)` : "";
      banner.textContent = `Cannot make proposal yet: ${missingCount} required field(s)${flatMsg} missing or invalid. Please fill all highlighted items below.`;
    }
  }

  grid.innerHTML = validation.items.map((it) => {
    const srcEl = $(it.id);
    const cls = it.valid ? "valid" : "missing";
    const statusPill = it.valid
      ? `<span style="font-size: 9.5px; color: #166534; background: #dcfce7; padding: 1px 5px; border-radius: 999px;">✓ Filled</span>`
      : `<span style="font-size: 9.5px; color: #991b1b; background: #fee2e2; padding: 1px 5px; border-radius: 999px;">* Required</span>`;

    let controlHtml = "";
    if (it.type === "select" && srcEl && srcEl.options) {
      const opts = Array.from(srcEl.options).map((o) =>
        `<option value="${escapeHtml(o.value)}"${o.value === it.value ? " selected" : ""}>${escapeHtml(o.textContent || o.value)}</option>`
      ).join("");
      controlHtml = `<select data-req-field-id="${escapeHtml(it.id)}">${opts}</select>`;
    } else {
      const inputType = it.type === "number" ? "number" : "text";
      const extraAttrs = it.type === "number"
        ? ` min="${it.min ?? 0}"${it.max !== undefined ? ` max="${it.max}"` : ""} step="${it.step ?? "any"}"`
        : "";
      controlHtml = `<input type="${inputType}" data-req-field-id="${escapeHtml(it.id)}" value="${escapeHtml(it.value || "")}" placeholder="${escapeHtml(it.msg)}"${extraAttrs}>`;
    }

    return `
      <div class="req-form-item-card ${cls}" data-req-card-id="${escapeHtml(it.id)}">
        <label><span>${escapeHtml(it.label)} *</span>${statusPill}</label>
        ${controlHtml}
        ${!it.valid ? `<div style="font-size: 10px; color: #b91c1c;">${escapeHtml(it.msg)}</div>` : ""}
      </div>`;
  }).join("");

  if (flatsWarn && goToFlatsBtn) {
    if (validation.isBuilding && validation.invalidFlats.length > 0) {
      flatsWarn.style.display = "block";
      goToFlatsBtn.style.display = "inline-flex";
      const sample = validation.invalidFlats.slice(0, 5).map((f) => f.flatNo || "Unnamed").join(", ");
      flatsWarn.textContent = `⚠ ${validation.invalidFlats.length} resident flat(s) missing compulsory details (Flat No, Name, Sanction Load, Units, Bill): ${sample}${validation.invalidFlats.length > 5 ? "..." : ""}`;
    } else {
      flatsWarn.style.display = "none";
      goToFlatsBtn.style.display = "none";
    }
  }
}

function closeRequiredProposalFormDialog() {
  pendingRequiredFormCallback = null;
  const dialog = $("requiredProposalFormDialog");
  if (!dialog) return;
  if (typeof dialog.close === "function" && dialog.open) {
    dialog.close();
  } else {
    dialog.removeAttribute("open");
    dialog.style.display = "none";
  }
}

function openRequiredProposalFormDialog(validation, onComplete) {
  const dialog = $("requiredProposalFormDialog");
  if (!dialog) {
    alert(`Cannot make proposal: please fill all required items (${validation.missingFields.map((m) => m.label).join(", ")}).`);
    return;
  }
  pendingRequiredFormCallback = onComplete || null;
  renderRequiredFormModalFields(validation);
  if (typeof dialog.showModal === "function") {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute("open", "");
    dialog.style.display = "block";
  }
  const firstMissing = dialog.querySelector(".req-form-item-card.missing input, .req-form-item-card.missing select");
  if (firstMissing && typeof firstMissing.focus === "function") firstMissing.focus();
}

if (typeof window !== "undefined") {
  window.validateRequiredProposalFields = validateRequiredProposalFields;
  window.updateRequiredFieldsHighlights = updateRequiredFieldsHighlights;
}

const handleOpenPdfProposal = () => {
    const isBuilding = state.proposalMode === "multi_building";
    if (isBuilding && !state.buildingData) {
      updateBuildingStudio();
    }

    // Hard Gate: Required Proposal Items Form must be complete before making a proposal
    const reqCheck = updateRequiredFieldsHighlights();
    if (!reqCheck.valid) {
      openRequiredProposalFormDialog(reqCheck, () => handleOpenPdfProposal());
      return;
    }

    if (state.estimates || isBuilding) {
      // Validate compulsory multi-meter fields before generating PDF
      if (!isBuilding && state.meteringMode === "multi" && state.meters.length > 0) {
        const invalidMeters = state.meters.filter(m => !m.consumerNumber?.trim() || !m.label?.trim() || !(Number(m.sanctionedLoad) > 0));
        if (invalidMeters.length > 0) {
          alert(`Cannot generate proposal: ${invalidMeters.length} flat/meter(s) are missing compulsory details.\n\nEvery meter must have at minimum:\n1. Consumer Number\n2. Consumer Name / Flat Identifier\n3. Sanctioned Load (kW)\n\nPlease complete these in the Multi-Meter panel before downloading.`);
          const warningEl = $("mmCompulsoryWarning");
          if (warningEl) {
            warningEl.style.display = "block";
            warningEl.scrollIntoView({ behavior: "smooth", block: "center" });
          }
          return;
        }
      }

      const { est, selectedOption, hideFlags } = buildCurrentProposalPdfPayload();

      // Open Sample View before printing/downloading
      openPdfSampleView(est, selectedOption, hideFlags);
    } else {
      alert("Please calculate an estimate first before viewing or downloading the proposal.");
    }
  };

  $("downloadProposalButtonInternal")?.addEventListener("click", handleOpenPdfProposal);
  $("downloadProposalButton")?.addEventListener("click", handleOpenPdfProposal);
  if ($("openSampleViewBtn")) {
    $("openSampleViewBtn").dataset.boundByApp = "1";
    $("openSampleViewBtn").addEventListener("click", handleOpenPdfProposal);
  }
  $("ribbonDownloadPdfBtn")?.addEventListener("click", handleOpenPdfProposal);

  // Required Proposal Form Dialog listeners
  $("reqFormCancelBtn")?.addEventListener("click", closeRequiredProposalFormDialog);
  $("reqFormGoToFlatsBtn")?.addEventListener("click", () => {
    closeRequiredProposalFormDialog();
    if (typeof switchWorkspaceTab === "function") switchWorkspaceTab("building");
  });
  $("reqFormBillInput")?.addEventListener("change", async (e) => {
    const file = e.target?.files?.[0];
    if (!file) return;
    const statusEl = $("reqFormBillStatus");
    if (statusEl) {
      statusEl.style.color = "#0369a1";
      statusEl.textContent = "⏳ Scanning electricity bill (OCR)…";
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      pendingNewProposalBill = {
        file,
        dataUrl,
        filename: file.name || "electricity_bill.pdf",
        mimeType: file.type || "application/pdf",
        sizeBytes: file.size || 0,
      };
      const result = await parseMsebBillFile(file);
      state.extractedBill = result;
      applyExtractedBill();
      const catVal = $("consumerCategory")?.value || "LT-I";
      const isRes = isResidentialMeterCategory(catVal);
      if (pendingNewProposalBill) {
        pendingNewProposalBill.consumerCategory = catVal;
        pendingNewProposalBill.consumerNumber = result?.fields?.consumerNo || result?.fields?.consumerNumber || "";
      }
      renderRequiredFormModalFields(updateRequiredFieldsHighlights());
      if (statusEl) {
        statusEl.style.color = "#047857";
        statusEl.textContent = `✓ Scanned · ${catVal} → ${isRes ? "🏠 Residential" : "🏭 Commercial/Industrial"} · Ready for Drive`;
      }
      showLoadToast(`Bill OCR complete! Auto-selected ${isRes ? "Residential" : "Commercial/Industrial"} (${catVal}).`);
    } catch (err) {
      if (statusEl) {
        statusEl.style.color = "#b45309";
        statusEl.textContent = `⚠ OCR failed (${err?.message || "fill manually"}) — bill still queued for Drive`;
      }
    }
  });
  $("reqFormSubmitBtn")?.addEventListener("click", () => {
    const EventCtor = (typeof window !== "undefined" && window.Event) ? window.Event : Event;
    const grid = $("requiredProposalFormGrid");
    if (grid) {
      grid.querySelectorAll("[data-req-field-id]").forEach((ctrl) => {
        const fid = ctrl.getAttribute("data-req-field-id");
        const target = $(fid);
        if (target && target.value !== ctrl.value) {
          target.value = ctrl.value;
          try {
            target.dispatchEvent(new EventCtor("input", { bubbles: true }));
            target.dispatchEvent(new EventCtor("change", { bubbles: true }));
          } catch (_) {}
        }
      });
    }
    if (state.proposalMode === "multi_building") {
      updateBuildingStudio({ forceSyncFromLeft: true });
    } else {
      render();
    }
    const recheck = updateRequiredFieldsHighlights();
    if (!recheck.valid) {
      renderRequiredFormModalFields(recheck);
      return;
    }
    const cb = pendingRequiredFormCallback;
    closeRequiredProposalFormDialog();
    if (typeof cb === "function") cb();
  });

  // Instant live highlighting on every required input (no debounce lag)
  [
    "customerName", "sanctionedLoad", "consumerCategory", "connectionPhase",
    "monthlyUnits", "monthlyBill", "goal", "roofArea", "panelType",
    "subsidyCategory", "panelMake", "panelWp", "panelRate", "paymentMode",
    "loanInterestRate", "loanDownPaymentPct",
    "buildingNameInput", "buildingAddressInput", "buildingRoofAreaInput",
    "buildingPanelMakeInput", "buildingPanelWpInput", "buildingPanelRateInput",
  ].forEach((fid) => {
    $(fid)?.addEventListener("input", () => updateRequiredFieldsHighlights());
    $(fid)?.addEventListener("change", () => updateRequiredFieldsHighlights());
  });
  updateRequiredFieldsHighlights();

  // Separate Individual Proposals (Single-Customer Format) Export Modal wiring
  const getCurrentBaseHideFlagsForFlat = () => ({
    hidePayback: $("hidePayback")?.checked || false,
    hideAreaFit: $("hideAreaFit")?.checked || false,
    hideSubsidy: $("hideSubsidy")?.checked || false,
    hideCost: $("hideCost")?.checked || false,
    hideFinancing: $("hideFinancing")?.checked || false,
    hideBankDetails: Boolean($("hideBankDetails")?.checked),
    hideDcLogo: Boolean($("hideDcLogo")?.checked),
    hideOtherPanelCategories: Boolean($("hideOtherPanelCategories")?.checked),
    showFinancialBreakup: Boolean($("showFinancialBreakup")?.checked),
    partnerCompany: getActivePartnerCompany(),
    panelMake: $("panelMake")?.value || state.buildingConfig?.panelMake || "",
    solarInstalled: $("solarInstalled")?.checked || false,
    proposalSerialNo: $("proposalSerialNo")?.value || getNextProposalSerialNo(),
    saveEnergyCharges: $("saveEnergyCharges")?.checked !== false,
    saveElectricityDuty: $("saveElectricityDuty")?.checked !== false,
    saveWheelingFac: $("saveWheelingFac")?.checked !== false,
    saveTodRebate: $("saveTodRebate")?.checked !== false,
  });

  const updateSepPropsCount = () => {
    const body = $("sepPropsTableBody");
    const countEl = $("sepPropsCountText");
    const dlBtn = $("downloadSelectedSeparateProposalsBtn");
    if (!body) return;
    const allCbs = Array.from(body.querySelectorAll(".sep-prop-cb"));
    const selCbs = allCbs.filter((cb) => cb.checked);
    if (countEl) countEl.textContent = `${selCbs.length} of ${allCbs.length} flat(s) selected`;
    if (dlBtn) {
      dlBtn.disabled = selCbs.length === 0;
      dlBtn.textContent = `↓ Download Selected (${selCbs.length} Separate PDF${selCbs.length === 1 ? "" : "s"})`;
    }
  };

  const renderSepPropsModal = () => {
    const body = $("sepPropsTableBody");
    const progressEl = $("sepPropsProgressText");
    if (progressEl) progressEl.textContent = "";
    if (!body) return;
    const bData = state.buildingData;
    const flats = Array.isArray(bData?.flatLedger) ? bData.flatLedger : [];
    body.innerHTML = flats.map((f, idx) => `
      <tr style="border-bottom: 1px solid #e2e8f0; background: ${idx % 2 === 0 ? "#ffffff" : "#f8fafc"};">
        <td style="padding: 5px 8px; text-align: center;"><input type="checkbox" class="sep-prop-cb" data-flat-idx="${idx}" checked></td>
        <td style="padding: 5px 8px; font-weight: 700;">${escapeHtml(f.flatNo || `${idx + 1}`)}</td>
        <td style="padding: 5px 8px;">${escapeHtml(f.customerName || "Resident")}</td>
        <td style="padding: 5px 8px; text-align: right;">${Number(f.allocatedKw || 0).toFixed(2)} kWp (${f.panels || 0})</td>
        <td style="padding: 5px 8px; font-size: 10.5px; color: #334155;">${escapeHtml(f.inverterModel || "Inverter")}</td>
        <td style="padding: 5px 8px; text-align: right; font-weight: 600;">₹${Math.round(Number(f.grossCost) || 0).toLocaleString("en-IN")}</td>
        <td style="padding: 5px 8px; text-align: right; color: #15803d;">₹${Math.round(Number(f.subsidy) || 0).toLocaleString("en-IN")}</td>
        <td style="padding: 5px 8px; text-align: right; font-weight: 700; color: #0284c7;">₹${Math.round(Number(f.netCost) || 0).toLocaleString("en-IN")}</td>
        <td style="padding: 5px 8px; text-align: center; white-space: nowrap;">
          <button type="button" class="ghost-button sep-prop-preview-btn" data-flat-idx="${idx}" style="padding: 2px 7px; font-size: 10.5px; margin-right: 3px;">Preview</button>
          <button type="button" class="primary-button sep-prop-dl-btn" data-flat-idx="${idx}" style="padding: 2px 7px; font-size: 10.5px; background: #7c3aed; border-color: #7c3aed;">PDF ↓</button>
        </td>
      </tr>
    `).join("");

    body.querySelectorAll(".sep-prop-cb").forEach((cb) => cb.addEventListener("change", updateSepPropsCount));
    body.querySelectorAll(".sep-prop-preview-btn").forEach((b) => {
      b.addEventListener("click", () => {
        const idx = parseInt(b.getAttribute("data-flat-idx"), 10);
        const flat = state.buildingData?.flatLedger?.[idx];
        if (!flat) return;
        const pkg = buildSingleCustomerEstimateForFlat(flat, state.buildingData, getCurrentBaseHideFlagsForFlat());
        const d = $("separateIndividualProposalsDialog");
        if (d) { if (typeof d.close === "function" && d.open) d.close(); else { d.removeAttribute("open"); d.style.display = "none"; } }
        openPdfSampleView(pkg.estimate, pkg.option, pkg.hideFlags);
      });
    });
    body.querySelectorAll(".sep-prop-dl-btn").forEach((b) => {
      b.addEventListener("click", async () => {
        const idx = parseInt(b.getAttribute("data-flat-idx"), 10);
        const flat = state.buildingData?.flatLedger?.[idx];
        if (!flat) return;
        const orig = b.textContent;
        b.disabled = true;
        b.textContent = "...";
        try {
          const pkg = buildSingleCustomerEstimateForFlat(flat, state.buildingData, getCurrentBaseHideFlagsForFlat());
          const mod = await import(`./reportGenerator.js?v=${Date.now()}`);
          await mod.generateProposalPDF(pkg.estimate, pkg.option, pkg.hideFlags);
        } catch (err) {
          console.error("Separate flat PDF error:", err);
          alert(`Failed to download Flat ${flat.flatNo} PDF: ${err.message}`);
        } finally {
          b.disabled = false;
          b.textContent = orig;
        }
      });
    });
    updateSepPropsCount();
  };

  const openSeparateProposalsDialog = () => {
    if (state.proposalMode !== "multi_building") return;
    updateBuildingStudio({ forceSyncFromLeft: true });
    const reqCheck = updateRequiredFieldsHighlights();
    if (!reqCheck.valid) {
      openRequiredProposalFormDialog(reqCheck, () => openSeparateProposalsDialog());
      return;
    }
    renderSepPropsModal();
    const d = $("separateIndividualProposalsDialog");
    if (!d) return;
    if (typeof d.showModal === "function") {
      if (!d.open) d.showModal();
    } else {
      d.setAttribute("open", "");
      d.style.display = "block";
    }
  };

  $("downloadSeparateProposalsBtn")?.addEventListener("click", openSeparateProposalsDialog);
  $("sepPropsCloseBtn")?.addEventListener("click", () => {
    const d = $("separateIndividualProposalsDialog");
    if (!d) return;
    if (typeof d.close === "function" && d.open) d.close();
    else { d.removeAttribute("open"); d.style.display = "none"; }
  });
  $("sepPropsSelectAllBtn")?.addEventListener("click", () => {
    $("sepPropsTableBody")?.querySelectorAll(".sep-prop-cb").forEach((cb) => { cb.checked = true; });
    updateSepPropsCount();
  });
  $("sepPropsSelectNoneBtn")?.addEventListener("click", () => {
    $("sepPropsTableBody")?.querySelectorAll(".sep-prop-cb").forEach((cb) => { cb.checked = false; });
    updateSepPropsCount();
  });
  $("downloadSelectedSeparateProposalsBtn")?.addEventListener("click", async () => {
    const body = $("sepPropsTableBody");
    const dlBtn = $("downloadSelectedSeparateProposalsBtn");
    const progressEl = $("sepPropsProgressText");
    if (!body) return;
    const selectedIdxs = Array.from(body.querySelectorAll(".sep-prop-cb:checked"))
      .map((cb) => parseInt(cb.getAttribute("data-flat-idx"), 10))
      .filter((n) => Number.isFinite(n));
    if (selectedIdxs.length === 0) return;

    if (dlBtn) dlBtn.disabled = true;
    try {
      const mod = await import(`./reportGenerator.js?v=${Date.now()}`);
      const baseFlags = getCurrentBaseHideFlagsForFlat();
      for (let i = 0; i < selectedIdxs.length; i++) {
        const flat = state.buildingData?.flatLedger?.[selectedIdxs[i]];
        if (!flat) continue;
        if (progressEl) progressEl.textContent = `Generating ${i + 1} of ${selectedIdxs.length} (Flat ${flat.flatNo})...`;
        const pkg = buildSingleCustomerEstimateForFlat(flat, state.buildingData, baseFlags);
        await mod.generateProposalPDF(pkg.estimate, pkg.option, pkg.hideFlags);
        if (i < selectedIdxs.length - 1) {
          await new Promise((res) => setTimeout(res, 250));
        }
      }
      if (progressEl) progressEl.textContent = `✓ Downloaded ${selectedIdxs.length} separate proposal PDF(s)!`;
    } catch (err) {
      console.error("Batch separate PDF export error:", err);
      if (progressEl) progressEl.textContent = `Error: ${err.message}`;
      alert("Error generating separate proposals: " + err.message);
    } finally {
      updateSepPropsCount();
    }
  });

  // Wire Direct jsPDF Download button inside Sample View Modal
  $("sampleViewDownloadPdfBtn")?.addEventListener("click", () => {
    const isBuilding = state.proposalMode === "multi_building";
    if (isBuilding && !state.buildingData) {
      updateBuildingStudio();
    }
    if (state.estimates || isBuilding) {
      const btn = $("sampleViewDownloadPdfBtn");
      const origText = btn?.innerHTML;
      const est = state.estimates || { input: {}, options: [], recommended: {} };
      const selectedOption = (state.selectedSystemIndex !== null && state.selectedSystemIndex >= 0 && est.options && state.selectedSystemIndex < est.options.length)
        ? est.options[state.selectedSystemIndex]
        : (est.recommended || {});
      if (state.internalUnlocked && state.costBreakupList) {
        selectedOption.costBreakupList = state.costBreakupList;
      }
      if (state.systemIncludesText && state.systemIncludesText[selectedOption.systemType]) {
        selectedOption.systemIncludesText = state.systemIncludesText[selectedOption.systemType];
      }
      const activePayMode = state.internalUnlocked
        ? ($("internalPaymentMode")?.value || $("paymentMode")?.value || "upfront")
        : ($("paymentMode")?.value || "upfront");
      const hideFlags = {
        showCadDiagram: $("showCadDiagram")?.checked !== false,
        hidePayback: $("hidePayback")?.checked || false,
        hideAreaFit: $("hideAreaFit")?.checked || false,
        hideSubsidy: $("hideSubsidy")?.checked || false,
        hideCost: $("hideCost")?.checked || false,
        hideFinancing: (activePayMode !== "loan") || ($("hideFinancing")?.checked || false) || ($("hideCost")?.checked || false),
        hideBankDetails: Boolean($("hideBankDetails")?.checked),
        hideDcLogo: Boolean($("hideDcLogo")?.checked),
        hideOtherPanelCategories: Boolean($("hideOtherPanelCategories")?.checked),
        showFinancialBreakup: Boolean($("showFinancialBreakup")?.checked),
        partnerCompany: getActivePartnerCompany(),
        solarInstalled: $("solarInstalled")?.checked || false,
        proposalSerialNo: $("proposalSerialNo")?.value || getNextProposalSerialNo(),
        customerAddress: isBuilding ? (state.buildingConfig?.buildingAddress || "Pune, Maharashtra") : ($("customerAddress")?.value || "Pune, Maharashtra"),
        saveEnergyCharges: $("saveEnergyCharges")?.checked !== false,
        saveElectricityDuty: $("saveElectricityDuty")?.checked !== false,
        saveWheelingFac: $("saveWheelingFac")?.checked !== false,
        saveTodRebate: $("saveTodRebate")?.checked !== false,
        isBuildingProposal: isBuilding,
        buildingData: isBuilding ? state.buildingData : null,
        includeIndividualSheets: isBuilding ? ($("includeIndividualSheets")?.checked || false) : false,
      };

      const executePdfDownload = () => {
        if (btn) { btn.innerHTML = "<span>⏳</span> <span>Generating...</span>"; btn.disabled = true; }
        import(`./reportGenerator.js?v=${Date.now()}`).then((module) => {
          if (module && module.generateProposalPDF) {
            module.generateProposalPDF(est, selectedOption, hideFlags);
          } else if (window.generateProposalPDF) {
            window.generateProposalPDF(est, selectedOption, hideFlags);
          }
        }).catch(err => {
          console.error("Failed to generate PDF", err);
          alert("Failed to generate PDF: " + err.message);
        }).finally(() => {
          if (btn) { btn.innerHTML = origText; btn.disabled = false; }
        });
      };

      const qualityReport = runProposalQualityChecks(est, selectedOption, hideFlags);
      openPdfQualityCheckDialog(qualityReport, executePdfDownload);
    }
  });

  // Initialize PDF Sample View event listeners
  initPdfSampleView();

  // Mode Selector: Single Customer vs Multi-Customer Building
  $("modeSingleBtn")?.addEventListener("click", () => setProposalMode("single"));
  $("modeMultiBuildingBtn")?.addEventListener("click", () => setProposalMode("multi_building"));

  // Building Studio Toolbar & Actions
  $("addFlatBtn")?.addEventListener("click", () => {
    const flats = state.buildingFlats;
    const last = flats[flats.length - 1];
    let nextNo = "101";
    if (last && last.flatNo) {
      const numMatch = String(last.flatNo).match(/\d+/);
      if (numMatch) {
        const nextInt = parseInt(numMatch[0], 10) + 1;
        nextNo = String(last.flatNo).replace(numMatch[0], String(nextInt));
      } else {
        nextNo = `Flat ${flats.length + 1}`;
      }
    }
    const newFlat = {
      id: `flat-${Date.now()}-${flats.length + 1}`,
      flatNo: nextNo,
      customerName: last ? `Resident ${nextNo}` : "New Resident",
      sanctionedLoad: last ? last.sanctionedLoad : 5,
      category: last ? last.category : "LT-I",
      phase: last ? last.phase : "1-phase",
      monthlyUnits: last ? last.monthlyUnits : 400,
      monthlyBill: last ? last.monthlyBill : 4500,
      kwpOverride: null,
      inverterOverride: "auto",
      loanMode: last ? last.loanMode : true,
    };
    flats.push(newFlat);
    updateBuildingStudio();
  });

  $("copyDefaultsBtn")?.addEventListener("click", () => {
    const flats = state.buildingFlats;
    if (flats.length < 2) return;
    const source = flats[0];
    flats.forEach((f, i) => {
      if (i > 0) {
        f.sanctionedLoad = source.sanctionedLoad;
        f.category = source.category;
        f.phase = source.phase;
        f.loanMode = source.loanMode;
      }
    });
    updateBuildingStudio();
  });

  $("downloadCsvTemplateBtn")?.addEventListener("click", () => {
    const csvContent = generateBuildingCSVTemplate();
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "building_solar_flats_template.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  });

  $("exportCsvBtn")?.addEventListener("click", () => {
    const csvRows = (state.buildingData && Array.isArray(state.buildingData.flatLedger) && state.buildingData.flatLedger.length > 0)
      ? state.buildingData.flatLedger
      : state.buildingFlats;
    const csvContent = exportBuildingToCSV(csvRows);
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(state.buildingConfig?.buildingName || "building").replace(/\s+/g, "_")}_flats.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  });

  function buildFinancialsCSV() {
    const csvCell = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
    const row = (section, item, value, notes = "") => [csvCell(section), csvCell(item), csvCell(value), csvCell(notes)].join(",");
    const isBldg = state.proposalMode === "multi_building" && Boolean(state.buildingData?.summary);
    const bSum = isBldg ? state.buildingData.summary : null;
    const est = state.estimates || {};
    const opt = (state.selectedSystemIndex !== null && est.options?.[state.selectedSystemIndex]) || est.recommended || {};
    const cb = (isBldg && bSum?.costBreakup) ? bSum.costBreakup : (opt.costBreakup || {});
    const totalGross = Math.round(Number(isBldg ? bSum.totalBuildingGrossCost : opt.totalPreSubsidy) || 0);
    const subsidy = Math.round(Number(isBldg ? bSum.totalSubsidy : opt.subsidy) || 0);
    const netCost = Math.round(Number(isBldg ? bSum.totalNetCost : opt.netCost) || Math.max(0, totalGross - subsidy));
    const capKw = Number(isBldg ? bSum.totalBuildingCapacityKw : opt.dcCapacityKw) || 0;
    const costPerW = capKw > 0 ? (totalGross / (capKw * 1000)).toFixed(2) : "0.00";
    const sched = calculatePaymentSchedule(totalGross);
    const partner = getActivePartnerCompany();
    const serialNo = $("proposalSerialNo")?.value || state.currentProposalSerialNo || "";
    const customerName = isBldg
      ? (state.buildingConfig?.buildingName || $("buildingNameInput")?.value || "Building Project")
      : ($("customerName")?.value || est.input?.customerName || "Customer");
    const activeCat = normalizePanelCategory(
      (isBldg ? bSum?.selectedPanelCategory : opt.selectedPanelCategory) || state.selectedPanelCategory || "C"
    );
    const panelWp = Number(isBldg ? bSum?.panelWp : (est.panelLayout?.panelWp || $("panelWp")?.value)) || 550;
    const panelMake = (isBldg ? bSum?.panelMake : $("panelMake")?.value) || "";
    const monthlyGen = Math.round(Number(isBldg ? bSum.monthlyGenerationTotal : opt.monthlyGeneration) || 0);
    const annualGen = Math.round(Number(isBldg ? bSum.annualGenerationTotal : (opt.annualGeneration ?? monthlyGen * 12)) || 0);
    const dailyGen = isBldg
      ? (Math.round((monthlyGen / 30) * 10) / 10)
      : (Number(opt.dailyGeneration) || Math.round((monthlyGen / 30) * 10) / 10);
    const monthlySavings = Math.round(Number(isBldg ? bSum.totalMonthlySavings : opt.monthlySavings) || 0);
    const annualSavings = Math.round(Number(isBldg ? bSum.totalAnnualSavings : opt.annualSavings) || (monthlySavings * 12));
    const lifetimeSavings = Math.round(Number(isBldg ? bSum.totalLifetimeSavings : opt.lifetimeSavings) || (annualSavings * 25));
    const paybackYears = isBldg ? (bSum.buildingPaybackYears ?? 0) : (opt.paybackYears ?? 0);
    const roiPct = netCost > 0 ? ((annualSavings / netCost) * 100).toFixed(1) : "0.0";

    const lines = [
      ["Section", "Item", "Value", "Notes"].map(csvCell).join(","),
      row("Proposal Info", "Proposal Serial No", serialNo),
      row("Proposal Info", "Customer / Society Name", customerName),
      row("Proposal Info", "Proposal Mode", isBldg ? "Multi-Customer Building" : "Single Customer"),
      row("Proposal Info", "Partner Company", `${partner.name} (${partner.mainHeading})`),
      row("Proposal Info", "System Capacity (kWp)", capKw),
      row("Proposal Info", "Selected Panel Category", `Category ${activeCat}`),
      row("Proposal Info", "Panel Make & Wattage", `${panelMake} (${panelWp} Wp)`),
      row("Summary", "Total System Cost (Inc. GST & Margin)", totalGross, `₹${costPerW}/W`),
      row("Summary", "Govt. Subsidy", subsidy),
      row("Summary", "Net Payable Amount", netCost),
      row("Payment Schedule", "Phase 1 (30% Advance)", sched[0].amount, sched[0].description),
      row("Payment Schedule", "Phase 2 (60% After Installation)", sched[1].amount, sched[1].description),
      row("Payment Schedule", "Phase 3 (10% After Commissioning)", sched[2].amount, sched[2].description),
      row("Cost Breakdown", "Solar Panels", Math.round(Number(cb.panels) || 0)),
      row("Cost Breakdown", "Mounting Structure", Math.round(Number(cb.structure) || 0)),
      row("Cost Breakdown", "Inverter", Math.round(Number(cb.inverter) || 0)),
      row("Cost Breakdown", "Backup Inverter", Math.round(Number(cb.backupInverter) || 0)),
      row("Cost Breakdown", "Battery", Math.round(Number(cb.battery) || 0)),
      row("Cost Breakdown", "Safety & Earthing", Math.round(Number(cb.safetyAndEarthing) || 0)),
      row("Cost Breakdown", "Wiring (excl. AC/DC cable)", Math.round(Number(cb.wiringExcludingCable ?? cb.wiring) || 0)),
      row("Cost Breakdown", "AC & DC Solar Cabling", Math.round(Number(cb.cabling) || 0), cb.includeCabling ? `AC ${cb.acCableLengthM || 0}m / DC ${cb.dcCableLengthM || 0}m` : "Not included"),
      row("Cost Breakdown", "Installation", Math.round(Number(cb.installation) || 0)),
      row("Cost Breakdown", "Consultancy", Math.round(Number(cb.consultancy) || 0)),
      row("Cost Breakdown", "Transport", Math.round(Number(cb.transport) || 0)),
      row("Cost Breakdown", "Contingency", Math.round(Number(cb.contingency) || 0)),
      row("Cost Breakdown", "Cost Before Margin (Pre-Tax)", Math.round(Number(cb.costBeforeMargin) || 0)),
      row("Cost Breakdown", `Margin (${cb.marginRate ?? 0}%)`, Math.round(Number(cb.margin) || 0)),
      row("Cost Breakdown", "Taxable Amount", Math.round(Number(cb.taxableAmount) || 0)),
      row("Cost Breakdown", `GST (${cb.effectiveGstRate ?? 8.9}% effective)`, Math.round(Number(cb.gst) || 0), "70% goods @ 5% + 30% services @ 18%"),
      row("Cost Breakdown", "Total (Inc. GST & Margin)", totalGross),
      row("Cost Breakdown", "Less: Govt. Subsidy", -subsidy),
      row("Cost Breakdown", "Net Customer Cost", netCost),
    ];

    const tierList = Array.isArray(isBldg ? bSum?.panelTierOptions : opt.panelTierOptions)
      ? (isBldg ? bSum.panelTierOptions : opt.panelTierOptions)
      : [];
    tierList.forEach((t) => {
      const isSel = t.isSelected !== undefined ? Boolean(t.isSelected) : Boolean(t.isDefault);
      lines.push(row(
        "Panel Category Options",
        `${t.label}${isSel ? " (Selected)" : ""}`,
        Math.round(Number(t.totalPreSubsidy) || 0),
        `${t.brands}${t.panelWp ? ` (${t.panelWp} Wp)` : ""} | Net: ₹${Math.round(Number(t.netCost) || Math.max(0, (Number(t.totalPreSubsidy) || 0) - subsidy)).toLocaleString("en-IN")}`
      ));
    });

    lines.push(
      row("Generation & Savings", "Daily Solar Generation (kWh)", dailyGen),
      row("Generation & Savings", "Monthly Solar Generation (kWh)", monthlyGen),
      row("Generation & Savings", "Annual Solar Generation (kWh)", annualGen),
      row("Generation & Savings", "Monthly Savings (₹)", monthlySavings),
      row("Generation & Savings", "Annual Savings (₹)", annualSavings),
      row("Generation & Savings", "Lifetime Savings - 25 Yrs (₹)", lifetimeSavings),
      row("Generation & Savings", "Payback Period (Years)", paybackYears),
      row("Generation & Savings", "ROI (%)", roiPct)
    );

    return lines.join("\n");
  }
  window.buildFinancialsCSV = buildFinancialsCSV;

  $("exportFinancialsCsvBtn")?.addEventListener("click", () => {
    const csvContent = buildFinancialsCSV();
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const rawName = (state.proposalMode === "multi_building"
      ? (state.buildingConfig?.buildingName || $("buildingNameInput")?.value || "building")
      : ($("customerName")?.value || "customer")).trim();
    const cleanSerial = String($("proposalSerialNo")?.value || "").trim().replace(/[^a-zA-Z0-9_-]/g, "-");
    link.download = `${(cleanSerial || rawName || "solar").replace(/\s+/g, "_")}_financials.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (typeof URL.revokeObjectURL === "function") setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  function applyConfirmedRoofDimensions(lengthFt, breadthFt) {
    const l = Math.max(5, Math.round((Number(lengthFt) || 50) * 10) / 10);
    const b = Math.max(5, Math.round((Number(breadthFt) || 40) * 10) / 10);
    const finalArea = Math.round(l * b);

    if (!state.buildingConfig) state.buildingConfig = {};
    state.buildingConfig.roofLength = l;
    state.buildingConfig.roofBreadth = b;
    state.buildingConfig.roofArea = finalArea;

    if ($("buildingRoofAreaInput")) $("buildingRoofAreaInput").value = finalArea;
    if ($("roofArea")) $("roofArea").value = finalArea;
    if ($("csvRoofLengthInput")) $("csvRoofLengthInput").value = l;
    if ($("csvRoofBreadthInput")) $("csvRoofBreadthInput").value = b;
    if ($("csvRoofAreaInput")) $("csvRoofAreaInput").value = finalArea;

    const cad = getActiveRooftopCAD();
    if (cad && !cad.isLocked) {
      cad.panels = [];
      cad.setRoofDimensions(l, b);
      if ($("cadRoofLength")) $("cadRoofLength").value = l;
      if ($("cadRoofBreadth")) $("cadRoofBreadth").value = b;
    }

    const activeTierForBldg = normalizePanelCategory(state.selectedPanelCategory || $("selectedPanelCategory")?.value || "C");
    const cfgForBldg = readConfig();
    const bldgTierRate = getPanelTierRate(activeTierForBldg, true, cfgForBldg.pricing);
    const bldgTierWp = getPanelTierWp(activeTierForBldg, cfgForBldg.pricing, Number($("ratesPanelWp")?.value) || Number($("panelWp")?.value) || 550);
    if ($("panelRate")) $("panelRate").value = bldgTierRate;
    if ($("buildingPanelRateInput")) $("buildingPanelRateInput").value = bldgTierRate;
    if ($("panelWp")) $("panelWp").value = bldgTierWp;
    if ($("ratesPanelWp")) $("ratesPanelWp").value = bldgTierWp;
    if ($("buildingPanelWpInput")) $("buildingPanelWpInput").value = bldgTierWp;
    updateBuildingStudio({ forceSyncFromLeft: true });
    switchWorkspaceTab("building");
  }
  if (typeof window !== "undefined") window.applyConfirmedRoofDimensions = applyConfirmedRoofDimensions;

  function applyConfirmedRoofArea(areaOrLength, breadth) {
    if (breadth !== undefined && !isNaN(Number(breadth)) && Number(breadth) > 0) {
      return applyConfirmedRoofDimensions(areaOrLength, breadth);
    }
    const finalArea = Math.max(100, Number(areaOrLength) || 2000);
    const { l, b } = solveRoofDimensions(finalArea, 1.35);
    return applyConfirmedRoofDimensions(l, b);
  }
  if (typeof window !== "undefined") window.applyConfirmedRoofArea = applyConfirmedRoofArea;

  $("csvRoofAreaConfirmBtn")?.addEventListener("click", () => {
    const lenInput = $("csvRoofLengthInput");
    const brInput = $("csvRoofBreadthInput");
    const areaInput = $("csvRoofAreaInput");

    let l = Number(lenInput?.value);
    let b = Number(brInput?.value);

    // If l or b are not provided directly, fall back to area input if present
    if ((!l || l <= 0 || !b || b <= 0) && areaInput && Number(areaInput.value) > 0) {
      const derived = solveRoofDimensions(Number(areaInput.value), 1.35);
      l = derived.l;
      b = derived.b;
    }

    if (!l || l <= 0 || !b || b <= 0) {
      if (typeof window !== "undefined" && typeof window.alert === "function") {
        window.alert("Please enter valid base roof dimensions (length and breadth greater than 0 ft).");
      }
      return;
    }

    const modal = $("csvRoofAreaModal");
    if (modal) modal.style.display = "none";
    applyConfirmedRoofDimensions(l, b);
  });

  $("csvRoofAreaCancelBtn")?.addEventListener("click", () => {
    const modal = $("csvRoofAreaModal");
    if (modal) modal.style.display = "none";
  });

  $("closeCsvRoofAreaModal")?.addEventListener("click", () => {
    const modal = $("csvRoofAreaModal");
    if (modal) modal.style.display = "none";
  });

  $("importCsvInput")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ReaderClass = typeof FileReader !== "undefined" ? FileReader : (typeof window !== "undefined" ? window.FileReader : null);
    if (!ReaderClass) return;
    const reader = new ReaderClass();
    reader.onload = (evt) => {
      try {
        const notify = (msg) => {
          if (typeof window !== "undefined" && typeof window.alert === "function") {
            window.alert(msg);
          } else if (typeof alert === "function") {
            alert(msg);
          } else {
            console.log(msg);
          }
        };
        const text = evt.target.result;
        const parsed = parseBuildingCSV(text);
        const flatsList = Array.isArray(parsed) ? parsed : (parsed?.flats || []);
        if (flatsList && flatsList.length > 0) {
          state.buildingFlats = flatsList;

          // Calculate estimated requirements based on imported flat records (respecting KwpOverride & live Technical Performance)
          const importPanelWp = Number($("buildingPanelWpInput")?.value) || Number($("panelWp")?.value) || 550;
          const importCfgPerf = readConfig().performance;
          const importUnitsPerKwMonth = (Number(importCfgPerf.dailyGenerationPerKw) > 0 ? Number(importCfgPerf.dailyGenerationPerKw) : 5) * 30 * calculatePerformanceFactor(importCfgPerf);
          const totalPanels = flatsList.reduce((sum, f) => {
            if (Number(f.kwpOverride) > 0) {
              return sum + Math.max(1, Math.round((Number(f.kwpOverride) * 1000) / importPanelWp));
            }
            const p = Number(f.panels) || getRecommendedPanelsForFlat(f.monthlyUnits, f.sanctionedLoad, importPanelWp, importUnitsPerKwMonth);
            return sum + p;
          }, 0);
          const minRecommendedArea = Math.ceil((totalPanels * 27.5) / 0.70);
          const hasKwOv = flatsList.some((f) => Number(f.kwpOverride) > 0);
          const totalKw = (hasKwOv
            ? flatsList.reduce((sum, f) => sum + (Number(f.kwpOverride) > 0 ? Number(f.kwpOverride) : ((Number(f.panels) || getRecommendedPanelsForFlat(f.monthlyUnits, f.sanctionedLoad, importPanelWp, importUnitsPerKwMonth)) * importPanelWp / 1000)), 0)
            : (totalPanels * importPanelWp) / 1000
          ).toFixed(1);

          const { l: recL, b: recB } = solveRoofDimensions(minRecommendedArea, 1.35);

          // Compulsory Base Roof Dimensions Modal Display
          const modal = $("csvRoofAreaModal");
          if (modal) {
            if ($("csvModalFlatsCount")) $("csvModalFlatsCount").textContent = `${flatsList.length} flats`;
            if ($("csvModalPanelsCount")) $("csvModalPanelsCount").textContent = `${totalPanels} panels`;
            if ($("csvModalKwCount")) $("csvModalKwCount").textContent = `${totalKw} kWp`;
            if ($("csvModalRecommendedText")) {
              $("csvModalRecommendedText").innerHTML = `Recommended minimum: <strong>${minRecommendedArea.toLocaleString("en-IN")} sq. ft. (~${recL} ft × ${recB} ft)</strong> (based on panel footprint & 70% roof utilization factor)`;
            }

            const existingL = Number($("cadRoofLength")?.value) || state.buildingConfig?.roofLength;
            const existingB = Number($("cadRoofBreadth")?.value) || state.buildingConfig?.roofBreadth;
            const existingArea = Number($("buildingRoofAreaInput")?.value) || state.buildingConfig?.roofArea;

            let initL = recL;
            let initB = recB;
            if (existingL && existingB && (existingL * existingB >= minRecommendedArea)) {
              initL = existingL;
              initB = existingB;
            } else if (existingArea && existingArea >= minRecommendedArea) {
              const solved = solveRoofDimensions(existingArea, 1.35);
              initL = solved.l;
              initB = solved.b;
            }

            const lenInput = $("csvRoofLengthInput");
            const brInput = $("csvRoofBreadthInput");
            const areaInput = $("csvRoofAreaInput");

            if (lenInput) lenInput.value = initL;
            if (brInput) brInput.value = initB;
            if (areaInput) areaInput.value = Math.round(initL * initB);

            const syncModalAreaDisplay = () => {
              const curL = Number(lenInput?.value) || 0;
              const curB = Number(brInput?.value) || 0;
              const calcArea = Math.round(curL * curB);
              if (areaInput) areaInput.value = calcArea;
              if ($("csvModalCalculatedAreaText")) {
                $("csvModalCalculatedAreaText").textContent = calcArea > 0 ? `${calcArea.toLocaleString("en-IN")} sq. ft.` : "-- sq. ft.";
              }
              if ($("csvModalRoofDimsText")) {
                $("csvModalRoofDimsText").textContent = curL > 0 && curB > 0 ? `${curL} ft L × ${curB} ft B` : "--";
              }
            };

            syncModalAreaDisplay();

            if (lenInput) lenInput.oninput = syncModalAreaDisplay;
            if (brInput) brInput.oninput = syncModalAreaDisplay;

            if (areaInput) {
              areaInput.oninput = () => {
                const a = Number(areaInput.value);
                if (a > 0) {
                  const s = solveRoofDimensions(a, 1.35);
                  if (lenInput) lenInput.value = s.l;
                  if (brInput) brInput.value = s.b;
                  syncModalAreaDisplay();
                }
              };
            }

            modal.style.display = "flex";
          } else {
            // Headless fallback
            applyConfirmedRoofDimensions(recL, recB);
          }
          notify(`Successfully imported ${flatsList.length} flats from CSV! Please confirm the base roof dimensions (length & breadth).`);
        } else {
          notify("No valid flat records found in CSV. Please verify column headers.");
        }
      } catch (err) {
        if (typeof window !== "undefined" && typeof window.alert === "function") {
          window.alert("Failed to parse CSV file: " + err.message);
        } else {
          console.error("Failed to parse CSV file:", err);
        }
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  $("syncCadPanelsBtn")?.addEventListener("click", () => {
    updateBuildingStudio();
    resetAndRedoDemarcation(true);
    switchWorkspaceTab("cad");
  });

  $("buildingCalculateBtn")?.addEventListener("click", () => {
    updateBuildingStudio();
  });

  // Building Config inputs changes
  ["buildingNameInput", "buildingAddressInput", "buildingRoofAreaInput", "buildingPanelMakeInput", "buildingPanelWpInput", "buildingPanelRateInput", "buildingLoanRateInput", "buildingLoanUpfrontInput", "buildingStructureType", "buildingIsSpecialCategoryState"].forEach((id) => {
    $(id)?.addEventListener("change", () => {
      if (state.proposalMode === "multi_building") {
        updateBuildingStudio();
      }
    });
  });

  // Bidirectional sync: Building inputs -> Left Panel
  const syncBuildingToLeft = (id, targetId, isCheckbox = false) => {
    const el = $(id);
    const target = $(targetId);
    if (!el || !target) return;
    const handler = () => {
      if (isCheckbox) {
        target.checked = el.checked;
      } else {
        target.value = el.value;
      }
      if (id === "buildingPanelRateInput") {
        const isDcr = true;
        const activeTier = normalizePanelCategory(state.selectedPanelCategory || "C");
        const targetRateId = activeTier === "A"
          ? (isDcr ? "tierADcrRate" : "tierANonDcrRate")
          : (activeTier === "B" ? (isDcr ? "tierBDcrRate" : "tierBNonDcrRate") : (isDcr ? "panelDcrRate" : "panelNonDcrRate"));
        if ($(targetRateId) && el.value !== "") {
          $(targetRateId).value = el.value;
        }
      } else if (id === "buildingPanelWpInput") {
        if ($("ratesPanelWp")) $("ratesPanelWp").value = el.value;
        const activeTierWpId = normalizePanelCategory(state.selectedPanelCategory || "C") === "A"
          ? "tierAWp"
          : (normalizePanelCategory(state.selectedPanelCategory || "C") === "B" ? "tierBWp" : "tierCWp");
        if ($(activeTierWpId) && el.value !== "" && Number(el.value) > 0) {
          $(activeTierWpId).value = el.value;
        }
      }
      if (state.proposalMode === "multi_building") {
        updateBuildingStudio();
      }
      render();
    };
    el.addEventListener("input", handler);
    el.addEventListener("change", handler);
  };

  syncBuildingToLeft("buildingRoofAreaInput", "roofArea");
  syncBuildingToLeft("buildingPanelMakeInput", "panelMake");
  syncBuildingToLeft("buildingPanelWpInput", "panelWp");
  syncBuildingToLeft("buildingPanelRateInput", "panelRate");
  syncBuildingToLeft("buildingLoanRateInput", "loanInterestRate");
  syncBuildingToLeft("buildingLoanUpfrontInput", "loanDownPaymentPct");
  syncBuildingToLeft("buildingStructureType", "structureType");
  syncBuildingToLeft("buildingIsSpecialCategoryState", "isSpecialCategoryState", true);

  // Bidirectional sync: Rates & Tariff Slabs (Internal) <-> Project Inputs
  $("ratesPanelWp")?.addEventListener("input", (e) => {
    if ($("panelWp")) $("panelWp").value = e.target.value;
    if ($("buildingPanelWpInput")) $("buildingPanelWpInput").value = e.target.value;
    const curTier = normalizePanelCategory(state.selectedPanelCategory || "C");
    const activeWpId = curTier === "A" ? "tierAWp" : (curTier === "B" ? "tierBWp" : "tierCWp");
    if ($(activeWpId) && e.target.value !== "" && Number(e.target.value) > 0) {
      $(activeWpId).value = e.target.value;
    }
    render();
  });
  $("ratesPanelWp")?.addEventListener("change", (e) => {
    if ($("panelWp")) $("panelWp").value = e.target.value;
    if ($("buildingPanelWpInput")) $("buildingPanelWpInput").value = e.target.value;
    const curTier = normalizePanelCategory(state.selectedPanelCategory || "C");
    const activeWpId = curTier === "A" ? "tierAWp" : (curTier === "B" ? "tierBWp" : "tierCWp");
    if ($(activeWpId) && e.target.value !== "" && Number(e.target.value) > 0) {
      $(activeWpId).value = e.target.value;
    }
    if (state.proposalMode === "multi_building") {
      updateBuildingStudio({ forceSyncFromLeft: true });
    } else {
      render();
    }
  });

  // Num Flats synchronization across left panel, multi-meter, and building studio
  const handleNumFlatsSync = (e) => {
    const count = parseInt(e.target.value, 10);
    if (!count || count < 1) return;
    if (state.meteringMode === "multi") {
      if (!state.meters) state.meters = [];
      while (state.meters.length < count) {
        const i = state.meters.length + 1;
        state.meters.push({
          id: `meter_${Date.now()}_${i}`,
          label: `Flat ${100 + i}`,
          consumerNumber: `FLAT-${100 + i}`,
          consumerName: `Resident Flat ${100 + i}`,
          sanctionedLoad: 3,
          consumerCategory: $("consumerCategory")?.value || "LT-I",
          phase: "1-phase",
          monthlyUnits: Math.round((Number($("monthlyUnits")?.value) || 450) / count),
          monthlyBill: Math.round((Number($("monthlyBill")?.value) || 5200) / count),
          allocatedKw: 0,
          subsidy: 0,
        });
      }
      while (state.meters.length > count && state.meters.length > 1) {
        state.meters.pop();
      }
      render();
    }
    if (state.proposalMode === "multi_building") {
      if (!state.buildingFlats) state.buildingFlats = [];
      while (state.buildingFlats.length < count) {
        const i = state.buildingFlats.length + 1;
        state.buildingFlats.push({
          id: `flat-${Date.now()}-${i}`,
          flatNo: String(100 + i),
          customerName: `Resident Flat ${100 + i}`,
          sanctionedLoad: 3,
          category: "LT-I",
          phase: "1-phase",
          monthlyUnits: 350,
          monthlyBill: 3800,
          panels: 0,
          allocatedKw: 0,
          loanMode: true,
          color: null,
        });
      }
      while (state.buildingFlats.length > count && state.buildingFlats.length > 1) {
        state.buildingFlats.pop();
      }
      updateBuildingStudio();
    }
  };
  $("numFlats")?.addEventListener("input", handleNumFlatsSync);
  $("numFlats")?.addEventListener("change", handleNumFlatsSync);

  $("buildingNameInput")?.addEventListener("input", (e) => {
    const val = e.target.value;
    if (state.buildingConfig) state.buildingConfig.buildingName = val;
    if (state.buildingData) state.buildingData.buildingName = val;
    if ($("customerName")) $("customerName").value = val;
    if ($("internalCustomerName")) $("internalCustomerName").value = val;
    if ($("proposalToCustomerName")) $("proposalToCustomerName").textContent = val || "Shivaji Heights Co-op Housing Society";
  });

  $("buildingAddressInput")?.addEventListener("input", (e) => {
    const val = e.target.value;
    if (state.buildingConfig) state.buildingConfig.buildingAddress = val;
    if (state.buildingData) state.buildingData.buildingAddress = val;
    if ($("customerAddress")) $("customerAddress").value = val;
    if ($("proposalToCustomerAddress")) $("proposalToCustomerAddress").textContent = val || "Baner, Pune, Maharashtra - 411045";
  });

  document.querySelectorAll(".tab-button").forEach((button) => {
    button.addEventListener("click", () => switchTab(button.dataset.tab));
  });

  // Workspace Tabs
  document.querySelectorAll(".workspace-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchWorkspaceTab(btn.dataset.tab));
  });

  // Sidebar Category Pills
  document.querySelectorAll(".sidebar-pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchSidebarCategory(btn.dataset.cat));
  });

  // Sidebar Rail Icon Buttons
  document.querySelectorAll(".rail-icon-btn").forEach((btn) => {
    if (btn.id !== "expandSidebarBtn") {
      btn.addEventListener("click", () => switchSidebarCategory(btn.dataset.cat));
    }
  });

  // Sidebar Collapse / Expand Toggles
  $("toggleSidebarBtn")?.addEventListener("click", () => toggleSidebar());
  $("collapseSidebarBtn")?.addEventListener("click", () => toggleSidebar(true));
  $("expandSidebarBtn")?.addEventListener("click", () => toggleSidebar(false));
  $("railRequiredBtn")?.addEventListener("click", () => {
    toggleSidebar(false);
    setTimeout(() => {
      $("customerName")?.focus();
    }, 100);
  });
  $("railNotRequiredBtn")?.addEventListener("click", () => {
    toggleSidebar(false);
    setTimeout(() => {
      $("notRequiredFieldsGroup")?.scrollIntoView({ behavior: "smooth", block: "start" });
      $("capacityOverride")?.focus();
    }, 100);
  });

  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
      e.preventDefault();
      toggleSidebar();
    }
  });

  // Quick Action Buttons
  $("sidebarCalculateBtn")?.addEventListener("click", () => render());

  // Synchronize CAD Report Toggle Button <-> #showCadDiagram Checkbox
  const cadTogglePdfBtn = $("cadTogglePdfReportBtn");
  const showCadCb = $("showCadDiagram");
  if (cadTogglePdfBtn && showCadCb) {
    cadTogglePdfBtn.addEventListener("click", () => {
      showCadCb.checked = !showCadCb.checked;
      syncCadPdfBtnVisual();
      render();
    });
    showCadCb.addEventListener("change", syncCadPdfBtnVisual);
    syncCadPdfBtnVisual();
  }

  $("panelConfigSelect")?.addEventListener("change", () => {
    const pl = state.estimates?.panelLayout;
    const input = readInput();
    if (pl) renderDiagram(pl, input);
  });
}

let slackSent = false;
let whatsappSent = false;

window.goToStep = function(step) {
  if (step > 1) {
    const mobile = document.getElementById('mobileNumber').value.trim();
    if (!mobile) {
      alert("Please enter your Mobile Number before proceeding.");
      return;
    }

    const name = document.getElementById('customerName').value.trim();
    const email = document.getElementById('emailAddress').value.trim();

    if (!slackSent) {
      const payload = {
        text: `*New Solar Calculator Lead*\n*Name:* ${name || 'N/A'}\n*Mobile:* ${mobile}\n*Email:* ${email || 'N/A'}`
      };

      fetch('/api/slack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).catch(err => console.error("Slack proxy error:", err));
      
      slackSent = true;
    }

    // Send WhatsApp welcome message (once per session)
    if (!whatsappSent) {
      const today = new Date().toLocaleDateString("en-IN", {
        day: "numeric", month: "short", year: "numeric"
      });

      fetch('/api/whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: mobile,
          name: name || 'Customer',
          visitType: 'solar consultation',
          visitDate: today,
          surveyMinutes: '2'
        })
      })
        .then(r => r.json())
        .then(data => {
          if (data.success) {
            console.log("WhatsApp message sent:", data.messageId);
          } else {
            console.warn("WhatsApp send issue:", data.error, data.details);
          }
        })
        .catch(err => console.error("WhatsApp proxy error:", err));

      whatsappSent = true;
    }
    
    // Remove blur overlay when customer basics are filled
    const resultsPanel = document.querySelector('.results-panel');
    if (resultsPanel) resultsPanel.classList.remove('blurred-overlay');
  } else {
    // If going back to step 1, optionally re-blur if slack isn't sent yet
    const resultsPanel = document.querySelector('.results-panel');
    if (resultsPanel && !slackSent) {
      resultsPanel.classList.add('blurred-overlay');
    }
  }

  // Only apply step hiding if not in internal mode
  if (!state.internalUnlocked) {
    document.querySelectorAll('.wizard-step').forEach((el, index) => {
      if (index + 1 === step) {
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    });
  }
}

window.finishWizard = function() {
  const isMobile = window.innerWidth <= 768;
  if (isMobile) {
    document.querySelector('.results-panel').scrollIntoView({ behavior: 'smooth' });
  } else {
    alert('Results are updated on the right panel!');
  }
}

updatePresetDropdown();
attachEvents();
initProposalSerialNo();
render();

// Check for stored internal user session or initialize Customer Mode
try {
  const storedUserRaw = typeof localStorage !== "undefined" ? localStorage.getItem("solar_currentUser") : null;
  if (storedUserRaw) {
    const user = JSON.parse(storedUserRaw);
    openInternal(user);
  } else {
    setCustomerMode();
  }
} catch (_) {
  setCustomerMode();
}

function applySavingsConfig(estimate, input) {
  if (!state.savingsConfig) state.savingsConfig = {};
  
  estimate.options.forEach(option => {
    const effBill = input.monthlyBill > 0 ? input.monthlyBill : (option.currentBillBreakdown?.total || 0);
    const postPayable = option.postSolarBillBreakdown?.netPayable ?? (option.currentBillBreakdown?.fixedCharge || 0);
    const monthlySavings = Math.max(0, effBill - postPayable);

    option.monthlySavings = monthlySavings;
    option.annualSavings = monthlySavings * 12;
    option.lifetimeSavings = calculateLifetimeSavings(option.annualSavings, readConfig());
    if (option.postSolarBillBreakdown) {
      option.postSolarBillBreakdown.monthlySavings = monthlySavings;
      option.postSolarBillBreakdown.annualSavings = option.annualSavings;
    }
  });
}

function applyBillConfig(estimate, input) {
  if (!state.billConfig) state.billConfig = {};
  
  estimate.options.forEach(option => {
    let sysType = option.systemType;
    let cb = option.currentBillBreakdown;
    if (!cb) return;
    
    let defaultItems = [];
    if (cb.items && cb.items.length > 0) {
      defaultItems = cb.items.map((item, idx) => {
        let label = (item.label || "Charge").trim();
        if (/demand/i.test(label) && !/fixed/i.test(label)) {
          label = label.replace(/demand\s*charges/i, "Fixed Charges").replace(/demand/i, "Fixed");
        }
        return {
          id: `ocr_item_${idx}`,
          label,
          value: item.amount,
          isRed: !/fixed|demand|स्थिर/i.test(label)
        };
      });
    } else {
      defaultItems.push({ id: 'fixedCharge', label: 'Fixed Charges', value: cb.fixedCharge, isRed: false });
      defaultItems.push({ id: 'energyCharge', label: 'Energy Charges', value: cb.energyCharge, isRed: true });
      if (cb.wheelingCharge > 0 || cb.wheelingFac > 0) {
        defaultItems.push({ id: 'wheelingCharge', label: 'Wheeling Charges', value: cb.wheelingCharge || cb.wheelingFac, isRed: true });
      }
      if (cb.facCharge > 0) {
        defaultItems.push({ id: 'facCharge', label: 'Fuel Adjustment (FAC)', value: cb.facCharge, isRed: true });
      }
      defaultItems.push({ id: 'duty', label: 'Electricity Duty', value: cb.duty, isRed: true });
      if (cb.todPenalty > 0) {
        defaultItems.push({ id: 'todPenalty', label: 'ToD Peak Penalty', value: cb.todPenalty, isRed: true });
      }
    }
    
    const hasOcrItems = state.billConfig[sysType]?.some(x => x.id.startsWith("ocr_item_"));
    if (!state.billConfig[sysType] || (cb.items && state.billConfig[sysType].length !== defaultItems.length) || (!cb.items && hasOcrItems)) {
      state.billConfig[sysType] = defaultItems.map(di => ({
        id: di.id,
        label: di.label,
        isHidden: false,
        isOverride: false,
        overrideValue: di.value,
        isRed: di.isRed
      }));
    } else {
      defaultItems.forEach(di => {
        if (!state.billConfig[sysType].some(x => x.id === di.id)) {
          state.billConfig[sysType].push({
            id: di.id,
            label: di.label,
            isHidden: false,
            isOverride: false,
            overrideValue: di.value,
            isRed: di.isRed
          });
        }
      });
    }
    
    let configList = state.billConfig[sysType];
    let finalBillItems = [];
    let totalBill = 0;
    
    configList.forEach(c => {
      let item = { ...c };
      let di = defaultItems.find(x => x.id === c.id);
      let computedValue = di ? di.value : 0;
      item.value = c.isOverride ? c.overrideValue : computedValue;
      if (di) {
        item.label = di.label;
        item.isRed = di.isRed;
      }
      
      if (!c.isHidden && item.value !== 0) {
        totalBill += item.value;
      }
      finalBillItems.push(item);
    });
    
    option.currentBillBreakdownList = finalBillItems;
    option.currentBillBreakdown.total = totalBill;
  });
}

function applyBreakupConfig(estimate, input, config = readConfig()) {
  if (!state.breakupConfig) state.breakupConfig = {};

  const isBuildingMode = state.proposalMode === "multi_building" && Boolean(state.buildingData?.summary);
  const bSum = isBuildingMode ? state.buildingData.summary : null;

  estimate.options.forEach(option => {
    let sysType = option.systemType;
    let mainInverterPrefix = sysType === "hybrid" ? "Hybrid" : (sysType === "offgrid" ? "Off-grid" : "On-grid");
    const flatInvList = getMultiFlatInverterList(option);
    const inverterLabel = flatInvList.length > 1
      ? `Separate ${mainInverterPrefix} Inverters (${flatInvList.length} Flats)`
      : `${mainInverterPrefix} Inverter`;

    if (isBuildingMode && bSum && bSum.costBreakup) {
      option.costBreakup = { ...option.costBreakup, ...bSum.costBreakup };
    }

    let defaultItems = [
      { id: 'panels', label: 'Solar Panels', value: (isBuildingMode && bSum?.costBreakup) ? bSum.costBreakup.panels : option.costBreakup.panels },
      { id: 'structure', label: `Mounting Structure (${STRUCTURE_LABELS[input.structureType] || "Hot-dip galvanized"})`, value: (isBuildingMode && bSum?.costBreakup) ? bSum.costBreakup.structure : option.costBreakup.structure },
      { id: 'inverter', label: inverterLabel, value: (isBuildingMode && bSum?.costBreakup) ? bSum.costBreakup.inverter : option.costBreakup.inverter },
    ];
    if (option.costBreakup.backupInverter > 0) {
      defaultItems.push({ id: 'backupInverter', label: 'Backup Off-grid Inverter', value: option.costBreakup.backupInverter });
    }
    if (option.costBreakup.battery > 0) {
      defaultItems.push({ id: 'battery', label: option.costBreakup.backupInverter > 0 ? 'Backup Battery Storage' : 'Battery Storage', value: option.costBreakup.battery });
    }
    const hasCabling = Boolean(option.costBreakup?.includeCabling || input?.includeCabling);
    const cablingAcLen = option.costBreakup?.acCableLengthM ?? (Number(input?.acCableLengthM) || 0);
    const cablingDcLen = option.costBreakup?.dcCableLengthM ?? (Number(input?.dcCableLengthM) || 0);
    const cablingVal = (isBuildingMode && bSum?.costBreakup) ? (bSum.costBreakup.cabling || 0) : (option.costBreakup.cabling || 0);
    const cablingLabel = `AC & DC Solar Cabling (${cablingAcLen}m AC, ${cablingDcLen}m DC)`;

    const transportVal = (isBuildingMode && bSum?.costBreakup && bSum.costBreakup.transport !== undefined)
      ? bSum.costBreakup.transport
      : (option.costBreakup.transport !== undefined ? option.costBreakup.transport : 3000);

    defaultItems.push(
      { id: 'safetyAndEarthing', label: 'Safety and earthing', value: (isBuildingMode && bSum?.costBreakup) ? bSum.costBreakup.safetyAndEarthing : option.costBreakup.safetyAndEarthing },
      { id: 'wiringExcludingCable', label: 'Wiring excluding cable cost', value: (isBuildingMode && bSum?.costBreakup) ? bSum.costBreakup.wiringExcludingCable : option.costBreakup.wiringExcludingCable },
      ...(hasCabling ? [{ id: 'cabling', label: cablingLabel, value: cablingVal }] : []),
      { id: 'installation', label: 'Installation & Commissioning', value: (isBuildingMode && bSum?.costBreakup) ? bSum.costBreakup.installation : option.costBreakup.installation },
      { id: 'consultancy', label: 'Consultancy', value: (isBuildingMode && bSum?.costBreakup) ? bSum.costBreakup.consultancy : option.costBreakup.consultancy },
      { id: 'transport', label: 'Transport Cost', value: transportVal }
    );

    // If config doesn't exist for this sysType, seed it
    if (!state.breakupConfig[sysType]) {
      state.breakupConfig[sysType] = defaultItems.map(di => ({
        id: di.id,
        label: di.label,
        isHeader: false,
        isHidden: false,
        isOverride: false,
        overrideValue: di.value
      }));
    } else {
      // Migrate legacy electricalSafetyAndWiring to separate items if present
      const oldIdx = state.breakupConfig[sysType].findIndex(x => x.id === 'electricalSafetyAndWiring');
      if (oldIdx !== -1) {
        const oldItem = state.breakupConfig[sysType][oldIdx];
        state.breakupConfig[sysType].splice(oldIdx, 1,
          {
            id: 'safetyAndEarthing',
            label: 'Safety and earthing',
            isHeader: false,
            isHidden: oldItem.isHidden,
            isOverride: false,
            overrideValue: option.costBreakup.safetyAndEarthing,
          },
          {
            id: 'wiringExcludingCable',
            label: 'Wiring excluding cable cost',
            isHeader: false,
            isHidden: oldItem.isHidden,
            isOverride: false,
            overrideValue: option.costBreakup.wiringExcludingCable,
          }
        );
      }
      // Sync optional cabling item into existing breakupConfig when toggled on/off
      const cabIdx = state.breakupConfig[sysType].findIndex(x => x.id === 'cabling');
      if (hasCabling && cabIdx === -1) {
        const wireIdx = state.breakupConfig[sysType].findIndex(x => x.id === 'wiringExcludingCable');
        const insertAt = wireIdx !== -1 ? wireIdx + 1 : state.breakupConfig[sysType].length;
        state.breakupConfig[sysType].splice(insertAt, 0, {
          id: 'cabling',
          label: cablingLabel,
          isHeader: false,
          isHidden: false,
          isOverride: false,
          overrideValue: cablingVal,
        });
      } else if (hasCabling && cabIdx !== -1) {
        state.breakupConfig[sysType][cabIdx].label = cablingLabel;
      } else if (!hasCabling && cabIdx !== -1) {
        state.breakupConfig[sysType].splice(cabIdx, 1);
      }

      // Ensure Transport Cost item is present in existing breakupConfig
      if (!state.breakupConfig[sysType].some(x => x.id === 'transport')) {
        state.breakupConfig[sysType].push({
          id: 'transport',
          label: 'Transport Cost',
          isHeader: false,
          isHidden: false,
          isOverride: false,
          overrideValue: transportVal,
        });
      }
    }

    let configList = state.breakupConfig[sysType];
    let preTaxSubtotal = 0;
    let finalItems = [];

    configList.forEach(c => {
      let item = { ...c };
      if (!c.isHeader) {
        let di = defaultItems.find(x => x.id === c.id);
        if (c.id === 'inverter' && di && (/^(On-grid|Hybrid|Off-grid) Inverter$/i.test(c.label || '') || /^Separate (On-grid|Hybrid|Off-grid) Inverters/i.test(c.label || ''))) {
          item.label = di.label;
          c.label = di.label;
        }
        let computedValue = di ? di.value : 0;
        item.value = c.isOverride ? c.overrideValue : computedValue;
        if (!c.isHidden) {
          preTaxSubtotal += item.value;
        }
      }
      finalItems.push(item);
    });

    // Contingency
    let configContingency = state.breakupConfigContingency && state.breakupConfigContingency[sysType] !== undefined ? state.breakupConfigContingency[sysType] : null;
    const contingency = configContingency !== null ? configContingency : preTaxSubtotal * ((input.contingencyRate || 0) / 100);
    const costBeforeMargin = preTaxSubtotal + contingency;

    // Margin (default 25% of pre-tax component costs + contingency)
    let defaultMarginRate = (config && config.pricing && config.pricing.marginRate !== undefined) ? config.pricing.marginRate : 25;
    let marginRate = (state.breakupConfigMarginPct && state.breakupConfigMarginPct[sysType] !== undefined)
      ? state.breakupConfigMarginPct[sysType]
      : defaultMarginRate;
    const margin = costBeforeMargin * (marginRate / 100);
    const taxableAmount = costBeforeMargin + margin;

    // GST calculated AFTER margin on taxable supply value
    const goodsShare = 0.70;
    const servicesShare = 0.30;
    const effectiveGstRate = (goodsShare * 5) + (servicesShare * 18);
    let configGst = state.breakupConfigGst && state.breakupConfigGst[sysType] !== undefined ? state.breakupConfigGst[sysType] : null;
    const gst = configGst !== null ? configGst : taxableAmount * (effectiveGstRate / 100);

    option.costBreakup.effectiveGstRate = effectiveGstRate;
    option.costBreakup.gst = gst;
    option.costBreakup.contingency = contingency;
    option.costBreakup.costBeforeMargin = costBeforeMargin;
    option.costBreakup.marginRate = marginRate;
    option.costBreakup.margin = margin;
    option.costBreakup.taxableAmount = taxableAmount;
    option.costBreakup.baseCostInclGst = taxableAmount;

    if ($("hideCost")?.checked) {
      option.totalPreSubsidy = 0;
      option.subsidy = 0;
      option.netCost = 0;
    } else {
      if (isBuildingMode && bSum) {
        const hasManualOverrides = configList.some(c => c.isOverride) ||
          (state.breakupConfigGst && state.breakupConfigGst[sysType] !== undefined) ||
          (state.breakupConfigContingency && state.breakupConfigContingency[sysType] !== undefined) ||
          (state.breakupConfigMarginPct && state.breakupConfigMarginPct[sysType] !== undefined);
        
        const isSelectedSysType = (state.selectedSystemIndex !== null && estimate.options[state.selectedSystemIndex] === option) ||
          (state.selectedSystemIndex === null && option === estimate.recommended);
        if (hasManualOverrides) {
          option.totalPreSubsidy = Math.round(taxableAmount + gst);
          option.subsidy = bSum.totalSubsidy;
          option.netCost = Math.max(option.totalPreSubsidy - option.subsidy, 0);
          if (isSelectedSysType && option.systemType === "ongrid") {
            bSum.totalBuildingGrossCost = option.totalPreSubsidy;
            bSum.totalNetCost = option.netCost;
          }
        } else {
          option.totalPreSubsidy = bSum.totalBuildingGrossCost;
          option.subsidy = bSum.totalSubsidy;
          option.netCost = bSum.totalNetCost;
        }
      } else {
        option.totalPreSubsidy = Math.round(taxableAmount + gst);
        option.netCost = Math.max(option.totalPreSubsidy - (option.subsidy || 0), 0);
      }
    }
    
    option.paybackYears = option.annualSavings > 0 && option.netCost > 0 ? option.netCost / option.annualSavings : 0;
    option.roiPercent = option.netCost > 0 ? (option.annualSavings / option.netCost) * 100 : Infinity;

    // Keep Panel Category Options (A, B, C) 100% in sync with actual Total (Inc. GST & Margin)
    const activeCat = normalizePanelCategory(state.selectedPanelCategory || input.selectedPanelCategory || "C");
    if (isBuildingMode && bSum) {
      const hasManualOverrides = configList.some(c => c.isOverride) ||
        (state.breakupConfigGst && state.breakupConfigGst[sysType] !== undefined) ||
        (state.breakupConfigContingency && state.breakupConfigContingency[sysType] !== undefined) ||
        (state.breakupConfigMarginPct && state.breakupConfigMarginPct[sysType] !== undefined);
      option.selectedPanelCategory = activeCat;
      bSum.selectedPanelCategory = activeCat;
      if (!hasManualOverrides && Array.isArray(bSum.panelTierOptions) && bSum.panelTierOptions.length === 3) {
        // Preserve Building Ledger tier options computed with exact building DCR flag & pre-tax components
        option.panelTierOptions = bSum.panelTierOptions;
      } else {
        const panelsItem = finalItems.find((it) => it.id === "panels");
        const panelsVal = (panelsItem && !panelsItem.isHidden) ? (panelsItem.value || 0) : 0;
        const otherPreTax = preTaxSubtotal - panelsVal;
        const effDcWp = (bSum.totalBuildingCapacityKw || 0) * 1000;
        const pTypeStr = String(bSum.panelType || input.panelType || "dcr").toLowerCase();
        const isDcrFlag = !pTypeStr.includes("nondcr") && !pTypeStr.includes("non_dcr") && (pTypeStr.startsWith("dcr") || pTypeStr.includes("_dcr"));
        if (effDcWp > 0) {
          const activePerfWp = Number(config?.performance?.panelWp) || Number(bSum.panelWp) || 550;
          option.panelTierOptions = calculatePanelTierOptions({
            dcCapacityWp: effDcWp,
            otherPreTax,
            activePanelWp: activePerfWp,
            fallbackPanelWp: activePerfWp,
            subsidy: option.subsidy || 0,
            contingencyRate: input.contingencyRate || (config?.pricing?.contingencyRate || 0),
            contingencyOverride: configContingency,
            marginRate,
            effectiveGstRate,
            gstOverride: configGst,
            isDcr: isDcrFlag,
            selectedTier: activeCat,
            pricing: config?.pricing || DEFAULT_CONFIG.pricing,
          });
          const isSelectedSysType = (state.selectedSystemIndex !== null && estimate.options[state.selectedSystemIndex] === option) ||
            (state.selectedSystemIndex === null && option === estimate.recommended);
          if (isSelectedSysType && option.systemType === "ongrid") {
            bSum.panelTierOptions = option.panelTierOptions;
          }
        }
      }
    } else {
      const panelsItem = finalItems.find((it) => it.id === "panels");
      const panelsVal = (panelsItem && !panelsItem.isHidden) ? (panelsItem.value || 0) : 0;
      const otherPreTax = preTaxSubtotal - panelsVal;
      const effDcWp = (option.dcCapacityKw || 0) * 1000;
      const pTypeStr = String(option.panelType || input.panelType || "dcr").toLowerCase();
      const isDcrFlag = !pTypeStr.includes("nondcr") && !pTypeStr.includes("non_dcr") && (pTypeStr.startsWith("dcr") || pTypeStr.includes("_dcr"));
      if (effDcWp > 0) {
        const activePerfWp = Number(config?.performance?.panelWp) || Number(input?.panelWp) || 550;
        const pricingCfg = config?.pricing || DEFAULT_CONFIG.pricing;
        const sRate = pricingCfg.structureRates?.[input.structureType] !== undefined ? Number(pricingCfg.structureRates[input.structureType]) : 5.3;
        const wRate = Number(pricingCfg.wiringRatePerW) || 0;
        const iRate = pricingCfg.installationRatePerW !== undefined ? Number(pricingCfg.installationRatePerW) : 2.5;
        const cRate = pricingCfg.consultancyRatePerW !== undefined ? Number(pricingCfg.consultancyRatePerW) : 1;
        const varSum = finalItems.reduce((acc, it) => (["structure", "wiring", "installation", "consultancy"].includes(it.id) && !it.isHidden ? acc + (it.value || 0) : acc), 0);
        const fixedOtherPreTax = Math.max(0, otherPreTax - varSum);
        const perWpOtherRate = sRate + wRate + iRate + cRate;
        option.selectedPanelCategory = activeCat;
        option.panelTierOptions = calculatePanelTierOptions({
          dcCapacityWp: effDcWp,
          otherPreTax,
          fixedOtherPreTax,
          perWpOtherRate,
          activePanelWp: activePerfWp,
          fallbackPanelWp: activePerfWp,
          subsidy: option.subsidy || 0,
          contingencyRate: input.contingencyRate || (pricingCfg.contingencyRate || 0),
          contingencyOverride: configContingency,
          marginRate,
          effectiveGstRate,
          gstOverride: configGst,
          isDcr: isDcrFlag,
          selectedTier: activeCat,
          pricing: pricingCfg,
        });
      }
    }

    if (option.financing) {
      const effBill = input.monthlyBill > 0 ? input.monthlyBill : (option.currentBillBreakdown?.total || 0);
      const dpPct = (input.loanDownPaymentPct !== undefined && input.loanDownPaymentPct !== null && !isNaN(input.loanDownPaymentPct) && Number(input.loanDownPaymentPct) >= 0)
        ? Number(input.loanDownPaymentPct)
        : 10;
      option.financing = calculateSolarFinancing({
        netCost: option.netCost,
        totalPreSubsidy: option.totalPreSubsidy,
        subsidy: option.subsidy,
        monthlyBill: effBill,
        monthlySavings: option.monthlySavings,
        lifetimeSavings: option.lifetimeSavings,
        paymentMode: input.paymentMode || "upfront",
        loanAmountOverride: input.loanAmount,
        downPaymentPct: dpPct,
        downPaymentOverride: input.loanDownPayment,
        interestRatePct: (input.loanInterestRate !== undefined && input.loanInterestRate !== null && !isNaN(input.loanInterestRate))
          ? Number(input.loanInterestRate)
          : (config?.financing?.defaultInterestRatePct ?? 7),
        loanMonthlyEmiOverride: input.loanMonthlyEmi,
        loanTenureMonthsOverride: input.loanTenureMonths,
      });
    }

    option.costBreakupList = finalItems;
  });
}

function captureFormValues() {
  const values = {};
  const ignoredTypes = new Set(["file", "password"]);
  const ignoredIds = new Set(["searchProposalInput", "presetSelect"]);

  document.querySelectorAll("input, select, textarea").forEach((el) => {
    if (!el.id || ignoredIds.has(el.id) || ignoredTypes.has(el.type)) return;
    if (el.type === "checkbox") {
      values[el.id] = el.checked;
    } else {
      values[el.id] = el.value;
    }
  });
  return values;
}

function buildProposalSnapshot() {
  const input = readInput();
  const config = readConfig();
  const formValues = captureFormValues();

  // Structured Rates snapshot for direct inspection and export
  const rates = {
    tierADcrRate: numberValue("tierADcrRate"),
    tierANonDcrRate: numberValue("tierANonDcrRate"),
    tierBDcrRate: numberValue("tierBDcrRate"),
    tierBNonDcrRate: numberValue("tierBNonDcrRate"),
    tierCDcrRate: numberValue("panelDcrRate"),
    panelDcrRate: numberValue("panelDcrRate"),
    panelNonDcrRate: numberValue("panelNonDcrRate"),
    tierAWp: numberValue("tierAWp"),
    tierBWp: numberValue("tierBWp"),
    tierCWp: numberValue("tierCWp"),
    batteryRate: numberValue("batteryRate"),
    hotDipStructureRate: numberValue("hotDipStructureRate"),
    galvalumeStructureRate: numberValue("galvalumeStructureRate"),
    gpPurlinStructureRate: numberValue("gpPurlinStructureRate"),
    wiringRate: numberValue("wiringRate"),
    acCableRate: numberValue("acCableRate"),
    dcRedCableRate: numberValue("dcRedCableRate"),
    dcBlackCableRate: numberValue("dcBlackCableRate"),
    installationRate: numberValue("installationRate"),
    consultancyRate: numberValue("consultancyRate"),
    transportCost: numberValue("transportCost"),
    contingencyRate: numberValue("contingencyRate"),
    marginRate: numberValue("marginRate"),
    panelWp: numberValue("panelWp"),
    dailyGeneration: numberValue("dailyGeneration"),
    shadingLoss: numberValue("shadingLoss"),
    orientationLoss: numberValue("orientationLoss"),
    systemLoss: numberValue("systemLoss"),
    degradationRate: numberValue("degradationRate"),
    panelEfficiency: numberValue("panelEfficiency"),
    batteryDod: numberValue("batteryDod"),
    inverterEfficiency: numberValue("inverterEfficiency"),
    selfConsumptionPct: numberValue("selfConsumptionPct"),
    fixedCharge: numberValue("fixedCharge"),
    electricityDuty: numberValue("electricityDuty"),
    tariffEscalation: numberValue("tariffEscalation"),
    savingsMethod: $("savingsMethod")?.value || "marginal",
    slabRate1: numberValue("slabRate1"),
    slabRate2: numberValue("slabRate2"),
    slabRate3: numberValue("slabRate3"),
    slabRate4: numberValue("slabRate4"),
  };

  // Structured Loans snapshot (preserve 0% rates / down payments accurately)
  const finiteField = (id, fallback) => {
    const el = $(id);
    if (!el || el.value === "") return fallback;
    const v = parseFloat(el.value);
    return Number.isFinite(v) ? v : fallback;
  };
  const loans = {
    paymentMode: $("paymentMode")?.value || "upfront",
    loanInterestRate: finiteField("loanInterestRate", 7),
    loanDownPaymentPct: finiteField("loanDownPaymentPct", 10),
    loanAmount: numberValue("loanAmount") || 0,
    loanMonthlyEmi: numberValue("loanMonthlyEmi") || 0,
    loanTenureMonths: finiteField("loanTenureMonths", 0),
    internalPaymentMode: $("internalPaymentMode")?.value || "upfront",
    internalLoanInterestRate: finiteField("internalLoanInterestRate", 7),
    internalLoanAmount: numberValue("internalLoanAmount") || 0,
    internalLoanMonthlyEmi: numberValue("internalLoanMonthlyEmi") || 0,
    internalLoanTenureMonths: finiteField("internalLoanTenureMonths", 0),
  };

  // Structured Sizing & Overrides snapshot
  const sizing = {
    billBreakdownManualOverride: Boolean(state.billBreakdownManualOverride),
    capacityOverride: numberValue("capacityOverride"),
    inverterOverride: numberValue("inverterOverride"),
    inverterModelOverride: $("inverterModelOverride")?.value || "auto",
    batteryOverride: numberValue("batteryOverride"),
    backupLoad: numberValue("backupLoad"),
    backupHours: numberValue("backupHours"),
    savingsMethod: $("savingsMethod")?.value || "marginal",
    goal: $("goal")?.value || "ongrid",
    panelType: $("panelType")?.value || "dcr",
    panelSpec: state.panelSpec || "",
    panelSpecCustom: state.panelSpecCustom || "",
    isCustomPanelSpec: state.isCustomPanelSpec || false,
    subsidyCategory: $("subsidyCategory")?.value || "residential",
    structureType: $("structureType")?.value || "galvalume",
    selectedSystemIndex: state.selectedSystemIndex,
    selectedPanelCategory: normalizePanelCategory(state.selectedPanelCategory || "C"),
    ongridBackup: state.ongridBackup,
    costOverrides: state.costOverrides ? JSON.parse(JSON.stringify(state.costOverrides)) : {},
    systemIncludesText: state.systemIncludesText ? JSON.parse(JSON.stringify(state.systemIncludesText)) : {},
    breakupConfig: state.breakupConfig ? JSON.parse(JSON.stringify(state.breakupConfig)) : null,
    breakupConfigGst: state.breakupConfigGst ? JSON.parse(JSON.stringify(state.breakupConfigGst)) : null,
    breakupConfigContingency: state.breakupConfigContingency ? JSON.parse(JSON.stringify(state.breakupConfigContingency)) : null,
    breakupConfigMarginPct: state.breakupConfigMarginPct ? JSON.parse(JSON.stringify(state.breakupConfigMarginPct)) : null,
    savingsConfig: state.savingsConfig ? JSON.parse(JSON.stringify(state.savingsConfig)) : null,
    billConfig: state.billConfig ? JSON.parse(JSON.stringify(state.billConfig)) : null,
  };

  const reportDisplay = {
    showCadDiagram: $("showCadDiagram")?.checked !== false,
    hidePayback: $("hidePayback")?.checked || false,
    hideAreaFit: $("hideAreaFit")?.checked || false,
    hideSubsidy: $("hideSubsidy")?.checked || false,
    hideCost: $("hideCost")?.checked || false,
    hideFinancing: $("hideFinancing")?.checked || false,
    hideBankDetails: $("hideBankDetails")?.checked || false,
    hideDcLogo: $("hideDcLogo")?.checked || false,
    hideOtherPanelCategories: $("hideOtherPanelCategories")?.checked || false,
    showFinancialBreakup: $("showFinancialBreakup")?.checked || false,
    partnerCompany: getActivePartnerCompany(),
    selectedPartnerId: getActivePartnerCompany().id,
    solarInstalled: $("solarInstalled")?.checked || false,
    proposalSerialNo: $("proposalSerialNo")?.value || getNextProposalSerialNo(),
    customerAddress: $("customerAddress")?.value || "Pune, Maharashtra",
    saveEnergyCharges: $("saveEnergyCharges")?.checked !== false,
    saveElectricityDuty: $("saveElectricityDuty")?.checked !== false,
    saveWheelingFac: $("saveWheelingFac")?.checked !== false,
    saveTodRebate: $("saveTodRebate")?.checked !== false,
  };

  const cad = getActiveRooftopCAD();
  const cadState = cad && typeof cad.serialize === "function" ? cad.serialize() : null;

  const serializedState = {
    meters: state.meters ? JSON.parse(JSON.stringify(state.meters)) : [],
    meteringMode: state.meteringMode || "single",
    allocationStrategy: state.allocationStrategy || "proportional",
    extractedBill: state.extractedBill ? JSON.parse(JSON.stringify(state.extractedBill)) : null,
    costOverrides: state.costOverrides ? JSON.parse(JSON.stringify(state.costOverrides)) : {},
    systemIncludesText: state.systemIncludesText ? JSON.parse(JSON.stringify(state.systemIncludesText)) : {},
    breakupConfig: state.breakupConfig ? JSON.parse(JSON.stringify(state.breakupConfig)) : {},
    breakupConfigGst: state.breakupConfigGst ? JSON.parse(JSON.stringify(state.breakupConfigGst)) : {},
    breakupConfigContingency: state.breakupConfigContingency ? JSON.parse(JSON.stringify(state.breakupConfigContingency)) : {},
    breakupConfigMarginPct: state.breakupConfigMarginPct ? JSON.parse(JSON.stringify(state.breakupConfigMarginPct)) : {},
    savingsConfig: state.savingsConfig ? JSON.parse(JSON.stringify(state.savingsConfig)) : {},
    billConfig: state.billConfig ? JSON.parse(JSON.stringify(state.billConfig)) : {},
    selectedSystemIndex: state.selectedSystemIndex,
    selectedPanelCategory: normalizePanelCategory(state.selectedPanelCategory || "C"),
    ongridBackup: state.ongridBackup,
  };

  const stateData = {
    version: 2,
    formValues,
    rates,
    loans,
    sizing,
    reportDisplay,
    cad: cadState,
    state: serializedState,
    input,
    config,
    proposalMode: state.proposalMode || "single",
    buildingConfig: state.proposalMode === "multi_building" && state.buildingConfig ? JSON.parse(JSON.stringify(state.buildingConfig)) : null,
    buildingFlats: state.proposalMode === "multi_building" && state.buildingFlats ? JSON.parse(JSON.stringify(state.buildingFlats)) : [],
  };

  const custName = input.customerName || $("customerName")?.value || $("internalCustomerName")?.value || "Draft Customer";
  const mobile = input.mobileNumber || $("mobileNumber")?.value || $("internalMobileNumber")?.value || "";
  const email = input.emailAddress || $("emailAddress")?.value || $("internalEmailAddress")?.value || "";
  const serialNo = reportDisplay.proposalSerialNo || $("proposalSerialNo")?.value || getNextProposalSerialNo();
  const sysCap = state.estimates?.recommended?.dcCapacityKw || formValues.capacityOverride || "";
  const totCost = state.estimates?.recommended?.netCost || 0;

  return {
    customerName: custName,
    mobileNumber: mobile,
    emailAddress: email,
    proposalSerialNo: serialNo,
    systemCapacityKw: sysCap,
    totalCost: totCost,
    stateData
  };
}

async function saveProposalData() {
  const btnInternal = $("saveProposalButtonInternal");
  const btnSidebar = $("sidebarSaveProposalBtn");
  const origTextInternal = btnInternal ? btnInternal.textContent : "Save Data 💾";
  const origTextSidebar = btnSidebar ? btnSidebar.textContent : "Save Data 💾";

  const setButtonsText = (txt, color) => {
    if (btnInternal) {
      btnInternal.textContent = txt;
      if (color) {
        btnInternal.style.borderColor = color;
        btnInternal.style.color = color;
      }
    }
    if (btnSidebar) {
      btnSidebar.textContent = txt;
      if (color) {
        btnSidebar.style.borderColor = color;
        btnSidebar.style.color = color;
      }
    }
  };

  const resetButtons = () => {
    if (btnInternal) {
      btnInternal.textContent = origTextInternal;
      btnInternal.style.borderColor = "var(--line)";
      btnInternal.style.color = "";
    }
    if (btnSidebar) {
      btnSidebar.textContent = origTextSidebar;
      btnSidebar.style.borderColor = "";
      btnSidebar.style.color = "";
    }
  };

  setButtonsText("Saving...", null);

  const snapshot = buildProposalSnapshot();
  let serialNo = ($("proposalSerialNo")?.value || $("sidebarProposalSerialNo")?.value || state.currentProposalSerialNo || "").trim();
  if (!serialNo) {
    serialNo = getNextProposalSerialNo();
  }
  if ($("proposalSerialNo")) $("proposalSerialNo").value = serialNo;
  if ($("sidebarProposalSerialNo")) $("sidebarProposalSerialNo").value = serialNo;
  state.currentProposalSerialNo = serialNo;
  snapshot.proposalSerialNo = serialNo;
  if (snapshot.stateData?.reportDisplay) snapshot.stateData.reportDisplay.proposalSerialNo = serialNo;
  if (snapshot.stateData?.formValues) snapshot.stateData.formValues.proposalSerialNo = serialNo;

  // Check if we are creating a brand new proposal or editing an older saved proposal
  const isNewProposal = !state.currentProposalId && !state.currentServerId;
  const recordId = state.currentProposalId || ("prop_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7));
  state.currentProposalId = recordId;

  const proposalRecord = {
    id: recordId,
    customerName: snapshot.customerName,
    mobileNumber: snapshot.mobileNumber,
    emailAddress: snapshot.emailAddress,
    proposalSerialNo: serialNo,
    systemCapacityKw: snapshot.systemCapacityKw,
    totalCost: snapshot.totalCost,
    savedAt: new Date().toISOString(),
    stateData: snapshot.stateData
  };

  // 1. Cache to local storage immediately: UPDATE IN PLACE BY SERIAL NUMBER OR ID (Never duplicate)
  try {
    let savedList = [];
    try {
      const raw = localStorage.getItem("solar_saved_proposals");
      if (raw) savedList = JSON.parse(raw);
    } catch (_) {}
    if (!Array.isArray(savedList)) savedList = [];

    // If saving as a brand new proposal, check if serialNo is already taken in localStorage
    if (isNewProposal) {
      const duplicateSerial = savedList.some(p => p.proposalSerialNo === serialNo);
      if (duplicateSerial) {
        serialNo = getNextProposalSerialNo(savedList);
        proposalRecord.proposalSerialNo = serialNo;
        state.currentProposalSerialNo = serialNo;
        if ($("proposalSerialNo")) $("proposalSerialNo").value = serialNo;
        if ($("sidebarProposalSerialNo")) $("sidebarProposalSerialNo").value = serialNo;
        if (proposalRecord.stateData?.reportDisplay) proposalRecord.stateData.reportDisplay.proposalSerialNo = serialNo;
        if (proposalRecord.stateData?.formValues) proposalRecord.stateData.formValues.proposalSerialNo = serialNo;
      }
    }

    const existingIdx = savedList.findIndex(p =>
      (!isNewProposal && recordId && p.id === recordId) ||
      (!isNewProposal && serialNo && p.proposalSerialNo === serialNo)
    );

    if (existingIdx >= 0) {
      // UPDATE EXISTING ENTRY IN PLACE WITH THE SAME PROPOSAL NUMBER
      proposalRecord.id = savedList[existingIdx].id || recordId;
      state.currentProposalId = proposalRecord.id;
      savedList[existingIdx] = proposalRecord;
    } else {
      // New proposal: prepend
      savedList.unshift(proposalRecord);
    }

    if (savedList.length > 50) savedList = savedList.slice(0, 50);
    localStorage.setItem("solar_saved_proposals", JSON.stringify(savedList));
    localStorage.setItem("solar_proposal_last_saved", JSON.stringify(proposalRecord));
    updateProposalStatusBadge("saved", serialNo);
  } catch (err) {
    console.warn("Could not save to localStorage", err);
  }

  // 2. Persist to backend server / database (update in place by id or proposalSerialNo)
  let serverSaved = false;
  try {
    const res = await fetch("/api/save-proposal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: state.currentServerId || null,
        proposalId: state.currentProposalId || recordId,
        isNewProposal: isNewProposal,
        customerName: snapshot.customerName,
        mobileNumber: snapshot.mobileNumber,
        emailAddress: snapshot.emailAddress,
        proposalSerialNo: serialNo,
        proposal_serial_no: serialNo,
        systemCapacityKw: snapshot.systemCapacityKw,
        totalCost: snapshot.totalCost,
        stateData: snapshot.stateData
      })
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.success) {
        serverSaved = true;
        if (data.id) {
          state.currentServerId = data.id;
        }
        // If server auto-advanced serialNo to avoid duplicate in database
        if (data.proposalSerialNo && data.proposalSerialNo !== serialNo) {
          serialNo = data.proposalSerialNo;
          state.currentProposalSerialNo = serialNo;
          if ($("proposalSerialNo")) $("proposalSerialNo").value = serialNo;
          if ($("sidebarProposalSerialNo")) $("sidebarProposalSerialNo").value = serialNo;
          proposalRecord.proposalSerialNo = serialNo;
          if (proposalRecord.stateData?.reportDisplay) proposalRecord.stateData.reportDisplay.proposalSerialNo = serialNo;
          if (proposalRecord.stateData?.formValues) proposalRecord.stateData.formValues.proposalSerialNo = serialNo;

          // Sync updated serial number back to localStorage record
          try {
            const currentSaved = JSON.parse(localStorage.getItem("solar_saved_proposals") || "[]");
            const idx = currentSaved.findIndex(p => p.id === proposalRecord.id);
            if (idx >= 0) {
              currentSaved[idx].proposalSerialNo = serialNo;
              localStorage.setItem("solar_saved_proposals", JSON.stringify(currentSaved));
            }
          } catch (_) {}
          updateProposalStatusBadge("saved", serialNo);
        }
        console.log("Proposal saved to server:", data.id || serialNo);
      }
    }
  } catch (e) {
    console.warn("Server save skipped or offline:", e);
  }

  // 3. Automatically sync saved customer proposal with CRM leads & meter-based category
  try {
    const syncedLeads = await syncSavedCustomersWithLeads();
    const matchedLead = (Array.isArray(syncedLeads) ? syncedLeads : []).find(
      (l) => l.proposal_serial_no === serialNo
    ) || null;
    const savedCategory = snapshot.stateData?.input?.consumerCategory || $("consumerCategory")?.value || "LT-I";
    const isResCategory = isResidentialMeterCategory(savedCategory);
    if (matchedLead) {
      // Auto-set Residential / Commercial-Industrial from meter type for newly saved proposals or if unset
      const hasExplicitFlag = Array.isArray(matchedLead.notes) && matchedLead.notes.some((n) => n && n.type === "subsidy_flag_meta");
      if (isNewProposal || !hasExplicitFlag) {
        matchedLead.is_subsidy = isResCategory;
        await setLeadSubsidyFlag(matchedLead.id, isResCategory);
      }
      // Save uploaded electricity bill from Required Proposal Form straight to Google Drive
      if (pendingNewProposalBill) {
        const consumerNo =
          pendingNewProposalBill.consumerNumber ||
          snapshot.stateData?.extractedBill?.fields?.consumerNo ||
          snapshot.stateData?.input?.consumerNumber ||
          "";
        await uploadPendingElectricityBillToDrive({
          leadId: matchedLead.id,
          proposalSerialNo: serialNo,
          customerName: snapshot.customerName,
          mobileNumber: snapshot.mobileNumber,
          consumerCategory: savedCategory,
          consumerNumber: consumerNo,
        });
      }
    }
  } catch (syncErr) {
    console.warn("Could not sync saved proposal to CRM leads:", syncErr);
  }

  if (serverSaved) {
    setButtonsText(isNewProposal ? "Saved! ✅" : "Updated! ✅", "var(--primary-green, #10b981)");
  } else {
    setButtonsText(isNewProposal ? "Saved locally! 💾" : "Updated locally! 💾", "var(--primary-green, #10b981)");
  }
  setTimeout(resetButtons, 2500);
}

function cloneProposalForCustomer(newCustomerName = null, newMobile = null, newEmail = null, newAddress = null) {
  let name = newCustomerName;
  if (!name || typeof name !== "string") {
    const currentName = $("customerName")?.value || $("internalCustomerName")?.value || "";
    const defaultVal = currentName ? `${currentName} (New)` : "New Customer";
    const entered = (typeof window !== "undefined" && window.prompt) ? window.prompt("Enter new customer name to clone this proposal:", defaultVal) : defaultVal;
    if (!entered || !entered.trim()) return null;
    name = entered.trim();
  }

  // 1. Update customer name across all form fields
  if ($("customerName")) $("customerName").value = name;
  if ($("internalCustomerName")) $("internalCustomerName").value = name;
  if ($("proposalToCustomerName")) $("proposalToCustomerName").textContent = name;

  const isBuilding = state.proposalMode === "multi_building" || state.proposalScope === "building";
  if (isBuilding || state.buildingConfig || state.buildingData) {
    if (state.buildingConfig) {
      state.buildingConfig.buildingName = name;
      if (newAddress) state.buildingConfig.buildingAddress = newAddress;
    }
    if (state.buildingData) {
      state.buildingData.buildingName = name;
      if (newAddress) state.buildingData.buildingAddress = newAddress;
    }
    if ($("buildingNameInput")) $("buildingNameInput").value = name;
    if (newAddress && $("buildingAddressInput")) $("buildingAddressInput").value = newAddress;
  }

  // 2. Update contact details if provided
  if (newMobile !== null && newMobile !== undefined) {
    if ($("mobileNumber")) $("mobileNumber").value = newMobile;
    if ($("internalMobileNumber")) $("internalMobileNumber").value = newMobile;
    if ($("proposalToCustomerPhone")) $("proposalToCustomerPhone").textContent = newMobile || "—";
  }
  if (newEmail !== null && newEmail !== undefined) {
    if ($("emailAddress")) $("emailAddress").value = newEmail;
    if ($("internalEmailAddress")) $("internalEmailAddress").value = newEmail;
  }
  if (newAddress !== null && newAddress !== undefined) {
    if ($("customerAddress")) $("customerAddress").value = newAddress;
    if ($("proposalToCustomerAddress")) $("proposalToCustomerAddress").textContent = newAddress || "Pune, Maharashtra";
  }

  // 3. Generate a fresh proposal serial number
  let savedList = [];
  try {
    const raw = localStorage.getItem("solar_saved_proposals");
    if (raw) savedList = JSON.parse(raw);
  } catch (_) {}
  const newSerial = getNextProposalSerialNo(savedList);
  state.currentProposalId = null;
  state.currentServerId = null;
  state.currentProposalSerialNo = newSerial;
  if ($("proposalSerialNo")) $("proposalSerialNo").value = newSerial;
  if ($("sidebarProposalSerialNo")) $("sidebarProposalSerialNo").value = newSerial;
  updateProposalStatusBadge("new", newSerial);

  // 4. Save proposal immediately as a new entry
  saveProposalData();

  // 5. Switch to proposal tab and re-render
  if (typeof switchWorkspaceTab === "function") {
    switchWorkspaceTab("proposal");
  }
  if (typeof render === "function") {
    render();
  }

  return { customerName: name, proposalSerialNo: newSerial };
}

/**
 * Permanently deletes a proposal from both localStorage and server cloud database.
 * If the proposal is currently open in the workspace, resets workspace to a fresh new proposal.
 * @param {string|object} proposalOrId Proposal object or string ID
 * @returns {Promise<{success: boolean, serverDeleted: boolean}>}
 */
async function deleteProposal(proposalOrId) {
  let id = null;
  let serialNo = null;
  let customerName = "";

  if (typeof proposalOrId === "string") {
    id = proposalOrId;
    serialNo = proposalOrId;
  } else if (proposalOrId && typeof proposalOrId === "object") {
    id = proposalOrId.id || proposalOrId.server_id || null;
    serialNo = proposalOrId.proposal_serial_no || proposalOrId.proposalSerialNo || proposalOrId.state_data?.reportDisplay?.proposalSerialNo || proposalOrId.stateData?.reportDisplay?.proposalSerialNo || null;
    customerName = proposalOrId.customer_name || proposalOrId.customerName || proposalOrId.state_data?.input?.customerName || proposalOrId.stateData?.input?.customerName || "";
  }

  // 1. Remove from localStorage
  try {
    const raw = localStorage.getItem("solar_saved_proposals");
    if (raw) {
      let list = JSON.parse(raw);
      if (Array.isArray(list)) {
        list = list.filter(item => {
          if (id && item.id === id) return false;
          if (serialNo && (item.proposalSerialNo === serialNo || item.proposal_serial_no === serialNo)) return false;
          if (id && (item.proposalSerialNo === id || item.proposal_serial_no === id)) return false;
          return true;
        });
        localStorage.setItem("solar_saved_proposals", JSON.stringify(list));
      }
    }
    const lastRaw = localStorage.getItem("solar_proposal_last_saved");
    if (lastRaw) {
      const lastSaved = JSON.parse(lastRaw);
      if ((id && (lastSaved.id === id || lastSaved.proposalSerialNo === id)) || (serialNo && (lastSaved.proposalSerialNo === serialNo || lastSaved.proposal_serial_no === serialNo))) {
        localStorage.removeItem("solar_proposal_last_saved");
      }
    }
  } catch (err) {
    console.warn("Could not delete from localStorage:", err);
  }

  // 2. Remove from Server Database
  let serverDeleted = false;
  if (typeof fetch !== "undefined") {
    try {
      const res = await fetch("/api/delete-proposal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, proposalSerialNo: serialNo })
      });
      if (res.ok) {
        const json = await res.json();
        if (json && json.success) serverDeleted = true;
      }
    } catch (err) {
      console.warn("Server proposal deletion skipped or error:", err);
    }
  }

  // 3. If currently viewing the deleted proposal in the workspace, reset to a fresh proposal
  const isActive = (state.currentProposalId && state.currentProposalId === id) ||
                   (state.currentServerId && state.currentServerId === id) ||
                   (serialNo && state.currentProposalSerialNo === serialNo);
  if (isActive) {
    createNewProposal();
  }

  return { success: true, serverDeleted };
}

function openChangeCustomerModal(suggestedName = null) {
  const modal = $("changeCustomerModal");
  if (!modal) return;
  const isBuilding = state.proposalMode === "multi_building" || state.proposalScope === "building";
  const buildingName = state.buildingConfig?.buildingName || state.buildingData?.buildingName || $("buildingNameInput")?.value;
  const buildingAddress = state.buildingConfig?.buildingAddress || state.buildingData?.buildingAddress || $("buildingAddressInput")?.value;
  const currentName = suggestedName || (isBuilding ? (buildingName || $("customerName")?.value || "") : ($("customerName")?.value || $("internalCustomerName")?.value || ""));
  const currentMobile = $("mobileNumber")?.value || $("internalMobileNumber")?.value || "";
  const currentEmail = $("emailAddress")?.value || $("internalEmailAddress")?.value || "";
  const currentAddress = isBuilding ? (buildingAddress || $("customerAddress")?.value || "Pune, Maharashtra") : ($("customerAddress")?.value || "Pune, Maharashtra");

  if ($("modalCustomerName")) $("modalCustomerName").value = currentName;
  if ($("modalMobileNumber")) $("modalMobileNumber").value = currentMobile;
  if ($("modalEmailAddress")) $("modalEmailAddress").value = currentEmail;
  if ($("modalCustomerAddress")) $("modalCustomerAddress").value = currentAddress;

  modal.style.display = "flex";
  setTimeout(() => $("modalCustomerName")?.focus(), 50);
}

function closeChangeCustomerModal() {
  const modal = $("changeCustomerModal");
  if (modal) modal.style.display = "none";
}

function exportCurrentProposalJSON() {
  const snapshot = buildProposalSnapshot();
  const exportPayload = {
    customerName: snapshot.customerName,
    mobileNumber: snapshot.mobileNumber,
    emailAddress: snapshot.emailAddress,
    proposalSerialNo: snapshot.proposalSerialNo,
    exportedAt: new Date().toISOString(),
    stateData: snapshot.stateData
  };

  const jsonStr = JSON.stringify(exportPayload, null, 2);
  const blob = new Blob([jsonStr], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safeFilename = `${snapshot.proposalSerialNo}_${snapshot.customerName}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  a.href = url;
  a.download = `Solar_Proposal_${safeFilename}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function importProposalJSONFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      if (!data) throw new Error("Empty JSON");
      window.loadProposalState(data);
      const name = data.customerName || data.stateData?.input?.customerName || data.state_data?.input?.customerName || "Proposal";
      alert(`Proposal "${name}" successfully loaded from file!`);
    } catch (err) {
      console.error("Failed to parse JSON proposal file", err);
      alert("Invalid proposal file format. Please ensure you are uploading a valid Solar Calculator JSON backup.");
    }
  };
  reader.readAsText(file);
}

async function searchProposals(query) {
  const listEl = $("proposalList");
  if (!listEl) return;
  listEl.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding: 20px;">Searching saved proposals...</div>';

  // 1. Gather local proposals from solar_saved_proposals and solar_proposal_last_saved
  let localProposals = [];
  try {
    const raw = localStorage.getItem("solar_saved_proposals");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) localProposals = parsed;
    }
  } catch (_) {}

  try {
    const lastRaw = localStorage.getItem("solar_proposal_last_saved");
    if (lastRaw) {
      const lastSaved = JSON.parse(lastRaw);
      const exists = localProposals.some(p =>
        (lastSaved.proposalSerialNo && p.proposalSerialNo === lastSaved.proposalSerialNo) ||
        (lastSaved.id && p.id === lastSaved.id)
      );
      if (!exists && (lastSaved.customerName || lastSaved.stateData)) {
        localProposals.unshift(lastSaved);
      }
    }
  } catch (_) {}

  const q = (query || "").toLowerCase().trim();
  const filteredLocal = localProposals.filter(p => {
    if (!q) return true;
    const name = (p.customerName || p.stateData?.input?.customerName || "").toLowerCase();
    const mob = (p.mobileNumber || p.stateData?.input?.mobileNumber || "");
    const serial = (p.proposalSerialNo || p.stateData?.reportDisplay?.proposalSerialNo || "").toLowerCase();
    const email = (p.emailAddress || p.stateData?.input?.emailAddress || "").toLowerCase();
    return name.includes(q) || mob.includes(q) || serial.includes(q) || email.includes(q);
  });

  // Deduplicate local proposals by proposalSerialNo / id (keep latest version)
  const seenLocal = new Set();
  const uniqueLocal = [];
  for (const p of filteredLocal) {
    const s = p.proposalSerialNo || p.stateData?.reportDisplay?.proposalSerialNo || p.id;
    if (s && !seenLocal.has(s)) {
      seenLocal.add(s);
      uniqueLocal.push(p);
    } else if (!s) {
      uniqueLocal.push(p);
    }
  }

  window._currentLocalProposals = uniqueLocal;

  let localHtml = "";
  if (uniqueLocal.length > 0) {
    localHtml = uniqueLocal.map((p, idx) => {
      let sData = p.stateData || p.state_data;
      if (typeof sData === "string") {
        try { sData = JSON.parse(sData); } catch (_) { sData = {}; }
      }
      const serialNo = p.proposalSerialNo || sData?.reportDisplay?.proposalSerialNo || sData?.input?.proposalSerialNo || "Draft";
      const capKw = p.systemCapacityKw || sData?.state?.estimates?.recommended?.dcCapacityKw || sData?.formValues?.capacityOverride || "";
      const costVal = p.totalCost || sData?.state?.estimates?.recommended?.netCost || 0;
      const dateStr = p.savedAt ? new Date(p.savedAt).toLocaleString() : "";
      return `
        <div class="proposal-card-row" data-idx="${idx}" data-source="local" style="padding: 10px 14px; border: 1px solid #86efac; background: #f0fdf4; border-radius: 8px; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; gap: 8px; cursor: pointer; transition: background 0.15s, border-color 0.15s;" title="Click card or Load to open proposal">
          <div style="flex: 1; min-width: 0;">
            <div style="display: flex; gap: 6px; align-items: center; margin-bottom: 3px; flex-wrap: wrap;">
              <span style="font-size: 10px; font-weight: 700; background: #dcfce7; color: #166534; padding: 2px 6px; border-radius: 4px;">⚡ Local Save</span>
              ${serialNo ? `<span style="font-size: 11px; font-weight: 600; color: #0284c7; background: #e0f2fe; padding: 1px 6px; border-radius: 4px;">${serialNo}</span>` : ""}
              ${capKw ? `<span style="font-size: 11px; font-weight: 600; color: #166534; background: #dcfce7; padding: 1px 6px; border-radius: 4px;">${capKw} kW</span>` : ""}
            </div>
            <strong style="color: #0f172a; font-size: 13.5px; display: inline-block;">${p.customerName || sData?.formValues?.customerName || sData?.input?.customerName || "Draft Customer"}</strong>
            <span style="font-size: 12px; color: #64748b; margin-left: 6px;">${p.mobileNumber || ""} ${p.emailAddress ? "| " + p.emailAddress : ""}</span><br>
            <span style="font-size: 11px; color: #94a3b8;">${dateStr}${costVal ? " • ₹" + Math.round(costVal).toLocaleString("en-IN") : ""}</span>
          </div>
          <div style="display: flex; gap: 6px; align-items: center;">
            <button class="primary-button load-local-btn" data-idx="${idx}" style="padding: 6px 14px; font-size: 12px; min-height: 32px; font-weight: 600;" type="button" title="Load and edit this proposal in workspace">📂 Load & Edit</button>
            <button class="secondary-button clone-local-btn" data-idx="${idx}" style="padding: 6px 10px; font-size: 12px; min-height: 32px; background: #ecfdf5; border: 1px solid #86efac; color: #166534;" type="button" title="Clone this proposal for a new customer">Clone 👥</button>
            <button class="ghost-button delete-local-btn" data-idx="${idx}" style="padding: 6px 8px; font-size: 13px; min-height: 32px; color: #ef4444;" type="button" title="Delete proposal">🗑️</button>
          </div>
        </div>
      `;
    }).join("");
  }

  // 2. Fetch lightweight server proposal summaries safely (state_data loaded lazily on click)
  let serverHtml = "";
  try {
    const res = await fetch("/api/load-proposals?summary=true&search=" + encodeURIComponent(query));
    if (res.ok) {
      const json = await res.json();
      if (json && json.success && Array.isArray(json.data) && json.data.length > 0) {
        // Deduplicate server proposals by proposal_serial_no (keep latest version)
        const seenServer = new Set();
        const uniqueServer = [];
        for (const p of json.data) {
          const s = p.proposal_serial_no || p.state_data?.reportDisplay?.proposalSerialNo || p.id;
          if (s && !seenServer.has(s)) {
            seenServer.add(s);
            uniqueServer.push(p);
          } else if (!s) {
            uniqueServer.push(p);
          }
        }
        window._currentServerProposals = uniqueServer;
        serverHtml = uniqueServer.map((p, idx) => {
          let sData = p.state_data || p.stateData;
          if (typeof sData === "string") {
            try { sData = JSON.parse(sData); } catch (_) { sData = {}; }
          }
          const serialNo = p.proposal_serial_no || sData?.reportDisplay?.proposalSerialNo || sData?.input?.proposalSerialNo || "";
          const capKw = p.system_capacity_kw || sData?.state?.estimates?.recommended?.dcCapacityKw || sData?.formValues?.capacityOverride || "";
          const costVal = p.total_cost || sData?.state?.estimates?.recommended?.netCost || "";
          return `
          <div class="proposal-card-row" data-idx="${idx}" data-source="server" style="padding: 10px 14px; border: 1px solid var(--line); border-radius: 8px; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; gap: 8px; cursor: pointer; transition: background 0.15s, border-color 0.15s;" title="Click card or Load to open proposal">
            <div style="flex: 1; min-width: 0;">
              <div style="display: flex; gap: 6px; align-items: center; margin-bottom: 2px; flex-wrap: wrap;">
                <span style="font-size: 10px; font-weight: 700; background: #e0f2fe; color: #0369a1; padding: 2px 6px; border-radius: 4px;">☁️ Server</span>
                <strong style="color: #0f172a; font-size: 13.5px;">${p.customer_name || sData?.formValues?.customerName || sData?.input?.customerName || "Unknown"}</strong>
                ${serialNo ? `<span style="font-size: 11px; font-weight: 600; color: #0284c7; background: #e0f2fe; padding: 1px 6px; border-radius: 4px;">${serialNo}</span>` : ""}
                ${capKw ? `<span style="font-size: 11px; font-weight: 600; color: #166534; background: #dcfce7; padding: 1px 6px; border-radius: 4px;">${capKw} kW</span>` : ""}
              </div>
              <span style="font-size: 12px; color: var(--text-muted);">${p.mobile_number || ""} ${p.email_address ? "| " + p.email_address : ""}</span><br>
              <span style="font-size: 11px; color: var(--text-muted);">${new Date(p.created_at).toLocaleString()}${costVal ? " • ₹" + Math.round(costVal).toLocaleString("en-IN") : ""}</span>
            </div>
            <div style="display: flex; gap: 6px; align-items: center;">
              <button class="primary-button load-server-btn" data-idx="${idx}" style="padding: 6px 14px; font-size: 12px; min-height: 32px; font-weight: 600;" type="button" title="Load and edit this proposal in workspace">📂 Load & Edit</button>
              <button class="secondary-button clone-server-btn" data-idx="${idx}" style="padding: 6px 10px; font-size: 12px; min-height: 32px; background: #ecfdf5; border: 1px solid #86efac; color: #166534;" type="button" title="Clone this proposal for a new customer">Clone 👥</button>
              <button class="ghost-button delete-server-btn" data-idx="${idx}" style="padding: 6px 8px; font-size: 13px; min-height: 32px; color: #ef4444;" type="button" title="Delete proposal permanently from cloud database">🗑️</button>
            </div>
          </div>
        `;
        }).join("");
      }
    }
  } catch (err) {
    console.warn("Server search offline or unavailable:", err);
  }

  if (!localHtml && !serverHtml) {
    listEl.innerHTML = `
      <div style="text-align: center; color: var(--text-muted); padding: 24px;">
        <span style="font-size: 24px; display: block; margin-bottom: 8px;">📂</span>
        No saved proposals found.<br>
        <span style="font-size: 12px;">Click "Save Data 💾" in the sidebar to save, or "Import JSON File" to load a file.</span>
      </div>
    `;
    return;
  }

  listEl.innerHTML = localHtml + (serverHtml ? `<div style="margin: 10px 0 4px; font-size: 11px; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">Cloud / Server Proposals</div>` + serverHtml : "");

  // Wire clicking anywhere on a proposal card row to load that proposal (lazy-fetching state_data if needed)
  listEl.querySelectorAll(".proposal-card-row").forEach((card) => {
    card.addEventListener("click", async (e) => {
      if (e.target.closest("button")) return; // Don't trigger if user clicked a button inside
      const idx = parseInt(card.dataset.idx, 10);
      const isServer = card.dataset.source === "server";
      const p = isServer ? window._currentServerProposals?.[idx] : window._currentLocalProposals?.[idx];
      if (!p) return;
      if (p.stateData || p.state_data) {
        window.loadProposalState(p);
        return;
      }
      const fullP = await ensureFullProposalData(p);
      if (fullP) window.loadProposalState(fullP);
    });
  });

  // Wire local Load buttons
  listEl.querySelectorAll(".load-local-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.dataset.idx, 10);
      const p = window._currentLocalProposals?.[idx];
      if (p) {
        window.loadProposalState(p);
      }
    });
  });

  // Wire local Clone buttons
  listEl.querySelectorAll(".clone-local-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.dataset.idx, 10);
      const p = window._currentLocalProposals?.[idx];
      if (p) {
        window.loadProposalState(p);
        if ($("loadProposalModal")) $("loadProposalModal").style.display = "none";
        openChangeCustomerModal((p.customerName || "Customer") + " (New)");
      }
    });
  });

  // Wire local Delete buttons
  listEl.querySelectorAll(".delete-local-btn").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.dataset.idx, 10);
      const p = window._currentLocalProposals?.[idx];
      const name = p?.customerName || p?.stateData?.input?.customerName || "Customer";
      const serial = p?.proposalSerialNo || p?.stateData?.reportDisplay?.proposalSerialNo || "";
      if (p && confirm(`Delete saved proposal ${serial ? `"${serial}" ` : ""}for "${name}"?`)) {
        await deleteProposal(p);
        await searchProposals(query);
      }
    });
  });

  // Wire server Load buttons (lazy-loads full state_data for the single clicked proposal)
  listEl.querySelectorAll(".load-server-btn").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.dataset.idx, 10);
      const p = window._currentServerProposals?.[idx];
      if (!p) return;
      if (p.stateData || p.state_data) {
        window.loadProposalState(p);
        return;
      }
      const orig = btn.textContent;
      btn.disabled = true;
      btn.textContent = "⏳ Loading...";
      try {
        const fullP = await ensureFullProposalData(p);
        if (fullP) window.loadProposalState(fullP);
      } finally {
        btn.disabled = false;
        btn.textContent = orig;
      }
    });
  });

  // Wire server Clone buttons (lazy-loads full state_data for the single clicked proposal)
  listEl.querySelectorAll(".clone-server-btn").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.dataset.idx, 10);
      const p = window._currentServerProposals?.[idx];
      if (!p) return;
      const fullP = (p.stateData || p.state_data) ? p : await ensureFullProposalData(p);
      if (fullP) {
        window.loadProposalState(fullP);
        if ($("loadProposalModal")) $("loadProposalModal").style.display = "none";
        openChangeCustomerModal((fullP.customer_name || p.customer_name || "Customer") + " (New)");
      }
    });
  });

  // Wire server Delete buttons
  listEl.querySelectorAll(".delete-server-btn").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.dataset.idx, 10);
      const p = window._currentServerProposals?.[idx];
      const name = p?.customer_name || p?.state_data?.input?.customerName || "Customer";
      const serial = p?.proposal_serial_no || p?.state_data?.reportDisplay?.proposalSerialNo || "";
      if (p && confirm(`Delete saved proposal ${serial ? `"${serial}" ` : ""}for "${name}" permanently from cloud database?`)) {
        await deleteProposal(p);
        await searchProposals(query);
      }
    });
  });
}

function showLoadToast(message) {
  if (typeof document === "undefined" || !document.body) return;
  let toast = $("solarLoadToast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "solarLoadToast";
    toast.style.cssText = "position: fixed; top: 20px; left: 50%; transform: translateX(-50%); background: #0f172a; color: #f8fafc; padding: 10px 18px; border-radius: 8px; font-size: 13px; font-weight: 600; box-shadow: 0 10px 25px rgba(0,0,0,0.25); z-index: 9999; display: flex; align-items: center; gap: 8px; transition: opacity 0.3s ease, top 0.3s ease; opacity: 0; pointer-events: none;";
    document.body.appendChild(toast);
  }
  if (!toast) return;
  toast.innerHTML = `<span style="color: #4ade80;">✓</span> <span>${escapeHtml(message)}</span>`;
  toast.style.opacity = "1";
  toast.style.top = "24px";
  clearTimeout(toast._timeout);
  toast._timeout = setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.top = "10px";
  }, 3000);
}

window.loadProposalState = function(data) {
  if (!data) return;

  state.isRestoringProposal = true;

  try {
    // 0. Parse data if stringified or wrapped in API response envelope
    if (typeof data === "string") {
      try {
        data = JSON.parse(data);
      } catch (e) {
        console.warn("loadProposalState: could not parse data JSON string", e);
        return;
      }
    }
    if (!data || typeof data !== "object") return;

    if (data.data && typeof data.data === "object" && !data.stateData && !data.state_data && !data.formValues) {
      data = data.data;
    }

    let sData = data.stateData || data.state_data || data;
    if (typeof sData === "string") {
      try {
        sData = JSON.parse(sData);
      } catch (e) {
        console.warn("loadProposalState: could not parse sData JSON string", e);
        sData = {};
      }
    }
    if (!sData || typeof sData !== "object") sData = {};

    // 1. If formValues exists (v2 schema), restore all DOM inputs, selects, textareas, and checkboxes directly
    if (sData.formValues && typeof sData.formValues === "object") {
      Object.keys(sData.formValues).forEach((id) => {
        const el = $(id);
        if (!el) return;
        if (el.type === "checkbox") {
          el.checked = !!sData.formValues[id];
        } else if (el.type === "radio") {
          if (el.value === sData.formValues[id]) el.checked = true;
        } else {
          el.value = sData.formValues[id] !== undefined && sData.formValues[id] !== null ? sData.formValues[id] : "";
        }
      });
    }

    // 2. Restore state properties (multi-meter, extracted bill, overrides, configs)
    if (sData.state && typeof sData.state === "object") {
      if (sData.state.meters && Array.isArray(sData.state.meters)) {
        state.meters = JSON.parse(JSON.stringify(sData.state.meters));
      }
      if (sData.state.meteringMode) {
        state.meteringMode = sData.state.meteringMode;
      }
      if (sData.state.allocationStrategy) {
        state.allocationStrategy = sData.state.allocationStrategy;
      }
      if (sData.state.extractedBill !== undefined) {
        state.extractedBill = sData.state.extractedBill ? JSON.parse(JSON.stringify(sData.state.extractedBill)) : null;
      }
      if (sData.state.costOverrides) {
        state.costOverrides = JSON.parse(JSON.stringify(sData.state.costOverrides));
      }
      if (sData.state.systemIncludesText) {
        state.systemIncludesText = JSON.parse(JSON.stringify(sData.state.systemIncludesText));
      }
      if (sData.state.breakupConfig) {
        state.breakupConfig = JSON.parse(JSON.stringify(sData.state.breakupConfig));
      }
      if (sData.state.breakupConfigGst) {
        state.breakupConfigGst = JSON.parse(JSON.stringify(sData.state.breakupConfigGst));
      }
      if (sData.state.breakupConfigContingency) {
        state.breakupConfigContingency = JSON.parse(JSON.stringify(sData.state.breakupConfigContingency));
      }
      if (sData.state.breakupConfigMarginPct) {
        state.breakupConfigMarginPct = JSON.parse(JSON.stringify(sData.state.breakupConfigMarginPct));
      }
      if (sData.state.savingsConfig) {
        state.savingsConfig = JSON.parse(JSON.stringify(sData.state.savingsConfig));
      }
      if (sData.state.billConfig) {
        state.billConfig = JSON.parse(JSON.stringify(sData.state.billConfig));
      }
      if (sData.state.selectedSystemIndex !== undefined) {
        state.selectedSystemIndex = sData.state.selectedSystemIndex;
      }
      if (sData.state.ongridBackup !== undefined) {
        state.ongridBackup = sData.state.ongridBackup;
      }
    }

    // 3. Fallback / Explicit sections unpacking (Rates, Loans, Sizing, ReportDisplay)
    if (sData.rates && typeof sData.rates === "object") {
      Object.keys(sData.rates).forEach((id) => {
        const el = $(id);
        if (el && sData.rates[id] !== undefined) el.value = sData.rates[id];
      });
    } else if (sData.config && sData.config.pricing) {
      const p = sData.config.pricing;
      if ($("tierADcrRate") && p.tierADcrRatePerWp !== undefined) $("tierADcrRate").value = p.tierADcrRatePerWp;
      if ($("tierANonDcrRate") && p.tierANonDcrRatePerWp !== undefined) $("tierANonDcrRate").value = p.tierANonDcrRatePerWp;
      if ($("tierBDcrRate") && p.tierBDcrRatePerWp !== undefined) $("tierBDcrRate").value = p.tierBDcrRatePerWp;
      if ($("tierBNonDcrRate") && p.tierBNonDcrRatePerWp !== undefined) $("tierBNonDcrRate").value = p.tierBNonDcrRatePerWp;
      if ($("panelDcrRate") && p.panelDcrRatePerWp !== undefined) $("panelDcrRate").value = p.panelDcrRatePerWp;
      if ($("panelNonDcrRate") && p.panelNonDcrRatePerWp !== undefined) $("panelNonDcrRate").value = p.panelNonDcrRatePerWp;
      if ($("tierAWp") && p.tierAWp !== undefined) $("tierAWp").value = p.tierAWp;
      if ($("tierBWp") && p.tierBWp !== undefined) $("tierBWp").value = p.tierBWp;
      if ($("tierCWp") && p.tierCWp !== undefined) $("tierCWp").value = p.tierCWp;
      if ($("batteryRate") && p.batteryRatePerWh !== undefined) $("batteryRate").value = p.batteryRatePerWh;
      if (p.structureRates) {
        if ($("hotDipStructureRate") && p.structureRates.hotDip !== undefined) $("hotDipStructureRate").value = p.structureRates.hotDip;
        if ($("galvalumeStructureRate") && p.structureRates.galvalume !== undefined) $("galvalumeStructureRate").value = p.structureRates.galvalume;
        if ($("gpPurlinStructureRate") && p.structureRates.gpPurlin !== undefined) $("gpPurlinStructureRate").value = p.structureRates.gpPurlin;
      }
      if ($("wiringRate") && p.wiringRatePerW !== undefined) $("wiringRate").value = p.wiringRatePerW;
      if ($("acCableRate") && p.acCableRatePerM !== undefined) $("acCableRate").value = p.acCableRatePerM;
      if ($("dcRedCableRate") && p.dcRedCableRatePerM !== undefined) $("dcRedCableRate").value = p.dcRedCableRatePerM;
      if ($("dcBlackCableRate") && p.dcBlackCableRatePerM !== undefined) $("dcBlackCableRate").value = p.dcBlackCableRatePerM;
      if ($("installationRate") && p.installationRatePerW !== undefined) $("installationRate").value = p.installationRatePerW;
      if ($("consultancyRate") && p.consultancyRatePerW !== undefined) $("consultancyRate").value = p.consultancyRatePerW;
      if ($("transportCost") && p.transportCost !== undefined) $("transportCost").value = p.transportCost;
      if ($("contingencyRate") && p.contingencyRate !== undefined) $("contingencyRate").value = p.contingencyRate;
      if ($("marginRate") && p.marginRate !== undefined) $("marginRate").value = p.marginRate;
      if ($("inverterPriceTier") && p.inverterPriceTier !== undefined) $("inverterPriceTier").value = p.inverterPriceTier;

      if (sData.config.performance) {
        const perf = sData.config.performance;
        if ($("panelWp") && perf.panelWp !== undefined) $("panelWp").value = perf.panelWp;
        if ($("dailyGeneration") && perf.dailyGenerationPerKw !== undefined) $("dailyGeneration").value = perf.dailyGenerationPerKw;
        if ($("shadingLoss") && perf.shadingLoss !== undefined) $("shadingLoss").value = perf.shadingLoss;
        if ($("orientationLoss") && perf.orientationLoss !== undefined) $("orientationLoss").value = perf.orientationLoss;
        if ($("systemLoss") && perf.systemLoss !== undefined) $("systemLoss").value = perf.systemLoss;
        if ($("degradationRate") && perf.degradationRate !== undefined) $("degradationRate").value = perf.degradationRate;
        if ($("panelEfficiency") && perf.panelEfficiency !== undefined) $("panelEfficiency").value = perf.panelEfficiency;
        if ($("batteryDod") && perf.batteryDod !== undefined) $("batteryDod").value = perf.batteryDod;
        if ($("inverterEfficiency") && perf.inverterEfficiency !== undefined) $("inverterEfficiency").value = perf.inverterEfficiency;
        if ($("selfConsumptionPct") && perf.selfConsumptionPct !== undefined) $("selfConsumptionPct").value = perf.selfConsumptionPct;
      }

      if (sData.config.tariff) {
        const tar = sData.config.tariff;
        if ($("fixedCharge") && tar.fixedCharge !== undefined) $("fixedCharge").value = tar.fixedCharge;
        if ($("electricityDuty") && tar.electricityDuty !== undefined) $("electricityDuty").value = tar.electricityDuty;
        if ($("tariffEscalation") && tar.tariffEscalation !== undefined) $("tariffEscalation").value = tar.tariffEscalation;
        if (Array.isArray(tar.slabs)) {
          tar.slabs.forEach((s, idx) => {
            const el = $(`slabRate${idx + 1}`);
            if (el && s.rate !== undefined) el.value = s.rate;
          });
        }
      }
    }

    // Input object unpacking (fills any missing form controls)
    if (sData.input && typeof sData.input === "object") {
      Object.keys(sData.input).forEach((key) => {
        const el = $(key);
        if (!el) return;
        if (el.type === "checkbox") {
          if (!sData.formValues || sData.formValues[key] === undefined) {
            el.checked = !!sData.input[key];
          }
        } else if (el.type !== "radio") {
          if (!sData.formValues || sData.formValues[key] === undefined) {
            el.value = sData.input[key] !== undefined && sData.input[key] !== null ? sData.input[key] : "";
          }
        }
      });
      if (sData.input.backupLoadPercent !== undefined && $("backupLoad") && (!sData.formValues || sData.formValues.backupLoad === undefined)) {
        $("backupLoad").value = sData.input.backupLoadPercent;
      }
      if (sData.input.loanTenureMonths !== undefined && $("internalLoanTenureMonths") && (!sData.formValues || sData.formValues.internalLoanTenureMonths === undefined)) {
        $("internalLoanTenureMonths").value = sData.input.loanTenureMonths;
      }
    }

    // Loans unpacking
    if (sData.loans && typeof sData.loans === "object") {
      Object.keys(sData.loans).forEach((id) => {
        const el = $(id);
        if (el && sData.loans[id] !== undefined && (!sData.formValues || sData.formValues[id] === undefined)) {
          el.value = sData.loans[id];
        }
      });
    }

    // Sizing & overrides unpacking
    if (sData.sizing && typeof sData.sizing === "object") {
      Object.keys(sData.sizing).forEach((key) => {
        const el = $(key);
        if (el && el.type !== "checkbox" && el.type !== "radio" && (!sData.formValues || sData.formValues[key] === undefined)) {
          el.value = sData.sizing[key] !== undefined && sData.sizing[key] !== null ? sData.sizing[key] : "";
        }
      });
      if (sData.sizing.selectedSystemIndex !== undefined) state.selectedSystemIndex = sData.sizing.selectedSystemIndex;
      if (sData.sizing.ongridBackup !== undefined) state.ongridBackup = sData.sizing.ongridBackup;
      if (sData.sizing.costOverrides) state.costOverrides = sData.sizing.costOverrides;
      if (sData.sizing.systemIncludesText) state.systemIncludesText = sData.sizing.systemIncludesText;
      if (sData.sizing.breakupConfig) state.breakupConfig = sData.sizing.breakupConfig;
      if (sData.sizing.breakupConfigGst) state.breakupConfigGst = sData.sizing.breakupConfigGst;
      if (sData.sizing.breakupConfigContingency) state.breakupConfigContingency = sData.sizing.breakupConfigContingency;
      if (sData.sizing.breakupConfigMarginPct) state.breakupConfigMarginPct = sData.sizing.breakupConfigMarginPct;
      if (sData.sizing.savingsConfig) state.savingsConfig = sData.sizing.savingsConfig;
      if (sData.sizing.billConfig) state.billConfig = sData.sizing.billConfig;
      if (sData.sizing.panelSpec !== undefined) state.panelSpec = sData.sizing.panelSpec;
      if (sData.sizing.panelSpecCustom !== undefined) state.panelSpecCustom = sData.sizing.panelSpecCustom;
      if (sData.sizing.isCustomPanelSpec !== undefined) state.isCustomPanelSpec = sData.sizing.isCustomPanelSpec;
      if ($("warrantyPanelSpec") && state.panelSpec) {
        $("warrantyPanelSpec").textContent = state.panelSpec;
      }
    }

    // Report Display checkboxes & options unpacking
    if (sData.reportDisplay && typeof sData.reportDisplay === "object") {
      Object.keys(sData.reportDisplay).forEach((key) => {
        const el = $(key);
        if (el && el.type === "checkbox") {
          el.checked = !!sData.reportDisplay[key];
        } else if (el && (!sData.formValues || sData.formValues[key] === undefined)) {
          el.value = sData.reportDisplay[key] || "";
        }
      });
      if (sData.reportDisplay.partnerCompany && typeof sData.reportDisplay.partnerCompany === "object") {
        const savedP = sData.reportDisplay.partnerCompany;
        if (!savedP.isDefault && savedP.id && savedP.name) {
          const existingList = loadSavedPartnerCompanies();
          if (!existingList.some((x) => x.id === savedP.id)) {
            savePartnerCompaniesList([savedP, ...existingList]);
          }
          setSelectedPartnerId(savedP.id);
        } else {
          setSelectedPartnerId(DEFAULT_PARTNER_COMPANY.id);
        }
      } else if (sData.reportDisplay.selectedPartnerId) {
        setSelectedPartnerId(sData.reportDisplay.selectedPartnerId);
      }
      applyPartnerCompanyToUI();
    }
    syncCadPdfBtnVisual();

    // Top-level server column fallbacks (sanctioned_load, system_capacity_kw)
    if (data.sanctioned_load !== undefined && data.sanctioned_load !== null && $("sanctionedLoad")) {
      if (!sData.formValues?.sanctionedLoad && !sData.input?.sanctionedLoad) {
        $("sanctionedLoad").value = data.sanctioned_load;
      }
    }
    if (data.system_capacity_kw !== undefined && data.system_capacity_kw !== null && $("capacityOverride")) {
      if (!sData.formValues?.capacityOverride && !sData.sizing?.capacityOverride) {
        $("capacityOverride").value = data.system_capacity_kw;
      }
    }

    // Restore proposal serial number if present
    const restoredSerial = data.proposal_serial_no || 
                           data.proposalSerialNo || 
                           sData.reportDisplay?.proposalSerialNo || 
                           sData.formValues?.proposalSerialNo || 
                           sData.input?.proposalSerialNo || 
                           sData.proposalSerialNo || "";
    if (restoredSerial) {
      if ($("proposalSerialNo")) $("proposalSerialNo").value = restoredSerial;
      if ($("sidebarProposalSerialNo")) $("sidebarProposalSerialNo").value = restoredSerial;
      state.currentProposalSerialNo = restoredSerial;
    }
    state.currentProposalId = data.id || sData.id || null;
    state.currentServerId = data.server_id || sData.server_id || ((data.id && typeof data.id === "string" && !data.id.startsWith("prop_")) ? data.id : null);
    updateProposalStatusBadge("editing", restoredSerial || state.currentProposalSerialNo);

    // Synchronize twin fields (customer vs internal)
    const custName = data.customer_name || 
                     data.customerName || 
                     sData.formValues?.customerName || 
                     sData.formValues?.internalCustomerName ||
                     sData.input?.customerName || 
                     sData.input?.internalCustomerName || 
                     sData.customerName || "";
    if (custName) {
      if ($("customerName")) $("customerName").value = custName;
      if ($("internalCustomerName")) $("internalCustomerName").value = custName;
      if ($("proposalToCustomerName")) $("proposalToCustomerName").textContent = custName;
    }

    const mob = data.mobile_number || 
                data.mobileNumber || 
                sData.formValues?.mobileNumber || 
                sData.formValues?.internalMobileNumber ||
                sData.input?.mobileNumber || 
                sData.input?.internalMobileNumber || 
                sData.mobileNumber || "";
    if (mob) {
      if ($("mobileNumber")) $("mobileNumber").value = mob;
      if ($("internalMobileNumber")) $("internalMobileNumber").value = mob;
      if ($("proposalToCustomerPhone")) $("proposalToCustomerPhone").textContent = mob;
    }

    const email = data.email_address || 
                  data.emailAddress || 
                  sData.formValues?.emailAddress || 
                  sData.formValues?.internalEmailAddress ||
                  sData.input?.emailAddress || 
                  sData.input?.internalEmailAddress || 
                  sData.emailAddress || "";
    if (email) {
      if ($("emailAddress")) $("emailAddress").value = email;
      if ($("internalEmailAddress")) $("internalEmailAddress").value = email;
    }

    const addr = data.customer_address || 
                 data.customerAddress || 
                 sData.reportDisplay?.customerAddress || 
                 sData.formValues?.customerAddress || 
                 sData.input?.customerAddress || 
                 sData.customerAddress || "";
    if (addr) {
      if ($("customerAddress")) $("customerAddress").value = addr;
      if ($("proposalToCustomerAddress")) $("proposalToCustomerAddress").textContent = addr;
    }

    const pMode = sData.formValues?.paymentMode || sData.loans?.paymentMode || $("paymentMode")?.value || $("internalPaymentMode")?.value || "upfront";
    if ($("paymentMode")) $("paymentMode").value = pMode;
    if ($("internalPaymentMode")) $("internalPaymentMode").value = pMode;
    $("customerLoanFields")?.classList.toggle("hidden", pMode !== "loan");

    // Synchronize loan values between customer, internal, and #paneLoan views (preserving explicit 0 values)
    const firstFinite = (...candidates) => {
      for (const c of candidates) {
        if (c === undefined || c === null || c === "") continue;
        const n = parseFloat(c);
        if (Number.isFinite(n)) return n;
      }
      return undefined;
    };
    const lRate = firstFinite(sData.formValues?.loanInterestRate, sData.loans?.loanInterestRate, sData.input?.loanInterestRate, $("loanInterestRate")?.value, $("internalLoanInterestRate")?.value) ?? 7;
    if ($("loanInterestRate")) $("loanInterestRate").value = lRate;
    if ($("internalLoanInterestRate")) $("internalLoanInterestRate").value = lRate;
    if ($("paneLoanInterestRate")) $("paneLoanInterestRate").value = lRate;

    const lDp = firstFinite(sData.formValues?.loanDownPaymentPct, sData.loans?.loanDownPaymentPct, sData.input?.loanDownPaymentPct, $("loanDownPaymentPct")?.value) ?? 10;
    if ($("loanDownPaymentPct")) $("loanDownPaymentPct").value = lDp;
    if ($("paneLoanDownPaymentPct")) $("paneLoanDownPaymentPct").value = lDp;

    const lAmt = sData.formValues?.loanAmount !== undefined ? sData.formValues.loanAmount : (sData.loans?.loanAmount !== undefined ? sData.loans.loanAmount : ($("loanAmount")?.value || ""));
    if ($("loanAmount")) $("loanAmount").value = lAmt;
    if ($("internalLoanAmount")) $("internalLoanAmount").value = lAmt;

    const lEmi = sData.formValues?.loanMonthlyEmi !== undefined ? sData.formValues.loanMonthlyEmi : (sData.loans?.loanMonthlyEmi !== undefined ? sData.loans.loanMonthlyEmi : ($("loanMonthlyEmi")?.value || ""));
    if ($("loanMonthlyEmi")) $("loanMonthlyEmi").value = lEmi;
    if ($("internalLoanMonthlyEmi")) $("internalLoanMonthlyEmi").value = lEmi;
    if ($("paneLoanMonthlyEmi")) $("paneLoanMonthlyEmi").value = lEmi;

    const lTenure = firstFinite(sData.formValues?.internalLoanTenureMonths, sData.formValues?.loanTenureMonths, sData.loans?.internalLoanTenureMonths, sData.loans?.loanTenureMonths, sData.input?.loanTenureMonths) ?? 0;
    if ($("loanTenureMonths")) $("loanTenureMonths").value = lTenure;
    if ($("internalLoanTenureMonths")) $("internalLoanTenureMonths").value = lTenure;
    if ($("paneLoanTenureMonths")) $("paneLoanTenureMonths").value = lTenure;

    state.billBreakdownManualOverride = Boolean(sData.sizing?.billBreakdownManualOverride);

    // 4. Restore Rooftop CAD state
    if (sData.cad) {
      state.pendingCadState = sData.cad;
      try {
        const cad = getActiveRooftopCAD();
        if (cad && typeof cad.loadState === "function") {
          cad.loadState(sData.cad);
          state.pendingCadState = null;

          if ($("cadRoofLength") && sData.cad.roofLengthFt !== undefined) $("cadRoofLength").value = sData.cad.roofLengthFt;
          if ($("cadRoofBreadth") && sData.cad.roofBreadthFt !== undefined) $("cadRoofBreadth").value = sData.cad.roofBreadthFt;
          if ($("cadPathwayWidth") && sData.cad.defaultPathwayWidthFt !== undefined) $("cadPathwayWidth").value = sData.cad.defaultPathwayWidthFt;
          if ($("cadBuildingHeightInput") && sData.cad.buildingHeightFt !== undefined) $("cadBuildingHeightInput").value = sData.cad.buildingHeightFt;
          if ($("cadElevationBldgHeightInput") && sData.cad.buildingHeightFt !== undefined) $("cadElevationBldgHeightInput").value = sData.cad.buildingHeightFt;
          if ($("cadNorthAngleInput") && sData.cad.northAngleDeg !== undefined) $("cadNorthAngleInput").value = sData.cad.northAngleDeg;
          if ($("cadSunTimeSlider") && sData.cad.sunSim?.timeHour !== undefined) $("cadSunTimeSlider").value = sData.cad.sunSim.timeHour;
          if (typeof cad.clearHistory === "function") {
            cad.clearHistory();
          }

          if (sData.cad.image && sData.cad.image.isLoaded) {
            const imgControls = $("cadImageControls");
            if (imgControls) imgControls.style.display = "flex";
            const lockBtn = $("cadLockImageBtn");
            if (lockBtn) {
              lockBtn.textContent = cad.image.locked ? "🔒 Locked" : "🔓 Unlocked";
              lockBtn.style.color = cad.image.locked ? "#38bdf8" : "#fbbf24";
            }
            if ($("cadZoomSlider")) $("cadZoomSlider").value = cad.image.scale || 1.0;
            if ($("cadOpacitySlider") && sData.cad.image.opacity !== undefined) $("cadOpacitySlider").value = sData.cad.image.opacity;
          }
          if (sData.cad.isLocked) {
            try {
              if (typeof localStorage !== "undefined") localStorage.setItem("solar_cad_is_locked", "true");
            } catch (_) {}
          } else {
            try {
              if (typeof localStorage !== "undefined") localStorage.removeItem("solar_cad_is_locked");
            } catch (_) {}
          }
          if (typeof cad.render === "function") cad.render();
          if (typeof cad.notifyChanges === "function") cad.notifyChanges();
          if (typeof cad.notifyLayersChange === "function") cad.notifyLayersChange();
        }
      } catch (cadErr) {
        console.warn("CAD state restore warning:", cadErr);
      }
    }

    // 5. Restore Multi-Meter / Single Meter mode and re-render table
    try {
      if (state.meteringMode === "multi") {
        setMeteringMode("multi");
      } else {
        setMeteringMode("single");
      }
      renderMultiMeterTable();
    } catch (mmErr) {
      console.warn("Multi-meter render warning:", mmErr);
    }

    // Restore Multi-Customer Building state if present
    try {
      if (sData.buildingConfig) {
        state.buildingConfig = sData.buildingConfig;
        if ($("buildingNameInput")) $("buildingNameInput").value = state.buildingConfig.buildingName || "";
        if ($("buildingAddressInput")) $("buildingAddressInput").value = state.buildingConfig.buildingAddress || "";
        if ($("buildingRoofAreaInput")) $("buildingRoofAreaInput").value = state.buildingConfig.roofArea || 2000;
        if ($("buildingPanelMakeInput")) $("buildingPanelMakeInput").value = state.buildingConfig.panelMake || "Tier-1 Mono PERC DCR";
        if ($("buildingPanelWpInput")) $("buildingPanelWpInput").value = state.buildingConfig.panelWp || 550;
        if ($("buildingPanelRateInput")) $("buildingPanelRateInput").value = state.buildingConfig.panelRate || 28;
        if ($("buildingLoanRateInput")) $("buildingLoanRateInput").value = state.buildingConfig.loanRate || 7;
        if ($("buildingLoanUpfrontInput")) $("buildingLoanUpfrontInput").value = state.buildingConfig.loanUpfront || 10;
      }
      if (sData.buildingFlats && Array.isArray(sData.buildingFlats) && sData.buildingFlats.length > 0) {
        state.buildingFlats = sData.buildingFlats;
      }
      const savedCat = sData.state?.selectedPanelCategory || sData.buildingConfig?.selectedPanelCategory || sData.input?.selectedPanelCategory || sData.formValues?.selectedPanelCategory;
      state.selectedPanelCategory = normalizePanelCategory(savedCat || "C");
      if ($("selectedPanelCategory")) $("selectedPanelCategory").value = state.selectedPanelCategory;
      if (sData.buildingConfig) {
        const restoredRate = sData.buildingConfig.panelRate || getPanelTierRate(state.selectedPanelCategory, true, readConfig().pricing);
        if ($("buildingPanelRateInput")) $("buildingPanelRateInput").value = restoredRate;
        if ($("panelRate")) $("panelRate").value = restoredRate;
      }
      if (sData.proposalMode) {
        setProposalMode(sData.proposalMode);
      }
    } catch (bldgErr) {
      console.warn("Building state restore warning:", bldgErr);
    }

    // 6. Re-render Extracted Bill OCR card if present
    if (state.extractedBill && state.extractedBill.fields) {
      try {
        renderExtractedBill(state.extractedBill);
      } catch (ocrErr) {
        console.warn("Extracted bill render warning:", ocrErr);
      }
    }

    // Remove blur overlay when a proposal is loaded
    const resultsPanel = document.querySelector(".results-panel");
    if (resultsPanel) resultsPanel.classList.remove("blurred-overlay");

    // Close modal immediately
    if ($("loadProposalModal")) $("loadProposalModal").style.display = "none";

    // Re-sync active category rate & Wp if older saved proposal didn't store tier-specific Wp
    const loadedCatForWp = normalizePanelCategory(
      sData.sizing?.selectedPanelCategory ||
      sData.buildingConfig?.selectedPanelCategory ||
      state.selectedPanelCategory ||
      "C"
    );
    const hasTierWpSaved = sData.rates && (sData.rates.tierAWp || sData.rates.tierBWp || sData.rates.tierCWp);
    if (!hasTierWpSaved) {
      const restoredWp = Number($("ratesPanelWp")?.value) || Number($("panelWp")?.value) || 0;
      if (restoredWp > 0) {
        const activeWpElId = loadedCatForWp === "A" ? "tierAWp" : (loadedCatForWp === "B" ? "tierBWp" : "tierCWp");
        if ($(activeWpElId)) $(activeWpElId).value = restoredWp;
      }
    }

    // Re-render calculations & workspace
    try {
      render();
    } catch (renderErr) {
      console.error("Render error during proposal load:", renderErr);
    }

    // Switch workspace to proposal tab and sidebar to project inputs category
    if (typeof switchWorkspaceTab === "function") {
      switchWorkspaceTab("proposal");
    }
    if (typeof switchSidebarCategory === "function") {
      switchSidebarCategory("contact");
    }

    // Notify user with load toast
    const displayName = custName || "Customer";
    const displaySerial = restoredSerial || state.currentProposalSerialNo || "";
    showLoadToast(`Proposal ${displaySerial ? displaySerial + " " : ""}loaded for ${displayName}`);
  } catch (err) {
    console.error("Fatal error loading proposal state:", err);
  } finally {
    state.isRestoringProposal = false;
    if ($("loadProposalModal")) $("loadProposalModal").style.display = "none";
  }
};

window.getFinancialYear = getFinancialYear;
window.getNextProposalSerialNo = getNextProposalSerialNo;
window.initProposalSerialNo = initProposalSerialNo;
window.autoSyncLatestProposalSerial = autoSyncLatestProposalSerial;
window.createNewProposal = createNewProposal;
window.saveProposalData = saveProposalData;
window.cloneProposalForCustomer = cloneProposalForCustomer;
window.openChangeCustomerModal = openChangeCustomerModal;
window.closeChangeCustomerModal = closeChangeCustomerModal;
window.captureFormValues = captureFormValues;
window.exportCurrentProposalJSON = exportCurrentProposalJSON;
window.importProposalJSONFile = importProposalJSONFile;
window.searchProposals = searchProposals;
window.buildProposalSnapshot = buildProposalSnapshot;
window.deleteProposal = deleteProposal;
window.openInternalDialog = openInternalDialog;
window.closeInternalDialog = closeInternalDialog;
window.unlockInternal = unlockInternal;
window.lockInternal = lockInternal;
window.openInternal = openInternal;
window.setProposalMode = setProposalMode;
window.updateBuildingStudio = updateBuildingStudio;
window.resetAndRedoDemarcation = resetAndRedoDemarcation;
window.render = render;
window.setCustomerMode = setCustomerMode;
window.logoutInternal = logoutInternal;
window.saveCustomerLocalEstimate = saveCustomerLocalEstimate;
window.loadCustomerLocalEstimate = loadCustomerLocalEstimate;
window.renderCrmDashboard = renderCrmDashboard;
window.openCrmNotesModal = openCrmNotesModal;
window.closeCrmNotesModal = closeCrmNotesModal;
window.submitCrmNote = submitCrmNote;
window.openCrmNewLeadModal = openCrmNewLeadModal;
window.closeCrmNewLeadModal = closeCrmNewLeadModal;
window.submitCrmNewLead = submitCrmNewLead;
window.loadLeadIntoProposalMaker = loadLeadIntoProposalMaker;
window.handleCrmStatusChange = handleCrmStatusChange;
window.openAndEditLeadProposal = openAndEditLeadProposal;
window.deleteLeadProposal = deleteLeadProposal;
window.openCrmEditLeadModal = openCrmEditLeadModal;
window.closeCrmEditLeadModal = closeCrmEditLeadModal;
window.submitCrmEditLead = submitCrmEditLead;
window.syncSavedCustomersWithLeads = syncSavedCustomersWithLeads;
window.syncCustomerDataToSavedProposals = syncCustomerDataToSavedProposals;
window.openCustomerSiteVisitModal = openCustomerSiteVisitModal;
window.closeCustomerSiteVisitModal = closeCustomerSiteVisitModal;
window.submitCustomerSiteVisitRequest = submitCustomerSiteVisitRequest;
// ================= PARTNER COMPANIES MANAGEMENT =================
const PARTNER_COMPANIES_STORAGE_KEY = "solar_partner_companies";
const SELECTED_PARTNER_STORAGE_KEY = "solar_selected_partner_id";

function loadSavedPartnerCompanies() {
  try {
    const raw = localStorage.getItem(PARTNER_COMPANIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((p) => p && p.id && p.name) : [];
  } catch (_) {
    return [];
  }
}

function savePartnerCompaniesList(list) {
  try {
    localStorage.setItem(PARTNER_COMPANIES_STORAGE_KEY, JSON.stringify(Array.isArray(list) ? list : []));
  } catch (_) {}
}

function getSelectedPartnerId() {
  try {
    return localStorage.getItem(SELECTED_PARTNER_STORAGE_KEY) || DEFAULT_PARTNER_COMPANY.id;
  } catch (_) {
    return DEFAULT_PARTNER_COMPANY.id;
  }
}

function setSelectedPartnerId(id) {
  const cleanId = String(id || DEFAULT_PARTNER_COMPANY.id);
  try {
    localStorage.setItem(SELECTED_PARTNER_STORAGE_KEY, cleanId);
  } catch (_) {}
  if (state) state.selectedPartnerId = cleanId;
}

function getActivePartnerCompany() {
  const selId = state?.selectedPartnerId || getSelectedPartnerId();
  if (!selId || selId === DEFAULT_PARTNER_COMPANY.id) {
    return resolvePartnerCompany(DEFAULT_PARTNER_COMPANY);
  }
  const found = loadSavedPartnerCompanies().find((p) => p.id === selId);
  return resolvePartnerCompany(found || DEFAULT_PARTNER_COMPANY);
}

function syncPartnerSelectDropdown() {
  const sel = $("partnerCompanySelect");
  if (!sel) return;
  const saved = loadSavedPartnerCompanies();
  const activeId = getActivePartnerCompany().id;
  sel.innerHTML = [
    `<option value="${DEFAULT_PARTNER_COMPANY.id}">Aditya Cnergy (Default)</option>`,
    ...saved.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`),
  ].join("");
  sel.value = saved.some((p) => p.id === activeId) ? activeId : DEFAULT_PARTNER_COMPANY.id;
}

function applyPartnerCompanyToUI() {
  const partner = getActivePartnerCompany();
  syncPartnerSelectDropdown();

  // Update Issued By / From card in Proposal tab
  if ($("issuedByBadge")) $("issuedByBadge").textContent = partner.isDefault ? "Issued By (Cnergy Group)" : partner.issuedByLabel;
  if ($("issuedByHeading")) $("issuedByHeading").textContent = partner.mainHeading;
  if ($("issuedByPartnerLine")) {
    $("issuedByPartnerLine").innerHTML = `<strong>${escapeHtml(partner.name)}</strong> (${escapeHtml(partner.entityType)}): ${escapeHtml(partner.role)}.`;
  }
  if ($("issuedByAddress")) $("issuedByAddress").textContent = partner.address || "—";
  if ($("issuedByGstin")) $("issuedByGstin").textContent = partner.gstin || "—";
  if ($("issuedByEmail")) $("issuedByEmail").textContent = partner.combinedEmail;
  if ($("issuedByPhone")) $("issuedByPhone").textContent = partner.phone || "—";

  // Update Banking Details for Payment card in Financials & Savings
  const bank = partner.bankDetails || {};
  if ($("bankCardAccountHolder")) $("bankCardAccountHolder").textContent = bank.accountHolder || "—";
  if ($("bankCardBankName")) $("bankCardBankName").textContent = bank.bankName || "—";
  if ($("bankCardAccountNumber")) $("bankCardAccountNumber").textContent = bank.accountNumber || "—";
  if ($("bankCardIfscCode")) $("bankCardIfscCode").textContent = bank.ifscCode || "—";
}

function resetPartnerForm() {
  if ($("partnerEditId")) $("partnerEditId").value = "";
  if ($("partnerNameInput")) $("partnerNameInput").value = "";
  if ($("partnerEntityTypeInput")) $("partnerEntityTypeInput").value = "Partnership Firm";
  if ($("partnerRoleInput")) $("partnerRoleInput").value = "Execution, payments, banking & loans";
  if ($("partnerGstinInput")) $("partnerGstinInput").value = "";
  if ($("partnerAddressInput")) $("partnerAddressInput").value = "";
  if ($("partnerEmailInput")) $("partnerEmailInput").value = "";
  if ($("partnerPhoneInput")) $("partnerPhoneInput").value = "";
  if ($("partnerBankNameInput")) $("partnerBankNameInput").value = "";
  if ($("partnerAccountHolderInput")) $("partnerAccountHolderInput").value = "";
  if ($("partnerAccountNumberInput")) $("partnerAccountNumberInput").value = "";
  if ($("partnerIfscInput")) $("partnerIfscInput").value = "";
  if ($("partnerStampUrlInput")) $("partnerStampUrlInput").value = "";
  if ($("partnerStampFileInput")) $("partnerStampFileInput").value = "";
  if ($("partnerFormHeading")) $("partnerFormHeading").textContent = "Add New Partner Company";
  if ($("partnerFormResetBtn")) $("partnerFormResetBtn").style.display = "none";
}

function populatePartnerFormForEdit(partner) {
  if (!partner) return;
  if ($("partnerEditId")) $("partnerEditId").value = partner.id || "";
  if ($("partnerNameInput")) $("partnerNameInput").value = partner.name || "";
  if ($("partnerEntityTypeInput")) $("partnerEntityTypeInput").value = partner.entityType || "Partnership Firm";
  if ($("partnerRoleInput")) $("partnerRoleInput").value = partner.role || "Execution, payments, banking & loans";
  if ($("partnerGstinInput")) $("partnerGstinInput").value = partner.gstin || "";
  if ($("partnerAddressInput")) $("partnerAddressInput").value = partner.address || "";
  if ($("partnerEmailInput")) $("partnerEmailInput").value = partner.email || "";
  if ($("partnerPhoneInput")) $("partnerPhoneInput").value = partner.phone || "";
  if ($("partnerBankNameInput")) $("partnerBankNameInput").value = partner.bankName || "";
  if ($("partnerAccountHolderInput")) $("partnerAccountHolderInput").value = partner.accountHolder || "";
  if ($("partnerAccountNumberInput")) $("partnerAccountNumberInput").value = partner.accountNumber || "";
  if ($("partnerIfscInput")) $("partnerIfscInput").value = partner.ifscCode || "";
  if ($("partnerStampUrlInput")) $("partnerStampUrlInput").value = partner.stampUrl || "";
  if ($("partnerFormHeading")) $("partnerFormHeading").textContent = `Edit Partner: ${partner.name}`;
  if ($("partnerFormResetBtn")) $("partnerFormResetBtn").style.display = "inline-block";
}

function renderSavedPartnersList() {
  const container = $("savedPartnersList");
  if (!container) return;
  const saved = loadSavedPartnerCompanies();
  const activeId = getActivePartnerCompany().id;

  const defaultRow = `
    <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 12px; border: 1.5px solid ${activeId === DEFAULT_PARTNER_COMPANY.id ? "#2563eb" : "#e2e8f0"}; background: ${activeId === DEFAULT_PARTNER_COMPANY.id ? "#eff6ff" : "#ffffff"}; border-radius: 8px;">
      <div style="min-width: 0;">
        <div style="font-size: 12.5px; font-weight: 700; color: #0f172a;">Aditya Cnergy <span style="font-size: 10px; font-weight: 700; color: #1d4ed8; background: #dbeafe; padding: 1px 6px; border-radius: 99px; margin-left: 4px;">Default · CNERGY GROUP</span></div>
        <div style="font-size: 11px; color: #64748b;">GSTIN: ${DEFAULT_PARTNER_COMPANY.gstin} · HDFC ${DEFAULT_PARTNER_COMPANY.accountNumber} (${DEFAULT_PARTNER_COMPANY.ifscCode})</div>
      </div>
      <button type="button" class="partner-use-btn" data-partner-id="${DEFAULT_PARTNER_COMPANY.id}" style="padding: 4px 10px; font-size: 11px; font-weight: 700; border-radius: 5px; border: 1px solid #93c5fd; background: ${activeId === DEFAULT_PARTNER_COMPANY.id ? "#2563eb" : "#ffffff"}; color: ${activeId === DEFAULT_PARTNER_COMPANY.id ? "#ffffff" : "#1d4ed8"}; cursor: pointer;">
        ${activeId === DEFAULT_PARTNER_COMPANY.id ? "✓ Active" : "Use"}
      </button>
    </div>`;

  const customRows = saved.map((p) => {
    const isAct = p.id === activeId;
    return `
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 12px; border: 1.5px solid ${isAct ? "#16a34a" : "#e2e8f0"}; background: ${isAct ? "#f0fdf4" : "#ffffff"}; border-radius: 8px;">
        <div style="min-width: 0;">
          <div style="font-size: 12.5px; font-weight: 700; color: #0f172a;">${escapeHtml(p.name)} <span style="font-size: 10px; font-weight: 600; color: #475569;">(${escapeHtml(p.entityType || "Partner")})</span></div>
          <div style="font-size: 11px; color: #64748b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
            ${p.gstin ? `GSTIN: ${escapeHtml(p.gstin)}` : "No GSTIN"}${p.bankName || p.accountNumber ? ` · ${escapeHtml(p.bankName || "")} ${escapeHtml(p.accountNumber || "")} ${p.ifscCode ? `(${escapeHtml(p.ifscCode)})` : ""}` : ""}
          </div>
        </div>
        <div style="display: flex; gap: 4px; flex-shrink: 0;">
          <button type="button" class="partner-use-btn" data-partner-id="${escapeHtml(p.id)}" style="padding: 4px 10px; font-size: 11px; font-weight: 700; border-radius: 5px; border: 1px solid #86efac; background: ${isAct ? "#16a34a" : "#ffffff"}; color: ${isAct ? "#ffffff" : "#166534"}; cursor: pointer;">${isAct ? "✓ Active" : "Use"}</button>
          <button type="button" class="partner-edit-btn" data-partner-id="${escapeHtml(p.id)}" style="padding: 4px 8px; font-size: 11px; font-weight: 600; border-radius: 5px; border: 1px solid #cbd5e1; background: #ffffff; color: #334155; cursor: pointer;">Edit</button>
          <button type="button" class="partner-delete-btn" data-partner-id="${escapeHtml(p.id)}" style="padding: 4px 8px; font-size: 11px; font-weight: 600; border-radius: 5px; border: 1px solid #fecaca; background: #ffffff; color: #dc2626; cursor: pointer;">🗑️</button>
        </div>
      </div>`;
  }).join("");

  container.innerHTML = defaultRow + customRows;

  container.querySelectorAll(".partner-use-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      setSelectedPartnerId(btn.dataset.partnerId);
      applyPartnerCompanyToUI();
      renderSavedPartnersList();
    });
  });

  container.querySelectorAll(".partner-edit-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = loadSavedPartnerCompanies().find((x) => x.id === btn.dataset.partnerId);
      if (target) populatePartnerFormForEdit(target);
    });
  });

  container.querySelectorAll(".partner-delete-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.partnerId;
      const list = loadSavedPartnerCompanies().filter((x) => x.id !== targetId);
      savePartnerCompaniesList(list);
      if (getSelectedPartnerId() === targetId) {
        setSelectedPartnerId(DEFAULT_PARTNER_COMPANY.id);
      }
      applyPartnerCompanyToUI();
      renderSavedPartnersList();
    });
  });
}

function savePartnerCompany(rawData = {}) {
  const name = String(rawData.name || "").trim();
  if (!name) return null;
  const list = loadSavedPartnerCompanies();
  const editId = String(rawData.id || "").trim();
  const newId = editId || `partner_${Date.now()}_${name.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 24)}`;
  const entry = {
    id: newId,
    name,
    entityType: String(rawData.entityType || "Partnership Firm").trim(),
    role: String(rawData.role || "Execution, payments, banking & loans").trim(),
    gstin: String(rawData.gstin || "").trim().toUpperCase(),
    address: String(rawData.address || "").trim(),
    email: String(rawData.email || "").trim(),
    phone: String(rawData.phone || "").trim(),
    bankName: String(rawData.bankName || "").trim(),
    accountHolder: String(rawData.accountHolder || name.toUpperCase()).trim(),
    accountNumber: String(rawData.accountNumber || "").trim(),
    ifscCode: String(rawData.ifscCode || "").trim().toUpperCase(),
    stampUrl: String(rawData.stampUrl || "").trim(),
    isDefault: false,
  };
  const existingIdx = list.findIndex((p) => p.id === newId);
  const updated = existingIdx >= 0
    ? list.map((p, i) => (i === existingIdx ? entry : p))
    : [entry, ...list];
  savePartnerCompaniesList(updated);
  setSelectedPartnerId(newId);
  applyPartnerCompanyToUI();
  renderSavedPartnersList();
  return entry;
}

function openPartnerCompaniesDialog() {
  renderSavedPartnersList();
  resetPartnerForm();
  const d = $("partnerCompaniesDialog");
  if (!d) return;
  if (typeof d.showModal === "function") {
    if (!d.open) d.showModal();
  } else {
    d.setAttribute("open", "");
    d.style.display = "block";
  }
}

function closePartnerCompaniesDialog() {
  const d = $("partnerCompaniesDialog");
  if (!d) return;
  if (typeof d.close === "function" && d.open) d.close();
  else {
    d.removeAttribute("open");
    d.style.display = "none";
  }
}

function initPartnerCompaniesUI() {
  applyPartnerCompanyToUI();
  $("partnerCompanySelect")?.addEventListener("change", (e) => {
    setSelectedPartnerId(e.target.value);
    applyPartnerCompanyToUI();
  });
  $("managePartnerCompaniesBtn")?.addEventListener("click", openPartnerCompaniesDialog);
  $("partnerDialogCloseBtn")?.addEventListener("click", closePartnerCompaniesDialog);
  $("partnerFormResetBtn")?.addEventListener("click", resetPartnerForm);
  $("partnerStampFileInput")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file || typeof FileReader === "undefined") return;
    const reader = new FileReader();
    reader.onload = () => {
      if ($("partnerStampUrlInput") && typeof reader.result === "string") {
        $("partnerStampUrlInput").value = reader.result;
      }
    };
    reader.readAsDataURL(file);
  });
  $("partnerCompanyForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const saved = savePartnerCompany({
      id: $("partnerEditId")?.value || "",
      name: $("partnerNameInput")?.value || "",
      entityType: $("partnerEntityTypeInput")?.value || "Partnership Firm",
      role: $("partnerRoleInput")?.value || "Execution, payments, banking & loans",
      gstin: $("partnerGstinInput")?.value || "",
      address: $("partnerAddressInput")?.value || "",
      email: $("partnerEmailInput")?.value || "",
      phone: $("partnerPhoneInput")?.value || "",
      bankName: $("partnerBankNameInput")?.value || "",
      accountHolder: $("partnerAccountHolderInput")?.value || "",
      accountNumber: $("partnerAccountNumberInput")?.value || "",
      ifscCode: $("partnerIfscInput")?.value || "",
      stampUrl: $("partnerStampUrlInput")?.value || "",
    });
    if (saved) resetPartnerForm();
  });
}

initPartnerCompaniesUI();

// ================= CRM WON LEAD PAYMENT STATUS IFRAME VIEW =================
const CRM_PAYMENT_STATUS_KEY = "solar_crm_payment_status";

function loadCrmPaymentStatusMap() {
  try {
    const raw = localStorage.getItem(CRM_PAYMENT_STATUS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (_) {
    return {};
  }
}

function saveCrmPaymentStatusMap(map) {
  try {
    localStorage.setItem(CRM_PAYMENT_STATUS_KEY, JSON.stringify(map && typeof map === "object" ? map : {}));
  } catch (_) {}
}

function getLeadPaymentKey(lead) {
  return String(lead?.proposal_serial_no || lead?.id || "").trim();
}

function buildLeadPaymentRows(lead = {}, proposalObj = null) {
  let sData = proposalObj?.stateData || proposalObj?.state_data || null;
  if (typeof sData === "string") {
    try { sData = JSON.parse(sData); } catch (_) { sData = null; }
  }

  const isDefaultDemoBuildingFlats = (flats) => {
    if (!Array.isArray(flats) || flats.length !== 4) return false;
    const names = flats.map((f) => String(f?.customerName || f?.name || f?.residentName || "").trim().toLowerCase());
    return (
      names[0] === "rahul sharma" &&
      names[1] === "priya deshmukh" &&
      names[2] === "amit kulkarni" &&
      names[3] === "sunita patil"
    );
  };
  const explicitMode = String(sData?.proposalMode || sData?.state?.proposalMode || "").trim().toLowerCase();
  const isExplicitSingle = explicitMode === "single";

  // 1. Direct pre-computed buildingData.flatLedger
  const directFlats = sData?.buildingData?.flatLedger || sData?.state?.buildingData?.flatLedger || null;
  if (!isExplicitSingle && Array.isArray(directFlats) && directFlats.length > 0 && !(explicitMode !== "multi_building" && isDefaultDemoBuildingFlats(directFlats))) {
    return directFlats.map((f, idx) => {
      const flatNo = String(f.flatNo || f.flat_no || idx + 1);
      const customerName = String(f.customerName || f.name || f.residentName || `Resident ${flatNo}`);
      const gross = Math.max(0, Math.round(Number(f.grossCost) || 0));
      const sched = calculatePaymentSchedule(gross);
      return {
        rowKey: `flat:${flatNo}`,
        flatNo,
        customerName,
        totalAmount: gross,
        phase1Amount: sched[0].amount,
        phase2Amount: sched[1].amount,
        phase3Amount: sched[2].amount,
      };
    });
  }

  // 2. Real saved Multi-Customer Building proposal format (buildingFlats + buildingConfig + config)
  const savedFlats = sData?.buildingFlats || sData?.state?.buildingFlats || null;
  const isMultiBldg = !isExplicitSingle && (
    explicitMode === "multi_building" ||
    (Array.isArray(savedFlats) && savedFlats.length > 0 && !isDefaultDemoBuildingFlats(savedFlats))
  );
  if (isMultiBldg && Array.isArray(savedFlats) && savedFlats.length > 0) {
    try {
      const bc = sData?.buildingConfig || sData?.state?.buildingConfig || {};
      const cfg = sData?.config || DEFAULT_CONFIG;
      const computed = calculateBuildingLedger({
        buildingName: bc.buildingName || lead?.customer_name || "Building Solar Project",
        buildingAddress: bc.buildingAddress || lead?.customer_address || "Pune, Maharashtra",
        roofAreaSqft: Number(bc.roofArea || bc.roofAreaSqft) || 1500,
        panelMake: bc.panelMake || sData?.formValues?.panelMake || "Tata Power Solar",
        panelType: bc.panelType || sData?.formValues?.panelType || "dcr",
        panelRate: Number(bc.panelRate) > 0 ? Number(bc.panelRate) : null,
        selectedPanelCategory: bc.selectedPanelCategory || sData?.sizing?.selectedPanelCategory || sData?.state?.selectedPanelCategory || "C",
        panelWp: Number(bc.panelWp || sData?.formValues?.panelWp) || 550,
        structureType: bc.structureType || sData?.formValues?.structureType || "hotDip",
        isSpecialCategoryState: Boolean(bc.isSpecialCategoryState),
        loanInterestRate: Number(bc.loanRate ?? sData?.loans?.loanInterestRate ?? 7),
        loanDownPaymentPct: Number(bc.loanUpfront ?? sData?.loans?.loanDownPaymentPct ?? 10),
        includeCabling: Boolean(sData?.formValues?.includeCabling ?? sData?.input?.includeCabling),
        acCableLengthM: Number(sData?.formValues?.acCableLength ?? sData?.input?.acCableLengthM) || 0,
        dcCableLengthM: Number(sData?.formValues?.dcCableLength ?? sData?.input?.dcCableLengthM) || 0,
        flats: savedFlats,
        config: cfg,
      });
      if (Array.isArray(computed?.flatLedger) && computed.flatLedger.length > 0) {
        return computed.flatLedger.map((f, idx) => {
          const flatNo = String(f.flatNo || idx + 1);
          const customerName = String(f.customerName || `Resident ${flatNo}`);
          const gross = Math.max(0, Math.round(Number(f.grossCost) || 0));
          const sched = calculatePaymentSchedule(gross);
          return {
            rowKey: `flat:${flatNo}`,
            flatNo,
            customerName,
            totalAmount: gross,
            phase1Amount: sched[0].amount,
            phase2Amount: sched[1].amount,
            phase3Amount: sched[2].amount,
          };
        });
      }
    } catch (err) {
      console.warn("Could not recompute building flat ledger for payment status:", err);
    }
  }

  // 3. Multi-Meter proposal format (state.meters / input.meters)
  const propTotal = Number(
    sData?.state?.estimates?.recommended?.totalPreSubsidy ??
    sData?.state?.estimates?.recommended?.netCost ??
    proposalObj?.totalCost ??
    proposalObj?.total_cost ??
    lead?.estimated_cost ??
    0
  );
  const total = Math.max(0, Math.round(Number.isFinite(propTotal) ? propTotal : 0));
  const meters = (Array.isArray(sData?.state?.meters) && sData.state.meters.length > 1)
    ? sData.state.meters
    : (Array.isArray(sData?.input?.meters) && sData.input.meters.length > 1)
      ? sData.input.meters
      : null;
  if (meters && meters.length > 1) {
    const totalWeight = meters.reduce((s, m) => s + (Number(m.monthlyUnits || m.units || m.sanctionedLoad || m.load) || 1), 0);
    let assigned = 0;
    return meters.map((m, idx) => {
      const w = Number(m.monthlyUnits || m.units || m.sanctionedLoad || m.load) || 1;
      const isLast = idx === meters.length - 1;
      const share = isLast ? Math.max(0, total - assigned) : Math.round((total * w) / (totalWeight || meters.length));
      assigned += share;
      const flatNo = String(m.flatNo || m.flat_no || m.meterNo || m.meterNumber || m.label || `M-${idx + 1}`);
      const customerName = String(m.customerName || m.name || m.ownerName || m.label || `${lead?.customer_name || "Customer"} (${flatNo})`);
      const sched = calculatePaymentSchedule(share);
      return {
        rowKey: `flat:${flatNo}`,
        flatNo,
        customerName,
        totalAmount: share,
        phase1Amount: sched[0].amount,
        phase2Amount: sched[1].amount,
        phase3Amount: sched[2].amount,
      };
    });
  }

  // 4. Single-customer fallback
  const sched = calculatePaymentSchedule(total);
  return [{
    rowKey: "flat:single",
    flatNo: "—",
    customerName: String(lead?.customer_name || proposalObj?.customerName || proposalObj?.customer_name || "Customer"),
    totalAmount: total,
    phase1Amount: sched[0].amount,
    phase2Amount: sched[1].amount,
    phase3Amount: sched[2].amount,
  }];
}

function saveCrmPaymentStatus(leadId, leadKey, statuses = {}, { syncRemote = false } = {}) {
  const key = String(leadKey || leadId || "").trim();
  if (!key) return false;
  const nowIso = new Date().toISOString();
  const cleanRows = statuses && typeof statuses === "object" ? JSON.parse(JSON.stringify(statuses)) : {};
  const all = loadCrmPaymentStatusMap();
  all[key] = {
    leadId: leadId || "",
    updatedAt: nowIso,
    rows: cleanRows,
  };
  saveCrmPaymentStatusMap(all);

  // Also cache on matching lead in memory & sync to server when explicitly saved
  const leadObj = (crmState.leads || []).find((l) => l.id === leadId || (key && l.proposal_serial_no === key)) || null;
  if (leadObj) {
    const notes = Array.isArray(leadObj.notes) ? leadObj.notes.filter((n) => n && n.type !== "payment_status_snapshot") : [];
    notes.push({
      id: "pay_snap_" + (leadObj.id || key),
      type: "payment_status_snapshot",
      text: "Payment status updated",
      author: "Payment Tracker",
      created_at: nowIso,
      updatedAt: nowIso,
      leadKey: key,
      rows: cleanRows,
    });
    leadObj.notes = notes;
  }

  if (syncRemote && typeof fetch === "function") {
    fetch("/api/crm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_payment_status",
        id: leadId,
        leadKey: key,
        statuses: cleanRows,
        leadSnapshot: leadObj || undefined,
      }),
    }).catch(() => {});
  }
  return true;
}

function buildPaymentStatusIframeHtml(lead, rows, savedRows = {}) {
  const leadKey = getLeadPaymentKey(lead);
  const payload = JSON.stringify({
    leadId: lead?.id || "",
    leadKey,
    leadName: lead?.customer_name || "Customer",
    serialNo: lead?.proposal_serial_no || "",
    rows,
    savedRows,
  }).replace(/</g, "\\u003c");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; padding: 14px 16px; }
  .kpi-row { display: grid; grid-template-columns: repeat(4, minmax(120px, 1fr)); gap: 8px; margin-bottom: 12px; }
  .kpi { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; }
  .kpi-label { font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.04em; }
  .kpi-val { font-size: 15px; font-weight: 800; margin-top: 2px; }
  .progress-wrap { height: 7px; background: #e2e8f0; border-radius: 99px; overflow: hidden; margin-bottom: 12px; }
  .progress-bar { height: 100%; background: linear-gradient(90deg, #10b981, #047857); width: 0%; transition: width 0.2s ease; }
  .toolbar { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
  .toolbar input { flex: 1; min-width: 180px; padding: 6px 10px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 12px; }
  .btn { border: 1px solid #cbd5e1; background: #ffffff; color: #0f172a; border-radius: 6px; padding: 6px 12px; font-size: 12px; font-weight: 700; cursor: pointer; }
  .btn-primary { background: #047857; border-color: #047857; color: #ffffff; }
  .table-wrap { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; overflow: auto; max-height: calc(100vh - 185px); }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  thead th { position: sticky; top: 0; background: #0f172a; color: #ffffff; text-align: left; padding: 8px 10px; font-size: 11px; white-space: nowrap; z-index: 1; }
  tbody td { padding: 7px 10px; border-bottom: 1px solid #e2e8f0; vertical-align: middle; }
  tbody tr:nth-child(even) { background: #f8fafc; }
  tfoot td { padding: 8px 10px; background: #ecfdf5; border-top: 2px solid #047857; font-weight: 800; font-size: 12px; }
  .phase-box { display: flex; flex-direction: column; gap: 3px; min-width: 155px; }
  .phase-cell { display: flex; align-items: center; gap: 5px; cursor: pointer; user-select: none; white-space: nowrap; }
  .phase-amt { font-weight: 700; color: #0f172a; font-size: 11.5px; }
  .phase-recv-wrap { display: flex; align-items: center; gap: 4px; font-size: 10.5px; color: #475569; }
  .phase-recv-input { width: 92px; padding: 2px 5px; border: 1px solid #cbd5e1; border-radius: 4px; font-size: 11px; font-weight: 700; color: #0f172a; text-align: right; }
  .badge { font-size: 9.5px; font-weight: 700; padding: 1px 6px; border-radius: 99px; }
  .badge-paid { background: #dcfce7; color: #166534; }
  .badge-partial { background: #dbeafe; color: #1d4ed8; }
  .badge-pending { background: #fef3c7; color: #92400e; }
  .toast { font-size: 11.5px; font-weight: 700; color: #047857; margin-left: 6px; }
  @media print { .toolbar { display: none; } .table-wrap { max-height: none; overflow: visible; } }
</style>
</head>
<body>
  <div class="kpi-row">
    <div class="kpi"><div class="kpi-label">Total Contract</div><div class="kpi-val" id="kpiTotal">₹0</div></div>
    <div class="kpi"><div class="kpi-label">Collected</div><div class="kpi-val" id="kpiCollected" style="color:#047857;">₹0</div></div>
    <div class="kpi"><div class="kpi-label">Pending</div><div class="kpi-val" id="kpiPending" style="color:#b45309;">₹0</div></div>
    <div class="kpi"><div class="kpi-label">Collection %</div><div class="kpi-val" id="kpiPct">0%</div></div>
  </div>
  <div class="progress-wrap"><div class="progress-bar" id="progressBar"></div></div>
  <div class="toolbar">
    <input id="filterInput" type="search" placeholder="Filter by Flat No or Customer Name...">
    <div>
      <button type="button" class="btn" id="exportCsvBtn">↓ Export CSV</button>
      <button type="button" class="btn" id="printBtn">🖨️ Print</button>
      <button type="button" class="btn btn-primary" id="saveBtn">💾 Save Payment Status</button>
      <span class="toast" id="saveToast"></span>
    </div>
  </div>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>FlatNo</th>
          <th>CustomerName</th>
          <th>Phase 1: 30% Advance</th>
          <th>Phase 2: 60% After Installation</th>
          <th>Phase 3: 10% After Commissioning</th>
        </tr>
      </thead>
      <tbody id="payBody"></tbody>
      <tfoot id="payFoot"></tfoot>
    </table>
  </div>
<script>
const DATA = ${payload};
const stateMap = JSON.parse(JSON.stringify(DATA.savedRows || {}));
const fmt = (n) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const esc = (s) => String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const getRowState = (rk) => {
  if (!stateMap[rk]) stateMap[rk] = { phase1: false, phase2: false, phase3: false };
  return stateMap[rk];
};
function postSave(silent) {
  try {
    window.parent.postMessage({ type: "crm-payment-status-save", leadId: DATA.leadId, leadKey: DATA.leadKey, statuses: stateMap, silent: !!silent }, "*");
  } catch (_) {}
}
function getReceivedVal(r, phaseKey, expectedAmt) {
  const st = getRowState(r.rowKey);
  const rk = phaseKey + "Received";
  if (st[rk] !== undefined && st[rk] !== null && st[rk] !== "") {
    const n = Number(st[rk]);
    return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
  }
  return st[phaseKey] ? Math.round(Number(expectedAmt) || 0) : 0;
}
function getPhaseStatusInfo(received, expected) {
  if (expected > 0 && received >= expected) return { cls: "badge-paid", label: "Paid", paid: true };
  if (received > 0 && received < expected) return { cls: "badge-partial", label: "Partial", paid: false };
  return { cls: "badge-pending", label: "Pending", paid: false };
}
function renderSummary() {
  let total = 0, collected = 0, p1Exp = 0, p2Exp = 0, p3Exp = 0, p1Rec = 0, p2Rec = 0, p3Rec = 0;
  for (const r of DATA.rows) {
    total += (r.phase1Amount + r.phase2Amount + r.phase3Amount);
    p1Exp += r.phase1Amount; p2Exp += r.phase2Amount; p3Exp += r.phase3Amount;
    const r1 = getReceivedVal(r, "phase1", r.phase1Amount);
    const r2 = getReceivedVal(r, "phase2", r.phase2Amount);
    const r3 = getReceivedVal(r, "phase3", r.phase3Amount);
    p1Rec += r1; p2Rec += r2; p3Rec += r3;
    collected += (r1 + r2 + r3);
  }
  const pending = Math.max(0, total - collected);
  const pct = total > 0 ? Math.min(100, Math.round((collected / total) * 100)) : 0;
  document.getElementById("kpiTotal").textContent = fmt(total);
  document.getElementById("kpiCollected").textContent = fmt(collected);
  document.getElementById("kpiPending").textContent = fmt(pending);
  document.getElementById("kpiPct").textContent = pct + "%";
  document.getElementById("progressBar").style.width = pct + "%";
  document.getElementById("payFoot").innerHTML =
    "<tr><td colspan='2'>Total (" + DATA.rows.length + " " + (DATA.rows.length === 1 ? "Customer" : "Flats") + ")</td>" +
    "<td>" + fmt(p1Rec) + " <span style='font-weight:500;color:#475569;font-size:10.5px;'>/ " + fmt(p1Exp) + "</span></td>" +
    "<td>" + fmt(p2Rec) + " <span style='font-weight:500;color:#475569;font-size:10.5px;'>/ " + fmt(p2Exp) + "</span></td>" +
    "<td>" + fmt(p3Rec) + " <span style='font-weight:500;color:#475569;font-size:10.5px;'>/ " + fmt(p3Exp) + "</span></td></tr>";
}
function phaseHtml(r, phaseKey, amt) {
  const recv = getReceivedVal(r, phaseKey, amt);
  const info = getPhaseStatusInfo(recv, amt);
  return "<div class='phase-box' data-box-rk='" + esc(r.rowKey) + "' data-box-pk='" + phaseKey + "'>" +
    "<label class='phase-cell'><input type='checkbox' data-rk='" + esc(r.rowKey) + "' data-pk='" + phaseKey + "' data-exp='" + amt + "' " + (info.paid ? "checked" : "") + ">" +
    "<span class='phase-amt'>" + fmt(amt) + "</span>" +
    "<span class='badge " + info.cls + "'>" + info.label + "</span></label>" +
    "<div class='phase-recv-wrap'><span>Recd ₹</span><input type='number' min='0' step='1' class='phase-recv-input' data-rk='" + esc(r.rowKey) + "' data-pk='" + phaseKey + "' data-exp='" + amt + "' value='" + (recv > 0 ? recv : "") + "' placeholder='0'></div>" +
    "</div>";
}
function syncPhaseBoxUI(box, recv, exp) {
  if (!box) return;
  const info = getPhaseStatusInfo(recv, exp);
  const cb = box.querySelector("input[type='checkbox']");
  const badge = box.querySelector(".badge");
  if (cb) cb.checked = info.paid;
  if (badge) {
    badge.className = "badge " + info.cls;
    badge.textContent = info.label;
  }
}
function renderTable(q) {
  const filter = String(q || "").trim().toLowerCase();
  const list = DATA.rows.filter((r) => !filter || r.flatNo.toLowerCase().includes(filter) || r.customerName.toLowerCase().includes(filter));
  document.getElementById("payBody").innerHTML = list.map((r) =>
    "<tr><td><strong>" + esc(r.flatNo) + "</strong></td><td>" + esc(r.customerName) + "</td>" +
    "<td>" + phaseHtml(r, "phase1", r.phase1Amount) + "</td>" +
    "<td>" + phaseHtml(r, "phase2", r.phase2Amount) + "</td>" +
    "<td>" + phaseHtml(r, "phase3", r.phase3Amount) + "</td></tr>"
  ).join("");
  document.querySelectorAll("input[type='checkbox'][data-rk]").forEach((cb) => {
    cb.addEventListener("change", () => {
      const rk = cb.dataset.rk;
      const pk = cb.dataset.pk;
      const exp = Number(cb.dataset.exp) || 0;
      const st = getRowState(rk);
      const recvVal = cb.checked ? exp : 0;
      st[pk] = cb.checked;
      st[pk + "Received"] = recvVal;
      const box = cb.closest(".phase-box");
      const numEl = box ? box.querySelector(".phase-recv-input") : null;
      if (numEl) numEl.value = recvVal > 0 ? String(recvVal) : "";
      syncPhaseBoxUI(box, recvVal, exp);
      renderSummary();
      postSave(true);
    });
  });
  document.querySelectorAll("input.phase-recv-input").forEach((inp) => {
    inp.addEventListener("input", () => {
      const rk = inp.dataset.rk;
      const pk = inp.dataset.pk;
      const exp = Number(inp.dataset.exp) || 0;
      const raw = inp.value;
      const val = raw === "" ? 0 : Math.max(0, Math.round(Number(raw) || 0));
      const st = getRowState(rk);
      st[pk + "Received"] = val;
      st[pk] = exp > 0 && val >= exp;
      syncPhaseBoxUI(inp.closest(".phase-box"), val, exp);
      renderSummary();
      postSave(true);
    });
  });
  renderSummary();
}
function buildPaymentCsv() {
  const csvCell = (val) => '"' + String(val ?? '').replace(/"/g, '""') + '"';
  const headers = [
    'FlatNo',
    'CustomerName',
    'Total Expected',
    'Phase 1 Expected (30%)',
    'Phase 1 Received',
    'Phase 1 Status',
    'Phase 2 Expected (60%)',
    'Phase 2 Received',
    'Phase 2 Status',
    'Phase 3 Expected (10%)',
    'Phase 3 Received',
    'Phase 3 Status',
    'Total Received',
    'Pending Amount'
  ];
  let sumTotal = 0, sumP1 = 0, sumR1 = 0, sumP2 = 0, sumR2 = 0, sumP3 = 0, sumR3 = 0, sumCol = 0, sumPend = 0;
  const lines = [headers.map(csvCell).join(',')];
  for (const r of DATA.rows) {
    const total = r.phase1Amount + r.phase2Amount + r.phase3Amount;
    const r1 = getReceivedVal(r, 'phase1', r.phase1Amount);
    const r2 = getReceivedVal(r, 'phase2', r.phase2Amount);
    const r3 = getReceivedVal(r, 'phase3', r.phase3Amount);
    const collected = r1 + r2 + r3;
    const pending = Math.max(0, total - collected);
    sumTotal += total;
    sumP1 += r.phase1Amount; sumR1 += r1;
    sumP2 += r.phase2Amount; sumR2 += r2;
    sumP3 += r.phase3Amount; sumR3 += r3;
    sumCol += collected; sumPend += pending;
    lines.push([
      r.flatNo,
      r.customerName,
      total,
      r.phase1Amount, r1, getPhaseStatusInfo(r1, r.phase1Amount).label,
      r.phase2Amount, r2, getPhaseStatusInfo(r2, r.phase2Amount).label,
      r.phase3Amount, r3, getPhaseStatusInfo(r3, r.phase3Amount).label,
      collected,
      pending
    ].map(csvCell).join(','));
  }
  lines.push([
    'TOTAL',
    DATA.rows.length + ' ' + (DATA.rows.length === 1 ? 'Customer' : 'Flats'),
    sumTotal,
    sumP1, sumR1, '',
    sumP2, sumR2, '',
    sumP3, sumR3, '',
    sumCol,
    sumPend
  ].map(csvCell).join(','));
  return lines.join('\\n');
}
document.getElementById("filterInput").addEventListener("input", (e) => renderTable(e.target.value));
document.getElementById("exportCsvBtn").addEventListener("click", () => {
  const csv = buildPaymentCsv();
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const baseName = (DATA.serialNo || DATA.leadName || "payment_status").replace(/[^a-zA-Z0-9_-]+/g, "_");
  a.download = baseName + "_payment_status.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (typeof URL.revokeObjectURL === "function") setTimeout(() => URL.revokeObjectURL(url), 1000);
});
document.getElementById("printBtn").addEventListener("click", () => window.print());
document.getElementById("saveBtn").addEventListener("click", () => {
  postSave(false);
  const t = document.getElementById("saveToast");
  t.textContent = "✓ Saved";
  setTimeout(() => { t.textContent = ""; }, 2000);
});
renderTable("");
</script>
</body>
</html>`;
}

async function openCrmPaymentStatusModal(leadId) {
  const leads = await fetchCrmLeads();
  const lead = leads.find((l) => l.id === leadId) || (crmState.leads || []).find((l) => l.id === leadId);
  if (!lead) return;

  const serial = lead.proposal_serial_no;
  let foundProposal = null;
  try {
    const raw = localStorage.getItem("solar_saved_proposals");
    if (raw) {
      const list = JSON.parse(raw);
      if (serial) {
        foundProposal = list.find((p) =>
          p.proposalSerialNo === serial ||
          p.proposal_serial_no === serial ||
          p.stateData?.reportDisplay?.proposalSerialNo === serial ||
          p.state_data?.reportDisplay?.proposalSerialNo === serial
        );
      }
      if (!foundProposal && lead.mobile_number) {
        const cleanPhone = String(lead.mobile_number).replace(/\D/g, "");
        if (cleanPhone.length >= 7) {
          foundProposal = list.find((p) => p.mobileNumber && String(p.mobileNumber).replace(/\D/g, "") === cleanPhone);
        }
      }
    }
  } catch (_) {}

  // Lazy-load single full proposal from server if not cached locally or missing stateData
  const hasLocalState = Boolean(foundProposal && (foundProposal.stateData || foundProposal.state_data));
  if (!hasLocalState && serial && typeof fetch === "function") {
    try {
      const res = await fetch("/api/load-proposals?serial=" + encodeURIComponent(serial));
      if (res.ok) {
        const json = await res.json();
        const item = json?.item || (Array.isArray(json?.data) && json.data.length > 0 ? json.data[0] : null);
        if (json && json.success && item) foundProposal = item;
      }
    } catch (_) {}
  }

  const rows = buildLeadPaymentRows(lead, foundProposal);
  const leadKey = getLeadPaymentKey(lead);
  const savedMap = loadCrmPaymentStatusMap();
  const localSnap = savedMap[leadKey] || null;
  const serverSnap = Array.isArray(lead.notes)
    ? lead.notes.filter((n) => n && n.type === "payment_status_snapshot" && n.rows).sort((a, b) => new Date(b.updatedAt || b.created_at || 0) - new Date(a.updatedAt || a.created_at || 0))[0] || null
    : null;
  const useServer = Boolean(serverSnap && (!localSnap || new Date(serverSnap.updatedAt || serverSnap.created_at || 0) > new Date(localSnap.updatedAt || 0)));
  const savedRows = (useServer ? serverSnap.rows : localSnap?.rows) || {};

  const titleEl = $("crmPaymentDialogTitle");
  if (titleEl) {
    titleEl.textContent = `${lead.customer_name || "Customer"}${serial ? ` · ${serial}` : ""}`;
  }
  const iframe = $("crmPaymentStatusIframe");
  if (iframe) {
    iframe.setAttribute("srcdoc", buildPaymentStatusIframeHtml(lead, rows, savedRows));
  }
  const d = $("crmPaymentStatusDialog");
  if (d) {
    if (typeof d.showModal === "function") {
      if (!d.open) d.showModal();
    } else {
      d.setAttribute("open", "");
      d.style.display = "block";
    }
  }
}

function closeCrmPaymentStatusModal() {
  const d = $("crmPaymentStatusDialog");
  if (!d) return;
  if (typeof d.close === "function" && d.open) d.close();
  else {
    d.removeAttribute("open");
    d.style.display = "none";
  }
}

function initCrmPaymentStatusUI() {
  $("crmPaymentDialogCloseBtn")?.addEventListener("click", closeCrmPaymentStatusModal);
  if (typeof window !== "undefined") {
    window.addEventListener("message", (event) => {
      const data = event?.data;
      if (data && data.type === "crm-payment-status-save") {
        saveCrmPaymentStatus(data.leadId, data.leadKey, data.statuses, { syncRemote: !data.silent });
      }
    });
  }
}

initCrmPaymentStatusUI();

// ==============================================================================
// CRM Won Lead Site Document Tracker (14 Core + Subsidy + Loan Docs)
// ==============================================================================
const docTrackerState = {
  lead: null,
  flats: [],
  activeFlatKey: "MAIN",
  link: null,
  checklist: [],
  stats: null,
  templates: [],
  unmatchedDriveFiles: [],
  driveSynced: false,
};
const docTrackerSnapshotCache = new Map();

function getDocsCacheKey(leadId, flatKey) {
  return `${leadId || ""}::${flatKey || "MAIN"}`;
}

function readCachedDocsSnapshot(leadId, flatKey) {
  const key = getDocsCacheKey(leadId, flatKey);
  if (docTrackerSnapshotCache.has(key)) return docTrackerSnapshotCache.get(key);
  try {
    const raw = localStorage.getItem("solar_docs_snap_" + key);
    if (raw) {
      const parsed = JSON.parse(raw);
      docTrackerSnapshotCache.set(key, parsed);
      return parsed;
    }
  } catch (_) {}
  return null;
}

function writeCachedDocsSnapshot(leadId, flatKey, snap) {
  const key = getDocsCacheKey(leadId, flatKey);
  docTrackerSnapshotCache.set(key, snap);
  try { localStorage.setItem("solar_docs_snap_" + key, JSON.stringify(snap)); } catch (_) {}
}

function getVendorAuthHeaders(extra = {}) {
  let token = "";
  try {
    token = localStorage.getItem("solar_vendor_token") || "";
  } catch (_) {}
  const headers = { ...extra };
  if (token) headers["X-Vendor-Token"] = token;
  return headers;
}

function getDocsPortalOrigin() {
  if (typeof window !== "undefined" && window.location && /^https?:\/\//i.test(window.location.origin)) {
    return window.location.origin;
  }
  return "https://solarcalculator.cnergy.co.in";
}

function renderDocumentTrackerIframe(opts = {}) {
  const iframe = $("crmDocumentTrackerIframe");
  if (!iframe) return;
  iframe.setAttribute(
    "srcdoc",
    buildDocumentTrackerIframeHtml({
      lead: docTrackerState.lead || {},
      flats: docTrackerState.flats || [],
      activeFlatKey: docTrackerState.activeFlatKey || "MAIN",
      link: docTrackerState.link,
      checklist: docTrackerState.checklist || [],
      stats: docTrackerState.stats || undefined,
      templates: docTrackerState.templates || [],
      unmatchedDriveFiles: docTrackerState.unmatchedDriveFiles || [],
      driveSynced: Boolean(docTrackerState.driveSynced),
      origin: getDocsPortalOrigin(),
      errorMessage: opts.errorMessage || "",
      authRequired: Boolean(opts.authRequired),
      migrationRequired: Boolean(opts.migrationRequired),
      loading: Boolean(opts.loading),
    })
  );
}

async function resolveProposalForLead(lead) {
  const serial = lead?.proposal_serial_no;
  let foundProposal = null;
  try {
    const raw = localStorage.getItem("solar_saved_proposals");
    if (raw) {
      const list = JSON.parse(raw);
      if (serial) {
        foundProposal = list.find((p) =>
          p.proposalSerialNo === serial ||
          p.proposal_serial_no === serial ||
          p.stateData?.reportDisplay?.proposalSerialNo === serial ||
          p.state_data?.reportDisplay?.proposalSerialNo === serial
        );
      }
      if (!foundProposal && lead?.mobile_number) {
        const cleanPhone = String(lead.mobile_number).replace(/\D/g, "");
        if (cleanPhone.length >= 7) {
          foundProposal = list.find((p) => p.mobileNumber && String(p.mobileNumber).replace(/\D/g, "") === cleanPhone);
        }
      }
    }
  } catch (_) {}

  const hasLocalState = Boolean(foundProposal && (foundProposal.stateData || foundProposal.state_data));
  if (!hasLocalState && typeof fetch === "function") {
    const queryUrl = serial
      ? "/api/load-proposals?serial=" + encodeURIComponent(serial)
      : (foundProposal?.id ? "/api/load-proposals?id=" + encodeURIComponent(foundProposal.id) : "");
    if (queryUrl) {
      try {
        const res = await fetch(queryUrl);
        if (res.ok) {
          const json = await res.json();
          const item = json?.item || (Array.isArray(json?.data) && json.data.length > 0 ? json.data[0] : null);
          if (json && json.success && item) foundProposal = item;
        }
      } catch (_) {}
    }
  }
  return foundProposal;
}

async function refreshDocumentTrackerSite(flatKey = null, opts = {}) {
  if (!docTrackerState.lead) return;
  if (flatKey) docTrackerState.activeFlatKey = flatKey;
  const activeFlat = docTrackerState.flats.find((f) => f.flatKey === docTrackerState.activeFlatKey) || docTrackerState.flats[0];
  if (!activeFlat) return;

  // Instant paint from cached snapshot if available (zero blank delay!)
  const cached = readCachedDocsSnapshot(docTrackerState.lead.id, activeFlat.flatKey);
  if (cached && !opts.forceSpinner) {
    docTrackerState.link = cached.link || null;
    docTrackerState.checklist = Array.isArray(cached.checklist) ? cached.checklist : [];
    docTrackerState.stats = cached.stats || null;
    docTrackerState.templates = Array.isArray(cached.templates) ? cached.templates : [];
    docTrackerState.unmatchedDriveFiles = Array.isArray(cached.unmatchedDriveFiles) ? cached.unmatchedDriveFiles : [];
    docTrackerState.driveSynced = Boolean(cached.driveSynced);
    renderDocumentTrackerIframe();
  } else {
    renderDocumentTrackerIframe({ loading: true });
  }

  if (typeof fetch !== "function") {
    renderDocumentTrackerIframe({ errorMessage: "Network unavailable." });
    return;
  }

  try {
    // Single fast round-trip: ensures link + fetches checklist + templates + stats at once
    const openRes = await fetch("/api/documents", {
      method: "POST",
      headers: getVendorAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        action: opts.syncDrive ? "sync_drive" : "open_site",
        leadId: docTrackerState.lead.id,
        flatKey: activeFlat.flatKey,
        flatLabel: activeFlat.flatLabel,
        customerName: activeFlat.customerName,
        consumerNumber: activeFlat.consumerNumber || "",
        isSubsidy: activeFlat.isSubsidy,
        docMode: activeFlat.isSubsidy === false ? "commercial" : "residential",
        phone: activeFlat.phone,
        proposalSerialNo: docTrackerState.lead.proposal_serial_no || null,
        includeLoanDocs: activeFlat.includeLoanDocs,
        syncDrive: Boolean(opts.syncDrive),
      }),
    });
    const openJson = await openRes.json().catch(() => ({}));
    if (openRes.status === 401 || openJson.authRequired) {
      renderDocumentTrackerIframe({ authRequired: true });
      return;
    }
    if (openJson.migrationRequired) {
      renderDocumentTrackerIframe({ migrationRequired: true });
      return;
    }
    if (!openRes.ok || !openJson.success) {
      renderDocumentTrackerIframe({ errorMessage: openJson.error || "Could not load document checklist." });
      return;
    }

    docTrackerState.link = openJson.link || null;
    docTrackerState.checklist = Array.isArray(openJson.checklist) ? openJson.checklist : [];
    docTrackerState.stats = openJson.stats || null;
    docTrackerState.templates = Array.isArray(openJson.templates) ? openJson.templates : [];
    docTrackerState.unmatchedDriveFiles = Array.isArray(openJson.unmatchedDriveFiles) ? openJson.unmatchedDriveFiles : [];
    docTrackerState.driveSynced = Boolean(openJson.driveSynced);
    writeCachedDocsSnapshot(docTrackerState.lead.id, activeFlat.flatKey, {
      link: docTrackerState.link,
      checklist: docTrackerState.checklist,
      stats: docTrackerState.stats,
      templates: docTrackerState.templates,
      unmatchedDriveFiles: docTrackerState.unmatchedDriveFiles,
      driveSynced: docTrackerState.driveSynced,
    });
    renderDocumentTrackerIframe();

    // Non-blocking background 2-way Google Drive sync after initial paint so opening stays instant!
    if (!opts.syncDrive && !opts.skipBackgroundSync) {
      fetch("/api/documents", {
        method: "POST",
        headers: getVendorAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          action: "sync_drive",
          leadId: docTrackerState.lead.id,
          flatKey: activeFlat.flatKey,
          customerName: activeFlat.customerName,
          consumerNumber: activeFlat.consumerNumber || "",
          isSubsidy: activeFlat.isSubsidy,
        docMode: activeFlat.isSubsidy === false ? "commercial" : "residential",
          proposalSerialNo: docTrackerState.lead.proposal_serial_no || "",
        }),
      })
        .then((r) => r.json().catch(() => null))
        .then((syncJson) => {
          if (syncJson && syncJson.success && syncJson.driveSynced && docTrackerState.lead?.id === openJson.link?.lead_id) {
            const changed =
              JSON.stringify(syncJson.checklist) !== JSON.stringify(docTrackerState.checklist) ||
              JSON.stringify(syncJson.unmatchedDriveFiles || []) !== JSON.stringify(docTrackerState.unmatchedDriveFiles || []);
            if (changed) {
              docTrackerState.checklist = syncJson.checklist;
              docTrackerState.stats = syncJson.stats;
              docTrackerState.unmatchedDriveFiles = syncJson.unmatchedDriveFiles || [];
              docTrackerState.driveSynced = true;
              writeCachedDocsSnapshot(docTrackerState.lead.id, activeFlat.flatKey, {
                link: docTrackerState.link,
                checklist: docTrackerState.checklist,
                stats: docTrackerState.stats,
                templates: docTrackerState.templates,
                unmatchedDriveFiles: docTrackerState.unmatchedDriveFiles,
                driveSynced: true,
              });
              renderDocumentTrackerIframe();
            }
          }
        })
        .catch(() => {});
    }
  } catch (err) {
    renderDocumentTrackerIframe({ errorMessage: err?.message || "Failed to connect to document server." });
  }
}

async function triggerSignedDownloadUrl(url, filename) {
  if (!url) return;
  const a = document.createElement("a");
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  if (filename) a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

async function handleCrmDocsIframeAction(data = {}) {
  const leadId = data.leadId || docTrackerState.lead?.id;
  const flatKey = data.flatKey || docTrackerState.activeFlatKey || "MAIN";
  const op = data.op;
  if (!leadId || !op) return;

  if (op === "switch_flat") {
    await refreshDocumentTrackerSite(flatKey);
    return;
  }
  if (op === "refresh") {
    await refreshDocumentTrackerSite(flatKey, { skipBackgroundSync: true });
    return;
  }
  if (op === "sync_drive") {
    await refreshDocumentTrackerSite(flatKey, { syncDrive: true });
    showLoadToast("Synced with Google Drive!");
    return;
  }
  if (op === "generate_dcr") {
    await openDcrGeneratorModal(docTrackerState.lead, flatKey);
    return;
  }
  if (op === "generate_quotation") {
    await openQuotationDocModal(docTrackerState.lead, flatKey);
    return;
  }
  if (op === "generate_agreement") {
    await openVendorAgreementModal(docTrackerState.lead, flatKey);
    return;
  }
  if (op === "generate_wcr") {
    await openWcrGeneratorModal(docTrackerState.lead, flatKey);
    return;
  }
  if (op === "generate_ire") {
    await openIreGeneratorModal(docTrackerState.lead, flatKey);
    return;
  }
  if (op === "generate_annx2") {
    await openAnnx2GeneratorModal(docTrackerState.lead, flatKey);
    return;
  }
  if (op === "toggle_subsidy_mode") {
    const nextVal = Boolean(data.isSubsidy);
    const activeFlat = docTrackerState.flats.find((f) => f.flatKey === flatKey) || docTrackerState.flats[0] || {};
    activeFlat.isSubsidy = nextVal;
    docTrackerState.flats.forEach((f) => { f.isSubsidy = nextVal; });
    if (docTrackerState.lead) docTrackerState.lead.is_subsidy = nextVal;
    await setLeadSubsidyFlag(leadId, nextVal);
    try {
      const fRes = await fetch("/api/documents", {
        method: "POST",
        headers: getVendorAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          action: "ensure_drive_folder",
          leadId,
          flatKey,
          customerName: activeFlat.customerName || docTrackerState.lead?.customer_name || "",
          consumerNumber: activeFlat.consumerNumber || "",
          proposalSerialNo: docTrackerState.lead?.proposal_serial_no || "",
          isSubsidy: nextVal,
        }),
      });
      const fJson = await fRes.json().catch(() => ({}));
      if (fJson?.folderPath) {
        showLoadToast(`Switched to ${nextVal ? "Residential" : "Commercial/Industrial"} / ${fJson.folderName || ""}`);
      }
    } catch (_) {}
    await refreshDocumentTrackerSite(flatKey, { skipBackgroundSync: true });
    await renderCrmDashboard();
    return;
  }
  if (op === "add_preset" || op === "delete_preset") {
    const activeFlat = docTrackerState.flats.find((f) => f.flatKey === flatKey) || docTrackerState.flats[0] || {};
    const body = {
      action: op,
      leadId,
      flatKey,
      isSubsidy: activeFlat.isSubsidy !== false,
      docMode: activeFlat.isSubsidy === false ? "commercial" : "residential",
    };
    if (op === "add_preset") {
      body.label = data.label;
      body.category = data.category;
      body.type = data.type;
      body.description = data.description;
      body.referenceUrl = data.referenceUrl;
    } else {
      body.docCode = data.docCode;
    }
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: getVendorAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        renderDocumentTrackerIframe({ errorMessage: json.error || "Could not update preset document." });
        return;
      }
      if (Array.isArray(json.checklist)) {
        docTrackerState.checklist = json.checklist;
        docTrackerState.stats = json.stats || docTrackerState.stats;
        writeCachedDocsSnapshot(docTrackerState.lead.id, activeFlat.flatKey, {
          link: docTrackerState.link,
          checklist: docTrackerState.checklist,
          stats: docTrackerState.stats,
          templates: docTrackerState.templates,
          unmatchedDriveFiles: docTrackerState.unmatchedDriveFiles,
          driveSynced: docTrackerState.driveSynced,
        });
        renderDocumentTrackerIframe();
      } else {
        await refreshDocumentTrackerSite(flatKey, { skipBackgroundSync: true });
      }
      showLoadToast(op === "add_preset" ? `Added preset doc "${data.label}" (${data.type})` : "Removed custom preset document.");
    } catch (err) {
      renderDocumentTrackerIframe({ errorMessage: err?.message || "Preset update failed." });
    }
    return;
  }
  if (op === "finish_and_archive") {
    const res = await handleCrmStatusChange(leadId, "finished");
    if (res && res.blocked) {
      renderDocumentTrackerIframe({ errorMessage: "Cannot finish yet: " + (res.reasons || []).join(" ") });
      return;
    }
    await refreshDocumentTrackerSite(flatKey);
    return;
  }

  try {
    if (op === "download") {
      const res = await fetch(
        "/api/documents?action=download&leadId=" +
          encodeURIComponent(leadId) +
          "&flatKey=" +
          encodeURIComponent(flatKey) +
          "&docCode=" +
          encodeURIComponent(data.docCode || ""),
        { headers: getVendorAuthHeaders(), cache: "no-store" }
      );
      const json = await res.json().catch(() => ({}));
      const dlTarget = json.dataUrl || json.url;
      if (!res.ok || !json.success || !dlTarget) {
        renderDocumentTrackerIframe({ errorMessage: json.message || json.error || "Could not download file." });
        return;
      }
      await triggerSignedDownloadUrl(dlTarget, json.filename);
      return;
    }

    if (op === "download_template") {
      const res = await fetch(
        "/api/documents?action=download_template&docCode=" + encodeURIComponent(data.docCode || ""),
        { headers: getVendorAuthHeaders(), cache: "no-store" }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success || !json.url) {
        renderDocumentTrackerIframe({ errorMessage: json.error || "Could not download template." });
        return;
      }
      await triggerSignedDownloadUrl(json.url, json.filename);
      return;
    }

    if (op === "download_zip") {
      const res = await fetch(
        "/api/documents?action=download_zip&leadId=" +
          encodeURIComponent(leadId) +
          "&flatKey=" +
          encodeURIComponent(flatKey),
        { headers: getVendorAuthHeaders(), cache: "no-store" }
      );
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        renderDocumentTrackerIframe({ errorMessage: json.error || "No files available for ZIP export yet." });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      await triggerSignedDownloadUrl(url, `${flatKey}_Solar_Documents.zip`);
      if (typeof URL.revokeObjectURL === "function") setTimeout(() => URL.revokeObjectURL(url), 2000);
      return;
    }

    // Mutating POST operations
    const activeFlat = docTrackerState.flats.find((f) => f.flatKey === flatKey) || docTrackerState.flats[0] || {};
    const body = { action: op, leadId, flatKey };
    if (op === "upload" || op === "upload_template") {
      body.docCode = data.docCode;
      body.filename = data.filename;
      body.mimeType = data.mimeType;
      body.fileBase64 = data.fileBase64;
      if (op === "upload") {
        body.customerName = activeFlat.customerName || docTrackerState.lead?.customer_name || "";
        body.consumerNumber = activeFlat.consumerNumber || "";
        body.isSubsidy = activeFlat.isSubsidy;
        body.proposalSerialNo = docTrackerState.lead?.proposal_serial_no || "";
      }
    } else if (op === "review") {
      body.docCode = data.docCode;
      body.status = data.status;
      body.rejectionReason = data.rejectionReason || "";
    } else if (op === "delete" || op === "delete_template") {
      body.docCode = data.docCode;
    } else if (op === "revoke_link") {
      body.revoked = Boolean(data.revoked);
    } else if (op === "set_lock") {
      body.locked = Boolean(data.locked);
    } else if (op === "toggle_loan_docs") {
      body.includeLoanDocs = Boolean(data.includeLoanDocs);
    } else if (op === "update_access_code") {
      body.accessCode = data.accessCode;
    } else if (op === "update_phone_last4") {
      body.phoneLast4 = data.phoneLast4;
    }

    const res = await fetch("/api/documents", {
      method: "POST",
      headers: getVendorAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 401 || json.authRequired) {
      renderDocumentTrackerIframe({ authRequired: true });
      return;
    }
    if (!res.ok || !json.success) {
      renderDocumentTrackerIframe({ errorMessage: json.error || "Action failed." });
      return;
    }
    await refreshDocumentTrackerSite(flatKey);
  } catch (err) {
    renderDocumentTrackerIframe({ errorMessage: err?.message || "Document action failed." });
  }
}

async function openCrmDocumentTrackerModal(leadId) {
  // Fast lookup from already-loaded CRM state (0 ms — avoids re-fetching all leads!)
  let lead = (crmState.leads || []).find((l) => l.id === leadId) || null;
  if (!lead) {
    const leads = await fetchCrmLeads();
    lead = leads.find((l) => l.id === leadId) || null;
  }
  if (!lead) return;

  // Immediate default flat so modal + cached checklist appear instantaneously
  const initialFlats = buildLeadDocumentFlats(lead, null);
  docTrackerState.lead = lead;
  docTrackerState.flats = initialFlats;
  docTrackerState.activeFlatKey = initialFlats[0]?.flatKey || "MAIN";
  docTrackerState.link = null;
  docTrackerState.checklist = [];
  docTrackerState.stats = null;
  docTrackerState.unmatchedDriveFiles = [];
  docTrackerState.driveSynced = false;

  const titleEl = $("crmDocsDialogTitle");
  if (titleEl) {
    const serial = lead.proposal_serial_no;
    titleEl.textContent = `${lead.customer_name || "Customer"}${serial ? ` · ${serial}` : ""}`;
  }

  const d = $("crmDocumentTrackerDialog");
  if (d) {
    if (typeof d.showModal === "function") {
      if (!d.open) d.showModal();
    } else {
      d.setAttribute("open", "");
      d.style.display = "block";
    }
  }

  // Run site open_site AND proposal flat-discovery in parallel!
  const sitePromise = refreshDocumentTrackerSite(docTrackerState.activeFlatKey);
  const propPromise = resolveProposalForLead(lead).then((foundProposal) => {
    if (!foundProposal || docTrackerState.lead?.id !== lead.id) return;
    const enrichedFlats = buildLeadDocumentFlats(lead, foundProposal);
    if (enrichedFlats.length > 0) {
      docTrackerState.flats = enrichedFlats;
      if (titleEl && enrichedFlats.length > 1) {
        const serial = lead.proposal_serial_no;
        titleEl.textContent = `${lead.customer_name || "Customer"}${serial ? ` · ${serial}` : ""} · ${enrichedFlats.length} Flats`;
      }
      renderDocumentTrackerIframe();
    }
  }).catch(() => {});

  await Promise.all([sitePromise, propPromise]);
}

function renderQuickDocsPickerList(searchTerm = "") {
  const container = $("crmQuickDocsList");
  if (!container) return;
  const q = String(searchTerm || "").toLowerCase().trim();
  const all = Array.isArray(crmState.leads) && crmState.leads.length > 0 ? crmState.leads : [];
  const prioritized = [...all].sort((a, b) => {
    const rank = (s) => (s === "won" ? 0 : s === "finished" ? 1 : 2);
    return rank(a.status) - rank(b.status);
  });
  const filtered = prioritized.filter((l) => {
    if (!q) return true;
    return (
      (l.customer_name || "").toLowerCase().includes(q) ||
      (l.mobile_number || "").toLowerCase().includes(q) ||
      (l.proposal_serial_no || "").toLowerCase().includes(q)
    );
  });
  if (filtered.length === 0) {
    container.innerHTML = `<div style="padding: 18px; text-align: center; color: #64748b; font-size: 13px;">No matching customer leads found.</div>`;
    return;
  }
  container.innerHTML = filtered.slice(0, 40).map((l) => {
    const sub = getLeadSubsidyFlag(l, true);
    const meta = CRM_STATUS_MAP[l.status] || { label: l.status || "lead", color: "#64748b", bg: "#f1f5f9", icon: "⚪" };
    return `
      <button type="button" class="quick-docs-pick-btn" data-lead-id="${escapeHtml(l.id)}" style="display:flex; align-items:center; justify-content:space-between; gap:10px; width:100%; text-align:left; padding:9px 12px; border:1px solid #e2e8f0; border-radius:8px; background:#f8fafc; cursor:pointer;">
        <div>
          <div style="font-size:13px; font-weight:700; color:#0f172a;">${escapeHtml(l.customer_name || "Customer")}</div>
          <div style="font-size:11px; color:#64748b;">${escapeHtml(l.proposal_serial_no || l.mobile_number || "—")} · ${sub ? "🏠 Residential" : "🏭 Commercial/Industrial"}</div>
        </div>
        <span style="padding:2px 8px; border-radius:999px; font-size:10.5px; font-weight:700; background:${meta.bg}; color:${meta.color};">${meta.icon} ${escapeHtml(meta.label)}</span>
      </button>
    `;
  }).join("");
  container.querySelectorAll(".quick-docs-pick-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeQuickDocsPickerModal();
      openCrmDocumentTrackerModal(btn.dataset.leadId);
    });
  });
}

async function openQuickDocsPickerModal() {
  const d = $("crmQuickDocsPickerDialog");
  if (!d) return;
  if ($("crmQuickDocsSearchInput")) $("crmQuickDocsSearchInput").value = "";
  renderQuickDocsPickerList("");
  if (typeof d.showModal === "function") {
    if (!d.open) d.showModal();
  } else {
    d.setAttribute("open", "");
    d.style.display = "block";
  }
  if (!crmState.leads || crmState.leads.length === 0) {
    crmState.leads = await fetchCrmLeads();
    renderQuickDocsPickerList($("crmQuickDocsSearchInput")?.value || "");
  }
}

function closeQuickDocsPickerModal() {
  const d = $("crmQuickDocsPickerDialog");
  if (!d) return;
  if (typeof d.close === "function" && d.open) d.close();
  else {
    d.removeAttribute("open");
    d.style.display = "none";
  }
}

function closeCrmDocumentTrackerModal() {
  const d = $("crmDocumentTrackerDialog");
  if (!d) return;
  if (typeof d.close === "function" && d.open) d.close();
  else {
    d.removeAttribute("open");
    d.style.display = "none";
  }
}

function initCrmDocumentTrackerUI() {
  $("crmDocsDialogCloseBtn")?.addEventListener("click", closeCrmDocumentTrackerModal);
  if (typeof window !== "undefined") {
    window.addEventListener("message", (event) => {
      const data = event?.data;
      if (data && data.type === "crm-docs-action") {
        handleCrmDocsIframeAction(data);
      }
    });
  }
}

initCrmDocumentTrackerUI();

window.openCrmDocumentTrackerModal = openCrmDocumentTrackerModal;
window.closeCrmDocumentTrackerModal = closeCrmDocumentTrackerModal;
window.buildLeadDocumentFlats = buildLeadDocumentFlats;
window.verifyLeadReadyToFinish = verifyLeadReadyToFinish;

// ==============================================================================
// DCR Declaration (Annexure-I) Generator Modal Controller
// ==============================================================================
const dcrGenState = {
  lead: null,
  flatKey: "MAIN",
  modules: [],
  inverters: [],
};

function readDcrFormData() {
  return {
    dated: $("dcrDatedInput")?.value?.trim() || formatDottedDate(),
    applicationNo: $("dcrAppNoInput")?.value?.trim() || "",
    applicationDate: $("dcrAppDateInput")?.value?.trim() || "",
    consumerName: $("dcrConsumerNameInput")?.value?.trim() || "",
    consumerNumber: $("dcrConsumerNoInput")?.value?.trim() || "",
    vendorName: $("dcrVendorNameInput")?.value?.trim() || DCR_DEFAULTS.vendorName,
    vendorAddress: $("dcrVendorAddrInput")?.value?.trim() || DCR_DEFAULTS.vendorAddress,
    signatoryName: $("dcrSignNameInput")?.value?.trim() || DCR_DEFAULTS.signatoryName,
    signatoryDesignation: $("dcrSignDesigInput")?.value?.trim() || DCR_DEFAULTS.signatoryDesignation,
    includeStamp: Boolean($("dcrIncludeStampInput")?.checked),
    modules: dcrGenState.modules,
    inverters: dcrGenState.inverters,
  };
}

function renderDcrPreview() {
  const data = readDcrFormData();
  const host = $("dcrPreviewHost");
  if (host) host.innerHTML = buildDcrDeclarationHtml(data);
  const badge = $("dcrTotalKwBadge");
  if (badge) badge.textContent = formatPlantKw(computeTotalModuleKw(data.modules));
}

function renderDcrModulesEditor() {
  const container = $("dcrModulesContainer");
  if (!container) return;
  container.innerHTML = dcrGenState.modules.map((m, idx) => `
    <div style="display:grid; grid-template-columns:22px 58px 98px 1fr 22px; gap:4px; align-items:center;">
      <span style="font-size:11px; color:#64748b; text-align:center;">${idx + 1}</span>
      <input type="number" data-mod-wp="${idx}" value="${escapeHtml(m.capacityWp || "")}" placeholder="Wp" style="padding:4px 5px; border:1px solid #cbd5e1; border-radius:4px; font-size:11px;" />
      <input type="text" data-mod-make="${idx}" value="${escapeHtml(m.make || "")}" placeholder="Make" style="padding:4px 5px; border:1px solid #cbd5e1; border-radius:4px; font-size:11px;" />
      <input type="text" data-mod-sn="${idx}" value="${escapeHtml(m.serial || "")}" placeholder="Serial number" style="padding:4px 5px; border:1px solid #cbd5e1; border-radius:4px; font-size:11px; font-family:monospace;" />
      <button type="button" data-mod-rm="${idx}" title="Remove row" style="padding:2px 4px; border:1px solid #fecaca; background:#fef2f2; color:#b91c1c; border-radius:4px; cursor:pointer; font-size:10px;">✕</button>
    </div>
  `).join("");
  container.querySelectorAll("[data-mod-wp]").forEach((inp) => inp.addEventListener("input", () => {
    dcrGenState.modules[Number(inp.dataset.modWp)].capacityWp = Number(inp.value) || 0;
    renderDcrPreview();
  }));
  container.querySelectorAll("[data-mod-make]").forEach((inp) => inp.addEventListener("input", () => {
    dcrGenState.modules[Number(inp.dataset.modMake)].make = inp.value;
    renderDcrPreview();
  }));
  container.querySelectorAll("[data-mod-sn]").forEach((inp) => inp.addEventListener("input", () => {
    dcrGenState.modules[Number(inp.dataset.modSn)].serial = inp.value;
    renderDcrPreview();
  }));
  container.querySelectorAll("[data-mod-rm]").forEach((btn) => btn.addEventListener("click", () => {
    if (dcrGenState.modules.length <= 1) return;
    dcrGenState.modules.splice(Number(btn.dataset.modRm), 1);
    renderDcrModulesEditor();
    renderDcrPreview();
  }));
}

function renderDcrInvertersEditor() {
  const container = $("dcrInvertersContainer");
  if (!container) return;
  container.innerHTML = dcrGenState.inverters.map((inv, idx) => `
    <div style="display:grid; grid-template-columns:22px 58px 98px 1fr 22px; gap:4px; align-items:center;">
      <span style="font-size:11px; color:#64748b; text-align:center;">${idx + 1}</span>
      <input type="number" step="0.1" data-inv-kw="${idx}" value="${escapeHtml(inv.capacityKw || "")}" placeholder="kW" style="padding:4px 5px; border:1px solid #cbd5e1; border-radius:4px; font-size:11px;" />
      <input type="text" data-inv-make="${idx}" value="${escapeHtml(inv.make || "")}" placeholder="Make" style="padding:4px 5px; border:1px solid #cbd5e1; border-radius:4px; font-size:11px;" />
      <input type="text" data-inv-sn="${idx}" value="${escapeHtml(inv.serial || "")}" placeholder="Inverter serial" style="padding:4px 5px; border:1px solid #cbd5e1; border-radius:4px; font-size:11px; font-family:monospace;" />
      <button type="button" data-inv-rm="${idx}" title="Remove row" style="padding:2px 4px; border:1px solid #fecaca; background:#fef2f2; color:#b91c1c; border-radius:4px; cursor:pointer; font-size:10px;">✕</button>
    </div>
  `).join("");
  container.querySelectorAll("[data-inv-kw]").forEach((inp) => inp.addEventListener("input", () => {
    dcrGenState.inverters[Number(inp.dataset.invKw)].capacityKw = Number(inp.value) || 0;
    renderDcrPreview();
  }));
  container.querySelectorAll("[data-inv-make]").forEach((inp) => inp.addEventListener("input", () => {
    dcrGenState.inverters[Number(inp.dataset.invMake)].make = inp.value;
    renderDcrPreview();
  }));
  container.querySelectorAll("[data-inv-sn]").forEach((inp) => inp.addEventListener("input", () => {
    dcrGenState.inverters[Number(inp.dataset.invSn)].serial = inp.value;
    renderDcrPreview();
  }));
  container.querySelectorAll("[data-inv-rm]").forEach((btn) => btn.addEventListener("click", () => {
    if (dcrGenState.inverters.length <= 1) return;
    dcrGenState.inverters.splice(Number(btn.dataset.invRm), 1);
    renderDcrInvertersEditor();
    renderDcrPreview();
  }));
}

function setDocSourceBadge(elId, specs) {
  const el = $(elId);
  if (!el) return;
  if (!specs || !specs.sourceSummary) {
    el.style.display = "none";
    el.textContent = "";
    return;
  }
  const isFallback = specs.source === "fallback";
  el.style.display = "block";
  el.style.background = isFallback ? "#fffbeb" : "#ecfdf5";
  el.style.borderColor = isFallback ? "#fcd34d" : "#a7f3d0";
  el.style.color = isFallback ? "#92400e" : "#065f46";
  el.textContent = (isFallback ? "⚠ " : "✓ From saved proposal: ") + specs.sourceSummary;
}

async function openDcrGeneratorModal(lead = null, flatKey = "MAIN") {
  dcrGenState.lead = lead || docTrackerState.lead || null;
  dcrGenState.flatKey = flatKey || docTrackerState.activeFlatKey || "MAIN";
  const activeFlat = docTrackerState.flats.find((f) => f.flatKey === dcrGenState.flatKey) || docTrackerState.flats[0] || {};
  const prop = dcrGenState.lead ? await resolveProposalForLead(dcrGenState.lead) : null;
  const specs = extractProposalSpecsForDocument({
    lead: dcrGenState.lead || {},
    proposalObj: prop,
    flatKey: dcrGenState.flatKey,
    activeFlat,
  });
  const panelCount = Math.max(1, Math.min(200, Math.round(Number(specs.panelCount) || 6)));
  const panelWp = Math.max(1, Math.round(Number(specs.panelWp) || 590));
  const panelMake = specs.panelMake || "Sova Solar Ltd.";
  const invKw = Number(specs.inverterKw) || 4;
  const invMake = specs.inverterMake || "ENERTECH";

  dcrGenState.modules = Array.from({ length: panelCount }, () => ({ capacityWp: panelWp, make: panelMake, serial: "" }));
  dcrGenState.inverters = [{ capacityKw: invKw, make: invMake, serial: "" }];
  setDocSourceBadge("dcrSourceBadge", specs);

  if ($("dcrDatedInput")) $("dcrDatedInput").value = formatDottedDate();
  if ($("dcrAppDateInput")) $("dcrAppDateInput").value = formatDashedDate();
  if ($("dcrAppNoInput")) $("dcrAppNoInput").value = "";
  if ($("dcrConsumerNameInput")) $("dcrConsumerNameInput").value = (specs.customerName || activeFlat.customerName || dcrGenState.lead?.customer_name || "").toUpperCase();
  if ($("dcrConsumerNoInput")) $("dcrConsumerNoInput").value = specs.consumerNumber || activeFlat.consumerNumber || "";
  if ($("dcrBulkSerialsInput")) $("dcrBulkSerialsInput").value = "";

  renderDcrModulesEditor();
  renderDcrInvertersEditor();
  renderDcrPreview();

  const d = $("dcrGeneratorDialog");
  if (d) {
    if (typeof d.showModal === "function") {
      if (!d.open) d.showModal();
    } else {
      d.setAttribute("open", "");
      d.style.display = "block";
    }
  }
}

function closeDcrGeneratorModal() {
  const d = $("dcrGeneratorDialog");
  if (!d) return;
  if (typeof d.close === "function" && d.open) d.close();
  else {
    d.removeAttribute("open");
    d.style.display = "none";
  }
}

function initDcrGeneratorUI() {
  $("dcrCloseBtn")?.addEventListener("click", closeDcrGeneratorModal);
  [
    "dcrDatedInput", "dcrAppDateInput", "dcrAppNoInput",
    "dcrConsumerNameInput", "dcrConsumerNoInput",
    "dcrSignNameInput", "dcrSignDesigInput", "dcrVendorNameInput",
    "dcrVendorAddrInput", "dcrIncludeStampInput",
  ].forEach((id) => {
    $(id)?.addEventListener("input", renderDcrPreview);
    $(id)?.addEventListener("change", renderDcrPreview);
  });

  $("dcrAddModuleRowBtn")?.addEventListener("click", () => {
    const last = dcrGenState.modules[dcrGenState.modules.length - 1] || { capacityWp: 590, make: "Sova Solar Ltd.", serial: "" };
    dcrGenState.modules.push({ capacityWp: last.capacityWp, make: last.make, serial: "" });
    renderDcrModulesEditor();
    renderDcrPreview();
  });

  $("dcrAddInverterRowBtn")?.addEventListener("click", () => {
    const last = dcrGenState.inverters[dcrGenState.inverters.length - 1] || { capacityKw: 4, make: "ENERTECH", serial: "" };
    dcrGenState.inverters.push({ capacityKw: last.capacityKw, make: last.make, serial: "" });
    renderDcrInvertersEditor();
    renderDcrPreview();
  });

  $("dcrApplyBulkSerialsBtn")?.addEventListener("click", () => {
    const serials = parseBulkSerials($("dcrBulkSerialsInput")?.value || "");
    if (serials.length === 0) return;
    const base = dcrGenState.modules[0] || { capacityWp: 590, make: "Sova Solar Ltd.", serial: "" };
    dcrGenState.modules = serials.map((sn, i) => ({
      capacityWp: dcrGenState.modules[i]?.capacityWp || base.capacityWp,
      make: dcrGenState.modules[i]?.make || base.make,
      serial: sn,
    }));
    renderDcrModulesEditor();
    renderDcrPreview();
    showLoadToast(`Applied ${serials.length} module serial number(s)!`);
  });

  $("dcrPrintBtn")?.addEventListener("click", () => {
    const html = buildDcrDeclarationHtml(readDcrFormData());
    const win = window.open("", "_blank", "width=860,height=1000");
    if (!win) return;
    win.document.write(`<!doctype html><html><head><title>DCR Declaration - Annexure-I</title><style>@page{size:A4;margin:12mm;}body{margin:0;}</style></head><body>${html}<script>window.onload=()=>window.print();</script></body></html>`);
    win.document.close();
  });

  $("dcrDownloadPdfBtn")?.addEventListener("click", async () => {
    try {
      const data = readDcrFormData();
      const [logoImg, stampImg] = await Promise.all([
        loadCompactImageDataUrl([DCR_DEFAULTS.logoUrl, DCR_DEFAULTS.logoFallbackUrl], 240, 0.8),
        data.includeStamp ? loadCompactImageDataUrl([DCR_DEFAULTS.dcStampUrl, DCR_DEFAULTS.dcStampFallbackUrl], 220, 0.78) : Promise.resolve(null),
      ]);
      const doc = buildDcrDeclarationPdf(data, null, { logoImg, stampImg });
      const safeName = (data.consumerName || "Customer").replace(/[^a-zA-Z0-9]+/g, "_");
      doc.save(`DCR_Declaration_${safeName}.pdf`);
      showLoadToast("Downloaded DCR Declaration PDF on letterhead!");
    } catch (err) {
      safeAlert("Could not generate PDF: " + (err?.message || err));
    }
  });

  $("dcrSaveToDriveBtn")?.addEventListener("click", async () => {
    const lead = dcrGenState.lead || docTrackerState.lead;
    if (!lead) {
      safeAlert("Open this generator from a customer's Docs Tracker to save directly to Google Drive.");
      return;
    }
    const btn = $("dcrSaveToDriveBtn");
    if (btn) btn.disabled = true;
    try {
      const data = readDcrFormData();
      const [logoImg, stampImg] = await Promise.all([
        loadCompactImageDataUrl([DCR_DEFAULTS.logoUrl, DCR_DEFAULTS.logoFallbackUrl], 240, 0.8),
        data.includeStamp ? loadCompactImageDataUrl([DCR_DEFAULTS.dcStampUrl, DCR_DEFAULTS.dcStampFallbackUrl], 220, 0.78) : Promise.resolve(null),
      ]);
      const doc = buildDcrDeclarationPdf(data, null, { logoImg, stampImg });
      const dataUri = doc.output("datauristring");
      const activeFlat = docTrackerState.flats.find((f) => f.flatKey === dcrGenState.flatKey) || docTrackerState.flats[0] || {};
      const safeName = (data.consumerName || "Customer").replace(/[^a-zA-Z0-9]+/g, "_");
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: getVendorAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          action: "upload",
          leadId: lead.id,
          flatKey: dcrGenState.flatKey,
          docCode: "dcr_declaration",
          filename: `DCR_Declaration_${safeName}.pdf`,
          mimeType: "application/pdf",
          fileBase64: dataUri,
          customerName: activeFlat.customerName || lead.customer_name || "",
          consumerNumber: data.consumerNumber || activeFlat.consumerNumber || "",
          isSubsidy: activeFlat.isSubsidy,
        docMode: activeFlat.isSubsidy === false ? "commercial" : "residential",
          proposalSerialNo: lead.proposal_serial_no || "",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        safeAlert("Could not save DCR Declaration: " + (json.error || `HTTP ${res.status}`));
        return;
      }
      closeDcrGeneratorModal();
      await refreshDocumentTrackerSite(dcrGenState.flatKey, { skipBackgroundSync: true });
      showLoadToast("✓ DCR Declaration PDF generated & saved to Google Drive (Slot #7)!");
    } catch (err) {
      safeAlert("Error saving DCR Declaration: " + (err?.message || err));
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

initDcrGeneratorUI();
window.openDcrGeneratorModal = openDcrGeneratorModal;

// ==============================================================================
// Commercial Quotation Document Generator Modal Controller (Slot #13)
// ==============================================================================
const quoGenState = {
  lead: null,
  flatKey: "MAIN",
  basePanelCount: null,
  basePanelWp: null,
  capacityKw: null,
  inverterQty: "1 Unit",
};

function readQuoFormData() {
  const gross = Number($("quoGrossInput")?.value) || 0;
  const subsidy = Number($("quoSubsidyInput")?.value) || 0;
  const panelCount = Number($("quoPanelCountInput")?.value) || 6;
  const panelWp = Number($("quoPanelWpInput")?.value) || 590;
  const matchesBase =
    quoGenState.capacityKw > 0 &&
    panelCount === quoGenState.basePanelCount &&
    panelWp === quoGenState.basePanelWp;
  return {
    date: $("quoDateInput")?.value?.trim() || formatDashedDate(),
    signDate: $("quoSignDateInput")?.value?.trim() || formatDottedDate(),
    customerName: $("quoCustomerNameInput")?.value?.trim() || "",
    customerAddress: $("quoCustomerAddrInput")?.value?.trim() || "",
    consumerNo: $("quoConsumerNoInput")?.value?.trim() || "",
    grossCost: gross,
    subsidyAmount: subsidy,
    isSubsidy: subsidy > 0,
    capacityKw: matchesBase ? quoGenState.capacityKw : undefined,
    panelCount,
    panelWp,
    panelMake: $("quoPanelMakeInput")?.value?.trim() || "Sova Solar",
    inverterPhaseLabel: $("quoInvPhaseInput")?.value || "Single-Phase",
    inverterQty: quoGenState.inverterQty || "1 Unit",
    includeStamp: Boolean($("quoIncludeStampInput")?.checked),
  };
}

function renderQuoPreview() {
  const data = readQuoFormData();
  const net = Math.max(0, Math.round(data.grossCost) - Math.round(data.subsidyAmount));
  if ($("quoNetDisplay")) $("quoNetDisplay").value = `₹ ${formatIndianRupeesPlain(net)}`;
  const p = calculateQuotation306010(data.grossCost);
  if ($("quoPaySplitHint")) {
    $("quoPaySplitHint").innerHTML =
      `<strong>30/60/10 Split:</strong> P1 (30%) <strong>Rs. ${formatIndianRupeesPlain(p.phase1)}</strong> · ` +
      `P2 (60%) <strong>Rs. ${formatIndianRupeesPlain(p.phase2)}</strong> · ` +
      `P3 (10%) <strong>Rs. ${formatIndianRupeesPlain(p.phase3)}</strong>`;
  }
  const host = $("quoPreviewHost");
  if (host) host.innerHTML = buildQuotationDocHtml(data);
}

async function openQuotationDocModal(lead = null, flatKey = "MAIN") {
  quoGenState.lead = lead || docTrackerState.lead || null;
  quoGenState.flatKey = flatKey || docTrackerState.activeFlatKey || "MAIN";
  const activeFlat = docTrackerState.flats.find((f) => f.flatKey === quoGenState.flatKey) || docTrackerState.flats[0] || {};
  const prop = quoGenState.lead ? await resolveProposalForLead(quoGenState.lead) : null;
  const specs = extractProposalSpecsForDocument({
    lead: quoGenState.lead || {},
    proposalObj: prop,
    flatKey: quoGenState.flatKey,
    activeFlat,
  });
  quoGenState.basePanelCount = specs.panelCount;
  quoGenState.basePanelWp = specs.panelWp;
  quoGenState.capacityKw = specs.capacityKw;
  quoGenState.inverterQty = specs.inverterQty || "1 Unit";
  setDocSourceBadge("quoSourceBadge", specs);

  if ($("quoDateInput")) $("quoDateInput").value = formatDashedDate();
  if ($("quoSignDateInput")) $("quoSignDateInput").value = formatDottedDate();
  if ($("quoCustomerNameInput")) $("quoCustomerNameInput").value = specs.customerName || activeFlat.customerName || quoGenState.lead?.customer_name || "";
  if ($("quoCustomerAddrInput")) $("quoCustomerAddrInput").value = specs.customerAddress || quoGenState.lead?.customer_address || "Pune, Maharashtra";
  if ($("quoConsumerNoInput")) $("quoConsumerNoInput").value = specs.consumerNumber || activeFlat.consumerNumber || "";
  if ($("quoGrossInput")) $("quoGrossInput").value = String(specs.grossCost);
  if ($("quoSubsidyInput")) $("quoSubsidyInput").value = String(specs.subsidyAmount);
  if ($("quoPanelCountInput")) $("quoPanelCountInput").value = String(specs.panelCount);
  if ($("quoPanelWpInput")) $("quoPanelWpInput").value = String(specs.panelWp);
  if ($("quoPanelMakeInput")) $("quoPanelMakeInput").value = specs.panelMake || "Sova Solar";
  if ($("quoInvPhaseInput")) $("quoInvPhaseInput").value = specs.inverterPhaseLabel || "Single-Phase";

  renderQuoPreview();

  const d = $("quotationDocDialog");
  if (d) {
    if (typeof d.showModal === "function") {
      if (!d.open) d.showModal();
    } else {
      d.setAttribute("open", "");
      d.style.display = "block";
    }
  }
}

function closeQuotationDocModal() {
  const d = $("quotationDocDialog");
  if (!d) return;
  if (typeof d.close === "function" && d.open) d.close();
  else {
    d.removeAttribute("open");
    d.style.display = "none";
  }
}

function initQuotationDocUI() {
  $("quoCloseBtn")?.addEventListener("click", closeQuotationDocModal);
  [
    "quoDateInput", "quoSignDateInput", "quoCustomerNameInput", "quoCustomerAddrInput",
    "quoConsumerNoInput", "quoGrossInput", "quoSubsidyInput",
    "quoPanelCountInput", "quoPanelWpInput", "quoPanelMakeInput",
    "quoInvPhaseInput", "quoIncludeStampInput",
  ].forEach((id) => {
    $(id)?.addEventListener("input", renderQuoPreview);
    $(id)?.addEventListener("change", renderQuoPreview);
  });

  $("quoPrintBtn")?.addEventListener("click", () => {
    const html = buildQuotationDocHtml(readQuoFormData());
    const win = window.open("", "_blank", "width=860,height=1000");
    if (!win) return;
    win.document.write(`<!doctype html><html><head><title>Commercial Quotation</title><style>@page{size:A4;margin:10mm;}body{margin:0;}</style></head><body>${html}<script>window.onload=()=>window.print();</script></body></html>`);
    win.document.close();
  });

  $("quoDownloadPdfBtn")?.addEventListener("click", async () => {
    try {
      const data = readQuoFormData();
      const [logoImg, stampImg] = await Promise.all([
        loadCompactImageDataUrl([DCR_DEFAULTS.logoUrl, DCR_DEFAULTS.logoFallbackUrl], 240, 0.8),
        data.includeStamp ? loadCompactImageDataUrl([DCR_DEFAULTS.dcStampUrl, DCR_DEFAULTS.dcStampFallbackUrl], 220, 0.78) : Promise.resolve(null),
      ]);
      const doc = buildQuotationDocPdf(data, null, { logoImg, stampImg });
      const safeName = (data.customerName || "Customer").replace(/[^a-zA-Z0-9]+/g, "_");
      doc.save(`Quotation_${safeName}.pdf`);
      showLoadToast("Downloaded Commercial Quotation PDF!");
    } catch (err) {
      safeAlert("Could not generate Quotation PDF: " + (err?.message || err));
    }
  });

  $("quoSaveToDriveBtn")?.addEventListener("click", async () => {
    const lead = quoGenState.lead || docTrackerState.lead;
    if (!lead) {
      safeAlert("Open this generator from a customer's Docs Tracker to save directly to Google Drive.");
      return;
    }
    const btn = $("quoSaveToDriveBtn");
    if (btn) btn.disabled = true;
    try {
      const data = readQuoFormData();
      const [logoImg, stampImg] = await Promise.all([
        loadCompactImageDataUrl([DCR_DEFAULTS.logoUrl, DCR_DEFAULTS.logoFallbackUrl], 240, 0.8),
        data.includeStamp ? loadCompactImageDataUrl([DCR_DEFAULTS.dcStampUrl, DCR_DEFAULTS.dcStampFallbackUrl], 220, 0.78) : Promise.resolve(null),
      ]);
      const doc = buildQuotationDocPdf(data, null, { logoImg, stampImg });
      const dataUri = doc.output("datauristring");
      const activeFlat = docTrackerState.flats.find((f) => f.flatKey === quoGenState.flatKey) || docTrackerState.flats[0] || {};
      const safeName = (data.customerName || "Customer").replace(/[^a-zA-Z0-9]+/g, "_");
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: getVendorAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          action: "upload",
          leadId: lead.id,
          flatKey: quoGenState.flatKey,
          docCode: "quotation_document",
          filename: `Quotation_${safeName}.pdf`,
          mimeType: "application/pdf",
          fileBase64: dataUri,
          customerName: activeFlat.customerName || lead.customer_name || "",
          consumerNumber: data.consumerNo || activeFlat.consumerNumber || "",
          isSubsidy: activeFlat.isSubsidy,
        docMode: activeFlat.isSubsidy === false ? "commercial" : "residential",
          proposalSerialNo: lead.proposal_serial_no || "",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        safeAlert("Could not save Quotation: " + (json.error || `HTTP ${res.status}`));
        return;
      }
      closeQuotationDocModal();
      await refreshDocumentTrackerSite(quoGenState.flatKey, { skipBackgroundSync: true });
      showLoadToast("✓ Commercial Quotation PDF saved to Google Drive (Slot #13)!");
    } catch (err) {
      safeAlert("Error saving Quotation: " + (err?.message || err));
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

initQuotationDocUI();
window.openQuotationDocModal = openQuotationDocModal;

// ==============================================================================
// Vendor And Customer Agreement Generator Modal Controller (Annexure 2, Slot #10)
// ==============================================================================
const agrGenState = {
  lead: null,
  flatKey: "MAIN",
};

function readAgrFormData() {
  return {
    execDay: $("agrDayInput")?.value?.trim() || getTodayAgreementDateParts().day,
    execMonth: $("agrMonthInput")?.value?.trim() || getTodayAgreementDateParts().month,
    execYear: $("agrYearInput")?.value?.trim() || getTodayAgreementDateParts().year,
    signDate: $("agrSignDateInput")?.value?.trim() || formatDottedDate(),
    consumerName: $("agrConsumerNameInput")?.value?.trim() || "",
    consumerAddress: $("agrConsumerAddrInput")?.value?.trim() || "",
    vendorName: $("agrVendorNameInput")?.value?.trim() || AGREEMENT_DEFAULTS.vendorName,
    vendorAddress: $("agrVendorAddrInput")?.value?.trim() || AGREEMENT_DEFAULTS.vendorAddress,
    grossCost: Number($("agrGrossInput")?.value) || 0,
    includeVendorSignSeal: Boolean($("agrIncludeSignSealInput")?.checked),
  };
}

function renderAgrPreview() {
  const data = readAgrFormData();
  const p = calculateQuotation306010(data.grossCost);
  if ($("agrPaySplitHint")) {
    $("agrPaySplitHint").innerHTML =
      `<strong>30/60/10 Split:</strong> P1 (30%) <strong>Rs. ${formatIndianRupeesPlain(p.phase1)}</strong> · ` +
      `P2 (60%) <strong>Rs. ${formatIndianRupeesPlain(p.phase2)}</strong> · ` +
      `P3 (10%) <strong>Rs. ${formatIndianRupeesPlain(p.phase3)}</strong>`;
  }
  const host = $("agrPreviewHost");
  if (host) host.innerHTML = buildVendorAgreementHtml(data);
}

async function openVendorAgreementModal(lead = null, flatKey = "MAIN") {
  agrGenState.lead = lead || docTrackerState.lead || null;
  agrGenState.flatKey = flatKey || docTrackerState.activeFlatKey || "MAIN";
  const activeFlat = docTrackerState.flats.find((f) => f.flatKey === agrGenState.flatKey) || docTrackerState.flats[0] || {};
  const prop = agrGenState.lead ? await resolveProposalForLead(agrGenState.lead) : null;
  const specs = extractProposalSpecsForDocument({
    lead: agrGenState.lead || {},
    proposalObj: prop,
    flatKey: agrGenState.flatKey,
    activeFlat,
  });
  const today = getTodayAgreementDateParts();
  setDocSourceBadge("agrSourceBadge", specs);

  if ($("agrDayInput")) $("agrDayInput").value = today.day;
  if ($("agrMonthInput")) $("agrMonthInput").value = today.month;
  if ($("agrYearInput")) $("agrYearInput").value = today.year;
  if ($("agrSignDateInput")) $("agrSignDateInput").value = today.signDate;
  if ($("agrConsumerNameInput")) $("agrConsumerNameInput").value = (specs.customerName || activeFlat.customerName || agrGenState.lead?.customer_name || "").toUpperCase();
  if ($("agrConsumerAddrInput")) $("agrConsumerAddrInput").value = specs.customerAddress || agrGenState.lead?.customer_address || "Pune, Maharashtra";
  if ($("agrGrossInput")) $("agrGrossInput").value = String(specs.grossCost);

  renderAgrPreview();

  const d = $("vendorAgreementDialog");
  if (d) {
    if (typeof d.showModal === "function") {
      if (!d.open) d.showModal();
    } else {
      d.setAttribute("open", "");
      d.style.display = "block";
    }
  }
}

function closeVendorAgreementModal() {
  const d = $("vendorAgreementDialog");
  if (!d) return;
  if (typeof d.close === "function" && d.open) d.close();
  else {
    d.removeAttribute("open");
    d.style.display = "none";
  }
}

function initVendorAgreementUI() {
  $("agrCloseBtn")?.addEventListener("click", closeVendorAgreementModal);
  [
    "agrDayInput", "agrMonthInput", "agrYearInput", "agrSignDateInput",
    "agrConsumerNameInput", "agrConsumerAddrInput", "agrGrossInput",
    "agrVendorNameInput", "agrVendorAddrInput", "agrIncludeSignSealInput",
  ].forEach((id) => {
    $(id)?.addEventListener("input", renderAgrPreview);
    $(id)?.addEventListener("change", renderAgrPreview);
  });

  $("agrPrintBtn")?.addEventListener("click", () => {
    const html = buildVendorAgreementHtml(readAgrFormData());
    const win = window.open("", "_blank", "width=860,height=1000");
    if (!win) return;
    win.document.write(`<!doctype html><html><head><title>Vendor & Customer Agreement - Annexure 2</title><style>@page{size:A4;margin:10mm;}body{margin:0;}</style></head><body>${html}<script>window.onload=()=>window.print();</script></body></html>`);
    win.document.close();
  });

  $("agrDownloadPdfBtn")?.addEventListener("click", async () => {
    try {
      const data = readAgrFormData();
      const [logoImg, stampImg] = await Promise.all([
        loadCompactImageDataUrl([DCR_DEFAULTS.logoUrl, DCR_DEFAULTS.logoFallbackUrl], 240, 0.8),
        data.includeVendorSignSeal ? loadCompactImageDataUrl([DCR_DEFAULTS.dcStampUrl, DCR_DEFAULTS.dcStampFallbackUrl], 220, 0.78) : Promise.resolve(null),
      ]);
      const doc = buildVendorAgreementPdf(data, null, { logoImg, stampImg });
      const safeName = (data.consumerName || "Customer").replace(/[^a-zA-Z0-9]+/g, "_");
      doc.save(`Vendor_Customer_Agreement_${safeName}.pdf`);
      showLoadToast("Downloaded Vendor & Customer Agreement PDF!");
    } catch (err) {
      safeAlert("Could not generate Agreement PDF: " + (err?.message || err));
    }
  });

  $("agrSaveToDriveBtn")?.addEventListener("click", async () => {
    const lead = agrGenState.lead || docTrackerState.lead;
    if (!lead) {
      safeAlert("Open this generator from a customer's Docs Tracker to save directly to Google Drive.");
      return;
    }
    const btn = $("agrSaveToDriveBtn");
    if (btn) btn.disabled = true;
    try {
      const data = readAgrFormData();
      const [logoImg, stampImg] = await Promise.all([
        loadCompactImageDataUrl([DCR_DEFAULTS.logoUrl, DCR_DEFAULTS.logoFallbackUrl], 240, 0.8),
        data.includeVendorSignSeal ? loadCompactImageDataUrl([DCR_DEFAULTS.dcStampUrl, DCR_DEFAULTS.dcStampFallbackUrl], 220, 0.78) : Promise.resolve(null),
      ]);
      const doc = buildVendorAgreementPdf(data, null, { logoImg, stampImg });
      const dataUri = doc.output("datauristring");
      const activeFlat = docTrackerState.flats.find((f) => f.flatKey === agrGenState.flatKey) || docTrackerState.flats[0] || {};
      const safeName = (data.consumerName || "Customer").replace(/[^a-zA-Z0-9]+/g, "_");
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: getVendorAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          action: "upload",
          leadId: lead.id,
          flatKey: agrGenState.flatKey,
          docCode: "vendor_customer_agreement",
          filename: `Vendor_Customer_Agreement_${safeName}.pdf`,
          mimeType: "application/pdf",
          fileBase64: dataUri,
          customerName: activeFlat.customerName || lead.customer_name || "",
          consumerNumber: activeFlat.consumerNumber || "",
          isSubsidy: activeFlat.isSubsidy,
        docMode: activeFlat.isSubsidy === false ? "commercial" : "residential",
          proposalSerialNo: lead.proposal_serial_no || "",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        safeAlert("Could not save Agreement: " + (json.error || `HTTP ${res.status}`));
        return;
      }
      closeVendorAgreementModal();
      await refreshDocumentTrackerSite(agrGenState.flatKey, { skipBackgroundSync: true });
      showLoadToast("✓ Vendor & Customer Agreement PDF saved to Google Drive (Slot #10)!");
    } catch (err) {
      safeAlert("Error saving Agreement: " + (err?.message || err));
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

initVendorAgreementUI();
window.openVendorAgreementModal = openVendorAgreementModal;

// ==============================================================================
// Work Completion Report Generator Modal Controller (Residential Slot #15)
// Plain official format — NO letterhead
// ==============================================================================
const wcrGenState = { lead: null, flatKey: "MAIN", aadhaarImg: null };

function updateWcrAadhaarStatus(text = "", showClear = false) {
  const badge = $("wcrAadhaarStatusBadge");
  if (badge) badge.textContent = text;
  const clr = $("wcrAadhaarClearBtn");
  if (clr) clr.style.display = showClear ? "inline-flex" : "none";
}

function readWcrFormData() {
  return {
    vendorName: $("wcrVendorNameInput")?.value?.trim() || WCR_DEFAULTS.vendorName,
    consumerName: $("wcrConsumerNameInput")?.value?.trim() || "",
    consumerNumber: $("wcrConsumerNoInput")?.value?.trim() || "",
    siteAddress: $("wcrAddressInput")?.value?.trim() || "",
    sectorCategory: $("wcrSectorInput")?.value?.trim() || WCR_DEFAULTS.sectorCategory,
    sanctionNumber: $("wcrSanctionNoInput")?.value?.trim() || "",
    sanctionedCapacityKw: $("wcrSanctionedKwInput")?.value || "",
    systemCapacityKw: $("wcrSystemKwInput")?.value || "",
    panelMake: $("wcrPanelMakeInput")?.value?.trim() || "",
    almmModelNumber: $("wcrAlmmInput")?.value?.trim() || "",
    panelWp: Number($("wcrPanelWpInput")?.value) || 590,
    panelCount: Number($("wcrPanelCountInput")?.value) || 6,
    warrantyDetails: $("wcrWarrantyInput")?.value?.trim() || WCR_DEFAULTS.warrantyDetails,
    inverterMakeModel: $("wcrInvMakeInput")?.value?.trim() || "",
    inverterRatingKw: Number($("wcrInvKwInput")?.value) || 4,
    inverterCapacityKw: Number($("wcrInvKwInput")?.value) || 4,
    mpptType: $("wcrMpptInput")?.value?.trim() || WCR_DEFAULTS.mpptType,
    hpd: $("wcrHpdInput")?.value?.trim() || "",
    mfgYear: $("wcrMfgYearInput")?.value?.trim() || String(new Date().getFullYear()),
    earthingCount: $("wcrEarthingInput")?.value?.trim() || WCR_DEFAULTS.earthingCount,
    lightningArrester: $("wcrArresterInput")?.value?.trim() || WCR_DEFAULTS.lightningArrester,
    generationMeterNo: $("wcrGenMeterInput")?.value?.trim() || "",
    aadhaarNumber: $("wcrAadhaarInput")?.value?.trim() || "",
    aadhaarImageUrl: wcrGenState.aadhaarImg?.dataUrl || "",
    includeStamp: Boolean($("wcrIncludeStampInput")?.checked),
  };
}

function renderWcrPreview() {
  const host = $("wcrPreviewHost");
  if (host) host.innerHTML = buildWorkCompletionReportHtml(readWcrFormData());
}

async function openWcrGeneratorModal(lead = null, flatKey = "MAIN") {
  wcrGenState.lead = lead || docTrackerState.lead || null;
  wcrGenState.flatKey = flatKey || docTrackerState.activeFlatKey || "MAIN";
  wcrGenState.aadhaarImg = null;
  if ($("wcrAadhaarFileInput")) $("wcrAadhaarFileInput").value = "";
  updateWcrAadhaarStatus("Checking Docs Tracker for uploaded Aadhaar card…", false);
  const activeFlat = docTrackerState.flats.find((f) => f.flatKey === wcrGenState.flatKey) || docTrackerState.flats[0] || {};
  const prop = wcrGenState.lead ? await resolveProposalForLead(wcrGenState.lead) : null;
  const specs = extractProposalSpecsForDocument({
    lead: wcrGenState.lead || {},
    proposalObj: prop,
    flatKey: wcrGenState.flatKey,
    activeFlat,
  });
  setDocSourceBadge("wcrSourceBadge", specs);

  if ($("wcrConsumerNameInput")) $("wcrConsumerNameInput").value = (specs.customerName || activeFlat.customerName || wcrGenState.lead?.customer_name || "").toUpperCase();
  if ($("wcrConsumerNoInput")) $("wcrConsumerNoInput").value = specs.consumerNumber || activeFlat.consumerNumber || "";
  if ($("wcrAddressInput")) $("wcrAddressInput").value = specs.customerAddress || wcrGenState.lead?.customer_address || "Pune, Maharashtra";
  if ($("wcrSanctionedKwInput")) $("wcrSanctionedKwInput").value = String(specs.capacityKw || "");
  if ($("wcrSystemKwInput")) $("wcrSystemKwInput").value = String(specs.capacityKw || "");
  if ($("wcrPanelMakeInput")) $("wcrPanelMakeInput").value = specs.panelMake || "SOVA SOLAR";
  if ($("wcrPanelWpInput")) $("wcrPanelWpInput").value = String(specs.panelWp || 590);
  if ($("wcrPanelCountInput")) $("wcrPanelCountInput").value = String(specs.panelCount || 6);
  if ($("wcrInvMakeInput")) $("wcrInvMakeInput").value = specs.inverterMake || specs.inverterModel || "ENERTECH";
  if ($("wcrInvKwInput")) $("wcrInvKwInput").value = String(specs.inverterKw || 4);
  if ($("wcrMfgYearInput")) $("wcrMfgYearInput").value = String(new Date().getFullYear());

  renderWcrPreview();
  const d = $("wcrGeneratorDialog");
  if (d) {
    if (typeof d.showModal === "function") {
      if (!d.open) d.showModal();
    } else {
      d.setAttribute("open", "");
      d.style.display = "block";
    }
  }

  // Non-blocking auto-fetch of already-uploaded Aadhaar card from Docs Tracker (Google Drive / Supabase)
  if (wcrGenState.lead?.id && typeof fetch === "function") {
    fetch(
      `/api/documents?action=download&leadId=${encodeURIComponent(wcrGenState.lead.id)}&flatKey=${encodeURIComponent(wcrGenState.flatKey)}&docCode=aadhaar_card`,
      { headers: getVendorAuthHeaders(), cache: "no-store" }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then(async (json) => {
        const src = json?.dataUrl || json?.url || "";
        if (!src) {
          updateWcrAadhaarStatus("No Aadhaar uploaded yet — select image/PDF above to embed.", false);
          return;
        }
        try {
          const imgAsset = await prepareAadhaarAssetFromSource(src, json?.mimeType || "");
          if (imgAsset && imgAsset.dataUrl) {
            wcrGenState.aadhaarImg = imgAsset;
            updateWcrAadhaarStatus(`✓ Embedded from Docs Tracker (${json.filename || "Aadhaar Card"})`, true);
            renderWcrPreview();
          }
        } catch (err) {
          updateWcrAadhaarStatus(`⚠ Could not preview uploaded Aadhaar (${err?.message || "use JPG/PNG"})`, false);
        }
      })
      .catch(() => {
        updateWcrAadhaarStatus("Select Aadhaar image/PDF above to embed in Page 2 box.", false);
      });
  } else {
    updateWcrAadhaarStatus("Select Aadhaar image/PDF above to embed in Page 2 box.", false);
  }
}

function closeWcrGeneratorModal() {
  const d = $("wcrGeneratorDialog");
  if (!d) return;
  if (typeof d.close === "function" && d.open) d.close();
  else {
    d.removeAttribute("open");
    d.style.display = "none";
  }
}

function initWcrGeneratorUI() {
  $("wcrCloseBtn")?.addEventListener("click", closeWcrGeneratorModal);
  $("wcrAadhaarFileInput")?.addEventListener("change", async (e) => {
    const file = e.target?.files?.[0];
    if (!file) return;
    updateWcrAadhaarStatus("⏳ Processing Aadhaar card…", false);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const imgAsset = await prepareAadhaarAssetFromSource(dataUrl, file.type || file.name);
      if (imgAsset && imgAsset.dataUrl) {
        wcrGenState.aadhaarImg = imgAsset;
        updateWcrAadhaarStatus(`✓ Embedded: ${file.name}`, true);
        renderWcrPreview();
      }
    } catch (err) {
      updateWcrAadhaarStatus(`⚠ Could not embed file: ${err?.message || err}`, false);
    }
  });
  $("wcrAadhaarClearBtn")?.addEventListener("click", () => {
    wcrGenState.aadhaarImg = null;
    if ($("wcrAadhaarFileInput")) $("wcrAadhaarFileInput").value = "";
    updateWcrAadhaarStatus("Removed Aadhaar image (placeholder shown).", false);
    renderWcrPreview();
  });
  [
    "wcrVendorNameInput", "wcrConsumerNameInput", "wcrConsumerNoInput", "wcrAddressInput",
    "wcrSectorInput", "wcrSanctionNoInput", "wcrSanctionedKwInput", "wcrSystemKwInput",
    "wcrPanelMakeInput", "wcrAlmmInput", "wcrPanelWpInput", "wcrPanelCountInput",
    "wcrWarrantyInput", "wcrInvMakeInput", "wcrInvKwInput", "wcrMpptInput", "wcrHpdInput",
    "wcrMfgYearInput", "wcrEarthingInput", "wcrArresterInput", "wcrGenMeterInput",
    "wcrAadhaarInput", "wcrIncludeStampInput",
  ].forEach((id) => {
    $(id)?.addEventListener("input", renderWcrPreview);
    $(id)?.addEventListener("change", renderWcrPreview);
  });

  $("wcrPrintBtn")?.addEventListener("click", () => {
    const html = buildWorkCompletionReportHtml(readWcrFormData());
    const win = window.open("", "_blank", "width=860,height=1000");
    if (!win) return;
    win.document.write(`<!doctype html><html><head><title>Work Completion Report</title><style>@page{size:A4;margin:8mm;}body{margin:0;}.wcr-wrapper{background:#fff!important;gap:0!important;}.wcr-page{min-height:auto!important;}</style></head><body>${html}<script>window.onload=()=>window.print();</script></body></html>`);
    win.document.close();
  });

  $("wcrDownloadPdfBtn")?.addEventListener("click", async () => {
    try {
      const data = readWcrFormData();
      const stampImg = data.includeStamp
        ? await loadCompactImageDataUrl([DCR_DEFAULTS.dcStampUrl, DCR_DEFAULTS.dcStampFallbackUrl], 220, 0.78)
        : null;
      const doc = buildWorkCompletionReportPdf(data, null, { stampImg, aadhaarImg: wcrGenState.aadhaarImg });
      const safeName = (data.consumerName || "Customer").replace(/[^a-zA-Z0-9]+/g, "_");
      doc.save(`Work_Completion_Report_${safeName}.pdf`);
      showLoadToast("Downloaded Work Completion Report PDF!");
    } catch (err) {
      safeAlert("Could not generate WCR PDF: " + (err?.message || err));
    }
  });

  $("wcrSaveToDriveBtn")?.addEventListener("click", async () => {
    const lead = wcrGenState.lead || docTrackerState.lead;
    if (!lead) {
      safeAlert("Open this generator from a customer's Docs Tracker to save directly to Google Drive.");
      return;
    }
    const btn = $("wcrSaveToDriveBtn");
    if (btn) btn.disabled = true;
    try {
      const data = readWcrFormData();
      const stampImg = data.includeStamp
        ? await loadCompactImageDataUrl([DCR_DEFAULTS.dcStampUrl, DCR_DEFAULTS.dcStampFallbackUrl], 220, 0.78)
        : null;
      const doc = buildWorkCompletionReportPdf(data, null, { stampImg, aadhaarImg: wcrGenState.aadhaarImg });
      const dataUri = doc.output("datauristring");
      const activeFlat = docTrackerState.flats.find((f) => f.flatKey === wcrGenState.flatKey) || docTrackerState.flats[0] || {};
      const safeName = (data.consumerName || "Customer").replace(/[^a-zA-Z0-9]+/g, "_");
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: getVendorAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          action: "upload",
          leadId: lead.id,
          flatKey: wcrGenState.flatKey,
          docCode: "work_completion_report",
          filename: `Work_Completion_Report_${safeName}.pdf`,
          mimeType: "application/pdf",
          fileBase64: dataUri,
          customerName: activeFlat.customerName || lead.customer_name || "",
          consumerNumber: data.consumerNumber || activeFlat.consumerNumber || "",
          isSubsidy: activeFlat.isSubsidy,
          docMode: activeFlat.isSubsidy === false ? "commercial" : "residential",
          proposalSerialNo: lead.proposal_serial_no || "",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        safeAlert("Could not save WCR: " + (json.error || `HTTP ${res.status}`));
        return;
      }
      closeWcrGeneratorModal();
      await refreshDocumentTrackerSite(wcrGenState.flatKey, { skipBackgroundSync: true });
      showLoadToast("✓ Work Completion Report saved to Google Drive (Slot #15)!");
    } catch (err) {
      safeAlert("Error saving WCR: " + (err?.message || err));
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

initWcrGeneratorUI();
window.openWcrGeneratorModal = openWcrGeneratorModal;

// ==============================================================================
// Annexure-I Installation Report of RE Gen. System Modal Controller (Slot #16)
// Plain official format — NO letterhead (Annexure-I + Proforma-A)
// ==============================================================================
const ireGenState = { lead: null, flatKey: "MAIN" };

function readIreFormData() {
  return {
    vendorName: $("ireVendorNameInput")?.value?.trim() || IRE_DEFAULTS.vendorName,
    consumerName: $("ireConsumerNameInput")?.value?.trim() || "",
    consumerNumber: $("ireConsumerNoInput")?.value?.trim() || "",
    mobileNumber: $("ireMobileInput")?.value?.trim() || "",
    emailAddress: $("ireEmailInput")?.value?.trim() || "",
    installationAddress: $("ireAddressInput")?.value?.trim() || "",
    reArrangementType: $("ireArrangementInput")?.value?.trim() || IRE_DEFAULTS.reArrangementType,
    reSource: $("ireSourceInput")?.value?.trim() || "",
    capacityType: $("ireCapacityTypeInput")?.value?.trim() || IRE_DEFAULTS.capacityType,
    projectModel: $("ireProjectModelInput")?.value?.trim() || IRE_DEFAULTS.projectModel,
    sanctionedCapacityKw: $("ireSanctionedKwInput")?.value || "",
    rooftopKw: $("ireRooftopKwInput")?.value || "",
    groundKw: $("ireGroundKwInput")?.value || "0",
    installationDate: $("ireInstallDateInput")?.value?.trim() || formatDashedDate(),
    inspectionDate: $("ireInspectDateInput")?.value?.trim() || formatDashedDate(),
    inverterDetails: $("ireInverterInput")?.value?.trim() || "",
    inverterCapacityKw: Number($("ireInvKwInput")?.value) || 4,
    panelMake: $("irePanelMakeInput")?.value?.trim() || "",
    panelCount: Number($("irePanelCountInput")?.value) || 6,
    panelWp: Number($("irePanelWpInput")?.value) || 590,
    ceLetterNo: $("ireCeLetterNoInput")?.value?.trim() || "",
    ceLetterDate: $("ireCeLetterDateInput")?.value?.trim() || "",
    includeStamp: Boolean($("ireIncludeStampInput")?.checked),
  };
}

function renderIrePreview() {
  const host = $("irePreviewHost");
  if (host) host.innerHTML = buildInstallationReportHtml(readIreFormData());
}

async function openIreGeneratorModal(lead = null, flatKey = "MAIN") {
  ireGenState.lead = lead || docTrackerState.lead || null;
  ireGenState.flatKey = flatKey || docTrackerState.activeFlatKey || "MAIN";
  const activeFlat = docTrackerState.flats.find((f) => f.flatKey === ireGenState.flatKey) || docTrackerState.flats[0] || {};
  const prop = ireGenState.lead ? await resolveProposalForLead(ireGenState.lead) : null;
  const specs = extractProposalSpecsForDocument({
    lead: ireGenState.lead || {},
    proposalObj: prop,
    flatKey: ireGenState.flatKey,
    activeFlat,
  });
  setDocSourceBadge("ireSourceBadge", specs);

  const today = formatDashedDate();
  if ($("ireConsumerNameInput")) $("ireConsumerNameInput").value = (specs.customerName || activeFlat.customerName || ireGenState.lead?.customer_name || "").toUpperCase();
  if ($("ireConsumerNoInput")) $("ireConsumerNoInput").value = specs.consumerNumber || activeFlat.consumerNumber || "";
  if ($("ireMobileInput")) $("ireMobileInput").value = activeFlat.phone || ireGenState.lead?.mobile_number || "";
  if ($("ireEmailInput")) $("ireEmailInput").value = ireGenState.lead?.email_address || "";
  if ($("ireAddressInput")) $("ireAddressInput").value = specs.customerAddress || ireGenState.lead?.customer_address || "Pune, Maharashtra";
  if ($("ireSanctionedKwInput")) $("ireSanctionedKwInput").value = String(specs.capacityKw || "");
  if ($("ireRooftopKwInput")) $("ireRooftopKwInput").value = String(specs.capacityKw || "");
  if ($("ireGroundKwInput")) $("ireGroundKwInput").value = "0";
  if ($("ireInstallDateInput")) $("ireInstallDateInput").value = today;
  if ($("ireInspectDateInput")) $("ireInspectDateInput").value = today;
  if ($("ireInverterInput")) $("ireInverterInput").value = specs.inverterMake ? `${specs.inverterMake} On-Grid String Inverter` : "Enertech On-Grid String Inverter";
  if ($("ireInvKwInput")) $("ireInvKwInput").value = String(specs.inverterKw || 4);
  if ($("irePanelMakeInput")) $("irePanelMakeInput").value = specs.panelMake || "SOVA SOLAR";
  if ($("irePanelCountInput")) $("irePanelCountInput").value = String(specs.panelCount || 6);
  if ($("irePanelWpInput")) $("irePanelWpInput").value = String(specs.panelWp || 590);

  renderIrePreview();
  const d = $("ireGeneratorDialog");
  if (d) {
    if (typeof d.showModal === "function") {
      if (!d.open) d.showModal();
    } else {
      d.setAttribute("open", "");
      d.style.display = "block";
    }
  }
}

function closeIreGeneratorModal() {
  const d = $("ireGeneratorDialog");
  if (!d) return;
  if (typeof d.close === "function" && d.open) d.close();
  else {
    d.removeAttribute("open");
    d.style.display = "none";
  }
}

function initIreGeneratorUI() {
  $("ireCloseBtn")?.addEventListener("click", closeIreGeneratorModal);
  [
    "ireVendorNameInput", "ireConsumerNameInput", "ireConsumerNoInput", "ireMobileInput",
    "ireEmailInput", "ireAddressInput", "ireArrangementInput", "ireSourceInput",
    "ireCapacityTypeInput", "ireProjectModelInput", "ireSanctionedKwInput", "ireRooftopKwInput",
    "ireGroundKwInput", "ireInstallDateInput", "ireInspectDateInput", "ireInverterInput",
    "ireInvKwInput", "irePanelMakeInput", "irePanelCountInput", "irePanelWpInput",
    "ireCeLetterNoInput", "ireCeLetterDateInput", "ireIncludeStampInput",
  ].forEach((id) => {
    $(id)?.addEventListener("input", renderIrePreview);
    $(id)?.addEventListener("change", renderIrePreview);
  });

  $("irePrintBtn")?.addEventListener("click", () => {
    const html = buildInstallationReportHtml(readIreFormData());
    const win = window.open("", "_blank", "width=860,height=1000");
    if (!win) return;
    win.document.write(`<!doctype html><html><head><title>Annexure-I Installation Report & Proforma-A</title><style>@page{size:A4;margin:8mm;}body{margin:0;}.ire-wrapper{background:#fff!important;gap:0!important;}.ire-page{min-height:auto!important;}</style></head><body>${html}<script>window.onload=()=>window.print();</script></body></html>`);
    win.document.close();
  });

  $("ireDownloadPdfBtn")?.addEventListener("click", async () => {
    try {
      const data = readIreFormData();
      const stampImg = data.includeStamp
        ? await loadCompactImageDataUrl([DCR_DEFAULTS.dcStampUrl, DCR_DEFAULTS.dcStampFallbackUrl], 220, 0.78)
        : null;
      const doc = buildInstallationReportPdf(data, null, { stampImg });
      const safeName = (data.consumerName || "Customer").replace(/[^a-zA-Z0-9]+/g, "_");
      doc.save(`Installation_Report_RE_${safeName}.pdf`);
      showLoadToast("Downloaded Annexure-I Installation Report PDF!");
    } catch (err) {
      safeAlert("Could not generate Installation Report PDF: " + (err?.message || err));
    }
  });

  $("ireSaveToDriveBtn")?.addEventListener("click", async () => {
    const lead = ireGenState.lead || docTrackerState.lead;
    if (!lead) {
      safeAlert("Open this generator from a customer's Docs Tracker to save directly to Google Drive.");
      return;
    }
    const btn = $("ireSaveToDriveBtn");
    if (btn) btn.disabled = true;
    try {
      const data = readIreFormData();
      const stampImg = data.includeStamp
        ? await loadCompactImageDataUrl([DCR_DEFAULTS.dcStampUrl, DCR_DEFAULTS.dcStampFallbackUrl], 220, 0.78)
        : null;
      const doc = buildInstallationReportPdf(data, null, { stampImg });
      const dataUri = doc.output("datauristring");
      const activeFlat = docTrackerState.flats.find((f) => f.flatKey === ireGenState.flatKey) || docTrackerState.flats[0] || {};
      const safeName = (data.consumerName || "Customer").replace(/[^a-zA-Z0-9]+/g, "_");
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: getVendorAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          action: "upload",
          leadId: lead.id,
          flatKey: ireGenState.flatKey,
          docCode: "installation_report_re",
          filename: `Installation_Report_RE_${safeName}.pdf`,
          mimeType: "application/pdf",
          fileBase64: dataUri,
          customerName: activeFlat.customerName || lead.customer_name || "",
          consumerNumber: data.consumerNumber || activeFlat.consumerNumber || "",
          isSubsidy: activeFlat.isSubsidy,
          docMode: activeFlat.isSubsidy === false ? "commercial" : "residential",
          proposalSerialNo: lead.proposal_serial_no || "",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        safeAlert("Could not save Installation Report: " + (json.error || `HTTP ${res.status}`));
        return;
      }
      closeIreGeneratorModal();
      await refreshDocumentTrackerSite(ireGenState.flatKey, { skipBackgroundSync: true });
      showLoadToast("✓ Installation Report saved to Google Drive (Slot #16)!");
    } catch (err) {
      safeAlert("Error saving Installation Report: " + (err?.message || err));
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

initIreGeneratorUI();
window.openIreGeneratorModal = openIreGeneratorModal;

// ==============================================================================
// ANNEXURE-2 Net Metering Application Form Modal Controller (Slot #9)
// Plain official MSEDCL format — NO letterhead
// ==============================================================================
const annx2GenState = { lead: null, flatKey: "MAIN" };

function readAnnx2FormData() {
  return {
    adminOffice: $("annx2AdminOfficeInput")?.value?.trim() || "",
    applicationNo: $("annx2AppNoInput")?.value?.trim() || "",
    receiptDate: $("annx2ReceiptDateInput")?.value?.trim() || formatDashedDate(),
    signDate: $("annx2SignDateInput")?.value?.trim() || formatDashedDate(),
    applicantName: $("annx2ApplicantInput")?.value?.trim() || "",
    consumerNumber: $("annx2ConsumerNoInput")?.value?.trim() || "",
    mobileNumber: $("annx2MobileInput")?.value?.trim() || "",
    emailAddress: $("annx2EmailInput")?.value?.trim() || "",
    installAddress: $("annx2InstallAddrInput")?.value?.trim() || "",
    alternateAddress: $("annx2AltAddrInput")?.value?.trim() || "",
    connectionCategory: $("annx2CategoryInput")?.value?.trim() || ANNX2_DEFAULTS.connectionCategory,
    sanctionedLoadKw: $("annx2SanctionedKwInput")?.value || "",
    proposedAcKw: $("annx2ProposedKwInput")?.value || "",
    supplyVoltage: $("annx2SupplyVoltInput")?.value?.trim() || ANNX2_DEFAULTS.supplyVoltage,
    inverterVoltage: $("annx2InvVoltInput")?.value?.trim() || ANNX2_DEFAULTS.inverterVoltage,
    registrationFee: $("annx2RegFeeInput")?.value?.trim() || "",
    availingRpo: $("annx2RpoInput")?.value || "",
    ackReceiptDate: $("annx2AckDateInput")?.value?.trim() || "",
  };
}

function renderAnnx2Preview() {
  const host = $("annx2PreviewHost");
  if (host) host.innerHTML = buildAnnexure2Html(readAnnx2FormData());
}

async function openAnnx2GeneratorModal(lead = null, flatKey = "MAIN") {
  annx2GenState.lead = lead || docTrackerState.lead || null;
  annx2GenState.flatKey = flatKey || docTrackerState.activeFlatKey || "MAIN";
  const activeFlat = docTrackerState.flats.find((f) => f.flatKey === annx2GenState.flatKey) || docTrackerState.flats[0] || {};
  const prop = annx2GenState.lead ? await resolveProposalForLead(annx2GenState.lead) : null;
  const specs = extractProposalSpecsForDocument({
    lead: annx2GenState.lead || {},
    proposalObj: prop,
    flatKey: annx2GenState.flatKey,
    activeFlat,
  });
  setDocSourceBadge("annx2SourceBadge", specs);

  const today = formatDashedDate();
  const sancKw = Number(annx2GenState.lead?.sanctioned_load) > 0
    ? Number(annx2GenState.lead.sanctioned_load)
    : (Number(specs.capacityKw) || 5);
  const propKw = Number(specs.capacityKw) || sancKw;
  const isThree = String(specs.inverterPhaseLabel || "").toLowerCase().includes("three") || propKw > 5;
  const volt = isThree ? "415 volts" : "240 volts";
  const addr = specs.customerAddress || annx2GenState.lead?.customer_address || "Pune, Maharashtra";

  if ($("annx2ReceiptDateInput")) $("annx2ReceiptDateInput").value = today;
  if ($("annx2SignDateInput")) $("annx2SignDateInput").value = today;
  if ($("annx2ApplicantInput")) $("annx2ApplicantInput").value = (specs.customerName || activeFlat.customerName || annx2GenState.lead?.customer_name || "").toUpperCase();
  if ($("annx2ConsumerNoInput")) $("annx2ConsumerNoInput").value = specs.consumerNumber || activeFlat.consumerNumber || "";
  if ($("annx2MobileInput")) $("annx2MobileInput").value = activeFlat.phone || annx2GenState.lead?.mobile_number || "";
  if ($("annx2EmailInput")) $("annx2EmailInput").value = annx2GenState.lead?.email_address || "";
  if ($("annx2InstallAddrInput")) $("annx2InstallAddrInput").value = addr;
  if ($("annx2AltAddrInput")) $("annx2AltAddrInput").value = addr;
  if ($("annx2SanctionedKwInput")) $("annx2SanctionedKwInput").value = String(sancKw);
  if ($("annx2ProposedKwInput")) $("annx2ProposedKwInput").value = String(propKw);
  if ($("annx2SupplyVoltInput")) $("annx2SupplyVoltInput").value = volt;
  if ($("annx2InvVoltInput")) $("annx2InvVoltInput").value = volt;
  if ($("annx2RegFeeInput")) $("annx2RegFeeInput").value = defaultRegistrationFeeText(sancKw);
  if ($("annx2AckDateInput")) $("annx2AckDateInput").value = "";

  renderAnnx2Preview();
  const d = $("annx2GeneratorDialog");
  if (d) {
    if (typeof d.showModal === "function") {
      if (!d.open) d.showModal();
    } else {
      d.setAttribute("open", "");
      d.style.display = "block";
    }
  }
}

function closeAnnx2GeneratorModal() {
  const d = $("annx2GeneratorDialog");
  if (!d) return;
  if (typeof d.close === "function" && d.open) d.close();
  else {
    d.removeAttribute("open");
    d.style.display = "none";
  }
}

function initAnnx2GeneratorUI() {
  $("annx2CloseBtn")?.addEventListener("click", closeAnnx2GeneratorModal);
  [
    "annx2AdminOfficeInput", "annx2AppNoInput", "annx2ReceiptDateInput", "annx2SignDateInput",
    "annx2ApplicantInput", "annx2ConsumerNoInput", "annx2MobileInput", "annx2EmailInput",
    "annx2InstallAddrInput", "annx2AltAddrInput", "annx2CategoryInput",
    "annx2SanctionedKwInput", "annx2ProposedKwInput", "annx2SupplyVoltInput",
    "annx2InvVoltInput", "annx2RegFeeInput", "annx2RpoInput", "annx2AckDateInput",
  ].forEach((id) => {
    $(id)?.addEventListener("input", renderAnnx2Preview);
    $(id)?.addEventListener("change", renderAnnx2Preview);
  });

  $("annx2PrintBtn")?.addEventListener("click", () => {
    const html = buildAnnexure2Html(readAnnx2FormData());
    const win = window.open("", "_blank", "width=860,height=1000");
    if (!win) return;
    win.document.write(`<!doctype html><html><head><title>ANNEXURE-2 Net Metering Application Form</title><style>@page{size:A4;margin:8mm;}body{margin:0;}.annx2-wrapper{background:#fff!important;gap:0!important;}.annx2-page{min-height:auto!important;}</style></head><body>${html}<script>window.onload=()=>window.print();</script></body></html>`);
    win.document.close();
  });

  $("annx2DownloadPdfBtn")?.addEventListener("click", () => {
    try {
      const data = readAnnx2FormData();
      const doc = buildAnnexure2Pdf(data, null);
      const safeName = (data.applicantName || "Customer").replace(/[^a-zA-Z0-9]+/g, "_");
      doc.save(`Annexure_2_Application_${safeName}.pdf`);
      showLoadToast("Downloaded ANNEXURE-2 Application Form PDF!");
    } catch (err) {
      safeAlert("Could not generate ANNEXURE-2 PDF: " + (err?.message || err));
    }
  });

  $("annx2SaveToDriveBtn")?.addEventListener("click", async () => {
    const lead = annx2GenState.lead || docTrackerState.lead;
    if (!lead) {
      safeAlert("Open this generator from a customer's Docs Tracker to save directly to Google Drive.");
      return;
    }
    const btn = $("annx2SaveToDriveBtn");
    if (btn) btn.disabled = true;
    try {
      const data = readAnnx2FormData();
      const doc = buildAnnexure2Pdf(data, null);
      const dataUri = doc.output("datauristring");
      const activeFlat = docTrackerState.flats.find((f) => f.flatKey === annx2GenState.flatKey) || docTrackerState.flats[0] || {};
      const safeName = (data.applicantName || "Customer").replace(/[^a-zA-Z0-9]+/g, "_");
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: getVendorAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          action: "upload",
          leadId: lead.id,
          flatKey: annx2GenState.flatKey,
          docCode: "ci_annexure2_net_metering_app",
          filename: `Annexure_2_Application_${safeName}.pdf`,
          mimeType: "application/pdf",
          fileBase64: dataUri,
          customerName: activeFlat.customerName || lead.customer_name || "",
          consumerNumber: data.consumerNumber || activeFlat.consumerNumber || "",
          isSubsidy: activeFlat.isSubsidy,
          docMode: activeFlat.isSubsidy === false ? "commercial" : "residential",
          proposalSerialNo: lead.proposal_serial_no || "",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        safeAlert("Could not save ANNEXURE-2: " + (json.error || `HTTP ${res.status}`));
        return;
      }
      closeAnnx2GeneratorModal();
      await refreshDocumentTrackerSite(annx2GenState.flatKey, { skipBackgroundSync: true });
      showLoadToast("✓ ANNEXURE-2 saved to Google Drive (Slot #9)!");
    } catch (err) {
      safeAlert("Error saving ANNEXURE-2: " + (err?.message || err));
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

initAnnx2GeneratorUI();
window.openAnnx2GeneratorModal = openAnnx2GeneratorModal;

window.openCrmPaymentStatusModal = openCrmPaymentStatusModal;
window.closeCrmPaymentStatusModal = closeCrmPaymentStatusModal;
window.saveCrmPaymentStatus = saveCrmPaymentStatus;
window.buildLeadPaymentRows = buildLeadPaymentRows;

window.getActivePartnerCompany = getActivePartnerCompany;
window.openPartnerCompaniesDialog = openPartnerCompaniesDialog;
window.savePartnerCompany = savePartnerCompany;

window.switchSidebarCategory = switchSidebarCategory;
window.applySidebarSubFilter = applySidebarSubFilter;
window.checkCustomerVisitorGate = checkCustomerVisitorGate;
window.submitCustomerVisitorGate = submitCustomerVisitorGate;

export {
  autoSyncLatestProposalSerial,
  saveProposalData,
  deleteProposal,
  createNewProposal,
  cloneProposalForCustomer,
  openChangeCustomerModal,
  closeChangeCustomerModal,
  captureFormValues,
  exportCurrentProposalJSON,
  importProposalJSONFile,
  searchProposals,
  buildProposalSnapshot,
  openInternalDialog,
  closeInternalDialog,
  unlockInternal,
  lockInternal,
  openInternal,
  setProposalMode,
  updateBuildingStudio,
  resetAndRedoDemarcation,
  setCustomerMode,
  logoutInternal,
  saveCustomerLocalEstimate,
  loadCustomerLocalEstimate,
  renderCrmDashboard,
  openCrmNotesModal,
  closeCrmNotesModal,
  submitCrmNote,
  openCrmNewLeadModal,
  closeCrmNewLeadModal,
  submitCrmNewLead,
  loadLeadIntoProposalMaker,
  handleCrmStatusChange,
  openCustomerSiteVisitModal,
  closeCustomerSiteVisitModal,
  submitCustomerSiteVisitRequest,
  switchSidebarCategory,
  applySidebarSubFilter,
  checkCustomerVisitorGate,
  submitCustomerVisitorGate,
  openAndEditLeadProposal,
  deleteLeadProposal,
  openCrmEditLeadModal,
  closeCrmEditLeadModal,
  submitCrmEditLead,
  syncSavedCustomersWithLeads,
  syncCustomerDataToSavedProposals
};
