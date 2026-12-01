import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '../../../lib/supabase/server';

const allowedOtpTypes = ['invite', 'recovery', 'magiclink', 'signup', 'email'] as const;
type AllowedOtpType = (typeof allowedOtpTypes)[number];

function isAllowedOtpType(value: string | null): value is AllowedOtpType {
  return value !== null && (allowedOtpTypes as readonly string[]).includes(value);
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const next = requestUrl.searchParams.get('next');
  const allowedDestinations = ['/redefinir-senha/', '/membros/nova-eu/'];
  const destination = allowedDestinations.includes(next ?? '') ? next! : '/membros/';
  const code = requestUrl.searchParams.get('code');
  const tokenHash = requestUrl.searchParams.get('token_hash');
  const otpType = requestUrl.searchParams.get('type');

  if (code || (tokenHash && isAllowedOtpType(otpType))) {
    try {
      const supabase = await createSupabaseServerClient();
      const { error } = code
        ? await supabase.auth.exchangeCodeForSession(code)
        : await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: otpType as AllowedOtpType });

      if (!error) {
        return NextResponse.redirect(new URL(destination, requestUrl.origin));
      }
    } catch {
      // O estado de configuração é reportado na tela de acesso, sem expor detalhes internos.
    }
  }

  const loginUrl = new URL('/login/', requestUrl.origin);
  loginUrl.searchParams.set('auth', 'callback-error');
  if (destination === '/membros/nova-eu/') loginUrl.searchParams.set('next', destination);
  return NextResponse.redirect(loginUrl);
}
