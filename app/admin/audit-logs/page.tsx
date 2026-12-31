'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { format } from 'date-fns';
import { Shield, Search, ChevronDown, ChevronUp } from 'lucide-react';

interface AuditLog { id: string; table_name: string; record_id: string | null; action: string; changed_by_name: string | null; changed_at: string; reason: string | null; old_value: Record<string, unknown> | null; new_value: Record<string, unknown> | null; }

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => { load(); }, []);
  const load = async () => {
    const { data } = await supabase.from('audit_logs').select('*').order('changed_at', { ascending: false }).limit(200);
    setLogs(data || []); setLoading(false);
  };
  const filtered = logs.filter((l) => !search || `${l.table_name} ${l.action} ${l.changed_by_name || ''} ${l.reason || ''}`.toLowerCase().includes(search.toLowerCase()));

  return <div className="space-y-6">
    <div><h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">Audit Logs</h1><p className="text-gray-500 dark:text-gray-400 text-sm mt-1">Immutable record of administrative activity</p></div>
    <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-4 shadow-sm"><div className="relative max-w-md"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search actions, tables, or users..." className="w-full pl-9 pr-4 py-2.5 border border-[#DCE4EC] dark:border-white/10 rounded-xl text-sm bg-transparent text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" /></div></div>
    <div className="bg-white dark:bg-[#0F2035] rounded-2xl shadow-sm overflow-hidden">
      {loading ? <div className="p-8 text-center text-[#00AEEF] animate-pulse">Loading audit history...</div> : filtered.length === 0 ? <div className="p-12 text-center text-gray-400"><Shield className="w-10 h-10 mx-auto mb-2 opacity-30" />No audit records found.</div> : <div className="divide-y divide-[#DCE4EC] dark:divide-white/10">{filtered.map((log) => <div key={log.id} className="p-5"><button onClick={() => setOpen(open === log.id ? null : log.id)} className="w-full flex items-center gap-4 text-left"><div className="w-9 h-9 rounded-xl bg-[#EBF5FB] flex items-center justify-center"><Shield className="w-4 h-4 text-[#00AEEF]" /></div><div className="flex-1 min-w-0"><div className="flex items-center gap-2"><span className="font-semibold text-[#0B2345] dark:text-white">{log.action}</span><span className="text-xs bg-gray-100 dark:bg-white/10 text-gray-500 px-2 py-0.5 rounded-full">{log.table_name}</span></div><div className="text-xs text-gray-400 mt-1">{log.changed_by_name || 'System'} · {format(new Date(log.changed_at), 'MMM d, yyyy h:mm a')}{log.reason ? ` · ${log.reason}` : ''}</div></div>{open === log.id ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}</button>{open === log.id && <div className="mt-4 ml-13 grid grid-cols-1 md:grid-cols-2 gap-3"><pre className="bg-red-50 dark:bg-red-900/10 rounded-xl p-3 text-xs overflow-auto text-red-800 dark:text-red-200">{JSON.stringify(log.old_value, null, 2)}</pre><pre className="bg-emerald-50 dark:bg-emerald-900/10 rounded-xl p-3 text-xs overflow-auto text-emerald-800 dark:text-emerald-200">{JSON.stringify(log.new_value, null, 2)}</pre></div>}</div>)}</div>}
    </div>
  </div>;
}
