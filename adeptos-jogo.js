/* =========================================================================
   BI Estúdio · Jogo dos Adeptos V2.0 & Caixa Especial de Reclamações de Pontos
   Ficheiro 100% isolado: só comunica com as tabelas `adeptos_*` do Supabase.
   Não altera nenhuma tabela nem funcionalidade usada pela app V71.
   ========================================================================= */
'use strict';

let ADEPTOS_RECL_ABERTAS = 0;
let ADEPTOS_PLANTEL_CACHE = null;

async function adeptosHeaders(extra) {
  const cab = Object.assign({
    'apikey': SUPABASE_CHAVE,
    'Content-Type': 'application/json'
  }, extra || {});
  if (CFG.modo === 'email' && CFG.token) {
    await renovarSessao();
    cab['Authorization'] = 'Bearer ' + CFG.token;
  }
  return cab;
}

async function adeptosRest(caminho, opts) {
  const cab = await adeptosHeaders(opts && opts.headers);
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${caminho}`, Object.assign({}, opts, { headers: cab }));
  const txt = await r.text();
  let j = null;
  try { j = txt ? JSON.parse(txt) : null; } catch (e) { /* ignora */ }
  if (!r.ok) {
    const msg = (j && (j.message || j.hint || j.details)) || ('Erro Supabase ' + r.status);
    throw new Error(msg);
  }
  return j;
}

async function adeptosCarregarPlantel() {
  if (ADEPTOS_PLANTEL_CACHE) return ADEPTOS_PLANTEL_CACHE;
  try {
    const r = await fetch('./jogadores.json', { cache: 'no-store' });
    if (r.ok) {
      const lista = await r.json();
      if (Array.isArray(lista)) {
        ADEPTOS_PLANTEL_CACHE = lista.map(j => (typeof j === 'string' ? j : (j.nome || j.name || ''))).filter(Boolean);
        return ADEPTOS_PLANTEL_CACHE;
      }
    }
  } catch (e) { /* ignora */ }
  ADEPTOS_PLANTEL_CACHE = [
    'Trubin', 'Samuel Soares', 'Bah', 'Tomás Araújo', 'António Silva', 'Otamendi', 'Carreras',
    'Florentino', 'Aursnes', 'Kökçü', 'Barreiro', 'Renato Sanches', 'Di María', 'Aktürkoğlu',
    'Schjelderup', 'Rollheiser', 'Prestianni', 'Pavlidis', 'Amdouni', 'Arthur Cabral'
  ];
  return ADEPTOS_PLANTEL_CACHE;
}

async function contarReclamacoesPontosAbertas() {
  if (CFG.modo === 'local' || !CFG.token) { ADEPTOS_RECL_ABERTAS = 0; return; }
  try {
    const lista = await adeptosRest('adeptos_reclamacoes?select=id&estado=eq.aberta');
    ADEPTOS_RECL_ABERTAS = Array.isArray(lista) ? lista.length : 0;
  } catch (e) {
    ADEPTOS_RECL_ABERTAS = 0;
  }
}

function fmtDataHoraPt(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function isoParaInputLocal(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function estadoSemaforoJogo(jogo) {
  const agora = Date.now();
  const inicio = Date.parse(jogo.inicio_at);
  const temOnze = Array.isArray(jogo.onze_oficial) && jogo.onze_oficial.length >= 11;
  const temRes = jogo.golos_benfica !== null && jogo.golos_benfica !== undefined && jogo.golos_rival !== null && jogo.golos_rival !== undefined;
  const jaComecou = !isNaN(inicio) && agora >= inicio;
  const passou1hFim = !isNaN(inicio) && agora >= (inicio + 150 * 60000);

  const corOnze = temOnze ? '#1f8a4c' : (jaComecou ? '#c62828' : '#b7791f');
  const txtOnze = temOnze ? `Onze OK (${jogo.onze_oficial.length}/11)` : (jaComecou ? 'FALTA 11 OFICIAL!' : 'Onze pendente');

  const corRes = temRes ? '#1f8a4c' : (passou1hFim ? '#c62828' : '#b7791f');
  const txtRes = temRes ? `Resultado ${jogo.golos_benfica}-${jogo.golos_rival}` : (passou1hFim ? 'FALTA RESULTADO!' : 'Aguarda fim');

  const corPts = jogo.pontos_apurados_at ? '#1f8a4c' : '#6b7280';
  const txtPts = jogo.pontos_apurados_at ? 'Pontos apurados' : 'Pontos por apurar';

  return { corOnze, txtOnze, corRes, txtRes, corPts, txtPts, alertaUrgente: (!temOnze && jaComecou) || (!temRes && passou1hFim) };
}

/* =========================================================================
   ECRÃ 1: JOGO DOS ADEPTOS (Onze oficial, Resultado, Marcadores, MVP, Pontos)
   ========================================================================= */
async function ecraAdeptosJogo(alvo) {
  alvo.innerHTML = `
    <div class="cartao">
      <div class="linha-topo" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <div>
          <h3 style="margin:0">Jogo dos Adeptos (V2.0)</h3>
          <p class="suave" style="margin:4px 0 0">Gestão isolada dos jogos da equipa principal masculina, 11 oficial, marcadores, MVP e apuramento de pontos.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="botao" id="aj-recarregar">Atualizar</button>
          <button type="button" class="botao principal" id="aj-novo">+ Novo jogo</button>
        </div>
      </div>
      <div style="margin-top:12px;display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px" id="aj-saude">
        <div style="padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.12)">
          <div style="font-size:11px;opacity:.75;text-transform:uppercase;letter-spacing:.6px">Sistema de Pontos</div>
          <div id="aj-saude-pts" style="margin-top:4px;font-weight:700;font-size:14px">A verificar…</div>
        </div>
        <div style="padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.12)">
          <div style="font-size:11px;opacity:.75;text-transform:uppercase;letter-spacing:.6px">Sistema de Notificações</div>
          <div id="aj-saude-notif" style="margin-top:4px;font-weight:700;font-size:14px">A verificar…</div>
        </div>
      </div>
      <div style="margin-top:12px;padding:10px 12px;border-radius:10px;background:rgba(217,164,65,0.10);border:1px solid rgba(217,164,65,0.35);font-size:13px;line-height:1.5">
        <strong>Horários automáticos ativos:</strong>
        11 fecha <strong>3h antes</strong> · Prognóstico/Marcadores/MVP fecham <strong>5 min antes</strong> ·
        Despertador procura 11 a partir de <strong>120 min antes</strong> ·
        Email urgente para <code>benficaindependente.app@gmail.com</code> se começar sem 11 ·
        Pontos apurados <strong>1h após o fim</strong> (MVP 2h após) ·
        Push <strong>Pontos dos jogos</strong> após confirmação (retry 30m) + <strong>Conquistas</strong> 10m depois ·
        Próximo jogo abre <strong>3h após o fim</strong> (4h30 após início).
      </div>
    </div>
    <div id="aj-lista"><div class="cartao"><p class="suave">A carregar jogos...</p></div></div>
    <div id="aj-editor"></div>
  `;

  $('#aj-recarregar').onclick = () => ecraAdeptosJogo(alvo);
  $('#aj-novo').onclick = () => abrirEditorJogoAdeptos(null, alvo);

  function pintarSaude(idEl, ok, texto, avisoAmarelo) {
    const el = $(idEl);
    if (!el) return;
    const cor = ok ? '#2e9e5b' : (avisoAmarelo ? '#d98a1c' : '#d63b3b');
    const etiqueta = ok ? 'OK' : (avisoAmarelo ? 'ATENÇÃO' : 'ERRO');
    el.innerHTML = `<span style="display:inline-block;padding:2px 8px;border-radius:99px;font-size:11px;font-weight:800;background:${cor};color:#fff;margin-right:6px">${etiqueta}</span><span>${esc(texto)}</span>`;
  }

  if (CFG.modo === 'local') {
    pintarSaude('#aj-saude-pts', false, 'Modo local (entra com conta admin)', true);
    pintarSaude('#aj-saude-notif', false, 'Modo local (entra com conta admin)', true);
    $('#aj-lista').innerHTML = '<div class="cartao"><p class="suave">Modo local: entra com a tua conta de administrador para gerir os jogos reais no Supabase.</p></div>';
    return;
  }

  let jogos = [];
  try {
    jogos = await adeptosRest('adeptos_jogos?order=inicio_at.desc&limit=20') || [];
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
    // Verifica também se o serviço de notificações (bi-push) está acessível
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
        <p class="erro" style="margin:0 0 8px">Ainda não foi possível ler a tabela <code>adeptos_jogos</code>.</p>
        <p class="suave" style="margin:0">Se ainda não correste o ficheiro <code>Plataforma/supabase-adeptos-v2.sql</code> no Supabase SQL Editor, corre-o primeiro e volta a carregar em Atualizar.</p>
        <p class="suave" style="margin:6px 0 0;font-size:12px">Detalhe: ${esc(e.message)}</p>
      </div>`;
    return;
  }

  if (!jogos.length) {
    $('#aj-lista').innerHTML = '<div class="cartao"><p class="suave">Ainda não há jogos registados em <code>adeptos_jogos</code>. Carrega em <strong>+ Novo jogo</strong> para criar o primeiro.</p></div>';
    return;
  }

  const cards = jogos.map(j => {
    const s = estadoSemaforoJogo(j);
    const titulo = j.benfica_casa ? `SL Benfica vs ${j.adversario}` : `${j.adversario} vs SL Benfica`;
    const borda = s.alertaUrgente ? 'border:1px solid #c62828;background:rgba(198,40,40,0.08);' : '';
    return `
      <div class="cartao" style="${borda}">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
          <div>
            <div style="font-size:12px;opacity:.75;text-transform:uppercase;letter-spacing:.6px">${esc(j.competicao || 'Futebol')} · ${fmtDataHoraPt(j.inicio_at)} · Estado: <strong>${esc(j.estado)}</strong></div>
            <h4 style="margin:4px 0 8px;font-size:17px">${esc(titulo)}</h4>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <span style="padding:3px 9px;border-radius:99px;font-size:12px;font-weight:700;background:${s.corOnze};color:#fff">${esc(s.txtOnze)}</span>
              <span style="padding:3px 9px;border-radius:99px;font-size:12px;font-weight:700;background:${s.corRes};color:#fff">${esc(s.txtRes)}</span>
              <span style="padding:3px 9px;border-radius:99px;font-size:12px;font-weight:700;background:${s.corPts};color:#fff">${esc(s.txtPts)}</span>
              ${j.mvp_oficial ? `<span style="padding:3px 9px;border-radius:99px;font-size:12px;font-weight:700;background:#8a6518;color:#fff">MVP: ${esc(j.mvp_oficial)}</span>` : ''}
              <span style="padding:3px 9px;border-radius:99px;font-size:12px;font-weight:700;background:${j.pontos_notificados_at ? '#1f7a3f' : (j.pontos_retry_at ? '#b26a00' : '#444')};color:#fff">Push Pontos: ${j.pontos_notificados_at ? 'Enviado' : (j.pontos_retry_at ? 'Retry +30m' : 'A aguardar')}</span>
              <span style="padding:3px 9px;border-radius:99px;font-size:12px;font-weight:700;background:${j.conquistas_notificadas_at ? '#1f7a3f' : '#444'};color:#fff">Push Conquistas: ${j.conquistas_notificadas_at ? 'Enviado' : 'Pendente'}</span>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="botao pequeno" data-editar-jogo="${esc(j.jogo_id)}">Editar 11 / Resultado</button>
            <button type="button" class="botao pequeno principal" data-recalcular-jogo="${esc(j.jogo_id)}">Recalcular pontos</button>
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
      btn.textContent = 'A calcular...';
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
    mvp_oficial: ''
  };

  let onzeSel = Array.isArray(j.onze_oficial) ? [...j.onze_oficial] : [];
  let marcSel = Array.isArray(j.marcadores_oficiais) ? [...j.marcadores_oficiais] : [];

  const editor = $('#aj-editor');
  editor.innerHTML = `
    <div class="cartao" style="border:1px solid rgba(217,164,65,0.5)">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <h3 style="margin:0">${jogo ? 'Editar jogo oficial' : 'Novo jogo para Adeptos'}</h3>
        <button type="button" class="botao pequeno fantasma" id="aj-fechar">Fechar</button>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px">
        <label>ID do jogo (único)
          <input id="aj-id" type="text" value="${esc(j.jogo_id)}" ${jogo ? 'readonly' : ''}>
        </label>
        <label>Competição
          <input id="aj-comp" type="text" value="${esc(j.competicao || '')}" placeholder="Liga Portugal">
        </label>
        <label>Adversário
          <input id="aj-adv" type="text" value="${esc(j.adversario || '')}" placeholder="Ex: Rio Ave FC">
        </label>
        <label>Local
          <select id="aj-casa">
            <option value="true" ${j.benfica_casa ? 'selected' : ''}>Benfica em Casa</option>
            <option value="false" ${!j.benfica_casa ? 'selected' : ''}>Benfica Fora</option>
          </select>
        </label>
        <label>Início do jogo
          <input id="aj-inicio" type="datetime-local" value="${isoParaInputLocal(j.inicio_at)}">
        </label>
        <label>Estado
          <select id="aj-estado">
            ${['agendado', 'ao_vivo', 'terminado', 'adiado', 'anulado'].map(e => `<option value="${e}" ${j.estado === e ? 'selected' : ''}>${e}</option>`).join('')}
          </select>
        </label>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-top:12px">
        <label>Golos Benfica
          <input id="aj-gslb" type="number" min="0" max="20" value="${j.golos_benfica ?? ''}">
        </label>
        <label>Golos Adversário
          <input id="aj-griv" type="number" min="0" max="20" value="${j.golos_rival ?? ''}">
        </label>
        <label>MVP oficial (Homem do Jogo)
          <input id="aj-mvp" type="text" value="${esc(j.mvp_oficial || '')}" placeholder="Ex: Pavlidis">
        </label>
      </div>

      <div style="margin-top:16px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong>11 Inicial Oficial (<span id="aj-onze-conta">${onzeSel.length}</span>/11)</strong>
          <button type="button" class="botao pequeno fantasma" id="aj-onze-limpar">Limpar 11</button>
        </div>
        <div id="aj-onze-chips" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px"></div>
        <div style="display:flex;gap:8px;margin-top:8px">
          <input id="aj-onze-extra" type="text" placeholder="Adicionar outro jogador ao 11...">
          <button type="button" class="botao pequeno" id="aj-onze-add">Adicionar</button>
        </div>
      </div>

      <div style="margin-top:16px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong>Marcadores Oficiais do Benfica (<span id="aj-marc-conta">${marcSel.length}</span>)</strong>
          <button type="button" class="botao pequeno fantasma" id="aj-marc-limpar">Limpar marcadores</button>
        </div>
        <div id="aj-marc-chips" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px"></div>
        <div style="display:flex;gap:8px;margin-top:8px">
          <input id="aj-marc-extra" type="text" placeholder="Adicionar outro marcador...">
          <button type="button" class="botao pequeno" id="aj-marc-add">Adicionar</button>
        </div>
      </div>

      <div style="display:flex;gap:10px;margin-top:18px;flex-wrap:wrap">
        <button type="button" class="botao principal" id="aj-guardar">Guardar dados oficiais</button>
        <button type="button" class="botao" id="aj-guardar-recalc">Guardar e recalcular pontos</button>
      </div>
    </div>
  `;

  function pintarChips() {
    const todos = Array.from(new Set([...plantel, ...onzeSel, ...marcSel]));
    $('#aj-onze-conta').textContent = onzeSel.length;
    $('#aj-marc-conta').textContent = marcSel.length;

    $('#aj-onze-chips').innerHTML = todos.map(nome => {
      const ativo = onzeSel.includes(nome);
      return `<button type="button" class="botao pequeno ${ativo ? 'principal' : 'fantasma'}" data-onze="${esc(nome)}">${esc(nome)}</button>`;
    }).join('');
    $$('[data-onze]', editor).forEach(b => {
      b.onclick = () => {
        const n = b.dataset.onze;
        if (onzeSel.includes(n)) onzeSel = onzeSel.filter(x => x !== n);
        else if (onzeSel.length < 11) onzeSel.push(n);
        else aviso('Já escolheste 11 titulares. Retira um antes de acrescentar outro.', true);
        pintarChips();
      };
    });

    $('#aj-marc-chips').innerHTML = todos.map(nome => {
      const ativo = marcSel.includes(nome);
      return `<button type="button" class="botao pequeno ${ativo ? 'principal' : 'fantasma'}" data-marc="${esc(nome)}">${esc(nome)}</button>`;
    }).join('');
    $$('[data-marc]', editor).forEach(b => {
      b.onclick = () => {
        const n = b.dataset.marc;
        if (marcSel.includes(n)) marcSel = marcSel.filter(x => x !== n);
        else marcSel.push(n);
        pintarChips();
      };
    });
  }
  pintarChips();

  $('#aj-fechar').onclick = () => { editor.innerHTML = ''; };
  $('#aj-onze-limpar').onclick = () => { onzeSel = []; pintarChips(); };
  $('#aj-marc-limpar').onclick = () => { marcSel = []; pintarChips(); };
  $('#aj-onze-add').onclick = () => {
    const v = $('#aj-onze-extra').value.trim();
    if (!v) return;
    if (!onzeSel.includes(v) && onzeSel.length < 11) onzeSel.push(v);
    $('#aj-onze-extra').value = '';
    pintarChips();
  };
  $('#aj-marc-add').onclick = () => {
    const v = $('#aj-marc-extra').value.trim();
    if (!v) return;
    if (!marcSel.includes(v)) marcSel.push(v);
    $('#aj-marc-extra').value = '';
    pintarChips();
  };

  async function salvar(recalcular) {
    const jogoId = $('#aj-id').value.trim();
    const adv = $('#aj-adv').value.trim();
    const inicioVal = $('#aj-inicio').value;
    if (!jogoId || !adv || !inicioVal) {
      aviso('Preenche o ID, o adversário e a data/hora do jogo.', true);
      return;
    }
    const gslbRaw = $('#aj-gslb').value.trim();
    const grivRaw = $('#aj-griv').value.trim();
    const gslb = gslbRaw === '' ? null : Number(gslbRaw);
    const griv = grivRaw === '' ? null : Number(grivRaw);
    const temRes = Number.isInteger(gslb) && Number.isInteger(griv);
    const corpo = {
      jogo_id: jogoId,
      competicao: $('#aj-comp').value.trim(),
      adversario: adv,
      benfica_casa: $('#aj-casa').value === 'true',
      inicio_at: new Date(inicioVal).toISOString(),
      estado: $('#aj-estado').value,
      onze_oficial: onzeSel,
      marcadores_oficiais: marcSel,
      golos_benfica: temRes ? gslb : null,
      golos_rival: temRes ? griv : null,
      mvp_oficial: $('#aj-mvp').value.trim() || null,
      origem_onze: onzeSel.length === 11 ? 'manual' : 'pendente',
      origem_resultado: temRes ? 'manual' : 'pendente',
      editado_por: (CFG && CFG.nome) || 'gestor',
      editado_em: new Date().toISOString(),
      atualizado_em: new Date().toISOString()
    };

    try {
      await adeptosRest('adeptos_jogos', {
        method: 'POST',
        headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(corpo)
      });
      if (recalcular) {
        const res = await rpc('adeptos_recalcular_jogo', { p_jogo_id: jogoId });
        aviso(`Jogo guardado e pontos recalculados (${(res && res.previsoes_recalculadas) || 0} previsões).`);
      } else {
        aviso('Dados oficiais do jogo guardados.');
      }
      ecraAdeptosJogo(alvo);
    } catch (e) {
      aviso('Erro ao guardar jogo: ' + e.message, true);
    }
  }

  $('#aj-guardar').onclick = () => salvar(false);
  $('#aj-guardar-recalc').onclick = () => salvar(true);
  editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* =========================================================================
   ECRÃ 2: CAIXA ESPECIAL DE RECLAMAÇÕES DE PONTOS (SEPARADA DAS MENSAGENS)
   ========================================================================= */
async function ecraAdeptosReclamacoes(alvo, filtroEstado) {
  const filtro = filtroEstado || 'aberta';
  alvo.innerHTML = `
    <div class="cartao">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <div>
          <h3 style="margin:0">Reclamações de Pontos</h3>
          <p class="suave" style="margin:4px 0 0">Caixa exclusiva para adeptos reportarem erros nos pontos (separada das mensagens gerais). Podes corrigir os pontos diretamente aqui.</p>
        </div>
        <div style="display:flex;gap:6px">
          <button type="button" class="botao pequeno ${filtro === 'aberta' ? 'principal' : 'fantasma'}" data-rf="aberta">Abertas</button>
          <button type="button" class="botao pequeno ${filtro === 'resolvida' ? 'principal' : 'fantasma'}" data-rf="resolvida">Resolvidas</button>
          <button type="button" class="botao pequeno ${filtro === 'todas' ? 'principal' : 'fantasma'}" data-rf="todas">Todas</button>
        </div>
      </div>
    </div>
    <div id="ar-lista"><div class="cartao"><p class="suave">A carregar reclamações...</p></div></div>
  `;

  $$('[data-rf]', alvo).forEach(b => {
    b.onclick = () => ecraAdeptosReclamacoes(alvo, b.dataset.rf);
  });

  if (CFG.modo === 'local') {
    $('#ar-lista').innerHTML = '<div class="cartao"><p class="suave">Modo local: entra com a tua conta de administrador para gerir reclamações reais.</p></div>';
    return;
  }

  let lista = [];
  try {
    const q = filtro === 'todas'
      ? 'adeptos_reclamacoes?order=criado_em.desc&limit=50'
      : `adeptos_reclamacoes?estado=eq.${encodeURIComponent(filtro)}&order=criado_em.desc&limit=50`;
    lista = await adeptosRest(q) || [];
    if (filtro === 'aberta') ADEPTOS_RECL_ABERTAS = lista.length;
  } catch (e) {
    $('#ar-lista').innerHTML = `<div class="cartao"><p class="erro">Não foi possível ler <code>adeptos_reclamacoes</code>: ${esc(e.message)}</p></div>`;
    return;
  }

  if (!lista.length) {
    $('#ar-lista').innerHTML = `<div class="cartao"><p class="suave">Sem reclamações ${filtro === 'aberta' ? 'abertas' : ''} neste momento.</p></div>`;
    return;
  }

  $('#ar-lista').innerHTML = lista.map(r => `
    <div class="cartao" data-recl="${r.id}">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <div>
          <strong>${esc(r.nome_adepto || 'Adepto')}</strong>
          <span style="margin-left:8px;padding:2px 8px;border-radius:99px;font-size:11px;font-weight:700;background:#3a282c;color:#f4d084">${esc(r.tema || 'Geral')}</span>
          ${r.jogo_id ? `<span class="suave" style="margin-left:8px;font-size:12px">Jogo: ${esc(r.jogo_id)}</span>` : ''}
        </div>
        <span class="suave" style="font-size:12px">${fmtDataHoraPt(r.criado_em)} · <strong>${esc(r.estado)}</strong></span>
      </div>
      <p style="margin:10px 0;white-space:pre-wrap">${esc(r.mensagem)}</p>
      ${r.estado === 'aberta' ? `
        <div style="display:grid;grid-template-columns:150px 1fr;gap:10px;align-items:end;margin-top:10px">
          <label style="margin:0">Ajuste de pontos
            <input type="number" class="ar-pts" value="0" placeholder="+5 ou -2">
          </label>
          <label style="margin:0">Resposta / nota do gestor
            <input type="text" class="ar-resp" placeholder="Ex: Confirmado, +5 pontos atribuídos ao teu ranking.">
          </label>
        </div>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button type="button" class="botao pequeno principal" data-ar-acao="resolvida">Aplicar ajuste e resolver</button>
          <button type="button" class="botao pequeno fantasma" data-ar-acao="rejeitada">Fechar sem ajuste</button>
        </div>
      ` : `
        <div style="margin-top:8px;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,0.04);font-size:13px">
          <strong>Resolvido por ${esc(r.resolvido_por || 'gestor')}</strong> (${fmtDataHoraPt(r.resolvido_em)})
          ${r.pontos_ajustados ? ` · Ajuste: <strong>${r.pontos_ajustados > 0 ? '+' : ''}${r.pontos_ajustados} pts</strong>` : ''}
          ${r.resposta_gestor ? `<div class="suave" style="margin-top:4px">${esc(r.resposta_gestor)}</div>` : ''}
        </div>
      `}
    </div>
  `).join('');

  $$('[data-ar-acao]', alvo).forEach(btn => {
    btn.onclick = async () => {
      const card = btn.closest('[data-recl]');
      const id = Number(card.dataset.recl);
      const acao = btn.dataset.arAcao;
        const ptsRaw = parseInt(card.querySelector('.ar-pts').value || '0', 10);
        const pts = acao === 'resolvida' && Number.isInteger(ptsRaw) ? ptsRaw : 0;
        const resp = card.querySelector('.ar-resp').value.trim();
        btn.disabled = true;
        try {
          await rpc('adeptos_admin_resolver_reclamacao', {
            p_id: id,
            p_estado: acao,
            p_pontos_ajustados: pts,
            p_resposta: resp
          });
          aviso(acao === 'resolvida' ? 'Reclamação resolvida e pontos atualizados.' : 'Reclamação fechada.');
          await contarReclamacoesPontosAbertas();
          if (typeof montaMenu === 'function') montaMenu();
          ecraAdeptosReclamacoes(alvo, filtro);
      } catch (e) {
        aviso('Erro ao resolver reclamação: ' + e.message, true);
        btn.disabled = false;
      }
    };
  });
}
