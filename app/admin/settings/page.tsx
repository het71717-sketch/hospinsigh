'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { AccountProfile } from '@/components/settings/settings-ui';
import { EditProfileForm } from '@/components/settings/edit-profile-form';
import { ChangePasswordForm } from '@/components/settings/change-password-form';
import { CloseAccountForm } from '@/components/settings/close-account-form';
import { SystemSettingsSection } from '@/components/settings/system-settings-section';

export default function SettingsPage() {
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
          if (!cancelled) setLoadError('Your session has expired. Please sign in again.');
          return;
        }
        const { data, error } = await supabase
          .from('profiles')
          .select('id,email,full_name,phone,designation,role')
          .eq('id', session.user.id)
          .maybeSingle();
        if (cancelled) return;
        if (error || !data) {
          setLoadError('Your account details could not be loaded. Please refresh the page.');
          return;
        }
        setProfile(data as AccountProfile);
      } catch {
        if (!cancelled) setLoadError('Network error while loading your account. Please refresh the page.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">Settings</h1>
        <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">Manage your account and security</p>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading your account...
        </div>
      )}

      {loadError && (
        <div role="alert" className="flex items-start gap-2 bg-red-50 dark:bg-red-900/20 text-[#ED1C24] rounded-xl px-4 py-3 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> {loadError}
        </div>
      )}

      {profile && (
        <>
          <EditProfileForm profile={profile} onSaved={setProfile} />
          <ChangePasswordForm />
          <CloseAccountForm />
          {profile.role === 'admin' && (
            <>
              <h2 className="pt-2 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">System settings</h2>
              <SystemSettingsSection />
            </>
          )}
        </>
      )}
    </div>
  );
}
