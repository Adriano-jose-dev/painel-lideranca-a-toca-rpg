import { Suspense, lazy, useMemo } from 'react';
import { CandidatePublicPage } from './components/CandidatePublicPage';
import { TocaErrorBoundary } from './components/TocaErrorBoundary';

/**
 * Code-splitting estrito por perfil de acesso:
 * - Quando a URL está em `?modo=candidato`, SOMENTE `CandidatePublicPage` é carregada.
 * - O chunk `LeadershipApp` (que contém o gabarito `discScoringKey.ts`, fichas da equipe,
 *   checklists e controles administrativos) sequer é baixado pelo navegador do candidato.
 */
const LeadershipApp = lazy(() => import('./LeadershipApp'));

function readPublicRouteParams(): {
  isCandidateMode: boolean;
  batchLabel: string;
  discordId: string | null;
  ticketId: string | null;
} {
  if (typeof window === 'undefined') {
    return { isCandidateMode: false, batchLabel: '', discordId: null, ticketId: null };
  }
  const params = new URLSearchParams(window.location.search);
  const clampParam = (value: string | null, maxLen: number): string =>
    (value ?? '').trim().slice(0, maxLen);

  return {
    isCandidateMode: params.get('modo') === 'candidato',
    batchLabel: clampParam(params.get('lote'), 80),
    discordId: clampParam(params.get('discord_id'), 64) || null,
    ticketId: clampParam(params.get('ticket_id'), 80) || null,
  };
}

export function App() {
  const route = useMemo(() => readPublicRouteParams(), []);

  if (route.isCandidateMode) {
    return (
      <TocaErrorBoundary>
        <CandidatePublicPage
          batchLabel={route.batchLabel}
          discordId={route.discordId}
          ticketId={route.ticketId}
        />
      </TocaErrorBoundary>
    );
  }

  return (
    <TocaErrorBoundary>
      <Suspense
        fallback={
          <div className="min-h-screen bg-nanquim text-pergaminho flex items-center justify-center p-6">
            <div className="toca-card rounded-2xl px-6 py-5 text-center space-y-2">
              <p className="font-display uppercase text-2xl text-fogueira">A Toca RPG</p>
              <p className="text-xs text-pergaminho/75">Carregando Painel da Liderança...</p>
            </div>
          </div>
        }
      >
        <LeadershipApp />
      </Suspense>
    </TocaErrorBoundary>
  );
}

export default App;
