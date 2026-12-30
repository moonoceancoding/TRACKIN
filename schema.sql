create table transactions (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  type text not null check (type in ('expense','income','transfer')),
  amount_paise bigint not null check (amount_paise > 0),
  date date not null,
  category text not null,
  subcategory text, description text,
  payment_method text not null,
  account text, notes text, tags text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table transactions enable row level security;
create policy own on transactions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create function touch() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger touch before update on transactions for each row execute function touch();
grant select, insert, update, delete on transactions to authenticated;
