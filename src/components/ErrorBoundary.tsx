import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#eefaf2] p-6 text-center text-[#1d3526]">
          <div className="max-w-md rounded-3xl border-2 border-[#8cd4a1] bg-white p-6 shadow-xl">
            <h1 className="font-display text-xl font-bold text-[#1d3526]">
              Bunnyburrow Hit a Snag
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-[#476855]">
              Something interrupted the adventure. Please reload to continue playing safely.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-2xl bg-[#2fb85d] px-5 py-2.5 text-xs font-extrabold text-white shadow-md hover:bg-[#27a350]"
            >
              Reload Bunnyburrow
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
