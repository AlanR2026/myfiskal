// Cloudflare Worker (D1 + R2) sync client for MyFiskal
// Local-first: IndexedDB always works offline; when connected, changes sync automatically.

const CFG_KEY = 'myfiskal_cloud_cfg';

export function getCloudConfig() {
  try {
    const raw = localStorage.getItem(CFG_KEY);
    if (!raw) return { enabled: false, url: '', passcode: '', lastSyncAt: 0 };
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed.enabled && parsed.url && parsed.passcode),
      url: String(parsed.url || '').replace(/\/+$/, ''),
      passcode: String(parsed.passcode || ''),
      lastSyncAt: Number(parsed.lastSyncAt) || 0,
    };
  } catch {
    return { enabled: false, url: '', passcode: '', lastSyncAt: 0 };
  }
}

export function saveCloudConfig(cfg) {
  const clean = {
    enabled: Boolean(cfg.enabled && cfg.url && cfg.passcode),
    url: String(cfg.url || '').trim().replace(/\/+$/, ''),
    passcode: String(cfg.passcode || '').trim(),
    lastSyncAt: Number(cfg.lastSyncAt) || 0,
  };
  localStorage.setItem(CFG_KEY, JSON.stringify(clean));
  return clean;
}

export function clearCloudConfig() {
  localStorage.removeItem(CFG_KEY);
}

function authHeaders(cfg, extra = {}) {
  return {
    Authorization: `Bearer ${cfg.passcode}`,
    ...extra,
  };
}

export function dataUrlToBytes(dataUrl) {
  const comma = dataUrl.indexOf(',');
  const header = dataUrl.slice(0, comma);
  const b64 = dataUrl.slice(comma + 1);
  const mimeMatch = header.match(/data:([^;]+)/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { bytes, mimeType };
}

export function arrayBufferToDataUrl(buffer, mimeType) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return `data:${mimeType || 'image/jpeg'};base64,${btoa(binary)}`;
}

export async function testCloudConnection(url, passcode) {
  const base = String(url || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) {
    throw new Error('Please enter a valid Worker URL starting with https://');
  }
  const healthRes = await fetch(`${base}/api/health`);
  if (!healthRes.ok) {
    throw new Error(`Worker unreachable (HTTP ${healthRes.status})`);
  }
  const health = await healthRes.json();
  if (!health.ok) throw new Error('Unexpected response from Worker');
  if (!health.configured) {
    throw new Error('Worker is missing D1/R2 bindings or SYNC_PASSCODE secret.');
  }

  const syncRes = await fetch(`${base}/api/sync`, {
    headers: { Authorization: `Bearer ${String(passcode || '').trim()}` },
  });
  if (syncRes.status === 401) {
    throw new Error('Wrong passcode (must match SYNC_PASSCODE secret in Cloudflare).');
  }
  if (!syncRes.ok) {
    throw new Error(`Auth check failed (HTTP ${syncRes.status})`);
  }
  return true;
}

export async function pushProfile(profile) {
  const cfg = getCloudConfig();
  if (!cfg.enabled) return false;
  const res = await fetch(`${cfg.url}/api/profile/${Number(profile.year)}`, {
    method: 'PUT',
    headers: authHeaders(cfg, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(profile),
  });
  if (!res.ok) throw new Error(`Profile sync failed (HTTP ${res.status})`);
  return true;
}

export async function pushEntry(entry) {
  const cfg = getCloudConfig();
  if (!cfg.enabled) return false;
  const res = await fetch(`${cfg.url}/api/entry/${encodeURIComponent(entry.id)}`, {
    method: 'PUT',
    headers: authHeaders(cfg, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(entry),
  });
  if (!res.ok) throw new Error(`Entry sync failed (HTTP ${res.status})`);
  return true;
}

export async function deleteRemoteEntry(id) {
  const cfg = getCloudConfig();
  if (!cfg.enabled) return false;
  const res = await fetch(`${cfg.url}/api/entry/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(cfg),
  });
  if (!res.ok) throw new Error(`Remote delete failed (HTTP ${res.status})`);
  return true;
}

export async function pushReceipt(entryId, year, receiptRecord) {
  const cfg = getCloudConfig();
  if (!cfg.enabled || !receiptRecord || !receiptRecord.dataUrl) return false;
  const { bytes, mimeType } = dataUrlToBytes(receiptRecord.dataUrl);
  const res = await fetch(`${cfg.url}/api/receipt/${encodeURIComponent(entryId)}`, {
    method: 'PUT',
    headers: authHeaders(cfg, {
      'Content-Type': mimeType,
      'X-Receipt-Year': String(year),
      'X-Receipt-Mime': receiptRecord.mimeType || mimeType,
      'X-Receipt-Name': encodeURIComponent(receiptRecord.fileName || 'receipt.jpg'),
      'X-Receipt-Size': String(bytes.byteLength),
    }),
    body: bytes,
  });
  if (!res.ok) throw new Error(`Receipt upload failed (HTTP ${res.status})`);
  return true;
}

export async function deleteRemoteReceipt(entryId) {
  const cfg = getCloudConfig();
  if (!cfg.enabled) return false;
  const res = await fetch(`${cfg.url}/api/receipt/${encodeURIComponent(entryId)}`, {
    method: 'DELETE',
    headers: authHeaders(cfg),
  });
  if (!res.ok) throw new Error(`Receipt delete failed (HTTP ${res.status})`);
  return true;
}

export async function pullRemoteState() {
  const cfg = getCloudConfig();
  if (!cfg.enabled) return null;
  const res = await fetch(`${cfg.url}/api/sync`, {
    headers: authHeaders(cfg),
  });
  if (res.status === 401) throw new Error('Cloud sync unauthorized — check passcode.');
  if (!res.ok) throw new Error(`Cloud pull failed (HTTP ${res.status})`);
  return res.json();
}

export async function fetchRemoteReceipt(entryId, meta) {
  const cfg = getCloudConfig();
  if (!cfg.enabled) return null;
  const res = await fetch(`${cfg.url}/api/receipt/${encodeURIComponent(entryId)}`, {
    headers: authHeaders(cfg),
  });
  if (!res.ok) return null;
  const mimeType = res.headers.get('Content-Type') || meta?.mimeType || 'image/jpeg';
  const nameHdr = res.headers.get('X-Receipt-Name');
  const fileName = nameHdr ? decodeURIComponent(nameHdr) : (meta?.fileName || 'receipt.jpg');
  const buffer = await res.arrayBuffer();
  return {
    entryId,
    dataUrl: arrayBufferToDataUrl(buffer, mimeType),
    mimeType,
    fileName,
    sizeBytes: buffer.byteLength,
    retainUntilYear: meta?.retainUntilYear || (new Date().getFullYear() + 7),
    savedAt: meta?.savedAt || Date.now(),
  };
}

export async function resetRemoteCloud() {
  const cfg = getCloudConfig();
  if (!cfg.enabled) return false;
  const res = await fetch(`${cfg.url}/api/reset`, {
    method: 'POST',
    headers: authHeaders(cfg),
  });
  if (!res.ok) throw new Error(`Cloud reset failed (HTTP ${res.status})`);
  return true;
}
