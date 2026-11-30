alter table udyam_private.products add column note text not null default '' check (length(note)<=500);
alter table udyam_private.entries add column note text not null default '' check (length(note)<=500);
alter table udyam_private.balances add column note text not null default '' check (length(note)<=500);

create function udyam_private.edit_record(p_shop uuid,p_kind text,p_id uuid,p_note text,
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
      where id=p_id and shop_id=sid;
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

create function public.uv_edit_record(p_kind text,p_id uuid,p_note text,p_name text default null,
  p_cost numeric default null,p_price numeric default null,p_threshold numeric default null,p_shop uuid default null)
returns jsonb language sql set search_path='' as $$
  select udyam_private.edit_record(p_shop,p_kind,p_id,p_note,p_name,p_cost,p_price,p_threshold)
$$;
revoke all on function udyam_private.edit_record(uuid,text,uuid,text,text,numeric,numeric,numeric),
  public.uv_edit_record(text,uuid,text,text,numeric,numeric,numeric,uuid) from public,anon,authenticated;
grant execute on function udyam_private.edit_record(uuid,text,uuid,text,text,numeric,numeric,numeric),
  public.uv_edit_record(text,uuid,text,text,numeric,numeric,numeric,uuid) to authenticated;
notify pgrst, 'reload schema';
