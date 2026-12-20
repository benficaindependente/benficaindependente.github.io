-- ============================================================================
-- BENFICA INDEPENDENTE V2.0 — JOGO DOS ADEPTOS (TABELAS ISOLADAS `adeptos_*`)
-- ============================================================================
-- IMPORTANTE: Este ficheiro cria APENAS tabelas e funções novas com prefixo
-- `adeptos_*` (e `teste_goal_*` para testes da GOAL API).
-- NÃO altera nem toca em nenhuma tabela usada pela app V71 da Play Store.
--
-- Regras de horários (sempre pela hora do servidor, UTC):
--   • Abertura do jogo seguinte: 3h após fim do anterior (ou 4h30 após início)
--   • Fecho da previsão do 11:   3 horas (180 min) antes do apito inicial
--   • Fecho Prog / Marc / MVP:   5 minutos antes do apito inicial
--   • Despertador procura 11:    a partir de 120 min antes do apito inicial
--   • Email de emergência:       no apito inicial se ainda faltar o 11 oficial
--   • Apuramento de pontos:      1h após o fim (Prognóstico/Onze/Marcadores)
--                                e 2h após o fim (MVP, quando fecha o HDJ)
--   • Quiz:                      1x por semana (novos utilizadores só veem a próxima)
-- ============================================================================

-- 1) Jogos da equipa principal masculina (dados oficiais + estado + correções manuais)
create table if not exists public.adeptos_jogos (
  jogo_id            text primary key,
  epoca              text not null default '2026/27',
  competicao         text not null default '',
  adversario         text not null default '',
  benfica_casa       boolean not null default true,
  inicio_at          timestamptz not null,
  fim_at             timestamptz,
  estado             text not null default 'agendado', -- agendado | ao_vivo | terminado | adiado | anulado

  -- Dados oficiais (vindos da API ou preenchidos manualmente pelo gestor)
  onze_oficial       jsonb not null default '[]'::jsonb,       -- array de nomes dos 11 titulares
  marcadores_oficiais jsonb not null default '[]'::jsonb,      -- array de nomes dos marcadores do Benfica
  golos_benfica      integer,
  golos_rival        integer,
  mvp_oficial        text,                                     -- mais votado no Homem do Jogo da app

  -- Controlo de qualidade / origem / alertas
  origem_onze        text not null default 'pendente',         -- goal_api | fotmob | espn | manual | pendente
  origem_resultado   text not null default 'pendente',
  alerta_onze_enviado_at timestamptz,
  alerta_fim_enviado_at  timestamptz,
  pontos_apurados_at     timestamptz,
  mvp_apurado_at         timestamptz,
  editado_por        text,
  editado_em         timestamptz,
  atualizado_em      timestamptz not null default now()
);

-- 2) Previsões de cada adepto por jogo (validadas pela hora do servidor)
create table if not exists public.adeptos_previsoes (
  id                 bigserial primary key,
  jogo_id            text not null references public.adeptos_jogos(jogo_id) on delete cascade,
  user_id            uuid not null,
  golos_benfica      integer,
  golos_rival        integer,
  marcadores         jsonb not null default '[]'::jsonb,       -- até 3 nomes
  mvp                text,
  onze               jsonb not null default '[]'::jsonb,       -- até 11 nomes
  -- Pontos calculados por tema (null enquanto não apurado)
  pts_prog           integer not null default 0,
  pts_onze           integer not null default 0,
  pts_marc           integer not null default 0,
  pts_mvp            integer not null default 0,
  ajuste_manual      integer not null default 0,
  ajuste_nota        text,
  atualizado_em      timestamptz not null default now(),
  unique (jogo_id, user_id)
);

create index if not exists idx_adeptos_prev_jogo on public.adeptos_previsoes(jogo_id);
create index if not exists idx_adeptos_prev_user on public.adeptos_previsoes(user_id);

