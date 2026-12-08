import { createWorker } from 'tesseract.js';
import { sanitizeText } from '../utils/security';

const VISION_API_URL =
  (import.meta.env.VITE_VISION_API_URL as string | undefined)?.replace(/\/+$/, '') || '';

export const isExternalVisionApiConfigured = Boolean(VISION_API_URL);

export interface VisionExtractResult {
  manufacturer: string;
  serial_number: string;
  candidates: string[];
  raw_text: string;
  ocr_engine: string;
}

const DEFAULT_MODEL_NAME = 'HP Z440 Workstation';

function extractHpSerialCandidates(rawText: string): string[] {
  const upper = rawText.toUpperCase();
  const candidates: string[] = [];
  const addCandidate = (val: string) => {
    const clean = val.replace(/[^A-Z0-9-]/g, '').slice(0, 24);
    if (clean.length >= 6 && !candidates.includes(clean)) {
      candidates.push(clean);
    }
  };

  // 1. Prioridade máxima: Serial Number HP Brasil começando com BRJ (tolerando espaços/hífens no OCR)
  const brjRegex = /\bBRJ[\s-]?[A-Z0-9]{5,12}\b/g;
  for (const match of upper.matchAll(brjRegex)) {
    if (match[0]) addCandidate(match[0].replace(/[\s-]/g, ''));
  }

  // 2. Correção de confusões comuns de OCR no prefixo BRJ (ex: 8RJ, B8J, BRI/BR1 + 7 chars)
  const brjOcrFuzzy = /\b(?:8RJ|B8J|BR1|BRI)([A-Z0-9]{7})\b/g;
  for (const match of upper.matchAll(brjOcrFuzzy)) {
    if (match[1]) addCandidate(`BRJ${match[1]}`);
  }

  // 3. Rótulos explícitos (tolerando pequenos erros comuns de OCR como S/M, SIN, Seria1)
  const labeledRegex =
    /(?:S\/N|N\/S|S\/M|SIN|SERIAL(?:\s*(?:NO|NUM|NUMBER))?|SERIA1|SN)\s*[:.#-]?\s*([A-Z0-9]{6,20})/g;
  for (const match of upper.matchAll(labeledRegex)) {
    if (match[1]) addCandidate(match[1]);
  }

  // 4. Outros prefixos clássicos de Workstation HP (10 caracteres)
  const hpPrefixRegex = /\b(?:2UA|MXL|CZC|CND|5CG|8CG|JPA|INA)[A-Z0-9]{7}\b/g;
  for (const match of upper.matchAll(hpPrefixRegex)) {
    if (match[0]) addCandidate(match[0]);
  }

  // 5. Qualquer token alfanumérico de 8 a 14 caracteres que misture letras e números
  const mixedTokens = upper.match(/\b[A-Z0-9]{8,14}\b/g) || [];
  for (const token of mixedTokens) {
    if (/[A-Z]/.test(token) && /\d/.test(token)) {
      addCandidate(token);
    }
  }

  return candidates.slice(0, 6);
}

function extractHpSerialNumber(rawSerial: string, rawText: string): string {
  const fromText = extractHpSerialCandidates(`${rawSerial}\n${rawText}`);
  if (fromText.length > 0) return fromText[0];

  const cleaned = rawSerial.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
  return cleaned.length >= 4 ? cleaned : '';
}

function normalizeResult(raw: Partial<VisionExtractResult>): VisionExtractResult {
  const rawText = sanitizeText(String(raw.raw_text || ''), 600, true);
  const rawSerial = sanitizeText(String(raw.serial_number || ''), 40).toUpperCase();
  const candidates = extractHpSerialCandidates(`${rawSerial}\n${rawText}`);
  const serialNumber = extractHpSerialNumber(rawSerial, rawText);

  return {
    manufacturer: DEFAULT_MODEL_NAME,
    serial_number: serialNumber,
    candidates,
    raw_text: rawText,
    ocr_engine: sanitizeText(String(raw.ocr_engine || 'browser-ocr'), 32),
  };
}

async function tryDetectBarcodeInBrowser(source: Blob): Promise<string> {
  type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => {
    detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
  };
  const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor })
    .BarcodeDetector;
  if (!Detector) return '';

  try {
    const bitmap = await createImageBitmap(source);
    try {
      const detector = new Detector({
        formats: ['code_128', 'code_39', 'data_matrix', 'qr_code', 'ean_13'],
      });
      const codes = await detector.detect(bitmap);
      for (const code of codes) {
        const val = sanitizeText(String(code.rawValue || ''), 40).toUpperCase();
        const extracted = extractHpSerialNumber(val, val);
        if (extracted) return extracted;
      }
      return '';
    } finally {
      bitmap.close();
    }
  } catch {
    return '';
  }
}

