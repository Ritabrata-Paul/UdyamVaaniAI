alter table udyam_private.products add column removed boolean not null default false;
drop index udyam_private.uv_product_name;
create unique index uv_product_name on udyam_private.products(shop_id,lower(name)) where not removed;

create function udyam_private.remove_product(p_shop uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  sid uuid := udyam_private.scoped_shop(p_shop);
begin
  if sid is null then raise sqlstate '42501' using message='Shop unavailable.'; end if;
  perform 1 from udyam_private.shops where id=sid for update;
  update udyam_private.products set removed=true where id=p_id and shop_id=sid;
  if not found then raise sqlstate '42501' using message='Product unavailable.'; end if;
  return jsonb_build_object('removed',true);
end $$;

create function public.uv_remove_product(p_shop uuid, p_id uuid)
returns jsonb language sql set search_path='' as $$
  select udyam_private.remove_product(p_shop,p_id)
$$;
revoke all on function udyam_private.remove_product(uuid,uuid), public.uv_remove_product(uuid,uuid) from public,anon;
grant execute on function udyam_private.remove_product(uuid,uuid), public.uv_remove_product(uuid,uuid) to authenticated;

create or replace function udyam_private.snapshot(p_shop uuid)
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
    'products',coalesce((select jsonb_agg(to_jsonb(p)-'shop_id' order by name) from udyam_private.products p where shop_id=sid and not removed),'[]'::jsonb),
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

create or replace function udyam_private.apply_entry(sid uuid, aid uuid, p jsonb, commit_entry boolean)
returns jsonb language plpgsql set search_path = '' as $$
<<entry_data>>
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
  if octet_length(p::text)>6000
    or (p ? 'aliases' and jsonb_typeof(p->'aliases') <> 'array')
    or (p->>'payment' is not null and k in ('stock','product','credit')) then
    raise sqlstate '22023' using message = 'Check the action details.';
  end if;
  if k='product' then
    if label is null or p->>'unit' is null or p->>'unit' not in ('kg','g','L','ml','pc','pack','box')
      or q is null or price is null or (p->>'unit_cost')::numeric is null or (p->>'threshold')::numeric is null
      or (p->>'unit_cost')::numeric not between 0 and 100000000 or (p->>'threshold')::numeric not between 0 and 100000000 then
      raise sqlstate '22023' using message = 'Enter the product name, unit, price, cost, stock and reorder level.';
    end if;
    if exists(select 1 from udyam_private.products where shop_id=sid and not removed and lower(name)=lower(label)) then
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
      where shop_id=sid and not removed and id=(p->>'product_id')::uuid for update;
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
        cost=case when k='purchase' then round((prod.stock*prod.cost+q*entry_data.price)/stock_after,4) else prod.cost end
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
      where shop_id=sid and side=side_name and lower(balances.party)=lower(entry_data.party);
    if amount>available then raise sqlstate '22023' using message = 'Payment exceeds the outstanding balance.'; end if;
    if commit_entry then
      remainder := amount;
      for bill in
        select id,outstanding from udyam_private.balances
        where shop_id=sid and side=side_name and lower(balances.party)=lower(entry_data.party) and outstanding>0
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


create or replace function udyam_private.edit_record(p_shop uuid,p_kind text,p_id uuid,p_note text,
    p_name text,p_cost numeric,p_price numeric,p_threshold numeric)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  sid uuid := udyam_private.scoped_shop(p_shop);
begin
  if sid is null then raise sqlstate '42501' using message='Shop unavailable.'; end if;
  if p_note is null or length(p_note)>500 then raise sqlstate '22023' using message='Enter a note of at most 500 characters.'; end if;
  if p_kind='product' then
    if length(trim(p_name)) not between 1 and 100
      or p_cost not between 0 and 100000000 or p_cost<>round(p_cost,4)
      or p_price not between 0 and 100000000 or p_price<>round(p_price,2)
      or p_threshold not between 0 and 100000000 or p_threshold<>round(p_threshold,3) then
      raise sqlstate '22023' using message='Check the product name, prices and reorder level.';
    end if;
    update udyam_private.products p set name=coalesce(trim(p_name),p.name),cost=coalesce(p_cost,p.cost),
      price=coalesce(p_price,p.price),threshold=coalesce(p_threshold,p.threshold),note=p_note
      where id=p_id and shop_id=sid and not removed;
  elsif p_kind='transaction' then
    update udyam_private.entries set note=p_note where id=p_id and shop_id=sid;
  elsif p_kind='credit' then
    update udyam_private.balances set note=p_note where id=p_id and shop_id=sid;
  else
    raise sqlstate '22023' using message='Choose a supported record.';
  end if;
  if not found then raise sqlstate '42501' using message='Record unavailable.'; end if;
  return jsonb_build_object('saved',true);
end $$;

notify pgrst, 'reload schema';
