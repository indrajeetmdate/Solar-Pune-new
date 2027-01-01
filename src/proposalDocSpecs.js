// ==============================================================================
// Proposal Spec & Amount Extractor for Generated Documents
// Single source of truth for DCR Declaration (#7), Vendor Agreement (#10),
// and Commercial Quotation (#13) — supports BOTH:
//   - Multi-Customer Building proposals (exact per-flat specs & amounts)
//   - Single-Customer / Multi-Meter proposals (true gross, subsidy, sizing)
// Handles raw saved Supabase `state_data` (where `estimates` & `buildingData`
// are NOT persisted and must be recomputed via `calculateBuildingLedger` /
// `calculateEstimate`).
// ==============================================================================

import { DEFAULT_CONFIG, PANEL_COST_CATEGORIES } from './config.js';
import {
  calculateEstimate,
  getPanelTierWp,
  normalizePanelCategory,
} from './calculator.js';
import { calculateBuildingLedger } from './multiCustomerManager.js';
import { normalizeFlatKey } from './documentCatalog.js';

function parseStateData(proposalObj) {
  let sData = proposalObj?.stateData || proposalObj?.state_data || null;
  if (typeof sData === 'string') {
    try {
      sData = JSON.parse(sData);
    } catch (_) {
      sData = null;
    }
  }
  return sData && typeof sData === 'object' ? sData : null;
}

function stripFlatPrefix(val) {
  return normalizeFlatKey(String(val || '').replace(/^\s*flat[\s_-]*/i, ''));
}

function isGenericMake(val) {
  const s = String(val || '').trim();
  return !s || /^tier[\s-]*1\b/i.test(s);
}

function resolvePanelMake(candidates = [], selectedCategory = 'C', fallback = 'Sova Solar Ltd.') {
  for (const c of candidates) {
    const trimmed = String(c || '').trim();
    if (!isGenericMake(trimmed)) return trimmed;
  }
  const cat = PANEL_COST_CATEGORIES.find((p) => p.tier === normalizePanelCategory(selectedCategory));
  if (cat?.brands) return cat.brands;
  return fallback;
}

export function extractInverterMake(modelName = '', fallback = 'ENERTECH') {
  const raw = String(modelName || '').trim();
  if (!raw) return fallback;
  // Remove leading count prefixes like "2 × " or "Separate Inverters: "
  const cleaned = raw
    .replace(/^separate\s+inverters?\s*:\s*/i, '')
    .replace(/^\d+\s*[×x]\s*/i, '')
    .trim();
  const firstToken = cleaned.split(/\s+/)[0] || '';
  // Skip tokens that are purely capacity specs like "4Kw", "3.3Kw", "10kw", "30/33KW"
  if (!firstToken || /^\d/.test(firstToken) || /^(single|three|on-grid|ongrid|hybrid|separate|inverter)$/i.test(firstToken)) {
    return fallback;
  }
  return firstToken.replace(/[^a-zA-Z0-9-]/g, '') || fallback;
}

function detectPhaseLabel(phaseRaw = '', modelRaw = '', ratingKw = 0) {
  const combined = `${phaseRaw} ${modelRaw}`.toLowerCase();
  if (combined.includes('3-phase') || combined.includes('3 phase') || combined.includes('three')) {
    return 'Three-Phase';
  }
  if (combined.includes('1-phase') || combined.includes('1 phase') || combined.includes('single')) {
    return 'Single-Phase';
  }
  return Number(ratingKw) > 5 ? 'Three-Phase' : 'Single-Phase';
}

function mergeConfig(savedConfig) {
  if (!savedConfig || typeof savedConfig !== 'object') return DEFAULT_CONFIG;
  return {
    ...DEFAULT_CONFIG,
    ...savedConfig,
    pricing: { ...DEFAULT_CONFIG.pricing, ...(savedConfig.pricing || {}) },
    performance: { ...DEFAULT_CONFIG.performance, ...(savedConfig.performance || {}) },
    tariff: { ...DEFAULT_CONFIG.tariff, ...(savedConfig.tariff || {}) },
    policy: { ...DEFAULT_CONFIG.policy, ...(savedConfig.policy || {}) },
    financing: { ...DEFAULT_CONFIG.financing, ...(savedConfig.financing || {}) },
  };
}

