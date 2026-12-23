/* =========================================================================
   BENFICA INDEPENDENTE V2.0 — CENTRO DE COMANDO ADEPTOS (BI ESTÚDIO)
   Totalmente isolado das tabelas da V71: lê e escreve apenas em `adeptos_*`.
   Usa 100% o design system nativo do BI Estúdio (.cartao > header, .cartao-corpo,
   .grelha, .azulejo, .seccao-titulo, .pilula).
   ========================================================================= */
'use strict';

async function adeptosRest(caminho, opts) {
  if (CFG.modo === 'local') throw new Error('Em modo local não há ligação ao Supabase.');
  const cab = {
    apikey: SUPABASE_CHAVE,
    'Content-Type': 'application/json',
    Prefer: 'return=representation'
  };
  if (CFG.modo === 'email') {
    await renovarSessao();
    cab.Authorization = 'Bearer ' + CFG.token;
  } else {
    cab.Authorization = 'Bearer ' + SUPABASE_CHAVE;
  }
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${caminho}`, {
    method: (opts && opts.method) || 'GET',
    headers: Object.assign(cab, (opts && opts.headers) || {}),
    body: opts && opts.body ? JSON.stringify(opts.body) : undefined
  });
  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    throw new Error(`Supabase (${r.status}): ${txt.slice(0, 180) || r.statusText}`);
  }
  const txt = await r.text();
  return txt ? JSON.parse(txt) : null;
}

/** Quantas linhas há ao todo (o Supabase nunca devolve mais de 1000 de cada vez, mas sabe contá-las). */
async function adeptosContar(caminho) {
  if (CFG.modo === 'email') await renovarSessao();
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${caminho}`, {
    method: 'HEAD',
    headers: { apikey: SUPABASE_CHAVE, Authorization: 'Bearer ' + (CFG.modo === 'email' ? CFG.token : SUPABASE_CHAVE), Prefer: 'count=exact' }
  });
  const total = Number((r.headers.get('content-range') || '').split('/')[1] || NaN);
  if (!r.ok || !Number.isFinite(total)) throw new Error(`Supabase (${r.status}): contagem indisponível`);
  return total;
}

let ADEPTOS_PLANTEL_CACHE = null;
let ADEPTOS_RECL_ABERTAS = 0;
let ADEPTOS_DENUNCIAS_ABERTAS = 0;

async function contarDenunciasAbertas() {
  if (CFG.modo === 'local' || !CFG.token) { ADEPTOS_DENUNCIAS_ABERTAS = 0; return; }
  try { ADEPTOS_DENUNCIAS_ABERTAS = await adeptosContar('adeptos_ligas_denuncias?select=id&estado=eq.aberta'); }
  catch (_) { ADEPTOS_DENUNCIAS_ABERTAS = 0; }
}

async function contarReclamacoesPontosAbertas() {
  if (CFG.modo === 'local' || !CFG.token) { ADEPTOS_RECL_ABERTAS = 0; return; }
  try {
    const lista = await adeptosRest('adeptos_reclamacoes?select=id&estado=eq.aberta');
    ADEPTOS_RECL_ABERTAS = Array.isArray(lista) ? lista.length : 0;
  } catch (_) {
    ADEPTOS_RECL_ABERTAS = 0;
  }
}
async function adeptosCarregarPlantel() {
  if (ADEPTOS_PLANTEL_CACHE) return ADEPTOS_PLANTEL_CACHE;
  try {
    const r = await fetch('./jogadores.json', { cache: 'no-cache' });
    if (r.ok) {
      const lista = await r.json();
      if (Array.isArray(lista)) {
        ADEPTOS_PLANTEL_CACHE = lista
          .map(x => (typeof x === 'string' ? x : (x.nome || x.name || '')))
          .filter(Boolean);
        return ADEPTOS_PLANTEL_CACHE;
      }
    }
  } catch (_) {}
  ADEPTOS_PLANTEL_CACHE = [];
  return ADEPTOS_PLANTEL_CACHE;
}

