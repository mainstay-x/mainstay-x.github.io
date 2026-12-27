const Pedidos = (() => {
  const $ = id => document.getElementById(id);
  const URL_APP = window.PEDIDOS_URL || '', LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', LIMITE = 2;
  const ID = /^[\w-]{8,40}$/, VIDEO = /^[\w-]{11}$/;
  const ler = (k, padrao) => { try { return JSON.parse(localStorage.getItem(k)) ?? padrao; } catch { return padrao; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const sortear = (n, alfabeto) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => alfabeto[b % alfabeto.length]).join('');
  const limpar = (v, n) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '';

  let karaoke = null, canal = null, dentro = false, registrada = false, tentativas = 0, religar = null, outraJanela = false;
  let sala = ler('sala', null), aberto = ler('pedidosAbertos', true), aceitos = ler('pedidosAceitos', []), avisados = ler('pedidosAvisados', {});
  let ultimo = '', achados = new Map(), toques = new Map(), repetir = null;

  function novaSala() {
    sala = { codigo: sortear(6, LETRAS), chave: sortear(32, LETRAS + LETRAS.toLowerCase()) };
    gravar('sala', sala);
    avisados = {};
    gravar('pedidosAvisados', avisados);
    desenharCodigo();
  }

  function mandar(m) { return !!(canal && dentro && !outraJanela && canal.mandar(m)); }

  async function registrar() {
    clearTimeout(religar);
    let r = null;
    try { r = await Canal.chamar('sala', { sala: sala.codigo, chave: sala.chave }); } catch {}
    if (r && r.status === 403) { novaSala(); religar = setTimeout(registrar, 300); return; }
    if (!r || !r.ok) { situacao(); religar = setTimeout(registrar, Math.min(15000, 1000 * 1.7 ** tentativas++)); return; }
    tentativas = 0;
    registrada = true;
    abrirCanal();
  }

  function abrirCanal() {
    if (canal) canal.fechar();
    canal = Canal.abrir(sala.codigo, 'programa', {
      recebe: m => { if (!outraJanela) receber(m).catch(() => {}); },
      presenca: (lista, eu) => {
        const antes = outraJanela;
        outraJanela = lista.some(p => p.papel === 'programa' && p.id !== eu.id && p.desde > eu.desde);
        if (antes !== outraJanela) { ultimo = ''; situacao(); mudou(); }
      },
      situacao: ligado => { dentro = ligado; if (ligado) { ultimo = ''; mudou(); } situacao(); },
      falhou: () => refazer()
    });
  }

  // Mensagem sem confirmação do servidor: a ligação é refeita na hora, no máximo a cada 3 segundos.
  let refeita = 0, escondida = 0;
  function refazer() {
    if (!registrada || Date.now() - refeita < 3000) return;
    refeita = Date.now();
    dentro = false;
    abrirCanal();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { escondida = Date.now(); return; }
    if (escondida && Date.now() - escondida > 60000) refazer();
  });

  // Cada celular pode mandar até 10 mensagens a cada 10 segundos.
  function demais(chave) {
    const agora = Date.now(), t = toques.get(chave) || { desde: agora, n: 0 };
    if (agora - t.desde > 10000) { t.desde = agora; t.n = 0; }
    t.n++;
    toques.set(chave, t);
    return t.n > 10;
  }

  async function receber(m) {
    if (m.t === 'ola') { mudou(true); return; }
    if (typeof m.pub !== 'string' || demais(m.pub)) return;
    if (m.t === 'pedir') await pedir(m);
    else if (m.t === 'tirar') await tirar(m);
    else if (m.t === 'buscar') await buscar(m);
  }

  async function pedir(m) {
    const nome = limpar(m.nome, 40), qual = Number.isInteger(m.musica) ? m.musica : VIDEO.test(m.video || '') ? m.video : null;
    if (!ID.test(m.pedido || '') || !nome || qual === null) return;
    const dono = await Canal.conferir(m.pub, m.ass, ['pedir', sala.codigo, m.pedido, m.nome, qual]);
    if (!dono) return;
    const volta = (aceito, motivo) => mandar({ t: 'resposta', acao: 'pedir', para: dono, pedido: m.pedido, aceito, motivo, posicao: posicao(m.pedido) });
    const { fila } = karaoke.estado();
    if (aceitos.includes(m.pedido)) { volta(true); return; }
    if (!aberto) { volta(false, 'Os pedidos pelo celular estão fechados.'); return; }
    if (fila.filter(f => f.dono === dono).length >= LIMITE) { volta(false, `Você já tem ${LIMITE} músicas na fila. Peça outra depois de cantar.`); return; }
    const musica = typeof qual === 'number' ? karaoke.doCatalogo(qual) : achados.get(qual);
    if (!musica) { volta(false, typeof qual === 'number' ? 'O karaokê não encontrou essa música. Escolha outra.' : 'Essa busca expirou. Procure a música de novo.'); return; }
    aceitos = [...aceitos, m.pedido].slice(-300);
    gravar('pedidosAceitos', aceitos);
    karaoke.receber({ ...musica, cantor: nome, pedido: m.pedido, dono });
    volta(true);
  }

  async function tirar(m) {
    if (!ID.test(m.pedido || '')) return;
    const dono = await Canal.conferir(m.pub, m.ass, ['tirar', sala.codigo, m.pedido]);
    if (!dono) return;
    mandar({ t: 'resposta', acao: 'tirar', para: dono, pedido: m.pedido, aceito: karaoke.tirar(m.pedido, dono) });
  }

  function posicao(pedido) { return karaoke.estado().fila.findIndex(f => f.pedido === pedido) + 1; }

  async function buscar(m) {
    const dono = await Canal.donoDe(m.pub), texto = limpar(m.texto, 100);
    if (!dono || !ID.test(m.busca || '') || !texto) return;
    const volta = r => mandar({ t: 'resultados', para: dono, busca: m.busca, ...r });
    if (!aberto) { volta({ motivo: 'Os pedidos pelo celular estão fechados.' }); return; }
    try {
      const videos = await karaoke.buscar(texto);
      for (const v of videos) achados.set(v.id, { titulo: v.titulo, artista: v.canal, ids: [v.id], minha: { id: v.id, titulo: v.titulo, artista: v.canal } });
      volta({ videos: videos.map(({ id, titulo, canal }) => ({ id, titulo, canal })) });
    } catch { volta({ motivo: 'O YouTube não respondeu à busca.' }); }
  }

  // Quem acabou de virar o próximo ou chegou a vez recebe um aviso no celular.
  function novosAvisos(atual, fila) {
    const antes = avisados, agora = {}, avisos = [];
    fila.forEach((i, pos) => {
      if (!i.dono) return;
      let fase = antes[i.pedido];
      if (pos === 0 && fase === '') avisos.push({ dono: i.dono, tipo: 'proximo', cantor: i.cantor, titulo: i.titulo });
      if (pos === 0 && !fase) fase = 'proximo';
      agora[i.pedido] = fase || '';
    });
    if (atual?.dono) {
      if (antes[atual.pedido] !== 'vez') avisos.push({ dono: atual.dono, tipo: 'vez', cantor: atual.cantor, titulo: atual.titulo });
      agora[atual.pedido] = 'vez';
    }
    if (JSON.stringify(agora) !== JSON.stringify(antes)) { avisados = agora; gravar('pedidosAvisados', avisados); }
    return avisos;
  }

  function mudou(pedido) {
    if (!karaoke || !URL_APP || !sala) return;
    const { atual, fila } = karaoke.estado();
    const avisos = novosAvisos(atual, fila);
    if (avisos.length && registrada && !outraJanela) Canal.chamar('avisar', { sala: sala.codigo, chave: sala.chave, avisos }).catch(() => {});
    if (!dentro || outraJanela) return;
    const item = f => ({ pedido: f.pedido || '', dono: f.dono || '', cantor: f.cantor || '', titulo: f.titulo, artista: f.artista });
    const m = { t: 'estado', aberto, limite: LIMITE, atual: atual ? item(atual) : null, fila: fila.slice(0, 200).map(item) };
    const texto = JSON.stringify(m);
    if (texto === ultimo && !pedido) return;
    if (pedido) { if (repetir) return; repetir = setTimeout(() => { repetir = null; ultimo = JSON.stringify(m); mandar(m); }, 120); return; }
    ultimo = texto;
    mandar(m);
  }

  function desenharCodigo() {
    const endereco = `${URL_APP}?s=${sala.codigo}`, qr = qrcode(0, 'M');
    qr.addData(endereco);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 3} ${y + 3}h1v1h-1z`;
    for (const q of document.querySelectorAll('.qr')) q.innerHTML = `<svg viewBox="0 0 ${n + 6} ${n + 6}" role="img" aria-label="QR code para pedir música" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 6}v${n + 6}H0z"/><path d="${d}"/></svg>`;
    for (const c of document.querySelectorAll('.codigo')) c.textContent = sala.codigo;
    $('pedidosEndereco').textContent = endereco.replace(/^https?:\/\//, '');
  }

  function situacao() {
    document.body.classList.toggle('com-pedidos', aberto && dentro && !outraJanela);
    $('pedidosAbertos').checked = aberto;
    $('pedidosSituacao').textContent = outraJanela ? 'O karaokê está aberto em outra janela. Os pedidos chegam lá.' : dentro ? aberto ? 'Conectado. Os pedidos entram na fila.' : 'Conectado, com os pedidos fechados.' : 'Conectando à internet...';
  }

  function iniciar(k) {
    karaoke = k;
    if (!URL_APP) return;
    $('abrirPedidos').hidden = false;
    $('abrirPedidos').onclick = () => $('pedidos').showModal();
    $('pedidosFechar').onclick = () => $('pedidos').close();
    $('pedidosAbertos').onchange = () => { aberto = $('pedidosAbertos').checked; gravar('pedidosAbertos', aberto); situacao(); mudou(); };
    if (sala && sala.codigo && sala.chave) desenharCodigo(); else novaSala();
    situacao();
    registrar();
    addEventListener('online', () => { if (!registrada) registrar(); });
  }

  return { iniciar, mudou };
})();
