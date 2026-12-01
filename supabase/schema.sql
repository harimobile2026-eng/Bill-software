-- ============================================================
-- Mobile Repair Shop — Supabase schema
-- Run this in your Supabase project's SQL Editor
-- (Project -> SQL Editor -> New query -> paste ALL of this -> Run)
--
-- WARNING: this DROPS the old Residency Manager tables (rooms, tenants, bills,
-- expenses, profiles) and any earlier copy of the repair shop tables, then
-- creates everything fresh. Any data in those tables is deleted.
-- It is safe to run again later on an empty / test database.
-- ============================================================


-- ------------------------------------------------------------
-- 0. Clean up: old Residency Manager objects
-- ------------------------------------------------------------
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user() cascade;
drop function if exists public.is_owner() cascade;
drop table if exists public.expenses cascade;
drop table if exists public.bills cascade;
drop table if exists public.tenants cascade;
drop table if exists public.rooms cascade;
drop table if exists public.profiles cascade;

-- ...and any earlier copy of the repair shop objects
drop view if exists public.repairs_view cascade;
drop view if exists public.customers_view cascade;
drop table if exists public.repair_status_history cascade;
drop table if exists public.repair_payments cascade;
drop table if exists public.repair_parts cascade;
drop table if exists public.repairs cascade;
drop table if exists public.customers cascade;
drop table if exists public.phone_models cascade;
drop table if exists public.phone_brands cascade;
drop table if exists public.issue_types cascade;
drop table if exists public.shop_settings cascade;
drop sequence if exists public.repair_no_seq cascade;
drop function if exists public.set_updated_at() cascade;
drop function if exists public.log_repair_status() cascade;


-- ------------------------------------------------------------
-- 1. Shop details (one row) — printed on every receipt
-- ------------------------------------------------------------
create table public.shop_settings (
  id                     int primary key default 1 check (id = 1),
  shop_name              text not null default 'My Mobile Service Center',
  tagline                text default 'Mobile Repair & Service',
  address                text,
  phone                  text,
  alt_phone              text,
  email                  text,
  gstin                  text,
  default_warranty_days  int  not null default 30,
  receipt_terms          text,
  updated_at             timestamptz not null default now()
);