function fmtDataHoraPt(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function estadoSemaforoJogo(jogo) {
  const agora = Date.now();
  const inicio = Date.parse(jogo.inicio_at);
  const fim = jogo.fim_at ? Date.parse(jogo.fim_at) : inicio + 105 * 60000;
  const temOnze = Array.isArray(jogo.onze_oficial) && jogo.onze_oficial.length >= 11;
  const temRes = jogo.golos_benfica !== null && jogo.golos_rival !== null;
  const jaComecou = !Number.isNaN(inicio) && agora >= inicio;
  const passou1hFim = !Number.isNaN(fim) && agora >= fim + 60 * 60000;

  return {
    clsOnze: temOnze ? 'ok' : (jaComecou ? 'mau' : 'espera'),
    txtOnze: temOnze ? `Onze OK (${jogo.onze_oficial.length}/11)` : (jaComecou ? 'FALTA 11 OFICIAL' : 'Onze pendente'),
    clsRes: temRes ? 'ok' : (passou1hFim ? 'mau' : 'espera'),
    txtRes: temRes ? `Final ${jogo.golos_benfica}–${jogo.golos_rival}` : (passou1hFim ? 'FALTA RESULTADO' : 'Aguarda fim'),
    clsPts: jogo.pontos_apurados_at ? 'ok' : '',
    txtPts: jogo.pontos_apurados_at ? 'Pontos apurados' : 'Pontos por apurar',
    alertaUrgente: (!temOnze && jaComecou) || (!temRes && passou1hFim)
  };
}

/* =========================================================================
   ECRÃ 1: JOGO DOS ADEPTOS (V2.0) — CENTRO DE COMANDO
   ========================================================================= */
async function ecraAdeptosJogo(alvo) {
  alvo.innerHTML = `
    <div class="grelha" style="grid-template-columns:repeat(auto-fit,minmax(175px,1fr));margin-bottom:18px" id="aj-kpis">
      <div class="azulejo"><div class="num" id="aj-kpi-jogos">–</div><div class="rot">Jogos na época (V2.0)</div></div>
      <div class="azulejo"><div class="num" id="aj-kpi-prevs">–</div><div class="rot">Previsões submetidas</div></div>
      <div class="azulejo" style="cursor:pointer" id="aj-kpi-ligas-box"><div class="num" id="aj-kpi-ligas">–</div><div class="rot">Ligas privadas ativas ›</div></div>
      <div class="azulejo" style="cursor:pointer" id="aj-kpi-recl-box"><div class="num" id="aj-kpi-recl">–</div><div class="rot">Reclamações abertas ›</div></div>
    </div>

    <div class="cartao">
      <header>
        <h3>Estado dos Sistemas · Adeptos V2.0</h3>
        <div class="acoes">
          <button type="button" class="botao pequeno" id="aj-recarregar">Atualizar</button>
          <button type="button" class="botao pequeno principal" id="aj-novo">+ Novo jogo</button>
        </div>
      </header>
      <div class="cartao-corpo">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin-bottom:16px">
          <div class="mensagem" style="display:flex;flex-direction:column;gap:6px">
            <div style="font-size:.74rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--suave)">Sistema de Pontos</div>
            <div id="aj-saude-pts"><span class="pilula espera">A verificar…</span></div>
          </div>
          <div class="mensagem" style="display:flex;flex-direction:column;gap:6px">
            <div style="font-size:.74rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--suave)">Sistema de Notificações</div>
            <div id="aj-saude-notif"><span class="pilula espera">A verificar…</span></div>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;font-size:.82rem">
          <div class="mensagem" style="padding:10px 12px"><div style="color:var(--suave);font-size:.72rem;text-transform:uppercase">Fecho do 11</div><strong>3h antes do apito</strong></div>
          <div class="mensagem" style="padding:10px 12px"><div style="color:var(--suave);font-size:.72rem;text-transform:uppercase">Prog / Marc / MVP</div><strong>5 min antes do apito</strong></div>
          <div class="mensagem" style="padding:10px 12px"><div style="color:var(--suave);font-size:.72rem;text-transform:uppercase">Procura do 11 oficial</div><strong>120 min antes (+ email)</strong></div>
          <div class="mensagem" style="padding:10px 12px"><div style="color:var(--suave);font-size:.72rem;text-transform:uppercase">Apuramento pontos</div><strong>1h pós-fim · MVP no fim da votação</strong></div>
          <div class="mensagem" style="padding:10px 12px"><div style="color:var(--suave);font-size:.72rem;text-transform:uppercase">Notificações</div><strong>Pontos + Conquistas (+10m)</strong></div>
          <div class="mensagem" style="padding:10px 12px"><div style="color:var(--suave);font-size:.72rem;text-transform:uppercase">Próximo jogo abre</div><strong>3h após o fim (4h30)</strong></div>
        </div>
      </div>
    </div>

    <div id="aj-editor"></div>
    <div class="seccao-titulo">Jogos da Época (Equipa Principal Masculina)</div>
    <div id="aj-lista"><div class="cartao"><div class="cartao-corpo"><p class="suave">A carregar jogos…</p></div></div></div>
  `;

  $('#aj-recarregar').onclick = () => ecraAdeptosJogo(alvo);
  $('#aj-novo').onclick = () => abrirEditorJogoAdeptos(null, alvo);
  $('#aj-kpi-ligas-box').onclick = () => { if (typeof ir === 'function') ir('a_ligas'); };
  $('#aj-kpi-recl-box').onclick = () => { if (typeof ir === 'function') ir('a_reclamacoes'); };

  function pintarSaude(idEl, ok, texto, avisoAmarelo) {
    const el = $(idEl);
    if (!el) return;
    const cls = ok ? 'ok' : (avisoAmarelo ? 'espera' : 'mau');
    const etiq = ok ? 'OK' : (avisoAmarelo ? 'ATENÇÃO' : 'ERRO');
    el.innerHTML = `<span class="pilula ${cls}" style="margin-right:8px">${etiq}</span><span style="font-weight:600;font-size:.9rem">${esc(texto)}</span>`;
  }

  if (CFG.modo === 'local') {
    pintarSaude('#aj-saude-pts', false, 'Modo local (entra com conta admin)', true);
    pintarSaude('#aj-saude-notif', false, 'Modo local (entra com conta admin)', true);
    $('#aj-lista').innerHTML = '<div class="cartao"><div class="cartao-corpo"><p class="suave">Modo local: entra com a tua conta de administrador para gerir os jogos reais no Supabase.</p></div></div>';
    return;
  }

  let jogos = [];
  try {
    const [jogosRes, prevsRes, ligasRes, reclRes] = await Promise.all([
      adeptosRest('adeptos_jogos?order=inicio_at.desc&limit=20'),
      adeptosContar('adeptos_previsoes?select=jogo_id').catch(() => null),
      adeptosRest('adeptos_ligas?select=id&limit=500').catch(() => []),
      adeptosRest('adeptos_reclamacoes?estado=eq.aberta&select=id&limit=500').catch(() => [])
    ]);
    jogos = jogosRes || [];
    $('#aj-kpi-jogos').textContent = String(jogos.length);
    $('#aj-kpi-prevs').textContent = prevsRes === null ? '?' : String(prevsRes);
    $('#aj-kpi-ligas').textContent = String((ligasRes || []).length);
    $('#aj-kpi-recl').textContent = String((reclRes || []).length);

    const agora = Date.now();
    const atrasadosPts = jogos.filter(j => {
      if (j.estado === 'adiado' || j.estado === 'anulado') return false;
      const fim = j.fim_at ? Date.parse(j.fim_at) : (Date.parse(j.inicio_at) + 105 * 60000);
      return !Number.isNaN(fim) && (agora - fim) > 120 * 60000 && !j.pontos_apurados_at;
    });
    if (atrasadosPts.length) {
      pintarSaude('#aj-saude-pts', false, `${atrasadosPts.length} jogo(s) sem pontos apurados após 2h do fim`, true);
    } else {
      pintarSaude('#aj-saude-pts', true, 'A funcionar corretamente');
    }

    const retriesNotif = jogos.filter(j => !j.pontos_notificados_at && j.pontos_retry_at);
    let pushAcessivel = false;
    try {
      const rPush = await fetch(URL_PUSH, { method: 'OPTIONS' });
      pushAcessivel = rPush.status < 500;
    } catch (_) { pushAcessivel = false; }

    if (!pushAcessivel) {
      pintarSaude('#aj-saude-notif', false, 'Serviço de push indisponível ou sem ligação', false);
    } else if (retriesNotif.length) {
      pintarSaude('#aj-saude-notif', false, `${retriesNotif.length} jogo(s) em nova tentativa (+30 min)`, true);
    } else {
      pintarSaude('#aj-saude-notif', true, 'A funcionar corretamente');
    }
  } catch (e) {
    pintarSaude('#aj-saude-pts', false, 'Sem ligação à tabela adeptos_jogos', false);
    pintarSaude('#aj-saude-notif', false, 'Não verificado (erro na base de dados)', false);
    $('#aj-lista').innerHTML = `
      <div class="cartao">
        <div class="cartao-corpo">
          <p class="erro" style="margin:0 0 8px">Ainda não foi possível ler a tabela <code>adeptos_jogos</code>.</p>
          <p class="suave" style="margin:0;font-size:.86rem">Detalhe: ${esc(e.message)}</p>
        </div>
      </div>`;
    return;
  }

  if (!jogos.length) {
    $('#aj-lista').innerHTML = `
      <div class="cartao">
        <div class="cartao-corpo">
          <p style="margin:0 0 6px;font-weight:600">Ainda não há jogos registados na época V2.0.</p>
          <p class="suave" style="margin:0">Assim que o Despertador carregar o próximo jogo ou carregares em <strong>+ Novo jogo</strong>, podes gerir aqui o 11 oficial, resultado, marcadores, MVP e notificações.</p>
        </div>
      </div>`;
    return;
  }

  const cards = jogos.map(j => {
    const s = estadoSemaforoJogo(j);
    const titulo = j.benfica_casa ? `SL Benfica vs ${j.adversario}` : `${j.adversario} vs SL Benfica`;
    const borda = s.alertaUrgente ? 'border-color:#c62828;' : '';
    const clsPushPts = j.pontos_notificados_at ? 'ok' : (j.pontos_retry_at ? 'espera' : '');
    const txtPushPts = j.pontos_notificados_at ? 'Push Pontos: Enviado' : (j.pontos_retry_at ? 'Push Pontos: Retry +30m' : 'Push Pontos: A aguardar');
    const clsPushConq = j.conquistas_notificadas_at ? 'ok' : '';
    const txtPushConq = j.conquistas_notificadas_at ? 'Push Conquistas: Enviado' : 'Push Conquistas: Pendente';

    return `
      <div class="cartao" style="${borda}">
        <header>
          <div>
            <h3>${esc(titulo)}</h3>
            <div style="font-size:.78rem;color:var(--suave);margin-top:2px">${esc(j.competicao || 'Futebol')} · ${fmtDataHoraPt(j.inicio_at)} · Estado: <strong>${esc(j.estado)}</strong></div>
          </div>
          <div class="acoes">
            <button type="button" class="botao pequeno" data-editar-jogo="${esc(j.jogo_id)}">Editar 11 / Resultado</button>
            <button type="button" class="botao pequeno principal" data-recalcular-jogo="${esc(j.jogo_id)}">Recalcular pontos</button>
          </div>
        </header>
        <div class="cartao-corpo">
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <span class="pilula ${s.clsOnze}">${esc(s.txtOnze)}</span>
            <span class="pilula ${s.clsRes}">${esc(s.txtRes)}</span>
            <span class="pilula ${s.clsPts}">${esc(s.txtPts)}</span>
            ${j.mvp_oficial ? `<span class="pilula espera">MVP: ${esc(j.mvp_oficial)}</span>` : '<span class="pilula">MVP por apurar</span>'}
            <span class="pilula ${clsPushPts}">${txtPushPts}</span>
            <span class="pilula ${clsPushConq}">${txtPushConq}</span>
          </div>
        </div>
      </div>
    `;
  }).join('');

  $('#aj-lista').innerHTML = cards;

  $$('[data-editar-jogo]', alvo).forEach(btn => {
    btn.onclick = () => {
      const jogo = jogos.find(x => x.jogo_id === btn.dataset.editarJogo);
      if (jogo) abrirEditorJogoAdeptos(jogo, alvo);
    };
  });

  $$('[data-recalcular-jogo]', alvo).forEach(btn => {
    btn.onclick = async () => {
      const id = btn.dataset.recalcularJogo;
      btn.disabled = true;
      btn.textContent = 'A calcular…';
      try {
        const res = await rpc('adeptos_recalcular_jogo', { p_jogo_id: id });
        aviso(`Pontos recalculados com sucesso (${(res && res.previsoes_recalculadas) || 0} previsões atualizadas).`);
        ecraAdeptosJogo(alvo);
      } catch (e) {
        aviso('Erro ao recalcular pontos: ' + e.message, true);
        btn.disabled = false;
        btn.textContent = 'Recalcular pontos';
      }
    };
  });
}

async function abrirEditorJogoAdeptos(jogo, alvo) {
  const plantel = await adeptosCarregarPlantel();
  const j = jogo || {
    jogo_id: 'slb-' + new Date().toISOString().slice(0, 10),
    competicao: 'Liga Portugal',
    adversario: '',
    benfica_casa: true,
    inicio_at: new Date(Date.now() + 24 * 3600000).toISOString(),
    estado: 'agendado',
    onze_oficial: [],
    marcadores_oficiais: [],
    golos_benfica: null,
    golos_rival: null,
    mvp_oficial: '',
    notas_admin: ''
  };
  const onzeSel = Array.isArray(j.onze_oficial) ? [...j.onze_oficial] : [];
  const marcSel = Array.isArray(j.marcadores_oficiais) ? [...j.marcadores_oficiais] : [];

  const toLocalInput = iso => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const ed = $('#aj-editor', alvo);
  ed.innerHTML = `
    <div class="cartao" style="border-color:rgba(229,23,46,0.55)">
      <header>
        <h3>${jogo ? 'Editar jogo: ' + esc(j.adversario) : 'Novo jogo (V2.0)'}</h3>
        <div class="acoes">
          <button type="button" class="botao pequeno fantasma" id="aj-fechar-ed">Fechar</button>
        </div>
      </header>
      <div class="cartao-corpo">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px">
          <label>ID do jogo<input id="aj-id" value="${esc(j.jogo_id)}" ${jogo ? 'readonly' : ''} /></label>
          <label>Competição<input id="aj-comp" value="${esc(j.competicao || '')}" placeholder="Liga Portugal" /></label>
          <label>Adversário<input id="aj-adv" value="${esc(j.adversario || '')}" placeholder="Ex.: Rio Ave FC" /></label>
          <label>Benfica joga
            <select id="aj-casa">
              <option value="true" ${j.benfica_casa ? 'selected' : ''}>Em casa (Estádio da Luz)</option>
              <option value="false" ${!j.benfica_casa ? 'selected' : ''}>Fora</option>
            </select>
          </label>
          <label>Data e hora de início<input type="datetime-local" id="aj-inicio" value="${toLocalInput(j.inicio_at)}" /></label>
          <label>Estado
            <select id="aj-estado">
              ${['agendado', 'ao_vivo', 'terminado', 'adiado', 'anulado'].map(st => `<option value="${st}" ${j.estado === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
          </label>
          <label>Golos Benfica<input type="number" min="0" max="20" id="aj-gb" value="${j.golos_benfica ?? ''}" placeholder="—" /></label>
          <label>Golos Adversário<input type="number" min="0" max="20" id="aj-gr" value="${j.golos_rival ?? ''}" placeholder="—" /></label>
          <label>MVP oficial (mais votado na app)<input id="aj-mvp" value="${esc(j.mvp_oficial || '')}" placeholder="Nome do jogador" /></label>
        </div>

        <div class="seccao-titulo" style="margin-top:20px">11 Inicial Oficial (<span id="aj-onze-cnt">${onzeSel.length}</span>/11)</div>
        <div id="aj-onze-chips" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px"></div>
        <div style="display:flex;gap:8px;max-width:440px">
          <input id="aj-onze-extra" placeholder="Adicionar outro jogador ao 11…" />
          <button type="button" class="botao pequeno" id="aj-onze-add">+ Adicionar</button>
        </div>

        <div class="seccao-titulo" style="margin-top:20px">Marcadores Oficiais do Benfica (<span id="aj-marc-cnt">${marcSel.length}</span>)</div>
        <div id="aj-marc-chips" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px"></div>
        <div style="display:flex;gap:8px;max-width:440px">
          <input id="aj-marc-extra" placeholder="Adicionar marcador…" />
          <button type="button" class="botao pequeno" id="aj-marc-add">+ Adicionar</button>
        </div>

        <div style="display:flex;gap:10px;margin-top:18px;flex-wrap:wrap">
          <button type="button" class="botao principal" id="aj-guardar">Guardar jogo</button>
          <button type="button" class="botao" id="aj-guardar-recalc">Guardar e recalcular pontos</button>
        </div>
      </div>
    </div>
  `;

  const todosJogadores = Array.from(new Set([...plantel, ...onzeSel, ...marcSel])).sort((a, b) => a.localeCompare(b, 'pt'));

  function desenharChips() {
    $('#aj-onze-cnt').textContent = String(onzeSel.length);
    $('#aj-marc-cnt').textContent = String(marcSel.length);
    $('#aj-onze-chips').innerHTML = todosJogadores.map(nome => {
      const ativo = onzeSel.includes(nome);
      return `<button type="button" class="botao pequeno ${ativo ? 'principal' : ''}" data-onze-j="${esc(nome)}">${esc(nome)}</button>`;
    }).join('');
    $('#aj-marc-chips').innerHTML = todosJogadores.map(nome => {
      const ativo = marcSel.includes(nome);
      return `<button type="button" class="botao pequeno ${ativo ? 'principal' : ''}" data-marc-j="${esc(nome)}">${esc(nome)}</button>`;
    }).join('');

    $$('[data-onze-j]', ed).forEach(b => {
      b.onclick = () => {
        const n = b.dataset.onzeJ;
        const i = onzeSel.indexOf(n);
        if (i >= 0) onzeSel.splice(i, 1);
        else if (onzeSel.length < 11) onzeSel.push(n);
        else aviso('O 11 inicial só pode ter 11 jogadores.', true);
        desenharChips();
      };
    });
    $$('[data-marc-j]', ed).forEach(b => {
      b.onclick = () => {
        const n = b.dataset.marcJ;
        const i = marcSel.indexOf(n);
        if (i >= 0) marcSel.splice(i, 1);
        else marcSel.push(n);
        desenharChips();
      };
    });
  }
  desenharChips();

  $('#aj-onze-add').onclick = () => {
    const v = $('#aj-onze-extra').value.trim();
    if (!v) return;
    if (!todosJogadores.includes(v)) todosJogadores.push(v);
    if (!onzeSel.includes(v) && onzeSel.length < 11) onzeSel.push(v);
    $('#aj-onze-extra').value = '';
    desenharChips();
  };
  $('#aj-marc-add').onclick = () => {
    const v = $('#aj-marc-extra').value.trim();
    if (!v) return;
    if (!todosJogadores.includes(v)) todosJogadores.push(v);
    if (!marcSel.includes(v)) marcSel.push(v);
    $('#aj-marc-extra').value = '';
    desenharChips();
  };
  $('#aj-fechar-ed').onclick = () => { ed.innerHTML = ''; };

  async function guardar(recalcular) {
    const id = $('#aj-id').value.trim();
    const adv = $('#aj-adv').value.trim();
    const inicioVal = $('#aj-inicio').value;
    if (!id || !adv || !inicioVal) {
      aviso('Preenche o ID, o adversário e a data/hora de início.', true);
      return;
    }
    const gbRaw = $('#aj-gb').value.trim();
    const grRaw = $('#aj-gr').value.trim();
    const agora = new Date().toISOString();
    // Só conta como correção à mão o que o gestor mudou mesmo (os campos vêm preenchidos com o que o robô gravou).
    // Assim, guardar só o MVP não impede o robô de continuar a ir buscar o resultado e os marcadores.
    const igualLista = (a, b) => JSON.stringify(Array.isArray(a) ? a : []) === JSON.stringify(Array.isArray(b) ? b : []);
    const gbNovo = gbRaw === '' ? null : Number(gbRaw);
    const grNovo = grRaw === '' ? null : Number(grRaw);
    const resultadoMudou = gbNovo !== (j.golos_benfica ?? null) || grNovo !== (j.golos_rival ?? null) || !igualLista(marcSel, j.marcadores_oficiais);
    // Hora mudada à mão num jogo que já existe: o robô deixa de a trocar pela dele.
    const minuto = v => Math.floor(Date.parse(v) / 60000);
    const horaMudou = Boolean(jogo) && minuto(new Date(inicioVal).toISOString()) !== minuto(j.inicio_at);
    const onzeMudou = !igualLista(onzeSel, j.onze_oficial);
    const payload = {
      jogo_id: id,
      competicao: $('#aj-comp').value.trim() || 'Liga Portugal',
      adversario: adv,
      benfica_casa: $('#aj-casa').value === 'true',
      inicio_at: new Date(inicioVal).toISOString(),
      estado: $('#aj-estado').value,
      onze_oficial: onzeSel,
      origem_onze: (onzeMudou && onzeSel.length >= 11) ? 'manual' : (j.origem_onze || 'pendente'),
      golos_benfica: gbNovo,
      golos_rival: grNovo,
      origem_resultado: (resultadoMudou && gbNovo !== null && grNovo !== null) ? 'manual' : (j.origem_resultado || 'pendente'),
      marcadores_oficiais: marcSel,
      mvp_oficial: $('#aj-mvp').value.trim() || null,
      editado_por: CFG.nome || CFG.login || 'admin',
      editado_em: agora,
      atualizado_em: agora
    };
    if (horaMudou) payload.hora_manual = true;
    try {
      await adeptosRest('adeptos_jogos', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: payload
      });
      if (recalcular) {
        const res = await rpc('adeptos_recalcular_jogo', { p_jogo_id: id });
        aviso(`Jogo guardado e pontos recalculados (${(res && res.previsoes_recalculadas) || 0} previsões).`);
      } else {
        aviso('Jogo guardado com sucesso.');
      }
      ed.innerHTML = '';
      ecraAdeptosJogo(alvo);
    } catch (e) {
      aviso('Erro ao guardar jogo: ' + e.message, true);
    }
  }

  $('#aj-guardar').onclick = () => guardar(false);
  $('#aj-guardar-recalc').onclick = () => guardar(true);
  ed.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* =========================================================================
   ECRÃ 2: LIGAS PRIVADAS (V2.0) — VISÃO GERAL E MODERAÇÃO
   ========================================================================= */
async function ecraAdeptosLigas(alvo) {
  alvo.innerHTML = `
    <div class="cartao">
      <header>
        <h3>Ligas Privadas (V2.0)</h3>
        <div class="acoes">
          <button type="button" class="botao pequeno" id="al-recarregar">Atualizar</button>
        </div>
      </header>
      <div class="cartao-corpo">
        <p class="suave" style="margin:0">Visão geral das ligas criadas pelos adeptos, pedidos pendentes por código e convites diretos de uso único.</p>
      </div>
    </div>
    <div id="al-denuncias"></div>
    <div id="al-lista"><div class="cartao"><div class="cartao-corpo"><p class="suave">A carregar ligas privadas…</p></div></div></div>
  `;
  $('#al-recarregar').onclick = () => ecraAdeptosLigas(alvo);

  if (CFG.modo === 'local') {
    $('#al-lista').innerHTML = '<div class="cartao"><div class="cartao-corpo"><p class="suave">Modo local: entra com conta de administrador para consultar as ligas privadas.</p></div></div>';
    return;
  }

  desenharDenuncias();
  try {
    const [ligas, membros, pedidos, chats] = await Promise.all([
      adeptosRest('adeptos_ligas?order=criada_em.desc&limit=100'),
      adeptosRest('adeptos_ligas_membros?select=liga_id,user_id,entrou_em&limit=2000').catch(() => []),
      adeptosRest('adeptos_ligas_pedidos?estado=eq.pendente&select=liga_id,id,criado_em&limit=1000').catch(() => []),
      adeptosRest('adeptos_ligas_chat?select=liga_id,criado_em&order=criado_em.desc&limit=2000').catch(() => [])
    ]);
    const lista = ligas || [];
    if (!lista.length) {
      $('#al-lista').innerHTML = '<div class="cartao"><div class="cartao-corpo"><p class="suave" style="margin:0">Ainda não existem ligas privadas criadas na V2.0.</p></div></div>';
      return;
    }
    const porLigaM = {};
    const ultimaAtiv = {};
    const registarAtiv = (ligaId, iso) => {
      if (!iso) return;
      const ms = Date.parse(iso);
      if (!isNaN(ms) && (!ultimaAtiv[ligaId] || ms > ultimaAtiv[ligaId])) ultimaAtiv[ligaId] = ms;
    };
    lista.forEach(l => registarAtiv(l.id, l.criada_em));
    (membros || []).forEach(m => {
      porLigaM[m.liga_id] = (porLigaM[m.liga_id] || 0) + 1;
      registarAtiv(m.liga_id, m.entrou_em);
    });
    const porLigaP = {};
    (pedidos || []).forEach(p => {
      porLigaP[p.liga_id] = (porLigaP[p.liga_id] || 0) + 1;
      registarAtiv(p.liga_id, p.criado_em);
    });
    (chats || []).forEach(c => registarAtiv(c.liga_id, c.criado_em));

    const UM_ANO_MS = 365 * 24 * 60 * 60 * 1000;
    const agora = Date.now();
    const inativas = lista.filter(l => (agora - (ultimaAtiv[l.id] || 0)) >= UM_ANO_MS);

    const alertaInativas = inativas.length > 0 ? `
      <div class="cartao" style="border-color:rgba(244,67,54,.55);background:rgba(244,67,54,.08)">
        <div class="cartao-corpo">
          <strong style="color:#ff8a80">Alerta de inatividade (+1 ano): ${inativas.length} liga(s) sem qualquer interação há mais de 1 ano.</strong>
          <p class="suave" style="margin:4px 0 0">Recomenda-se eliminar ligas abandonadas para manter a base de dados limpa.</p>
        </div>
      </div>` : '';

    $('#al-lista').innerHTML = alertaInativas + lista.map(l => {
      const ultMs = ultimaAtiv[l.id] || Date.parse(l.criada_em) || agora;
      const inativa = (agora - ultMs) >= UM_ANO_MS;
      const ultTxt = fmtDataHoraPt(new Date(ultMs).toISOString());
      return `
      <div class="cartao" ${inativa ? 'style="border-color:rgba(244,67,54,.5)"' : ''}>
        <header>
          <div>
            <h3>${esc(l.nome)}</h3>
            <div style="font-size:.78rem;color:var(--suave);margin-top:2px">
              Código: <strong>${esc(l.codigo)}</strong> · Criada a ${fmtDataHoraPt(l.criada_em)} · Última interação: ${ultTxt}
            </div>
          </div>
          <div class="acoes">
            <span class="pilula ok">${porLigaM[l.id] || 0} membro(s)</span>
            ${(porLigaP[l.id] || 0) > 0 ? `<span class="pilula espera">${porLigaP[l.id]} pedido(s) pendente(s)</span>` : ''}
            ${inativa ? `<span class="pilula erro">Inativa há +1 ano</span>` : ''}
            <button type="button" class="botao pequeno perigo al-apagar" data-id="${esc(l.id)}" data-nome="${esc(l.nome)}">Eliminar liga</button>
          </div>
        </header>
      </div>`;
    }).join('');

    $('#al-lista').querySelectorAll('.al-apagar').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.dataset.id;
        const nome = btn.dataset.nome || id;
        if (!confirm(`Tens a certeza que queres eliminar permanentemente a liga "${nome}" (incluindo membros, pedidos e chat)?`)) return;
        btn.disabled = true;
        try {
          await adeptosRest(`adeptos_ligas?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
          ecraAdeptosLigas(alvo);
        } catch (err) {
          btn.disabled = false;
          alert('Erro ao eliminar liga: ' + (err.message || err));
        }
      };
    });
  } catch (e) {
    $('#al-lista').innerHTML = `<div class="cartao"><div class="cartao-corpo"><p class="erro" style="margin:0">Erro ao carregar ligas privadas: ${esc(e.message)}</p></div></div>`;
  }
}

