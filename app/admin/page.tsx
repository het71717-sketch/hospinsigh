'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import {
  ClipboardList, TrendingUp, Star, ThumbsUp, ThumbsDown,
  AlertCircle, CheckCircle2, Mic2, Calendar, RefreshCw, ArrowUpRight,
  Users, Stethoscope, Building2, Clock, Activity, Smile, Frown, Meh,
  Loader2, Inbox, Inbox as PendingIcon, Percent, Briefcase,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import type { TrendPoint, DeptStat, SentimentTrend } from '@/components/admin/dashboard-charts';
import { format, subDays, startOfDay, endOfDay, startOfWeek, startOfMonth, subMonths } from 'date-fns';
import Link from 'next/link';
import StaffDashboard from '@/components/staff-dashboard';

type DateRange = 'today' | '7d' | '30d' | '90d' | 'thisMonth' | 'prevMonth' | 'all';

const RANGE_OPTIONS: { value: DateRange; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'thisMonth', label: 'This month' },
  { value: 'prevMonth', label: 'Previous month' },
  { value: 'all', label: 'All time' },
];

function getRangeBounds(range: DateRange): { start: string; end: string; days: number } {
  const now = new Date();
  switch (range) {
    case 'today': {
      const s = startOfDay(now);
      const e = endOfDay(now);
      return { start: s.toISOString(), end: e.toISOString(), days: 1 };
    }
    case '7d': {
      const s = startOfDay(subDays(now, 6));
      return { start: s.toISOString(), end: endOfDay(now).toISOString(), days: 7 };
    }
    case '30d': {
      const s = startOfDay(subDays(now, 29));
      return { start: s.toISOString(), end: endOfDay(now).toISOString(), days: 30 };
    }
    case '90d': {
      const s = startOfDay(subDays(now, 89));
      return { start: s.toISOString(), end: endOfDay(now).toISOString(), days: 90 };
    }
    case 'thisMonth': {
      const s = startOfMonth(now);
      return { start: s.toISOString(), end: endOfDay(now).toISOString(), days: 30 };
    }
    case 'prevMonth': {
      const prevMonthDate = subMonths(now, 1);
      const s = startOfMonth(prevMonthDate);
      const e = endOfDay(new Date(prevMonthDate.getFullYear(), prevMonthDate.getMonth() + 1, 0));
      return { start: s.toISOString(), end: e.toISOString(), days: 30 };
    }
    case 'all':
    default: {
      return { start: '2000-01-01T00:00:00Z', end: endOfDay(now).toISOString(), days: 365 };
    }
  }
}

interface Stats {
  total: number;
  avgRating: number;
  positiveCount: number;
  neutralCount: number;
  negativeCount: number;
  positivePercent: number;
  avgRecScore: number;
  pendingFeedback: number;
  totalVisits: number;
  responseRate: number;
  pendingComplaints: number;
  resolvedComplaints: number;
  totalComplaints: number;
  avgResolutionHours: number | null;
  escalatedComplaints: number;
  pendingVoiceNotes: number;
  activeStaff: number;
  totalDoctors: number;
  totalDepartments: number;
  pendingReviewCount: number;
  flaggedCount: number;
  staffTotal: number;
  staffAvgRating: number;
  staffPositive: number;
  staffNeutral: number;
  staffNegative: number;
}

type FeedbackTab = 'patient' | 'staff' | 'combined';


const DashboardCharts = dynamic(() => import('@/components/admin/dashboard-charts'), {
  ssr: false,
  loading: () => <div className="h-[300px] rounded-2xl bg-white dark:bg-[#0F2035] shadow-sm animate-pulse" />,
});

