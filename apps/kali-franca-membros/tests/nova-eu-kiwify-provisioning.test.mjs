import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildNovaEuPurchaseEmail,
} from '../lib/nova-eu-purchase-email.ts';
import {
  extractKiwifyCustomer,
  provisionNovaEuOrder,
} from '../lib/nova-eu-provisioning.ts';

const root = resolve(import.meta.dirname, '..');
const repoRoot = resolve(root, '..', '..');
const readApp = (...segments) => readFileSync(resolve(root, ...segments), 'utf8');
const readMigration = (name) => readFileSync(resolve(repoRoot, 'supabase', 'migrations', name), 'utf8');

function createFakeSupabase(initial = {}) {
  const orders = new Map(initial.orders ?? []);
  const emailClaims = new Map(initial.emailClaims ?? []);
  const usersByEmail = new Map(initial.usersByEmail ?? []);
  const rpcCalls = [];
  const generateLinkCalls = [];
  const updateUserCalls = [];
  let userSeq = 1;

  const supabase = {
    async rpc(fn, args) {
      rpcCalls.push({ fn, args });
      if (fn !== 'record_nova_eu_order') {
        return { error: { message: `Unknown RPC ${fn}` } };
      }
      const orderId = String(args.p_order_id);
      const email = String(args.p_email).trim().toLowerCase();
      const slug = String(args.p_slug);
      const revoked = Boolean(args.p_revoked);
      const existing = orders.get(orderId);
      if (!existing) {
        orders.set(orderId, {
          order_id: orderId,
          order_ref: args.p_order_ref ?? null,
          buyer_email: email,
          product_slug: slug,
          revoked,
          buyer_name: args.p_buyer_name ?? null,
          buyer_phone: args.p_buyer_phone ?? null,
          buyer_cpf: args.p_buyer_cpf ? String(args.p_buyer_cpf).replace(/\D/g, '') : null,
          buyer_user_id: args.p_buyer_user_id ?? null,
        });
      } else if (existing.product_slug === slug && existing.buyer_email === email) {
        existing.revoked = existing.revoked || revoked;
        existing.order_ref = args.p_order_ref ?? existing.order_ref;
        existing.buyer_name = args.p_buyer_name ?? existing.buyer_name;
        existing.buyer_phone = args.p_buyer_phone ?? existing.buyer_phone;
        existing.buyer_cpf = args.p_buyer_cpf
          ? String(args.p_buyer_cpf).replace(/\D/g, '')
          : existing.buyer_cpf;
        existing.buyer_user_id = args.p_buyer_user_id ?? existing.buyer_user_id;
      }
      return { error: null };
    },
    from(table) {
      return {
        select() {
          return {
            eq(column, value) {
              return {
                async single() {
                  if (table === 'nova_eu_orders' && column === 'order_id') {
                    const row = orders.get(value) ?? null;
                    return { data: row ? { ...row } : null, error: row ? null : { message: 'not found' } };
                  }
                  return { data: null, error: { message: 'unsupported' } };
                },
              };
            },
          };
        },
        async insert(values) {
          if (table === 'nova_eu_purchase_emails') {
            const key = String(values.order_id);
            if (emailClaims.has(key)) {
              return { error: { code: '23505', message: 'duplicate key value' } };
            }
            emailClaims.set(key, { ...values });
            return { error: null };
          }
          return { error: { message: 'unsupported' } };
        },
        update(values) {
          return {
            eq(column1, value1) {
              const executeSingleEq = async () => {
                if (table === 'nova_eu_purchase_emails' && column1 === 'order_id') {
                  const row = emailClaims.get(value1);
                  if (row) Object.assign(row, values);
                  return { error: null };
                }
                return { error: { message: 'unsupported' } };
              };

              return {
                then(resolve, reject) {
                  return executeSingleEq().then(resolve, reject);
                },
                eq(column2, value2) {
                  return {
                    async select() {
                      if (table === 'nova_eu_purchase_emails' && column1 === 'order_id' && column2 === 'state') {
                        const row = emailClaims.get(value1);
                        if (row && row.state === value2) {
                          Object.assign(row, values);
                          return { data: [{ order_id: value1 }], error: null };
                        }
                        return { data: [], error: null };
                      }
                      return { data: null, error: { message: 'unsupported' } };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
    auth: {
      admin: {
        async generateLink(params) {
          generateLinkCalls.push(params);
          const email = params.email.toLowerCase();
          const existing = usersByEmail.get(email);

          if (params.type === 'invite') {
            if (existing) {
              return {
                data: { properties: null, user: null },
                error: { code: 'email_exists', status: 422, message: 'A user with this email address has already been registered' },
              };
            }
            const created = {
              id: `user-${userSeq++}`,
              email,
              last_sign_in_at: null,
              user_metadata: { ...(params.options?.data ?? {}) },
            };
            usersByEmail.set(email, created);
            return {
              data: {
                properties: {
                  hashed_token: `hash-invite-${created.id}`,
                  verification_type: 'invite',
                },
                user: { ...created },
              },
              error: null,
            };
          }

          if (!existing) {
            return {
              data: { properties: null, user: null },
              error: { status: 404, message: 'User not found' },
            };
          }

          return {
            data: {
              properties: {
                hashed_token: `hash-recovery-${existing.id}`,
                verification_type: 'recovery',
              },
              user: { ...existing, user_metadata: { ...existing.user_metadata } },
            },
            error: null,
          };
        },
        async updateUserById(uid, attributes) {
          updateUserCalls.push({ uid, attributes });
          for (const user of usersByEmail.values()) {
            if (user.id === uid) {
              user.user_metadata = { ...(attributes.user_metadata ?? {}) };
              return { error: null };
            }
          }
          return { error: { message: 'User not found' } };
        },
      },
    },
  };

  return {
    supabase,
    orders,
    emailClaims,
    usersByEmail,
    rpcCalls,
    generateLinkCalls,
    updateUserCalls,
  };
}

test('extractKiwifyCustomer extrai nome, e-mail, celular, CPF e order_ref com fallbacks', () => {
  const standard = extractKiwifyCustomer({
    order_ref: 'REF99',
    Customer: {
      full_name: 'Maria Clara Souza',
      email: 'Maria.Clara@Exemplo.com ',
      mobile: '+5511999998888',
      CPF: '123.456.789-01',
    },
  });
  assert.deepEqual(standard, {
    email: 'maria.clara@exemplo.com',
    name: 'Maria Clara Souza',
    phone: '+5511999998888',
    cpf: '123.456.789-01',
    orderRef: 'REF99',
  });

  const fallback = extractKiwifyCustomer({
    Customer: {
      first_name: 'Ana',
      email: 'ana@exemplo.com',
      phone: '+5521988887777',
      document: '98765432100',
    },
  });
  assert.deepEqual(fallback, {
    email: 'ana@exemplo.com',
    name: 'Ana',
    phone: '+5521988887777',
    cpf: '98765432100',
    orderRef: undefined,
  });
});

test('buildNovaEuPurchaseEmail gera templates seguros para setup e usuário existente', () => {
  const setup = buildNovaEuPurchaseEmail({
    email: 'maria@exemplo.com',
    product: 'Diário Nova Eu | Abundância e Fluxo Financeiro',
    buyerName: 'Maria <Script>',
    mode: 'setup',
    actionUrl: 'https://membros.kalifranca.com.br/auth/callback?token_hash=abc&type=invite&next=%2Fredefinir-senha%2F',
  });

  assert.match(setup.subject, /crie sua senha/i);
  assert.match(setup.html, /Olá, Maria!/);
  assert.doesNotMatch(setup.html, /<Script>/);
  assert.match(setup.html, /Criar minha senha e acessar/);
  assert.match(setup.html, /token_hash=abc/);
  assert.match(setup.text, /Esqueci minha senha/);

  const existing = buildNovaEuPurchaseEmail({
    email: 'maria@exemplo.com',
    product: 'Diário Nova Eu | Abundância e Fluxo Financeiro',
    mode: 'existing',
    actionUrl: 'https://membros.kalifranca.com.br/membros/nova-eu/',
  });

  assert.match(existing.subject, /acesse sua jornada Nova Eu/i);
  assert.match(existing.html, /Acessar minha Área de Membros Nova Eu/);
  assert.match(existing.text, /senha já cadastrada/);
});

test('provisionNovaEuOrder cria usuário, vincula pedido e envia e-mail de criação de senha na primeira compra', async () => {
  const fake = createFakeSupabase();
  const sentEmails = [];

  const result = await provisionNovaEuOrder(
    {
      supabase: fake.supabase,
      sendEmail: async (payload) => {
        sentEmails.push(payload);
        return '<msg-1@kalifranca>';
      },
      appUrl: 'https://membros.kalifranca.com.br/',
    },
    {
      orderId: 'uuid-order-1',
      orderRef: 'REF001',
      email: 'compradora@exemplo.com',
      slug: 'abundancia',
      revoked: false,
      buyerName: 'Maria Clara',
      buyerPhone: '+5511999998888',
      buyerCpf: '123.456.789-01',
    },
  );

  assert.equal(result.status, 'sent');
  assert.equal(result.mode, 'setup');
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].mode, 'setup');
  assert.equal(
    sentEmails[0].actionUrl,
    'https://membros.kalifranca.com.br/auth/callback?token_hash=hash-invite-user-1&type=invite&next=%2Fredefinir-senha%2F',
  );

  const savedOrder = fake.orders.get('uuid-order-1');
  assert.equal(savedOrder.order_ref, 'REF001');
  assert.equal(savedOrder.buyer_name, 'Maria Clara');
  assert.equal(savedOrder.buyer_phone, '+5511999998888');
  assert.equal(savedOrder.buyer_cpf, '12345678901');
  assert.equal(savedOrder.buyer_user_id, 'user-1');

  const claim = fake.emailClaims.get('uuid-order-1');
  assert.equal(claim.state, 'sent');
  assert.equal(claim.message_id, '<msg-1@kalifranca>');
});

test('provisionNovaEuOrder retoma envio após falha de SMTP para usuário já criado sem login prévio', async () => {
  const fake = createFakeSupabase({
    orders: [
      [
        'uuid-order-2',
        {
          order_id: 'uuid-order-2',
          order_ref: null,
          buyer_email: 'pendente@exemplo.com',
          product_slug: 'abundancia',
          revoked: false,
          buyer_name: null,
          buyer_phone: null,
          buyer_cpf: null,
          buyer_user_id: null,
        },
      ],
    ],
    emailClaims: [['uuid-order-2', { order_id: 'uuid-order-2', state: 'failed' }]],
    usersByEmail: [
      [
        'pendente@exemplo.com',
        {
          id: 'user-existing-pending',
          email: 'pendente@exemplo.com',
          last_sign_in_at: null,
          user_metadata: { full_name: 'Maria Clara' },
        },
      ],
    ],
  });

  const sentEmails = [];
  const result = await provisionNovaEuOrder(
    {
      supabase: fake.supabase,
      sendEmail: async (payload) => {
        sentEmails.push(payload);
        return '<msg-retry@kalifranca>';
      },
    },
    {
      orderId: 'uuid-order-2',
      orderRef: 'REF002',
      email: 'pendente@exemplo.com',
      slug: 'abundancia',
      revoked: false,
      buyerName: 'Outro Nome Que Nao Sobrescreve',
      buyerPhone: '+5542999990000',
      buyerCpf: '095.447.779-03',
    },
  );

  assert.equal(result.status, 'sent');
  assert.equal(result.mode, 'setup');
  assert.equal(fake.updateUserCalls.length, 1);
  assert.deepEqual(fake.updateUserCalls[0].attributes.user_metadata, {
    full_name: 'Maria Clara',
    source: 'kiwify',
    kiwify_order_id: 'uuid-order-2',
    phone: '+5542999990000',
    cpf: '09544777903',
    kiwify_order_ref: 'REF002',
  });
  assert.match(sentEmails[0].actionUrl, /token_hash=hash-recovery-user-existing-pending&type=recovery/);
  assert.equal(fake.emailClaims.get('uuid-order-2').state, 'sent');
});

test('provisionNovaEuOrder envia link direto da área de membros quando usuário já acessou antes', async () => {
  const fake = createFakeSupabase({
    usersByEmail: [
      [
        'ativa@exemplo.com',
        {
          id: 'user-active-1',
          email: 'ativa@exemplo.com',
          last_sign_in_at: '2026-11-29T10:00:00Z',
          user_metadata: {
            full_name: 'Joana Silva',
            phone: '+5511912345678',
            cpf: '11122233344',
            source: 'kiwify',
            kiwify_order_id: 'old-order',
            kiwify_order_ref: 'OLDREF',
          },
        },
      ],
    ],
  });

  const sentEmails = [];
  const result = await provisionNovaEuOrder(
    {
      supabase: fake.supabase,
      sendEmail: async (payload) => {
        sentEmails.push(payload);
        return '<msg-existing@kalifranca>';
      },
    },
    {
      orderId: 'uuid-order-3',
      email: 'ativa@exemplo.com',
      slug: 'leveza',
      revoked: false,
    },
  );

  assert.equal(result.status, 'sent');
  assert.equal(result.mode, 'existing');
  assert.equal(fake.updateUserCalls.length, 0);
  assert.equal(sentEmails[0].actionUrl, 'https://membros.kalifranca.com.br/membros/nova-eu/');
});

test('provisionNovaEuOrder não duplica e-mail já enviado e marca failed se SMTP falhar', async () => {
  const fakeSent = createFakeSupabase({
    emailClaims: [['uuid-order-4', { order_id: 'uuid-order-4', state: 'sent' }]],
  });
  let emailCalls = 0;

  const duplicate = await provisionNovaEuOrder(
    {
      supabase: fakeSent.supabase,
      sendEmail: async () => {
        emailCalls += 1;
        return '<never>';
      },
    },
    {
      orderId: 'uuid-order-4',
      email: 'duplicado@exemplo.com',
      slug: 'abundancia',
      revoked: false,
    },
  );
  assert.equal(duplicate.status, 'already_processed');
  assert.equal(emailCalls, 0);

  const fakeFail = createFakeSupabase();
  await assert.rejects(
    () =>
      provisionNovaEuOrder(
        {
          supabase: fakeFail.supabase,
          sendEmail: async () => {
            throw new Error('SMTP timeout');
          },
        },
        {
          orderId: 'uuid-order-5',
          email: 'falha@exemplo.com',
          slug: 'oportunidades',
          revoked: false,
        },
      ),
    /SMTP timeout/,
  );
  assert.equal(fakeFail.emailClaims.get('uuid-order-5').state, 'failed');
});

test('provisionNovaEuOrder respeita revogação e modo skipEmail', async () => {
  const fakeRevoked = createFakeSupabase();
  const revokedResult = await provisionNovaEuOrder(
    {
      supabase: fakeRevoked.supabase,
      sendEmail: async () => '<never>',
    },
    {
      orderId: 'uuid-order-6',
      email: 'reembolso@exemplo.com',
      slug: 'abundancia',
      revoked: true,
    },
  );
  assert.equal(revokedResult.status, 'revoked');
  assert.equal(fakeRevoked.generateLinkCalls.length, 0);

  const fakeSkip = createFakeSupabase();
  const skipResult = await provisionNovaEuOrder(
    {
      supabase: fakeSkip.supabase,
      sendEmail: async () => {
        throw new Error('should not send email');
      },
    },
    {
      orderId: 'uuid-order-7',
      orderRef: 'REF007',
      email: 'manual@exemplo.com',
      slug: 'completo',
      revoked: false,
      buyerName: 'Clara Lima',
      skipEmail: true,
    },
  );
  assert.equal(skipResult.status, 'provisioned_without_email');
  if (skipResult.status === 'provisioned_without_email') {
    assert.match(skipResult.actionUrl, /token_hash=hash-invite-user-1/);
  }
  assert.equal(fakeSkip.emailClaims.size, 0);
});

test('contratos de callback, webhook Kiwify e migration de cliente permanecem íntegros', () => {
  const callback = readApp('app', 'auth', 'callback', 'route.ts');
  const webhook = readApp('app', 'api', 'kiwify', 'nova-eu', 'route.ts');
  const migration = readMigration('202611300002_nova_eu_customer_data.sql');

  assert.match(callback, /exchangeCodeForSession/);
  assert.match(callback, /verifyOtp/);
  assert.match(callback, /token_hash/);
  assert.match(callback, /allowedDestinations = \[['"]\/redefinir-senha\/['"],\s*['"]\/membros\/nova-eu\/['"]\]/);

  assert.match(webhook, /extractKiwifyCustomer/);
  assert.match(webhook, /provisionNovaEuOrder/);
  assert.match(webhook, /timingSafeEqual/);

  assert.match(migration, /order_ref text/);
  assert.match(migration, /buyer_name text/);
  assert.match(migration, /buyer_phone text/);
  assert.match(migration, /buyer_cpf text/);
  assert.match(migration, /buyer_user_id uuid/);
  assert.match(migration, /create or replace function public\.record_nova_eu_order/);
});
