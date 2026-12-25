/**
 * Pune Solar Calculator - Multi-Customer Building Manager
 * Handles multi-customer societies, shared roof allocations, fixed-quantum subsidies,
 * CSV import/export, and combined master ledger calculations.
 */

import { DEFAULT_CONFIG, INVERTER_PRICE_CATALOG } from "./config.js";
import { calculateSolarFinancing } from "./loanEngine.js";
import { findInverterForCapacity, calculatePanelTierOptions, getPanelTierRate, normalizePanelCategory, calculatePerformanceFactor, getSanctionedStatus } from "./calculator.js";

/**
 * Normalize an inverter override string (ID or label) against INVERTER_PRICE_CATALOG.
 * Returns empty string if blank / "auto" / unrecognized.
 */
export function resolveInverterOverrideKey(rawOverride) {
  const norm = String(rawOverride || "").trim();
  if (!norm || norm.toLowerCase() === "auto") return "";
  const lower = norm.toLowerCase().replace(/\s+/g, " ");
  const exact = INVERTER_PRICE_CATALOG.find(
    (it) => (it.id && it.id.toLowerCase() === lower) || it.label.toLowerCase().replace(/\s+/g, " ") === lower
  );
  if (exact) return exact.id || exact.label;
  return "";
}

// Distinct high-contrast color palette for up to 50 flats
export const FLAT_COLOR_PALETTE = [
  "#2563eb", // Royal Blue
  "#d97706", // Amber
  "#16a34a", // Green
  "#9333ea", // Purple
  "#0891b2", // Cyan
  "#e11d48", // Rose
  "#4f46e5", // Indigo
  "#059669", // Emerald
  "#d946ef", // Fuchsia
  "#ea580c", // Orange
  "#0284c7", // Sky
  "#65a30d", // Lime
  "#7c3aed", // Violet
  "#db2777", // Pink
  "#0d9488", // Teal
  "#b45309", // Warm Gold
  "#4338ca", // Deep Indigo
  "#15803d", // Forest Green
  "#be123c", // Crimson
  "#0369a1", // Ocean Blue
  "#6d28d9", // Grape
  "#c2410c", // Burnt Orange
  "#047857", // Deep Teal
  "#a21caf", // Plum
  "#1d4ed8", // Cobalt
  "#b91c1c", // Ruby
  "#0f766e", // Dark Cyan
  "#86198f", // Dark Magenta
  "#374151", // Slate Gray
  "#4d7c0f", // Olive Green
];

/**
 * PM Surya Ghar Pro-Rata Subsidy Calculator (MNRE Guidelines 07.06.2024 & MERC Regulations)
 * Pro-Rata Slab Formula:
 * - 0 to 2 kWp (or part thereof): ₹30,000 / kWp
 * - >2 to 3 kWp (or part thereof): ₹18,000 / kWp
 * - >3 kWp: ₹0 additional CFA (Max cap = ₹78,000)
 * Special Category States (+10% CFA: UK, HP, J&K, Ladakh, NE States, A&N, Lakshadweep):
 * - 0 to 2 kWp: ₹33,000/kWp | >2 to 3 kWp: ₹19,800/kWp | Cap: ₹85,800
 * Category C (Group Housing Society common services - lifts, pumps, lighting, EV):
 * - Flat ₹18,000/kW (Special: ₹19,800/kW) up to min(kW, 3 × No. of Houses - Resident CFA, 500 kW)
 * Note: Non-residential or commercial categories (LT-II, LT-III, HT, LT-AG) get ₹0.
 */
export function calculateFixedQuantumSubsidy(capacityKw, category = "LT-I", options = {}) {
  const cap = Number(capacityKw) || 0;
  if (cap <= 0) return 0;
  const cat = String(category || "LT-I").toUpperCase();

  // Commercial / Industrial meters (LT-II, LT-III, HT, LT-AG) strictly do not receive residential PM Surya Ghar subsidy
  if (cat.startsWith("LT-II") || cat.startsWith("LT-III") || cat.startsWith("HT") || cat.startsWith("LT-AG")) {
    return 0;
  }

  const isSpecial = Boolean(options.isSpecialCategoryState);
  const rate1 = isSpecial ? 33000 : 30000;
  const rate2 = isSpecial ? 19800 : 18000;
  const capRate = isSpecial ? 85800 : 78000;
  const ghsRate = isSpecial ? 19800 : 18000;

  // Category C: GHS Common Meter (Group Housing Society common services)
  // MNRE Rule: Power must only serve common facilities (lifts, water pumps, corridor lights, EV charging).
  // Capacity cap: min(Installed kWp, (3 kWp × No. of Houses) - Individual Resident CFA kWp, 500 kWp)
  if (cat === "LT-I-GHS" || cat === "GHS") {
    const numHouses = options.numHouses || options.numFlats || 100;
    const residentCfaKw = Number(options.individualResidentCfaKw) || 0;
    const maxCapacity = Math.min(500, Math.max(0, (numHouses * 3) - residentCfaKw));
    const eligibleKw = Math.min(cap, maxCapacity);
    return Math.round(eligibleKw * ghsRate);
  }

  // Category A & B: Pro-Rata Slab Formula (MNRE Guidelines 07.06.2024 & MERC Regulations)
  // 0 to 2 kWp (or part thereof): ₹30,000 / kWp
  // > 2 to 3 kWp (or part thereof): ₹18,000 / kWp
  // > 3 kWp: ₹0 additional CFA (Max cap = ₹78,000; Special: ₹85,800)
  if (cap <= 2.0) {
    return Math.round(cap * rate1);
  } else if (cap <= 3.0) {
    return Math.round((2.0 * rate1) + ((cap - 2.0) * rate2));
  } else {
    return capRate;
  }
}

export { calculateFixedQuantumSubsidy as calculateProRataSubsidy };

/**
 * Assign distinct colors and labels to flats
 */
export function assignFlatColors(flats) {
  return flats.map((flat, idx) => ({
    ...flat,
    color: flat.color || FLAT_COLOR_PALETTE[idx % FLAT_COLOR_PALETTE.length],
    borderColor: flat.borderColor || FLAT_COLOR_PALETTE[idx % FLAT_COLOR_PALETTE.length],
  }));
}

/**
 * Compute the recommended number of solar panels for an individual flat based on its consumption.
 * Recommendation strictly aims to meet the flat's monthly unit requirement as closely as possible,
 * without artificially throttling or overshooting sanctioned load.
 * For example, Flat 202 with 376 units/mo needing ~3.58 kW gets 6 panels of 550 Wp = 3.3 kWp.
 */
export function getRecommendedPanelsForFlat(monthlyUnits, sanctionedLoad, panelWp = 550, unitsPerKwMonth = 105) {
  const u = Math.max(0, Number(monthlyUnits)) || 0;
  const load = Math.max(0, Number(sanctionedLoad)) || 3;
  if (u <= 0) {
    const kw = Math.min(load, 3);
    return Math.max(1, Math.round((kw * 1000) / panelWp));
  }
  const reqKw = u / unitsPerKwMonth;
  const rawPanels = (reqKw * 1000) / panelWp;
  // Sizing close to requirement: for ~6.5 (like 6.51 for 376 units), 6 panels = 3.3 kW (347 units/mo close to 376)
  let panels = Math.round(rawPanels);
  if (rawPanels > 1 && (rawPanels - Math.floor(rawPanels)) <= 0.52) {
    panels = Math.floor(rawPanels);
  }
  // Sanctioned load cap if specified (> 0)
  if (load > 0) {
    const maxByLoad = Math.max(1, Math.floor((load * 1000) / panelWp));
    panels = Math.min(panels, maxByLoad);
  }
  return Math.max(1, panels);
}

/**
 * Allocate total panels across flats proportional to their monthly consumption (monthlyUnits).
 * Ensures sum(flat.panels) exactly equals totalPanels.
 */
