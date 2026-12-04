-- =====================================================================
-- Benfica Independente — CORREÇÕES de 26/11/2026
--
-- Como usar: Supabase → SQL Editor → New query → colar TUDO → Run.
-- No fim aparece uma tabela: cada linha deve dizer "tudo certo".
--
-- • Pode correr-se mais do que uma vez. Não apaga contas, mensagens, prognósticos nem marcações.
-- • Corre numa só transação: se alguma coisa falhar, nada muda.
-- • Substitui o que está nos ficheiros antigos (não voltar a correr os antigos).
--
-- O que corrige: acesso dos administradores, assistente de IA (só a função grava como "assistente"),
-- "Primeiro acesso" sem revelar quem é administrador, fecho dos prognósticos pela hora do apito,
-- limpeza dos prognósticos, Casas do Benfica só da lista oficial e travões contra abusos.
-- =====================================================================

begin;

-- ------------------------------ 0. Confirmar que a base já está montada ------------------------------
do $$
declare falta text;
begin
  select string_agg(t, ', ') into falta from unnest(array[
    'conversas', 'mensagens', 'gestores', 'sessoes_admin', 'admins_email', 'segredos', 'ia_uso', 'atividade',
    'sondagens', 'sondagem_votos', 'hdj_votos', 'estatisticas', 'alcance',
    'prognosticos', 'jogos_real', 'perguntas_programa', 'participacao_sync',
    'perfis', 'ranking_jogos', 'ranking_prognosticos']) t
  where to_regclass('public.' || t) is null;
  if falta is not null then
    raise exception 'Nada foi alterado. Faltam estas tabelas na base de dados: %. Envia esta mensagem a quem montou a app.', falta;
  end if;
end $$;

create extension if not exists http with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ------------------------------ 1. Quem é administrador (versão em vigor) ------------------------------
create or replace function public.bi_quem(p_gh text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  k text := encode(extensions.digest(coalesce(p_gh, ''), 'sha256'), 'hex');
  l text; r extensions.http_response; a json;
begin
  -- Entrada por email ou Google: o email tem de estar confirmado e na lista.
  if em <> '' then
    if not exists (select 1 from auth.users where id = auth.uid() and email_confirmed_at is not null) then raise exception 'sem acesso'; end if;
    select nome into l from admins_email where email = em;
    if l is null then raise exception 'sem acesso'; end if;
    return l;
  end if;
  -- Entrada de emergência do dono com a chave do GitHub.
  if coalesce(length(p_gh), 0) < 20 then raise exception 'sem acesso'; end if;
  select login into l from sessoes_admin where chave = k and ate > now();
  if l is not null then return l; end if;
  r := extensions.http((
    'GET', 'https://api.github.com/user',
    array[extensions.http_header('Authorization', 'Bearer ' || p_gh), extensions.http_header('User-Agent', 'benfica-independente-plataforma')],
    null, null)::extensions.http_request);
  if r.status <> 200 then raise exception 'sem acesso'; end if;
  l := (r.content::json) ->> 'login';
  r := extensions.http_get('https://raw.githubusercontent.com/benficaindependente/benfica-independente-dados/main/data/admins.json');
  if r.status = 404 then
    a := '{"donos": ["JoaoRebola"], "admins": []}'::json;
  elsif r.status <> 200 then
    raise exception 'sem acesso';
  else
    a := r.content::json;
  end if;
  if not exists (
    select 1 from json_array_elements_text(coalesce(a -> 'donos', '[]'::json)) x where lower(x) = lower(l)
    union all
    select 1 from json_array_elements_text(coalesce(a -> 'admins', '[]'::json)) x where lower(x) = lower(l)
  ) then raise exception 'sem acesso'; end if;
  delete from sessoes_admin where ate < now();
  insert into sessoes_admin values (k, l, now() + interval '15 minutes')
  on conflict (chave) do update set login = excluded.login, ate = excluded.ate;
  return l;
end $$;

-- Fase de testes: só se cria se não existir (o valor que lá estiver não muda).
do $$
begin
  if to_regprocedure('public.bi_modo_teste()') is null then
    create function public.bi_modo_teste() returns boolean language sql immutable as 'select true';
  end if;
end $$;

-- ------------------------------ 2. "Primeiro acesso" sem revelar quem é administrador ------------------------------
-- Responde sempre "sim" (versões antigas da plataforma continuam a funcionar). Quem não está na lista
-- pode confirmar o seu email, mas bi_quem não o deixa entrar.
create or replace function public.bi_convite_existe(p_email text) returns boolean
language sql security definer set search_path = public as $$
  select true;
$$;

-- ------------------------------ 3. Só a função do assistente grava como "assistente" ------------------------------
-- A app já instalada grava também algumas frases fixas como "assistente": só essas continuam a ser aceites.
-- Se a app mudar estas frases, é preciso atualizar esta lista.
create or replace function public.bi_texto_da_app(p_texto text) returns boolean
language sql stable security definer set search_path = public as $$
  select trim(p_texto) in (
    'Tem algum em especial com quem gostava de falar?',
    'Desse assunto não falamos aqui. 😉 Pergunta-me antes sobre o Benfica, a app ou o Benfica Independente.',
    'A publicidade paga aparece na app na barra por cima do menu. Se quiseres anunciar, diz-me a empresa, o que querem mostrar e o link, e eu passo a mensagem à equipa.',
    'Obrigado pelo apoio! Podes tornar-te apoiante em https://www.patreon.com/c/slbindependente/home. O valor ajuda a manter os vídeos, os artigos e a app.',
    'Os episódios da app tocam o vídeo correspondente do YouTube, com a imagem escondida. Encontras a lista no separador Podcasts e no separador Vídeos.',
    'Lamento o incómodo. Diz-me o que estavas a fazer e que telemóvel tens, para eu passar essa informação a quem trata da app.',
    'Gostamos de receber propostas de artigos. Escreve aqui a ideia e eu passo-a à equipa editorial.',
    'Olá! Diz-me em que posso ajudar.',
    'Sempre às ordens! Se precisares de mais alguma coisa, escreve.',
    'Obrigado pela tua mensagem. Já a passei aos elementos do Benfica Independente; assim que for possível, alguém te responde aqui.',
    'Combinado. O primeiro membro do BI disponível responde-te aqui e recebes um aviso.'
  ) or exists (
    select 1 from gestores g
    where trim(p_texto) = 'Combinado. A conversa fica para ' || g.nome || '; assim que possível responde-te aqui e recebes um aviso.'
  );
$$;

create or replace function public.bi_enviar(p_id uuid, p_token uuid, p_texto text, p_autor text default 'adepto')
returns json language plpgsql security definer set search_path = public as $$
begin
  if p_autor is null or p_autor not in ('adepto', 'assistente') then raise exception 'autor inválido'; end if;
  if not exists (select 1 from conversas where id = p_id and token = p_token) then raise exception 'conversa não encontrada'; end if;
  if coalesce(length(trim(p_texto)), 0) = 0 then raise exception 'mensagem vazia'; end if;
  if p_autor = 'assistente' and not bi_texto_da_app(p_texto) then raise exception 'autor inválido'; end if;
  if (select count(*) from mensagens where conversa = p_id) >= 300 then raise exception 'conversa demasiado longa'; end if;
  insert into mensagens (conversa, autor, texto) values (p_id, p_autor, left(trim(p_texto), 4000));
  update conversas set atualizado = now(), estado = case when p_autor = 'adepto' then 'nova' else estado end where id = p_id;
  return json_build_object('ok', true);
end $$;

-- Usada pela função "bi-assistente" com a chave de serviço do Supabase (a chave pública não lhe chega).
create or replace function public.bi_ia_responder(p_id uuid, p_token uuid, p_texto text)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from conversas where id = p_id and token = p_token) then raise exception 'conversa não encontrada'; end if;
  if coalesce(length(trim(p_texto)), 0) = 0 then raise exception 'mensagem vazia'; end if;
  if (select count(*) from mensagens where conversa = p_id) >= 300 then raise exception 'conversa demasiado longa'; end if;
  insert into mensagens (conversa, autor, texto) values (p_id, 'assistente', left(trim(p_texto), 4000));
  update conversas set atualizado = now() where id = p_id;
  return json_build_object('ok', true);
