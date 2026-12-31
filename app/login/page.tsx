'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { AvronLogo } from '@/components/avron-logo';
import { DeveloperCredit } from '@/components/developer-credit';
import { Eye, EyeOff, LogIn, AlertCircle, UserPlus, ShieldCheck, Loader2 } from 'lucide-react';

type AccountType = 'staff' | 'admin';

export default function LoginPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [phone, setPhone] = useState('');
  const [designation, setDesignation] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();

  // Registration state
  const [accountType, setAccountType] = useState<AccountType>('staff');
  const [regAuthed, setRegAuthed] = useState(false);
  const [regAuthPw, setRegAuthPw] = useState('');
  const [regAuthLoading, setRegAuthLoading] = useState(false);
  const [regAuthError, setRegAuthError] = useState('');
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [deptLoading, setDeptLoading] = useState(false);
  const [deptError, setDeptError] = useState('');
  const submittingRef = useRef(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setLoading(true);
    setError('');
    const { data: signInData, error: err } = await supabase.auth.signInWithPassword({ email, password });
    if (err || !signInData.user) {
      setError(err?.message || 'Sign in failed. Please try again.');
      setLoading(false);
      submittingRef.current = false;
      return;
    }
    const { data: profile } = await supabase.from('profiles').select('is_active,role').eq('id', signInData.user.id).maybeSingle();
    if (!profile || profile.is_active === false) {
      await supabase.auth.signOut();
      setError('Your account is inactive. Contact an administrator.');
      setLoading(false);
      submittingRef.current = false;
      return;
    }
    router.replace(profile.role === 'admin' ? '/admin' : '/tablet');
  };

  const handleRegAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegAuthLoading(true);
    setRegAuthError('');
    try {
      const response = await fetch('/api/auth/verify-registration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountType, authorizationPassword: regAuthPw }),
      });
      const result = await response.json() as { authorized?: boolean; accountType?: AccountType; error?: string };
      if (!response.ok || !result.authorized) {
        setRegAuthError(result.error || 'Incorrect authorization passkey.');
        setRegAuthLoading(false);
        return;
      }
      setRegAuthed(true);
      // Load departments for the registration form
      setDeptLoading(true);
      setDeptError('');
      const { data: depts, error: deptErr } = await supabase.from('departments').select('id,name').eq('is_active', true).order('name');
      if (deptErr) {
        setDeptError('Could not load departments. Please retry.');
      } else {
        setDepartments(depts || []);
      }
      setDeptLoading(false);
    } catch {
      setRegAuthError('Authorization check failed. Please try again.');
      setRegAuthLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) { setError('Full name is required.'); return; }
    if (!employeeId.trim()) { setError('Employee ID is required.'); return; }
    if (password.length < 10) { setError('Password must be at least 10 characters.'); return; }
    if (submittingRef.current) return;
    submittingRef.current = true;
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          fullName,
          registrationKey: regAuthPw,
          accountType,
          departmentId: departmentId || null,
          employeeId,
          phone,
          designation,
        }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) { setError(result.error || 'Registration failed.'); setLoading(false); submittingRef.current = false; return; }
      const { data: signInData, error: loginError } = await supabase.auth.signInWithPassword({ email, password });
      if (loginError || !signInData.user) { setError('Account created. Please sign in.'); setMode('login'); setLoading(false); submittingRef.current = false; return; }
      setRegAuthPw(''); // Clear passkey from state after success
      const { data: newProfile } = await supabase.from('profiles').select('role').eq('id', signInData.user.id).maybeSingle();
      router.replace(newProfile?.role === 'admin' ? '/admin' : '/tablet');
    } catch {
      setError('Registration is temporarily unavailable.');
      setLoading(false);
      submittingRef.current = false;
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] dark:bg-[#0B1929] flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#0F2035] rounded-3xl shadow-xl p-6 sm:p-10 w-full max-w-md">
        <div className="flex justify-center mb-8">
          <AvronLogo variant="full" size="lg" />
        </div>

        <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white text-center mb-1">
          {mode === 'login'
            ? 'Sign In'
            : regAuthed
              ? `Create ${accountType === 'staff' ? 'Staff' : 'Admin'} account`
              : 'Registration'}
        </h1>
        <p className="text-gray-500 dark:text-gray-400 text-center mb-8 text-sm">
          {mode === 'login'
            ? 'Sign in to access the kiosk.'
            : regAuthed
              ? 'Complete the form to create your account.'
              : 'Enter the authorization passkey to access registration.'}
        </p>

        {mode === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-[#0B2345] dark:text-white mb-1">Email Address</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="you@avronhospital.com" required
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-3 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF] placeholder:text-gray-400 dark:placeholder:text-white/40" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#0B2345] dark:text-white mb-1">Password</label>
              <div className="relative">
                <input type={showPw ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••" required
                  className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-3 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF] placeholder:text-gray-400 dark:placeholder:text-white/40 pr-12" />
                <button type="button" onClick={() => setShowPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                  {showPw ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>
            {error && (
              <div className="flex items-center gap-2 text-[#ED1C24] bg-red-50 dark:bg-red-900/20 rounded-xl px-4 py-3 text-sm">
                <AlertCircle className="w-4 h-4 shrink-0" /> {error}
              </div>
            )}
            <button type="submit" disabled={loading}
              className="w-full flex items-center justify-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-bold py-3.5 rounded-xl transition-all disabled:opacity-60 text-base shadow-md">
              <LogIn className="w-5 h-5" /> {loading ? 'Please wait...' : 'Sign In'}
            </button>
          </form>
        ) : !regAuthed ? (
          <form onSubmit={handleRegAuth} className="space-y-4">
            <div className="bg-[#EBF5FB] dark:bg-[#00AEEF]/10 rounded-xl p-4 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#00AEEF] shrink-0 mt-0.5" />
              <p className="text-sm text-[#087CC1] dark:text-[#00AEEF]">
                Registration requires an authorization passkey. Use the Staff passkey for staff accounts or the Admin passkey for admin accounts. Contact your administrator if you don't have it.
              </p>
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#0B2345] dark:text-white mb-2">Account Type</label>
              <div className="flex gap-3">
                {(['staff', 'admin'] as const).map((t) => (
                  <button key={t} type="button" onClick={() => setAccountType(t)}
                    className={`flex-1 px-4 py-2.5 rounded-xl border-2 text-sm font-semibold capitalize transition-all
                      ${accountType === t ? 'border-[#00AEEF] bg-[#00AEEF] text-white' : 'border-[#DCE4EC] dark:border-white/10 text-gray-600 dark:text-gray-300 hover:border-[#00AEEF]'}`}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#0B2345] dark:text-white mb-1">
                {accountType === 'staff' ? 'Staff Registration Passkey' : 'Admin Registration Passkey'}
              </label>
              <input type="password" value={regAuthPw} onChange={(e) => setRegAuthPw(e.target.value)}
                placeholder={`Enter ${accountType} passkey`} required autoFocus
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-3 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF] placeholder:text-gray-400 dark:placeholder:text-white/40" />
            </div>
            {regAuthError && (
              <div className="flex items-center gap-2 text-[#ED1C24] bg-red-50 dark:bg-red-900/20 rounded-xl px-4 py-3 text-sm">
                <AlertCircle className="w-4 h-4 shrink-0" /> {regAuthError}
              </div>
            )}
            <button type="submit" disabled={regAuthLoading}
              className="w-full flex items-center justify-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-bold py-3.5 rounded-xl transition-all disabled:opacity-60 text-base shadow-md">
              {regAuthLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <ShieldCheck className="w-5 h-5" />}
              {regAuthLoading ? 'Verifying...' : 'Verify Authorization'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="space-y-4">
            <div className="bg-[#EBF5FB] dark:bg-[#00AEEF]/10 rounded-xl px-4 py-2 text-sm font-semibold text-[#087CC1] dark:text-[#00AEEF] text-center">
              Creating a {accountType} account
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#0B2345] dark:text-white mb-1">Full Name *</label>
              <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)}
                placeholder="Dr. Jane Smith" required
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-3 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF] placeholder:text-gray-400 dark:placeholder:text-white/40" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#0B2345] dark:text-white mb-1">Employee ID *</label>
              <input type="text" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}
                placeholder="EMP-001" required
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-3 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF] placeholder:text-gray-400 dark:placeholder:text-white/40" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#0B2345] dark:text-white mb-1">Email Address</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="jane@avronhospital.com" required
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-3 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF] placeholder:text-gray-400 dark:placeholder:text-white/40" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#0B2345] dark:text-white mb-1">Phone</label>
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-3 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF] placeholder:text-gray-400 dark:placeholder:text-white/40" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#0B2345] dark:text-white mb-1">Designation</label>
              <input type="text" value={designation} onChange={(e) => setDesignation(e.target.value)}
                placeholder="Nurse / Receptionist / Technician"
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-3 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF] placeholder:text-gray-400 dark:placeholder:text-white/40" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#0B2345] dark:text-white mb-1">Department</label>
              <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} disabled={deptLoading}
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-3 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF] disabled:opacity-70 disabled:cursor-not-allowed">
                <option value="">— No specific department —</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              {deptLoading && <p className="text-xs text-gray-400 mt-1 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Loading departments…</p>}
              {deptError && (
                <p className="text-xs text-[#ED1C24] mt-1 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" /> {deptError}
                  <button type="button" onClick={() => {
                    setDeptLoading(true); setDeptError('');
                    supabase.from('departments').select('id,name').eq('is_active', true).order('name')
                      .then(({ data: d, error: de }) => {
                        if (de) setDeptError('Unable to load departments. Please try again.');
                        else setDepartments(d || []);
                        setDeptLoading(false);
                      });
                  }} className="text-[#00AEEF] underline ml-1">Retry</button>
                </p>
              )}
              {!deptLoading && !deptError && departments.length === 0 && <p className="text-xs text-gray-400 mt-1">No active departments configured. You can still register without one.</p>}
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#0B2345] dark:text-white mb-1">Password</label>
              <div className="relative">
                <input type={showPw ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 10 characters" required minLength={10}
                  className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-3 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF] placeholder:text-gray-400 dark:placeholder:text-white/40 pr-12" />
                <button type="button" onClick={() => setShowPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                  {showPw ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>
            {error && (
              <div className="flex items-center gap-2 text-[#ED1C24] bg-red-50 dark:bg-red-900/20 rounded-xl px-4 py-3 text-sm">
                <AlertCircle className="w-4 h-4 shrink-0" /> {error}
              </div>
            )}
            <button type="submit" disabled={loading}
              className="w-full flex items-center justify-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-bold py-3.5 rounded-xl transition-all disabled:opacity-60 text-base shadow-md">
              <UserPlus className="w-5 h-5" /> {loading ? 'Creating...' : `Create ${accountType === 'staff' ? 'Staff' : 'Admin'} Account`}
            </button>
          </form>
        )}

        <div className="mt-6 text-center">
          <button
            onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); setRegAuthed(false); setRegAuthError(''); }}
            className="text-[#00AEEF] text-sm font-medium hover:underline"
          >
            {mode === 'login' ? 'Staff / Admin Registration →' : '← Back to Sign In'}
          </button>
        </div>

        <div className="mt-8 pt-5 border-t border-[#DCE4EC] dark:border-white/10">
          <DeveloperCredit />
        </div>
      </div>
    </div>
  );
}