-- Existing practice records are retained. Merchant operations scope to real shops.
create or replace function udyam_private.scoped_shop(p_shop uuid)
returns uuid language sql stable set search_path = '' as $$
  select id from udyam_private.shops
  where owner_id = auth.uid() and not is_demo and (p_shop is null or id = p_shop)
$$;

create or replace function udyam_private.workspace(p_name text, p_cash numeric, p_demo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  sid uuid;
begin
  if auth.uid() is null then
    raise sqlstate '42501' using message = 'Sign in to continue.';
  end if;
  if p_demo is distinct from false then
    raise sqlstate '22023' using message = 'Sample data is available on the demo page.';
  end if;
  if p_name is null or length(trim(p_name)) not between 1 and 80
    or p_cash is null or p_cash < 0 or p_cash > 9999999999 then
    raise sqlstate '22023' using message = 'Enter a shop name and a valid opening balance.';
  end if;
  insert into udyam_private.shops(owner_id, name, opening_cash, is_demo)
    values (auth.uid(), trim(p_name), p_cash, false)
    on conflict (owner_id, is_demo) do nothing returning id into sid;
  return jsonb_build_object('id', coalesce(sid, udyam_private.scoped_shop(null)));
end $$;

create or replace function public.uv_snapshot(p_shop uuid default null)
returns jsonb language sql set search_path = '' as $$
  select udyam_private.snapshot(p_shop) - 'workspaces'
$$;

drop policy uv_shop_owner on udyam_private.shops;
create policy uv_shop_owner on udyam_private.shops for select to authenticated
  using (owner_id = (select auth.uid()) and not is_demo);

notify pgrst, 'reload schema';
