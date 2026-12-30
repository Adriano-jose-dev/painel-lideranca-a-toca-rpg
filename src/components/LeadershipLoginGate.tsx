import React from 'react';
import { AlertTriangle, KeyRound, Lock, LogIn } from 'lucide-react';

interface SupabaseLoginGateProps {
  mode: 'supabase';
  email: string;
  password: string;
  loading: boolean;
  error: string;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

interface PinLoginGateProps {
  mode: 'pin';
  pin: string;
  error: string;
  onPinChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

type LeadershipLoginGateProps = SupabaseLoginGateProps | PinLoginGateProps;

/**
 * Portão de acesso da área administrativa (Supabase Auth `role=lideranca` no modo nuvem
 * ou PIN leve opcional no fallback localStorage). Nunca carregado em `?modo=candidato`.
 */
export const LeadershipLoginGate: React.FC<LeadershipLoginGateProps> = (props) => {
  return (
    <div className="min-h-screen bg-nanquim text-pergaminho flex items-center justify-center p-4">
      <form
        onSubmit={props.onSubmit}
        className="toca-card rounded-2xl p-6 md:p-8 w-full max-w-md space-y-5 border-fogueira/50"
      >
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 shrink-0 rounded-xl overflow-hidden bg-nanquim border-2 border-fogueira/60 flex items-center justify-center p-0.5">
            <img
              src="/assets/A_Toca_RPG_logo.jpeg"
              alt="Logo oficial A Toca RPG"
              className="w-full h-full object-contain rounded-lg"
            />
          </div>
          <div>
            <p className="font-display uppercase text-2xl leading-none text-fogueira">
              A Toca RPG
            </p>
            <p className="font-heading text-xs font-bold uppercase tracking-wider text-pergaminho/90 mt-1">
              {props.mode === 'supabase'
                ? 'Login da Liderança · Supabase'
                : 'Acesso Restrito · Liderança'}
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-nanquim/70 border border-terracota/35 p-3.5 text-xs text-pergaminho/80 flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-fogueira shrink-0 mt-0.5" />
          {props.mode === 'supabase' ? (
            <p className="leading-relaxed">
              Área exclusiva para contas autenticadas com{' '}
              <strong className="text-fogueira">role=lideranca</strong>. O link público de
              candidatos (<code>?modo=candidato</code>) permanece aberto sem login.
            </p>
          ) : (
            <p className="leading-relaxed">
              Este painel está protegido por PIN leve da Liderança. O link público de candidatos (
              <code>?modo=candidato</code>) continua aberto sem login.
            </p>
          )}
        </div>

        {props.error && (
          <div
            role="alert"
            aria-live="polite"
            className="text-xs text-pergaminho bg-urucum/30 border border-urucum rounded-xl px-3 py-2.5 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-fogueira shrink-0 mt-0.5" />
            <span>{props.error}</span>
          </div>
        )}

        {props.mode === 'supabase' ? (
          <>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="supabase-login-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85"
                >
                  E-mail da Liderança
                </label>
                <input
                  id="supabase-login-email"
                  type="email"
                  autoComplete="email"
                  value={props.email}
                  onChange={(e) => props.onEmailChange(e.target.value)}
                  placeholder="lideranca@atocarpg.com"
                  autoFocus
                  required
                  className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3.5 py-2.5 text-sm text-pergaminho focus:border-fogueira"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="supabase-login-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85"
                >
                  Senha
                </label>
                <input
                  id="supabase-login-password"
                  type="password"
                  autoComplete="current-password"
                  value={props.password}
                  onChange={(e) => props.onPasswordChange(e.target.value)}
                  placeholder="Digite sua senha..."
                  required
                  className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3.5 py-2.5 text-sm text-pergaminho focus:border-fogueira"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={props.loading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-urucum hover:bg-terracota text-pergaminho shadow-brasa transition-colors disabled:opacity-60"
            >
              <LogIn className="w-4 h-4" />
              {props.loading ? 'Autenticando...' : 'Entrar no Painel da Liderança'}
            </button>
          </>
        ) : (
          <>
            <div className="space-y-1.5">
              <label
                htmlFor="leadership-pin-input"
                className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85"
              >
                PIN da Liderança
              </label>
              <input
                id="leadership-pin-input"
                type="password"
                value={props.pin}
                onChange={(e) => props.onPinChange(e.target.value)}
                placeholder="Digite o PIN cadastrado..."
                autoFocus
                required
                className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3.5 py-2.5 text-sm text-pergaminho focus:border-fogueira"
              />
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-urucum hover:bg-terracota text-pergaminho shadow-brasa transition-colors"
            >
              <KeyRound className="w-4 h-4" />
              Desbloquear Painel da Liderança
            </button>
          </>
        )}
      </form>
    </div>
  );
};