end $$;

-- ------------------------------ 4. Prognósticos: o servidor fecha-os à hora do apito ------------------------------
-- A hora vem de uma fonte em que o adepto não manda: o próprio servidor pergunta ao ESPN (de onde vêm os
-- identificadores dos jogos que a app usa) e guarda a resposta. A app não muda.
create table if not exists public.jogos_apito (
  jogo       text primary key,
  inicio     timestamptz not null,
  estado     text not null default 'pre',
  verificado timestamptz not null default now(),
  fonte      text not null default 'espn'
);
alter table public.jogos_apito enable row level security;
revoke all on public.jogos_apito from anon, authenticated;

create or replace function public.bi_apito(p_jogo text, out o_inicio timestamptz, out o_estado text, out o_desconhecido boolean)
language plpgsql security definer set search_path = public, extensions as $$
declare c jogos_apito; r extensions.http_response; j json; ini timestamptz;
begin
  o_desconhecido := false;
  select * into c from jogos_apito where jogo = p_jogo;
  if c.jogo is not null then
    o_inicio := c.inicio; o_estado := c.estado;
    -- Resposta recente antes do apito, ou apito já passado e estado confirmado no ESPN ('in'/'post'): não é preciso voltar a perguntar.
    if (now() < c.inicio and c.verificado > now() - interval '10 minutes')
       or (now() >= c.inicio and (c.estado in ('in', 'post') or c.verificado > now() - interval '10 minutes')) then return; end if;
  end if;
  if coalesce(p_jogo, '') !~ '^[0-9]{4,15}$' then o_desconhecido := c.jogo is null; return; end if;
  begin
    begin
      perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '2000');   -- a app só espera 3 segundos
    exception when others then null;
    end;
    r := extensions.http_get('https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=' || p_jogo);
    if r.status = 404 then
      o_desconhecido := c.jogo is null;
    elsif r.status = 200 then
      j := r.content::json -> 'header' -> 'competitions' -> 0;
      ini := (j ->> 'date')::timestamptz;
      if ini is not null then
        o_inicio := ini; o_estado := coalesce(j -> 'status' -> 'type' ->> 'state', 'pre');
        insert into jogos_apito (jogo, inicio, estado, verificado, fonte) values (p_jogo, o_inicio, o_estado, now(), 'espn')
        on conflict (jogo) do update set inicio = excluded.inicio, estado = excluded.estado, verificado = excluded.verificado, fonte = excluded.fonte;
      end if;
    end if;
  exception when others then
    null;   -- ESPN em baixo ou lento: fica o que já estava guardado
  end;
  begin
    perform extensions.http_reset_curlopt();
  exception when others then null;
  end;
end $$;

-- Um prognóstico só conta se foi enviado antes do apito (ou, sem hora conhecida, antes de o jogo ser fechado).
create or replace function public.bi_a_tempo(p_jogo text, p_quando timestamptz, p_fecho timestamptz) returns boolean
language sql stable security definer set search_path = public as $$
  select p_quando < coalesce((select inicio from jogos_apito where jogo = p_jogo), p_fecho, 'infinity'::timestamptz);
$$;

create or replace function public.bi_jogos_real_para_ranking() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into ranking_jogos (jogo, titulo, data, golos_b, golos_r)
  values (new.jogo, left(coalesce(new.titulo, ''), 120), coalesce(new.fechado, now()), new.golos_b, new.golos_r)
  on conflict (jogo) do update set golos_b = excluded.golos_b, golos_r = excluded.golos_r, titulo = excluded.titulo;
  -- Há prognósticos mas ainda não se sabe a hora do apito: tenta saber agora, para não contar os atrasados.
  if exists (select 1 from prognosticos where jogo = new.jogo) and not exists (select 1 from jogos_apito where jogo = new.jogo) then
    begin
      perform bi_apito(new.jogo);
    exception when others then null;
    end;
  end if;
  return new;
end $$;
drop trigger if exists jogos_real_ranking on public.jogos_real;
create trigger jogos_real_ranking after insert or update of golos_b, golos_r on public.jogos_real
  for each row execute function public.bi_jogos_real_para_ranking();
insert into public.ranking_jogos (jogo, titulo, data, golos_b, golos_r)
  select jogo, left(coalesce(titulo, ''), 120), coalesce(fechado, now()), golos_b, golos_r from public.jogos_real
  on conflict (jogo) do nothing;

-- Resultados que o robô publica (com ou sem onze). Um jogo estranho já não estraga os outros.
create or replace function public.bi_sincronizar_jogos() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare r extensions.http_response; j json;
begin
  if (select ultima from participacao_sync where id = 1) > now() - interval '5 minutes' then return; end if;
  update participacao_sync set ultima = now() where id = 1;
  begin
    begin
      perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '2000');
    exception when others then null;
    end;
    r := extensions.http_get('https://raw.githubusercontent.com/benficaindependente/benfica-independente-dados/main/data/jogos_reais.json');
    if r.status <> 200 then return; end if;
    for j in select * from json_array_elements(r.content::json) loop
      begin
        continue when coalesce(j ->> 'jogo', '') = '' or j ->> 'golos_b' is null or j ->> 'golos_r' is null;
        insert into jogos_real (jogo, titulo, golos_b, golos_r, onze, por)
        values (left(j ->> 'jogo', 40), left(coalesce(j ->> 'titulo', ''), 120), (j ->> 'golos_b')::int, (j ->> 'golos_r')::int,
                case when json_typeof(j -> 'onze') = 'array' then (j -> 'onze')::jsonb else '[]'::jsonb end, 'automático')
        on conflict (jogo) do update set titulo = excluded.titulo, golos_b = excluded.golos_b, golos_r = excluded.golos_r, onze = excluded.onze
          where jogos_real.por = 'automático';
      exception when others then null;
      end;
    end loop;
  exception when others then
    null;
  end;
  begin
    perform extensions.http_reset_curlopt();
  exception when others then null;
  end;
end $$;

-- Limpeza: um prognóstico só desaparece 5 dias depois de o jogo ter sido contado.
-- Se ninguém fechar o jogo, fica até 30 dias (para ainda poder ser fechado).
create or replace function public.bi_limpar_participacao() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from prognosticos p
   where p.quando < now() - interval '30 days'
      or exists (select 1 from ranking_jogos r where r.jogo = p.jogo and r.data < now() - interval '5 days');
  delete from jogos_real where fechado < now() - interval '10 days';
  delete from perguntas_programa where quando < now() - interval '30 days';
  perform bi_sincronizar_jogos();
end $$;

-- A mesma chamada de sempre (a app instalada continua a funcionar).
create or replace function public.bi_prognostico_enviar(
  p_jogo text, p_titulo text, p_dispositivo text, p_nome text, p_gb int, p_gr int, p_comentario text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); a record;
