-- =====================================================================
-- Benfica Independente — Instalações iOS
-- Correr uma vez no Supabase: SQL Editor > colar tudo > Run. Pode correr-se mais de uma vez.
--
-- Conta as contas que já entraram na app do iPhone/iPad (lá é obrigatório ter conta).
-- Só ACRESCENTA: não muda as instalações, os utilizadores nem mais nada do que já existe.
-- =====================================================================
begin;

create table if not exists public.contas_ios (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  primeiro date not null default (now() at time zone 'Europe/Lisbon')::date,
  ultimo   date not null default (now() at time zone 'Europe/Lisbon')::date
);
alter table public.contas_ios enable row level security;
revoke all on public.contas_ios from public, anon, authenticated;

-- A app do iPhone avisa que esta conta entrou. Só regista a própria pessoa.
create or replace function public.bi_ios_entrou() returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Europe/Lisbon')::date;
begin
  if auth.uid() is null then raise exception 'sem conta'; end if;
  insert into contas_ios (user_id, primeiro, ultimo) values (auth.uid(), d, d)
  on conflict (user_id) do update set ultimo = d where contas_ios.ultimo < d;
end $$;
revoke all on function public.bi_ios_entrou() from public, anon;
grant execute on function public.bi_ios_entrou() to authenticated;

-- Para a plataforma: só administradores, só totais.
create or replace function public.bi_admin_instalacoes_ios(p_gh text) returns json
language plpgsql security definer set search_path = public as $$
declare l text := bi_quem(p_gh); hoje date := (now() at time zone 'Europe/Lisbon')::date;
begin
  return (select json_build_object(
    'total', count(*),
    'novos_hoje', count(*) filter (where primeiro = hoje),
    'novos_7d', count(*) filter (where primeiro >= hoje - 6),
    'novos_30d', count(*) filter (where primeiro >= hoje - 29)) from contas_ios);
end $$;
revoke all on function public.bi_admin_instalacoes_ios(text) from public;
grant execute on function public.bi_admin_instalacoes_ios(text) to anon, authenticated;

-- Quem já entrou num iPhone ou iPad antes de haver esta contagem (sessões ainda abertas).
insert into contas_ios (user_id, primeiro, ultimo)
select user_id, min((created_at at time zone 'Europe/Lisbon')::date), max((coalesce(updated_at, created_at) at time zone 'Europe/Lisbon')::date)
from auth.sessions where user_agent ~* '(iPhone|iPad|iPod)' group by user_id
on conflict (user_id) do nothing;

commit;

notify pgrst, 'reload schema';

-- Quantas contas iOS há já:
select count(*) as instalacoes_ios from public.contas_ios;
