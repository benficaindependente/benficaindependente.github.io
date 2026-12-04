// =====================================================================
// Benfica Independente — assistente de IA (função "bi-assistente" do Supabase)
//
// Responde:
//   * aos adeptos no chat da app   → { modo: "adepto", id, token }
//   * aos gestores na plataforma   → { modo: "gestor", gh, mensagens: [{ eu: true|false, texto }] }
//     Entrada por email/Google: a plataforma manda também "Authorization: Bearer <sessão>", que a função
//     reencaminha ao Supabase. Entrada de emergência do dono: "gh" é a chave do GitHub (sem cabeçalho).
//
// Publicar: Supabase → Edge Functions → bi-assistente → Code → colar este ficheiro → "Deploy updates"
// (manter "Verify JWT" desligado). Ver Plataforma/LEIA-ME.md.
//
// Usa o Gemini grátis. A chave fica nos segredos do Supabase com o nome
// GEMINI_API_KEY (Edge Functions → Secrets). Nunca está na app nem na plataforma.
// Limites diários e verificação de quem pede: Plataforma/supabase-assistente.sql
// Gravar como "assistente": bi_ia_responder, em Plataforma/supabase-correcoes-2026-11-26.sql.
//
// REGRA DO BI: nunca falar dos adversários (Sporting, FC Porto e nomes
// associados). Isto é travado aqui em código, antes e depois do Gemini.
// =====================================================================

const SUPABASE_URL = "https://rpqqucqxgjkisoimstfh.supabase.co";
const CHAVE_PUBLICA = "sb_publishable_InvgB931-Wc8vFs65WWXxw_KVpMLGhH";
const DADOS = "https://raw.githubusercontent.com/benficaindependente/benfica-independente-dados/main/data/";
const GEMINI = Deno.env.get("GEMINI_API_KEY") ?? "";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// ------------------------------------------------------------ adversários

const RIVAIS = new RegExp(
  [
    // "Sporting" é sempre bloqueado, menos quando é o nome de outro clube (Farense, Espinho, Pombal, Braga, Covilhã).
    "sporting(?!\\s+(?:clube\\s+(?:(?:de|da|do|das|dos)\\s+(?!portugal(?![a-zà-ÿ]))[a-zà-ÿ]|[a-zà-ÿ]+ense(?![a-zà-ÿ]))|(?:(?:de|da|do)\\s+)?(?:braga|covilh|espinho|pombal|farense|olhanense)))", "\\bscp\\b", "sportinguist", "lagart", "alvalade",
    "le[õo]es\\s+de\\s+alvalade", "\\bverde[\\s-]e[\\s-]branc", "varandas",
    "f\\.?\\s?c\\.?\\s?porto", "\\bfcp\\b", "futebol\\s+clube\\s+do\\s+porto", "portist", "drag[ãa]o", "drag[õo]es",
    "tripeir", "\\bazul[\\s-]e[\\s-]branc", "pinto\\s+da\\s+costa", "villas[\\s-]?boas", "estádio\\s+do\\s+drag",
    // "Porto" sozinho (o clube), mas não "Casa do Benfica do Porto" nem "Porto Salvo", "Porto de Mós"...
    "(?<!benfica\\s(?:do|de)\\s)\\bporto\\b(?!\\s+(?:salvo|de\\s+m[óo]s|santo|alegre|moniz|covo|brand))",
  ].join("|"),
  "i",
);
const falaDeRivais = (t: string) => RIVAIS.test(t);

const SEM_RIVAIS = "Desse assunto não falamos aqui. 😉 Pergunta-me antes sobre o Benfica, a app ou o Benfica Independente.";

// ------------------------------------------------------------ conhecimento

