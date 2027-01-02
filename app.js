import { AVAILABLE_YEARS, DEFAULT_YEAR, FILING_META, RELIEF_GROUPS, getReliefCategories } from './tax-data.js';
import { calculateTaxSummary, round2 } from './tax-engine.js';
import {
  clearAllData,
  deleteEntry,
  exportBackup,
  getAllEntries,
  getAllProfiles,
  getAllReceiptKeys,
  getProfile,
  getReceipt,
  getStorageEstimate,
  importBackup,
  putRawEntry,
  putRawProfile,
  putRawReceipt,
  saveEntry,
  saveProfile,
} from './db.js';
import {
  clearCloudConfig,
  deleteRemoteEntry,
  deleteRemoteReceipt,
  fetchRemoteReceipt,
  getCloudConfig,
  pullRemoteState,
  pushEntry,
  pushProfile,
  pushReceipt,
  resetRemoteCloud,
  saveCloudConfig,
  testCloudConnection,
} from './cloud.js';
import { compressReceiptImage, parseMalaysianReceipt, runReceiptOCR } from './ocr.js';

// ---- Icons ----
const ICONS = {
  dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>',
  reliefs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  vault: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z"/><path d="M8 7h8"/><path d="M8 11h8"/><path d="M8 15h5"/></svg>',
  income: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>',
  mytax: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
  moon: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  sun: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>',
  camera: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>',
  copy: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
};

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', short: 'Home', icon: ICONS.dashboard },
  { id: 'reliefs', label: 'Relief Tracker', short: 'Reliefs', icon: ICONS.reliefs },
  { id: 'vault', label: 'Receipt Vault', short: 'Vault', icon: ICONS.vault },
  { id: 'income', label: 'Income & Tax', short: 'Income', icon: ICONS.income },
  { id: 'mytax', label: 'MyTax Guide', short: 'MyTax', icon: ICONS.mytax },
];

// ---- State ----
const state = {
  year: Number(localStorage.getItem('myfiskal_year')) || DEFAULT_YEAR,
  tab: 'dashboard',
  profile: null,
  entries: [],
  reliefGroupFilter: 'all',
  expandedCats: new Set(),
  vaultSearch: '',
  vaultFilter: 'all', // all | missing | with_receipt | categoryId
  receiptThumbCache: new Map(), // entryId -> dataUrl
  storageEst: null,
  // Modal working state
  modalReceipt: undefined, // undefined = keep existing, null = remove, object = replace
  modalOcrText: '',
  editingEntry: null,
  isSyncing: false,
  syncStatus: '',
};

if (!AVAILABLE_YEARS.includes(state.year)) state.year = DEFAULT_YEAR;

