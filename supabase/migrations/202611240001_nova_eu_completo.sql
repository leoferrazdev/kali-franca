alter table public.nova_eu_orders
  drop constraint if exists nova_eu_orders_product_slug_check,
  add constraint nova_eu_orders_product_slug_check
    check (product_slug in ('abundancia', 'amor-proprio', 'oportunidades', 'leveza', 'completo'));
