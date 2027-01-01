// LHDN Malaysia Personal Income Tax (Form BE) Rules & Reliefs
// Covers YA 2025, YA 2026 (filing early 2027), and YA 2027 (Budget 2027 updates).
// Always cross-check final figures with LHDN's official MyTax portal before filing.

export const AVAILABLE_YEARS = [2025, 2026, 2027];
export const DEFAULT_YEAR = 2026;

export const FILING_META = {
  2025: {
    label: 'YA 2025',
    period: '1 Jan – 31 Dec 2025',
    filingWindow: 'Mar – Apr 2026 (e-Filing deadline 15 May 2026)',
    individualRelief: 9000,
    note: 'Uses YA 2025 LHDN Form BE resident rates & relief caps.',
  },
  2026: {
    label: 'YA 2026',
    period: '1 Jan – 31 Dec 2026',
    filingWindow: 'Mar – Apr 2027 (e-Filing typically closes 15 May 2027)',
    individualRelief: 9000,
    note: 'Includes Budget 2026 updates: Domestic Tourism (RM1,000), Learning Disability (RM10,000), Childcare up to age 12, and expanded sports/life insurance/vaccination scope.',
  },
  2027: {
    label: 'YA 2027',
    period: '1 Jan – 31 Dec 2027',
    filingWindow: 'Mar – Apr 2028',
    individualRelief: 12000,
    note: 'Includes Budget 2027 updates: RM12,000 individual relief, reduced 18%/24% middle brackets, RM1M top-bracket threshold, and expanded health/AI notes. Verify final Gazette rules when filing in 2028.',
  },
};

export const TAX_BRACKETS = {
  2025: [
    { min: 0, max: 5000, rate: 0.00 },
    { min: 5000, max: 20000, rate: 0.01 },
    { min: 20000, max: 35000, rate: 0.03 },
    { min: 35000, max: 50000, rate: 0.06 },
    { min: 50000, max: 70000, rate: 0.11 },
    { min: 70000, max: 100000, rate: 0.19 },
    { min: 100000, max: 400000, rate: 0.25 },
    { min: 400000, max: 600000, rate: 0.26 },
    { min: 600000, max: 2000000, rate: 0.28 },
    { min: 2000000, max: Infinity, rate: 0.30 },
  ],
  2026: [
    { min: 0, max: 5000, rate: 0.00 },
    { min: 5000, max: 20000, rate: 0.01 },
    { min: 20000, max: 35000, rate: 0.03 },
    { min: 35000, max: 50000, rate: 0.06 },
    { min: 50000, max: 70000, rate: 0.11 },
    { min: 70000, max: 100000, rate: 0.19 },
    { min: 100000, max: 400000, rate: 0.25 },
    { min: 400000, max: 600000, rate: 0.26 },
    { min: 600000, max: 2000000, rate: 0.28 },
    { min: 2000000, max: Infinity, rate: 0.30 },
  ],
  2027: [
    { min: 0, max: 5000, rate: 0.00 },
    { min: 5000, max: 20000, rate: 0.01 },
    { min: 20000, max: 35000, rate: 0.03 },
    { min: 35000, max: 50000, rate: 0.06 },
    { min: 50000, max: 70000, rate: 0.11 },
    { min: 70000, max: 100000, rate: 0.18 },
    { min: 100000, max: 150000, rate: 0.24 },
    { min: 150000, max: 400000, rate: 0.25 },
    { min: 400000, max: 600000, rate: 0.26 },
    { min: 600000, max: 1000000, rate: 0.28 },
    { min: 1000000, max: Infinity, rate: 0.30 },
  ],
};

