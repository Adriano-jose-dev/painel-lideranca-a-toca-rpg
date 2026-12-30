import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface TocaErrorBoundaryProps {
  children: React.ReactNode;
}

interface TocaErrorBoundaryState {
  hasError: boolean;
}

/**
 * ErrorBoundary global (DEV-03): impede tela branca em falhas inesperadas de renderização
 * e oferece recuperação segura preservando a estética oficial d'A Toca RPG.
 */
export class TocaErrorBoundary extends React.Component<
  TocaErrorBoundaryProps,
  TocaErrorBoundaryState
> {
  constructor(props: TocaErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): TocaErrorBoundaryState {
    return { hasError: true };
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-nanquim text-pergaminho flex items-center justify-center p-6">
          <div
            role="alert"
            className="toca-card rounded-2xl p-6 md:p-8 max-w-md w-full text-center space-y-4 border-urucum"
          >
            <div className="w-14 h-14 mx-auto rounded-2xl bg-urucum/25 border border-urucum flex items-center justify-center">
              <AlertTriangle className="w-7 h-7 text-fogueira" />
            </div>
            <div className="space-y-1.5">
              <p className="font-display uppercase text-2xl text-fogueira">A Toca RPG</p>
              <h1 className="font-heading text-lg font-bold text-pergaminho">
                Ops! Algo inesperado aconteceu
              </h1>
              <p className="text-xs text-pergaminho/75 leading-relaxed">
                Ocorreu uma falha temporária na interface. Seus dados salvos na nuvem ou no
                navegador permanecem protegidos.
              </p>
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-urucum hover:bg-terracota text-pergaminho shadow-brasa transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Recarregar página
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
