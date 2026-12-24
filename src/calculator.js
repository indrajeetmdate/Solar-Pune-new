import { DEFAULT_CONFIG, TARIFF_PROFILES, getPanelSpecificationText, INVERTER_PRICE_CATALOG, PANEL_COST_CATEGORIES } from "./config.js";
import { calculateSolarFinancing } from "./loanEngine.js";

export { INVERTER_PRICE_CATALOG, PANEL_COST_CATEGORIES };

export function normalizePanelCategory(tier = "C") {
  const norm = String(tier || "C").trim().toUpperCase();
  return (norm === "A" || norm === "B" || norm === "C") ? norm : "C";
}

export function getPanelTierRate(tier = "C", isDcr = true, pricing = DEFAULT_CONFIG.pricing) {
  const activeTier = normalizePanelCategory(tier);
  const cat = PANEL_COST_CATEGORIES.find((c) => c.tier === activeTier) || PANEL_COST_CATEGORIES[2];
  if (activeTier === "A") {
    return isDcr
      ? (pricing?.tierADcrRatePerWp !== undefined && !isNaN(pricing.tierADcrRatePerWp) ? Number(pricing.tierADcrRatePerWp) : cat.defaultDcrRate)
      : (pricing?.tierANonDcrRatePerWp !== undefined && !isNaN(pricing.tierANonDcrRatePerWp) ? Number(pricing.tierANonDcrRatePerWp) : cat.defaultNonDcrRate);
  }
  if (activeTier === "B") {
    return isDcr
      ? (pricing?.tierBDcrRatePerWp !== undefined && !isNaN(pricing.tierBDcrRatePerWp) ? Number(pricing.tierBDcrRatePerWp) : cat.defaultDcrRate)
      : (pricing?.tierBNonDcrRatePerWp !== undefined && !isNaN(pricing.tierBNonDcrRatePerWp) ? Number(pricing.tierBNonDcrRatePerWp) : cat.defaultNonDcrRate);
  }
  return isDcr
    ? (pricing?.panelDcrRatePerWp !== undefined && !isNaN(pricing.panelDcrRatePerWp)
        ? Number(pricing.panelDcrRatePerWp)
        : (pricing?.tierCDcrRatePerWp !== undefined && !isNaN(pricing.tierCDcrRatePerWp) ? Number(pricing.tierCDcrRatePerWp) : cat.defaultDcrRate))
    : (pricing?.panelNonDcrRatePerWp !== undefined && !isNaN(pricing.panelNonDcrRatePerWp)
        ? Number(pricing.panelNonDcrRatePerWp)
        : (pricing?.tierCNonDcrRatePerWp !== undefined && !isNaN(pricing.tierCNonDcrRatePerWp) ? Number(pricing.tierCNonDcrRatePerWp) : cat.defaultNonDcrRate));
}

export function getPanelTierWp(tier = "C", pricing = DEFAULT_CONFIG.pricing, fallbackWp = 550) {
  const activeTier = normalizePanelCategory(tier);
  const cat = PANEL_COST_CATEGORIES.find((c) => c.tier === activeTier) || PANEL_COST_CATEGORIES[2];
  const fb = Number.isFinite(Number(fallbackWp)) && Number(fallbackWp) > 0 ? Number(fallbackWp) : (cat.defaultWp || 550);
  const key = activeTier === "A" ? "tierAWp" : (activeTier === "B" ? "tierBWp" : "tierCWp");
  const raw = pricing?.[key];
  const parsed = raw !== undefined && raw !== null && raw !== "" ? Number(raw) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fb;
}

export function calculatePanelTierOptions({
  dcCapacityWp = 0,
  otherPreTax = 0,
  fixedOtherPreTax = null,
  perWpOtherRate = null,
  activePanelWp = null,
  subsidy = 0,
  contingencyRate = 0,
  contingencyOverride = null,
  marginRate = 25,
  effectiveGstRate = 8.9,
  gstOverride = null,
  isDcr = true,
  selectedTier = "C",
  pricing = DEFAULT_CONFIG.pricing,
  fallbackPanelWp = 550,
} = {}) {
  const activeTier = normalizePanelCategory(selectedTier);
  const resolvedActiveWp = Number.isFinite(Number(activePanelWp)) && Number(activePanelWp) > 0
    ? Number(activePanelWp)
    : getPanelTierWp(activeTier, pricing, fallbackPanelWp);
  const hasPerWpSplit = fixedOtherPreTax !== null && fixedOtherPreTax !== undefined &&
    perWpOtherRate !== null && perWpOtherRate !== undefined &&
    Number.isFinite(Number(fixedOtherPreTax)) && Number.isFinite(Number(perWpOtherRate));

  return PANEL_COST_CATEGORIES.map((cat) => {
    const tierRate = getPanelTierRate(cat.tier, isDcr, pricing);
    const tierWp = getPanelTierWp(cat.tier, pricing, fallbackPanelWp);
    const isSel = cat.tier === activeTier;
    let tierDcWp = dcCapacityWp;
    let tierPanels = tierWp > 0 && dcCapacityWp > 0 ? Math.max(1, Math.round(dcCapacityWp / tierWp)) : 0;
    let tierOtherPreTax = otherPreTax;
    if (!isSel && dcCapacityWp > 0 && tierWp > 0 && Math.abs(tierWp - resolvedActiveWp) > 0.01) {
      tierPanels = Math.max(1, Math.round(dcCapacityWp / tierWp));
      tierDcWp = tierPanels * tierWp;
      if (hasPerWpSplit) {
        tierOtherPreTax = Number(fixedOtherPreTax) + (tierDcWp * Number(perWpOtherRate));
      } else if (dcCapacityWp > 0) {
        tierOtherPreTax = otherPreTax * (tierDcWp / dcCapacityWp);
      }
    }
    const panelsCost = tierDcWp * tierRate;
    const preTax = tierOtherPreTax + panelsCost;
    const contingency = (contingencyOverride !== null && contingencyOverride !== undefined && !isNaN(contingencyOverride))
      ? Number(contingencyOverride)
      : preTax * ((Number(contingencyRate) || 0) / 100);
    const costBeforeMargin = Math.round(preTax + contingency);
    const margin = Math.round(costBeforeMargin * ((Number(marginRate) || 0) / 100));
    const taxable = costBeforeMargin + margin;
    const gst = (gstOverride !== null && gstOverride !== undefined && !isNaN(gstOverride))
      ? Math.round(Number(gstOverride))
      : Math.round(taxable * ((Number(effectiveGstRate) || 8.9) / 100));
    const totalPreSubsidy = taxable + gst;
    const netCost = Math.max(totalPreSubsidy - (Number(subsidy) || 0), 0);
    return {
      tier: cat.tier,
      label: cat.label,
      brands: cat.brands,
      panelWp: tierWp,
      panels: tierPanels,
      dcCapacityKw: Math.round((tierDcWp / 1000) * 100) / 100,
      isDefault: cat.tier === "C",
      isSelected: isSel,
      totalPreSubsidy,
      netCost,
    };
  });
}

const round = (value, decimals = 2) => {
  const factor = 10 ** decimals;
  return Math.round((Number(value) || 0) * factor) / factor;
};

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export function calculatePerformanceFactor(performance, input = {}) {
  const shading = clamp(performance.shadingLoss || 0, 0, 90) / 100;
  let orientation = clamp(performance.orientationLoss || 0, 0, 90) / 100;
  
  // Apply additional heuristic losses based on orientation if provided
  if (input.orientationDir) {
    const dirLosses = {
      "South": 0,
      "SouthEast": 0.05,
      "SouthWest": 0.05,
      "East": 0.15,
      "West": 0.15,
      "North": 0.30
    };
    const dirLoss = dirLosses[input.orientationDir] || 0;
    // Combine base orientation loss with direction loss
    orientation = clamp(orientation + dirLoss, 0, 0.9);
  }

  // Tilt loss heuristic: assuming ~18 deg is optimal for Pune region
  // For every 10 degrees away from optimal, add ~2% loss
  if (input.tiltAngle !== null && input.tiltAngle !== undefined) {
    const optimalTilt = 18; 
    const diff = Math.abs(input.tiltAngle - optimalTilt);
    const tiltLoss = (diff / 10) * 0.02;
    orientation = clamp(orientation + tiltLoss, 0, 0.9);
  }

  const system = clamp(performance.systemLoss || 0, 0, 90) / 100;
  return round((1 - shading) * (1 - orientation) * (1 - system), 4);
}

