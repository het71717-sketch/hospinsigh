'use client';

import { useState } from 'react';
import { Loader2, UserRound } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  FormMessage,
  SettingsSection,
  settingsInputClass,
  settingsLabelClass,
  settingsPrimaryButtonClass,
  type AccountProfile,
} from './settings-ui';

const PHONE_PATTERN = /^\+?[0-9][0-9\s-]{6,18}$/;

type Message = { tone: 'success' | 'error'; text: string } | null;

export function EditProfileForm({
  profile,
  onSaved,
}: {
  profile: AccountProfile;
  onSaved: (profile: AccountProfile) => void;
}) {
  const [fullName, setFullName] = useState(profile.full_name);
  const [phone, setPhone] = useState(profile.phone ?? '');
  const [designation, setDesignation] = useState(profile.designation ?? '');
  const [errors, setErrors] = useState<{ fullName?: string; phone?: string; designation?: string }>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  const resetToProfile = () => {
    setFullName(profile.full_name);
    setPhone(profile.phone ?? '');
    setDesignation(profile.designation ?? '');
    setErrors({});
    setMessage(null);
  };

  const validate = () => {
    const next: typeof errors = {};
    const name = fullName.trim();
    if (name.length < 2) next.fullName = 'Enter your full name (at least 2 characters).';
    else if (name.length > 100) next.fullName = 'Name must be 100 characters or fewer.';
    if (phone.trim() && !PHONE_PATTERN.test(phone.trim())) {
      next.phone = 'Enter a valid phone number (digits, spaces or dashes, optional leading +).';
    }
    if (designation.trim().length > 100) next.designation = 'Designation must be 100 characters or fewer.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (!validate()) return;

    setSaving(true);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .update({
          full_name: fullName.trim(),
          phone: phone.trim() || null,
          designation: designation.trim() || null,
        })
        .eq('id', profile.id)
        .select('id,email,full_name,phone,designation,role')
        .maybeSingle();

      if (error) {
        setMessage({ tone: 'error', text: 'Could not save your profile. Please try again.' });
        return;
      }
      if (!data) {
        setMessage({ tone: 'error', text: 'Your profile could not be updated. Please sign in again.' });
        return;
      }
      onSaved(data as AccountProfile);
      window.dispatchEvent(new Event('avron-profile-updated'));
      setMessage({ tone: 'success', text: 'Your profile has been updated.' });
    } catch {
      setMessage({ tone: 'error', text: 'Network error. Check your connection and try again.' });
    } finally {
      setSaving(false);
    }
  };

  const unchanged =
    fullName.trim() === profile.full_name &&
    (phone.trim() || null) === (profile.phone ?? null) &&
    (designation.trim() || null) === (profile.designation ?? null);

  return (
    <SettingsSection
      title="Edit Profile"
      description="Update your name and contact details. Your role and access are managed by an administrator."
      icon={UserRound}
    >
      <form onSubmit={handleSave} noValidate className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="profile-name" className={settingsLabelClass}>Full name *</label>
            <input
              id="profile-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={saving}
              aria-invalid={Boolean(errors.fullName)}
              className={settingsInputClass}
            />
            {errors.fullName && <p className="text-xs text-[#ED1C24] mt-1">{errors.fullName}</p>}
          </div>
          <div>
            <label htmlFor="profile-phone" className={settingsLabelClass}>Phone number</label>
            <input
              id="profile-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={saving}
              placeholder="+91 98765 43210"
              aria-invalid={Boolean(errors.phone)}
              className={settingsInputClass}
            />
            {errors.phone && <p className="text-xs text-[#ED1C24] mt-1">{errors.phone}</p>}
          </div>
          <div>
            <label htmlFor="profile-designation" className={settingsLabelClass}>Designation</label>
            <input
              id="profile-designation"
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              disabled={saving}
              aria-invalid={Boolean(errors.designation)}
              className={settingsInputClass}
            />
            {errors.designation && <p className="text-xs text-[#ED1C24] mt-1">{errors.designation}</p>}
          </div>
          <div>
            <span className={settingsLabelClass}>Email</span>
            <div className="text-sm text-gray-500 dark:text-gray-400 bg-[#F5F7FA] dark:bg-white/5 rounded-xl px-4 py-2.5 break-all">{profile.email}</div>
          </div>
          <div>
            <span className={settingsLabelClass}>Role</span>
            <div className="text-sm text-gray-500 dark:text-gray-400 bg-[#F5F7FA] dark:bg-white/5 rounded-xl px-4 py-2.5 capitalize">{profile.role}</div>
          </div>
        </div>

        {message && <FormMessage tone={message.tone} text={message.text} />}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={resetToProfile}
            disabled={saving || unchanged}
            className="border border-[#DCE4EC] dark:border-white/10 text-gray-600 dark:text-gray-300 font-medium px-5 py-2.5 rounded-xl hover:border-gray-400 transition-all text-sm disabled:opacity-50"
          >
            Cancel
          </button>
          <button type="submit" disabled={saving || unchanged} className={settingsPrimaryButtonClass}>
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </SettingsSection>
  );
}
