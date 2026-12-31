/* =========================================================================
   Plataforma · Participação dos adeptos
   - Prognósticos (resultado + nome + comentário):
     quantas pessoas acertaram e quem foi (nomes e comentários só para administradores).
     Os prognósticos desaparecem 5 dias depois de o jogo ser contado (30 dias se ninguém o fechar).
   - Perguntas ao programa: filtrar, ler, marcar as escolhidas e apagar (uma ou várias).
   - Quiz: as perguntas criadas pelo agente e quando cada uma sai
     (enviar agora, planear uma data, ou envio automático X vezes por semana).
   Carregado antes do app.js.
   ========================================================================= */
'use strict';

function janelaPart(titulo, html, largura) {
  return new Promise(resolve => {
    const fundo = document.createElement('div');
    fundo.className = 'fundo-modal';
    fundo.style.zIndex = 115;
    fundo.innerHTML = `<div class="modal" style="max-width:${largura || 560}px">
      <header><h3>${esc(titulo)}</h3><button class="modal-x" data-fechar-x title="Fechar">✕</button></header>
      <div class="modal-corpo">${html}</div>
      <div class="modal-pe"><button class="botao principal" data-fechar>Fechar</button></div></div>`;
    document.body.appendChild(fundo);
    $('[data-fechar]', fundo).addEventListener('click', () => { fundo.remove(); resolve(); });
    $('[data-fechar-x]', fundo).addEventListener('click', () => { fundo.remove(); resolve(); });
  });
}

function pilulaAcerto(ok) {
  return ok === true ? '<span class="pilula ok">Acertou</span>' : ok === false ? '<span class="pilula">Falhou</span>' : '';
}

async function verPrognosticos(j) {
  let lista;
  try { carregar(true); lista = await rpcAdmin('bi_admin_prognosticos', { p_jogo: j.jogo }); }
  catch (e) { aviso(e.message, true); return; } finally { carregar(false); }
  const acertaram = lista.filter(x => x.acertou).length;
  await janelaPart('Prognósticos · ' + (j.titulo || j.jogo),
    `<p class="suave"><b>${lista.length}</b> prognósticos${j.resultado ? ` · acertaram <b>${acertaram}</b> (resultado ${j.resultado.golos_b}-${j.resultado.golos_r} a favor do Benfica)` : ' · o jogo ainda não foi fechado'}.</p>
     ${lista.length ? `<table class="tabela"><tr><th>Nome</th><th>Prognóstico</th><th></th></tr>${lista.map(x => `<tr>
        <td><b>${esc(x.nome)}</b>${x.comentario ? `<div class="mini">${esc(x.comentario)}</div>` : ''}</td>
        <td>Benfica ${x.golos_b} - ${x.golos_r} adversário</td><td>${pilulaAcerto(x.acertou)}</td></tr>`).join('')}</table>`
       : '<p class="suave">Ainda ninguém enviou.</p>'}`);
}

async function lerQuizPublico() {
  try {
    const r = await fetch(`https://raw.githubusercontent.com/${DONO_PADRAO}/${REPO_PADRAO}/main/data/quiz.json?t=${Date.now()}`);
    return r.ok ? await r.json() : [];
  } catch (e) { return []; }
}

/* ------------------------- Quiz: quando é que sai ------------------------- */
const FICHEIRO_QUIZ_ENVIO = 'quiz_envio.json';
const QUIZ_ENVIO_PADRAO = { modo: 'auto', porSemana: 2, hora: '10:00', inicio: '', envios: {}, saidas: {}, atualizado: '', por: '' };

async function lerQuizEnvio() {
  try {
    const v = await lerFicheiro(CFG.repo, FICHEIRO_QUIZ_ENVIO);
    return Object.assign({}, QUIZ_ENVIO_PADRAO, v || {});
  } catch (e) {
    return Object.assign({}, QUIZ_ENVIO_PADRAO);
  }
}

/** Grava as perguntas e diz logo aos telemóveis para as lerem. */
async function gravarPerguntasQuiz(lista, mensagem) {
  const gravacao = await escreverFicheiro(CFG.repo, 'quiz.json', lista, mensagem);
  if (gravacao && typeof enviarPush === 'function') enviarPush('quiz_agenda', 'Quiz atualizado', '', gravacao);
}

/** Grava a agenda do quiz (data/quiz_envio.json), que é o que a app lê. */
async function guardarQuizEnvio(alteracao, mensagem) {
  carregar(true);
  try {
    const atual = await lerQuizEnvio();
    const novo = Object.assign({}, atual, alteracao);
    // O que já saiu fica registado, mesmo que depois se tire da app ou se desative o quiz.
    novo.saidas = Object.assign({}, atual.saidas);
    [atual.envios, novo.envios].forEach(e => Object.entries(e || {}).forEach(([id, d]) => {
      if (d && new Date(d).getTime() <= Date.now()) novo.saidas[id] = d;
    }));
    novo.atualizado = agoraISO();
    novo.por = CFG.login || CFG.nome || '';
    const gravacao = await escreverFicheiro(CFG.repo, FICHEIRO_QUIZ_ENVIO, novo, mensagem || 'Plataforma: envio do quiz');
    if (gravacao && typeof enviarPush === 'function') await enviarPush('quiz_agenda', 'Quiz atualizado', '', gravacao);
    aviso('Guardado.');
    return Object.assign({ gravacao }, novo);
  } catch (e) {
    aviso(e.message, true);
    return null;
  } finally {
    carregar(false);
  }
}

/**
 * Aviso do quiz. "quiz_ja" sai no momento: a app 2.2 traz logo a pergunta. As versões anteriores só a veem
 * quando o GitHub a mostra (até 10 minutos), por isso o aviso delas ("quiz") espera esse tempo.
 * Na app nova o segundo é ignorado. Se a página for fechada antes, sai quando voltar a abrir (até 2 horas).
 */