export function calculateSingleMeterSubsidy(kw, category = "LT-I", policy = DEFAULT_CONFIG.policy, options = {}) {
  const cap = Number(kw) || 0;
  if (cap <= 0) return 0;

  const cat = String(category || "LT-I").toUpperCase();
  // Non-residential meters (LT-II, LT-III, HT, LT-AG) strictly receive ₹0 subsidy
  if (cat.startsWith("LT-II") || cat.startsWith("LT-III") || cat.startsWith("HT") || cat.startsWith("LT-AG")) {
    return 0;
  }

  const profile = TARIFF_PROFILES[category] || TARIFF_PROFILES[cat];
  if (!profile || profile.subsidyType === "none" || (cat !== "LT-I" && cat !== "LT-I-GHS" && cat !== "GHS")) {
    return 0;
  }

  const isSpecial = Boolean(options.isSpecialCategoryState || policy?.isSpecialCategoryState);
  const rate1 = isSpecial ? (policy?.specialStateSubsidyFirstTwoKw || 33000) : (policy?.subsidyFirstTwoKw || 30000);
  const rate2 = isSpecial ? (policy?.specialStateSubsidyNextOneKw || 19800) : (policy?.subsidyNextOneKw || 18000);
  const maxCap = isSpecial ? (policy?.specialStateSubsidyCap || 85800) : (policy?.subsidyCap || 78000);
  const ghsRate = isSpecial ? (policy?.specialStateGhsSubsidyPerKw || 19800) : (policy?.ghsSubsidyPerKw || 18000);

  // Category C: GHS Common Meter (Group Housing Society common services - lifts, pumps, lighting, EV)
  // MNRE Rule: Power must strictly serve common facilities. Prohibited from supplying individual residential flats.
  // Capacity cap: min(Installed kWp, (3 kWp × No. of Houses) - Individual Resident CFA kWp, 500 kWp)
  if (cat === "LT-I-GHS" || cat === "GHS") {
    const numHouses = options.numHouses || options.numFlats || 100;
    const residentCfaKw = Number(options.individualResidentCfaKw) || 0;
    const maxCapacity = Math.min(
      policy?.ghsSubsidyMaxKw || 500,
      Math.max(0, (numHouses * (policy?.ghsPerFlatCapKw || 3)) - residentCfaKw)
    );
    const eligibleKw = Math.min(cap, maxCapacity);
    return round(eligibleKw * ghsRate, 0);
  }

  // Category A & B: PM Surya Ghar Pro-Rata Slab Formula (MNRE Guidelines 07.06.2024 & MERC Regulations)
  // 0 to 2 kWp (or part thereof): ₹30,000 / kWp
  // > 2 to 3 kWp (or part thereof): ₹18,000 / kWp
  // > 3 kWp: ₹0 additional CFA (Max cap = ₹78,000; Special Category: ₹85,800)
  if (cap <= 2.0) {
    return round(cap * rate1, 0);
  } else if (cap <= 3.0) {
    return round((2.0 * rate1) + ((cap - 2.0) * rate2), 0);
  } else {
    return maxCap;
  }
}

export function distributeCapacityAcrossMeters(totalCapacityKw, meters, strategy = "proportional") {
  if (!Array.isArray(meters) || meters.length === 0) return [];
  if (totalCapacityKw <= 0) {
    return meters.map((m) => ({ ...m, allocatedKw: 0 }));
  }

  const n = meters.length;

  if (strategy === "equal") {
    const rawPerMeter = totalCapacityKw / n;
    let remaining = totalCapacityKw;
    return meters.map((m, idx) => {
      if (idx === n - 1) {
        return { ...m, allocatedKw: round(Math.max(0, remaining), 2) };
      }
      const val = round(rawPerMeter, 1);
      remaining -= val;
      return { ...m, allocatedKw: val };
    });
  }

  if (strategy === "preserve") {
    return meters.map((m) => ({ ...m, allocatedKw: Number(m.allocatedKw) || 0 }));
  }

  // Default: Proportional to consumption (or sanctioned load if units are missing)
  const totalUnits = meters.reduce((sum, m) => sum + (Number(m.monthlyUnits) || 0), 0);
  const totalLoad = meters.reduce((sum, m) => sum + (Number(m.sanctionedLoad) || 0), 0);

  let remaining = totalCapacityKw;
  return meters.map((m, idx) => {
    if (idx === n - 1) {
      return { ...m, allocatedKw: round(Math.max(0, remaining), 2) };
    }
    let share = 0;
    if (totalUnits > 0) {
      share = (Number(m.monthlyUnits) || 0) / totalUnits;
    } else if (totalLoad > 0) {
      share = (Number(m.sanctionedLoad) || 0) / totalLoad;
    } else {
      share = 1 / n;
    }
    const val = round(Math.max(0.5, totalCapacityKw * share), 1);
    remaining -= val;
    return { ...m, allocatedKw: val };
  });
}

export function calculateSubsidy(systemType, panelType, dcCapacityKw, input = {}, policy = DEFAULT_CONFIG.policy) {
  const isGridConnected = systemType.startsWith("ongrid") || systemType.startsWith("hybrid");
  const pLower = typeof panelType === "string" ? panelType.toLowerCase() : "";
  const isDcr = pLower && !pLower.includes("nondcr") && !pLower.includes("non_dcr") && (pLower.startsWith("dcr") || pLower.includes("_dcr"));
  
  // Universal Hard Constraints (MNRE Guidelines 07.06.2024):
  // 1. Capex mode only (consumer-funded / loan). RESCO & Utility-led aggregation excluded.
  const isResco = input.paymentMode === "resco" || input.isResco === true;
  // 2. Eligible Mounting: Roof, terrace, balcony, BIPV, or elevated structure (≥ 8 ft clearance).
  //    Ground-mounted systems and off-grid configurations are strictly ineligible (₹0 CFA).
  const isGroundMount = input.structureType === "ground" || input.mountingType === "ground";

  if (!isGridConnected || !isDcr || isGroundMount || isResco || dcCapacityKw <= 0) {
    if (input.meters && Array.isArray(input.meters) && input.meters.length > 1) {
      const perMeter = input.meters.map((m) => ({
        id: m.id,
        label: m.label || `Meter ${m.consumerNumber || ""}`,
        consumerNumber: m.consumerNumber || "",
        consumerName: m.consumerName || "",
        sanctionedLoad: Number(m.sanctionedLoad) || 0,
        allocatedKw: Number(m.allocatedKw) || 0,
        subsidy: 0,
      }));
      return {
        total: 0,
        type: "none",
        perMeter,
        meterBreakdown: perMeter,
      };
    }
    return { total: 0, type: "none" };
  }

  // Check special category state (+10% CFA: Uttarakhand, HP, J&K, Ladakh, NE States, Sikkim, A&N, Lakshadweep)
  const addrText = String(input.address || input.customerAddress || "");
  const isSpecial = Boolean(
    input.isSpecialCategoryState ||
    policy?.isSpecialCategoryState ||
    (addrText && /uttarakhand|himachal|j&k|jammu|kashmir|ladakh|sikkim|assam|meghalaya|manipur|mizoram|nagaland|tripura|arunachal|andaman|nicobar|lakshadweep/i.test(addrText))
  );

  const activePolicy = { ...policy, isSpecialCategoryState: isSpecial };
  const rate1 = isSpecial ? (policy?.specialStateSubsidyFirstTwoKw || 33000) : (policy?.subsidyFirstTwoKw || 30000);
  const rate2 = isSpecial ? (policy?.specialStateSubsidyNextOneKw || 19800) : (policy?.subsidyNextOneKw || 18000);
  const maxCap = isSpecial ? (policy?.specialStateSubsidyCap || 85800) : (policy?.subsidyCap || 78000);
  const ghsRate = isSpecial ? (policy?.specialStateGhsSubsidyPerKw || 19800) : (policy?.ghsSubsidyPerKw || 18000);

  // Category B: Multi-Bill — Multi-Customer (Multiple Individuals / VNM / GNM in Same Building)
  // Shared Building Cap: Total CFA-supported capacity across all individual residents + common plant cannot exceed 3 kWp × Total Houses (max 500 kWp)
  if (input.meters && Array.isArray(input.meters) && input.meters.length > 1) {
    let metersToUse = input.meters;
    const totalAllocated = metersToUse.reduce((s, m) => s + (Number(m.allocatedKw) || 0), 0);
    if (totalAllocated === 0 && dcCapacityKw > 0) {
      metersToUse = distributeCapacityAcrossMeters(dcCapacityKw, metersToUse, input.allocationStrategy || "proportional");
    }

    const totalHouses = metersToUse.length;
    const sharedBuildingCapKw = Math.min(totalHouses * (policy?.ghsPerFlatCapKw || 3), policy?.ghsSubsidyMaxKw || 500);

    let totalSubsidy = 0;
    const perMeter = metersToUse.map((m) => {
      const allocatedKw = Number(m.allocatedKw) || 0;
      const cat = m.consumerCategory || "LT-I";
      const sub = calculateSingleMeterSubsidy(allocatedKw, cat, activePolicy, {
        numHouses: totalHouses,
        individualResidentCfaKw: input.individualResidentCfaKw || 0,
        isSpecialCategoryState: isSpecial,
      });
      totalSubsidy += sub;
      return {
        id: m.id,
        label: m.label || `Meter ${m.consumerNumber || ""}`,
        consumerNumber: m.consumerNumber || "",
        consumerName: m.consumerName || "",
        sanctionedLoad: Number(m.sanctionedLoad) || 0,
        allocatedKw,
        subsidy: sub,
      };
    });

    const maxBuildingSubsidy = totalHouses * maxCap;
    totalSubsidy = Math.min(totalSubsidy, maxBuildingSubsidy);

    return {
      total: round(totalSubsidy, 0),
      type: "multi_meter",
      perMeter,
      meterBreakdown: perMeter,
      sharedBuildingCapKw,
      isSpecialCategoryState: isSpecial,
    };
  }

  // Single meter flow (backward compatible)
  const cat = String(input.consumerCategory || "LT-I").toUpperCase();
  // Non-residential meters (LT-II, LT-III, HT, LT-AG) strictly receive ₹0 subsidy
  if (cat.startsWith("LT-II") || cat.startsWith("LT-III") || cat.startsWith("HT") || cat.startsWith("LT-AG")) {
    return { total: 0, type: "none" };
  }

  const profile = TARIFF_PROFILES[input.consumerCategory] || TARIFF_PROFILES[cat] || TARIFF_PROFILES["LT-I"];
  let subsidyType = profile.subsidyType || "individual";
  if (subsidyType !== "none" && input.subsidyCategory) {
    subsidyType = input.subsidyCategory;
  }

  if (subsidyType === "none") {
    return { total: 0, type: "none" };
  }

  // Category C: Single Bill — Group Housing Society / RWA / AOA (Common Facilities)
  // Power must strictly serve common facilities (lifts, water pumps, corridor lights, common EV charging). Prohibited from supplying individual residential flats.
  // CFA Rate: Flat ₹18,000 / kWp (Special States: ₹19,800 / kWp).
  // Capacity Cap: min(Installed kWp, (3 kWp × No. of Houses) - Individual Resident CFA kWp, 500 kWp)
  if (subsidyType === "ghs" || cat === "LT-I-GHS" || cat === "GHS") {
    const numFlats = Number(input.numHouses) || Number(input.numFlats) || 100;
    const residentCfaKw = Number(input.individualResidentCfaKw) || 0;
    const maxByFlats = Math.max(0, (numFlats * (policy?.ghsPerFlatCapKw || 3)) - residentCfaKw);
    const maxCapacity = Math.min(policy?.ghsSubsidyMaxKw || 500, maxByFlats);
    const eligibleKw = Math.min(dcCapacityKw, maxCapacity);
    return {
      total: round(eligibleKw * ghsRate, 0),
      type: "ghs",
      eligibleKw,
      maxCapacity,
      ratePerKw: ghsRate,
      isSpecialCategoryState: isSpecial,
    };
  }

  // Category A: Single Bill — Single Customer (Individual Residential)
  // PM Surya Ghar Pro-Rata Slab Formula (MNRE Guidelines 07.06.2024 & MERC Regulations)
  // 0 to 2 kWp (or part thereof): ₹30,000 / kWp
  // > 2 to 3 kWp (or part thereof): ₹18,000 / kWp
  // > 3 kWp: ₹0 additional CFA (Max cap = ₹78,000; Special Category: ₹85,800)
  if (dcCapacityKw <= 2.0) {
    const sub = round(dcCapacityKw * rate1, 0);
    return { total: sub, type: "individual", isSpecialCategoryState: isSpecial };
  } else if (dcCapacityKw <= 3.0) {
    const sub = round((2.0 * rate1) + ((dcCapacityKw - 2.0) * rate2), 0);
    return { total: sub, type: "individual", isSpecialCategoryState: isSpecial };
  } else {
    return { total: maxCap, type: "individual", isSpecialCategoryState: isSpecial };
  }
}

