import { createClient } from '@supabase/supabase-js';
import { getSupabasePublicConfig } from '../../../../lib/supabase/config';

export async function POST(request: Request) {
  if (request.headers.get('origin') !== 'https://kalifranca.com.br') {
    return new Response(null, { status: 403 });
  }
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    return new Response(null, { status: 415 });
  }

  const raw = await request.text();
  if (Buffer.byteLength(raw) > 4096) return new Response(null, { status: 413 });

  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  const nome = typeof data?.nome === 'string' ? data.nome.trim() : '';
  const email = typeof data?.email === 'string' ? data.email.trim().toLowerCase() : '';
  const celular = typeof data?.celular === 'string' ? data.celular.replace(/\D/g, '') : '';
  if (!nome || [...nome].length > 100 || email.length > 254
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || !/^(?:55)?[1-9]\d9\d{8}$/.test(celular)
      || typeof data.jaFez !== 'boolean') {
    return new Response(null, { status: 422 });
  }

  const config = getSupabasePublicConfig();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!config || !key) return new Response(null, { status: 503 });

  const supabase = createClient(config.url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await supabase.from('nova_eu_quiz_leads').upsert({
    nome, email, celular: '+55' + celular.slice(-11), ja_fez: data.jaFez,
  }, { onConflict: 'nome,email,celular,ja_fez', ignoreDuplicates: true });

  return new Response(null, { status: error ? 503 : 204, headers: { 'Cache-Control': 'no-store' } });
}
