import { CATEGORIES } from '../data/mockMachines';
import type {
  DefectiveMachine,
  MachineStatus,
  NewMachineInput,
  Severity,
} from '../types/machine';

const VALID_SEVERITIES: readonly Severity[] = ['critica', 'alta', 'media', 'baixa'];
const VALID_STATUSES: readonly MachineStatus[] = [
  'em_triagem',
  'aguardando_peca',
  'em_reparo',
  'condenada',
];

const DANGEROUS_MARKUP_RE =
  /<\s*\/?\s*(?:script|iframe|object|embed|svg|img|style|link|meta|base|form|input|button|textarea|select)\b|on[a-z]+\s*=|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|<\s*[a-z!/?][^>]*>/i;

const EMAIL_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
const ASSET_TAG_RE = /^[A-Z0-9-]{2,24}$/;

function stripControlChars(value: string, allowNewlines: boolean): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    const isAllowedWhitespace = allowNewlines && (code === 9 || code === 10 || code === 13);
    const isControl = code <= 31 || code === 127;
    if (!isControl || isAllowedWhitespace) {
      out += value[i];
    }
  }
  return out;
}

export function containsDangerousMarkup(value: string): boolean {
  return DANGEROUS_MARKUP_RE.test(value);
}

export function sanitizeText(
  value: string,
  maxLength: number,
  allowNewlines = false
): string {
  const cleaned = stripControlChars(value, allowNewlines)
    .replace(/<[^>]*>/g, '')
    .trim();

  return cleaned.slice(0, maxLength);
}

export function sanitizeSearchQuery(value: string): string {
  return stripControlChars(value, false)
    .replace(/[<>]/g, '')
    .slice(0, 100);
}

export function validateEmail(email: string): string {
  const normalized = sanitizeText(email, 254).toLowerCase();
  if (!EMAIL_RE.test(normalized)) {
    throw new Error('E-mail corporativo inválido.');
  }
  return normalized;
}

export function assertSafeText(
  value: string,
  fieldLabel: string,
  minLength: number,
  maxLength: number,
  allowNewlines = false
): string {
  if (containsDangerousMarkup(value)) {
    throw new Error(`Conteúdo inválido ou não permitido no campo "${fieldLabel}".`);
  }
  const sanitized = sanitizeText(value, maxLength, allowNewlines);
  if (sanitized.length < minLength) {
    throw new Error(
      `O campo "${fieldLabel}" deve ter pelo menos ${minLength} caracteres.`
    );
  }
  return sanitized;
}

export function isValidSeverity(value: unknown): value is Severity {
  return typeof value === 'string' && VALID_SEVERITIES.includes(value as Severity);
}

export function isValidStatus(value: unknown): value is MachineStatus {
  return typeof value === 'string' && VALID_STATUSES.includes(value as MachineStatus);
}

export function validateMachineInput(input: NewMachineInput): NewMachineInput {
  if (containsDangerousMarkup(input.asset_tag)) {
    throw new Error('Patrimônio / Tag contém caracteres não permitidos.');
  }
  const assetTag = sanitizeText(input.asset_tag, 24).toUpperCase();
  if (!ASSET_TAG_RE.test(assetTag)) {
    throw new Error(
      'Patrimônio / Tag deve conter apenas letras, números e hífen (2 a 24 caracteres).'
    );
  }

  const name = assertSafeText(input.name, 'Nome / Modelo da Máquina', 2, 120);
  const category = CATEGORIES.includes(input.category)
    ? input.category
    : CATEGORIES[0];
  const sector = assertSafeText(
    input.sector || 'Galpão Principal',
    'Setor / Linha',
    2,
    100
  );
  const defectSummary = assertSafeText(
    input.defect_summary,
    'Resumo do Defeito',
    3,
    200
  );

  if (containsDangerousMarkup(input.defect_details)) {
    throw new Error('Detalhes Técnicos contém conteúdo não permitido.');
  }
  const defectDetails = sanitizeText(input.defect_details, 2000, true);

  if (!isValidSeverity(input.severity)) {
    throw new Error('Severidade inválida.');
  }
  if (!isValidStatus(input.status)) {
    throw new Error('Status inválido.');
  }

  const downtimeHours = Number(input.downtime_hours);
  if (!Number.isFinite(downtimeHours) || downtimeHours < 0 || downtimeHours > 100_000) {
    throw new Error('Horas paradas deve ser um número válido entre 0 e 100.000.');
  }

  const estimatedCost = Number(input.estimated_cost);
  if (!Number.isFinite(estimatedCost) || estimatedCost < 0 || estimatedCost > 100_000_000) {
    throw new Error('Custo estimado deve ser um valor válido não negativo.');
  }

  const reportedBy = validateEmail(input.reported_by);

  return {
    asset_tag: assetTag,
    name,
    category,
    sector,
    defect_summary: defectSummary,
    defect_details: defectDetails,
    severity: input.severity,
    status: input.status,
    downtime_hours: Math.round(downtimeHours * 100) / 100,
    estimated_cost: Math.round(estimatedCost * 100) / 100,
    reported_by: reportedBy,
  };
}

