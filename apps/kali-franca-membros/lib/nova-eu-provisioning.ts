export type NovaEuProductSlug =
  | 'abundancia'
  | 'amor-proprio'
  | 'oportunidades'
  | 'leveza'
  | 'completo';

export const NOVA_EU_PRODUCTS = new Map<string, NovaEuProductSlug>([
  ['a3e37040-e5bc-11f1-9def-a1c78489fd32', 'abundancia'],
  ['b1c3af40-e5bc-11f1-a800-a91db7ea54e7', 'amor-proprio'],
  ['b7dca8a0-e5bc-11f1-a800-a91db7ea54e7', 'oportunidades'],
  ['be2bcd30-e5bc-11f1-9972-d949ca894c7b', 'leveza'],
  ['5b368ee0-e83c-11f1-bcaa-1f19cb45f280', 'completo'],
]);

export const NOVA_EU_PRODUCT_NAMES: Record<NovaEuProductSlug, string> = {
  abundancia: 'Diário Nova Eu | Abundância e Fluxo Financeiro',
  'amor-proprio': 'Diário Nova Eu | Amor Próprio e Conexões Elevadas',
  oportunidades: 'Diário Nova Eu | Oportunidades e Realização',
  leveza: 'Diário Nova Eu | Leveza, Saúde e Confiança Total',
  completo: 'Diário Nova Eu Completo',
};

export const DEFAULT_MEMBERS_APP_URL = 'https://membros.kalifranca.com.br';

export type KiwifyCustomerData = {
  email?: string;
  name?: string;
  phone?: string;
  cpf?: string;
  orderRef?: string;
};

export type PurchaseEmailPayload = {
  email: string;
  product: string;
  buyerName?: string;
  mode: 'setup' | 'existing';
  actionUrl: string;
  membersUrl?: string;
};

export type SendPurchaseEmail = (input: PurchaseEmailPayload) => Promise<string>;

type AuthAdminError = {
  code?: string;
  status?: number;
  message?: string;
};

type AuthAdminUser = {
  id: string;
  last_sign_in_at?: string | null;
  user_metadata?: Record<string, unknown>;
};

type AuthLinkResult = {
  data: {
    properties: { hashed_token: string; verification_type: string } | null;
    user: AuthAdminUser | null;
  };
  error: AuthAdminError | null;
};

export type ProvisioningSupabaseClient = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ error: { message?: string } | null }>;
  from: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        single: () => PromiseLike<{
          data: Record<string, unknown> | null;
          error: { message?: string } | null;
        }>;
      };
    };
    insert: (values: Record<string, unknown>) => PromiseLike<{
      error: { code?: string; message?: string } | null;
    }>;
    update: (values: Record<string, unknown>) => {
      eq: (column: string, value: string) => PromiseLike<{
        error: { message?: string } | null;
      }> & {
        eq: (column2: string, value2: string) => {
          select: (columns: string) => PromiseLike<{
            data: Array<Record<string, unknown>> | null;
            error: { message?: string } | null;
          }>;
        };
      };
    };
  };
  auth: {
    admin: {
      generateLink: (
        params:
          | {
              type: 'invite';
              email: string;
              options?: { data?: Record<string, unknown>; redirectTo?: string };
            }
          | {
              type: 'recovery';
              email: string;
              options?: { redirectTo?: string };
            },
      ) => Promise<AuthLinkResult>;
      updateUserById: (
        uid: string,
        attributes: { user_metadata?: Record<string, unknown> },
      ) => Promise<{ error: { message?: string } | null }>;
    };
  };
};

export type ProvisionNovaEuOrderInput = {
  orderId: string;
  orderRef?: string;
  email: string;
  slug: NovaEuProductSlug;
  revoked: boolean;
  buyerName?: string;
  buyerPhone?: string;
  buyerCpf?: string;
  skipEmail?: boolean;
};

