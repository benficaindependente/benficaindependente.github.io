/* Plataforma · BI Estúdio — Participantes: dispositivos, utilizadores, horas de maior movimento e impacto.
   Carregado antes de app.js (as funções só usam o que está em app.js quando são chamadas). */
'use strict';

/* ---------------------------- Dados (com exemplo no modo de teste) ---------------------------- */
let PART_CACHE = null;

function exemploParticipantes() {
  const hoje = diaISO(new Date());
  let s = 11;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const perfil = [1, .6, .4, .3, .25, .3, .5, .9, 1.4, 1.5, 1.6, 1.7, 2.2, 2.0, 1.6, 1.5, 1.6, 1.8, 2.1, 2.6, 3.2, 3.6, 3.0, 1.8];
  const diario = [], horas = { hoje: [], ontem: [], semana: Array(24).fill(0), mes: Array(24).fill(0), ano: Array(24).fill(0) }, dh = [];
  for (let g = 119; g >= 0; g--) {
    const d = new Date(); d.setDate(d.getDate() - g);
    const dow = (d.getDay() + 6) % 7 + 1;
    const fator = (dow >= 6 ? 1.25 : 1) * (0.8 + rnd() * 0.5) * (1 + (120 - g) / 400);
    const hs = perfil.map(p => Math.round(p * 9 * fator * (0.7 + rnd() * 0.6)));
    const total = hs.reduce((a, b) => a + b, 0);
    diario.push({ dia: diaISO(d), aberturas: total, dispositivos: Math.round(total * 0.55) });
    hs.forEach((n, h) => {
      if (g === 0) horas.hoje[h] = n; if (g === 1) horas.ontem[h] = n;
      if (g < 7) horas.semana[h] += n; if (g < 30) horas.mes[h] += n; horas.ano[h] += n;
      if (g < 90) { const x = dh.find(y => y.dow === dow && y.hora === h); if (x) x.n += n; else dh.push({ dow, hora: h, n }); }
    });
  }
  // Origem de exemplo: cada fuso tem o seu "horário nobre" deslocado.
  const fusosEx = [['Europe/Lisbon', 1100, 0], ['Europe/Zurich', 210, 1], ['Europe/Paris', 190, 1], ['Europe/London', 90, 0], ['America/Sao_Paulo', 70, -4],
    ['Africa/Luanda', 55, 1], ['America/New_York', 40, -5], ['Europe/Luxembourg', 38, 1], ['Atlantic/Azores', 25, -1], ['Africa/Maputo', 14, 2]];
  const horasFusoDesl = [];
  fusosEx.forEach(([fuso, total, desl]) => perfil.forEach((_, h) => horasFusoDesl.push({ fuso, hora: h, n: Math.round(perfil[((h - desl) % 24 + 24) % 24] * total * 0.9 * (0.9 + rnd() * 0.2)) })));
  const evolucao = [];
  for (let g = 179; g >= 0; g--) {
    const d = new Date(); d.setDate(d.getDate() - g);
    evolucao.push({ dia: diaISO(d), novos: Math.round(6 + rnd() * 10 + (180 - g) / 25), contas: rnd() < 0.55 ? Math.round(rnd() * 2 + 1) : 0, participacoes: Math.round(20 + rnd() * 40 + (180 - g) / 3) });
  }
  return {
    hoje, exemplo: true, evolucao, dispositivos_total: 1840, ativos_7d: 910, ativos_30d: 1320, novos_hoje: 9, novos_7d: 74, novos_30d: 260,
    contas: 118, contas_com_participacao: 104, versoes: [{ versao: '1.9.2', n: 880 }, { versao: '1.9.0', n: 330 }, { versao: '1.8.4', n: 110 }],
    diario, horas, dia_hora: dh,
    fusos: fusosEx.map(([fuso, total]) => ({ fuso, total, ativos_30d: Math.round(total * 0.72) })), horas_fuso: horasFusoDesl,
    paises_contas: [{ pais: 'Portugal', n: 71, localidades: 14 }, { pais: 'Suíça', n: 19, localidades: 4 }, { pais: 'França', n: 13, localidades: 5 }, { pais: 'Reino Unido', n: 6, localidades: 3 }, { pais: 'Não indicado', n: 9, localidades: 0 }],
    localidades_contas: [{ pais: 'Portugal', localidade: 'Leiria', n: 12 }, { pais: 'Portugal', localidade: 'Lisboa', n: 11 }, { pais: 'Suíça', localidade: 'Genebra', n: 9 },
      { pais: 'Portugal', localidade: 'Porto', n: 8 }, { pais: 'França', localidade: 'Paris', n: 7 }, { pais: 'Suíça', localidade: 'Lausanne', n: 6 }]
  };
}

async function lerParticipantes(forcar) {
  if (!forcar && PART_CACHE && Date.now() - PART_CACHE.em < 60000) return PART_CACHE.d;
  const d = CFG.modo === 'local' || !CFG.token ? exemploParticipantes() : await rpcAdmin('bi_admin_participantes');
  PART_CACHE = { d, em: Date.now() };
  return d;
}

/** Contas que já entraram na app do iPhone. Sem resposta (SQL por correr, sem rede) devolve null e o resto continua. */
let IOS_CACHE = null;
async function lerInstalacoesIos() {
  if (IOS_CACHE && Date.now() - IOS_CACHE.em < 60000) return IOS_CACHE.d;
  const d = CFG.modo === 'local' || !CFG.token ? { total: 87, novos_hoje: 2, novos_7d: 9, novos_30d: 41 } : await rpcAdmin('bi_admin_instalacoes_ios').catch(() => null);
  if (d) IOS_CACHE = { d, em: Date.now() };
  return d;
}

