alter table public.nova_eu_orders
  add column if not exists order_ref text,
  add column if not exists buyer_name text,
  add column if not exists buyer_phone text,
  add column if not exists buyer_cpf text,
  add column if not exists buyer_user_id uuid references auth.users(id) on delete set null,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create index if not exists nova_eu_orders_buyer_user_id_idx
  on public.nova_eu_orders (buyer_user_id);

create index if not exists nova_eu_orders_order_ref_idx
  on public.nova_eu_orders (order_ref)
  where order_ref is not null;

drop function if exists public.record_nova_eu_order(text, text, text, boolean);

create or replace function public.record_nova_eu_order(
  p_order_id text,
  p_email text,
  p_slug text,
  p_revoked boolean,
  p_buyer_name text default null,
  p_buyer_phone text default null,
  p_buyer_cpf text default null,
  p_buyer_user_id uuid default null,
  p_order_ref text default null
) returns void
language sql
set search_path = ''
as $$
  insert into public.nova_eu_orders as existing (
    order_id,
    buyer_email,
    product_slug,
    revoked,
    order_ref,
    buyer_name,
    buyer_phone,
    buyer_cpf,
    buyer_user_id
  )
  values (
    p_order_id,
    lower(trim(p_email)),
    p_slug,
    p_revoked,
    nullif(trim(coalesce(p_order_ref, '')), ''),
    nullif(trim(coalesce(p_buyer_name, '')), ''),
    nullif(trim(coalesce(p_buyer_phone, '')), ''),
    nullif(regexp_replace(coalesce(p_buyer_cpf, ''), '\D', '', 'g'), ''),
    p_buyer_user_id
  )
  on conflict (order_id) do update
    set revoked = existing.revoked or excluded.revoked,
        order_ref = coalesce(excluded.order_ref, existing.order_ref),
        buyer_name = coalesce(excluded.buyer_name, existing.buyer_name),
        buyer_phone = coalesce(excluded.buyer_phone, existing.buyer_phone),
        buyer_cpf = coalesce(excluded.buyer_cpf, existing.buyer_cpf),
        buyer_user_id = coalesce(excluded.buyer_user_id, existing.buyer_user_id),
        updated_at = now()
    where existing.product_slug = excluded.product_slug
      and existing.buyer_email = excluded.buyer_email;
$$;

revoke all on function public.record_nova_eu_order(text,text,text,boolean,text,text,text,uuid,text) from public, anon, authenticated;
grant execute on function public.record_nova_eu_order(text,text,text,boolean,text,text,text,uuid,text) to service_role;