-- 3) Pontos do Quiz semanal por adepto (3 pts por resposta certa)
create table if not exists public.adeptos_quiz_pontos (
  id                 bigserial primary key,
  epoca              text not null default '2026/27',
  pergunta_id        text not null,
  user_id            uuid not null,
  correta            boolean not null default false,
  pontos             integer not null default 0,
  criado_em          timestamptz not null default now(),
  unique (pergunta_id, user_id)
);

-- 4) Ligas privadas, membros e chat exclusivo para membros
create table if not exists public.adeptos_ligas (
  id                 uuid primary key default gen_random_uuid(),
  nome               text not null,
  codigo             text not null unique,
  admin_id           uuid not null,
  criada_em          timestamptz not null default now()
);

create table if not exists public.adeptos_ligas_membros (
  liga_id            uuid not null references public.adeptos_ligas(id) on delete cascade,
  user_id            uuid not null,
  papel              text not null default 'membro',           -- admin | membro
  bloqueado          boolean not null default false,
  entrou_em          timestamptz not null default now(),
  primary key (liga_id, user_id)
);

create table if not exists public.adeptos_ligas_chat (
  id                 bigserial primary key,
  liga_id            uuid not null references public.adeptos_ligas(id) on delete cascade,
  user_id            uuid,                                     -- null = aviso automático do sistema
  tipo               text not null default 'msg',              -- msg | apito | emcheio | lideranca
  texto              text not null,
  extra              text not null default '',
  criado_em          timestamptz not null default now()
);

create index if not exists idx_adeptos_chat_liga on public.adeptos_ligas_chat(liga_id, criado_em desc);

-- 5) Caixa especial de Reclamações de Pontos (separada das outras mensagens do BI Estúdio)
create table if not exists public.adeptos_reclamacoes (
  id                 bigserial primary key,
  user_id            uuid not null,
  nome_adepto        text not null default '',
  jogo_id            text not null default '',
  tema               text not null default 'Geral',            -- Prognóstico | Onze | Marcadores | MVP | Quiz | Geral
  mensagem           text not null,
  estado             text not null default 'aberta',           -- aberta | resolvida | rejeitada
  pontos_ajustados   integer,
  resposta_gestor    text,
  resolvido_por      text,
  criado_em          timestamptz not null default now(),
  resolvido_em       timestamptz
);

create index if not exists idx_adeptos_recl_estado on public.adeptos_reclamacoes(estado, criado_em desc);

-- 6) Tabela de testes isolada da GOAL API (nunca mistura com dados da app em produção)
create table if not exists public.teste_goal_cache (
  chave              text primary key,
  payload            jsonb not null,
  fonte              text not null default 'goal_api',
  atualizado_em      timestamptz not null default now()
);

