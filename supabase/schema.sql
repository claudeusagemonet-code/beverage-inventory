-- Cellar: no accounts. A cellar is opened with its id (from the link) and a password.
-- Tables live in schema "app", which the Data API does not expose; all access goes through
-- the password-checking functions in "public". Safe to run next to the earlier schema.
create extension if not exists pgcrypto with schema extensions;
create schema app;
revoke all on schema app from public;

create table app.cellars (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  pass_hash text not null,
  storage_temp_c numeric(4,1) not null default 13,
  humidity_pct smallint check (humidity_pct between 0 and 100),
  light text not null default 'dark' check (light in ('dark','dim','bright')),
  usd_per_eur numeric(6,4) not null default 1.12 check (usd_per_eur > 0),
  created_at timestamptz not null default now()
);

create table app.bottles (
  id uuid primary key default gen_random_uuid(),
  cellar_id uuid not null references app.cellars(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  producer text,
  type text not null check (type in ('wine','juice','whiskey','beer','spirit','other')),
  style text,
  vintage smallint check (vintage between 1800 and 2100),
  volume_ml integer check (volume_ml > 0),
  price numeric(10,2) check (price >= 0),
  currency text check (currency in ('USD','EUR')),
  quantity integer not null default 1 check (quantity >= 0),
  comment text,
  recommended_for text[] not null default '{}',
  created_at timestamptz not null default now(),
  check ((price is null) = (currency is null))
);
create index on app.bottles (cellar_id);

alter table app.cellars enable row level security;
alter table app.bottles enable row level security;

-- shortcut: no attempt limit; the random cellar id and bcrypt are the protection.
-- Add a per-cellar lockout if links get shared widely.
create function app.check_password(p_id uuid, p_password text) returns void
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from app.cellars c where c.id = p_id
                 and c.pass_hash = extensions.crypt(p_password, c.pass_hash)) then
    raise exception 'Wrong password or cellar link' using errcode = '28P01';
  end if;
end $$;

create function public.create_cellar(p_name text, p_password text, p_temp numeric,
                                     p_humidity smallint, p_light text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if p_password is null or length(p_password) < 8 or octet_length(p_password) > 72 then
    raise exception 'Password must be 8 to 72 characters';
  end if;
  insert into app.cellars (name, pass_hash, storage_temp_c, humidity_pct, light)
  values (trim(p_name), extensions.crypt(p_password, extensions.gen_salt('bf', 10)),
          p_temp, p_humidity, p_light)
  returning id into new_id;
  return new_id;
end $$;

create function public.open_cellar(p_id uuid, p_password text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.check_password(p_id, p_password);
  return (select (to_jsonb(c) - 'pass_hash') || jsonb_build_object('bottles', coalesce(
      (select jsonb_agg(to_jsonb(b) order by lower(b.name), b.vintage)
       from app.bottles b where b.cellar_id = c.id), '[]'::jsonb))
    from app.cellars c where c.id = p_id);
end $$;

create function public.save_bottle(p_id uuid, p_password text, p_bottle jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare b app.bottles; saved uuid;
begin
  perform app.check_password(p_id, p_password);
  b := jsonb_populate_record(null::app.bottles, p_bottle);
  if b.id is null then
    insert into app.bottles (cellar_id, name, producer, type, style, vintage, volume_ml,
                             price, currency, quantity, comment, recommended_for)
    values (p_id, b.name, b.producer, b.type, b.style, b.vintage, b.volume_ml,
            b.price, b.currency, b.quantity, b.comment, coalesce(b.recommended_for, '{}'))
    returning id into saved;
  else
    update app.bottles set name = b.name, producer = b.producer, type = b.type, style = b.style,
      vintage = b.vintage, volume_ml = b.volume_ml, price = b.price, currency = b.currency,
      quantity = b.quantity, comment = b.comment,
      recommended_for = coalesce(b.recommended_for, '{}')
    where id = b.id and cellar_id = p_id
    returning id into saved;
    if saved is null then raise exception 'Bottle not found'; end if;
  end if;
  return saved;
end $$;

-- atomic, so two phones pressing minus at once both count
create function public.change_quantity(p_id uuid, p_password text, p_bottle uuid, p_delta integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.check_password(p_id, p_password);
  update app.bottles set quantity = greatest(quantity + p_delta, 0)
  where id = p_bottle and cellar_id = p_id;
end $$;

create function public.delete_bottle(p_id uuid, p_password text, p_bottle uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.check_password(p_id, p_password);
  delete from app.bottles where id = p_bottle and cellar_id = p_id;
end $$;

create function public.set_rate(p_id uuid, p_password text, p_rate numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.check_password(p_id, p_password);
  update app.cellars set usd_per_eur = p_rate where id = p_id;
end $$;

-- functions are executable by everyone by default; make the grant explicit
revoke execute on function app.check_password(uuid, text) from public;
revoke execute on function
  public.create_cellar(text, text, numeric, smallint, text), public.open_cellar(uuid, text),
  public.save_bottle(uuid, text, jsonb), public.change_quantity(uuid, text, uuid, integer),
  public.delete_bottle(uuid, text, uuid), public.set_rate(uuid, text, numeric) from public;
grant execute on function
  public.create_cellar(text, text, numeric, smallint, text), public.open_cellar(uuid, text),
  public.save_bottle(uuid, text, jsonb), public.change_quantity(uuid, text, uuid, integer),
  public.delete_bottle(uuid, text, uuid), public.set_rate(uuid, text, numeric) to anon, authenticated;