begin
  if coalesce(length(trim(p_nome)), 0) < 2 then raise exception 'Escreve o teu nome.'; end if;
  if p_gb is null or p_gr is null or p_gb not between 0 and 20 or p_gr not between 0 and 20 then raise exception 'Resultado inválido.'; end if;
  if coalesce(length(p_dispositivo), 0) < 8 or coalesce(length(p_jogo), 0) not between 1 and 40 then raise exception 'Pedido inválido.'; end if;
  -- ranking_jogos guarda para sempre os jogos fechados (jogos_real é limpo ao fim de 10 dias).
  if exists (select 1 from jogos_real where jogo = p_jogo) or exists (select 1 from ranking_jogos where jogo = p_jogo) then
    raise exception 'Este jogo já terminou.';
  end if;
  select * into a from bi_apito(p_jogo);
  if a.o_desconhecido then raise exception 'Jogo desconhecido.'; end if;
  if a.o_inicio is not null and (now() >= a.o_inicio or a.o_estado in ('in', 'post')) then
    raise exception 'O jogo já começou: os prognósticos fecharam.';
  end if;
  insert into prognosticos (jogo, titulo, dispositivo, nome, golos_b, golos_r, comentario)
  values (p_jogo, left(coalesce(p_titulo, ''), 120), left(p_dispositivo, 80), left(trim(p_nome), 40), p_gb, p_gr, left(coalesce(trim(p_comentario), ''), 280))
  on conflict (jogo, dispositivo) do update set nome = excluded.nome, golos_b = excluded.golos_b, golos_r = excluded.golos_r,
    comentario = excluded.comentario, quando = now();
  if uid is not null and exists (select 1 from perfis where user_id = uid) then
    insert into ranking_prognosticos (user_id, jogo, titulo, golos_b, golos_r)
    values (uid, p_jogo, left(coalesce(p_titulo, ''), 120), p_gb, p_gr)
    on conflict (user_id, jogo) do update set golos_b = excluded.golos_b, golos_r = excluded.golos_r, quando = now();
  end if;
  return json_build_object('ok', true);
end $$;

create or replace function public.bi_prognostico_meu(p_jogo text, p_dispositivo text) returns json
language plpgsql security definer set search_path = public as $$
declare m prognosticos; r jogos_real; tot int; ac int;
begin
  -- Num só pedido faz uma das duas consultas à internet, para não ultrapassar o tempo da app.
  if coalesce(p_jogo, '') ~ '^[0-9]{4,15}$' and not exists (select 1 from jogos_apito where jogo = p_jogo)
     and not exists (select 1 from ranking_jogos where jogo = p_jogo) then
    perform bi_apito(p_jogo);   -- guarda já a hora do apito, antes do jogo
  else
    perform bi_sincronizar_jogos();
  end if;
  select * into m from prognosticos where jogo = p_jogo and dispositivo = p_dispositivo;
  select * into r from jogos_real where jogo = p_jogo;
  select count(*) into tot from prognosticos where jogo = p_jogo;
  if r.jogo is not null then
    select count(*) into ac from prognosticos where jogo = p_jogo and golos_b = r.golos_b and golos_r = r.golos_r
      and bi_a_tempo(jogo, quando, r.fechado);
  end if;
  return json_build_object('enviado', m.jogo is not null, 'nome', m.nome, 'golos_b', m.golos_b, 'golos_r', m.golos_r,
    'comentario', m.comentario, 'fechado', r.jogo is not null, 'real_b', r.golos_b, 'real_r', r.golos_r,
    'acertou', case when r.jogo is not null and m.jogo is not null then (m.golos_b = r.golos_b and m.golos_r = r.golos_r and bi_a_tempo(m.jogo, m.quando, r.fechado)) end,
    'total', tot, 'total_acertaram', ac);
end $$;

create or replace function public.bi_admin_prognosticos(p_gh text, p_jogo text) returns json
language plpgsql security definer set search_path = public as $$
declare l text := bi_quem(p_gh); r jogos_real;
begin
  select * into r from jogos_real where jogo = p_jogo;
  return (select coalesce(json_agg(json_build_object('nome', nome, 'golos_b', golos_b, 'golos_r', golos_r, 'comentario', comentario,
      'quando', quando, 'acertou', case when r.jogo is not null then (golos_b = r.golos_b and golos_r = r.golos_r and bi_a_tempo(jogo, quando, r.fechado)) end)
      order by (r.jogo is not null and golos_b = r.golos_b and golos_r = r.golos_r and bi_a_tempo(jogo, quando, r.fechado)) desc, quando), '[]'::json)
    from prognosticos where jogo = p_jogo);
end $$;

-- Ranking: os prognósticos enviados depois do apito não contam (não são apagados).
create or replace function public.bi_ranking(p_limite int default 10) returns json
language plpgsql security definer set search_path = public as $$
declare ini timestamptz := bi_epoca_inicio(); uid uuid := auth.uid();
begin
  return (
    with pt as (
      select rp.user_id, count(*) jogos, count(*) filter (where rj.golos_b = rp.golos_b and rj.golos_r = rp.golos_r) acertos
      from ranking_prognosticos rp join ranking_jogos rj on rj.jogo = rp.jogo
      where rj.data >= ini and bi_a_tempo(rp.jogo, rp.quando, rj.data) group by rp.user_id
    ), cl as (
      select pt.user_id, pt.jogos, pt.acertos, pt.acertos * 3 pontos, rank() over (order by pt.acertos desc, pt.jogos asc) pos from pt
    ), nomes as (
      select cl.*, coalesce(nullif(case pf.mostrar when 'nome' then pf.nome else pf.alcunha end, ''), nullif(pf.nome, ''), nullif(pf.alcunha, ''), 'Adepto') nome
      from cl join perfis pf on pf.user_id = cl.user_id where pf.participacao
    )
    select json_build_object(
      'epoca', extract(year from ini)::int,
      'participantes', (select count(*) from nomes),
      'lista', coalesce((select json_agg(json_build_object('pos', pos, 'nome', nome, 'pontos', pontos, 'acertos', acertos, 'jogos', jogos, 'eu', coalesce(user_id = uid, false)) order by pos, nome)
                         from (select * from nomes order by pos, nome limit greatest(1, least(coalesce(p_limite, 10), 10))) t), '[]'::json),
      'meu', (select json_build_object('pos', pos, 'nome', nome, 'pontos', pontos, 'acertos', acertos, 'jogos', jogos) from nomes where user_id = uid),
      'historico', case when uid is null then '[]'::json else coalesce((
        select json_agg(json_build_object('titulo', rp.titulo, 'prog_b', rp.golos_b, 'prog_r', rp.golos_r, 'real_b', rj.golos_b, 'real_r', rj.golos_r,
          'pontos', case when rj.jogo is null then null when rj.golos_b = rp.golos_b and rj.golos_r = rp.golos_r and bi_a_tempo(rp.jogo, rp.quando, rj.data) then 3 else 0 end) order by coalesce(rj.data, rp.quando) desc)
        from ranking_prognosticos rp left join ranking_jogos rj on rj.jogo = rp.jogo
        where rp.user_id = uid and coalesce(rj.data, rp.quando) >= ini), '[]'::json) end
    )
  );
end $$;

