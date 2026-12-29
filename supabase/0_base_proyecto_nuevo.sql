-- SOLO si Foto Viva tiene su propio proyecto de Supabase.
-- Si va dentro de "editor-fotos" NO se corre: ahí ya existen perfiles, es_admin() y nuevo_perfil().
create table public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  rol text not null default 'usuario' check (rol in ('admin','usuario')),
  creado timestamptz not null default now()
);
alter table public.perfiles enable row level security;
revoke all on public.perfiles from anon, authenticated;
grant select on public.perfiles to authenticated;
grant all on public.perfiles to service_role;

create function public.es_admin() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists(select 1 from public.perfiles where id = auth.uid() and rol = 'admin');
$$;
revoke execute on function public.es_admin() from public, anon;
grant execute on function public.es_admin() to authenticated, service_role;
create policy "ver perfiles" on public.perfiles for select to authenticated
  using (id = (select auth.uid()) or (select public.es_admin()));

-- La primera cuenta queda como admin; las demás, como usuario.
create function public.nuevo_perfil() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.perfiles(id, rol)
  values (new.id, case when exists(select 1 from public.perfiles where rol = 'admin') then 'usuario' else 'admin' end)
  on conflict (id) do nothing;
  return new;
end $$;
revoke execute on function public.nuevo_perfil() from public, anon, authenticated;
create trigger nuevo_perfil after insert on auth.users for each row execute function public.nuevo_perfil();
