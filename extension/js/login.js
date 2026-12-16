// ForeverPin - by revmpt
// Login em duas fases, num perfil de navegador separado (so do ForeverPin):
// 1) abre o navegador NORMAL no Pinterest; voce entra como quiser (Google, QR code, e-mail)
//    e fecha a janela. Sem modo de conexao, o Google nao recusa o login.
// 2) reabre o mesmo perfil escondido, com a porta de depuracao, le os cookies do Pinterest
//    e fecha. O Google nao participa desta parte.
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

  // ---------- navegador padrao do Windows ----------
  function regQuery(key, value) {
    return new Promise(function (resolve) {
      const args = ['query', key].concat(value ? ['/v', value] : ['/ve']);
      cp.execFile('reg.exe', args, { windowsHide: true, timeout: 8000 }, function (err, out) {
        if (err) { resolve(null); return; }
        const m = /REG_(?:EXPAND_)?SZ\s+(.+)\s*$/m.exec(String(out));
        resolve(m ? m[1].trim() : null);
      });
    });
  }

  function identify(exe) {
    const low = exe.toLowerCase();
    if (/opera gx/.test(low)) return { id: 'opera-gx', name: 'Opera GX' };
    if (/opera/.test(low)) return { id: 'opera', name: 'Opera' };
    if (/msedge/.test(low)) return { id: 'edge', name: 'Microsoft Edge' };
    if (/chrome\.exe/.test(low)) return { id: 'chrome', name: 'Google Chrome' };
    if (/brave/.test(low)) return { id: 'brave', name: 'Brave' };
    if (/vivaldi/.test(low)) return { id: 'vivaldi', name: 'Vivaldi' };
    return null; // Firefox e outros nao servem para ler a sessao
  }

  let defaultCache = null;
  // O navegador padrao da pessoa; se nao for compativel, o primeiro compativel instalado.
  async function pick(forceId) {
    const list = available();
    if (forceId) { const f = list.find(function (x) { return x.id === forceId; }); if (f) return f; }
    if (!defaultCache) {
      const prog = await regQuery('HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice', 'ProgId');
      let exe = null;
      if (prog) {
        const cmd = await regQuery('HKCR\\' + prog + '\\shell\\open\\command', null);
        const m = cmd && (/^"([^"]+\.exe)"/i.exec(cmd) || /^(\S+\.exe)/i.exec(cmd));
        exe = m && m[1];
      }
      const who = exe && exists(exe) && identify(exe);
      defaultCache = who ? { id: who.id, name: who.name, exe: exe } : (list.find(function (x) { return x.id === 'edge'; }) || list[0] || null);
    }
    return defaultCache;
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

  function profileArg() { return '--user-data-dir=' + FP.paths.profile; }

  // Processos do navegador que usam o perfil do ForeverPin: [{ pid, title }] (null se nao deu para ver).
  function profileProcs() {
    return new Promise(function (resolve) {
      const needle = FP.paths.profile.replace(/'/g, "''");
      const ps = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $n='" + needle + "'; " +
        "$ids = @(Get-CimInstance Win32_Process -Filter \"Name like '%.exe'\" | " +
        "Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -and $_.CommandLine.Contains($n) } | ForEach-Object { $_.ProcessId }); " +
        "foreach ($i in $ids) { $p = Get-Process -Id $i -ErrorAction SilentlyContinue; if ($p) { \"$i`t$($p.MainWindowTitle)\" } }";
      cp.execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 15000 },
        function (err, out) {
          if (err) { resolve(null); return; }
          resolve(String(out || '').split(/\r?\n/).map(function (line) {
            const t = line.indexOf('\t');
            return { pid: Number(t < 0 ? line : line.slice(0, t)), title: t < 0 ? '' : line.slice(t + 1).trim() };
          }).filter(function (x) { return x.pid > 0; }));
        });
    });
  }
  async function profilePids() {
    const l = await profileProcs();
    return l && l.map(function (x) { return x.pid; });
  }

  // Titulo de janela que indica que o login terminou (Pinterest aberto, fora das telas de entrar).
  function loggedTitle(t) {
    return /pinterest/i.test(t) && !/(login|log in|entrar|sign|cadastr|google|conta|account|criar)/i.test(t);
  }

  // Opera e Opera GX: o opera.exe da pasta principal e so um "lancador" que ignora alguns
  // parametros; o navegador de verdade fica numa subpasta com o numero da versao.
  function realExe(b) {
    if (!/^opera/.test(b.id)) return b.exe;
    try {
      const dir = path.dirname(b.exe);
      const vers = fs.readdirSync(dir).filter(function (d) {
        return /^\d+(\.\d+)+$/.test(d) && exists(path.join(dir, d, 'opera.exe'));
      }).sort(function (x, y) {
        const a = x.split('.').map(Number), c = y.split('.').map(Number);
        for (let i = 0; i < Math.max(a.length, c.length); i++) { const d = (a[i] || 0) - (c[i] || 0); if (d) return d; }
        return 0;
      });
      if (vers.length) return path.join(dir, vers[vers.length - 1], 'opera.exe');
    } catch (e) {}
    return b.exe;
  }

  function taskkill(pids, force) {
    return new Promise(function (resolve) {
      if (!pids || !pids.length) { resolve(); return; }
      const args = [];
      pids.forEach(function (p) { args.push('/PID', String(p)); });
      if (force) args.push('/T', '/F');
      cp.execFile('taskkill.exe', args, { windowsHide: true, timeout: 15000 }, function () { resolve(); });
    });
  }

  // Fecha o navegador do perfil com calma (para ele gravar os cookies); se nao fechar, forca.
  async function closeProfileBrowser() {
    let pids = await profilePids();
    if (!pids || !pids.length) return;
    await taskkill(pids, false);
    for (let i = 0; i < 16; i++) {
      await FP.sleep(500);
      pids = await profilePids();
      if (!pids || !pids.length) return;
    }
    await taskkill(pids, true);
    await FP.sleep(800);
  }

  function cancel() {
    if (!current) return;
    current.cancelled = true;
    if (current.wake) current.wake();
    current = null;
  }

  // "Ja entrei": fecha a janela e segue para a leitura da sessao.
  function finish() {
    if (current && current.wake) { current.manualDone = true; current.wake(); }
  }

  // Fase 2: reabre o perfil escondido, com a porta de depuracao, e le os cookies.
  async function readSession(b, job) {
    const portFile = path.join(FP.paths.profile, 'DevToolsActivePort');
    const modes = [
      ['--headless=new'],
      ['--window-position=-32000,-32000', '--window-size=400,300', '--no-startup-window'],
      ['--window-position=-32000,-32000', '--window-size=400,300'],
    ];
    for (const extra of modes) {
      if (job.cancelled) throw new Error('cancelado');
      try { fs.unlinkSync(portFile); } catch (e) {}
      const child = cp.spawn(realExe(b), [profileArg(), '--remote-debugging-port=0', '--remote-allow-origins=*',
        '--no-first-run', '--no-default-browser-check'].concat(extra, ['about:blank']), { detached: true, stdio: 'ignore' });
      child.on('error', function () {});
      child.unref();

      let port = 0, wsPath = '';
      for (let i = 0; i < 30 && !job.cancelled; i++) {
        await FP.sleep(500);
        try {
          const lines = fs.readFileSync(portFile, 'utf8').split(/\r?\n/);
          port = Number(lines[0]); wsPath = lines[1];
          if (port && wsPath) break;
        } catch (e) {}
      }
      if (!port) { await closeProfileBrowser(); continue; }

      let ua = '';
      try {
        const r = await FP.request('http://127.0.0.1:' + port + '/json/version', { timeout: 5000 });
        ua = (JSON.parse(r.body.toString('utf8'))['User-Agent'] || '').replace(/HeadlessChrome/g, 'Chrome');
      } catch (e) {}

      let cookies = [];
      try {
        const conn = await cdp('ws://127.0.0.1:' + port + wsPath);
        try { cookies = (await conn.send('Storage.getCookies')).cookies || []; } catch (e) {}
        try { await conn.send('Browser.close'); } catch (e) {}
        conn.close();
      } catch (e) {}
      await FP.sleep(600);
      await closeProfileBrowser();

      const pin = cookies.filter(function (c) { return /(^|\.)pinterest\./.test(c.domain); });
      const auth = pin.find(function (c) { return c.name === '_auth'; });
      const sess = pin.find(function (c) { return c.name === '_pinterest_sess'; });
      if (!(auth && auth.value === '1' && sess)) return null;
      return {
        cookies: pin.map(function (c) { return { name: c.name, value: c.value, domain: c.domain }; }),
        ua: ua, browser: b.id, savedAt: new Date().toISOString(),
      };
    }
    throw new Error('O ' + b.name + ' nao aceitou o modo de leitura da sessao. Tente com o Edge.');
  }

  // onStatus(texto, fase). fase: 'browser' (janela aberta, esperando voce) | 'reading'.
  // Resolve com a sessao, ou rejeita com Error amigavel.
  async function start(browserId, onStatus) {
    cancel();
    const b = await pick(browserId);
    if (!b) throw new Error('Nao achei um navegador compativel (Opera GX, Edge ou Chrome).');
    const job = (current = { cancelled: false });
    FP.mkdirp(FP.paths.profile);

    // Se o perfil ja tem uma sessao valida (ja entrou antes), nem precisa abrir a janela.
    if (fs.existsSync(path.join(FP.paths.profile, 'Default', 'Network', 'Cookies'))) {
      onStatus('Verificando…', 'reading');
      await closeProfileBrowser();
      try {
        const s0 = await readSession(b, job);
        if (s0) { saveSession(s0); current = null; onStatus('Pronto! Conectado.', 'reading'); return s0; }
      } catch (e) { if (job.cancelled) throw new Error('cancelado'); }
    }

    for (let tries = 0; tries < 3; tries++) {
      const how = await browserPhase(b, job, onStatus, tries > 0);
      if (how === 'timeout') { await closeProfileBrowser(); current = null; throw new Error('O tempo para entrar acabou. Tente de novo.'); }

      onStatus(how === 'title' ? 'Login detectado! Lendo a sessão…' : 'Lendo a sessão…', 'reading');
      await closeProfileBrowser();
      if (job.cancelled) throw new Error('cancelado');
      const s = await readSession(b, job);
      if (s) {
        saveSession(s);
        current = null;
        onStatus('Pronto! Conectado.', 'reading');
        return s;
      }
      // ainda nao estava logado: abre a janela de novo para terminar
    }
    current = null;
    throw new Error('Nao encontrei o login do Pinterest. Clique em entrar de novo e termine o login antes de fechar a janela.');
  }

  // Fase 1: navegador NORMAL (sem modo de conexao), para o Google aceitar o login.
  // Resolve com 'title' (detectou o login), 'closed' (voce fechou), 'manual' ("Ja entrei") ou 'timeout'.
  async function browserPhase(b, job, onStatus, again) {
    job.manualDone = false;
    onStatus('Abrindo o ' + b.name + '…', 'browser');
    const child = cp.spawn(b.exe, [profileArg(), '--no-first-run', '--no-default-browser-check', '--new-window', LOGIN_URL],
      { detached: true, stdio: 'ignore' });
    child.on('error', function () {});
    child.unref();
    onStatus((again ? 'Parece que o login nao terminou. ' : '') +
      'Entre no Pinterest na janela que abriu (Google, QR code ou e-mail). O ForeverPin percebe sozinho quando terminar.', 'browser');

    let seen = false, hits = 0;
    const started = Date.now();
    const deadline = started + 20 * 60 * 1000;
    while (Date.now() < deadline) {
      await new Promise(function (r) { job.wake = r; setTimeout(r, 2000); });
      job.wake = null;
      if (job.cancelled) { await closeProfileBrowser(); throw new Error('cancelado'); }
      if (job.manualDone) return 'manual';
      const procs = await profileProcs();
      if (job.cancelled) { await closeProfileBrowser(); throw new Error('cancelado'); }
      if (job.manualDone) return 'manual';
      if (procs === null) continue;                 // nao deu para verificar; espera o botao
      if (!procs.length) { if (seen) return 'closed'; continue; }
      seen = true;
      // o titulo da janela vira "Pinterest" quando o login termina (2 leituras seguidas, para ter certeza)
      const ok = Date.now() - started > 5000 && procs.some(function (x) { return loggedTitle(x.title); });
      hits = ok ? hits + 1 : 0;
      if (hits >= 2) return 'title';
    }
    return 'timeout';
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

  FP.login = { available, pick, start, finish, cancel, manual, loadSession, saveSession, clearSession, isLogged, BROWSERS };
})();