create or replace function public.bi_admin_ranking(p_gh text) returns json
language plpgsql security definer set search_path = public as $$
declare l text := bi_quem(p_gh); ini timestamptz := bi_epoca_inicio();
begin
  return json_build_object(
    'epoca', extract(year from ini)::int,
    'jogos', coalesce((select json_agg(json_build_object('jogo', jogo, 'titulo', titulo, 'golos_b', golos_b, 'golos_r', golos_r, 'data', data,
        'prognosticos', (select count(*) from ranking_prognosticos rp where rp.jogo = rj.jogo),
        'acertos', (select count(*) from ranking_prognosticos rp where rp.jogo = rj.jogo and rp.golos_b = rj.golos_b and rp.golos_r = rj.golos_r and bi_a_tempo(rp.jogo, rp.quando, rj.data))) order by data desc)
      from (select * from ranking_jogos where data >= ini order by data desc limit 40) rj), '[]'::json),
    'lista', coalesce((
      select json_agg(x order by x.acertos desc, x.jogos asc, x.nome) from (
        select pf.user_id, pf.nome as nome_real, pf.alcunha, pf.mostrar,
          coalesce(nullif(case pf.mostrar when 'nome' then pf.nome else pf.alcunha end, ''), nullif(pf.nome, ''), nullif(pf.alcunha, ''), 'Adepto') nome,
          count(rj.jogo) filter (where bi_a_tempo(rp.jogo, rp.quando, rj.data)) jogos,
          count(*) filter (where rj.golos_b = rp.golos_b and rj.golos_r = rp.golos_r and bi_a_tempo(rp.jogo, rp.quando, rj.data)) acertos,
          count(*) filter (where rj.golos_b = rp.golos_b and rj.golos_r = rp.golos_r and bi_a_tempo(rp.jogo, rp.quando, rj.data)) * 3 pontos,
          pf.criado
        from perfis pf left join ranking_prognosticos rp on rp.user_id = pf.user_id
          left join ranking_jogos rj on rj.jogo = rp.jogo and rj.data >= ini
        group by pf.user_id, pf.nome, pf.alcunha, pf.mostrar, pf.criado) x), '[]'::json));
end $$;

-- ------------------------------ 5. Travões contra abusos ------------------------------
-- Muitos adeptos partilham o mesmo endereço (rede móvel), por isso os limites são folgados.
-- O endereço nunca é guardado: só um resumo baralhado, que muda todos os dias e é apagado ao fim de 2 dias.
create table if not exists public.travao_sal (id int primary key, sal text not null);
create table if not exists public.travao (chave text not null, hora timestamptz not null, n int not null default 0, primary key (chave, hora));
alter table public.travao_sal enable row level security;
alter table public.travao enable row level security;
revoke all on public.travao_sal, public.travao from anon, authenticated;
insert into public.travao_sal (id, sal) values (1, gen_random_uuid()::text) on conflict (id) do nothing;

-- Soma p_quantos ao contador desta hora; devolve false se passou do limite.
create or replace function public.bi_travao(p_tipo text, p_quantos int, p_limite int) returns boolean
language plpgsql security definer set search_path = public as $$
declare h json; ip text; a inet; k text; v int;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
    ip := coalesce(nullif(h ->> 'cf-connecting-ip', ''), nullif(trim(split_part(h ->> 'x-forwarded-for', ',', 1)), ''));
    if ip is null then return true; end if;
    a := ip::inet;
    if family(a) = 6 then a := network(set_masklen(a, 64)); end if;   -- em IPv6 conta a rede da casa/telemóvel
  exception when others then
    return true;
  end;
  select md5(sal || (now() at time zone 'utc')::date::text || a::text) into k from travao_sal where id = 1;
  insert into travao (chave, hora, n) values (p_tipo || ':' || k, date_trunc('hour', now()), greatest(coalesce(p_quantos, 1), 0))
  on conflict (chave, hora) do update set n = least(travao.n + excluded.n, 1000000000)
  returning n into v;
  if random() < 0.01 then delete from travao where hora < now() - interval '2 days'; end if;
  return v <= p_limite;
end $$;

create or replace function public.bi_votar(p_sondagem bigint, p_dispositivo text, p_opcao int) returns json
language plpgsql security definer set search_path = public as $$
declare s sondagens;
begin
  if coalesce(length(p_dispositivo), 0) not between 8 and 64 then return json_build_object('ok', false); end if;
  select * into s from sondagens where id = p_sondagem and aprovada_por is not null;
  if s.id is null or s.fechada or (s.fecha is not null and s.fecha <= now())
     or p_opcao is null or p_opcao < 0 or p_opcao >= jsonb_array_length(s.opcoes) then
    return json_build_object('ok', false);
  end if;
  if exists (select 1 from sondagem_votos where sondagem = p_sondagem and dispositivo = p_dispositivo) then
    return json_build_object('ok', true);
  end if;
  -- No máximo 200 votos novos por hora, por sondagem, a partir do mesmo endereço.
  if not bi_travao('voto' || p_sondagem, 1, 200) then return json_build_object('ok', false); end if;
  insert into sondagem_votos (sondagem, dispositivo, opcao) values (p_sondagem, p_dispositivo, p_opcao)
  on conflict (sondagem, dispositivo) do nothing;
  return json_build_object('ok', true);
end $$;

create table if not exists public.hdj_estado (
  jogo    text primary key,
  titulo  text not null default '',
  aberto  timestamptz not null default now(),
  fechado timestamptz,
  por     text
);
alter table public.hdj_estado enable row level security;
revoke all on public.hdj_estado from anon, authenticated;

create or replace function public.bi_hdj(p_jogo text, p_dispositivo text) returns json
language sql security definer set search_path = public as $$
  select json_build_object(
    'total', (select count(*) from hdj_votos where jogo = p_jogo),
    'meu', (select jogador from hdj_votos where jogo = p_jogo and dispositivo = p_dispositivo),
    'fechado', (select fechado from hdj_estado where jogo = p_jogo),
    'votos', (select coalesce(json_agg(json_build_object('jogador', jogador, 'n', n) order by n desc, jogador), '[]'::json)
              from (select jogador, count(*) n from hdj_votos where jogo = p_jogo group by jogador) x));
$$;

create or replace function public.bi_hdj_votar(p_jogo text, p_titulo text, p_dispositivo text, p_jogador text) returns json
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(length(p_dispositivo), 0) between 8 and 64 and coalesce(length(p_jogo), 0) between 1 and 40
     and coalesce(length(p_jogador), 0) between 2 and 60
     and not exists (select 1 from hdj_estado where jogo = p_jogo and fechado is not null and fechado <= now())
     and not exists (select 1 from hdj_votos where jogo = p_jogo and dispositivo = p_dispositivo) then
    if bi_travao('hdj' || p_jogo, 1, 200) then
      insert into hdj_votos (jogo, titulo, dispositivo, jogador)
      values (p_jogo, left(coalesce(p_titulo, ''), 120), p_dispositivo, p_jogador)
      on conflict (jogo, dispositivo) do nothing;
    end if;
  end if;
  return bi_hdj(p_jogo, p_dispositivo);
end $$;

-- Estatísticas: a mesma peça repetida no mesmo envio passa a contar uma vez só (com os mesmos máximos),
-- e há um máximo por hora a partir do mesmo endereço. Quando passa do limite, ignora sem dar erro.
create or replace function public.bi_contar(p_dispositivo text, p_eventos json) returns json
language plpgsql security definer set search_path = public as $$
declare
  e record; n int := 0;
  hoje date := (now() at time zone 'Europe/Lisbon')::date;
begin
  if not bi_travao('contar-pedidos', 1, 1500) then return json_build_object('ok', true, 'contados', 0); end if;
  for e in
    select left(coalesce(x ->> 'p', ''), 60) as p,
           least(sum(greatest(coalesce((x ->> 'v')::int, 0), 0)), 300)::int as v,
           least(sum(greatest(coalesce((x ->> 'c')::int, 0), 0)), 30)::int as c
    from (select t.x from json_array_elements(p_eventos) as t(x) limit 60) s
    group by 1
  loop
    continue when e.p = '' or (e.v = 0 and e.c = 0);
    continue when e.v > 0 and not bi_travao('contar-vistas', e.v, 30000);
    continue when e.c > 0 and not bi_travao('contar-cliques', e.c, 1000);
    insert into estatisticas (peca, dia, impressoes, cliques) values (e.p, hoje, e.v, e.c)
    on conflict (peca, dia) do update set impressoes = estatisticas.impressoes + excluded.impressoes,
                                         cliques = estatisticas.cliques + excluded.cliques;
    if coalesce(length(p_dispositivo), 0) between 8 and 64 then
      insert into alcance values (e.p, hoje, p_dispositivo) on conflict do nothing;
    end if;
    n := n + 1;
  end loop;
  if random() < 0.01 then delete from alcance where dia < hoje - 100; end if;
  return json_build_object('ok', true, 'contados', n);
