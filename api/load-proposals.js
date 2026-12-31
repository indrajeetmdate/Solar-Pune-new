import { createClient } from '@supabase/supabase-js';

function getSupabase() {
  const cnergyUrl = (process.env.SUPABASE_URL_CNERGY || '').trim();
  const cnergyKey = (process.env.SUPABASE_SERVICE_ROLE_CNERGY || process.env.SUPABASE_ANON_CNERGY || '').trim();
  const supabaseUrl = cnergyUrl || (process.env.SUPABASE_URL || '').trim();
  const supabaseKey = cnergyUrl && cnergyKey
    ? cnergyKey
    : (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  if (!supabaseUrl || !supabaseKey) return null;
  return createClient(supabaseUrl, supabaseKey);
}

function getFinancialYear(d = new Date()) {
  const m = d.getMonth() + 1;
  const y = d.getFullYear();
  const start = m >= 4 ? y : y - 1;
  const end = (start + 1) % 100;
  return `${start}-${String(end).padStart(2, '0')}`;
}

export function calculateLatestSerialInfo(proposalsList) {
  const fy = getFinancialYear();
  let maxNum = 1139; // Starting anchor: new proposals start with 1140 (1139 + 1)
  const prefixRegex = new RegExp(`^DC[/-]${fy}[/-]PROP-(\\d+)$`, "i");

  if (Array.isArray(proposalsList)) {
    proposalsList.forEach((p) => {
      const candidates = [
        p.proposal_serial_no,
        p.proposalSerialNo,
        p.state_data?.reportDisplay?.proposalSerialNo,
        p.state_data?.formValues?.proposalSerialNo,
        p.state_data?.input?.proposalSerialNo,
      ];
      candidates.forEach((cand) => {
        if (typeof cand === 'string') {
          const trimmed = cand.trim();
          const otherFyMatch = trimmed.match(/^DC[/-](\d{4}-\d{2})[/-]/i);
          if (otherFyMatch && otherFyMatch[1] !== fy) {
            // Belongs to a different financial year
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
  }

  return {
    latestSerialNum: maxNum,
    nextSerialNum: maxNum + 1,
    latestProposalSerialNo: `DC/${fy}/PROP-${maxNum}`,
    nextProposalSerialNo: `DC/${fy}/PROP-${maxNum + 1}`,
  };
}

const SUMMARY_COLS = 'id, proposal_serial_no, customer_name, mobile_number, email_address, system_capacity_kw, total_cost, created_at';
const LEGACY_SUMMARY_COLS = 'id, customer_name, mobile_number, email_address, created_at';
const SERIAL_ONLY_COLS = 'id, proposal_serial_no, created_at';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const supabase = getSupabase();
  if (!supabase) {
    const fallbackInfo = calculateLatestSerialInfo([]);
    return res.status(200).json({ 
      success: false, 
      data: [], 
      message: 'Database environment variables not configured',
      ...fallbackInfo 
    });
  }

  try {
    const { search, latest, id, serial, includeState, summary } = req.query || {};
    const wantFullState = includeState === 'true' && summary !== 'true';

    // Fast-path 1: Lazy-load a single full proposal (including state_data) on demand when editing/opening
    if (id && String(id).trim() !== '') {
      const { data: singleById, error: idErr } = await supabase
        .from('proposals')
        .select('*')
        .eq('id', String(id).trim())
        .limit(1);
      if (idErr) throw idErr;
      const item = Array.isArray(singleById) && singleById.length > 0 ? singleById[0] : null;
      return res.status(200).json({ success: true, data: item ? [item] : [], item });
    }

    if (serial && String(serial).trim() !== '') {
      const cleanSerial = String(serial).trim();
      const { data: singleBySerial, error: serialErr } = await supabase
        .from('proposals')
        .select('*')
        .eq('proposal_serial_no', cleanSerial)
        .order('created_at', { ascending: false })
        .limit(1);
      if (serialErr) throw serialErr;
      const item = Array.isArray(singleBySerial) && singleBySerial.length > 0 ? singleBySerial[0] : null;
      return res.status(200).json({ success: true, data: item ? [item] : [], item });
    }

    // Fast-path 2: Auto-recognise latest proposal number on app load (no state_data blob)
    if (latest === 'true') {
      const { data: recentProposals, error: recentError } = await supabase
        .from('proposals')
        .select(SERIAL_ONLY_COLS)
        .order('created_at', { ascending: false })
        .limit(100);

      if (!recentError) {
        const serialInfo = calculateLatestSerialInfo(recentProposals || []);
        return res.status(200).json({
          success: true,
          data: recentProposals || [],
          ...serialInfo
        });
      }

      // Legacy fallback if proposal_serial_no column not migrated
      const { data: legacyRecent, error: legacyRecentErr } = await supabase
        .from('proposals')
        .select('id, created_at, state_data')
        .order('created_at', { ascending: false })
        .limit(50);
      if (legacyRecentErr) throw legacyRecentErr;
      const serialInfo = calculateLatestSerialInfo(legacyRecent || []);
      return res.status(200).json({
        success: true,
        data: (legacyRecent || []).map(({ id: rid, created_at }) => ({ id: rid, created_at })),
        ...serialInfo
      });
    }

    // List/Search queries return lightweight display columns only unless includeState=true
    const selectCols = wantFullState ? '*' : SUMMARY_COLS;
    const listLimit = search && search.trim() !== '' ? 50 : 50;

    if (search && search.trim() !== '') {
      const searchTerm = `%${search.trim()}%`;
      
      // Attempt search including proposal_serial_no
      const { data: advancedData, error: advancedError } = await supabase
        .from('proposals')
        .select(selectCols)
        .or(`customer_name.ilike.${searchTerm},mobile_number.ilike.${searchTerm},email_address.ilike.${searchTerm},proposal_serial_no.ilike.${searchTerm}`)
        .order('created_at', { ascending: false })
        .limit(listLimit);

      if (!advancedError) {
        const serialInfo = calculateLatestSerialInfo(advancedData || []);
        return res.status(200).json({ success: true, data: advancedData, summaryOnly: !wantFullState, ...serialInfo });
      }

      // If proposal_serial_no column not yet migrated in database, fall back to core columns search
      const { data: fallbackData, error: fallbackError } = await supabase
        .from('proposals')
        .select(wantFullState ? '*' : LEGACY_SUMMARY_COLS)
        .or(`customer_name.ilike.${searchTerm},mobile_number.ilike.${searchTerm},email_address.ilike.${searchTerm}`)
        .order('created_at', { ascending: false })
        .limit(listLimit);

      if (fallbackError) throw fallbackError;
      const serialInfo = calculateLatestSerialInfo(fallbackData || []);
      return res.status(200).json({ success: true, data: fallbackData, summaryOnly: !wantFullState, ...serialInfo });
    }

    const { data, error } = await supabase
      .from('proposals')
      .select(selectCols)
      .order('created_at', { ascending: false })
      .limit(listLimit);

    if (!error) {
      const serialInfo = calculateLatestSerialInfo(data || []);
      return res.status(200).json({ 
        success: true, 
        data: data,
        summaryOnly: !wantFullState,
        ...serialInfo
      });
    }

    // Legacy fallback if summary columns are not yet migrated
    const { data: legacyData, error: legacyErr } = await supabase
      .from('proposals')
      .select(wantFullState ? '*' : LEGACY_SUMMARY_COLS)
      .order('created_at', { ascending: false })
      .limit(listLimit);
    if (legacyErr) throw legacyErr;

    const serialInfo = calculateLatestSerialInfo(legacyData || []);
    return res.status(200).json({ 
      success: true, 
      data: legacyData,
      summaryOnly: !wantFullState,
      ...serialInfo
    });
  } catch (error) {
    console.error('Error loading proposals:', error);
    return res.status(500).json({ error: 'Failed to load proposals: ' + error.message });
  }
}