function formatInrShort(n) {
  return Math.max(0, Math.round(Number(n) || 0)).toLocaleString('en-IN');
}

function matchFlatIndex(flatLedger = [], rawFlats = [], flatKey = 'MAIN', activeFlat = null) {
  if (!Array.isArray(flatLedger) || flatLedger.length === 0) return -1;
  const targetNorm = normalizeFlatKey(flatKey || 'MAIN');
  const targetStripped = stripFlatPrefix(flatKey || 'MAIN');
  const labelStripped = activeFlat?.flatLabel ? stripFlatPrefix(activeFlat.flatLabel) : '';

  if (targetNorm && targetNorm !== 'MAIN') {
    for (let i = 0; i < flatLedger.length; i += 1) {
      const f = flatLedger[i] || {};
      const r = rawFlats[i] || {};
      const candidates = [
        f.flatNo,
        f.flat_no,
        r.flatNo,
        r.flat_no,
        `Flat ${f.flatNo || i + 1}`,
        String(i + 1),
      ];
      for (const cand of candidates) {
        if (!cand && cand !== 0) continue;
        if (normalizeFlatKey(cand) === targetNorm) return i;
        if (targetStripped && stripFlatPrefix(cand) === targetStripped) return i;
      }
    }
    if (labelStripped) {
      for (let i = 0; i < flatLedger.length; i += 1) {
        const f = flatLedger[i] || {};
        if (stripFlatPrefix(f.flatNo || f.flat_no || '') === labelStripped) return i;
      }
    }
  }

  // If single-flat building or explicit MAIN fallback with 1 flat
  if (flatLedger.length === 1) return 0;
  return -1;
}

/**
 * Extracts exact system specifications, customer/flat metadata, and financials
 * from a saved proposal (including multi-building per-flat values).
 */
