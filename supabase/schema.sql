-- Run this in Supabase Dashboard → SQL Editor → New query → Run
-- Home services platform schema

-- Profiles linked to auth.users
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('customer', 'provider')),
  full_name text not null,
  phone text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_role_idx on public.profiles (role);

-- Services catalog
create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_ar text not null,
  name_en text not null,
  description text,
  icon_url text,
  created_at timestamptz not null default now()
);

-- Which services a provider offers (optional detail)
create table if not exists public.provider_services (
  provider_id uuid not null references public.profiles (id) on delete cascade,
  service_id uuid not null references public.services (id) on delete cascade,
  primary key (provider_id, service_id)
);

-- Bookings
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (id) on delete restrict,
  provider_id uuid not null references public.profiles (id) on delete restrict,
  service_id uuid not null references public.services (id) on delete restrict,
  scheduled_at timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled')),
  address text not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookings_different_users check (customer_id <> provider_id)
);

create index if not exists bookings_customer_idx on public.bookings (customer_id);
create index if not exists bookings_provider_idx on public.bookings (provider_id);
create index if not exists bookings_scheduled_idx on public.bookings (scheduled_at);

-- Reviews (one per booking from customer)
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id) on delete cascade,
  provider_id uuid not null references public.profiles (id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  unique (booking_id)
);

create index if not exists reviews_provider_idx on public.reviews (provider_id);

-- Auto-create profile on signup (optional: you can also insert from API)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, role, full_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'role', 'customer'),
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), 'مستخدم'),
    nullif(trim(new.raw_user_meta_data->>'phone'), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Seed services (Arabic + English names)
insert into public.services (slug, name_ar, name_en, description)
values
  ('cleaning', 'تنظيف', 'Cleaning', 'خدمات تنظيف المنازل والمكاتب'),
  ('plumbing', 'سباكة', 'Plumbing', 'إصلاح وتركيب السباكة'),
  ('electrical', 'كهرباء', 'Electrical', 'أعمال كهربائية وصيانة'),
  ('ac', 'تكييف', 'AC / HVAC', 'صيانة وتركيب التكييف'),
  ('painting', 'دهان', 'Painting', 'دهان داخلي وخارجي'),
  ('gardening', 'حدائق', 'Gardening', 'تنسيق حدائق وصيانة')
on conflict (slug) do nothing;

-- RLS (optional if you only use service_role from Express; enable for direct client access)
alter table public.profiles enable row level security;
alter table public.services enable row level security;
alter table public.provider_services enable row level security;
alter table public.bookings enable row level security;
alter table public.reviews enable row level security;

-- Policies: authenticated users read own profile; service role bypasses RLS
create policy "Users read own profile" on public.profiles
  for select using (auth.uid() = id);

create policy "Users update own profile" on public.profiles
  for update using (auth.uid() = id);

create policy "Services are readable" on public.services
  for select using (true);

create policy "Provider services readable" on public.provider_services
  for select using (true);

create policy "Own provider_services" on public.provider_services
  for all using (auth.uid() = provider_id);