// ---- Helpers ----
function fmtRM(val, decimals = 2) {
  const n = Number(val) || 0;
  return 'RM ' + n.toLocaleString('en-MY', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function fmtRMShort(val) {
  const n = Number(val) || 0;
  const hasCents = Math.abs(n - Math.round(n)) > 0.001;
  return fmtRM(n, hasCents ? 2 : 0);
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toast(msg) {
  const box = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, 2900);
}

function formatBytes(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('myfiskal_theme', theme);
  const btn = document.getElementById('themeToggleBtn');
  if (btn) btn.innerHTML = theme === 'dark' ? ICONS.sun : ICONS.moon;
}

// ---- Data Loading & Cloudflare Sync ----
async function loadData() {
  const [profile, entries, storageEst] = await Promise.all([
    getProfile(state.year),
    getAllEntries(),
    getStorageEstimate(),
  ]);
  state.profile = profile;
  state.entries = entries;
  state.storageEst = storageEst;
}

function bgPush(promise, label) {
  const cfg = getCloudConfig();
  if (!cfg.enabled) return;
  promise.catch((err) => {
    console.warn(`Cloud ${label} failed:`, err);
    state.syncStatus = `Pending sync (${err.message})`;
  });
}

async function syncNow({ silent = false } = {}) {
  const cfg = getCloudConfig();
  if (!cfg.enabled || state.isSyncing) return;
  if (!navigator.onLine) {
    if (!silent) toast('Offline — changes stay safe locally');
    return;
  }

  state.isSyncing = true;
  state.syncStatus = 'Syncing with Cloudflare…';
  if (!silent && state.tab === 'mytax') render();

  try {
    const [remote, localProfiles, localEntries, localReceiptKeys] = await Promise.all([
      pullRemoteState(),
      getAllProfiles(),
      getAllEntries(),
      getAllReceiptKeys(),
    ]);

    const localReceiptSet = new Set(localReceiptKeys);
    const remoteProfileMap = new Map((remote.profiles || []).map(p => [Number(p.year), p]));
    const localProfileMap = new Map(localProfiles.map(p => [Number(p.year), p]));
    const remoteEntryMap = new Map((remote.entries || []).map(e => [e.id, e]));
    const localEntryMap = new Map(localEntries.map(e => [e.id, e]));
    const remoteReceiptMap = new Map((remote.receiptMeta || []).map(r => [r.entryId, r]));

    let pulled = 0;
    let pushed = 0;

    // Merge profiles
    for (const [yr, rp] of remoteProfileMap) {
      const lp = localProfileMap.get(yr);
      if (!lp || (Number(rp.updatedAt) || 0) > (Number(lp.updatedAt) || 0)) {
        await putRawProfile(rp);
        pulled++;
      }
    }
    for (const [yr, lp] of localProfileMap) {
      const rp = remoteProfileMap.get(yr);
      if (!rp || (Number(lp.updatedAt) || 0) > (Number(rp.updatedAt) || 0)) {
        await pushProfile(lp);
        pushed++;
      }
    }

    // Merge entries
    for (const [id, re] of remoteEntryMap) {
      const le = localEntryMap.get(id);
      if (!le || (Number(re.updatedAt) || 0) > (Number(le.updatedAt) || 0)) {
        await putRawEntry(re);
        pulled++;
      }
    }
    for (const [id, le] of localEntryMap) {
      const re = remoteEntryMap.get(id);
      if (!re || (Number(le.updatedAt) || 0) > (Number(re.updatedAt) || 0)) {
        await pushEntry(le);
        pushed++;
      }
    }

    // Merge receipts (binary images/PDFs in R2)
    for (const [entryId, meta] of remoteReceiptMap) {
      if (!localReceiptSet.has(entryId)) {
        const rec = await fetchRemoteReceipt(entryId, meta);
        if (rec) {
          await putRawReceipt(rec);
          state.receiptThumbCache.set(entryId, rec.dataUrl);
          pulled++;
        }
      }
    }
    for (const entryId of localReceiptSet) {
      if (!remoteReceiptMap.has(entryId)) {
        const le = localEntryMap.get(entryId);
        const rec = await getReceipt(entryId);
        if (rec && rec.dataUrl) {
          await pushReceipt(entryId, le?.year || state.year, rec);
          pushed++;
        }
      }
    }

    saveCloudConfig({ ...cfg, lastSyncAt: Date.now() });
    state.syncStatus = '';
    await loadData();
    render();
    if (!silent) {
      toast(pulled || pushed ? `Synced (${pushed} uploaded, ${pulled} downloaded)` : 'Already up to date with Cloudflare!');
    }
  } catch (err) {
    state.syncStatus = `Sync error: ${err.message}`;
    if (!silent) toast(`Sync failed: ${err.message}`);
    if (state.tab === 'mytax') render();
  } finally {
    state.isSyncing = false;
  }
}

async function setYear(year) {
  state.year = Number(year);
  localStorage.setItem('myfiskal_year', String(state.year));
  document.getElementById('yearSelect').value = String(state.year);
  await loadData();
  render();
}

function setTab(tab) {
  state.tab = tab;
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

// ---- Navigation Rendering ----
function renderNav(summary) {
  const missingCount = summary.missingReceiptEntries.length;

  document.getElementById('desktopNav').innerHTML = NAV_ITEMS.map(item => `
    <button class="nav-btn ${state.tab === item.id ? 'active' : ''}" data-nav="${item.id}">
      ${item.icon}
      <span>${item.label}</span>
      ${item.id === 'vault' && missingCount > 0 ? `<span class="nav-badge" title="Missing receipts">${missingCount}</span>` : ''}
    </button>
  `).join('');

  document.getElementById('mobileNav').innerHTML = NAV_ITEMS.map(item => `
    <button class="bottom-nav-btn ${state.tab === item.id ? 'active' : ''}" data-nav="${item.id}">
      ${item.icon}
      <span>${item.short}</span>
      ${item.id === 'vault' && missingCount > 0 ? '<span class="bottom-dot"></span>' : ''}
    </button>
  `).join('');

  const meta = FILING_META[state.year];
  const titles = {
    dashboard: ['Dashboard', `${meta.label} Form BE • ${meta.period}`],
    reliefs: ['Relief Tracker', `Track LHDN ${meta.label} limits & sub-limits`],
    vault: ['Receipt Vault', `7-year audit storage • ${summary.totalReceipts} receipt${summary.totalReceipts === 1 ? '' : 's'} attached`],
    income: ['Income & Tax', `EA Form inputs & ${meta.label} tax bracket breakdown`],
    mytax: ['MyTax Guide', `Box-by-box Form BE summary for e-Filing`],
  };
  document.getElementById('pageTitle').textContent = titles[state.tab][0];
  document.getElementById('pageSubtitle').textContent = titles[state.tab][1];
}

// ---- Main Render ----
function render() {
  const summary = calculateTaxSummary(state.profile, state.entries, state.year);
  renderNav(summary);

  const root = document.getElementById('viewRoot');
  if (state.tab === 'dashboard') root.innerHTML = viewDashboard(summary);
  else if (state.tab === 'reliefs') root.innerHTML = viewReliefs(summary);
  else if (state.tab === 'vault') root.innerHTML = viewVault(summary);
  else if (state.tab === 'income') root.innerHTML = viewIncome(summary);
  else if (state.tab === 'mytax') root.innerHTML = viewMyTax(summary);

  bindViewEvents(summary);
  if (state.tab === 'vault') hydrateVaultThumbnails();
}

// ---- VIEW: Dashboard ----
function viewDashboard(s) {
  const hasIncome = s.totalIncome > 0;
  const heroIsPayable = hasIncome && !s.isRefund && s.payableAmount > 0;
  const pctClaimed = s.uniqueMaxTotal > 0 ? Math.min(100, Math.round((s.claimedCategoryTotal / s.uniqueMaxTotal) * 100)) : 0;

  return `
    <div class="stack">
      ${!hasIncome ? `
        <div class="banner banner-info">
          <div>
            <strong>Welcome to MyFiskal!</strong> Enter your annual salary &amp; PCB from your EA Form, or load sample ${s.meta.label} data to explore right away.
          </div>
          <div class="row wrap">
            <button class="btn btn-secondary btn-sm" id="btnLoadSample">Try Sample Data</button>
            <button class="btn btn-primary btn-sm" data-goto="income">Enter EA Form</button>
          </div>
        </div>
      ` : ''}

      <section class="hero-card ${heroIsPayable ? 'is-payable' : ''}">
        <div class="hero-top">
          <div>
            <div class="hero-label">
              ${!hasIncome
                ? `${s.meta.label} Personal Tax Estimate`
                : s.isRefund
                  ? `Estimated ${s.meta.label} LHDN Refund`
                  : s.payableAmount === 0
                    ? `${s.meta.label} Tax Fully Covered`
                    : `Estimated ${s.meta.label} Tax Still Payable`}
            </div>
            <div class="hero-amount">
              ${!hasIncome
                ? fmtRM(0)
                : s.isRefund
                  ? fmtRM(s.refundAmount)
                  : fmtRM(s.payableAmount)}
            </div>
            <div class="hero-meta">
              ${!hasIncome
                ? `Filing window: ${esc(s.meta.filingWindow)}`
                : s.isRefund
                  ? `Your PCB (${fmtRMShort(s.pcbPaid)}) exceeds net tax (${fmtRMShort(s.netTaxPayable)}).`
                  : `Net tax ${fmtRMShort(s.netTaxPayable)} minus PCB paid ${fmtRMShort(s.pcbPaid)}.`}
            </div>
          </div>

          <div class="hero-actions">
            <button class="btn hero-btn-solid" id="heroScanBtn">${ICONS.camera} Scan Receipt</button>
            <button class="btn hero-btn" data-goto="mytax">MyTax Summary</button>
          </div>
        </div>

        <div class="hero-strip">
          <div>
            <div class="hero-stat-label">Annual Income</div>
            <div class="hero-stat-value">${fmtRMShort(s.totalIncome)}</div>
          </div>
          <div>
            <div class="hero-stat-label">Total Reliefs</div>
            <div class="hero-stat-value">${fmtRMShort(s.totalReliefs)}</div>
          </div>
          <div>
            <div class="hero-stat-label">Chargeable Income</div>
            <div class="hero-stat-value">${fmtRMShort(s.chargeableIncome)}</div>
          </div>
          <div>
            <div class="hero-stat-label">Marginal / Effective</div>
            <div class="hero-stat-value">${Math.round(s.marginalRate * 100)}% / ${s.effectiveTaxRate.toFixed(1)}%</div>
          </div>
        </div>
      </section>

      ${s.missingReceiptEntries.length > 0 ? `
        <div class="banner banner-danger">
          <div>
            <strong>${s.missingReceiptEntries.length} claim${s.missingReceiptEntries.length > 1 ? 's' : ''} missing a receipt photo.</strong>
            Attach receipts to stay audit-ready for LHDN’s 7-year rule.
          </div>
          <button class="btn btn-danger btn-sm" id="btnFilterMissing">Fix Now</button>
        </div>
      ` : ''}

      <div class="grid grid-4">
        <div class="stat-card">
          <div class="stat-label">Tax Saved by Reliefs</div>
          <div class="stat-value" style="color:var(--success)">${fmtRMShort(s.taxSavedByReliefs)}</div>
          <div class="stat-foot">${s.zakatRebateApplied > 0 ? `+ ${fmtRMShort(s.zakatRebateApplied)} Zakat rebate` : 'From receipts & EA deductions'}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Next RM1,000 Relief Saves</div>
          <div class="stat-value" style="color:var(--primary)">${fmtRMShort(s.next1000Saves)}</div>
          <div class="stat-foot">At your ${Math.round(s.marginalRate * 100)}% marginal bracket</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Audit Readiness</div>
          <div class="stat-value">${s.auditScore}%</div>
          <div class="stat-foot">${s.totalReceipts} of ${s.yearEntries.length} entries backed by receipt</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Relief Tracker Progress</div>
          <div class="stat-value">${pctClaimed}%</div>
          <div class="stat-foot">${fmtRMShort(s.claimedCategoryTotal)} claimed (${s.yearEntries.length} logs)</div>
        </div>
      </div>

      <div class="grid grid-2">
        <!-- Opportunities -->
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Top Unclaimed Reliefs</h2>
              <p class="card-sub">Common Form BE categories with remaining room</p>
            </div>
            <button class="btn btn-ghost btn-sm" data-goto="reliefs">View All →</button>
          </div>
          <div class="stack" style="gap:10px;">
            ${s.opportunities.slice(0, 5).map(op => `
              <div class="opp-item">
                <div style="min-width:0;">
                  <div style="font-weight:700;font-size:13px;">${esc(op.title)}</div>
                  <div style="font-size:12px;color:var(--text-soft);">
                    ${fmtRMShort(op.remaining)} left
                    ${op.potentialSaving > 0 ? ` • saves up to <strong style="color:var(--success)">${fmtRMShort(op.potentialSaving)}</strong>` : ''}
                  </div>
                </div>
                <button class="btn btn-secondary btn-sm" data-add-cat="${op.id}">+ Add</button>
              </div>
            `).join('') || '<div class="field-hint">All common relief caps are fully claimed!</div>'}
          </div>
        </div>

        <!-- Recent Receipts & Quick Bracket Summary -->
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Recent Claims (${s.meta.label})</h2>
              <p class="card-sub">Latest entries added to your vault</p>
            </div>
            <button class="btn btn-ghost btn-sm" data-goto="vault">Open Vault →</button>
          </div>
          ${s.yearEntries.length === 0 ? `
            <div class="empty-state" style="padding:20px 10px;">
              <p style="margin-bottom:10px;">No receipts logged for ${s.meta.label} yet.</p>
              <button class="btn btn-primary btn-sm" data-open-add="">+ Add First Receipt</button>
            </div>
          ` : `
            <div class="stack" style="gap:8px;">
              ${s.yearEntries.slice(0, 5).map(e => {
                const cat = s.categoryResults[e.categoryId];
                return `
                  <div class="mini-entry">
                    <div style="min-width:0;">
                      <div class="mini-entry-title">${esc(e.merchant || cat?.title || 'Receipt')}</div>
                      <div class="mini-entry-sub">${esc(e.date)} • ${esc(cat?.box || '')} ${esc(cat?.title || '')}</div>
                    </div>
                    <div class="row" style="gap:8px;flex-shrink:0;">
                      ${!e.hasReceipt ? '<span class="badge badge-danger">No receipt</span>' : '<span class="badge badge-success">Vault</span>'}
                      <strong style="font-variant-numeric:tabular-nums;">${fmtRMShort(e.amount)}</strong>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </div>
      </div>

      <div class="banner banner-info" style="font-size:12px;">
        <div>
          <strong>${s.meta.label} Note:</strong> ${esc(s.meta.note)}<br/>
          <span style="color:var(--text-soft);">MyFiskal is an independent personal tool and does not file taxes directly with LHDN. Final submission must be done on MyTax.</span>
        </div>
      </div>
    </div>
  `;
}

// ---- VIEW: Relief Tracker ----
function viewReliefs(s) {
  const categories = getReliefCategories(state.year);
  const filtered = state.reliefGroupFilter === 'all'
    ? categories
    : categories.filter(c => c.group === state.reliefGroupFilter);

  const poolEntries = Object.values(s.parentTotals);

  return `
    <div class="stack">
      <!-- Combined Cap Summary Strip -->
      <div class="grid grid-4">
        ${poolEntries.map(pool => {
          const pct = pool.limit > 0 ? Math.min(100, Math.round((pool.used / pool.limit) * 100)) : 0;
          return `
            <div class="stat-card">
              <div class="row-between">
                <span class="badge badge-neutral">${esc(pool.box)} Pool</span>
                <span style="font-size:11.5px;font-weight:700;color:var(--text-soft);">${pct}%</span>
              </div>
              <div style="font-size:12.5px;font-weight:600;margin-top:6px;">${esc(pool.label)}</div>
              <div class="stat-value" style="font-size:17px;">${fmtRMShort(pool.used)} <span style="font-size:12px;font-weight:500;color:var(--text-soft);">/ ${fmtRMShort(pool.limit)}</span></div>
              <div class="progress mt-12" style="margin-top:8px;"><div class="progress-fill ${pct >= 100 ? 'full' : ''}" style="width:${pct}%"></div></div>
            </div>
          `;
        }).join('')}
      </div>

      <!-- Filter Chips -->
      <div class="row-between wrap">
        <div class="chip-row">
          <button class="chip ${state.reliefGroupFilter === 'all' ? 'active' : ''}" data-group="all">All Reliefs</button>
          ${RELIEF_GROUPS.map(g => `
            <button class="chip ${state.reliefGroupFilter === g.id ? 'active' : ''}" data-group="${g.id}">${esc(g.short)}</button>
          `).join('')}
        </div>
        <button class="btn btn-primary btn-sm" data-open-add="">${ICONS.camera} Add / Scan</button>
      </div>

      <!-- Relief Cards -->
      <div class="stack" style="gap:12px;">
        ${filtered.map(cat => {
          const r = s.categoryResults[cat.id];
          const pct = r.effectiveLimit > 0 ? Math.min(100, Math.round((r.claimed / r.effectiveLimit) * 100)) : 0;
          const isOpen = state.expandedCats.has(cat.id);
          return `
            <article class="relief-card">
              <div class="relief-head">
                <div style="min-width:0;">
                  <div class="row wrap" style="gap:6px;margin-bottom:4px;">
                    <span class="badge badge-primary">${esc(cat.box)}</span>
                    ${cat.subLimitOf ? '<span class="badge badge-warning">Sub-limit</span>' : ''}
                    ${r.missingReceiptCount > 0 ? `<span class="badge badge-danger">${r.missingReceiptCount} missing receipt</span>` : ''}
                    ${r.eaIncluded > 0 ? `<span class="badge badge-info">Includes EA Form: ${fmtRMShort(r.eaIncluded)}</span>` : ''}
                    ${pct >= 100 ? '<span class="badge badge-success">Maxed out</span>' : ''}
                  </div>
                  <h3 class="relief-title">${esc(cat.title)}</h3>
                  <p class="relief-desc">${esc(cat.description)}</p>
                </div>
                <div class="relief-nums">
                  <div class="relief-claimed">${fmtRMShort(r.claimed)}</div>
                  <div class="relief-limit">of ${fmtRMShort(r.effectiveLimit)}</div>
                </div>
              </div>

              <div class="progress mt-12">
                <div class="progress-fill ${pct >= 100 ? 'full' : r.parentCapNote ? 'warn' : ''}" style="width:${pct}%"></div>
              </div>

              ${r.parentCapNote ? `<div class="field-hint" style="color:var(--warning);margin-top:6px;">⚠ ${esc(r.parentCapNote)}</div>` : ''}

              <div class="relief-meta-row">
                <div style="font-size:12px;color:var(--text-soft);">
                  ${r.remaining > 0
                    ? `${fmtRMShort(r.remaining)} remaining${s.marginalRate > 0 ? ` • saves up to ${fmtRMShort(round2(r.remaining * s.marginalRate))}` : ''}`
                    : r.spent > r.claimed
                      ? `Logged ${fmtRMShort(r.spent)} (capped at limit)`
                      : 'Limit reached'}
                </div>
                <div class="row" style="gap:6px;">
                  <button class="btn btn-ghost btn-sm" data-toggle-cat="${cat.id}">${isOpen ? 'Hide rules' : 'Rules & logs'}${r.entries.length ? ` (${r.entries.length})` : ''}</button>
                  <button class="btn btn-secondary btn-sm" data-add-cat="${cat.id}">+ Add</button>
                </div>
              </div>

              ${isOpen ? `
                <div class="relief-details">
                  <div><strong>What qualifies:</strong> ${esc(cat.qualifies)}</div>
                  <div style="margin-top:4px;"><strong>Tip:</strong> ${esc(cat.tip)}</div>
                </div>
                ${r.entries.length > 0 ? `
                  <div class="relief-entries">
                    ${r.entries.map(e => `
                      <div class="mini-entry">
                        <div>
                          <div class="mini-entry-title">${esc(e.merchant || 'Unnamed entry')}</div>
                          <div class="mini-entry-sub">${esc(e.date)}${e.description ? ` • ${esc(e.description)}` : ''}</div>
                        </div>
                        <div class="row" style="gap:6px;">
                          ${e.hasReceipt
                            ? `<button class="btn btn-ghost btn-sm" data-view-receipt="${e.id}">Receipt</button>`
                            : '<span class="badge badge-danger">No receipt</span>'}
                          <strong style="font-variant-numeric:tabular-nums;">${fmtRMShort(e.amount)}</strong>
                          <button class="btn btn-ghost btn-sm" data-edit-entry="${e.id}">Edit</button>
                        </div>
                      </div>
                    `).join('')}
                  </div>
                ` : '<div class="field-hint" style="margin-top:10px;">No individual receipt entries logged under this category yet.</div>'}
              ` : ''}
            </article>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

// ---- VIEW: Receipt Vault ----
function viewVault(s) {
  const cats = getReliefCategories(state.year);
  const catMap = Object.fromEntries(cats.map(c => [c.id, c]));

  let list = s.yearEntries.slice();
  if (state.vaultFilter === 'missing') list = list.filter(e => !e.hasReceipt);
  else if (state.vaultFilter === 'with_receipt') list = list.filter(e => e.hasReceipt);
  else if (state.vaultFilter !== 'all') list = list.filter(e => e.categoryId === state.vaultFilter);

  if (state.vaultSearch.trim()) {
    const q = state.vaultSearch.trim().toLowerCase();
    list = list.filter(e =>
      (e.merchant || '').toLowerCase().includes(q) ||
      (e.description || '').toLowerCase().includes(q) ||
      (e.ocrText || '').toLowerCase().includes(q) ||
      (catMap[e.categoryId]?.title || '').toLowerCase().includes(q)
    );
  }

  return `
    <div class="stack">
      <div class="card" style="padding:14px 16px;">
        <div class="row wrap" style="gap:10px;">
          <input type="search" id="vaultSearchInput" class="input" style="flex:1;min-width:190px;" placeholder="Search merchant, notes, or OCR text…" value="${esc(state.vaultSearch)}" />
          <select id="vaultFilterSelect" class="select" style="width:auto;min-width:180px;">
            <option value="all" ${state.vaultFilter === 'all' ? 'selected' : ''}>All entries (${s.yearEntries.length})</option>
            <option value="missing" ${state.vaultFilter === 'missing' ? 'selected' : ''}>Missing receipt (${s.missingReceiptEntries.length})</option>
            <option value="with_receipt" ${state.vaultFilter === 'with_receipt' ? 'selected' : ''}>Has receipt (${s.totalReceipts})</option>
            <optgroup label="By Category">
              ${cats.map(c => `<option value="${c.id}" ${state.vaultFilter === c.id ? 'selected' : ''}>${esc(c.box)} — ${esc(c.title)}</option>`).join('')}
            </optgroup>
          </select>
          <button class="btn btn-primary" data-open-add="">${ICONS.camera} Scan / Upload</button>
        </div>
      </div>

      ${state.storageEst ? `
        <div class="row-between wrap" style="font-size:12px;color:var(--text-soft);padding:0 4px;">
          <span>LHDN requires keeping receipts for <strong>7 years</strong>. All ${s.meta.label} items are tagged <span class="badge badge-info">Keep until ${state.year + 7}</span></span>
          <span>Local vault usage: ${formatBytes(state.storageEst.usageBytes)}</span>
        </div>
      ` : ''}

      ${list.length === 0 ? `
        <div class="card empty-state">
          <h4>No receipts found</h4>
          <p>${s.yearEntries.length === 0 ? `Snap a photo of any receipt for ${s.meta.label} to run OCR and store it safely in your 7-year local vault.` : 'Try adjusting your search or filter.'}</p>
          <button class="btn btn-primary" data-open-add="">${ICONS.camera} Scan First Receipt</button>
        </div>
      ` : `
        <div class="vault-grid">
          ${list.map(e => {
            const cat = catMap[e.categoryId];
            return `
              <article class="receipt-card">
                <div class="receipt-thumb-box" data-view-receipt="${e.id}" data-has-receipt="${e.hasReceipt ? '1' : '0'}">
                  ${e.hasReceipt
                    ? `<img data-thumb-id="${e.id}" alt="Receipt" style="display:none;" /><div class="receipt-thumb-placeholder" data-thumb-ph="${e.id}">Loading receipt…</div>`
                    : `<div class="receipt-thumb-placeholder"><div style="color:var(--danger);font-weight:700;">Missing Receipt</div><div>Tap Edit to attach photo</div></div>`}
                </div>
                <div class="row-between" style="align-items:flex-start;">
                  <div style="min-width:0;">
                    <div style="font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(e.merchant || 'Unnamed Merchant')}</div>
                    <div style="font-size:12px;color:var(--text-soft);">${esc(e.date)}</div>
                  </div>
                  <div class="receipt-amount">${fmtRMShort(e.amount)}</div>
                </div>
                <div class="row wrap" style="gap:6px;">
                  <span class="badge badge-primary">${esc(cat?.box || '?')} ${esc((cat?.title || 'Relief').slice(0, 26))}${(cat?.title || '').length > 26 ? '…' : ''}</span>
                  <span class="badge badge-neutral">Keep → ${e.year + 7}</span>
                </div>
                ${e.description ? `<div style="font-size:12px;color:var(--text-muted);">${esc(e.description)}</div>` : ''}
                <div class="row-between" style="margin-top:auto;padding-top:6px;border-top:1px solid var(--border);">
                  <button class="btn btn-ghost btn-sm" data-edit-entry="${e.id}">Edit</button>
                  <div class="row" style="gap:4px;">
                    ${e.hasReceipt ? `<button class="btn btn-secondary btn-sm" data-view-receipt="${e.id}">View</button>` : `<button class="btn btn-danger btn-sm" data-edit-entry="${e.id}">Attach</button>`}
                    <button class="btn btn-ghost btn-sm" style="color:var(--danger);" data-delete-entry="${e.id}">Delete</button>
                  </div>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      `}
    </div>
  `;
}

async function hydrateVaultThumbnails() {
  const imgs = document.querySelectorAll('img[data-thumb-id]');
  for (const img of imgs) {
    const id = img.getAttribute('data-thumb-id');
    const ph = document.querySelector(`[data-thumb-ph="${id}"]`);
    let url = state.receiptThumbCache.get(id);
    if (!url) {
      const rec = await getReceipt(id);
      if (rec && rec.dataUrl) {
        url = rec.dataUrl;
        state.receiptThumbCache.set(id, url);
      }
    }
    if (url && url.startsWith('data:image/')) {
      img.src = url;
      img.style.display = 'block';
      if (ph) ph.style.display = 'none';
    } else if (url && ph) {
      ph.innerHTML = '<strong>PDF Document Attached</strong><div style="margin-top:4px;">Tap View to download</div>';
    }
  }
}

// ---- VIEW: Income & Tax ----
function viewIncome(s) {
  const p = s.profile || state.profile;
  return `
    <div class="stack">
      <div class="grid grid-2">
        <!-- EA Form Income -->
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Employment Income (EA Form)</h2>
              <p class="card-sub">All figures save automatically for ${s.meta.label}</p>
            </div>
            <span class="badge badge-primary">Auto-saved</span>
          </div>
          <div class="stack" style="gap:12px;">
            ${numField('salary', 'Gross Annual Salary', p.salary, 'Total basic salary for Jan – Dec ' + state.year)}
            ${numField('bonus', 'Bonus / Commissions', p.bonus, 'Annual bonus, 13th month, or commission')}
            ${numField('allowances', 'Taxable Allowances & BIK', p.allowances, 'Car/phone allowances, benefits-in-kind (exclude exempt amounts)')}
            ${numField('otherIncome', 'Other Statutory Income (if any)', p.otherIncome, 'Dividends/interest/misc taxable income')}
            <hr style="border:none;border-top:1px solid var(--border);margin:4px 0;" />
            ${numField('pcbPaid', 'Total PCB / MTD Paid', p.pcbPaid, 'Monthly tax deductions shown on your EA Form')}
            ${numField('zakatPaid', 'Zakat & Fitrah Paid (Tax Rebate)', p.zakatPaid, 'Deducted ringgit-for-ringgit from your final tax payable')}
          </div>
        </div>

        <!-- EA Deductions & Family Status -->
        <div class="stack">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">EA Form Statutory Deductions</h2>
                <p class="card-sub">Combined automatically with your logged receipts</p>
              </div>
            </div>
            <div class="stack" style="gap:12px;">
              ${numField('epfFromEa', 'EPF / KWSP from EA Form', p.epfFromEa, 'Combined cap RM4,000 (+ up to RM3,000 unused Life Insurance cap)')}
              ${numField('socsoFromEa', 'SOCSO / PERKESO & EIS from EA Form', p.socsoFromEa, 'Capped at RM350')}
              <div class="toggle-row">
                <div>
                  <strong>Use Voluntary EPF Overflow</strong>
                  <small>Allow excess EPF above RM4,000 to fill unused Life Insurance RM3,000 cap</small>
                </div>
                <label class="switch">
                  <input type="checkbox" data-profile-bool="useVoluntaryEpfOverflow" ${p.useVoluntaryEpfOverflow !== false ? 'checked' : ''} />
                  <span></span>
                </label>
              </div>
              <div class="toggle-row">
                <div>
                  <strong>First Home Price ≤ RM500,000</strong>
                  <small>Toggle off for RM500k–RM750k tier (RM5,000 cap instead of RM7,000)</small>
                </div>
                <label class="switch">
                  <input type="checkbox" data-profile-bool="firstHomeUnder500k" ${p.firstHomeUnder500k !== false ? 'checked' : ''} />
                  <span></span>
                </label>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Family &amp; Automatic Reliefs</h2>
                <p class="card-sub">Individual resident relief: ${fmtRMShort(s.meta.individualRelief)}</p>
              </div>
            </div>
            <div class="stack" style="gap:10px;">
              <div class="toggle-row">
                <div>
                  <strong>Spouse Relief / Alimony (RM4,000)</strong>
                  <small>Spouse with no income or legally documented alimony</small>
                </div>
                <label class="switch">
                  <input type="checkbox" data-profile-bool="hasSpouseRelief" ${p.hasSpouseRelief ? 'checked' : ''} />
                  <span></span>
                </label>
              </div>
              <div class="toggle-row">
                <div>
                  <strong>Disabled Individual (RM7,000)</strong>
                  <small>Registered OKU taxpayer</small>
                </div>
                <label class="switch">
                  <input type="checkbox" data-profile-bool="isDisabledSelf" ${p.isDisabledSelf ? 'checked' : ''} />
                  <span></span>
                </label>
              </div>
              ${p.hasSpouseRelief ? `
                <div class="toggle-row">
                  <div>
                    <strong>Disabled Spouse (RM6,000)</strong>
                    <small>Additional relief for disabled spouse</small>
                  </div>
                  <label class="switch">
                    <input type="checkbox" data-profile-bool="isDisabledSpouse" ${p.isDisabledSpouse ? 'checked' : ''} />
                    <span></span>
                  </label>
                </div>
              ` : ''}
              <div class="grid grid-2" style="gap:10px;margin-top:4px;">
                ${intField('childrenUnder18', 'Children < 18 (RM2,000 ea)', p.childrenUnder18)}
                ${intField('childrenHigherEd', 'Child 18+ Higher Ed (RM8,000 ea)', p.childrenHigherEd)}
                ${intField('childrenDisabled', 'Disabled Child (RM6,000 ea)', p.childrenDisabled)}
                ${intField('childrenDisabledHigherEd', 'Disabled Higher Ed (RM14,000 ea)', p.childrenDisabledHigherEd)}
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Bracket Breakdown -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${s.meta.label} Progressive Tax Breakdown</h2>
            <p class="card-sub">Chargeable income: ${fmtRM(s.chargeableIncome)} • Gross tax: ${fmtRM(s.grossTax)} • Rebates: −${fmtRM(s.totalRebates)} • Net tax: ${fmtRM(s.netTaxPayable)}</p>
          </div>
          <span class="badge ${s.isRefund ? 'badge-success' : 'badge-warning'}">
            ${s.isRefund ? `Refund ${fmtRMShort(s.refundAmount)}` : `Balance ${fmtRMShort(s.payableAmount)}`}
          </span>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Chargeable Income Band (RM)</th>
                <th class="num">Rate</th>
                <th class="num">Income in Band</th>
                <th class="num">Tax in Band</th>
              </tr>
            </thead>
            <tbody>
              ${s.brackets.map(b => `
                <tr class="${b.isCurrent ? 'current-band' : ''}">
                  <td>
                    ${b.max === Infinity
                      ? `Above ${b.min.toLocaleString('en-MY')}`
                      : `${(b.min === 0 ? 0 : b.min + 1).toLocaleString('en-MY')} – ${b.max.toLocaleString('en-MY')}`}
                    ${b.isCurrent ? ' <span class="badge badge-primary" style="margin-left:6px;">Your band</span>' : ''}
                  </td>
                  <td class="num">${Math.round(b.rate * 100)}%</td>
                  <td class="num">${fmtRM(b.taxableInBand)}</td>
                  <td class="num">${fmtRM(b.taxInBand)}</td>
                </tr>
              `).join('')}
              <tr style="font-weight:700;background:var(--surface-alt);">
                <td colspan="3">Total Gross Tax</td>
                <td class="num">${fmtRM(s.grossTax)}</td>
              </tr>
              ${s.lowIncomeRebateSelf > 0 ? `
                <tr><td colspan="3">Less: Individual Tax Rebate (Chargeable ≤ RM35,000)</td><td class="num" style="color:var(--success);">−${fmtRM(s.lowIncomeRebateSelf)}</td></tr>
              ` : ''}
              ${s.lowIncomeRebateSpouse > 0 ? `
                <tr><td colspan="3">Less: Spouse Tax Rebate (Chargeable ≤ RM35,000)</td><td class="num" style="color:var(--success);">−${fmtRM(s.lowIncomeRebateSpouse)}</td></tr>
              ` : ''}
              ${s.zakatRebateApplied > 0 ? `
                <tr><td colspan="3">Less: Zakat &amp; Fitrah Rebate</td><td class="num" style="color:var(--success);">−${fmtRM(s.zakatRebateApplied)}</td></tr>
              ` : ''}
              <tr style="font-weight:800;">
                <td colspan="3">Net Tax Payable</td>
                <td class="num">${fmtRM(s.netTaxPayable)}</td>
              </tr>
              <tr>
                <td colspan="3">Less: PCB / MTD Paid</td>
                <td class="num">−${fmtRM(s.pcbPaid)}</td>
              </tr>
              <tr style="font-weight:800;font-size:14px;">
                <td colspan="3">${s.isRefund ? 'Estimated Refund from LHDN' : 'Balance Tax Payable to LHDN'}</td>
                <td class="num" style="color:${s.isRefund ? 'var(--success)' : 'var(--warning)'};">${fmtRM(s.isRefund ? s.refundAmount : s.payableAmount)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function numField(key, label, value, hint) {
  return `
    <div class="field">
      <label for="pf_${key}">${esc(label)}</label>
      <div class="input-prefix">
        <span>RM</span>
        <input type="number" step="0.01" min="0" id="pf_${key}" data-profile-num="${key}" class="input" value="${value ? value : ''}" placeholder="0.00" />
      </div>
      ${hint ? `<div class="field-hint">${esc(hint)}</div>` : ''}
    </div>
  `;
}

function intField(key, label, value) {
  return `
    <div class="field">
      <label for="pf_${key}">${esc(label)}</label>
      <input type="number" step="1" min="0" max="20" id="pf_${key}" data-profile-int="${key}" class="input" value="${value || 0}" />
    </div>
  `;
}

// ---- VIEW: MyTax Guide & Backup ----
function viewMyTax(s) {
  const claimedCats = Object.values(s.categoryResults).filter(c => c.claimed > 0);

  return `
    <div class="stack">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Form BE e-Filing Cheat Sheet (${s.meta.label})</h2>
            <p class="card-sub">Copy figures directly into LHDN’s official MyTax portal • ${esc(s.meta.filingWindow)}</p>
          </div>
          <div class="row wrap no-print">
            <button class="btn btn-secondary btn-sm" id="btnPrintSummary">Print / Save PDF</button>
            <button class="btn btn-secondary btn-sm" id="btnExportCsv">Export CSV</button>
          </div>
        </div>

        <div style="border:1px solid var(--border);border-radius:var(--radius-md);overflow:hidden;">
          ${mytaxRow('B1', 'Statutory Employment Income', s.totalIncome)}
          ${mytaxRow('F1', 'Individual Relief (Automatic)', s.meta.individualRelief)}
          ${s.automaticReliefs.filter(r => r.id !== 'individual').map(r => mytaxRow(r.box, r.title, r.amount)).join('')}
          ${claimedCats.map(c => mytaxRow(c.box, c.title, c.claimed)).join('')}
          ${mytaxRow('SUM', 'Total Tax Reliefs', s.totalReliefs, true)}
          ${mytaxRow('C1', 'Chargeable Income (Income − Reliefs)', s.chargeableIncome, true)}
          ${mytaxRow('G1', 'Income Tax Charged (Before Rebates)', s.grossTax)}
          ${s.lowIncomeRebateSelf > 0 ? mytaxRow('G2a', 'Individual Tax Rebate', s.lowIncomeRebateSelf) : ''}
          ${s.lowIncomeRebateSpouse > 0 ? mytaxRow('G2b', 'Spouse Tax Rebate', s.lowIncomeRebateSpouse) : ''}
          ${s.zakatRebateApplied > 0 ? mytaxRow('G3', 'Zakat & Fitrah Rebate', s.zakatRebateApplied) : ''}
          ${mytaxRow('G4', 'Total Tax Payable (After Rebates)', s.netTaxPayable, true)}
          ${mytaxRow('G5', 'PCB / MTD Deductions Already Paid', s.pcbPaid)}
          ${mytaxRow(s.isRefund ? 'REF' : 'DUE', s.isRefund ? 'Estimated Tax Refund' : 'Estimated Balance Tax Payable', s.isRefund ? s.refundAmount : s.payableAmount, true)}
        </div>
      </div>

      <div class="grid grid-2 no-print">
        <!-- Audit Readiness Checklist -->
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">e-Filing Audit Checklist</h2>
              <p class="card-sub">Keep supporting documents until <strong>${state.year + 7}</strong></p>
            </div>
            <span class="badge ${s.auditScore === 100 ? 'badge-success' : 'badge-warning'}">${s.auditScore}% ready</span>
          </div>
          <div class="stack" style="gap:9px;font-size:13px;">
            <div>${s.totalIncome > 0 ? '✅' : '⬜'} EA Form income figures entered</div>
            <div>${s.pcbPaid > 0 || s.totalIncome === 0 ? '✅' : '⬜'} PCB / MTD total confirmed from EA Form</div>
            <div>${s.missingReceiptEntries.length === 0 ? '✅' : '⚠️'} Every claimed entry has a receipt photo (${s.missingReceiptEntries.length} missing)</div>
            <div>✅ Remember to download your backup ZIP/JSON below before clearing browser data</div>
            <div>⬜ Submit final return manually on <strong>mytax.hasil.gov.my</strong></div>
          </div>
        </div>

        <!-- Backup & Data Management -->
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Backup &amp; Restore</h2>
              <p class="card-sub">Keep a yearly `.json` copy in iCloud Drive / PC too</p>
            </div>
          </div>
          <div class="stack" style="gap:10px;">
            <button class="btn btn-primary" id="btnExportBackup">Download Full Backup (.json with receipts)</button>
            <label class="btn btn-secondary" style="cursor:pointer;">
              Restore Backup (.json)
              <input type="file" id="importBackupInput" accept="application/json,.json" hidden />
            </label>
            <button class="btn btn-secondary" id="btnLoadSampleMyTax">Load Sample YA 2026 Data</button>
            <button class="btn btn-danger btn-sm" id="btnResetAll" style="align-self:flex-start;">Clear All Local Data</button>
          </div>
        </div>
      </div>

      ${renderCloudCard()}

      <div class="banner banner-info" style="font-size:12px;">
        <div>
          <strong>Disclaimer:</strong> MyFiskal is an independent personal tracker inspired by Malaysian tax workflows. It is <strong>not affiliated with or endorsed by LHDN / MyTax</strong>. Always verify your final numbers against LHDN’s official e-Filing form and Gazette updates.
        </div>
      </div>
    </div>
  `;
}

function renderCloudCard() {
  const cfg = getCloudConfig();
  const lastStr = cfg.lastSyncAt ? new Date(cfg.lastSyncAt).toLocaleString('en-MY') : 'Never';
  return `
    <div class="card no-print">
      <div class="card-header">
        <div>
          <h2 class="card-title">Cloudflare Auto-Sync (D1 + R2)</h2>
          <p class="card-sub">Sync receipts &amp; tax records automatically between your iPhone and PC. Local-first &amp; offline safe.</p>
        </div>
        <span class="badge ${cfg.enabled ? 'badge-success' : 'badge-neutral'}">${cfg.enabled ? 'Connected' : 'Local Only'}</span>
      </div>
      <div class="grid grid-2" style="gap:12px;">
        <div class="field">
          <label for="cloudUrlInput">Worker URL</label>
          <input type="url" id="cloudUrlInput" class="input" placeholder="https://myfiskal-sync.yourname.workers.dev" value="${esc(cfg.url)}" />
        </div>
        <div class="field">
          <label for="cloudPassInput">Private Sync Passcode</label>
          <input type="password" id="cloudPassInput" class="input" placeholder="Same as SYNC_PASSCODE secret" value="${esc(cfg.passcode)}" />
        </div>
      </div>
      <div class="row-between wrap mt-12" style="gap:10px;">
        <div class="field-hint">
          ${state.syncStatus ? esc(state.syncStatus) : `Last synced: <strong>${esc(lastStr)}</strong>`}
        </div>
        <div class="row wrap" style="gap:8px;">
          ${cfg.enabled ? `
            <button class="btn btn-secondary btn-sm" id="btnCloudSyncNow">${state.isSyncing ? 'Syncing…' : 'Sync Now'}</button>
            <button class="btn btn-danger btn-sm" id="btnCloudDisconnect">Disconnect</button>
          ` : ''}
          <button class="btn btn-primary btn-sm" id="btnCloudConnect">${cfg.enabled ? 'Update & Test' : 'Connect & Sync'}</button>
        </div>
      </div>
    </div>
  `;
}

function mytaxRow(box, label, amount, bold = false) {
  const plainNum = round2(amount).toFixed(2);
  return `
    <div class="mytax-row" style="${bold ? 'background:var(--surface-alt);font-weight:700;' : ''}">
      <div class="row" style="min-width:0;">
        <span class="mytax-box">${esc(box)}</span>
        <span style="font-size:13px;">${esc(label)}</span>
      </div>
      <div class="row" style="gap:8px;flex-shrink:0;">
        <strong style="font-variant-numeric:tabular-nums;">${fmtRM(amount)}</strong>
        <button class="btn btn-ghost btn-sm no-print" data-copy-val="${plainNum}" title="Copy figure">${ICONS.copy}</button>
      </div>
    </div>
  `;
}

// ---- Events Binding ----
function bindViewEvents(summary) {
  document.querySelectorAll('[data-nav]').forEach(btn => {
    btn.addEventListener('click', () => setTab(btn.getAttribute('data-nav')));
  });
  document.querySelectorAll('[data-goto]').forEach(btn => {
    btn.addEventListener('click', () => setTab(btn.getAttribute('data-goto')));
  });
  document.querySelectorAll('[data-open-add]').forEach(btn => {
    btn.addEventListener('click', () => openEntryModal({ categoryId: btn.getAttribute('data-open-add') || '' }));
  });
  document.querySelectorAll('[data-add-cat]').forEach(btn => {
    btn.addEventListener('click', () => openEntryModal({ categoryId: btn.getAttribute('data-add-cat') }));
  });
  document.querySelectorAll('[data-edit-entry]').forEach(btn => {
    btn.addEventListener('click', () => {
      const entry = state.entries.find(e => e.id === btn.getAttribute('data-edit-entry'));
      if (entry) openEntryModal({ entry });
    });
  });
  document.querySelectorAll('[data-delete-entry]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-delete-entry');
      if (!confirm('Delete this entry and its stored receipt?')) return;
      await deleteEntry(id);
      state.receiptThumbCache.delete(id);
      bgPush(deleteRemoteEntry(id), 'entry delete');
      await loadData();
      toast('Entry deleted');
      render();
    });
  });
  document.querySelectorAll('[data-view-receipt]').forEach(el => {
    el.addEventListener('click', () => {
      const hasR = el.getAttribute('data-has-receipt');
      if (hasR === '0') {
        const entry = state.entries.find(e => e.id === el.getAttribute('data-view-receipt'));
        if (entry) openEntryModal({ entry });
        return;
      }
      openReceiptViewer(el.getAttribute('data-view-receipt'));
    });
  });

  // Dashboard specifics
  const heroScan = document.getElementById('heroScanBtn');
  if (heroScan) heroScan.addEventListener('click', () => openEntryModal({ triggerFile: true }));
  const filterMissing = document.getElementById('btnFilterMissing');
  if (filterMissing) filterMissing.addEventListener('click', () => {
    state.vaultFilter = 'missing';
    setTab('vault');
  });
  const btnLoadSample = document.getElementById('btnLoadSample');
  if (btnLoadSample) btnLoadSample.addEventListener('click', loadSampleData);

  // Relief tracker chips & expand
  document.querySelectorAll('[data-group]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.reliefGroupFilter = btn.getAttribute('data-group');
      render();
    });
  });
  document.querySelectorAll('[data-toggle-cat]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-toggle-cat');
      if (state.expandedCats.has(id)) state.expandedCats.delete(id);
      else state.expandedCats.add(id);
      render();
    });
  });

  // Vault search & filter
  const searchEl = document.getElementById('vaultSearchInput');
  if (searchEl) {
    searchEl.addEventListener('input', (e) => {
      state.vaultSearch = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const ref = document.getElementById('vaultSearchInput');
      if (ref) { ref.focus(); ref.setSelectionRange(pos, pos); }
    });
  }
  const filterEl = document.getElementById('vaultFilterSelect');
  if (filterEl) {
    filterEl.addEventListener('change', (e) => {
      state.vaultFilter = e.target.value;
      render();
    });
  }

  // Income & Profile auto-save (debounced)
  let saveTimer = null;
  const queueProfileSave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const saved = await saveProfile(state.profile);
      bgPush(pushProfile(saved), 'profile');
    }, 180);
  };
  document.querySelectorAll('[data-profile-num]').forEach(inp => {
    inp.addEventListener('change', async (e) => {
      const key = e.target.getAttribute('data-profile-num');
      state.profile[key] = Math.max(0, parseFloat(e.target.value) || 0);
      const saved = await saveProfile(state.profile);
      bgPush(pushProfile(saved), 'profile');
      render();
    });
  });
  document.querySelectorAll('[data-profile-int]').forEach(inp => {
    inp.addEventListener('change', async (e) => {
      const key = e.target.getAttribute('data-profile-int');
      state.profile[key] = Math.max(0, Math.floor(parseInt(e.target.value, 10) || 0));
      const saved = await saveProfile(state.profile);
      bgPush(pushProfile(saved), 'profile');
      render();
    });
  });
  document.querySelectorAll('[data-profile-bool]').forEach(inp => {
    inp.addEventListener('change', async (e) => {
      const key = e.target.getAttribute('data-profile-bool');
      state.profile[key] = e.target.checked;
      const saved = await saveProfile(state.profile);
      bgPush(pushProfile(saved), 'profile');
      render();
    });
  });

  // MyTax actions
  document.querySelectorAll('[data-copy-val]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const val = btn.getAttribute('data-copy-val');
      try {
        await navigator.clipboard.writeText(val);
        toast(`Copied RM ${val}`);
      } catch {
        toast(`Value: ${val}`);
      }
    });
  });

  const printBtn = document.getElementById('btnPrintSummary');
  if (printBtn) printBtn.addEventListener('click', () => window.print());

  const csvBtn = document.getElementById('btnExportCsv');
  if (csvBtn) csvBtn.addEventListener('click', () => exportCsv(summary));

  const expBtn = document.getElementById('btnExportBackup');
  if (expBtn) expBtn.addEventListener('click', async () => {
    const payload = await exportBackup(true);
    downloadBlob(
      JSON.stringify(payload),
      `myfiskal-backup-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
    toast('Full backup downloaded');
  });

  const impInput = document.getElementById('importBackupInput');
  if (impInput) impInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = await importBackup(JSON.parse(text));
      state.receiptThumbCache.clear();
      await loadData();
      render();
      toast(`Restored ${result.entries} entries & ${result.receipts} receipts`);
    } catch (err) {
      alert('Failed to restore backup: ' + err.message);
    }
    e.target.value = '';
  });

  const btnSampleMyTax = document.getElementById('btnLoadSampleMyTax');
  if (btnSampleMyTax) btnSampleMyTax.addEventListener('click', loadSampleData);

  const resetBtn = document.getElementById('btnResetAll');
  if (resetBtn) resetBtn.addEventListener('click', async () => {
    if (!confirm('Delete ALL local profiles, entries, and stored receipts? This cannot be undone unless you have a backup.')) return;
    const cfg = getCloudConfig();
    const alsoCloud = cfg.enabled && confirm('Also delete all synced data & receipts from Cloudflare?');
    await clearAllData();
    if (alsoCloud) {
      try { await resetRemoteCloud(); } catch (err) { toast(`Cloud reset failed: ${err.message}`); }
    }
    state.receiptThumbCache.clear();
    await loadData();
    render();
    toast(alsoCloud ? 'Local & Cloudflare data cleared' : 'All local data cleared');
  });

  // Cloudflare Cloud Sync controls
  const btnConnect = document.getElementById('btnCloudConnect');
  if (btnConnect) btnConnect.addEventListener('click', async () => {
    const url = (document.getElementById('cloudUrlInput')?.value || '').trim().replace(/\/+$/, '');
    const passcode = (document.getElementById('cloudPassInput')?.value || '').trim();
    if (!url || !passcode) {
      toast('Enter both your Worker URL and Sync Passcode');
      return;
    }
    btnConnect.disabled = true;
    btnConnect.textContent = 'Testing…';
    try {
      await testCloudConnection(url, passcode);
      saveCloudConfig({ enabled: true, url, passcode, lastSyncAt: 0 });
      toast('Cloudflare connected! Syncing now…');
      await syncNow({ silent: false });
    } catch (err) {
      alert('Cloudflare connection failed: ' + err.message);
      btnConnect.disabled = false;
      btnConnect.textContent = 'Connect & Sync';
    }
  });

  const btnSync = document.getElementById('btnCloudSyncNow');
  if (btnSync) btnSync.addEventListener('click', () => syncNow({ silent: false }));

  const btnDisc = document.getElementById('btnCloudDisconnect');
  if (btnDisc) btnDisc.addEventListener('click', () => {
    if (!confirm('Disconnect Cloudflare sync? Your data stays safe both locally and in Cloudflare.')) return;
    clearCloudConfig();
    state.syncStatus = '';
    render();
    toast('Disconnected from Cloudflare');
  });
}

// ---- CSV Export ----
function exportCsv(s) {
  const headers = ['Year', 'Date', 'Box', 'Category', 'Merchant', 'Amount_RM', 'Has_Receipt', 'Retain_Until', 'Notes'];
  const rows = s.yearEntries.map(e => {
    const cat = s.categoryResults[e.categoryId];
    return [
      e.year,
      e.date,
      cat?.box || '',
      cat?.title || e.categoryId,
      e.merchant,
      round2(e.amount).toFixed(2),
      e.hasReceipt ? 'Yes' : 'No',
      e.year + 7,
      e.description,
    ].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',');
  });
  const csv = [headers.join(','), ...rows].join('\r\n');
  downloadBlob(csv, `myfiskal-YA${s.year}-reliefs.csv`, 'text/csv;charset=utf-8');
  toast('CSV exported');
}

function downloadBlob(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---- Entry / Receipt Scanner Modal ----
function populateModalCategories(year, selectedId) {
  const sel = document.getElementById('entryCategory');
  const cats = getReliefCategories(Number(year));
  sel.innerHTML = cats.map(c =>
    `<option value="${c.id}" ${c.id === selectedId ? 'selected' : ''}>${esc(c.box)} — ${esc(c.title)} (max RM${c.limit.toLocaleString('en-MY')})</option>`
  ).join('');
  updateModalCategoryHint();
}

function updateModalCategoryHint() {
  const year = Number(document.getElementById('entryYear').value);
  const catId = document.getElementById('entryCategory').value;
  const cat = getReliefCategories(year).find(c => c.id === catId);
  document.getElementById('entryCategoryHint').textContent = cat
    ? `Qualifies: ${cat.qualifies}`
    : '';
}

function setModalPreview(record) {
  const idle = document.getElementById('dropzoneIdle');
  const prev = document.getElementById('dropzonePreview');
  const img = document.getElementById('receiptPreviewImg');
  const pdf = document.getElementById('receiptPdfLabel');
  const ocrBtn = document.getElementById('btnRunOcr');

  if (!record || !record.dataUrl) {
    idle.style.display = 'block';
    prev.style.display = 'none';
    img.removeAttribute('src');
    pdf.style.display = 'none';
    return;
  }

  idle.style.display = 'none';
  prev.style.display = 'block';
  if (record.mimeType && record.mimeType.startsWith('image/')) {
    img.src = record.dataUrl;
    img.style.display = 'block';
    pdf.style.display = 'none';
    ocrBtn.style.display = 'inline-flex';
  } else {
    img.style.display = 'none';
    pdf.textContent = record.fileName || 'Document attached';
    pdf.style.display = 'inline-flex';
    ocrBtn.style.display = 'none';
  }
}

async function openEntryModal({ entry = null, categoryId = '', triggerFile = false } = {}) {
  state.editingEntry = entry;
  state.modalReceipt = undefined;
  state.modalOcrText = entry?.ocrText || '';

  const yr = entry ? entry.year : state.year;
  document.getElementById('entryModalTitle').textContent = entry ? 'Edit Entry / Receipt' : 'Add Relief / Scan Receipt';
  document.getElementById('entryId').value = entry?.id || '';
  document.getElementById('entryYear').value = String(yr);
  populateModalCategories(yr, entry?.categoryId || categoryId || 'lifestyle');
  document.getElementById('entryAmount').value = entry ? entry.amount : '';
  document.getElementById('entryDate').value = entry?.date || (yr === new Date().getFullYear() ? new Date().toISOString().slice(0, 10) : `${yr}-06-15`);
  document.getElementById('entryMerchant').value = entry?.merchant || '';
  document.getElementById('entryDesc').value = entry?.description || '';
  document.getElementById('ocrStatusWrap').style.display = 'none';

  if (entry && entry.hasReceipt) {
    const rec = await getReceipt(entry.id);
    setModalPreview(rec);
  } else {
    setModalPreview(null);
  }

  document.getElementById('entryModal').classList.add('open');

  // Show the 3-option picker (Take Photo / Photo Library / Upload PDF) instead of forcing one picker on iOS
  if (triggerFile) {
    document.getElementById('btnPickCamera')?.focus();
  }
}

async function handleSelectedReceiptFile(file) {
  if (!file) return;
  try {
    const compressed = await compressReceiptImage(file);
    state.modalReceipt = compressed;
    setModalPreview(compressed);
    if (compressed.isImage) {
      await executeOcrOnModalImage(compressed.dataUrl);
    } else {
      toast('Document attached (manual amount entry)');
    }
  } catch (err) {
    alert('Could not process receipt file: ' + err.message);
  }
}

async function executeOcrOnModalImage(dataUrl) {
  const wrap = document.getElementById('ocrStatusWrap');
  const txt = document.getElementById('ocrStatusText');
  const pct = document.getElementById('ocrPct');
  const bar = document.getElementById('ocrBar');
  wrap.style.display = 'block';
  bar.style.width = '5%';
  txt.textContent = 'Starting OCR…';
  pct.textContent = '5%';

  try {
    const rawText = await runReceiptOCR(dataUrl, (p, msg) => {
      bar.style.width = `${p}%`;
      pct.textContent = `${p}%`;
      txt.textContent = msg;
    });
    state.modalOcrText = rawText;
    const parsed = parseMalaysianReceipt(rawText, Number(document.getElementById('entryYear').value));

    const filled = [];
    if (parsed.amount !== null && !document.getElementById('entryAmount').value) {
      document.getElementById('entryAmount').value = parsed.amount.toFixed(2);
      filled.push(`RM${parsed.amount.toFixed(2)}`);
    } else if (parsed.amount !== null && state.editingEntry === null) {
      document.getElementById('entryAmount').value = parsed.amount.toFixed(2);
      filled.push(`RM${parsed.amount.toFixed(2)}`);
    }
    if (parsed.date) {
      document.getElementById('entryDate').value = parsed.date;
      const y = Number(parsed.date.slice(0, 4));
      if (AVAILABLE_YEARS.includes(y)) {
        document.getElementById('entryYear').value = String(y);
        populateModalCategories(y, parsed.suggestedCategoryId || document.getElementById('entryCategory').value);
      }
      filled.push(parsed.date);
    }
    if (parsed.merchant) {
      document.getElementById('entryMerchant').value = parsed.merchant;
      filled.push(parsed.merchant);
    }
    if (parsed.suggestedCategoryId) {
      document.getElementById('entryCategory').value = parsed.suggestedCategoryId;
      updateModalCategoryHint();
    }

    txt.textContent = filled.length ? `Auto-filled: ${filled.join(' • ')}` : 'OCR finished — please confirm details manually.';
    toast(filled.length ? 'Receipt scanned & auto-filled!' : 'Scan complete — verify fields');
  } catch (err) {
    bar.style.width = '0%';
    pct.textContent = '';
    txt.textContent = err.message || 'OCR unavailable offline. Photo is still attached!';
    toast('Photo attached — enter details manually');
  }
}

async function openReceiptViewer(entryId) {
  const entry = state.entries.find(e => e.id === entryId);
  const rec = await getReceipt(entryId);
  if (!rec || !rec.dataUrl) {
    toast('Receipt file not found locally.');
    return;
  }
  document.getElementById('viewerTitle').textContent = `${entry?.merchant || 'Receipt'} • ${fmtRMShort(entry?.amount || 0)}`;
  const dl = document.getElementById('viewerDownload');
  dl.href = rec.dataUrl;
  dl.download = rec.fileName || 'receipt.jpg';

  const body = document.getElementById('viewerBody');
  if (rec.mimeType && rec.mimeType.startsWith('image/')) {
    body.innerHTML = `
      <img src="${rec.dataUrl}" class="viewer-img" alt="Stored receipt" />
      <div class="row-between wrap" style="font-size:12px;color:var(--text-soft);">
        <span>Date: ${esc(entry?.date || '')} • ${formatBytes(rec.sizeBytes)}</span>
        <span class="badge badge-info">Keep until ${(entry?.year || state.year) + 7} (LHDN 7-year rule)</span>
      </div>
      ${entry?.ocrText ? `<details style="font-size:12px;color:var(--text-muted);"><summary style="cursor:pointer;font-weight:600;">Extracted OCR Text</summary><pre style="white-space:pre-wrap;background:var(--surface-alt);padding:10px;border-radius:8px;margin-top:6px;">${esc(entry.ocrText)}</pre></details>` : ''}
    `;
  } else {
    body.innerHTML = `
      <div class="empty-state">
        <h4>${esc(rec.fileName || 'Stored Document')}</h4>
        <p>${formatBytes(rec.sizeBytes)} • Saved securely in local IndexedDB vault.</p>
      </div>
    `;
  }
  document.getElementById('viewerModal').classList.add('open');
}

function closeModal(id) {
  document.getElementById(id).classList.remove('open');
}

// ---- Sample Data (YA 2026) ----
async function loadSampleData() {
  const sampleProfile = {
    year: 2026,
    name: 'Sample Taxpayer',
    salary: 84000,
    bonus: 12000,
    allowances: 3600,
    otherIncome: 0,
    pcbPaid: 6850,
    zakatPaid: 500,
    hasSpouseRelief: false,
    isDisabledSelf: false,
    isDisabledSpouse: false,
    childrenUnder18: 0,
    childrenHigherEd: 0,
    childrenDisabled: 0,
    childrenDisabledHigherEd: 0,
    epfFromEa: 4000,
    socsoFromEa: 350,
    useVoluntaryEpfOverflow: true,
    firstHomeUnder500k: true,
  };
  await saveProfile(sampleProfile);

  const sampleEntries = [
    { year: 2026, categoryId: 'lifestyle', amount: 1188, date: '2026-12-10', merchant: 'TM Unifi Fibre', description: 'Home internet subscription (RM99 × 12)', hasReceipt: false },
    { year: 2026, categoryId: 'lifestyle', amount: 342.50, date: '2026-08-19', merchant: 'Popular Bookstore', description: 'Non-fiction books & references', hasReceipt: false },
    { year: 2026, categoryId: 'lifestyle_sports', amount: 429, date: '2026-05-03', merchant: 'Decathlon KL', description: 'Running shoes & badminton racket', hasReceipt: false },
    { year: 2026, categoryId: 'domestic_tourism', amount: 180, date: '2026-07-12', merchant: 'Zoo Negara Malaysia', description: 'Family entrance tickets', hasReceipt: false },
    { year: 2026, categoryId: 'medical_checkup', amount: 480, date: '2026-09-22', merchant: 'BP Healthcare', description: 'Annual full medical check-up', hasReceipt: false },
    { year: 2026, categoryId: 'medical_dental', amount: 260, date: '2026-04-14', merchant: 'Q&M Dental Clinic', description: 'Scaling, polishing & filling', hasReceipt: false },
    { year: 2026, categoryId: 'life_insurance', amount: 2400, date: '2026-12-30', merchant: 'AIA Berhad', description: '2026 Life Insurance tax statement', hasReceipt: false },
    { year: 2026, categoryId: 'education_medical_insurance', amount: 3120, date: '2026-12-30', merchant: 'Prudential Assurance', description: 'Annual medical card premium statement', hasReceipt: false },
    { year: 2026, categoryId: 'prs', amount: 1500, date: '2026-11-28', merchant: 'PPA / PRS Fund', description: 'Year-end PRS top-up', hasReceipt: false },
  ];

  for (const e of sampleEntries) {
    await saveEntry(e);
  }

  state.year = 2026;
  localStorage.setItem('myfiskal_year', '2026');
  document.getElementById('yearSelect').value = '2026';
  await loadData();
  render();
  toast('Sample YA 2026 profile loaded — attach receipts or edit anytime!');
}

// ---- Global Init ----
function initStaticControls() {
  const savedTheme = localStorage.getItem('myfiskal_theme') ||
    (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(savedTheme);

  document.getElementById('themeToggleBtn').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  });

  const yearSel = document.getElementById('yearSelect');
  yearSel.value = String(state.year);
  yearSel.addEventListener('change', (e) => setYear(e.target.value));

  document.getElementById('sidebarScanBtn').addEventListener('click', () => openEntryModal({ triggerFile: true }));
  document.getElementById('topAddBtn').addEventListener('click', () => openEntryModal());

  // Modal close handlers
  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
  });
  document.querySelectorAll('.modal-backdrop').forEach(bd => {
    bd.addEventListener('click', (e) => {
      if (e.target === bd) bd.classList.remove('open');
    });
  });

  // Dropzone events (separate Camera, Photo Library & PDF/File inputs for iOS!)
  const dz = document.getElementById('receiptDropzone');
  const camInput = document.getElementById('receiptCameraInput');
  const photoInput = document.getElementById('receiptPhotoInput');
  const fileInput = document.getElementById('receiptFileInput');

  const wirePicker = (input) => {
    input.addEventListener('change', (e) => {
      if (e.target.files?.[0]) handleSelectedReceiptFile(e.target.files[0]);
      e.target.value = '';
    });
  };
  wirePicker(camInput);
  wirePicker(photoInput);
  wirePicker(fileInput);

  document.getElementById('btnPickCamera').addEventListener('click', (e) => { e.stopPropagation(); camInput.click(); });
  document.getElementById('btnPickPhoto').addEventListener('click', (e) => { e.stopPropagation(); photoInput.click(); });
  document.getElementById('btnPickFile').addEventListener('click', (e) => { e.stopPropagation(); fileInput.click(); });
  document.getElementById('btnChangeFile').addEventListener('click', () => {
    // Show the 3-button picker so user can switch between Camera, Photos, or PDF/File
    document.getElementById('dropzonePreview').style.display = 'none';
    document.getElementById('dropzoneIdle').style.display = 'block';
  });
  document.getElementById('btnRemoveFile').addEventListener('click', () => {
    state.modalReceipt = null;
    setModalPreview(null);
    document.getElementById('ocrStatusWrap').style.display = 'none';
  });
  document.getElementById('btnRunOcr').addEventListener('click', async () => {
    const src = state.modalReceipt?.dataUrl || document.getElementById('receiptPreviewImg').src;
    if (src) await executeOcrOnModalImage(src);
  });

  dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    dz.classList.remove('dragover');
    if (e.dataTransfer.files?.[0]) handleSelectedReceiptFile(e.dataTransfer.files[0]);
  });

  document.getElementById('entryYear').addEventListener('change', (e) => {
    const curCat = document.getElementById('entryCategory').value;
    populateModalCategories(e.target.value, curCat);
  });
  document.getElementById('entryCategory').addEventListener('change', updateModalCategoryHint);

  document.getElementById('entryForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('entryId').value || undefined;
    const year = Number(document.getElementById('entryYear').value);
    const existingHasReceipt = Boolean(state.editingEntry?.hasReceipt);
    const hasReceipt = state.modalReceipt === null
      ? false
      : state.modalReceipt
        ? true
        : existingHasReceipt;

    const entryData = {
      id,
      year,
      categoryId: document.getElementById('entryCategory').value,
      amount: parseFloat(document.getElementById('entryAmount').value) || 0,
      date: document.getElementById('entryDate').value,
      merchant: document.getElementById('entryMerchant').value,
      description: document.getElementById('entryDesc').value,
      ocrText: state.modalOcrText,
      hasReceipt,
      createdAt: state.editingEntry?.createdAt,
    };

    const saved = await saveEntry(entryData, state.modalReceipt);
    if (state.modalReceipt && state.modalReceipt.dataUrl) {
      state.receiptThumbCache.set(saved.id, state.modalReceipt.dataUrl);
      bgPush(pushReceipt(saved.id, saved.year, state.modalReceipt), 'receipt upload');
    } else if (state.modalReceipt === null) {
      state.receiptThumbCache.delete(saved.id);
      bgPush(deleteRemoteReceipt(saved.id), 'receipt delete');
    }
    bgPush(pushEntry(saved), 'entry');

    closeModal('entryModal');
    if (year !== state.year) {
      state.year = year;
      localStorage.setItem('myfiskal_year', String(year));
      document.getElementById('yearSelect').value = String(year);
    }
    await loadData();
    render();
    toast(id ? 'Entry updated' : 'Saved to MyFiskal!');
  });

  // Register Service Worker for offline PWA support
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

(async function bootstrap() {
  initStaticControls();
  await loadData();
  render();
  // Silently pull latest Cloudflare state in background if connected
  const cfg = getCloudConfig();
  if (cfg.enabled && navigator.onLine) {
    syncNow({ silent: true });
  }
})();
