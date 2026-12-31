'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import dynamic from 'next/dynamic';
import { format, subDays, subMonths, startOfDay, endOfDay } from 'date-fns';
import { RefreshCw, TrendingUp, Filter } from 'lucide-react';

const chartPlaceholder = () => <div className="h-[220px] rounded-xl bg-[#F5F7FA] dark:bg-white/5 animate-pulse" />;
const TrendLineChart = dynamic(() => import('@/components/admin/analytics-charts').then((m) => m.TrendLineChart), { ssr: false, loading: chartPlaceholder });
const LanguagePieChart = dynamic(() => import('@/components/admin/analytics-charts').then((m) => m.LanguagePieChart), { ssr: false, loading: chartPlaceholder });
const HourBarChart = dynamic(() => import('@/components/admin/analytics-charts').then((m) => m.HourBarChart), { ssr: false, loading: chartPlaceholder });

type Range = '7d' | '30d' | '90d' | '6m';

interface DeptStat { name: string; count: number; avgRating: number; positive: number; }
interface DoctorStat { name: string; count: number; avgRating: number; }
interface LangDist { name: string; value: number; }
interface TrendPoint { date: string; count: number; avgRating: number | null; }
interface HourDist { hour: string; count: number; }

export default function AnalyticsPage() {
  const [range, setRange] = useState<Range>('30d');
  const [dept, setDept] = useState('all');
  const [visitType, setVisitType] = useState<'OPD' | 'INPATIENT'>('OPD');
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [deptStats, setDeptStats] = useState<DeptStat[]>([]);
  const [doctorStats, setDoctorStats] = useState<DoctorStat[]>([]);
  const [langDist, setLangDist] = useState<LangDist[]>([]);
  const [hourDist, setHourDist] = useState<HourDist[]>([]);
  const [npsData, setNpsData] = useState<{ name: string; value: number }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { loadDepts(); }, []);
  useEffect(() => { loadAll(); }, [range, dept, visitType]); // eslint-disable-line react-hooks/exhaustive-deps

  const getRangeStart = () => {
    const now = new Date();
    if (range === '7d') return subDays(now, 7);
    if (range === '30d') return subDays(now, 30);
    if (range === '90d') return subDays(now, 90);
    return subMonths(now, 6);
  };

  const loadDepts = async () => {
    const { data } = await supabase.from('departments').select('id,name').eq('is_active', true);
    setDepartments(data || []);
  };

  const loadAll = async () => {
    setLoading(true);
    const start = startOfDay(getRangeStart()).toISOString();
    const end = endOfDay(new Date()).toISOString();
    await Promise.all([
      loadTrend(start, end),
      loadDeptStats(start, end),
      loadDoctorStats(start, end),
      loadLangDist(start, end),
      loadHourDist(start, end),
      loadNPS(start, end),
    ]);
    setLoading(false);
  };

  const loadTrend = async (start: string, end: string) => {
    let q = supabase.from('feedback_responses').select('submitted_at, overall_rating')
      .gte('submitted_at', start).lte('submitted_at', end);
    if (dept !== 'all') q = q.eq('department_id', dept);
    q = q.eq('visit_category', visitType);
    const { data } = await q;

    const days = Math.ceil((new Date(end).getTime() - new Date(start).getTime()) / 86400000);
    const pts: TrendPoint[] = Array.from({ length: Math.min(days, 90) }, (_, i) => {
      const d = format(subDays(new Date(end), Math.min(days, 90) - 1 - i), 'yyyy-MM-dd');
      const dayData = (data || []).filter((r) => r.submitted_at.startsWith(d));
      const ratings = dayData.filter((r) => r.overall_rating != null);
      return {
        date: format(new Date(d + 'T00:00:00'), days <= 30 ? 'MMM d' : 'MMM d'),
        count: dayData.length,
        avgRating: ratings.length > 0
          ? Math.round(ratings.reduce((s, r) => s + (r.overall_rating || 0), 0) / ratings.length * 10) / 10
          : null,
      };
    });
    setTrend(pts);
  };

  const loadDeptStats = async (start: string, end: string) => {
    const { data: depts } = await supabase.from('departments').select('id,name').eq('is_active', true);
    let q = supabase.from('feedback_responses').select('department_id, overall_rating')
      .gte('submitted_at', start).lte('submitted_at', end);
    if (dept !== 'all') q = q.eq('department_id', dept);
    q = q.eq('visit_category', visitType);
    const { data: responses } = await q;

    if (!depts || !responses) return;
    const stats: DeptStat[] = depts.map((d) => {
      const dr = responses.filter((r) => r.department_id === d.id);
      const ratings = dr.filter((r) => r.overall_rating != null);
      const pos = ratings.filter((r) => (r.overall_rating || 0) >= 4).length;
      return {
        name: d.name,
        count: dr.length,
        avgRating: ratings.length > 0 ? Math.round(ratings.reduce((s, r) => s + (r.overall_rating || 0), 0) / ratings.length * 10) / 10 : 0,
        positive: ratings.length > 0 ? Math.round((pos / ratings.length) * 100) : 0,
      };
    }).filter((d) => d.count > 0).sort((a, b) => b.avgRating - a.avgRating);
    setDeptStats(stats);
  };

  const loadDoctorStats = async (start: string, end: string) => {
    let q = supabase.from('feedback_responses').select('doctor_name_raw, overall_rating')
      .gte('submitted_at', start).lte('submitted_at', end).not('doctor_name_raw', 'is', null);
    if (dept !== 'all') q = q.eq('department_id', dept);
    q = q.eq('visit_category', visitType);
    const { data } = await q;
    if (!data) return;

    const map = new Map<string, { count: number; sum: number }>();
    for (const r of data) {
      const name = r.doctor_name_raw || 'Unknown';
      const cur = map.get(name) || { count: 0, sum: 0 };
      map.set(name, { count: cur.count + 1, sum: cur.sum + (r.overall_rating || 0) });
    }
    const stats: DoctorStat[] = Array.from(map.entries())
      .map(([name, { count, sum }]) => ({ name, count, avgRating: count > 0 ? Math.round((sum / count) * 10) / 10 : 0 }))
      .sort((a, b) => b.avgRating - a.avgRating)
      .slice(0, 10);
    setDoctorStats(stats);
  };

  const loadLangDist = async (start: string, end: string) => {
    let q = supabase.from('feedback_responses').select('language').gte('submitted_at', start).lte('submitted_at', end);
    if (dept !== 'all') q = q.eq('department_id', dept);
    q = q.eq('visit_category', visitType);
    const { data } = await q;
    if (!data) return;
    const labels: Record<string, string> = { en: 'English', hi: 'Hindi', gu: 'Gujarati' };
    const counts: Record<string, number> = { en: 0, hi: 0, gu: 0 };
    for (const r of data) counts[r.language] = (counts[r.language] || 0) + 1;
    setLangDist(Object.entries(counts).map(([k, v]) => ({ name: labels[k] || k, value: v })));
  };

  const loadHourDist = async (start: string, end: string) => {
    let q = supabase.from('feedback_responses').select('submitted_at').gte('submitted_at', start).lte('submitted_at', end);
    if (dept !== 'all') q = q.eq('department_id', dept);
    q = q.eq('visit_category', visitType);
    const { data } = await q;
    if (!data) return;
    const counts: Record<number, number> = {};
    for (const r of data) {
      const h = new Date(r.submitted_at).getHours();
      counts[h] = (counts[h] || 0) + 1;
    }
    const hrs: HourDist[] = Array.from({ length: 24 }, (_, i) => ({
      hour: i === 0 ? '12am' : i < 12 ? `${i}am` : i === 12 ? '12pm' : `${i - 12}pm`,
      count: counts[i] || 0,
    }));
    setHourDist(hrs);
  };

  const loadNPS = async (start: string, end: string) => {
    let q = supabase.from('feedback_responses').select('recommendation_score')
      .gte('submitted_at', start).lte('submitted_at', end).not('recommendation_score', 'is', null);
    if (dept !== 'all') q = q.eq('department_id', dept);
    q = q.eq('visit_category', visitType);
    const { data } = await q;
    if (!data) return;
    const detractors = data.filter((r) => (r.recommendation_score || 0) <= 6).length;
    const passives = data.filter((r) => (r.recommendation_score || 0) >= 7 && (r.recommendation_score || 0) <= 8).length;
    const promoters = data.filter((r) => (r.recommendation_score || 0) >= 9).length;
    setNpsData([
      { name: 'Promoters (9-10)', value: promoters },
      { name: 'Passives (7-8)', value: passives },
      { name: 'Detractors (0-6)', value: detractors },
    ]);
  };

  const npsScore = npsData.length > 0
    ? (() => {
        const total = npsData.reduce((s, d) => s + d.value, 0);
        if (total === 0) return null;
        const promoters = npsData[0]?.value || 0;
        const detractors = npsData[2]?.value || 0;
        return Math.round(((promoters - detractors) / total) * 100);
      })()
    : null;

  const RANGE_OPTS: { label: string; value: Range }[] = [
    { label: '7 Days', value: '7d' },
    { label: '30 Days', value: '30d' },
    { label: '90 Days', value: '90d' },
    { label: '6 Months', value: '6m' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">Analytics</h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-0.5">Deep-dive into patient feedback trends</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <div className="flex items-center gap-1 bg-white dark:bg-[#0F2035] border border-[#DCE4EC] dark:border-white/10 rounded-xl p-1">
            {([{ value: 'OPD', label: 'OPD' }, { value: 'INPATIENT', label: 'IPD' }] as const).map((o) => (
              <button key={o.value} onClick={() => setVisitType(o.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${visitType === o.value ? 'bg-[#00AEEF] text-white' : 'text-gray-500 hover:text-[#0B2345]'}`}>
                {o.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 bg-white dark:bg-[#0F2035] border border-[#DCE4EC] dark:border-white/10 rounded-xl p-1 overflow-x-auto max-w-full">
            {RANGE_OPTS.map((o) => (
              <button key={o.value} onClick={() => setRange(o.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${range === o.value ? 'bg-[#00AEEF] text-white' : 'text-gray-500 hover:text-[#0B2345]'}`}>
                {o.label}
              </button>
            ))}
          </div>
          <select value={dept} onChange={(e) => setDept(e.target.value)}
            className="min-w-0 flex-1 sm:flex-none border border-[#DCE4EC] dark:border-white/10 rounded-xl px-3 py-2 text-sm bg-white dark:bg-[#0F2035] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
            <option value="all">All Departments</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <button onClick={loadAll} disabled={loading}
            className="flex items-center gap-1 bg-white dark:bg-[#0F2035] border border-[#DCE4EC] dark:border-white/10 px-3 py-2 rounded-xl text-sm text-gray-500 hover:text-[#00AEEF] hover:border-[#00AEEF] transition-all disabled:opacity-50">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* NPS Score Banner */}
      {npsScore !== null && (
        <div className="bg-gradient-to-r from-[#0B2345] to-[#087CC1] rounded-2xl p-4 sm:p-6 text-white">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <div className="text-sm font-medium opacity-80 mb-1">Net Promoter Score</div>
              <div className="text-4xl md:text-5xl font-bold">{npsScore > 0 ? '+' : ''}{npsScore}</div>
              <div className="text-sm opacity-60 mt-1">
                {npsScore >= 70 ? 'Excellent' : npsScore >= 50 ? 'Great' : npsScore >= 30 ? 'Good' : npsScore >= 0 ? 'Needs improvement' : 'Critical'}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3 md:gap-6 min-w-0">
              {npsData.map((d, i) => (
                <div key={d.name} className="text-center min-w-0">
                  <div className="text-xl sm:text-2xl font-bold" style={{ color: i === 0 ? '#00AEEF' : i === 1 ? '#D97706' : '#ED1C24' }}>{d.value}</div>
                  <div className="text-[11px] sm:text-xs opacity-60 mt-1">{d.name.split(' ')[0]}</div>
                  <div className="text-[10px] sm:text-[11px] opacity-40">{d.name.split(' ')[1] || ''}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Response trend */}
      <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-4 sm:p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-4">
          <TrendingUp className="w-5 h-5 text-[#00AEEF]" />
          <h2 className="text-base font-bold text-[#0B2345] dark:text-white">Response Volume & Rating Trend</h2>
        </div>
        {trend.some((t) => t.count > 0) ? (
          <TrendLineChart data={trend} />
        ) : (
          <EmptyChart />
        )}
      </div>

      {/* Dept + Language row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Department performance */}
        <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-4 sm:p-6 shadow-sm">
          <h2 className="text-base font-bold text-[#0B2345] dark:text-white mb-4">Department Performance</h2>
          {deptStats.length > 0 ? (
            <div className="space-y-3">
              {deptStats.map((d) => (
                <div key={d.name}>
                  <div className="flex items-center justify-between text-sm mb-1">
                    <span className="font-medium text-[#0B2345] dark:text-white truncate max-w-[60%]">{d.name}</span>
                    <span className="text-gray-500 dark:text-gray-400">{d.avgRating}/5 · {d.count} responses</span>
                  </div>
                  <div className="h-2 bg-[#F5F7FA] dark:bg-white/10 rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all" style={{
                      width: `${(d.avgRating / 5) * 100}%`,
                      background: d.avgRating >= 4 ? '#16845B' : d.avgRating >= 3 ? '#D97706' : '#ED1C24'
                    }} />
                  </div>
                </div>
              ))}
            </div>
          ) : <EmptyChart />}
        </div>

        {/* Language distribution */}
        <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-4 sm:p-6 shadow-sm">
          <h2 className="text-base font-bold text-[#0B2345] dark:text-white mb-4">Language Distribution</h2>
          {langDist.some((l) => l.value > 0) ? (
            <div className="min-w-0">
            <LanguagePieChart data={langDist} />
            </div>
          ) : <EmptyChart />}
        </div>
      </div>

      {/* Hourly distribution */}
      <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-4 sm:p-6 shadow-sm">
        <h2 className="text-base font-bold text-[#0B2345] dark:text-white mb-4">Responses by Hour of Day</h2>
        {hourDist.some((h) => h.count > 0) ? (
          <HourBarChart data={hourDist} />
        ) : <EmptyChart />}
      </div>

      {/* Top Doctors */}
      {doctorStats.length > 0 && (
        <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-4 sm:p-6 shadow-sm">
          <h2 className="text-base font-bold text-[#0B2345] dark:text-white mb-4">Top Doctors by Patient Rating</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-400 uppercase tracking-wide border-b border-[#DCE4EC] dark:border-white/10">
                  <th className="pb-3 font-semibold">Doctor</th>
                  <th className="pb-3 font-semibold text-right">Responses</th>
                  <th className="pb-3 font-semibold text-right">Avg Rating</th>
                  <th className="pb-3 font-semibold">Score</th>
                </tr>
              </thead>
              <tbody>
                {doctorStats.map((d, i) => (
                  <tr key={d.name} className="border-b border-[#DCE4EC]/50 dark:border-white/5">
                    <td className="py-3 font-medium text-[#0B2345] dark:text-white">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-[#EBF5FB] text-[#00AEEF] text-xs font-bold flex items-center justify-center">{i + 1}</span>
                        {d.name}
                      </span>
                    </td>
                    <td className="py-3 text-right text-gray-500">{d.count}</td>
                    <td className="py-3 text-right font-semibold text-[#0B2345] dark:text-white">{d.avgRating}/5</td>
                    <td className="py-3 w-32">
                      <div className="h-2 bg-[#F5F7FA] dark:bg-white/10 rounded-full">
                        <div className="h-full bg-[#00AEEF] rounded-full" style={{ width: `${(d.avgRating / 5) * 100}%` }} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function EmptyChart() {
  return (
    <div className="h-[200px] flex items-center justify-center">
      <div className="text-center">
        <Filter className="w-8 h-8 text-gray-200 mx-auto mb-2" />
        <p className="text-gray-300 text-sm">No data for selected filters</p>
      </div>
    </div>
  );
}
