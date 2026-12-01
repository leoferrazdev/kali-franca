import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { requireSupabasePublicConfig } from '../../../../lib/supabase/config';
import { sendNovaEuPurchaseEmail } from '../../../../lib/nova-eu-purchase-email';
import {
  extractKiwifyCustomer,
  NOVA_EU_PRODUCTS,
  provisionNovaEuOrder,
  type ProvisioningSupabaseClient,
} from '../../../../lib/nova-eu-provisioning';

export async function POST(request: Request) {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const secrets = [
    ['amor-proprio', process.env.KIWIFY_NOVA_EU_WEBHOOK_TOKEN],
    ['abundancia', process.env.KIWIFY_NOVA_EU_ABUNDANCIA_TOKEN],
    ['oportunidades', process.env.KIWIFY_NOVA_EU_OPORTUNIDADES_TOKEN],
    ['leveza', process.env.KIWIFY_NOVA_EU_LEVEZA_TOKEN],
    ['completo', process.env.KIWIFY_NOVA_EU_COMPLETO_TOKEN],
  ] as const;
  if (!serviceKey || !secrets.some(([, secret]) => secret)) {
    return new Response(null, { status: 503 });
  }

  const signature = new URL(request.url).searchParams.get('signature') ?? '';
  if (!/^[a-f\d]{40}$/i.test(signature)) return new Response(null, { status: 401 });

  const bytes = Buffer.from(await request.arrayBuffer());
  if (bytes.length > 256_000) return new Response(null, { status: 413 });
  const received = Buffer.from(signature, 'hex');
  const authorized = secrets.filter(([, secret]) =>
    secret && timingSafeEqual(createHmac('sha1', secret).update(bytes).digest(), received),
  );
  if (!authorized.length) {
    return new Response(null, { status: 401 });
  }

  let order: unknown;
  try {
    order = JSON.parse(bytes.toString('utf8'));
  } catch {
    return new Response(null, { status: 400 });
  }

  const record = order && typeof order === 'object' ? (order as Record<string, unknown>) : null;
  const orderStatus = typeof record?.order_status === 'string' ? record.order_status : '';
  const revoked = ['refunded', 'chargedback', 'chargeback'].includes(orderStatus);
  if (!revoked && orderStatus !== 'paid') return new Response(null, { status: 204 });

  const product = record?.Product && typeof record.Product === 'object'
    ? (record.Product as Record<string, unknown>)
    : null;
  const productId = typeof product?.product_id === 'string' ? product.product_id : '';
  const slug = NOVA_EU_PRODUCTS.get(productId);
  if (!slug) return new Response(null, { status: 204 });
  if (!authorized.some(([track]) => track === slug)) {
    return new Response(null, { status: 403 });
  }

  const customer = extractKiwifyCustomer(order);
  const email = customer.email;
  const id = typeof record?.order_id === 'string' ? record.order_id : '';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || id.length < 1 || id.length > 128) {
    return new Response(null, { status: 400 });
  }

  const { url } = requireSupabasePublicConfig();
  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  }) as unknown as ProvisioningSupabaseClient;

  try {
    await provisionNovaEuOrder(
      {
        supabase,
        sendEmail: sendNovaEuPurchaseEmail,
        appUrl: process.env.MEMBERS_APP_URL,
      },
      {
        orderId: id,
        orderRef: customer.orderRef,
        email,
        slug,
        revoked,
        buyerName: customer.name,
        buyerPhone: customer.phone,
        buyerCpf: customer.cpf,
      },
    );
  } catch {
    return new Response(null, { status: 503 });
  }

  return new Response(null, { status: 204 });
}