async function loadImageFromBlob(file: Blob): Promise<HTMLImageElement> {
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
      el.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function renderEnhancedCanvasDataUrl(
  img: HTMLImageElement,
  rotateDeg: 0 | 90 | 270,
  highContrast: boolean
): string {
  const maxDim = 1800;
  const scale = Math.min(1.5, maxDim / Math.max(img.width, img.height, 1));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = rotateDeg === 0 ? w : h;
  canvas.height = rotateDeg === 0 ? h : w;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Contexto 2D indisponível para processar a foto.');
  }

  ctx.save();
  if (highContrast) {
    ctx.filter = 'grayscale(100%) contrast(175%) brightness(108%)';
  }
  if (rotateDeg === 90) {
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
  } else if (rotateDeg === 270) {
    ctx.translate(0, canvas.height);
    ctx.rotate(-Math.PI / 2);
  }
  ctx.drawImage(img, 0, 0, w, h);
  ctx.restore();

  return canvas.toDataURL('image/jpeg', 0.92);
}

async function runBrowserOcr(img: HTMLImageElement): Promise<VisionExtractResult> {
  const worker = await createWorker('eng', 1, {
    workerPath: '/tesseract/worker.min.js',
    corePath: '/tesseract/',
  });

  try {
    const passes: Array<{ rotate: 0 | 90 | 270; contrast: boolean }> = [
      { rotate: 0, contrast: true },
      { rotate: 90, contrast: true },
      { rotate: 270, contrast: true },
    ];

    let bestRawText = '';
    let bestCandidates: string[] = [];

    for (const pass of passes) {
      const dataUrl = renderEnhancedCanvasDataUrl(img, pass.rotate, pass.contrast);
      const { data } = await worker.recognize(dataUrl);
      const text = sanitizeText(String(data.text || ''), 600, true);
      const candidates = extractHpSerialCandidates(text);

      if (text.length > bestRawText.length) {
        bestRawText = text;
      }
      if (candidates.length > 0) {
        bestCandidates = candidates;
        bestRawText = text;
        break;
      }
    }

    return {
      manufacturer: DEFAULT_MODEL_NAME,
      serial_number: bestCandidates[0] || '',
      candidates: bestCandidates,
      raw_text: bestRawText,
      ocr_engine: 'tesseract-browser',
    };
  } finally {
    await worker.terminate();
  }
}

export async function extractMachineFromPhoto(file: Blob): Promise<VisionExtractResult> {
  // 1. Leitura instantânea por código de barras / QR nativo do navegador
  const barcodeSerial = await tryDetectBarcodeInBrowser(file);
  if (barcodeSerial) {
    return {
      manufacturer: DEFAULT_MODEL_NAME,
      serial_number: barcodeSerial,
      candidates: [barcodeSerial],
      raw_text: `Código de barras lido: ${barcodeSerial}`,
      ocr_engine: 'browser-barcode',
    };
  }

  const img = await loadImageFromBlob(file);

  // 2. Se houver API externa explícita configurada (VITE_VISION_API_URL), tenta ela primeiro
  if (VISION_API_URL) {
    try {
      const dataUrl = renderEnhancedCanvasDataUrl(img, 0, false);
      const res = await fetch(`${VISION_API_URL}/api/vision/extract`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image_base64: dataUrl }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        const data = (await res.json()) as Partial<VisionExtractResult>;
        const normalized = normalizeResult(data);
        if (normalized.serial_number) return normalized;
      }
    } catch {
      // Fallback silencioso para OCR local no navegador
    }
  }

  // 3. OCR local no navegador com alto contraste + tentativas de rotação (0°, 90°, 270°)
  return runBrowserOcr(img);
}
