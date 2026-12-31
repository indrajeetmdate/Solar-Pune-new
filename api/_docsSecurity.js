import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const VENDOR_TOKEN_TTL_SEC = 24 * 60 * 60; // 24 hours
const CONSUMER_SESSION_TTL_SEC = 2 * 60 * 60; // 2 hours

function getSigningSecret() {
  const envSecret =
    process.env.DOCS_SIGNING_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    '';
  if (envSecret) return String(envSecret);
  // Deterministic fallback for local unit tests / unconfigured dev environments only
  return 'solar-calculator-local-dev-signing-key';
}

function cleanEnv(val) {
  return String(val || '').trim().replace(/^['"]|['"]$/g, '');
}

export function getDocsSupabaseConfig() {
  const cnergyUrl = cleanEnv(process.env.SUPABASE_URL_CNERGY);
  const cnergyKey = cleanEnv(process.env.SUPABASE_SERVICE_ROLE_CNERGY) || cleanEnv(process.env.SUPABASE_ANON_CNERGY);
  const supabaseUrl =
    cleanEnv(process.env.DOCS_SUPABASE_URL) ||
    cnergyUrl ||
    cleanEnv(process.env.SUPABASE_URL) ||
    'https://supabase.cnergy.co.in';
  // Never mix SUPABASE_URL_CNERGY with an old SUPABASE_SERVICE_ROLE_KEY from a different DB
  const supabaseKey = cleanEnv(process.env.DOCS_SUPABASE_SERVICE_ROLE_KEY)
    ? cleanEnv(process.env.DOCS_SUPABASE_SERVICE_ROLE_KEY)
    : cnergyUrl && cnergyKey
      ? cnergyKey
      : cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY) || cleanEnv(process.env.SUPABASE_ANON_KEY) || '';
  let host = supabaseUrl;
  try { host = new URL(supabaseUrl).host; } catch (_) {}
  return { supabaseUrl, supabaseKey, host };
}

export function getDocsSupabase() {
  const { supabaseUrl, supabaseKey } = getDocsSupabaseConfig();
  if (!supabaseUrl || !supabaseKey) return null;
  return createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function isMissingColumnError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return code === '42703' || /column .* does not exist/i.test(msg);
}

export function formatDocsSupabaseError(err) {
  const msg = String(err?.message || err || 'Unexpected error');
  if (/invalid api key/i.test(msg) || /unauthorized/i.test(msg)) {
    const { host } = getDocsSupabaseConfig();
    return `Invalid API key for Supabase host "${host}". Check Vercel env vars SUPABASE_URL_CNERGY, SUPABASE_SERVICE_ROLE_CNERGY, and SUPABASE_ANON_CNERGY, then Redeploy.`;
  }
  if (/row-level security/i.test(msg) || /permission denied/i.test(msg)) {
    return `${msg} — Add SUPABASE_SERVICE_ROLE_CNERGY (your self-hosted service_role key) in Vercel and Redeploy so document tables and private storage work.`;
  }
  return msg;
}

export function generateHighEntropyLinkToken() {
  return crypto.randomBytes(24).toString('base64url');
}

export function constantTimeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sha256Short(val) {
  return crypto.createHash('sha256').update(String(val || '')).digest('hex').slice(0, 24);
}

function signPayload(payload) {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySignedToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  if (!constantTimeEqual(sig, expectedSig)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload || typeof payload !== 'object') return null;
    if (!payload.exp || Date.now() > payload.exp * 1000) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

export function createVendorToken(user = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  return signPayload({
    typ: 'vendor',
    username: String(user.username || ''),
    name: String(user.name || user.username || 'Vendor'),
    role: String(user.role || 'user'),
    iat: nowSec,
    exp: nowSec + VENDOR_TOKEN_TTL_SEC,
  });
}

export function verifyVendorToken(token) {
  const payload = verifySignedToken(token);
  if (!payload || payload.typ !== 'vendor' || !payload.username) return null;
  return payload;
}

export function getVendorFromRequest(req) {
  const headers = req?.headers || {};
  const raw =
    headers['x-vendor-token'] ||
    headers['X-Vendor-Token'] ||
    (typeof headers.authorization === 'string' && headers.authorization.startsWith('Bearer ')
      ? headers.authorization.slice(7).trim()
      : '');
  return verifyVendorToken(raw);
}

export function createConsumerSessionToken(link = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  return signPayload({
    typ: 'consumer',
    linkId: String(link.id || ''),
    tokenHash: sha256Short(link.token || ''),
    flatKey: String(link.flat_key || 'MAIN'),
    iat: nowSec,
    exp: nowSec + CONSUMER_SESSION_TTL_SEC,
  });
}

export function verifyConsumerSessionToken(sessionToken, link = {}) {
  const payload = verifySignedToken(sessionToken);
  if (!payload || payload.typ !== 'consumer') return null;
  if (!link || !link.token) return null;
  if (!constantTimeEqual(payload.tokenHash, sha256Short(link.token))) return null;
  if (link.id && payload.linkId && String(payload.linkId) !== String(link.id)) return null;
  return payload;
}

export function getConsumerSessionFromRequest(req) {
  const headers = req?.headers || {};
  return headers['x-docs-session'] || headers['X-Docs-Session'] || '';
}

export function decodeBase64Payload(base64Input) {
  if (!base64Input || typeof base64Input !== 'string') return null;
  const commaIdx = base64Input.indexOf(',');
  const cleaned = (base64Input.startsWith('data:') && commaIdx >= 0
    ? base64Input.slice(commaIdx + 1)
    : base64Input
  ).replace(/\s+/g, '');
  if (!cleaned) return null;
  if (!/^[A-Za-z0-9+/=]+$/.test(cleaned)) return null;
  const buf = Buffer.from(cleaned, 'base64');
  return buf.length > 0 ? buf : null;
}

export function isMissingTableError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    /relation .* does not exist/i.test(msg) ||
    /could not find the table/i.test(msg)
  );
}

export function maskCustomerName(name) {
  const clean = String(name || '').trim();
  if (!clean) return 'Customer';
  const parts = clean.split(/\s+/);
  return parts
    .map((part, idx) => {
      if (idx === 0 || part.length <= 2) return part;
      return part[0] + '*'.repeat(Math.min(3, part.length - 1));
    })
    .join(' ');
}
