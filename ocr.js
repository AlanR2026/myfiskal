// Receipt image compression, built-in client-side OCR (Tesseract.js),
// and Malaysian receipt text parser.

import { getReliefCategories } from './tax-data.js';

const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';

let tesseractLoadPromise = null;

function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (tesseractLoadPromise) return tesseractLoadPromise;
  tesseractLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = TESSERACT_CDN;
    script.async = true;
    script.onload = () => {
      if (window.Tesseract) resolve(window.Tesseract);
      else reject(new Error('OCR library failed to initialize.'));
    };
    script.onerror = () => {
      tesseractLoadPromise = null;
      reject(new Error('Could not load OCR engine. Check your internet connection once to cache it for offline use, or enter details manually.'));
    };
    document.head.appendChild(script);
  });
  return tesseractLoadPromise;
}

export async function compressReceiptImage(file, maxWidth = 1400, quality = 0.78) {
  // Handle PDFs or non-images directly (store as-is if small)
  if (!file.type.startsWith('image/')) {
    const dataUrl = await readAsDataUrl(file);
    return {
      dataUrl,
      mimeType: file.type || 'application/octet-stream',
      fileName: file.name || 'document',
      sizeBytes: file.size || 0,
      isImage: false,
    };
  }

  const rawUrl = await readAsDataUrl(file);
  const img = await loadImage(rawUrl);

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxWidth) {
    height = Math.round(height * (maxWidth / width));
    width = maxWidth;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const approxBytes = Math.round((dataUrl.length - 'data:image/jpeg;base64,'.length) * 0.75);

  return {
    dataUrl,
    mimeType: 'image/jpeg',
    fileName: (file.name || 'receipt.jpg').replace(/\.[^.]+$/, '.jpg'),
    sizeBytes: approxBytes,
    isImage: true,
  };
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = src;
  });
}

export async function runReceiptOCR(imageDataUrl, onProgress) {
  const Tesseract = await loadTesseract();
  if (typeof onProgress === 'function') onProgress(5, 'Initializing OCR engine…');

  const result = await Tesseract.recognize(imageDataUrl, 'eng', {
    logger: (m) => {
      if (typeof onProgress !== 'function') return;
      if (m.status === 'recognizing text') {
        onProgress(Math.min(99, Math.round(15 + (m.progress || 0) * 84)), 'Reading receipt text…');
      } else if (m.status && m.status.includes('loading')) {
        onProgress(10, 'Preparing offline language pack…');
      }
    },
  });

  if (typeof onProgress === 'function') onProgress(100, 'Done');
  return (result && result.data && result.data.text) ? result.data.text : '';
}

const MONTH_MAP = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03', mac: '03',
  apr: '04', april: '04',
  may: '05', mei: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08', ogos: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10', okt: '10', oktober: '10',
  nov: '11', november: '11',
  dec: '12', december: '12', dis: '12', disember: '12',
};

export function parseMalaysianReceipt(text, defaultYear = 2026) {
  const raw = String(text || '');
  const lines = raw
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l.length > 0);

  // 1. Merchant detection (first clean header line)
  const skipRegex = /^(tax invoice|invoice|receipt|official receipt|resit|resit rasmi|cash bill|simplified|welcome|date|time|tel|hp|fax|gst|sst|roc|reg|no\.?|jalan|jln|lot|level|floor|bandar|taman|kuala lumpur|selangor|penang|johor|\d+[\s\-\/])/i;
  let merchant = '';
  for (const line of lines.slice(0, 7)) {
    const cleaned = line.replace(/[^a-zA-Z0-9&.'\-()\/\s]/g, '').trim();
    if (cleaned.length >= 3 && !skipRegex.test(cleaned) && /[a-zA-Z]{2,}/.test(cleaned)) {
      merchant = cleaned.slice(0, 60);
      break;
    }
  }

  // 2. Date extraction
  let date = '';
  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = raw.match(/\b(202[0-9])[\/\-](0?[1-9]|1[0-2])[\/\-](0?[1-9]|[12][0-9]|3[01])\b/);
  if (isoMatch) {
    date = `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  // DD/MM/YYYY or DD-MM-YYYY
  if (!date) {
    const dmyMatch = raw.match(/\b(0?[1-9]|[12][0-9]|3[01])[\/\-\.](0?[1-9]|1[0-2])[\/\-\.](202[0-9]|2[0-9])\b/);
    if (dmyMatch) {
      const yr = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
      date = `${yr}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
    }
  }
  // DD Mon YYYY (English / Malay month names)
  if (!date) {
    const monMatch = raw.match(/\b(0?[1-9]|[12][0-9]|3[01])[\s\-\/]+([a-zA-Z]{3,9})[\s\-\/,]+(202[0-9])\b/);
    if (monMatch) {
      const mNum = MONTH_MAP[monMatch[2].toLowerCase()];
      if (mNum) date = `${monMatch[3]}-${mNum}-${monMatch[1].padStart(2, '0')}`;
    }
  }

  // 3. Amount extraction (prioritize lines with TOTAL / AMOUNT DUE / NETT / GRAND TOTAL)
  const totalKeywordRegex = /(grand\s*total|total\s*payable|amount\s*due|total\s*due|nett\s*total|jumlah\s*besar|jumlah|total|paid|bayaran|amount\s*paid)/i;
  const ignoreTotalRegex = /(sub\s*total|subtotal|savings|discount|rounding|change|baki|cash\s*tendered|gst|sst|tax\s*\d)/i;
  const moneyRegex = /(?:RM|MYR|\$)?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})|\d+\.\d{2})/gi;

  let bestAmount = null;
  let bestScore = -1;

  for (const line of lines) {
    if (ignoreTotalRegex.test(line) && !/(grand\s*total|total\s*payable|amount\s*due)/i.test(line)) {
      continue;
    }
    const isTotalLine = totalKeywordRegex.test(line);
    const hasRM = /\b(RM|MYR)\b/i.test(line);
    let m;
    moneyRegex.lastIndex = 0;
    while ((m = moneyRegex.exec(line)) !== null) {
      const val = parseFloat(m[1].replace(/,/g, ''));
      if (!Number.isFinite(val) || val <= 0 || val > 250000) continue;
      let score = 1;
      if (isTotalLine) score += 10;
      if (/(grand\s*total|total\s*payable|amount\s*due|nett\s*total|jumlah\s*besar)/i.test(line)) score += 6;
      if (hasRM) score += 3;
      if (score > bestScore || (score === bestScore && val > (bestAmount || 0))) {
        bestScore = score;
        bestAmount = val;
      }
    }
  }

  // 4. Category suggestion using Malaysian merchant/keyword map
  const lower = raw.toLowerCase();
  const parsedYear = date ? Number(date.slice(0, 4)) : defaultYear;
  const categories = getReliefCategories([2025, 2026, 2027].includes(parsedYear) ? parsedYear : defaultYear);
  let suggestedCategoryId = '';
  let maxHits = 0;

  for (const cat of categories) {
    let hits = 0;
    for (const kw of cat.keywords || []) {
      if (lower.includes(kw.toLowerCase())) {
        hits += kw.length > 5 ? 2 : 1;
      }
    }
    if (hits > maxHits) {
      maxHits = hits;
      suggestedCategoryId = cat.id;
    }
  }

  return {
    merchant,
    date,
    amount: bestAmount !== null ? Number(bestAmount.toFixed(2)) : null,
    suggestedCategoryId,
  };
}