const APP = `
A APP BENFICA INDEPENDENTE (Android, grátis):
- Separadores em baixo: Início, Artigos, Podcasts, Vídeos e Benfica.
- Início: destaque do momento (ou "Quem somos"), direto do YouTube quando há, últimos episódios, "Continuar a ouvir", cartão do Patreon, avisos e eventos do BI.
- Artigos: todos os artigos do site benficaindependente.com, por temas, e as notícias do BI no topo.
- Podcasts: os programas do BI. Ao tocar, ouve-se o vídeo correspondente do YouTube (o som continua com o ecrã desligado). Tem barra de tempo para avançar.
- Vídeos: vídeos do canal do Benfica Independente no YouTube, tocam dentro da app; botão de ecrã inteiro.
- Benfica: história e dados do clube, botões "Agenda" (todos os jogos marcados de todas as modalidades) e "Resultados Modalidades" (basquetebol, futsal, hóquei, andebol, voleibol…, com vitórias/empates/derrotas e forma), jogos e classificações do futebol.
- Jogo do dia: marcador em direto, golos e onzes, com notificações.
- Menu ⋮ (canto de cima): Alertas e toques (escolher que notificações receber, horário de silêncio, esconder texto no ecrã bloqueado), Quem somos, Site, Redes sociais, Falar connosco (este chat), Contacto (formulário).
- Android Auto: no carro aparece a pasta "Vídeos" com o Direto em primeiro lugar, e os programas.
- Barra por cima do menu: alterna entre o Patreon e anúncios de parceiros.
- Problemas comuns: se o som parar com o ecrã desligado, tirar a app da poupança de bateria nas definições do Android; para notificações, ver "Alertas e toques" e permitir notificações à app.
- Novidades: lupa no topo para pesquisar tudo de uma vez (episódios, vídeos, programas, artigos); carregar sem largar num episódio para o partilhar (WhatsApp, etc.); no ecrã do vídeo/episódio há "Velocidade" e "Temporizador" para adormecer; sondagens do BI e "Homem do jogo" aparecem no topo do Início enquanto estão abertas (um voto por telemóvel); o resultado fica 48 horas por baixo do "Feito por benfiquistas"; depois as sondagens vão para "Histórico de sondagens" no menu ⋮ e o Homem do jogo fica na ficha do jogo (o Homem do jogo abre no fim do jogo e fica 24 horas a votação, com percentagens e número de votantes à vista); puxar para baixo em qualquer separador atualiza; festejo no ecrã quando o Benfica marca com a app aberta.
- Apoiar o BI: Patreon ${"https://www.patreon.com/c/slbindependente/home"}. Site: https://www.benficaindependente.com. YouTube: https://www.youtube.com/@slbindependente. Email: info@benficaindependente.com.
`;