export function calculateBill(units, tariff = DEFAULT_CONFIG.tariff) {
  const monthlyUnits = Math.max(Number(units) || 0, 0);
  let remaining = monthlyUnits;
  let previousLimit = 0;
  let energyCharge = 0;

  for (const slab of tariff.slabs) {
    if (remaining <= 0) break;

    const slabLimit = Number.isFinite(slab.upto) ? slab.upto : monthlyUnits;
    const slabUnits = Math.min(remaining, slabLimit - previousLimit);
    energyCharge += slabUnits * slab.rate;
    remaining -= slabUnits;
    previousLimit = slabLimit;
  }

  const subtotal = energyCharge + (tariff.fixedCharge || 0);
  const duty = subtotal * ((tariff.electricityDuty || 0) / 100);

  return {
    energyCharge: round(energyCharge, 0),
    fixedCharge: round(tariff.fixedCharge || 0, 0),
    duty: round(duty, 0),
    total: round(subtotal + duty, 0),
  };
}

// ─── Banking / Grid Support Charge Deduction ─────────────────────────────────
// MSEDCL deducts a % of energy INJECTED into the grid (not self-consumed).
// Systems ≤10 kW are fully exempt. LT >10kW = 12%, HT >10kW = 7.5%.
export function calculateBankingDeduction(systemCapacityKw, monthlyGen, selfConsumedUnits, input = {}) {
  const profile = TARIFF_PROFILES[input.consumerCategory] || TARIFF_PROFILES["LT-I"];
  const injected = Math.max(monthlyGen - selfConsumedUnits, 0);
  if (injected <= 0) return { deductedUnits: 0, usableInjected: injected };

  if (systemCapacityKw <= (profile.bankingExemptUptoKw || 10)) {
    return { deductedUnits: 0, usableInjected: injected };
  }

  const pct = profile.connectionType === "HT"
    ? (profile.bankingChargePctHT || 7.5) / 100
    : (profile.bankingChargePctLT || 12) / 100;

  const deducted = round(injected * pct, 0);
  return { deductedUnits: deducted, usableInjected: round(injected - deducted, 0) };
}

// ─── Time-of-Day (ToD) Savings ───────────────────────────────────────────────
// Solar generates during 09:00–17:00 (daytime). Some categories get a rebate
// on energy consumed in this window, and all non-residential pay a penalty
// for 17:00–24:00 (peak). Battery can avoid peak penalty.
export function calculateTodSavings(offsetUnits, energyChargePerUnit, input = {}) {
  const profile = TARIFF_PROFILES[input.consumerCategory] || TARIFF_PROFILES["LT-I"];
  let daytimeRebate = 0;
  let peakPenaltyAvoided = 0;

  // Daytime rebate on behind-the-meter consumption during solar hours
  // Assume ~60% of offset is self-consumed during 09:00–17:00
  const selfConsumedDaytime = offsetUnits * 0.6;

  if (profile.todRebatePerUnit > 0) {
    daytimeRebate = round(selfConsumedDaytime * profile.todRebatePerUnit, 0);
  } else if (profile.todRebatePct) {
    // C&I: percentage of energy charge, averaged summer/winter
    const avgPct = ((profile.todRebatePct.summer || 0) + (profile.todRebatePct.winter || 0)) / 2 / 100;
    daytimeRebate = round(selfConsumedDaytime * energyChargePerUnit * avgPct, 0);
  }

  // Peak penalty avoidance: battery can discharge 17:00–24:00
  // Only relevant for categories with todPeakPenaltyPct > 0 and systems WITH a battery
  const hasBattery = input.hasBattery !== undefined ? Boolean(input.hasBattery) : Boolean(input.backupNeeded && !input.noBattery);
  if (profile.todPeakPenaltyPct > 0 && hasBattery) {
    const peakUsagePct = (input.peakHourUsagePct || 30) / 100;
    const peakUnits = input.monthlyUnits * peakUsagePct;
    const batteryCanCover = Math.min(peakUnits, offsetUnits * 0.3); // battery covers ~30% of gen
    peakPenaltyAvoided = round(batteryCanCover * energyChargePerUnit * (profile.todPeakPenaltyPct / 100), 0);
  }

  return { daytimeRebate, peakPenaltyAvoided, totalTod: daytimeRebate + peakPenaltyAvoided };
}

// ─── Power Factor Incentive ──────────────────────────────────────────────────
// HT & LT >20kW billed in kVAh. Smart inverters improve PF → 0.5–3.5% discount.
export function calculatePfIncentive(currentPf, improvedPf, energyCharge, input = {}) {
  const profile = TARIFF_PROFILES[input.consumerCategory] || TARIFF_PROFILES["LT-I"];
  if (!profile.pfIncentiveApplicable) return 0;
  if (!currentPf || currentPf >= 0.95) return 0;

  // Incentive tiers: PF 0.95–0.97 = 0.5%, 0.97–0.99 = 1.5%, 0.99–1.0 = 3.5%
  const targetPf = Math.min(improvedPf || 0.97, 1.0);
  let incentivePct = 0;
  if (targetPf >= 0.99) incentivePct = 3.5;
  else if (targetPf >= 0.97) incentivePct = 1.5;
  else if (targetPf >= 0.95) incentivePct = 0.5;

  return round(energyCharge * (incentivePct / 100), 0);
}

// ─── Prompt Payment Discount ─────────────────────────────────────────────────
// 1% of monthly bill (excluding taxes/duties) if paid within 7 days.
export function calculatePromptPayDiscount(energyCharge, fixedCharge) {
  return round((energyCharge + fixedCharge) * 0.01, 0);
}

