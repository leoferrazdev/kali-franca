'use client';

import { useState, type FormEvent } from 'react';
import { AuthShell } from '../components/AuthShell';
import { FormField } from '../components/FormField';
import { PrimaryButton } from '../components/PrimaryButton';
import { InlineFeedback } from '../components/InlineFeedback';
import { createSupabaseBrowserClient } from '../../lib/supabase/browser';

export default function ResetPasswordPage() {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirmation) {
      setNotice('As senhas precisam ser iguais.');
      return;
    }
    setPending(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: { user }, error: sessionError } = await supabase.auth.getUser();
      if (sessionError || !user) {
        setNotice('O link expirou ou é inválido. Volte ao login e solicite outro link.');
        return;
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setSaved(true);
      setPassword('');
      setConfirmation('');
      setNotice('Sua nova senha foi salva.');
    } catch {
      setNotice('Não foi possível salvar a senha. Tente novamente ou solicite outro link.');
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell>
      <div className="auth-panel">
        <div className="auth-panel__intro">
          <h2>Crie sua nova senha</h2>
          <p>Escolha uma senha com pelo menos 8 caracteres.</p>
        </div>
        {!saved && (
          <form className="auth-form" onSubmit={submit}>
            <FormField id="new-password" label="Nova senha" type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} required minLength={8} />
            <FormField id="confirm-password" label="Repita a nova senha" type="password" autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} required minLength={8} />
            <PrimaryButton type="submit" disabled={pending}>{pending ? 'Salvando…' : 'Salvar nova senha'}</PrimaryButton>
          </form>
        )}
        {notice && <InlineFeedback>{notice}</InlineFeedback>}
        <p><a href={saved ? '/membros/nova-eu/' : '/login/'}>{saved ? 'Acessar meus materiais' : 'Voltar ao login'}</a></p>
      </div>
    </AuthShell>
  );
}
