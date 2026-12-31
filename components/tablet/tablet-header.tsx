'use client';

import { useRouter } from 'next/navigation';
import { AvronLogo } from '@/components/avron-logo';
import type { TabletTr } from './types';

export function TabletHeader({ tr }: { tr: TabletTr }) {
  const router = useRouter();
  return (
    <div className="flex items-center justify-between px-4 sm:px-8 py-4 bg-white dark:bg-[#0B1929] border-b border-[#DCE4EC] dark:border-[#1E3A5F] shrink-0">
      <AvronLogo variant="full" size="sm" />
      <button onClick={() => router.push('/tablet')} className="text-gray-400 hover:text-[#ED1C24] dark:text-gray-500 dark:hover:text-[#ED1C24] text-sm font-medium">
        {tr.cancel}
      </button>
    </div>
  );
}
