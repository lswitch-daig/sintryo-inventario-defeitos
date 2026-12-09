import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  AlertTriangle,
  ChevronDown,
  Database,
  FileEdit,
  HardDrive,
  LogOut,
  Moon,
  Plus,
  ScanLine,
  Search,
  Sun,
  UserCheck,
} from 'lucide-react';
import { KpiCards } from './components/KpiCards';
import { LabelPrintModal } from './components/LabelPrintModal';
import { LoginScreen } from './components/LoginScreen';
import { MachineCard } from './components/MachineCard';
import { MachineDrawer } from './components/MachineDrawer';
import { NewMachineModal } from './components/NewMachineModal';
import { StorageModal } from './components/StorageModal';
import { SEVERITY_META, STATUS_META } from './data/mockMachines';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  createMachine,
  deleteMachine,
  fetchMachines,
  updateMachine,
} from './services/inventoryService';
import {
  IDLE_TIMEOUT_MS,
  bindSupabaseSessionFingerprint,
  clearLegacyInsecureStorage,
  clearSessionGuards,
  createDemoSession,
  restoreDemoSession,
  sanitizeSearchQuery,
  touchSessionActivity,
} from './utils/security';
import type {
  DataSourceMode,
  DefectiveMachine,
  MachineStatus,
  NewMachineInput,
  Severity,
} from './types/machine';

