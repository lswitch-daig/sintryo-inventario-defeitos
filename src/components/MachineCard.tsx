import { useRef } from 'react';
import gsap from 'gsap';
import { ArrowUpRight, Clock, Printer, Wrench } from 'lucide-react';
import { SEVERITY_META, STATUS_META } from '../data/mockMachines';
import type { DefectiveMachine } from '../types/machine';

interface MachineCardProps {
  machine: DefectiveMachine;
  onSelect: (machine: DefectiveMachine) => void;
  onPrintLabel: (machine: DefectiveMachine) => void;
}

export function MachineCard({ machine, onSelect, onPrintLabel }: MachineCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const sev = SEVERITY_META[machine.severity];
  const st = STATUS_META[machine.status];

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    el.style.setProperty('--spot-x', `${x}px`);
    el.style.setProperty('--spot-y', `${y}px`);

    const rotateY = ((x / rect.width) - 0.5) * 9;
    const rotateX = ((y / rect.height) - 0.5) * -9;

    gsap.to(el, {
      rotateX,
      rotateY,
      y: -4,
      duration: 0.35,
      ease: 'power2.out',
      transformPerspective: 900,
    });
  };

  const handleMouseLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    gsap.to(el, {
      rotateX: 0,
      rotateY: 0,
      y: 0,
      duration: 0.45,
      ease: 'power3.out',
    });
  };

  return (
    <article
      ref={cardRef}
      className="machine-card"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={() => onSelect(machine)}
    >
      <div className="card-spotlight" />

      <div className="card-header">
        <span className="asset-tag">{machine.asset_tag}</span>
        <span className={`badge ${sev.badgeClass}`}>
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: sev.dotColor,
            }}
          />
          {sev.label}
        </span>
      </div>

      <h3 className="machine-name">{machine.name}</h3>
      <p className="machine-meta">
        {machine.category} · {machine.sector}
      </p>

      <div className="defect-box">
        <p className="defect-title">{machine.defect_summary}</p>
        <p className="defect-desc">
          {machine.defect_details || 'Sem detalhes adicionais registrados.'}
        </p>
      </div>

      <div className="card-footer">
        <span className={`badge ${st.badgeClass}`}>
          <Wrench size={12} />
          {st.label}
        </span>

        <div className="metrics-inline">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Clock size={12} />
            {machine.downtime_hours}h
          </span>
          <span>
            R$ {Number(machine.estimated_cost).toLocaleString('pt-BR')}
          </span>
          <button
            type="button"
            className="btn btn-ghost icon-btn"
            style={{ width: 28, height: 28, borderRadius: 8 }}
            title="Imprimir etiqueta personalizada"
            aria-label={`Imprimir etiqueta ${machine.asset_tag}`}
            onClick={(e) => {
              e.stopPropagation();
              onPrintLabel(machine);
            }}
          >
            <Printer size={13} />
          </button>
          <ArrowUpRight size={15} />
        </div>
      </div>
    </article>
  );
}