export function allocatePanelsByConsumption(totalPanels, flats, panelWp = 550) {
  if (!flats || flats.length === 0) return [];
  if (totalPanels <= 0) {
    return flats.map((f) => ({ ...f, panels: 0, allocatedKw: 0 }));
  }

  const totalUnits = flats.reduce((sum, f) => sum + (Math.max(0, Number(f.monthlyUnits)) || 0), 0);

  // If all units are 0, distribute equally
  if (totalUnits <= 0) {
    const basePanels = Math.floor(totalPanels / flats.length);
    let rem = totalPanels % flats.length;
    return flats.map((f, i) => {
      const pCount = basePanels + (i < rem ? 1 : 0);
      return {
        ...f,
        panels: pCount,
        allocatedKw: Math.round((pCount * panelWp / 1000) * 100) / 100,
      };
    });
  }

  // Proportional allocation with Hare-Niemeyer largest remainder method
  const floatAllocations = flats.map((f, idx) => {
    const units = Math.max(0, Number(f.monthlyUnits)) || 0;
    const exact = (units / totalUnits) * totalPanels;
    const floor = Math.floor(exact);
    const remainder = exact - floor;
    return { idx, floor, remainder };
  });

  let allocatedSum = floatAllocations.reduce((s, a) => s + a.floor, 0);
  let remainingPanels = totalPanels - allocatedSum;

  // Distribute remaining panels to flats with largest fractions
  floatAllocations.sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < remainingPanels; i++) {
    floatAllocations[i % floatAllocations.length].floor += 1;
  }

  // Sort back to original flat order
  floatAllocations.sort((a, b) => a.idx - b.idx);

  return flats.map((f, idx) => {
    const pCount = floatAllocations[idx].floor;
    const allocatedKw = Math.round((pCount * panelWp / 1000) * 100) / 100;
    return {
      ...f,
      panels: pCount,
      allocatedKw,
    };
  });
}

/**
 * Calculate the Complete Master Financial Ledger for the entire building and each individual flat.
 */
