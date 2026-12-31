import { ChevronDown } from 'lucide-react';

export function Field({
  label, required, error, children, icon, select
}: {
  label: string; required?: boolean; error?: string; children: React.ReactNode; icon?: React.ReactNode; select?: boolean;
}) {
  return (
    <div>
      <label className="block text-sm font-semibold text-[#0B2345] dark:text-white mb-1">
        {label} {required && <span className="text-[#ED1C24]">*</span>}
      </label>
      <div className="relative">
        {icon && <span className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none z-10 flex items-center">{icon}</span>}
        {children}
        {select && <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none w-5 h-5 text-gray-400" />}
      </div>
      {error && <p className="text-[#ED1C24] text-sm mt-1">{error}</p>}
    </div>
  );
}
