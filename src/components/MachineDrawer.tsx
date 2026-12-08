import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Calendar, Printer, Trash2, User, X } from 'lucide-react';
import { SEVERITY_META, STATUS_META } from '../data/mockMachines';
import type {
  DefectiveMachine,
  MachineStatus,
  Severity,
} from '../types/machine';

interface MachineDrawerProps {
  machine: DefectiveMachine | null;
  onClose: () => void;
  onUpdate: (id: string, patch: Partial<DefectiveMachine>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onPrintLabel: (machine: DefectiveMachine) => void;
}

const STATUS_OPTIONS: MachineStatus[] = [
  'em_triagem',
  'aguardando_peca',
  'em_reparo',
  'condenada',
];

const SEVERITY_OPTIONS: Severity[] = ['critica', 'alta', 'media', 'baixa'];

export function MachineDrawer({
  machine,
  onClose,
  onUpdate,
  onDelete,
  onPrintLabel,
}: MachineDrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [costInput, setCostInput] = useState('');
  const confirmDelete = Boolean(machine && confirmingId === machine.id);

  useEffect(() => {
    if (!machine) return;
    setCostInput(String(machine.estimated_cost ?? 0));
  }, [machine?.id, machine?.estimated_cost]);

  useEffect(() => {
    if (!machine || !panelRef.current) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        panelRef.current,
        { x: 80, opacity: 0 },
        { x: 0, opacity: 1, duration: 0.35, ease: 'power3.out' }
      );
    });
    return () => ctx.revert();
  }, [machine?.id]);

  if (!machine) return null;

  const sev = SEVERITY_META[machine.severity];

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <aside
        ref={panelRef}
        className="drawer-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 20,
          }}
        >
          <span className="asset-tag">{machine.asset_tag}</span>
          <button
            type="button"
            className="btn btn-ghost icon-btn"
            onClick={onClose}
            aria-label="Fechar painel"
          >
            <X size={18} />
          </button>
        </div>

        <h2
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: '1.35rem',
            margin: '0 0 6px',
          }}
        >
          {machine.name}
        </h2>
        <p style={{ margin: '0 0 18px', color: 'var(--text-secondary)', fontSize: '0.86rem' }}>
          {machine.category} · {machine.sector}
        </p>

        <div className="defect-box" style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
            <span className="form-label">Diagnóstico do Defeito</span>
            <span className={`badge ${sev.badgeClass}`}>{sev.label}</span>
          </div>
          <p className="defect-title" style={{ fontSize: '0.95rem', marginBottom: 6 }}>
            {machine.defect_summary}
          </p>
          <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            {machine.defect_details || 'Sem observações técnicas detalhadas.'}
          </p>
        </div>

        <div className="defect-box" style={{ marginBottom: 22 }}>
          <span className="form-label">Custo Estimado de Peças (R$)</span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
            <input
              type="number"
              min="0"
              className="field-input"
              style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}
              value={costInput}
              onChange={(e) => setCostInput(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-ghost"
              style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}
              onClick={() =>
                void onUpdate(machine.id, {
                  estimated_cost: Math.max(0, Number(costInput) || 0),
                })
              }
            >
              Salvar Valor
            </button>
          </div>
        </div>

        <div style={{ marginBottom: 20 }}>
          <span className="form-label" style={{ display: 'block', marginBottom: 8 }}>
            Atualizar Status do Defeito
          </span>
          <div className="chip-group">
            {STATUS_OPTIONS.map((statusKey) => (
              <button
                key={statusKey}
                type="button"
                className={`chip ${machine.status === statusKey ? 'active' : ''}`}
                onClick={() => void onUpdate(machine.id, { status: statusKey })}
              >
                {STATUS_META[statusKey].label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: 24 }}>
          <span className="form-label" style={{ display: 'block', marginBottom: 8 }}>
            Ajustar Severidade
          </span>
          <div className="chip-group">
            {SEVERITY_OPTIONS.map((sevKey) => (
              <button
                key={sevKey}
                type="button"
                className={`chip ${machine.severity === sevKey ? 'active' : ''}`}
                onClick={() => void onUpdate(machine.id, { severity: sevKey })}
              >
                {SEVERITY_META[sevKey].label}
              </button>
            ))}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            padding: '14px 0',
            borderTop: '1px solid var(--border-subtle)',
            borderBottom: '1px solid var(--border-subtle)',
            marginBottom: 22,
            fontSize: '0.8rem',
            color: 'var(--text-secondary)',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <User size={14} /> Reportado por: <strong>{machine.reported_by}</strong>
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calendar size={14} /> Registrado em:{' '}
            {new Date(machine.reported_at).toLocaleString('pt-BR')}
          </span>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          style={{ width: '100%', marginBottom: 10 }}
          onClick={() => onPrintLabel(machine)}
        >
          <Printer size={16} />
          Imprimir Etiqueta Personalizada
        </button>

        {!confirmDelete ? (
          <button
            type="button"
            className="btn btn-danger"
            style={{ width: '100%' }}
            onClick={() => setConfirmingId(machine.id)}
          >
            <Trash2 size={16} />
            Remover do Inventário de Defeitos
          </button>
        ) : (
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ flex: 1 }}
              onClick={() => setConfirmingId(null)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-danger"
              style={{ flex: 1 }}
              onClick={() => {
                setConfirmingId(null);
                void onDelete(machine.id);
              }}
            >
              <Trash2 size={16} />
              Confirmar Exclusão
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
