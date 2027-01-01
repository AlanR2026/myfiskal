// Pure calculation engine for LHDN Malaysia Form BE personal income tax

import { FILING_META, PARENT_CAPS, TAX_BRACKETS, getReliefCategories } from './tax-data.js';

export function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function computeProgressiveTax(chargeableIncome, year) {
  const brackets = TAX_BRACKETS[year] || TAX_BRACKETS[2026];
  const income = Math.max(0, Number(chargeableIncome) || 0);
  let totalTax = 0;
  let marginalRate = 0;
  const rows = [];

  for (const b of brackets) {
    const bandWidth = b.max === Infinity ? Infinity : b.max - b.min;
    const taxableInBand = income > b.min ? Math.min(income - b.min, bandWidth) : 0;
    const taxInBand = round2(taxableInBand * b.rate);
    totalTax += taxInBand;
    if (income > b.min) marginalRate = b.rate;
    rows.push({
      min: b.min,
      max: b.max,
      rate: b.rate,
      taxableInBand: round2(taxableInBand),
      taxInBand,
      active: income > b.min,
      isCurrent: income > b.min && income <= b.max,
    });
  }

  return {
    grossTax: round2(totalTax),
    marginalRate,
    brackets: rows,
  };
}

export function calculateTaxSummary(profile, entries, year) {
  const meta = FILING_META[year] || FILING_META[2026];
  const categories = getReliefCategories(year);
  const catMap = Object.fromEntries(categories.map(c => [c.id, c]));

  const yearEntries = (entries || []).filter(e => Number(e.year) === Number(year));

  // 1. Income (EA Form employment income)
  const salary = Math.max(0, Number(profile.salary) || 0);
  const bonus = Math.max(0, Number(profile.bonus) || 0);
  const allowances = Math.max(0, Number(profile.allowances) || 0);
  const otherIncome = Math.max(0, Number(profile.otherIncome) || 0);
  const totalIncome = round2(salary + bonus + allowances + otherIncome);

  // 2. Automatic & Family Reliefs
  const automaticReliefs = [];
  const pushAuto = (id, box, title, amount) => {
    if (amount > 0) automaticReliefs.push({ id, box, title, amount: round2(amount) });
  };

  pushAuto('individual', 'F1', 'Individual (Resident)', meta.individualRelief);
  if (profile.isDisabledSelf) pushAuto('disabled_self', 'F1b', 'Disabled Individual (Additional)', 7000);
  if (profile.hasSpouseRelief) pushAuto('spouse', 'F11', 'Spouse Relief / Alimony', 4000);
  if (profile.hasSpouseRelief && profile.isDisabledSpouse) pushAuto('disabled_spouse', 'F12', 'Disabled Spouse (Additional)', 6000);

  const cU18 = Math.max(0, Math.floor(Number(profile.childrenUnder18) || 0));
  const cHE = Math.max(0, Math.floor(Number(profile.childrenHigherEd) || 0));
  const cDis = Math.max(0, Math.floor(Number(profile.childrenDisabled) || 0));
  const cDisHE = Math.max(0, Math.floor(Number(profile.childrenDisabledHigherEd) || 0));

  if (cU18 > 0) pushAuto('child_u18', 'F13a', `Child Under 18 (×${cU18})`, cU18 * 2000);
  if (cHE > 0) pushAuto('child_he', 'F13b', `Child 18+ Higher Education (×${cHE})`, cHE * 8000);
  if (cDis > 0) pushAuto('child_dis', 'F13c', `Disabled Child (×${cDis})`, cDis * 6000);
  if (cDisHE > 0) pushAuto('child_dis_he', 'F13d', `Disabled Child Higher Ed (×${cDisHE})`, cDisHE * 14000);

  const autoTotal = round2(automaticReliefs.reduce((s, r) => s + r.amount, 0));

  // 3. Aggregate raw spend per category
  const rawByCat = {};
  const entriesByCat = {};
  const missingReceiptEntries = [];
  let totalReceipts = 0;

  for (const cat of categories) {
    rawByCat[cat.id] = 0;
    entriesByCat[cat.id] = [];
  }

  for (const e of yearEntries) {
    const amt = Math.max(0, Number(e.amount) || 0);
    if (catMap[e.categoryId]) {
      rawByCat[e.categoryId] += amt;
      entriesByCat[e.categoryId].push(e);
    }
    if (e.hasReceipt) {
      totalReceipts += 1;
    } else {
      missingReceiptEntries.push(e);
    }
  }

  // Add EA Form quick-fill values for EPF and SOCSO (displayed seamlessly)
  const epfEa = Math.max(0, Number(profile.epfFromEa) || 0);
  const socsoEa = Math.max(0, Number(profile.socsoFromEa) || 0);
  rawByCat.epf = round2((rawByCat.epf || 0) + epfEa);
  rawByCat.socso = round2((rawByCat.socso || 0) + socsoEa);

  // 4. Apply individual limits, sub-limits & combined parent caps
  const categoryResults = {};
  const parentTotals = {};

  for (const cat of categories) {
    let effectiveLimit = cat.limit;
    if (cat.id === 'first_home_interest' && profile.firstHomeUnder500k === false) {
      effectiveLimit = 5000;
    }
    const spent = round2(rawByCat[cat.id] || 0);
    const individualCapped = round2(Math.min(spent, effectiveLimit));
    categoryResults[cat.id] = {
      ...cat,
      effectiveLimit,
      spent,
      rawCapped: individualCapped,
      claimed: individualCapped,
      remaining: round2(Math.max(0, effectiveLimit - individualCapped)),
      entries: entriesByCat[cat.id] || [],
      eaIncluded: cat.id === 'epf' ? epfEa : cat.id === 'socso' ? socsoEa : 0,
      missingReceiptCount: (entriesByCat[cat.id] || []).filter(x => !x.hasReceipt).length,
      parentCapNote: null,
    };
  }

  // Resolve combined parent caps cleanly
  // Special handling: EPF + Life Insurance (RM7,000 combined)
  // LHDN allows unused Life Insurance cap (RM3,000) to absorb voluntary EPF excess.
  const epfRaw = rawByCat.epf || 0;
  const lifeRaw = rawByCat.life_insurance || 0;
  const lifeClaimed = Math.min(lifeRaw, 3000);
  let epfClaimed = Math.min(epfRaw, 4000);
  if (profile.useVoluntaryEpfOverflow !== false && epfRaw > 4000 && lifeClaimed < 3000) {
    const spareLifeCap = 3000 - lifeClaimed;
    epfClaimed = Math.min(epfRaw, 4000 + spareLifeCap);
    categoryResults.epf.parentCapNote = `Includes RM${round2(epfClaimed - 4000).toLocaleString('en-MY')} overflow into unused Life Insurance cap`;
  }
  categoryResults.life_insurance.claimed = round2(lifeClaimed);
  categoryResults.life_insurance.remaining = round2(Math.max(0, 3000 - lifeClaimed));
  categoryResults.epf.claimed = round2(epfClaimed);
  categoryResults.epf.remaining = round2(Math.max(0, 4000 - Math.min(epfRaw, 4000)));
  parentTotals.epf_life_7k = {
    ...PARENT_CAPS.epf_life_7k,
    used: round2(Math.min(7000, epfClaimed + lifeClaimed)),
    remaining: round2(Math.max(0, 7000 - (epfClaimed + lifeClaimed))),
  };

  // Standard combined pools: parents_8k, medical_10k, education_7k
  const standardPools = ['parents_8k', 'medical_10k', 'education_7k'];
  for (const poolKey of standardPools) {
    const pool = PARENT_CAPS[poolKey];
    const members = categories.filter(c => c.parentCap === poolKey);
    // Process sub-limits first? Order in array puts main category first; cap pool sequentially to show exact overflow cleanly.
    let poolRemaining = pool.limit;
    let poolUsed = 0;
    for (const m of members) {
      const res = categoryResults[m.id];
      const allowed = round2(Math.min(res.rawCapped, poolRemaining));
      if (allowed < res.rawCapped) {
        res.parentCapNote = `Trimmed by RM${round2(res.rawCapped - allowed).toLocaleString('en-MY')} (shared RM${pool.limit.toLocaleString('en-MY')} pool limit)`;
      }
      res.claimed = allowed;
      poolRemaining = round2(Math.max(0, poolRemaining - allowed));
      poolUsed = round2(poolUsed + allowed);
    }
    // Update remaining for each member to never exceed the pool remaining
    for (const m of members) {
      const res = categoryResults[m.id];
      res.remaining = round2(Math.min(Math.max(0, res.effectiveLimit - res.claimed), poolRemaining));
    }
    parentTotals[poolKey] = {
      ...pool,
      used: poolUsed,
      remaining: poolRemaining,
    };
  }

  const claimedCategoryTotal = round2(
    Object.values(categoryResults).reduce((s, r) => s + r.claimed, 0)
  );
  const totalReliefs = round2(autoTotal + claimedCategoryTotal);

  // 5. Chargeable Income & Progressive Tax
  const chargeableIncome = round2(Math.max(0, totalIncome - totalReliefs));
  const taxCalc = computeProgressiveTax(chargeableIncome, year);
  const grossTax = taxCalc.grossTax;
  const marginalRate = taxCalc.marginalRate;

  // 6. Rebates (RM400 individual if chargeable ≤ RM35,000; RM400 spouse if spouse relief & ≤ RM35,000; Zakat ringgit-for-ringgit)
  const lowIncomeRebateSelf = chargeableIncome > 0 && chargeableIncome <= 35000 ? 400 : 0;
  const lowIncomeRebateSpouse =
    lowIncomeRebateSelf > 0 && profile.hasSpouseRelief ? 400 : 0;
  const zakatInput = Math.max(0, Number(profile.zakatPaid) || 0);
  const taxAfterLowRebate = round2(Math.max(0, grossTax - lowIncomeRebateSelf - lowIncomeRebateSpouse));
  const zakatRebateApplied = round2(Math.min(zakatInput, taxAfterLowRebate));
  const totalRebates = round2(lowIncomeRebateSelf + lowIncomeRebateSpouse + zakatRebateApplied);

  const netTaxPayable = round2(Math.max(0, grossTax - totalRebates));
  const pcbPaid = Math.max(0, Number(profile.pcbPaid) || 0);
  const balance = round2(netTaxPayable - pcbPaid); // positive = owe tax; negative = refund!
  const isRefund = balance < 0;
  const effectiveTaxRate = totalIncome > 0 ? (netTaxPayable / totalIncome) * 100 : 0;

  // Calculate baseline tax with NO voluntary receipts (only automatic + EA EPF/SOCSO) to show how much the user's tracked reliefs actually saved!
  const autoOnlyTaxable = Math.max(0, totalIncome - autoTotal);
  const autoOnlyGross = computeProgressiveTax(autoOnlyTaxable, year).grossTax;
  const autoOnlyRebate = (autoOnlyTaxable > 0 && autoOnlyTaxable <= 35000 ? 400 : 0) + (autoOnlyTaxable > 0 && autoOnlyTaxable <= 35000 && profile.hasSpouseRelief ? 400 : 0);
  const autoOnlyNet = Math.max(0, autoOnlyGross - autoOnlyRebate);
  const taxSavedByReliefs = round2(Math.max(0, autoOnlyNet - Math.max(0, grossTax - lowIncomeRebateSelf - lowIncomeRebateSpouse)));

  // 7. Total available claimable room (excluding automatic reliefs)
  const uniqueMaxTotal = round2(
    Object.values(PARENT_CAPS).reduce((s, p) => s + p.limit, 0) +
    Object.values(categoryResults)
      .filter(c => !c.parentCap)
      .reduce((s, c) => s + c.effectiveLimit, 0)
  );

  // 8. Opportunities: categories with remaining cap sorted by practical priority
  const opportunityIds = ['lifestyle', 'lifestyle_sports', 'domestic_tourism', 'medical_checkup', 'medical_dental', 'education_medical_insurance', 'life_insurance', 'prs', 'sspn', 'ev_green'];
  const opportunities = opportunityIds
    .map(id => categoryResults[id])
    .filter(c => c && c.remaining > 0)
    .map(c => ({
      ...c,
      potentialSaving: round2(c.remaining * marginalRate),
    }))
    .sort((a, b) => b.potentialSaving - a.potentialSaving || b.remaining - a.remaining);

  // 9. Audit readiness
  const auditTotalItems = yearEntries.length;
  const auditWithReceipt = totalReceipts;
  const auditScore = auditTotalItems === 0 ? 100 : Math.round((auditWithReceipt / auditTotalItems) * 100);

  return {
    year,
    meta,
    totalIncome,
    salary,
    bonus,
    allowances,
    otherIncome,
    automaticReliefs,
    autoTotal,
    categoryResults,
    parentTotals,
    claimedCategoryTotal,
    uniqueMaxTotal,
    totalReliefs,
    chargeableIncome,
    grossTax,
    marginalRate,
    effectiveTaxRate,
    brackets: taxCalc.brackets,
    lowIncomeRebateSelf,
    lowIncomeRebateSpouse,
    zakatInput,
    zakatRebateApplied,
    totalRebates,
    netTaxPayable,
    pcbPaid,
    balance,
    isRefund,
    refundAmount: isRefund ? round2(Math.abs(balance)) : 0,
    payableAmount: isRefund ? 0 : round2(balance),
    taxSavedByReliefs,
    yearEntries,
    missingReceiptEntries,
    totalReceipts,
    auditScore,
    opportunities,
    next1000Saves: round2(1000 * marginalRate),
  };
}
