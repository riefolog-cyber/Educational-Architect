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
        <div className="min-h-screen bg-slate-100 dark:bg-[#090D14] text-slate-900 dark:text-[#E6ECF2] flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-white dark:bg-[#101622] border border-amber-500/30 rounded-2xl p-6 sm:p-8 text-center space-y-5 shadow-2xl">
            <div className="w-12 h-12 mx-auto rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-700 dark:text-amber-400">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h1 className="text-lg font-display font-bold text-slate-900 dark:text-[#F3F5F8]">
                Si è verificato un errore imprevisto
              </h1>
              <p className="text-sm text-slate-600 dark:text-[#A3AFBF] leading-relaxed">
                L&apos;applicazione ha riscontrato un problema temporaneo. Le eventuali bozze locali restano salvate sul dispositivo: ricarica la pagina per riprendere.
              </p>
              {this.state.errorMessage && (
                <p className="mt-2 text-xs text-slate-600 dark:text-[#8E9AAE] bg-slate-100 dark:bg-[#090D14] border border-[#E2DFD6] dark:border-white/[0.08] rounded-xl px-3 py-2 font-mono break-words">
                  {this.state.errorMessage}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-[#04140E] text-sm font-bold rounded-xl transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Ricarica pagina
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: "" })}
                className="px-4 py-2.5 bg-slate-100 dark:bg-[#161E2E] hover:bg-slate-200/80 dark:hover:bg-[#1C2538] text-slate-700 dark:text-[#C6D0DF] border border-[#E2DFD6] dark:border-white/[0.08] text-sm font-semibold rounded-xl transition-colors cursor-pointer"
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