const THEME_KEY = 'sintryo_theme';

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' ? 'light' : 'dark';
  });

  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const [machines, setMachines] = useState<DefectiveMachine[]>([]);
  const [dataSource, setDataSource] = useState<DataSourceMode>('local-demo');
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | MachineStatus>('todos');
  const [severityFilter, setSeverityFilter] = useState<'todas' | Severity>('todas');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [labelMachine, setLabelMachine] = useState<DefectiveMachine | null>(null);
  const [storageOpen, setStorageOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'visual' | 'manual'>('manual');
  const [registerMenuOpen, setRegisterMenuOpen] = useState(false);

  const gridRef = useRef<HTMLDivElement>(null);
  const themeBtnRef = useRef<HTMLButtonElement>(null);
  const registerMenuRef = useRef<HTMLDivElement>(null);

  const handleLogout = useCallback(async (notice?: string) => {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
    clearSessionGuards();
    setUserEmail(null);
    setMachines([]);
    setSelectedId(null);
    setModalOpen(false);
    setSessionNotice(notice || null);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    clearLegacyInsecureStorage();
    let active = true;

    if (isSupabaseConfigured && supabase) {
      void supabase.auth.getSession().then(async ({ data }) => {
        if (!active) return;
        const email = data.session?.user?.email;
        if (email) {
          const valid = await bindSupabaseSessionFingerprint(email);
          if (!active) return;
          if (valid) {
            setUserEmail(email);
          } else {
            await handleLogout('Sessão invalidada por alteração de contexto ou inatividade.');
          }
        }
        setAuthReady(true);
      });

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        if (!active) return;
        if (event === 'SIGNED_OUT' || !session?.user?.email) {
          clearSessionGuards();
          setUserEmail(null);
          setSelectedId(null);
          return;
        }
        const email = session.user.email;
        void bindSupabaseSessionFingerprint(email).then((valid) => {
          if (!active) return;
          if (valid) {
            setUserEmail(email);
          } else {
            void handleLogout('Sessão invalidada por verificação de integridade.');
          }
        });
      });

      return () => {
        active = false;
        subscription.unsubscribe();
      };
    }

    void restoreDemoSession().then((email) => {
      if (!active) return;
      setUserEmail(email);
      setAuthReady(true);
    });

    return () => {
      active = false;
    };
  }, [handleLogout]);

  useEffect(() => {
    if (!userEmail) return;

    let idleTimer = window.setTimeout(() => {
      void handleLogout('Sessão encerrada automaticamente por inatividade.');
    }, IDLE_TIMEOUT_MS);

    let lastTouch = Date.now();
    const onActivity = () => {
      const now = Date.now();
      if (now - lastTouch > 15_000) {
        lastTouch = now;
        touchSessionActivity();
      }
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        void handleLogout('Sessão encerrada automaticamente por inatividade.');
      }, IDLE_TIMEOUT_MS);
    };

    const events: (keyof WindowEventMap)[] = [
      'mousemove',
      'keydown',
      'click',
      'scroll',
      'touchstart',
    ];
    for (const ev of events) {
      window.addEventListener(ev, onActivity, { passive: true });
    }

    return () => {
      window.clearTimeout(idleTimer);
      for (const ev of events) {
        window.removeEventListener(ev, onActivity);
      }
    };
  }, [userEmail, handleLogout]);

  useEffect(() => {
    if (!userEmail) return;
    setLoading(true);
    void fetchMachines()
      .then(({ machines: list, source }) => {
        setMachines(list);
        setDataSource(source);
      })
      .finally(() => setLoading(false));
  }, [userEmail]);

  const filteredMachines = useMemo(() => {
    return machines.filter((m) => {
      if (statusFilter !== 'todos' && m.status !== statusFilter) return false;
      if (severityFilter !== 'todas' && m.severity !== severityFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          m.name.toLowerCase().includes(q) ||
          m.asset_tag.toLowerCase().includes(q) ||
          m.defect_summary.toLowerCase().includes(q) ||
          m.sector.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [machines, statusFilter, severityFilter, search]);

  useEffect(() => {
    if (!gridRef.current || loading) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.machine-card',
        { y: 22, opacity: 0, scale: 0.97 },
        {
          y: 0,
          opacity: 1,
          scale: 1,
          duration: 0.45,
          stagger: 0.06,
          ease: 'power3.out',
          clearProps: 'transform',
        }
      );
    }, gridRef);
    return () => ctx.revert();
  }, [filteredMachines.length, statusFilter, severityFilter, loading]);

  const selectedMachine = useMemo(
    () => machines.find((m) => m.id === selectedId) || null,
    [machines, selectedId]
  );

  useEffect(() => {
    if (!registerMenuOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (
        registerMenuRef.current &&
        !registerMenuRef.current.contains(e.target as Node)
      ) {
        setRegisterMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [registerMenuOpen]);

  function openRegisterModal(mode: 'visual' | 'manual') {
    setRegisterMenuOpen(false);
    setModalMode(mode);
    setModalOpen(true);
  }

  function toggleTheme() {
    if (themeBtnRef.current) {
      gsap.fromTo(
        themeBtnRef.current,
        { rotate: -90, scale: 0.85 },
        { rotate: 0, scale: 1, duration: 0.4, ease: 'back.out(1.7)' }
      );
    }
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }

  async function handleLoginSuccess(email: string) {
    setSessionNotice(null);
    if (isSupabaseConfigured && supabase) {
      await bindSupabaseSessionFingerprint(email);
    } else {
      await createDemoSession(email);
    }
    setUserEmail(email);
  }

  async function handleCreate(input: NewMachineInput) {
    const created = await createMachine(input, dataSource);
    setMachines((prev) => [created, ...prev]);
  }

  async function handleUpdate(id: string, patch: Partial<DefectiveMachine>) {
    const updated = await updateMachine(id, patch, dataSource);
    setMachines((prev) => prev.map((m) => (m.id === id ? updated : m)));
  }

  async function handleDelete(id: string) {
    await deleteMachine(id, dataSource);
    setMachines((prev) => prev.filter((m) => m.id !== id));
    setSelectedId(null);
  }

  const sourceLabel =
    dataSource === 'supabase'
      ? 'Supabase Conectado'
      : dataSource === 'node-api'
        ? 'Node API Conectada'
        : 'Modo Demo Local';

  return (
    <>
      <div className="ambient-backdrop" />

      {!authReady ? (
        <div className="empty-state">Verificando sessão...</div>
      ) : !userEmail ? (
        <LoginScreen
          theme={theme}
          sessionNotice={sessionNotice}
          onToggleTheme={toggleTheme}
          onLoginSuccess={handleLoginSuccess}
        />
      ) : (
        <div className="app-shell">
          <header className="topbar">
            <div className="brand">
              <div className="brand-mark">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h1 className="brand-title">Máquinas com Defeito</h1>
                <p className="brand-sub">
                  Gestão Exclusiva de Máquinas com Defeito
                </p>
              </div>
            </div>

            <div className="topbar-actions">
              <span className="source-pill" title="Fonte de dados ativa">
                <span className="pulse-dot" />
                <Database size={13} />
                {sourceLabel}
              </span>

              <span className="user-chip">
                <UserCheck size={14} color="#22c55e" />
                {userEmail}
              </span>

              <button
                ref={themeBtnRef}
                type="button"
                className="btn btn-ghost icon-btn"
                onClick={toggleTheme}
                title={
                  theme === 'dark'
                    ? 'Alternar para modo claro'
                    : 'Alternar para modo escuro'
                }
              >
                {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
              </button>

              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setStorageOpen(true)}
                title="Área de Storage para envio de arquivos e laudos"
              >
                <HardDrive size={16} color="#38bdf8" />
                Storage
              </button>

              <button
                type="button"
                className="btn btn-ghost icon-btn"
                onClick={() => void handleLogout()}
                title="Sair"
              >
                <LogOut size={17} />
              </button>

              <div ref={registerMenuRef} className="register-menu-wrap">
                <button
                  type="button"
                  className="btn btn-primary"
                  aria-expanded={registerMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setRegisterMenuOpen((prev) => !prev)}
                >
                  <Plus size={16} />
                  Registrar
                  <ChevronDown size={15} />
                </button>

                {registerMenuOpen && (
                  <div className="register-dropdown" role="menu">
                    <button
                      type="button"
                      className="register-option"
                      role="menuitem"
                      onClick={() => openRegisterModal('visual')}
                    >
                      <ScanLine size={17} color="#38bdf8" />
                      <div>
                        Reconhecimento visual
                        <span className="register-option-sub">
                          Ler etiqueta com câmera / OpenCV
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      className="register-option"
                      role="menuitem"
                      onClick={() => openRegisterModal('manual')}
                    >
                      <FileEdit size={17} color="#f97316" />
                      <div>
                        Inserir manualmente
                        <span className="register-option-sub">
                          Preencher dados da máquina
                        </span>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          <KpiCards machines={machines} />

          <section className="toolbar">
            <div className="toolbar-row">
              <div className="search-box">
                <Search size={16} />
                <input
                  className="search-input"
                  placeholder="Buscar por patrimônio (SNT-...), máquina, setor ou defeito..."
                  value={search}
                  onChange={(e) => setSearch(sanitizeSearchQuery(e.target.value))}
                  maxLength={100}
                />
              </div>

              <div className="chip-group">
                <button
                  type="button"
                  className={`chip ${severityFilter === 'todas' ? 'active' : ''}`}
                  onClick={() => setSeverityFilter('todas')}
                >
                  Todas Severidades
                </button>
                {(['critica', 'alta', 'media', 'baixa'] as Severity[]).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    className={`chip ${severityFilter === sev ? 'active' : ''}`}
                    onClick={() => setSeverityFilter(sev)}
                  >
                    {SEVERITY_META[sev].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="toolbar-row">
              <div className="chip-group">
                <button
                  type="button"
                  className={`chip ${statusFilter === 'todos' ? 'active' : ''}`}
                  onClick={() => setStatusFilter('todos')}
                >
                  Todos os Status ({machines.length})
                </button>
                {(
                  [
                    'em_triagem',
                    'aguardando_peca',
                    'em_reparo',
                    'condenada',
                  ] as MachineStatus[]
                ).map((st) => {
                  const count = machines.filter((m) => m.status === st).length;
                  return (
                    <button
                      key={st}
                      type="button"
                      className={`chip ${statusFilter === st ? 'active' : ''}`}
                      onClick={() => setStatusFilter(st)}
                    >
                      {STATUS_META[st].label} ({count})
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {loading ? (
            <div className="empty-state">Carregando inventário de defeitos...</div>
          ) : filteredMachines.length === 0 ? (
            <div className="empty-state">
              <p style={{ margin: '0 0 10px', fontWeight: 600 }}>
                Nenhuma máquina com defeito encontrada para este filtro.
              </p>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('todos');
                  setSeverityFilter('todas');
                }}
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            <div ref={gridRef} className="cards-grid">
              {filteredMachines.map((machine) => (
                <MachineCard
                  key={machine.id}
                  machine={machine}
                  onSelect={(item) => setSelectedId(item.id)}
                  onPrintLabel={(item) => setLabelMachine(item)}
                />
              ))}
            </div>
          )}

          <MachineDrawer
            machine={selectedMachine}
            onClose={() => setSelectedId(null)}
            onUpdate={handleUpdate}
            onDelete={handleDelete}
            onPrintLabel={(item) => setLabelMachine(item)}
          />

          <LabelPrintModal
            machine={labelMachine}
            onClose={() => setLabelMachine(null)}
          />

          <StorageModal
            open={storageOpen}
            onClose={() => setStorageOpen(false)}
          />

          <NewMachineModal
            open={modalOpen}
            initialMode={modalMode}
            userEmail={userEmail}
            onClose={() => setModalOpen(false)}
            onCreate={handleCreate}
          />
        </div>
      )}
    </>
  );
}

export default App;
