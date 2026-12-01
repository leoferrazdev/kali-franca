'use client';

import { useRouter } from 'next/navigation';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { FormField } from './FormField';
import { InlineFeedback } from './InlineFeedback';
import { LoadingState } from './LoadingState';
import { PrimaryButton } from './PrimaryButton';
import { createSupabaseBrowserClient } from '../../lib/supabase/browser';

export type AuthMode = 'login' | 'signup';

type AuthPanelProps = {
  mode: AuthMode;
};

export function AuthPanel({ mode }: AuthPanelProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const requestedDestination = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('next') : null;
  const destination = requestedDestination === '/membros/nova-eu/' || requestedDestination === '/membros/nova-eu'
    ? '/membros/nova-eu/'
    : '/membros/';
  const isSignup = mode === 'signup';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice('');
    setPending(true);

    try {
      const supabase = createSupabaseBrowserClient();

      if (isSignup) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName.trim() },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${destination}`,
          },
        });

        if (error) throw error;

        if (data.session) {
          router.replace(destination);
          router.refresh();
          return;
        }

        setNotice('Verifique sua caixa de entrada e o spam. Confirme seu e-mail pelo link recebido para entrar na biblioteca.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });

        if (error) throw error;

        router.replace(destination);
        router.refresh();
      }
    } catch (cause) {
      if (cause instanceof Error && cause.message === 'Configuração do Supabase ausente.') {
        setNotice('Acesso em preparação: a autenticação ainda não foi configurada neste ambiente.');
      } else if (isSignup) {
        setNotice('Não foi possível iniciar o cadastro. Revise os dados e tente novamente.');
      } else {
        setNotice('E-mail ou senha não reconhecidos.');
      }
    } finally {
      setPending(false);
    }
  }

  async function handleRecovery() {
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setNotice('Preencha seu e-mail acima para receber o link de recuperação.');
      return;
    }
    setPending(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/callback?next=/redefinir-senha/`,
      });
      if (error) throw error;
      setNotice('Se houver uma conta com esse e-mail, você receberá um link para criar uma nova senha. Confira também o spam.');
    } catch {
      setNotice('Não foi possível solicitar o link agora. Tente novamente em alguns instantes.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="auth-panel">
      <div className="auth-panel__intro">
        <p className="eyebrow">{isSignup ? 'Primeiro passo' : 'Bem-vinda(o) de volta'}</p>
        <h2>{isSignup ? 'Crie seu acesso.' : 'Entre na sua jornada.'}</h2>
        <p>{isSignup ? 'Use o mesmo e-mail informado na compra e escolha sua senha.' : 'Seu espaço de conteúdos e práticas começa aqui.'}</p>
      </div>

      <form className="auth-form" onSubmit={handleSubmit}>
        {isSignup ? <FormField id="member-name" label="Como podemos chamar você?" placeholder="Seu nome" autoComplete="name" value={fullName} onChange={(event: ChangeEvent<HTMLInputElement>) => setFullName(event.target.value)} required /> : null}
        <FormField id="member-email" label="E-mail" type="email" placeholder="voce@exemplo.com" autoComplete="email" value={email} onChange={(event: ChangeEvent<HTMLInputElement>) => setEmail(event.target.value)} required />
        <FormField id="member-password" label="Senha" type="password" placeholder="Sua senha" autoComplete={isSignup ? 'new-password' : 'current-password'} value={password} onChange={(event: ChangeEvent<HTMLInputElement>) => setPassword(event.target.value)} required minLength={8} />
        <PrimaryButton type="submit" disabled={pending}>{pending ? <LoadingState label={isSignup ? 'Criando cadastro' : 'Entrando'} /> : (isSignup ? 'Criar meu acesso' : 'Acessar espaço')}</PrimaryButton>
      </form>

      {notice ? <InlineFeedback>{notice}</InlineFeedback> : null}

      <div className="auth-panel__links">
        {isSignup ? (
          <p>Já possui acesso? <a href="/login/">Entrar</a></p>
        ) : (
          <>
            <p>Primeiro acesso? <a href={`/cadastro/?next=${encodeURIComponent(destination)}`}>Criar cadastro</a></p>
            <button className="text-link" type="button" disabled={pending} onClick={handleRecovery}>Esqueci minha senha</button>
          </>
        )}
      </div>

      <p className="auth-panel__disclaimer">Seus materiais ficam disponíveis após a confirmação do pagamento, vinculados ao e-mail usado na compra.</p>
    </div>
  );
}
