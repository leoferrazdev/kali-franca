import nodemailer from 'nodemailer';

export type NovaEuPurchaseEmailInput = {
  email: string;
  product: string;
  buyerName?: string;
  mode: 'setup' | 'existing';
  actionUrl: string;
  membersUrl?: string;
};

const DEFAULT_MEMBERS_URL = 'https://membros.kalifranca.com.br/membros/nova-eu/';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getFirstName(buyerName?: string): string {
  const trimmed = buyerName?.trim();
  if (!trimmed) return '';
  const first = trimmed.split(/\s+/)[0] ?? '';
  return first;
}

export function buildNovaEuPurchaseEmail(input: NovaEuPurchaseEmailInput): {
  subject: string;
  text: string;
  html: string;
} {
  const firstName = getFirstName(input.buyerName);
  const greeting = firstName ? `Olá, ${firstName}! Obrigada pela sua compra!` : 'Obrigada pela sua compra!';
  const membersUrl = input.membersUrl || DEFAULT_MEMBERS_URL;
  const loginUrl = new URL('/login/', membersUrl).toString();
  const safeGreeting = escapeHtml(greeting);
  const safeProduct = escapeHtml(input.product);
  const safeEmail = escapeHtml(input.email);
  const safeActionUrl = escapeHtml(input.actionUrl);
  const safeLoginUrl = escapeHtml(loginUrl);
  const safeMembersUrl = escapeHtml(membersUrl);

  if (input.mode === 'setup') {
    const subject = 'Sua compra foi confirmada — crie sua senha e acesse o Nova Eu';
    const ctaLabel = 'Criar minha senha e acessar';
    const text = [
      greeting,
      '',
      `Seu acesso a ${input.product} foi liberado.`,
      '',
      `${ctaLabel}: ${input.actionUrl}`,
      '',
      'Como acessar:',
      `1. Clique no link acima para definir sua senha e entrar na sua área de membros (e-mail de acesso: ${input.email}).`,
      '2. Após salvar sua senha, localize seu produto e comece pela seção Comece aqui.',
      `3. Se o link expirar antes do primeiro acesso, entre em ${loginUrl}, clique em "Esqueci minha senha" e informe o e-mail ${input.email} para gerar um novo link.`,
      '',
      'Precisa de ajuda? Responda a este e-mail.',
      '',
      'Com carinho,',
      'Kalì Franca',
    ].join('\n');

    const html = `<div lang="pt-BR" style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#442c39;line-height:1.7"><h1>${safeGreeting}</h1><p>Seu acesso a <strong>${safeProduct}</strong> foi liberado.</p><p><a href="${safeActionUrl}" style="display:inline-block;padding:16px 24px;background:#76465f;color:white;border-radius:10px;text-decoration:none;font-weight:bold">${ctaLabel}</a></p><h2>Como acessar</h2><p>Clique no botão acima para criar sua senha e acessar sua jornada. Seu e-mail de acesso é <strong>${safeEmail}</strong>.</p><p>Ao entrar, localize seu produto e comece pela seção <strong>Comece aqui</strong>.</p><p>Se o botão não abrir, acesse: <a href="${safeActionUrl}">${safeActionUrl}</a></p><p>Se o link expirar, acesse <a href="${safeLoginUrl}">${safeLoginUrl}</a>, clique em <strong>Esqueci minha senha</strong> e informe o e-mail usado na compra.</p><p>Precisa de ajuda? Responda a este e-mail.</p><p>Com carinho,<br>Kalì Franca</p></div>`;

    return { subject, text, html };
  }

  const subject = 'Sua compra foi confirmada — acesse sua jornada Nova Eu';
  const ctaLabel = 'Acessar minha Área de Membros Nova Eu';
  const text = [
    greeting,
    '',
    `Seu acesso a ${input.product} foi liberado.`,
    '',
    `${ctaLabel}: ${input.actionUrl}`,
    '',
    `Entre com o mesmo e-mail usado na compra (${input.email}) e sua senha já cadastrada.`,
    'Se não se lembrar da senha, use a opção "Esqueci minha senha" na tela de entrada.',
    '',
    'Ao entrar, localize seu produto e comece pela seção Comece aqui.',
    '',
    'Precisa de ajuda? Responda a este e-mail.',
    '',
    'Com carinho,',
    'Kalì Franca',
  ].join('\n');

  const html = `<div lang="pt-BR" style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#442c39;line-height:1.7"><h1>${safeGreeting}</h1><p>Seu acesso a <strong>${safeProduct}</strong> foi liberado.</p><p><a href="${safeActionUrl}" style="display:inline-block;padding:16px 24px;background:#76465f;color:white;border-radius:10px;text-decoration:none;font-weight:bold">${ctaLabel}</a></p><h2>Como acessar</h2><p>Entre com o e-mail usado na compra (<strong>${safeEmail}</strong>) e sua senha já cadastrada. Se não se lembrar dela, use a opção <strong>Esqueci minha senha</strong> na tela de entrada.</p><p>Ao entrar, localize seu produto e comece pela seção <strong>Comece aqui</strong>.</p><p>Se o botão não abrir, acesse: <a href="${safeActionUrl}">${safeActionUrl}</a></p><p>Caso prefira ir direto para a biblioteca: <a href="${safeMembersUrl}">${safeMembersUrl}</a></p><p>Precisa de ajuda? Responda a este e-mail.</p><p>Com carinho,<br>Kalì Franca</p></div>`;

  return { subject, text, html };
}

export async function sendNovaEuPurchaseEmail(input: NovaEuPurchaseEmailInput): Promise<string> {
  const { SMTP_HOST, SMTP_USER, SMTP_PASSWORD } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASSWORD) throw new Error('SMTP não configurado');
  const port = Number(process.env.SMTP_PORT || 465);
  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    connectionTimeout: 10000,
    socketTimeout: 20000,
  });

  const { subject, text, html } = buildNovaEuPurchaseEmail(input);
  const result = await transport.sendMail({
    from: 'Kalì Franca <contato@kalifranca.com.br>',
    replyTo: 'contato@kalifranca.com.br',
    to: input.email,
    subject,
    text,
    html,
  });
  if (!result.accepted.length) throw new Error('Envio não aceito');
  return result.messageId;
}
