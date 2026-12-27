// Ligação entre os celulares e o programa do karaokê, pelo Supabase (área temporária "karaoke").
window.Canal = (() => {
  const URL_SUPA = 'https://dobdwzuliphaazlunnlf.supabase.co';
  const CHAVE_PUBLICA = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRvYmR3enVsaXBoYWF6bHVubmxmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzMjgyMzMsImV4cCI6MjExMTkwNDIzM30.xpGzpu_v_qTE4udqhJZdhL6PipDEiTzRht2ZJligPAk';
  const FUNCAO = URL_SUPA + '/functions/v1/karaoke-pedidos';
  const texto = new TextEncoder();
  const b64 = d => btoa(String.fromCharCode(...new Uint8Array(d))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const deB64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const resumo = async d => b64(await crypto.subtle.digest('SHA-256', d));
  let cliente = null;

  function supa() {
    cliente ||= window.supabase.createClient(URL_SUPA, CHAVE_PUBLICA, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      // Batida curta: uma ligação morta é percebida em segundos. No programa da TV, a batida roda
      // num Worker, que o navegador não freia quando a janela fica atrás de outra.
      realtime: { params: { eventsPerSecond: 30 }, heartbeatIntervalMs: 12000, worker: 'PEDIDOS_URL' in window && typeof Worker === 'function' }
    });
    return cliente;
  }

  // Abre a sala. papel: 'programa' ou 'celular'. Recebe: o que chega do outro lado.
  function abrir(sala, papel, { recebe, presenca, situacao, falhou }) {
    const eu = papel === 'programa' ? 'prog' : 'cel', deles = papel === 'programa' ? 'cel' : 'prog';
    const marca = { papel, desde: Date.now(), id: b64(crypto.getRandomValues(new Uint8Array(9))) };
    const canal = supa().channel('karaoke:' + sala, { config: { broadcast: { self: false, ack: true }, presence: { key: marca.id } } });
    let ligado = false;
    canal.on('broadcast', { event: deles }, ({ payload }) => { if (payload && typeof payload === 'object') recebe(payload); });
    canal.on('presence', { event: 'sync' }, () => presenca && presenca(Object.values(canal.presenceState()).flat(), marca));
    canal.subscribe(async status => {
      ligado = status === 'SUBSCRIBED';
      if (ligado) { try { await canal.track(marca); } catch {} }
      situacao && situacao(ligado, status);
    });
    return {
      marca,
      get ligado() { return ligado; },
      mandar(m) {
        if (!ligado) return false;
        // Com confirmação do servidor: se a mensagem não chegou, a ligação é refeita na hora.
        canal.send({ type: 'broadcast', event: eu, payload: m }, { timeout: 4000 })
          .then(r => { if (r !== 'ok' && ligado) falhou && falhou(r); })
          .catch(() => { if (ligado) falhou && falhou('erro'); });
        return true;
      },
      fechar() { ligado = false; supa().removeChannel(canal); }
    };
  }

  async function chamar(acao, dados = {}) {
    const r = await fetch(FUNCAO, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CHAVE_PUBLICA }, body: JSON.stringify({ acao, ...dados }) });
    let corpo = {};
    try { corpo = await r.json(); } catch {}
    return { status: r.status, ok: r.ok, ...corpo };
  }

  // Identidade do celular: um par de chaves. O "dono" é o resumo da chave pública,
  // e só quem tem a chave privada consegue pedir ou tirar músicas em nome dele.
  const CURVA = { name: 'ECDSA', namedCurve: 'P-256' }, ASSINA = { name: 'ECDSA', hash: 'SHA-256' };

  async function criarIdentidade() {
    const par = await crypto.subtle.generateKey(CURVA, true, ['sign', 'verify']);
    const j = await crypto.subtle.exportKey('jwk', par.privateKey);
    return `${j.d}.${j.x}.${j.y}`;
  }

  async function identidade(guardada) {
    const [d, x, y] = guardada.split('.');
    const privada = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d, x, y, ext: true }, CURVA, false, ['sign']);
    const crua = new Uint8Array([4, ...deB64(x), ...deB64(y)]), pub = b64(crua), dono = (await resumo(crua)).slice(0, 16);
    return {
      pub, dono,
      async assinar(campos) { return b64(await crypto.subtle.sign(ASSINA, privada, texto.encode(JSON.stringify(campos)))); }
    };
  }

  const vistos = new Map();
  async function donoDe(pub) {
    if (typeof pub !== 'string' || pub.length !== 87) return null;
    if (!vistos.has(pub)) vistos.set(pub, resumo(deB64(pub)).then(r => r.slice(0, 16)).catch(() => null));
    return vistos.get(pub);
  }

  // Confere a assinatura e devolve o dono, ou null.
  async function conferir(pub, ass, campos) {
    try {
      const crua = deB64(pub);
      if (crua.length !== 65 || typeof ass !== 'string') return null;
      const chave = await crypto.subtle.importKey('raw', crua, CURVA, false, ['verify']);
      return await crypto.subtle.verify(ASSINA, chave, deB64(ass), texto.encode(JSON.stringify(campos))) ? donoDe(pub) : null;
    } catch { return null; }
  }

  return { abrir, chamar, criarIdentidade, identidade, conferir, donoDe };
})();
