'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  FormMessage,
  SettingsSection,
  settingsInputClass,
  settingsLabelClass,
} from './settings-ui';

const REDIRECT_DELAY_MS = 4000;

export function CloseAccountForm() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    if (!closed) return;
    const timer = window.setTimeout(async () => {
      await supabase.auth.signOut();
      router.replace('/login');
    }, REDIRECT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [closed, router]);

  const handleClose = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!password) {
      setPasswordError('Enter your password to confirm.');
      return;
    }
    setPasswordError('');
    if (!understood) {
      setError('Tick the box to confirm you understand what closing your account does.');
      return;
    }

    setSaving(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        setError('Your session has expired. Please sign in again.');
        return;
      }
      const response = await fetch('/api/auth/delete-account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ password }),
      });
      const result = (await response.json().catch(() => ({}))) as { success?: boolean; error?: string };
      if (!response.ok || !result.success) {
        setError(result.error || 'Could not close your account. Please try again.');
        return;
      }
      setPassword('');
      setClosed(true);
    } catch {
      setError('Network error. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  if (closed) {
    return (
      <SettingsSection
        title="Account closed"
        description="Thank you for your service."
        icon={Trash2}
        tone="danger"
      >
        <p className="text-sm text-gray-600 dark:text-gray-300">
          Your account has been closed and you are being signed out. Hospital feedback and audit records are retained as required.
        </p>
      </SettingsSection>
    );
  }

  return (
    <SettingsSection
      title="Delete My Account"
      description="Close your staff account and remove your personal details from the system."
      icon={Trash2}
      tone="danger"
    >
      <div className="flex gap-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200 px-4 py-3 text-sm mb-5">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        <p>
          This cannot be undone from your side. You will lose access immediately. Your name, email and phone are removed,
          but feedback, complaints and audit history you were involved in are kept for hospital records.
          Only an administrator can reactivate a closed account.
        </p>
      </div>

      <form onSubmit={handleClose} noValidate className="space-y-4 max-w-md">
        <div>
          <label htmlFor="close-account-password" className={settingsLabelClass}>Password *</label>
          <input
            id="close-account-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={saving}
            aria-invalid={Boolean(passwordError)}
            className={settingsInputClass}
          />
          {passwordError && <p className="text-xs text-[#ED1C24] mt-1">{passwordError}</p>}
        </div>

        <label className="flex items-start gap-3 text-sm text-[#0B2345] dark:text-white cursor-pointer">
          <input
            type="checkbox"
            checked={understood}
            onChange={(e) => setUnderstood(e.target.checked)}
            disabled={saving}
            className="mt-0.5 h-4 w-4 accent-[#ED1C24]"
          />
          <span>I understand my access ends immediately and this action cannot be undone by me.</span>
        </label>

        {error && <FormMessage tone="error" text={error} />}

        <div className="pt-1">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 bg-[#ED1C24] hover:bg-[#C91920] text-white font-bold px-5 py-2.5 rounded-xl transition-all text-sm disabled:opacity-60"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving ? 'Closing account...' : 'Close My Account'}
          </button>
        </div>
      </form>
    </SettingsSection>
  );
}