-- ============================================================================
-- FUNÇÃO DE CÁLCULO DE PONTOS DE UM JOGO (Tabela oficial de 19 dez 2026)
-- Pode ser chamada pelo servidor 1h após o fim ou manualmente pelo gestor
-- no botão "Recalcular pontos" no BI Estúdio.
-- ============================================================================
create or replace function public.adeptos_recalcular_jogo(p_jogo_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_jogo public.adeptos_jogos%rowtype;
  v_prev record;
  v_pts_prog int;
  v_pts_onze int;
  v_pts_marc int;
  v_pts_mvp int;
  v_certos_onze int;
  v_certos_marc int;
  v_total_marc int;
  v_onze_of text[];
  v_marc_of text[];
  v_contados int := 0;
begin
  -- Segurança: só o servidor (service_role) ou um administrador em admins_email pode recalcular pontos
  if coalesce(auth.role(), '') <> 'service_role'
     and not exists (select 1 from public.admins_email where email = lower(coalesce(auth.jwt() ->> 'email', ''))) then
    raise exception 'Acesso reservado ao servidor ou administradores do BI Estúdio.';
  end if;
  select * into v_jogo from public.adeptos_jogos where jogo_id = p_jogo_id;
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Jogo não encontrado');
  end if;

  if v_jogo.estado = 'anulado' then
    update public.adeptos_previsoes
       set pts_prog = 0, pts_onze = 0, pts_marc = 0, pts_mvp = 0, atualizado_em = now()
     where jogo_id = p_jogo_id;
    return jsonb_build_object('ok', true, 'anulado', true);
  end if;

  select coalesce(array_agg(lower(trim(x))), '{}') into v_onze_of
    from jsonb_array_elements_text(v_jogo.onze_oficial) as t(x);
  select coalesce(array_agg(lower(trim(x))), '{}') into v_marc_of
    from jsonb_array_elements_text(v_jogo.marcadores_oficiais) as t(x);

  for v_prev in select * from public.adeptos_previsoes where jogo_id = p_jogo_id loop
    v_pts_prog := 0;
    v_pts_onze := 0;
    v_pts_marc := 0;
    v_pts_mvp  := 0;

    -- 1. Prognóstico do resultado (1 vencedor/empate + 2 golos SLB + 2 golos rival + 5 bónus exato)
    if v_jogo.golos_benfica is not null and v_jogo.golos_rival is not null
       and v_prev.golos_benfica is not null and v_prev.golos_rival is not null then
      if sign(v_prev.golos_benfica - v_prev.golos_rival) = sign(v_jogo.golos_benfica - v_jogo.golos_rival) then
        v_pts_prog := v_pts_prog + 1;
      end if;
      if v_prev.golos_benfica = v_jogo.golos_benfica then
        v_pts_prog := v_pts_prog + 2;
      end if;
      if v_prev.golos_rival = v_jogo.golos_rival then
        v_pts_prog := v_pts_prog + 2;
      end if;
      if v_prev.golos_benfica = v_jogo.golos_benfica and v_prev.golos_rival = v_jogo.golos_rival then
        v_pts_prog := v_pts_prog + 5;
      end if;
    end if;

    -- 2. Previsão do onze (1 pt por titular distinto certo, máx 11 + 6 pts bónus 11/11)
    if array_length(v_onze_of, 1) = 11 then
      select least(count(distinct lower(trim(p.nome))), 11) into v_certos_onze
        from (select nome from jsonb_array_elements_text(v_prev.onze) as t(nome) limit 11) as p
       where lower(trim(p.nome)) = any(v_onze_of);
      v_pts_onze := v_certos_onze;
      if v_certos_onze = 11 then
        v_pts_onze := v_pts_onze + 6;
      end if;
    end if;

    -- 3. Marcadores (2 pts por marcador distinto certo, até 3; +5 bónus se acertar todos os escolhidos)
    if array_length(v_marc_of, 1) is not null then
      select count(distinct lower(trim(p.nome))),
             count(distinct lower(trim(p.nome))) filter (where lower(trim(p.nome)) = any(v_marc_of))
        into v_total_marc, v_certos_marc
        from (select nome from jsonb_array_elements_text(v_prev.marcadores) as t(nome) limit 3) as p;
      v_pts_marc := v_certos_marc * 2;
      if v_total_marc > 0 and v_certos_marc = v_total_marc then
        v_pts_marc := v_pts_marc + 5;
      end if;
    end if;

    -- 4. MVP (5 pts se acertar o mais votado pelos adeptos na app)
    if v_jogo.mvp_oficial is not null and v_prev.mvp is not null
       and lower(trim(v_prev.mvp)) = lower(trim(v_jogo.mvp_oficial)) then
      v_pts_mvp := 5;
    end if;

    update public.adeptos_previsoes
       set pts_prog = v_pts_prog,
           pts_onze = v_pts_onze,
           pts_marc = v_pts_marc,
           pts_mvp  = v_pts_mvp,
           atualizado_em = now()
     where id = v_prev.id;

    v_contados := v_contados + 1;
  end loop;

  update public.adeptos_jogos
     set pontos_apurados_at = now(),
         atualizado_em = now()
   where jogo_id = p_jogo_id;

  return jsonb_build_object('ok', true, 'previsoes_recalculadas', v_contados);
end;
$$;

revoke all on function public.adeptos_recalcular_jogo(text) from public, anon;
grant execute on function public.adeptos_recalcular_jogo(text) to authenticated, service_role;

-- Trigger de proteção em adeptos_previsoes:
-- 1) Bloqueia alterações manuais a pts_* / ajuste_* por utilizadores normais
-- 2) Garante os prazos oficiais pela hora do servidor (11 fecha 180 min antes; resto fecha 5 min antes)
-- 3) Limita onze a 11 nomes e marcadores a 3 nomes
create or replace function public.adeptos_validar_previsao()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inicio timestamptz;
  v_e_admin boolean;
