create schema udyam_private;
revoke all on schema udyam_private from public, anon, authenticated;
grant usage on schema udyam_private to authenticated;

create table udyam_private.shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  opening_cash numeric(14,2) not null check (opening_cash >= 0),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table udyam_private.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references udyam_private.shops on delete cascade,
  name text not null,
  unit text not null check (unit in ('kg','g','L','ml','pc','pack','box')),
  stock numeric(14,3) not null check (stock >= 0),
  cost numeric(14,4) not null check (cost >= 0),
  price numeric(14,2) not null check (price >= 0),
  threshold numeric(14,3) not null check (threshold >= 0),
  lead_days smallint not null default 3 check (lead_days between 1 and 90),
  aliases text[] not null default '{}',
  unique (shop_id,id)
);
create unique index uv_product_name on udyam_private.products (shop_id, lower(name));

create table udyam_private.actions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references udyam_private.shops on delete cascade,
  request_id uuid not null,
  actor uuid not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending','confirmed','cancelled')),
  result jsonb,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (shop_id,actor,request_id),
  unique (shop_id,id)
);

create table udyam_private.entries (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references udyam_private.shops on delete cascade,
  action_id uuid unique,
  product_id uuid,
  kind text not null check (kind in ('sale','purchase','expense','credit','collect','stock','pay_supplier','product')),
  label text not null,
  party text,
  quantity numeric(14,3),
  unit_price numeric(14,2),
  amount numeric(14,2) not null default 0 check (amount >= 0),
  cogs numeric(14,2) not null default 0,
  cash_delta numeric(14,2) not null default 0,
  payment text check (payment in ('cash','upi','credit')),
  due_on date,
  occurred_on date not null default ((now() at time zone 'Asia/Kolkata')::date),
  created_at timestamptz not null default now(),
  foreign key (shop_id,product_id) references udyam_private.products(shop_id,id),
  foreign key (shop_id,action_id) references udyam_private.actions(shop_id,id)
);
create index uv_entries_shop_date on udyam_private.entries (shop_id,occurred_on desc,created_at desc);

create table udyam_private.balances (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references udyam_private.shops on delete cascade,
  side text not null check (side in ('customer','supplier')),
  party text not null,
  due_on date,
  original numeric(14,2) not null check (original > 0),
  outstanding numeric(14,2) not null check (outstanding >= 0 and outstanding <= original),
  created_at timestamptz not null default now()
);
create index uv_balances_party on udyam_private.balances (shop_id,side,lower(party)) where outstanding > 0;

alter table udyam_private.shops enable row level security;
alter table udyam_private.products enable row level security;
alter table udyam_private.actions enable row level security;
alter table udyam_private.entries enable row level security;
alter table udyam_private.balances enable row level security;
create policy uv_shop_owner on udyam_private.shops for select to authenticated using (owner_id = (select auth.uid()));
create policy uv_product_owner on udyam_private.products for select to authenticated using (shop_id in (select id from udyam_private.shops));
create policy uv_action_owner on udyam_private.actions for select to authenticated using (shop_id in (select id from udyam_private.shops));
create policy uv_entry_owner on udyam_private.entries for select to authenticated using (shop_id in (select id from udyam_private.shops));
create policy uv_balance_owner on udyam_private.balances for select to authenticated using (shop_id in (select id from udyam_private.shops));

create function udyam_private.shop_id() returns uuid language sql stable set search_path = ''
as $$ select id from udyam_private.shops where owner_id = auth.uid() $$;

create function udyam_private.workspace(p_name text,p_cash numeric,p_demo boolean)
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
    on conflict(owner_id) do nothing returning id into sid;
  if sid is null then return jsonb_build_object('id',udyam_private.shop_id()); end if;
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

