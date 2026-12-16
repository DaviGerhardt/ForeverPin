// ForeverPin - by revmpt
// Login: abre uma janela do navegador (perfil separado, so do ForeverPin) no Pinterest.
// Voce entra como quiser (Google inclusive); quando o Pinterest marca a conta como logada,
// o ForeverPin le a sessao pela porta de depuracao do navegador, guarda e fecha a janela.
(function () {
  'use strict';
  const FP = window.FP;
  const { fs, path, cp, proc } = FP.node;

  const LOGIN_URL = 'https://www.pinterest.com/login/';

  function env(name) { return proc.env[name] || ''; }

  const BROWSERS = [
    { id: 'opera-gx', name: 'Opera GX', paths: () => [path.join(env('LOCALAPPDATA'), 'Programs', 'Opera GX', 'opera.exe'), path.join(env('ProgramFiles'), 'Opera GX', 'opera.exe')] },
    { id: 'edge', name: 'Microsoft Edge', paths: () => [path.join(env('ProgramFiles(x86)'), 'Microsoft', 'Edge', 'Application', 'msedge.exe'), path.join(env('ProgramFiles'), 'Microsoft', 'Edge', 'Application', 'msedge.exe')] },
    { id: 'chrome', name: 'Google Chrome', paths: () => [path.join(env('ProgramFiles'), 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(env('ProgramFiles(x86)'), 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(env('LOCALAPPDATA'), 'Google', 'Chrome', 'Application', 'chrome.exe')] },
    { id: 'opera', name: 'Opera', paths: () => [path.join(env('LOCALAPPDATA'), 'Programs', 'Opera', 'opera.exe')] },
  ];

  function exists(p) { try { return p && fs.statSync(p).isFile(); } catch (e) { return false; } }

  // Navegadores instalados, na ordem de preferencia.
  function available() {
    const out = [];
    BROWSERS.forEach(function (b) {
      const exe = b.paths().find(exists);
      if (exe) out.push({ id: b.id, name: b.name, exe: exe });
    });
    return out;
  }

  // ---------- sessao ----------
  function loadSession() { return FP.readJSON(FP.paths.session, null); }
  function saveSession(s) { FP.writeJSON(FP.paths.session, s); }
  function clearSession() { try { fs.unlinkSync(FP.paths.session); } catch (e) {} }
  function isLogged() {
    const s = loadSession();
    return !!(s && s.cookies && s.cookies.some(function (c) { return c.name === '_pinterest_sess'; }));
  }

  // ---------- CDP minimo ----------
  function cdp(wsUrl) {
    return new Promise(function (resolve, reject) {
      const ws = new WebSocket(wsUrl);
      let id = 0;
      const pending = {};
      const api = {
        send: function (method, params) {
          return new Promise(function (res, rej) {
            const n = ++id;
            pending[n] = { res: res, rej: rej };
            try { ws.send(JSON.stringify({ id: n, method: method, params: params || {} })); }
            catch (e) { delete pending[n]; rej(e); }
          });
        },
        close: function () { try { ws.close(); } catch (e) {} },
        onclose: null,
      };
      ws.onopen = function () { resolve(api); };
      ws.onerror = function () { reject(new Error('nao consegui conectar no navegador')); };
      ws.onclose = function () {
        Object.keys(pending).forEach(function (k) { pending[k].rej(new Error('navegador fechado')); });
        if (api.onclose) api.onclose();
      };
      ws.onmessage = function (ev) {
        let msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (msg.id && pending[msg.id]) {
          const p = pending[msg.id]; delete pending[msg.id];
          if (msg.error) p.rej(new Error(msg.error.message)); else p.res(msg.result);
        }
      };
    });
  }

  let current = null; // login em andamento

  function cancel() {
    if (!current) return;
    current.cancelled = true;
    try { current.cdp && current.cdp.send('Browser.close').catch(function () {}); } catch (e) {}
    try { current.child && current.child.kill(); } catch (e) {}
    current = null;
  }

  // onStatus(texto). Resolve com a sessao, ou rejeita com Error amigavel.
  async function start(browserId, onStatus) {
    cancel();
    const list = available();
    if (!list.length) throw new Error('Nao achei Opera GX, Edge ou Chrome instalados.');
    const b = (browserId && browserId !== 'auto' && list.find(function (x) { return x.id === browserId; })) || list[0];
    const job = (current = { cancelled: false });

    FP.mkdirp(FP.paths.profile);
    const portFile = path.join(FP.paths.profile, 'DevToolsActivePort');
    try { fs.unlinkSync(portFile); } catch (e) {}

    onStatus('Abrindo o ' + b.name + '…');
    const args = [
      '--user-data-dir=' + FP.paths.profile,
      '--remote-debugging-port=0',
      '--remote-allow-origins=*',
      '--no-first-run',
      '--no-default-browser-check',
      '--new-window',
      LOGIN_URL,
    ];
    job.child = cp.spawn(b.exe, args, { detached: true, stdio: 'ignore' });
    job.child.on('error', function () {});
    job.child.unref();

    // espera o navegador abrir a porta de depuracao
    let port = 0, wsPath = '';
    for (let i = 0; i < 60 && !job.cancelled; i++) {
      await FP.sleep(500);
      try {
        const lines = fs.readFileSync(portFile, 'utf8').split(/\r?\n/);
        port = Number(lines[0]); wsPath = lines[1];
        if (port && wsPath) break;
      } catch (e) {}
    }
    if (job.cancelled) throw new Error('cancelado');
    if (!port) {
      throw new Error('O ' + b.name + ' abriu, mas nao aceitou o modo de conexao. Feche a janela e tente outro navegador nas opcoes abaixo.');
    }

    let ua = '';
    try {
      const r = await FP.request('http://127.0.0.1:' + port + '/json/version', { timeout: 5000 });
      ua = JSON.parse(r.body.toString('utf8'))['User-Agent'] || '';
    } catch (e) {}

    const conn = await cdp('ws://127.0.0.1:' + port + wsPath);
    job.cdp = conn;
    let closed = false;
    conn.onclose = function () { closed = true; };
    onStatus('Entre na sua conta do Pinterest na janela que abriu. Pode ser com o Google.');

    // espera o login (ate 15 min)
    const deadline = Date.now() + 15 * 60 * 1000;
    while (!job.cancelled && !closed && Date.now() < deadline) {
      let cookies = [];
      try { cookies = (await conn.send('Storage.getCookies')).cookies || []; }
      catch (e) { if (closed) break; }
      const pin = cookies.filter(function (c) { return /(^|\.)pinterest\./.test(c.domain); });
      const auth = pin.find(function (c) { return c.name === '_auth'; });
      const sess = pin.find(function (c) { return c.name === '_pinterest_sess'; });
      if (auth && auth.value === '1' && sess) {
        // da um tempinho para o Pinterest terminar de gravar os cookies
        await FP.sleep(1500);
        try { cookies = (await conn.send('Storage.getCookies')).cookies || cookies; } catch (e) {}
        const keep = cookies
          .filter(function (c) { return /(^|\.)pinterest\./.test(c.domain); })
          .map(function (c) { return { name: c.name, value: c.value, domain: c.domain }; });
        const session = { cookies: keep, ua: ua, browser: b.id, savedAt: new Date().toISOString() };
        saveSession(session);
        onStatus('Pronto! Conectado.');
        try { await conn.send('Browser.close'); } catch (e) {}
        conn.close();
        current = null;
        return session;
      }
      await FP.sleep(1500);
    }
    current = null;
    conn.close();
    if (job.cancelled) throw new Error('cancelado');
    if (closed) throw new Error('A janela foi fechada antes do login terminar.');
    throw new Error('O tempo para entrar acabou. Tente de novo.');
  }

  // Plano C: colar o valor do cookie _pinterest_sess copiado do navegador.
  function manual(value) {
    value = String(value || '').trim().replace(/^_pinterest_sess=/, '').replace(/;.*$/, '');
    if (value.length < 20) throw new Error('Esse codigo parece incompleto.');
    const session = {
      cookies: [
        { name: '_pinterest_sess', value: value, domain: '.pinterest.com' },
        { name: '_auth', value: '1', domain: '.pinterest.com' },
      ],
      ua: '', browser: 'manual', savedAt: new Date().toISOString(),
    };
    saveSession(session);
    return session;
  }

  FP.login = { available, start, cancel, manual, loadSession, saveSession, clearSession, isLogged, BROWSERS };
})();
