import { INITIAL_MOCK_MACHINES } from '../data/mockMachines';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  assertValidUuid,
  sanitizeMachineRecord,
  validateMachineInput,
  validateMachinePatch,
} from '../utils/security';
import type {
  DataSourceMode,
  DefectiveMachine,
  NewMachineInput,
} from '../types/machine';

const STORAGE_KEY = 'sintryo_defective_machines_v2';
const LEGACY_STORAGE_KEY = 'sintryo_defective_machines_v1';
const API_URL =
  (import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:3001';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }
  return headers;
}

const REMOVED_SAMPLE_TAGS = new Set([
  'SNT-1042',
  'SNT-1087',
  'SNT-1103',
  'SNT-1159',
  'SNT-1194',
  'SNT-1228',
]);

function readLocalMachines(): DefectiveMachine[] {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_MOCK_MACHINES));
      return [...INITIAL_MOCK_MACHINES];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const cleaned = parsed
      .map((item) => sanitizeMachineRecord(item as DefectiveMachine))
      .filter((item) => !REMOVED_SAMPLE_TAGS.has(item.asset_tag));
    if (cleaned.length !== parsed.length) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch {
    return [];
  }
}

function writeLocalMachines(items: DefectiveMachine[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
}

export async function fetchMachines(): Promise<{
  machines: DefectiveMachine[];
  source: DataSourceMode;
}> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('defective_machines')
      .select('*')
      .order('reported_at', { ascending: false });

    if (!error && data) {
      return {
        machines: (data as DefectiveMachine[]).map(sanitizeMachineRecord),
        source: 'supabase',
      };
    }
  }

  try {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(`${API_URL}/api/machines`, {
      headers: authHeaders,
      signal: AbortSignal.timeout(1800),
    });
    if (res.ok) {
      const json = (await res.json()) as { data: DefectiveMachine[] };
      return {
        machines: (json.data || []).map(sanitizeMachineRecord),
        source: 'node-api',
      };
    }
  } catch {
    // Node API offline -> fallback localStorage
  }

  return { machines: readLocalMachines(), source: 'local-demo' };
}

export async function createMachine(
  input: NewMachineInput,
  source: DataSourceMode
): Promise<DefectiveMachine> {
  const safeInput = validateMachineInput(input);

  if (source === 'supabase' && supabase) {
    const { data, error } = await supabase
      .from('defective_machines')
      .insert(safeInput)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return sanitizeMachineRecord(data as DefectiveMachine);
  }

  if (source === 'node-api') {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(`${API_URL}/api/machines`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify(safeInput),
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      throw new Error(err.error || 'Erro ao cadastrar máquina.');
    }
    const json = (await res.json()) as { data: DefectiveMachine };
    return sanitizeMachineRecord(json.data);
  }

  const now = new Date().toISOString();
  const created: DefectiveMachine = {
    id: crypto.randomUUID(),
    ...safeInput,
    reported_at: now,
    updated_at: now,
  };
  const current = readLocalMachines();
  writeLocalMachines([created, ...current]);
  return created;
}

export async function updateMachine(
  id: string,
  patch: Partial<DefectiveMachine>,
  source: DataSourceMode
): Promise<DefectiveMachine> {
  const safeId = assertValidUuid(id);
  const safePatch = validateMachinePatch(patch);

  if (source === 'supabase' && supabase) {
    const { data, error } = await supabase
      .from('defective_machines')
      .update({ ...safePatch, updated_at: new Date().toISOString() })
      .eq('id', safeId)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return sanitizeMachineRecord(data as DefectiveMachine);
  }

  if (source === 'node-api') {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(`${API_URL}/api/machines/${encodeURIComponent(safeId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify(safePatch),
    });
    if (!res.ok) throw new Error('Erro ao atualizar máquina.');
    const json = (await res.json()) as { data: DefectiveMachine };
    return sanitizeMachineRecord(json.data);
  }

  const current = readLocalMachines();
  let updatedItem: DefectiveMachine | null = null;
  const next = current.map((item) => {
    if (item.id !== safeId) return item;
    updatedItem = {
      ...item,
      ...safePatch,
      updated_at: new Date().toISOString(),
    };
    return updatedItem;
  });
  writeLocalMachines(next);
  if (!updatedItem) throw new Error('Máquina não encontrada.');
  return updatedItem;
}

export async function deleteMachine(
  id: string,
  source: DataSourceMode
): Promise<void> {
  const safeId = assertValidUuid(id);

  if (source === 'supabase' && supabase) {
    const { error } = await supabase
      .from('defective_machines')
      .delete()
      .eq('id', safeId);

    if (error) throw new Error(error.message);
    return;
  }

  if (source === 'node-api') {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(`${API_URL}/api/machines/${encodeURIComponent(safeId)}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    if (!res.ok) throw new Error('Erro ao remover máquina.');
    return;
  }

  const current = readLocalMachines();
  writeLocalMachines(current.filter((m) => m.id !== safeId));
}
