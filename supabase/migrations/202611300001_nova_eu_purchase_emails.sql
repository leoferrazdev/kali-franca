create table if not exists public.nova_eu_purchase_emails (
  order_id text primary key references public.nova_eu_orders(order_id),
  state text not null check (state in ('sending', 'sent', 'failed')),
  attempted_at timestamptz not null default now(),
  sent_at timestamptz,
  message_id text
);
alter table public.nova_eu_purchase_emails enable row level security;
revoke all on public.nova_eu_purchase_emails from anon, authenticated;
grant select, insert, update on public.nova_eu_purchase_emails to service_role;
