'use strict';
/* Telemóvel e tablet: botão de voltar em todos os ecrãs, o logótipo leva ao início
   e o "retroceder" do aparelho anda para trás dentro da plataforma em vez de sair dela. */
(() => {
  const PILHA = [];
  const irDireto = window.irPara;
  const inicio = () => (paginasDoGrupo('direto')[0] || ECRAS[0]).chave;
  const dentro = () => !$('#app').classList.contains('escondido');

  /** Ao sair do quadro, larga o ecrã inteiro (senão o ecrã seguinte ficava preso nele). */
  function largarCampo() {
    QUADRO_FS = null;
    QUADRO_CHEIO = false;
    document.body.classList.remove('modo-campo');
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) { }
    try { if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); } catch (e) { }
  }

  function mudar(ecra, aVoltar) {
    const destino = ALIAS_ECRAS[ecra] || ecra;
    const atual = ecraAtual().chave;
    if (destino !== atual) {
      if (!aVoltar) { PILHA.push(atual); history.pushState({ bi: 1 }, ''); }
      if (atual === 'quadro') largarCampo();
    }
    irDireto(destino);
  }
  window.irPara = ecra => mudar(ecra, false);

  /** Um passo atrás: primeiro fecha o que estiver por cima, depois volta ao ecrã anterior. */
  function voltar() {
    const janela = $$('.fundo-modal').pop();
    if (janela) {
      const fechar = janela.querySelector('[data-fechar-x],[data-cancelar],[data-nao],[data-fechar],.modal-x');
      if (fechar) fechar.click(); else janela.remove();
      return;
    }
    const folha = $('[data-folha-x]');
    if (folha) { folha.click(); return; }
    if (CONVERSA_ABERTA) { CONVERSA_ABERTA = null; redesenhar(); return; }
    const atual = ecraAtual().chave;
    let destino = PILHA.pop();
    while (destino === atual) destino = PILHA.pop();
    if (!destino && atual !== inicio()) destino = inicio();
    if (destino) mudar(destino, true);
    else aviso('Já estás no início.');
  }

  /** Há sempre um passo no histórico: assim o "retroceder" do aparelho fica cá dentro. */
  function guardar() {
    if (dentro() && !(history.state && history.state.bi)) history.pushState({ bi: 1 }, '');
  }
  window.addEventListener('popstate', () => { if (!dentro()) return; voltar(); guardar(); });
  document.addEventListener('pointerup', guardar, true);

  document.addEventListener('click', ev => {
    if (ev.target.closest('[data-nav-voltar]')) voltar();
    else if (ev.target.closest('[data-nav-inicio], .topo-logo, .barra-logo')) mudar(inicio(), false);
  });

  const estilo = document.createElement('style');
  estilo.textContent = `
.nav-voltar,.nav-logo{display:none}
.topo-logo,.barra-logo{cursor:pointer}
/* Telemóvel e tablet, ao alto ou deitado: Voltar em baixo à direita, Ajuda passa para a esquerda. */
@media (max-width:1100px),(pointer:coarse){
  .topo .topo-logo{display:inline-flex}
  .nav-voltar{display:inline-flex;align-items:center;gap:6px;position:fixed;right:calc(14px + env(safe-area-inset-right));bottom:calc(40px + env(safe-area-inset-bottom));z-index:110;height:46px;padding:0 18px 0 14px;border-radius:23px;border:1px solid #4a5566;background:#232b36;color:#fff;font:inherit;font-size:15px;font-weight:800;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.5)}
  .ajuda-fab{right:auto;left:calc(14px + env(safe-area-inset-left));bottom:72px}
  .qb .nav-logo{display:inline-flex;flex:0 0 auto;align-items:center;justify-content:center;background:none;border:0;padding:0;cursor:pointer}
  .qb .nav-logo img{width:32px;height:32px;border-radius:8px}
  body:has(.qb.palco) .qb-trilho,body:has(.qb:not(.palco)) .qb-corpo{padding-bottom:80px}
}
@media (max-width:860px){
  .nav-voltar{bottom:calc(var(--altura-baixo) + 14px + env(safe-area-inset-bottom))}
  .ajuda-fab{right:auto;left:14px;bottom:calc(var(--altura-baixo) + 14px + env(safe-area-inset-bottom))}
  body:has(.qb.fs) .nav-voltar{bottom:calc(40px + env(safe-area-inset-bottom))}
}
/* Ecrã inteiro: nada fica por trás dos botões ou da barra de gestos do aparelho. */
body .qb.palco.fs{box-sizing:border-box;padding-bottom:calc(8px + env(safe-area-inset-bottom));padding-left:calc(8px + env(safe-area-inset-left));padding-right:calc(8px + env(safe-area-inset-right))}
/* Quadro ao alto: as ferramentas acabam acima do Voltar, sem ficarem por baixo dele. */
@media (orientation:portrait) and (max-width:860px){
  body .qb.palco.fs .qb-trilho{grid-auto-rows:50px;align-content:start;padding-bottom:56px}
  /* Ao alto, o Voltar ocupa o lugar livre ao lado do "Tirar", bem acima da barra do telemóvel. */
  body:has(.qb.fs) .nav-voltar{right:calc(8px + env(safe-area-inset-right));bottom:calc(64px + env(safe-area-inset-bottom));width:68px;height:50px;padding:0;justify-content:center;border-radius:14px;font-size:12px;gap:2px}
}`;
  document.head.appendChild(estilo);

  const botao = document.createElement('button');
  botao.type = 'button';
  botao.className = 'nav-voltar';
  botao.dataset.navVoltar = '';
  botao.title = 'Voltar';
  botao.setAttribute('aria-label', 'Voltar');
  botao.textContent = '← Voltar';
  $('#app').appendChild(botao);
  $$('.topo-logo, .barra-logo').forEach(img => { img.alt = 'Início'; img.title = 'Início'; });
})();
