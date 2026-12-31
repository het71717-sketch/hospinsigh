'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { AvronLogo } from '@/components/avron-logo';

export default function Home() {
  const router = useRouter();
  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { router.replace('/login'); return; }
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
      router.replace(profile?.role === 'admin' ? '/admin' : '/tablet');
    })();
  }, [router]);
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F5F7FA]">
      <div className="flex flex-col items-center gap-4">
        <AvronLogo variant="full" size="md" />
        <div className="text-[#00AEEF] animate-pulse text-sm font-medium">Loading...</div>
      </div>
    </div>
  );
}