export function recommendCapacity(input, config = DEFAULT_CONFIG) {
  const performanceFactor = calculatePerformanceFactor(config.performance, input);
  const monthlyGenerationPerKw =
    config.performance.dailyGenerationPerKw * 30 * performanceFactor;

  let targetUnits = input.monthlyUnits;
  if (input.optimizationStrategy === "summer_proof") {
    // Size for the absolute peak month, assuming 30% higher if no exact history exists
    targetUnits = input.extractedPeakUnits || (input.monthlyUnits * 1.3);
  }

  const byConsumption =
    monthlyGenerationPerKw > 0 ? targetUnits / monthlyGenerationPerKw : 0;
  const panelWp = config.performance?.panelWp || 550;
  const panelAreaSqft = (1.123 * 2.279) * 10.7639; // Fixed 1123x2279 mm panel
  const areaPerPanelWithBuffer = panelAreaSqft * 1.5;
  const byArea =
    input.roofArea > 0
      ? Math.floor(input.roofArea / areaPerPanelWithBuffer) * (panelWp / 1000)
      : 0;
  const byLoad = input.sanctionedLoad > 0 ? input.sanctionedLoad : Infinity;

  // BUG #1 FIX: Only include constraints that are actively set (> 0).
  // Previously, a blank roofArea (0) would force the recommendation to 0,
  // then Math.max(1, ...) would snap it to 1 kWp regardless of consumption.
  const candidates = [];
  if (byConsumption > 0) candidates.push(byConsumption);
  if (byArea > 0) candidates.push(byArea);
  if (Number.isFinite(byLoad) && byLoad > 0) candidates.push(byLoad);

  const recommended = candidates.length > 0 ? Math.min(...candidates) : 0;
  const rounded = recommended > 0 ? Math.max(0.5, Math.floor(recommended * 10) / 10) : 0;

  return {
    dcCapacityKw: round(rounded, 1),
    byConsumptionKw: round(byConsumption, 1),
    byAreaKw: byArea > 0 ? round(byArea, 1) : null,
    byLoadKw: Number.isFinite(byLoad) ? round(byLoad, 1) : null,
    performanceFactor,
  };
}

function isDcrPanelType(panelType) {
  const pLower = typeof panelType === "string" ? panelType.toLowerCase() : "";
  return Boolean(
    pLower &&
    !pLower.includes("nondcr") &&
    !pLower.includes("non_dcr") &&
    (pLower.startsWith("dcr") || pLower.includes("_dcr"))
  );
}

function getPanelRate(panelType, pricing, inputPanelType = null, selectedPanelCategory = "C") {
  const optionIsDcr = isDcrPanelType(panelType);
  if (
    pricing &&
    pricing.panelRate !== undefined &&
    pricing.panelRate !== null &&
    !isNaN(pricing.panelRate) &&
    Number(pricing.panelRate) > 0
  ) {
    // Only apply panelRate override if it matches the panel family selected in inputs (or no input family given)
    if (!inputPanelType || isDcrPanelType(inputPanelType) === optionIsDcr) {
      return Number(pricing.panelRate);
    }
  }
  return getPanelTierRate(selectedPanelCategory, optionIsDcr, pricing);
}

export function findInverterForCapacity(capacityKw, connectionPhase = "1-phase", priceTier = "price1", inverterModelOverride = "") {
  const reqKw = Number(capacityKw) || 0;
  const tier = priceTier === "price2" ? "price2" : "price1";

  const overrideKey = String(inverterModelOverride || "").trim();
  if (overrideKey && overrideKey.toLowerCase() !== "auto") {
    const exact = INVERTER_PRICE_CATALOG.find(
      (it) => it.id === overrideKey || it.label.toLowerCase() === overrideKey.toLowerCase()
    );
    if (exact) {
      return {
        cost: exact[tier],
        modelName: exact.label,
        ratingKw: exact.capacityKw,
        phase: exact.phase,
        type: exact.type || "string",
        quantity: 1,
        priceTier: tier,
        items: [{ ...exact, quantity: 1, cost: exact[tier] }],
      };
    }
  }

  if (reqKw <= 0) {
    return {
      cost: 0,
      modelName: "None",
      ratingKw: 0,
      phase: connectionPhase || "1-phase",
      quantity: 0,
      priceTier: tier,
      items: [],
    };
  }

  const isThreePhase = connectionPhase === "3-phase" || reqKw > 5.0;
  const targetPhase = isThreePhase ? "3-phase" : "1-phase";

  const effectiveReqKw = reqKw - Math.min(0.5, reqKw * 0.05);

  if (targetPhase === "1-phase") {
    const singleCatalog = INVERTER_PRICE_CATALOG
      .filter((it) => it.phase === "1-phase")
      .sort((a, b) => a.capacityKw - b.capacityKw || (a.type === "micro" ? 1 : -1));

    const match = singleCatalog.find((it) => it.capacityKw >= effectiveReqKw) || singleCatalog[singleCatalog.length - 1];
    return {
      cost: match[tier],
      modelName: match.label,
      ratingKw: match.capacityKw,
      phase: "1-phase",
      quantity: 1,
      priceTier: tier,
      items: [{ ...match, quantity: 1, cost: match[tier] }],
    };
  } else {
    const threeCatalog = INVERTER_PRICE_CATALOG
      .filter((it) => it.phase === "3-phase")
      .sort((a, b) => a.capacityKw - b.capacityKw);

    if (reqKw <= 136.0) {
      const match = threeCatalog.find((it) => it.capacityKw >= effectiveReqKw) || threeCatalog[threeCatalog.length - 1];
      return {
        cost: match[tier],
        modelName: match.label,
        ratingKw: match.capacityKw,
        phase: "3-phase",
        quantity: 1,
        priceTier: tier,
        items: [{ ...match, quantity: 1, cost: match[tier] }],
      };
    } else {
      // Large commercial/group systems > 136 kW: combine units of 136 kW plus smallest inverter covering remainder
      let remaining = reqKw;
      const selected = [];
      const topModel = threeCatalog[threeCatalog.length - 1]; // 136 kW

      const count136 = Math.floor(remaining / topModel.capacityKw);
      if (count136 > 0) {
        selected.push({
          ...topModel,
          quantity: count136,
          cost: count136 * topModel[tier],
        });
        remaining = round(remaining - count136 * topModel.capacityKw, 2);
      }

      if (remaining > 0) {
        const matchRemainder = threeCatalog.find((it) => it.capacityKw >= remaining) || topModel;
        const existingIdx = selected.findIndex((it) => it.capacityKw === matchRemainder.capacityKw);
        if (existingIdx !== -1) {
          selected[existingIdx].quantity += 1;
          selected[existingIdx].cost += matchRemainder[tier];
        } else {
          selected.push({
            ...matchRemainder,
            quantity: 1,
            cost: matchRemainder[tier],
          });
        }
      }

      const totalCost = selected.reduce((sum, it) => sum + it.cost, 0);
      const totalRating = round(selected.reduce((sum, it) => sum + it.capacityKw * it.quantity, 0), 1);
      const modelName = selected
        .map((it) => (it.quantity > 1 ? `${it.quantity} × ${it.label}` : it.label))
        .join(" + ");

      return {
        cost: totalCost,
        modelName,
        ratingKw: totalRating,
        phase: "3-phase",
        quantity: selected.reduce((sum, it) => sum + it.quantity, 0),
        priceTier: tier,
        items: selected,
      };
    }
  }
}

export function getInverterCost(capacityKw, connectionPhase = "1-phase", priceTier = "price1") {
  return findInverterForCapacity(capacityKw, connectionPhase, priceTier).cost;
}

export function getInverterRate(systemType, capacityKw, connectionPhase = "1-phase", priceTier = "price1") {
  const inv = findInverterForCapacity(capacityKw, connectionPhase, priceTier);
  const capW = (Number(capacityKw) || 1) * 1000;
  return round(inv.cost / capW, 2);
}

function getProtectionCost(capacityKw) {
  if (capacityKw <= 0) return 0;
  if (capacityKw <= 3) return 10000;
  if (capacityKw <= 5) return 15000;
  if (capacityKw <= 10) return 25000;
  if (capacityKw <= 20) return 55000;
  if (capacityKw <= 50) return 120000;
  return 200000;
}

function getBatteryCapacityKwh(systemType, dcCapacityKw, input, performance) {
  if (input.batteryOverride > 0) return input.batteryOverride;

  // FIX C5: Semi-hybrid always gets its fixed battery, regardless of backupNeeded checkbox
  if (systemType === "ongrid") return 0;
  if (systemType === "ongrid_basic_backup") return 1.28;
  if (systemType === "ongrid_standard_backup") return 2.56;
  
  // For hybrid/offgrid, backupNeeded must be checked
  if (!input.backupNeeded) return 0;
  
  const dod = clamp(performance.batteryDod || 90, 1, 100) / 100;
  const efficiency = clamp(performance.inverterEfficiency || 92, 1, 100) / 100;

  // FIX C2: Scale backup load proportionally to PV capacity
  // Use user-defined percentage, defaulting to 50%
  const loadPercent = (input.backupLoadPercent || 50) / 100;
  const effectiveBackupLoad = dcCapacityKw * loadPercent;
  const effectiveBackupHours = input.backupHours || 2;

  const required = (effectiveBackupLoad * effectiveBackupHours) / (dod * efficiency);
    
  const batteryModuleKwh = 5.12; // 51.2V 100Ah
  const modulesNeeded = Math.max(1, Math.ceil(required / batteryModuleKwh));
  return round(modulesNeeded * batteryModuleKwh, 2);
}