export type ProvisionNovaEuOrderResult =
  | { status: 'revoked' }
  | { status: 'ignored' }
  | { status: 'already_processed' }
  | {
      status: 'provisioned_without_email';
      userId: string;
      mode: 'setup' | 'existing';
      actionUrl: string;
    }
  | {
      status: 'sent';
      userId: string;
      mode: 'setup' | 'existing';
      messageId: string;
    };

function pickNonEmptyString(...candidates: unknown[]): string | undefined {
  for (const candidate of candidates) {
    if (typeof candidate === 'string') {
      const trimmed = candidate.trim();
      if (trimmed) return trimmed;
    }
  }
  return undefined;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

export function extractKiwifyCustomer(order: unknown): KiwifyCustomerData {
  const root = asRecord(order);
  const customer = asRecord(root?.Customer);
  return {
    email: pickNonEmptyString(customer?.email)?.toLowerCase(),
    name: pickNonEmptyString(customer?.full_name, customer?.name, customer?.first_name),
    phone: pickNonEmptyString(customer?.mobile, customer?.phone),
    cpf: pickNonEmptyString(customer?.CPF, customer?.cpf, customer?.document, customer?.CNPJ),
    orderRef: pickNonEmptyString(root?.order_ref),
  };
}

export function normalizeBuyerMetadata(input: {
  name?: string;
  phone?: string;
  cpf?: string;
  orderId: string;
  orderRef?: string;
}): Record<string, unknown> {
  const metadata: Record<string, unknown> = {
    source: 'kiwify',
    kiwify_order_id: input.orderId,
  };
  const name = pickNonEmptyString(input.name);
  const phone = pickNonEmptyString(input.phone);
  const cpfDigits = pickNonEmptyString(input.cpf)?.replace(/\D/g, '');
  const orderRef = pickNonEmptyString(input.orderRef);

  if (name) metadata.full_name = name;
  if (phone) metadata.phone = phone;
  if (cpfDigits) metadata.cpf = cpfDigits;
  if (orderRef) metadata.kiwify_order_ref = orderRef;

  return metadata;
}

function normalizeAppUrl(appUrl?: string): string {
  const base = pickNonEmptyString(appUrl) ?? DEFAULT_MEMBERS_APP_URL;
  return base.replace(/\/+$/, '');
}

export function buildAuthCallbackUrl(
  appUrl: string,
  hashedToken: string,
  verificationType: string,
): string {
  const origin = normalizeAppUrl(appUrl);
  const params = new URLSearchParams({
    token_hash: hashedToken,
    type: verificationType,
    next: '/redefinir-senha/',
  });
  return `${origin}/auth/callback?${params.toString()}`;
}

function isExistingUserError(error: AuthAdminError | null): boolean {
  if (!error) return false;
  if (error.code === 'email_exists' || error.status === 422) return true;
  return /already.*(registered|exists)/i.test(error.message ?? '');
}

function mergeMissingMetadata(
  existing: Record<string, unknown> | undefined,
  incoming: Record<string, unknown>,
): { changed: boolean; merged: Record<string, unknown> } {
  const merged: Record<string, unknown> = { ...(existing ?? {}) };
  let changed = false;

  for (const [key, value] of Object.entries(incoming)) {
    const current = merged[key];
    const hasValue =
      typeof current === 'string'
        ? current.trim().length > 0
        : current !== undefined && current !== null;
    if (!hasValue) {
      merged[key] = value;
      changed = true;
    }
  }

  return { changed, merged };
}

export async function ensureNovaEuMemberAccount(
  supabase: ProvisioningSupabaseClient,
  input: {
    email: string;
    name?: string;
    phone?: string;
    cpf?: string;
    orderId: string;
    orderRef?: string;
    appUrl?: string;
  },
): Promise<{ userId: string; mode: 'setup' | 'existing'; actionUrl: string }> {
  const origin = normalizeAppUrl(input.appUrl);
  const redirectTo = `${origin}/redefinir-senha/`;
  const metadata = normalizeBuyerMetadata({
    name: input.name,
    phone: input.phone,
    cpf: input.cpf,
    orderId: input.orderId,
    orderRef: input.orderRef,
  });

  const invite = await supabase.auth.admin.generateLink({
    type: 'invite',
    email: input.email,
    options: { data: metadata, redirectTo },
  });

  if (!invite.error) {
    const userId = invite.data.user?.id;
    const hashedToken = invite.data.properties?.hashed_token;
    if (!userId || !hashedToken) {
      throw new Error('Supabase Auth não retornou usuário e token de convite.');
    }
    const verificationType = invite.data.properties?.verification_type || 'invite';
    return {
      userId,
      mode: 'setup',
      actionUrl: buildAuthCallbackUrl(origin, hashedToken, verificationType),
    };
  }

  if (!isExistingUserError(invite.error)) {
    throw new Error(invite.error.message || 'Falha ao provisionar usuário no Supabase Auth.');
  }

  const recovery = await supabase.auth.admin.generateLink({
    type: 'recovery',
    email: input.email,
    options: { redirectTo },
  });

  if (recovery.error || !recovery.data.user?.id) {
    throw new Error(
      recovery.error?.message || 'Falha ao localizar usuário existente no Supabase Auth.',
    );
  }

  const existingUser = recovery.data.user;
  const { changed, merged } = mergeMissingMetadata(existingUser.user_metadata, metadata);
  if (changed) {
    const { error: updateError } = await supabase.auth.admin.updateUserById(existingUser.id, {
      user_metadata: merged,
    });
    if (updateError) {
      throw new Error(updateError.message || 'Falha ao atualizar metadados do usuário.');
    }
  }

  if (existingUser.last_sign_in_at) {
    return {
      userId: existingUser.id,
      mode: 'existing',
      actionUrl: `${origin}/membros/nova-eu/`,
    };
  }

  const hashedToken = recovery.data.properties?.hashed_token;
  if (!hashedToken) {
    throw new Error('Supabase Auth não retornou token para definição de senha.');
  }
  const verificationType = recovery.data.properties?.verification_type || 'recovery';

  return {
    userId: existingUser.id,
    mode: 'setup',
    actionUrl: buildAuthCallbackUrl(origin, hashedToken, verificationType),
  };
}

export async function provisionNovaEuOrder(
  deps: {
    supabase: ProvisioningSupabaseClient;
    sendEmail: SendPurchaseEmail;
    appUrl?: string;
  },
  input: ProvisionNovaEuOrderInput,
): Promise<ProvisionNovaEuOrderResult> {
  const { supabase, sendEmail } = deps;
  const normalizedEmail = input.email.trim().toLowerCase();
  const origin = normalizeAppUrl(deps.appUrl);

  const { error: recordError } = await supabase.rpc('record_nova_eu_order', {
    p_order_id: input.orderId,
    p_email: normalizedEmail,
    p_slug: input.slug,
    p_revoked: input.revoked,
    p_buyer_name: input.buyerName ?? null,
    p_buyer_phone: input.buyerPhone ?? null,
    p_buyer_cpf: input.buyerCpf ?? null,
    p_buyer_user_id: null,
    p_order_ref: input.orderRef ?? null,
  });
  if (recordError) {
    throw new Error(recordError.message || 'Falha ao registrar pedido Nova Eu.');
  }

  if (input.revoked) {
    return { status: 'revoked' };
  }

  const { data: purchase, error: purchaseError } = await supabase
    .from('nova_eu_orders')
    .select('buyer_email, product_slug, revoked')
    .eq('order_id', input.orderId)
    .single();
  if (purchaseError || !purchase) {
    throw new Error(purchaseError?.message || 'Falha ao consultar pedido Nova Eu.');
  }

  if (
    purchase.revoked === true ||
    purchase.product_slug !== input.slug ||
    purchase.buyer_email !== normalizedEmail
  ) {
    return { status: 'ignored' };
  }

  if (input.skipEmail) {
    const account = await ensureNovaEuMemberAccount(supabase, {
      email: normalizedEmail,
      name: input.buyerName,
      phone: input.buyerPhone,
      cpf: input.buyerCpf,
      orderId: input.orderId,
      orderRef: input.orderRef,
      appUrl: origin,
    });
    const { error: linkError } = await supabase.rpc('record_nova_eu_order', {
      p_order_id: input.orderId,
      p_email: normalizedEmail,
      p_slug: input.slug,
      p_revoked: false,
      p_buyer_name: input.buyerName ?? null,
      p_buyer_phone: input.buyerPhone ?? null,
      p_buyer_cpf: input.buyerCpf ?? null,
      p_buyer_user_id: account.userId,
      p_order_ref: input.orderRef ?? null,
    });
    if (linkError) {
      throw new Error(linkError.message || 'Falha ao vincular usuário ao pedido.');
    }

    return {
      status: 'provisioned_without_email',
      userId: account.userId,
      mode: account.mode,
      actionUrl: account.actionUrl,
    };
  }

  const { error: claimError } = await supabase
    .from('nova_eu_purchase_emails')
    .insert({ order_id: input.orderId, state: 'sending' });
  if (claimError) {
    if (claimError.code !== '23505') {
      throw new Error(claimError.message || 'Falha ao reservar envio de e-mail.');
    }
    const { data: claimed, error: retryError } = await supabase
      .from('nova_eu_purchase_emails')
      .update({ state: 'sending', attempted_at: new Date().toISOString() })
      .eq('order_id', input.orderId)
      .eq('state', 'failed')
      .select('order_id');
    if (retryError) {
      throw new Error(retryError.message || 'Falha ao retomar envio de e-mail.');
    }
    if (!claimed?.length) {
      return { status: 'already_processed' };
    }
  }

  try {
    const account = await ensureNovaEuMemberAccount(supabase, {
      email: normalizedEmail,
      name: input.buyerName,
      phone: input.buyerPhone,
      cpf: input.buyerCpf,
      orderId: input.orderId,
      orderRef: input.orderRef,
      appUrl: origin,
    });

    const { error: linkError } = await supabase.rpc('record_nova_eu_order', {
      p_order_id: input.orderId,
      p_email: normalizedEmail,
      p_slug: input.slug,
      p_revoked: false,
      p_buyer_name: input.buyerName ?? null,
      p_buyer_phone: input.buyerPhone ?? null,
      p_buyer_cpf: input.buyerCpf ?? null,
      p_buyer_user_id: account.userId,
      p_order_ref: input.orderRef ?? null,
    });
    if (linkError) {
      throw new Error(linkError.message || 'Falha ao vincular usuário ao pedido.');
    }

    const messageId = await sendEmail({
      email: normalizedEmail,
      product: NOVA_EU_PRODUCT_NAMES[input.slug],
      buyerName: input.buyerName,
      mode: account.mode,
      actionUrl: account.actionUrl,
      membersUrl: `${origin}/membros/nova-eu/`,
    });

    const { error: sentError } = await supabase
      .from('nova_eu_purchase_emails')
      .update({
        state: 'sent',
        sent_at: new Date().toISOString(),
        message_id: messageId,
      })
      .eq('order_id', input.orderId);
    if (sentError) {
      throw new Error(sentError.message || 'Falha ao registrar envio concluído.');
    }

    return {
      status: 'sent',
      userId: account.userId,
      mode: account.mode,
      messageId,
    };
  } catch (cause) {
    await supabase
      .from('nova_eu_purchase_emails')
      .update({ state: 'failed' })
      .eq('order_id', input.orderId);
    throw cause;
  }
}