begin
  v_e_admin := (coalesce(auth.role(), '') = 'service_role')
    or exists (select 1 from public.admins_email where email = lower(coalesce(auth.jwt() ->> 'email', '')));

  if not v_e_admin then
    -- Impede manipulação de pontos/ajustes pelo utilizador
    if tg_op = 'INSERT' then
      new.pts_prog := 0; new.pts_onze := 0; new.pts_marc := 0; new.pts_mvp := 0;
      new.ajuste_manual := 0; new.ajuste_nota := null;
    else
      new.pts_prog := old.pts_prog; new.pts_onze := old.pts_onze;
      new.pts_marc := old.pts_marc; new.pts_mvp := old.pts_mvp;
      new.ajuste_manual := old.ajuste_manual; new.ajuste_nota := old.ajuste_nota;
    end if;

    -- Validação de limites de listas
    if jsonb_typeof(new.onze) = 'array' and jsonb_array_length(new.onze) > 11 then
      raise exception 'O onze não pode ter mais de 11 jogadores.';
    end if;
    if jsonb_typeof(new.marcadores) = 'array' and jsonb_array_length(new.marcadores) > 3 then
      raise exception 'Só podes escolher até 3 marcadores.';
    end if;

    -- Validação de prazos oficiais pela hora do servidor
    select inicio_at into v_inicio from public.adeptos_jogos where jogo_id = new.jogo_id;
    if v_inicio is not null then
      if (tg_op = 'INSERT' and jsonb_array_length(coalesce(new.onze, '[]'::jsonb)) > 0)
         or (tg_op = 'UPDATE' and new.onze is distinct from old.onze) then
        if now() >= v_inicio - interval '180 minutes' then
          raise exception 'A previsão do 11 fecha 3 horas antes do apito inicial.';
        end if;
      end if;
      if (tg_op = 'INSERT' and (new.golos_benfica is not null or new.golos_rival is not null or new.mvp is not null or jsonb_array_length(coalesce(new.marcadores, '[]'::jsonb)) > 0))
         or (tg_op = 'UPDATE' and (new.golos_benfica is distinct from old.golos_benfica or new.golos_rival is distinct from old.golos_rival or new.mvp is distinct from old.mvp or new.marcadores is distinct from old.marcadores)) then
        if now() >= v_inicio - interval '5 minutes' then
          raise exception 'O prognóstico, marcadores e MVP fecham 5 minutos antes do apito inicial.';
        end if;
      end if;
    end if;
  end if;

  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists trg_adeptos_validar_previsao on public.adeptos_previsoes;
create trigger trg_adeptos_validar_previsao
  before insert or update on public.adeptos_previsoes
  for each row execute function public.adeptos_validar_previsao();

-- ============================================================================
-- SEGURANÇA (RLS): Chat exclusivo para membros da liga + cada adepto só edita
-- as suas previsões dentro dos prazos (180 min para 11; 5 min para resto).
-- ============================================================================
alter table public.adeptos_jogos enable row level security;
alter table public.adeptos_previsoes enable row level security;
alter table public.adeptos_quiz_pontos enable row level security;
alter table public.adeptos_ligas enable row level security;
alter table public.adeptos_ligas_membros enable row level security;
alter table public.adeptos_ligas_chat enable row level security;
alter table public.adeptos_reclamacoes enable row level security;
alter table public.teste_goal_cache enable row level security;

-- Todos podem ler jogos oficiais
drop policy if exists "ler_jogos" on public.adeptos_jogos;
create policy "ler_jogos" on public.adeptos_jogos for select using (true);