export function validateMachinePatch(
  patch: Partial<DefectiveMachine>
): Partial<DefectiveMachine> {
  const clean: Partial<DefectiveMachine> = {};

  if (patch.status !== undefined) {
    if (!isValidStatus(patch.status)) {
      throw new Error('Status inválido.');
    }
    clean.status = patch.status;
  }

  if (patch.severity !== undefined) {
    if (!isValidSeverity(patch.severity)) {
      throw new Error('Severidade inválida.');
    }
    clean.severity = patch.severity;
  }

  if (patch.name !== undefined) {
    clean.name = assertSafeText(patch.name, 'Nome / Modelo da Máquina', 2, 120);
  }

  if (patch.sector !== undefined) {
    clean.sector = assertSafeText(patch.sector, 'Setor / Linha', 2, 100);
  }

  if (patch.defect_summary !== undefined) {
    clean.defect_summary = assertSafeText(
      patch.defect_summary,
      'Resumo do Defeito',
      3,
      200
    );
  }

  if (patch.defect_details !== undefined) {
    if (containsDangerousMarkup(patch.defect_details)) {
      throw new Error('Detalhes Técnicos contém conteúdo não permitido.');
    }
    clean.defect_details = sanitizeText(patch.defect_details, 2000, true);
  }

  if (patch.downtime_hours !== undefined) {
    const hours = Number(patch.downtime_hours);
    if (!Number.isFinite(hours) || hours < 0 || hours > 100_000) {
      throw new Error('Horas paradas inválido.');
    }
    clean.downtime_hours = Math.round(hours * 100) / 100;
  }

  if (patch.estimated_cost !== undefined) {
    const cost = Number(patch.estimated_cost);
    if (!Number.isFinite(cost) || cost < 0 || cost > 100_000_000) {
      throw new Error('Custo estimado inválido.');
    }
    clean.estimated_cost = Math.round(cost * 100) / 100;
  }

  return clean;
}

export function sanitizeMachineRecord(raw: DefectiveMachine): DefectiveMachine {
  return {
    id: sanitizeText(String(raw.id || ''), 64),
    asset_tag: sanitizeText(String(raw.asset_tag || ''), 24).toUpperCase(),
    name: sanitizeText(String(raw.name || ''), 120),
    category: CATEGORIES.includes(raw.category) ? raw.category : CATEGORIES[0],
    sector: sanitizeText(String(raw.sector || ''), 100),
    defect_summary: sanitizeText(String(raw.defect_summary || ''), 200),
    defect_details: sanitizeText(String(raw.defect_details || ''), 2000, true),
    severity: isValidSeverity(raw.severity) ? raw.severity : 'media',
    status: isValidStatus(raw.status) ? raw.status : 'em_triagem',
    downtime_hours: Math.max(0, Number(raw.downtime_hours) || 0),
    estimated_cost: Math.max(0, Number(raw.estimated_cost) || 0),
    reported_by: sanitizeText(String(raw.reported_by || ''), 254),
    reported_at: sanitizeText(String(raw.reported_at || ''), 64),
    updated_at: sanitizeText(String(raw.updated_at || ''), 64),
  };
}

// --- Session Integrity, Fingerprint Binding & Idle Timeout ---

const SESSION_META_KEY = 'sintryo_session_meta_v1';
const DEMO_SESSION_KEY = 'sintryo_demo_session_v1';
const LEGACY_DEMO_KEY = 'sintryo_demo_user';
export const IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes

