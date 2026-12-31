'use client';

import { useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  FormMessage,
  SettingsSection,
  settingsInputClass,
  settingsLabelClass,
  settingsPrimaryButtonClass,
} from './settings-ui';

const MIN_PASSWORD_LENGTH = 10;

type Message = { tone: 'success' | 'error'; text: string } | null;

export function ChangePasswordForm() {
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [errors, setErrors] = useState<{ currentPw?: string; newPw?: string; confirmPw?: string }>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  const validate = () => {
    const next: typeof errors = {};
    if (!currentPw) next.currentPw = 'Enter your current password.';
    if (newPw.length < MIN_PASSWORD_LENGTH) next.newPw = `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
    else if (newPw === currentPw) next.newPw = 'New password must be different from your current password.';
    if (confirmPw !== newPw) next.confirmPw = 'The passwords do not match.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (!validate()) return;

    setSaving(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        setMessage({ tone: 'error', text: 'Your session has expired. Please sign in again.' });
        return;
      }
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ currentPassword: currentPw, newPassword: newPw }),
      });
      const result = (await response.json().catch(() => ({}))) as { success?: boolean; error?: string };
      if (!response.ok || !result.success) {
        setMessage({ tone: 'error', text: result.error || 'Could not change your password. Please try again.' });
        return;
      }
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      setErrors({});
      setMessage({ tone: 'success', text: 'Your password has been changed. You stay signed in on this device.' });
    } catch {
      setMessage({ tone: 'error', text: 'Network error. Check your connection and try again.' });
    } finally {
      setSaving(false);
    }
  };

  const toggleVisibility = (
    <button
      type="button"
      onClick={() => setShowPw((v) => !v)}
      aria-label={showPw ? 'Hide passwords' : 'Show passwords'}
      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#00AEEF] hover:underline"
    >
      {showPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
      {showPw ? 'Hide passwords' : 'Show passwords'}
    </button>
  );

  return (
    <SettingsSection
      title="Change Password"
      description="For your security, enter your current password before choosing a new one."
      icon={KeyRound}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4 max-w-md">
        <div>
          <label htmlFor="current-password" className={settingsLabelClass}>Current password *</label>
          <input
            id="current-password"
            type={showPw ? 'text' : 'password'}
            autoComplete="current-password"
            value={currentPw}
            onChange={(e) => setCurrentPw(e.target.value)}
            disabled={saving}
            aria-invalid={Boolean(errors.currentPw)}
            className={settingsInputClass}
          />
          {errors.currentPw && <p className="text-xs text-[#ED1C24] mt-1">{errors.currentPw}</p>}
        </div>
        <div>
          <label htmlFor="new-password" className={settingsLabelClass}>New password *</label>
          <input
            id="new-password"
            type={showPw ? 'text' : 'password'}
            autoComplete="new-password"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            disabled={saving}
            placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
            aria-invalid={Boolean(errors.newPw)}
            className={settingsInputClass}
          />
          {errors.newPw && <p className="text-xs text-[#ED1C24] mt-1">{errors.newPw}</p>}
        </div>
        <div>
          <label htmlFor="confirm-password" className={settingsLabelClass}>Confirm new password *</label>
          <input
            id="confirm-password"
            type={showPw ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirmPw}
            onChange={(e) => setConfirmPw(e.target.value)}
            disabled={saving}
            aria-invalid={Boolean(errors.confirmPw)}
            className={settingsInputClass}
          />
          {errors.confirmPw && <p className="text-xs text-[#ED1C24] mt-1">{errors.confirmPw}</p>}
        </div>

        {toggleVisibility}

        {message && <FormMessage tone={message.tone} text={message.text} />}

        <div className="pt-1">
          <button type="submit" disabled={saving} className={settingsPrimaryButtonClass}>
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving ? 'Updating...' : 'Update Password'}
          </button>
        </div>
      </form>
    </SettingsSection>
  );
}