export function calculateLifetimeSavings(annualSavings, config) {
  let total = 0;
  const degradation = clamp(config.performance.degradationRate || 0, 0, 10) / 100;
  const escalation = clamp(config.tariff.tariffEscalation || 0, 0, 20) / 100;

  for (let year = 0; year < 25; year += 1) {
    const generationFactor = (1 - degradation) ** year;
    const tariffFactor = (1 + escalation) ** year;
    total += annualSavings * generationFactor * tariffFactor;
  }

  return round(total, 0);
}

export function calculateSystemOption(systemType, panelType, input, config = DEFAULT_CONFIG) {
  const sizing = recommendCapacity(input, config);
  let dcCapacityKw = input.capacityOverride > 0 ? input.capacityOverride : sizing.dcCapacityKw;
  
  // Recalculate to actual installed capacity (multiple of panelWp)
  const panelWp = config.performance.panelWp || 550;
  const numPanels = Math.ceil(Math.round(dcCapacityKw * 1000) / panelWp);
  dcCapacityKw = round((numPanels * panelWp) / 1000, 2);

  const dcCapacityWp = dcCapacityKw * 1000;

  // On-grid inverter capacity defaults to 1:1 match with recommended solar capacity (dcCapacityKw).
  // For hybrid/offgrid, apply DC:AC clipping ratio and minimum backup load requirements.
  const dcToAcRatio = 1.2;
  let inverterCapacityKw =
    input.inverterOverride > 0
      ? input.inverterOverride
      : (systemType.startsWith("ongrid")
          ? dcCapacityKw
          : Math.max(
              round(dcCapacityKw / dcToAcRatio, 1),
              dcCapacityKw * ((input.backupLoadPercent || 50) / 100)
            )
        );
  const inverterCapacityW = inverterCapacityKw * 1000;
  // FIX C2: Pass dcCapacityKw so battery can scale with PV capacity
  const batteryCapacityKwh = getBatteryCapacityKwh(systemType, dcCapacityKw, input, config.performance);
  const batteryCapacityWh = batteryCapacityKwh * 1000;

  const performanceFactor = calculatePerformanceFactor(config.performance, input);
  let monthlyGeneration = round(
    dcCapacityKw * config.performance.dailyGenerationPerKw * 30 * performanceFactor,
    0,
  );

  // Battery round-trip efficiency loss for hybrid/offgrid
  if (systemType.startsWith("hybrid") || systemType === "offgrid") {
    const batteryRoundTrip = (clamp(config.performance.batteryDod || 90, 1, 100) / 100)
      * (clamp(config.performance.inverterEfficiency || 92, 1, 100) / 100);
    const batteryFraction = 0.5;
    const effectiveGenFactor = (1 - batteryFraction) + batteryFraction * batteryRoundTrip;
    monthlyGeneration = round(monthlyGeneration * effectiveGenFactor, 0);
  }

  // Self-consumption estimate — configurable via slider (default 60%)
  const selfConsumptionRatio = clamp((config.performance.selfConsumptionPct || 60), 10, 95) / 100;
  const selfConsumedEstimate = Math.min(monthlyGeneration, input.monthlyUnits * selfConsumptionRatio);
  const banking = calculateBankingDeduction(dcCapacityKw, monthlyGeneration, selfConsumedEstimate, input);
  const usableGeneration = selfConsumedEstimate + banking.usableInjected;
  const offsetUnits = Math.min(usableGeneration, input.monthlyUnits);
  const dailyGeneration = round(monthlyGeneration / 30, 1);

  // Bill calculation
  const modelCurrentBill = calculateBill(input.monthlyUnits, config.tariff);
  const postSolarBill = calculateBill(Math.max(input.monthlyUnits - offsetUnits, 0), config.tariff);

  const userBillForEnergy = input.monthlyBill > 0
    ? Math.max(input.monthlyBill - (config.tariff.fixedCharge || 0), 0)
    : modelCurrentBill.energyCharge;
  const dutyRate = (config.tariff.electricityDuty || 0) / 100;
  const energyOnlyBill = userBillForEnergy / (1 + dutyRate);
  const effectiveTariff = input.monthlyUnits > 0 ? energyOnlyBill / input.monthlyUnits : 0;

  const modelVariableBill = Math.max(modelCurrentBill.total - (config.tariff.fixedCharge || 0), 0);
  const actualOffsettableBill = input.monthlyBill > 0
    ? Math.max(input.monthlyBill - (config.tariff.fixedCharge || 0), 0)
    : modelVariableBill;
  const slabSavings = Math.max(modelCurrentBill.total - postSolarBill.total, 0);

  let baseSavings;
  if (offsetUnits >= input.monthlyUnits && input.monthlyUnits > 0) {
    baseSavings = actualOffsettableBill;
  } else if (input.savingsMethod === "effective") {
    const energySaved = offsetUnits * effectiveTariff;
    const dutySaved = energySaved * dutyRate;
    baseSavings = Math.min(energySaved + dutySaved, actualOffsettableBill);
  } else if (input.monthlyBill > 0 && modelVariableBill > 0) {
    const slabFraction = slabSavings / modelVariableBill;
    baseSavings = Math.min(round(actualOffsettableBill * slabFraction, 0), actualOffsettableBill);
  } else {
    baseSavings = Math.min(slabSavings, actualOffsettableBill);
  }

  // Category-aware bonus savings
  const avgRate = input.monthlyUnits > 0 ? modelCurrentBill.energyCharge / input.monthlyUnits : 0;
  const hasBattery = batteryCapacityKwh > 0;
  const todSavings = calculateTodSavings(offsetUnits, avgRate, { ...input, hasBattery });
  const pfIncentive = calculatePfIncentive(input.currentPf, input.improvedPf, modelCurrentBill.energyCharge, input);
  const promptPayPreSolar = calculatePromptPayDiscount(modelCurrentBill.energyCharge, modelCurrentBill.fixedCharge);
  const promptPayPostSolar = calculatePromptPayDiscount(postSolarBill.energyCharge, postSolarBill.fixedCharge);
  const promptPay = Math.max(promptPayPreSolar - promptPayPostSolar, 0);

  // Current Bill Breakdown: prioritize OCR extracted charges, then manual bill reconciliation, then model bill
  let currentBillBreakdown;
  const todPenalty = round(hasBattery ? todSavings.peakPenaltyAvoided : 0, 0);

  if (input.charges && Array.isArray(input.charges) && input.charges.length > 0) {
    const items = input.charges.map(c => {
      let label = (c.label || "Charge").trim();
      if (/demand/i.test(label) && !/fixed/i.test(label)) {
        label = label.replace(/demand\s*charges/i, "Fixed Charges").replace(/demand/i, "Fixed");
      }
      return {
        label,
        amount: round(Number(c.amount) || 0, 0),
      };
    });
    const totalCharges = round(items.reduce((s, c) => s + c.amount, 0), 0);
    const fixedItem = items.find(c => /fixed|demand|स्थिर/i.test(c.label));
    const fixedVal = fixedItem ? fixedItem.amount : round(config.tariff.fixedCharge || 130, 0);
    const dutyItem = items.find(c => /duty|tax|शुल्क|कर/i.test(c.label));
    const dutyVal = dutyItem ? dutyItem.amount : 0;
    const wheelingItem = items.find(c => /wheeling|वहन/i.test(c.label));
    const wheelingVal = wheelingItem ? wheelingItem.amount : 0;
    const facItem = items.find(c => /fac|fuel|इंधन/i.test(c.label));
    const facVal = facItem ? facItem.amount : 0;
    const energyItems = items.filter(c => c !== fixedItem && c !== dutyItem && c !== wheelingItem && c !== facItem);
    const energyVal = energyItems.reduce((s, c) => s + c.amount, 0);

    const totalBill = input.monthlyBill > 0 ? round(input.monthlyBill, 0) : totalCharges;

    currentBillBreakdown = {
      items,
      fixedCharge: fixedVal,
      energyCharge: energyVal,
      wheelingCharge: wheelingVal,
      facCharge: facVal,
      wheelingFac: wheelingVal + facVal,
      duty: dutyVal,
      todPenalty,
      total: totalBill,
    };
  } else if ((input.billFixedCharges !== undefined && input.billFixedCharges !== null && input.billFixedCharges !== "") ||
             (input.billEnergyCharges !== undefined && input.billEnergyCharges !== null && input.billEnergyCharges !== "") ||
             (input.billElectricityDuty !== undefined && input.billElectricityDuty !== null && input.billElectricityDuty !== "")) {
    const fixedCharge = Number(input.billFixedCharges) >= 0 ? round(Number(input.billFixedCharges), 0) : round(config.tariff.fixedCharge || 130, 0);
    const energyCharge = Number(input.billEnergyCharges) >= 0 ? round(Number(input.billEnergyCharges), 0) : 0;
    const duty = Number(input.billElectricityDuty) >= 0 ? round(Number(input.billElectricityDuty), 0) : 0;
    const wheelingCharge = 0;
    const facCharge = 0;
    const totalBill = input.monthlyBill > 0 ? round(input.monthlyBill, 0) : (fixedCharge + energyCharge + duty);

    currentBillBreakdown = {
      fixedCharge,
      energyCharge,
      wheelingCharge,
      facCharge,
      wheelingFac: 0,
      duty,
      todPenalty,
      total: totalBill,
    };
  } else if (input.monthlyBill > 0) {
    const fixedCharge = round(config.tariff.fixedCharge || 130, 0);
    const totalBill = round(input.monthlyBill, 0);
    const dutyRateVal = (config.tariff.electricityDuty || 16) / 100;
    const actualVariableBill = Math.max(totalBill - fixedCharge, 0);
    const preDutyVariable = dutyRateVal > 0 ? round(actualVariableBill / (1 + dutyRateVal), 0) : actualVariableBill;
    const slabEnergy = round(modelCurrentBill.energyCharge || 0, 0);

    let energyCharge = 0;
    let wheelingCharge = 0;
    if (preDutyVariable >= slabEnergy) {
      energyCharge = slabEnergy;
      wheelingCharge = round(preDutyVariable - slabEnergy, 0);
    } else {
      energyCharge = round(preDutyVariable, 0);
      wheelingCharge = 0;
    }
    const facCharge = 0;
    // Exactly balance duty so: fixedCharge + energyCharge + wheelingCharge + facCharge + duty === totalBill
    const duty = Math.max(0, totalBill - fixedCharge - energyCharge - wheelingCharge - facCharge);

    currentBillBreakdown = {
      fixedCharge,
      energyCharge,
      wheelingCharge,
      facCharge,
      wheelingFac: wheelingCharge + facCharge,
      duty,
      todPenalty,
      total: totalBill,
    };
  } else {
    const fixedCharge = round(modelCurrentBill.fixedCharge || 130, 0);
    const energyCharge = round(modelCurrentBill.energyCharge || 0, 0);
    const wheelingCharge = round((input.monthlyUnits || 0) * (config.tariff.wheelingCharge || 1.60), 0);
    const facCharge = 0;
    const duty = round(modelCurrentBill.duty || 0, 0);
    const total = fixedCharge + energyCharge + wheelingCharge + facCharge + duty;

    currentBillBreakdown = {
      fixedCharge,
      energyCharge,
      wheelingCharge,
      facCharge,
      wheelingFac: wheelingCharge + facCharge,
      duty,
      todPenalty,
      total,
    };
  }

  // Cost breakup
  const pricing = config.pricing;
  const selectedPanelCategory = normalizePanelCategory(input?.selectedPanelCategory || config?.selectedPanelCategory || "C");
  const appliedPanelRate = getPanelRate(panelType, pricing, input?.panelType, selectedPanelCategory);
  const panelCost = dcCapacityWp * appliedPanelRate;
  const structureRate = (pricing.structureRates && pricing.structureRates[input.structureType] !== undefined)
    ? pricing.structureRates[input.structureType]
    : 5.3;
  const structureCost = dcCapacityWp * structureRate;

  const isMultiMeter = input.meters && Array.isArray(input.meters) && input.meters.length > 1;
  let inverterSelection;
  let inverterCost = 0;

  if (isMultiMeter) {
    // Multi-bill mode: Separate inverter for separate flats/meters
    let metersToUse = input.meters;
    const totalAllocated = metersToUse.reduce((s, m) => s + (Number(m.allocatedKw) || 0), 0);
    if (totalAllocated === 0 && dcCapacityKw > 0) {
      metersToUse = distributeCapacityAcrossMeters(dcCapacityKw, metersToUse, input.allocationStrategy || "proportional");
    }

    const meterInverterDetails = metersToUse.map((m) => {
      const kw = Number(m.allocatedKw) || 0;
      const ph = m.phase || m.connectionPhase || (kw > 5.0 ? "3-phase" : "1-phase");
      const inv = findInverterForCapacity(kw, ph, pricing.inverterPriceTier || "price1", m.inverterOverride);
      return {
        id: m.id,
        label: m.label || `Flat ${m.consumerNumber || ""}`,
        allocatedKw: kw,
        inverter: inv,
      };
    });

    inverterCost = meterInverterDetails.reduce((sum, it) => sum + (it.inverter?.cost || 0), 0);

    const groupedModels = {};
    meterInverterDetails.forEach((it) => {
      const name = it.inverter?.modelName || "Inverter";
      if (!groupedModels[name]) {
        groupedModels[name] = {
          modelName: name,
          label: name,
          ratingKw: it.inverter?.ratingKw || 0,
          phase: it.inverter?.phase || "1-phase",
          count: 0,
          unitCost: it.inverter?.cost || 0,
          totalCost: 0,
        };
      }
      groupedModels[name].count += (it.inverter?.quantity || 1);
      groupedModels[name].totalCost += (it.inverter?.cost || 0);
    });

    const modelNameParts = Object.values(groupedModels).map((g) =>
      g.count > 1 ? `${g.count} × ${g.label}` : g.label
    );

    const totalInvRating = round(meterInverterDetails.reduce((sum, it) => sum + (it.inverter?.ratingKw || it.allocatedKw || 0), 0), 1);
    const totalInvQty = meterInverterDetails.reduce((sum, it) => sum + (it.inverter?.quantity || 1), 0);

    inverterSelection = {
      cost: inverterCost,
      modelName: modelNameParts.length > 0 ? `Separate Flat Inverters: ${modelNameParts.join(" + ")}` : "Separate Flat Inverters",
      ratingKw: totalInvRating,
      phase: meterInverterDetails.some((it) => it.inverter?.phase === "3-phase") ? "Multi (1-Ph & 3-Ph)" : "1-phase",
      quantity: totalInvQty,
      priceTier: pricing.inverterPriceTier || "price1",
      perMeterInverters: meterInverterDetails,
      items: Object.values(groupedModels),
      isSeparateFlatInverters: true,
    };
  } else {
    inverterSelection = findInverterForCapacity(
      inverterCapacityKw,
      input.connectionPhase,
      pricing.inverterPriceTier || "price1",
      input.inverterModelOverride
    );
    inverterCost = inverterSelection.cost;
    if (input.inverterModelOverride && input.inverterModelOverride !== "auto" && inverterSelection.ratingKw > 0) {
      inverterCapacityKw = inverterSelection.ratingKw;
    }
  }
  let batteryCost = batteryCapacityWh * pricing.batteryRatePerWh;
  let backupInverterCost = 0;
  if (batteryCapacityWh > 0) {
    if (systemType === "ongrid_basic_backup") {
      backupInverterCost = 10000;
      batteryCost = 20000;
    }
    if (systemType === "ongrid_standard_backup") {
      backupInverterCost = 15000;
      batteryCost = 35000;
    }
  }
  const wiringRate = pricing.wiringRatePerW !== undefined && pricing.wiringRatePerW !== null && !isNaN(pricing.wiringRatePerW)
    ? Number(pricing.wiringRatePerW)
    : 0;
  const wiringCost = dcCapacityWp * wiringRate;

  // Optional AC & DC Solar Cabling cost (toggled from Financials & Savings)
  const includeCabling = Boolean(input.includeCabling);
  const acCableRate = pricing.acCableRatePerM !== undefined && pricing.acCableRatePerM !== null && !isNaN(pricing.acCableRatePerM)
    ? Number(pricing.acCableRatePerM)
    : 131;
  const dcRedCableRate = pricing.dcRedCableRatePerM !== undefined && pricing.dcRedCableRatePerM !== null && !isNaN(pricing.dcRedCableRatePerM)
    ? Number(pricing.dcRedCableRatePerM)
    : 59;
  const dcBlackCableRate = pricing.dcBlackCableRatePerM !== undefined && pricing.dcBlackCableRatePerM !== null && !isNaN(pricing.dcBlackCableRatePerM)
    ? Number(pricing.dcBlackCableRatePerM)
    : 59;
  const acCableLengthM = includeCabling ? Math.max(0, Number(input.acCableLengthM) || 0) : 0;
  const dcCableLengthM = includeCabling ? Math.max(0, Number(input.dcCableLengthM) || 0) : 0;
  const acCableCost = includeCabling ? round(acCableLengthM * acCableRate, 0) : 0;
  const dcCableCost = includeCabling ? round(dcCableLengthM * (dcRedCableRate + dcBlackCableRate), 0) : 0;
  const cablingCost = acCableCost + dcCableCost;

  const installationCost = dcCapacityWp * (pricing.installationRatePerW !== undefined ? pricing.installationRatePerW : 2.5);
  const safetyAndEarthingCost = pricing.safetyAndEarthingCost !== undefined
    ? pricing.safetyAndEarthingCost
    : (pricing.protectionCost !== undefined ? pricing.protectionCost : getProtectionCost(dcCapacityKw));
  const consultancyCost = dcCapacityWp * (pricing.consultancyRatePerW !== undefined ? pricing.consultancyRatePerW : 1);
  const transportCost = pricing.transportCost !== undefined && pricing.transportCost !== null && !isNaN(pricing.transportCost)
    ? Math.max(0, Number(pricing.transportCost))
    : (DEFAULT_CONFIG.pricing.transportCost ?? 3000);

  const preTaxSubtotal =
    panelCost + structureCost + inverterCost + backupInverterCost + batteryCost +
    safetyAndEarthingCost + wiringCost + cablingCost + installationCost + consultancyCost + transportCost;

  // Contingency on pre-tax component subtotal
  const contingency = preTaxSubtotal * ((pricing.contingencyRate || 0) / 100);
  const costBeforeMargin = round(preTaxSubtotal + contingency, 0);

  // EPC Contractor Margin (default 25% on pre-tax component costs + contingency)
  const marginRate = pricing.marginRate !== undefined ? pricing.marginRate : (input.marginRate !== undefined ? input.marginRate : 25);
  const margin = round(costBeforeMargin * (marginRate / 100), 0);
  const taxableAmount = costBeforeMargin + margin;

  // GST: Supply of Goods (70% @ 5%) + Supply of Services (30% @ 18%) = 8.9% effective on taxable supply value (calculated after margin)
  const goodsShare = 0.70;
  const servicesShare = 0.30;
  const goodsGstRate = 5;
  const servicesGstRate = 18;
  const effectiveGstRate = (goodsShare * goodsGstRate) + (servicesShare * servicesGstRate); // 8.9%
  const gst = round(taxableAmount * (effectiveGstRate / 100), 0);

  const totalPreSubsidy = taxableAmount + gst;
  const subsidyResult = calculateSubsidy(systemType, panelType, dcCapacityKw, input, config.policy);
  const subsidy = subsidyResult.total;
  const netCost = Math.max(totalPreSubsidy - subsidy, 0);

  // Solar Offset & MSEDCL Post-Solar Bill Calculation:
  const offsetFraction = (input.monthlyUnits > 0 && offsetUnits > 0)
    ? Math.min(1, offsetUnits / input.monthlyUnits)
    : (input.monthlyUnits > 0 ? 0 : 1);

  const postSolarFixed = currentBillBreakdown.fixedCharge; // Fixed connection charges remain
  let postSolarEnergy = 0;
  let postSolarWheeling = 0;
  let postSolarFac = 0;
  let postSolarDuty = 0;

  if (offsetFraction >= 1) {
    postSolarEnergy = 0;
    postSolarWheeling = 0;
    postSolarFac = 0;
    postSolarDuty = 0;
  } else {
    postSolarEnergy = round((currentBillBreakdown.energyCharge || 0) * (1 - offsetFraction), 0);
    postSolarWheeling = round((currentBillBreakdown.wheelingCharge || 0) * (1 - offsetFraction), 0);
    postSolarFac = round((currentBillBreakdown.facCharge || 0) * (1 - offsetFraction), 0);
    postSolarDuty = round((currentBillBreakdown.duty || 0) * (1 - offsetFraction), 0);
  }

  const postSolarPayable = postSolarFixed + postSolarEnergy + postSolarWheeling + postSolarFac + postSolarDuty;
  const monthlySavings = Math.max(0, currentBillBreakdown.total - postSolarPayable);
  const annualSavings = monthlySavings * 12;

  const paybackYears = annualSavings > 0 ? netCost / annualSavings : Infinity;
  const roiPercent = netCost > 0 ? (annualSavings / netCost) * 100 : 0;

  const meterBreakdown = subsidyResult.perMeter
    ? subsidyResult.perMeter.map((m) => {
        const origMeter = (input.meters || []).find((x) => x.id === m.id || x.consumerNumber === m.consumerNumber) || {};
        const meterKw = Number(m.allocatedKw) || 0;
        const meterGen = dcCapacityKw > 0 ? round((meterKw / dcCapacityKw) * monthlyGeneration, 0) : 0;
        const meterUnits = Number(origMeter.monthlyUnits) || 0;
        const meterBill = Number(origMeter.monthlyBill) || 0;
        const meterOffset = Math.min(meterGen, meterUnits);
        const meterSavings = meterUnits > 0 ? round((meterOffset / meterUnits) * (meterBill * 0.85), 0) : 0;

        const ph = origMeter.phase || origMeter.connectionPhase || (meterKw > 5.0 ? "3-phase" : "1-phase");
        const flatInv = findInverterForCapacity(meterKw, ph, pricing.inverterPriceTier || "price1", origMeter.inverterOverride);

        return {
          ...m,
          monthlyUnits: meterUnits,
          monthlyBill: meterBill,
          sanctionedLoad: Number(origMeter.sanctionedLoad) || 0,
          monthlyGeneration: meterGen,
          estimatedMonthlySavings: meterSavings,
          phase: ph,
          inverterModel: flatInv.modelName,
          inverterRatingKw: flatInv.ratingKw,
          inverterPhase: flatInv.phase,
          inverterCost: flatInv.cost,
          inverterQuantity: flatInv.quantity || 1,
        };
      })
    : null;

  const energyChargeOffset = (currentBillBreakdown.energyCharge || 0) - postSolarEnergy;
  const wheelingChargeOffset = (currentBillBreakdown.wheelingCharge || 0) - postSolarWheeling;
  const facChargeOffset = (currentBillBreakdown.facCharge || 0) - postSolarFac;
  const dutyOffset = (currentBillBreakdown.duty || 0) - postSolarDuty;
  const wheelingFacOffset = wheelingChargeOffset + facChargeOffset;
  const alignedBaseSavings = energyChargeOffset + wheelingFacOffset + dutyOffset;

  const postSolarBillBreakdown = {
    solarGeneration: monthlyGeneration,
    bankedUnits: Math.max(0, monthlyGeneration - (input.monthlyUnits || 0)),
    fixedCharge: postSolarFixed,
    energyCharge: postSolarEnergy,
    wheelingCharge: postSolarWheeling,
    facCharge: postSolarFac,
    wheelingFac: postSolarWheeling + postSolarFac,
    duty: postSolarDuty,
    netPayable: postSolarPayable,
    monthlySavings,
    annualSavings,
  };

  return {
    systemType,
    panelType,
    panelSpec: input.panelSpec || getPanelSpecificationText(panelType, input.panelSpecCustom, config.performance?.panelWp || config.system?.panelWp, input.panelMake),
    dcCapacityKw: round(dcCapacityKw, 2),
    inverterCapacityKw: round(inverterCapacityKw, 2),
    inverterModel: inverterSelection.modelName,
    inverterRatingKw: inverterSelection.ratingKw,
    inverterPhase: inverterSelection.phase,
    inverterPriceTier: inverterSelection.priceTier,
    inverterSelection,
    batteryCapacityKwh: round(batteryCapacityKwh, 1),
    dailyGeneration,
    monthlyGeneration,
    offsetUnits: round(offsetUnits, 0),
    monthlySavings: round(monthlySavings, 0),
    annualSavings: round(annualSavings, 0),
    lifetimeSavings: calculateLifetimeSavings(annualSavings, config),
    subsidy: round(subsidy, 0),
    subsidyType: subsidyResult.type,
    meterBreakdown,
    totalPreSubsidy: round(totalPreSubsidy, 0),
    netCost: round(netCost, 0),
    paybackYears: Number.isFinite(paybackYears) ? round(paybackYears, 1) : Infinity,
    roiPercent: round(roiPercent, 1),
    sizing,
    currentBillBreakdown,
    postSolarBillBreakdown,
    savingsBreakdown: {
      energyChargeOffset,
      dutyOffset,
      wheelingFacOffset,
      baseSavings: alignedBaseSavings,
      bankingLoss: round(banking.deductedUnits * avgRate, 0),
      todDaytimeRebate: round(todSavings.daytimeRebate || 0, 0),
      todPeakAvoided: round(hasBattery ? (todSavings.peakPenaltyAvoided || 0) : 0, 0),
      pfIncentive: round(pfIncentive || 0, 0),
      promptPayDiscount: round(promptPay || 0, 0),
      netMonthlySavings: monthlySavings,
    },
    costBreakup: {
      panels: round(panelCost, 0),
      appliedPanelRate: round(appliedPanelRate, 2),
      structure: round(structureCost, 0),
      inverter: round(inverterCost, 0),
      backupInverter: round(backupInverterCost, 0),
      battery: round(batteryCost, 0),
      safetyAndEarthing: round(safetyAndEarthingCost, 0),
      wiringExcludingCable: round(wiringCost, 0),
      electricalSafetyAndWiring: round(wiringCost + safetyAndEarthingCost, 0),
      includeCabling,
      acCableLengthM,
      dcCableLengthM,
      acCableRate,
      dcRedCableRate,
      dcBlackCableRate,
      acCableCost,
      dcCableCost,
      cabling: round(cablingCost, 0),
      installation: round(installationCost, 0),
      consultancy: round(consultancyCost, 0),
      transport: round(transportCost, 0),
      contingency: round(contingency, 0),
      preTaxSubtotal: round(preTaxSubtotal, 0),
      costBeforeMargin: round(costBeforeMargin, 0),
      marginRate: round(marginRate, 1),
      margin: round(margin, 0),
      taxableAmount: round(taxableAmount, 0),
      gst: round(gst, 0),
      effectiveGstRate: round(effectiveGstRate, 1),
      baseCostInclGst: round(taxableAmount, 0),
    },
    selectedPanelCategory,
    panelTierOptions: calculatePanelTierOptions({
      dcCapacityWp,
      otherPreTax: preTaxSubtotal - panelCost,
      fixedOtherPreTax: inverterCost + backupInverterCost + batteryCost + safetyAndEarthingCost + cablingCost + transportCost,
      perWpOtherRate: structureRate + wiringRate + (pricing.installationRatePerW !== undefined ? pricing.installationRatePerW : 2.5) + (pricing.consultancyRatePerW !== undefined ? pricing.consultancyRatePerW : 1),
      activePanelWp: config.performance?.panelWp || 550,
      fallbackPanelWp: config.performance?.panelWp || 550,
      subsidy,
      contingencyRate: pricing.contingencyRate || 0,
      marginRate,
      effectiveGstRate,
      isDcr: panelType !== "nonDcr" && panelType !== "mono_bifacial" && panelType !== "topcon_bifacial" && panelType !== "poly",
      selectedTier: selectedPanelCategory,
      pricing,
    }),
    financing: calculateSolarFinancing({
      netCost,
      totalPreSubsidy,
      subsidy,
      monthlyBill: currentBillBreakdown.total,
      monthlySavings,
      lifetimeSavings: calculateLifetimeSavings(annualSavings, config),
      paymentMode: input?.paymentMode || config.financing?.defaultPaymentMode || "upfront",
      loanAmountOverride: input?.loanAmount,
      downPaymentPct: (input?.paymentMode === "loan")
        ? ((input?.loanDownPaymentPct !== undefined && input?.loanDownPaymentPct !== null && !isNaN(input?.loanDownPaymentPct) && Number(input?.loanDownPaymentPct) >= 0)
            ? Number(input?.loanDownPaymentPct)
            : 10)
        : ((input?.loanDownPaymentPct !== undefined && input?.loanDownPaymentPct !== null && !isNaN(input?.loanDownPaymentPct) && Number(input?.loanDownPaymentPct) >= 0)
            ? Number(input?.loanDownPaymentPct)
            : 0),
      downPaymentOverride: input?.loanDownPayment,
      interestRatePct: input?.loanInterestRate ?? config.financing?.defaultInterestRatePct ?? 7,
      loanMonthlyEmiOverride: input?.loanMonthlyEmi,
      loanTenureMonthsOverride: input?.loanTenureMonths,
    }),
  };
}

