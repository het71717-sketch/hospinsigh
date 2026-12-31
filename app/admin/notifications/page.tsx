'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { format } from 'date-fns';
import {
  Bell, CheckCircle2, AlertCircle, MessageSquare, Star, Clock,
  X, RefreshCw, Loader2, Inbox
} from 'lucide-react';

interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  link_url: string | null;
  is_read: boolean;
  created_at: string;
}

const NOTIF_ICONS: Record<string, React.ReactNode> = {
  new_feedback: <Star className="w-4 h-4" />,
  new_complaint: <AlertCircle className="w-4 h-4" />,
  new_comment: <MessageSquare className="w-4 h-4" />,
  status_change: <Clock className="w-4 h-4" />,
  default: <Bell className="w-4 h-4" />,
};

const NOTIF_COLORS: Record<string, string> = {
  new_feedback: 'text-[#00AEEF] bg-[#EBF5FB]',
  new_complaint: 'text-[#ED1C24] bg-red-50',
  new_comment: 'text-[#16845B] bg-emerald-50',
  status_change: 'text-[#D97706] bg-amber-50',
  default: 'text-gray-500 bg-gray-100',
};

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    let query = supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);

    if (filter === 'unread') query = query.eq('is_read', false);

    const { data, error } = await query;
    if (!error && data) setNotifications(data);
    setLoading(false);
  }, [filter]);

  useEffect(() => { loadNotifications(); }, [loadNotifications]);

  const markAsRead = async (id: string) => {
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, is_read: true } : n));
  };

  const markAllAsRead = async () => {
    const unread = notifications.filter((n) => !n.is_read);
    if (unread.length === 0) return;
    await supabase.from('notifications').update({ is_read: true }).in('id', unread.map((n) => n.id));
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">Notifications</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button onClick={markAllAsRead}
              className="flex items-center gap-2 border border-[#DCE4EC] dark:border-white/10 text-gray-600 dark:text-gray-300 px-4 py-2 rounded-xl text-sm font-medium hover:border-[#00AEEF] hover:text-[#00AEEF] transition-all">
              <CheckCircle2 className="w-4 h-4" /> Mark All Read
            </button>
          )}
          <button onClick={loadNotifications} disabled={loading}
            className="flex items-center gap-2 border border-[#DCE4EC] dark:border-white/10 text-gray-600 dark:text-gray-300 px-4 py-2 rounded-xl text-sm font-medium hover:border-[#00AEEF] hover:text-[#00AEEF] transition-all disabled:opacity-50">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2">
        <button onClick={() => setFilter('all')}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-all
            ${filter === 'all' ? 'bg-[#00AEEF] text-white' : 'bg-white dark:bg-[#0F2035] border border-[#DCE4EC] dark:border-white/10 text-gray-600 dark:text-gray-300'}`}>
          All
        </button>
        <button onClick={() => setFilter('unread')}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-all
            ${filter === 'unread' ? 'bg-[#00AEEF] text-white' : 'bg-white dark:bg-[#0F2035] border border-[#DCE4EC] dark:border-white/10 text-gray-600 dark:text-gray-300'}`}>
          Unread {unreadCount > 0 && `(${unreadCount})`}
        </button>
      </div>

      {/* Notifications list */}
      <div className="bg-white dark:bg-[#0F2035] rounded-2xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {Array(5).fill(0).map((_, i) => (
              <div key={i} className="flex items-center gap-3 animate-pulse">
                <div className="w-10 h-10 rounded-xl bg-gray-100 dark:bg-white/10" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 bg-gray-100 dark:bg-white/10 rounded w-48" />
                  <div className="h-2 bg-gray-100 dark:bg-white/10 rounded w-32" />
                </div>
              </div>
            ))}
          </div>
        ) : notifications.length === 0 ? (
          <div className="p-16 text-center">
            <Inbox className="w-12 h-12 text-gray-200 mx-auto mb-3" />
            <p className="text-sm text-gray-400">No notifications yet.</p>
          </div>
        ) : (
          <div className="divide-y divide-[#DCE4EC] dark:divide-white/10">
            {notifications.map((n) => (
              <div key={n.id}
                className={`flex items-start gap-3 p-4 hover:bg-[#F5F7FA] dark:hover:bg-white/5 transition-colors ${!n.is_read ? 'bg-[#EBF5FB] dark:bg-[#00AEEF]/5' : ''}`}>
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${NOTIF_COLORS[n.type] || NOTIF_COLORS.default}`}>
                  {NOTIF_ICONS[n.type] || NOTIF_ICONS.default}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#0B2345] dark:text-white">{n.title}</span>
                    {!n.is_read && <span className="w-2 h-2 rounded-full bg-[#00AEEF] flex-shrink-0" />}
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{n.message}</p>
                  <span className="text-xs text-gray-400 mt-1 block">{format(new Date(n.created_at), 'MMM d, yyyy h:mm a')}</span>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  {n.link_url && (
                    <a href={n.link_url} className="text-xs text-[#00AEEF] hover:underline px-2 py-1">View</a>
                  )}
                  {!n.is_read && (
                    <button onClick={() => markAsRead(n.id)}
                      className="text-gray-300 hover:text-[#00AEEF] p-1.5 rounded-lg hover:bg-[#EBF5FB] transition-all" title="Mark as read">
                      <CheckCircle2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
