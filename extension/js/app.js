// ForeverPin - by revmpt
// Interface do painel: feed em mosaico, busca, pastas, login, configuracoes e atualizacao.
(function () {
  'use strict';
  const FP = window.FP;
  const P = FP.pinterest;
  const $ = function (id) { return document.getElementById(id); };

  const feedEl = $('feed'), colsEl = $('cols'), boardsEl = $('boardsGrid'), emptyEl = $('empty'), loaderEl = $('loader');

  // ---------- toast ----------
  let toastTimer = 0;
  function toast(msg, kind) {
    const t = $('toast');
    t.textContent = msg;
    t.className = 'toast show' + (kind ? ' ' + kind : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = 'toast'; }, kind === 'err' ? 4200 : 2400);
  }

  function svg(id) { return '<svg><use href="#' + id + '"/></svg>'; }

  // ---------- estado ----------
  const S = {
    view: 'home',      // home | search | boards | board | pin
    query: '',
    board: null,
    bookmark: null,
    done: false,
    loading: false,
    items: [],
    seen: new Set(),
    token: 0,          // invalida respostas antigas quando a tela muda
  };

  // ---------- mosaico ----------
  let cols = [], heights = [], colW = 0;

  function colCount() { return Math.max(2, Math.floor((feedEl.clientWidth - 16) / 170)); }

  function buildCols() {
    const n = colCount();
    colsEl.innerHTML = '';
    cols = []; heights = [];
    for (let i = 0; i < n; i++) {
      const c = document.createElement('div');
      c.className = 'col';
      colsEl.appendChild(c);
      cols.push(c); heights.push(0);
    }
    colW = cols[0] ? cols[0].clientWidth || (feedEl.clientWidth - 16) / n : 160;
  }

  function matches(it) {
    const f = FP.config.filter;
    if (f === 'image') return !it.isVideo;
    if (f === 'video') return it.isVideo;
    if (f === 'png') return it.png && !it.isVideo;
    return true;
  }

  const io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      const img = e.target.querySelector('img');
      if (!img) return;
      if (e.isIntersecting) { if (!img.src) img.src = img.dataset.src; }
      else if (img.src) { img.removeAttribute('src'); img.classList.remove('ok'); }
    });
  }, { root: feedEl, rootMargin: '1400px 0px' });

  function place(it) {
    if (!matches(it)) return;
    let k = 0;
    for (let i = 1; i < heights.length; i++) if (heights[i] < heights[k] - 1) k = i;
    const tile = makeTile(it);
    cols[k].appendChild(tile);
    heights[k] += colW * Math.min(Math.max(it.ratio, 0.4), 2.6) + 8;
    io.observe(tile);
  }

  function relayout() {
    io.disconnect();
    buildCols();
    S.items.forEach(place);
    updateEmpty();
  }

  function visibleCount() { return S.items.filter(matches).length; }

  function makeTile(it) {
    const el = document.createElement('div');
    el.className = 'tile' + (FP.media.ready(it) ? ' has' : '');
    el.draggable = true;
    el.style.aspectRatio = '1 / ' + Math.min(Math.max(it.ratio, 0.4), 2.6).toFixed(4);
    el.innerHTML =
      '<img alt="" decoding="async">' +
      '<div class="ov"></div>' +
      (it.isVideo ? '<span class="tag">' + svg('i-play') + (it.duration ? fmtDur(it.duration) : 'Vídeo') + '</span>' : (it.png ? '<span class="tag">PNG</span>' : '')) +
      '<span class="ready" title="Pronto para arrastar">' + svg('i-check') + '</span>' +
      '<div class="title"></div>' +
      '<button class="add" title="Inserir na agulha">' + svg('i-plus') + '</button>' +
      '<div class="prog"></div>';
    const img = el.querySelector('img');
    img.dataset.src = it.thumb;
    img.onload = function () { img.classList.add('ok'); };
    el.querySelector('.title').textContent = it.title;

    let hoverTimer = 0;
    el.addEventListener('mouseenter', function () {
      if (it.isVideo || FP.media.ready(it)) return;
      hoverTimer = setTimeout(function () { prefetch(it, el); }, 220);
    });
    el.addEventListener('mouseleave', function () { clearTimeout(hoverTimer); });

    el.addEventListener('dragstart', function (ev) {
      if (!FP.media.ready(it)) {
        ev.preventDefault();
        prefetch(it, el).then(function () { toast('Pronto — pode arrastar.', 'ok'); });
        toast(it.isVideo ? 'Baixando o vídeo… arraste de novo quando aparecer o ✓' : 'Baixando… arraste de novo em um instante');
        return;
      }
      FP.media.dragData(ev, it);
    });

    el.addEventListener('contextmenu', function (ev) { ev.preventDefault(); insert(it, el); });
    el.querySelector('.add').addEventListener('click', function (ev) { ev.stopPropagation(); insert(it, el); });
    return el;
  }

  function fmtDur(s) {
    s = Math.round(s);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function prefetch(it, el) {
    const bar = el.querySelector('.prog');
    el.classList.add('busy');
    return FP.media.fetch(it, function (got, total) {
      if (total) bar.style.width = Math.round(got * 100 / total) + '%';
    }).then(function (f) {
      el.classList.add('has');
      return f;
    }).catch(function (e) {
      toast('Não consegui baixar: ' + e.message, 'err');
      throw e;
    }).finally(function () {
      el.classList.remove('busy');
      bar.style.width = '0';
    });
  }

  async function insert(it, el) {
    if (el.dataset.inserting) return;
    el.dataset.inserting = '1';
    try {
      await prefetch(it, el);
      el.classList.add('busy');
      const where = await FP.media.insert(it);
      el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
      toast('Inserido em ' + where, 'ok');
    } catch (e) {
      if (e && e.message) toast(e.message, 'err');
    } finally {
      el.classList.remove('busy');
      delete el.dataset.inserting;
    }
  }

  // ---------- carregamento ----------
  function setView(view, extra) {
    S.view = view;
    S.token++;
    S.bookmark = null; S.done = false; S.loading = false;
    S.items = []; S.seen = new Set();
    Object.assign(S, extra || {});
    feedEl.scrollTop = 0;
    const boardsMode = view === 'boards';
    boardsEl.hidden = !boardsMode;
    colsEl.hidden = boardsMode;
    $('chips').style.visibility = boardsMode ? 'hidden' : '';
    boardsEl.innerHTML = '';
    $('btnBack').hidden = view !== 'board';
    $('btnClear').hidden = !(view === 'search' || view === 'pin');
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.classList.toggle('on', (b.dataset.tab === 'boards') === (view === 'boards' || view === 'board'));
    });
    $('crumb').textContent =
      view === 'search' ? 'Resultados para “' + S.query + '”' :
      view === 'board' ? S.board.name :
      view === 'pin' ? 'Pin' : '';
    emptyEl.hidden = true;
    relayout();
    load();
  }

  async function fetchPage() {
    switch (S.view) {
      case 'home': return P.home(S.bookmark);
      case 'search': return P.search(S.query, S.bookmark);
      case 'board': return P.board(S.board, S.bookmark);
      case 'pin': {
        const it = await P.pin(S.pinId);
        return { items: it ? [it] : [], bookmark: null };
      }
      case 'boards': {
        const user = await username();
        if (!user) throw new Error('NOUSER');
        return P.boards(user, S.bookmark);
      }
    }
  }

  async function load() {
    if (S.loading || S.done) return;
    S.loading = true;
    loaderEl.hidden = false;
    const token = S.token;
    let rounds = 0;
    try {
      do {
        const r = await fetchPage();
        if (token !== S.token) return;
        if (S.view === 'boards') {
          r.items.forEach(addBoard);
          S.items = S.items.concat(r.items);
        } else {
          r.items.forEach(function (it) {
            if (S.seen.has(it.id)) return;
            S.seen.add(it.id);
            S.items.push(it);
            place(it);
          });
        }
        S.bookmark = r.bookmark;
        S.done = !r.bookmark;
        rounds++;
        // com filtro ligado, busca mais paginas ate ter o que mostrar
      } while (!S.done && S.view !== 'boards' && visibleCount() < 12 && rounds < 4);
    } catch (e) {
      if (token !== S.token) return;
      if (e instanceof P.AuthError) { showLogin('Sua sessão expirou. Entre de novo.'); return; }
      if (e.message === 'NOUSER') { showEmpty('Não achei seu usuário', 'Digite seu nome de usuário do Pinterest nas configurações.', 'Abrir configurações', openSettings); return; }
      showEmpty('Não consegui carregar', e.message, 'Tentar de novo', function () { setView(S.view, {}); });
      S.done = true;
      return;
    } finally {
      if (token === S.token) { S.loading = false; loaderEl.hidden = true; }
    }
    if (S.view === 'boards' && !S.items.length) showEmpty('Nenhuma pasta', 'Suas pastas do Pinterest aparecem aqui.');
    updateEmpty();
    maybeMore();
  }

  function maybeMore() {
    if (S.loading || S.done) return;
    if (feedEl.scrollTop + feedEl.clientHeight > feedEl.scrollHeight - 1600) load();
  }

  function updateEmpty() {
    if (S.loading || S.view === 'boards') return;
    if (!S.items.length && S.done) showEmpty('Nada por aqui', S.view === 'search' ? 'Tente outra busca.' : '');
    else if (S.items.length && !visibleCount() && S.done) showEmpty('Nada com esse filtro', 'Escolha “Tudo” para ver tudo.');
    else emptyEl.hidden = true;
  }

  function showEmpty(title, text, btn, fn) {
    emptyEl.hidden = false;
    emptyEl.innerHTML = '<b></b><span></span>' + (btn ? '<br><button class="btn"></button>' : '');
    emptyEl.querySelector('b').textContent = title;
    emptyEl.querySelector('span').textContent = text || '';
    if (btn) { const b = emptyEl.querySelector('button'); b.textContent = btn; b.onclick = fn; }
  }

  function addBoard(b) {
    const el = document.createElement('div');
    el.className = 'board';
    el.innerHTML = '<div class="cover"></div><div class="name"><span></span></div><div class="count"></div>';
    if (b.cover) el.querySelector('.cover').style.backgroundImage = 'url("' + b.cover.replace(/"/g, '%22') + '")';
    el.querySelector('.name span').textContent = b.name;
    if (b.secret) el.querySelector('.name').insertAdjacentHTML('beforeend', svg('i-lock'));
    el.querySelector('.count').textContent = b.count + (b.count === 1 ? ' Pin' : ' Pins');
    el.onclick = function () { setView('board', { board: b }); };
    boardsEl.appendChild(el);
  }

  let cachedUser = '';
  async function username() {
    if (FP.config.username) return FP.config.username.replace(/^@/, '').trim();
    if (cachedUser) return cachedUser;
    try { cachedUser = await P.me(); } catch (e) { if (e instanceof P.AuthError) throw e; }
    return cachedUser;
  }

  feedEl.addEventListener('scroll', function () { maybeMore(); }, { passive: true });

  let resizeTimer = 0, lastCols = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      const n = colCount();
      if (n !== lastCols && S.view !== 'boards') { lastCols = n; relayout(); }
    }, 120);
  });

  // ---------- busca ----------
  const q = $('q');
  q.addEventListener('keydown', async function (ev) {
    if (ev.key === 'Escape') { q.value = ''; q.blur(); if (S.view === 'search' || S.view === 'pin') setView('home'); return; }
    if (ev.key !== 'Enter') return;
    const text = q.value.trim();
    if (!text) { setView('home'); return; }
    if (/pinterest\.|pin\.it\//i.test(text)) {
      try {
        const id = await P.pinIdFromText(text);
        if (!id) { toast('Não reconheci esse link de Pin.', 'err'); return; }
        setView('pin', { pinId: id });
      } catch (e) { toast('Não consegui abrir o link: ' + e.message, 'err'); }
      return;
    }
    setView('search', { query: text });
  });
  q.addEventListener('paste', function () {
    // colou um link de Pin? abre direto
    setTimeout(function () {
      if (/^(https?:\/\/)?([a-z]+\.)?(pinterest\.[a-z.]+\/pin\/|pin\.it\/)/i.test(q.value.trim())) {
        q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      }
    }, 0);
  });
  $('btnClear').onclick = function () { q.value = ''; setView('home'); };
  $('btnBack').onclick = function () { setView('boards'); };
  $('btnRefresh').onclick = function () { setView(S.view, {}); };

  document.querySelectorAll('#tabs button').forEach(function (b) {
    b.onclick = function () { q.value = ''; setView(b.dataset.tab === 'boards' ? 'boards' : 'home'); };
  });

  // ---------- filtros ----------
  function paintChips() {
    document.querySelectorAll('#chips button').forEach(function (b) { b.classList.toggle('on', b.dataset.f === FP.config.filter); });
  }
  document.querySelectorAll('#chips button').forEach(function (b) {
    b.onclick = function () {
      FP.config.filter = b.dataset.f; FP.saveConfig(); paintChips();
      feedEl.scrollTop = 0; relayout();
      if (!S.done && visibleCount() < 12) load();
    };
  });

  // ---------- rodape ----------
  const STEPS = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30];
  function paintFoot() {
    const sel = $('selTrack');
    if (!sel.options.length) {
      sel.add(new Option('Acima do vídeo', 'above'));
      for (let i = 1; i <= 10; i++) sel.add(new Option('V' + i, 'fixed:' + i));
    }
    sel.value = FP.config.trackMode === 'fixed' ? 'fixed:' + FP.config.track : 'above';
    $('durVal').textContent = String(FP.config.duration).replace('.', ',') + ' s';
  }
  $('selTrack').onchange = function () {
    const v = this.value;
    if (v === 'above') FP.config.trackMode = 'above';
    else { FP.config.trackMode = 'fixed'; FP.config.track = Number(v.split(':')[1]); }
    FP.saveConfig();
  };
  function stepDur(dir) {
    const d = FP.config.duration;
    let i = STEPS.findIndex(function (s) { return s >= d; });
    if (i < 0) i = STEPS.length - 1;
    if (dir > 0) i = STEPS[i] > d ? i : i + 1; else i = i - 1;
    FP.config.duration = STEPS[Math.max(0, Math.min(STEPS.length - 1, i))];
    FP.saveConfig(); paintFoot(); $('setDur').value = FP.config.duration;
  }
  $('durMinus').onclick = function () { stepDur(-1); };
  $('durPlus').onclick = function () { stepDur(1); };

  // ---------- login ----------
  function showLogin(msg) {
    $('login').hidden = false;
    const st = $('loginStatus');
    st.textContent = msg || '';
    st.classList.toggle('err', !!msg);
    renderBrowsers();
  }

  function renderBrowsers() {
    const box = $('browserBtns');
    box.innerHTML = '';
    const list = FP.login.available();
    if (!list.length) {
      box.innerHTML = '<p class="muted small">Não achei Opera GX, Edge ou Chrome. Use “Outra forma de entrar” abaixo.</p>';
      return;
    }
    const pref = list.find(function (b) { return b.id === FP.config.browser; }) || list[0];
    const ordered = [pref].concat(list.filter(function (b) { return b !== pref; }));
    ordered.forEach(function (b, i) {
      const btn = document.createElement('button');
      btn.className = 'btn ' + (i === 0 ? 'primary big' : 'ghost sm');
      btn.textContent = i === 0 ? 'Entrar com o ' + b.name : 'Usar o ' + b.name;
      btn.onclick = function () { doLogin(b.id); };
      box.appendChild(btn);
    });
  }

  async function doLogin(id) {
    const st = $('loginStatus');
    st.classList.remove('err');
    $('loginActions').hidden = false;
    $('btnDoneLogin').hidden = true;
    $('browserBtns').querySelectorAll('button').forEach(function (b) { b.disabled = true; });
    try {
      await FP.login.start(id, function (t, phase) {
        st.textContent = t;
        $('btnDoneLogin').hidden = phase !== 'browser';
      });
      FP.config.browser = id; FP.saveConfig();
      cachedUser = '';
      setTimeout(function () { $('login').hidden = true; setView('home'); }, 500);
    } catch (e) {
      if (e.message !== 'cancelado') { st.textContent = e.message; st.classList.add('err'); }
      else st.textContent = '';
    } finally {
      $('loginActions').hidden = true;
      $('browserBtns').querySelectorAll('button').forEach(function (b) { b.disabled = false; });
    }
  }
  $('btnCancelLogin').onclick = function () { FP.login.cancel(); };
  $('btnDoneLogin').onclick = function () { this.hidden = true; FP.login.finish(); };
  $('btnManual').onclick = function () {
    try {
      FP.login.manual($('manualCookie').value);
      $('manualCookie').value = '';
      $('login').hidden = true;
      setView('home');
    } catch (e) { const st = $('loginStatus'); st.textContent = e.message; st.classList.add('err'); }
  };

  // ---------- configuracoes ----------
  function openSettings() {
    const c = FP.config;
    $('setDur').value = c.duration;
    $('setFit').value = c.fit;
    $('setDir').value = c.downloads;
    $('setUser').value = c.username;
    const sb = $('setBrowser');
    sb.innerHTML = '';
    sb.add(new Option('Automático', 'auto'));
    FP.login.available().forEach(function (b) { sb.add(new Option(b.name, b.id)); });
    sb.value = c.browser;
    if (sb.selectedIndex < 0) sb.value = 'auto';
    $('verLabel').textContent = 'v' + FP.version;
    $('scrim').hidden = false;
    $('settings').classList.add('open');
  }
  function closeSettings() {
    $('settings').classList.remove('open');
    $('scrim').hidden = true;
  }
  $('btnSettings').onclick = openSettings;
  $('btnCloseSettings').onclick = closeSettings;
  $('scrim').onclick = closeSettings;
  $('setDur').onchange = function () {
    const v = Math.max(0.5, Math.min(60, Number(this.value) || 5));
    FP.config.duration = v; this.value = v; FP.saveConfig(); paintFoot();
  };
  $('setFit').onchange = function () { FP.config.fit = this.value; FP.saveConfig(); };
  $('setDir').onchange = function () { if (this.value.trim()) { FP.config.downloads = this.value.trim(); FP.saveConfig(); } };
  $('btnOpenDir').onclick = function () { FP.openFolder(FP.config.downloads); };
  $('setUser').onchange = function () { FP.config.username = this.value.trim(); cachedUser = ''; FP.saveConfig(); };
  $('setBrowser').onchange = function () { FP.config.browser = this.value; FP.saveConfig(); };
  $('btnLogout').onclick = function () {
    FP.login.clearSession();
    try { FP.node.fs.rmSync(FP.paths.profile, { recursive: true, force: true }); } catch (e) {}
    cachedUser = '';
    closeSettings();
    colsEl.innerHTML = ''; boardsEl.innerHTML = '';
    showLogin();
  };
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && $('settings').classList.contains('open')) closeSettings();
  });

  // ---------- atualizacao ----------
  let pending = null;
  async function checkUpdate(manual) {
    const st = $('updStatus');
    if (manual) st.textContent = 'Procurando…';
    try {
      const info = await FP.updater.check();
      pending = info;
      const pill = $('updatePill');
      if (info) {
        pill.hidden = false;
        pill.querySelector('span').textContent = 'v' + info.version;
        pill.title = 'Nova versão disponível';
        st.textContent = 'Versão ' + info.version + ' disponível.';
        if (manual) openUpdate();
      } else {
        pill.hidden = true;
        if (manual) st.textContent = 'Você está na versão mais nova.';
      }
    } catch (e) {
      if (manual) st.textContent = 'Não consegui verificar (' + e.message + ').';
    }
  }
  function openUpdate() {
    if (!pending) return;
    $('updTitle').textContent = 'ForeverPin ' + pending.version + ' disponível';
    $('updNotes').textContent = pending.notes || 'Melhorias e correções.';
    $('updProgress').textContent = '';
    $('updProgress').classList.remove('err');
    $('btnUpdNow').disabled = false;
    $('updModal').hidden = false;
  }
  $('updatePill').onclick = openUpdate;
  $('btnCheckUpdate').onclick = function () { checkUpdate(true); };
  $('btnUpdLater').onclick = function () { $('updModal').hidden = true; };
  $('btnUpdNow').onclick = async function () {
    const pr = $('updProgress');
    this.disabled = true;
    try {
      const r = await FP.updater.apply(pending, function (t) { pr.textContent = t; });
      if (r.restart) {
        pr.textContent = 'Atualizado! Feche e abra o Premiere para terminar.';
      } else {
        pr.textContent = 'Atualizado! Recarregando…';
        setTimeout(function () { location.reload(); }, 700);
      }
    } catch (e) {
      pr.textContent = 'Não deu: ' + e.message;
      pr.classList.add('err');
      this.disabled = false;
    }
  };

  // ---------- inicio ----------
  paintChips();
  paintFoot();
  lastCols = colCount();
  if (FP.login.isLogged()) setView('home');
  else { buildCols(); showLogin(); }
  setTimeout(function () { checkUpdate(false); }, 3000);
  setInterval(function () { checkUpdate(false); }, 6 * 60 * 60 * 1000);
})();
