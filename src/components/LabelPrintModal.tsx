import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Printer, X } from 'lucide-react';
import { SEVERITY_META } from '../data/mockMachines';
import { sanitizeText } from '../utils/security';
import type { DefectiveMachine } from '../types/machine';
import { Code39Barcode } from './Code39Barcode';

interface LabelPrintModalProps {
  machine: DefectiveMachine | null;
  onClose: () => void;
}

type LabelSize = '100x50' | '80x40' | 'a4';

export function LabelPrintModal({ machine, onClose }: LabelPrintModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const [manufacturer, setManufacturer] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [problem, setProblem] = useState('');
  const [labelSize, setLabelSize] = useState<LabelSize>('100x50');

  useEffect(() => {
    if (!machine) return;
    setManufacturer(machine.name || 'HP Z440 Workstation');
    setSerialNumber(machine.asset_tag);
    setProblem(machine.defect_summary);
  }, [machine]);

  useEffect(() => {
    if (!machine || !modalRef.current) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        modalRef.current,
        { y: 20, opacity: 0, scale: 0.96 },
        { y: 0, opacity: 1, scale: 1, duration: 0.3, ease: 'power3.out' }
      );
    });
    return () => ctx.revert();
  }, [machine]);

  if (!machine) return null;

  const cleanManufacturer = sanitizeText(manufacturer, 80) || 'HP Z440 Workstation';
  const cleanSerial = sanitizeText(serialNumber, 24).toUpperCase();
  const cleanProblem = sanitizeText(problem, 200) || machine.defect_summary;
  const sev = SEVERITY_META[machine.severity];

  const dimensionsMap: Record<LabelSize, { width: string; minHeight: string; label: string }> = {
    '100x50': { width: '100mm', minHeight: '50mm', label: '100 × 50 mm (Térmica)' },
    '80x40': { width: '80mm', minHeight: '40mm', label: '80 × 40 mm (Compacta)' },
    a4: { width: '140mm', minHeight: '70mm', label: 'Folha A4 / Padrão' },
  };

  const currentDim = dimensionsMap[labelSize];

  return (
    <div className="overlay print-overlay" onClick={onClose}>
      <div
        ref={modalRef}
        className="modal-panel print-modal-panel"
        style={{ maxWidth: 620 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="no-print"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <div>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.15rem',
                margin: 0,
              }}
            >
              Imprimir Etiqueta Personalizada
            </h2>
            <p
              style={{
                margin: '4px 0 0',
                fontSize: '0.78rem',
                color: 'var(--text-secondary)',
              }}
            >
              Ajuste os campos abaixo e confira a pré-visualização antes de imprimir.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost icon-btn"
            onClick={onClose}
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="form-grid no-print" style={{ marginBottom: 18 }}>
          <div className="form-field">
            <label className="form-label">Fabricante / Modelo</label>
            <input
              className="field-input"
              value={manufacturer}
              onChange={(e) => setManufacturer(e.target.value)}
              maxLength={80}
            />
          </div>

          <div className="form-field">
            <label className="form-label">Número de Série (N/S)</label>
            <input
              className="field-input"
              value={serialNumber}
              onChange={(e) => setSerialNumber(e.target.value.toUpperCase())}
              maxLength={24}
            />
          </div>

          <div className="form-field full">
            <label className="form-label">Descrição do Problema</label>
            <input
              className="field-input"
              value={problem}
              onChange={(e) => setProblem(e.target.value)}
              maxLength={200}
            />
          </div>

          <div className="form-field full">
            <label className="form-label">Tamanho da Etiqueta</label>
            <div className="chip-group">
              {(Object.keys(dimensionsMap) as LabelSize[]).map((sizeKey) => (
                <button
                  key={sizeKey}
                  type="button"
                  className={`chip ${labelSize === sizeKey ? 'active' : ''}`}
                  onClick={() => setLabelSize(sizeKey)}
                >
                  {dimensionsMap[sizeKey].label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Área da etiqueta imprimível */}
        <div
          className="print-preview-stage"
          style={{
            display: 'flex',
            justifyContent: 'center',
            padding: 16,
            borderRadius: 14,
            background: 'var(--bg-subtle)',
            border: '1px dashed var(--border-strong)',
            marginBottom: 18,
          }}
        >
          <div
            className="printable-label"
            style={{
              width: currentDim.width,
              minHeight: currentDim.minHeight,
              background: '#ffffff',
              color: '#000000',
              border: '2px solid #000000',
              borderRadius: 6,
              padding: '10px 12px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 6,
              boxSizing: 'border-box',
              fontFamily: 'Inter, Arial, sans-serif',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: '1.5px solid #000000',
                paddingBottom: 4,
                fontSize: '0.68rem',
                fontWeight: 700,
                letterSpacing: '0.04em',
              }}
            >
              <span>SINTRYO · DEFEITO</span>
              <span
                style={{
                  border: '1px solid #000',
                  padding: '1px 5px',
                  borderRadius: 3,
                  textTransform: 'uppercase',
                }}
              >
                {sev.label}
              </span>
            </div>

            <div style={{ fontSize: '0.78rem', lineHeight: 1.3 }}>
              <div>
                <strong>Fabricante:</strong> {cleanManufacturer}
              </div>
              <div>
                <strong>N/S:</strong>{' '}
                <span style={{ fontFamily: 'JetBrains Mono, monospace', fontWeight: 700 }}>
                  {cleanSerial || 'N/A'}
                </span>
              </div>
              <div style={{ marginTop: 3 }}>
                <strong>Problema:</strong> {cleanProblem}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 2,
                paddingTop: 4,
                borderTop: '1px dashed #64748b',
              }}
            >
              {cleanSerial && <Code39Barcode value={cleanSerial} height={32} />}
              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.62rem',
                  color: '#334155',
                }}
              >
                <span>Setor: {machine.sector}</span>
                <span>{new Date(machine.reported_at).toLocaleDateString('pt-BR')}</span>
              </div>
            </div>
          </div>
        </div>

        <div
          className="no-print"
          style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}
        >
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Fechar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.print()}
          >
            <Printer size={16} />
            Imprimir Etiqueta
          </button>
        </div>
      </div>
    </div>
  );
}