// Helper: Get valid factor pairs avoiding oblong layouts (1*N or N*1)
function getValidFactorPairs(n) {
  const configs = [];
  for (let rows = 1; rows <= n; rows++) {
    if (n % rows !== 0) continue;
    const cols = n / rows;
    // Skip oblong configurations where rows or cols is 1
    if (rows === 1 || cols === 1) continue;
    configs.push({ rows, cols });
  }
  return configs;
}

export function calculatePanelLayout(dcCapacityKw, availableAreaSqft, config = DEFAULT_CONFIG) {
  const panelWp = config.performance?.panelWp || 550;
  const panelEfficiency = config.performance?.panelEfficiency || 21.5;
  
  // Fixed physical panel dimensions regardless of Wp (standard for modern high-power panels)
  const panelWidthMm = 1123;
  const panelHeightMm = 2279;
  const panelAreaSqm = (panelWidthMm / 1000) * (panelHeightMm / 1000);
  const panelAreaSqft = panelAreaSqm * 10.7639;

  const numPanels = Math.ceil(Math.round(dcCapacityKw * 1000) / panelWp);
  const panelOnlyAreaSqft = round(numPanels * panelAreaSqft, 0);
  const panelOnlyAreaSqm = round(numPanels * panelAreaSqm, 1);

  // Calculate total area required including 1.5x buffer for spacing, walkways, setbacks.
  const requiredAreaSqft = round(numPanels * panelAreaSqft * 1.5, 0);
  const requiredAreaSqm = round(requiredAreaSqft / 10.7639, 1);
  const fitsInArea = availableAreaSqft > 0 ? requiredAreaSqft <= availableAreaSqft : null;

  return {
    panelWidthMm,
    panelHeightMm,
    panelWp,
    numPanels,
    panelOnlyAreaSqft,
    panelOnlyAreaSqm,
    totalAreaSqft: requiredAreaSqft,
    totalAreaSqm: requiredAreaSqm,
    availableAreaSqft: round(availableAreaSqft, 0),
    fitsInArea,
    panelDimensions: `${panelWidthMm} × ${panelHeightMm} mm`,
  };
}