/** Mensagens do chat das ligas denunciadas pelos adeptos: apagar a mensagem ou fechar sem problema. */
async function desenharDenuncias() {
  const caixa = $('#al-denuncias');
  if (!caixa) return;
  let lista;
  try {
    lista = await adeptosRest('adeptos_ligas_denuncias?estado=eq.aberta&order=criado_em.desc&limit=100' +
      '&select=id,motivo,criado_em,mensagem_id,mensagem:adeptos_ligas_chat(texto,criado_em),liga:adeptos_ligas(nome)') || [];
  } catch (e) {
    caixa.innerHTML = `<div class="cartao"><div class="cartao-corpo"><p class="erro" style="margin:0">Não foi possível ler as denúncias: ${esc(e.message)}</p></div></div>`;
    return;
  }
  // Várias pessoas podem denunciar a mesma mensagem: mostra-se uma vez só.
  const grupos = new Map();
  lista.forEach(d => { const g = grupos.get(d.mensagem_id) || []; g.push(d); grupos.set(d.mensagem_id, g); });
  ADEPTOS_DENUNCIAS_ABERTAS = lista.length;
  if (!lista.length) { caixa.innerHTML = ''; return; }
  caixa.innerHTML = [...grupos.values()].map(g => {
    const d = g[0];
    const motivos = [...new Set(g.map(x => x.motivo).filter(Boolean))].join(', ') || 'Sem motivo';
    return `
      <div class="cartao">
        <header>
          <div>
            <h3>Mensagem denunciada · ${esc((d.liga && d.liga.nome) || 'Liga')}</h3>
            <div style="font-size:.78rem;color:var(--suave);margin-top:2px">${esc(motivos)} · ${g.length} denúncia(s) · ${fmtDataHoraPt(d.criado_em)}</div>
          </div>
        </header>
        <div class="cartao-corpo">
          <div class="mensagem" style="margin-bottom:14px">${esc((d.mensagem && d.mensagem.texto) || '')}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="botao pequeno perigo" data-den-apagar="${Number(d.mensagem_id)}">Apagar mensagem</button>
            <button type="button" class="botao pequeno fantasma" data-den-ok="${Number(d.mensagem_id)}">Não tem problema</button>
          </div>
        </div>
      </div>`;
  }).join('');
  const tratar = async (btn, fazer, texto) => {
    btn.disabled = true;
    try {
      await fazer();
      aviso(texto);
      await desenharDenuncias();
      if (typeof montaMenu === 'function') montaMenu();
    } catch (e) {
      aviso('Erro ao tratar a denúncia: ' + e.message, true);
      btn.disabled = false;
    }
  };
  $$('[data-den-apagar]', caixa).forEach(b => {
    b.onclick = () => {
      if (!confirm('Apagar esta mensagem do chat da liga? Não dá para voltar atrás.')) return;
      tratar(b, () => adeptosRest(`adeptos_ligas_chat?id=eq.${b.dataset.denApagar}`, { method: 'DELETE' }), 'Mensagem apagada.');
    };
  });
  $$('[data-den-ok]', caixa).forEach(b => {
    b.onclick = () => tratar(b, () => adeptosRest(`adeptos_ligas_denuncias?mensagem_id=eq.${b.dataset.denOk}&estado=eq.aberta`, { method: 'PATCH', body: { estado: 'sem_problema' } }), 'Denúncia fechada.');
  });
}

