create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.cellars (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  storage_temp_c numeric(4,1),
  humidity_pct smallint check (humidity_pct between 0 and 100),
  light text check (light in ('dark','dim','bright')),
  aging_factor numeric(3,2) not null default 1.00 check (aging_factor between 0.5 and 2),
  usd_per_eur numeric(6,4) not null default 1.12 check (usd_per_eur > 0),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.cellar_members (
  cellar_id uuid not null references public.cellars(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  created_at timestamptz not null default now(),
  primary key (cellar_id, user_id)
);
create index on public.cellar_members (user_id);

create table public.cellar_invites (
  id uuid primary key default gen_random_uuid(),
  cellar_id uuid not null references public.cellars(id) on delete cascade,
  email text not null check (position('@' in email) > 1),
  invited_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index on public.cellar_invites (cellar_id, lower(email));

create table public.food_categories (
  id uuid primary key default gen_random_uuid(),
  cellar_id uuid references public.cellars(id) on delete cascade,
  name text not null check (length(trim(name)) > 0)
);
create unique index on public.food_categories
  (coalesce(cellar_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
create index on public.food_categories (cellar_id);

create table public.aging_reference (
  id serial primary key,
  type text not null,
  style text,
  peak_from_years numeric(4,1),
  peak_to_years numeric(4,1),
  note text
);
create unique index on public.aging_reference (type, coalesce(lower(style), ''));

create table public.bottles (
  id uuid primary key default gen_random_uuid(),
  cellar_id uuid not null references public.cellars(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  producer text,
  brand text,
  type text not null check (type in ('wine','juice','whiskey','beer','spirit','other')),
  style text,
  vintage smallint check (vintage between 1800 and 2100),
  volume_ml integer check (volume_ml > 0),
  price numeric(10,2) check (price >= 0),
  currency text check (currency in ('USD','EUR')),
  quantity integer not null default 1 check (quantity >= 0),
  comment text,
  photo_path text,
  recommended_for text[] not null default '{}',
  added_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((price is null) = (currency is null)),
  search tsvector generated always as (
    to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(producer,'') || ' ' || coalesce(brand,''))
  ) stored
);
create index on public.bottles (cellar_id, type);
create index on public.bottles (cellar_id, vintage);
create index on public.bottles using gin (search);
create index on public.bottles using gin (recommended_for);

-- helper functions (private schema, not exposed through the API)
create function private.is_cellar_member(p_cellar uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.cellar_members m
    where m.cellar_id = p_cellar and m.user_id = (select auth.uid()));
$$;
create function private.is_cellar_owner(p_cellar uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.cellar_members m
    where m.cellar_id = p_cellar and m.user_id = (select auth.uid()) and m.role = 'owner');
$$;
create function private.add_cellar_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.cellar_members (cellar_id, user_id, role)
  values (new.id, new.created_by, 'owner');
  return new;
end $$;
create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
revoke execute on all functions in schema private from public;
grant execute on function private.is_cellar_member(uuid), private.is_cellar_owner(uuid) to authenticated;

create trigger cellars_add_owner after insert on public.cellars
  for each row execute function private.add_cellar_owner();
create trigger bottles_touch before update on public.bottles
  for each row execute function private.touch_updated_at();

-- row-level security
alter table public.cellars enable row level security;
alter table public.cellar_members enable row level security;
alter table public.cellar_invites enable row level security;
alter table public.food_categories enable row level security;
alter table public.aging_reference enable row level security;
alter table public.bottles enable row level security;

create policy cellars_select on public.cellars for select to authenticated
  using (created_by = (select auth.uid()) or private.is_cellar_member(id));
create policy cellars_insert on public.cellars for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy cellars_update on public.cellars for update to authenticated
  using (private.is_cellar_owner(id)) with check (private.is_cellar_owner(id));
create policy cellars_delete on public.cellars for delete to authenticated
  using (private.is_cellar_owner(id));

create policy members_select on public.cellar_members for select to authenticated
  using (user_id = (select auth.uid()) or private.is_cellar_member(cellar_id));
create policy members_insert_owner on public.cellar_members for insert to authenticated
  with check (private.is_cellar_owner(cellar_id));
create policy members_insert_invited on public.cellar_members for insert to authenticated
  with check (user_id = (select auth.uid()) and role = 'member' and exists (
    select 1 from public.cellar_invites i
    where i.cellar_id = cellar_members.cellar_id
      and lower(i.email) = lower((select auth.jwt()) ->> 'email')));
create policy members_update on public.cellar_members for update to authenticated
  using (private.is_cellar_owner(cellar_id)) with check (private.is_cellar_owner(cellar_id));
create policy members_delete on public.cellar_members for delete to authenticated
  using (user_id = (select auth.uid()) or private.is_cellar_owner(cellar_id));

create policy invites_select on public.cellar_invites for select to authenticated
  using (private.is_cellar_owner(cellar_id) or lower(email) = lower((select auth.jwt()) ->> 'email'));
create policy invites_insert on public.cellar_invites for insert to authenticated
  with check (private.is_cellar_owner(cellar_id) and invited_by = (select auth.uid()));
create policy invites_delete on public.cellar_invites for delete to authenticated
  using (private.is_cellar_owner(cellar_id) or lower(email) = lower((select auth.jwt()) ->> 'email'));

create policy food_select on public.food_categories for select to authenticated
  using (cellar_id is null or private.is_cellar_member(cellar_id));
create policy food_insert on public.food_categories for insert to authenticated
  with check (cellar_id is not null and private.is_cellar_member(cellar_id));
create policy food_delete on public.food_categories for delete to authenticated
  using (cellar_id is not null and private.is_cellar_member(cellar_id));

create policy aging_select on public.aging_reference for select to authenticated using (true);

create policy bottles_select on public.bottles for select to authenticated
  using (private.is_cellar_member(cellar_id));
create policy bottles_insert on public.bottles for insert to authenticated
  with check (private.is_cellar_member(cellar_id));
create policy bottles_update on public.bottles for update to authenticated
  using (private.is_cellar_member(cellar_id)) with check (private.is_cellar_member(cellar_id));
create policy bottles_delete on public.bottles for delete to authenticated
  using (private.is_cellar_member(cellar_id));

-- views (run with the caller's rights so RLS applies)
create view public.bottle_status with (security_invoker = true) as
select b.id as bottle_id, b.cellar_id, b.vintage,
  case
    when b.vintage is null then 'unknown'
    when a.id is null then 'unknown'
    when a.peak_from_years is null then 'stable'
    when (extract(year from current_date) - b.vintage) * c.aging_factor < a.peak_from_years - 2 then 'keep'
    when (extract(year from current_date) - b.vintage) * c.aging_factor < a.peak_from_years then 'open_soon'
    when (extract(year from current_date) - b.vintage) * c.aging_factor <= a.peak_to_years then 'open_now'
    else 'past_peak'
  end as urgency
from public.bottles b
join public.cellars c on c.id = b.cellar_id
left join lateral (
  select r.* from public.aging_reference r
  where r.type = b.type and (r.style is null or lower(r.style) = lower(b.style))
  order by (r.style is null) limit 1
) a on true;

create view public.bottle_prices with (security_invoker = true) as
select b.id as bottle_id, b.cellar_id,
  case b.currency when 'USD' then b.price when 'EUR' then round(b.price * c.usd_per_eur, 2) end as price_usd,
  case b.currency when 'EUR' then b.price when 'USD' then round(b.price / c.usd_per_eur, 2) end as price_eur
from public.bottles b join public.cellars c on c.id = b.cellar_id;

-- grants for the Data API (signed-in users only)
grant select, insert, update, delete on public.cellars, public.cellar_members, public.cellar_invites,
  public.food_categories, public.bottles to authenticated;
grant select on public.aging_reference, public.bottle_status, public.bottle_prices to authenticated;

-- built-in data (aging values are starting points to review)
insert into public.food_categories (name) values
 ('Red meat'),('Poultry'),('Pork'),('Fish'),('Seafood'),('Pasta'),('Pizza'),('Cheese'),
 ('Charcuterie'),('Vegetarian'),('Salad'),('Spicy food'),('Dessert'),('Chocolate'),('Aperitif'),('Sipping alone');
insert into public.aging_reference (type, style, peak_from_years, peak_to_years, note) values
 ('wine','red',3,10,'generic red'),('wine','white',1,4,'generic white'),('wine','rosé',0,2,'drink young'),
 ('wine','sparkling',1,5,null),('wine','dessert',5,25,null),('wine',null,2,8,'generic wine'),
 ('juice',null,0,1,'shelf life about one year'),('beer',null,0,1,null),
 ('whiskey',null,null,null,'does not age in the bottle'),('spirit',null,null,null,'does not age in the bottle');