const ESPERA_QUIZ_ANTIGAS = 10 * 60000;
function avisarQuiz(id, pergunta, gravacao) {
  if (typeof enviarPush !== 'function') return;
  enviarPush('quiz_ja', '🧠 Quiz do BI', pergunta, id + '@' + (gravacao || Date.now()));
  try { localStorage.setItem('bi_quiz_por_avisar', JSON.stringify({ id, pergunta, em: Date.now() })); } catch (e) { /* sem armazenamento */ }
  avisarQuizAntigas();
}
function avisarQuizAntigas() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem('bi_quiz_por_avisar') || 'null'); } catch (e) { /* sem armazenamento */ }
  if (!p) return;
  clearTimeout(avisarQuizAntigas.t);
  avisarQuizAntigas.t = setTimeout(async () => {
    const guardado = localStorage.getItem('bi_quiz_por_avisar');
    if (!guardado || JSON.parse(guardado).em !== p.em || !CFG.token) return;
    localStorage.removeItem('bi_quiz_por_avisar');
    if (Date.now() - p.em > 2 * 3600000) return;
    const envio = await lerQuizEnvio();
    if ((envio.envios || {})[p.id]) enviarPush('quiz', '🧠 Quiz do BI', p.pergunta, p.id);
  }, Math.max(3000, p.em + ESPERA_QUIZ_ANTIGAS - Date.now()));
}

/** Próximos momentos do envio automático: X por semana, sempre à hora marcada, a contar de uma data. */
function slotsQuiz(cfg, quantos) {
  const porSemana = Math.min(7, Math.max(1, Number(cfg.porSemana) || 1));
  const [h, m] = String(cfg.hora || '10:00').split(':');
  const hora = Math.min(23, Math.max(0, Number(h) || 0));
  const minuto = Math.min(59, Math.max(0, Number(m) || 0));
  let base = cfg.inicio ? new Date(cfg.inicio) : new Date();
  if (isNaN(base.getTime())) base = new Date();
  const dia0 = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const passoDias = 7 / porSemana;
  const agora = Date.now();
  const out = [];
  for (let n = 0; out.length < quantos && n < 500; n++) {
    const dia = new Date(dia0);
    dia.setDate(dia0.getDate() + Math.round(n * passoDias));
    dia.setHours(hora, minuto, 0, 0);
    if (dia.getTime() > agora) out.push(dia);
  }
  return out;
}

/**
 * No automático, as perguntas ainda por enviar ficam nos próximos momentos livres.
 * Entram todas as que ainda não saíram. As que já saíram ("saidas") não se repetem.
 */
function agendaQuiz(cfg, perguntas) {
  const envios = Object.assign({}, cfg.envios || {});
  if (cfg.modo === 'manual') return envios;
  const livres = (perguntas || [])
    .filter(q => q && q.id && !envios[q.id] && !(cfg.saidas || {})[q.id])
    .sort((a, b) => Number(a.quando) - Number(b.quando));
  const momentos = slotsQuiz(cfg, livres.length);
  livres.forEach((q, i) => { if (momentos[i]) envios[q.id] = momentos[i].toISOString(); });
  return envios;
}

