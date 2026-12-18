-- New HabitCoach projects only. This is the schema provisioned for the web app.
-- Use this instead of replaying the historical migrations in an empty project.
-- The authenticated first ledger request creates the owner's profile.
do $hc$
begin
  create table public.users (
    id uuid primary key references auth.users(id) on delete cascade,
    name text, email text not null, avatar text, timezone text default 'UTC',
    currency text default 'INR', created_at timestamptz default current_timestamp
  );
  create table public.expenses (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.users(id) on delete cascade,
    amount decimal(12,2) not null check (amount > 0), merchant text, category text, subcategory text,
    payment_method text, notes text, date timestamptz not null, confidence decimal(3,2),
    is_recurring boolean default false, is_impulse boolean default false, created_at timestamptz default current_timestamp
  );
  create table public.goals (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.users(id) on delete cascade,
    title text not null, description text, target_amount decimal(12,2) not null check (target_amount > 0),
    current_amount decimal(12,2) default 0 check (current_amount >= 0), deadline timestamptz,
    status text default 'active', created_at timestamptz default current_timestamp
  );
  create index expenses_owner_date on public.expenses(user_id, date desc, id);
  create index goals_owner_created on public.goals(user_id, created_at desc, id);
  alter table public.users enable row level security;
  alter table public.expenses enable row level security;
  alter table public.goals enable row level security;
  revoke all on public.users, public.expenses, public.goals from public, anon, authenticated;
  grant select, insert, update, delete on public.expenses, public.goals to authenticated;
  grant select, insert(id,email,name,currency), update(name,currency) on public.users to authenticated;
  create policy own_profile_read on public.users for select to authenticated using ((select auth.uid()) = id);
  create policy own_profile_create on public.users for insert to authenticated
    with check ((select auth.uid()) = id and lower(email) = lower((select auth.jwt()) ->> 'email'));
  create policy own_profile_update on public.users for update to authenticated
    using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
  create policy own_expenses on public.expenses for all to authenticated
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  create policy own_goals on public.goals for all to authenticated
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  notify pgrst, 'reload schema';
end $hc$;