-- Previsões: cada utilizador lê e escreve apenas as suas
drop policy if exists "minhas_previsoes" on public.adeptos_previsoes;
create policy "minhas_previsoes" on public.adeptos_previsoes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Chat da liga: SÓ MEMBROS ATIVOS (não bloqueados) podem ler e escrever!
drop policy if exists "chat_so_membros_ler" on public.adeptos_ligas_chat;
create policy "chat_so_membros_ler" on public.adeptos_ligas_chat
  for select using (
    exists (
      select 1 from public.adeptos_ligas_membros m
       where m.liga_id = adeptos_ligas_chat.liga_id
         and m.user_id = auth.uid()
         and m.bloqueado = false
    )
  );

drop policy if exists "chat_so_membros_escrever" on public.adeptos_ligas_chat;
create policy "chat_so_membros_escrever" on public.adeptos_ligas_chat
  for insert with check (
    auth.uid() = user_id and exists (
      select 1 from public.adeptos_ligas_membros m
       where m.liga_id = adeptos_ligas_chat.liga_id
         and m.user_id = auth.uid()
         and m.bloqueado = false
    )
  );

-- Reclamações: cada adepto só pode LER as suas e CRIAR novas abertas (nunca editar estado/pontos)
drop policy if exists "minhas_reclamacoes" on public.adeptos_reclamacoes;
drop policy if exists "minhas_reclamacoes_ler" on public.adeptos_reclamacoes;
create policy "minhas_reclamacoes_ler" on public.adeptos_reclamacoes
  for select using (auth.uid() = user_id);

drop policy if exists "minhas_reclamacoes_criar" on public.adeptos_reclamacoes;
create policy "minhas_reclamacoes_criar" on public.adeptos_reclamacoes
  for insert with check (
    auth.uid() = user_id
    and estado = 'aberta'
    and pontos_ajustados is null
    and resolvido_por is null
    and resolvido_em is null
  );

-- Administradores do BI Estúdio (admins_email): gestão completa das tabelas adeptos_*
drop policy if exists "admin_jogos" on public.adeptos_jogos;
create policy "admin_jogos" on public.adeptos_jogos
  for all using (
    exists (select 1 from public.admins_email a where a.email = lower(coalesce(auth.jwt() ->> 'email', '')))
  ) with check (
    exists (select 1 from public.admins_email a where a.email = lower(coalesce(auth.jwt() ->> 'email', '')))
  );

drop policy if exists "admin_previsoes" on public.adeptos_previsoes;
create policy "admin_previsoes" on public.adeptos_previsoes
  for all using (
    exists (select 1 from public.admins_email a where a.email = lower(coalesce(auth.jwt() ->> 'email', '')))
  ) with check (
    exists (select 1 from public.admins_email a where a.email = lower(coalesce(auth.jwt() ->> 'email', '')))
  );

drop policy if exists "admin_reclamacoes" on public.adeptos_reclamacoes;
create policy "admin_reclamacoes" on public.adeptos_reclamacoes
  for all using (
    exists (select 1 from public.admins_email a where a.email = lower(coalesce(auth.jwt() ->> 'email', '')))
  ) with check (
    exists (select 1 from public.admins_email a where a.email = lower(coalesce(auth.jwt() ->> 'email', '')))
  );

