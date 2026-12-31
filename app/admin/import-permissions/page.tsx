'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { KeyRound, CheckCircle2, XCircle, Loader2, Shield } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: string;
  is_active: boolean;
}

interface PermissionRow {
  id: string;
  user_id: string;
  permission: string;
}

interface PendingGrant {
  userId: string;
  name: string;
  permissionKey?: string;
  permissionLabel?: string;
  permissionDesc?: string;
}

const PERMISSIONS = [
  { key: 'view_patient_visits', label: 'View Patient Visits', desc: 'Can open Patient Visits, search patients and start feedback' },
  { key: 'view_import', label: 'View Excel Import', desc: 'Can see the import page' },
  { key: 'import_patient_excel', label: 'Import Patient Excel', desc: 'Can upload patient visit files' },
  { key: 'import_staff_excel', label: 'Import Staff/Employee Excel', desc: 'Can upload employee data files' },
  { key: 'download_template', label: 'Download Excel Template', desc: 'Can download blank templates' },
  { key: 'preview_records', label: 'Preview Excel Records', desc: 'Can preview uploaded data before import' },
  { key: 'confirm_import', label: 'Confirm Excel Import', desc: 'Can finalize and execute the import' },
  { key: 'update_existing', label: 'Update Existing Records', desc: 'Can overwrite existing visit records' },
  { key: 'view_import_history', label: 'View Import History', desc: 'Can see past import operations' },
  { key: 'export_excel_reports', label: 'Export Excel Reports', desc: 'Can export data as Excel/CSV' },
];