export function calculateBuildingLedger({
  buildingName = "Building Solar Project",
  buildingAddress = "Pune, Maharashtra",
  roofAreaSqft = 1500,
  panelMake = "Tata Power Solar",
  panelType = "dcr",
  panelRate = null,
  selectedPanelCategory = "C",
  panelWp = 550,
  structureType = "hotDip",
  mountingType = "roof",
  isSpecialCategoryState = false,
  loanInterestRate = 7,
  loanDownPaymentPct = 10,
  includeCabling = false,
  acCableLengthM = 0,
  dcCableLengthM = 0,
  flats = [],
  config = DEFAULT_CONFIG,
  _skipTierOptions = false,
} = {}) {
  const coloredFlats = assignFlatColors(flats);

  // Auto-detect special category state (+10% CFA) from address if not explicitly set
  const specialStates = [
    "uttarakhand", "himachal", "jammu", "kashmir", "ladakh",
    "sikkim", "arunachal", "assam", "manipur", "meghalaya", "mizoram", "nagaland", "tripura",
    "andaman", "nicobar", "lakshadweep"
  ];
  const addrText = typeof buildingAddress === "string" ? buildingAddress.toLowerCase() : "";
  const isSpecial = Boolean(isSpecialCategoryState || config?.policy?.isSpecialCategoryState || specialStates.some(st => addrText.includes(st)));

  // Universal Hard Constraints (MNRE 07.06.2024 Guidelines):
  // 1. Mandatory 100% DCR ALMM modules
  const pLower = typeof panelType === "string" ? panelType.toLowerCase() : "";
  const isDcr = pLower && !pLower.includes("nondcr") && !pLower.includes("non_dcr") && (pLower.startsWith("dcr") || pLower.includes("_dcr"));
  // 2. Eligible mounting: Roof/terrace/balcony/BIPV/elevated (≥8 ft). Ground-mounted strictly ineligible (₹0 CFA).
  const isGroundMount = structureType === "ground" || mountingType === "ground";

  // Sizing by total consumption and individual flat consumption requirements
  const totalMonthlyUnits = coloredFlats.reduce((s, f) => s + (Number(f.monthlyUnits) || 0), 0);
  const totalSanctionedLoad = coloredFlats.reduce((s, f) => s + (Number(f.sanctionedLoad) || 0), 0);
  const totalCurrentBill = coloredFlats.reduce((s, f) => s + (Number(f.monthlyBill) || 0), 0);

  // Honor Technical Performance Daily Gen/kW + losses whenever caller passes explicit config (e.g. live app).
  // Keep 105 kWh/kW/mo only as the legacy fallback when calculateBuildingLedger is called with default args.
  const perf = config?.performance || DEFAULT_CONFIG.performance;
  const performanceFactor = calculatePerformanceFactor(perf);
  const dailyGenPerKwGross = Number(perf?.dailyGenerationPerKw) > 0
    ? Number(perf.dailyGenerationPerKw)
    : 5;
  const hasExplicitPerformanceConfig = Boolean(
    config && config !== DEFAULT_CONFIG && config.performance && Number(config.performance.dailyGenerationPerKw) > 0
  );
  const unitsPerKwMonth = hasExplicitPerformanceConfig
    ? (dailyGenPerKwGross * 30 * performanceFactor)
    : 105;
  const dailyGenPerKwNet = unitsPerKwMonth / 30;

  // Allocate panels to each flat based directly on its consumption requirement (or manual kWp override)
  // Ensures flat recommendations are as close to requirement as possible (e.g. Flat 202: 376 units -> 6 panels of 550 Wp = 3.3 kW)
  const allocatedFlats = coloredFlats.map((f) => {
    const autoPanels = getRecommendedPanelsForFlat(f.monthlyUnits, f.sanctionedLoad, panelWp, unitsPerKwMonth);
    const autoAllocatedKw = Math.round((autoPanels * panelWp / 1000) * 100) / 100;
    const rawKwOv = f.kwpOverride;
    const parsedKwOv = (rawKwOv !== undefined && rawKwOv !== null && String(rawKwOv).trim() !== "")
      ? Number(rawKwOv)
      : NaN;
    const isKwOverridden = Number.isFinite(parsedKwOv) && parsedKwOv > 0;

    let pCount;
    let allocatedKw;
    if (isKwOverridden) {
      allocatedKw = Math.round(parsedKwOv * 100) / 100;
      pCount = Math.max(1, Math.round((allocatedKw * 1000) / panelWp));
    } else if (f.manualPanels && Number(f.panels) > 0) {
      pCount = Number(f.panels);
      allocatedKw = Math.round((pCount * panelWp / 1000) * 100) / 100;
    } else {
      pCount = autoPanels;
      allocatedKw = autoAllocatedKw;
    }
    return {
      ...f,
      panels: pCount,
      allocatedKw,
      autoPanels,
      autoAllocatedKw,
      kwpOverride: isKwOverridden ? allocatedKw : null,
      isKwOverridden,
    };
  });

  const totalTargetPanels = allocatedFlats.reduce((s, f) => s + f.panels, 0);

  // Sizing by roof area
  const panelWidthMm = 1123;
  const panelHeightMm = 2279;
  const panelAreaSqft = (panelWidthMm / 1000) * (panelHeightMm / 1000) * 10.7639; // ~27.5 sq ft
  const requiredRoofAreaSqft = Math.ceil((totalTargetPanels * panelAreaSqft) / 0.70);
  const maxRoofPanels = Math.max(0, Math.floor((roofAreaSqft * 0.70) / panelAreaSqft));

  let finalFlats = allocatedFlats;
  let totalBuildingPanels = totalTargetPanels;

  // Only if strictRoofLimit is explicitly requested AND roof area is genuinely smaller
  if (config.strictRoofLimit && maxRoofPanels > 0 && maxRoofPanels < totalTargetPanels) {
    const redistributed = allocatePanelsByConsumption(maxRoofPanels, coloredFlats, panelWp);
    finalFlats = redistributed.map((rf, idx) => {
      const orig = allocatedFlats[idx];
      if (orig && orig.isKwOverridden) return orig;
      return { ...rf, autoPanels: orig?.autoPanels ?? rf.panels, autoAllocatedKw: orig?.autoAllocatedKw ?? rf.allocatedKw, kwpOverride: null, isKwOverridden: false };
    });
    totalBuildingPanels = finalFlats.reduce((s, f) => s + f.panels, 0);
  }

  const hasAnyKwOverride = finalFlats.some((f) => f.isKwOverridden);
  const totalBuildingCapacityKw = hasAnyKwOverride
    ? Math.round(finalFlats.reduce((s, f) => s + (Number(f.allocatedKw) || 0), 0) * 100) / 100
    : Math.round((totalBuildingPanels * panelWp / 1000) * 10) / 10;

  // Pricing constants (matches calculator.js / config.js)
  const pricing = config.pricing || DEFAULT_CONFIG.pricing;
  const structureRate = (pricing.structureRates && pricing.structureRates[structureType] !== undefined)
    ? pricing.structureRates[structureType]
    : (pricing.structureRates?.hotDip || 6);
  const installationRate = pricing.installationRatePerW !== undefined ? pricing.installationRatePerW : 2.5;
  const consultancyRate = pricing.consultancyRatePerW !== undefined ? pricing.consultancyRatePerW : 1.0;
  const wiringRate = pricing.wiringRatePerW !== undefined ? pricing.wiringRatePerW : 0;
  const safetyAndEarthingCostTotal = Math.max(15000, totalBuildingCapacityKw * 1500);

  // Optional AC & DC Solar Cabling cost
  const isCablingIncluded = Boolean(includeCabling);
  const acCableRate = pricing.acCableRatePerM !== undefined && !isNaN(pricing.acCableRatePerM) ? Number(pricing.acCableRatePerM) : 131;
  const dcRedCableRate = pricing.dcRedCableRatePerM !== undefined && !isNaN(pricing.dcRedCableRatePerM) ? Number(pricing.dcRedCableRatePerM) : 59;
  const dcBlackCableRate = pricing.dcBlackCableRatePerM !== undefined && !isNaN(pricing.dcBlackCableRatePerM) ? Number(pricing.dcBlackCableRatePerM) : 59;
  const effAcCableLen = isCablingIncluded ? Math.max(0, Number(acCableLengthM) || 0) : 0;
  const effDcCableLen = isCablingIncluded ? Math.max(0, Number(dcCableLengthM) || 0) : 0;
  const acCableCost = isCablingIncluded ? Math.round(effAcCableLen * acCableRate) : 0;
  const dcCableCost = isCablingIncluded ? Math.round(effDcCableLen * (dcRedCableRate + dcBlackCableRate)) : 0;
  const cablingCost = acCableCost + dcCableCost;

  // Calculate Building Gross Project Cost with Separate Inverters per Flat
  const activePanelCategory = normalizePanelCategory(selectedPanelCategory || config?.selectedPanelCategory || "C");
  const totalDcWatts = totalBuildingCapacityKw * 1000;
  const effectivePanelRate = (panelRate !== null && panelRate !== undefined && Number(panelRate) > 0)
    ? Number(panelRate)
    : getPanelTierRate(activePanelCategory, isDcr, pricing);
  const panelCost = totalDcWatts * effectivePanelRate;
  const structureCost = totalDcWatts * structureRate;
  const wiringCost = totalDcWatts * wiringRate;

  // Separate inverter sizing for each separate flat (respecting per-flat inverterOverride)
  const flatInverterDetails = finalFlats.map((flat) => {
    const flatCapKw = flat.allocatedKw || (flat.panels * panelWp / 1000);
    const ph = flat.phase || (flatCapKw > 5.0 ? "3-phase" : "1-phase");
    const autoInv = findInverterForCapacity(
      flatCapKw,
      ph,
      pricing.inverterPriceTier || "price1"
    );
    const overrideKey = resolveInverterOverrideKey(flat.inverterOverride);
    const inv = overrideKey
      ? findInverterForCapacity(flatCapKw, ph, pricing.inverterPriceTier || "price1", overrideKey)
      : autoInv;
    return {
      flatId: flat.id,
      flatNo: flat.flatNo,
      allocatedKw: flatCapKw,
      inverter: inv,
      autoInverter: autoInv,
      inverterOverride: overrideKey || "auto",
      isInverterOverridden: Boolean(overrideKey),
    };
  });

  const totalBuildingInverterCost = flatInverterDetails.reduce((sum, it) => sum + (it.inverter?.cost || 0), 0);
  const inverterCost = totalBuildingInverterCost;

  // Group building inverters by model for technical specifications and summaries
  const groupedBuildingInverters = {};
  flatInverterDetails.forEach((it) => {
    const name = it.inverter?.modelName || "Inverter";
    if (!groupedBuildingInverters[name]) {
      groupedBuildingInverters[name] = {
        modelName: name,
        label: name,
        ratingKw: it.inverter?.ratingKw || 0,
        phase: it.inverter?.phase || "1-phase",
        count: 0,
        unitCost: it.inverter?.cost || 0,
        totalCost: 0,
      };
    }
    groupedBuildingInverters[name].count += (it.inverter?.quantity || 1);
    groupedBuildingInverters[name].totalCost += (it.inverter?.cost || 0);
  });

  const invSummaryParts = Object.values(groupedBuildingInverters).map((g) =>
    g.count > 1 ? `${g.count} × ${g.label}` : g.label
  );
  const buildingInverterModelSummary = invSummaryParts.length > 0
    ? `Separate Inverters: ${invSummaryParts.join(" + ")}`
    : "Separate Flat Inverters";

  const buildingInverterRatingKw = Math.round(
    flatInverterDetails.reduce((sum, it) => sum + (it.inverter?.ratingKw || it.allocatedKw || 0), 0) * 10
  ) / 10;

  const inverterSelection = {
    cost: totalBuildingInverterCost,
    modelName: buildingInverterModelSummary,
    ratingKw: buildingInverterRatingKw,
    phase: flatInverterDetails.some((it) => it.inverter?.phase === "3-phase") ? "Multi (1-Ph & 3-Ph)" : "1-phase",
    quantity: flatInverterDetails.reduce((sum, it) => sum + (it.inverter?.quantity || 1), 0),
    priceTier: pricing.inverterPriceTier || "price1",
    items: Object.values(groupedBuildingInverters),
    isSeparateFlatInverters: true,
  };

  const installationCost = totalDcWatts * installationRate;
  const consultancyCost = totalDcWatts * consultancyRate;
  const transportCost = pricing.transportCost !== undefined && pricing.transportCost !== null && !isNaN(pricing.transportCost)
    ? Math.max(0, Number(pricing.transportCost))
    : (DEFAULT_CONFIG.pricing.transportCost ?? 3000);

  const preTaxSubtotal = panelCost + structureCost + inverterCost + installationCost + consultancyCost + safetyAndEarthingCostTotal + wiringCost + cablingCost + transportCost;
  const contingency = preTaxSubtotal * ((pricing.contingencyRate || 0) / 100);
  const costBeforeMargin = Math.round(preTaxSubtotal + contingency);
  const marginRatePct = pricing.marginRate !== undefined ? Number(pricing.marginRate) : (DEFAULT_CONFIG.pricing.marginRate || 25);
  const margin = Math.round(costBeforeMargin * (marginRatePct / 100)); // Margin on pre-tax cost & contingency
  const taxableSubtotal = costBeforeMargin + margin;
  const effectiveGstRate = 0.089; // 8.9% effective GST (70% goods @ 5% + 30% services @ 18% on taxable amount)
  const gst = Math.round(taxableSubtotal * effectiveGstRate);
  const totalBuildingGrossCost = taxableSubtotal + gst;
  const baseCostInclGst = taxableSubtotal; // Kept for backwards compatibility

  // Gross cost per kWp
  const grossCostPerKw = totalBuildingCapacityKw > 0 ? (totalBuildingGrossCost / totalBuildingCapacityKw) : 60000;

  // Total generation
  const monthlyGenerationTotal = Math.round(totalBuildingCapacityKw * unitsPerKwMonth);
  const annualGenerationTotal = monthlyGenerationTotal * 12;
  const lifetimeGenerationTotal = annualGenerationTotal * 25;

  // Category B Shared Building Cap (MNRE Guidelines 07.06.2024):
  // Cap = min(3 kWp × Total Houses, 500 kWp)
  const sharedBuildingCapKw = Math.min(Math.max(1, finalFlats.length) * 3, 500);
  const maxCapPerFlat = isSpecial ? 85800 : 78000;
  const maxBuildingSubsidy = finalFlats.length * maxCapPerFlat;

  // Process individual flat metrics
  let totalSubsidiesSum = 0;
  let totalNetCostSum = 0;
  let totalMonthlySavingsSum = 0;
  let totalAnnualSavingsSum = 0;
  let totalLifetimeSavingsSum = 0;

  const flatLedger = finalFlats.map((flat, idx) => {
    const flatCapKw = flat.allocatedKw || (flat.panels * panelWp / 1000);
    const flatShareFraction = totalBuildingCapacityKw > 0 ? (flatCapKw / totalBuildingCapacityKw) : (1 / finalFlats.length);
    const grossCost = Math.round(totalBuildingGrossCost * flatShareFraction);

    // Fixed Quantum Subsidy per flat under Category B
    let subsidy = 0;
    if (isDcr && !isGroundMount && flat.paymentMode !== "resco") {
      subsidy = calculateFixedQuantumSubsidy(flatCapKw, flat.consumerCategory || flat.category || "LT-I", {
        isSpecialCategoryState: isSpecial,
      });
    }
    totalSubsidiesSum += subsidy;

    const netCost = Math.max(0, grossCost - subsidy);
    totalNetCostSum += netCost;

    // Monthly solar generation for this flat
    const flatMonthlyGen = Math.round(monthlyGenerationTotal * flatShareFraction);
    const flatMonthlyUnits = Number(flat.monthlyUnits) || 0;
    const flatMonthlyBill = Number(flat.monthlyBill) || 0;

    // Mandatory fixed charge retained post-solar (consistent with single-customer MSEDCL bill math)
    const flatCat = String(flat.consumerCategory || flat.category || "LT-I").toUpperCase();
    const baseFixed = (flatCat.startsWith("LT-II") || flatCat.startsWith("LT-III") || flatCat.startsWith("HT"))
      ? Math.round((Number(flat.sanctionedLoad) || 0) * (config?.tariff?.fixedChargePerKw || 420))
      : (Number(config?.tariff?.fixedCharge) || 130);
    const flatFixedCharge = flatMonthlyBill > 0 ? Math.min(flatMonthlyBill, baseFixed) : 0;
    const flatVariableBill = Math.max(0, flatMonthlyBill - flatFixedCharge);

    // Offset up to flat's consumption (variable/energy portion only; fixed charges remain mandatory)
    const offsetUnits = Math.min(flatMonthlyUnits, flatMonthlyGen);
    const offsetRatio = flatMonthlyUnits > 0 ? (offsetUnits / flatMonthlyUnits) : 0;
    const monthlySavings = Math.round(flatVariableBill * offsetRatio);
    totalMonthlySavingsSum += monthlySavings;

    const annualSavings = monthlySavings * 12;
    totalAnnualSavingsSum += annualSavings;

    const lifetimeSavings = annualSavings * 25;
    totalLifetimeSavingsSum += lifetimeSavings;

    const postSolarBill = Math.max(flatFixedCharge, flatMonthlyBill - monthlySavings);
    const paybackYears = annualSavings > 0 && netCost > 0 ? Math.round((netCost / annualSavings) * 10) / 10 : 0;
    const roiPercent = netCost > 0 ? Math.round((annualSavings / netCost) * 1000) / 10 : 0;

    // Loan calculations per flat (Option B)
    const isLoan = flat.loanMode !== undefined
      ? Boolean(flat.loanMode)
      : (flat.paymentMode === "loan");
    const hasDpPct = flat.loanDownPaymentPct !== undefined && flat.loanDownPaymentPct !== null && flat.loanDownPaymentPct !== "" && Number.isFinite(Number(flat.loanDownPaymentPct));
    const downPaymentPct = hasDpPct ? Number(flat.loanDownPaymentPct) : loanDownPaymentPct;
    const hasIntRate = flat.loanInterestRate !== undefined && flat.loanInterestRate !== null && flat.loanInterestRate !== "" && Number.isFinite(Number(flat.loanInterestRate));
    const interestRate = hasIntRate ? Number(flat.loanInterestRate) : loanInterestRate;

    const financing = calculateSolarFinancing({
      netCost,
      totalPreSubsidy: grossCost,
      subsidy,
      monthlyBill: flatMonthlyBill,
      monthlySavings,
      lifetimeSavings,
      paymentMode: isLoan ? "loan" : "upfront",
      downPaymentPct,
      interestRatePct: interestRate,
    });

    // Dedicated separate inverter for this individual flat
    const flatInvDetail = flatInverterDetails[idx];
    const flatInvOverrideKey = flatInvDetail?.inverterOverride && flatInvDetail.inverterOverride !== "auto"
      ? flatInvDetail.inverterOverride
      : resolveInverterOverrideKey(flat.inverterOverride);
    const flatInv = flatInvDetail?.inverter || findInverterForCapacity(
      flatCapKw,
      flat.phase || "1-phase",
      pricing.inverterPriceTier || "price1",
      flatInvOverrideKey
    );

    return {
      index: idx + 1,
      id: flat.id || `flat_${idx + 1}`,
      flatNo: flat.flatNo || `Flat ${idx + 101}`,
      customerName: flat.customerName || `Resident ${idx + 1}`,
      sanctionedLoad: Number(flat.sanctionedLoad) || 3,
      category: flat.category || flat.consumerCategory || "LT-I",
      consumerCategory: flat.consumerCategory || flat.category || "LT-I",
      phase: flat.phase || "1-phase",
      monthlyUnits: flatMonthlyUnits,
      monthlyBill: flatMonthlyBill,
      fixedCharge: flatFixedCharge,
      energyCharge: flatVariableBill,
      panels: flat.panels || 0,
      autoPanels: flat.autoPanels ?? flat.panels ?? 0,
      allocatedKw: flatCapKw,
      autoAllocatedKw: flat.autoAllocatedKw ?? flatCapKw,
      kwpOverride: flat.isKwOverridden ? flat.kwpOverride : null,
      isKwOverridden: Boolean(flat.isKwOverridden),
      inverterOverride: flatInvOverrideKey || "auto",
      isInverterOverridden: Boolean(flatInvOverrideKey),
      autoInverterModel: flatInvDetail?.autoInverter?.modelName || flatInv?.modelName || "Inverter",
      inverterModel: flatInv?.modelName || "Inverter",
      inverterRatingKw: flatInv?.ratingKw || 0,
      inverterPhase: flatInv?.phase || "1-phase",
      inverterCost: flatInv?.cost || 0,
      inverterQuantity: flatInv?.quantity || 1,
      inverterSelection: flatInv,
      grossCost,
      subsidy,
      netCost,
      monthlyGeneration: flatMonthlyGen,
      dailyGeneration: Math.round((flatMonthlyGen / 30) * 10) / 10,
      annualGeneration: flatMonthlyGen * 12,
      monthlySavings,
      annualSavings,
      lifetimeSavings,
      postSolarBill,
      paybackYears,
      roiPercent,
      loanMode: isLoan,
      paymentMode: isLoan ? "loan" : "upfront",
      downPaymentPct,
      interestRate,
      financing,
      color: flat.color,
      borderColor: flat.borderColor,
    };
  });

  // Reconcile per-flat rounding residual so Sum(Gross) === totalBuildingGrossCost exactly
  if (flatLedger.length > 0 && totalBuildingGrossCost > 0) {
    const rawGrossSum = flatLedger.reduce((s, f) => s + (Number(f.grossCost) || 0), 0);
    const residual = totalBuildingGrossCost - rawGrossSum;
    if (residual !== 0) {
      let targetIdx = 0;
      for (let i = 1; i < flatLedger.length; i++) {
        if ((flatLedger[i].allocatedKw || 0) >= (flatLedger[targetIdx].allocatedKw || 0)) {
          targetIdx = i;
        }
      }
      const adj = flatLedger[targetIdx];
      adj.grossCost = Math.max(0, adj.grossCost + residual);
      adj.netCost = Math.max(0, adj.grossCost - adj.subsidy);
      adj.paybackYears = adj.annualSavings > 0 && adj.netCost > 0
        ? Math.round((adj.netCost / adj.annualSavings) * 10) / 10
        : 0;
      adj.roiPercent = adj.netCost > 0
        ? Math.round((adj.annualSavings / adj.netCost) * 1000) / 10
        : 0;
    }
  }

  // Cap total subsidies by maxBuildingSubsidy
  const effectiveTotalSubsidies = Math.min(totalSubsidiesSum, maxBuildingSubsidy);
  const effectiveTotalNetCost = Math.max(0, totalBuildingGrossCost - effectiveTotalSubsidies);

  const overallPaybackYears = totalAnnualSavingsSum > 0 && effectiveTotalNetCost > 0
    ? Math.round((effectiveTotalNetCost / totalAnnualSavingsSum) * 10) / 10
    : 0;

  const totals = {
    totalFlats: flatLedger.length,
    totalInverters: flatLedger.length,
    inverterModelSummary: buildingInverterModelSummary,
    inverterSelection,
    totalSanctionedLoad,
    totalMonthlyUnits,
    totalCurrentBill,
    totalPanels: totalBuildingPanels,
    totalCapacityKw: totalBuildingCapacityKw,
    totalGrossCost: totalBuildingGrossCost,
    totalSubsidies: effectiveTotalSubsidies,
    totalNetCost: effectiveTotalNetCost,
    monthlyGeneration: monthlyGenerationTotal,
    annualGeneration: annualGenerationTotal,
    lifetimeGeneration: lifetimeGenerationTotal,
    dailyGenerationPerKw: Math.round(dailyGenPerKwNet * 100) / 100,
    dailyGenerationPerKwGross: dailyGenPerKwGross,
    performanceFactor: Math.round(performanceFactor * 10000) / 10000,
    unitsPerKwMonth: Math.round(unitsPerKwMonth * 100) / 100,
    totalMonthlySavings: totalMonthlySavingsSum,
    totalAnnualSavings: totalAnnualSavingsSum,
    totalLifetimeSavings: totalLifetimeSavingsSum,
    overallPaybackYears,
    panelMake,
    panelType,
    panelRate: effectivePanelRate,
    effectivePanelRate,
    structureRate,
    wiringCost,
    wiringRate,
    contingencyRate: pricing.contingencyRate || 0,
    marginRate: marginRatePct,
    panelWp,
    structureType,
    mountingType,
    isSpecialCategoryState: isSpecial,
    isDcr,
    isGroundMount,
    cfaCategory: "Category B (Multi-Bill Multi-Customer / VNM / GNM)",
    sharedBuildingCapKw,
    maxBuildingSubsidy,
    deemedApprovalEligible: totalBuildingCapacityKw <= 10,
    requiredRoofAreaSqft,
    loanInterestRate,
    loanDownPaymentPct,
    costBreakup: {
      panels: Math.round(panelCost),
      appliedPanelRate: effectivePanelRate,
      structure: Math.round(structureCost),
      inverter: Math.round(inverterCost),
      backupInverter: 0,
      battery: 0,
      safetyAndEarthing: Math.round(safetyAndEarthingCostTotal),
      wiringExcludingCable: Math.round(wiringCost),
      electricalSafetyAndWiring: Math.round(safetyAndEarthingCostTotal + wiringCost),
      includeCabling: isCablingIncluded,
      acCableLengthM: effAcCableLen,
      dcCableLengthM: effDcCableLen,
      acCableRate,
      dcRedCableRate,
      dcBlackCableRate,
      acCableCost,
      dcCableCost,
      cabling: Math.round(cablingCost),
      installation: Math.round(installationCost),
      consultancy: Math.round(consultancyCost),
      transport: Math.round(transportCost),
      contingency: Math.round(contingency),
      preTaxSubtotal: Math.round(preTaxSubtotal),
      costBeforeMargin: Math.round(costBeforeMargin),
      marginRate: marginRatePct,
      margin: Math.round(margin),
      taxableAmount: Math.round(taxableSubtotal),
      gst: Math.round(gst),
      effectiveGstRate: 8.9,
      baseCostInclGst: Math.round(taxableSubtotal),
      totalBuildingGrossCost,
    },
    selectedPanelCategory: activePanelCategory,
    panelTierOptions: _skipTierOptions
      ? []
      : (() => {
          const baseOpts = calculatePanelTierOptions({
            dcCapacityWp: totalDcWatts,
            otherPreTax: preTaxSubtotal - panelCost,
            fixedOtherPreTax: inverterCost + safetyAndEarthingCostTotal + cablingCost + transportCost,
            perWpOtherRate: structureRate + wiringRate + installationRate + consultancyRate,
            activePanelWp: panelWp,
            fallbackPanelWp: panelWp,
            subsidy: effectiveTotalSubsidies,
            contingencyRate: pricing.contingencyRate || 0,
            marginRate: marginRatePct,
            effectiveGstRate: 8.9,
            isDcr,
            selectedTier: activePanelCategory,
            pricing,
          });
          return baseOpts.map((opt) => {
            if (opt.isSelected || Math.abs((opt.panelWp || panelWp) - panelWp) <= 0.01) {
              return {
                ...opt,
                panelWp: opt.isSelected ? panelWp : (opt.panelWp || panelWp),
                panels: opt.isSelected ? totalBuildingPanels : opt.panels,
                dcCapacityKw: opt.isSelected ? totalBuildingCapacityKw : opt.dcCapacityKw,
              };
            }
            const tierRate = getPanelTierRate(opt.tier, isDcr, pricing);
            const tierLedger = calculateBuildingLedger({
              buildingName,
              buildingAddress,
              roofAreaSqft,
              panelMake,
              panelType,
              panelRate: tierRate,
              selectedPanelCategory: opt.tier,
              panelWp: opt.panelWp,
              structureType,
              mountingType,
              isSpecialCategoryState: isSpecial,
              loanInterestRate,
              loanDownPaymentPct,
              includeCabling: isCablingIncluded,
              acCableLengthM: effAcCableLen,
              dcCableLengthM: effDcCableLen,
              flats,
              config,
              _skipTierOptions: true,
            });
            return {
              ...opt,
              panels: tierLedger.summary.totalBuildingPanels,
              dcCapacityKw: tierLedger.summary.totalBuildingCapacityKw,
              totalPreSubsidy: tierLedger.summary.totalBuildingGrossCost,
              netCost: tierLedger.summary.totalNetCost,
            };
          });
        })(),
  };

  const summary = {
    ...totals,
    requiredRoofAreaSqft,
    totalPanels: totalBuildingPanels,
    totalBuildingPanels,
    totalCapacityKw: totalBuildingCapacityKw,
    totalBuildingCapacityKw,
    totalGrossCost: totalBuildingGrossCost,
    totalBuildingGrossCost,
    totalSubsidy: effectiveTotalSubsidies,
    totalSubsidies: effectiveTotalSubsidies,
    totalNetCost: effectiveTotalNetCost,
    monthlyGenerationTotal,
    annualGenerationTotal,
    buildingPaybackYears: overallPaybackYears,
    overallPaybackYears,
  };

  return {
    buildingName,
    buildingAddress,
    roofAreaSqft,
    panelMake,
    panelType,
    panelRate: effectivePanelRate,
    effectivePanelRate,
    structureRate,
    wiringCost,
    wiringRate,
    contingencyRate: pricing.contingencyRate || 0,
    marginRate: marginRatePct,
    panelWp,
    structureType,
    isSpecialCategoryState: isSpecial,
    cfaCategory: totals.cfaCategory,
    deemedApprovalEligible: totals.deemedApprovalEligible,
    sharedBuildingCapKw,
    loanInterestRate,
    loanDownPaymentPct,
    totals: summary,
    summary,
    flatLedger,
  };
}

