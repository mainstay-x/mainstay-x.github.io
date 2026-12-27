(() => {
  const P = 'karaoke-';
  const ler = k => { try { return localStorage.getItem(P + k) || ''; } catch { return ''; } };
  const gravar = (k, v) => { try { localStorage.setItem(P + k, v); } catch {} };
  const url = new URL(location.href), limpa = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const codigo = s => /^[A-HJ-NP-Z2-9]{6}$/.test(s) ? s : '';
  const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const CHAVE = /^[\w-]{43}\.[\w-]{43}\.[\w-]{43}$/;

  // No iPhone, o ícone da Tela de Início abre com armazenamento próprio. Por isso o endereço
  // leva a sala, o nome e a chave do celular: o app instalado continua sendo a mesma pessoa.
  const vinda = url.searchParams.get('k') || '';
  if (CHAVE.test(vinda) && vinda !== ler('chave')) { gravar('chave', vinda); if (url.searchParams.get('n')) gravar('nome', url.searchParams.get('n').slice(0, 40)); }

  const Inicio = window.Inicio = {
    sala: codigo(limpa(url.searchParams.get('s'))) || codigo(ler('sala')),
    chave: ler('chave'),
    ios: IOS,
    ler, gravar,
    entrarNa(nova) {
      nova = codigo(limpa(nova));
      if (!nova) return false;
      Inicio.sala = nova;
      gravar('sala', nova);
      Inicio.lembrar();
      return true;
    },
    lembrar() {
      const e = new URL(location.href);
      e.search = '';
      if (Inicio.sala) e.searchParams.set('s', Inicio.sala);
      if (IOS && Inicio.chave) { e.searchParams.set('k', Inicio.chave); if (ler('nome')) e.searchParams.set('n', ler('nome')); }
      history.replaceState(null, '', e);
    }
  };
  if (!IOS) {
    const manifesto = document.createElement('link');
    manifesto.rel = 'manifest';
    manifesto.href = 'manifest.webmanifest';
    document.head.append(manifesto);
  }
  if (Inicio.sala) Inicio.entrarNa(Inicio.sala);
})();