interface DemoSessionRecord {
  email: string;
  fingerprint: string;
  issuedAt: number;
  lastActiveAt: number;
  expiresAt: number;
  integrity: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertValidUuid(id: string): string {
  const trimmed = id.trim();
  if (!UUID_RE.test(trimmed)) {
    throw new Error('ID de máquina inválido.');
  }
  return trimmed;
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto API indisponível para verificação de integridade.');
  }
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeBrowserFingerprint(): Promise<string> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown';
  const raw = [
    navigator.userAgent,
    navigator.language,
    `${window.screen.width}x${window.screen.height}`,
    String(window.screen.colorDepth),
    tz,
    window.location.origin,
  ].join('|');

  return sha256Hex(raw);
}

export function clearLegacyInsecureStorage(): void {
  try {
    localStorage.removeItem(LEGACY_DEMO_KEY);
  } catch {
    // ignore storage errors
  }
}

export function clearSessionGuards(): void {
  clearLegacyInsecureStorage();
  try {
    sessionStorage.removeItem(SESSION_META_KEY);
    sessionStorage.removeItem(DEMO_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function bindSupabaseSessionFingerprint(email: string): Promise<boolean> {
  try {
    const fp = await computeBrowserFingerprint();
    const now = Date.now();
    const raw = sessionStorage.getItem(SESSION_META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        email?: string;
        fingerprint?: string;
        lastActiveAt?: number;
      };
      if (parsed.fingerprint && parsed.fingerprint !== fp) {
        return false;
      }
      if (parsed.email && parsed.email !== email) {
        return false;
      }
      if (parsed.lastActiveAt && now - parsed.lastActiveAt > IDLE_TIMEOUT_MS) {
        return false;
      }
    }
    sessionStorage.setItem(
      SESSION_META_KEY,
      JSON.stringify({ email, fingerprint: fp, lastActiveAt: now })
    );
    return true;
  } catch {
    return false;
  }
}

export function touchSessionActivity(): void {
  const now = Date.now();
  try {
    const rawMeta = sessionStorage.getItem(SESSION_META_KEY);
    if (rawMeta) {
      const parsed = JSON.parse(rawMeta) as Record<string, unknown>;
      sessionStorage.setItem(
        SESSION_META_KEY,
        JSON.stringify({ ...parsed, lastActiveAt: now })
      );
    }
    const rawDemo = sessionStorage.getItem(DEMO_SESSION_KEY);
    if (rawDemo) {
      const parsed = JSON.parse(rawDemo) as DemoSessionRecord;
      parsed.lastActiveAt = now;
      void sha256Hex(
        `${parsed.email}|${parsed.fingerprint}|${parsed.issuedAt}|${now}|${parsed.expiresAt}`
      ).then((integrity) => {
        parsed.integrity = integrity;
        sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(parsed));
      });
    }
  } catch {
    // ignore storage errors
  }
}

export async function createDemoSession(email: string): Promise<void> {
  const fp = await computeBrowserFingerprint();
  const now = Date.now();
  const expiresAt = now + IDLE_TIMEOUT_MS;
  const integrity = await sha256Hex(`${email}|${fp}|${now}|${now}|${expiresAt}`);
  const record: DemoSessionRecord = {
    email,
    fingerprint: fp,
    issuedAt: now,
    lastActiveAt: now,
    expiresAt,
    integrity,
  };
  try {
    sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(record));
  } catch {
    // ignore storage errors
  }
}

export async function restoreDemoSession(): Promise<string | null> {
  try {
    const raw = sessionStorage.getItem(DEMO_SESSION_KEY);
    if (!raw) return null;
    const record = JSON.parse(raw) as DemoSessionRecord;
    const now = Date.now();
    if (
      !record.email ||
      !record.fingerprint ||
      !record.integrity ||
      now > record.expiresAt ||
      now - record.lastActiveAt > IDLE_TIMEOUT_MS
    ) {
      clearSessionGuards();
      return null;
    }
    const currentFp = await computeBrowserFingerprint();
    if (currentFp !== record.fingerprint) {
      clearSessionGuards();
      return null;
    }
    const expectedIntegrity = await sha256Hex(
      `${record.email}|${record.fingerprint}|${record.issuedAt}|${record.lastActiveAt}|${record.expiresAt}`
    );
    if (expectedIntegrity !== record.integrity) {
      clearSessionGuards();
      return null;
    }
    return record.email;
  } catch {
    clearSessionGuards();
    return null;
  }
}