/**
 * Generate CSV template for multi-customer building solar proposal
 */
export function generateBuildingCSVTemplate() {
  const headers = [
    "FlatNo",
    "CustomerName",
    "SanctionLoadKw",
    "Category",
    "Phase",
    "MonthlyUnits",
    "MonthlyBill",
    "KwpOverride",
    "InverterOverride",
    "PaymentMode",
    "LoanDownPaymentPct",
    "LoanInterestRate",
  ];

  const sampleRows = [
    ["101", "Rahul Sharma", "3", "LT-I", "1-phase", "280", "3100", "", "", "without_loan", "10", "7"],
    ["102", "Anil Deshmukh", "4", "LT-I", "1-phase", "350", "3900", "", "", "without_loan", "10", "7"],
    ["201", "Sunita Patil", "5", "LT-I", "3-phase", "480", "5400", "5", "5Kw Three Phase", "loan", "15", "7"],
    ["202", "Amit Joshi", "3", "LT-I", "1-phase", "260", "2900", "", "feston_micro_2_2kw", "without_loan", "10", "7"],
    ["301", "Priya Kulkarni", "4", "LT-I", "1-phase", "320", "3600", "", "", "without_loan", "10", "7"],
    ["302", "Suresh Mehta (Penthouse)", "6", "LT-I", "3-phase", "650", "7200", "", "", "loan", "10", "7"],
  ];

  const csvContent = [headers.join(","), ...sampleRows.map((r) => r.map(c => `"${c}"`).join(","))].join("\n");
  return csvContent;
}

