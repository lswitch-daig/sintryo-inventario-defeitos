import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { AlertTriangle, ArrowRight, Moon, ShieldCheck, Sun } from 'lucide-react';
import { TEST_USER } from '../data/mockMachines';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { containsDangerousMarkup, validateEmail } from '../utils/security';

interface LoginScreenProps {
  theme: 'dark' | 'light';
  sessionNotice?: string | null;
  onToggleTheme: () => void;
  onLoginSuccess: (email: string) => Promise<void> | void;
}

export function LoginScreen({
  theme,
  sessionNotice,
  onToggleTheme,
  onLoginSuccess,
}: LoginScreenProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const displayError = error ?? sessionNotice ?? null;

  useEffect(() => {
    if (!cardRef.current) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        cardRef.current,
        { y: 28, opacity: 0, scale: 0.96 },
        { y: 0, opacity: 1, scale: 1, duration: 0.7, ease: 'power3.out' }
      );
    });
    return () => ctx.revert();
  }, []);

  async function handleSignIn(targetEmail: string, targetPass: string) {
    setError(null);
    setLoading(true);
    try {
      if (containsDangerousMarkup(targetEmail) || containsDangerousMarkup(targetPass)) {
        throw new Error('Caracteres inválidos detectados nas credenciais.');
      }
      const cleanEmail = validateEmail(targetEmail);
      if (!targetPass || targetPass.length < 6 || targetPass.length > 128) {
        throw new Error('A senha deve ter entre 6 e 128 caracteres.');
      }

      if (isSupabaseConfigured && supabase) {
        const { data, error: authErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: targetPass,
        });
        if (authErr) {
          throw new Error(authErr.message);
        }
        await onLoginSuccess(data.user?.email || cleanEmail);
        return;
      }

      throw new Error(
        'Supabase não configurado no .env. Utilize o botão "Entrar no Modo Demo" abaixo para testes locais.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao autenticar.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-shell">
      <div
        style={{
          position: 'fixed',
          top: 20,
          right: 24,
          zIndex: 10,
        }}
      >
        <button
          type="button"
          className="btn btn-ghost icon-btn"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Mudar para modo claro' : 'Mudar para modo escuro'}
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>

      <div ref={cardRef} className="login-card">
        <div className="brand" style={{ marginBottom: 22 }}>
          <div className="brand-mark">
            <AlertTriangle size={20} />
          </div>
          <div>
            <h1 className="brand-title">Máquinas com Defeito</h1>
            <p className="brand-sub">
              Inventário Exclusivo de Máquinas com Defeito
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSignIn(email, password);
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <div className="form-field">
            <label className="form-label" htmlFor="login-email">
              E-mail corporativo
            </label>
            <input
              id="login-email"
              type="email"
              className="field-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              maxLength={254}
              placeholder="nome@sintryo.com"
              required
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="login-password">
              Senha
            </label>
            <input
              id="login-password"
              type="password"
              className="field-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              maxLength={128}
              required
            />
          </div>

          {displayError && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(239, 68, 68, 0.14)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#f87171',
                fontSize: '0.82rem',
              }}
            >
              {displayError}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            disabled={loading}
            style={{ width: '100%', padding: '11px 16px', marginTop: 4 }}
          >
            {loading ? 'Autenticando...' : 'Acessar Painel'}
            <ArrowRight size={16} />
          </button>
        </form>

        {!isSupabaseConfigured && (
          <div
            style={{
              marginTop: 18,
              padding: '12px 14px',
              borderRadius: 12,
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.78rem',
              color: 'var(--text-secondary)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontWeight: 600,
                color: 'var(--text-primary)',
                marginBottom: 4,
              }}
            >
              <ShieldCheck size={15} color="#22c55e" />
              Modo Demo Local (Supabase não configurado)
            </div>
            <div>
              Operador: <code>{TEST_USER.email}</code>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ width: '100%', marginTop: 10, fontSize: '0.8rem' }}
              disabled={loading}
              onClick={() => {
                setError(null);
                setLoading(true);
                void Promise.resolve(onLoginSuccess(TEST_USER.email)).finally(() =>
                  setLoading(false)
                );
              }}
            >
              Entrar no Modo Demo
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
