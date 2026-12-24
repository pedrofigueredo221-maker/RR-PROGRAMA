-- R&R Figueredo Transportes: configuração segura do estado compartilhado.
-- Execute no SQL Editor do Supabase.
-- Administrador (lê e grava): pedrofigueredo221@gmail.com
-- Visitante (somente leitura): pedrofogofogop@gmail.com
-- São as mesmas regras em vigor no banco (conferidas em 24/12/2026).
-- Confirme o e-mail abaixo com o usuário criado em Authentication > Users.
-- Este script não apaga nem substitui o registro financeiro existente.

create table if not exists public.app_state (
  id integer primary key check (id = 1),
  data jsonb not null default '{}'::jsonb,
  version bigint not null default 0,
  updated_at timestamptz not null default now()
);

begin;
alter table public.app_state enable row level security;

-- Remova permissões e políticas abertas a visitantes anônimos.
revoke all on table public.app_state from anon;
revoke all on table public.app_state from public;
revoke all on table public.app_state from authenticated;
grant select, insert, update on table public.app_state to authenticated;

-- Remove todas as políticas anteriores para não deixar uma política permissiva antiga ativa.
do $$
declare p record;
begin
  for p in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'app_state'
  loop
    execute format('drop policy if exists %I on public.app_state', p.policyname);
  end loop;
end
$$;

create policy "authenticated_read_app_state"
on public.app_state for select to authenticated
using (
  id = 1 and lower(coalesce(auth.jwt() ->> 'email', '')) in (
    'pedrofigueredo221@gmail.com',
    'pedrofogofogop@gmail.com'
  )
);

create policy "authenticated_insert_app_state"
on public.app_state for insert to authenticated
with check (
  id = 1 and lower(coalesce(auth.jwt() ->> 'email', '')) = 'pedrofigueredo221@gmail.com'
);

create policy "authenticated_update_app_state"
on public.app_state for update to authenticated
using (
  id = 1 and lower(coalesce(auth.jwt() ->> 'email', '')) = 'pedrofigueredo221@gmail.com'
)
with check (
  id = 1 and lower(coalesce(auth.jwt() ->> 'email', '')) = 'pedrofigueredo221@gmail.com'
);

commit;

-- Cria o registro inicial somente se ainda não existir.
insert into public.app_state (id, data, version)
values (
  1,
  '{"freights":[],"expenses":[],"receivables":[],"employees":[],"trucks":[],"categories":["Combustível","Pedágio","Óleo e lubrificantes","Mecânico","Oficina","Pneus","Elétrica","Peças","Documentação","Seguro","Lavagem","Manutenção","Despesas gerais","Outros"]}'::jsonb,
  0
)
on conflict (id) do nothing;
