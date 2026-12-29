-- Foto Viva: su tabla y su carpeta. Sirve en un proyecto propio o dentro de "editor-fotos".
-- No cambia nada de lo que ya exista: solo crea cosas con nombre fotoviva.
create table public.fotoviva (
  id uuid primary key,
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  nombre text not null check (char_length(nombre) between 1 and 60),
  datos jsonb not null,
  mini text,
  publicada boolean not null default false,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
alter table public.fotoviva enable row level security;
revoke all on public.fotoviva from anon, authenticated;
grant select, insert, update, delete on public.fotoviva to authenticated;
grant all on public.fotoviva to service_role;

-- Usuarios: solo leen lo publicado, sea de quien sea. Admin: todo.
create policy "fotoviva ver" on public.fotoviva for select to authenticated
  using (publicada or (select public.es_admin()));
create policy "fotoviva crear" on public.fotoviva for insert to authenticated
  with check ((select public.es_admin()));
create policy "fotoviva cambiar" on public.fotoviva for update to authenticated
  using ((select public.es_admin())) with check ((select public.es_admin()));
create policy "fotoviva borrar" on public.fotoviva for delete to authenticated
  using ((select public.es_admin()));

-- Carpeta privada: fotos, videos y marcas. Máximo 50 MB por archivo.
insert into storage.buckets (id, name, public, file_size_limit) values ('fotoviva', 'fotoviva', false, 52428800);
create policy "fotoviva archivos ver" on storage.objects for select to authenticated
  using (bucket_id = 'fotoviva' and ((select public.es_admin())
    or exists (select 1 from public.fotoviva f where f.publicada and f.id::text = (storage.foldername(name))[1])));
create policy "fotoviva archivos subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotoviva' and (select public.es_admin()));
create policy "fotoviva archivos cambiar" on storage.objects for update to authenticated
  using (bucket_id = 'fotoviva' and (select public.es_admin())) with check (bucket_id = 'fotoviva' and (select public.es_admin()));
create policy "fotoviva archivos borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'fotoviva' and (select public.es_admin()));
