-- =====================================================================
-- Benfica Independente — CORREÇÕES de 04/12/2026 (I12 da auditoria)
--
-- Como usar: Supabase -> SQL Editor -> New query -> colar TUDO -> Run.
-- Seguro para correr mais do que uma vez.
-- =====================================================================

begin;

create or replace function public.bi_apito(p_jogo text, out o_inicio timestamptz, out o_estado text, out o_desconhecido boolean)
language plpgsql security definer set search_path = public, extensions as $$
declare c jogos_apito; r extensions.http_response; j json; ini timestamptz;
begin
  o_desconhecido := false;
  select * into c from jogos_apito where jogo = p_jogo;
  if c.jogo is not null then
    o_inicio := c.inicio; o_estado := c.estado;
    if (now() < c.inicio and c.verificado > now() - interval '10 minutes')
       or (now() >= c.inicio and (c.estado in ('in', 'post') or c.verificado > now() - interval '10 minutes')) then return; end if;
  end if;
  if coalesce(p_jogo, '') !~ '^[0-9]{4,15}$' then o_desconhecido := c.jogo is null; return; end if;
  begin
    begin
      perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '2000');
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
    null;
  end;
  begin
    perform extensions.http_reset_curlopt();
  exception when others then null;
  end;
end $$;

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
    if r.status <> 200 then
      begin perform extensions.http_reset_curlopt(); exception when others then null; end;
      return;
    end if;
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
      from cl join perfis pf on pf.user_id = cl.user_id
    )
    select json_build_object(
      'participantes', (select count(*) from nomes),
      'lista', coalesce((select json_agg(json_build_object('pos', pos, 'nome', nome, 'total', total, 'pt', pt, 'ext', ext, 'eu', coalesce(user_id = uid, false)) order by pos, nome)
                         from (select * from nomes order by pos, nome limit greatest(1, least(coalesce(p_limite, 10), 10))) x), '[]'::json),
      'meu', (select json_build_object('pos', pos, 'nome', nome, 'total', total, 'pt', pt, 'ext', ext) from nomes where user_id = uid)
    )
  );
end $$;

commit;
