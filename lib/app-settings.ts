'use client';

import { supabase } from '@/lib/supabase';

export type SettingsMap = Record<string, string>;

/**
 * Fetch app_settings rows for the given keys.
 * Returns an empty object on any error (never throws).
 */
export async function getSettings(keys: string[]): Promise<SettingsMap> {
  if (keys.length === 0) return {};
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('key,value')
      .in('key', keys);
    if (error || !data) return {};
    const map: SettingsMap = {};
    for (const row of data) {
      map[row.key] = row.value;
    }
    return map;
  } catch {
    return {};
  }
}

/**
 * Upsert app_settings rows and return success/failure.
 */
export async function saveSettings(
  rows: { key: string; value: string }[],
  userId: string,
): Promise<boolean> {
  try {
    const payload = rows.map((r) => ({
      key: r.key,
      value: r.value,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    }));
    const { error } = await supabase
      .from('app_settings')
      .upsert(payload, { onConflict: 'key' });
    return !error;
  } catch {
    return false;
  }
}

export const DEFAULT_SETTINGS: SettingsMap = {
  hospital_name: 'Avron Hospital',
  tablet_idle_timeout_minutes: '10',
  default_language: 'en',
  data_retention_days: '365',
  report_footer_text: 'This document contains confidential patient information.',
};