create function udyam_private.snapshot()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  sid uuid := udyam_private.shop_id();
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if auth.uid() is null then raise sqlstate '42501' using message = 'Sign in to continue.'; end if;
  if sid is null then return null; end if;
  return jsonb_build_object(
    'shop',(select jsonb_build_object('id',id,'name',name,'is_demo',is_demo,'created_at',created_at) from udyam_private.shops where id=sid),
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

-- One implementation validates both the proposed action and the final transaction.
create function udyam_private.apply_entry(sid uuid, aid uuid, p jsonb, commit_entry boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  k text := p->>'kind';
  prod udyam_private.products%rowtype;
  q numeric := (p->>'quantity')::numeric;
  price numeric := (p->>'unit_price')::numeric;
  amount numeric := (p->>'amount')::numeric;
  method text := p->>'payment';
  party text := nullif(trim(p->>'party'),'');
  label text := nullif(trim(p->>'label'),'');
  due date := (p->>'due_on')::date;
  entry_id uuid;
  cost numeric := 0;
  delta numeric := 0;
  available numeric;
  remainder numeric;
  portion numeric;
  side_name text;
  bill record;
  stock_after numeric;
begin
  if k is null or k not in ('sale','purchase','expense','credit','collect','stock','pay_supplier','product') then
    raise sqlstate '22023' using message = 'Choose a supported business action.';
  end if;
  if (q is not null and (q < 0 or q > 100000000 or q <> round(q,3)))
    or (price is not null and (price < 0 or price > 100000000 or price <> round(price,2)))
    or (amount is not null and (amount <= 0 or amount > 9999999999 or amount <> round(amount,2)))
    or length(party) > 100 or length(label) > 100 then
    raise sqlstate '22023' using message = 'Check the amounts and description.';
  end if;
  if k='product' then
    if label is null or p->>'unit' is null or p->>'unit' not in ('kg','g','L','ml','pc','pack','box')
      or q is null or price is null or (p->>'unit_cost')::numeric is null or (p->>'threshold')::numeric is null
      or (p->>'unit_cost')::numeric not between 0 and 100000000 or (p->>'threshold')::numeric not between 0 and 100000000 then
      raise sqlstate '22023' using message = 'Enter the product name, unit, price, cost, stock and reorder level.';
    end if;
    if exists(select 1 from udyam_private.products where shop_id=sid and lower(name)=lower(label)) then
      raise sqlstate '23505' using message = 'This product already exists.';
    end if;
    stock_after := q;
    amount := 0;
    if commit_entry then
      insert into udyam_private.products(shop_id,name,unit,stock,cost,price,threshold,aliases,lead_days)
      values(sid,label,p->>'unit',q,(p->>'unit_cost')::numeric,price,(p->>'threshold')::numeric,
        array(select trim(value) from jsonb_array_elements_text(coalesce(p->'aliases','[]'::jsonb)) where trim(value) <> ''),
        coalesce((p->>'lead_days')::smallint,3))
      returning * into prod;
    end if;
  elsif k in ('sale','purchase','stock') then
    if q is null or q<=0 then raise sqlstate '22023' using message = 'Enter a positive quantity.'; end if;
    select * into prod from udyam_private.products
      where shop_id=sid and id=(p->>'product_id')::uuid for update;
    if not found then raise sqlstate '22023' using message = 'Select a product from this shop.'; end if;
    label := prod.name;
    if p->>'unit' is not null and p->>'unit' <> prod.unit then
      raise sqlstate '22023' using message = 'Use the product stock unit shown in inventory.';
    end if;
    if k='sale' and q>prod.stock then raise sqlstate '22023' using message = 'Insufficient stock for this sale.'; end if;
    if k in ('sale','purchase') and (price is null or price<=0) then
      raise sqlstate '22023' using message = 'Enter the price per unit.';
    end if;
    amount := case when k='stock' then 0 else round(q*price,2) end;
    if k<>'stock' and (amount<=0 or amount>9999999999) then
      raise sqlstate '22023' using message = 'Enter a transaction total between ₹0.01 and ₹9,999,999,999.';
    end if;
    stock_after := udyam_private.math_stock(k,prod.stock,q);
    if k='sale' then cost := round(q*prod.cost,2); end if;
    if commit_entry then
      update udyam_private.products set stock=stock_after,
        cost=case when k='purchase' then round((prod.stock*prod.cost+q*price)/stock_after,4) else prod.cost end
        where id=prod.id;
    end if;
  else
    if amount is null then raise sqlstate '22023' using message = 'Enter a positive amount.'; end if;
    label := coalesce(label,party);
    if label is null then raise sqlstate '22023' using message = 'Enter a description or a name.'; end if;
  end if;
  if k in ('sale','purchase','expense','collect','pay_supplier') and
      (method is null or method not in ('cash','upi','credit') or (k not in ('sale','purchase') and method='credit')) then
    raise sqlstate '22023' using message = 'Choose a valid payment method.';
  end if;
  if k='credit' then method:='credit'; end if;
  if method='credit' then
    if party is null then raise sqlstate '22023' using message = 'Enter the customer or supplier name.'; end if;
    side_name := case when k='purchase' then 'supplier' else 'customer' end;
    if commit_entry then
      insert into udyam_private.balances(shop_id,side,party,due_on,original,outstanding)
      values(sid,side_name,party,due,amount,amount);
    end if;
  elsif k in ('sale','collect') then delta:=amount;
  elsif k in ('purchase','expense','pay_supplier') then delta:=-amount;
  end if;
  if k in ('collect','pay_supplier') then
    side_name := case when k='collect' then 'customer' else 'supplier' end;
    if party is null then raise sqlstate '22023' using message = 'Enter the customer or supplier name.'; end if;
    select coalesce(sum(outstanding),0) into available from udyam_private.balances
      where shop_id=sid and side=side_name and lower(balances.party)=lower(apply_entry.party);
    if amount>available then raise sqlstate '22023' using message = 'Payment exceeds the outstanding balance.'; end if;
    if commit_entry then
      remainder := amount;
      for bill in
        select id,outstanding from udyam_private.balances
        where shop_id=sid and side=side_name and lower(balances.party)=lower(apply_entry.party) and outstanding>0
        order by due_on nulls last,created_at,id for update
      loop
        portion := least(remainder,bill.outstanding);
        update udyam_private.balances set outstanding=outstanding-portion where id=bill.id;
        remainder := remainder-portion;
        exit when remainder=0;
      end loop;
    end if;
  end if;
  if commit_entry then
    insert into udyam_private.entries(shop_id,action_id,product_id,kind,label,party,quantity,unit_price,amount,cogs,cash_delta,payment,due_on)
    values(sid,aid,prod.id,k,label,party,q,price,amount,cost,delta,method,due)
    returning id into entry_id;
  end if;
  return jsonb_build_object('entry_id',entry_id,'kind',k,'label',label,'party',party,'quantity',q,
      'unit',coalesce(prod.unit,p->>'unit'),'unit_price',price,'amount',amount,'payment',method,'cash_delta',delta,'stock_after',stock_after);
end $$;

create function udyam_private.math_stock(kind text, stock numeric, quantity numeric)
returns numeric language sql immutable strict set search_path='' as $$
  select case when kind='sale' then stock-quantity else stock+quantity end
$$;

create function udyam_private.prepare(p_request uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  sid uuid := udyam_private.shop_id();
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

create function udyam_private.resolve(p_id uuid,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  sid uuid := udyam_private.shop_id();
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

create function udyam_private.rename(p_name text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_name is null or length(trim(p_name)) not between 1 and 80 then raise sqlstate '22023' using message='Enter a shop name.'; end if;
  update udyam_private.shops set name=trim(p_name) where owner_id=auth.uid();
  if not found then raise sqlstate '42501' using message='Set up your shop first.'; end if;
  return jsonb_build_object('name',trim(p_name));
end $$;

revoke all on all functions in schema udyam_private from public, anon, authenticated;
grant execute on function udyam_private.workspace(text,numeric,boolean), udyam_private.snapshot(),
  udyam_private.prepare(uuid,jsonb), udyam_private.resolve(uuid,boolean), udyam_private.rename(text) to authenticated;

create function public.uv_workspace(p_name text,p_cash numeric,p_demo boolean) returns jsonb
  language sql set search_path='' as $$ select udyam_private.workspace(p_name,p_cash,p_demo) $$;
create function public.uv_snapshot() returns jsonb
  language sql set search_path='' as $$ select udyam_private.snapshot() $$;
create function public.uv_prepare(p_request uuid,p_payload jsonb) returns jsonb
  language sql set search_path='' as $$ select udyam_private.prepare(p_request,p_payload) $$;
create function public.uv_resolve(p_id uuid,p_confirm boolean) returns jsonb
  language sql set search_path='' as $$ select udyam_private.resolve(p_id,p_confirm) $$;
create function public.uv_rename(p_name text) returns jsonb
  language sql set search_path='' as $$ select udyam_private.rename(p_name) $$;
revoke all on function public.uv_workspace(text,numeric,boolean), public.uv_snapshot(), public.uv_prepare(uuid,jsonb),
  public.uv_resolve(uuid,boolean), public.uv_rename(text) from public, anon, authenticated;
grant execute on function public.uv_workspace(text,numeric,boolean), public.uv_snapshot(), public.uv_prepare(uuid,jsonb),
  public.uv_resolve(uuid,boolean), public.uv_rename(text) to authenticated;
notify pgrst,'reload schema';

