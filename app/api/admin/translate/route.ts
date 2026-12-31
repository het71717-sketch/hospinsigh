import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return fail('Please sign in again.', 401);
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  const { data: { user } } = await supabase.auth.getUser(token);
  if (!user) return fail('Please sign in again.', 401);

  const url = process.env.TRANSLATE_SCRIPT_URL, secret = process.env.TRANSLATE_SCRIPT_SECRET;
  if (!url || !secret) return fail('Translator is not configured on the server.', 503);

  try {
    const { text, targetLang } = await request.json() as { text?: string; targetLang?: string };
    if (!text?.trim() || text.length > 2000 || !['gu', 'hi'].includes(targetLang ?? '')) return fail('Invalid request.', 400);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, text, target: targetLang }),
      cache: 'no-store',
    });
    const data = await res.json() as { translated?: string; error?: string };
    if (!data.translated) return fail(data.error || 'Translation failed.', 502);
    return NextResponse.json({ translated: data.translated });
  } catch (cause) {
    console.error('translate failed', cause);
    return fail('Translation failed. Please type the text manually.', 502);
  }
}
