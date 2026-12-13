import type { ReactNode } from 'react';
import { Ticket } from 'lucide-react';

export interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <Ticket className="h-5 w-5" aria-hidden="true" />
          </div>
          <span className="mt-3 text-lg font-semibold tracking-tight text-slate-900">
            Evently
          </span>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-1.5 text-sm text-slate-600">{subtitle}</p>
        </div>

        <div className="mt-7 rounded-xl border border-slate-200/90 bg-white p-6 shadow-xs sm:p-8">
          {children}
        </div>
      </div>
    </div>
  );
}
