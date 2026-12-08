import { sanitizeText } from '../utils/security';

const VISION_API_URL =
  (import.meta.env.VITE_VISION_API_URL as string | undefined)?.replace(/\/+$/, '') || '';

export const isLocalOpenCvDeviceSupported =
  Boolean(VISION_API_URL) ||
  (typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'));

export interface VisionExtractResult {
  manufacturer: string;
  serial_number: string;
  raw_text: string;
  ocr_engine: string;
}

function normalizeResult(raw: Partial<VisionExtractResult>): VisionExtractResult {
  return {
    manufacturer: sanitizeText(String(raw.manufacturer || ''), 40),
    serial_number: sanitizeText(String(raw.serial_number || ''), 24).toUpperCase(),
    raw_text: sanitizeText(String(raw.raw_text || ''), 500, true),
    ocr_engine: sanitizeText(String(raw.ocr_engine || 'opencv'), 32),
  };
}

async function compressImageToBase64(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
      el.src = objectUrl;
    });

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Contexto 2D indisponível para redimensionar a foto.');
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return canvas.toDataURL('image/jpeg', 0.86);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function extractMachineFromPhoto(file: File): Promise<VisionExtractResult> {
  const imageBase64 = await compressImageToBase64(file);

  const res = await fetch(`${VISION_API_URL}/api/vision/extract`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image_base64: imageBase64 }),
    signal: AbortSignal.timeout(28000),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { detail?: string };
    throw new Error(err.detail || 'Falha ao processar imagem no serviço OpenCV.');
  }

  const data = (await res.json()) as Partial<VisionExtractResult>;
  return normalizeResult(data);
}

export async function captureFromOpenCvDevice(
  source?: string
): Promise<VisionExtractResult> {
  const res = await fetch(`${VISION_API_URL}/api/vision/capture-device`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: source?.trim() || null }),
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { detail?: string };
    throw new Error(err.detail || 'Falha ao capturar da câmera via OpenCV.');
  }

  const data = (await res.json()) as Partial<VisionExtractResult>;
  return normalizeResult(data);
}