export const RELIEF_GROUPS = [
  { id: 'medical', title: 'Medical & Healthcare', icon: 'heart', short: 'Medical' },
  { id: 'lifestyle', title: 'Lifestyle, Sports & Tourism', icon: 'bag', short: 'Lifestyle' },
  { id: 'education', title: 'Education & Family', icon: 'grad', short: 'Education' },
  { id: 'housing', title: 'Housing, Green & Savings', icon: 'home', short: 'Housing & Green' },
  { id: 'insurance', title: 'Insurance & Retirement', icon: 'shield', short: 'Insurance & EPF' },
];

// Combined cap groups enforced by the tax engine.
// Each item referencing a parentCap shares that combined ceiling.
export const PARENT_CAPS = {
  medical_10k: {
    label: 'Medical, Vaccination, Check-up & Dental (Combined)',
    limit: 10000,
    box: 'F3',
  },
  education_7k: {
    label: 'Self Education & Upskilling (Combined)',
    limit: 7000,
    box: 'F5',
  },
  epf_life_7k: {
    label: 'EPF & Life Insurance / Family Takaful (Combined)',
    limit: 7000,
    box: 'F16',
  },
  parents_8k: {
    label: 'Parents / Grandparents Medical & Check-up (Combined)',
    limit: 8000,
    box: 'F2',
  },
};

