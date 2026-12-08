import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Camera, Cpu, FileEdit, Plus, ScanLine, Video, VideoOff, Wrench, X } from 'lucide-react';
import {
  HP_Z440_LABOR_BASE,
  HP_Z440_PARTS,
  HP_Z440_SPECS,
  calculateZ440RepairEstimate,
  suggestZ440PartsFromSymptoms,
} from '../data/hpZ440Catalog';
import { CATEGORIES } from '../data/mockMachines';
import {
  extractMachineFromPhoto,
  type VisionExtractResult,
} from '../services/visionService';
import { validateMachineInput } from '../utils/security';
import type { MachineStatus, NewMachineInput, Severity } from '../types/machine';

interface NewMachineModalProps {
  open: boolean;
  initialMode?: 'visual' | 'manual';
  userEmail: string;
  onClose: () => void;
  onCreate: (input: NewMachineInput) => Promise<void>;
}

const COMMON_SYMPTOMS = [
  'Não liga',
  'Sem vídeo',
  'Tela azul (BSOD)',
  'Superaquecimento',
  'Lentidão extrema',
  'SSD / HD com erro',
  'Barulho no cooler',
  'Desliga sozinho',
  'Sem rede / Wi-Fi',
  'Porta USB / HDMI com falha',
];

export function NewMachineModal({
  open,
  initialMode = 'manual',
  userEmail,
  onClose,
  onCreate,
}: NewMachineModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [entryMode, setEntryMode] = useState<'visual' | 'manual'>(initialMode);
  const [submitting, setSubmitting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [scanCandidates, setScanCandidates] = useState<string[]>([]);
  const [scanRawText, setScanRawText] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const [assetTag, setAssetTag] = useState('');
  const [name, setName] = useState('HP Z440 Workstation');
  const [category, setCategory] = useState('Workstation');
  const [sector, setSector] = useState('');
  const [defectSummary, setDefectSummary] = useState('');
  const [defectDetails, setDefectDetails] = useState('');
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [selectedZ440Parts, setSelectedZ440Parts] = useState<string[]>([]);
  const [includeLabor, setIncludeLabor] = useState(true);
  const [showZ440Catalog, setShowZ440Catalog] = useState(true);
  const [severity, setSeverity] = useState<Severity>('alta');
  const [status, setStatus] = useState<MachineStatus>('em_triagem');
  const [downtimeHours, setDowntimeHours] = useState('8');
  const [estimatedCost, setEstimatedCost] = useState('2500');

  useEffect(() => {
    if (!open) return;
    setEntryMode(initialMode);
  }, [open, initialMode]);

  useEffect(() => {
    if (!open || !modalRef.current) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        modalRef.current,
        { y: 24, opacity: 0, scale: 0.96 },
        { y: 0, opacity: 1, scale: 1, duration: 0.35, ease: 'power3.out' }
      );
    });
    return () => ctx.revert();
  }, [open]);

  function stopCamera() {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }

  useEffect(() => {
    if (!open || entryMode !== 'visual') {
      stopCamera();
    }
    return () => stopCamera();
  }, [open, entryMode]);

  if (!open) return null;

  function applyVisionResult(result: VisionExtractResult) {
    if (result.serial_number) {
      setAssetTag(result.serial_number);
    }
    if (!name.trim()) {
      setName('HP Z440 Workstation');
    }
    setScanCandidates(result.candidates || []);
    setScanRawText(result.raw_text || '');

    setScanNotice(
      result.serial_number
        ? `N/S reconhecido (${result.ocr_engine}): ${result.serial_number} · Modelo fixo: HP Z440 Workstation`
        : 'Foto lida, mas nenhum N/S válido foi identificado automaticamente. Veja os textos capturados abaixo ou aproxime a câmera do código de barras/S/N.'
    );
  }

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setScanNotice(null);
    setScanning(true);
    try {
      const result = await extractMachineFromPhoto(file);
      applyVisionResult(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível ler o N/S da imagem.'
      );
    } finally {
      setScanning(false);
    }
  }

  async function handleStartCamera() {
    setError(null);
    setScanNotice(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Câmera ao vivo não suportada neste navegador. Use "Tirar Foto / Enviar Etiqueta".');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      setError('Permissão de câmera negada ou nenhuma câmera encontrada.');
    }
  }

  async function handleCaptureCameraFrame() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setError('Aguarde a imagem da câmera carregar antes de capturar.');
      return;
    }
    setError(null);
    setScanNotice(null);
    setScanning(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Falha ao capturar quadro da câmera.');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Falha ao gerar imagem da câmera.'))),
          'image/jpeg',
          0.92
        );
      });

      const result = await extractMachineFromPhoto(blob);
      applyVisionResult(result);
      if (result.serial_number) {
        stopCamera();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível ler o N/S da câmera.'
      );
    } finally {
      setScanning(false);
    }
  }

  function applyZ440Estimate(partIds: string[], withLabor: boolean) {
    const estimate = calculateZ440RepairEstimate(partIds, withLabor);
    if (partIds.length > 0) {
      setEstimatedCost(String(estimate.totalCost));
    }
  }

  function toggleZ440Part(partId: string) {
    setSelectedZ440Parts((prev) => {
      const next = prev.includes(partId)
        ? prev.filter((id) => id !== partId)
        : [...prev, partId];
      applyZ440Estimate(next, includeLabor);
      return next;
    });
  }

  function handleSuggestZ440Parts() {
    const suggested = suggestZ440PartsFromSymptoms(selectedSymptoms);
    setSelectedZ440Parts(suggested);
    applyZ440Estimate(suggested, includeLabor);
  }

  function toggleSymptom(symptom: string) {
    setSelectedSymptoms((prev) => {
      const next = prev.includes(symptom)
        ? prev.filter((item) => item !== symptom)
        : [...prev, symptom];

      const joined = next.join(', ');
      if (!defectSummary.trim() || defectSummary === prev.join(', ')) {
        setDefectSummary(joined);
      }
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const symptomsPrefix =
        selectedSymptoms.length > 0
          ? `Sintomas: ${selectedSymptoms.join(', ')}`
          : '';
      const z440Estimate = calculateZ440RepairEstimate(
        selectedZ440Parts,
        includeLabor
      );
      const partsPrefix =
        z440Estimate.selectedParts.length > 0
          ? `Peças HP Z440 (${z440Estimate.selectedParts
              .map((p) => `${p.name}: R$ ${p.averagePrice}`)
              .join(' | ')}${
              z440Estimate.laborTotal > 0
                ? ` + Mão de obra: R$ ${z440Estimate.laborTotal}`
                : ''
            })`
          : '';
      const combinedDetails = [symptomsPrefix, partsPrefix, defectDetails.trim()]
        .filter(Boolean)
        .join('\n\n');

      const validated = validateMachineInput({
        asset_tag: assetTag,
        name,
        category,
        sector: sector || 'TI · Suporte',
        defect_summary: defectSummary,
        defect_details: combinedDetails,
        severity,
        status,
        downtime_hours: Number(downtimeHours) || 0,
        estimated_cost: Number(estimatedCost) || 0,
        reported_by: userEmail,
      });
      await onCreate(validated);
      setAssetTag('');
      setName('HP Z440 Workstation');
      setCategory('Workstation');
      setSector('');
      setDefectSummary('');
      setDefectDetails('');
      setSelectedSymptoms([]);
      setSelectedZ440Parts([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar máquina.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div
        ref={modalRef}
        className="modal-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 18,
          }}
        >
          <div>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.2rem',
                margin: 0,
              }}
            >
              Registrar Máquina com Defeito
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Exclusivo para ativos inoperantes ou em falha técnica.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost icon-btn"
            onClick={onClose}
            aria-label="Fechar modal"
          >
            <X size={18} />
          </button>
        </div>

        <div className="chip-group" style={{ marginBottom: 16 }}>
          <button
            type="button"
            className={`chip ${entryMode === 'visual' ? 'active' : ''}`}
            onClick={() => setEntryMode('visual')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <ScanLine size={14} />
            Reconhecimento visual
          </button>
          <button
            type="button"
            className={`chip ${entryMode === 'manual' ? 'active' : ''}`}
            onClick={() => setEntryMode('manual')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <FileEdit size={14} />
            Inserir manualmente
          </button>
        </div>

        {entryMode === 'visual' && (
          <div
            style={{
              marginBottom: 16,
              padding: '12px 14px',
              borderRadius: 12,
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: '0.82rem',
                fontWeight: 600,
              }}
            >
              <ScanLine size={15} color="#38bdf8" />
              Leitura de N/S · HP Z440 Workstation (Código de Barras / OCR Local)
            </span>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              style={{ display: 'none' }}
              onChange={(e) => void handlePhotoSelected(e)}
            />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ fontSize: '0.78rem', padding: '6px 10px' }}
                disabled={scanning}
                onClick={() => photoInputRef.current?.click()}
              >
                <Camera size={14} />
                {scanning ? 'Lendo N/S...' : 'Enviar Foto / Etiqueta'}
              </button>

              {!cameraActive ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ fontSize: '0.78rem', padding: '6px 10px' }}
                  disabled={scanning}
                  onClick={() => void handleStartCamera()}
                >
                  <Video size={14} />
                  Abrir Câmera
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ fontSize: '0.78rem', padding: '6px 10px' }}
                  onClick={stopCamera}
                >
                  <VideoOff size={14} />
                  Fechar Câmera
                </button>
              )}
            </div>
          </div>

          {cameraActive && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <video
                ref={videoRef}
                playsInline
                muted
                style={{
                  width: '100%',
                  maxHeight: 220,
                  borderRadius: 10,
                  background: '#000',
                  objectFit: 'cover',
                }}
              />
              <button
                type="button"
                className="btn btn-primary"
                style={{ fontSize: '0.82rem', padding: '8px 12px' }}
                disabled={scanning}
                onClick={() => void handleCaptureCameraFrame()}
              >
                <ScanLine size={15} />
                {scanning ? 'Analisando etiqueta...' : 'Capturar & Ler N/S'}
              </button>
            </div>
          )}

          {scanNotice && (
            <div style={{ fontSize: '0.76rem', color: '#38bdf8' }}>{scanNotice}</div>
          )}

          {scanCandidates.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                Códigos detectados (clique para usar como N/S):
              </span>
              <div className="chip-group">
                {scanCandidates.map((cand) => (
                  <button
                    key={cand}
                    type="button"
                    className={`chip ${assetTag === cand ? 'active' : ''}`}
                    style={{ fontFamily: 'var(--font-mono)', fontSize: '0.74rem' }}
                    onClick={() => setAssetTag(cand)}
                  >
                    {cand}
                  </button>
                ))}
              </div>
            </div>
          )}

          {scanRawText && (
            <details style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
              <summary style={{ cursor: 'pointer' }}>Ver texto bruto lido na foto</summary>
              <pre
                style={{
                  margin: '6px 0 0',
                  padding: 8,
                  borderRadius: 8,
                  background: 'var(--bg-canvas)',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.7rem',
                  maxHeight: 110,
                  overflowY: 'auto',
                }}
              >
                {scanRawText}
              </pre>
            </details>
          )}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="form-grid">
          <div className="form-field">
            <label className="form-label">Patrimônio / N/S *</label>
            <input
              className="field-input"
              placeholder="Ex: BRJ71234AB"
              value={assetTag}
              onChange={(e) => setAssetTag(e.target.value)}
              maxLength={24}
              pattern="[A-Za-z0-9-]{2,24}"
              required
            />
          </div>

          <div className="form-field">
            <label className="form-label">Categoria</label>
            <select
              className="field-select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field full">
            <label className="form-label">Nome / Modelo da Máquina *</label>
            <input
              className="field-input"
              placeholder="Ex: Desktop Dell OptiPlex 7010"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              required
            />
          </div>

          <div className="form-field">
            <label className="form-label">Setor / Linha</label>
            <input
              className="field-input"
              placeholder="Ex: Financeiro · Estação 04"
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              maxLength={100}
            />
          </div>

          <div className="form-field">
            <label className="form-label">Severidade</label>
            <select
              className="field-select"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as Severity)}
            >
              <option value="critica">Crítica</option>
              <option value="alta">Alta</option>
              <option value="media">Média</option>
              <option value="baixa">Baixa</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label">Status Inicial</label>
            <select
              className="field-select"
              value={status}
              onChange={(e) => setStatus(e.target.value as MachineStatus)}
            >
              <option value="em_triagem">Em Triagem</option>
              <option value="aguardando_peca">Aguardando Peça</option>
              <option value="em_reparo">Em Reparo</option>
              <option value="condenada">Condenada / Baixa</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label">Horas Paradas (h)</label>
            <input
              type="number"
              min="0"
              className="field-input"
              value={downtimeHours}
              onChange={(e) => setDowntimeHours(e.target.value)}
            />
          </div>

          <div className="form-field full">
            <label className="form-label">Custo Estimado de Reparo (R$)</label>
            <input
              type="number"
              min="0"
              className="field-input"
              value={estimatedCost}
              onChange={(e) => setEstimatedCost(e.target.value)}
            />
          </div>

          <div className="form-field full">
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 12,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: '0.8rem',
                    fontWeight: 600,
                  }}
                >
                  <Cpu size={14} color="#f97316" />
                  Base HP Z440 · Estimativa de Peças
                </span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {selectedSymptoms.length > 0 && (
                    <button
                      type="button"
                      className="chip"
                      onClick={handleSuggestZ440Parts}
                      style={{ fontSize: '0.72rem', padding: '4px 9px' }}
                    >
                      Sugerir pelos sintomas
                    </button>
                  )}
                  <button
                    type="button"
                    className="chip"
                    onClick={() => setShowZ440Catalog((prev) => !prev)}
                    style={{ fontSize: '0.72rem', padding: '4px 9px' }}
                  >
                    {showZ440Catalog ? 'Ocultar catálogo' : 'Abrir catálogo'}
                  </button>
                </div>
              </div>

              {showZ440Catalog && (
                <>
                  <div
                    style={{
                      fontSize: '0.72rem',
                      color: 'var(--text-secondary)',
                      lineHeight: 1.4,
                    }}
                  >
                    {HP_Z440_SPECS.model} · {HP_Z440_SPECS.chipset} ({HP_Z440_SPECS.socket}) ·{' '}
                    {HP_Z440_SPECS.memory}
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                      gap: 8,
                    }}
                  >
                    {HP_Z440_PARTS.map((part) => {
                      const active = selectedZ440Parts.includes(part.id);
                      return (
                        <button
                          key={part.id}
                          type="button"
                          onClick={() => toggleZ440Part(part.id)}
                          style={{
                            textAlign: 'left',
                            padding: '8px 10px',
                            borderRadius: 10,
                            border: active
                              ? '1px solid var(--accent-primary)'
                              : '1px solid var(--border-subtle)',
                            background: active
                              ? 'var(--accent-glow)'
                              : 'transparent',
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 2,
                          }}
                        >
                          <span style={{ fontSize: '0.77rem', fontWeight: 600 }}>
                            {part.name}
                          </span>
                          <span
                            style={{
                              fontSize: '0.7rem',
                              color: 'var(--text-secondary)',
                              fontFamily: 'var(--font-mono)',
                            }}
                          >
                            {part.partNumber} · {part.condition} · R$ {part.averagePrice} (R$ {part.priceMin}–{part.priceMax})
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                      paddingTop: 6,
                      borderTop: '1px solid var(--border-subtle)',
                      fontSize: '0.76rem',
                    }}
                  >
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        cursor: 'pointer',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={includeLabor}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setIncludeLabor(checked);
                          applyZ440Estimate(selectedZ440Parts, checked);
                        }}
                      />
                      <Wrench size={13} />
                      Incluir mão de obra técnica (R$ {HP_Z440_LABOR_BASE})
                    </label>

                    <span
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 600,
                        color: 'var(--accent-primary)',
                      }}
                    >
                      {selectedZ440Parts.length} peça(s) · Estimado: R${' '}
                      {calculateZ440RepairEstimate(
                        selectedZ440Parts,
                        includeLabor
                      ).totalCost.toLocaleString('pt-BR')}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="form-field full">
            <label className="form-label">Sintomas</label>
            <div className="chip-group">
              {COMMON_SYMPTOMS.map((symptom) => (
                <button
                  key={symptom}
                  type="button"
                  className={`chip ${selectedSymptoms.includes(symptom) ? 'active' : ''}`}
                  onClick={() => toggleSymptom(symptom)}
                >
                  {symptom}
                </button>
              ))}
            </div>
          </div>

          <div className="form-field full">
            <label className="form-label">Resumo do Defeito *</label>
            <input
              className="field-input"
              placeholder="Ex: Falha no SSD NVMe e tela azul recorrente"
              value={defectSummary}
              onChange={(e) => setDefectSummary(e.target.value)}
              maxLength={200}
              required
            />
          </div>

          <div className="form-field full">
            <label className="form-label">Detalhes Técnicos</label>
            <textarea
              rows={3}
              className="field-textarea"
              placeholder="Descreva códigos de alarme, peças afetadas e sintomas observados..."
              value={defectDetails}
              onChange={(e) => setDefectDetails(e.target.value)}
              maxLength={2000}
            />
          </div>

          {error && (
            <div
              className="form-field full"
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(239, 68, 68, 0.14)',
                color: '#f87171',
                fontSize: '0.82rem',
              }}
            >
              {error}
            </div>
          )}

          <div
            className="form-field full"
            style={{
              display: 'flex',
              flexDirection: 'row',
              justifyContent: 'flex-end',
              gap: 10,
              marginTop: 6,
            }}
          >
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <Plus size={16} />
              {submitting ? 'Salvando...' : 'Registrar Defeito'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
