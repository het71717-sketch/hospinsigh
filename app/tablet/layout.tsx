'use client';

import { useState, useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { AvronLogo } from '@/components/avron-logo';
import { DeveloperCredit } from '@/components/developer-credit';
import { LogoutDialog } from '@/components/logout-dialog';
import { LayoutDashboard, LogOut } from 'lucide-react';

interface Profile { full_name: string; role: string; }

export default function TabletLayout({ children }: { children: ReactNode }) {
  const [verified, setVerified] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [showLogout, setShowLogout] = useState(false);
  const [idleMinutes, setIdleMinutes] = useState(10);
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;

    const verify = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { if (!cancelled) router.replace('/login'); return; }
      const { data: p } = await supabase.from('profiles')
        .select('full_name,role,is_active').eq('id', session.user.id).maybeSingle();
      if (!p || p.is_active === false) {
        await supabase.auth.signOut();
        if (!cancelled) router.replace('/login');
        return;
      }
      if (!cancelled) {
        setProfile(p as Profile);
        setVerified(true);
        try {
          const { data: setting } = await supabase
            .from('app_settings').select('value')
            .eq('key', 'tablet_idle_timeout_minutes').maybeSingle();
          const mins = parseInt(setting?.value || '10', 10);
          if (!cancelled) setIdleMinutes(isNaN(mins) ? 10 : Math.min(120, Math.max(1, mins)));
        } catch {
          if (!cancelled) setIdleMinutes(10);
        }
      }
    };

    verify();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') router.replace('/login');
    });

    return () => { cancelled = true; subscription.unsubscribe(); };
  }, [router]);

  // Idle auto-lock: after 10 minutes of no user input, reset the patient
  // session and return to the kiosk home (without signing out staff).
  useEffect(() => {
    if (!verified) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const reset = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        sessionStorage.removeItem('avron_session');
        router.replace('/tablet');
      }, idleMinutes * 60 * 1000);
    };
    const events = ['mousedown', 'mousemove', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    reset();
    return () => {
      if (timer) clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, reset));
    };
  }, [verified, router, idleMinutes]);

  if (!verified) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F7FA]">
        <div className="flex flex-col items-center gap-4">
          <AvronLogo variant="full" size="md" />
          <div className="text-[#00AEEF] animate-pulse text-sm font-medium">Loading...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Slim top bar visible on every kiosk page */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 sm:px-6 py-2 bg-white border-b border-[#DCE4EC] shrink-0">
        <AvronLogo variant="icon" size="sm" />
        <div className="text-[11px] sm:text-xs text-gray-500 font-medium truncate max-w-[45vw] sm:max-w-none">
          <span className="hidden sm:inline">Signed in as </span>{profile?.full_name} ({profile?.role})
        </div>
        <div className="flex items-center gap-3">
          <Link href="/admin" className="flex items-center gap-1.5 text-xs text-[#00AEEF] font-medium hover:underline whitespace-nowrap">
            <LayoutDashboard className="w-3.5 h-3.5" /> Dashboard
          </Link>
          <button onClick={() => setShowLogout(true)} className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-[#ED1C24] font-medium whitespace-nowrap">
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </button>
        </div>
      </div>
      {children}
      <footer className="shrink-0">
        <DeveloperCredit />
      </footer>
      {showLogout && <LogoutDialog onClose={() => setShowLogout(false)} />}
    </div>
  );
}