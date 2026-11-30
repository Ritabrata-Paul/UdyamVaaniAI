create table udyam_private.demo_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null unique check (role in ('admin', 'merchant'))
);
alter table udyam_private.demo_accounts enable row level security;
revoke all on table udyam_private.demo_accounts from public, anon, authenticated;

create function udyam_private.demo_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from udyam_private.demo_accounts where user_id = auth.uid()
$$;

create function udyam_private.demo_admin_accounts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if udyam_private.demo_role() is distinct from 'admin' then
    raise sqlstate '42501' using message = 'The demo admin account is required.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('email', users.email, 'role', accounts.role) order by accounts.role)
    from udyam_private.demo_accounts accounts join auth.users users on users.id = accounts.user_id
  ), '[]'::jsonb);
end $$;

create function public.uv_demo_role() returns text
language sql stable set search_path = '' as $$
  select udyam_private.demo_role()
$$;

create function public.uv_demo_admin_accounts() returns jsonb
language sql stable set search_path = '' as $$
  select udyam_private.demo_admin_accounts()
$$;

revoke all on function udyam_private.demo_role(), udyam_private.demo_admin_accounts(),
  public.uv_demo_role(), public.uv_demo_admin_accounts() from public, anon, authenticated;
grant execute on function udyam_private.demo_role(), udyam_private.demo_admin_accounts(),
  public.uv_demo_role(), public.uv_demo_admin_accounts() to authenticated;

create or replace function udyam_private.scoped_shop(p_shop uuid)
returns uuid language sql stable set search_path = '' as $$
  select id from udyam_private.shops
  where owner_id = auth.uid() and not is_demo and (p_shop is null or id = p_shop)
    and udyam_private.demo_role() is null
$$;

alter policy uv_shop_owner on udyam_private.shops
  using (owner_id = (select auth.uid()) and not is_demo and (select udyam_private.demo_role()) is null);

create or replace function udyam_private.workspace(p_name text, p_cash numeric, p_demo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  sid uuid;
begin
  if auth.uid() is null then
    raise sqlstate '42501' using message = 'Sign in to continue.';
  end if;
  if udyam_private.demo_role() is not null then
    raise sqlstate '42501' using message = 'Demo accounts open the demo workspace.';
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

notify pgrst, 'reload schema';
