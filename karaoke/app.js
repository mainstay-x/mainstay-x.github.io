(async () => {
  const $ = id => document.getElementById(id);
  const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const { ler, gravar } = Inicio;
  const novoId = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
  const IOS = Inicio.ios;
  const INSTALADO = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const COMPARTILHAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2"/></svg>';

  const musicas = window.CATALOGO.map(([n, titulo, artista, g]) => ({ n, titulo, artista, g, chave: norm(`${titulo} ${artista}`) }));
  let genero = 'Todas';
  let nome = ler('nome'), chaveAvisos = '', avisos = 'nao', ativando = false, instalar = null;
  let estado = { aberto: false, limite: 0, atual: null, fila: [] }, recebido = false, programa = false;
  let canal = null, dentro = false, ligando = false, religar = null, tentativas = 0, semSala = false;
  let escolhida = null, enviando = null, busca = null, vezVista = '';

  if (!Inicio.chave) { Inicio.chave = await Canal.criarIdentidade(); gravar('chave', Inicio.chave); }
  const eu = await Canal.identidade(Inicio.chave), dono = eu.dono;

  function el(tag, texto, classe) {
    const e = document.createElement(tag);
    if (texto !== undefined) e.textContent = texto;
    if (classe) e.className = classe;
    return e;
  }

  function botao(texto, acao, classe) {
    const b = el('button', texto, classe);
    b.type = 'button';
    b.onclick = acao;
    return b;
  }

  function mandar(m) { return !!(canal && dentro && canal.mandar(m)); }

  // A ligação com a TV abre logo; a chave dos avisos vem em paralelo, sem atrasar a fila.
  function conectar() {
    clearTimeout(religar);
    if (!nome || !Inicio.sala || semSala) return;
    if (!canal) abrirCanal();
    if (!chaveAvisos) buscarChave();
  }

  function abrirCanal() {
    canal = Canal.abrir(Inicio.sala, 'celular', {
      recebe: receber,
      presenca: lista => { programa = lista.some(p => p.papel === 'programa'); desenharFaixa(); },
      situacao: ligado => {
        dentro = ligado;
        if (ligado) {
          mandar({ t: 'ola' });
          if (enviando) mandar(enviando.m);
          if (busca && !busca.pronta) mandar(busca.m);
        }
        desenharFaixa();
        convites();
      },
      falhou: () => { if (Date.now() - ultimaVolta > 3000) reconectar(); }
    });
  }

  async function buscarChave() {
    if (ligando) return;
    ligando = true;
    let r;
    try { r = await Canal.chamar('chave', { sala: Inicio.sala }); } catch { r = null; }
    ligando = false;
    if (r && (r.status === 404 || r.status === 400)) {
      semSala = true;
      if (canal) { canal.fechar(); canal = null; dentro = false; }
      mostrarEntrada('Essa sala não está aberta. Escaneie de novo o QR Code da TV.', true);
      return;
    }
    if (!r || !r.publica) { religar = setTimeout(buscarChave, Math.min(15000, 1000 * 1.6 ** tentativas++)); return; }
    tentativas = 0;
    chaveAvisos = r.publica;
    avisos = ler('avisos-' + Inicio.sala) === chaveAvisos && permissao() === 'granted' ? 'sim' : 'nao';
    if (permissao() === 'granted') inscrever().catch(() => {});
    convites();
  }

  let ultimaVolta = 0;
  function reconectar() {
    if (canal) { canal.fechar(); canal = null; dentro = false; }
    ultimaVolta = Date.now();
    conectar();
  }

  // Com a tela apagada ou o app em segundo plano, o celular costuma derrubar a ligação sem avisar.
  // Ao voltar, a ligação é refeita, para o pedido não cair numa ligação morta.
  let escondido = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { escondido = Date.now(); return; }
    if (!dentro || Date.now() - escondido > 4000) reconectar(); else mandar({ t: 'ola' });
  });
  addEventListener('online', () => { if (!dentro) reconectar(); });

  function receber(m) {
    if (m.t === 'estado') {
      estado = { aberto: !!m.aberto, limite: m.limite | 0, atual: m.atual || null, fila: Array.isArray(m.fila) ? m.fila : [] };
      recebido = true;
      programa = true;
      desenhar();
    } else if (m.para !== dono) return;
    else if (m.t === 'resposta') responder(m);
    else if (m.t === 'resultados') { if (busca && m.busca === busca.m.busca) { busca.pronta = true; mostrarAchados(m); } }
  }

  function mostrarEntrada(erro = '', pedirSala = !Inicio.sala) {
    $('app').hidden = true;
    $('entrada').hidden = false;
    $('campoSala').hidden = !pedirSala;
    $('nome').value = nome;
    $('erroEntrada').textContent = erro;
  }

  function mostrarApp() {
    $('entrada').hidden = true;
    $('app').hidden = false;
    $('trocarNome').textContent = nome;
    Inicio.lembrar();
    desenharFaixa();
    convites();
    conectar();
  }

  $('formEntrada').onsubmit = e => {
    e.preventDefault();
    const novo = $('nome').value.trim().slice(0, 40);
    if (!$('campoSala').hidden && !Inicio.entrarNa($('codigo').value)) { $('erroEntrada').textContent = 'Escaneie o QR Code da TV. O código tem 6 letras e números e fica embaixo dele.'; $('codigo').focus(); return; }
    if (!novo) { $('erroEntrada').textContent = 'Escreva seu nome. Ele aparece na TV quando chegar a sua vez.'; $('nome').focus(); return; }
    nome = novo;
    gravar('nome', nome);
    if (semSala) { semSala = false; recebido = false; chaveAvisos = ''; reconectar(); }
    mostrarApp();
  };
  $('trocarNome').onclick = () => mostrarEntrada();

  function podePedir() { return dentro && recebido && programa && estado.aberto; }

  let faixaDepois = null;
  function desenharFaixa() {
    clearTimeout(faixaDepois);
    const pronto = dentro && recebido;
    const frase = !dentro ? 'Conectando ao karaokê...' : !programa ? 'O karaokê está desconectado. Você ainda pode procurar músicas.' : !recebido ? 'Conectando ao karaokê...' : !estado.aberto ? 'Os pedidos pelo celular estão fechados.' : '';
    const pintar = () => { $('faixa').textContent = frase; $('faixa').hidden = !frase; };
    if (!pronto && $('faixa').hidden) faixaDepois = setTimeout(pintar, 1500); else pintar();
    $('enviar').disabled = !!enviando || !podePedir();
  }

  function meus() { return estado.fila.map((f, i) => ({ ...f, pos: i + 1 })).filter(f => f.dono && f.dono === dono); }

  function desenhar() {
    desenharFaixa();
    const { atual, fila } = estado, minhas = meus(), canto = !!atual && atual.dono === dono;

    $('bilhete').hidden = !canto && !minhas.length;
    $('bilhete').classList.toggle('cantando', canto);
    if (canto || minhas.length) {
      const f = canto ? atual : minhas[0];
      $('bilheteNumero').textContent = canto ? '' : f.pos;
      $('bilheteFrase').textContent = canto ? 'É a sua vez!' : f.pos === 1 ? 'Você é o próximo' : 'Seu número na fila';
      $('bilheteMusica').textContent = f.titulo;
    }

    $('filaTotal').textContent = fila.length || '';
    $('agora').hidden = !atual;
    if (atual) {
      $('agoraCantor').textContent = atual.cantor || atual.titulo;
      $('agoraMusica').textContent = atual.cantor ? atual.titulo : atual.artista;
    }
    $('filaVazia').hidden = fila.length > 0 || !!atual;
    $('fila').replaceChildren(...fila.map((f, i) => {
      const meu = f.dono && f.dono === dono, li = el('li', undefined, meu ? 'meu' : ''), info = el('div', f.cantor || f.titulo);
      info.append(el('small', f.cantor ? f.titulo : f.artista));
      li.append(el('span', i + 1), info);
      if (meu) {
        const b = botao('Tirar', async () => {
          b.disabled = true;
          const ass = await eu.assinar(['tirar', Inicio.sala, f.pedido]);
          if (!mandar({ t: 'tirar', pedido: f.pedido, pub: eu.pub, ass })) b.disabled = false;
        });
        b.setAttribute('aria-label', `Tirar ${f.titulo} da fila`);
        li.append(b);
      }
      return li;
    }));

    if (!$('folhaPronto').hidden && $('folha').open && $('folhaPronto').dataset.pedido) {
      const f = minhas.find(x => x.pedido === $('folhaPronto').dataset.pedido);
      if (f) mostrarNumero(f.pos);
    }
    if (canto && atual.pedido !== vezVista) {
      vezVista = atual.pedido;
      $('vezMusica').textContent = `${atual.titulo}. Pode ir para o microfone.`;
      if ($('folha').open) $('folha').close();
      if (!$('vez').open) $('vez').showModal();
      navigator.vibrate?.([300, 120, 300, 120, 600]);
    }
    if (!canto && $('vez').open) $('vez').close();
  }
  $('vezFechar').onclick = () => $('vez').close();

  function irPara(fila) {
    $('abaFila').hidden = !fila;
    $('abaMusicas').hidden = fila;
    (fila ? $('irFila') : $('irMusicas')).setAttribute('aria-current', 'page');
    (fila ? $('irMusicas') : $('irFila')).removeAttribute('aria-current');
    scrollTo(0, 0);
  }
  $('irMusicas').onclick = () => irPara(false);
  $('irFila').onclick = $('bilhete').onclick = () => irPara(true);

  function desenharGeneros() {
    $('generos').replaceChildren(...['Todas', ...new Set(musicas.map(m => m.g))].map(g => {
      const b = botao(g, () => {
        genero = g;
        for (const o of $('generos').children) o.setAttribute('aria-pressed', o === b);
        desenharLista();
      });
      b.setAttribute('aria-pressed', g === genero);
      return b;
    }));
  }

  function linha(titulo, artista, acao) {
    const li = el('li'), b = botao(titulo, acao);
    b.append(el('small', artista));
    li.append(b);
    return li;
  }

  function desenharLista() {
    const texto = $('busca').value.trim(), termos = norm(texto).split(' ').filter(Boolean);
    const casam = musicas.filter(m => (/^\d{4}$/.test(texto) ? String(m.n) === texto || m.chave.includes(texto) : termos.every(t => m.chave.includes(t))));
    const doGenero = casam.filter(m => genero === 'Todas' || m.g === genero), achadas = doGenero.length || !termos.length ? doGenero : casam;
    $('lista').replaceChildren(...achadas.map(m => linha(m.titulo, m.artista, () => abrirFolha({ titulo: m.titulo, artista: m.artista, musica: m.n }))));
    busca = null;
    $('fora').hidden = texto.length < 3 || /^\d+$/.test(texto);
    if (!$('fora').hidden) oferecer(texto, achadas.length ? 'Não é nenhuma dessas?' : 'Essa música não está no catálogo.');
  }

  function oferecer(texto, frase, rotulo = 'Buscar no YouTube') {
    $('fora').replaceChildren(el('p', frase), botao(rotulo, () => procurar(texto), 'forte'));
  }

  function procurar(texto) {
    if (!podePedir()) { oferecer(texto, 'O karaokê não está recebendo pedidos agora.', 'Tentar de novo'); return; }
    const minha = busca = { m: { t: 'buscar', busca: novoId(), texto: texto.slice(0, 100), pub: eu.pub }, texto, pronta: false };
    $('fora').replaceChildren(el('p', 'Procurando no YouTube...'));
    mandar(minha.m);
    setTimeout(() => { if (busca === minha && !minha.pronta) { minha.pronta = true; mostrarAchados({ motivo: 'A busca demorou demais.' }); } }, 25000);
  }

  function mostrarAchados({ videos, motivo }) {
    if (!videos) { oferecer(busca.texto, motivo, 'Tentar de novo'); return; }
    if (!videos.length) { $('fora').replaceChildren(el('p', 'Nenhum karaokê encontrado. Tente com o nome do artista.')); return; }
    const ol = el('ol', undefined, 'lista');
    ol.append(...videos.map(v => linha(v.titulo, v.canal, () => abrirFolha({ titulo: v.titulo, artista: v.canal, video: v.id }))));
    $('fora').replaceChildren(el('p', 'Encontradas no YouTube'), ol);
  }

  $('busca').oninput = desenharLista;
  $('busca').onkeydown = e => { if (e.key === 'Enter') $('busca').blur(); };

  function abrirFolha(m) {
    escolhida = m;
    enviando = null;
    $('folhaTitulo').textContent = m.titulo;
    $('folhaArtista').textContent = m.artista;
    $('folhaErro').textContent = '';
    $('enviar').textContent = 'Colocar na fila';
    $('folhaPedido').hidden = false;
    $('folhaPronto').hidden = true;
    desenharFaixa();
    $('folha').showModal();
  }

  $('enviar').onclick = async () => {
    const pedido = novoId(), qual = escolhida.musica || escolhida.video;
    const m = { t: 'pedir', pedido, nome, pub: eu.pub };
    if (escolhida.musica) m.musica = escolhida.musica; else m.video = escolhida.video;
    const meu = enviando = { m };
    $('folhaErro').textContent = '';
    $('enviar').textContent = 'Enviando...';
    desenharFaixa();
    m.ass = await eu.assinar(['pedir', Inicio.sala, pedido, nome, qual]);
    if (enviando !== meu) return;
    mandar(m);
    // A TV responde em menos de um segundo. Sem resposta, o pedido vai de novo a cada 2 segundos;
    // a TV reconhece o mesmo pedido e não duplica na fila.
    const insistir = n => setTimeout(() => {
      if (enviando !== meu) return;
      if (n) { if (n === 6) reconectar(); else mandar(m); insistir(n - 1); return; }
      falhar('O karaokê não respondeu. Confira a aba Fila antes de tentar de novo.');
    }, 2000);
    insistir(7);
  };

  function falhar(motivo) {
    enviando = null;
    $('enviar').textContent = 'Colocar na fila';
    $('folhaErro').textContent = motivo;
    desenharFaixa();
  }

  function mostrarNumero(pos) {
    $('prontoNumero').textContent = pos;
    $('prontoBaixo').textContent = pos === 1 ? 'Você é o próximo.' : pos === 2 ? 'Falta uma pessoa antes de você.' : `Faltam ${pos - 1} pessoas antes de você.`;
  }

  function responder(m) {
    if (!enviando || m.pedido !== enviando.m.pedido) { if (!m.aceito) desenhar(); return; }
    if (!m.aceito) { falhar(m.motivo || 'Não deu para colocar na fila.'); return; }
    enviando = null;
    $('prontoCima').textContent = `${nome}, seu número na fila é`;
    $('folhaPronto').dataset.pedido = m.pedido;
    mostrarNumero(m.posicao || 1);
    $('folhaPedido').hidden = true;
    $('folhaPronto').hidden = false;
    $('busca').value = '';
    desenharLista();
    convites();
    desenharFaixa();
    if (!$('folha').open && !$('vez').open) $('folha').showModal();
    $('folha').scrollTop = 0;
  }

  const fecharFolha = () => $('folha').close();
  $('cancelar').onclick = fecharFolha;
  $('fechar').onclick = fecharFolha;
  $('folha').onclick = e => { if (e.target === $('folha') && e.clientY < $('folha').getBoundingClientRect().top) fecharFolha(); };

  function permissao() { return 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator ? Notification.permission : 'sem'; }

  const prazo = (ms, texto) => new Promise((ok, erro) => setTimeout(() => erro(new Error(texto)), ms));

  async function inscrever() {
    if (!chaveAvisos) throw new Error('sem chave');
    const r = await Promise.race([navigator.serviceWorker.ready, prazo(15000, 'sem service worker')]);
    const chave = Uint8Array.from(atob(chaveAvisos.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    let i = await r.pushManager.getSubscription();
    const antiga = i?.options?.applicationServerKey;
    if (i && antiga && new Uint8Array(antiga).join() !== chave.join()) { await i.unsubscribe(); i = null; }
    i ||= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
    const { endpoint, keys } = i.toJSON();
    const ass = await eu.assinar(['inscrever', Inicio.sala, endpoint]);
    const resposta = await Canal.chamar('inscrever', { sala: Inicio.sala, inscricao: { endpoint, ...keys }, pub: eu.pub, ass });
    avisos = resposta.ativos ? 'sim' : 'nao';
    if (resposta.ativos) gravar('avisos-' + Inicio.sala, chaveAvisos);
    convites();
    if (!resposta.ativos) throw new Error('recusado');
  }

  async function ativar() {
    ativando = true;
    convites();
    let falha = false;
    try { if (await Notification.requestPermission() === 'granted') await inscrever(); } catch { falha = true; }
    ativando = false;
    convites(falha);
  }

  function convite(falha) {
    const p = permissao();
    if (avisos === 'sim') return [el('p', 'Avisos ativados. Você recebe um quando for o próximo e outro na sua vez.')];
    if (p === 'default' || p === 'granted') {
      const b = botao(ativando ? 'Ativando...' : 'Me avisar na minha vez', ativar, 'forte');
      b.disabled = ativando || !chaveAvisos;
      return [el('h3', 'Receba um aviso neste celular'), el('p', falha ? 'Não deu para ativar. Tente de novo ou deixe esta página aberta.' : 'Funciona mesmo com a tela bloqueada.'), b];
    }
    if (p === 'denied') return [el('p', 'Os avisos do Karaokê estão bloqueados neste celular. Libere nos ajustes ou deixe esta página aberta para ver a sua vez.')];
    if (IOS && !INSTALADO) {
      const ol = el('ol'), passo = (html, nota) => {
        const li = el('li'), d = el('div');
        d.innerHTML = html;
        if (nota) d.append(el('small', nota));
        li.append(d);
        ol.append(li);
      };
      passo(`Toque em <b>Compartilhar</b> ${COMPARTILHAR}`, 'Se não aparecer, toque antes nos três pontinhos do navegador.');
      passo('Toque em <b>Adicionar à Tela de Início</b> e depois em <b>Adicionar</b>');
      passo('Abra o <b>Karaokê</b> pelo novo ícone e toque em <b>Me avisar na minha vez</b>');
      return [el('h3', 'Quer um aviso na sua vez?'), el('p', 'No iPhone, o aviso precisa do ícone na Tela de Início. Seu pedido já está garantido.'), ol];
    }
    return [el('p', 'Este navegador não envia avisos. Deixe esta página aberta para ver a sua vez.')];
  }

  function convites(falha) {
    $('conviteFolha').replaceChildren(...convite(falha));
    $('conviteFila').replaceChildren(...convite(falha));
  }

  addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    instalar = e;
    $('instalar').hidden = false;
  });
  $('instalar').onclick = async () => {
    if (!instalar) return;
    instalar.prompt();
    try { await instalar.userChoice; } catch {}
    instalar = null;
    $('instalar').hidden = true;
  };
  addEventListener('appinstalled', () => { $('instalar').hidden = true; });

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  desenharGeneros();
  desenharLista();
  if (nome && Inicio.sala) mostrarApp(); else mostrarEntrada();
  if (INSTALADO && IOS && permissao() === 'default') irPara(true);
})();
