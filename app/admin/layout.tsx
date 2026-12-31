'use client';

import { useState, useEffect, type ReactNode } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { AvronLogo } from '@/components/avron-logo';
import { DeveloperCredit } from '@/components/developer-credit';
import { LogoutDialog } from '@/components/logout-dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  LayoutDashboard, ClipboardList, BarChart2, Building2, Stethoscope,
  MessageSquareWarning, Mic2, FormInput, FileDown, Users, Shield,
  Settings, LogOut, Moon, Sun, ChevronLeft, Menu, X, Bell,
  FileSpreadsheet, History, KeyRound, UserCog, Briefcase,
  UserPlus,
} from 'lucide-react';
import { useTheme } from 'next-themes';

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly: boolean;
  permissions?: string[];
}

interface NavSection {
  label: string;
  items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    label: 'Feedback Management',
    items: [
      { href: '/admin', label: 'Dashboard', icon: LayoutDashboard, adminOnly: false },
      { href: '/admin/responses', label: 'Patient Feedback', icon: ClipboardList, adminOnly: false },
      { href: '/admin/staff-feedback', label: 'Staff Feedback', icon: Briefcase, adminOnly: false },
      { href: '/admin/daily-round', label: 'Daily Observation Round', icon: MessageSquareWarning, adminOnly: false },
      { href: '/admin/voice-notes', label: 'Voice Notes', icon: Mic2, adminOnly: false },
      { href: '/admin/analytics', label: 'Analytics', icon: BarChart2, adminOnly: true },
      { href: '/admin/form-builder', label: 'Form Builder', icon: FormInput, adminOnly: true },
      { href: '/admin/exports', label: 'Reports', icon: FileDown, adminOnly: true },
    ],
  },
  {
    label: 'Data Management',
    items: [
      { href: '/admin/opd-registration', label: 'Patient Registration', icon: UserPlus, adminOnly: false },
      { href: '/admin/patient-visits', label: 'Patient Visits', icon: ClipboardList, adminOnly: false, permissions: ['view_patient_visits'] },
      { href: '/admin/patient-import', label: 'Excel Import', icon: FileSpreadsheet, adminOnly: false, permissions: ['view_import', 'import_patient_excel'] },
      { href: '/admin/import-history', label: 'Import History', icon: History, adminOnly: false, permissions: ['view_import_history'] },
      { href: '/admin/import-permissions', label: 'Import Permissions', icon: KeyRound, adminOnly: true },
    ],
  },
  {
    label: 'Administration',
    items: [
      { href: '/admin/departments', label: 'Departments', icon: Building2, adminOnly: true },
      { href: '/admin/doctors', label: 'Doctors', icon: Stethoscope, adminOnly: true },
      { href: '/admin/users', label: 'Users & Permissions', icon: Users, adminOnly: true },
      { href: '/admin/audit-logs', label: 'Audit Logs', icon: Shield, adminOnly: true },
      { href: '/admin/notifications', label: 'Notifications', icon: Bell, adminOnly: false },
      { href: '/admin/settings', label: 'Settings', icon: UserCog, adminOnly: false },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_SECTIONS.flatMap((s) => s.items);

interface Profile { full_name: string; role: string; email: string; id: string; }

export default function AdminLayout({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showLogout, setShowLogout] = useState(false);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [importPerms, setImportPerms] = useState<Set<string>>(new Set());
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    checkAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') router.replace('/login');
    });

    const onProfileUpdate = () => checkAuth();
    window.addEventListener('avron-profile-updated', onProfileUpdate);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener('avron-profile-updated', onProfileUpdate);
    };
  }, []);

  const canAccess = (item: NavItem): boolean => {
    if (profile?.role === 'admin') return true;
    if (item.permissions) return item.permissions.some((p) => importPerms.has(p));
    return !item.adminOnly;
  };

  useEffect(() => {
    const refreshOnReturn = () => { if (document.visibilityState === 'visible') checkAuth(); };
    window.addEventListener('focus', refreshOnReturn);
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => {
      window.removeEventListener('focus', refreshOnReturn);
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
  }, []);

  useEffect(() => {
    if (loading || !profile) return;
    const currentRoute = ALL_NAV_ITEMS.find(
      (item) => (item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href))
    );
    if (currentRoute && !canAccess(currentRoute)) {
      router.replace('/admin');
    }
  }, [pathname, profile, loading, importPerms, router]);

  const checkAuth = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { router.replace('/login'); return; }
      const { data: p } = await supabase.from('profiles').select('full_name,role,email,is_active,id').eq('id', session.user.id).maybeSingle();
      if (!p || p.is_active === false) {
        await supabase.auth.signOut();
        router.replace('/login');
        return;
      }
      setProfile(p as Profile);

      const { count } = await supabase.from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', session.user.id).eq('is_read', false);
      setUnreadNotifs(count || 0);

      if ((p as Profile).role !== 'admin') {
        const { data: perms } = await supabase.from('user_import_permissions').select('permission').eq('user_id', session.user.id);
        setImportPerms(new Set((perms || []).map((x: { permission: string }) => x.permission)));
      }
    } catch {
      router.replace('/login');
    } finally {
      setLoading(false);
    }
  };

  const visibleSections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter(canAccess),
  })).filter((section) => section.items.length > 0);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F7FA] dark:bg-[#0B1929]">
        <div className="flex flex-col items-center gap-4">
          <AvronLogo variant="full" size="md" />
          <div className="text-[#00AEEF] animate-pulse text-sm font-medium">Loading dashboard...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[#F5F7FA] dark:bg-[#0B1929]">
      {mobileOpen && (
        <div className="fixed inset-0 bg-black/50 z-20 lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      <aside className={`
        fixed lg:relative inset-y-0 left-0 z-30 flex flex-col bg-[#0B2345] text-white transition-all duration-300
        ${sidebarOpen ? 'w-64' : 'w-16'}
        ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
      `}>
        <div className="flex items-center justify-between h-16 px-4 border-b border-white/10">
          {sidebarOpen ? <AvronLogo variant="full" size="sm" darkBg /> : <AvronLogo variant="icon" size="sm" />}
          <button onClick={() => setSidebarOpen((v) => !v)} className="hidden lg:block text-white/50 hover:text-white ml-auto">
            <ChevronLeft className={`w-5 h-5 transition-transform ${sidebarOpen ? '' : 'rotate-180'}`} />
          </button>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden text-white/50 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-2 space-y-3">
          {visibleSections.map((section) => (
            <div key={section.label}>
              {sidebarOpen && (
                <div className="px-3 mb-1 text-[10px] font-bold uppercase tracking-wider text-white/30">{section.label}</div>
              )}
              <div className="space-y-0.5">
                {section.items.map(({ href, label, icon: Icon }) => {
                  const active = href === '/admin' ? pathname === '/admin' : pathname.startsWith(href);
                  return (
                    <Link key={href} href={href} onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all group
                        ${active ? 'bg-[#00AEEF] text-white' : 'text-white/60 hover:bg-white/10 hover:text-white'}`}
                      title={!sidebarOpen ? label : undefined}>
                      <Icon className="w-5 h-5 shrink-0" />
                      {sidebarOpen && <span className="text-sm font-medium">{label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {profile && sidebarOpen && (
          <div className="p-4 border-t border-white/10">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-8 h-8 rounded-full bg-[#00AEEF] flex items-center justify-center text-white font-bold text-sm shrink-0">
                {profile.full_name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate">{profile.full_name}</div>
                <div className="text-xs text-white/50 uppercase">{profile.role}</div>
              </div>
            </div>
            <button onClick={() => setShowLogout(true)} className="flex items-center gap-1.5 text-white/50 hover:text-white text-xs">
              <LogOut className="w-3.5 h-3.5" /> Logout
            </button>
          </div>
        )}
        {!sidebarOpen && (
          <div className="p-3 border-t border-white/10 space-y-2">
            <button onClick={() => setShowLogout(true)} title="Logout" className="flex items-center justify-center text-white/50 hover:text-white w-full py-1">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        )}
      </aside>

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-16 bg-white dark:bg-[#0F2035] border-b border-[#DCE4EC] dark:border-white/10 flex items-center justify-between px-4 sm:px-6 shrink-0">
          <button onClick={() => setMobileOpen(true)} className="lg:hidden text-gray-500 hover:text-[#00AEEF]">
            <Menu className="w-6 h-6" />
          </button>
          <div className="text-sm text-gray-500 dark:text-gray-400 hidden sm:block">
            Avron Insights {profile?.role === 'admin' ? 'Admin' : 'Staff'} Dashboard
          </div>
          <div className="flex items-center gap-3 ml-auto">
            <Link href="/admin/notifications" className="relative text-gray-400 hover:text-[#00AEEF] transition-colors">
              <Bell className="w-5 h-5" />
              {unreadNotifs > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 bg-[#ED1C24] text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                  {unreadNotifs > 9 ? '9+' : unreadNotifs}
                </span>
              )}
            </Link>
            <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} className="text-gray-400 hover:text-[#00AEEF] transition-colors">
              {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            {profile && (
              <DropdownMenu>
                <DropdownMenuTrigger aria-label="Account menu" className="w-8 h-8 rounded-full bg-[#00AEEF] hover:bg-[#0099D6] focus:outline-none focus:ring-2 focus:ring-[#00AEEF] focus:ring-offset-2 dark:focus:ring-offset-[#0F2035] flex items-center justify-center text-white font-bold text-sm transition-colors">
                  {profile.full_name.charAt(0).toUpperCase()}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="font-normal">
                    <div className="text-sm font-semibold text-[#0B2345] dark:text-white truncate">{profile.full_name}</div>
                    <div className="text-xs text-gray-500 dark:text-gray-400 truncate">{profile.email}</div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => router.push('/admin/settings')} className="cursor-pointer">
                    <Settings className="w-4 h-4 mr-2" /> Settings
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setShowLogout(true)} className="cursor-pointer text-[#ED1C24] focus:text-[#ED1C24]">
                    <LogOut className="w-4 h-4 mr-2" /> Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 min-w-0">
          <div className="w-full max-w-full min-w-0">{children}</div>
        </main>
        <footer className="shrink-0 border-t border-[#DCE4EC] dark:border-white/10">
          <DeveloperCredit />
        </footer>
      </div>

      {showLogout && <LogoutDialog onClose={() => setShowLogout(false)} />}

    </div>
  );
}