-- Função para o gestor resolver uma reclamação e ajustar logo os pontos do adepto num só passo
create or replace function public.adeptos_admin_resolver_reclamacao(
  p_id bigint,
  p_estado text,
  p_pontos_ajustados integer default null,
  p_resposta text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin text;
  v_rec public.adeptos_reclamacoes%rowtype;
begin
  select nome into v_admin
    from public.admins_email
   where email = lower(coalesce(auth.jwt() ->> 'email', ''));
  if v_admin is null then
    raise exception 'Acesso reservado a administradores do BI Estúdio.';
  end if;

  select * into v_rec from public.adeptos_reclamacoes where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Reclamação não encontrada.');
  end if;

  -- Se o gestor indicou ajuste de pontos e o jogo existe em adeptos_jogos, aplica logo na previsão do adepto
  if p_pontos_ajustados is not null and p_pontos_ajustados <> 0
     and coalesce(v_rec.jogo_id, '') <> ''
     and exists (select 1 from public.adeptos_jogos where jogo_id = v_rec.jogo_id) then
    insert into public.adeptos_previsoes (jogo_id, user_id, ajuste_manual, ajuste_nota, atualizado_em)
    values (v_rec.jogo_id, v_rec.user_id, p_pontos_ajustados, left(coalesce(p_resposta, 'Ajuste via reclamação'), 160), now())
    on conflict (jogo_id, user_id) do update
      set ajuste_manual = public.adeptos_previsoes.ajuste_manual + p_pontos_ajustados,
          ajuste_nota = left(coalesce(p_resposta, 'Ajuste via reclamação'), 160),
          atualizado_em = now();
  end if;

  update public.adeptos_reclamacoes
     set estado = coalesce(nullif(trim(p_estado), ''), 'resolvida'),
         pontos_ajustados = p_pontos_ajustados,
         resposta_gestor = left(coalesce(p_resposta, ''), 500),
         resolvido_por = v_admin,
         resolvido_em = now()
   where id = p_id;

  return jsonb_build_object('ok', true, 'resolvido_por', v_admin);
end;
$$;


-- ============================================================================
-- Atualização: controlo de notificação "Pontos dos jogos" + retry de 30 min
-- ============================================================================
ALTER TABLE public.adeptos_jogos
    ADD COLUMN IF NOT EXISTS pontos_notificados_at timestamptz,
    ADD COLUMN IF NOT EXISTS pontos_retry_at timestamptz,
    ADD COLUMN IF NOT EXISTS alerta_pontos_falha_enviado boolean NOT NULL DEFAULT false;


-- ============================================================================
-- Atualização: Conquistas em destaque (+10 min após "Pontos dos jogos")
-- e Ligas Privadas (pedidos por código + convites diretos de uso único)
-- ============================================================================
ALTER TABLE public.adeptos_jogos
    ADD COLUMN IF NOT EXISTS conquistas_notificadas_at timestamptz;

CREATE TABLE IF NOT EXISTS public.adeptos_ligas_pedidos (
    id bigserial PRIMARY KEY,
    liga_id uuid NOT NULL REFERENCES public.adeptos_ligas(id) ON DELETE CASCADE,
    user_id uuid NOT NULL,
    nome text NOT NULL,
    estado text NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente', 'aceite', 'recusado')),
    criado_em timestamptz NOT NULL DEFAULT now(),
    decidido_em timestamptz,
    UNIQUE (liga_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.adeptos_ligas_convites (
    token text PRIMARY KEY,
    liga_id uuid NOT NULL REFERENCES public.adeptos_ligas(id) ON DELETE CASCADE,
    criado_por uuid NOT NULL,
    usado_por uuid,
    usado_em timestamptz,
    expira_em timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
    criado_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.adeptos_ligas_pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.adeptos_ligas_convites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pedidos_ver" ON public.adeptos_ligas_pedidos;
CREATE POLICY "pedidos_ver" ON public.adeptos_ligas_pedidos FOR SELECT USING (
    auth.uid() = user_id OR EXISTS (
        SELECT 1 FROM public.adeptos_ligas l WHERE l.id = liga_id AND l.admin_id = auth.uid()
    )
);
DROP POLICY IF EXISTS "pedidos_inserir" ON public.adeptos_ligas_pedidos;
CREATE POLICY "pedidos_inserir" ON public.adeptos_ligas_pedidos FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "pedidos_admin" ON public.adeptos_ligas_pedidos;
CREATE POLICY "pedidos_admin" ON public.adeptos_ligas_pedidos FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.adeptos_ligas l WHERE l.id = liga_id AND l.admin_id = auth.uid())
);

DROP POLICY IF EXISTS "convites_admin" ON public.adeptos_ligas_convites;
CREATE POLICY "convites_admin" ON public.adeptos_ligas_convites FOR ALL USING (auth.uid() = criado_por);
