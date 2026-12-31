'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { LogOut, Eye, EyeOff, AlertCircle } from 'lucide-react';

export function LogoutDialog({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPw, setShowPw] = useState(false);
  const router = useRouter();

  const handleSignOut = async () => {
    if (!password) { setError('Password is required.'); return; }
    setLoading(true);
    setError('');
    try {
      // Get current user's email so we can re-verify the password client-side.
      // This avoids relying on the server route which needs env vars.
      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.email) {
        // No session — just sign out and redirect
        await supabase.auth.signOut();
        router.replace('/login');
        return;
      }

      // Re-authenticate to confirm the password is correct
      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password,
      });
      if (verifyError) {
        setError('Password is incorrect. Please try again.');
        setLoading(false);
        return;
      }

      // Password confirmed — sign out
      await supabase.auth.signOut();
      router.replace('/login');
    } catch {
      setError('Logout failed. Please try again.');
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
      onClick={() => { onClose(); setPassword(''); setError(''); }}>
      <div className="bg-white dark:bg-[#0F2035] rounded-2xl shadow-2xl p-6 max-w-sm w-full" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-red-50 dark:bg-red-900/20 flex items-center justify-center">
            <LogOut className="w-5 h-5 text-[#ED1C24]" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#0B2345] dark:text-white">Confirm Logout</h2>
            <p className="text-sm text-gray-500">Enter your password to confirm.</p>
          </div>
        </div>
        <div className="relative mb-4">
          <input
            type={showPw ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSignOut()}
            placeholder="Your password"
            autoFocus
            className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-3 pr-11 text-sm bg-transparent text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]"
          />
          <button type="button" onClick={() => setShowPw(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
            {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {error && (
          <div className="flex items-center gap-2 text-[#ED1C24] bg-red-50 dark:bg-red-900/20 rounded-xl px-4 py-2.5 text-sm mb-4">
            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}
        <div className="flex gap-3">
          <button onClick={() => { onClose(); setPassword(''); setError(''); }}
            className="flex-1 border border-[#DCE4EC] dark:border-white/10 text-gray-600 dark:text-gray-300 font-medium py-2.5 rounded-xl hover:border-gray-400 transition-all text-sm">
            Cancel
          </button>
          <button onClick={handleSignOut} disabled={loading}
            className="flex-1 bg-[#ED1C24] hover:bg-[#c51519] text-white font-bold py-2.5 rounded-xl transition-all text-sm disabled:opacity-60">
            {loading ? 'Verifying...' : 'Confirm Logout'}
          </button>
        </div>
      </div>
    </div>
  );
}
