import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
  };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Erreur applicative non interceptée:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh bg-craie dark:bg-[#0F1716] flex items-center justify-center p-4">
          <div
            role="alert"
            className="w-full max-w-sm bg-white dark:bg-[#172322] rounded-3xl p-6 shadow-xl border border-sable/80 dark:border-[#2A3F3C] text-center space-y-4"
          >
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-100 text-amber-800 dark:bg-amber-950/75 dark:text-amber-300 flex items-center justify-center">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-extrabold text-foret dark:text-[#EDF2F0]">
                Une erreur est survenue
              </h1>
              <p className="text-xs text-foret/75 dark:text-[#B8C7C2] leading-relaxed">
                L'application a rencontré un problème inattendu. Rechargez la page pour reprendre
                votre saisie.
              </p>
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full min-h-[48px] py-3 px-4 bg-foret hover:bg-foret/90 dark:bg-[#235852] dark:hover:bg-[#2B6962] text-sable dark:text-[#EDF2F0] font-bold text-sm rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Recharger l'application</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