end $$;

-- ------------------------------ 6. Casas do Benfica: só as da lista oficial ------------------------------
create table if not exists public.casas_visitadas (
  user_id     uuid not null references auth.users (id) on delete cascade,
  casa        text not null,
  nome        text not null default '',
  cidade      text not null default '',
  pais        text not null default '',
  estrangeiro boolean not null default false,
  estrelas    smallint check (estrelas between 1 and 5),
  quando      timestamptz not null default now(),
  primary key (user_id, casa)
);
alter table public.casas_visitadas add column if not exists estrelas smallint check (estrelas between 1 and 5);
alter table public.casas_visitadas enable row level security;
revoke all on public.casas_visitadas from anon, authenticated;

create table if not exists public.casas_oficiais (
  id          text primary key,
  nome        text not null,
  cidade      text not null default '',
  pais        text not null default '',
  estrangeiro boolean not null default false
);
alter table public.casas_oficiais enable row level security;
revoke all on public.casas_oficiais from anon, authenticated;

-- Quantas marcações cada conta fez em cada dia.
create table if not exists public.casas_uso (
  user_id uuid not null references auth.users (id) on delete cascade,
  dia     date not null,
  n       int not null default 0,
  primary key (user_id, dia)
);
alter table public.casas_uso enable row level security;
revoke all on public.casas_uso from anon, authenticated;