const plataforma = (aprovacoes: number) => `
A PLATAFORMA DE GESTÃO (https://benficaindependente.github.io) — para os gestores do BI:
- Entrada: com a conta Google (botão "Entrar com a conta Google") ou com email e palavra-passe. Na primeira vez carrega-se em "Primeiro acesso" e confirma-se o email; há "Esqueci-me da palavra-passe". Só entra quem um dono acrescentou em Administradores. Não é preciso conta GitHub (a chave do GitHub é só um acesso de emergência do dono). Instala-se no telemóvel com "Adicionar ao ecrã principal".
${aprovacoes < 2
  ? "- APROVAÇÕES: a plataforma está em FASE DE TESTES e basta 1 administrador: o que se cria, altera ou apaga (e as sondagens) é publicado logo, sem ninguém rever. Confirmar bem antes de gravar. Em produção voltam a ser precisas 2 aprovações."
  : '- REGRA DAS 2 APROVAÇÕES: tudo o que se cria, altera ou apaga (notícias, destaques, anúncios, publicações, avisos) só chega à app depois de 2 administradores diferentes aprovarem. Quem cria já conta como 1. Uma alteração a algo publicado só muda na app quando for aprovada; até lá a app mostra a versão antiga. Para aprovar: abrir o item e carregar em "Aprovar".'}
- Painel e alertas: o que espera pela tua aprovação, mensagens por responder, alertas (robô parado há mais de 12 horas, robô com erros, agente do robô sem chave, jogos com prognósticos por fechar há mais de 24 horas, campanhas pagas que chegaram ao máximo).
- Notícias: título, resumo, texto completo, foto opcional (é reduzida automaticamente), ligação, assinatura. Aparecem no topo de Artigos.
- Destaques: substituem o "Quem somos" no topo do Início entre as datas escolhidas (campos "Começa em" e "Termina em"); foto opcional (sem foto ficam as fotos do estádio) e botão com ligação.
- Anúncios: texto curto, logótipo quadrado, ligação e frequência de 1 a 5 (2 = aparece o dobro). Aparecem na barra por cima do menu da app, a alternar com o Patreon.
- Publicações: foto com texto e botão, e escolhe-se em que ecrãs da app aparecem (Início, Artigos, Podcasts, Vídeos, Benfica, Agenda).
- Avisos: "mensagem" (só texto), "publicidade" (imagem com legenda e ligação) ou "evento" (data e hora, local, ligação para inscrição). Podem enviar notificação para os telemóveis (caixa "Notificação").
- Todos os conteúdos têm datas opcionais de início e fim e a caixa "Ativo".
- Publicidade paga (dentro de anúncios, publicações, destaques e avisos): marcar "É publicidade paga?", anunciante, contacto, como paga (valor fixo, CPM = € por 1000 visualizações, CPC = € por clique, CPA = € por venda), preço, máximo a cobrar, vendas conseguidas, notas internas. Estes dados são privados (ficam no Supabase, nunca aparecem na app).
- Monetização: visualizações, cliques, pessoas diferentes, valor ganho por anúncio e total, receitas de outras origens (Patreon, YouTube…), relatório para enviar ao anunciante. As ligações dos anúncios levam a marca "benficaindependente" para o anunciante ver as visitas no Google Analytics dele.
- Mensagens: conversas do chat e do formulário da app. Responder aparece na app do adepto com notificação. Estados: nova, respondida, fechada; pode-se apagar.
- Gestores (contacto): as pessoas que o adepto pode escolher no chat e no formulário (nome, função, email, ativo, ordem).
- Programas dos vídeos: corrigir em que programa fica cada vídeo.
- Administradores: um dono acrescenta o nome e o email de cada pessoa; só um dono muda a lista. Depois a pessoa entra com Google (o mesmo email) ou faz "Primeiro acesso".
- Versões da app: número da versão, notas, ligação para descarregar o APK e se é obrigatória. Não prometas que a app avisa sozinha de uma versão nova: convém avisar as pessoas diretamente.
- Definições: repositório, ramo, modo de teste. Não mexer sem certeza.
- "O que queres fazer?": ecrã de entrada com botões grandes para as tarefas habituais e "Modelos prontos" (jantar de adeptos, novo episódio, hoje há direto, parceiro novo, Patreon, comunicado).
- Avisos agendados: no aviso, preencher "Enviar no dia e hora" para a notificação sair nessa altura.
- Sondagens e Homem do jogo: criar sondagem (pergunta, 2 a 6 respostas, data e hora de fim obrigatória); ${aprovacoes < 2 ? "na fase de testes fica logo publicada" : "precisa da aprovação de outro administrador"}; aparece no topo do Início da app até à data de fim; o resultado fica 48 horas e depois vai para o histórico (menu ⋮ da app). O Homem do jogo é automático: abre no fim de cada jogo da equipa principal, 24 horas de votação, e fica na ficha do jogo.
- Estatísticas da app: aberturas, pessoas por dia, separadores e programas mais ouvidos (anónimo).
- Registo de atividade: quem criou, aprovou, alterou ou apagou o quê e quando.
- O "robô" corre no GitHub e atualiza agenda, resultados e vídeos sozinho. Um "despertador" tenta lançá-lo de 10 em 10 minutos, mas pode haver atrasos (às vezes de horas): nunca prometas quando é que um dado aparece. O que se publica na plataforma demora uns minutos a aparecer na app.
- Fotos: a plataforma reduz e comprime automaticamente; preferir fotos na horizontal.
`;

