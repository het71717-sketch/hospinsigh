'use client';

import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, PieChart, Pie, Cell, Legend
} from 'recharts';

export interface TrendPoint { date: string; count: number; avgRating: number | null; }
export interface DeptStat { name: string; count: number; avgRating: number; }
export interface SentimentTrend { date: string; positive: number; neutral: number; negative: number; }
export interface RatingSlice { name: string; value: number; }

const COLORS = ['#00AEEF', '#087CC1', '#16845B', '#D97706', '#ED1C24'];
const SENTIMENT_COLORS = { positive: '#16845B', neutral: '#D97706', negative: '#ED1C24' };

interface DashboardChartsProps {
  trend: TrendPoint[];
  ratingDist: RatingSlice[];
  sentimentTrend: SentimentTrend[];
  deptStats: DeptStat[];
}

export default function DashboardCharts({ trend, ratingDist, sentimentTrend, deptStats }: DashboardChartsProps) {
  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm">
          <h2 className="text-base font-bold text-[#0B2345] dark:text-white mb-1">Feedback Trend</h2>
          <p className="text-xs text-gray-400 mb-4">Daily response volume and average rating</p>
          {trend.length > 0 ? (
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={trend} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="cyanGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00AEEF" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#00AEEF" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#DCE4EC" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #DCE4EC', fontSize: 12 }} />
                <Area type="monotone" dataKey="count" stroke="#00AEEF" strokeWidth={2.5} fill="url(#cyanGrad)" name="Responses" />
              </AreaChart>
            </ResponsiveContainer>
          ) : <EmptyChart />}
        </div>

        <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm">
          <h2 className="text-base font-bold text-[#0B2345] dark:text-white mb-1">Rating Distribution</h2>
          <p className="text-xs text-gray-400 mb-4">Overall satisfaction scores</p>
          {ratingDist.some((d) => d.value > 0) ? (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={ratingDist} cx="50%" cy="50%" innerRadius={55} outerRadius={85} paddingAngle={3} dataKey="value">
                  {ratingDist.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #DCE4EC', fontSize: 12 }} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          ) : <EmptyChart />}
        </div>
      </div>

      {sentimentTrend.some((d) => d.positive + d.neutral + d.negative > 0) && (
        <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm">
          <h2 className="text-base font-bold text-[#0B2345] dark:text-white mb-1">Sentiment Trend</h2>
          <p className="text-xs text-gray-400 mb-4">Daily positive / neutral / negative breakdown</p>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={sentimentTrend} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#DCE4EC" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #DCE4EC', fontSize: 12 }} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="positive" stackId="a" fill={SENTIMENT_COLORS.positive} name="Satisfied" radius={[0, 0, 0, 0]} />
              <Bar dataKey="neutral" stackId="a" fill={SENTIMENT_COLORS.neutral} name="Neutral" />
              <Bar dataKey="negative" stackId="a" fill={SENTIMENT_COLORS.negative} name="Dissatisfied" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {deptStats.length > 0 && (
        <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm">
          <h2 className="text-base font-bold text-[#0B2345] dark:text-white mb-1">Department Performance</h2>
          <p className="text-xs text-gray-400 mb-4">Response count and average rating by department (top 8)</p>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={deptStats} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#DCE4EC" />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} />
              <YAxis domain={[0, 5]} tick={{ fontSize: 11 }} />
              <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #DCE4EC', fontSize: 12 }} formatter={(v) => [`${v}/5`, 'Avg Rating']} />
              <Bar dataKey="avgRating" fill="#00AEEF" radius={[4, 4, 0, 0]} name="Avg Rating" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </>
  );
}

function EmptyChart() {
  return (
    <div className="h-[220px] flex items-center justify-center text-gray-300 text-sm">
      No data for this period — responses will appear here as they come in.
    </div>
  );
}