-- Lista oficial: 166 casas, gerada a partir de data/casas.json (repositório benfica-independente-dados).
insert into public.casas_oficiais (id, nome, cidade, pais, estrangeiro) values
 ('n-casa-benfica-benguela', 'Casa Benfica Benguela', 'Benguela', 'Angola', true),
 ('c251', 'Casa Benfica Cidade da Praia', 'Cidade da Praia', 'Cabo Verde', true),
 ('n-casa-benfica-pretoria', 'Casa Benfica Pretória', 'Pretória', 'África do Sul', true),
 ('c170', 'Casa Benfica Vila Real de Santo António', 'Vila Real de Santo António', 'Portugal', false),
 ('c61', 'Casa Benfica Albufeira', 'Albufeira', 'Portugal', false),
 ('c41', 'Casa Benfica Faro', 'Faro', 'Portugal', false),
 ('c242', 'Casa Benfica Lagos', 'Lagos', 'Portugal', false),
 ('c147', 'Casa Benfica Olhão', 'Olhão', 'Portugal', false),
 ('c53', 'Casa Benfica Portimão', 'Portimão', 'Portugal', false),
 ('c237', 'Casa Benfica Quarteira', 'Quarteira', 'Portugal', false),
 ('c209', 'Casa Benfica São Brás de Alportel', 'São Brás de Alportel', 'Portugal', false),
 ('c36', 'Casa Benfica Tavira', 'Tavira', 'Portugal', false),
 ('f12', 'Filial Sport Algoz e Benfica', 'Algoz', 'Portugal', false),
 ('c155', 'Casa Benfica Avis', 'Avis', 'Portugal', false),
 ('c1', 'Casa Benfica Campo Maior', 'Campo Maior', 'Portugal', false),
 ('c202', 'Casa Benfica Castelo de Vide', 'Castelo de Vide', 'Portugal', false),
 ('c146', 'Casa Benfica Elvas', 'Elvas', 'Portugal', false),
 ('c67', 'Casa Benfica Évora', 'Évora', 'Portugal', false),
 ('c44', 'Casa Benfica Portalegre', 'Portalegre', 'Portugal', false),
 ('c121', 'Casa Benfica Reguengos de Monsaraz', 'Reguengos de Monsaraz', 'Portugal', false),
 ('c140', 'Casa Benfica Vendas Novas', 'Vendas Novas', 'Portugal', false),
 ('c92', 'Casa Benfica Viana do Alentejo', 'Viana do Alentejo', 'Portugal', false),
 ('c115', 'Casa Benfica Vila Viçosa', 'Vila Viçosa', 'Portugal', false),
 ('f14', 'Filial Benfica Sport Arronches e Benfica', 'Arronches', 'Portugal', false),
 ('n-casa-benfica-goa', 'Casa Benfica Goa', 'Goa', 'Índia', true),
 ('c249', 'Casa Benfica Alcácer do Sal', 'Alcácer do Sal', 'Portugal', false),
 ('c220', 'Casa Benfica Almodôvar', 'Almodôvar', 'Portugal', false),
 ('c25', 'Casa Benfica Beja', 'Beja', 'Portugal', false),
 ('c159', 'Casa Benfica Castro Verde', 'Castro Verde', 'Portugal', false),
 ('c72', 'Casa Benfica Grândola', 'Grândola', 'Portugal', false),
 ('c78', 'Casa Benfica Moura', 'Moura', 'Portugal', false),
 ('c14', 'Casa Benfica Santiago do Cacém', 'Santiago do Cacém', 'Portugal', false),
 ('n-casa-benfica-serpa', 'Casa Benfica Serpa', 'Serpa', 'Portugal', false),
 ('c142', 'Casa Benfica Sines', 'Sines', 'Portugal', false),
 ('c204', 'Casa Benfica Fornos de Algodres', 'Fornos de Algodres', 'Portugal', false),
 ('c42', 'Casa Benfica Guarda', 'Guarda', 'Portugal', false),
 ('c151', 'Casa Benfica Meda', 'Meda', 'Portugal', false),
 ('c132', 'Casa Benfica Sabugal', 'Sabugal', 'Portugal', false),
 ('c178', 'Casa Benfica Trancoso', 'Trancoso', 'Portugal', false),
 ('c163', 'Casa Benfica Canas de Senhorim', 'Canas de Senhorim', 'Portugal', false),
 ('c149', 'Casa Benfica Carregal do Sal', 'Carregal do Sal', 'Portugal', false),
 ('c126', 'Casa Benfica Castro Daire', 'Castro Daire', 'Portugal', false),
 ('c162', 'Casa Benfica Moimenta da Beira', 'Moimenta da Beira', 'Portugal', false),
 ('c156', 'Casa Benfica Mortágua', 'Mortágua', 'Portugal', false),
 ('c197', 'Casa Benfica Penalva do Castelo', 'Penalva do Castelo', 'Portugal', false),
 ('c201', 'Casa Benfica Santa Comba Dão', 'Santa Comba Dão', 'Portugal', false),
 ('c181', 'Casa Benfica Sernancelhe', 'Sernancelhe', 'Portugal', false),
 ('c40', 'Casa Benfica Tondela', 'Tondela', 'Portugal', false),
 ('c168', 'Casa Benfica Viseu', 'Viseu', 'Portugal', false),
 ('c206', 'Casa Benfica Alcains', 'Alcains', 'Portugal', false),
 ('c177', 'Casa Benfica Belmonte', 'Belmonte', 'Portugal', false),
 ('c77', 'Casa Benfica Castelo Branco', 'Castelo Branco', 'Portugal', false),
 ('c60', 'Casa Benfica Covilhã', 'Covilhã', 'Portugal', false),
 ('c109', 'Casa Benfica Fundão', 'Fundão', 'Portugal', false),
 ('c198', 'Casa Benfica Idanha-a-Nova', 'Idanha-a-Nova', 'Portugal', false),
 ('c215', 'Casa Benfica Oleiros', 'Oleiros', 'Portugal', false),
 ('c182', 'Casa Benfica Paúl', 'Paúl', 'Portugal', false),
 ('c153', 'Casa Benfica Proença-a-Nova', 'Proença-a-Nova', 'Portugal', false),
 ('c216', 'Casa Benfica Teixoso', 'Teixoso', 'Portugal', false),
 ('c203', 'Casa Benfica Vila de Rei', 'Vila de Rei', 'Portugal', false),
 ('f4', 'Filial Sport Tortosendo e Benfica', 'Tortosendo', 'Portugal', false),
 ('c117', 'Casa Benfica Águeda', 'Águeda', 'Portugal', false),
 ('c230', 'Casa Benfica Albergaria-a-Velha', 'Albergaria-a-Velha', 'Portugal', false),
 ('c66', 'Casa Benfica Ansião', 'Ansião', 'Portugal', false),
 ('c119', 'Casa Benfica Arganil', 'Arganil', 'Portugal', false),
 ('c164', 'Casa Benfica Bairrada', 'Bairrada', 'Portugal', false),
 ('c62', 'Casa Benfica Coimbra', 'Coimbra', 'Portugal', false),
 ('c173', 'Casa Benfica Condeixa', 'Condeixa', 'Portugal', false),
 ('n-casa-benfica-estarreja', 'Casa Benfica Estarreja', 'Estarreja', 'Portugal', false),
 ('c49', 'Casa Benfica Figueira da Foz', 'Figueira da Foz', 'Portugal', false),
 ('n-casa-benfica-mira', 'Casa Benfica Mira', 'Mira', 'Portugal', false),
 ('n-casa-benfica-miranda-do-corvo', 'Casa Benfica Miranda do Corvo', 'Miranda do Corvo', 'Portugal', false),
 ('c171', 'Casa Benfica Montemor-o-Velho', 'Montemor-o-Velho', 'Portugal', false),
 ('c130', 'Casa Benfica Murtosa', 'Murtosa', 'Portugal', false),
 ('c8', 'Casa Benfica Oliveira de Azeméis', 'Oliveira de Azeméis', 'Portugal', false),
 ('c106', 'Casa Benfica Ovar', 'Ovar', 'Portugal', false),
 ('c221', 'Casa Benfica Penacova', 'Penacova', 'Portugal', false),
 ('c10', 'Casa Benfica Pombal', 'Pombal', 'Portugal', false),
 ('c144', 'Casa Benfica São João da Madeira', 'São João da Madeira', 'Portugal', false),
 ('f10', 'Sport Castanheira de Pera e Benfica', 'Castanheira de Pera', 'Portugal', false),
 ('c218', 'Casa Benfica Arouca', 'Arouca', 'Portugal', false),
 ('c253', 'Casa Benfica Cinfães', 'Cinfães', 'Portugal', false),
 ('c90', 'Casa Benfica Espinho', 'Espinho', 'Portugal', false),
 ('c94', 'Casa Benfica Freamunde', 'Freamunde', 'Portugal', false),
 ('c179', 'Casa Benfica Gondomar', 'Gondomar', 'Portugal', false),
 ('c26', 'Casa Benfica Lousada', 'Lousada', 'Portugal', false),
 ('c35', 'Casa Benfica Alpendorada', 'Alpendorada', 'Portugal', false),
 ('c33', 'Casa Benfica Marco de Canaveses', 'Marco de Canaveses', 'Portugal', false),
 ('c137', 'Casa Benfica Matosinhos', 'Matosinhos', 'Portugal', false),
 ('c116', 'Casa Benfica Paredes', 'Paredes', 'Portugal', false),
 ('c12', 'Casa Benfica Porto', 'Porto', 'Portugal', false),
 ('c127', 'Casa Benfica Resende', 'Resende', 'Portugal', false),
 ('c160', 'Casa Benfica Santo Tirso', 'Santo Tirso', 'Portugal', false),
 ('c183', 'Casa Benfica Vila Meã', 'Vila Meã', 'Portugal', false),
 ('c185', 'Casa Benfica Vila Nova de Gaia', 'Vila Nova de Gaia', 'Portugal', false),
 ('c241', 'Casa Benfica Batalha', 'Batalha', 'Portugal', false),
 ('c2', 'Casa Benfica Caldas da Rainha', 'Caldas da Rainha', 'Portugal', false),
 ('c13', 'Casa Benfica Leiria', 'Leiria', 'Portugal', false),
 ('c39', 'Casa Benfica Mira de Aire', 'Mira de Aire', 'Portugal', false),
 ('n-casa-benfica-moita-e-marinha-grande', 'Casa Benfica Moita e Marinha Grande', 'Moita e Marinha Grande', 'Portugal', false),
 ('c81', 'Casa Benfica Peniche', 'Peniche', 'Portugal', false),
 ('n-casa-benfica-torres-vedras', 'Casa Benfica Torres Vedras', 'Torres Vedras', 'Portugal', false),
 ('c223', 'Casa Benfica Algueirão-Mem Martins', 'Algueirão-Mem Martins', 'Portugal', false),
 ('c11', 'Casa Benfica Almada', 'Almada', 'Portugal', false),
 ('c231', 'Casa Benfica Charneca de Caparica', 'Charneca de Caparica', 'Portugal', false),
 ('n-casa-benfica-loures', 'Casa Benfica Loures', 'Loures', 'Portugal', false),
 ('n-casa-benfica-montijo', 'Casa Benfica Montijo', 'Montijo', 'Portugal', false),
 ('n-casa-benfica-palmela', 'Casa Benfica Palmela', 'Palmela', 'Portugal', false),
 ('c228', 'Casa Benfica Quinta do Conde', 'Quinta do Conde', 'Portugal', false),
 ('c236', 'Casa Benfica Seixal', 'Seixal', 'Portugal', false),
 ('n-casa-benfica-sesimbra', 'Casa Benfica Sesimbra', 'Sesimbra', 'Portugal', false),
 ('c235', 'Casa Benfica TAP', 'TAP', 'Portugal', false),
 ('c57', 'Casa Benfica Vila Franca de Xira', 'Vila Franca de Xira', 'Portugal', false),
 ('c248', 'Casa Benfica Castanheira do Ribatejo', 'Castanheira do Ribatejo', 'Portugal', false),
 ('c17', 'Casa Benfica Cambridge', 'Cambridge', 'EUA', true),
 ('c65', 'Casa Benfica Cumberland', 'Cumberland', 'EUA', true),
 ('c167', 'Casa Benfica Danbury', 'Danbury', 'EUA', true),
 ('n-casa-benfica-fall-river', 'Casa Benfica Fall River', 'Fall River', 'EUA', true),
 ('c210', 'Casa Benfica Hartford', 'Hartford', 'EUA', true),
 ('c27', 'Casa Benfica New Bedford', 'New Bedford', 'EUA', true),
 ('n-casa-benfica-philadelphia', 'Casa Benfica Philadelphia', 'Philadelphia', 'EUA', true),
 ('c21', 'Casa Benfica San José', 'San José', 'EUA', true),
 ('c6', 'Casa Benfica Toronto', 'Toronto', 'Canadá', true),
 ('f25', 'Sport Montreal e Benfica', 'Montreal', 'Canadá', true),
 ('f21', 'Filial Sport Newark e Benfica', 'Newark', 'EUA', true),
 ('n-casa-benfica-bruxelas', 'Casa Benfica Bruxelas', 'Bruxelas', 'Bélgica', true),
 ('c37', 'Casa Benfica Genebra', 'Genebra', 'Suíça', true),
 ('c104', 'Casa Benfica Gross-Umstadt', 'Gross-Umstadt', 'Alemanha', true),
 ('c225', 'Casa Benfica Lenzburg', 'Lenzburg', 'Suíça', true),
 ('c250', 'Casa Benfica Londres', 'Londres', 'Reino Unido', true),
 ('n-casa-benfica-luxemburgo', 'Casa Benfica Luxemburgo', 'Luxemburgo', 'Luxemburgo', true),
 ('n-casa-benfica-paris', 'Casa Benfica Paris', 'Paris', 'França', true),
 ('c252', 'Casa Benfica Romont', 'Romont', 'Suíça', true),
 ('c107', 'Casa Benfica Rorschach', 'Rorschach', 'Suíça', true),
 ('c224', 'Casa Benfica Tourcoing', 'Tourcoing', 'França', true),
 ('c100', 'Casa Benfica Zurique', 'Zurique', 'Suíça', true),
 ('f27', 'Filial Sport Lausanne e Benfica', 'Lausanne', 'Suíça', true),
 ('c43', 'Casa Benfica Ilha Terceira', 'Ilha Terceira', 'Portugal', false),
 ('c136', 'Casa Benfica Barcelos', 'Barcelos', 'Portugal', false),
 ('c7', 'Casa Benfica Braga', 'Braga', 'Portugal', false),
 ('c112', 'Casa Benfica Celorico de Basto', 'Celorico de Basto', 'Portugal', false),
 ('c45', 'Casa Benfica Fafe', 'Fafe', 'Portugal', false),
 ('c20', 'Casa Benfica Viana do Castelo', 'Viana do Castelo', 'Portugal', false),
 ('c192', 'Casa Benfica Vila Nova de Cerveira', 'Vila Nova de Cerveira', 'Portugal', false),
 ('c63', 'Casa Benfica Vila Nova de Famalicão', 'Vila Nova de Famalicão', 'Portugal', false),
 ('n-casa-benfica-vila-praia-de-ancora', 'Casa Benfica Vila Praia de Âncora', 'Vila Praia de Âncora', 'Portugal', false),
 ('c189', 'Casa Benfica Vizela', 'Vizela', 'Portugal', false),
 ('c38', 'Casa Benfica Abrantes', 'Abrantes', 'Portugal', false),
 ('c135', 'Casa Benfica Alpiarça', 'Alpiarça', 'Portugal', false),
 ('c226', 'Casa Benfica Alvaiázere', 'Alvaiázere', 'Portugal', false),
 ('c47', 'Casa Benfica Alverca do Ribatejo', 'Alverca do Ribatejo', 'Portugal', false),
 ('c91', 'Casa Benfica Aveiras de Cima', 'Aveiras de Cima', 'Portugal', false),
 ('c122', 'Casa Benfica Entroncamento', 'Entroncamento', 'Portugal', false),
 ('c194', 'Casa Benfica Golegã', 'Golegã', 'Portugal', false),
 ('c58', 'Casa Benfica Ourém', 'Ourém', 'Portugal', false),
 ('c4', 'Casa Benfica Santarém', 'Santarém', 'Portugal', false),
 ('c3', 'Casa Benfica Tomar', 'Tomar', 'Portugal', false),
 ('c51', 'Casa Benfica Torres Novas', 'Torres Novas', 'Portugal', false),
 ('c217', 'Casa Benfica Alfândega da Fé', 'Alfândega da Fé', 'Portugal', false),
 ('c188', 'Casa Benfica Lamego', 'Lamego', 'Portugal', false),
 ('c227', 'Casa Benfica Mogadouro', 'Mogadouro', 'Portugal', false),
 ('c111', 'Casa Benfica Peso da Régua', 'Peso da Régua', 'Portugal', false),
 ('c103', 'Casa Benfica Tabuaço', 'Tabuaço', 'Portugal', false),
 ('c86', 'Casa Benfica Vila Nova de Foz Côa', 'Vila Nova de Foz Côa', 'Portugal', false),
 ('c191', 'Casa Benfica Vila Pouca de Aguiar', 'Vila Pouca de Aguiar', 'Portugal', false),
 ('f24', 'Filial Sport Vila Real e Benfica', 'Vila Real', 'Portugal', false)