export function extractProposalSpecsForDocument({
  lead = {},
  proposalObj = null,
  flatKey = 'MAIN',
  activeFlat = null,
  isSubsidyOverride = null,
} = {}) {
  const sData = parseStateData(proposalObj);
  const cfg = mergeConfig(sData?.config);
  const fv = sData?.formValues || {};
  const inp = sData?.input || {};
  const bc = sData?.buildingConfig || sData?.state?.buildingConfig || {};
  const selectedCat = normalizePanelCategory(
    bc.selectedPanelCategory ||
    sData?.sizing?.selectedPanelCategory ||
    sData?.state?.selectedPanelCategory ||
    fv.selectedPanelCategory ||
    inp.selectedPanelCategory ||
    'C'
  );
  const fallbackPanelWp = Number(fv.panelWp || inp.panelWp || cfg.performance?.panelWp) || getPanelTierWp(selectedCat, cfg.pricing, 550);

  const defaultCustomerName = String(
    activeFlat?.customerName || lead?.customer_name || inp.customerName || fv.customerName || ''
  ).trim();
  const defaultAddress = String(
    lead?.customer_address || inp.customerAddress || sData?.reportDisplay?.customerAddress || 'Pune, Maharashtra'
  ).trim();
  const defaultConsumerNo = String(
    activeFlat?.consumerNumber || inp.consumerNumber || inp.consumerNo || fv.consumerNumber || sData?.extractedBill?.consumerNo || ''
  ).trim();
  const rawSubOverride = typeof isSubsidyOverride === 'boolean'
    ? isSubsidyOverride
    : (typeof activeFlat?.isSubsidy === 'boolean' ? activeFlat.isSubsidy : null);

  // ---------------------------------------------------------------------------
  // CASE 1: Multi-Customer Building Proposal (per-flat exact values)
  // ---------------------------------------------------------------------------
  const isDefaultDemoFlats = (flats) => {
    if (!Array.isArray(flats) || flats.length !== 4) return false;
    const names = flats.map((f) => String(f?.customerName || f?.name || f?.residentName || '').trim().toLowerCase());
    return (
      names[0] === 'rahul sharma' &&
      names[1] === 'priya deshmukh' &&
      names[2] === 'amit kulkarni' &&
      names[3] === 'sunita patil'
    );
  };
  const explicitMode = String(sData?.proposalMode || sData?.state?.proposalMode || '').trim().toLowerCase();
  const isExplicitSingle = explicitMode === 'single';
  const rawBuildingFlats = Array.isArray(sData?.buildingFlats)
    ? sData.buildingFlats
    : (Array.isArray(sData?.state?.buildingFlats) ? sData.state.buildingFlats : []);
  const precomputedBldg = sData?.buildingData?.flatLedger?.length
    ? sData.buildingData
    : (sData?.state?.buildingData?.flatLedger?.length ? sData.state.buildingData : null);
  const isMultiBuilding = !isExplicitSingle && Boolean(
    (precomputedBldg && (explicitMode === 'multi_building' || !isDefaultDemoFlats(precomputedBldg.flatLedger))) ||
    explicitMode === 'multi_building' ||
    (rawBuildingFlats.length > 0 && !isDefaultDemoFlats(rawBuildingFlats))
  );

  if (isMultiBuilding) {
    let bldgData = precomputedBldg;
    if (!bldgData && rawBuildingFlats.length > 0) {
      try {
        const panelType = bc.panelType || fv.panelType || inp.panelType || 'dcr';
        const savedRate = Number(bc.panelRate) > 0
          ? Number(bc.panelRate)
          : (Number(fv.panelRate) > 0 ? Number(fv.panelRate) : null);
        const savedWp = Number(bc.panelWp) > 0
          ? Number(bc.panelWp)
          : fallbackPanelWp;
        bldgData = calculateBuildingLedger({
          buildingName: bc.buildingName || lead?.customer_name || 'Building Solar Project',
          buildingAddress: bc.buildingAddress || defaultAddress,
          roofAreaSqft: Number(bc.roofArea || bc.roofAreaSqft || fv.roofArea || inp.roofArea) || 1500,
          panelMake: bc.panelMake || fv.panelMake || inp.panelMake || '',
          panelType,
          panelRate: savedRate,
          selectedPanelCategory: selectedCat,
          panelWp: savedWp,
          structureType: bc.structureType || fv.structureType || inp.structureType || 'hotDip',
          isSpecialCategoryState: Boolean(bc.isSpecialCategoryState || fv.isSpecialCategoryState || inp.isSpecialCategoryState),
          loanInterestRate: Number(bc.loanRate ?? sData?.loans?.loanInterestRate ?? 7),
          loanDownPaymentPct: Number(bc.loanUpfront ?? sData?.loans?.loanDownPaymentPct ?? 10),
          includeCabling: Boolean(fv.includeCabling ?? inp.includeCabling),
          acCableLengthM: Number(fv.acCableLength ?? inp.acCableLengthM) || 0,
          dcCableLengthM: Number(fv.dcCableLength ?? inp.dcCableLengthM) || 0,
          flats: rawBuildingFlats,
          config: cfg,
        });
      } catch (_) {
        bldgData = null;
      }
    }

    const flatLedger = Array.isArray(bldgData?.flatLedger) ? bldgData.flatLedger : [];
    const summary = bldgData?.summary || {};
    const tierList = Array.isArray(summary.panelTierOptions) ? summary.panelTierOptions : [];
    const selectedTierOpt = tierList.find((t) => (t.isSelected !== undefined ? Boolean(t.isSelected) : Boolean(t.isDefault))) || null;
    const bldgName = String(bldgData?.buildingName || bc.buildingName || lead?.customer_name || '').trim();
    const bldgAddr = String(bldgData?.buildingAddress || bc.buildingAddress || defaultAddress).trim();
    const bldgPanelWp = Math.max(
      1,
      Math.round(Number(selectedTierOpt?.panelWp || summary.panelWp || bc.panelWp || fallbackPanelWp) || 550)
    );
    const bldgPanelMake = resolvePanelMake(
      [summary.panelMake, bldgData?.panelMake, bc.panelMake, fv.panelMake, inp.panelMake],
      summary.selectedPanelCategory || selectedCat,
      'Sova Solar Ltd.'
    );

    const flatIdx = matchFlatIndex(flatLedger, rawBuildingFlats, flatKey, activeFlat);
    if (flatIdx >= 0) {
      const f = flatLedger[flatIdx] || {};
      const rf = rawBuildingFlats[flatIdx] || {};
      const flatNo = String(f.flatNo || rf.flatNo || flatIdx + 1).trim();
      const panelWp = Math.max(1, Math.round(Number(rf.panelWp || f.panelWp || bldgPanelWp) || 550));
      const panelCount = Math.max(
        1,
        Math.round(
          Number(f.panels || rf.panels) ||
          (Number(f.allocatedKw) > 0 ? Math.round((Number(f.allocatedKw) * 1000) / panelWp) : 4)
        )
      );
      const capacityKw = Number(f.allocatedKw) > 0
        ? Math.round(Number(f.allocatedKw) * 100) / 100
        : Math.round(((panelCount * panelWp) / 1000) * 100) / 100;
      const grossCost = Math.max(0, Math.round(Number(f.grossCost) || 0));
      const flatSub = Math.max(0, Math.round(Number(f.subsidy) || 0));
      const subsidyAmount = rawSubOverride === false ? 0 : flatSub;
      const netCost = Math.max(0, grossCost - subsidyAmount);
      const invModel = String(f.inverterModel || f.inverterSelection?.modelName || '');
      const invKw = Number(f.inverterRatingKw || f.inverterSelection?.ratingKw || capacityKw) || 4;
      const invPhase = detectPhaseLabel(f.inverterPhase || f.phase || '', invModel, invKw);
      const invQtyCount = Math.max(1, Math.round(Number(f.inverterQuantity || f.inverterSelection?.quantity) || 1));
      const flatLabel = /^flat/i.test(flatNo) ? flatNo : `Flat ${flatNo}`;
      const addrParts = [flatLabel];
      if (bldgName && !bldgAddr.toLowerCase().includes(bldgName.toLowerCase())) addrParts.push(bldgName);
      if (bldgAddr) addrParts.push(bldgAddr);

      return {
        source: 'multi_building_flat',
        sourceSummary: `${flatLabel} · ${panelCount} × ${panelWp} Wp (${capacityKw} kWp) · Rs. ${formatInrShort(grossCost)}`,
        isMultiBuilding: true,
        isFlat: true,
        flatNo,
        customerName: String(f.customerName || rf.customerName || activeFlat?.customerName || defaultCustomerName).trim(),
        customerAddress: addrParts.join(', '),
        consumerNumber: String(rf.consumerNumber || rf.consumerNo || f.consumerNumber || f.consumerNo || defaultConsumerNo).trim(),
        panelCount,
        panelWp,
        panelMake: resolvePanelMake([rf.panelMake, f.panelMake, bldgPanelMake], selectedCat, bldgPanelMake),
        capacityKw,
        inverterKw: invKw,
        inverterModel: invModel,
        inverterMake: extractInverterMake(invModel, 'ENERTECH'),
        inverterPhaseLabel: invPhase,
        inverterQty: `${invQtyCount} ${invQtyCount > 1 ? 'Units' : 'Unit'}`,
        grossCost,
        subsidyAmount,
        netCost,
        isSubsidy: subsidyAmount > 0,
        proposalSerialNo: String(proposalObj?.proposal_serial_no || proposalObj?.proposalSerialNo || lead?.proposal_serial_no || '').trim(),
      };
    }

    // Aggregate building society fallback (when MAIN is opened with multiple flats)
    if (summary && (Number(summary.totalBuildingGrossCost || summary.totalGrossCost) > 0 || Number(summary.totalBuildingPanels || summary.totalPanels) > 0)) {
      const panelCount = Math.max(1, Math.round(Number(summary.totalBuildingPanels || summary.totalPanels) || 6));
      const capacityKw = Number(summary.totalBuildingCapacityKw || summary.totalCapacityKw) > 0
        ? Math.round(Number(summary.totalBuildingCapacityKw || summary.totalCapacityKw) * 100) / 100
        : Math.round(((panelCount * bldgPanelWp) / 1000) * 100) / 100;
      const grossCost = Math.max(0, Math.round(Number(summary.totalBuildingGrossCost || summary.totalGrossCost) || 0));
      const rawSub = Math.max(0, Math.round(Number(summary.totalSubsidy || summary.totalSubsidies) || 0));
      const subsidyAmount = rawSubOverride === false ? 0 : rawSub;
      const netCost = Math.max(0, grossCost - subsidyAmount);
      const invSel = summary.inverterSelection || {};
      const invKw = Number(invSel.ratingKw || capacityKw) || 4;
      const invModel = String(summary.inverterModelSummary || invSel.modelName || '');
      const invPhase = detectPhaseLabel(invSel.phase || '', invModel, invKw);
      const invQtyCount = Math.max(1, Math.round(Number(invSel.quantity || flatLedger.length) || 1));

      return {
        source: 'multi_building_total',
        sourceSummary: `Society Total (${flatLedger.length} Flats) · ${panelCount} × ${bldgPanelWp} Wp (${capacityKw} kWp) · Rs. ${formatInrShort(grossCost)}`,
        isMultiBuilding: true,
        isFlat: false,
        flatNo: null,
        customerName: bldgName || defaultCustomerName,
        customerAddress: bldgAddr || defaultAddress,
        consumerNumber: defaultConsumerNo,
        panelCount,
        panelWp: bldgPanelWp,
        panelMake: bldgPanelMake,
        capacityKw,
        inverterKw: invKw,
        inverterModel: invModel,
        inverterMake: extractInverterMake(invModel, 'ENERTECH'),
        inverterPhaseLabel: invPhase,
        inverterQty: `${invQtyCount} ${invQtyCount > 1 ? 'Units' : 'Unit'}`,
        grossCost,
        subsidyAmount,
        netCost,
        isSubsidy: subsidyAmount > 0,
        proposalSerialNo: String(proposalObj?.proposal_serial_no || proposalObj?.proposalSerialNo || lead?.proposal_serial_no || '').trim(),
      };
    }
  }

  // ---------------------------------------------------------------------------
  // CASE 2: Single-Customer / Multi-Meter Proposal
  // ---------------------------------------------------------------------------
  let rec = sData?.state?.estimates?.recommended || null;
  let estPanelLayout = sData?.state?.estimates?.panelLayout || rec?.panelLayout || null;

  if (!rec && sData && (inp.monthlyUnits > 0 || inp.monthlyBill > 0 || inp.capacityOverride > 0 || fv.monthlyUnits > 0 || fv.monthlyBill > 0 || fv.capacityOverride > 0)) {
    try {
      const calcInput = {
        ...inp,
        monthlyUnits: Number(inp.monthlyUnits || fv.monthlyUnits) || 0,
        monthlyBill: Number(inp.monthlyBill || fv.monthlyBill) || 0,
        roofArea: Number(inp.roofArea || fv.roofArea) || 0,
        sanctionedLoad: Number(inp.sanctionedLoad || fv.sanctionedLoad) || 0,
        panelType: inp.panelType || fv.panelType || 'dcr',
        panelMake: inp.panelMake || fv.panelMake || '',
        panelWp: Number(inp.panelWp || fv.panelWp || fallbackPanelWp) || 550,
        selectedPanelCategory: selectedCat,
        capacityOverride: Number(inp.capacityOverride || fv.capacityOverride || sData?.sizing?.capacityOverride) || 0,
        inverterOverride: Number(inp.inverterOverride || fv.inverterOverride || sData?.sizing?.inverterOverride) || 0,
        inverterModelOverride: inp.inverterModelOverride || fv.inverterModelOverride || sData?.sizing?.inverterModelOverride || 'auto',
      };
      if (!cfg.performance?.panelWp || cfg.performance.panelWp <= 0) {
        cfg.performance = { ...cfg.performance, panelWp: calcInput.panelWp };
      } else if (Number(fv.panelWp) > 0) {
        cfg.performance = { ...cfg.performance, panelWp: Number(fv.panelWp) };
      }
      const est = calculateEstimate(calcInput, cfg);
      rec = est?.recommended || null;
      estPanelLayout = est?.panelLayout || null;
    } catch (_) {
      rec = null;
    }
  }

  if (rec) {
    const panelWp = Math.max(
      1,
      Math.round(Number(estPanelLayout?.panelWp || rec.sizing?.panelWp || fv.panelWp || inp.panelWp || fallbackPanelWp) || 550)
    );
    const dcKw = Number(rec.dcCapacityKw) > 0 ? Math.round(Number(rec.dcCapacityKw) * 100) / 100 : 0;
    const panelCount = Math.max(
      1,
      Math.round(
        Number(estPanelLayout?.numPanels || rec.sizing?.panelCount || rec.panelLayout?.numPanels) ||
        (dcKw > 0 ? Math.ceil(Math.round(dcKw * 1000) / panelWp) : 6)
      )
    );
    const capacityKw = dcKw > 0 ? dcKw : Math.round(((panelCount * panelWp) / 1000) * 100) / 100;
    const grossCost = Math.max(
      0,
      Math.round(Number(rec.totalPreSubsidy) || Number(proposalObj?.total_cost) || Number(lead?.estimated_cost) || 220000)
    );
    const rawSub = Number.isFinite(Number(rec.subsidy)) ? Math.max(0, Math.round(Number(rec.subsidy))) : 78000;
    const subsidyAmount = rawSubOverride === false ? 0 : rawSub;
    const netCost = Math.max(0, grossCost - subsidyAmount);
    const invModel = String(rec.inverterModel || rec.inverterSelection?.modelName || '');
    const invKw = Number(rec.inverterRatingKw || rec.inverterCapacityKw || capacityKw) || 4;
    const invPhase = detectPhaseLabel(rec.inverterPhase || '', invModel, invKw);
    const invQtyCount = Math.max(1, Math.round(Number(rec.inverterSelection?.quantity) || 1));
    const panelMake = resolvePanelMake([inp.panelMake, fv.panelMake], rec.selectedPanelCategory || selectedCat, 'Sova Solar Ltd.');

    return {
      source: 'single_proposal',
      sourceSummary: `Saved Proposal · ${panelCount} × ${panelWp} Wp (${capacityKw} kWp) · Rs. ${formatInrShort(grossCost)}`,
      isMultiBuilding: false,
      isFlat: false,
      flatNo: null,
      customerName: defaultCustomerName,
      customerAddress: defaultAddress,
      consumerNumber: defaultConsumerNo,
      panelCount,
      panelWp,
      panelMake,
      capacityKw,
      inverterKw: invKw,
      inverterModel: invModel,
      inverterMake: extractInverterMake(invModel, 'ENERTECH'),
      inverterPhaseLabel: invPhase,
      inverterQty: `${invQtyCount} ${invQtyCount > 1 ? 'Units' : 'Unit'}`,
      grossCost,
      subsidyAmount,
      netCost,
      isSubsidy: subsidyAmount > 0,
      proposalSerialNo: String(proposalObj?.proposal_serial_no || proposalObj?.proposalSerialNo || lead?.proposal_serial_no || '').trim(),
    };
  }

  // ---------------------------------------------------------------------------
  // CASE 3: Minimal Fallback (no saved proposal state_data available)
  // ---------------------------------------------------------------------------
  const fbGross = Math.max(0, Math.round(Number(proposalObj?.total_cost || lead?.estimated_cost || 220000)));
  const fbSub = rawSubOverride === false ? 0 : 78000;
  return {
    source: 'fallback',
    sourceSummary: 'No saved proposal sizing found — using editable defaults',
    isMultiBuilding: false,
    isFlat: false,
    flatNo: null,
    customerName: defaultCustomerName,
    customerAddress: defaultAddress,
    consumerNumber: defaultConsumerNo,
    panelCount: 6,
    panelWp: Math.max(1, Math.round(fallbackPanelWp || 590)),
    panelMake: resolvePanelMake([inp.panelMake, fv.panelMake], selectedCat, 'Sova Solar Ltd.'),
    capacityKw: Math.round(((6 * (fallbackPanelWp || 590)) / 1000) * 100) / 100,
    inverterKw: 4,
    inverterModel: '',
    inverterMake: 'ENERTECH',
    inverterPhaseLabel: 'Single-Phase',
    inverterQty: '1 Unit',
    grossCost: fbGross,
    subsidyAmount: fbSub,
    netCost: Math.max(0, fbGross - fbSub),
    isSubsidy: fbSub > 0,
    proposalSerialNo: String(proposalObj?.proposal_serial_no || proposalObj?.proposalSerialNo || lead?.proposal_serial_no || '').trim(),
  };
}