export function getPanelConfigurations(numPanels, config = DEFAULT_CONFIG) {
  const panelWp = config.performance?.panelWp || 550;
  const panelEfficiency = config.performance?.panelEfficiency || 21.5;
  const panelAreaSqm = panelWp / (1000 * (panelEfficiency / 100));
  const widthM = Math.sqrt(panelAreaSqm / 2.03); 
  const heightM = widthM * 2.03;
  const panelWidthMm = Math.round(widthM * 1000);
  const panelHeightMm = Math.round(heightM * 1000);
  
  const configs = [];

  for (let rows = 1; rows <= numPanels; rows++) {
    if (numPanels % rows !== 0) continue;
    const cols = numPanels / rows;
    // Skip oblong configurations (1*N or N*1)
    if (rows === 1 || cols === 1) continue;
    const totalWidthMm = cols * panelWidthMm;
    const totalHeightMm = rows * panelHeightMm;
    configs.push({
      rows,
      cols,
      label: `${rows} × ${cols}`,
      totalWidthMm,
      totalHeightMm,
      totalWidthM: round(totalWidthMm / 1000, 2),
      totalHeightM: round(totalHeightMm / 1000, 2),
    });
  }

  // If no valid configs (e.g., prime numbers), create a balanced fallback
  if (configs.length === 0) {
    const rows = Math.ceil(Math.sqrt(numPanels));
    const cols = Math.ceil(numPanels / rows);
    const totalWidthMm = cols * panelWidthMm;
    const totalHeightMm = rows * panelHeightMm;
    configs.push({
      rows,
      cols,
      label: `${rows} × ${cols}`,
      totalWidthMm,
      totalHeightMm,
      totalWidthM: round(totalWidthMm / 1000, 2),
      totalHeightM: round(totalHeightMm / 1000, 2),
    });
  }

  return configs;
}