export default function AdminOverview() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [sentimentTrend, setSentimentTrend] = useState<SentimentTrend[]>([]);
  const [deptStats, setDeptStats] = useState<DeptStat[]>([]);
  const [ratingDist, setRatingDist] = useState<{ name: string; value: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState(new Date());
  const [userRole, setUserRole] = useState<string | null>(null);
  const [dateRange, setDateRange] = useState<DateRange>('30d');
  const [feedbackTab, setFeedbackTab] = useState<FeedbackTab>('patient');
  const [staffTrend, setStaffTrend] = useState<TrendPoint[]>([]);
  const [staffRatingDist, setStaffRatingDist] = useState<{ name: string; value: number }[]>([]);

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        const { data: p } = await supabase.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
        if (p) setUserRole(p.role);
      }
      loadAll();
    })();
  }, []);

  useEffect(() => {
    if (userRole !== null) loadAll();
  }, [dateRange]);

  const loadAll = async () => {
    setLoading(true);
    await Promise.all([
      loadStats(), loadTrend(), loadSentimentTrend(), loadDeptStats(), loadRatingDist(),
      loadStaffStats(), loadStaffTrend(), loadStaffRatingDist(),
    ]);
    setLastRefresh(new Date());
    setLoading(false);
  };

  const loadStats = async () => {
    const { start, end } = getRangeBounds(dateRange);

    const [
      ratingsRes, complaintsRes, voiceRes, staffRes, doctorsRes, deptsRes,
    ] = await Promise.all([
      supabase.from('feedback_responses')
        .select('id, overall_rating, recommendation_score, status, submitted_at')
        .gte('submitted_at', start).lte('submitted_at', end),
      supabase.from('complaints').select('status,priority,resolved_at,created_at'),
      supabase.from('voice_notes').select('id', { count: 'exact', head: true })
        .is('reviewed_at', null).eq('is_deleted', false),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('doctors').select('id', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('departments').select('id', { count: 'exact', head: true }).eq('is_active', true),
    ]);

    const allResponses = ratingsRes.data || [];
    const total = allResponses.length;

    const allRatings = allResponses.filter((r) => r.overall_rating != null);
    const avgRating = allRatings.length > 0
      ? allRatings.reduce((s, r) => s + (r.overall_rating || 0), 0) / allRatings.length
      : 0;

    const recScores = allResponses.filter((r) => r.recommendation_score != null);
    const avgRec = recScores.length > 0
      ? recScores.reduce((s, r) => s + (r.recommendation_score || 0), 0) / recScores.length
      : 0;

    const positiveCount = allRatings.filter((r) => (r.overall_rating || 0) >= 4).length;
    const neutralCount = allRatings.filter((r) => (r.overall_rating || 0) === 3).length;
    const negativeCount = allRatings.filter((r) => (r.overall_rating || 0) <= 2).length;
    const ratedTotal = positiveCount + neutralCount + negativeCount;
    const positivePercent = ratedTotal > 0 ? Math.round((positiveCount / ratedTotal) * 100) : 0;

    const pendingReviewCount = allResponses.filter((r) => r.status === 'pending').length;
    const flaggedCount = allResponses.filter((r) => r.status === 'flagged').length;

    const complaints = complaintsRes.data || [];
    const pendingComplaints = complaints.filter((c) => ['open', 'assigned', 'in_progress'].includes(c.status)).length;
    const resolvedComplaints = complaints.filter((c) => ['resolved', 'closed'].includes(c.status)).length;
    const totalComplaints = complaints.length;
    const escalatedComplaints = complaints.filter((c) => c.priority === 'urgent' || c.priority === 'high').length;

    let avgResolutionHours: number | null = null;
    const resolvedComps = complaints.filter((c) => c.resolved_at && (c.status === 'resolved' || c.status === 'closed'));
    if (resolvedComps.length > 0) {
      const times = resolvedComps
        .map((c) => (new Date(c.resolved_at!).getTime() - new Date(c.created_at).getTime()) / (1000 * 60 * 60))
        .filter((h) => h >= 0 && h < 24 * 365);
      if (times.length > 0) {
        avgResolutionHours = Math.round((times.reduce((a, b) => a + b, 0) / times.length) * 10) / 10;
      }
    }

    // Pending feedback = visits without a linked feedback response
    const { count: totalVisits } = await supabase.from('patient_visits')
      .select('id', { count: 'exact', head: true }).eq('is_archived', false);
    const { data: allFeedbackVisits } = await supabase.from('feedback_responses')
      .select('patient_visit_id').not('patient_visit_id', 'is', null);
    const completedVisitIds = new Set((allFeedbackVisits || []).map((f) => f.patient_visit_id));
    const pendingFeedback = Math.max(0, (totalVisits || 0) - completedVisitIds.size);
    const responseRate = (totalVisits || 0) > 0
      ? Math.round((completedVisitIds.size / (totalVisits || 1)) * 100)
      : 0;

    setStats({
      total,
      avgRating,
      positiveCount,
      neutralCount,
      negativeCount,
      positivePercent,
      avgRecScore: avgRec,
      pendingFeedback,
      totalVisits: totalVisits || 0,
      responseRate,
      pendingComplaints,
      resolvedComplaints,
      totalComplaints,
      avgResolutionHours,
      escalatedComplaints,
      pendingVoiceNotes: voiceRes.count || 0,
      activeStaff: staffRes.count || 0,
      totalDoctors: doctorsRes.count || 0,
      totalDepartments: deptsRes.count || 0,
      pendingReviewCount,
      flaggedCount,
      staffTotal: 0,
      staffAvgRating: 0,
      staffPositive: 0,
      staffNeutral: 0,
      staffNegative: 0,
    });
  };

  const loadStaffStats = async () => {
    const { start, end } = getRangeBounds(dateRange);
    const { data } = await supabase.from('feedback_responses')
      .select('id, overall_rating, submitted_at')
      .eq('visit_category', 'STAFF')
      .gte('submitted_at', start).lte('submitted_at', end);
    const rows = data || [];
    const rated = rows.filter((r) => r.overall_rating != null);
    const avgRating = rated.length > 0 ? rated.reduce((s, r) => s + (r.overall_rating || 0), 0) / rated.length : 0;
    const positive = rated.filter((r) => (r.overall_rating || 0) >= 4).length;
    const neutral = rated.filter((r) => (r.overall_rating || 0) === 3).length;
    const negative = rated.filter((r) => (r.overall_rating || 0) <= 2).length;
    setStats((prev) => prev ? {
      ...prev,
      staffTotal: rows.length,
      staffAvgRating: avgRating,
      staffPositive: positive,
      staffNeutral: neutral,
      staffNegative: negative,
    } : null);
  };

  const loadStaffTrend = async () => {
    const days = getTrendDays();
    const { start, end } = getRangeBounds(dateRange);
    const { data } = await supabase.from('feedback_responses')
      .select('submitted_at, overall_rating')
      .eq('visit_category', 'STAFF')
      .gte('submitted_at', start).lte('submitted_at', end);
    const grouped = days.map((d) => {
      const dayData = (data || []).filter((r) => r.submitted_at.startsWith(d));
      const ratings = dayData.filter((r) => r.overall_rating != null);
      return {
        date: format(new Date(d), 'MMM d'),
        count: dayData.length,
        avgRating: ratings.length > 0
          ? Math.round((ratings.reduce((s, r) => s + (r.overall_rating || 0), 0) / ratings.length) * 10) / 10
          : null,
      };
    }).filter((d) => d.count > 0);
    setStaffTrend(grouped);
  };

  const loadStaffRatingDist = async () => {
    const { start, end } = getRangeBounds(dateRange);
    const { data } = await supabase.from('feedback_responses')
      .select('overall_rating')
      .not('overall_rating', 'is', null)
      .eq('visit_category', 'STAFF')
      .gte('submitted_at', start).lte('submitted_at', end);
    if (!data) return;
    const labels = ['Very Poor', 'Poor', 'Fair', 'Good', 'Excellent'];
    const dist = [1, 2, 3, 4, 5].map((v, i) => ({
      name: labels[i],
      value: data.filter((r) => r.overall_rating === v).length,
    }));
    setStaffRatingDist(dist);
  };

  const getTrendDays = () => {
    const { days } = getRangeBounds(dateRange);
    const count = Math.min(Math.max(days, 7), 90);
    return Array.from({ length: count }, (_, i) => {
      const d = subDays(new Date(), count - 1 - i);
      return format(d, 'yyyy-MM-dd');
    });
  };

  const loadTrend = async () => {
    const days = getTrendDays();
    const { start, end } = getRangeBounds(dateRange);

    const { data } = await supabase
      .from('feedback_responses')
      .select('submitted_at, overall_rating')
      .gte('submitted_at', start).lte('submitted_at', end);

    const grouped = days.map((d) => {
      const dayData = (data || []).filter((r) => r.submitted_at.startsWith(d));
      const ratings = dayData.filter((r) => r.overall_rating != null);
      return {
        date: format(new Date(d), 'MMM d'),
        count: dayData.length,
        avgRating: ratings.length > 0
          ? Math.round((ratings.reduce((s, r) => s + (r.overall_rating || 0), 0) / ratings.length) * 10) / 10
          : null,
      };
    }).filter((d) => d.count > 0);

    setTrend(grouped);
  };

  const loadSentimentTrend = async () => {
    const days = getTrendDays();
    const { start, end } = getRangeBounds(dateRange);

    const { data } = await supabase
      .from('feedback_responses')
      .select('submitted_at, overall_rating')
      .gte('submitted_at', start).lte('submitted_at', end);

    const grouped = days.map((d) => {
      const dayData = (data || []).filter((r) => r.submitted_at.startsWith(d) && r.overall_rating != null);
      return {
        date: format(new Date(d), 'MMM d'),
        positive: dayData.filter((r) => (r.overall_rating || 0) >= 4).length,
        neutral: dayData.filter((r) => (r.overall_rating || 0) === 3).length,
        negative: dayData.filter((r) => (r.overall_rating || 0) <= 2).length,
      };
    }).filter((d) => d.positive + d.neutral + d.negative > 0);

    setSentimentTrend(grouped);
  };

  const loadDeptStats = async () => {
    const { start, end } = getRangeBounds(dateRange);
    const { data: depts } = await supabase.from('departments').select('id,name').eq('is_active', true);
    const { data: responses } = await supabase.from('feedback_responses')
      .select('department_id, overall_rating')
      .gte('submitted_at', start).lte('submitted_at', end);

    if (!depts || !responses) return;

    const stats = depts.map((d) => {
      const deptResponses = responses.filter((r) => r.department_id === d.id);
      const ratings = deptResponses.filter((r) => r.overall_rating != null);
      return {
        name: d.name.replace(' ', '\n'),
        count: deptResponses.length,
        avgRating: ratings.length > 0
          ? Math.round((ratings.reduce((s, r) => s + (r.overall_rating || 0), 0) / ratings.length) * 10) / 10
          : 0,
      };
    }).filter((d) => d.count > 0).sort((a, b) => b.count - a.count).slice(0, 8);

    setDeptStats(stats);
  };

  const loadRatingDist = async () => {
    const { start, end } = getRangeBounds(dateRange);
    const { data } = await supabase.from('feedback_responses')
      .select('overall_rating')
      .not('overall_rating', 'is', null)
      .gte('submitted_at', start).lte('submitted_at', end);
    if (!data) return;
    const labels = ['Very Poor', 'Poor', 'Fair', 'Good', 'Excellent'];
    const dist = [1, 2, 3, 4, 5].map((v, i) => ({
      name: labels[i],
      value: data.filter((r) => r.overall_rating === v).length,
    }));
    setRatingDist(dist);
  };

  if (userRole === 'staff') return <StaffDashboard />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">Feedback Analytics Dashboard</h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-0.5">
            Last updated: {format(lastRefresh, 'MMM d, yyyy h:mm a')}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as DateRange)}
            className="border border-[#DCE4EC] dark:border-white/10 rounded-xl px-3 py-2 text-sm bg-white dark:bg-[#0F2035] text-[#0B2345] dark:text-white font-medium"
          >
            {RANGE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
          <button onClick={loadAll} disabled={loading}
            className="flex items-center gap-2 bg-white dark:bg-[#0F2035] border border-[#DCE4EC] dark:border-white/10 text-gray-600 dark:text-gray-300 px-4 py-2 rounded-xl text-sm font-medium hover:border-[#00AEEF] hover:text-[#00AEEF] transition-all disabled:opacity-50 w-full sm:w-auto justify-center shrink-0 whitespace-nowrap">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {loading && !stats ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array(12).fill(0).map((_, i) => (
            <div key={i} className="bg-white dark:bg-[#0F2035] rounded-2xl p-5 animate-pulse">
              <div className="h-4 bg-gray-200 dark:bg-white/10 rounded mb-3 w-24" />
              <div className="h-8 bg-gray-200 dark:bg-white/10 rounded w-16" />
            </div>
          ))}
        </div>
      ) : stats && (
        <>
          {/* Feedback Category Tabs */}
          <div className="inline-flex rounded-xl border border-[#DCE4EC] dark:border-white/10 p-1 bg-white dark:bg-[#0F2035]">
            {([
              { key: 'patient' as const, label: 'Patient Feedback', icon: ClipboardList },
              { key: 'staff' as const, label: 'Staff Feedback', icon: Briefcase },
              { key: 'combined' as const, label: 'Combined View', icon: TrendingUp },
            ]).map((tab) => (
              <button key={tab.key} type="button" onClick={() => setFeedbackTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${feedbackTab === tab.key ? 'bg-[#00AEEF] text-white shadow-sm' : 'text-gray-500 dark:text-gray-300 hover:text-[#00AEEF]'}`}>
                <tab.icon className="w-4 h-4" /> {tab.label}
              </button>
            ))}
          </div>

          {/* Patient Feedback Tab */}
          {(feedbackTab === 'patient' || feedbackTab === 'combined') && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard icon={<ClipboardList className="w-5 h-5" />} label="Patient Feedback" value={stats.total.toLocaleString()} color="cyan" />
                <StatCard icon={<Star className="w-5 h-5" />} label="Avg. Satisfaction" value={stats.avgRating > 0 ? `${stats.avgRating.toFixed(1)} / 5` : '—'} color="amber" />
                <StatCard icon={<ThumbsUp className="w-5 h-5" />} label="Satisfaction Rate" value={`${stats.positivePercent}%`} sub={`${stats.positiveCount} satisfied`} color="green" />
                <StatCard icon={<TrendingUp className="w-5 h-5" />} label="Avg. NPS Score" value={stats.avgRecScore > 0 ? `${stats.avgRecScore.toFixed(1)} / 10` : '—'} color="navy" />
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard icon={<PendingIcon className="w-5 h-5" />} label="Pending Feedback" value={stats.pendingFeedback.toString()} sub="awaiting response" color="amber" href="/admin/patient-visits" />
                <StatCard icon={<Percent className="w-5 h-5" />} label="Response Rate" value={`${stats.responseRate}%`} sub={`${stats.totalVisits} eligible visits`} color="cyan" />
                <StatCard icon={<ThumbsDown className="w-5 h-5" />} label="Negative Feedback" value={stats.negativeCount.toString()} sub="rating ≤ 2" color="red" href="/admin/responses" />
                <StatCard icon={<AlertCircle className="w-5 h-5" />} label="Flagged" value={stats.flaggedCount.toString()} sub="needs follow-up" color="red" href="/admin/responses" />
              </div>

              <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-5 shadow-sm">
                <h2 className="text-sm font-bold text-[#0B2345] dark:text-white mb-4">Patient Sentiment Breakdown</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <SentimentCard icon={<Smile className="w-5 h-5" />} label="Satisfied" count={stats.positiveCount} total={stats.positiveCount + stats.neutralCount + stats.negativeCount} color="green" />
                  <SentimentCard icon={<Meh className="w-5 h-5" />} label="Neutral" count={stats.neutralCount} total={stats.positiveCount + stats.neutralCount + stats.negativeCount} color="amber" />
                  <SentimentCard icon={<Frown className="w-5 h-5" />} label="Dissatisfied" count={stats.negativeCount} total={stats.positiveCount + stats.neutralCount + stats.negativeCount} color="red" />
                </div>
              </div>

              <DashboardCharts trend={trend} ratingDist={ratingDist} sentimentTrend={sentimentTrend} deptStats={deptStats} />
            </>
          )}

          {/* Staff Feedback Tab */}
          {(feedbackTab === 'staff' || feedbackTab === 'combined') && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard icon={<Briefcase className="w-5 h-5" />} label="Staff Feedback" value={stats.staffTotal.toLocaleString()} color="cyan" href="/admin/staff-feedback" />
                <StatCard icon={<Star className="w-5 h-5" />} label="Avg. Staff Rating" value={stats.staffAvgRating > 0 ? `${stats.staffAvgRating.toFixed(1)} / 5` : '—'} color="amber" />
                <StatCard icon={<ThumbsUp className="w-5 h-5" />} label="Staff Satisfied" value={stats.staffPositive.toString()} sub={stats.staffTotal > 0 ? `${Math.round((stats.staffPositive / stats.staffTotal) * 100)}%` : '—'} color="green" />
                <StatCard icon={<ThumbsDown className="w-5 h-5" />} label="Staff Dissatisfied" value={stats.staffNegative.toString()} sub="rating ≤ 2" color="red" />
              </div>

              <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-5 shadow-sm">
                <h2 className="text-sm font-bold text-[#0B2345] dark:text-white mb-4">Staff Sentiment Breakdown</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <SentimentCard icon={<Smile className="w-5 h-5" />} label="Satisfied" count={stats.staffPositive} total={stats.staffPositive + stats.staffNeutral + stats.staffNegative} color="green" />
                  <SentimentCard icon={<Meh className="w-5 h-5" />} label="Neutral" count={stats.staffNeutral} total={stats.staffPositive + stats.staffNeutral + stats.staffNegative} color="amber" />
                  <SentimentCard icon={<Frown className="w-5 h-5" />} label="Dissatisfied" count={stats.staffNegative} total={stats.staffPositive + stats.staffNeutral + stats.staffNegative} color="red" />
                </div>
              </div>

              <DashboardCharts trend={staffTrend} ratingDist={staffRatingDist} sentimentTrend={[]} deptStats={[]} />
            </>
          )}

          {/* Complaint KPIs (shared) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard icon={<AlertCircle className="w-5 h-5" />} label="Total Complaints" value={stats.totalComplaints.toString()} color="red" href="/admin/complaints" />
            <StatCard icon={<Clock className="w-5 h-5" />} label="Open Complaints" value={stats.pendingComplaints.toString()} color="amber" href="/admin/complaints" />
            <StatCard icon={<CheckCircle2 className="w-5 h-5" />} label="Resolved Complaints" value={stats.resolvedComplaints.toString()} color="green" href="/admin/complaints" />
            <StatCard icon={<Clock className="w-5 h-5" />} label="Avg. Resolution Time" value={stats.avgResolutionHours != null ? `${stats.avgResolutionHours}h` : '—'} sub="creation to resolved" color="cyan" />
          </div>

          {/* Quick links */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard icon={<Mic2 className="w-5 h-5" />} label="Voice Notes" value={stats.pendingVoiceNotes.toString()} sub="awaiting review" color="cyan" href="/admin/voice-notes" />
            <StatCard icon={<Users className="w-5 h-5" />} label="Active Staff" value={stats.activeStaff.toString()} color="navy" />
            <StatCard icon={<Stethoscope className="w-5 h-5" />} label="Active Doctors" value={stats.totalDoctors.toString()} color="cyan" />
            <StatCard icon={<Building2 className="w-5 h-5" />} label="Departments" value={stats.totalDepartments.toString()} color="green" />
          </div>
        </>
      )}
    </div>
  );
}

function StatCard({ icon, label, value, sub, color, href }: {
  icon: React.ReactNode; label: string; value: string; sub?: string; color: string; href?: string;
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
      {sub && <div className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">{sub}</div>}
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

function SentimentCard({ icon, label, count, total, color }: {
  icon: React.ReactNode; label: string; count: number; total: number; color: string;
}) {
  const colorMap: Record<string, string> = {
    green: 'text-[#16845B] bg-emerald-50',
    amber: 'text-[#D97706] bg-amber-50',
    red: 'text-[#ED1C24] bg-red-50',
  };
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  const barColor: Record<string, string> = {
    green: 'bg-[#16845B]',
    amber: 'bg-[#D97706]',
    red: 'bg-[#ED1C24]',
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${colorMap[color]}`}>
          {icon}
        </div>
        <div>
          <div className="text-xs text-gray-500">{label}</div>
          <div className="text-lg font-bold text-[#0B2345] dark:text-white">{count} <span className="text-xs text-gray-400 font-normal">({pct}%)</span></div>
        </div>
      </div>
      <div className="h-1.5 bg-gray-100 dark:bg-white/10 rounded-full overflow-hidden">
        <div className={`h-full ${barColor[color]} rounded-full transition-all`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}