on conflict (id) do update set nome = excluded.nome, cidade = excluded.cidade, pais = excluded.pais, estrangeiro = excluded.estrangeiro;

-- Marcações que já existem: o nome, a cidade, o país e "estrangeiro" passam a ser os da lista oficial.
update public.casas_visitadas v set nome = o.nome, cidade = o.cidade, pais = o.pais, estrangeiro = o.estrangeiro
  from public.casas_oficiais o
 where o.id = v.casa and (v.nome, v.cidade, v.pais, v.estrangeiro) is distinct from (o.nome, o.cidade, o.pais, o.estrangeiro);

drop function if exists public.bi_casa_marcar(text, text, text, text, boolean);   -- versão sem estrelas, se existir
-- A mesma chamada de sempre: o nome, a cidade, o país e "estrangeiro" enviados pela app são ignorados.
create or replace function public.bi_casa_marcar(p_casa text, p_nome text default '', p_cidade text default '', p_pais text default '', p_estrangeiro boolean default false, p_estrelas int default null) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c casas_oficiais; v int;
begin
  if uid is null or not exists (select 1 from perfis where user_id = uid) then raise exception 'Entra na tua conta.'; end if;
  select * into c from casas_oficiais where id = p_casa;
  if c.id is null then raise exception 'Casa inválida.'; end if;
  -- 600 por dia: chega para marcar todas as casas (e repor a cópia do telemóvel) várias vezes.
  insert into casas_uso (user_id, dia, n) values (uid, current_date, 1)
  on conflict (user_id, dia) do update set n = casas_uso.n + 1
  returning n into v;
  if v > 600 then raise exception 'Marcaste muitas casas hoje. Volta amanhã.'; end if;
  if random() < 0.02 then delete from casas_uso where dia < current_date - 7; end if;
  insert into casas_visitadas (user_id, casa, nome, cidade, pais, estrangeiro, estrelas)
  values (uid, c.id, c.nome, c.cidade, c.pais, c.estrangeiro, case when p_estrelas between 1 and 5 then p_estrelas end)
  on conflict (user_id, casa) do update set nome = excluded.nome, cidade = excluded.cidade, pais = excluded.pais, estrangeiro = excluded.estrangeiro,
    estrelas = coalesce(excluded.estrelas, casas_visitadas.estrelas);
  return json_build_object('ok', true);
end $$;

create or replace function public.bi_casa_estrelas(p_casa text, p_estrelas int) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Entra na tua conta.'; end if;
  update casas_visitadas set estrelas = case when p_estrelas between 1 and 5 then p_estrelas end where user_id = uid and casa = p_casa;
  return json_build_object('ok', true);
end $$;

create or replace function public.bi_casa_remover(p_casa text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Entra na tua conta.'; end if;
  delete from casas_visitadas where user_id = uid and casa = p_casa;
  return json_build_object('ok', true);
end $$;

create or replace function public.bi_minhas_casas() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '[]'::json; end if;
  return coalesce((select json_agg(json_build_object('casa', casa, 'estrelas', estrelas) order by quando desc) from casas_visitadas where user_id = uid), '[]'::json);
end $$;

-- Contagens e rankings: só contam as casas da lista oficial.
create or replace function public.bi_casas_contagem() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_object_agg(casa, json_build_object('n', n, 'media', media, 'votos', votos)), '{}'::json)
  from (select v.casa, count(*) n, round(avg(v.estrelas)::numeric, 1) media, count(v.estrelas) votos
        from casas_visitadas v join casas_oficiais o on o.id = v.casa group by v.casa) x
$$;

