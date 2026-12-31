'use client';

import dynamic from 'next/dynamic';
import {
  CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer,
  BarChart, Bar, PieChart, Pie, Cell, Legend, LineChart, Line,
} from 'recharts';

export interface AnalyticsTrendPoint { date: string; count: number; avgRating: number | null; }
export interface AnalyticsLangSlice { name: string; value: number; }
export interface AnalyticsHourPoint { hour: string; count: number; }

const COLORS = ['#00AEEF', '#16845B', '#D97706', '#ED1C24', '#087CC1'];

export function TrendLineChart({ data }: { data: AnalyticsTrendPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={data} margin={{ top: 5, right: 12, left: -20, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#DCE4EC" />
        <XAxis dataKey="date" tick={{ fontSize: 10 }} interval="preserveStartEnd" minTickGap={24} />
        <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 11 }} />
        <YAxis yAxisId="right" orientation="right" domain={[0, 5]} ticks={[0,1,2,3,4,5]} allowDecimals={false} tick={{ fontSize: 11 }} />
        <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #DCE4EC', fontSize: 12 }} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Line yAxisId="left" type="monotone" dataKey="count" stroke="#00AEEF" strokeWidth={2.5} dot={false} name="Responses" />
        <Line yAxisId="right" type="monotone" dataKey="avgRating" stroke="#D97706" strokeWidth={2} dot={false} name="Avg Rating" strokeDasharray="4 2" connectNulls />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function LanguagePieChart({ data }: { data: AnalyticsLangSlice[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie data={data} cx="50%" cy="50%" innerRadius={60} outerRadius={90} paddingAngle={4} dataKey="value">
          {data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
        </Pie>
        <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #DCE4EC', fontSize: 12 }} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function HourBarChart({ data }: { data: AnalyticsHourPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#DCE4EC" />
        <XAxis dataKey="hour" tick={{ fontSize: 9 }} interval={1} />
        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
        <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #DCE4EC', fontSize: 12 }} />
        <Bar dataKey="count" fill="#087CC1" radius={[3, 3, 0, 0]} name="Responses" />
      </BarChart>
    </ResponsiveContainer>
  );
}