/**
 * Parse uploaded Building Flats CSV/TSV into flat objects
 */
const cleanNum = (str, fallback = 0) => {
  if (str === null || str === undefined) return fallback;
  const num = parseFloat(String(str).replace(/[^0-9.-]/g, ""));
  return isNaN(num) ? fallback : num;
};

function detectDelimiter(text) {
  const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) || "";
  let inQuotes = false;
  let tabs = 0;
  let commas = 0;
  let semicolons = 0;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"' || ch === "'") {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === "\t") tabs++;
      else if (ch === ",") commas++;
      else if (ch === ";") semicolons++;
    }
  }
  if (tabs > commas && tabs >= semicolons) return "\t";
  if (semicolons > commas && semicolons > tabs) return ";";
  return ",";
}

// RFC 4180 compliant line parser supporting configurable delimiter
export function splitCsvLine(line, delimiter = ",") {
  const result = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"' || char === "'") {
      if (inQuotes && i + 1 < line.length && line[i + 1] === char) {
        current += char;
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current.trim().replace(/^["']|["']$/g, ""));
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current.trim().replace(/^["']|["']$/g, ""));
  return result;
}

export function parseBuildingCSV(csvText) {
  if (!csvText || typeof csvText !== "string") {
    throw new Error("Invalid or empty CSV content");
  }

  // Strip UTF-8 BOM if present (e.g. from Excel export)
  const cleanedText = csvText.replace(/^\uFEFF/, "");
  const lines = cleanedText.trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error("CSV file must contain a header row and at least one data row");
  }

  const delimiter = detectDelimiter(lines[0]);
  // Parse header
  const rawHeaders = splitCsvLine(lines[0], delimiter).map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]/g, ""));

  const findCol = (predicate) => rawHeaders.findIndex(predicate);

  let flatNoIdx = findCol((h) => h === "flatno" || h === "flat" || h === "flatnumber" || h === "flatnum" || h === "apt" || h === "apartment" || h === "unitno" || h === "room");
  if (flatNoIdx === -1) {
    flatNoIdx = findCol((h) => h.includes("flat") || (h.includes("unit") && !h.includes("monthly") && !h.includes("kwh") && !h.includes("consum")));
  }

  let custNameIdx = findCol((h) => h === "customername" || h === "consumername" || h === "residentname" || h === "name" || h === "customer" || h === "client" || h === "resident");
  if (custNameIdx === -1) {
    custNameIdx = findCol((h) => h.includes("name") || h.includes("consumer") || h.includes("resident") || h.includes("customer"));
  }

  let loadIdx = findCol((h) => h === "sanctionloadkw" || h === "sanctionedload" || h === "sanctionload" || h === "loadkw" || h === "load");
  if (loadIdx === -1) {
    loadIdx = findCol((h) => h.includes("sanction") || (h.includes("load") && !h.includes("down") && !h.includes("upfront")));
  }

  let catIdx = findCol((h) => h === "category" || h === "tariff" || h === "tariffcategory" || h === "consumercategory" || h === "cat");
  if (catIdx === -1) {
    catIdx = findCol((h) => h.includes("cat") || h.includes("tariff"));
  }

  let phaseIdx = findCol((h) => h === "phase" || h === "connectionphase" || h === "supplyphase");
  if (phaseIdx === -1) {
    phaseIdx = findCol((h) => h.includes("phase"));
  }

  let unitsIdx = findCol((h) => h === "monthlyunits" || h === "units" || h === "kwh" || h === "unitsmo" || h === "monthlyconsumption" || h === "consumption");
  if (unitsIdx === -1) {
    unitsIdx = findCol((h) => (h.includes("unit") || h.includes("kwh") || h.includes("consum")) && !h.includes("flat") && !h.includes("apt"));
  }

  let billIdx = findCol((h) => h === "monthlybill" || h === "bill" || h === "billamount" || h === "currentbill" || h === "billrs" || h === "amount");
  if (billIdx === -1) {
    billIdx = findCol((h) => h.includes("bill") || (h.includes("amount") && !h.includes("loan") && !h.includes("down")));
  }

  let payModeIdx = findCol((h) => h === "paymentmode" || h === "paymode" || h === "mode" || h === "payment" || h === "loanmode");
  if (payModeIdx === -1) {
    payModeIdx = findCol((h) => (!h.includes("down") && !h.includes("interest") && !h.includes("rate") && !h.includes("pct")) && (h.includes("payment") || h.includes("mode") || h === "loan"));
  }

  let downPctIdx = findCol((h) => h === "loandownpaymentpct" || h === "downpaymentpct" || h === "downpayment" || h === "upfrontpct" || h === "downpct");
  if (downPctIdx === -1) {
    downPctIdx = findCol((h) => h.includes("down") || h.includes("upfront"));
  }

  let interestIdx = findCol((h) => h === "loaninterestrate" || h === "interestrate" || h === "interest" || h === "roi" || h === "ratepct");
  if (interestIdx === -1) {
    interestIdx = findCol((h) => h.includes("interest") || (h.includes("rate") && !h.includes("slab") && !h.includes("panel")));
  }

  let kwpOverrideIdx = findCol((h) => h === "kwpoverride" || h === "kwoverride" || h === "overridekwp" || h === "overridekw" || h === "customkwp" || h === "manualkwp" || h === "allocatedkwoverride");
  if (kwpOverrideIdx === -1) {
    kwpOverrideIdx = findCol((h) => (h.includes("kwp") || h.includes("kw")) && (h.includes("override") || h.includes("custom") || h.includes("manual")));
  }

  let inverterOverrideIdx = findCol((h) => h === "inverteroverride" || h === "inverteroption" || h === "selectedinverter" || h === "custominverter" || h === "invertermodel" || h === "inverter");
  if (inverterOverrideIdx === -1) {
    inverterOverrideIdx = findCol((h) => h.includes("inverter") && !h.includes("cost") && !h.includes("price") && !h.includes("rating") && !h.includes("phase"));
  }

  const colMap = {
    flatNo: flatNoIdx,
    customerName: custNameIdx,
    sanctionedLoad: loadIdx,
    category: catIdx,
    phase: phaseIdx,
    monthlyUnits: unitsIdx,
    monthlyBill: billIdx,
    kwpOverride: kwpOverrideIdx,
    inverterOverride: inverterOverrideIdx,
    paymentMode: payModeIdx,
    loanDownPaymentPct: downPctIdx,
    loanInterestRate: interestIdx,
  };

  const flats = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    if (cols.length === 0 || cols.every((c) => !c.trim())) continue;

    const flatNo = (colMap.flatNo !== -1 && cols[colMap.flatNo]) ? cols[colMap.flatNo].trim() : `Flat ${i}`;
    const customerName = (colMap.customerName !== -1 && cols[colMap.customerName]) ? cols[colMap.customerName].trim() : `Resident ${flatNo}`;
    const sanctionedLoad = (colMap.sanctionedLoad !== -1) ? cleanNum(cols[colMap.sanctionedLoad], 3) : 3;
    const rawCat = (colMap.category !== -1 && cols[colMap.category]) ? cols[colMap.category].trim().toUpperCase() : "LT-I";
    const category = rawCat.includes("GHS") ? "LT-I-GHS" : rawCat.includes("LT-II") ? "LT-II" : rawCat.includes("LT-III") ? "LT-III" : "LT-I";
    const phase = (colMap.phase !== -1 && cols[colMap.phase] && cols[colMap.phase].includes("3")) ? "3-phase" : "1-phase";
    const monthlyUnits = (colMap.monthlyUnits !== -1) ? cleanNum(cols[colMap.monthlyUnits], 300) : 300;
    const monthlyBill = (colMap.monthlyBill !== -1) ? cleanNum(cols[colMap.monthlyBill], Math.round(monthlyUnits * 11)) : Math.round(monthlyUnits * 11);

    let paymentMode = "upfront";
    let loanMode = false;
    if (colMap.paymentMode !== -1 && cols[colMap.paymentMode]) {
      const pm = cols[colMap.paymentMode].toLowerCase().trim();
      if (pm.includes("without") || pm.includes("no") || pm.includes("cash") || pm.includes("upfront") || pm === "false" || pm === "0") {
        paymentMode = "upfront";
        loanMode = false;
      } else if (pm.includes("loan") || pm.includes("bank") || pm.includes("emi") || pm.includes("finance") || pm === "true" || pm === "yes" || pm === "1") {
        paymentMode = "loan";
        loanMode = true;
      }
    }

    const loanDownPaymentPct = (colMap.loanDownPaymentPct !== -1) ? cleanNum(cols[colMap.loanDownPaymentPct], 10) : 10;
    const loanInterestRate = (colMap.loanInterestRate !== -1) ? cleanNum(cols[colMap.loanInterestRate], 7) : 7;

    let kwpOverride = null;
    if (colMap.kwpOverride !== -1 && cols[colMap.kwpOverride] !== undefined) {
      const rawKw = String(cols[colMap.kwpOverride]).trim();
      if (rawKw && rawKw.toLowerCase() !== "auto") {
        const parsedKw = cleanNum(rawKw, 0);
        if (parsedKw > 0) kwpOverride = Math.round(parsedKw * 100) / 100;
      }
    }

    let inverterOverride = "auto";
    if (colMap.inverterOverride !== -1 && cols[colMap.inverterOverride] !== undefined) {
      const rawInv = String(cols[colMap.inverterOverride]).trim();
      const resolvedKey = resolveInverterOverrideKey(rawInv);
      if (resolvedKey) inverterOverride = resolvedKey;
    }

    flats.push({
      id: `flat_${i}`,
      flatNo,
      customerName,
      sanctionedLoad,
      category,
      consumerCategory: category,
      phase,
      monthlyUnits,
      monthlyBill,
      kwpOverride,
      inverterOverride,
      paymentMode,
      loanMode,
      loanDownPaymentPct,
      loanInterestRate,
    });
  }

  // Ensure both Array.isArray(result) and result.flats work identically
  flats.flats = flats;
  return flats;
}