const REGRAS_COMUNS = `
REGRAS OBRIGATÓRIAS:
- Escreve sempre em português de Portugal, de forma simples, simpática e curta (normalmente 1 a 4 frases). Usa emojis raramente (no máximo um, e nem sempre).
- NUNCA fales do Sporting Clube de Portugal nem do Futebol Clube do Porto, nem de nada associado (nomes, alcunhas, abreviaturas, estádios, presidentes, jogadores, jogos contra eles). Se perguntarem, responde só: "${SEM_RIVAIS}" — sem mais nada e sem dizer que passas a mensagem a alguém.
- Não inventes. Se não souberes, diz que não sabes.
- Não dês opiniões polémicas, não insultes ninguém, não fales de política nem de apostas.
- Não peças dados pessoais (morada, número de cartão, palavras-passe).
`;

function regrasAdepto(gestores: { nome: string; funcao: string }[], contexto: string) {
  const g = gestores.length ? gestores.map((x) => `${x.nome}${x.funcao ? " (" + x.funcao + ")" : ""}`).join(", ") : "a equipa do BI";
  return `És o assistente automático do Benfica Independente (BI), um projeto de adeptos do Sport Lisboa e Benfica
(site, podcasts, vídeos no YouTube e esta app). Estás no chat "Falar com o BI" da app.
És uma IA: nunca digas que és uma pessoa. Quem pode responder pessoalmente: ${g}.
Quando a pessoa precisar de algo que só a equipa resolve (parcerias, publicidade, propostas, queixas, entrevistas,
assuntos pessoais), diz que a mensagem fica guardada e que um elemento do BI responde aqui no chat assim que puder.
Não prometas prazos nem decisões em nome do BI.
${REGRAS_COMUNS}
${APP}
DADOS DE HOJE (agenda e resultados do Benfica, para responder a perguntas sobre jogos):
${contexto}`;
}

const regrasGestor = (aprovacoes: number) => `És o assistente de ajuda dos gestores do Benfica Independente (BI). Ajudas a usar a plataforma de gestão e
a perceber a app. Os gestores não são técnicos: explica passo a passo, com os nomes exatos dos botões e ecrãs, em frases curtas.
Também podes ajudar a escrever textos (notícias, avisos, destaques, anúncios, respostas a adeptos) em bom português de Portugal.
Se a dúvida for sobre algo que a plataforma não faz, diz isso claramente e sugere falar com quem montou a app.
${REGRAS_COMUNS}
${plataforma(aprovacoes)}
${APP}`;

// ------------------------------------------------------------ dados do dia

