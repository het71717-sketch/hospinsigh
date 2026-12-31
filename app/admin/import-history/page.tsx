'use client';

import { useState, useEffect, Fragment } from 'react';
import { supabase } from '@/lib/supabase';
import { format } from 'date-fns';
import { History, ChevronDown, ChevronUp, AlertCircle, Loader2 } from 'lucide-react';

interface ImportBatch {
  id: string;
  filename: string;
  total_rows: number;
  inserted: number;
  updated: number;
  updated_records: number;
  skipped: number;
  rejected: number;
  status: string;
  import_type: string | null;
  created_by: string | null;
  created_at: string;
  error_details: { errors?: string[] } | null;
}

interface RowError {
  id: string;
  row_number: number;
  uhid: string | null;
  visit_number: string | null;
  error_message: string;
}

interface Profile { id: string; full_name: string; }

export default function ImportHistoryPage() {
  const [batches, setBatches] = useState<ImportBatch[]>([]);
  const [profiles, setProfiles] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, RowError[]>>({});
  const [loadingErrors, setLoadingErrors] = useState<string | null>(null);

  useEffect(() => { loadBatches(); }, []);

  const loadBatches = async () => {
    const { data, error } = await supabase
      .from('import_batches')
      .select('id,filename,total_rows,inserted,updated,updated_records,skipped,rejected,status,import_type,created_by,created_at,error_details')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      setLoading(false);
      return;
    }

    setBatches(data || []);

    const userIds = Array.from(new Set((data || []).map((b) => b.created_by).filter(Boolean))) as string[];
    if (userIds.length > 0) {
      const { data: profs } = await supabase.from('profiles').select('id,full_name').in('id', userIds);
      const map: Record<string, string> = {};
      (profs || []).forEach((p: Profile) => { map[p.id] = p.full_name; });
      setProfiles(map);
    }
    setLoading(false);
  };

  const toggleExpand = async (batchId: string) => {
    if (expanded === batchId) {
      setExpanded(null);
      return;
    }
    setExpanded(batchId);

    if (!rowErrors[batchId]) {
      setLoadingErrors(batchId);
      const { data } = await supabase
        .from('import_row_errors')
        .select('id,row_number,uhid,visit_number,error_message')
        .eq('import_batch_id', batchId)
        .order('row_number');
      setRowErrors((prev) => ({ ...prev, [batchId]: data || [] }));
      setLoadingErrors(null);
    }
  };

  const statusColor = (status: string): string => {
    if (status === 'completed') return 'bg-emerald-50 text-[#16845B]';
    if (status === 'failed' || status === 'partial') return 'bg-red-50 text-[#ED1C24]';
    return 'bg-amber-50 text-amber-600';
  };

  if (loading) {
    return <div className="flex items-center justify-center h-64 text-[#00AEEF] animate-pulse text-sm">Loading import history...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white flex items-center gap-2">
          <History className="w-6 h-6 text-[#00AEEF]" /> Import History
        </h1>
        <p className="text-gray-500 dark:text-gray-400 text-sm mt-0.5">View all Excel import operations and their results</p>
      </div>

      {batches.length === 0 ? (
        <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-12 text-center text-gray-400 shadow-sm">
          <History className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No imports recorded yet.</p>
          <p className="text-sm mt-1">Import operations will appear here with full details.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {batches.map((batch) => (
            <div key={batch.id} className="bg-white dark:bg-[#0F2035] rounded-2xl shadow-sm overflow-hidden">
              <button onClick={() => toggleExpand(batch.id)}
                className="w-full px-5 py-4 flex items-center justify-between hover:bg-[#F5F7FA]/50 dark:hover:bg-white/5 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-2 h-2 rounded-full shrink-0 ${batch.status === 'completed' ? 'bg-emerald-500' : batch.status === 'failed' ? 'bg-red-500' : 'bg-amber-500'}`} />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0B2345] dark:text-white truncate">{batch.filename}</div>
                    <div className="text-xs text-gray-400 flex items-center gap-2 mt-0.5">
                      <span>{format(new Date(batch.created_at), 'MMM d, yyyy HH:mm')}</span>
                      <span>·</span>
                      <span>{profiles[batch.created_by || ''] || 'Unknown user'}</span>
                      {batch.import_type && (<><span>·</span><span className="capitalize">{batch.import_type}</span></>)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="hidden sm:flex items-center gap-3 text-xs">
                    <span className="text-[#16845B]">{batch.inserted} new</span>
                    {batch.updated_records > 0 && <span className="text-[#00AEEF]">{batch.updated_records} updated</span>}
                    {batch.skipped > 0 && <span className="text-gray-400">{batch.skipped} skipped</span>}
                    {batch.rejected > 0 && <span className="text-[#ED1C24]">{batch.rejected} failed</span>}
                  </div>
                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${statusColor(batch.status)}`}>{batch.status}</span>
                  {expanded === batch.id ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                </div>
              </button>

              {expanded === batch.id && (
                <div className="border-t border-[#DCE4EC] dark:border-white/10 px-5 py-4 bg-[#F5F7FA]/30 dark:bg-white/5 space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {[
                      { label: 'Total Rows', value: batch.total_rows, color: 'text-[#0B2345] dark:text-white' },
                      { label: 'Imported', value: batch.inserted, color: 'text-[#16845B]' },
                      { label: 'Updated', value: batch.updated_records, color: 'text-[#00AEEF]' },
                      { label: 'Skipped', value: batch.skipped, color: 'text-gray-400' },
                      { label: 'Failed', value: batch.rejected, color: 'text-[#ED1C24]' },
                    ].map((stat) => (
                      <div key={stat.label} className="text-center">
                        <div className={`text-2xl font-bold ${stat.color}`}>{stat.value}</div>
                        <div className="text-xs text-gray-400 mt-1">{stat.label}</div>
                      </div>
                    ))}
                  </div>

                  {loadingErrors === batch.id && (
                    <div className="flex items-center gap-2 text-sm text-gray-400">
                      <Loader2 className="w-4 h-4 animate-spin" /> Loading error details...
                    </div>
                  )}

                  {rowErrors[batch.id] && rowErrors[batch.id].length > 0 && (
                    <div>
                      <h3 className="text-xs font-bold text-[#0B2345] dark:text-white mb-2">Row Errors ({rowErrors[batch.id].length})</h3>
                      <div className="space-y-1 max-h-64 overflow-y-auto">
                        {rowErrors[batch.id].map((err) => (
                          <div key={err.id} className="flex items-start gap-2 text-xs bg-red-50 dark:bg-red-900/20 rounded-lg px-3 py-2">
                            <AlertCircle className="w-3.5 h-3.5 text-[#ED1C24] shrink-0 mt-0.5" />
                            <div>
                              <span className="font-semibold text-[#ED1C24]">Row {err.row_number}</span>
                              {err.uhid && <span className="text-gray-500 dark:text-gray-400"> · UHID: {err.uhid}</span>}
                              {err.visit_number && <span className="text-gray-500 dark:text-gray-400"> · Visit: {err.visit_number}</span>}
                              <span className="text-gray-600 dark:text-gray-300"> — {err.error_message}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {rowErrors[batch.id] && rowErrors[batch.id].length === 0 && batch.rejected === 0 && (
                    <p className="text-xs text-gray-400">No row-level errors recorded for this import.</p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