/**
 * Export flats list to CSV string
 */
export function exportBuildingToCSV(flats) {
  const headers = [
    "FlatNo",
    "CustomerName",
    "SanctionLoadKw",
    "Category",
    "Phase",
    "MonthlyUnits",
    "MonthlyBill",
    "KwpOverride",
    "InverterOverride",
    "Panels",
    "AllocatedKw",
    "InverterModel",
    "GrossCost",
    "Subsidy",
    "NetCost",
    "MonthlySavings",
    "PaybackYears",
    "PaymentMode",
  ];

  const rows = flats.map((f) => [
    f.flatNo || "",
    f.customerName || "",
    f.sanctionedLoad || 3,
    f.consumerCategory || f.category || "LT-I",
    f.phase || "1-phase",
    f.monthlyUnits || 0,
    f.monthlyBill || 0,
    (f.isKwOverridden && Number(f.kwpOverride) > 0) ? f.kwpOverride : (Number(f.kwpOverride) > 0 ? Number(f.kwpOverride) : ""),
    (f.isInverterOverridden && f.inverterOverride && f.inverterOverride !== "auto") ? f.inverterOverride : (f.inverterOverride && f.inverterOverride !== "auto" ? f.inverterOverride : ""),
    f.panels || 0,
    f.allocatedKw || 0,
    f.inverterModel || "",
    f.grossCost || 0,
    f.subsidy || 0,
    f.netCost || 0,
    f.monthlySavings || 0,
    f.paybackYears || 0,
    f.paymentMode || "upfront",
  ]);

  return [headers.join(","), ...rows.map((r) => r.map((c) => `"${c}"`).join(","))].join("\n");
}

