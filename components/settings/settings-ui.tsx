import type { LucideIcon } from 'lucide-react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import type { ReactNode } from 'react';

export interface AccountProfile {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  designation: string | null;
  role: string;
}

export const settingsInputClass =
  'w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#00AEEF] disabled:opacity-60';

export const settingsLabelClass = 'block text-sm font-semibold text-[#0B2345] dark:text-white mb-1.5';

export const settingsPrimaryButtonClass =
  'inline-flex items-center justify-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-bold px-5 py-2.5 rounded-xl transition-all text-sm disabled:opacity-60 disabled:cursor-not-allowed';

export function SettingsSection({
  title,
  description,
  icon: Icon,
  tone = 'default',
  children,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  tone?: 'default' | 'danger';
  children: ReactNode;
}) {
  const danger = tone === 'danger';
  return (
    <section className={`bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm border ${danger ? 'border-red-200 dark:border-red-500/30' : 'border-transparent'}`}>
      <div className="flex items-start gap-3 mb-5">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${danger ? 'bg-red-50 dark:bg-red-900/20' : 'bg-[#EBF5FB] dark:bg-[#00AEEF]/10'}`}>
          <Icon className={`w-5 h-5 ${danger ? 'text-[#ED1C24]' : 'text-[#00AEEF]'}`} />
        </div>
        <div>
          <h2 className="font-bold text-[#0B2345] dark:text-white">{title}</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

export function FormMessage({ tone, text }: { tone: 'success' | 'error'; text: string }) {
  const success = tone === 'success';
  return (
    <div
      role={success ? 'status' : 'alert'}
      className={`flex items-start gap-2 rounded-xl px-4 py-2.5 text-sm ${success ? 'bg-emerald-50 text-[#16845B] dark:bg-emerald-900/20 dark:text-emerald-300' : 'bg-red-50 text-[#ED1C24] dark:bg-red-900/20 dark:text-red-300'}`}
    >
      {success ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
      <span>{text}</span>
    </div>
  );
}
