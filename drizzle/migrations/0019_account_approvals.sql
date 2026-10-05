create type public.app_role as enum ('admin','user');
create table public.user_roles (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, role app_role not null, unique(user_id, role));
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "own roles" on public.user_roles for select to authenticated using (user_id = auth.uid());

create or replace function public.has_role(_user_id uuid, _role app_role) returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from public.user_roles where user_id=_user_id and role=_role) $$;
revoke execute on function public.has_role(uuid, app_role) from public, anon;
grant execute on function public.has_role(uuid, app_role) to authenticated, service_role;

create table public.account_approvals (user_id uuid primary key references auth.users(id) on delete cascade, email text, status text not null default 'pending' check (status in ('pending','approved','rejected')), created_at timestamptz not null default now(), decided_at timestamptz);
grant select, update on public.account_approvals to authenticated;
grant all on public.account_approvals to service_role;
alter table public.account_approvals enable row level security;
create policy "own or admin read" on public.account_approvals for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "admin update" on public.account_approvals for update to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

create or replace function public.request_account_access() returns text language plpgsql security definer set search_path = public as $$
declare s text;
begin
  if auth.uid() is null then return 'anonymous'; end if;
  if public.has_role(auth.uid(),'admin') then return 'approved'; end if;
  insert into public.account_approvals(user_id, email) values (auth.uid(), auth.jwt()->>'email') on conflict (user_id) do nothing;
  select status into s from public.account_approvals where user_id = auth.uid();
  return s;
end $$;
revoke execute on function public.request_account_access() from public, anon;
grant execute on function public.request_account_access() to authenticated;

insert into public.user_roles(user_id, role) values ('52c96938-99dd-4315-b16f-b4d31a831ee4','admin');
insert into public.account_approvals(user_id, email, status, decided_at) values ('52c96938-99dd-4315-b16f-b4d31a831ee4','gaglain.inc@gmail.com','approved', now());