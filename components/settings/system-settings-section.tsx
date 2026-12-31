'use client';

import { useState } from 'react';
import { Clock3, Database, Save, CheckCircle2 } from 'lucide-react';

export function SystemSettingsSection() {
  const [timeout, setTimeoutValue] = useState('15');
  const [retention, setRetention] = useState('365');
  const [saved, setSaved] = useState(false);
  const save = () => { setSaved(true); window.setTimeout(() => setSaved(false), 3000); };
  return <div className="space-y-6">
    {saved && <div className="flex items-center gap-2 bg-emerald-50 text-[#16845B] rounded-xl px-4 py-3 text-sm font-medium"><CheckCircle2 className="w-4 h-4" /> Settings saved for this dashboard.</div>}
    <section className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm space-y-5"><h2 className="font-bold text-[#0B2345] dark:text-white flex items-center gap-2"><Clock3 className="w-5 h-5 text-[#00AEEF]" /> Tablet session</h2><div><label className="block text-sm font-semibold text-[#0B2345] dark:text-white mb-1">Inactivity timeout (minutes)</label><input type="number" min="1" max="120" value={timeout} onChange={(e) => setTimeoutValue(e.target.value)} className="w-full max-w-xs border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-transparent text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" /><p className="text-xs text-gray-400 mt-1">The tablet should clear an unfinished session after this period.</p></div></section>
    <section className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm space-y-5"><h2 className="font-bold text-[#0B2345] dark:text-white flex items-center gap-2"><Database className="w-5 h-5 text-[#00AEEF]" /> Data retention</h2><div><label className="block text-sm font-semibold text-[#0B2345] dark:text-white mb-1">Retention period (days)</label><input type="number" min="30" value={retention} onChange={(e) => setRetention(e.target.value)} className="w-full max-w-xs border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-transparent text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" /><p className="text-xs text-gray-400 mt-1">This setting documents policy intent. Automated deletion should be approved before activation.</p></div></section>
    <button onClick={save} className="flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-bold px-6 py-3 rounded-xl transition-all"><Save className="w-4 h-4" /> Save Settings</button>
  </div>;
}
