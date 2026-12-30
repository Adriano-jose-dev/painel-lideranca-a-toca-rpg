import React, { useEffect, useState } from 'react';
import {
  CalendarCheck2,
  ClipboardList,
  Database,
  Download,
  Flame,
  Inbox,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import type { AppModule, LeadershipAuthUser } from '../types/toca';

interface SidebarProps {
  activeModule: AppModule;
  onSelectModule: (module: AppModule) => void;
  memberCount: number;
  pendingSubmissionsCount: number;
  alertCheckpointCount: number;
  completedTasksCount: number;
  totalTasksCount: number;
  adapterLabel: string;
  requiresSupabaseAuth?: boolean;
  authUser?: LeadershipAuthUser | null;
  isSyncing?: boolean;
  lastSyncedAt?: string | null;
  onSyncNow?: () => void;
  onSignOut?: () => void;
  pinEnabled: boolean;
  onSetPin: (pin: string) => void;
  onClearPin: () => void;
  onLockSession: () => void;
  onResetData: () => void;
  onExportBackup: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeModule,
  onSelectModule,
  memberCount,
  pendingSubmissionsCount,
  alertCheckpointCount,
  completedTasksCount,
  totalTasksCount,
  adapterLabel,
  requiresSupabaseAuth = false,
  authUser = null,
  isSyncing = false,
  lastSyncedAt = null,
  onSyncNow,
  onSignOut,
  pinEnabled,
  onSetPin,
  onClearPin,
  onLockSession,
  onResetData,
  onExportBackup,
  mobileOpen,
  onCloseMobile,
}) => {
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [pinPanelOpen, setPinPanelOpen] = useState(false);
  const [newPinDraft, setNewPinDraft] = useState('');
  const [pinMsg, setPinMsg] = useState('');

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const navItems: Array<{
    id: AppModule;
    code: string;
    label: string;
    subtitle: string;
    badge?: string;
    highlightBadge?: boolean;
    icon: React.ReactNode;
  }> = [
    {
      id: 'disc',
      code: 'Módulo A',
      label: 'DISC + Radar',
      subtitle: 'Link público & coleta anônima',
      icon: <ClipboardList className="w-5 h-5" />,
    },
    {
      id: 'team',
      code: 'Módulo B',
      label: 'Fichas 90 Dias',
      subtitle: 'Triagem, cruzamento & pasta',
      badge:
        pendingSubmissionsCount > 0
          ? `${memberCount} (+${pendingSubmissionsCount})`
          : `${memberCount}`,
      highlightBadge: pendingSubmissionsCount > 0,
      icon: <Users className="w-5 h-5" />,
    },
    {
      id: 'checklist',
      code: 'Módulo C',
      label: 'Board & Calendário',
      subtitle: '7 Etapas + Dia / Semana / Mês',
      badge: `${completedTasksCount}/${totalTasksCount}`,
      icon: <CalendarCheck2 className="w-5 h-5" />,
    },
  ];

  const handleSelect = (mod: AppModule) => {
    onSelectModule(mod);
    onCloseMobile();
  };

  const handleConfirmReset = () => {
    onResetData();
    setConfirmingReset(false);
    onCloseMobile();
  };

  const handleSavePin = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPinDraft.trim().length < 4) {
      setPinMsg('Mínimo de 4 dígitos/caracteres.');
      return;
    }
    onSetPin(newPinDraft.trim());
    setNewPinDraft('');
    setPinMsg('');
    setPinPanelOpen(false);
  };

  const formattedSyncTime = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : null;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#1C130D] border-r border-fogueira/25 text-pergaminho">
      {/* Marca oficial */}
      <div className="p-5 pb-4 border-b border-fogueira/20 relative">
        {mobileOpen && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Fechar menu lateral"
            className="lg:hidden absolute top-4 right-4 p-1.5 rounded-lg bg-taverna/60 text-pergaminho hover:bg-terracota transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}

        <div className="flex items-center gap-3.5">
          <div className="w-16 h-16 shrink-0 rounded-xl overflow-hidden bg-nanquim border-2 border-fogueira/60 shadow-fogueira flex items-center justify-center p-0.5">
            <img
              src="/assets/A_Toca_RPG_logo.jpeg"
              alt="Logo oficial A Toca RPG"
              className="w-full h-full object-contain rounded-lg"
            />
          </div>
          <div className="min-w-0">
            <p className="font-display uppercase text-2xl leading-none tracking-wide text-fogueira drop-shadow-sm">
              A Toca RPG
            </p>
            <p className="font-heading text-xs font-bold uppercase tracking-[0.12em] text-pergaminho/90 mt-1.5">
              Painel da Liderança
            </p>
            <p className="text-[11px] text-pergaminho/60 mt-0.5">Guarda Alta · 7 Etapas</p>
          </div>
        </div>
      </div>

      {/* Navegação dos 3 módulos */}
      <nav aria-label="Módulos do painel" className="p-4 space-y-2 flex-1 overflow-y-auto">
        <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-fogueira/75">
          Módulos do Painel
        </p>
        {navItems.map((item) => {
          const isActive = activeModule === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full text-left rounded-xl px-3.5 py-3 transition-all border flex items-start gap-3 ${
                isActive
                  ? 'bg-taverna border-fogueira/70 text-pergaminho shadow-fogueira'
                  : 'bg-nanquim/45 border-terracota/25 text-pergaminho/80 hover:bg-taverna/55 hover:border-terracota/70 hover:text-pergaminho'
              }`}
            >
              <span
                className={`mt-0.5 p-2 rounded-lg shrink-0 ${
                  isActive
                    ? 'bg-fogueira/20 text-fogueira border border-fogueira/40'
                    : 'bg-nanquim/65 text-pergaminho/70'
                }`}
              >
                {item.icon}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-fogueira/85">
                    {item.code}
                  </span>
                  {item.badge && (
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums ${
                        item.highlightBadge
                          ? 'bg-urucum text-pergaminho border border-fogueira/60'
                          : isActive
                          ? 'bg-fogueira text-nanquim'
                          : 'bg-nanquim/80 text-pergaminho/85 border border-terracota/40'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </div>
                <p className="font-heading text-sm font-bold leading-snug mt-0.5 truncate">
                  {item.label}
                </p>
                <p className="text-xs text-pergaminho/65 truncate">{item.subtitle}</p>
              </div>
            </button>
          );
        })}

        <div className="toca-divider my-4" />

        {/* Resumo rápido */}
        <div className="rounded-xl bg-nanquim/70 border border-terracota/30 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-fogueira">
            <Flame className="w-4 h-4 shrink-0" />
            <span className="font-heading text-xs font-bold uppercase tracking-wider">
              Resumo da Fogueira
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-taverna-profundo/80 border border-fogueira/15 p-2">
              <span className="text-pergaminho/60 block">Fichas</span>
              <span className="text-lg font-bold text-pergaminho tabular-nums">{memberCount}</span>
            </div>
            <div className="rounded-lg bg-taverna-profundo/80 border border-fogueira/15 p-2">
              <span className="text-pergaminho/60 block">Tarefas</span>
              <span className="text-lg font-bold text-fogueira tabular-nums">
                {completedTasksCount}/{totalTasksCount}
              </span>
            </div>
          </div>

          {pendingSubmissionsCount > 0 && (
            <button
              type="button"
              onClick={() => handleSelect('team')}
              className="w-full flex items-center gap-2 text-xs rounded-lg bg-fogueira/15 hover:bg-fogueira/25 border border-fogueira/60 px-2.5 py-2 text-fogueira font-semibold transition-colors text-left"
            >
              <Inbox className="w-4 h-4 shrink-0" />
              <span>
                <strong className="tabular-nums">{pendingSubmissionsCount}</strong> envio(s) na fila
                de triagem
              </span>
            </button>
          )}

          {alertCheckpointCount > 0 && (
            <div className="flex items-center gap-2 text-xs rounded-lg bg-urucum/25 border border-urucum/70 px-2.5 py-2 text-pergaminho">
              <ShieldAlert className="w-4 h-4 text-fogueira shrink-0" />
              <span>
                <strong className="tabular-nums">{alertCheckpointCount}</strong> ficha(s) com alerta
                ou bloqueio
              </span>
            </div>
          )}
        </div>
      </nav>

      {/* Rodapé: Sessão Supabase Auth (ou PIN leve local), sync, backup JSON e restauração */}
      <div className="p-4 border-t border-fogueira/20 space-y-2 bg-nanquim/55">
        {requiresSupabaseAuth && authUser ? (
          <div className="rounded-xl bg-taverna-profundo/90 border border-fogueira/35 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-pergaminho truncate">
                  {authUser.email}
                </p>
                <p className="inline-flex items-center gap-1 text-[10px] font-semibold text-fogueira">
                  <ShieldCheck className="w-3 h-3" />
                  role={authUser.role ?? 'lideranca'}
                </p>
              </div>
              {onSignOut && (
                <button
                  type="button"
                  onClick={() => {
                    onSignOut();
                    onCloseMobile();
                  }}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-urucum/35 hover:bg-urucum text-pergaminho border border-urucum transition-colors"
                >
                  <LogOut className="w-3 h-3" />
                  Sair
                </button>
              )}
            </div>

            {onSyncNow && (
              <button
                type="button"
                onClick={onSyncNow}
                disabled={isSyncing}
                className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-nanquim/85 hover:bg-taverna text-fogueira border border-fogueira/35 transition-colors disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                {isSyncing
                  ? 'Sincronizando...'
                  : formattedSyncTime
                  ? `Sincronizar (últ. ${formattedSyncTime})`
                  : 'Sincronizar Supabase'}
              </button>
            )}
          </div>
        ) : (
          /* PIN leve da Liderança (apenas no fallback localStorage) */
          !pinPanelOpen ? (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setPinPanelOpen(true)}
                className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium bg-nanquim/80 hover:bg-taverna text-pergaminho/90 border border-terracota/40 transition-colors"
              >
                {pinEnabled ? (
                  <>
                    <Lock className="w-3.5 h-3.5 text-fogueira" />
                    PIN ativo
                  </>
                ) : (
                  <>
                    <KeyRound className="w-3.5 h-3.5 text-fogueira" />
                    PIN da Liderança
                  </>
                )}
              </button>
              {pinEnabled && (
                <button
                  type="button"
                  onClick={onLockSession}
                  title="Bloquear painel agora"
                  className="px-2.5 py-2 rounded-lg text-xs font-semibold bg-urucum/30 hover:bg-urucum text-pergaminho border border-urucum transition-colors"
                >
                  Bloquear
                </button>
              )}
            </div>
          ) : (
            <form
              onSubmit={handleSavePin}
              className="rounded-xl bg-taverna-profundo border border-fogueira/40 p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-fogueira">
                <span>{pinEnabled ? 'Alterar ou remover PIN' : 'Definir PIN leve (opcional)'}</span>
                <button
                  type="button"
                  onClick={() => {
                    setPinPanelOpen(false);
                    setPinMsg('');
                  }}
                  aria-label="Fechar painel de PIN"
                  className="text-pergaminho/65 hover:text-pergaminho"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <input
                type="password"
                value={newPinDraft}
                onChange={(e) => {
                  setNewPinDraft(e.target.value);
                  setPinMsg('');
                }}
                placeholder="PIN (mín. 4 caracteres)"
                className="w-full rounded-lg bg-nanquim border border-terracota/45 px-2.5 py-1.5 text-xs text-pergaminho"
              />
              {pinMsg && <p className="text-[10px] text-fogueira">{pinMsg}</p>}
              <div className="flex gap-1.5">
                <button
                  type="submit"
                  className="flex-1 px-2 py-1.5 rounded-md text-xs font-bold bg-fogueira text-nanquim"
                >
                  Salvar PIN
                </button>
                {pinEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearPin();
                      setPinPanelOpen(false);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs bg-nanquim text-pergaminho/80 border border-terracota/40"
                  >
                    <Unlock className="w-3 h-3" />
                    Desativar
                  </button>
                )}
              </div>
            </form>
          )
        )}

        <button
          type="button"
          onClick={onExportBackup}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-nanquim/80 hover:bg-taverna text-pergaminho/90 border border-fogueira/30 transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-fogueira" />
          Exportar snapshot JSON
        </button>

        {!requiresSupabaseAuth &&
          (!confirmingReset ? (
            <button
              type="button"
              onClick={() => setConfirmingReset(true)}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-taverna-profundo hover:bg-terracota/70 text-pergaminho/90 border border-terracota/45 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restaurar dados iniciais
            </button>
          ) : (
            <div className="rounded-lg bg-urucum/20 border border-urucum p-2.5 space-y-2">
              <p className="text-[11px] text-pergaminho leading-snug">
                Restaurar fichas, tarefas iniciais e limpar fila de triagem?
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleConfirmReset}
                  className="flex-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-urucum hover:bg-terracota text-pergaminho transition-colors"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingReset(false)}
                  className="flex-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-nanquim hover:bg-taverna text-pergaminho/80 border border-terracota/40 transition-colors"
                >
                  Cancelar
                </button>
              </div>
            </div>
          ))}
        <p className="flex items-center justify-center gap-1.5 text-[10px] text-center text-pergaminho/55 pt-1">
          <Database className="w-3 h-3 text-fogueira/75 shrink-0" />
          <span className="truncate">{adapterLabel}</span>
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-72 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-80 max-w-[88vw] h-full shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
};
