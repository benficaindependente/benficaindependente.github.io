-- Botão "Perguntas para o Programa" no ecrã inicial da app.
-- O administrador liga/desliga na plataforma (Direto) e a app vê a mudança em poucos segundos.
-- Correr uma vez no Supabase: SQL Editor > colar tudo > Run.
begin;

create table if not exists public.botao_perguntas (
  id         int primary key default 1 check (id = 1),
  ligado     boolean not null default false,
  atualizado timestamptz not null default now(),
  por        text not null default ''
);
insert into public.botao_perguntas (id) values (1) on conflict (id) do nothing;
alter table public.botao_perguntas enable row level security;
revoke all on public.botao_perguntas from anon, authenticated;

-- Para a app: só diz se o botão está ligado.
create or replace function public.bi_botao_perguntas() returns json
language sql security definer set search_path = public as $$
  select json_build_object('ligado', b.ligado) from botao_perguntas b where b.id = 1;
$$;

-- Para a plataforma: ver o estado.
create or replace function public.bi_admin_botao_perguntas(p_gh text) returns json
language plpgsql security definer set search_path = public as $$
declare l text := bi_quem(p_gh);
begin
  return (select json_build_object('ligado', ligado, 'atualizado', atualizado, 'por', por) from botao_perguntas where id = 1);
end $$;

-- Para a plataforma: ligar ou desligar.
create or replace function public.bi_admin_botao_perguntas_guardar(p_gh text, p_ligado boolean) returns json
language plpgsql security definer set search_path = public as $$
declare l text := bi_quem(p_gh); antes boolean;
begin
  select ligado into antes from botao_perguntas where id = 1;
  update botao_perguntas set ligado = coalesce(p_ligado, false), atualizado = now(), por = l where id = 1;
  if antes is distinct from coalesce(p_ligado, false) then
    insert into atividade (quem, acao, detalhe)
    values (l, case when p_ligado then 'Ligou o botão Perguntas para o Programa' else 'Desligou o botão Perguntas para o Programa' end, '');
  end if;
  return json_build_object('ok', true, 'ligado', coalesce(p_ligado, false));
end $$;

revoke execute on function public.bi_botao_perguntas(), public.bi_admin_botao_perguntas(text),
  public.bi_admin_botao_perguntas_guardar(text, boolean) from public;
grant execute on function public.bi_botao_perguntas(), public.bi_admin_botao_perguntas(text),
  public.bi_admin_botao_perguntas_guardar(text, boolean) to anon, authenticated;

commit;

-- Avisa a API do Supabase de que há funções novas.
notify pgrst, 'reload schema';