/* =========================================================================
   ECRÃ 3: RECLAMAÇÕES DE PONTOS (CAIXA EXCLUSIVA + CORREÇÃO DIRETA)
   ========================================================================= */
async function ecraAdeptosReclamacoes(alvo) {
  let filtro = 'aberta';
  alvo.innerHTML = `
    <div class="cartao">
      <header>
        <div>
          <h3>Reclamações de Pontos</h3>
          <div style="font-size:.82rem;color:var(--suave);margin-top:2px">Caixa exclusiva separada das mensagens gerais — podes corrigir os pontos diretamente aqui.</div>
        </div>
        <div class="acoes">
          <button type="button" class="botao pequeno principal" data-rf="aberta">Abertas</button>
          <button type="button" class="botao pequeno" data-rf="resolvida">Resolvidas</button>
          <button type="button" class="botao pequeno" data-rf="todas">Todas</button>
        </div>
      </header>
    </div>
    <div id="ar-lista"><div class="cartao"><div class="cartao-corpo"><p class="suave">A carregar reclamações…</p></div></div></div>
  `;

  async function carregarLista() {
    if (CFG.modo === 'local') {
      $('#ar-lista').innerHTML = '<div class="cartao"><div class="cartao-corpo"><p class="suave" style="margin:0">Modo local: entra com conta de administrador para consultar reclamações.</p></div></div>';
      return;
    }
    try {
      const q = filtro === 'todas'
        ? 'adeptos_reclamacoes?order=criado_em.desc&limit=50'
        : `adeptos_reclamacoes?estado=eq.${filtro}&order=criado_em.desc&limit=50`;
      const lista = await adeptosRest(q) || [];
      if (filtro === 'aberta') ADEPTOS_RECL_ABERTAS = lista.length;
      if (!lista.length) {
        $('#ar-lista').innerHTML = `<div class="cartao"><div class="cartao-corpo"><p class="suave" style="margin:0">Sem reclamações ${filtro === 'aberta' ? 'abertas' : ''} neste momento.</p></div></div>`;
        return;
      }

      // Nome do jogo em vez do código. Se falhar, mostra-se o código como antes.
      const nomes = {};
      const ids = [...new Set(lista.map(r => r.jogo_id).filter(i => /^[\w.-]+$/.test(i || '')))];
      if (ids.length) {
        const js = await adeptosRest(`adeptos_jogos?select=jogo_id,adversario,benfica_casa,inicio_at&jogo_id=in.(${ids.join(',')})`).catch(() => []);
        (js || []).forEach(j => {
          nomes[j.jogo_id] = (j.benfica_casa ? `Benfica – ${j.adversario}` : `${j.adversario} – Benfica`) + ` (${fmtDataHoraPt(j.inicio_at)})`;
        });
      }

      $('#ar-lista').innerHTML = lista.map(r => {
        const aberta = r.estado === 'aberta';
        const clsEst = aberta ? 'mau' : 'ok';
        const ptsAj = r.pontos_ajustados == null ? 0 : Number(r.pontos_ajustados);
        return `
          <div class="cartao" data-recl-id="${r.id}">
            <header>
              <div>
                <h3>${esc(r.nome_adepto || 'Adepto')} · ${esc(nomes[r.jogo_id] || (r.jogo_id ? 'Jogo ' + r.jogo_id : 'Sem jogo indicado'))}</h3>
                <div style="font-size:.78rem;color:var(--suave);margin-top:2px">Tema: <strong>${esc(r.tema || 'Geral')}</strong> · ${fmtDataHoraPt(r.criado_em)}</div>
              </div>
              <div class="acoes">
                <span class="pilula ${clsEst}">${esc(r.estado.toUpperCase())}</span>
              </div>
            </header>
            <div class="cartao-corpo">
              <div class="mensagem" style="margin-bottom:14px">${esc(r.mensagem)}</div>
              ${aberta ? `
                <div style="display:grid;grid-template-columns:150px 1fr;gap:12px;align-items:end">
                  <label>Ajuste de pontos
                    <input type="number" min="-50" max="50" value="0" data-ajuste="${r.id}" />
                  </label>
                  <label>Resposta para o adepto
                    <input value="" placeholder="Ex.: Confirmado, foram atribuídos +2 pontos." data-resp="${r.id}" />
                  </label>
                </div>
                <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
                  <button type="button" class="botao pequeno principal" data-resolver="${r.id}" data-estado="resolvida">Corrigir pontos e resolver</button>
                  <button type="button" class="botao pequeno fantasma" data-resolver="${r.id}" data-estado="rejeitada">Recusar sem alterar pontos</button>
                </div>
              ` : `
                <div style="font-size:.86rem;color:var(--suave)">
                  Ajuste aplicado: <strong>${ptsAj >= 0 ? '+' : ''}${ptsAj} pts</strong>
                  ${r.resposta_gestor ? ` · Resposta: <em>${esc(r.resposta_gestor)}</em>` : ''}
                  ${r.resolvido_em ? ` · Resolvida em ${fmtDataHoraPt(r.resolvido_em)}` : ''}
                </div>
              `}
            </div>
          </div>
        `;
      }).join('');

      $$('[data-resolver]', alvo).forEach(btn => {
        btn.onclick = async () => {
          const id = Number(btn.dataset.resolver);
          const estado = btn.dataset.estado;
          const ajuste = estado === 'rejeitada' ? 0 : Number($(`[data-ajuste="${id}"]`, alvo).value || 0);
          const resposta = ($(`[data-resp="${id}"]`, alvo).value || '').trim();
          btn.disabled = true;
          try {
            await rpc('adeptos_admin_resolver_reclamacao', {
              p_id: id,
              p_estado: estado,
              p_pontos_ajustados: ajuste,
              p_resposta: resposta || (estado === 'rejeitada' ? 'Pontos confirmados como corretos.' : 'Pontos corrigidos pela equipa BI.')
            });
            aviso(estado === 'rejeitada' ? 'Reclamação encerrada.' : `Pontos ajustados (${ajuste >= 0 ? '+' : ''}${ajuste} pts) e reclamação resolvida.`);
            await contarReclamacoesPontosAbertas();
            if (typeof montaMenu === 'function') montaMenu();
            carregarLista();
          } catch (e) {
            aviso('Erro ao resolver reclamação: ' + e.message, true);
            btn.disabled = false;
          }
        };
      });
    } catch (e) {
      $('#ar-lista').innerHTML = `<div class="cartao"><div class="cartao-corpo"><p class="erro" style="margin:0">Erro ao ler <code>adeptos_reclamacoes</code>: ${esc(e.message)}</p></div></div>`;
    }
  }

  $$('[data-rf]', alvo).forEach(b => {
    b.onclick = () => {
      filtro = b.dataset.rf;
      $$('[data-rf]', alvo).forEach(x => x.classList.toggle('principal', x === b));
      carregarLista();
    };
  });

  carregarLista();
}