export default function ImportPermissionsPage() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [perms, setPerms] = useState<Record<string, Set<string>>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [pending, setPending] = useState<PendingGrant | null>(null);

  useEffect(() => { loadAll(); }, []);

  const loadAll = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (session) setCurrentUserId(session.user.id);

    const [{ data: profs }, { data: permRows }] = await Promise.all([
      supabase.from('profiles').select('id,email,full_name,role,is_active').order('full_name'),
      supabase.from('user_import_permissions').select('id,user_id,permission'),
    ]);

    setProfiles((profs || []).filter((p) => p.role !== 'admin' && p.is_active));

    const map: Record<string, Set<string>> = {};
    (permRows || []).forEach((r: PermissionRow) => {
      if (!map[r.user_id]) map[r.user_id] = new Set();
      map[r.user_id].add(r.permission);
    });
    setPerms(map);
    setLoading(false);
  };

  const togglePermission = async (userId: string, permission: string) => {
    setSaving(userId + permission);
    setError('');
    const current = perms[userId] || new Set();
    const has = current.has(permission);

    try {
      if (has) {
        const { error: e } = await supabase
          .from('user_import_permissions')
          .delete()
          .eq('user_id', userId)
          .eq('permission', permission);
        if (e) throw e;
        setPerms((prev) => {
          const next = new Set(prev[userId] || []);
          next.delete(permission);
          return { ...prev, [userId]: next };
        });
      } else {
        const { error: e } = await supabase
          .from('user_import_permissions')
          .insert({ user_id: userId, permission, granted_by: currentUserId || null });
        if (e) throw e;
        setPerms((prev) => {
          const next = new Set(prev[userId] || []);
          next.add(permission);
          return { ...prev, [userId]: next };
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update permission.');
    } finally {
      setSaving(null);
    }
  };

  const handlePermissionClick = (p: Profile, perm: (typeof PERMISSIONS)[number]) => {
    const has = (perms[p.id] || new Set()).has(perm.key);
    if (has) {
      togglePermission(p.id, perm.key);
      return;
    }
    setPending({ userId: p.id, name: p.full_name, permissionKey: perm.key, permissionLabel: perm.label, permissionDesc: perm.desc });
  };

  const confirmPending = async () => {
    if (!pending) return;
    const target = pending;
    setPending(null);
    if (target.permissionKey) await togglePermission(target.userId, target.permissionKey);
    else await grantAll(target.userId);
  };

  const grantAll = async (userId: string) => {
    setSaving(userId + 'all');
    setError('');
    try {
      const rows = PERMISSIONS.map((p) => ({ user_id: userId, permission: p.key, granted_by: currentUserId || null }));
      const { error: e } = await supabase.from('user_import_permissions').upsert(rows, { onConflict: 'user_id,permission' });
      if (e) throw e;
      setPerms((prev) => ({ ...prev, [userId]: new Set(PERMISSIONS.map((p) => p.key)) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to grant all permissions.');
    } finally {
      setSaving(null);
    }
  };

  const revokeAll = async (userId: string) => {
    setSaving(userId + 'none');
    setError('');
    try {
      const { error: e } = await supabase.from('user_import_permissions').delete().eq('user_id', userId);
      if (e) throw e;
      setPerms((prev) => ({ ...prev, [userId]: new Set() }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to revoke permissions.');
    } finally {
      setSaving(null);
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center h-64 text-[#00AEEF] animate-pulse text-sm">Loading permissions...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white flex items-center gap-2">
          <KeyRound className="w-6 h-6 text-[#00AEEF]" /> Import Permissions
        </h1>
        <p className="text-gray-500 dark:text-gray-400 text-sm mt-0.5">Grant or revoke granular Excel import permissions for staff members</p>
      </div>

      <div className="bg-[#EBF5FB] dark:bg-[#00AEEF]/10 rounded-xl p-4 text-sm text-[#087CC1] dark:text-[#00AEEF] flex items-start gap-2">
        <Shield className="w-4 h-4 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">Admins automatically have all import permissions.</p>
          <p className="text-xs mt-1">Only staff users appear below. Toggle each permission individually or use the bulk grant/revoke buttons.</p>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-[#ED1C24] bg-red-50 dark:bg-red-900/20 rounded-xl px-4 py-3 text-sm">
          <XCircle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {profiles.length === 0 ? (
        <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-12 text-center text-gray-400 shadow-sm">
          <KeyRound className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No staff users found.</p>
          <p className="text-sm mt-1">Create staff accounts in Users & Permissions to manage their import access.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {profiles.map((p) => {
            const userPerms = perms[p.id] || new Set();
            return (
              <div key={p.id} className="bg-white dark:bg-[#0F2035] rounded-2xl shadow-sm overflow-hidden">
                <div className="px-5 py-4 flex items-center justify-between border-b border-[#DCE4EC] dark:border-white/10">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-[#00AEEF] flex items-center justify-center text-white font-bold text-sm shrink-0">
                      {p.full_name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0B2345] dark:text-white truncate">{p.full_name}</div>
                      <div className="text-xs text-gray-400 truncate">{p.email}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button onClick={() => setPending({ userId: p.id, name: p.full_name })} disabled={saving === p.id + 'all'}
                      className="text-xs font-medium px-3 py-1.5 rounded-lg bg-[#EBF5FB] text-[#00AEEF] hover:bg-[#00AEEF] hover:text-white transition-all disabled:opacity-50">
                      Grant All
                    </button>
                    <button onClick={() => revokeAll(p.id)} disabled={saving === p.id + 'none'}
                      className="text-xs font-medium px-3 py-1.5 rounded-lg text-[#ED1C24] hover:bg-red-50 transition-all disabled:opacity-50">
                      Revoke All
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 p-4">
                  {PERMISSIONS.map((perm) => {
                    const has = userPerms.has(perm.key);
                    const isSaving = saving === p.id + perm.key;
                    return (
                      <button key={perm.key} onClick={() => handlePermissionClick(p, perm)} disabled={isSaving}
                        className={`flex items-start gap-2 p-3 rounded-xl border-2 text-left transition-all disabled:opacity-50 ${has ? 'border-[#00AEEF] bg-[#EBF5FB] dark:bg-[#00AEEF]/10' : 'border-[#DCE4EC] dark:border-white/10 hover:border-[#00AEEF]/40'}`}>
                        {isSaving ? (
                          <Loader2 className="w-4 h-4 text-[#00AEEF] shrink-0 animate-spin mt-0.5" />
                        ) : has ? (
                          <CheckCircle2 className="w-4 h-4 text-[#16845B] shrink-0 mt-0.5" />
                        ) : (
                          <div className="w-4 h-4 rounded-full border-2 border-gray-300 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className={`text-xs font-semibold ${has ? 'text-[#0B2345] dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}>{perm.label}</div>
                          <div className="text-[10px] text-gray-400 mt-0.5">{perm.desc}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <AlertDialog open={pending !== null} onOpenChange={(open) => { if (!open) setPending(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.permissionLabel ? `Grant "${pending.permissionLabel}"?` : 'Grant all import permissions?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.permissionLabel
                ? `${pending.name} will be able to: ${pending.permissionDesc}. You can take this back at any time.`
                : `${pending?.name} will receive every Excel import permission. You can take any of them back at any time.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmPending}>Grant access</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
