import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  Download,
  FileText,
  HardDrive,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  deleteMachineFile,
  getMachineFileSignedUrl,
  listMachineFiles,
  uploadMachineFile,
  type StoredFileItem,
} from '../services/storageService';

interface StorageModalProps {
  open: boolean;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function StorageModal({ open, onClose }: StorageModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [files, setFiles] = useState<StoredFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadFiles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listMachineFiles();
      setFiles(list);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao listar arquivos do Storage.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadFiles();
  }, [open, loadFiles]);

  useEffect(() => {
    if (!open || !modalRef.current) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        modalRef.current,
        { y: 20, opacity: 0, scale: 0.96 },
        { y: 0, opacity: 1, scale: 1, duration: 0.3, ease: 'power3.out' }
      );
    });
    return () => ctx.revert();
  }, [open]);

  if (!open) return null;

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      for (const file of Array.from(fileList)) {
        await uploadMachineFile(file);
      }
      await loadFiles();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha no upload do arquivo.');
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(fileName: string) {
    setError(null);
    try {
      const url = await getMachineFileSignedUrl(fileName);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao abrir arquivo.');
    }
  }

  async function handleDelete(fileName: string) {
    setError(null);
    try {
      await deleteMachineFile(fileName);
      setFiles((prev) => prev.filter((f) => f.name !== fileName));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir arquivo.');
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div
        ref={modalRef}
        className="modal-panel"
        style={{ maxWidth: 660 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              className="kpi-icon"
              style={{ color: '#38bdf8', width: 38, height: 38 }}
            >
              <HardDrive size={18} />
            </div>
            <div>
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.18rem',
                  margin: 0,
                }}
              >
                Storage · Arquivos e Laudos
              </h2>
              <p
                style={{
                  margin: '2px 0 0',
                  fontSize: '0.78rem',
                  color: 'var(--text-secondary)',
                }}
              >
                Bucket privado Supabase (<code>machine-files</code>) · Máx. 10 MB por arquivo
              </p>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-ghost icon-btn"
            onClick={onClose}
            aria-label="Fechar Storage"
          >
            <X size={18} />
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".jpg,.jpeg,.png,.webp,.pdf,.txt,.csv,.json"
          style={{ display: 'none' }}
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void handleFiles(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          style={{
            padding: '24px 16px',
            borderRadius: 14,
            border: dragging
              ? '2px dashed var(--accent-primary)'
              : '1.5px dashed var(--border-strong)',
            background: dragging ? 'var(--accent-glow)' : 'var(--bg-subtle)',
            textAlign: 'center',
            cursor: 'pointer',
            marginBottom: 18,
            transition: 'all 0.18s ease',
          }}
        >
          <UploadCloud
            size={28}
            color="#38bdf8"
            style={{ marginBottom: 8 }}
          />
          <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>
            {uploading
              ? 'Enviando arquivo(s) para o Storage...'
              : 'Clique ou arraste arquivos aqui para enviar'}
          </div>
          <div
            style={{
              fontSize: '0.74rem',
              color: 'var(--text-secondary)',
              marginTop: 4,
            }}
          >
            Formatos aceitos: JPG, PNG, WEBP, PDF, TXT, CSV, JSON (até 10 MB)
          </div>
        </div>

        {error && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              background: 'rgba(239, 68, 68, 0.14)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              color: '#f87171',
              fontSize: '0.8rem',
              marginBottom: 14,
            }}
          >
            {error}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '0.78rem',
              color: 'var(--text-secondary)',
              fontWeight: 600,
            }}
          >
            <span>Arquivos armazenados ({files.length})</span>
            <button
              type="button"
              className="chip"
              onClick={() => void loadFiles()}
              style={{ fontSize: '0.72rem', padding: '4px 10px' }}
            >
              Atualizar
            </button>
          </div>

          {loading ? (
            <div className="empty-state" style={{ padding: 28 }}>
              Carregando arquivos...
            </div>
          ) : files.length === 0 ? (
            <div className="empty-state" style={{ padding: 28 }}>
              Nenhum arquivo enviado ainda.
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                maxHeight: 280,
                overflowY: 'auto',
              }}
            >
              {files.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      minWidth: 0,
                      flex: 1,
                    }}
                  >
                    <FileText size={16} color="#94a3b8" style={{ flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: '0.82rem',
                          fontWeight: 600,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={item.name}
                      >
                        {item.name}
                      </div>
                      <div
                        style={{
                          fontSize: '0.7rem',
                          color: 'var(--text-secondary)',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        {formatBytes(item.size)} ·{' '}
                        {new Date(item.createdAt).toLocaleString('pt-BR')}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn btn-ghost icon-btn"
                      style={{ width: 32, height: 32 }}
                      title="Baixar / Abrir"
                      onClick={() => void handleDownload(item.name)}
                    >
                      <Download size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger icon-btn"
                      style={{ width: 32, height: 32 }}
                      title="Excluir arquivo"
                      onClick={() => void handleDelete(item.name)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
