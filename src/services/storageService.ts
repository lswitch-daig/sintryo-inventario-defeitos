import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { sanitizeText } from '../utils/security';

const BUCKET = 'machine-files';
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
]);

export interface StoredFileItem {
  name: string;
  id: string;
  size: number;
  mimetype: string;
  createdAt: string;
}

function assertSupabaseStorage() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Conecte o Supabase para usar a área de Storage.');
  }
  return supabase;
}

function sanitizeFileName(rawName: string): string {
  const base = rawName.split(/[/\\]/).pop() || 'arquivo';
  const cleaned = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '.')
    .slice(0, 80);
  return cleaned || 'arquivo';
}

export async function listMachineFiles(): Promise<StoredFileItem[]> {
  const client = assertSupabaseStorage();
  const { data, error } = await client.storage.from(BUCKET).list('', {
    limit: 100,
    sortBy: { column: 'created_at', order: 'desc' },
  });

  if (error) {
    throw new Error(error.message);
  }

  return (data || [])
    .filter((item) => item.name && item.name !== '.emptyFolderPlaceholder')
    .map((item) => ({
      name: sanitizeText(item.name, 120),
      id: item.id || item.name,
      size: Number(item.metadata?.size || 0),
      mimetype: String(item.metadata?.mimetype || 'application/octet-stream'),
      createdAt: String(item.created_at || item.updated_at || new Date().toISOString()),
    }));
}

export async function uploadMachineFile(file: File): Promise<void> {
  const client = assertSupabaseStorage();

  if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
    throw new Error('O arquivo deve ter entre 1 byte e 10 MB.');
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error(
      'Tipo de arquivo não permitido. Use JPG, PNG, WEBP, PDF, TXT, CSV ou JSON.'
    );
  }

  const safeName = sanitizeFileName(file.name);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const objectPath = `${stamp}_${safeName}`;

  const { error } = await client.storage.from(BUCKET).upload(objectPath, file, {
    contentType: file.type,
    upsert: false,
  });

  if (error) {
    throw new Error(error.message);
  }
}

export async function getMachineFileSignedUrl(fileName: string): Promise<string> {
  const client = assertSupabaseStorage();
  const { data, error } = await client.storage
    .from(BUCKET)
    .createSignedUrl(fileName, 300);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Não foi possível gerar link de download.');
  }
  return data.signedUrl;
}

export async function deleteMachineFile(fileName: string): Promise<void> {
  const client = assertSupabaseStorage();
  const { error } = await client.storage.from(BUCKET).remove([fileName]);
  if (error) {
    throw new Error(error.message);
  }
}
