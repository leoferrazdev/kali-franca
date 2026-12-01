import { parseArgs } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { sendNovaEuPurchaseEmail } from '../lib/nova-eu-purchase-email.ts';
import {
  DEFAULT_MEMBERS_APP_URL,
  NOVA_EU_PRODUCT_NAMES,
  provisionNovaEuOrder,
} from '../lib/nova-eu-provisioning.ts';

function printHelp() {
  console.log(`Uso:
  node --experimental-strip-types apps/kali-franca-membros/scripts/provision-nova-eu-order.mjs \\
    --order-id <id> --slug <slug> --email <email> [opções]

Opções obrigatórias:
  --order-id   ID do pedido na Kiwify (UUID ou código do pedido)
  --slug       Produto: ${Object.keys(NOVA_EU_PRODUCT_NAMES).join(' | ')}
  --email      E-mail da cliente usado na compra

Opções adicionais:
  --order-ref  Código curto da venda na Kiwify (ex.: BwogB80)
  --name       Nome completo da cliente
  --phone      Telefone / celular da cliente
  --cpf        CPF da cliente
  --app-url    URL base da área de membros (padrão: ${DEFAULT_MEMBERS_APP_URL})
  --skip-email Provisiona usuário e pedido no Supabase sem enviar SMTP; exibe o link no stdout
  --help       Exibe esta ajuda

Variáveis de ambiente necessárias:
  NEXT_PUBLIC_SUPABASE_URL
  SUPABASE_SERVICE_ROLE_KEY
  SMTP_HOST, SMTP_USER, SMTP_PASSWORD (obrigatórias quando --skip-email não é usado)`);
}

function isValidSlug(value) {
  return Object.prototype.hasOwnProperty.call(NOVA_EU_PRODUCT_NAMES, value);
}

async function main() {
  const { values } = parseArgs({
    options: {
      'order-id': { type: 'string' },
      'order-ref': { type: 'string' },
      slug: { type: 'string' },
      email: { type: 'string' },
      name: { type: 'string' },
      phone: { type: 'string' },
      cpf: { type: 'string' },
      'app-url': { type: 'string' },
      'skip-email': { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
    strict: true,
  });

  if (values.help) {
    printHelp();
    return;
  }

  const orderId = values['order-id']?.trim() ?? '';
  const orderRef = values['order-ref']?.trim();
  const slug = values.slug?.trim() ?? '';
  const email = values.email?.trim().toLowerCase() ?? '';
  const skipEmail = Boolean(values['skip-email']);
  const appUrl = values['app-url']?.trim() || process.env.MEMBERS_APP_URL || DEFAULT_MEMBERS_APP_URL;

  if (!orderId || orderId.length > 128) {
    throw new Error('Informe um --order-id válido.');
  }
  if (!isValidSlug(slug)) {
    throw new Error(`--slug inválido. Use um de: ${Object.keys(NOVA_EU_PRODUCT_NAMES).join(', ')}.`);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Informe um --email válido.');
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) {
    throw new Error('Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente.');
  }

  if (!skipEmail) {
    const { SMTP_HOST, SMTP_USER, SMTP_PASSWORD } = process.env;
    if (!SMTP_HOST?.trim() || !SMTP_USER?.trim() || !SMTP_PASSWORD?.trim()) {
      throw new Error('Defina SMTP_HOST, SMTP_USER e SMTP_PASSWORD ou use --skip-email.');
    }
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const result = await provisionNovaEuOrder(
    {
      supabase,
      sendEmail: sendNovaEuPurchaseEmail,
      appUrl,
    },
    {
      orderId,
      orderRef,
      email,
      slug,
      revoked: false,
      buyerName: values.name?.trim(),
      buyerPhone: values.phone?.trim(),
      buyerCpf: values.cpf?.trim(),
      skipEmail,
    },
  );

  const summary = {
    status: result.status,
    orderId,
    orderRef: orderRef ?? null,
    slug,
    userId: 'userId' in result ? result.userId : null,
    mode: 'mode' in result ? result.mode : null,
    messageId: 'messageId' in result ? result.messageId : null,
    ...(skipEmail && 'actionUrl' in result ? { actionUrl: result.actionUrl } : {}),
  };

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