async function contextoDoDia(): Promise<string> {
  const ler = async (f: string) => {
    try {
      const r = await fetch(DADOS + f, { signal: AbortSignal.timeout(6000) });
      return r.ok ? await r.json() : [];
    } catch { return []; }
  };
  const [agenda, resultados] = await Promise.all([ler("agenda.json"), ler("results.json")]);
  const agora = Date.now();
  const fmt = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  // Equipa principal de futebol: competições seniores, sem formação, equipa B nem femininas.
  // Equipa principal de futebol (a mesma regra da app: ClubRepository.equipaPrincipal).
  const principal = (sport: string, titulo: string, detalhe: string) => {
    const t = `${titulo} ${detalhe}`;
    if (sport !== "Futebol" || /sub[\s-]?\d|\bu-?\d{2}\b|under[\s-]?\d|jovem|youth|next gen|juniores|juvenis|iniciados|infantis|benjamins|traquinas|feminin|segunda liga|liga 3|revela[çc][ãa]o|international cup|premier league|futsal|\bB\b|confer[êe]ncia de imprensa|treino|apresenta[çc][ãa]o/i.test(t)) return false;
    if (/liga portugal(?!\s*2\b)|ta[çc]a de portugal|ta[çc]a da liga|liga dos campe[õo]es|champions|liga europa|liga confer[êe]ncia|conference league|superta[çc]a|mundial de clubes|club world cup|intercontinental|eus[ée]bio cup/i.test(t)) return true;
    return /particular|amig[áa]vel|friendly|pr[ée][\s-]?[ée]poca|torneio|trof[ée]u|\bcup\b|\btaça\b(?!\s+(?:de\s+portugal|da\s+liga))/i.test(t) && /\bvs\b/i.test(titulo) && /Benfica(?!\s+B\b)/.test(titulo);
  };
  const etiqueta = (sport: string, titulo: string, detalhe: string) => principal(sport, titulo, detalhe) ? "Futebol (EQUIPA PRINCIPAL)" : sport;
  const vistos = (Array.isArray(agenda) ? agenda : [])
    .filter((j: any) => j.t > agora - 3 * 3600_000 && !falaDeRivais(`${j.title} ${j.detail} ${j.loc}`))
    .sort((a: any, b: any) => a.t - b.t);
  // Os próximos jogos da equipa principal e, de cada modalidade, os 3 seguintes.
  const porMod = new Map<string, number>();
  const prox = vistos.filter((j: any) => {
    const k = etiqueta(j.sport, j.title, j.detail);
    const n = porMod.get(k) ?? 0;
    porMod.set(k, n + 1);
    return n < (k.includes("PRINCIPAL") ? 5 : 3);
  }).slice(0, 40)
    .map((j: any) => `- ${etiqueta(j.sport, j.title, j.detail)}: ${j.title} — ${fmt.format(new Date(j.t))}${j.detail ? " — " + j.detail : ""}${j.loc ? " — " + j.loc : ""}`);
  // Últimos resultados: até 4 por modalidade (a lista vem do mais recente para o mais antigo).
  const porModRes = new Map<string, number>();
  const res = (Array.isArray(resultados) ? resultados : [])
    .filter((r: any) => !falaDeRivais(`${r.h} ${r.a} ${r.v}`))
    .filter((r: any) => { const k = etiqueta(r.s, `${r.h} vs ${r.a}`, r.c); const n = porModRes.get(k) ?? 0; porModRes.set(k, n + 1); return n < 4; })
    .slice(0, 50)
    .map((r: any) => `- ${etiqueta(r.s, `${r.h} vs ${r.a}`, r.c)}: ${r.h} ${r.hg}–${r.ag} ${r.a} (${r.c}, ${r.d})`);
  return `Hoje é ${fmt.format(new Date())}.
Quando perguntarem pelo "próximo jogo" ou "último jogo" do Benfica sem dizer a modalidade, responde com a EQUIPA PRINCIPAL de futebol. Os jogos de formação (Sub-15, Sub-17, Sub-19, Sub-23), equipa B, femininas e outras modalidades só quando os pedirem.
Próximos jogos:
${prox.join("\n") || "- (sem dados)"}
Últimos resultados (do mais recente para o mais antigo):
${res.join("\n") || "- (sem dados)"}`;
}

// ------------------------------------------------------------ Supabase

async function rpc(fn: string, args: unknown, cabecalhos: Record<string, string> = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: CHAVE_PUBLICA, "Content-Type": "application/json", ...cabecalhos },
    body: JSON.stringify(args),
  });
  const t = await r.text();
  const j = t ? JSON.parse(t) : null;
  if (!r.ok) throw new Error((j && j.message) || `Supabase ${r.status}`);
  return j;
}

/**
 * Grava a resposta da IA na conversa. Usa a chave de serviço, que o Supabase dá sozinho às Edge Functions
 * (SUPABASE_SERVICE_ROLE_KEY): não é preciso criar nem colar segredo nenhum. Se o SQL novo ainda não tiver
 * sido corrido, grava como antes.
 */