/**
 * Build a standalone Single-Customer Proposal payload ({ estimate, option, hideFlags })
 * for one resident flat from a Multi-Customer Building dataset.
 * Uses the exact single-customer proposal format while keeping 100% number parity with the Building Ledger.
 */
export function buildSingleCustomerEstimateForFlat(flat = {}, buildingData = {}, baseHideFlags = {}) {
  const summary = buildingData?.summary || {};
  const bldgName = buildingData?.buildingName || "Co-op Housing Society";
  const bldgAddr = buildingData?.buildingAddress || "Pune, Maharashtra";
  const totalCapKw = Number(summary.totalBuildingCapacityKw) || 0;
  const flatCapKw = Number(flat.allocatedKw) || 0;
  const shareRatio = totalCapKw > 0 ? (flatCapKw / totalCapKw) : 1;

  const tierList = Array.isArray(summary.panelTierOptions) ? summary.panelTierOptions : [];
  const selectedTierOpt = tierList.find((t) => (t.isSelected !== undefined ? Boolean(t.isSelected) : Boolean(t.isDefault))) || null;
  const activePanelCat = normalizePanelCategory(summary.selectedPanelCategory || selectedTierOpt?.tier || "C");
  const panelWp = Number(selectedTierOpt?.panelWp) || Number(summary.panelWp) || Number(buildingData?.panelWp) || 550;
  const isGenericMake = (val) => {
    const s = String(val || "").trim();
    return !s || /^tier[\s-]*1\b/i.test(s);
  };
  const candidateMakes = [
    baseHideFlags.panelMake,
    summary.panelMake,
    buildingData?.panelMake,
    typeof document !== "undefined" ? document.getElementById("panelMake")?.value : "",
  ];
  const explicitPanelMake = candidateMakes.map((v) => String(v || "").trim()).find((v) => !isGenericMake(v)) || "";
  const hasSpecificPanelMake = Boolean(explicitPanelMake);
  const panelBrand = explicitPanelMake || selectedTierOpt?.brands || "Tier-1 DCR Mono PERC";
  const panelType = summary.panelType || buildingData?.panelType || "dcr";

  const flatGross = Math.round(Number(flat.grossCost) || 0);
  const flatSubsidy = Math.round(Number(flat.subsidy) || 0);
  const flatNet = Math.max(0, flatGross - flatSubsidy);
  const flatTaxable = Math.round(flatGross / 1.089);
  const flatGst = Math.max(0, flatGross - flatTaxable);
  const flatMarginRate = Number(summary.costBreakup?.marginRate ?? 25);
  const flatCostBeforeMargin = Math.round(flatTaxable / (1 + flatMarginRate / 100));
  const flatMargin = Math.max(0, flatTaxable - flatCostBeforeMargin);

  // Proportional panel category comparison options (selected category pinned EXACTLY to flatGross)
  const bldgGross = Number(summary.totalBuildingGrossCost) || 0;
  const flatPanelTierOptions = tierList.map((t) => {
    const isSel = t.isSelected !== undefined ? Boolean(t.isSelected) : Boolean(t.isDefault);
    const tierTotal = isSel
      ? flatGross
      : (bldgGross > 0 ? Math.round((Number(t.totalPreSubsidy) || 0) * (flatGross / bldgGross)) : flatGross);
    return {
      ...t,
      brands: (isSel && hasSpecificPanelMake) ? explicitPanelMake : t.brands,
      isSelected: isSel,
      totalPreSubsidy: tierTotal,
      netCost: Math.max(0, tierTotal - flatSubsidy),
    };
  });

  // Consistent MSEDCL bill breakdown (retaining mandatory fixed charge)
  const baselineBill = Number(flat.monthlyBill) || ((Number(flat.postSolarBill) || 0) + (Number(flat.monthlySavings) || 0));
  const fixedChg = flat.fixedCharge !== undefined ? Number(flat.fixedCharge) : (baselineBill > 0 ? Math.min(baselineBill, 130) : 0);
  const variableWithout = Math.max(0, baselineBill - fixedChg);
  const postBill = flat.postSolarBill !== undefined
    ? Math.max(fixedChg, Math.min(baselineBill, Number(flat.postSolarBill)))
    : Math.max(fixedChg, baselineBill - (Number(flat.monthlySavings) || 0));
  const variableWith = Math.max(0, postBill - fixedChg);
  const netSavings = Math.max(0, baselineBill - postBill);
  const annualSavings = netSavings * 12;
  const lifetimeSavings = annualSavings * 25;
  const monthlyGen = Math.round(Number(flat.monthlyGeneration) || 0);
  const flatUnits = Number(flat.monthlyUnits) || 0;
  const offsetUnits = Math.min(flatUnits, monthlyGen);
  const dailyGen = flat.dailyGeneration !== undefined && Number.isFinite(Number(flat.dailyGeneration))
    ? Number(flat.dailyGeneration)
    : Math.round((monthlyGen / 30) * 10) / 10;
  const flatPanelCount = Number(flat.panels) || 0;
  const flatSanctionedLoad = Number(flat.sanctionedLoad) > 0 ? Number(flat.sanctionedLoad) : 0;
  const effUnitsPerKwMonth = Number(summary.unitsPerKwMonth) > 0 ? Number(summary.unitsPerKwMonth) : 105;
  const paybackYears = annualSavings > 0 && flatNet > 0 ? Math.round((flatNet / annualSavings) * 10) / 10 : 0;
  const roiPercent = flatNet > 0 ? Math.round((annualSavings / flatNet) * 1000) / 10 : 0;

  const flatPanelOnlyAreaSqft = Math.round(flatPanelCount * 27.5);
  const flatRoofSqft = Math.max(
    100,
    Math.ceil(((flatPanelCount || 1) * 27.5) / 0.70)
  );
  const flatAddress = `Flat ${flat.flatNo}, ${bldgName}, ${bldgAddr}`;
  const baseSerial = String(baseHideFlags.proposalSerialNo || "DC/2026-27/PROP-1140").trim();
  const cleanFlatNo = String(flat.flatNo || flat.index || "1").trim().replace(/[^a-zA-Z0-9_-]/g, "");
  const flatSerial = `${baseSerial}-F${cleanFlatNo}`;
  const isLoan = Boolean(flat.loanMode && flat.financing);

  const input = {
    customerName: `${flat.customerName || `Resident ${flat.flatNo}`} (Flat ${flat.flatNo})`,
    customerAddress: flatAddress,
    mobileNumber: flat.mobileNumber || "",
    monthlyUnits: flatUnits,
    monthlyBill: baselineBill,
    sanctionedLoad: Number(flat.sanctionedLoad) || 3,
    consumerCategory: flat.category || flat.consumerCategory || "LT-I",
    connectionPhase: flat.phase || "1-phase",
    roofArea: flatRoofSqft,
    goal: "ongrid",
    panelType,
    panelWp,
    panelMake: panelBrand,
    structureType: summary.structureType || buildingData?.structureType || "hotDip",
    paymentMode: isLoan ? "loan" : "upfront",
    loanDownPaymentPct: flat.financing?.downPaymentPct ?? flat.loanDownPaymentPct ?? 10,
    loanInterestRate: flat.financing?.interestRatePct ?? flat.loanInterestRate ?? 7,
    includeCabling: Boolean(summary.costBreakup?.includeCabling),
    acCableLengthM: Math.round((Number(summary.costBreakup?.acCableLengthM) || 0) * shareRatio),
    dcCableLengthM: Math.round((Number(summary.costBreakup?.dcCableLengthM) || 0) * shareRatio),
  };

  const option = {
    systemType: "ongrid",
    panelType,
    panelSpec: `${panelBrand} (${panelWp} Wp)`,
    dcCapacityKw: flatCapKw,
    inverterCapacityKw: Number(flat.inverterRatingKw) || flatCapKw,
    inverterModel: flat.inverterModel || "Dedicated Solar Inverter",
    inverterRatingKw: Number(flat.inverterRatingKw) || flatCapKw,
    inverterPhase: flat.inverterPhase || flat.phase || "1-phase",
    inverterSelection: flat.inverterSelection || null,
    batteryCapacityKwh: 0,
    dailyGeneration: dailyGen,
    monthlyGeneration: monthlyGen,
    annualGeneration: monthlyGen * 12,
    lifetimeGeneration: monthlyGen * 12 * 25,
    offsetUnits,
    monthlySavings: netSavings,
    annualSavings,
    lifetimeSavings,
    subsidy: flatSubsidy,
    subsidyType: flatSubsidy > 0 ? "individual" : "none",
    meterBreakdown: null,
    totalPreSubsidy: flatGross,
    netCost: flatNet,
    paybackYears,
    roiPercent,
    selectedPanelCategory: activePanelCat,
    panelTierOptions: flatPanelTierOptions,
    sizing: {
      dcCapacityKw: flatCapKw,
      byConsumptionKw: Math.round((flatUnits / effUnitsPerKwMonth) * 100) / 100,
      byAreaKw: Math.round((((flatRoofSqft * 0.70) / 27.5) * (panelWp / 1000)) * 100) / 100,
      byLoadKw: flatSanctionedLoad > 0 ? flatSanctionedLoad : null,
      panelCount: flatPanelCount,
      panelWp,
      requiredAreaSqft: flatRoofSqft,
      availableAreaSqft: flatRoofSqft,
      fitsInArea: true,
    },
    currentBillBreakdown: {
      units: flatUnits,
      fixedCharge: fixedChg,
      energyCharge: variableWithout,
      wheelingCharge: 0,
      facCharge: 0,
      duty: 0,
      total: baselineBill,
    },
    postSolarBillBreakdown: {
      solarGeneration: monthlyGen,
      bankedUnits: Math.max(0, monthlyGen - flatUnits),
      fixedCharge: fixedChg,
      energyCharge: variableWith,
      wheelingCharge: 0,
      facCharge: 0,
      wheelingFac: 0,
      duty: 0,
      netPayable: postBill,
      monthlySavings: netSavings,
      annualSavings,
    },
    costBreakup: {
      panels: Math.round((Number(summary.costBreakup?.panels) || 0) * shareRatio),
      structure: Math.round((Number(summary.costBreakup?.structure) || 0) * shareRatio),
      inverter: Math.round(Number(flat.inverterCost) || (Number(summary.costBreakup?.inverter) || 0) * shareRatio),
      installation: Math.round((Number(summary.costBreakup?.installation) || 0) * shareRatio),
      consultancy: Math.round((Number(summary.costBreakup?.consultancy) || 0) * shareRatio),
      transport: Math.round((Number(summary.costBreakup?.transport) || 0) * shareRatio),
      includeCabling: Boolean(summary.costBreakup?.includeCabling),
      acCableLengthM: input.acCableLengthM,
      dcCableLengthM: input.dcCableLengthM,
      cabling: Math.round((Number(summary.costBreakup?.cabling) || 0) * shareRatio),
      costBeforeMargin: flatCostBeforeMargin,
      marginRate: flatMarginRate,
      margin: flatMargin,
      taxableAmount: flatTaxable,
      gst: flatGst,
      effectiveGstRate: 8.9,
      baseCostInclGst: flatTaxable,
    },
    financing: flat.financing || { paymentMode: "upfront" },
    proposalSerialNo: flatSerial,
  };

  const sanctionedStatus = getSanctionedStatus(flatCapKw, flatSanctionedLoad);
  const estimate = {
    isBuildingProposal: false,
    input,
    options: [option],
    recommended: option,
    sanctionedStatus,
    panelLayout: {
      panelWidthMm: 1123,
      panelHeightMm: 2279,
      panelCount: flatPanelCount,
      numPanels: flatPanelCount,
      panelWp,
      panelOnlyAreaSqft: flatPanelOnlyAreaSqft,
      panelOnlyAreaSqm: Math.round(flatPanelOnlyAreaSqft * 0.0929 * 10) / 10,
      totalAreaSqft: flatRoofSqft,
      totalAreaSqm: Math.round(flatRoofSqft * 0.0929),
      requiredAreaSqft: flatRoofSqft,
      availableAreaSqft: flatRoofSqft,
      fitsInArea: true,
      panelDimensions: "1123 × 2279 mm",
    },
  };

  const hideFlags = {
    ...baseHideFlags,
    isBuildingProposal: false,
    isSeparateIndividualProposal: true,
    panelMake: hasSpecificPanelMake ? explicitPanelMake : "",
    buildingData: null,
    includeIndividualSheets: false,
    showCadDiagram: false,
    hideFinancing: !isLoan || Boolean(baseHideFlags.hideFinancing) || Boolean(baseHideFlags.hideCost),
    proposalSerialNo: flatSerial,
    customerAddress: flatAddress,
  };

  return { estimate, option, hideFlags };
}