-- ------------------------------------------------------------
-- 2. Mobile masters: brands, models, issue types
-- ------------------------------------------------------------
create table public.phone_brands (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  sort_order  int  not null default 100,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.phone_models (
  id          uuid primary key default gen_random_uuid(),
  brand_id    uuid not null references public.phone_brands(id) on delete cascade,
  name        text not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (brand_id, name)
);
create index phone_models_brand_idx on public.phone_models(brand_id);

create table public.issue_types (
  id             uuid primary key default gen_random_uuid(),
  name           text not null unique,
  default_price  numeric(10,2),          -- optional: pre-fills the estimate
  sort_order     int  not null default 100,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now()
);


-- ------------------------------------------------------------
-- 3. Customers (one row per phone number)
-- ------------------------------------------------------------
create table public.customers (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  phone           text not null unique,
  alt_phone       text,
  email           text,
  address         text,
  aadhaar_number  text,                   -- optional ID proof
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index customers_name_idx on public.customers (lower(name));


-- ------------------------------------------------------------
-- 4. Repairs (job cards)
-- ------------------------------------------------------------
create sequence public.repair_no_seq start 1;

create table public.repairs (
  id                    uuid primary key default gen_random_uuid(),
  repair_no             text not null unique
                          default ('R' || lpad(nextval('public.repair_no_seq')::text, 4, '0')),
  customer_id           uuid not null references public.customers(id) on delete restrict,

  -- device
  brand_name            text not null,
  model_name            text not null,
  imei                  text,
  imei2                 text,
  device_color          text,
  storage_variant       text,             -- e.g. 8GB / 128GB

  -- problem
  issue_type            text not null,
  problem_description   text,

  -- lock given by the customer (needed to test the phone)
  lock_type             text not null default 'none'
                          check (lock_type in ('none','pattern','pin','password')),
  lock_value            text,             -- pattern as dot order "1-2-3-6-9", or the PIN / password

  -- what came in with the phone, and its condition at receipt
  accessories           text[] not null default '{}',   -- SIM, Memory card, Back cover, Charger ...
  device_condition      text[] not null default '{}',   -- Screen cracked, Water damage, Dead ...
  condition_notes       text,

  -- IMEI check on the CEIR portal (done manually)
  imei_check_status     text not null default 'not_checked'
                          check (imei_check_status in ('not_checked','clear','blocked')),
  imei_checked_at       timestamptz,

  -- dates
  received_at           timestamptz not null default now(),
  expected_delivery_at  timestamptz,
  delivered_at          timestamptz,

  -- work
  status                text not null default 'received'
                          check (status in ('received','diagnosing','waiting_parts','in_progress',
                                            'ready','delivered','cancelled','not_repairable')),
  technician            text,
  diagnosis             text,
  internal_notes        text,             -- never printed on the customer copy

  -- money
  estimated_cost        numeric(10,2) not null default 0,  -- quote given at receipt
  service_charge        numeric(10,2) not null default 0,  -- labour
  discount              numeric(10,2) not null default 0,
  warranty_days         int not null default 0,

  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index repairs_customer_idx on public.repairs(customer_id);
create index repairs_status_idx   on public.repairs(status);
create index repairs_received_idx on public.repairs(received_at desc);
create index repairs_imei_idx     on public.repairs(imei);

-- spare parts used on a repair (cost = what the shop paid, price = what the customer pays)
create table public.repair_parts (
  id          uuid primary key default gen_random_uuid(),
  repair_id   uuid not null references public.repairs(id) on delete cascade,
  part_name   text not null,
  quantity    int  not null default 1 check (quantity > 0),
  unit_cost   numeric(10,2) not null default 0,
  unit_price  numeric(10,2) not null default 0,
  created_at  timestamptz not null default now()
);
create index repair_parts_repair_idx on public.repair_parts(repair_id);

-- money received (advance at receipt, balance at delivery ...)
create table public.repair_payments (
  id          uuid primary key default gen_random_uuid(),
  repair_id   uuid not null references public.repairs(id) on delete cascade,
  amount      numeric(10,2) not null check (amount <> 0),   -- negative = refund
  method      text not null default 'cash' check (method in ('cash','upi','card','bank')),
  paid_at     timestamptz not null default now(),
  note        text,
  created_at  timestamptz not null default now()
);
create index repair_payments_repair_idx on public.repair_payments(repair_id);
create index repair_payments_paid_idx   on public.repair_payments(paid_at desc);

-- every status change, written automatically by a trigger
create table public.repair_status_history (
  id          uuid primary key default gen_random_uuid(),
  repair_id   uuid not null references public.repairs(id) on delete cascade,
  status      text not null,
  changed_at  timestamptz not null default now()
);
create index repair_status_history_repair_idx on public.repair_status_history(repair_id);


-- ------------------------------------------------------------
-- 5. Triggers
-- ------------------------------------------------------------
create function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger customers_updated_at before update on public.customers
  for each row execute function public.set_updated_at();
create trigger repairs_updated_at before update on public.repairs
  for each row execute function public.set_updated_at();
create trigger shop_settings_updated_at before update on public.shop_settings
  for each row execute function public.set_updated_at();

create function public.log_repair_status()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.repair_status_history (repair_id, status) values (new.id, new.status);
  end if;
  -- delivered: remember when, if not given
  if new.status = 'delivered' and new.delivered_at is null then
    new.delivered_at := now();
  end if;
  return new;
end;
$$;

create trigger repairs_status_log_ins after insert on public.repairs
  for each row execute function public.log_repair_status();
create trigger repairs_status_log_upd before update of status on public.repairs
  for each row execute function public.log_repair_status();


-- ------------------------------------------------------------
-- 6. Views with the totals worked out
--    (security_invoker: the view obeys the tables' security rules)
-- ------------------------------------------------------------
create view public.repairs_view with (security_invoker = true) as
select
  r.*,
  c.name   as customer_name,
  c.phone  as customer_phone,
  c.alt_phone as customer_alt_phone,
  c.email  as customer_email,
  c.address as customer_address,
  c.aadhaar_number as customer_aadhaar,
  coalesce(p.parts_total, 0)                                        as parts_total,
  coalesce(p.parts_cost, 0)                                         as parts_cost,
  r.service_charge + coalesce(p.parts_total, 0) - r.discount        as total_amount,
  coalesce(pay.paid, 0)                                             as paid_amount,
  r.service_charge + coalesce(p.parts_total, 0) - r.discount
    - coalesce(pay.paid, 0)                                         as balance_due
from public.repairs r
join public.customers c on c.id = r.customer_id
left join (
  select repair_id,
         sum(quantity * unit_price) as parts_total,
         sum(quantity * unit_cost)  as parts_cost
  from public.repair_parts group by repair_id
) p on p.repair_id = r.id
left join (
  select repair_id, sum(amount) as paid from public.repair_payments group by repair_id
) pay on pay.repair_id = r.id;

create view public.customers_view with (security_invoker = true) as
select
  c.*,
  count(r.id)                                           as repair_count,
  max(r.received_at)                                    as last_visit
from public.customers c
left join public.repairs r on r.customer_id = c.id
group by c.id;


-- ------------------------------------------------------------
-- 7. Security: only the logged-in shop account can read or change anything
-- ------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['shop_settings','phone_brands','phone_models','issue_types',
                           'customers','repairs','repair_parts','repair_payments','repair_status_history'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "shop account full access" on public.%I', t);
    execute format('create policy "shop account full access" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;


-- ------------------------------------------------------------
-- 8. Starting data (edit freely in the app: Mobile Models / Shop Settings)
-- ------------------------------------------------------------
insert into public.shop_settings (id, shop_name, tagline, address, phone, default_warranty_days, receipt_terms)
values (
  1, 'My Mobile Service Center', 'Mobile Repair & Service', 'Shop address, City - PIN', '9XXXXXXXXX', 30,
  E'1. Please bring this receipt when collecting your phone.\n'
  '2. Phones not collected within 30 days of the delivery date will not be the shop''s responsibility.\n'
  '3. We are not responsible for data loss. Please back up your data before giving the phone.\n'
  '4. Warranty covers only the replaced part and the same fault. No warranty for water / physical damage.\n'
  '5. The estimate may change after the phone is opened; we will call you before doing extra work.\n'
  '6. SIM and memory cards are returned only if noted on this receipt.'
);

insert into public.phone_brands (name, sort_order) values
  ('Samsung', 1), ('Apple', 2), ('Vivo', 3), ('Oppo', 4), ('Redmi / Xiaomi', 5), ('Realme', 6),
  ('OnePlus', 7), ('Motorola', 8), ('iQOO', 9), ('Poco', 10), ('Nothing', 11), ('Google Pixel', 12),
  ('Infinix', 13), ('Tecno', 14), ('Nokia', 15), ('Lava', 16), ('Honor', 17), ('Other', 999);

insert into public.phone_models (brand_id, name)
select b.id, m.name
from (values
  ('Samsung', 'Galaxy S23'), ('Samsung', 'Galaxy S24'), ('Samsung', 'Galaxy A14'), ('Samsung', 'Galaxy A34'),
  ('Samsung', 'Galaxy A54'), ('Samsung', 'Galaxy M14'), ('Samsung', 'Galaxy M34'), ('Samsung', 'Galaxy F14'),
  ('Apple', 'iPhone 11'), ('Apple', 'iPhone 12'), ('Apple', 'iPhone 13'), ('Apple', 'iPhone 14'),
  ('Apple', 'iPhone 15'), ('Apple', 'iPhone 15 Pro'),
  ('Vivo', 'V27'), ('Vivo', 'V29'), ('Vivo', 'Y16'), ('Vivo', 'Y27'), ('Vivo', 'T2'),
  ('Oppo', 'A17'), ('Oppo', 'A78'), ('Oppo', 'Reno 10'), ('Oppo', 'F23'),
  ('Redmi / Xiaomi', 'Redmi Note 12'), ('Redmi / Xiaomi', 'Redmi Note 13'), ('Redmi / Xiaomi', 'Redmi 12'),
  ('Redmi / Xiaomi', 'Redmi 13C'),
  ('Realme', 'Realme 11'), ('Realme', 'Narzo 60'), ('Realme', 'C55'), ('Realme', 'C53'),
  ('OnePlus', 'Nord CE 3'), ('OnePlus', 'Nord 3'), ('OnePlus', 'OnePlus 11'),
  ('Motorola', 'G54'), ('Motorola', 'G84'), ('Motorola', 'Edge 40')
) as m(brand, name)
join public.phone_brands b on b.name = m.brand;

insert into public.issue_types (name, sort_order) values
  ('Pattern / PIN Removal', 1), ('Display Broken', 2), ('Battery Issue', 3), ('Charging Issue', 4),
  ('Software Update / Flashing', 5), ('Water Damage', 6), ('Speaker / Mic Issue', 7), ('Camera Issue', 8),
  ('Back Panel Replacement', 9), ('Network / Signal Issue', 10), ('Button Issue', 11),
  ('Dead Phone / No Power', 12), ('FRP / Google Account Lock', 13), ('Other Issue', 999);


-- ============================================================
-- After running this:
-- 1. Authentication -> Users -> Add user: create the ONE shop login
--    (email + password). Tick "Auto Confirm User".
-- 2. Authentication -> Sign In / Providers -> Email: turn OFF
--    "Allow new users to sign up", so nobody else can create a login.
-- ============================================================
