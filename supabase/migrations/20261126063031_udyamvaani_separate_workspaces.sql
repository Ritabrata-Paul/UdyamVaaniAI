-- A private practice shop can coexist with the merchant's real business.
alter table udyam_private.shops drop constraint shops_owner_id_key;
alter table udyam_private.shops add constraint uv_shop_owner_mode unique(owner_id,is_demo);

drop function public.uv_snapshot();
drop function public.uv_prepare(uuid,jsonb);
drop function public.uv_resolve(uuid,boolean);
drop function public.uv_rename(text);
drop function udyam_private.snapshot();
drop function udyam_private.prepare(uuid,jsonb);
drop function udyam_private.resolve(uuid,boolean);
drop function udyam_private.rename(text);

create function udyam_private.scoped_shop(p_shop uuid) returns uuid language sql stable set search_path=''
as $$
  select id from udyam_private.shops
  where owner_id=auth.uid() and (p_shop is null or id=p_shop)
  order by is_demo limit 1
$$;
revoke all on function udyam_private.scoped_shop(uuid) from public, anon, authenticated;

create or replace function udyam_private.workspace(p_name text,p_cash numeric,p_demo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  sid uuid;
  rice uuid;
  oil uuid;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if auth.uid() is null then raise sqlstate '42501' using message = 'Sign in to continue.'; end if;
  if p_name is null or length(trim(p_name)) not between 1 and 80
    or p_cash is null or p_cash < 0 or p_cash > 9999999999 or p_demo is null then
    raise sqlstate '22023' using message = 'Enter a shop name and a valid opening balance.';
  end if;
  insert into udyam_private.shops(owner_id,name,opening_cash,is_demo)
    values(auth.uid(),trim(p_name),p_cash,p_demo)
    on conflict(owner_id,is_demo) do nothing returning id into sid;
  if sid is null then return jsonb_build_object('id',(select id from udyam_private.shops where owner_id=auth.uid() and is_demo=p_demo)); end if;
  if p_demo then
    insert into udyam_private.products(shop_id,name,unit,stock,cost,price,threshold,aliases)
    values(sid,'Rice','kg',35,37,50,40,array['চাল','चावल','அரிசி','బియ్యం','ಅಕ್ಕಿ']::text[])
    returning id into rice;
    insert into udyam_private.products(shop_id,name,unit,stock,cost,price,threshold,aliases)
    values(sid,'Mustard oil','L',12,116,150,10,array['তেল','तेल','oil','எண்ணெய்','నూనె'])
    returning id into oil;
    insert into udyam_private.products(shop_id,name,unit,stock,cost,price,threshold,aliases)
    values(sid,'Sugar','kg',54,36,48,12,array['চিনি','चीनी','சர்க்கரை']),
          (sid,'Toor dal','kg',6,98,130,10,array['ডাল','दाल','பருப்பு']),
          (sid,'Tea','pack',27,62,90,8,array['চা','चाय']),
          (sid,'Wheat flour','kg',42,27,38,15,array['আটা','आटा','atta']);
    insert into udyam_private.entries(shop_id,product_id,kind,label,quantity,unit_price,amount,cogs,cash_delta,payment,occurred_on)
    select sid,rice,'sale','Rice',v.qty,50,v.qty*50,v.qty*37,v.qty*50,'cash',today-v.age
      from (values (6,11),(5,8),(4,14),(3,13),(2,17),(1,15),(0,12)) v(age,qty);
    insert into udyam_private.entries(shop_id,product_id,kind,label,quantity,unit_price,amount,cogs,cash_delta,payment,occurred_on)
    select sid,oil,'sale','Mustard oil',v.qty,150,v.qty*150,v.qty*116,v.qty*150,'upi',today-v.age
      from (values (6,14),(5,9),(4,12),(3,7),(2,21),(1,15),(0,9)) v(age,qty);
    insert into udyam_private.entries(shop_id,kind,label,amount,cash_delta,payment,occurred_on)
    values(sid,'expense','Transport',420,-420,'cash',today),
          (sid,'expense','Shop supplies',550,-550,'upi',today-2),
          (sid,'expense','Delivery',280,-280,'cash',today-4),
          (sid,'credit','Customer credit',1800,0,'credit',today-1);
    update udyam_private.entries set party='Ramesh Das',due_on=today+4 where shop_id=sid and kind='credit';
    insert into udyam_private.balances(shop_id,side,party,due_on,original,outstanding)
    values(sid,'customer','Ramesh Das',today+4,1800,1800),
          (sid,'customer','Meena Devi',today+6,750,750),
          (sid,'supplier','Bengal Wholesale',today+3,18000,18000),
          (sid,'supplier','City Distributors',today+6,13300,13300);
  end if;
  return jsonb_build_object('id',sid);
end $$;

create function udyam_private.snapshot(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  sid uuid := udyam_private.scoped_shop(p_shop);
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if auth.uid() is null then raise sqlstate '42501' using message = 'Sign in to continue.'; end if;
  if sid is null and p_shop is not null then raise sqlstate '42501' using message='Shop unavailable.'; end if;
  if sid is null then return null; end if;
  return jsonb_build_object(
    'shop',(select jsonb_build_object('id',id,'name',name,'is_demo',is_demo,'created_at',created_at) from udyam_private.shops where id=sid),
    'workspaces',(select jsonb_agg(jsonb_build_object('id',id,'name',name,'is_demo',is_demo) order by is_demo)
       from udyam_private.shops where owner_id=auth.uid()),
    'today',today,
    'cash',(select opening_cash from udyam_private.shops where id=sid)
      + (select coalesce(sum(cash_delta),0) from udyam_private.entries where shop_id=sid),
    'products',coalesce((select jsonb_agg(to_jsonb(p)-'shop_id' order by name) from udyam_private.products p where shop_id=sid),'[]'::jsonb),
    'balances',coalesce((select jsonb_agg(to_jsonb(b)-'shop_id' order by due_on nulls last,created_at) from udyam_private.balances b where shop_id=sid and outstanding>0),'[]'::jsonb),
    'entries',coalesce((select jsonb_agg(to_jsonb(e)-'shop_id' order by occurred_on desc,created_at desc) from
      (select * from udyam_private.entries where shop_id=sid order by occurred_on desc,created_at desc limit 200) e),'[]'::jsonb),
    'daily',coalesce((select jsonb_agg(to_jsonb(d) order by day) from
      (select occurred_on as day,
         coalesce(sum(amount) filter(where kind='sale'),0) as sales,
         coalesce(sum(cogs) filter(where kind='sale'),0) as cogs,
         coalesce(sum(amount) filter(where kind='expense'),0) as expenses,
         coalesce(sum(cash_delta) filter(where kind='sale'),0) as paid_sales
       from udyam_private.entries where shop_id=sid and occurred_on>=today-60 group by occurred_on) d),'[]'::jsonb),
    'demand',coalesce((select jsonb_object_agg(product_id,qty) from
      (select product_id,sum(quantity) as qty from udyam_private.entries
       where shop_id=sid and kind='sale' and occurred_on between today-14 and today-1 group by product_id) q),'{}'::jsonb)
  );
end $$;

create function udyam_private.prepare(p_shop uuid,p_request uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  sid uuid := udyam_private.scoped_shop(p_shop);
  action udyam_private.actions%rowtype;
  proposal jsonb;
begin
  if sid is null then raise sqlstate '42501' using message = 'Set up your shop first.'; end if;
  perform 1 from udyam_private.shops where id=sid for update;
  select * into action from udyam_private.actions
    where shop_id=sid and actor=auth.uid() and request_id=p_request;
  if found then
    if action.payload<>p_payload then raise sqlstate '23505' using message = 'This request already has a different proposal.'; end if;
    return jsonb_build_object('id',action.id,'status',action.status,'summary',action.result);
  end if;
  proposal := udyam_private.apply_entry(sid,null,p_payload,false);
  insert into udyam_private.actions(shop_id,actor,request_id,payload,result)
    values(sid,auth.uid(),p_request,p_payload,proposal) returning * into action;
  return jsonb_build_object('id',action.id,'status',action.status,'summary',action.result);
end $$;

create function udyam_private.resolve(p_shop uuid,p_id uuid,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  sid uuid := udyam_private.scoped_shop(p_shop);
  action udyam_private.actions%rowtype;
  outcome jsonb;
begin
  if sid is null then raise sqlstate '42501' using message = 'Set up your shop first.'; end if;
  if p_confirm is null then raise sqlstate '22023' using message = 'Choose to confirm or cancel.'; end if;
  perform 1 from udyam_private.shops where id=sid for update;
  select * into action from udyam_private.actions where id=p_id and shop_id=sid and actor=auth.uid() for update;
  if not found then raise sqlstate '42501' using message = 'Action unavailable.'; end if;
  if action.status='pending' then
    if action.created_at < now()-interval '30 minutes' and p_confirm then
      raise sqlstate '22023' using message = 'This confirmation expired. Prepare the action again.';
    end if;
    outcome := case when p_confirm then udyam_private.apply_entry(sid,action.id,action.payload,true) else action.result end;
    update udyam_private.actions set status=case when p_confirm then 'confirmed' else 'cancelled' end,
      result=outcome,resolved_at=now() where id=action.id returning * into action;
  end if;
  return jsonb_build_object('id',action.id,'status',action.status,'summary',action.result);
end $$;

create function udyam_private.rename(p_shop uuid,p_name text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_name is null or length(trim(p_name)) not between 1 and 80 then raise sqlstate '22023' using message='Enter a shop name.'; end if;
  update udyam_private.shops set name=trim(p_name) where id=udyam_private.scoped_shop(p_shop) and owner_id=auth.uid();
  if not found then raise sqlstate '42501' using message='Set up your shop first.'; end if;
  return jsonb_build_object('name',trim(p_name));
end $$;

revoke all on function udyam_private.snapshot(uuid), udyam_private.prepare(uuid,uuid,jsonb),
  udyam_private.resolve(uuid,uuid,boolean), udyam_private.rename(uuid,text) from public, anon, authenticated;
grant execute on function udyam_private.snapshot(uuid), udyam_private.prepare(uuid,uuid,jsonb),
  udyam_private.resolve(uuid,uuid,boolean), udyam_private.rename(uuid,text) to authenticated;

create function public.uv_snapshot(p_shop uuid default null) returns jsonb
  language sql set search_path='' as $$ select udyam_private.snapshot(p_shop) $$;
create function public.uv_prepare(p_request uuid,p_payload jsonb,p_shop uuid default null) returns jsonb
  language sql set search_path='' as $$ select udyam_private.prepare(p_shop,p_request,p_payload) $$;
create function public.uv_resolve(p_id uuid,p_confirm boolean,p_shop uuid default null) returns jsonb
  language sql set search_path='' as $$ select udyam_private.resolve(p_shop,p_id,p_confirm) $$;
create function public.uv_rename(p_name text,p_shop uuid default null) returns jsonb
  language sql set search_path='' as $$ select udyam_private.rename(p_shop,p_name) $$;

revoke all on function public.uv_snapshot(uuid), public.uv_prepare(uuid,jsonb,uuid),
  public.uv_resolve(uuid,boolean,uuid), public.uv_rename(text,uuid) from public, anon, authenticated;
grant execute on function public.uv_snapshot(uuid), public.uv_prepare(uuid,jsonb,uuid),
  public.uv_resolve(uuid,boolean,uuid), public.uv_rename(text,uuid) to authenticated;
drop function udyam_private.shop_id();
notify pgrst,'reload schema';