export function getReliefCategories(year) {
  const is2026Plus = year >= 2026;
  const is2027Plus = year >= 2027;

  const list = [
    // MEDICAL & HEALTHCARE
    {
      id: 'parents_medical',
      group: 'medical',
      box: 'F2a',
      title: 'Parents Medical, Special Needs & Caregiver',
      limit: 8000,
      parentCap: 'parents_8k',
      description: 'Medical treatment, dental, special needs & certified caregiver expenses for parents (and grandparents where applicable).',
      qualifies: 'Hospital/clinic bills, prescriptions, registered carer fees, certified medical condition letter.',
      tip: 'Combined RM8,000 cap with parents check-up/vaccination.',
      keywords: ['caregiver', 'nursing home', 'elderly', 'ibu', 'bapa', 'parent', 'grandparent'],
    },
    {
      id: 'parents_checkup',
      group: 'medical',
      box: 'F2b',
      title: 'Parents Full Medical Check-up & Vaccination',
      limit: 1000,
      parentCap: 'parents_8k',
      subLimitOf: 'parents_8k',
      description: 'Full medical examination and approved vaccinations for parents/grandparents.',
      qualifies: 'Annual health screening packages, approved vaccines for parents.',
      tip: 'Sub-limit of RM1,000 inside the RM8,000 parents medical pool.',
      keywords: ['parent vaccine', 'parent screening', 'medical checkup parent'],
    },
    {
      id: 'medical_serious',
      group: 'medical',
      box: 'F3a',
      title: 'Serious Diseases, Fertility & Vaccination',
      limit: 10000,
      parentCap: 'medical_10k',
      description: is2026Plus
        ? 'Serious disease treatment (self/spouse/child), fertility treatment, and all NPRA/MOH-approved vaccinations.'
        : 'Serious disease treatment (self/spouse/child), fertility treatment, and qualifying vaccinations.',
      qualifies: 'Hospital bills, specialists, oncology/dialysis, IVF/IUI, NPRA-registered vaccines (flu, HPV, pneumococcal, etc.).',
      tip: 'Shares RM10,000 combined pool with check-up, dental & learning disability categories.',
      keywords: ['hospital', 'pantai', 'gleneagles', 'sunway medical', 'kpj', 'prince court', 'ijm', 'fertility', 'ivf', 'vaccine', 'vaksin', 'vaccination', 'specialist', 'klinik', 'clinic', 'medical centre', 'healthcare', 'pharmacy', 'farmasi'],
    },
    {
      id: 'medical_checkup',
      group: 'medical',
      box: 'F3b',
      title: 'Full Medical Check-up, Mental Health & Self-Test',
      limit: 1000,
      parentCap: 'medical_10k',
      subLimitOf: 'medical_10k',
      description: 'Complete medical check-ups, mental health consultations/assessments, and MOH-approved self-test kits.',
      qualifies: 'Health screening packages, psychologist/psychiatrist visits, RTK/self-test kits.',
      tip: 'Sub-limit RM1,000 inside the RM10,000 medical pool.',
      keywords: ['check-up', 'checkup', 'health screening', 'blood test', 'pathlab', 'bp healthcare', 'mental health', 'psychologist', 'psychiatrist', 'therapy', 'counselling', 'test kit', 'rtk', 'watsons', 'guardian', 'caring', 'alpro'],
    },
    {
      id: 'medical_dental',
      group: 'medical',
      box: 'F3c',
      title: 'Dental Examination & Treatment',
      limit: 1000,
      parentCap: 'medical_10k',
      subLimitOf: 'medical_10k',
      description: 'Non-cosmetic dental examinations and treatments by registered dental practitioners.',
      qualifies: 'Scaling, polishing, fillings, extractions, root canal, crowns (excludes whitening/cosmetic veneers).',
      tip: 'Sub-limit RM1,000 inside the RM10,000 medical pool.',
      keywords: ['dental', 'dentist', 'pergigian', 'gigi', 'scaling', 'root canal', 'orthodontic', 'klinik gigi', 'dr smile', 'q&m'],
    },
    {
      id: 'learning_disability',
      group: 'medical',
      box: 'F3d',
      title: 'Child Learning Disability (Early Intervention)',
      limit: is2026Plus ? 10000 : 6000,
      parentCap: null,
      description: is2026Plus
        ? 'Diagnosis, early intervention programmes, and rehabilitation for children under 18 with learning disabilities (Autism, ADHD, Down Syndrome, etc.). Increased to RM10,000 for YA 2026+.'
        : 'Diagnosis, early intervention programmes, and rehabilitation for children under 18 with learning disabilities.',
      qualifies: 'Certified therapist assessments, speech/occupational therapy, approved intervention centres.',
      tip: 'Keep specialist certification letter alongside receipts.',
      keywords: ['autism', 'adhd', 'dyslexia', 'speech therapy', 'occupational therapy', 'early intervention'],
    },
    {
      id: 'disabled_equipment',
      group: 'medical',
      box: 'F4',
      title: 'Basic Supporting Equipment (Disabled)',
      limit: 6000,
      description: 'Purchase of necessary basic supporting equipment for disabled self, spouse, child, or parent.',
      qualifies: 'Wheelchairs, hearing aids, prosthetics, dialysis machines (certified OKU status required).',
      tip: 'Separate RM6,000 cap.',
      keywords: ['wheelchair', 'hearing aid', 'prosthetic', 'oku'],
    },

    // LIFESTYLE, SPORTS & TOURISM
    {
      id: 'lifestyle',
      group: 'lifestyle',
      box: 'F6',
      title: 'Lifestyle (Books, Tech & Internet)',
      limit: 2500,
      description: is2027Plus
        ? 'Books, journals, printed newspapers, PC/laptop/smartphone/tablet, home internet subscription, and qualifying AI/digital learning subscriptions (check YA 2027 Gazette rules).'
        : 'Books, journals, magazines, printed newspapers, personal computer/laptop/smartphone/tablet, and home internet bill.',
      qualifies: 'Monthly broadband/fibre bill in your name, laptop/phone/tablet, books (non-banned), self-enhancement courses.',
      tip: 'Internet bill is one of the easiest ways to max out RM2,500 every year.',
      keywords: ['unifi', 'telekom', 'tm ', 'time dotcom', 'time fibre', 'maxis', 'celcom', 'digi', 'celcomdigi', 'u mobile', 'yes 5g', 'internet', 'broadband', 'fibre', 'mph', 'popular', 'kinokuniya', 'bookxcess', 'borders', 'apple', 'machines', 'switch', 'tmt', 'harvey norman', 'laptop', 'macbook', 'iphone', 'ipad', 'samsung', 'xiaomi', 'dell', 'lenovo', 'asus', 'senheng', 'chatgpt', 'claude', 'openai', 'anthropic', 'gemini'],
    },
    {
      id: 'lifestyle_sports',
      group: 'lifestyle',
      box: 'F7',
      title: 'Lifestyle (Sports & Fitness)',
      limit: 1000,
      description: is2026Plus
        ? 'Sports equipment, gym memberships, sports facility rental, training & competition fees — expanded to include parents for YA 2026+.'
        : 'Sports equipment, gym memberships, sports facility rental, training & competition registration fees.',
      qualifies: 'Badminton/running gear, gym membership, court bookings, marathon/race fees, coaching fees (excludes motorized sports & ordinary fashion sportswear).',
      tip: 'Keep itemized receipts showing equipment/activity details.',
      keywords: ['decathlon', 'sports direct', 'al-ikhsan', 'nike', 'adidas', 'asics', 'puma', 'yonex', 'lining', 'gym', 'fitness', 'celebrity fitness', 'fitness first', 'anytime fitness', 'chi fitness', 'badminton', 'futsal', 'marathon', 'run', 'pilates', 'yoga', 'swimming', 'pickleball', 'court', 'sports'],
    },
    {
      id: 'breastfeeding',
      group: 'lifestyle',
      box: 'F8',
      title: 'Breastfeeding Equipment',
      limit: 1000,
      description: is2027Plus
        ? 'Breastfeeding equipment for child aged 2 & below (YA 2027: check updated postnatal/health grouping rules).'
        : 'Working mothers only — child aged 2 years and below. Claimable once every 2 Years of Assessment.',
      qualifies: 'Breast pumps, storage bottles/bags, cooler bags/sets (excludes formula milk & diapers).',
      tip: 'Keep child birth certificate + receipt for 7 years.',
      keywords: ['breast pump', 'breastfeeding', 'medela', 'spectra', 'haakaa', 'milk storage', 'lactation'],
    },

    // EDUCATION & FAMILY
    {
      id: 'education_self',
      group: 'education',
      box: 'F5a',
      title: 'Self Education Fees (Degree / Masters / PhD)',
      limit: 7000,
      parentCap: 'education_7k',
      description: 'Tertiary education fees at recognised institutions (Master/PhD in any field; Diploma/Degree in law, accounting, Islamic financing, tech, vocational, etc.).',
      qualifies: 'University tuition invoices, exam fees, official fee statements.',
      tip: 'Shares RM7,000 cap with upskilling & self-enhancement courses.',
      keywords: ['university', 'universiti', 'tuition', 'college', 'kolej', 'mba', 'master', 'phd', 'diploma', 'degree', 'exam fee', 'acca', 'micpa', 'cpa', 'oum', 'uitm', 'um ', 'upm', 'utm', 'usm', 'sunway university', 'taylors', 'monash'],
    },
    {
      id: 'education_upskill',
      group: 'education',
      box: 'F5b',
      title: 'Upskilling & Self-Enhancement Courses',
      limit: 2000,
      parentCap: 'education_7k',
      subLimitOf: 'education_7k',
      description: 'Short courses recognised by Department of Skills Development (JPK) or eligible upskilling bodies.',
      qualifies: 'Recognised bootcamps, certification courses, professional skills workshops.',
      tip: 'Sub-limit RM2,000 inside the RM7,000 self-education pool.',
      keywords: ['course', 'bootcamp', 'workshop', 'certification', 'training', 'upskill', 'seminar', 'udemy', 'coursera', 'hrd corp'],
    },
    {
      id: 'childcare',
      group: 'education',
      box: 'F9',
      title: is2026Plus ? 'Childcare / Kindergarten / Transit (Age ≤ 12)' : 'Childcare / Kindergarten (Age ≤ 6)',
      limit: 3000,
      description: is2026Plus
        ? 'Fees paid to registered Taska, Tadika, day-care, or after-school transit centres for children aged 12 and below.'
        : 'Fees paid to registered Taska (JKM) or Tadika (MOE) for children aged 6 and below.',
      qualifies: 'Monthly nursery/preschool/transit receipts from registered centres.',
      tip: 'Only one parent may claim if filing separately.',
      keywords: ['tadika', 'taska', 'kindergarten', 'nursery', 'preschool', 'childcare', 'daycare', 'q-dees', 'kinderland', 'brainy bunch', 'smart reader', 'transit'],
    },
    {
      id: 'sspn',
      group: 'education',
      box: 'F10',
      title: 'SSPN Net Annual Savings',
      limit: 8000,
      description: 'Net deposit (deposits minus withdrawals during the year) in Skim Simpanan Pendidikan Nasional (Simpan SSPN).',
      qualifies: 'Annual Simpan SSPN Prime / Plus deposit statement.',
      tip: 'Only the net increase (deposits − withdrawals) counts for the year.',
      keywords: ['sspn', 'ptptn', 'simpan sspn'],
    },

    // HOUSING, GREEN & SAVINGS
    {
      id: 'first_home_interest',
      group: 'housing',
      box: 'F19',
      title: 'First Home Loan Interest',
      limit: 7000,
      description: 'Housing loan interest for your first residential home (SPA executed 1 Jan 2025 – 31 Dec 2027). Up to RM7,000 if property ≤ RM500,000; up to RM5,000 if RM500,001 – RM750,000.',
      qualifies: 'Annual bank housing loan interest statement + stamped SPA agreement.',
      tip: 'Set your property price tier in your notes so you respect the RM5,000 vs RM7,000 cap.',
      keywords: ['housing loan', 'home loan', 'mortgage interest', 'spa', 'maybank home', 'cimb home', 'public bank home'],
    },
    {
      id: 'ev_green',
      group: 'housing',
      box: 'F20',
      title: 'EV Charger, Home CCTV & Food Waste Compost',
      limit: 2500,
      description: 'Purchase/installation/rental of EV charging equipment, home CCTV systems, food waste shredders, or domestic compost machines.',
      qualifies: 'EV wallbox charger & installer invoice, home CCTV purchase/install (every 2 YAs), compost machine (every 3 YAs).',
      tip: 'Great tax-saver if you installed a home EV charger or smart CCTV.',
      keywords: ['ev charger', 'wallbox', 'chargev', 'jomcharge', 'gentari', 'tesla wall', 'cctv', 'hikvision', 'tapo', 'imou', 'ezviz', 'compost', 'food waste', 'shredder'],
    },

    // INSURANCE & RETIREMENT
    {
      id: 'epf',
      group: 'insurance',
      box: 'F16a',
      title: 'EPF / KWSP Contributions',
      limit: 4000,
      parentCap: 'epf_life_7k',
      description: 'Mandatory employee EPF deductions (from your EA Form) and voluntary EPF top-ups.',
      qualifies: 'Annual EA Form EPF figure or KWSP i-Akaun contribution statement.',
      tip: 'Capped at RM4,000, plus any unused portion of the RM3,000 Life Insurance cap can be filled with voluntary EPF!',
      keywords: ['epf', 'kwsp', 'i-akaun', 'i-saraan', 'provident fund'],
    },
    {
      id: 'life_insurance',
      group: 'insurance',
      box: 'F16b',
      title: 'Life Insurance & Family Takaful',
      limit: 3000,
      parentCap: 'epf_life_7k',
      description: is2026Plus
        ? 'Life insurance premiums or family takaful contributions for self, spouse, or children (expanded YA 2026+).'
        : 'Life insurance premiums or family takaful contributions for self or spouse.',
      qualifies: 'Annual insurance tax statement showing life/takaful portion only (exclude investment-linked charges if non-qualifying).',
      tip: 'Download your insurer’s annual “Income Tax Statement” every Feb/Mar.',
      keywords: ['life insurance', 'family takaful', 'aia', 'prudential', 'prubsn', 'great eastern', 'allianz', 'etiqa', 'takaful malaysia', 'zurich', 'hong leong assurance', 'hla', 'sun life', 'manulife', 'tokio marine'],
    },
    {
      id: 'education_medical_insurance',
      group: 'insurance',
      box: 'F17',
      title: 'Education & Medical Insurance',
      limit: 4000,
      description: 'Premiums/takaful for education policies or medical cards/medical riders (for self, spouse, or child).',
      qualifies: 'Annual tax statement from insurer specifying “Medical & Education Insurance” amount.',
      tip: 'Increased from RM3,000 to RM4,000 from YA 2025 onward.',
      keywords: ['medical card', 'medical insurance', 'education insurance', 'hospitalisation', 'medical rider', 'health insurance'],
    },
    {
      id: 'prs',
      group: 'insurance',
      box: 'F18',
      title: 'PRS & Deferred Annuity',
      limit: 3000,
      description: 'Contributions to Private Retirement Scheme (PRS) funds approved by SC, or deferred annuity.',
      qualifies: 'PPA annual contribution statement or fund provider receipt.',
      tip: 'Unused RM3,000? Topping up PRS before 31 Dec directly cuts your tax.',
      keywords: ['prs', 'private retirement', 'ppa', 'deferred annuity', 'principal', 'kenanga', 'public mutual', 'fsmone', 'stashaway prs', 'versa prs'],
    },
    {
      id: 'socso',
      group: 'insurance',
      box: 'F15',
      title: 'SOCSO / PERKESO & EIS Contributions',
      limit: 350,
      description: 'Employee’s statutory SOCSO (PERKESO) and EIS (SIP) contributions from your EA Form.',
      qualifies: 'EA Form statutory SOCSO/EIS totals or payslip summary.',
      tip: 'Usually listed directly on your annual EA Form.',
      keywords: ['socso', 'perkeso', 'eis', 'sip'],
    },
  ];

  // New for YA 2026+
  if (is2026Plus) {
    list.splice(9, 0, {
      id: 'domestic_tourism',
      group: 'lifestyle',
      box: 'F7b',
      title: 'Domestic Tourism & Cultural Attractions',
      limit: 1000,
      description: 'New for YA 2026+: Entrance fees to local tourist attractions (zoos, theme parks, museums, national/marine parks) and cultural/arts activities in Malaysia.',
      qualifies: 'Tickets/receipts for Malaysian museums, zoos, Aquaria, Legoland, Sunway Lagoon, national parks, local cultural shows.',
      tip: 'Keep dated e-tickets or admission receipts with attraction name.',
      keywords: ['zoo', 'zoo negara', 'aquaria', 'legoland', 'sunway lagoon', 'genting skyworlds', 'museum', 'muzium', 'national park', 'taman negara', 'marine park', 'bird park', 'kl tower', 'menara kl', 'petronas', 'petrosains', 'escape penang', 'a famosa', 'tourism', 'cultural', 'attraction', 'ticket', 'tiket'],
    });
  }

  return list;
}

export function getDefaultProfile(year) {
  return {
    year,
    name: '',
    salary: 0,
    bonus: 0,
    allowances: 0,
    otherIncome: 0,
    pcbPaid: 0,
    zakatPaid: 0,
    hasSpouseRelief: false,
    isDisabledSelf: false,
    isDisabledSpouse: false,
    childrenUnder18: 0,
    childrenHigherEd: 0,
    childrenDisabled: 0,
    childrenDisabledHigherEd: 0,
    epfFromEa: 0,
    socsoFromEa: 0,
    useVoluntaryEpfOverflow: true,
    firstHomeUnder500k: true,
    updatedAt: Date.now(),
  };
}
