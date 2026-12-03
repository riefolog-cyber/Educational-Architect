import React from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import {
  isChunkOrModuleFetchError,
  isStaleReactInstanceError,
  triggerGuardedPageReload,
} from "../utils/lazyWithRetry";

interface RootErrorBoundaryProps {
  children: React.ReactNode;
}

interface RootErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class RootErrorBoundary extends React.Component<
  RootErrorBoundaryProps,
  RootErrorBoundaryState
> {
  declare readonly props: RootErrorBoundaryProps;
  declare state: RootErrorBoundaryState;
  declare setState: (
    updater:
      | Partial<RootErrorBoundaryState>
      | ((prev: RootErrorBoundaryState) => Partial<RootErrorBoundaryState>)
  ) => void;

  constructor(props: RootErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: Error): RootErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || "Errore imprevisto dell'applicazione.",
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("[RootErrorBoundary] Uncaught render error:", error, info?.componentStack);
    if (isStaleReactInstanceError(error) || isChunkOrModuleFetchError(error)) {
      triggerGuardedPageReload("ea_root_boundary_reload");
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-slate-900/90 border border-amber-500/30 rounded-3xl p-6 sm:p-8 text-center space-y-5 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <AlertCircle className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h1 className="text-lg font-bold text-white">
                Si è verificato un errore imprevisto
              </h1>
              <p className="text-sm text-slate-400 leading-relaxed">
                L&apos;applicazione ha riscontrato un problema temporaneo. Le eventuali bozze locali restano salvate sul dispositivo: ricarica la pagina per riprendere.
              </p>
              {this.state.errorMessage && (
                <p className="mt-2 text-xs text-slate-500 bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2 font-mono break-words">
                  {this.state.errorMessage}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold rounded-xl transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Ricarica Pagina
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: "" })}
                className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold rounded-xl transition-colors cursor-pointer"
              >
                Riprova
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default RootErrorBoundary;
