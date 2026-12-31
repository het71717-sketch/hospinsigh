'use client';

import { useState, useEffect, Fragment } from 'react';
import { supabase } from '@/lib/supabase';
import { format } from 'date-fns';
import { Users, Plus, Eye, EyeOff, CheckCircle2, XCircle, AlertCircle, Save, X, Shield, Trash2, Loader2, KeyRound } from 'lucide-react';

interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: 'staff' | 'admin';
  department_id: string | null;
  is_active: boolean;
  employee_id: string | null;
  phone: string | null;
  designation: string | null;
  created_at: string;
}

interface Department { id: string; name: string; }

export default function UsersPage() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePassword, setInvitePassword] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<'staff' | 'admin'>('staff');
  const [inviteDept, setInviteDept] = useState('');
  const [inviteEmpId, setInviteEmpId] = useState('');
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteDesignation, setInviteDesignation] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [inviteSuccess, setInviteSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Delete user modal state
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null);
  const [deletePw, setDeletePw] = useState('');
  const [showDeletePw, setShowDeletePw] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [passwordTarget, setPasswordTarget] = useState<Profile | null>(null);
  const [newUserPassword, setNewUserPassword] = useState('');
  const [showNewUserPassword, setShowNewUserPassword] = useState(false);
  const [changingUserPassword, setChangingUserPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => { loadAll(); }, []);

  const loadAll = async () => {
    setLoading(true);
    const { data: { session } } = await supabase.auth.getSession();
    const [{ data: profs }, { data: depts }] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at'),
      supabase.from('departments').select('id,name').eq('is_active', true),
    ]);
    setProfiles(profs as Profile[] || []);
    setDepartments(depts || []);
    if (session && profs) {
      setCurrentUser(profs.find((p) => p.id === session.user.id) as Profile || null);
    }
    setLoading(false);
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !inviteName.trim()) { setInviteError('Name and email are required.'); return; }
    if (!inviteEmpId.trim()) { setInviteError('Employee ID is required.'); return; }
    if (invitePassword.length < 10) { setInviteError('Password must be at least 10 characters.'); return; }
    setInviting(true);
    setInviteError('');
    setInviteSuccess('');

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch('/api/admin/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({
          email: inviteEmail,
          password: invitePassword,
          fullName: inviteName,
          role: inviteRole,
          departmentId: inviteDept || null,
          employeeId: inviteEmpId,
          phone: invitePhone,
          designation: inviteDesignation,
        }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) {
        setInviteError(result.error || 'Unable to create the account.');
        return;
      }
      setInviteSuccess(`${inviteName} has been created. They can now log in with their email and password.`);
      setInviteEmail(''); setInvitePassword(''); setInviteName(''); setInviteRole('staff'); setInviteDept('');
      setInviteEmpId(''); setInvitePhone(''); setInviteDesignation('');
      await loadAll();
    } catch {
      setInviteError('Unable to create the account right now.');
    } finally {
      setInviting(false);
    }
  };

  const toggleActive = async (p: Profile) => {
    if (p.id === currentUser?.id) return;
    const { error } = await supabase.from('profiles').update({ is_active: !p.is_active }).eq('id', p.id);
    if (error) {
      setInviteError(`Failed to update status: ${error.message}`);
      return;
    }
    setInviteError('');
    await loadAll();
  };

  const updateRole = async (id: string, role: 'staff' | 'admin') => {
    if (id === currentUser?.id) return;
    const { error } = await supabase.from('profiles').update({ role }).eq('id', id);
    if (error) {
      setInviteError(`Failed to update role: ${error.message}`);
      return;
    }
    setInviteError('');
    await loadAll();
  };

  const openDeleteModal = (p: Profile) => {
    setDeleteTarget(p);
    setDeletePw('');
    setDeleteError('');
    setShowDeletePw(false);
  };

  const closeDeleteModal = () => {
    setDeleteTarget(null);
    setDeletePw('');
    setDeleteError('');
  };

  const openPasswordModal = (p: Profile) => {
    setPasswordTarget(p);
    setNewUserPassword('');
    setPasswordError('');
    setShowNewUserPassword(false);
  };

  const closePasswordModal = () => {
    setPasswordTarget(null);
    setNewUserPassword('');
    setPasswordError('');
  };

  const changeUserPassword = async () => {
    if (!passwordTarget) return;
    if (newUserPassword.length < 10) {
      setPasswordError('Password must be at least 10 characters.');
      return;
    }
    setChangingUserPassword(true);
    setPasswordError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch('/api/admin/change-user-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({ userId: passwordTarget.id, newPassword: newUserPassword }),
      });
      const result = await response.json() as { success?: boolean; error?: string };
      if (!response.ok || !result.success) {
        setPasswordError(result.error || 'Could not update the password.');
        return;
      }
      setInviteSuccess(`Password updated for ${passwordTarget.full_name}.`);
      closePasswordModal();
    } catch {
      setPasswordError('Could not update the password right now.');
    } finally {
      setChangingUserPassword(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch('/api/admin/delete-user', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({ userId: deleteTarget.id, adminPassword: deletePw }),
      });
      const result = await response.json() as { success?: boolean; error?: string };
      if (!response.ok || !result.success) {
        setDeleteError(result.error || 'Could not delete the account.');
        setDeleting(false);
        return;
      }
      setInviteSuccess(`${deleteTarget.full_name} was deleted.`);
      closeDeleteModal();
      await loadAll();
    } catch {
      setDeleteError('Could not delete the account right now.');
    } finally {
      setDeleting(false);
    }
  };

  const isAdmin = currentUser?.role === 'admin';

  const ROLE_BADGE: Record<string, string> = {
    staff: 'bg-[#EBF5FB] text-[#087CC1]',
    admin: 'bg-purple-50 text-purple-600',
  };

  const filtered = profiles.filter(p => {
    if (search && !p.full_name.toLowerCase().includes(search.toLowerCase()) && !p.email.toLowerCase().includes(search.toLowerCase()) && !(p.employee_id || '').toLowerCase().includes(search.toLowerCase())) return false;
    if (roleFilter && p.role !== roleFilter) return false;
    if (statusFilter && (statusFilter === 'active' ? !p.is_active : p.is_active)) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">Users & Permissions</h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-0.5">{profiles.length} accounts</p>
        </div>
        {isAdmin && !showInvite && (
          <button onClick={() => setShowInvite(true)}
            className="flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-semibold px-5 py-2.5 rounded-xl text-sm transition-all shadow-sm w-full sm:w-auto justify-center shrink-0 whitespace-nowrap">
            <Plus className="w-4 h-4" /> Add User
          </button>
        )}
      </div>

      {showInvite && (
        <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm border-2 border-[#00AEEF]/30">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#0B2345] dark:text-white">Create New User</h2>
            <button onClick={() => { setShowInvite(false); setInviteError(''); setInviteSuccess(''); }}
              className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
          </div>
          <form onSubmit={handleInvite} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Full Name *</label>
              <input value={inviteName} onChange={(e) => setInviteName(e.target.value)} placeholder="Dr. Priya Shah" required
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Employee ID *</label>
              <input value={inviteEmpId} onChange={(e) => setInviteEmpId(e.target.value)} placeholder="EMP-001" required
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Email Address *</label>
              <input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="priya@avronhospital.com" required
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Password *</label>
              <div className="relative">
                <input type={showPw ? 'text' : 'password'} value={invitePassword} onChange={(e) => setInvitePassword(e.target.value)} placeholder="Min 10 characters" required
                  className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 pr-10 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
                <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Phone</label>
              <input type="tel" value={invitePhone} onChange={(e) => setInvitePhone(e.target.value)} placeholder="+91 98765 43210"
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Designation</label>
              <input value={inviteDesignation} onChange={(e) => setInviteDesignation(e.target.value)} placeholder="Nurse / Receptionist"
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Role</label>
              <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as 'staff' | 'admin')}
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
                <option value="staff">Staff</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Department</label>
              <select value={inviteDept} onChange={(e) => setInviteDept(e.target.value)}
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
                <option value="">— No specific department —</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            {inviteError && (
              <div className="sm:col-span-2 flex items-center gap-2 text-[#ED1C24] text-sm bg-red-50 rounded-xl px-4 py-3">
                <AlertCircle className="w-4 h-4 shrink-0" /> {inviteError}
              </div>
            )}
            {inviteSuccess && (
              <div className="sm:col-span-2 flex items-center gap-2 text-[#16845B] text-sm bg-emerald-50 rounded-xl px-4 py-3">
                <CheckCircle2 className="w-4 h-4 shrink-0" /> {inviteSuccess}
              </div>
            )}
            <div className="sm:col-span-2 flex gap-3">
              <button type="submit" disabled={inviting}
                className="flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-semibold px-6 py-2.5 rounded-xl text-sm transition-all disabled:opacity-60">
                <Save className="w-4 h-4" /> {inviting ? 'Creating...' : 'Create User'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, email, or employee ID..."
          className="flex-1 min-w-48 border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0F2035] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}
          className="border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0F2035] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
          <option value="">All Roles</option>
          <option value="staff">Staff</option>
          <option value="admin">Admin</option>
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
          className="border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0F2035] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
          <option value="">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array(3).fill(0).map((_, i) => <div key={i} className="bg-white dark:bg-[#0F2035] rounded-2xl p-5 animate-pulse h-20" />)}
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden md:block bg-white dark:bg-[#0F2035] rounded-2xl shadow-sm overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F5F7FA] dark:bg-[#0B1929]">
                <tr className="text-left text-xs text-gray-400 uppercase tracking-wide">
                  <th className="px-6 py-3 font-semibold">User</th>
                  <th className="px-4 py-3 font-semibold">Role</th>
                  <th className="px-4 py-3 font-semibold hidden sm:table-cell">Dept</th>
                  <th className="px-4 py-3 font-semibold hidden sm:table-cell">Joined</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  {isAdmin && <th className="px-4 py-3 font-semibold text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE4EC] dark:divide-white/5">
                {filtered.map((p) => (
                  <tr key={p.id} className={`hover:bg-[#F5F7FA]/50 dark:hover:bg-white/5 transition-colors ${p.id === currentUser?.id ? 'bg-[#EBF5FB]/30 dark:bg-[#00AEEF]/5' : ''}`}>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-[#00AEEF] flex items-center justify-center text-white font-bold text-sm shrink-0">
                          {p.full_name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-semibold text-[#0B2345] dark:text-white flex items-center gap-1.5">
                            {p.full_name}
                            {p.id === currentUser?.id && <span className="text-xs bg-[#EBF5FB] text-[#00AEEF] px-2 py-0.5 rounded-full">You</span>}
                          </div>
                          <div className="text-xs text-gray-400 flex items-center gap-2">
                            <span>{p.email}</span>
                            {p.employee_id && <span>· {p.employee_id}</span>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      {isAdmin && p.id !== currentUser?.id ? (
                        <select value={p.role} onChange={(e) => updateRole(p.id, e.target.value as 'staff' | 'admin')}
                          className={`text-xs font-semibold px-2.5 py-1 rounded-full border-0 cursor-pointer ${ROLE_BADGE[p.role]}`}>
                          <option value="staff">Staff</option>
                          <option value="admin">Admin</option>
                        </select>
                      ) : (
                        <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full ${ROLE_BADGE[p.role] || ''}`}>
                          {p.role === 'admin' && <Shield className="w-3 h-3" />}
                          {p.role.charAt(0).toUpperCase() + p.role.slice(1)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-4 text-xs text-gray-400 hidden sm:table-cell">
                      {departments.find(d => d.id === p.department_id)?.name || '—'}
                    </td>
                    <td className="px-4 py-4 text-gray-400 text-xs hidden sm:table-cell">
                      {format(new Date(p.created_at), 'MMM d, yyyy')}
                    </td>
                    <td className="px-4 py-4">
                      <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full ${p.is_active ? 'bg-emerald-50 text-[#16845B]' : 'bg-red-50 text-[#ED1C24]'}`}>
                        {p.is_active ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                        {p.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {p.id !== currentUser?.id && (
                            <button onClick={() => toggleActive(p)}
                              className={`text-xs font-medium px-3 py-1.5 rounded-lg transition-all ${p.is_active ? 'text-[#ED1C24] hover:bg-red-50' : 'text-[#16845B] hover:bg-emerald-50'}`}>
                              {p.is_active ? 'Deactivate' : 'Activate'}
                            </button>
                          )}
                          {p.id !== currentUser?.id && (
                            <>
                              <button onClick={() => openPasswordModal(p)} title="Change password" aria-label={`Change password for ${p.full_name}`} className="text-xs font-medium p-2 rounded-lg text-[#087CC1] hover:bg-[#EBF5FB] transition-all">
                                <KeyRound className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => openDeleteModal(p)} title="Delete user" aria-label={`Delete ${p.full_name}`} className="text-xs font-medium p-2 rounded-lg text-[#ED1C24] hover:bg-red-50 transition-all">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-[#DCE4EC] dark:divide-white/10 bg-white dark:bg-[#0F2035] rounded-2xl shadow-sm">
            {filtered.map((p) => (
              <Fragment key={p.id}>
                <div className="p-4">
                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-9 h-9 rounded-full bg-[#00AEEF] flex items-center justify-center text-white font-bold text-sm shrink-0">
                      {p.full_name.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-[#0B2345] dark:text-white flex items-center gap-1.5">
                        {p.full_name}
                        {p.id === currentUser?.id && <span className="text-xs bg-[#EBF5FB] text-[#00AEEF] px-2 py-0.5 rounded-full">You</span>}
                      </div>
                      <div className="text-xs text-gray-400 truncate">{p.email}</div>
                    </div>
                  </div>
                  <div className="text-xs text-gray-400 space-y-1 mb-3 pl-12">
                    {p.employee_id && <div>Emp ID: {p.employee_id}</div>}
                    <div>Role: {p.role.charAt(0).toUpperCase() + p.role.slice(1)}</div>
                    <div>Dept: {departments.find(d => d.id === p.department_id)?.name || '—'}</div>
                    <div>Joined: {format(new Date(p.created_at), 'MMM d, yyyy')}</div>
                  </div>
                  <div className="flex items-center gap-2 pl-12 flex-wrap">
                    <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full ${p.is_active ? 'bg-emerald-50 text-[#16845B]' : 'bg-red-50 text-[#ED1C24]'}`}>
                      {p.is_active ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                      {p.is_active ? 'Active' : 'Inactive'}
                    </span>
                    {isAdmin && p.id !== currentUser?.id && (
                      <>
                        <button onClick={() => toggleActive(p)}
                          className={`text-xs font-medium px-3 py-1.5 rounded-lg transition-all min-h-[40px] ${p.is_active ? 'text-[#ED1C24] hover:bg-red-50' : 'text-[#16845B] hover:bg-emerald-50'}`}>
                          {p.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                        <button onClick={() => openPasswordModal(p)} className="text-xs font-medium px-3 py-1.5 rounded-lg text-[#087CC1] hover:bg-[#EBF5FB] transition-all min-h-[40px]">
                          <KeyRound className="w-3.5 h-3.5 inline mr-1" /> Password
                        </button>
                        <button onClick={() => openDeleteModal(p)} className="text-xs font-medium px-3 py-1.5 rounded-lg text-[#ED1C24] hover:bg-red-50 transition-all min-h-[40px]">
                          <Trash2 className="w-3.5 h-3.5 inline mr-1" /> Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </Fragment>
            ))}
            {filtered.length === 0 && (
              <div className="p-12 text-center text-gray-400">
                <Users className="w-10 h-10 mx-auto mb-2 opacity-30" />
                <p>No users found.</p>
              </div>
            )}
          </div>
        </>
      )}

      {passwordTarget && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={closePasswordModal}>
          <div className="bg-white dark:bg-[#0F2035] rounded-2xl shadow-2xl p-6 max-w-sm w-full" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-[#EBF5FB] flex items-center justify-center"><KeyRound className="w-5 h-5 text-[#087CC1]" /></div>
              <div><h2 className="text-lg font-bold text-[#0B2345] dark:text-white">Change Password</h2><p className="text-sm text-gray-500">{passwordTarget.full_name}</p></div>
            </div>
            {passwordError && <div className="flex items-center gap-2 text-[#ED1C24] bg-red-50 rounded-xl px-4 py-2.5 text-sm mb-4"><AlertCircle className="w-4 h-4 shrink-0" /> {passwordError}</div>}
            <div className="relative mb-4">
              <input type={showNewUserPassword ? 'text' : 'password'} value={newUserPassword} onChange={(e) => setNewUserPassword(e.target.value)} placeholder="New password, min 10 characters" className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 pr-10 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
              <button type="button" onClick={() => setShowNewUserPassword((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">{showNewUserPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
            </div>
            <div className="flex gap-2">
              <button onClick={changeUserPassword} disabled={changingUserPassword || newUserPassword.length < 10} className="flex-1 flex items-center justify-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-bold py-2.5 rounded-xl text-sm disabled:opacity-60">{changingUserPassword ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />} Update Password</button>
              <button onClick={closePasswordModal} className="px-4 text-sm text-gray-500">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete user modal */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={closeDeleteModal}>
          <div className="bg-white dark:bg-[#0F2035] rounded-2xl shadow-2xl p-6 max-w-sm w-full" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center">
                <Trash2 className="w-5 h-5 text-[#ED1C24]" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#0B2345] dark:text-white">Delete User</h2>
                <p className="text-sm text-gray-500">{deleteTarget.full_name} ({deleteTarget.email})</p>
              </div>
            </div>
            <div className="bg-amber-50 dark:bg-amber-900/20 rounded-xl p-3 text-xs text-amber-700 dark:text-amber-400 mb-4">
              This permanently removes their login. Their past activity stays in the audit log.
            </div>
            {deleteError && (
              <div className="flex items-center gap-2 text-[#ED1C24] bg-red-50 dark:bg-red-900/20 rounded-xl px-4 py-2.5 text-sm mb-4">
                <AlertCircle className="w-4 h-4 shrink-0" /> {deleteError}
              </div>
            )}
            <div className="mb-4">
              <label className="block text-xs font-semibold text-[#0B2345] dark:text-white mb-1">Your Password *</label>
              <div className="relative">
                <input type={showDeletePw ? 'text' : 'password'} value={deletePw} onChange={(e) => setDeletePw(e.target.value)}
                  className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 pr-10 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
                <button type="button" onClick={() => setShowDeletePw(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                  {showDeletePw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <button onClick={confirmDelete} disabled={deleting || !deletePw}
                className="flex items-center justify-center gap-2 bg-[#ED1C24] hover:bg-[#c51519] text-white font-bold py-2.5 rounded-xl transition-all text-sm disabled:opacity-60">
                {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                Delete Permanently
              </button>
              <button onClick={() => { closeDeleteModal(); toggleActive(deleteTarget); }}
                className="flex items-center justify-center gap-2 border border-[#DCE4EC] dark:border-white/10 text-gray-600 dark:text-gray-300 font-medium py-2.5 rounded-xl hover:border-gray-400 transition-all text-sm">
                Deactivate Instead
              </button>
              <button onClick={closeDeleteModal}
                className="text-sm text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 py-1">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="bg-amber-50 dark:bg-amber-900/20 rounded-2xl p-4 text-sm text-amber-800 dark:text-amber-300">
        <p className="font-semibold mb-1">Access Levels</p>
        <p><strong>Staff:</strong> View responses, manage complaints and voice notes.</p>
        <p><strong>Admin:</strong> Full access including analytics, departments, doctors, user management, form builder, exports, and audit logs.</p>
      </div>
    </div>
  );
}