/** Data no formato dos campos "datetime-local" (hora local). */
function paraCampoData(ms) {
  const d = new Date(ms);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

let QUIZ_TEMA_FILTRO = 'todas';

function cartaoQuiz(perguntas, cfg) {
  const modo = cfg.modo === 'manual' ? 'manual' : 'auto';
  const proximo = slotsQuiz(cfg, 1)[0];
  const todas = (perguntas || []).slice().sort((a, b) => Number(a.quando) - Number(b.quando));
  const temas = Array.from(new Set(todas.map(q => q.tema).filter(Boolean)));
  if (QUIZ_TEMA_FILTRO !== 'todas' && !temas.includes(QUIZ_TEMA_FILTRO)) QUIZ_TEMA_FILTRO = 'todas';
  const lista = QUIZ_TEMA_FILTRO === 'todas' ? todas : todas.filter(q => q.tema === QUIZ_TEMA_FILTRO);
  const filtrosHtml = temas.length ? `<div class="linha-acoes" style="margin:10px 0;flex-wrap:wrap">
    <button type="button" class="botao pequeno ${QUIZ_TEMA_FILTRO === 'todas' ? 'principal' : ''}" data-quiz-tema="todas">Todas (${todas.length})</button>
    ${temas.map(t => `<button type="button" class="botao pequeno ${QUIZ_TEMA_FILTRO === t ? 'principal' : ''}" data-quiz-tema="${esc(t)}">${esc(t)} (${todas.filter(q => q.tema === t).length})</button>`).join('')}
  </div>` : '';
  const blocos = lista.map((q, idx) => {
    const iso = (cfg.envios || {})[q.id];
    const saiu = !!iso && new Date(iso).getTime() <= Date.now();
    const estado = iso
      ? `<span class="pilula ${saiu ? 'ok' : 'espera'}">${saiu ? 'Já saiu' : 'Sai'} · ${esc(dataCurta(iso))}</span>`
      : '<span class="pilula espera">Por enviar</span>';
    const tema = q.tema ? `<span class="pilula">${esc(q.tema)}</span>` : '';
    return `<div class="sondagem">
      <div class="linha-acoes" style="justify-content:space-between"><b>${idx + 1}. ${esc(q.pergunta)}</b><span class="linha-acoes" style="gap:6px">${tema}${estado}</span></div>
      <ol type="A" class="mini">${(q.opcoes || []).map((o, i) => `<li${i === q.certa ? ' style="font-weight:700;color:#ffd66b"' : ''}>${esc(o)}${i === q.certa ? ' ✓ (certa)' : ''}</li>`).join('')}</ol>
      <div class="mini">${esc(q.explicacao || '')}</div>
      <div class="linha-acoes">
        ${saiu ? '' : `<button class="botao pequeno principal" data-quiz-agora="${esc(q.id)}">Enviar agora</button>`}
        <button class="botao pequeno" data-quiz-planear="${esc(q.id)}">Planear data</button>
        <button class="botao pequeno" data-quiz-editar="${esc(q.id)}">Editar</button>
        ${iso ? `<button class="botao pequeno perigo" data-quiz-cancelar="${esc(q.id)}">${saiu ? 'Tirar da app' : 'Cancelar envio'}</button>` : ''}
        <button class="botao pequeno perigo" data-quiz-apagar="${esc(q.id)}">Apagar</button>
      </div></div>`;
  }).join('');

  const desativado = modo === 'manual' && !Object.values(cfg.envios || {}).some(Boolean);
  return cartao('Quiz do BI (criado pelo agente)', `<p class="suave">O agente escreve as perguntas sobre a história gloriosa do Benfica, como um benfiquista fanático e conhecedor. Aqui decides <b>quando cada uma sai</b> na app: agora, numa data à escolha, ou automaticamente. Quem receber pode responder ou fechar com o X.</p>
    <div class="sondagem">
      <div class="linha-acoes" style="justify-content:space-between"><b>Quando sai</b>
        <span class="pilula ${desativado ? 'mau' : modo === 'auto' ? 'ok' : ''}">${desativado ? 'Desativado' : modo === 'auto' ? 'Automático' : 'Só quando eu mandar'}</span></div>
      <div class="mini">${desativado
        ? '⛔ <b>Quiz desativado:</b> nenhuma pergunta aparece na app até voltares a ativar (Automático, Enviar agora ou Planear data).'
        : modo === 'auto'
          ? `Sai <b>${Number(cfg.porSemana) || 2}</b> ${Number(cfg.porSemana) === 1 ? 'vez' : 'vezes'} por semana, às <b>${esc(cfg.hora || '10:00')}</b>. Próximo envio: <b>${proximo ? esc(dataCurta(proximo.toISOString())) : '—'}</b>.`
          : 'Nada sai sozinho: só sai o que tiver data marcada em baixo. Podes “Enviar agora” ou “Planear data”.'}</div>
      <div class="linha-acoes">
        <button class="botao pequeno ${modo === 'auto' ? 'principal' : ''}" data-quiz-modo="auto">Automático</button>
        <button class="botao pequeno ${modo === 'manual' ? 'principal' : ''}" data-quiz-modo="manual">Só quando eu mandar</button>
        <button class="botao pequeno" data-quiz-horario="1">Mudar o horário</button>
        ${desativado ? '' : '<button class="botao pequeno perigo" data-quiz-desativar="1">Desativar quiz</button>'}
      </div>
      <div class="mini">Mesmo no automático podes adiantar uma pergunta com “Enviar agora”. Revê e edita qualquer pergunta em baixo antes de sair.</div>
    </div>
    ${filtrosHtml}
    ${blocos || '<p class="suave">Ainda não há perguntas: a próxima execução do robô cria-as.</p>'}`);
}

function ecraParticipacao(alvo, quais) {
  if (CFG.modo === 'local' || !CFG.token) {
    alvo.innerHTML = cartao(TITULOS_PART[quais], '<p class="suave">Só funciona ao entrar com a conta (não no modo de teste).</p>');
    return;
  }
  alvo.innerHTML = cartao(TITULOS_PART[quais], '<p class="suave">A carregar…</p>');
  (async () => {
    let jogos, perguntas, quiz, envioQuiz;
    try {
      carregar(true);
      [jogos, perguntas, quiz, envioQuiz] = await Promise.all([
        quais === 'prognosticos' ? rpcAdmin('bi_admin_participacao') : [],
        quais === 'perguntas' ? rpcAdmin('bi_admin_perguntas') : [],
        quais === 'quiz' ? lerQuizPublico() : [],
        quais === 'quiz' ? lerQuizEnvio() : {}
      ]);
    } catch (e) {
      alvo.innerHTML = cartao(TITULOS_PART[quais], `<p class="erro">${esc(e.message)}</p><p class="suave">Se é a primeira vez, falta correr o ficheiro supabase-novidades.sql no Supabase.</p>`);
      return;
    } finally { carregar(false); }

    // No envio automático, as perguntas que o robô criar depois ficam logo com data — sem
    // ninguém ter de voltar a mexer aqui. Na primeira vez cria a agenda (a partir de agora),
    // para que as perguntas seguintes não saiam a qualquer hora.
    if (quais === 'quiz' && envioQuiz.modo !== 'manual') {
      const agenda = agendaQuiz(envioQuiz, quiz);
      const antes = envioQuiz.envios || {};
      const mudou = Object.keys(agenda).length !== Object.keys(antes).length ||
        Object.keys(agenda).some(id => agenda[id] !== antes[id]);
      if (mudou || !envioQuiz.atualizado) {
        const guardado = await guardarQuizEnvio({ envios: agenda }, 'Plataforma: agenda do quiz');
        if (guardado) envioQuiz = guardado;
      }
    }

    if (quais === 'prognosticos') PROGS_ATRASADOS = jogos.filter(porFecharHaMuito).length;
    let html = quais !== 'prognosticos' ? '' : (PROGS_ATRASADOS
      ? `<p class="aviso mau" style="margin:0 0 12px">${PROGS_ATRASADOS} jogo(s) com prognósticos por fechar há mais de 24 horas: confirma o resultado e usa "Fechar à mão".</p>` : '') + cartao('Prognósticos', `<p class="suave">Os adeptos escrevem o nome (com conta, o resultado conta também para o ranking). Quando sai o onze inicial recebem uma notificação para dar o prognóstico. Quando o jogo acaba, o resultado oficial entra <b>automaticamente</b> (vem do robô) e aqui aparece logo quantos acertaram e quem foi. Os prognósticos fecham à hora do apito e desaparecem 5 dias depois de o jogo ser contado (30 dias se ninguém o fechar).</p>
      ${jogos.length ? jogos.map((j, i) => `<div class="sondagem">
        <div class="linha-acoes" style="justify-content:space-between"><b>${esc(j.titulo || j.jogo)}</b>
          ${j.resultado ? `<span class="pilula ok">Fechado · ${j.resultado.golos_b}-${j.resultado.golos_r}</span>` : '<span class="pilula espera">Aberto</span>'}</div>
        ${j.resultado ? '' : '<div class="mini">O resultado oficial costuma entrar sozinho depois de o jogo acabar, mas pode demorar algumas horas. Se passar um dia, fecha o jogo à mão.</div>'}
        <div class="mini">${numero(j.progs)} prognósticos · último ${esc(dataCurta(j.ultimo))}</div>
        <div class="linha-acoes">
          <button class="botao pequeno" data-prog="${i}">📊 Ver prognósticos</button>
          ${j.resultado ? '' : `<button class="botao pequeno" data-fechar-jogo="${i}">🏁 Fechar à mão</button>`}
        </div></div>`).join('') : '<p class="suave">Ainda não há participações (ou já desapareceram).</p>'}`);

    if (quais === 'perguntas') { desenharPerguntas(alvo, perguntas); return; }
    if (quais === 'quiz') html += cartaoQuiz(quiz, envioQuiz);
    alvo.innerHTML = html;

    // Quiz: modo, horário do envio automático e data de cada pergunta.
    $$('[data-quiz-modo]', alvo).forEach(b => b.addEventListener('click', async () => {
      const modo = b.dataset.quizModo;
      const alteracao = { modo };
      if (modo === 'auto') alteracao.envios = agendaQuiz(envioQuiz, quiz);
      if (await guardarQuizEnvio(alteracao, 'Plataforma: modo do quiz')) redesenhar();
    }));
    $$('[data-quiz-desativar]', alvo).forEach(b => b.addEventListener('click', async () => {
      if (!confirm('Desativar o quiz na app? Nenhuma pergunta aparece até voltares a ativar.')) return;
      if (await guardarQuizEnvio({ modo: 'manual', envios: {} }, 'Plataforma: desativar quiz')) redesenhar();
    }));
    $$('[data-quiz-horario]', alvo).forEach(b => b.addEventListener('click', async () => {
      const v = await formulario('Envio automático do quiz', [
        { nome: 'porSemana', etiqueta: 'Quantas vezes por semana', tipo: 'number', dica: '1 a 7', valor: envioQuiz.porSemana || 2 },
        { nome: 'hora', etiqueta: 'A que horas sai', tipo: 'time', valor: envioQuiz.hora || '10:00' },
        { nome: 'inicio', etiqueta: 'A contar de (opcional)', tipo: 'datetime-local', dica: 'Vazio = começa no próximo horário.' }
      ], {}, {
        textoGuardar: 'Guardar',
        nota: 'As perguntas que já saíram não mudam; as que faltam ficam nas próximas datas.'
      });
      if (!v) return;
      const cfg = Object.assign({}, envioQuiz, {
        modo: 'auto', porSemana: Number(v.porSemana) || 1, hora: v.hora || '10:00', inicio: v.inicio || ''
      });
      cfg.envios = agendaQuiz(cfg, quiz);
      const ok = await guardarQuizEnvio(
        { modo: 'auto', porSemana: cfg.porSemana, hora: cfg.hora, inicio: cfg.inicio, envios: cfg.envios },
        'Plataforma: horário do quiz'
      );
      if (ok) redesenhar();
    }));
    $$('[data-quiz-agora]', alvo).forEach(b => b.addEventListener('click', async () => {
      if (!confirm('Enviar esta pergunta já para os telemóveis?')) return;
      const id = b.dataset.quizAgora;
      const q = quiz.find(x => String(x.id) === String(id));
      const envios = Object.assign({}, envioQuiz.envios);
      envios[id] = agoraISO();
      const guardado = await guardarQuizEnvio({ envios }, 'Plataforma: enviar o quiz agora');
      if (guardado) {
        avisarQuiz(id, q ? q.pergunta : 'Nova pergunta do Quiz do BI!', guardado.gravacao);
        redesenhar();
      }
    }));
    $$('[data-quiz-planear]', alvo).forEach(b => b.addEventListener('click', async () => {
      const id = b.dataset.quizPlanear;
      const atual = (envioQuiz.envios || {})[id];
      const v = await formulario('Quando sai esta pergunta?', [
        { nome: 'quando', etiqueta: 'Dia e hora', tipo: 'datetime-local' }
      ], { quando: atual ? paraCampoData(new Date(atual).getTime()) : paraCampoData(Date.now() + 3600 * 1000) }, {
        textoGuardar: 'Guardar', nota: 'Nesse dia e hora a pergunta aparece no Início (e é enviada a notificação).'
      });
      if (!v || !v.quando) return;
      const envios = Object.assign({}, envioQuiz.envios);
      envios[id] = new Date(v.quando).toISOString();
      if (await guardarQuizEnvio({ envios }, 'Plataforma: data do quiz')) redesenhar();
    }));
    $$('[data-quiz-cancelar]', alvo).forEach(b => b.addEventListener('click', async () => {
      const envios = Object.assign({}, envioQuiz.envios);
      delete envios[b.dataset.quizCancelar];
      if (await guardarQuizEnvio({ envios }, 'Plataforma: cancelar envio do quiz')) redesenhar();
    }));
    $$('[data-quiz-tema]', alvo).forEach(b => b.addEventListener('click', () => {
      QUIZ_TEMA_FILTRO = b.dataset.quizTema;
      redesenhar();
    }));
    $$('[data-quiz-editar]', alvo).forEach(b => b.addEventListener('click', async () => {
      const id = b.dataset.quizEditar;
      const atual = quiz.find(x => String(x.id) === String(id));
      if (!atual) return;
      const v = await formulario('Editar pergunta do Quiz', [
        { nome: 'tema', etiqueta: 'Tema', tipo: 'text', valor: atual.tema || '' },
        { nome: 'pergunta', etiqueta: 'Pergunta', tipo: 'textarea', valor: atual.pergunta || '' },
        { nome: 'op0', etiqueta: 'Opção A', tipo: 'text', valor: (atual.opcoes || [])[0] || '' },
        { nome: 'op1', etiqueta: 'Opção B', tipo: 'text', valor: (atual.opcoes || [])[1] || '' },
        { nome: 'op2', etiqueta: 'Opção C', tipo: 'text', valor: (atual.opcoes || [])[2] || '' },
        { nome: 'op3', etiqueta: 'Opção D', tipo: 'text', valor: (atual.opcoes || [])[3] || '' },
        { nome: 'certa', etiqueta: 'Opção certa (0=A, 1=B, 2=C, 3=D)', tipo: 'number', valor: atual.certa ?? 0 },
        { nome: 'explicacao', etiqueta: 'Explicação', tipo: 'textarea', valor: atual.explicacao || '' }
      ], {}, { textoGuardar: 'Guardar pergunta' });
      if (!v) return;
      const certa = Math.min(3, Math.max(0, Number(v.certa) || 0));
      const opcoes = [v.op0, v.op1, v.op2, v.op3].map(s => String(s || '').trim());
      if (!String(v.pergunta || '').trim() || opcoes.some(s => !s)) { aviso('Preenche a pergunta e as 4 opções.', true); return; }
      try {
        carregar(true);
        const listaAtual = (await lerFicheiro(CFG.repo, 'quiz.json')) || quiz.slice();
        const nova = listaAtual.map(x => String(x.id) === String(id)
          ? Object.assign({}, x, { tema: String(v.tema || '').trim(), pergunta: String(v.pergunta).trim(), opcoes, certa, explicacao: String(v.explicacao || '').trim() })
          : x);
        await gravarPerguntasQuiz(nova, 'Plataforma: editar pergunta do quiz');
        aviso('Pergunta atualizada.');
        redesenhar();
      } catch (e) { aviso(e.message || String(e), true); } finally { carregar(false); }
    }));
    $$('[data-quiz-apagar]', alvo).forEach(b => b.addEventListener('click', async () => {
      const id = b.dataset.quizApagar;
      if (!confirm('Apagar esta pergunta da base de dados do Quiz?')) return;
      try {
        carregar(true);
        const listaAtual = (await lerFicheiro(CFG.repo, 'quiz.json')) || quiz.slice();
        const nova = listaAtual.filter(x => String(x.id) !== String(id));
        await gravarPerguntasQuiz(nova, 'Plataforma: apagar pergunta do quiz');
        aviso('Pergunta apagada.');
        redesenhar();
      } catch (e) { aviso(e.message || String(e), true); } finally { carregar(false); }
    }));

    $$('[data-prog]', alvo).forEach(b => b.addEventListener('click', () => verPrognosticos(jogos[b.dataset.prog])));
    $$('[data-fechar-jogo]', alvo).forEach(b => b.addEventListener('click', () => fecharJogoAMao(jogos[b.dataset.fecharJogo])));
  })();
}

/* ---------------------------- Perguntas ao programa ---------------------------- */
let PERG_FILTRO = { estado: 'todas', de: '', ate: '' };
const PERG_SEL = new Set();   // ids das perguntas selecionadas

/** "Enviada quarta-feira, 31/12/2026 às 14:05": o dia da semana ajuda a ver para que programa foi. */
function perguntaEnviada(iso) {
  const d = new Date(iso);
  if (!iso || isNaN(d.getTime())) return '';
  const dia = d.toLocaleDateString('pt-PT', { weekday: 'long' });
  const data = d.toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' });
  return `Enviada ${dia}, ${data} às ${d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}`;
}

/** Dia no fuso de quem está a ver, como o campo de data o escreve (2026-12-31). */
function perguntaDia(iso) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Muda o estado (ou apaga) várias perguntas, poucas de cada vez. Devolve quantas falharam. */
async function perguntasMudar(ids, estado) {
  const fila = ids.slice();
  let falhas = 0, erro = '';
  const trabalhar = async () => {
    while (fila.length) {
      const id = fila.shift();
      try { await rpcAdmin('bi_admin_pergunta_estado', { p_id: Number(id), p_estado: estado }); }
      catch (e) { falhas++; erro = e.message || String(e); }
    }
  };
  await Promise.all([1, 2, 3, 4].map(trabalhar));
  return { falhas, erro };
}

function desenharPerguntas(alvo, perguntas) {
  const f = PERG_FILTRO;
  const noDia = perguntas.filter(p => {
    const dia = perguntaDia(p.quando);
    return (!f.de || dia >= f.de) && (!f.ate || dia <= f.ate);
  });
  const lista = f.estado === 'todas' ? noDia : noDia.filter(p => p.estado === f.estado);
  // Só fica selecionado o que está à vista: nunca se apaga uma pergunta escondida por um filtro.
  const visiveis = new Set(lista.map(p => Number(p.id)));
  [...PERG_SEL].forEach(id => { if (!visiveis.has(id)) PERG_SEL.delete(id); });

  const porLer = lista.filter(p => p.estado === 'nova');
  const total = perguntas.filter(p => p.estado === 'nova').length;
  const filtrado = f.estado !== 'todas' || f.de || f.ate;
  const conta = e => e === 'todas' ? noDia.length : noDia.filter(p => p.estado === e).length;
  const estados = [['todas', 'Todas'], ['nova', 'Por ler'], ['lida', 'Vistas'], ['escolhida', 'Escolhidas']];

  const filtros = `<div class="linha-acoes" style="justify-content:flex-start;margin:10px 0">
      ${estados.map(([id, nome]) => `<button type="button" class="botao pequeno ${f.estado === id ? 'principal' : ''}" data-pf="${id}">${nome} (${conta(id)})</button>`).join('')}
    </div>
    <div class="linha-acoes" style="justify-content:flex-start;align-items:center;margin:10px 0">
      <label class="mini" style="display:flex;align-items:center;gap:8px;margin:0">De<input type="date" data-pf-de value="${esc(f.de)}" max="${esc(f.ate)}" style="width:auto;min-width:0;max-width:156px;padding-left:8px;padding-right:8px"></label>
      <label class="mini" style="display:flex;align-items:center;gap:8px;margin:0">Até<input type="date" data-pf-ate value="${esc(f.ate)}" min="${esc(f.de)}" style="width:auto;min-width:0;max-width:156px;padding-left:8px;padding-right:8px"></label>
      ${filtrado ? '<button type="button" class="botao pequeno" data-pf-limpar>Limpar filtros</button>' : ''}
    </div>`;

  const barra = lista.length ? `<div class="linha-acoes" style="justify-content:space-between;align-items:center;margin:10px 0">
      <label style="display:inline-flex;align-items:center;gap:8px;margin:0;cursor:pointer"><input type="checkbox" data-ps-todas style="width:20px;height:20px;margin:0"> <span data-ps-conta></span></label>
      <span class="linha-acoes">
        <button type="button" class="botao pequeno" data-ps-lidas>Marcar como lidas</button>
        <button type="button" class="botao pequeno perigo" data-ps-apagar>Apagar selecionadas</button>
        ${porLer.length ? `<button type="button" class="botao pequeno" data-ps-tudo-lido>Marcar todas como lidas (${porLer.length})</button>` : ''}
      </span>
    </div>` : '';

  const cartoes = lista.map(p => `<div class="sondagem">
      <div class="linha-acoes" style="justify-content:space-between;align-items:center">
        <label style="display:inline-flex;align-items:center;gap:8px;margin:0;cursor:pointer"><input type="checkbox" data-ps="${Number(p.id)}" ${PERG_SEL.has(Number(p.id)) ? 'checked' : ''} aria-label="Selecionar a pergunta de ${esc(p.nome)}" style="width:20px;height:20px;margin:0"> <b>${esc(p.nome)}</b></label>
        <span class="pilula ${p.estado === 'escolhida' ? 'ok' : p.estado === 'nova' ? 'espera' : ''}">${p.estado === 'escolhida' ? 'Escolhida' : p.estado === 'lida' ? 'Lida' : 'Nova'}</span></div>
      <div class="mini">${esc(perguntaEnviada(p.quando))}</div>
      <div style="margin:6px 0">${esc(p.texto)}</div>
      <div class="linha-acoes">
        <button class="botao pequeno ${p.estado === 'escolhida' ? '' : 'principal'}" data-pe="${Number(p.id)}|${p.estado === 'escolhida' ? 'lida' : 'escolhida'}">${p.estado === 'escolhida' ? 'Tirar das escolhidas' : '⭐ Escolher para o direto'}</button>
        ${p.estado === 'nova' ? `<button class="botao pequeno" data-pe="${Number(p.id)}|lida">Marcar como lida</button>` : ''}
        <button class="botao pequeno perigo" data-pe="${Number(p.id)}|apagar">Apagar</button>
      </div></div>`).join('');

  alvo.innerHTML = cartao('Perguntas ao programa', `<p class="suave">Perguntas e sugestões dos adeptos para o próximo direto. Marca as que vais usar e apaga o que não serve. Desaparecem sozinhas ao fim de 30 dias. <b>${total}</b> por ler.</p>
    ${perguntas.length ? filtros + barra + (cartoes || '<p class="suave">Nenhuma pergunta com estes filtros.</p>') : '<p class="suave">Ainda não há perguntas.</p>'}`);

  const outraVez = () => desenharPerguntas(alvo, perguntas);
  const fazer = async (ids, estado, feito) => {
    if (!ids.length) return;
    let r = { falhas: 0, erro: '' }, nova = perguntas;
    try {
      carregar(true);
      r = await perguntasMudar(ids, estado);
      nova = await rpcAdmin('bi_admin_perguntas');
    } catch (e) { r.falhas = r.falhas || ids.length; r.erro = r.erro || e.message || String(e); }
    finally { carregar(false); }
    if (r.falhas) aviso(ids.length === 1 ? r.erro : `Não consegui em ${r.falhas} de ${ids.length}: ${r.erro}`, true);
    else { ids.forEach(id => PERG_SEL.delete(Number(id))); if (feito) aviso(feito); }
    if (alvo.isConnected) desenharPerguntas(alvo, nova || []);
  };

  $$('[data-pf]', alvo).forEach(b => b.addEventListener('click', () => { f.estado = b.dataset.pf; outraVez(); }));
  [['de', '[data-pf-de]'], ['ate', '[data-pf-ate]']].forEach(([k, s]) => {
    const el = $(s, alvo);
    if (el) el.addEventListener('change', () => { f[k] = el.value; outraVez(); });
  });
  const limpar = $('[data-pf-limpar]', alvo);
  if (limpar) limpar.addEventListener('click', () => { PERG_FILTRO = { estado: 'todas', de: '', ate: '' }; outraVez(); });

  $$('[data-pe]', alvo).forEach(b => b.addEventListener('click', async () => {
    const [id, estado] = b.dataset.pe.split('|');
    if (estado === 'apagar' && !confirm('Apagar esta pergunta?')) return;
    await fazer([Number(id)], estado);
  }));

  // Seleção: só mexe nos números e nos botões, sem voltar a desenhar a lista.
  const todas = $('[data-ps-todas]', alvo);
  if (!todas) return;
  const bLidas = $('[data-ps-lidas]', alvo), bApagar = $('[data-ps-apagar]', alvo), bTudo = $('[data-ps-tudo-lido]', alvo);
  const contar = () => {
    const n = PERG_SEL.size;
    todas.checked = n === lista.length;
    todas.indeterminate = n > 0 && n < lista.length;
    $('[data-ps-conta]', alvo).textContent = n ? `${n} ${n === 1 ? 'selecionada' : 'selecionadas'}` : `Selecionar todas (${lista.length})`;
    bLidas.classList.toggle('escondido', !lista.some(p => p.estado === 'nova' && PERG_SEL.has(Number(p.id))));
    bApagar.classList.toggle('escondido', !n);
  };
  todas.addEventListener('change', () => {
    lista.forEach(p => todas.checked ? PERG_SEL.add(Number(p.id)) : PERG_SEL.delete(Number(p.id)));
    $$('[data-ps]', alvo).forEach(c => { c.checked = todas.checked; });
    contar();
  });
  $$('[data-ps]', alvo).forEach(c => c.addEventListener('change', () => {
    if (c.checked) PERG_SEL.add(Number(c.dataset.ps)); else PERG_SEL.delete(Number(c.dataset.ps));
    contar();
  }));
  const lidasDe = l => l.map(p => Number(p.id));
  // As escolhidas para o direto ficam como estão: marcar como lida tirava-lhes a estrela.
  bLidas.addEventListener('click', () => {
    const ids = lidasDe(porLer.filter(p => PERG_SEL.has(Number(p.id))));
    fazer(ids, 'lida', ids.length === 1 ? 'Marcada como lida.' : `${ids.length} marcadas como lidas.`);
  });
  if (bTudo) bTudo.addEventListener('click', () => fazer(lidasDe(porLer), 'lida', porLer.length === 1 ? 'Marcada como lida.' : `${porLer.length} marcadas como lidas.`));
  bApagar.addEventListener('click', async () => {
    const ids = [...PERG_SEL], n = ids.length;
    const escolhidas = lista.filter(p => p.estado === 'escolhida' && PERG_SEL.has(Number(p.id))).length;
    const ok = await perguntar(n === 1 ? 'Apagar 1 pergunta?' : `Apagar ${n} perguntas?`,
      `<p>Não dá para as recuperar depois.${escolhidas ? ` <b>${escolhidas}</b> ${escolhidas === 1 ? 'está escolhida' : 'estão escolhidas'} para o direto.` : ''}</p>`, 'Apagar', 'Cancelar');
    if (ok) fazer(ids, 'apagar', n === 1 ? 'Pergunta apagada.' : `${n} perguntas apagadas.`);
  });
  contar();
}

/* Jogos com prognósticos sem resultado há mais de um dia (contado desde o último prognóstico). */
let PROGS_ATRASADOS = 0;
const porFecharHaMuito = j => !j.resultado && Date.now() - new Date(j.ultimo).getTime() > 24 * 3600e3;

async function fecharJogoAMao(j) {
  const v = await formulario('Fechar o jogo à mão', [
    { nome: 'gb', etiqueta: 'Golos do Benfica (no fim do jogo)', tipo: 'text' },
    { nome: 'gr', etiqueta: 'Golos do adversário', tipo: 'text' }
  ], {}, {
    textoGuardar: 'Fechar o jogo',
    nota: 'Só depois de o jogo ter acabado. Os pontos do ranking são contados com este resultado.',
    validar: x => [x.gb, x.gr].some(n => !/^\s*([0-9]|1[0-9]|20)\s*$/.test(String(n))) ? 'Escreve os dois resultados (só números).' : ''
  });
  if (!v || !confirm(`Fechar "${j.titulo || j.jogo}" com Benfica ${Number(v.gb)} - ${Number(v.gr)} adversário?`)) return;
  try {
    carregar(true);
    await rpcAdmin('bi_admin_jogo_fechar', { p_jogo: j.jogo, p_titulo: j.titulo || '', p_gb: Number(v.gb), p_gr: Number(v.gr), p_onze: [] });
    aviso('Jogo fechado.');
  } catch (e) { aviso(e.message, true); } finally { carregar(false); }
  redesenhar();
}

/* Três ecrãs separados: cada um mostra só o que lhe diz respeito. */
const TITULOS_PART = { perguntas: 'Perguntas ao programa', prognosticos: 'Prognósticos', quiz: 'Quiz' };
const ecraPerguntas = alvo => ecraParticipacao(alvo, 'perguntas');
const ecraQuiz = alvo => ecraParticipacao(alvo, 'quiz');

/* ---------------------------- Prognósticos: jogos e ranking da época ---------------------------- */
function ecraPrognosticos(alvo) {
  comAbas(alvo, 'prog', [
    { id: 'jogos', nome: 'Jogos', icone: 'chart', desenhar: d => ecraParticipacao(d, 'prognosticos') },
    { id: 'ranking', nome: 'Ranking da época', icone: 'star', desenhar: ecraRankingAdmin }
  ]);
}

async function ecraRankingAdmin(alvo) {
  if (CFG.modo === 'local' || !CFG.token) {
    alvo.innerHTML = cartao('Ranking da época', '<p class="suave">Só funciona ao entrar com a conta (não no modo de teste).</p>');
    return;
  }
  alvo.innerHTML = cartao('Ranking da época', '<p class="suave">A carregar…</p>');
  let r;
  try { carregar(true); r = await rpcAdmin('bi_admin_ranking'); }
  catch (e) { alvo.innerHTML = cartao('Ranking da época', `<p class="erro">${esc(e.message)}</p><p class="suave">Se é a primeira vez, falta correr o ficheiro supabase-ranking.sql no Supabase.</p>`); return; }
  finally { carregar(false); }
  const lista = r.lista || [], jogos = r.jogos || [];
  const comJogos = lista.filter(x => x.jogos > 0);
  let pos = 0, ult = null;
  const linhas = comJogos.map((x, i) => { if (!ult || x.acertos !== ult.acertos || x.jogos !== ult.jogos) pos = i + 1; ult = x; return Object.assign({ pos }, x); });
  let html = cartao(`Ranking da época ${r.epoca}/${String(Number(r.epoca) + 1).slice(2)}`, `
    <p class="suave">Cada resultado <b>exato</b> vale <b>3 pontos</b>. A época vai de 1 de julho a 30 de junho. Só entra quem criou conta na app e deu prognósticos com ela. Aqui vês o nome e a alcunha de cada pessoa; na app só aparece o que ela escolheu mostrar.</p>
    <div class="grelha">
      ${azulejo(numero(lista.length), 'Contas criadas')}
      ${azulejo(numero(comJogos.length), 'Já com jogos terminados')}
      ${azulejo(numero(jogos.length), 'Jogos com resultado')}
      ${azulejo(linhas[0] ? numero(linhas[0].pontos) : '—', 'Pontos do 1.º lugar')}
    </div>`, '<button class="botao pequeno" data-csv-rank>⬇ Exportar (Excel)</button>');
  html += cartao('Classificação', `<div class="tabela-rolar"><table class="tabela tabela-numeros">
    <tr><th>#</th><th>Aparece como</th><th>Nome</th><th>Alcunha</th><th class="direita">Pontos</th><th class="direita">Acertos</th><th class="direita">Jogos</th><th></th></tr>
    ${linhas.map(x => `<tr><td><b>${x.pos}</b></td><td><b>${esc(x.nome)}</b></td><td>${esc(x.nome_real || '—')}</td><td>${esc(x.alcunha || '—')}</td>
      <td class="direita"><b>${numero(x.pontos)}</b></td><td class="direita">${numero(x.acertos)}</td><td class="direita">${numero(x.jogos)}</td>
      <td class="direita"><button class="botao pequeno perigo" data-tirar-rank="${esc(x.user_id)}" data-nome="${esc(x.nome)}">Tirar</button></td></tr>`).join('')
      || '<tr><td colspan="8"><p class="suave">Ainda ninguém tem jogos terminados com conta.</p></td></tr>'}
  </table></div>`);
  html += cartao('Jogos da época', `<div class="tabela-rolar"><table class="tabela tabela-numeros">
    <tr><th>Jogo</th><th class="direita">Resultado</th><th class="direita">Prognósticos</th><th class="direita">Acertaram</th></tr>
    ${jogos.map(j => `<tr><td>${esc(j.titulo || j.jogo)}<div class="mini">${esc(dataCurta(j.data))}</div></td><td class="direita"><b>${j.golos_b} - ${j.golos_r}</b></td>
      <td class="direita">${numero(j.prognosticos)}</td><td class="direita">${numero(j.acertos)}</td></tr>`).join('') || '<tr><td colspan="4"><p class="suave">Ainda não há jogos com resultado.</p></td></tr>'}
  </table></div>`);
  alvo.innerHTML = html;
  $$('[data-tirar-rank]', alvo).forEach(b => b.addEventListener('click', async () => {
    if (!await perguntar('Tirar do ranking?', `<p><b>${esc(b.dataset.nome)}</b> deixa de aparecer no ranking e os prognósticos dessa conta são apagados. A pessoa pode voltar a participar.</p>`, 'Sim, tirar', 'Cancelar')) return;
    try { carregar(true); await rpcAdmin('bi_admin_ranking_remover', { p_user: b.dataset.tirarRank }); aviso('Tirado do ranking.'); }
    catch (e) { aviso(e.message, true); } finally { carregar(false); }
    ecraRankingAdmin(alvo);
  }));
  const csv = $('[data-csv-rank]', alvo);
  if (csv) csv.addEventListener('click', () => descarregarCsv(`ranking-${diaISO(new Date())}.csv`,
    [['Pos', 'Aparece como', 'Nome', 'Alcunha', 'Pontos', 'Acertos', 'Jogos']].concat(linhas.map(x => [x.pos, x.nome, x.nome_real, x.alcunha, x.pontos, x.acertos, x.jogos]))));
}

/* ---------------------------- Adeptos mais ativos (participação associada às contas) ---------------------------- */
let ATIVOS_PERIODO = 'epoca';
const NOMES_PERIODO = { '7d': 'últimos 7 dias', '30d': 'últimos 30 dias', epoca: 'esta época', tudo: 'desde sempre' };

async function ecraAtivos(alvo) {
  if (CFG.modo === 'local' || !CFG.token) {
    alvo.innerHTML = cartao('Adeptos mais ativos', '<p class="suave">Só funciona ao entrar com a conta (não no modo de teste).</p>');
    return;
  }
  alvo.innerHTML = cartao('Adeptos mais ativos', '<p class="suave">A carregar…</p>');
  let r;
  try { carregar(true); r = await rpcAdmin('bi_admin_participacao_conta', { p_periodo: ATIVOS_PERIODO }); }
  catch (e) { alvo.innerHTML = cartao('Adeptos mais ativos', `<p class="erro">${esc(e.message)}</p><p class="suave">Se é a primeira vez, falta correr o ficheiro supabase-ranking.sql no Supabase.</p>`); return; }
  finally { carregar(false); }
  const lista = (r.lista || []).filter(x => x.associada !== false);
  const ativos = lista.filter(x => x.participacoes > 0 || x.dias_ativos > 0);
  const tot = k => ativos.reduce((n, x) => n + Number(x[k] || 0), 0);
  const medalha = ['🥇', '🥈', '🥉'];
  const taxa = (c, t) => t ? Math.round(100 * c / t) + ' %' : '—';
  let html = cartao('Adeptos mais ativos — ' + NOMES_PERIODO[ATIVOS_PERIODO], `
    <p class="suave">Quem mais participa na app: votos nas sondagens e no Homem do jogo, respostas ao quiz, prognósticos e acessos. Só aparecem pessoas com conta que deixaram a participação associada. A coluna <b>Participações</b> soma sondagens, MVP, quiz e prognósticos.</p>
    <div style="margin:10px 0 14px">${Object.keys(NOMES_PERIODO).map(k => `<button class="botao pequeno ${k === ATIVOS_PERIODO ? 'principal' : ''}" data-periodo="${k}">${esc(NOMES_PERIODO[k])}</button>`).join(' ')}</div>
    <div class="grelha">
      ${azulejo(numero(lista.length), 'Contas com participação associada')}
      ${azulejo(numero(ativos.length), 'Ativas neste período')}
      ${azulejo(numero(tot('participacoes')), 'Participações no total')}
      ${azulejo(numero(tot('aberturas')), 'Aberturas da app (com conta)')}
    </div>`, '<button class="botao pequeno" data-csv-ativos>⬇ Exportar (Excel)</button>');
  const top = ativos.slice(0, 3);
  if (top.length) {
    html += cartao('Para parabenizar', `<p class="suave">As três pessoas que mais participaram ${esc(NOMES_PERIODO[ATIVOS_PERIODO])}.</p>
      <div class="formatos">${top.map((x, i) => `<div class="formato"><b>${medalha[i]} ${esc(x.nome)}</b>
        <p class="suave" style="margin:0">${numero(x.participacoes)} participações · ${numero(x.dias_ativos)} ${x.dias_ativos === 1 ? 'dia ativo' : 'dias ativos'} · ${numero(x.aberturas)} aberturas</p>
        <p class="suave" style="margin:6px 0 0">${numero(x.sondagens)} sondagens · ${numero(x.mvp)} MVP · ${numero(x.quiz_certas)}/${numero(x.quiz_respostas)} no quiz · ${numero(x.prognosticos)} prognósticos</p></div>`).join('')}</div>`);
  }
  html += cartao('Tabela completa', `<div class="tabela-rolar"><table class="tabela tabela-numeros">
    <tr><th>#</th><th>Aparece como</th><th>Nome</th><th>Idade</th><th>País</th><th class="direita">Participações</th><th class="direita">Sondagens</th><th class="direita">MVP</th>
      <th class="direita">Quiz (certas/total)</th><th class="direita">Prognósticos</th><th class="direita">Dias ativos</th><th class="direita">Aberturas</th><th>Último acesso</th></tr>
    ${ativos.map((x, i) => `<tr><td><b>${i + 1}</b></td><td><b>${esc(x.nome)}</b>${x.alcunha && x.nome_real ? `<div class="mini">${esc(x.alcunha)}</div>` : ''}</td><td>${esc(x.nome_real || '—')}</td><td>${x.idade != null ? numero(x.idade) : '—'}</td><td>${esc(x.pais || '—')}${x.localidade ? `<div class="mini">${esc(x.localidade)}</div>` : ''}</td>
      <td class="direita"><b>${numero(x.participacoes)}</b></td><td class="direita">${numero(x.sondagens)}</td><td class="direita">${numero(x.mvp)}</td>
      <td class="direita">${numero(x.quiz_certas)}/${numero(x.quiz_respostas)} <span class="mini">(${taxa(x.quiz_certas, x.quiz_respostas)})</span></td>
      <td class="direita">${numero(x.prognosticos)}</td><td class="direita">${numero(x.dias_ativos)}</td><td class="direita">${numero(x.aberturas)}</td>
      <td class="mini">${x.ultimo_acesso ? esc(dataDia(x.ultimo_acesso)) : '—'}</td></tr>`).join('')
      || '<tr><td colspan="13"><p class="suave">Ainda não há participação associada a contas neste período.</p></td></tr>'}
  </table></div>`);
  alvo.innerHTML = html;
  $$('[data-periodo]', alvo).forEach(b => b.addEventListener('click', () => { ATIVOS_PERIODO = b.dataset.periodo; ecraAtivos(alvo); }));
  const csv = $('[data-csv-ativos]', alvo);
  if (csv) csv.addEventListener('click', () => descarregarCsv(`adeptos-ativos-${ATIVOS_PERIODO}-${diaISO(new Date())}.csv`,
    [['Pos', 'Aparece como', 'Nome', 'Alcunha', 'Participações', 'Sondagens', 'MVP', 'Quiz certas', 'Quiz total', 'Prognósticos', 'Dias ativos', 'Aberturas', 'Último acesso']]
      .concat(ativos.map((x, i) => [i + 1, x.nome, x.nome_real, x.alcunha, x.participacoes, x.sondagens, x.mvp, x.quiz_certas, x.quiz_respostas, x.prognosticos, x.dias_ativos, x.aberturas, x.ultimo_acesso || '']))));
}