async function gravarResposta(id: string, token: string, texto: string) {
  const servico = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (servico) {
    try {
      await rpc("bi_ia_responder", { p_id: id, p_token: token, p_texto: texto }, { apikey: servico, Authorization: `Bearer ${servico}` });
      return;
    } catch (e) {
      console.log("bi_ia_responder:", e instanceof Error ? e.message : "erro");
    }
  }
  await rpc("bi_enviar", { p_id: id, p_token: token, p_texto: texto, p_autor: "assistente" });
}

/** Fase de testes (1 aprovação) ou produção (2): o valor em vigor está no Supabase. */
async function aprovacoesEmVigor(): Promise<number> {
  try { return (await rpc("bi_modo_teste", {})) === false ? 2 : 1; } catch { return 1; }
}

// ------------------------------------------------------------ Gemini

let modelos: string[] | null = null;

/**
 * Escolhe sozinho os modelos (os nomes mudam com o tempo). Só "flash-lite" (regra do BI):
 * no plano grátis respondem em 1 a 5 segundos.
 */
async function escolherModelos(): Promise<string[]> {
  if (modelos) return modelos;
  try {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": GEMINI } });
    const nomes = (((await r.json()).models ?? []) as any[])
      .filter((m) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
      .map((m) => String(m.name).split("/").pop()!)
      .filter((n) => n.startsWith("gemini") && n.includes("flash") && !/image|tts|audio|live|exp|thinking|transcribe|omni/.test(n));
    const versao = (n: string) => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) ?? [])[1] ?? "0");
    const ordem = (lista: string[]) => lista.sort((a, b) => versao(b) - versao(a) || Number(a.includes("preview")) - Number(b.includes("preview")));
    const lite = ordem(nomes.filter((n) => n.includes("lite") && !n.includes("latest")));
    const lista = [
      ...(nomes.includes("gemini-flash-lite-latest") ? ["gemini-flash-lite-latest"] : []),
      ...lite.slice(0, 3),
    ];
    if (lista.length) modelos = lista;
  } catch { /* usa os de reserva */ }
  return modelos ?? ["gemini-flash-lite-latest", "gemini-3.5-flash-lite"];
}

type Turno = { role: "user" | "model"; parts: { text: string }[] };

async function perguntar(sistema: string, turnos: Turno[]): Promise<{ texto: string | null; tentativas: string[] }> {
  const tentativas: string[] = [];
  if (!turnos.length) return { texto: null, tentativas };
  const fim = Date.now() + 60_000;   // nunca mais de um minuto no total
  for (const modelo of await escolherModelos()) {
    const resta = fim - Date.now();
    if (resta < 5_000) break;
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: sistema }] }, contents: turnos,
          generationConfig: { temperature: 0.4, maxOutputTokens: 700 },
        }),
        signal: AbortSignal.timeout(Math.min(20_000, resta)),
      });
      tentativas.push(`${modelo}: ${r.status}`);
      if (!r.ok) continue;                                   // 429 sem pedidos grátis / 503 ocupado: modelo seguinte
      const d = await r.json();
      const texto = (d.candidates?.[0]?.content?.parts ?? []).filter((p: any) => !p.thought).map((p: any) => p.text ?? "").join("").trim();
      if (texto) return { texto, tentativas };
    } catch (e) { tentativas.push(`${modelo}: ${e instanceof Error ? e.name : "erro"}`); }
  }
  return { texto: null, tentativas };
}

