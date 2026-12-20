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

  // ---------- historico: ultimas midias usadas (so as informacoes do Pin, nao os arquivos) ----------
  const H = {
    MAX: 60,
    list: function () {
      try { const l = JSON.parse(FP.node.fs.readFileSync(FP.paths.history, 'utf8')); return Array.isArray(l) ? l : []; } catch (e) { return []; }
    },
    save: function (l) {
      try { FP.mkdirp(FP.paths.data); FP.node.fs.writeFileSync(FP.paths.history, JSON.stringify(l)); } catch (e) {}
    },
    add: function (it) {
      if (!it || !it.id) return;
      const l = H.list().filter(function (x) { return x.id !== it.id; });
      l.unshift(it);
      H.save(l.slice(0, H.MAX));
    },
    remove: function (id) { H.save(H.list().filter(function (x) { return x.id !== id; })); },
    clear: function () { H.save([]); },
  };

  // ---------- estado ----------
  const S = {
    view: 'home',      // home | search | boards | board | pin | history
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
    el.className = 'tile';
    el.draggable = true;
    el.style.aspectRatio = '1 / ' + Math.min(Math.max(it.ratio, 0.4), 2.6).toFixed(4);
    el.innerHTML =
      '<img alt="" decoding="async">' +
      '<div class="ov"></div>' +
      (it.isVideo ? '<span class="tag">' + svg('i-play') + (it.duration ? fmtDur(it.duration) : 'Vídeo') + '</span>' : (it.png ? '<span class="tag">PNG</span>' : '')) +
      '<div class="title"></div>';
    const img = el.querySelector('img');
    img.dataset.src = it.thumb;
    img.onload = function () { img.classList.add('ok'); };
    el.querySelector('.title').textContent = it.title;
    if (S.view === 'history') {
      const del = document.createElement('button');
      del.className = 'del'; del.title = 'Tirar do histórico'; del.innerHTML = svg('i-x');
      del.draggable = false;
      del.addEventListener('mousedown', function (ev) { ev.stopPropagation(); });
      del.addEventListener('dblclick', function (ev) { ev.stopPropagation(); });
      del.addEventListener('click', function (ev) {
        ev.stopPropagation();
        H.remove(it.id);
        S.items = S.items.filter(function (x) { return x.id !== it.id; });
        relayout();
      });
      el.appendChild(del);
    }

    let hoverTimer = 0;
    el.addEventListener('mouseenter', function () {
      clearTimeout(hoverTimer);
      if (it.isVideo) { hoverTimer = setTimeout(function () { startPreview(it, el); }, 250); return; }
      if (FP.media.ready(it)) return;
      hoverTimer = setTimeout(function () { prefetch(it, el); }, 220);
    });
    el.addEventListener('mouseleave', function () { clearTimeout(hoverTimer); stopPreview(el); });

    let dragOk = false;
    el.addEventListener('dragstart', function (ev) {
      dragOk = FP.media.dragData(ev, it);
      if (!dragOk) {
        ev.preventDefault();
        prefetch(it, el).then(function () { toast('Pronto — pode arrastar.', 'ok'); }).catch(function () {});
        toast(it.isVideo ? 'Baixando o vídeo… arraste de novo em um instante' : 'Baixando… arraste de novo em um instante');
      }
    });

    el.addEventListener('dragend', function () { FP.media.dropped(it); if (dragOk) H.add(it); dragOk = false; });
    el.addEventListener('dblclick', function (ev) { ev.preventDefault(); insert(it, el); });
    el.addEventListener('contextmenu', function (ev) {
      ev.preventDefault();
      if (S.view === 'history') openCtx(ev, it, el);
    });
    return el;
  }

  // Menu do botao direito (so no Historico)
  const ctxEl = $('ctx');
  let ctxItem = null, ctxTile = null;
  function openCtx(ev, it, el) {
    ctxItem = it; ctxTile = el;
    ctxEl.hidden = false;
    const w = ctxEl.offsetWidth, h = ctxEl.offsetHeight;
    ctxEl.style.left = Math.max(6, Math.min(ev.clientX, window.innerWidth - w - 6)) + 'px';
    ctxEl.style.top = Math.max(6, Math.min(ev.clientY, window.innerHeight - h - 6)) + 'px';
  }
  function closeCtx() { ctxEl.hidden = true; ctxItem = null; ctxTile = null; }
  ctxEl.addEventListener('mousedown', function (ev) { ev.stopPropagation(); });
  ctxEl.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
  ctxEl.querySelectorAll('button').forEach(function (b) {
    b.onclick = async function () {
      const it = ctxItem, el = ctxTile;
      closeCtx();
      if (!it) return;
      if (b.dataset.act === 'remove') {
        H.remove(it.id);
        S.items = S.items.filter(function (x) { return x.id !== it.id; });
        relayout();
        return;
      }
      try {
        if (el) el.classList.add('busy');
        const file = await FP.media.reveal(it);
        FP.showFile(file);
      } catch (e) {
        toast('Não consegui achar o arquivo: ' + e.message, 'err');
      } finally {
        if (el) el.classList.remove('busy');
      }
    };
  });
  document.addEventListener('mousedown', function () { if (!ctxEl.hidden) closeCtx(); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !ctxEl.hidden) closeCtx(); });
  window.addEventListener('blur', function () { if (!ctxEl.hidden) closeCtx(); });
  feedEl.addEventListener('scroll', function () { if (!ctxEl.hidden) closeCtx(); });

  // Previa de video: toca sem som enquanto o mouse esta em cima (so um por vez).
  let previewEl = null;
  function startPreview(it, el) {
    stopPreview();
    if (!it.videoUrl) return;
    const v = document.createElement('video');
    v.className = 'preview';
    v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto';
    v.src = it.videoUrl;
    v.addEventListener('playing', function () { v.classList.add('ok'); });
    v.addEventListener('error', function () { v.remove(); });
    el.insertBefore(v, el.querySelector('.ov'));
    previewEl = v;
    const p = v.play(); if (p && p.catch) p.catch(function () {});
  }
  function stopPreview(el) {
    const v = el ? el.querySelector('video.preview') : previewEl;
    if (!v) return;
    try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {}
    v.remove();
    if (v === previewEl) previewEl = null;
  }

  // Esqueleto: blocos no formato do mosaico enquanto a primeira pagina carrega.
  function showSkeleton() {
    hideSkeleton();
    const ratios = [1.35, 0.8, 1.6, 1.05, 1.25, 0.75, 1.5, 1.1, 0.9];
    cols.forEach(function (c, i) {
      for (let k = 0; k < 4; k++) {
        const s = document.createElement('div');
        s.className = 'skel';
        s.style.aspectRatio = '1 / ' + ratios[(i * 4 + k) % ratios.length];
        s.style.animationDelay = ((i + k) * 0.08) + 's';
        c.appendChild(s);
      }
    });
  }
  function hideSkeleton() { colsEl.querySelectorAll('.skel').forEach(function (s) { s.remove(); }); }

  function fmtDur(s) {
    s = Math.round(s);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function prefetch(it, el) {
    el.classList.add('busy');
    return FP.media.fetch(it).catch(function (e) {
      toast('Não consegui baixar: ' + e.message, 'err');
      throw e;
    }).finally(function () {
      el.classList.remove('busy');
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
      H.add(it);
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
    S.items = []; S.seen = new Set(); S.dry = 0; S.dryStop = false;
    Object.assign(S, extra || {});
    feedEl.scrollTop = 0;
    chrome(view);
    relayout();
    load();
  }

  // Botoes e textos de cada tela
  function chrome(view) {
    const boardsMode = view === 'boards';
    boardsEl.hidden = !boardsMode;
    colsEl.hidden = boardsMode;
    $('chips').style.visibility = boardsMode ? 'hidden' : '';
    boardsEl.innerHTML = '';
    $('btnBack').hidden = view !== 'board';
    $('btnClear').hidden = !(view === 'search' || view === 'pin');
    $('chipHist').classList.toggle('on', view === 'history');
    const hc = $('btnHistClear'); hc.hidden = view !== 'history'; hc.textContent = 'Limpar'; hc.classList.remove('warn');
    $('crumb').textContent =
      view === 'search' ? 'Resultados para “' + S.query + '”' :
      view === 'board' ? S.board.name :
      view === 'pin' ? 'Pin' : '';
    emptyEl.hidden = true;
  }

  // Feed guardado ao abrir o Historico: ao sair, volta igualzinho (sem recarregar).
  let savedFeed = null;
  function openHistory() {
    savedFeed = {
      view: S.view, query: S.query, board: S.board, pinId: S.pinId, bookmark: S.bookmark, done: S.done,
      items: S.items, seen: S.seen, dry: S.dry, dryStop: S.dryStop, scroll: feedEl.scrollTop, q: q.value,
    };
    q.value = ''; closeSuggest();
    setView('history');
  }
  function closeHistory() {
    const f = savedFeed; savedFeed = null;
    if (!f || f.view === 'history') { setView('home'); return; }
    S.token++;
    S.view = f.view; S.query = f.query; S.board = f.board; S.pinId = f.pinId;
    S.bookmark = f.bookmark; S.done = f.done; S.loading = false;
    S.items = f.items; S.seen = f.seen; S.dry = f.dry || 0; S.dryStop = f.dryStop;
    q.value = f.q || '';
    chrome(S.view);
    if (S.view === 'boards') { S.items.forEach(addBoard); } else relayout();
    feedEl.scrollTop = f.scroll || 0;
    maybeMore();
  }

  async function fetchPage() {
    switch (S.view) {
      case 'home': return P.home(S.bookmark);
      case 'history': return { items: H.list(), bookmark: null };
      case 'search': return P.search(S.query, S.bookmark, FP.config.filter === 'video' ? 'videos' : 'pins');
      case 'board': return P.board(S.board, S.bookmark);
      case 'pin': {
        const it = await P.pin(S.pinId);
        return { items: it ? [it] : [], bookmark: null };
      }
      case 'boards': {
        const user = await username();
        if (!user) throw new Error('Não consegui descobrir sua conta. Tente sair e entrar de novo.');
        return P.boards(user, S.bookmark);
      }
    }
  }

  async function load() {
    if (S.loading || S.done) return;
    S.loading = true;
    const first = S.view !== 'boards' && visibleCount() === 0;
    if (first) showSkeleton(); else loaderEl.hidden = false;
    const token = S.token;
    const before = visibleCount();
    let rounds = 0;
    try {
      do {
        const r = await fetchPage();
        if (token !== S.token) return;
        hideSkeleton();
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
      showEmpty('Não consegui carregar', e.message, 'Tentar de novo', function () { setView(S.view, {}); });
      S.done = true;
      return;
    } finally {
      if (token === S.token) { S.loading = false; loaderEl.hidden = true; hideSkeleton(); }
    }
    if (S.view === 'boards' && !S.items.length) showEmpty('Nenhuma pasta', 'Suas pastas do Pinterest aparecem aqui.');
    // com filtro, para de procurar depois de 2 rodadas sem nada novo (nada de carregamento infinito)
    if (S.view !== 'boards' && FP.config.filter !== 'all' && !S.done) {
      S.dry = visibleCount() === before ? (S.dry || 0) + 1 : 0;
      if (S.dry >= 2) { S.done = true; S.dryStop = true; }
    }
    updateEmpty();
    maybeMore();
  }

  function maybeMore() {
    if (S.loading || S.done) return;
    if (feedEl.scrollTop + feedEl.clientHeight > feedEl.scrollHeight - 1600) load();
  }

  function updateEmpty() {
    if (S.loading || S.view === 'boards') return;
    if (S.dryStop) {
      const f = FP.config.filter;
      const what = f === 'video' ? 'vídeos' : 'PNGs';
      showEmpty(visibleCount() ? 'Por enquanto é isso' : 'Poucos ' + what + ' por aqui',
        S.view === 'home' ? 'Faça uma busca para ver mais ' + what + '.' : 'Tente “Tudo” ou outra busca.');
      return;
    }
    if (S.view === 'history') $('btnHistClear').hidden = !S.items.length;
    if (S.view === 'history' && !S.items.length) showEmpty('Nada no histórico', 'As mídias que você usar aparecem aqui.');
    else if (!S.items.length && S.done) showEmpty('Nada por aqui', S.view === 'search' ? 'Tente outra busca.' : '');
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

  let cachedUser = null; // { username, image }
  async function whoami() {
    if (cachedUser) return cachedUser;
    try { cachedUser = await P.me(); } catch (e) { if (e instanceof P.AuthError) throw e; }
    return cachedUser;
  }
  async function username() { const u = await whoami(); return u ? u.username : ''; }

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
  const sugEl = $('suggest');
  const RECENT_MAX = 6;
  let sugItems = [], sugIndex = -1, sugTimer = 0, sugToken = 0;

  function recent() { return FP.config.recent || []; }
  function remember(text) {
    const r = recent().filter(function (x) { return x.toLowerCase() !== text.toLowerCase(); });
    r.unshift(text);
    FP.config.recent = r.slice(0, RECENT_MAX);
    FP.saveConfig();
  }
  function forget(text) {
    FP.config.recent = recent().filter(function (x) { return x !== text; });
    FP.saveConfig();
  }

  function closeSuggest() { sugEl.hidden = true; sugItems = []; sugIndex = -1; }

  function renderSuggest(items, isRecent) {
    sugItems = items; sugIndex = -1;
    if (!items.length) { closeSuggest(); return; }
    sugEl.innerHTML = isRecent ? '<div class="sug-head">Buscas recentes</div>' : '';
    const term = q.value.trim().toLowerCase();
    items.forEach(function (text, i) {
      const row = document.createElement('div');
      row.className = 'sug';
      row.innerHTML = svg(isRecent ? 'i-clock' : 'i-search') + '<span></span>' +
        (isRecent ? '<button class="ib xs" title="Remover">' + svg('i-x') + '</button>' : '');
      const span = row.querySelector('span');
      // destaca o que falta completar, como no Pinterest
      if (!isRecent && term && text.toLowerCase().indexOf(term) === 0) {
        span.textContent = text.slice(0, term.length);
        const b = document.createElement('b'); b.textContent = text.slice(term.length); span.appendChild(b);
      } else span.textContent = text;
      row.addEventListener('mousedown', function (ev) {
        ev.preventDefault();
        if (ev.target.closest('button')) { forget(text); renderSuggest(recent(), true); return; }
        runSearch(text);
      });
      row.addEventListener('mousemove', function () { highlight(i); });
      sugEl.appendChild(row);
    });
    sugEl.hidden = false;
  }

  function highlight(i) {
    sugIndex = i;
    sugEl.querySelectorAll('.sug').forEach(function (r, k) { r.classList.toggle('on', k === i); });
  }

  function updateSuggest() {
    clearTimeout(sugTimer);
    const text = q.value.trim();
    if (!text) { renderSuggest(recent(), true); return; }
    if (/pinterest\.|pin\.it\//i.test(text)) { closeSuggest(); return; }
    const token = ++sugToken;
    sugTimer = setTimeout(async function () {
      try {
        const list = await P.suggest(text);
        if (token === sugToken && document.activeElement === q) renderSuggest(list, false);
      } catch (e) { if (token === sugToken) closeSuggest(); }
    }, 160);
  }

  async function runSearch(text) {
    text = String(text || '').trim();
    closeSuggest();
    q.value = text;
    q.blur();
    if (!text) { setView('home'); return; }
    if (/pinterest\.|pin\.it\//i.test(text)) {
      try {
        const id = await P.pinIdFromText(text);
        if (!id) { toast('Não reconheci esse link de Pin.', 'err'); return; }
        setView('pin', { pinId: id });
      } catch (e) { toast('Não consegui abrir o link: ' + e.message, 'err'); }
      return;
    }
    remember(text);
    setView('search', { query: text });
  }

  q.addEventListener('focus', updateSuggest);
  q.addEventListener('input', updateSuggest);
  q.addEventListener('blur', function () { setTimeout(closeSuggest, 120); });
  q.addEventListener('keydown', function (ev) {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      if (!sugItems.length) return;
      ev.preventDefault();
      const n = sugItems.length;
      highlight(ev.key === 'ArrowDown' ? (sugIndex + 1) % n : (sugIndex - 1 + n) % n);
      return;
    }
    if (ev.key === 'Escape') {
      if (!sugEl.hidden) { closeSuggest(); return; }
      q.value = ''; q.blur(); if (S.view === 'search' || S.view === 'pin') setView('home');
      return;
    }
    if (ev.key === 'Enter') runSearch(sugIndex >= 0 ? sugItems[sugIndex] : q.value);
  });
  q.addEventListener('paste', function () {
    // colou um link de Pin? abre direto
    setTimeout(function () {
      if (/^(https?:\/\/)?([a-z]+\.)?(pinterest\.[a-z.]+\/pin\/|pin\.it\/)/i.test(q.value.trim())) runSearch(q.value);
    }, 0);
  });
  $('btnClear').onclick = function () { q.value = ''; setView('home'); };
  $('brand').onclick = function () { q.value = ''; closeSuggest(); setView('home'); };
  $('btnBack').onclick = function () { setView('boards'); };
  $('btnRefresh').onclick = function () { setView(S.view, {}); };


  // ---------- filtros ----------
  function paintChips() {
    document.querySelectorAll('#chips button[data-f]').forEach(function (b) { b.classList.toggle('on', b.dataset.f === FP.config.filter); });
  }
  document.querySelectorAll('#chips button[data-f]').forEach(function (b) {
    b.onclick = function () {
      const wasVideo = FP.config.filter === 'video';
      const sameFilter = FP.config.filter === b.dataset.f;
      FP.config.filter = b.dataset.f; FP.saveConfig(); paintChips();
      // no Historico, os filtros voltam para o feed de antes, do jeito que estava
      if (S.view === 'history') { closeHistory(); if (sameFilter) return; }
      // na busca, "Videos" usa a busca de videos do Pinterest: recarrega
      if (S.view === 'search' && wasVideo !== (FP.config.filter === 'video')) { setView('search', { query: S.query }); return; }
      if (S.dryStop) { S.dryStop = false; S.done = !S.bookmark; }
      S.dry = 0;
      feedEl.scrollTop = 0; relayout();
      if (!S.done && visibleCount() < 12) load();
    };
  });

  $('chipHist').onclick = function () {
    if (S.view === 'history') closeHistory(); else openHistory();
  };
  let clearTimer = 0;
  $('btnHistClear').onclick = function () {
    const b = this;
    if (!b.classList.contains('warn')) {
      b.classList.add('warn'); b.textContent = 'Limpar tudo?';
      clearTimeout(clearTimer);
      clearTimer = setTimeout(function () { b.classList.remove('warn'); b.textContent = 'Limpar'; }, 3000);
      return;
    }
    clearTimeout(clearTimer);
    H.clear();
    setView('history');
    toast('Histórico limpo', 'ok');
  };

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
    $('selFit').value = FP.config.fit;
  }
  $('selFit').onchange = function () { FP.config.fit = this.value; FP.saveConfig(); };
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
    FP.saveConfig(); paintFoot();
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

  async function renderBrowsers(fallback) {
    const box = $('browserBtns');
    const b = await FP.login.pick();
    box.innerHTML = '';
    if (!b) {
      box.innerHTML = '<p class="muted small">Não achei um navegador compatível. Use “Outra forma de entrar” abaixo.</p>';
      return;
    }
    const btn = document.createElement('button');
    btn.className = 'btn primary big';
    btn.textContent = 'Entrar no Pinterest';
    btn.onclick = function () { doLogin(); };
    box.appendChild(btn);
    const note = document.createElement('p');
    note.className = 'muted small';
    note.textContent = 'Abre no ' + b.name + '.';
    box.appendChild(note);
    // se o navegador padrao falhar, oferece o Edge (vem em todo Windows)
    const edge = FP.login.available().find(function (x) { return x.id === 'edge'; });
    if (fallback && edge && b.id !== 'edge') {
      const alt = document.createElement('button');
      alt.className = 'btn ghost sm';
      alt.textContent = 'Tentar com o Edge';
      alt.onclick = function () { doLogin('edge'); };
      box.appendChild(alt);
    }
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
      cachedUser = null;
      setTimeout(function () { $('login').hidden = true; setView('home'); }, 500);
    } catch (e) {
      if (e.message !== 'cancelado') { st.textContent = e.message; st.classList.add('err'); renderBrowsers(true); }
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
    $('dirLabel').textContent = FP.config.downloads;
    $('verLabel').textContent = 'v' + FP.version;
    paintAccount();
    $('scrim').hidden = false;
    $('settings').classList.add('open');
  }
  async function paintAccount() {
    const name = $('accName'), av = $('accAvatar');
    try {
      const u = await whoami();
      name.textContent = u ? '@' + u.username : 'Conectado';
      av.style.backgroundImage = u && u.image ? 'url("' + u.image.replace(/"/g, '%22') + '")' : '';
      av.textContent = u && !u.image ? u.username.charAt(0).toUpperCase() : '';
    } catch (e) { name.textContent = 'Conectado'; }
  }
  function closeSettings() {
    $('settings').classList.remove('open');
    $('scrim').hidden = true;
  }
  $('btnSettings').onclick = openSettings;
  $('btnCloseSettings').onclick = closeSettings;
  $('scrim').onclick = closeSettings;
  $('btnOpenDir').onclick = function () { FP.openFolder(FP.config.downloads); };
  $('btnLogout').onclick = function () {
    FP.login.clearSession();
    try { FP.node.fs.rmSync(FP.paths.profile, { recursive: true, force: true }); } catch (e) {}
    cachedUser = null;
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
        if (!manual) FP.log('atualizacao automatica: achou v' + info.version);
        if (pill.hidden && !manual) toast('Nova versão do ForeverPin disponível (v' + info.version + ').', 'ok');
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
      else FP.log('atualizacao automatica: falhou', e.message);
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
  // atualizacao: ao abrir, a cada 30 min e quando voce volta para o Premiere
  // (o GitHub permite 60 consultas por hora; aqui sao no maximo ~10)
  let lastCheck = 0;
  function autoCheck() { lastCheck = Date.now(); checkUpdate(false); }
  function checkIfStale() { if (Date.now() - lastCheck > 3 * 60 * 1000) autoCheck(); }
  FP.log('painel aberto, v' + FP.version);
  FP.host('fp_ping').then(function (r) { FP.log('host.jsx recarregado:', FP.hostLoad, '| Premiere', r.ok ? r.value : r.error); });
  setTimeout(autoCheck, 3000);
  setInterval(autoCheck, 10 * 60 * 1000);
  // voltou a mexer no painel: confere se faz mais de 3 min
  document.addEventListener('mouseenter', checkIfStale);
  document.addEventListener('pointerdown', checkIfStale, true);
  window.addEventListener('focus', checkIfStale);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) checkIfStale();
  });
})();