create or replace function public.bi_ranking_casas(p_limite int default 10) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  return (
    with t as (
      select cv.user_id, count(*) total, count(*) filter (where not o.estrangeiro) pt, count(*) filter (where o.estrangeiro) ext
      from casas_visitadas cv join casas_oficiais o on o.id = cv.casa join perfis pf on pf.user_id = cv.user_id
      where pf.participacao group by cv.user_id
    ), cl as (
      select t.*, rank() over (order by t.total desc, t.ext desc) pos from t
    ), nomes as (
      select cl.*, coalesce(nullif(case pf.mostrar when 'nome' then pf.nome else pf.alcunha end, ''), nullif(pf.nome, ''), nullif(pf.alcunha, ''), 'Adepto') nome
      from cl join perfis pf on pf.user_id = cl.user_id where pf.participacao
    )
    select json_build_object(
      'participantes', (select count(*) from nomes),
      'lista', coalesce((select json_agg(json_build_object('pos', pos, 'nome', nome, 'total', total, 'pt', pt, 'ext', ext, 'eu', coalesce(user_id = uid, false)) order by pos, nome)
                         from (select * from nomes order by pos, nome limit greatest(1, least(coalesce(p_limite, 10), 10))) x), '[]'::json),
      'meu', (select json_build_object('pos', pos, 'nome', nome, 'total', total, 'pt', pt, 'ext', ext) from nomes where user_id = uid)
    )
  );
end $$;

create or replace function public.bi_admin_casas(p_gh text) returns json
language plpgsql security definer set search_path = public as $$
declare l text := bi_quem(p_gh);
begin
  return json_build_object(
    'lista', coalesce((select json_agg(x order by x.total desc, x.estrangeiro desc, x.nome) from (
      select pf.user_id, pf.nome as nome_real, pf.alcunha, pf.pais, pf.localidade,
        coalesce(nullif(case pf.mostrar when 'nome' then pf.nome else pf.alcunha end, ''), nullif(pf.nome, ''), nullif(pf.alcunha, ''), 'Adepto') nome,
        count(*) total,
        count(*) filter (where not o.estrangeiro) portugal,
        count(*) filter (where o.estrangeiro) estrangeiro
      from perfis pf join casas_visitadas cv on cv.user_id = pf.user_id join casas_oficiais o on o.id = cv.casa
      where pf.participacao
      group by pf.user_id, pf.nome, pf.alcunha, pf.pais, pf.localidade, pf.mostrar) x), '[]'::json),
    'casas', coalesce((select json_agg(c order by c.n desc, c.nome) from (
      select o.id as casa, o.nome, o.cidade, o.pais, o.estrangeiro, count(*) n,
        round(avg(cv.estrelas)::numeric, 1) media, count(cv.estrelas) votos
      from casas_visitadas cv join casas_oficiais o on o.id = cv.casa join perfis pf on pf.user_id = cv.user_id and pf.participacao
      group by o.id, o.nome, o.cidade, o.pais, o.estrangeiro order by count(*) desc, o.nome limit 30) c), '[]'::json)
  );
end $$;

-- ------------------------------ 7. Permissões (repõe todas, caso um ficheiro antigo as tenha tirado) ------------------------------
do $$
declare f record;
begin
  -- Funções que a app e a plataforma chamam (as bi_admin_* confirmam quem pede antes de fazer alguma coisa).
  for f in select p.oid::regprocedure as assinatura from pg_proc p
    where p.pronamespace = 'public'::regnamespace and (p.proname like 'bi\_admin\_%' or p.proname = any (array[
      'bi_abrir', 'bi_acesso_registar', 'bi_casa_estrelas', 'bi_casa_marcar', 'bi_casa_remover',
      'bi_casas_contagem', 'bi_conta_apagar', 'bi_contar', 'bi_convite_existe', 'bi_enviar',
      'bi_favoritos_guardar', 'bi_favoritos_obter', 'bi_gestores', 'bi_gh', 'bi_hdj',
      'bi_hdj_abrir', 'bi_hdj_votar', 'bi_ia_conversa', 'bi_ia_gestor', 'bi_ida_marcar',
      'bi_ida_remover', 'bi_ler', 'bi_minhas_casas', 'bi_minhas_idas', 'bi_modo_teste',
      'bi_para', 'bi_part_registar', 'bi_perfil_guardar', 'bi_perfil_obter', 'bi_pergunta_enviar',
      'bi_ping', 'bi_prognostico_enviar', 'bi_prognostico_meu', 'bi_quadro', 'bi_ranking',
      'bi_ranking_casas', 'bi_sondagens', 'bi_sondagens_historico', 'bi_votar'
    ]))
  loop
    execute format('grant execute on function %s to anon, authenticated', f.assinatura);
  end loop;
  -- Funções internas: a chave pública não lhes toca.
  for f in select p.oid::regprocedure as assinatura from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = any (array[
      'bi_quem', 'bi_ia_contar', 'bi_ia_responder', 'bi_texto_da_app', 'bi_apito', 'bi_a_tempo', 'bi_travao',
      'bi_limpar_participacao', 'bi_sincronizar_jogos', 'bi_jogos_real_para_ranking', 'bi_horas_arr'])
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.assinatura);
  end loop;
end $$;
grant execute on function public.bi_ia_responder(uuid, uuid, text) to service_role;

commit;

-- Avisa a API do Supabase de que há funções novas.
notify pgrst, 'reload schema';

-- ------------------------------ Verificação (é a tabela que aparece no fim) ------------------------------
with testes(ordem, verificacao, ok, se_falhar) as (
  values
  (1, 'Funções da app com permissão',
     (select bool_and(coalesce(has_function_privilege('anon', to_regprocedure(s), 'execute'), false)) from unnest(array[
       'public.bi_enviar(uuid,uuid,text,text)', 'public.bi_ler(uuid,uuid)', 'public.bi_abrir(text,text,text,text,text,text[])',
       'public.bi_prognostico_enviar(text,text,text,text,integer,integer,text)', 'public.bi_prognostico_meu(text,text)',
       'public.bi_votar(bigint,text,integer)', 'public.bi_hdj_votar(text,text,text,text)', 'public.bi_contar(text,json)',
       'public.bi_casa_marcar(text,text,text,text,boolean,integer)', 'public.bi_ranking(integer)', 'public.bi_convite_existe(text)',
       'public.bi_ia_conversa(uuid,uuid)', 'public.bi_ia_gestor(text)', 'public.bi_modo_teste()', 'public.bi_admin_eu(text)']) s),
     'envia esta tabela a quem montou a app'),
  (2, 'Funções internas fechadas ao público',
     not has_function_privilege('anon', 'public.bi_quem(text)', 'execute')
     and not has_function_privilege('anon', 'public.bi_travao(text,integer,integer)', 'execute')
     and not has_function_privilege('anon', 'public.bi_apito(text)', 'execute'),
     'envia esta tabela a quem montou a app'),
  (3, 'Só a função do assistente grava como assistente',
     has_function_privilege('service_role', 'public.bi_ia_responder(uuid,uuid,text)', 'execute')
     and not has_function_privilege('anon', 'public.bi_ia_responder(uuid,uuid,text)', 'execute'),
     'envia esta tabela a quem montou a app'),
  (4, 'Lista oficial das Casas do Benfica carregada', (select count(*) from public.casas_oficiais) >= 166,
     'envia esta tabela a quem montou a app'),
  (5, 'Marcações de casas fora da lista oficial (não apagadas, não contam nos rankings)',
     not exists (select 1 from public.casas_visitadas v where not exists (select 1 from public.casas_oficiais o where o.id = v.casa)),
     'há marcações antigas com casas desconhecidas: avisa quem montou a app'),
  (6, 'Há pelo menos um dono na lista de administradores', exists (select 1 from public.admins_email where dono),
     'falta acrescentar o teu email em admins_email'),
  (7, 'O servidor consegue saber a hora dos jogos (ESPN)', (select o_inicio is not null from public.bi_apito('401885485')),
     'corre outra vez daqui a uns minutos; se continuar, avisa: o fecho à hora do apito não está a funcionar')
)
select verificacao as "Verificação", case when ok then 'tudo certo' else 'ATENÇÃO: ' || se_falhar end as "Estado"
from testes order by ordem;