export function calculateEstimate(input, config = DEFAULT_CONFIG) {
  // Aggregate multi-meter metrics if present
  if (input.meters && Array.isArray(input.meters) && input.meters.length > 1) {
    const totalUnits = input.meters.reduce((s, m) => s + (Number(m.monthlyUnits) || 0), 0);
    const totalBill = input.meters.reduce((s, m) => s + (Number(m.monthlyBill) || 0), 0);
    const totalLoad = input.meters.reduce((s, m) => s + (Number(m.sanctionedLoad) || 0), 0);
    if (totalUnits > 0) input.monthlyUnits = totalUnits;
    if (totalBill > 0) input.monthlyBill = totalBill;
    if (totalLoad > 0) input.sanctionedLoad = totalLoad;
  }

  const panelType = input.panelType || "dcr";
  let ongridType = "ongrid";
  const isResidential = config.tariff.consumerCategory.startsWith("LT-I");

  if (isResidential) {
    if (input.ongridBackup === "basic") ongridType = "ongrid_basic_backup";
    if (input.ongridBackup === "standard") ongridType = "ongrid_standard_backup";
  }

  const options = [
    calculateSystemOption(ongridType, panelType, input, config),
    calculateSystemOption("hybrid", panelType, input, config),
    calculateSystemOption("offgrid", panelType === "dcr" ? "nonDcr" : panelType, input, config),
  ];

  const recommended = chooseRecommendedOption(options, input.goal);
  const sanctionedStatus = getSanctionedStatus(recommended.dcCapacityKw, input.sanctionedLoad);
  const panelLayout = calculatePanelLayout(recommended.dcCapacityKw, input.roofArea || 0, config);

  return {
    input,
    options,
    recommended,
    sanctionedStatus,
    panelLayout,
  };
}

export function chooseRecommendedOption(options, goal) {
  if (goal === "hybrid") {
    return options.find((option) => option.systemType === "hybrid") || options[0];
  }

  if (goal === "offgrid") {
    return options.find((option) => option.systemType === "offgrid") || options[0];
  }

  // Default to ongrid
  return options.find((option) => option.systemType.startsWith("ongrid")) || options[0];
}

export function getSanctionedStatus(dcCapacityKw, sanctionedLoadKw) {
  if (!sanctionedLoadKw || sanctionedLoadKw <= 0) {
    return {
      level: "review",
      label: "Sanctioned load missing",
      message: "Add sanctioned load for grid feasibility review.",
    };
  }

  if (dcCapacityKw <= sanctionedLoadKw) {
    return {
      level: "ok",
      label: "Within sanctioned load",
      message: "Recommended capacity is within the entered sanctioned load.",
    };
  }

  return {
    level: "warn",
    label: "Load enhancement may be needed",
    message: "Recommended capacity is above the entered sanctioned load.",
  };
}

export { calculateSolarFinancing };

