(() => {
  const P = 'karaoke-';
  const ler = k => { try { return localStorage.getItem(P + k) || ''; } catch { return ''; } };
  const gravar = (k, v) => { try { localStorage.setItem(P + k, v); } catch {} };
  const url = new URL(location.href), limpa = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const codigo = s => /^[A-HJ-NP-Z2-9]{6}$/.test(s) ? s : '';
  const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  // A logo e as cores "anoitecem" às 18h de 31/12 (horário de Brasília).
  const ANOITECE = Date.UTC(2026, 11, 31, 21, 0, 0);
  const tema = () => {
    const dia = Date.now() < ANOITECE;
    document.documentElement.classList.toggle('dia', dia);
    const cor = document.querySelector('meta[name=theme-color]');
    if (cor) cor.content = dia ? '#fdf7ee' : '#03040a';
    return dia;
  };
  if (tema()) {
    const espera = setInterval(() => { if (!tema()) clearInterval(espera); }, 30000);
    document.addEventListener('visibilitychange', tema);
  }
  const CHAVE = /^[\w-]{43}\.[\w-]{43}\.[\w-]{43}$/;

  // No iPhone, o ícone da Tela de Início abre com armazenamento próprio. Por isso o endereço
  // leva a sala, o nome e a chave do celular: o app instalado continua sendo a mesma pessoa.
  // Só o ícone da Tela de Início usa esses dados. Um link repassado para outro celular abre no
  // navegador e é ignorado: lá a pessoa vê a tela inicial e digita o próprio nome.
  const INSTALADO = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const vinda = url.searchParams.get('k') || '';
  if (INSTALADO && CHAVE.test(vinda) && vinda !== ler('chave')) { gravar('chave', vinda); if (url.searchParams.get('n')) gravar('nome', url.searchParams.get('n').slice(0, 40)); }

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
      if (IOS && !INSTALADO && Inicio.chave) { e.searchParams.set('k', Inicio.chave); if (ler('nome')) e.searchParams.set('n', ler('nome')); }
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