/* ---------------------------- Gráficos pequenos ---------------------------- */
function barrasHoras(vals, destaque) {
  const W = 640, H = 150, bw = W / 24, max = Math.max(1, ...vals);
  const top = new Set(vals.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 3).filter(x => x[0] > 0).map(x => x[1]));
  const barras = vals.map((v, i) => {
    const h = v / max * (H - 18);
    return `<g><title>${String(i).padStart(2, '0')}h: ${numero(v)} aberturas</title>
      <rect x="${i * bw + 2}" y="${H - h}" width="${bw - 4}" height="${Math.max(h, 0)}" rx="3" fill="${top.has(i) ? '#ff3b4f' : '#7a2a35'}"/>
      ${i % 3 === 0 ? `<text x="${i * bw + bw / 2}" y="${H + 13}" fill="#9aa4b2" font-size="11" text-anchor="middle">${i}h</text>` : ''}</g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H + 18}" style="width:100%;height:auto;display:block">${barras}</svg>`;
}

function serieDiaria(diario, dias) {
  const l = diario.slice(-dias), W = 640, H = 160, bw = W / l.length;
  const max = Math.max(1, ...l.map(x => x.aberturas));
  const barras = l.map((x, i) => {
    const h = x.aberturas / max * (H - 18);
    return `<rect x="${i * bw + 1}" y="${H - h}" width="${Math.max(1, bw - 2)}" height="${h}" rx="2" fill="#d4202f" opacity=".85"><title>${dataDia(x.dia)}: ${numero(x.aberturas)} aberturas · ${numero(x.dispositivos)} dispositivos</title></rect>`;
  }).join('');
  const pts = l.map((x, i) => `${(i * bw + bw / 2).toFixed(1)},${(H - x.dispositivos / max * (H - 18)).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H + 18}" style="width:100%;height:auto;display:block">${barras}
    <polyline points="${pts}" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round" opacity=".9"/>
    <text x="0" y="${H + 14}" fill="#9aa4b2" font-size="11">${dataDia(l[0].dia)}</text>
    <text x="${W}" y="${H + 14}" fill="#9aa4b2" font-size="11" text-anchor="end">${dataDia(l[l.length - 1].dia)}</text></svg>
    <p class="suave" style="margin:6px 0 0"><span style="color:#d4202f">■</span> aberturas da app &nbsp; <span style="color:#fff">━</span> dispositivos diferentes</p>`;
}

function mapaCalor(dh) {
  const m = Array.from({ length: 7 }, () => Array(24).fill(0));
  dh.forEach(x => { m[x.dow - 1][x.hora] = Number(x.n); });
  const max = Math.max(1, ...m.flat()), dias = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  return `<div class="calor"><div class="calor-linha calor-cab"><span></span>${Array.from({ length: 24 }, (_, h) => `<span>${h % 3 === 0 ? h : ''}</span>`).join('')}</div>
    ${m.map((linha, d) => `<div class="calor-linha"><span class="calor-dia">${dias[d]}</span>${linha.map((v, h) =>
      `<i title="${dias[d]} ${h}h: ${numero(v)} aberturas" style="background:rgba(229,23,46,${(0.07 + 0.93 * v / max).toFixed(2)})"></i>`).join('')}</div>`).join('')}</div>`;
}

const intervaloHora = h => `${String(h).padStart(2, '0')}h–${String((h + 1) % 24).padStart(2, '0')}h`;

/* ---------------------------- Página: Participantes ---------------------------- */
/* A área "Estatísticas" tem 6 páginas, várias com abas por dentro:
     Utilizadores      → retrato geral, idades e aniversários, de onde vêm
     Instalações       → números, evolução e quem continua a usar
     Horas e dias      → horas de maior movimento, calendário e impacto das publicações
     Programas, Diretos e Uso da app → em app.js
   Os Rankings ficam na área "Adeptos". */
const ecraAdeptosResumo = alvo => comAbas(alvo, 'a_resumo', [
  { id: 'numeros', nome: 'Números', icone: 'users', desenhar: abaGeral },
  { id: 'evolucao', nome: 'Evolução', icone: 'chart', desenhar: abaEvolucao },
  { id: 'fica', nome: 'Quem fica', icone: 'users', desenhar: abaFidelidade }
]);
const ecraAdeptosQuando = alvo => comAbas(alvo, 'a_quando', [
  { id: 'horas', nome: 'Horas de maior movimento', icone: 'live', desenhar: abaHoras },
  { id: 'calendario', nome: 'Calendário (dia e hora)', icone: 'calendar', desenhar: abaCalendario },
  { id: 'impacto', nome: 'Impacto das publicações', icone: 'chart', desenhar: abaImpacto }
]);
const ecraAdeptosQuem = alvo => comAbas(alvo, 'a_quem', [
  { id: 'perfil', nome: 'Resumo', icone: 'chart', desenhar: abaPerfil },
  { id: 'idades', nome: 'Idades, aniversários e sócios', icone: 'users', desenhar: abaIdades },
  { id: 'origem', nome: 'De onde nos veem', icone: 'contact', desenhar: abaOrigem }
]);
const ecraAdeptosRankings = alvo => comAbas(alvo, 'a_rank', [
  { id: 'prognosticos', nome: 'Prognósticos da época', icone: 'star', desenhar: ecraRankingAdmin },
  { id: 'participam', nome: 'Quem mais participa', icone: 'chat', desenhar: ecraAtivos },
  { id: 'estadio', nome: 'Nos jogos', icone: 'live', desenhar: abaEstadio },
  { id: 'casas', nome: 'Casas do Benfica', icone: 'contact', desenhar: abaCasas },
  { id: 'construir', nome: 'Construir rankings', icone: 'sliders', desenhar: abaRankings }
]);

let PART_DIAS = 30;
async function abaGeral(alvo) {
  alvo.innerHTML = cartao('Visão geral', '<p class="suave">A carregar…</p>');
  let d, ios, perfil;
  try { carregar(true); [d, ios, perfil] = await Promise.all([lerParticipantes(), lerInstalacoesIos(), lerPerfil()]); }
  catch (e) { alvo.innerHTML = cartao('Visão geral', `<p class="erro">${esc(e.message)}</p><p class="suave">Se é a primeira vez, falta correr o ficheiro supabase-participantes.sql no Supabase.</p>`); return; }
  finally { carregar(false); }
  const diario = d.diario || [], hojeLinha = diario[diario.length - 1] || { aberturas: 0, dispositivos: 0 };
  const ult30 = diario.slice(-30), media = ult30.length ? Math.round(ult30.reduce((n, x) => n + x.aberturas, 0) / ult30.length) : 0;
  const vers = d.versoes || [], totV = vers.reduce((n, x) => n + Number(x.n), 0);
  const sem = (d.dia_hora || []).reduce((a, x) => { a[x.dow >= 6 ? 1 : 0] += Number(x.n); return a; }, [0, 0]);
  const medUteis = Math.round(sem[0] / 5), medFds = Math.round(sem[1] / 2);
  const total = totalInstalacoes(d, ios);
  const diffFds = medUteis ? Math.round(100 * (medFds - medUteis) / medUteis) : 0;
  const abrPorDisp = hojeLinha.dispositivos ? (hojeLinha.aberturas / hojeLinha.dispositivos).toLocaleString('pt-PT', { maximumFractionDigits: 1 }) : '—';
  const totFusos = (d.fusos || []).reduce((n, f) => n + Number(f.total), 0);
  const totPt = (d.fusos || []).filter(f => paisDoFuso(f.fuso) === 'Portugal').reduce((n, f) => n + Number(f.total), 0);
  alvo.innerHTML = (d.exemplo ? '<p class="aviso mau" style="margin:0 0 14px">Modo de teste: os números são de exemplo.</p>' : '') +
    `<div class="destaque-totais">
      <div class="destaque-card">
        <div class="etq">Total de instalações</div>
        <div class="valor">${total == null ? '—' : numero(total)}</div>
        <div class="sub">${ios ? `Android <b>${numero(d.dispositivos_total)}</b> + iPhone <b>${numero(ios.total)}</b>` : 'Falta o número do iPhone'}</div>
      </div>
      <div class="destaque-card">
        <div class="etq">Instalações Android</div>
        <div class="valor">${numero(d.dispositivos_total)}</div>
        <div class="sub"><b>+${numero(d.novos_hoje)}</b> hoje · <b>+${numero(d.novos_7d)}</b> em 7 dias · <b>+${numero(d.novos_30d)}</b> em 30 dias</div>
      </div>
      <div class="destaque-card">
        <div class="etq">Instalações iOS</div>
        <div class="valor">${ios ? numero(ios.total) : '—'}</div>
        <div class="sub">${ios ? `<b>+${numero(ios.novos_hoje)}</b> hoje · <b>+${numero(ios.novos_7d)}</b> em 7 dias · <b>+${numero(ios.novos_30d)}</b> em 30 dias` : 'Sem informação'}</div>
      </div>
      <div class="destaque-card">
        <div class="etq">Utilizadores registados</div>
        <div class="valor">${numero(d.contas)}</div>
        <div class="sub"><b>${pct(d.contas, total)}</b> das instalações · <b>${numero(d.contas_com_participacao)}</b> com participação</div>
      </div>
    </div>` +
    cartao('Quantos somos', `<p class="suave">No Android, contamos cada instalação da app pelo número aleatório que ela cria (não identifica a pessoa). Não dá para saber quem desinstalou: por isso falamos dos dispositivos que <b>já abriram</b> a app e dos que a abriram <b>recentemente</b>. No iPhone contamos as pessoas que entraram com a conta.</p>
      <div class="grelha">
        ${azulejo(numero(d.dispositivos_total), 'Android: já abriram a app')}
        ${azulejo(numero(d.ativos_30d), 'Android: ativos em 30 dias')}
        ${azulejo(numero(d.ativos_7d), 'Android: ativos em 7 dias')}
        ${azulejo(numero(d.novos_hoje), 'Android: novos hoje')}
        ${azulejo(numero(d.novos_7d), 'Android: novos em 7 dias')}
        ${azulejo(numero(d.novos_30d), 'Android: novos em 30 dias')}
        ${azulejo(numero(d.contas), 'Utilizadores registados')}
        ${azulejo(numero(d.contas_com_participacao), 'Com participação associada')}
        ${azulejo(perfil ? pct(perfil.ativas_30d, Number(d.ativos_30d) + Number(perfil.ios_ativas_30d)) : '—', 'Dos ativos em 30 dias, têm conta')}
      </div>`) +
    cartao('Indicadores derivados', `<p class="suave">Cruzamentos automáticos a partir dos dados já recolhidos.</p>
      <div class="grelha">
        ${azulejo(pct(d.ativos_30d, d.dispositivos_total), 'Retenção (ativos 30d / total)')}
        ${azulejo(pct(d.ativos_7d, d.ativos_30d), 'Recorrência semanal (7d / 30d)')}
        ${azulejo(pct(d.contas, total), 'Conversão em conta (total)')}
        ${azulejo(abrPorDisp, 'Aberturas / dispositivo hoje')}
        ${azulejo((diffFds >= 0 ? '+' : '') + diffFds + ' %', 'Fim de semana vs. dia útil (90d)')}
        ${azulejo(totFusos ? pct(totFusos - totPt, totFusos) : '—', 'Diáspora (fora de Portugal)')}
      </div>`) +
    cartao('Acessos à app', `<div style="margin-bottom:12px">${[30, 60, 120].map(n => `<button class="botao pequeno ${n === PART_DIAS ? 'principal' : ''}" data-dias-part="${n}">${n} dias</button>`).join(' ')}</div>
      <div class="grelha" style="margin-bottom:14px">
        ${azulejo(numero(hojeLinha.aberturas), 'Aberturas hoje')}
        ${azulejo(numero(hojeLinha.dispositivos), 'Dispositivos hoje')}
        ${azulejo(numero(media), 'Média diária (30 dias)')}
      </div>${diario.length ? serieDiaria(diario, PART_DIAS) : '<p class="suave">Ainda sem dados.</p>'}
      <p class="suave" style="margin-top:8px">Uma "abertura" conta quando alguém abre a app, no máximo uma vez de 30 em 30 minutos por dispositivo.</p>`) +
    cartao('Versões da app (ativos nos últimos 30 dias)', vers.length ? `<table class="tabela"><tr><th>Versão</th><th class="direita">Dispositivos</th><th></th></tr>
      ${vers.map(v => `<tr><td><b>${esc(v.versao)}</b></td><td class="direita">${numero(v.n)}</td><td style="width:45%"><div class="objetivo-barra" style="margin:0"><i style="width:${Math.round(100 * v.n / Math.max(1, totV))}%"></i></div></td></tr>`).join('')}</table>
      <p class="suave" style="margin-top:8px">Serve para saber quantas pessoas já têm a versão mais recente.</p>` : '<p class="suave">Ainda sem dados (a medição começa com a versão nova da app).</p>');
  $$('[data-dias-part]', alvo).forEach(b => b.addEventListener('click', () => { PART_DIAS = Number(b.dataset.diasPart); abaGeral(alvo); }));
}

let HORAS_PERIODO = 'semana';
let HORAS_MES = null;
let HORAS_DIA = '';
const NOMES_HORAS = { hoje: 'Hoje', ontem: 'Ontem', semana: 'Últimos 7 dias', mes: 'Últimos 30 dias', ano: 'Últimos 12 meses' };
async function abaHoras(alvo) {
  alvo.innerHTML = cartao('Horas de maior movimento', '<p class="suave">A carregar…</p>');
  const hoje = new Date(); hoje.setHours(12, 0, 0, 0);
  if (!HORAS_MES) HORAS_MES = new Date(hoje.getFullYear(), hoje.getMonth(), 1, 12);
  if (!HORAS_DIA) HORAS_DIA = diaISO(hoje);
  const iniMes = new Date(HORAS_MES), fimMes = new Date(HORAS_MES.getFullYear(), HORAS_MES.getMonth() + 1, 0, 12);
  const de30 = new Date(hoje); de30.setDate(de30.getDate() - 29);
  const deMapa = iniMes < de30 ? diaISO(iniMes) : diaISO(de30);
  let d, mapa;
  try {
    carregar(true);
    [d, mapa] = await Promise.all([
      lerParticipantes(),
      lerAcessosPeriodo(deMapa, diaISO(fimMes > hoje ? hoje : fimMes)).catch(() => ({}))
    ]);
  }
  catch (e) { alvo.innerHTML = cartao('Horas de maior movimento', `<p class="erro">${esc(e.message)}</p>`); return; }
  finally { carregar(false); }
  const vals = (HORAS_PERIODO === 'dia'
    ? (mapa[HORAS_DIA] || Array(24).fill(0))
    : ((d.horas || {})[HORAS_PERIODO] || Array(24).fill(0))).map(Number);
  const total = vals.reduce((a, b) => a + b, 0);
  const rank = vals.map((v, h) => ({ v, h })).sort((a, b) => b.v - a.v).slice(0, 5).filter(x => x.v > 0);
  const medalha = ['🥇', '🥈', '🥉', '4.º', '5.º'];
  const tituloPeriodo = HORAS_PERIODO === 'dia' ? dataDia(HORAS_DIA) : NOMES_HORAS[HORAS_PERIODO];
  alvo.innerHTML = (d.exemplo ? '<p class="aviso mau" style="margin:0 0 14px">Modo de teste: os números são de exemplo.</p>' : '') +
    cartao('Horas de maior movimento — ' + tituloPeriodo, `
      <p class="suave">A que horas as pessoas mais abrem a app (hora de Portugal). Podes escolher um período ou clicar num dia do calendário abaixo.</p>
      <div style="margin:10px 0 14px">${Object.keys(NOMES_HORAS).map(k => `<button class="botao pequeno ${k === HORAS_PERIODO ? 'principal' : ''}" data-horas="${k}">${esc(NOMES_HORAS[k])}</button>`).join(' ')}</div>
      <div style="margin-bottom:14px">${calendarioMesHtml(mapa, HORAS_MES, HORAS_PERIODO === 'dia' ? HORAS_DIA : '', {})}</div>
      ${total ? `<div class="graf-cal">${barrasHoras(vals)}</div>` : '<p class="suave">Ainda sem aberturas neste período/dia.</p>'}`) +
    (rank.length ? cartao('Ranking das horas (' + tituloPeriodo + ')', `<div class="linha-tempo">${rank.map((x, i) => `<div class="evento" style="grid-template-columns:44px 1fr auto;cursor:default">
        <span class="evento-hora">${medalha[i]}</span><span class="evento-txt"><b>${intervaloHora(x.h)}</b><span>${numero(x.v)} aberturas</span></span>
        <b>${Math.round(100 * x.v / total)} %</b></div>`).join('')}</div>
      <p style="margin:12px 0 0">💡 <b>Melhor altura para avisos:</b> ${intervaloHora(rank[0].h)}.</p>`) : '') +
    cartao('Ranking: Dia + Hora com mais movimento (últimos 30 dias)', rankingDiaHoraHtml(mapa, 15)) +
    cartao('Que dia da semana e a que hora (últimos 90 dias)', `${mapaCalor(d.dia_hora || [])}<p class="suave" style="margin-top:8px">Quanto mais vermelho, mais aberturas.</p>`);
  $$('[data-horas]', alvo).forEach(b => b.addEventListener('click', () => { HORAS_PERIODO = b.dataset.horas; abaHoras(alvo); }));
  $$('[data-cal]', alvo).forEach(b => b.addEventListener('click', () => { HORAS_DIA = b.dataset.cal; HORAS_PERIODO = 'dia'; abaHoras(alvo); }));
  $$('[data-mes]', alvo).forEach(b => b.addEventListener('click', () => {
    const n = Number(b.dataset.mes);
    HORAS_MES = n === 0 ? new Date(hoje.getFullYear(), hoje.getMonth(), 1, 12) : new Date(HORAS_MES.getFullYear(), HORAS_MES.getMonth() + n, 1, 12);
    HORAS_DIA = n === 0 ? diaISO(hoje) : diaISO(new Date(HORAS_MES.getFullYear(), HORAS_MES.getMonth(), 1, 12));
    abaHoras(alvo);
  }));
}

let IMPACTO_DIAS = 30;
async function abaImpacto(alvo) {
  alvo.innerHTML = cartao('Impacto', '<p class="suave">A carregar…</p>');
  let d, linhas, quiz = [], envios = {};
  try {
    carregar(true);
    [d, linhas] = await Promise.all([lerParticipantes(), CFG.modo === 'local' ? Promise.resolve(exemploEstatisticas(IMPACTO_DIAS)) : lerTodasEstatisticas(IMPACTO_DIAS)]);
    if (CFG.modo !== 'local') { try { [quiz, envios] = await Promise.all([lerQuizPublico(), lerQuizEnvio().then(x => (x && x.envios) || {})]); } catch (e) { /* sem quiz */ } }
  } catch (e) { alvo.innerHTML = cartao('Impacto', `<p class="erro">${esc(e.message)}</p>`); return; }
  finally { carregar(false); }
  linhas = linhas.filter(l => !USO_APP.test(l.peca));
  const nomes = {}, tipos = {};
  Object.keys(TIPOS).forEach(t => (ler(t) || []).forEach(x => { nomes[x.id] = TIPOS[t].titulo(x) || '(sem título)'; tipos[x.id] = { notificacoes: 'Aviso', destaques: 'Destaque', anuncios: 'Anúncio', publicacoes: 'Publicação', noticias: 'Notícia' }[t] || t; }));
  nomes.patreon = 'Patreon (barra por cima do menu)'; tipos.patreon = 'Patreon';
  (quiz || []).forEach(q => { nomes['quiz:' + q.id] = q.pergunta; tipos['quiz:' + q.id] = 'Quiz'; });
  const diretoIds = [...new Set(linhas.map(l => l.peca).filter(id => id.startsWith('direto:')).map(id => id.slice(7)))];
  const titulosDiretos = typeof resolverTitulosVideos === 'function' ? await resolverTitulosVideos(diretoIds) : {};
  const pecas = [...new Set(linhas.map(l => l.peca))].map(id => {
    const s = somar(linhas, id), quizP = id.startsWith('quiz:'), diretoP = id.startsWith('direto:');
    const dirId = diretoP ? id.slice(7) : '';
    return { id, s, nome: nomes[id] || (diretoP ? (titulosDiretos[dirId] || ('Direto ' + dirId)) : id), tipo: tipos[id] || (diretoP ? 'Direto' : quizP ? 'Quiz' : 'Outro'), quiz: quizP, direto: diretoP };
  }).sort((a, b) => b.s.imp - a.s.imp);

  // Efeito nas aberturas: dia do evento contra a média dos 7 dias anteriores.
  const ab = {}; (d.diario || []).forEach(x => { ab[String(x.dia).slice(0, 10)] = Number(x.aberturas); });
  const efeito = dia => {
    const base = []; for (let i = 1; i <= 7; i++) { const t = new Date(dia + 'T12:00:00'); t.setDate(t.getDate() - i); const v = ab[diaISO(t)]; if (v != null) base.push(v); }
    if (base.length < 3 || ab[dia] == null) return null;
    const media = base.reduce((a, b) => a + b, 0) / base.length;
    return media ? Math.round(100 * (ab[dia] - media) / media) : null;
  };
  const eventos = [];
  const dia10 = v => (v ? String(v).slice(0, 10) : '');
  [['notificacoes', 'Aviso'], ['noticias', 'Notícia'], ['destaques', 'Destaque'], ['publicacoes', 'Publicação'], ['anuncios', 'Anúncio']].forEach(([t, nome]) =>
    (ler(t) || []).filter(x => x.estado === 'publicado' && x.ativo !== false).forEach(x => {
      const dia = dia10(x.de) || dia10(x.criado);
      if (dia && ab[dia] != null) eventos.push({ dia, tipo: nome, texto: TIPOS[t].titulo(x) || '(sem título)' });
    }));
  Object.entries(envios).forEach(([id, q]) => { const dia = dia10(q), p = (quiz || []).find(x => String(x.id) === String(id)); if (p && ab[dia] != null && new Date(q) < new Date()) eventos.push({ dia, tipo: 'Quiz', texto: p.pergunta }); });
  pecas.filter(p => p.direto).forEach(p => { const primeiro = linhas.filter(l => l.peca === p.id).map(l => String(l.dia).slice(0, 10)).sort()[0]; if (primeiro && ab[primeiro] != null) eventos.push({ dia: primeiro, tipo: 'Direto', texto: p.nome }); });
  eventos.sort((a, b) => b.dia.localeCompare(a.dia));
  const chip = p => p == null ? '<span class="pilula">—</span>' : `<span class="pilula ${p >= 15 ? 'ok' : p <= -15 ? 'mau' : ''}">${p > 0 ? '+' : ''}${p} %</span>`;

  alvo.innerHTML = (d.exemplo ? '<p class="aviso mau" style="margin:0 0 14px">Modo de teste: os números são de exemplo.</p>' : '') +
    cartao('O que foi visto e tocado', `<p class="suave">Quantas vezes cada peça foi vista, por quantas pessoas e quantas vezes foi tocada (ou, no quiz, respondida). Os anúncios, destaques e avisos já eram medidos; o quiz e os diretos passam a ser medidos com a versão nova da app.</p>
      <div style="margin:10px 0 14px">${[7, 30, 90].map(n => `<button class="botao pequeno ${n === IMPACTO_DIAS ? 'principal' : ''}" data-impacto="${n}">${n} dias</button>`).join(' ')}</div>
      <div class="tabela-rolar"><table class="tabela tabela-numeros"><tr><th>Peça</th><th>Tipo</th><th class="direita">Visualizações</th><th class="direita">Pessoas</th><th class="direita">${'Cliques / respostas'}</th><th class="direita">Taxa</th></tr>
      ${pecas.map(p => `<tr><td><b>${esc(String(p.nome).slice(0, 90))}</b></td><td><span class="pilula">${esc(p.tipo)}</span></td><td class="direita">${numero(p.s.imp)}</td><td class="direita">${numero(p.s.alc)}</td>
        <td class="direita">${numero(p.s.cli)}</td><td class="direita">${pct(p.s.cli, p.s.imp)}</td></tr>`).join('') || '<tr><td colspan="6"><p class="suave">Ainda não há peças medidas neste período.</p></td></tr>'}
      </table></div>`) +
    cartao('Efeito nos acessos à app', `<p class="suave">Compara as aberturas da app no dia de cada aviso, notícia, destaque, quiz ou direto com a média dos 7 dias anteriores. Um valor alto ajuda a perceber o que mexe com as pessoas, mas não prova a causa: um jogo nesse dia também faz subir.</p>
      ${eventos.length ? `<div class="linha-tempo">${eventos.slice(0, 40).map(e => `<div class="evento" style="grid-template-columns:78px 1fr auto;cursor:default">
        <span class="evento-hora" style="font-size:.8rem">${esc(dataDia(e.dia))}</span><span class="evento-txt"><b>${esc(String(e.texto).slice(0, 90))}</b><span>${esc(e.tipo)} · ${numero(ab[e.dia])} aberturas nesse dia</span></span>${chip(efeito(e.dia))}</div>`).join('')}</div>`
        : '<p class="suave">Ainda não há eventos com dados suficientes (a medição começa com a versão nova da app).</p>'}`);
  $$('[data-impacto]', alvo).forEach(b => b.addEventListener('click', () => { IMPACTO_DIAS = Number(b.dataset.impacto); abaImpacto(alvo); }));
}

/* ---------------------------- Utilizadores: retrato geral de quem tem conta ---------------------------- */
const PERFIL_EXEMPLO = {
  instal: { total: 1840, uma_vez: 240, media: 31.4, ultima: [['Nos últimos 7 dias', 910], ['Há 7 a 29 dias', 410], ['Há 30 a 89 dias', 330], ['Há 90 dias ou mais', 190]].map(([nome, n]) => ({ nome, n })),
    frequencia: [['1 a 3 dias', 380], ['4 a 10 dias', 420], ['11 a 20 dias', 310], ['21 a 30 dias', 210]].map(([nome, n]) => ({ nome, n })),
    meses: [0, 0, 0, 0, 0, 0, 0, 0, 0, 420, 760, 660].map((n, i) => { const m = new Date(); m.setDate(1); m.setMonth(m.getMonth() - 11 + i); return { mes: diaISOmes(m), android: n, ficaram: Math.round(n * .7), ios: i === 11 ? 87 : 0 }; }) },
  contas: 118, com_data: 96, com_local: 81, com_pais: 109, socios: 44, ativas_7d: 61, ativas_30d: 88, novas_7d: 6, novas_30d: 21, ios: 27, ios_ativas_30d: 25,
  frequencia: [['Não abriram', 30], ['1 a 3 dias', 24], ['4 a 10 dias', 28], ['11 a 20 dias', 21], ['21 a 30 dias', 15]].map(([nome, n]) => ({ nome, n })),
  meses: [2, 4, 3, 6, 5, 8, 9, 12, 11, 16, 21, 21].map((n, i) => { const m = new Date(); m.setDate(1); m.setMonth(m.getMonth() - 11 + i); return { mes: diaISOmes(m), n }; }),
  paises: [{ pais: 'Portugal', n: 71, ativas: 55, socios: 33, idade: 42.1 }, { pais: 'Suíça', n: 19, ativas: 15, socios: 6, idade: 39.5 }, { pais: 'França', n: 13, ativas: 9, socios: 4, idade: 44 }, { pais: 'Não indicado', n: 9, ativas: 4, socios: 0, idade: null }, { pais: 'Reino Unido', n: 6, ativas: 5, socios: 1, idade: 33.2 }],
  locais: [{ localidade: 'Leiria', pais: 'Portugal', n: 12, ativas: 10, idade: 40.2 }, { localidade: 'Lisboa', pais: 'Portugal', n: 11, ativas: 9, idade: 38 }, { localidade: 'Genebra', pais: 'Suíça', n: 9, ativas: 7, idade: null }],
  idade_pais: [['18 a 24', 'Portugal', 7], ['18 a 24', 'Suíça', 4], ['35 a 44', 'Portugal', 19], ['35 a 44', 'França', 8], ['65 ou mais', 'Portugal', 4], ['Sem data', 'Portugal', 12]].map(([faixa, pais, n]) => ({ faixa, pais, n })),
  idades_perfil: [['Menos de 18', 4, 3, 1, 2], ['18 a 24', 11, 9, 3, 5], ['25 a 34', 22, 18, 9, 7], ['35 a 44', 27, 22, 12, 6], ['45 a 54', 19, 15, 10, 4], ['55 a 64', 9, 7, 5, 2], ['65 ou mais', 4, 3, 3, 0], ['Sem data', 22, 11, 1, 1]].map(([faixa, n, ativas, socios, ios]) => ({ faixa, n, ativas, socios, ios })),
  atividades: [['Fizeram previsões no Jogo dos Adeptos', 64], ['Responderam ao quiz', 71], ['Votaram no MVP', 58], ['Votaram em sondagens', 49], ['Estão numa liga privada', 22], ['Marcaram jogos a que foram', 31], ['Marcaram Casas do Benfica', 17]].map(([nome, n]) => ({ nome, n }))
};
function diaISOmes(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
let PERFIL_CACHE = null;
/** Totais de quem tem conta. Sem resposta (SQL por correr) devolve null e o resto da página continua. */
async function lerPerfil() {
  if (PERFIL_CACHE && Date.now() - PERFIL_CACHE.em < 60000) return PERFIL_CACHE.d;
  const d = CFG.modo === 'local' || !CFG.token ? PERFIL_EXEMPLO : await rpcAdmin('bi_admin_perfil').catch(() => null);
  if (d) PERFIL_CACHE = { d, em: Date.now() };
  return d;
}
/** Android (telemóveis) + iPhone (contas). Sem um dos números, não inventa um total. */
const totalInstalacoes = (part, ios) => (part && ios ? Number(part.dispositivos_total) + Number(ios.total) : null);

/** Barras deitadas: nome, barra, número e percentagem. */
function barrasLista(linhas, total) {
  const max = Math.max(1, ...linhas.map(l => Number(l.n)));
  return `<div style="display:flex;flex-direction:column;gap:9px">${linhas.map(l => `<div style="display:grid;grid-template-columns:minmax(90px,34%) 1fr 92px;align-items:center;gap:10px;font-size:13px">
    <span><b>${esc(l.nome)}</b></span><div class="objetivo-barra" style="margin:0"><i style="width:${Number(l.n) ? Math.max(2, Math.round(100 * l.n / max)) : 0}%"></i></div>
    <span class="direita"><b>${numero(l.n)}</b> <span class="mini">${total ? Math.round(100 * l.n / total) + ' %' : ''}</span></span></div>`).join('')}</div>`;
}

const semSqlPerfil = '<p class="suave">Estes dados aparecem depois de correres o ficheiro <b>supabase-estatisticas-utilizadores.sql</b> no Supabase (uma vez).</p>';
async function abaPerfil(alvo) {
  alvo.innerHTML = cartao('Utilizadores', '<p class="suave">A carregar…</p>');
  let d;
  try { carregar(true); d = await lerPerfil(); } finally { carregar(false); }
  if (!d) { alvo.innerHTML = cartao('Utilizadores', semSqlPerfil); return; }
  const n1 = v => (v == null ? '—' : String(v).replace('.', ','));
  const mes = m => new Date(m + '-15T12:00:00').toLocaleDateString('pt-PT', { month: 'short', year: '2-digit' });
  const paises = (d.paises || []), topo = paises.filter(p => p.pais !== 'Não indicado').slice(0, 5).map(p => p.pais);
  const faixas = (d.idades_perfil || []), cruz = {};
  (d.idade_pais || []).forEach(x => { const k = topo.find(t => semAcento(t) === semAcento(x.pais)) || 'Outros'; const c = cruz[x.faixa] = cruz[x.faixa] || {}; c[k] = (c[k] || 0) + Number(x.n); });
  const colunas = topo.concat('Outros'), meses = d.meses || [];
  alvo.innerHTML = (CFG.modo === 'local' ? '<p class="aviso mau" style="margin:0 0 14px">Modo de teste: os números são de exemplo.</p>' : '') +
    cartao('Quem tem conta', `<div class="grelha">
        ${azulejo(numero(d.contas), 'Utilizadores registados')}
        ${azulejo(numero(d.ativas_30d), 'Abriram a app nos últimos 30 dias')}
        ${azulejo(numero(d.ativas_7d), 'Abriram a app nos últimos 7 dias')}
        ${azulejo(numero(d.novas_30d), 'Contas novas em 30 dias')}
        ${azulejo(numero(d.novas_7d), 'Contas novas em 7 dias')}
        ${azulejo(numero(d.ios), 'Usam a app no iPhone')}
        ${azulejo(numero(d.socios), 'Indicaram ser sócios')}
      </div>
      <p class="suave" style="margin-top:8px">"Abriram a app" só conta quem deixou associar a participação à conta.</p>`) +
    cartao('Idades', barrasLista(faixas.map(f => ({ nome: f.faixa, n: f.n })), d.contas)) +
    cartao('Países', barrasLista(paises.slice(0, 12).map(p => ({ nome: p.pais, n: p.n })), d.contas)) +
    cartao('Contas novas por mês', meses.length ? barrasSvg(meses.map(m => Number(m.n)), meses.map(m => mes(m.mes)), '#2fbf71') +
      `<div class="tabela-rolar" style="margin-top:10px"><table class="tabela tabela-numeros"><tr>${meses.map(m => `<th class="direita">${esc(mes(m.mes))}</th>`).join('')}</tr><tr>${meses.map(m => `<td class="direita"><b>${numero(m.n)}</b></td>`).join('')}</tr></table></div>` : '<p class="suave">Sem dados.</p>') +
    cartao('O que fazem na app', `<p class="suave" style="margin-top:0">Quantas pessoas com conta já fizeram cada coisa, pelo menos uma vez.</p>${barrasLista((d.atividades || []).slice().sort((a, b) => b.n - a.n), d.contas)}`) +
    cartao('Quantos dias abriram a app (últimos 30)', barrasLista(d.frequencia || [], d.contas)) +
    cartao('Idade e país', `<div class="tabela-rolar"><table class="tabela tabela-numeros"><tr><th>Idade</th>${colunas.map(c => `<th class="direita">${esc(c)}</th>`).join('')}</tr>
      ${faixas.map(f => `<tr><td><b>${esc(f.faixa)}</b></td>${colunas.map(c => `<td class="direita">${numero((cruz[f.faixa] || {})[c])}</td>`).join('')}</tr>`).join('')}</table></div>`) +
    cartao('Idade em detalhe', `<div class="tabela-rolar"><table class="tabela tabela-numeros"><tr><th>Idade</th><th class="direita">Contas</th><th class="direita">Ativas (30 dias)</th><th class="direita">Sócios</th><th class="direita">No iPhone</th></tr>
      ${faixas.map(f => `<tr><td><b>${esc(f.faixa)}</b></td><td class="direita">${numero(f.n)}</td><td class="direita">${numero(f.ativas)}</td><td class="direita">${numero(f.socios)}</td><td class="direita">${numero(f.ios)}</td></tr>`).join('')}</table></div>`) +
    cartao('Países em detalhe', `<div class="tabela-rolar"><table class="tabela tabela-numeros"><tr><th>País</th><th class="direita">Contas</th><th class="direita">Ativas (30 dias)</th><th class="direita">Sócios</th><th class="direita">Idade média</th></tr>
      ${paises.map(p => `<tr><td><b>${esc(p.pais)}</b></td><td class="direita">${numero(p.n)}</td><td class="direita">${numero(p.ativas)}</td><td class="direita">${numero(p.socios)}</td><td class="direita">${n1(p.idade)}</td></tr>`).join('')}</table></div>`) +
    cartao('Localidades', (d.locais || []).length ? `<div class="tabela-rolar"><table class="tabela tabela-numeros"><tr><th>#</th><th>Localidade</th><th>País</th><th class="direita">Contas</th><th class="direita">Ativas (30 dias)</th><th class="direita">Idade média</th></tr>
      ${d.locais.map((l, i) => `<tr><td>${i + 1}</td><td><b>${esc(l.localidade)}</b></td><td>${esc(l.pais)}</td><td class="direita">${numero(l.n)}</td><td class="direita">${numero(l.ativas)}</td><td class="direita">${n1(l.idade)}</td></tr>`).join('')}</table></div>` : '<p class="suave">Ainda ninguém indicou a localidade.</p>') +
    cartao('O que as pessoas preencheram', barrasLista([{ nome: 'País', n: d.com_pais }, { nome: 'Data de nascimento', n: d.com_data }, { nome: 'Localidade', n: d.com_local }, { nome: 'Ano de sócio', n: d.socios }], d.contas) +
      '<p class="suave" style="margin:10px 0 0">São campos opcionais: as idades e os locais só contam quem os preencheu.</p>');
}

async function abaFidelidade(alvo) {
  alvo.innerHTML = cartao('Quem fica', '<p class="suave">A carregar…</p>');
  let p;
  try { carregar(true); p = await lerPerfil(); } finally { carregar(false); }
  const d = p && p.instal;
  if (!d) { alvo.innerHTML = cartao('Quem fica', semSqlPerfil); return; }
  const mes = m => new Date(m + '-15T12:00:00').toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
  const ativos = (d.frequencia || []).reduce((n, x) => n + Number(x.n), 0), meses = (d.meses || []).filter(m => m.android || m.ios).reverse();
  alvo.innerHTML = (CFG.modo === 'local' ? '<p class="aviso mau" style="margin:0 0 14px">Modo de teste: os números são de exemplo.</p>' : '') +
    cartao('Quem instala continua a usar?', `<div class="grelha">
        ${azulejo(pct(d.ultima[0].n, d.total), 'Abriram a app esta semana')}
        ${azulejo(pct(d.uma_vez, d.total), 'Só abriram a app uma vez')}
        ${azulejo(d.media == null ? '—' : String(d.media).replace('.', ','), 'Aberturas por instalação (média)')}
      </div><p class="suave" style="margin-top:8px">Este quadro é só do Android. No iPhone sabemos apenas quem entrou com a conta.</p>`) +
    cartao('Última vez que abriram a app (Android)', barrasLista(d.ultima, d.total) + '<p class="suave" style="margin:10px 0 0">Quem está há muito tempo sem abrir pode já ter desinstalado.</p>') +
    cartao('Quantos dias usaram a app nos últimos 30 (Android)', barrasLista(d.frequencia, ativos)) +
    cartao('Instalações novas por mês', meses.length ? `<div class="tabela-rolar"><table class="tabela tabela-numeros"><tr><th>Mês</th><th class="direita">Android</th><th class="direita">iPhone</th><th class="direita">Total</th><th class="direita">Android: ainda usam</th></tr>
      ${meses.map(m => `<tr><td><b>${esc(mes(m.mes))}</b></td><td class="direita">${numero(m.android)}</td><td class="direita">${numero(m.ios)}</td><td class="direita"><b>${numero(m.android + m.ios)}</b></td><td class="direita">${pct(m.ficaram, m.android)}</td></tr>`).join('')}</table></div>
      <p class="suave" style="margin:10px 0 0">"Ainda usam" são os que abriram a app nos últimos 30 dias. O primeiro mês de cada coluna inclui quem já tinha a app quando a contagem começou.</p>` : '<p class="suave">Sem dados.</p>');
}

/** Duas linhas por hora do dia: dias com direto e dias iguais sem direto. */
function linhasHoras(a, b) {
  const W = 640, H = 170, max = Math.max(1, ...a, ...b), x = h => 8 + h * (W - 16) / 23, y = v => H - 8 - v / max * (H - 28);
  const pts = v => v.map((n, h) => `${x(h).toFixed(1)},${y(n).toFixed(1)}`).join(' ');
  return `<div style="display:flex;gap:18px;flex-wrap:wrap;font-size:13px;margin-bottom:8px"><span><b style="color:#ff3b4f">━</b> Dias com direto</span><span><b style="color:#9aa4b2">┅</b> Dias sem direto</span></div>
    <svg viewBox="0 0 ${W} ${H + 18}" style="width:100%;height:auto;display:block">
    <polyline points="${pts(b)}" fill="none" stroke="#9aa4b2" stroke-width="2.2" stroke-dasharray="6 5" stroke-linejoin="round"/>
    <polyline points="${pts(a)}" fill="none" stroke="#ff3b4f" stroke-width="2.6" stroke-linejoin="round"/>
    ${a.map((v, h) => `<rect x="${(x(h) - 13).toFixed(1)}" y="0" width="26" height="${H}" fill="transparent"><title>${h}h: ${numero(Math.round(v))} com direto, ${numero(Math.round(b[h]))} sem direto</title></rect>${h % 3 === 0 ? `<text x="${x(h).toFixed(1)}" y="${H + 14}" fill="#9aa4b2" font-size="11" text-anchor="middle">${h}h</text>` : ''}`).join('')}</svg>`;
}
/** Compara cada dia de direto com os dias sem direto do mesmo dia da semana. [mapa] = dia → 24 horas; [dias] = dias com direto. */
function efeitoDosDiretos(mapa, dias, hoje) {
  const soma = v => v.reduce((a, b) => a + b, 0), dow = k => new Date(k + 'T12:00:00').getDay();
  const media = l => Array.from({ length: 24 }, (_, h) => l.reduce((n, v) => n + v[h], 0) / l.length);
  const sem = {}; Object.keys(mapa).filter(k => !dias.has(k) && k !== hoje).forEach(k => (sem[dow(k)] = sem[dow(k)] || []).push(mapa[k]));
  const porDia = {};
  [...dias].filter(k => mapa[k] && k !== hoje && sem[dow(k)]).forEach(k => {
    const base = media(sem[dow(k)]), dif = mapa[k].map((v, h) => v - base[h]), pico = dif.indexOf(Math.max(...dif)), b = soma(base);
    porDia[k] = { real: mapa[k], base, pct: b ? Math.round(100 * (soma(mapa[k]) - b) / b) : null, hora: dif[pico] > 0 ? pico : null, mais: Math.round(dif[pico]) };
  });
  const l = Object.values(porDia); if (!l.length) return { porDia, n: 0 };
  const com = media(l.map(x => x.real)), base = media(l.map(x => x.base)), dif = com.map((v, h) => v - base[h]);
  return { porDia, n: l.length, com, base, totalCom: soma(com), totalSem: soma(base), hora: dif.indexOf(Math.max(...dif)) };
}

/* ---------------------------- Idades e aniversários ---------------------------- */
function exemploIdades() {
  const hoje = new Date();
  const dia = n => { const d = new Date(hoje); d.setDate(d.getDate() + n); return diaISO(d); };
  return {
    exemplo: true, com_data: 96, sem_data: 22, idade_media: 41.3, mais_novo: 14, mais_velho: 79,
    faixas: [
      { faixa: 'Menos de 18', contas: 4, participacoes: 31, jogos: 22, acertos: 4, quiz: 18, quiz_certas: 9, dias_ativos: 60 },
      { faixa: '18 a 24', contas: 11, participacoes: 120, jogos: 88, acertos: 12, quiz: 61, quiz_certas: 33, dias_ativos: 190 },
      { faixa: '25 a 34', contas: 22, participacoes: 310, jogos: 205, acertos: 31, quiz: 140, quiz_certas: 84, dias_ativos: 410 },
      { faixa: '35 a 44', contas: 27, participacoes: 402, jogos: 260, acertos: 41, quiz: 190, quiz_certas: 120, dias_ativos: 520 },
      { faixa: '45 a 54', contas: 19, participacoes: 266, jogos: 170, acertos: 30, quiz: 120, quiz_certas: 80, dias_ativos: 330 },
      { faixa: '55 a 64', contas: 9, participacoes: 98, jogos: 60, acertos: 11, quiz: 50, quiz_certas: 36, dias_ativos: 140 },
      { faixa: '65 ou mais', contas: 4, participacoes: 44, jogos: 25, acertos: 6, quiz: 22, quiz_certas: 17, dias_ativos: 70 }],
    aniversarios: [{ nome: 'Zé do Mocho', dia: dia(0), idade: 46, dias_ate: 0 }, { nome: 'Rita', dia: dia(3), idade: 31, dias_ate: 3 },
      { nome: 'Aguia75', dia: dia(12), idade: 28, dias_ate: 12 }, { nome: 'Manel', dia: dia(26), idade: 63, dias_ate: 26 }]
  };
}

/** Quantos parabéns o servidor enviou para iPhones este ano. Sem resposta, a página mostra-se na mesma. */
async function lerParabensIos() {
  try {
    const cab = { 'Content-Type': 'application/json' };
    if (CFG.modo === 'email') cab['Authorization'] = 'Bearer ' + CFG.token;
    const r = await fetch('https://ios.benficaindependente.app/api/push/agora', { method: 'POST', headers: cab, body: JSON.stringify({ gh: CFG.token, tipo: 'parabens' }), signal: AbortSignal.timeout(6000) });
    const j = r.ok ? await r.json() : null;
    return j && j.ano ? j : null;
  } catch (e) { return null; }
}

async function abaIdades(alvo) {
  alvo.innerHTML = cartao('Idades e aniversários', '<p class="suave">A carregar…</p>');
  let d, ios = null;
  try { carregar(true); [d, ios] = CFG.modo === 'local' || !CFG.token ? [exemploIdades(), { ano: 2026, total: 3 }] : await Promise.all([rpcAdmin('bi_admin_idades'), lerParabensIos()]); }
  catch (e) { alvo.innerHTML = cartao('Idades e aniversários', `<p class="erro">${esc(e.message)}</p><p class="suave">Se é a primeira vez, falta correr o ficheiro supabase-ranking.sql no Supabase.</p>`); return; }
  finally { carregar(false); }
  const faixas = d.faixas || [], totalContas = faixas.reduce((n, f) => n + Number(f.contas), 0) || 1;
  const hoje = (d.aniversarios || []).filter(a => a.dias_ate === 0), proximos = (d.aniversarios || []).filter(a => a.dias_ate > 0);
  const sociosAnt = (d.socios_antiguidade || []).filter(s => Number(s.contas) > 0).sort((a, b) => Number(a.anos) - Number(b.anos));
  const totalSociosAnt = sociosAnt.reduce((n, s) => n + Number(s.contas), 0);
  const maxSociosAnt = Math.max(1, ...sociosAnt.map(s => Number(s.contas)));
  const mediaSociosAnt = totalSociosAnt ? (sociosAnt.reduce((n, s) => n + Number(s.anos) * Number(s.contas), 0) / totalSociosAnt).toLocaleString('pt-PT', { maximumFractionDigits: 1 }) : '—';
  const sociosHtml = sociosAnt.length ? `
    <div class="grelha" style="margin-bottom:14px">
      ${azulejo(numero(totalSociosAnt), 'Sócios com ano indicado')}
      ${azulejo(mediaSociosAnt, 'Antiguidade média (anos)')}
      ${azulejo(numero(sociosAnt[0].anos) + ' ano(s)', 'Menor antiguidade')}
      ${azulejo(numero(sociosAnt[sociosAnt.length - 1].anos) + ' ano(s)', 'Maior antiguidade')}
    </div>
    <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px">
      ${sociosAnt.map(s => {
        const anosTxt = Number(s.anos) === 0 ? 'Menos de 1 ano (este ano)' : `${s.anos} ${Number(s.anos) === 1 ? 'ano' : 'anos'}`;
        const w = Math.max(4, Math.round(100 * Number(s.contas) / maxSociosAnt));
        return `<div style="display:grid;grid-template-columns:150px 1fr 70px;align-items:center;gap:10px;font-size:13px">
          <span><b>${esc(anosTxt)}</b></span>
          <div class="objetivo-barra" style="margin:0"><i style="width:${w}%"></i></div>
          <span class="direita"><b>${numero(s.contas)}</b> <span class="mini">(${pct(s.contas, totalSociosAnt)})</span></span>
        </div>`;
      }).join('')}
    </div>
    <div class="tabela-rolar"><table class="tabela tabela-numeros">
      <tr><th>Antiguidade de sócio</th><th class="direita">Sócios</th><th class="direita">% dos sócios</th></tr>
      ${sociosAnt.map(s => `<tr><td><b>${Number(s.anos) === 0 ? 'Este ano (0 anos)' : `${s.anos} ${Number(s.anos) === 1 ? 'ano' : 'anos'}`}</b></td><td class="direita">${numero(s.contas)}</td><td class="direita">${pct(s.contas, totalSociosAnt)}</td></tr>`).join('')}
    </table></div>` : '<p class="suave">Ainda ninguém indicou o ano de inscrição como sócio no perfil. Assim que alguém indicar, aparece aqui automaticamente.</p>';
  alvo.innerHTML = (d.exemplo ? '<p class="aviso mau" style="margin:0 0 14px">Modo de teste: os números são de exemplo.</p>' : '') +
    cartao('Quantos anos têm os nossos adeptos', `<p class="suave">Só entram as contas que escreveram a data de nascimento (é opcional). As participações e acertos são desta época.</p>
      <div class="grelha">
        ${azulejo(numero(d.com_data), 'Contas com data de nascimento')}
        ${azulejo(numero(d.sem_data), 'Contas sem data')}
        ${azulejo(d.idade_media != null ? String(d.idade_media).replace('.', ',') : '—', 'Idade média')}
        ${azulejo(d.mais_novo != null ? numero(d.mais_novo) : '—', 'Mais novo (anos)')}
        ${azulejo(d.mais_velho != null ? numero(d.mais_velho) : '—', 'Mais velho (anos)')}
      </div>`) +
    cartao('Gráfico das idades', faixas.length ? barrasLista(faixas.map(f => ({ nome: f.faixa, n: f.contas })), totalContas) : '<p class="suave">Ainda ninguém escreveu a data de nascimento.</p>') +
    cartao('Tabela por idade', `<div class="tabela-rolar"><table class="tabela tabela-numeros">
      <tr><th>Idade</th><th class="direita">Contas</th><th class="direita">% das contas</th><th class="direita">Participações / conta</th><th class="direita">Prognósticos certos</th><th class="direita">Quiz certo</th><th class="direita">Dias ativos / conta</th></tr>
      ${faixas.map(f => `<tr><td><b>${esc(f.faixa)}</b></td><td class="direita">${numero(f.contas)}</td><td class="direita">${pct(f.contas, totalContas)}</td>
        <td class="direita">${(f.participacoes / Math.max(1, f.contas)).toLocaleString('pt-PT', { maximumFractionDigits: 1 })}</td>
        <td class="direita">${pct(f.acertos, f.jogos)} <span class="mini">(${numero(f.acertos)}/${numero(f.jogos)})</span></td>
        <td class="direita">${pct(f.quiz_certas, f.quiz)} <span class="mini">(${numero(f.quiz_certas)}/${numero(f.quiz)})</span></td>
        <td class="direita">${(f.dias_ativos / Math.max(1, f.contas)).toLocaleString('pt-PT', { maximumFractionDigits: 1 })}</td></tr>`).join('')
        || '<tr><td colspan="7"><p class="suave">Ainda ninguém escreveu a data de nascimento.</p></td></tr>'}
    </table></div>`) +
    cartao('Aniversários', `${hoje.length ? `<p style="margin:0 0 12px">🎂 <b>Faz anos hoje:</b> ${hoje.map(a => `${esc(a.nome)} (${a.idade} anos)`).join(', ')}.</p>` : ''}
      <p class="suave">Quem tem conta e escreveu a data recebe sozinho uma mensagem de parabéns da equipa do Benfica Independente: no Android <b>às 00h01</b>, sem som; no iPhone <b>às 9h</b>, se tiver os alertas ligados.${ios ? ` Parabéns enviados para iPhone em ${ios.ano}: <b>${numero(ios.total)}</b>. No Android é o telemóvel que os cria, por isso não dá para contar.` : ''} Aqui vês quem faz anos nos próximos 30 dias, se quiseres juntar uma publicação ou um aviso.</p>
      <div class="tabela-rolar"><table class="tabela"><tr><th>Dia</th><th>Aparece como</th><th class="direita">Idade que faz</th><th class="direita">Faltam</th></tr>
      ${(d.aniversarios || []).map(a => `<tr><td>${esc(dataDia(a.dia))}</td><td><b>${esc(a.nome)}</b></td><td class="direita">${numero(a.idade)}</td><td class="direita">${a.dias_ate === 0 ? '<span class="pilula ok">Hoje 🎂</span>' : a.dias_ate + (a.dias_ate === 1 ? ' dia' : ' dias')}</td></tr>`).join('')
        || '<tr><td colspan="4"><p class="suave">Ninguém faz anos nos próximos 30 dias.</p></td></tr>'}</table></div>`) +
    cartao('A mensagem que cada pessoa recebe', `<div class="mensagem" style="margin:0"><div class="mensagem-topo"><strong>🎂 Parabéns, João!</strong><span class="quando">00h01</span></div>
      <div>Hoje o dia é todo teu e, aqui no Benfica Independente, ninguém se esquece! Fazes 35 anos e ficamos mesmo contentes por te termos desse lado. Um abraço grande de toda a nossa equipa, e que venham muitas alegrias vermelhas. 🦅❤️</div></div>
      <p class="suave" style="margin-top:10px">Há quatro textos diferentes, que se alternam de ano para ano, sempre com o nome e a idade da pessoa. O nome e a idade ficam sempre no telemóvel.</p>`) +
    cartao('Antiguidade de sócios (anos de sócio)', `<p class="suave">Mostra apenas as antiguidades que existem nas contas registadas, de forma automática.</p>${sociosHtml}`);
}

/* ---------------------------- Evolução: gráficos ao longo do tempo ---------------------------- */
function linhaSvg(vals, rot, cor) {
  const W = 640, H = 150, n = vals.length, max = Math.max(1, ...vals), min = Math.min(...vals, 0);
  const x = i => (n === 1 ? W / 2 : i * (W - 8) / (n - 1) + 4), y = v => H - 8 - (v - min) / Math.max(1, max - min) * (H - 24);
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const hover = vals.map((v, i) => `<rect x="${(x(i) - (W / n) / 2).toFixed(1)}" y="0" width="${(W / n).toFixed(1)}" height="${H}" fill="transparent"><title>${esc(rot[i])}: ${numero(Math.round(v * 10) / 10)}</title></rect>`).join('');
  return `<svg viewBox="0 0 ${W} ${H + 18}" style="width:100%;height:auto;display:block">
    <polygon points="${x(0)},${H - 8} ${pts} ${x(n - 1)},${H - 8}" fill="${cor}" opacity=".16"/>
    <polyline points="${pts}" fill="none" stroke="${cor}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>${hover}
    <text x="0" y="${H + 14}" fill="#9aa4b2" font-size="11">${esc(rot[0])}</text><text x="${W}" y="${H + 14}" fill="#9aa4b2" font-size="11" text-anchor="end">${esc(rot[n - 1])}</text>
    <text x="${W}" y="12" fill="#9aa4b2" font-size="11" text-anchor="end">máx. ${numero(Math.round(max))}</text></svg>`;
}
function barrasSvg(vals, rot, cor) {
  const W = 640, H = 150, n = vals.length, max = Math.max(1, ...vals), bw = W / n;
  return `<svg viewBox="0 0 ${W} ${H + 18}" style="width:100%;height:auto;display:block">${vals.map((v, i) => { const h = v / max * (H - 16); return `<rect x="${(i * bw + 2).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${Math.max(1, bw - 4).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${cor}"><title>${esc(rot[i])}: ${numero(v)}</title></rect>`; }).join('')}
    <text x="0" y="${H + 14}" fill="#9aa4b2" font-size="11">${esc(rot[0])}</text><text x="${W}" y="${H + 14}" fill="#9aa4b2" font-size="11" text-anchor="end">${esc(rot[n - 1])}</text>
    <text x="${W}" y="12" fill="#9aa4b2" font-size="11" text-anchor="end">máx. ${numero(max)}</text></svg>`;
}
const acumular = (novos, totalHoje) => { const ini = totalHoje - novos.reduce((a, b) => a + b, 0); let s = ini; return novos.map(v => (s += v)); };
const porSemanas = (vals, dias) => { const out = [], r = []; for (let i = vals.length; i > 0; i -= 7) { const f = Math.max(0, i - 7); out.unshift(vals.slice(f, i).reduce((a, b) => a + b, 0)); r.unshift(dataDia(dias[f])); } return { v: out, r }; };
const variacao = (vals) => { if (vals.length < 2) return ''; const m = Math.floor(vals.length / 2), a = vals.slice(0, m).reduce((x, y) => x + y, 0), b = vals.slice(m).reduce((x, y) => x + y, 0); return a ? `${b >= a ? '+' : ''}${Math.round(100 * (b - a) / a)} % face à primeira metade do período` : ''; };

let EVO_DIAS = 90;
async function abaEvolucao(alvo) {
  alvo.innerHTML = cartao('Evolução', '<p class="suave">A carregar…</p>');
  let d;
  try { carregar(true); d = await lerParticipantes(); }
  catch (e) { alvo.innerHTML = cartao('Evolução', `<p class="erro">${esc(e.message)}</p>`); return; }
  finally { carregar(false); }
  const evo = (d.evolucao || []).slice(-EVO_DIAS), diario = (d.diario || []).slice(-EVO_DIAS);
  const dias = evo.map(x => x.dia), rot = dias.map(dataDia);
  const ab = diario.map(x => x.aberturas), ma7 = ab.map((_, i) => { const j = ab.slice(Math.max(0, i - 6), i + 1); return j.reduce((a, b) => a + b, 0) / j.length; });
  const todos = d.evolucao || [], idx = todos.length - evo.length;
  const dispAcum = acumular(todos.map(x => Number(x.novos)), Number(d.dispositivos_total)).slice(idx);
  const contasAcum = acumular(todos.map(x => Number(x.contas)), Number(d.contas)).slice(idx);
  const novosSem = porSemanas(evo.map(x => Number(x.novos)), dias), partSem = porSemanas(evo.map(x => Number(x.participacoes)), dias);
  const bloco = (titulo, sub, graf, nota) => cartao(titulo, `<p class="suave" style="margin-top:0">${sub}</p>${graf}${nota ? `<p class="suave" style="margin:8px 0 0">${nota}</p>` : ''}`);
  alvo.innerHTML = (d.exemplo ? '<p class="aviso mau" style="margin:0 0 14px">Modo de teste: os números são de exemplo.</p>' : '') +
    `<div style="margin-bottom:14px">${[30, 90, 180].map(n => `<button class="botao pequeno ${n === EVO_DIAS ? 'principal' : ''}" data-evo="${n}">${n} dias</button>`).join(' ')}</div>` +
    bloco('Aberturas da app por dia', 'A linha é a média dos últimos 7 dias, que tira o ruído de cada dia.', ab.length ? linhaSvg(ma7, diario.map(x => dataDia(x.dia)), '#ff3b4f') : '<p class="suave">Sem dados.</p>', variacao(ab)) +
    bloco('Dispositivos que já abriram a app', 'Total acumulado: só sobe (não sabemos quem desinstalou).', dispAcum.length ? linhaSvg(dispAcum, rot, '#4c8dff') : '<p class="suave">Sem dados.</p>', dispAcum.length ? `${numero(dispAcum[dispAcum.length - 1] - dispAcum[0])} novos neste período.` : '') +
    bloco('Novos dispositivos por semana', 'Quantas instalações novas chegam em cada semana.', novosSem.v.length ? barrasSvg(novosSem.v, novosSem.r, '#d4202f') : '<p class="suave">Sem dados.</p>', variacao(novosSem.v)) +
    bloco('Contas registadas', 'Total acumulado de utilizadores com conta.', contasAcum.length ? linhaSvg(contasAcum, rot, '#2fbf71') : '<p class="suave">Sem dados.</p>', contasAcum.length ? `${numero(contasAcum[contasAcum.length - 1] - contasAcum[0])} contas novas neste período.` : '') +
    bloco('Participações por semana', 'Votos nas sondagens e no MVP, respostas ao quiz e prognósticos de quem tem conta.', partSem.v.length ? barrasSvg(partSem.v, partSem.r, '#f0b429') : '<p class="suave">Sem dados.</p>', variacao(partSem.v));
  $$('[data-evo]', alvo).forEach(b => b.addEventListener('click', () => { EVO_DIAS = Number(b.dataset.evo); abaEvolucao(alvo); }));
}

/* ---------------------------- Calendário: clica num dia e vê as aberturas hora a hora ---------------------------- */
let CAL_MES = null, CAL_DIA = null;
const ACESSOS_CACHE = {};
async function lerAcessosPeriodo(de, ate) {
  const chave = de + '|' + ate;
  if (ACESSOS_CACHE[chave] && Date.now() - ACESSOS_CACHE[chave].em < 60000) return ACESSOS_CACHE[chave].v;
  let linhas;
  if (CFG.modo === 'local' || !CFG.token) {
    const perfil = [1, .6, .4, .3, .25, .3, .5, .9, 1.4, 1.5, 1.6, 1.7, 2.2, 2.0, 1.6, 1.5, 1.6, 1.8, 2.1, 2.6, 3.2, 3.6, 3.0, 1.8];
    linhas = []; let s = 5; const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    for (let t = new Date(de + 'T12:00:00'); diaISO(t) <= ate; t.setDate(t.getDate() + 1)) {
      const pico = rnd() < 0.12 ? 1 + Math.floor(rnd() * 12) : 0, hp = 9 + Math.floor(rnd() * 12);
      perfil.forEach((p, h) => linhas.push({ dia: diaISO(t), hora: h, n: Math.round(p * 9 * (0.7 + rnd() * 0.6) * (h === hp && pico ? 1 + pico / 3 : 1)) }));
    }
  } else linhas = await rpcAdmin('bi_admin_acessos_periodo', { p_de: de, p_ate: ate });
  const mapa = {}; linhas.forEach(x => { const k = String(x.dia).slice(0, 10); (mapa[k] = mapa[k] || Array(24).fill(0))[x.hora] = Number(x.n); });
  ACESSOS_CACHE[chave] = { v: mapa, em: Date.now() };
  return mapa;
}
/** Tudo o que foi publicado, enviado ou lançado, com dia e (quando se sabe) hora. */
function eventosComHora(quizEnvios, quiz) {
  const ev = [], lis = iso => { const s = new Date(iso); if (isNaN(s)) return null; const t = s.toLocaleString('sv-SE', { timeZone: 'Europe/Lisbon' }); return { dia: t.slice(0, 10), hora: Number(t.slice(11, 13)) }; };
  const nomes = { notificacoes: 'Aviso', noticias: 'Notícia', destaques: 'Destaque', publicacoes: 'Publicação', anuncios: 'Anúncio' };
  Object.keys(nomes).forEach(t => (ler(t) || []).filter(x => x.estado === 'publicado' && x.ativo !== false).forEach(x => {
    const texto = TIPOS[t].titulo(x) || '(sem título)';
    if (x.de && String(x.de).includes('T')) { const q = lis(x.de); if (q) ev.push(Object.assign({ tipo: nomes[t], texto }, q)); }
    else if (x.de) ev.push({ tipo: nomes[t], texto, dia: String(x.de).slice(0, 10), hora: null });
    else if (x.criado) { const q = lis(x.criado); if (q) ev.push(Object.assign({ tipo: nomes[t], texto }, q)); }
  }));
  Object.entries(quizEnvios || {}).forEach(([id, q]) => { const p = (quiz || []).find(x => String(x.id) === String(id)), z = lis(q); if (p && z) ev.push(Object.assign({ tipo: 'Quiz', texto: p.pergunta }, z)); });
  return ev;
}
const NOMES_DIA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
let CAL_GRAF_EXP = false;

function calendarioMesHtml(mapa, mesDate, diaSel, temEv) {
  const hoje = new Date(); hoje.setHours(12, 0, 0, 0);
  const ini = new Date(mesDate.getFullYear(), mesDate.getMonth(), 1, 12);
  const fimMes = new Date(mesDate.getFullYear(), mesDate.getMonth() + 1, 0, 12);
  const total = k => (mapa[k] || []).reduce((a, b) => a + Number(b || 0), 0);
  const diasMes = [];
  for (let t = new Date(ini); t <= fimMes; t.setDate(t.getDate() + 1)) diasMes.push(diaISO(t));
  const max = Math.max(1, ...diasMes.map(total));
  const offset = (ini.getDay() + 6) % 7;
  const celulas = Array(offset).fill('<i class="cal-vazio"></i>').concat(diasMes.map(k => {
    const v = total(k), futuro = new Date(k + 'T12:00:00') > hoje;
    return `<button type="button" class="cal-dia ${k === diaSel ? 'sel' : ''} ${futuro ? 'futuro' : ''}" data-cal="${k}" ${futuro ? 'disabled' : ''} style="--calor:${futuro ? 0 : (0.06 + 0.84 * v / max).toFixed(2)}">
      <span class="cal-num">${Number(k.slice(8))}</span><span class="cal-v">${futuro || !v ? '' : numero(v)}</span>${temEv && temEv[k] ? '<span class="cal-ponto" title="Houve publicações ou avisos"></span>' : ''}</button>`;
  }));
  const mesTxt = ini.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' }), mes = mesTxt[0].toUpperCase() + mesTxt.slice(1);
  return `<div class="cal-caixa">
    <div class="cal-topo"><button type="button" class="botao pequeno" data-mes="-1">‹</button><b>${esc(mes)}</b><button type="button" class="botao pequeno" data-mes="1">›</button><button type="button" class="botao pequeno fantasma" data-mes="0">Hoje</button></div>
    <div class="cal-grelha">${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map(x => `<span class="cal-cab">${x}</span>`).join('')}${celulas.join('')}</div>
  </div>`;
}

function rankingDiaHoraHtml(mapa, limite) {
  const pares = [];
  Object.entries(mapa || {}).forEach(([dia, horas]) => {
    (horas || []).forEach((n, h) => { if (Number(n) > 0) pares.push({ dia, h, n: Number(n) }); });
  });
  pares.sort((a, b) => b.n - a.n);
  const top = pares.slice(0, limite || 15);
  if (!top.length) return '<p class="suave">Ainda sem aberturas por dia e hora neste período.</p>';
  return `<div class="tabela-rolar"><table class="tabela tabela-numeros">
    <tr><th>#</th><th>Dia</th><th>Hora (Portugal)</th><th class="direita">Aberturas</th></tr>
    ${top.map((p, i) => {
      const dt = new Date(p.dia + 'T12:00:00');
      const ds = isNaN(dt) ? '' : NOMES_DIA[dt.getDay()];
      return `<tr><td><b>${i + 1}</b></td><td><b>${esc(dataDia(p.dia))}</b> <span class="mini">(${esc(ds)})</span></td><td><b>${intervaloHora(p.h)}</b></td><td class="direita"><b>${numero(p.n)}</b></td></tr>`;
    }).join('')}
  </table></div>`;
}

async function abaCalendario(alvo) {
  alvo.innerHTML = cartao('Calendário', '<p class="suave">A carregar…</p>');
  const hoje = new Date(); hoje.setHours(12, 0, 0, 0);
  if (!CAL_MES) CAL_MES = new Date(hoje.getFullYear(), hoje.getMonth(), 1, 12);
  if (!CAL_DIA) CAL_DIA = diaISO(hoje);
  const ini = new Date(CAL_MES), fimMes = new Date(CAL_MES.getFullYear(), CAL_MES.getMonth() + 1, 0, 12);
  const de = new Date(ini); de.setDate(de.getDate() - 28);
  let mapa, quiz = [], envios = {};
  try {
    carregar(true); mapa = await lerAcessosPeriodo(diaISO(de), diaISO(fimMes > hoje ? hoje : fimMes));
    if (CFG.modo !== 'local' && CFG.token) { try { [quiz, envios] = await Promise.all([lerQuizPublico(), lerQuizEnvio().then(x => (x && x.envios) || {})]); } catch (e) { /* sem quiz */ } }
  } catch (e) { alvo.innerHTML = cartao('Calendário', `<p class="erro">${esc(e.message)}</p><p class="suave">Se é a primeira vez, falta correr o ficheiro supabase-participantes.sql no Supabase.</p>`); return; }
  finally { carregar(false); }
  const eventos = eventosComHora(envios, quiz), temEv = {}; eventos.forEach(e => { temEv[e.dia] = true; });
  const total = k => (mapa[k] || []).reduce((a, b) => a + b, 0);
  // O dia escolhido, hora a hora, contra a média dos mesmos dias da semana anteriores
  const sel = mapa[CAL_DIA] || Array(24).fill(0), tSel = sel.reduce((a, b) => a + b, 0);
  const dSel = new Date(CAL_DIA + 'T12:00:00'), base = Array(24).fill(0), prev = [];
  for (let i = 1; i <= 4; i++) { const t = new Date(dSel); t.setDate(t.getDate() - 7 * i); const k = diaISO(t); if (mapa[k] && total(k)) prev.push(mapa[k]); }
  prev.forEach(a => a.forEach((v, h) => { base[h] += v / prev.length; }));
  const baseTot = base.reduce((a, b) => a + b, 0), evDia = eventos.filter(e => e.dia === CAL_DIA).sort((a, b) => (a.hora ?? -1) - (b.hora ?? -1));
  const dif = baseTot ? Math.round(100 * (tSel - baseTot) / baseTot) : null;
  const pico = sel.map((v, h) => ({ v, h })).sort((a, b) => b.v - a.v)[0];
  const W = 640, H = 170, bw = W / 24, mx = Math.max(1, ...sel, ...base);
  const svg = `<div class="graf-cal ${CAL_GRAF_EXP ? 'expandido' : ''}">
    <div style="display:flex;justify-content:flex-end;margin-bottom:6px">
      <button type="button" class="botao pequeno fantasma" data-cal-exp>${CAL_GRAF_EXP ? '⤡ Reduzir gráfico' : '⤢ Expandir gráfico'}</button>
    </div>
    <svg viewBox="0 0 ${W} ${H + 36}" style="width:100%;height:auto;display:block">
    ${sel.map((v, h) => { const a = v / mx * (H - 18); return `<rect x="${h * bw + 2}" y="${H - a}" width="${bw - 4}" height="${a}" rx="3" fill="${v > base[h] * 1.4 && v > 5 ? '#ff3b4f' : '#7a2a35'}"><title>${String(h).padStart(2, '0')}h: ${numero(v)} aberturas${base[h] ? ` (média habitual ${numero(Math.round(base[h]))})` : ''}</title></rect>`; }).join('')}
    ${prev.length ? `<polyline points="${base.map((v, h) => `${(h * bw + bw / 2).toFixed(1)},${(H - v / mx * (H - 18)).toFixed(1)}`).join(' ')}" fill="none" stroke="#fff" stroke-width="2" opacity=".85" stroke-dasharray="5 4"/>` : ''}
    ${evDia.filter(e => e.hora != null).map(e => `<g><title>${String(e.hora).padStart(2, '0')}h · ${esc(e.tipo)}: ${esc(e.texto)}</title><circle cx="${e.hora * bw + bw / 2}" cy="${H + 10}" r="6" fill="#f0b429"/></g>`).join('')}
    ${[0, 3, 6, 9, 12, 15, 18, 21].map(h => `<text x="${h * bw + bw / 2}" y="${H + 30}" fill="#9aa4b2" font-size="11" text-anchor="middle">${h}h</text>`).join('')}</svg>
  </div>`;
  alvo.innerHTML = (CFG.modo === 'local' ? '<p class="aviso mau" style="margin:0 0 14px">Modo de teste: os números são de exemplo.</p>' : '') +
    cartao('Calendário de acessos', `<p class="suave">Cada dia mostra quantas vezes a app foi aberta (quanto mais vermelho, mais acessos). O ponto amarelo marca os dias em que houve uma publicação, aviso ou quiz. <b>Clica num dia</b> para o ver hora a hora.</p>
      ${calendarioMesHtml(mapa, CAL_MES, CAL_DIA, temEv)}`) +
    cartao(`${NOMES_DIA[dSel.getDay()][0].toUpperCase() + NOMES_DIA[dSel.getDay()].slice(1)}, ${dataDia(CAL_DIA)}`, `
      <div class="grelha" style="margin-bottom:14px">
        ${azulejo(numero(tSel), 'Aberturas neste dia')}
        ${azulejo(dif == null ? '—' : (dif > 0 ? '+' : '') + dif + ' %', `Face à média das últimas ${prev.length || 0} ${NOMES_DIA[dSel.getDay()]}s`)}
        ${azulejo(tSel && pico ? intervaloHora(pico.h) : '—', 'Hora de maior movimento')}
      </div>${tSel ? svg : '<p class="suave">Sem aberturas registadas neste dia.</p>'}
      ${prev.length ? '<p class="suave" style="margin:6px 0 0"><span style="color:#ff3b4f">■</span> hora acima do habitual &nbsp; <span style="color:#fff">┅</span> média das mesmas horas nas semanas anteriores &nbsp; <span style="color:#f0b429">●</span> publicação / aviso / quiz</p>' : ''}
      ${evDia.length ? `<h3 class="seccao-titulo">O que saiu neste dia</h3><div class="linha-tempo">${evDia.map(e => `<div class="evento" style="grid-template-columns:70px 1fr;cursor:default"><span class="evento-hora">${e.hora == null ? 'dia todo' : String(e.hora).padStart(2, '0') + 'h'}</span><span class="evento-txt"><b>${esc(String(e.texto).slice(0, 100))}</b><span>${esc(e.tipo)}${e.hora != null && sel[e.hora] ? ` · ${numero(sel[e.hora])} aberturas nessa hora` : ''}</span></span></div>`).join('')}</div>` : '<p class="suave" style="margin-top:12px">Nada publicado neste dia.</p>'}`);
  const bExp = $('[data-cal-exp]', alvo);
  if (bExp) bExp.addEventListener('click', () => { CAL_GRAF_EXP = !CAL_GRAF_EXP; abaCalendario(alvo); });
  $$('[data-cal]', alvo).forEach(b => b.addEventListener('click', () => { CAL_DIA = b.dataset.cal; abaCalendario(alvo); }));
  $$('[data-mes]', alvo).forEach(b => b.addEventListener('click', () => {
    const n = Number(b.dataset.mes);
    CAL_MES = n === 0 ? new Date(hoje.getFullYear(), hoje.getMonth(), 1, 12) : new Date(CAL_MES.getFullYear(), CAL_MES.getMonth() + n, 1, 12);
    if (n === 0) CAL_DIA = diaISO(hoje); else CAL_DIA = diaISO(new Date(CAL_MES.getFullYear(), CAL_MES.getMonth(), 1, 12));
    abaCalendario(alvo);
  }));
}

/* ---------------------------- No estádio: quem mais vai ver os jogos ---------------------------- */
let ESTADIO_PERIODO = 'epoca';
const NOMES_ESTADIO = { '30d': 'Últimos 30 dias', epoca: 'Esta época', tudo: 'Desde sempre' };
function exemploEstadio() {
  let s = 9; const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const nomes = ['Zé do Mocho', 'Rita', 'Aguia75', 'Manel', 'Joana', 'Tó', 'Luís', 'Sofia', 'Rui', 'Marta'];
  const lista = nomes.map((nome, i) => { const p = Math.floor(rnd() * 14), j = Math.floor(rnd() * 9), m = Math.floor(rnd() * 6), c = Math.floor(p * rnd()); const v = Math.floor(p * 0.55), e = Math.floor((p - v) * 0.4);
    return { user_id: 'u' + i, nome, nome_real: '', alcunha: '', pais: i % 3 ? 'Portugal' : 'Suíça', localidade: i % 3 ? 'Leiria' : 'Genebra', total: p + j + m, principal: p, jovens_feminino: j, modalidades: m, casa: c, fora: p - c, liga: Math.floor(p * 0.6), taca: Math.floor(p * 0.2), uefa: p - Math.floor(p * 0.6) - Math.floor(p * 0.2), vitorias: v, empates: e, derrotas: p - v - e, estrangeiro: Math.floor(c * 0.3), uefa_casa: Math.floor(c * 0.5), uefa_fora: Math.floor((p - c) * 0.4), liga_casa: Math.floor(c * 0.4), liga_fora: Math.floor((p - c) * 0.4), tp_casa: Math.floor(c * 0.1), tp_fora: Math.floor((p - c) * 0.1), tl_casa: Math.floor(c * 0.1), tl_fora: Math.floor((p - c) * 0.1), supertaca: p > 10 ? 1 : 0 }; }).filter(x => x.total).sort((a, b) => b.total - a.total);
  return { exemplo: true, lista, jogos: [{ jogo: 'a', data: '2026-11-08', adversario: 'CF Estrela Amadora', competicao: 'Liga Portugal', categoria: 'principal', n: 7 }, { jogo: 'b', data: '2026-11-05', adversario: 'KKS Lech Poznan', competicao: 'Liga Europa', categoria: 'principal', n: 6 }, { jogo: 'c', data: '2026-11-15', adversario: 'Sporting CP', competicao: 'Campeonato Nacional Feminino', categoria: 'jovens_feminino', n: 3 }] };
}
async function abaEstadio(alvo) {
  alvo.innerHTML = cartao('Nos jogos', '<p class="suave">A carregar…</p>');
  let d;
  try { carregar(true); d = CFG.modo === 'local' || !CFG.token ? exemploEstadio() : await rpcAdmin('bi_admin_idas', { p_periodo: ESTADIO_PERIODO }); }
  catch (e) { alvo.innerHTML = cartao('Nos jogos', `<p class="erro">${esc(e.message)}</p><p class="suave">Se é a primeira vez, falta correr o ficheiro supabase-estadio.sql no Supabase.</p>`); return; }
  finally { carregar(false); }
  const lista = d.lista || [], soma = k => lista.reduce((n, x) => n + Number(x[k] || 0), 0);
  const tabela = (titulo, sub, campo, extra) => {
    const l = lista.filter(x => Number(x[campo]) > 0).sort((a, b) => b[campo] - a[campo] || b.total - a.total).slice(0, 15);
    return cartao(titulo, `<p class="suave" style="margin-top:0">${sub}</p><div class="tabela-rolar"><table class="tabela tabela-numeros">
      <tr><th>#</th><th>Aparece como</th><th>País</th><th class="direita">Jogos</th>${extra ? extra.map(e => `<th class="direita">${esc(e[1])}</th>`).join('') : ''}</tr>
      ${l.map((x, i) => `<tr><td><b>${i + 1}</b></td><td><b>${esc(x.nome)}</b>${x.localidade ? `<div class="mini">${esc(x.localidade)}</div>` : ''}</td><td>${esc(x.pais || '—')}</td><td class="direita"><b>${numero(x[campo])}</b></td>${extra ? extra.map(e => `<td class="direita">${numero(x[e[0]])}</td>`).join('') : ''}</tr>`).join('')
        || `<tr><td colspan="${4 + (extra ? extra.length : 0)}"><p class="suave">Ainda ninguém marcou jogos nesta categoria.</p></td></tr>`}</table></div>`);
  };
  const RANKS = [['Jogos no estrangeiro', 'estrangeiro'], ['UEFA em casa', 'uefa_casa'], ['UEFA fora', 'uefa_fora'], ['Liga em casa', 'liga_casa'], ['Liga fora', 'liga_fora'],
    ['Taça de Portugal em casa', 'tp_casa'], ['Taça de Portugal fora', 'tp_fora'], ['Taça da Liga em casa', 'tl_casa'], ['Taça da Liga fora', 'tl_fora'], ['Supertaça', 'supertaca']];
  const medalha = i => ['🥇', '🥈', '🥉'][i] || (i + 1) + 'º';
  const pequeno = ([tit, campo]) => {
    const l = lista.filter(x => Number(x[campo]) > 0).sort((a, b) => b[campo] - a[campo] || b.principal - a.principal).slice(0, 5);
    return cartao(tit, l.length ? `<table class="tabela tabela-numeros" style="width:100%">${l.map((x, i) => `<tr><td style="width:34px"><b>${medalha(i)}</b></td><td><b>${esc(x.nome)}</b>${x.localidade ? `<div class="mini">${esc(x.localidade)}${x.pais ? ' · ' + esc(x.pais) : ''}</div>` : ''}</td><td class="direita"><b>${numero(x[campo])}</b></td></tr>`).join('')}</table>`
      : '<p class="suave">Ainda ninguém. Assim que alguém marcar jogos, aparece aqui.</p>');
  };
  const cartoesProva = `<h3 style="margin:22px 0 4px">Rankings para o direto</h3><p class="suave" style="margin:0 0 10px">Os cinco que mais vão, por competição, em casa e fora, e fora de Portugal. Bom material para falar com os adeptos no direto.</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:14px">${RANKS.map(pequeno).join('')}</div>`;
  alvo.innerHTML = (d.exemplo ? '<p class="aviso mau" style="margin:0 0 14px">Modo de teste: os números são de exemplo.</p>' : '') +
    cartao('Quem vai ver os jogos ao vivo', `<p class="suave">Cada pessoa com conta marca com um visto os jogos a que foi (no estádio ou, nas modalidades, no pavilhão). Só entram contas com a participação associada.</p>
      <div style="margin:10px 0 14px">${Object.keys(NOMES_ESTADIO).map(k => `<button class="botao pequeno ${k === ESTADIO_PERIODO ? 'principal' : ''}" data-est="${k}">${esc(NOMES_ESTADIO[k])}</button>`).join(' ')}</div>
      <div class="grelha">
        ${azulejo(numero(lista.length), 'Pessoas que já marcaram jogos')}
        ${azulejo(numero(soma('principal')), 'Idas — equipa principal')}
        ${azulejo(numero(soma('jovens_feminino')), 'Idas — jovens e fut. feminino')}
        ${azulejo(numero(soma('modalidades')), 'Idas — modalidades')}
        ${azulejo(pct(soma('vitorias'), soma('principal')), 'Vitórias nos jogos a que foram')}
      </div>`, '<button class="botao pequeno" data-csv-est>⬇ Exportar (Excel)</button>') +
    tabela('Totalizador — quem mais vai ver a equipa principal', 'Todos os jogos da equipa principal a que cada pessoa foi, com casa, fora, estrangeiro e as vitórias, empates e derrotas.', 'principal', [['casa', 'Em casa'], ['fora', 'Fora'], ['estrangeiro', 'Estrangeiro'], ['vitorias', 'V'], ['empates', 'E'], ['derrotas', 'D']]) + cartoesProva +
    tabela('Quem mais vai ver as camadas jovens e o futebol feminino', 'Os fiéis das camadas jovens e do futebol feminino.', 'jovens_feminino') +
    tabela('Quem mais vai ver as modalidades', 'Andebol, basquetebol, hóquei, voleibol, futsal e outras, no pavilhão ou onde foi o jogo.', 'modalidades') +
    cartao('Jogos com mais gente', `<div class="tabela-rolar"><table class="tabela tabela-numeros"><tr><th>Jogo</th><th>Dia</th><th class="direita">Pessoas</th></tr>
      ${(d.jogos || []).map(j => `<tr><td><b>${esc(j.adversario || j.jogo)}</b><div class="mini">${esc(j.competicao || '')}${j.modalidade ? ' · ' + esc(j.modalidade) : ''}</div></td><td>${esc(dataDia(j.data))}</td><td class="direita"><b>${numero(j.n)}</b></td></tr>`).join('')
        || '<tr><td colspan="3"><p class="suave">Ainda sem dados.</p></td></tr>'}</table></div>`);
  $$('[data-est]', alvo).forEach(b => b.addEventListener('click', () => { ESTADIO_PERIODO = b.dataset.est; abaEstadio(alvo); }));
  const csv = $('[data-csv-est]', alvo);
  if (csv) csv.addEventListener('click', () => descarregarCsv(`estadio-${ESTADIO_PERIODO}-${diaISO(new Date())}.csv`,
    [['Aparece como', 'Nome', 'País', 'Total', 'Equipa principal', 'Jovens e fut. feminino', 'Modalidades', 'Em casa', 'Fora', 'Liga', 'Taças', 'Europa', 'Estrangeiro', 'UEFA casa', 'UEFA fora', 'Liga casa', 'Liga fora', 'Taça de Portugal casa', 'Taça de Portugal fora', 'Taça da Liga casa', 'Taça da Liga fora', 'Supertaça', 'V', 'E', 'D']]
      .concat(lista.map(x => [x.nome, x.nome_real, x.pais, x.total, x.principal, x.jovens_feminino, x.modalidades, x.casa, x.fora, x.liga, x.taca, x.uefa, x.estrangeiro, x.uefa_casa, x.uefa_fora, x.liga_casa, x.liga_fora, x.tp_casa, x.tp_fora, x.tl_casa, x.tl_fora, x.supertaca, x.vitorias, x.empates, x.derrotas]))));
}

/* ---------------------------- Casas do Benfica: quem visitou mais e quais são as preferidas ---------------------------- */
function exemploCasas() {
  const nomes = ['Zé do Mocho', 'Rita', 'Aguia75', 'Manel', 'Joana', 'Tó', 'Luís', 'Sofia', 'Rui', 'Marta'];
  let s = 4; const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const lista = nomes.map((nome, i) => { const pt = Math.floor(rnd() * 30), ext = Math.floor(rnd() * 6);
    return { user_id: 'u' + i, nome, nome_real: '', alcunha: '', pais: i % 3 ? 'Portugal' : 'Suíça', localidade: i % 3 ? 'Leiria' : 'Genebra', total: pt + ext, portugal: pt, estrangeiro: ext }; })
    .filter(x => x.total).sort((a, b) => b.total - a.total);
  const casas = [['c37', 'Casa Benfica Genebra', 'Genebra', 'Suíça', true, 9, 4.6, 8], ['c100', 'Casa Benfica Zurique', 'Zurique', 'Suíça', true, 7, 4.2, 6],
    ['c41', 'Casa Benfica Faro', 'Faro', 'Portugal', false, 6, 4.0, 5], ['c86', 'Casa Benfica Vila Nova de Foz Côa', 'Vila Nova de Foz Côa', 'Portugal', false, 4, 4.8, 4],
    ['c17', 'Casa Benfica Cambridge', 'Cambridge', 'EUA', true, 3, 3.5, 2]].map(([casa, nome, cidade, pais, estrangeiro, n, media, votos]) => ({ casa, nome, cidade, pais, estrangeiro, n, media, votos }));
  return { exemplo: true, lista, casas };
}
async function abaCasas(alvo) {
  alvo.innerHTML = cartao('Casas do Benfica', '<p class="suave">A carregar…</p>');
  let d;
  try { carregar(true); d = CFG.modo === 'local' || !CFG.token ? exemploCasas() : await rpcAdmin('bi_admin_casas'); }
  catch (e) { alvo.innerHTML = cartao('Casas do Benfica', `<p class="erro">${esc(e.message)}</p><p class="suave">Se é a primeira vez, falta correr o ficheiro supabase-casas.sql no Supabase.</p>`); return; }
  finally { carregar(false); }
  const lista = d.lista || [], casas = d.casas || [];
  const visitas = lista.reduce((n, x) => n + Number(x.total || 0), 0);
  const tabela = (tit, sub, campo, vazio) => {
    const l = lista.filter(x => Number(x[campo]) > 0).sort((a, b) => b[campo] - a[campo] || b.total - a.total).slice(0, 15);
    return cartao(tit, `<p class="suave" style="margin-top:0">${sub}</p><div class="tabela-rolar"><table class="tabela tabela-numeros">
      <tr><th>#</th><th>Aparece como</th><th>País</th><th class="direita">Casas</th><th class="direita">Portugal</th><th class="direita">Estrangeiro</th></tr>
      ${l.map((x, i) => `<tr><td><b>${i + 1}</b></td><td><b>${esc(x.nome)}</b>${x.localidade ? `<div class="mini">${esc(x.localidade)}</div>` : ''}</td><td>${esc(x.pais || '—')}</td>
        <td class="direita"><b>${numero(x[campo])}</b></td><td class="direita">${numero(x.portugal)}</td><td class="direita">${numero(x.estrangeiro)}</td></tr>`).join('')
        || `<tr><td colspan="6"><p class="suave">${vazio}</p></td></tr>`}</table></div>`);
  };
  const linhaCasa = (c, i, extra) => `<tr><td><b>${i + 1}</b></td><td><b>${esc(c.cidade || c.nome)}</b><div class="mini">${esc(c.pais || '')}${c.estrangeiro ? ' · estrangeiro' : ''}</div></td>${extra}</tr>`;
  const maisVisitadas = casas.slice().sort((a, b) => b.n - a.n).slice(0, 15);
  const preferidas = casas.filter(c => Number(c.votos) > 0).sort((a, b) => Number(b.media) - Number(a.media) || b.votos - a.votos).slice(0, 15);
  alvo.innerHTML = (d.exemplo ? '<p class="aviso mau" style="margin:0 0 14px">Modo de teste: os números são de exemplo.</p>' : '') +
    cartao('Um Benfiquista vai à Casa do Benfica', `<p class="suave">Cada pessoa com conta marca as Casas do Benfica onde já esteve e dá-lhes estrelas. Só entram contas com a participação associada.</p>
      <div class="grelha">
        ${azulejo(numero(lista.length), 'Pessoas que marcaram casas')}
        ${azulejo(numero(visitas), 'Visitas marcadas')}
        ${azulejo(numero(casas.length), 'Casas já visitadas por alguém')}
      </div>`, '<button class="botao pequeno" data-csv-casas>⬇ Exportar (Excel)</button>') +
    tabela('Totalizador — quem visitou mais casas', 'Todas as casas, em Portugal e no estrangeiro.', 'total', 'Ainda ninguém marcou casas.') +
    tabela('Mais casas em Portugal', 'Quem mais casas visitou no país.', 'portugal', 'Ainda ninguém marcou casas em Portugal.') +
    tabela('Mais casas no estrangeiro', 'Os que levam o Benfica pelo mundo.', 'estrangeiro', 'Ainda ninguém marcou casas no estrangeiro.') +
    cartao('🏆 Casas mais visitadas', `<div class="tabela-rolar"><table class="tabela tabela-numeros"><tr><th>#</th><th>Casa</th><th class="direita">Visitas</th><th class="direita">Estrelas</th></tr>
      ${maisVisitadas.map((c, i) => linhaCasa(c, i, `<td class="direita"><b>${numero(c.n)}</b></td><td class="direita">${c.votos > 0 ? '★ ' + String(c.media).replace('.', ',') : '—'}</td>`)).join('') || '<tr><td colspan="4"><p class="suave">Ainda sem dados.</p></td></tr>'}</table></div>`) +
    cartao('⭐ Casas preferidas', `<p class="suave" style="margin-top:0">Pela média das estrelas que os benfiquistas lhes deram.</p><div class="tabela-rolar"><table class="tabela tabela-numeros"><tr><th>#</th><th>Casa</th><th class="direita">Estrelas</th><th class="direita">Votos</th></tr>
      ${preferidas.map((c, i) => linhaCasa(c, i, `<td class="direita"><b>★ ${String(c.media).replace('.', ',')}</b></td><td class="direita">${numero(c.votos)}</td>`)).join('') || '<tr><td colspan="4"><p class="suave">Ainda sem estrelas.</p></td></tr>'}</table></div>`);
  const csv = $('[data-csv-casas]', alvo);
  if (csv) csv.addEventListener('click', () => descarregarCsv(`casas-do-benfica-${diaISO(new Date())}.csv`,
    [['Aparece como', 'Nome', 'País', 'Casas', 'Portugal', 'Estrangeiro']].concat(lista.map(x => [x.nome, x.nome_real, x.pais, x.total, x.portugal, x.estrangeiro]))
      .concat([[], ['Casa', 'Cidade', 'País', 'Visitas', 'Estrelas (média)', 'Votos']]).concat(casas.map(c => [c.nome, c.cidade, c.pais, c.n, c.media == null ? '' : c.media, c.votos]))));
}

/* ---------------------------- Construir rankings: cruza as medidas como quiseres ---------------------------- */
const MEDIDAS = [
  ['participacoes', 'Participações'], ['sondagens', 'Sondagens'], ['mvp', 'MVP'], ['quiz_respostas', 'Quiz respondido'], ['quiz_certas', 'Quiz certo'],
  ['prognosticos', 'Prognósticos dados'], ['acertos_prog', 'Prognósticos certos'], ['dias_ativos', 'Dias ativos'], ['aberturas', 'Aberturas'],
  ['idas_principal', 'Jogos vistos ao vivo (equipa principal)'], ['idas_jovens', 'Jogos vistos ao vivo (jovens e fut. feminino)'], ['idas_modalidades', 'Jogos vistos ao vivo (modalidades)'], ['casas_pt', 'Casas do Benfica em Portugal'], ['casas_ext', 'Casas do Benfica no estrangeiro']];
const faixaDe = i => i == null ? 'Sem data' : i < 18 ? 'Menos de 18' : i < 25 ? '18 a 24' : i < 35 ? '25 a 34' : i < 45 ? '35 a 44' : i < 55 ? '45 a 54' : i < 65 ? '55 a 64' : '65 ou mais';
const PREDEFINICOES = {
  participativos: { nome: 'Mais participativos', ordem: 'participacoes', pesos: {} },
  quiz: { nome: 'Melhores no quiz', ordem: 'quiz_certas', pesos: {} },
  fieis: { nome: 'Mais fiéis (dias ativos)', ordem: 'dias_ativos', pesos: {} },
  prognosticos: { nome: 'Melhores prognosticadores', ordem: 'acertos_prog', pesos: {} },
  estadio: { nome: 'Mais vão ao estádio', ordem: 'idas_principal', pesos: {} },
  casas: { nome: 'Mais casas do Benfica (Portugal)', ordem: 'casas_pt', pesos: {} },
  casasext: { nome: 'Mais casas do Benfica (estrangeiro)', ordem: 'casas_ext', pesos: {} },
  equilibrado: { nome: 'Pontuação equilibrada', ordem: 'pontuacao', pesos: { sondagens: 1, mvp: 1, quiz_respostas: 1, quiz_certas: 2, prognosticos: 1, acertos_prog: 3, dias_ativos: 0.5 } }
};
let RK = { periodo: 'epoca', pais: '', faixa: '', agrupar: 'pessoa', ordem: 'participacoes', pesos: {}, top: 25, media: false };

async function abaRankings(alvo) {
  alvo.innerHTML = cartao('Construir rankings', '<p class="suave">A carregar…</p>');
  let lista;
  try {
    carregar(true);
    if (CFG.modo === 'local' || !CFG.token) {
      let s = 3; const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
      const paises = ['Portugal', 'Portugal', 'Portugal', 'Suíça', 'França', 'Reino Unido'];
      lista = Array.from({ length: 40 }, (_, i) => { const p = Math.floor(rnd() * 20), q = Math.floor(rnd() * 15), pr = Math.floor(rnd() * 12);
        return { nome: ['Zé do Mocho', 'Rita', 'Aguia75', 'Manel', 'Joana', 'Tó', 'Luís', 'Sofia'][i % 8] + (i > 7 ? ' ' + i : ''), nome_real: '', alcunha: '', associada: true, pais: paises[Math.floor(rnd() * paises.length)], localidade: ['Leiria', 'Lisboa', 'Genebra', 'Paris', 'Porto', 'Londres'][Math.floor(rnd() * 6)],
          idade: 16 + Math.floor(rnd() * 60), sondagens: p, mvp: Math.floor(rnd() * 8), quiz_respostas: q, quiz_certas: Math.floor(q * rnd()), prognosticos: pr, acertos_prog: Math.floor(pr * rnd() * 0.5),
          dias_ativos: Math.floor(rnd() * 90), aberturas: Math.floor(rnd() * 250), participacoes: 0 }; });
      lista.forEach(x => { x.participacoes = x.sondagens + x.mvp + x.quiz_respostas + x.prognosticos; });
    } else lista = ((await rpcAdmin('bi_admin_participacao_conta', { p_periodo: RK.periodo })).lista || []).filter(x => x.associada !== false);
  } catch (e) { alvo.innerHTML = cartao('Construir rankings', `<p class="erro">${esc(e.message)}</p><p class="suave">Se é a primeira vez, falta correr o ficheiro supabase-ranking.sql no Supabase.</p>`); return; }
  finally { carregar(false); }

  const paises = [...new Set(lista.map(x => x.pais).filter(Boolean))].sort(), faixas = ['Menos de 18', '18 a 24', '25 a 34', '35 a 44', '45 a 54', '55 a 64', '65 ou mais', 'Sem data'];
  let f = lista.filter(x => (!RK.pais || x.pais === RK.pais) && (!RK.faixa || faixaDe(x.idade) === RK.faixa));
  const chaveG = x => RK.agrupar === 'pais' ? (x.pais || 'Não indicado') : RK.agrupar === 'localidade' ? ((x.localidade || 'Não indicada') + (x.pais ? ' (' + x.pais + ')' : '')) : RK.agrupar === 'faixa' ? faixaDe(x.idade) : null;
  let linhas;
  if (RK.agrupar === 'pessoa') linhas = f.map(x => Object.assign({ rotulo: x.nome, extra: [x.localidade, x.pais].filter(Boolean).join(', '), contas: 1 }, ...MEDIDAS.map(([k]) => ({ [k]: Number(x[k] || 0) }))));
  else {
    const g = {};
    f.forEach(x => { const k = chaveG(x); const o = g[k] = g[k] || Object.assign({ rotulo: k, extra: '', contas: 0 }, ...MEDIDAS.map(([m]) => ({ [m]: 0 }))); o.contas++; MEDIDAS.forEach(([m]) => { o[m] += Number(x[m] || 0); }); });
    linhas = Object.values(g);
    if (RK.media) linhas.forEach(o => MEDIDAS.forEach(([m]) => { o[m] = Math.round(10 * o[m] / Math.max(1, o.contas)) / 10; }));
  }
  const pesos = RK.pesos || {}, temPesos = Object.values(pesos).some(v => Number(v));
  linhas.forEach(o => { o.pontuacao = Math.round(10 * MEDIDAS.reduce((n, [k]) => n + Number(pesos[k] || 0) * o[k], 0)) / 10; });
  const ordem = RK.ordem === 'pontuacao' && !temPesos ? 'participacoes' : RK.ordem;
  linhas.sort((a, b) => (b[ordem] - a[ordem]) || (b.participacoes - a.participacoes) || String(a.rotulo).localeCompare(b.rotulo));
  const mostrar = RK.top ? linhas.slice(0, RK.top) : linhas;
  const opts = (lst, atual) => lst.map(([v, n]) => `<option value="${esc(v)}" ${String(v) === String(atual) ? 'selected' : ''}>${esc(n)}</option>`).join('');
  alvo.innerHTML = (CFG.modo === 'local' ? '<p class="aviso mau" style="margin:0 0 14px">Modo de teste: os números são de exemplo.</p>' : '') +
    cartao('Construir um ranking', `<p class="suave">Escolhe a quem queres olhar, como agrupar e por que medida ordenar. Podes também dar <b>pesos</b> a cada medida para criar a tua própria pontuação (por exemplo, valer 3 pontos cada prognóstico certo).</p>
      <div style="margin:4px 0 12px">${Object.keys(PREDEFINICOES).map(k => `<button class="botao pequeno" data-pre="${k}">${esc(PREDEFINICOES[k].nome)}</button>`).join(' ')}</div>
      <div class="rk-form formulario">
        <label>Período<select data-rk="periodo">${opts([['7d', 'Últimos 7 dias'], ['30d', 'Últimos 30 dias'], ['epoca', 'Esta época'], ['tudo', 'Desde sempre']], RK.periodo)}</select></label>
        <label>Agrupar por<select data-rk="agrupar">${opts([['pessoa', 'Cada pessoa'], ['pais', 'País'], ['localidade', 'Localidade'], ['faixa', 'Faixa etária']], RK.agrupar)}</select></label>
        <label>Só do país<select data-rk="pais">${opts([['', 'Todos']].concat(paises.map(p => [p, p])), RK.pais)}</select></label>
        <label>Só da idade<select data-rk="faixa">${opts([['', 'Todas']].concat(faixas.map(p => [p, p])), RK.faixa)}</select></label>
        <label>Ordenar por<select data-rk="ordem">${opts(MEDIDAS.concat([['pontuacao', 'A minha pontuação (pesos)']]), RK.ordem)}</select></label>
        <label>Mostrar<select data-rk="top">${opts([[10, 'Os 10 primeiros'], [25, 'Os 25 primeiros'], [50, 'Os 50 primeiros'], [0, 'Todos']], RK.top)}</select></label>
      </div>
      ${RK.agrupar !== 'pessoa' ? `<label class="rk-caixa"><input type="checkbox" data-rk-media ${RK.media ? 'checked' : ''}> Mostrar a média por conta (em vez do total do grupo)</label>` : ''}
      <details class="ajuda" ${temPesos ? 'open' : ''}><summary>A minha pontuação: pesos de cada medida</summary>
        <div class="rk-pesos">${MEDIDAS.map(([k, n]) => `<label>${esc(n)}<input type="number" step="0.5" min="0" data-peso="${k}" value="${pesos[k] ?? ''}" placeholder="0"></label>`).join('')}</div>
        <p class="suave" style="margin:8px 0 0">Pontuação = soma de (peso × valor) de cada medida. Deixa em branco o que não queres contar.</p></details>`,
      '<button class="botao pequeno" data-rk-csv>⬇ Exportar (Excel)</button>') +
    cartao(`Resultado · ${numero(linhas.length)} ${RK.agrupar === 'pessoa' ? 'pessoas' : 'grupos'}${RK.pais ? ' · ' + RK.pais : ''}${RK.faixa ? ' · ' + RK.faixa : ''}`, `<div class="tabela-rolar"><table class="tabela tabela-numeros">
      <tr><th>#</th><th>${{ pessoa: 'Pessoa', pais: 'País', localidade: 'Localidade', faixa: 'Idade' }[RK.agrupar]}</th>${RK.agrupar !== 'pessoa' ? '<th class="direita">Contas</th>' : ''}${temPesos ? `<th class="direita ${ordem === 'pontuacao' ? 'rk-ord' : ''}">Pontuação</th>` : ''}${MEDIDAS.map(([k, n]) => `<th class="direita ${ordem === k ? 'rk-ord' : ''}">${esc(n)}</th>`).join('')}</tr>
      ${mostrar.map((o, i) => `<tr><td><b>${i + 1}</b></td><td><b>${esc(o.rotulo)}</b>${o.extra ? `<div class="mini">${esc(o.extra)}</div>` : ''}</td>${RK.agrupar !== 'pessoa' ? `<td class="direita">${numero(o.contas)}</td>` : ''}${temPesos ? `<td class="direita"><b>${numero(o.pontuacao)}</b></td>` : ''}${MEDIDAS.map(([k]) => `<td class="direita ${ordem === k ? 'rk-ord' : ''}">${numero(o[k])}</td>`).join('')}</tr>`).join('')
        || `<tr><td colspan="14"><p class="suave">Nada com estes filtros.</p></td></tr>`}</table></div>`);
  $$('[data-rk]', alvo).forEach(s => s.addEventListener('change', () => { const k = s.dataset.rk; RK[k] = k === 'top' ? Number(s.value) : s.value; abaRankings(alvo); }));
  const cm = $('[data-rk-media]', alvo); if (cm) cm.addEventListener('change', () => { RK.media = cm.checked; abaRankings(alvo); });
  $$('[data-peso]', alvo).forEach(i => i.addEventListener('change', () => { RK.pesos = Object.assign({}, RK.pesos, { [i.dataset.peso]: i.value === '' ? 0 : Number(i.value) }); if (RK.ordem !== 'pontuacao' && Object.values(RK.pesos).some(v => v)) RK.ordem = 'pontuacao'; abaRankings(alvo); }));
  $$('[data-pre]', alvo).forEach(b => b.addEventListener('click', () => { const p = PREDEFINICOES[b.dataset.pre]; RK.ordem = p.ordem; RK.pesos = Object.assign({}, p.pesos); abaRankings(alvo); }));
  const csv = $('[data-rk-csv]', alvo);
  if (csv) csv.addEventListener('click', () => descarregarCsv(`ranking-${RK.agrupar}-${diaISO(new Date())}.csv`,
    [['#', 'Nome', 'Contas', 'Pontuação'].concat(MEDIDAS.map(m => m[1]))].concat(linhas.map((o, i) => [i + 1, o.rotulo, o.contas, o.pontuacao].concat(MEDIDAS.map(([k]) => o[k]))))));
}

/* ---------------------------- De onde nos veem: países, localidades e horas por país ---------------------------- */
/** Fuso horário do telemóvel → país (estimativa: quem viaja ou usa outro fuso conta onde o telemóvel está). */
const FUSO_PAIS = (() => {
  const m = {};
  const pais = (nome, ...fusos) => fusos.forEach(f => { m[f] = nome; });
  pais('Portugal', 'Europe/Lisbon', 'Atlantic/Azores', 'Atlantic/Madeira');
  pais('Suíça', 'Europe/Zurich'); pais('França', 'Europe/Paris'); pais('Luxemburgo', 'Europe/Luxembourg'); pais('Alemanha', 'Europe/Berlin', 'Europe/Busingen');
  pais('Reino Unido', 'Europe/London'); pais('Espanha', 'Europe/Madrid', 'Atlantic/Canary', 'Africa/Ceuta'); pais('Bélgica', 'Europe/Brussels');
  pais('Países Baixos', 'Europe/Amsterdam'); pais('Irlanda', 'Europe/Dublin'); pais('Itália', 'Europe/Rome'); pais('Áustria', 'Europe/Vienna');
  pais('Andorra', 'Europe/Andorra'); pais('Mónaco', 'Europe/Monaco'); pais('Liechtenstein', 'Europe/Vaduz'); pais('Suécia', 'Europe/Stockholm');
  pais('Noruega', 'Europe/Oslo'); pais('Dinamarca', 'Europe/Copenhagen'); pais('Finlândia', 'Europe/Helsinki'); pais('Polónia', 'Europe/Warsaw');
  pais('Chéquia', 'Europe/Prague'); pais('Grécia', 'Europe/Athens'); pais('Roménia', 'Europe/Bucharest'); pais('Ucrânia', 'Europe/Kiev', 'Europe/Kyiv');
  pais('Rússia', 'Europe/Moscow'); pais('Turquia', 'Europe/Istanbul'); pais('Hungria', 'Europe/Budapest'); pais('Bulgária', 'Europe/Sofia');
  pais('Croácia', 'Europe/Zagreb'); pais('Sérvia', 'Europe/Belgrade'); pais('Malta', 'Europe/Malta'); pais('Islândia', 'Atlantic/Reykjavik');
  pais('Angola', 'Africa/Luanda'); pais('Moçambique', 'Africa/Maputo'); pais('Cabo Verde', 'Atlantic/Cape_Verde'); pais('Guiné-Bissau', 'Africa/Bissau');
  pais('São Tomé e Príncipe', 'Africa/Sao_Tome'); pais('África do Sul', 'Africa/Johannesburg'); pais('Marrocos', 'Africa/Casablanca'); pais('Nigéria', 'Africa/Lagos');
  pais('Egito', 'Africa/Cairo'); pais('Argélia', 'Africa/Algiers'); pais('Tunísia', 'Africa/Tunis'); pais('Quénia', 'Africa/Nairobi'); pais('Senegal', 'Africa/Dakar');
  pais('Namíbia', 'Africa/Windhoek'); pais('Costa do Marfim', 'Africa/Abidjan'); pais('Gana', 'Africa/Accra');
  pais('Timor-Leste', 'Asia/Dili'); pais('Macau', 'Asia/Macau'); pais('Hong Kong', 'Asia/Hong_Kong'); pais('Emirados Árabes Unidos', 'Asia/Dubai');
  pais('Catar', 'Asia/Qatar'); pais('Arábia Saudita', 'Asia/Riyadh'); pais('Japão', 'Asia/Tokyo'); pais('China', 'Asia/Shanghai'); pais('Singapura', 'Asia/Singapore');
  pais('Índia', 'Asia/Kolkata', 'Asia/Calcutta'); pais('Israel', 'Asia/Jerusalem', 'Asia/Tel_Aviv'); pais('Tailândia', 'Asia/Bangkok'); pais('Indonésia', 'Asia/Jakarta');
  pais('Coreia do Sul', 'Asia/Seoul'); pais('Filipinas', 'Asia/Manila'); pais('Koweit', 'Asia/Kuwait'); pais('Barém', 'Asia/Bahrain');
  pais('Brasil', 'America/Sao_Paulo', 'America/Fortaleza', 'America/Recife', 'America/Bahia', 'America/Manaus', 'America/Belem', 'America/Cuiaba',
    'America/Campo_Grande', 'America/Rio_Branco', 'America/Noronha', 'America/Maceio', 'America/Araguaina', 'America/Porto_Velho', 'America/Boa_Vista');
  pais('Estados Unidos', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Phoenix', 'America/Anchorage',
    'America/Detroit', 'America/Indiana/Indianapolis', 'Pacific/Honolulu', 'America/Boise');
  pais('Canadá', 'America/Toronto', 'America/Vancouver', 'America/Edmonton', 'America/Winnipeg', 'America/Halifax', 'America/St_Johns', 'America/Montreal');
  pais('México', 'America/Mexico_City', 'America/Cancun', 'America/Tijuana'); pais('Argentina', 'America/Argentina/Buenos_Aires', 'America/Buenos_Aires');
  pais('Venezuela', 'America/Caracas'); pais('Colômbia', 'America/Bogota'); pais('Peru', 'America/Lima'); pais('Chile', 'America/Santiago');
  pais('Uruguai', 'America/Montevideo'); pais('Panamá', 'America/Panama'); pais('Austrália', 'Australia/Sydney', 'Australia/Melbourne', 'Australia/Perth', 'Australia/Brisbane', 'Australia/Adelaide');
  pais('Nova Zelândia', 'Pacific/Auckland');
  return m;
})();
const paisDoFuso = f => FUSO_PAIS[f] || (!f || f === 'desconhecido' || /^(UTC|GMT|Etc\/)/.test(f) ? 'Não identificado' : 'Outro (' + f + ')');
const semAcento = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const PAIS_CONTINENTE = (() => {
  const m = {};
  const cont = (c, ...ps) => ps.forEach(p => { m[semAcento(p)] = c; });
  cont('Europa', 'Portugal', 'Suíça', 'França', 'Luxemburgo', 'Alemanha', 'Reino Unido', 'Espanha', 'Bélgica',
    'Países Baixos', 'Holanda', 'Irlanda', 'Itália', 'Áustria', 'Andorra', 'Mónaco', 'Liechtenstein', 'Suécia',
    'Noruega', 'Dinamarca', 'Finlândia', 'Polónia', 'Chéquia', 'República Checa', 'Grécia', 'Roménia', 'Ucrânia',
    'Rússia', 'Turquia', 'Hungria', 'Bulgária', 'Croácia', 'Sérvia', 'Malta', 'Islândia');
  cont('América do Norte', 'Estados Unidos', 'EUA', 'Canadá', 'México');
  cont('América do Sul e Central', 'Brasil', 'Argentina', 'Venezuela', 'Colômbia', 'Peru', 'Chile', 'Uruguai', 'Panamá');
  cont('África', 'Angola', 'Moçambique', 'Cabo Verde', 'Guiné-Bissau', 'São Tomé e Príncipe', 'África do Sul',
    'Marrocos', 'Nigéria', 'Egito', 'Argélia', 'Tunísia', 'Quénia', 'Senegal', 'Namíbia', 'Costa do Marfim', 'Gana');
  cont('Ásia', 'Timor-Leste', 'Macau', 'Hong Kong', 'Emirados Árabes Unidos', 'Catar', 'Arábia Saudita', 'Japão',
    'China', 'Singapura', 'Índia', 'Israel', 'Tailândia', 'Indonésia', 'Coreia do Sul', 'Filipinas', 'Koweit', 'Barém');
  cont('Oceânia', 'Austrália', 'Nova Zelândia');
  return m;
})();
const continenteDe = (pais, fusos) => {
  const k = semAcento(pais);
  if (PAIS_CONTINENTE[k]) return PAIS_CONTINENTE[k];
  const f = (fusos && fusos[0]) || String(pais || '');
  if (/Europe\//i.test(f)) return 'Europa';
  if (/Africa\//i.test(f)) return 'África';
  if (/Asia\//i.test(f)) return 'Ásia';
  if (/Australia\/|Pacific\//i.test(f)) return 'Oceânia';
  if (/America\//i.test(f)) return 'Américas';
  return 'Outros / Não identificado';
};

let ORIGEM_PAIS = '';
async function abaOrigem(alvo) {
  alvo.innerHTML = cartao('De onde nos veem', '<p class="suave">A carregar…</p>');
  let d, contas = [];
  try {
    carregar(true); d = await lerParticipantes();
    if (CFG.modo !== 'local' && CFG.token) { try { contas = (await rpcAdmin('bi_admin_participacao_conta', { p_periodo: 'tudo' })).lista || []; } catch (e) { /* sem contas */ } }
  } catch (e) { alvo.innerHTML = cartao('De onde nos veem', `<p class="erro">${esc(e.message)}</p><p class="suave">Se é a primeira vez, falta correr os ficheiros supabase-ranking.sql e supabase-participantes.sql no Supabase.</p>`); return; }
  finally { carregar(false); }

  // Países estimados pelo fuso horário do telemóvel (todos os dispositivos)
  const porPais = {};
  (d.fusos || []).forEach(f => { const p = paisDoFuso(f.fuso); const x = porPais[p] = porPais[p] || { pais: p, total: 0, ativos: 0, fusos: [] }; x.total += Number(f.total); x.ativos += Number(f.ativos_30d); x.fusos.push(f.fuso); });
  const paises = Object.values(porPais).sort((a, b) => b.total - a.total);
  const totalDisp = paises.reduce((n, p) => n + p.total, 0) || 1;
  const identificados = paises.filter(p => p.pais !== 'Não identificado' && !p.pais.startsWith('Outro'));
  // Países escritos pelas contas
  const declarados = (d.paises_contas || []).filter(p => p.pais !== 'Não indicado');
  const nDeclarados = {}; declarados.forEach(p => { nDeclarados[semAcento(p.pais)] = p.n; });
  const contasDe = nome => nDeclarados[semAcento(nome)] || 0;
  if (!ORIGEM_PAIS || !porPais[ORIGEM_PAIS]) ORIGEM_PAIS = (identificados[0] || paises[0] || {}).pais || '';
  const sel = porPais[ORIGEM_PAIS];
  const fusosSel = new Set(sel ? sel.fusos : []);
  const horas = Array(24).fill(0);
  (d.horas_fuso || []).filter(x => fusosSel.has(x.fuso)).forEach(x => { horas[x.hora] += Number(x.n); });
  const totH = horas.reduce((a, b) => a + b, 0);
  const rank = horas.map((v, h) => ({ v, h })).sort((a, b) => b.v - a.v).slice(0, 3).filter(x => x.v > 0);
  const contasPais = contas.filter(c => semAcento(c.pais) === semAcento(ORIGEM_PAIS)).sort((a, b) => b.participacoes - a.participacoes);

  // Árvore hierárquica: Continente → País → Cidade (juntando dispositivos por fuso + contas/localidades declaradas)
  const geoPaises = {};
  const obterPaisGeo = (nome, fusos) => {
    const k = semAcento(nome);
    if (!geoPaises[k]) geoPaises[k] = { pais: nome, continente: continenteDe(nome, fusos), total: 0, ativos: 0, contas: 0, cidades: {} };
    return geoPaises[k];
  };
  paises.forEach(p => {
    const g = obterPaisGeo(p.pais, p.fusos);
    g.total += p.total;
    g.ativos += p.ativos;
  });
  declarados.forEach(p => {
    const g = obterPaisGeo(p.pais, []);
    g.contas = Math.max(g.contas, Number(p.n) || 0);
  });
  (d.localidades_contas || []).forEach(l => {
    if (!l.localidade || l.pais === 'Não indicado') return;
    const g = obterPaisGeo(l.pais || 'Não indicado', []);
    const ck = semAcento(l.localidade);
    const cur = g.cidades[ck] || { nome: l.localidade, n: 0 };
    cur.n = Math.max(cur.n, Number(l.n) || 0);
    g.cidades[ck] = cur;
  });
  const porContinente = {};
  Object.values(geoPaises).forEach(g => {
    const c = porContinente[g.continente] = porContinente[g.continente] || { nome: g.continente, total: 0, ativos: 0, contas: 0, paises: [] };
    c.total += g.total;
    c.ativos += g.ativos;
    c.contas += g.contas;
    c.paises.push(g);
  });
  const continentes = Object.values(porContinente).sort((a, b) => (b.total - a.total) || (b.contas - a.contas));
  continentes.forEach(c => c.paises.sort((a, b) => (b.total - a.total) || (b.contas - a.contas)));
  const linhaGeo = (titulo, total, ativos, contasN, pctTxt) =>
    `<span><b>${esc(titulo)}</b></span><span class="suave" style="font-size:12px">${numero(total)} disp. · ${numero(ativos)} ativos · ${numero(contasN)} contas${pctTxt ? ` · <b>${pctTxt}</b>` : ''}</span>`;
  const arvoreGeoHtml = continentes.map(c => {
    const paisesHtml = c.paises.map(p => {
      const cids = Object.values(p.cidades).sort((a, b) => b.n - a.n);
      const cab = `<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;width:100%">${linhaGeo(p.pais, p.total, p.ativos, p.contas, pct(p.total, totalDisp))}</div>`;
      if (!cids.length) {
        return `<div style="padding:7px 10px;border-bottom:1px solid rgba(255,255,255,0.06)">${cab}<div class="mini" style="margin-top:2px">Sem cidades indicadas nas contas</div></div>`;
      }
      return `<details style="padding:7px 10px;border-bottom:1px solid rgba(255,255,255,0.06)">
        <summary style="cursor:pointer;display:flex;align-items:center;gap:6px">${cab}</summary>
        <div style="margin:6px 0 2px 16px;border-left:2px solid rgba(255,255,255,0.12);padding-left:10px">
          ${cids.map(cid => `<div style="display:flex;justify-content:space-between;padding:3px 0;font-size:13px"><span>${esc(cid.nome)}</span><b>${numero(cid.n)} conta(s)</b></div>`).join('')}
        </div>
      </details>`;
    }).join('');
    return `<details style="margin-bottom:8px;border:1px solid rgba(255,255,255,0.1);border-radius:12px;padding:8px 12px">
      <summary style="cursor:pointer;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">${linhaGeo(c.nome, c.total, c.ativos, c.contas, pct(c.total, totalDisp))}</summary>
      <div style="margin-top:8px;border-top:1px solid rgba(255,255,255,0.08)">${paisesHtml}</div>
    </details>`;
  }).join('');

  alvo.innerHTML = (d.exemplo ? '<p class="aviso mau" style="margin:0 0 14px">Modo de teste: os números são de exemplo.</p>' : '') +
    cartao('Em quantos países estamos', `<p class="suave">O país é uma <b>estimativa</b> feita pelo fuso horário do telemóvel (por exemplo, "Europe/Zurich" = Suíça), por isso conta todos os dispositivos, mesmo sem conta. Quem viaja pode contar no país onde está. As contas registadas dizem de onde nos veem, por escrito.</p>
      <div class="grelha">
        ${azulejo(numero(identificados.length), 'Países (estimados, todos os dispositivos)')}
        ${azulejo(numero(declarados.length), 'Países indicados pelas contas')}
        ${azulejo(identificados[0] ? esc(identificados[0].pais) : '—', 'País com mais dispositivos')}
        ${azulejo(pct(totalDisp - (porPais['Portugal'] || { total: 0 }).total, totalDisp), 'Fora de Portugal')}
      </div>`) +
    cartao('Mapa por Continente → País → Cidade', `<p class="suave">Clica num continente para ver os países e clica num país para abrir as cidades indicadas nas contas.</p>
      ${arvoreGeoHtml || '<p class="suave">Ainda sem dados geográficos.</p>'}`) +
    cartao('Ranking de países', `<div class="tabela-rolar"><table class="tabela tabela-numeros">
      <tr><th>#</th><th>País</th><th class="direita">Dispositivos</th><th class="direita">Ativos (30 dias)</th><th class="direita">% do total</th><th class="direita">Contas que o indicam</th></tr>
      ${paises.map((p, i) => `<tr><td>${i + 1}</td><td><b>${esc(p.pais)}</b></td><td class="direita">${numero(p.total)}</td><td class="direita">${numero(p.ativos)}</td>
        <td class="direita">${pct(p.total, totalDisp)}</td><td class="direita">${contasDe(p.pais) ? numero(contasDe(p.pais)) : '—'}</td></tr>`).join('') || '<tr><td colspan="6"><p class="suave">Ainda sem dados (a medição começa com a versão nova da app).</p></td></tr>'}
      </table></div>`) +
    cartao('Cruzar: horas de acesso por país', `<p class="suave">Escolhe um país e vê a que horas os seus utilizadores mais abrem a app (últimos 90 dias, <b>hora de Portugal</b>).</p>
      <label class="formulario" style="display:block;max-width:320px"><select data-pais style="width:100%">${paises.filter(p => p.pais !== 'Não identificado').map(p => `<option value="${esc(p.pais)}" ${p.pais === ORIGEM_PAIS ? 'selected' : ''}>${esc(p.pais)} (${numero(p.total)})</option>`).join('')}</select></label>
      <div style="margin-top:14px">${totH ? barrasHoras(horas) : '<p class="suave">Ainda sem aberturas deste país.</p>'}</div>
      ${rank.length ? `<p style="margin:10px 0 0">💡 <b>${esc(ORIGEM_PAIS)}</b>: mais movimento às ${rank.map(x => `<b>${intervaloHora(x.h)}</b>`).join(', ')} (hora de Portugal).</p>` : ''}`) +
    cartao('Localidades das contas', `<div class="tabela-rolar"><table class="tabela tabela-numeros"><tr><th>#</th><th>Localidade</th><th>País</th><th class="direita">Contas</th></tr>
      ${(d.localidades_contas || []).slice(0, 25).map((l, i) => `<tr><td>${i + 1}</td><td><b>${esc(l.localidade)}</b></td><td>${esc(l.pais)}</td><td class="direita">${numero(l.n)}</td></tr>`).join('')
        || '<tr><td colspan="4"><p class="suave">Ainda ninguém indicou a localidade.</p></td></tr>'}</table></div>`) +
    (contasPais.length ? cartao('Quem participa mais — ' + ORIGEM_PAIS, `<div class="tabela-rolar"><table class="tabela tabela-numeros">
      <tr><th>Aparece como</th><th>Localidade</th><th class="direita">Participações</th><th class="direita">Dias ativos</th><th class="direita">Aberturas</th></tr>
      ${contasPais.slice(0, 15).map(c => `<tr><td><b>${esc(c.nome)}</b></td><td>${esc(c.localidade || '—')}</td><td class="direita">${numero(c.participacoes)}</td><td class="direita">${numero(c.dias_ativos)}</td><td class="direita">${numero(c.aberturas)}</td></tr>`).join('')}</table></div>`) : '');
  const s = $('[data-pais]', alvo);
  if (s) s.addEventListener('change', () => { ORIGEM_PAIS = s.value; abaOrigem(alvo); });
}
