-- Run after schema.sql. Adds best-before dates, bottle photos and a daily cap on label reading.
alter table app.bottles add column best_before date;

create table app.bottle_photos (
  bottle_id uuid primary key references app.bottles(id) on delete cascade,
  data text not null check (length(data) <= 600000)  -- base64 JPEG, about 450 KB
);
alter table app.bottle_photos enable row level security;

create table app.ocr_usage (day date primary key, reads integer not null);
alter table app.ocr_usage enable row level security;

create or replace function public.open_cellar(p_id uuid, p_password text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.check_password(p_id, p_password);
  return (select (to_jsonb(c) - 'pass_hash') || jsonb_build_object('bottles', coalesce(
      (select jsonb_agg(to_jsonb(b) || jsonb_build_object('has_photo',
                exists (select 1 from app.bottle_photos p where p.bottle_id = b.id))
              order by lower(b.name), b.vintage)
       from app.bottles b where b.cellar_id = c.id), '[]'::jsonb))
    from app.cellars c where c.id = p_id);
end $$;

create or replace function public.save_bottle(p_id uuid, p_password text, p_bottle jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare b app.bottles; saved uuid;
begin
  perform app.check_password(p_id, p_password);
  b := jsonb_populate_record(null::app.bottles, p_bottle);
  if b.id is null then
    insert into app.bottles (cellar_id, name, producer, type, style, vintage, volume_ml,
                             price, currency, quantity, comment, recommended_for, best_before)
    values (p_id, b.name, b.producer, b.type, b.style, b.vintage, b.volume_ml,
            b.price, b.currency, b.quantity, b.comment, coalesce(b.recommended_for, '{}'), b.best_before)
    returning id into saved;
  else
    update app.bottles set name = b.name, producer = b.producer, type = b.type, style = b.style,
      vintage = b.vintage, volume_ml = b.volume_ml, price = b.price, currency = b.currency,
      quantity = b.quantity, comment = b.comment,
      recommended_for = coalesce(b.recommended_for, '{}'),
      -- an older copy of the app does not send this key: keep the stored date then
      best_before = case when p_bottle ? 'best_before' then b.best_before else best_before end
    where id = b.id and cellar_id = p_id
    returning id into saved;
    if saved is null then raise exception 'Bottle not found'; end if;
  end if;
  return saved;
end $$;

-- p_data null removes the photo
create function public.set_photo(p_id uuid, p_password text, p_bottle uuid, p_data text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.check_password(p_id, p_password);
  if not exists (select 1 from app.bottles where id = p_bottle and cellar_id = p_id) then
    raise exception 'Bottle not found';
  end if;
  if p_data is null then
    delete from app.bottle_photos where bottle_id = p_bottle;
  else
    insert into app.bottle_photos values (p_bottle, p_data)
    on conflict (bottle_id) do update set data = excluded.data;
  end if;
end $$;

create function public.get_photo(p_id uuid, p_password text, p_bottle uuid)
returns text language plpgsql security definer set search_path = '' as $$
begin
  perform app.check_password(p_id, p_password);
  return (select p.data from app.bottle_photos p join app.bottles b on b.id = p.bottle_id
          where b.id = p_bottle and b.cellar_id = p_id);
end $$;

-- Anyone can create a cellar, so the password alone does not protect the Vision bill.
-- 30 reads a day for the whole app stays under 1000 a month.
create function public.use_label_read(p_id uuid, p_password text)
returns void language plpgsql security definer set search_path = '' as $$
declare used integer;
begin
  perform app.check_password(p_id, p_password);
  insert into app.ocr_usage values (current_date, 1)
  on conflict (day) do update set reads = app.ocr_usage.reads + 1
  returning reads into used;
  if used > 30 then raise exception 'Daily limit for label reading reached'; end if;
end $$;

revoke execute on function public.set_photo(uuid, text, uuid, text), public.get_photo(uuid, text, uuid),
  public.use_label_read(uuid, text) from public;
grant execute on function public.set_photo(uuid, text, uuid, text), public.get_photo(uuid, text, uuid),
  public.use_label_read(uuid, text) to anon, authenticated;
