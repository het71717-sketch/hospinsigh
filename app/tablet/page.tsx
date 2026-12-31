'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AvronLogo } from '@/components/avron-logo';
import { useTranslation, type Lang } from '@/lib/translations';
import { supabase } from '@/lib/supabase';
import { Globe, ChevronRight, Users, Briefcase, Lock, ArrowLeft, Loader2 } from 'lucide-react';

const LANGS: { code: Lang; label: string; nativeLabel: string }[] = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिंदी' },
  { code: 'gu', label: 'Gujarati', nativeLabel: 'ગુજરાતી' },
];

const STAFF_FUNCTION_URL = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/staff-feedback`;

export default function TabletWelcome() {
  const [lang, setLang] = useState<Lang>('en');
  const [showLangPicker, setShowLangPicker] = useState(false);
  const [hospitalName, setHospitalName] = useState('Avron Hospital');
  const [audience, setAudience] = useState<'patient' | 'staff' | null>(null);
  const [staffPassword, setStaffPassword] = useState('');
  const [staffError, setStaffError] = useState('');
  const [staffLoading, setStaffLoading] = useState(false);
  const router = useRouter();
  const tr = useTranslation(lang);

  useEffect(() => {
    sessionStorage.removeItem('avron_session');
    (async () => {
      try {
        const [{ data: langSetting }, { data: nameSetting }] = await Promise.all([
          supabase.from('app_settings').select('value').eq('key', 'default_language').maybeSingle(),
          supabase.from('app_settings').select('value').eq('key', 'hospital_name').maybeSingle(),
        ]);
        if (langSetting?.value && ['en', 'hi', 'gu'].includes(langSetting.value)) setLang(langSetting.value as Lang);
        if (nameSetting?.value) setHospitalName(nameSetting.value);
      } catch { /* keep defaults */ }
    })();
  }, []);

  const handleStart = () => {
    if (audience === 'staff') {
      handleStaffProceed();
      return;
    }
    const session = { lang, startedAt: new Date().toISOString(), audience: 'patient' as const };
    sessionStorage.setItem('avron_session', JSON.stringify(session));
    router.push('/tablet/identify');
  };

  const handleStaffProceed = async () => {
    setStaffError('');
    setStaffLoading(true);
    try {
      const res = await fetch('/api/staff-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY}` },
        body: JSON.stringify({ action: 'list', password: staffPassword }),
      });
      if (res.status === 401) {
        setStaffError('Incorrect staff access password.');
        setStaffLoading(false);
        return;
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setStaffError(err.error || 'Server error. Please try again.');
        setStaffLoading(false);
        return;
      }
      const data = await res.json() as { forms?: unknown[] };
      const session = {
        lang,
        startedAt: new Date().toISOString(),
        audience: 'staff' as const,
        staffPassword: staffPassword,
      };
      sessionStorage.setItem('avron_session', JSON.stringify(session));
      router.push('/tablet/staff-form');
    } catch {
      setStaffError('Network error. Please check your connection.');
      setStaffLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-[#F5F7FA] via-white to-[#EBF5FB]">
      <div className="flex items-center justify-between px-4 sm:px-8 py-4 sm:py-5 bg-white border-b border-[#DCE4EC]">
        <AvronLogo variant="full" size="md" />
        <div className="text-right">
          <div className="text-xs text-gray-500 font-medium">{hospitalName.toUpperCase()}</div>
          <div className="text-xs text-gray-400">{tr.patientFeedbackSystem}</div>
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-8 py-8 sm:py-12 text-center">
        <div className="mb-8">
          <AvronLogo variant="icon" size="xl" />
        </div>

        <h1 className="text-3xl sm:text-4xl font-bold text-[#0B2345] mb-3 leading-tight">
          {tr.welcome}
        </h1>
        <p className="text-lg sm:text-xl text-gray-500 mb-10 max-w-lg">
          {tr.welcomeSubtitle}
        </p>

        {!audience && (
          <>
            <p className="text-sm font-semibold text-gray-500 mb-4 uppercase tracking-widest">
              Who would you like to give feedback for?
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full max-w-2xl mb-6">
              <button
                onClick={() => setAudience('patient')}
                className="flex flex-col items-center gap-3 p-6 sm:p-8 rounded-3xl border-2 border-[#DCE4EC] bg-white hover:border-[#00AEEF] hover:bg-[#EBF5FB] transition-all text-[#0B2345] active:scale-[0.98] touch-target"
              >
                <span className="flex items-center justify-center w-16 h-16 rounded-2xl bg-[#EBF5FB] text-[#00AEEF]">
                  <Users className="w-8 h-8" />
                </span>
                <span className="text-xl font-bold">Patient Feedback</span>
                <span className="text-sm text-gray-400">Share your experience as a patient or visitor</span>
              </button>
              <button
                onClick={() => setAudience('staff')}
                className="flex flex-col items-center gap-3 p-6 sm:p-8 rounded-3xl border-2 border-[#DCE4EC] bg-white hover:border-[#00AEEF] hover:bg-[#EBF5FB] transition-all text-[#0B2345] active:scale-[0.98] touch-target"
              >
                <span className="flex items-center justify-center w-16 h-16 rounded-2xl bg-[#EBF5FB] text-[#00AEEF]">
                  <Briefcase className="w-8 h-8" />
                </span>
                <span className="text-xl font-bold">Staff Feedback</span>
                <span className="text-sm text-gray-400">For hospital employees and staff members</span>
              </button>
            </div>
          </>
        )}

        {audience === 'patient' && (
          <>
            <button
              onClick={() => setAudience(null)}
              className="flex items-center gap-2 text-gray-400 hover:text-[#00AEEF] mb-6 text-sm font-medium"
            >
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
            <div className="mb-10">
              <p className="text-sm font-semibold text-gray-500 mb-3 uppercase tracking-widest">
                {tr.selectLanguage}
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                {LANGS.map((l) => (
                  <button
                    key={l.code}
                    onClick={() => setLang(l.code)}
                    className={`flex items-center gap-2 px-4 sm:px-6 py-3 rounded-2xl border-2 text-base font-semibold transition-all touch-target
                      ${lang === l.code
                        ? 'border-[#00AEEF] bg-[#00AEEF] text-white shadow-lg scale-105'
                        : 'border-[#DCE4EC] bg-white text-[#4A4A4A] hover:border-[#00AEEF] hover:text-[#00AEEF]'
                      }`}
                  >
                    <Globe className="w-4 h-4" />
                    {l.nativeLabel}
                  </button>
                ))}
              </div>
            </div>
            <button
              onClick={handleStart}
              className="w-full sm:w-auto max-w-md justify-center flex items-center gap-3 bg-[#00AEEF] hover:bg-[#0099D6] text-white text-xl sm:text-2xl font-bold px-8 sm:px-14 py-4 sm:py-5 rounded-3xl shadow-xl transition-all active:scale-95 touch-target"
            >
              {tr.startFeedback}
              <ChevronRight className="w-7 h-7" />
            </button>
            <p className="mt-5 text-base text-gray-400">{tr.tapToBegin}</p>
          </>
        )}

        {audience === 'staff' && (
          <div className="w-full max-w-md">
            <button
              onClick={() => { setAudience(null); setStaffPassword(''); setStaffError(''); }}
              className="flex items-center gap-2 text-gray-400 hover:text-[#00AEEF] mb-6 text-sm font-medium mx-auto"
            >
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
            <div className="bg-white rounded-3xl shadow-lg p-6 sm:p-8 text-left">
              <div className="flex items-center gap-3 mb-4">
                <span className="flex items-center justify-center w-12 h-12 rounded-xl bg-[#EBF5FB] text-[#00AEEF]">
                  <Lock className="w-6 h-6" />
                </span>
                <div>
                  <h2 className="text-lg font-bold text-[#0B2345]">Staff Access</h2>
                  <p className="text-sm text-gray-400">Enter the staff password to continue</p>
                </div>
              </div>
              <input
                type="password"
                value={staffPassword}
                onChange={(e) => { setStaffPassword(e.target.value); setStaffError(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter' && staffPassword.trim()) handleStaffProceed(); }}
                placeholder="Staff password"
                autoFocus
                className="w-full border border-[#DCE4EC] rounded-xl px-4 py-3 text-base bg-white text-[#0B2345] focus:outline-none focus:ring-2 focus:ring-[#00AEEF] mb-3"
              />
              {staffError && (
                <p className="text-[#ED1C24] text-sm font-medium mb-3">{staffError}</p>
              )}
              <button
                onClick={handleStaffProceed}
                disabled={!staffPassword.trim() || staffLoading}
                className="w-full flex items-center justify-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-bold py-4 rounded-2xl text-lg transition-all shadow-md disabled:opacity-50 touch-target"
              >
                {staffLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <>{tr.startFeedback} <ChevronRight className="w-5 h-5" /></>}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="px-8 py-4 bg-white border-t border-[#DCE4EC] text-center">
        <p className="text-xs text-gray-400 max-w-2xl mx-auto">
          {tr.privacyNotice}
        </p>
      </div>
    </div>
  );
}
