'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import {
  ClipboardList, Calendar, AlertCircle, CheckCircle2, Clock,
  RefreshCw, ArrowUpRight, Activity, MessageSquareWarning, Flag,
  Loader2, Inbox, ArrowRight
} from 'lucide-react';
import { format, subDays, startOfDay, endOfDay, startOfWeek, startOfMonth } from 'date-fns';
import Link from 'next/link';
import { DeveloperCredit } from '@/components/developer-credit';

interface StaffStats {
  today: number;
  thisWeek: number;
  thisMonth: number;
  total: number;
  pendingCount: number;
  openComplaints: number;
  inProgressComplaints: number;
  resolvedComplaints: number;
  assignedComplaints: number;
  highPriorityComplaints: number;
}

interface RecentFeedback {
  id: string;
  patient_name: string;
  overall_rating: number | null;
  submitted_at: string;
  status: string;
}

interface AssignedComplaint {
  id: string;
  description: string;
  category: string | null;
  status: string;
  priority: string;
  created_at: string;
}

export default function StaffDashboard() {
  const [stats, setStats] = useState<StaffStats | null>(null);
  const [recent, setRecent] = useState<RecentFeedback[]>([]);
  const [assigned, setAssigned] = useState<AssignedComplaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState(new Date());

  useEffect(() => { loadAll(); }, []);

  const loadAll = async () => {
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const userId = session.user.id;

      const now = new Date();
      const todayStart = startOfDay(now).toISOString();
      const todayEnd = endOfDay(now).toISOString();
      const weekStart = startOfWeek(now, { weekStartsOn: 1 }).toISOString();
      const monthStart = startOfMonth(now).toISOString();

      const [
        todayRes, weekRes, monthRes, totalRes,
        pendingRes, complaintsRes, assignedRes, highPriRes
      ] = await Promise.all([
        supabase.from('feedback_responses').select('id', { count: 'exact', head: true })
          .gte('submitted_at', todayStart).lte('submitted_at', todayEnd),
        supabase.from('feedback_responses').select('id', { count: 'exact', head: true })
          .gte('submitted_at', weekStart),
        supabase.from('feedback_responses').select('id', { count: 'exact', head: true })
          .gte('submitted_at', monthStart),
        supabase.from('feedback_responses').select('id', { count: 'exact', head: true }),
        supabase.from('feedback_responses').select('id', { count: 'exact', head: true })
          .eq('status', 'pending'),
        supabase.from('complaints').select('status, priority, assigned_to'),
        supabase.from('complaints').select('id, description, category, status, priority, created_at')
          .eq('assigned_to', userId).order('created_at', { ascending: false }).limit(5),
        supabase.from('complaints').select('id', { count: 'exact', head: true })
          .eq('priority', 'high').in('status', ['open', 'assigned', 'in_progress']),
      ]);

      const complaints = complaintsRes.data || [];
      const openComplaints = complaints.filter((c) => ['open', 'assigned'].includes(c.status)).length;
      const inProgressComplaints = complaints.filter((c) => c.status === 'in_progress').length;
      const resolvedComplaints = complaints.filter((c) => ['resolved', 'closed'].includes(c.status)).length;
      const assignedComplaints = complaints.filter((c) => c.assigned_to === userId && ['open', 'assigned', 'in_progress'].includes(c.status)).length;

      setStats({
        today: todayRes.count || 0,
        thisWeek: weekRes.count || 0,
        thisMonth: monthRes.count || 0,
        total: totalRes.count || 0,
        pendingCount: pendingRes.count || 0,
        openComplaints,
        inProgressComplaints,
        resolvedComplaints,
        assignedComplaints,
        highPriorityComplaints: highPriRes.count || 0,
      });
      setAssigned(assignedRes.data || []);

      const { data: recentData } = await supabase.from('feedback_responses')
        .select('id, patient_name, overall_rating, submitted_at, status')
        .order('submitted_at', { ascending: false }).limit(5);
      setRecent(recentData || []);
    } catch {
      // ignore
    }
    setLastRefresh(new Date());
    setLoading(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">Staff Dashboard</h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-0.5">
            Last updated: {format(lastRefresh, 'MMM d, yyyy h:mm a')}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={loadAll} disabled={loading}
            className="flex items-center gap-2 bg-white dark:bg-[#0F2035] border border-[#DCE4EC] dark:border-white/10 text-gray-600 dark:text-gray-300 px-4 py-2 rounded-xl text-sm font-medium hover:border-[#00AEEF] hover:text-[#00AEEF] transition-all disabled:opacity-50">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link href="/tablet"
            className="group flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white px-5 py-2.5 rounded-xl text-sm font-bold shadow-md transition-all active:scale-95">
            <ClipboardList className="w-4 h-4" />
            Start Feedback
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>

      {loading && !stats ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array(8).fill(0).map((_, i) => (
            <div key={i} className="bg-white dark:bg-[#0F2035] rounded-2xl p-5 animate-pulse">
              <div className="h-4 bg-gray-200 dark:bg-white/10 rounded mb-3 w-24" />
              <div className="h-8 bg-gray-200 dark:bg-white/10 rounded w-16" />
            </div>
          ))}
        </div>
      ) : stats && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StaffStatCard icon={<Calendar className="w-5 h-5" />} label="Today's Feedback" value={stats.today.toString()} color="cyan" href="/admin/responses" />
            <StaffStatCard icon={<ClipboardList className="w-5 h-5" />} label="This Week" value={stats.thisWeek.toString()} color="navy" href="/admin/responses" />
            <StaffStatCard icon={<Activity className="w-5 h-5" />} label="This Month" value={stats.thisMonth.toString()} color="cyan" href="/admin/responses" />
            <StaffStatCard icon={<Inbox className="w-5 h-5" />} label="Pending Review" value={stats.pendingCount.toString()} color="amber" href="/admin/responses" />
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StaffStatCard icon={<AlertCircle className="w-5 h-5" />} label="Open Complaints" value={stats.openComplaints.toString()} color="red" href="/admin/complaints" />
            <StaffStatCard icon={<Clock className="w-5 h-5" />} label="In Progress" value={stats.inProgressComplaints.toString()} color="cyan" href="/admin/complaints" />
            <StaffStatCard icon={<CheckCircle2 className="w-5 h-5" />} label="Resolved" value={stats.resolvedComplaints.toString()} color="green" href="/admin/complaints" />
            <StaffStatCard icon={<MessageSquareWarning className="w-5 h-5" />} label="Assigned to Me" value={stats.assignedComplaints.toString()} color="navy" href="/admin/complaints" />
          </div>

          {stats.highPriorityComplaints > 0 && (
            <div className="flex items-center gap-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/30 rounded-2xl px-5 py-4">
              <Flag className="w-5 h-5 text-[#ED1C24] shrink-0" />
              <div>
                <p className="text-sm font-semibold text-[#ED1C24]">{stats.highPriorityComplaints} high-priority complaint{stats.highPriorityComplaints !== 1 ? 's' : ''} need attention</p>
                <Link href="/admin/complaints" className="text-xs text-[#ED1C24] hover:underline">View complaints →</Link>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-[#0B2345] dark:text-white">Recent Feedback</h2>
                <Link href="/admin/responses" className="text-xs text-[#00AEEF] hover:underline">View all →</Link>
              </div>
              {recent.length > 0 ? (
                <div className="space-y-3">
                  {recent.map((r) => (
                    <Link key={r.id} href="/admin/responses" className="flex items-center justify-between gap-3 py-2 border-b border-[#DCE4EC]/50 dark:border-white/5 last:border-0">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#0B2345] dark:text-white truncate">{r.patient_name || 'Anonymous'}</p>
                        <p className="text-xs text-gray-400">{format(new Date(r.submitted_at), 'MMM d, h:mm a')}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {r.overall_rating != null && (
                          <span className={`text-xs font-bold px-2 py-1 rounded-lg ${
                            r.overall_rating >= 4 ? 'bg-emerald-50 text-[#16845B]' :
                            r.overall_rating === 3 ? 'bg-amber-50 text-[#D97706]' :
                            'bg-red-50 text-[#ED1C24]'
                          }`}>{r.overall_rating}/5</span>
                        )}
                        <span className="text-xs text-gray-400 capitalize">{r.status}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-gray-400 text-sm">
                  <ClipboardList className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  No feedback yet
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-[#0B2345] dark:text-white">Complaints Assigned to Me</h2>
                <Link href="/admin/complaints" className="text-xs text-[#00AEEF] hover:underline">View all →</Link>
              </div>
              {assigned.length > 0 ? (
                <div className="space-y-3">
                  {assigned.map((c) => (
                    <Link key={c.id} href="/admin/complaints" className="flex items-center justify-between gap-3 py-2 border-b border-[#DCE4EC]/50 dark:border-white/5 last:border-0">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#0B2345] dark:text-white truncate">{c.description.slice(0, 60)}{(c.description.length > 60) ? '…' : ''}</p>
                        <p className="text-xs text-gray-400">{c.category || 'General'} · {format(new Date(c.created_at), 'MMM d')}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {c.priority === 'high' && <span className="text-xs font-bold px-2 py-0.5 rounded bg-red-50 text-[#ED1C24]">High</span>}
                        <span className="text-xs text-gray-400 capitalize">{c.status.replace('_', ' ')}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-gray-400 text-sm">
                  <CheckCircle2 className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  No complaints assigned to you
                </div>
              )}
            </div>
          </div>
        </>
      )}
      <DeveloperCredit />
    </div>
  );
}

function StaffStatCard({ icon, label, value, color, href }: {
  icon: React.ReactNode; label: string; value: string; color: string; href?: string;
}) {
  const colorMap: Record<string, string> = {
    cyan: 'text-[#00AEEF] bg-[#EBF5FB]',
    navy: 'text-[#0B2345] bg-[#EBF0F5] dark:bg-white/10 dark:text-white',
    amber: 'text-[#D97706] bg-amber-50',
    green: 'text-[#16845B] bg-emerald-50',
    red: 'text-[#ED1C24] bg-red-50',
  };
  const inner = (
    <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-5 shadow-sm border border-transparent hover:border-[#DCE4EC] transition-all group">
      <div className="flex items-start justify-between mb-3">
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${colorMap[color] || colorMap.cyan}`}>
          {icon}
        </div>
        {href && <ArrowUpRight className="w-4 h-4 text-gray-300 group-hover:text-[#00AEEF] transition-colors" />}
      </div>
      <div className="text-2xl font-bold text-[#0B2345] dark:text-white">{value}</div>
      <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{label}</div>
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}