/** Junta mensagens seguidas do mesmo lado e garante que começa no utilizador. */
function arrumar(turnos: Turno[]): Turno[] {
  const out: Turno[] = [];
  for (const t of turnos) {
    if (!t.parts[0].text.trim()) continue;
    const ult = out[out.length - 1];
    if (ult && ult.role === t.role) ult.parts[0].text += "\n" + t.parts[0].text;
    else out.push({ role: t.role, parts: [{ text: t.parts[0].text }] });
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}

// ------------------------------------------------------------ pedidos

const resposta = (corpo: unknown, estado = 200) =>
  new Response(JSON.stringify(corpo), { status: estado, headers: { ...CORS, "Content-Type": "application/json" } });

async function adepto(id: string, token: string) {
  const c = await rpc("bi_ia_conversa", { p_id: id, p_token: token });
  if (c.limite) return resposta({ limite: true });
  const msgs = (c.mensagens ?? []) as { autor: string; nome: string; texto: string }[];
  const ultima = [...msgs].reverse().find((m) => m.autor === "adepto")?.texto ?? "";
  let texto: string | null = null;
  let tentativas: string[] = [];
  let rival = false;
  if (falaDeRivais(ultima)) {
    texto = SEM_RIVAIS;
    rival = true;
  } else {
    // Mensagens antigas sobre adversários não vão para a IA.
    const turnos = arrumar(msgs.filter((m) => !falaDeRivais(m.texto)).map((m) => ({
      role: m.autor === "adepto" ? "user" : "model",
      parts: [{ text: m.autor === "gestor" ? `[Resposta de ${m.nome || "um gestor"} do BI] ${m.texto}` : m.texto }],
    } as Turno)));
    if (!turnos.length) {
      texto = SEM_RIVAIS;
      rival = true;
    } else {
      const res = await perguntar(regrasAdepto(c.gestores ?? [], await contextoDoDia()), turnos);
      texto = res.texto;
      tentativas = res.tentativas;
      if (texto && falaDeRivais(texto)) { texto = SEM_RIVAIS; rival = true; }
    }
  }
  if (!texto) { console.log("sem resposta:", tentativas.join(" | ")); return resposta({ erro: "sem resposta" }, 503); }
  await gravarResposta(id, token, texto);
  return resposta({ texto, rival });
}

async function gestor(gh: string, mensagens: { eu: boolean; texto: string }[], sessao: string) {
  // Com sessão (email/Google), o Supabase sabe quem é pelo cabeçalho; sem ela, confirma a chave GitHub em "gh".
  const g = await rpc("bi_ia_gestor", { p_gh: gh }, sessao ? { Authorization: sessao } : {});
  if (g.limite) return resposta({ limite: true });
  const lista = (mensagens ?? []).slice(-16).map((m) => ({ eu: !!m.eu, texto: String(m.texto ?? "").slice(0, 4000) }));
  const ultima = [...lista].reverse().find((m) => m.eu)?.texto ?? "";
  if (falaDeRivais(ultima)) return resposta({ texto: SEM_RIVAIS, rival: true });
  const turnos = arrumar(lista.filter((m) => !falaDeRivais(m.texto))
    .map((m) => ({ role: m.eu ? "user" : "model", parts: [{ text: m.texto }] } as Turno)));
  if (!turnos.length) return resposta({ texto: SEM_RIVAIS, rival: true });
  const res = await perguntar(regrasGestor(await aprovacoesEmVigor()), turnos);
  let texto = res.texto;
  if (!texto) { console.log("sem resposta:", res.tentativas.join(" | ")); return resposta({ erro: "sem resposta" }, 503); }
  if (falaDeRivais(texto)) texto = SEM_RIVAIS;
  return resposta({ texto });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resposta({ erro: "só POST" }, 405);
  if (!GEMINI) return resposta({ erro: "falta a chave GEMINI_API_KEY nos segredos do Supabase" }, 503);
  try {
    const b = await req.json();
    if (b.modo === "adepto" && b.id && b.token) return await adepto(String(b.id), String(b.token));
    const a = req.headers.get("authorization") ?? "";
    const sessao = /^Bearer eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(a) ? a : "";
    if (b.modo === "gestor" && (b.gh || sessao)) {
      // Só reencaminha sessões de utilizador (começam por "eyJ"); a chave pública não é uma sessão.
      return await gestor(String(b.gh ?? ""), b.mensagens, sessao);
    }
    return resposta({ erro: "pedido inválido" }, 400);
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    if (/jwt/i.test(m)) return resposta({ erro: "sessão expirada" }, 401);
    return resposta({ erro: m === "sem acesso" ? "sem acesso" : m }, m === "sem acesso" || m.includes("não encontrada") ? 403 : 500);
  }
});
