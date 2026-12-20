// ForeverPin - by revmpt
// Midia em duas pastas:
// - cache temporario: o que e baixado adiantado (mouse em cima). Tem limite e se limpa sozinho.
// - pasta permanente (Documentos\ForeverPin): so o que voce usou (dois cliques ou arrastar).
//   Nunca e apagada sozinha, porque o projeto do Premiere aponta para esses arquivos.
(function () {
  'use strict';
  const FP = window.FP;
  const { fs, path } = FP.node;

  const CACHE_MAX = 300 * 1024 * 1024; // 300 MB
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const jobs = {}; // id -> Promise<arquivo no cache>

  function ext(item) {
    if (item.isVideo) return '.mp4';
    const m = /\.(jpe?g|png|gif|webp)(\?|$)/i.exec(item.full);
    return m ? '.' + m[1].toLowerCase().replace('jpeg', 'jpg') : '.jpg';
  }
  function name(item) { return 'pin-' + item.id + ext(item); }
  function cacheFile(item) { return path.join(FP.paths.cache, name(item)); }
  function keptFile(item) { return path.join(FP.config.downloads, name(item)); }

  function has(file) { try { return fs.statSync(file).size > 0; } catch (e) { return false; } }
  function ready(item) { return has(keptFile(item)) || has(cacheFile(item)); }

  // ---------- limpeza do cache ----------
  let pruneTimer = 0;
  function prune() {
    clearTimeout(pruneTimer);
    pruneTimer = setTimeout(function () {
      try {
        const now = Date.now();
        const files = fs.readdirSync(FP.paths.cache).map(function (n) {
          const p = path.join(FP.paths.cache, n);
          try { const st = fs.statSync(p); return { p: p, size: st.size, t: st.mtimeMs, part: /\.part$/.test(n) }; } catch (e) { return null; }
        }).filter(Boolean);
        // restos de downloads interrompidos
        files.filter(function (f) { return f.part && now - f.t > 10 * 60 * 1000; })
          .forEach(function (f) { try { fs.unlinkSync(f.p); } catch (e) {} });
        const live = files.filter(function (f) { return !f.part; }).sort(function (a, b) { return a.t - b.t; });
        let total = live.reduce(function (s, f) { return s + f.size; }, 0);
        for (const f of live) {
          if (total <= CACHE_MAX) break;
          try { fs.unlinkSync(f.p); total -= f.size; } catch (e) {}
        }
      } catch (e) {}
    }, 1500);
  }

  // Baixa para o cache (ou devolve o que ja existe).
  function fetch(item) {
    if (has(keptFile(item))) return Promise.resolve(keptFile(item));
    const file = cacheFile(item);
    if (has(file)) return Promise.resolve(file);
    if (jobs[item.id]) return jobs[item.id];
    FP.mkdirp(FP.paths.cache);
    // pin de video sem MP4 direto (so streaming) chega aqui como imagem: usa a capa
    const url = item.isVideo ? item.videoUrl : item.full;
    const headers = { 'User-Agent': UA, 'Referer': 'https://www.pinterest.com/' };
    const p = FP.download(url, file, null, headers).catch(function (e) {
      // se o original nao existir, tenta a versao 736x
      if (!item.isVideo && /\/originals\//.test(url)) return FP.download(url.replace('/originals/', '/736x/'), file, null, headers);
      throw e;
    }).then(function (f) { prune(); return f; })
      .finally(function () { delete jobs[item.id]; });
    jobs[item.id] = p;
    return p;
  }

  // Leva do cache para a pasta permanente (instantaneo: o arquivo ja esta no PC).
  function keep(item) {
    const kept = keptFile(item);
    if (has(kept)) return kept;
    const cached = cacheFile(item);
    if (!has(cached)) return null;
    FP.mkdirp(FP.config.downloads);
    try { fs.renameSync(cached, kept); }
    catch (e) { fs.copyFileSync(cached, kept); try { fs.unlinkSync(cached); } catch (x) {} }
    return kept;
  }

  // ---------- o que foi desfeito (Ctrl+Z) volta para o cache ----------
  // Cada midia levada para a pasta permanente fica anotada (arquivo + projeto) por 24 h.
  // De tempos em tempos o ForeverPin pergunta ao Premiere se ela ainda esta em alguma
  // sequencia daquele projeto. Se nao estiver, tira do painel Projeto e devolve ao cache.
  // So confere projetos abertos: midia de projeto fechado nunca e tocada.
  const WATCH_MS = 24 * 60 * 60 * 1000;
  function usedList() { return FP.readJSON(FP.paths.used, []); }
  function saveUsed(l) { try { FP.writeJSON(FP.paths.used, l); } catch (e) {} }

  // hold: quanto tempo esperar antes de conferir (no arrastar, ate voce soltar)
  function record(file, hold) {
    const l = usedList().filter(function (x) { return x.file !== file; });
    const entry = { file: file, t: Date.now(), after: Date.now() + (hold || 1500), project: null };
    l.push(entry);
    saveUsed(l);
    // o projeto ativo e onde a midia entrou
    FP.log('usada:', path.basename(file));
    FP.host('fp_projectPath').then(function (r) {
      if (!r.ok || !r.value) { FP.log('  projeto: nao consegui saber', r.error || ''); return; }
      FP.log('  projeto:', r.value);
      const l2 = usedList();
      const e = l2.find(function (x) { return x.file === file && x.t === entry.t; });
      if (e) { e.project = r.value; saveUsed(l2); }
    });
  }

  let sweeping = false;
  async function sweep() {
    if (sweeping) return;
    sweeping = true;
    try {
      const now = Date.now();
      let l = usedList().filter(function (x) { return now - x.t < WATCH_MS && has(x.file); });
      const byProj = {};
      l.forEach(function (x) {
        if (x.project && now > (x.after || x.t + 2000)) (byProj[x.project] = byProj[x.project] || []).push(x);
      });
      const drop = new Set();
      for (const proj of Object.keys(byProj)) {
        const group = byProj[proj];
        const r = await FP.host('fp_check', [proj, group.map(function (x) { return x.file; }).join('\n')]);
        if (!r.ok) { FP.log('conferencia falhou:', r.error); continue; }
        const parts = r.value.split('|');
        const marks = parts[0];
        if (/[NK]/.test(marks)) FP.log('conferencia:', group.map(function (x, i) { return path.basename(x.file) + '=' + marks.charAt(i); }).join(' '), '|', parts[1] || '');
        group.forEach(function (x, i) {
          // K: continua em algum projeto, entao o arquivo fica onde esta (nada de midia offline)
          if (marks.charAt(i) === 'K') { FP.log('  mantida (ainda esta no projeto):', path.basename(x.file)); drop.add(x.file); return; }
          if (marks.charAt(i) !== 'N') return;
          const dest = path.join(FP.paths.cache, path.basename(x.file));
          FP.mkdirp(FP.paths.cache);
          try {
            fs.renameSync(x.file, dest);
          } catch (e) {
            // o Premiere ainda segura o arquivo: tenta de novo na proxima conferencia
            FP.log('  nao deu para mover', path.basename(x.file), '-', e.code || e.message);
            return;
          }
          const t = new Date(); try { fs.utimesSync(dest, t, t); } catch (e) {}
          FP.log('  devolvida ao cache:', path.basename(x.file));
          drop.add(x.file);
        });
      }
      l = usedList().filter(function (x) { return now - x.t < WATCH_MS && has(x.file) && !drop.has(x.file); });
      saveUsed(l);
      if (drop.size) prune();
    } finally { sweeping = false; }
  }

  async function insert(item) {
    await fetch(item);
    const file = keep(item);
    if (!file) throw new Error('Nao consegui salvar o arquivo.');
    const c = FP.config;
    const r = await FP.host('fp_insert', [
      file, item.isVideo ? '1' : '0', c.trackMode, c.track, c.duration, c.fit, item.width, item.height,
    ]);
    if (!r.ok) throw new Error(r.error);
    record(file);
    return r.value; // "V3"
  }

  // Arrastar: o CEP entrega o arquivo ao Premiere pelo tipo especial abaixo.
  // Devolve false se o arquivo ainda nao foi baixado.
  function dragData(ev, item) {
    let file;
    try { file = keep(item); } catch (e) { file = null; }
    if (!file) return false;
    const dt = ev.dataTransfer;
    dt.effectAllowed = 'copy';
    dt.setData('com.adobe.cep.dnd.file.0', file);
    dt.setData('text/uri-list', 'file:///' + file.replace(/\\/g, '/'));
    dt.setData('text/plain', file);
    record(file, 10 * 60 * 1000); // so confere depois que voce soltar (dropped)
    return true;
  }

  // Fim do arrastar (soltou em qualquer lugar): libera a conferencia em 1,5 s.
  function dropped(item) {
    const file = keptFile(item);
    const l = usedList();
    const e = l.find(function (x) { return x.file === file; });
    if (e) { e.after = Date.now() + 4000; saveUsed(l); }
    setTimeout(sweep, 4500);
    organize(file, 0);
  }

  // Ao arrastar, o Premiere importa a midia solta no projeto: leva para a pasta ForeverPin.
  function organize(file, tries) {
    setTimeout(async function () {
      const r = await FP.host('fp_organize', [file]);
      if (!r.ok) { FP.log('organizar falhou:', r.error); return; }
      if (r.value === '0') { if (tries < 6) organize(file, tries + 1); return; } // ainda importando
      if (r.value !== 'ja') FP.log('na pasta ForeverPin:', path.basename(file));
    }, tries ? 1500 : 700);
  }

  FP.mkdirp(FP.paths.cache);
  prune();
  // Confere logo depois de cada mudanca na sequencia (o Premiere avisa) e, de reserva, a cada 30 s.
  let soon = 0;
  let gotEvent = false;
  function sweepSoon() {
    if (!gotEvent) { gotEvent = true; FP.log('aviso do Premiere: recebido'); }
    clearTimeout(soon); soon = setTimeout(sweep, 1000);
  }
  try { window.__adobe_cep__.addEventListener('com.revmpt.foreverpin.structure', sweepSoon); } catch (e) { FP.log('aviso do Premiere: nao deu para escutar', e.message); }
  FP.host('fp_bindEvents').then(function (r) { FP.log('aviso do Premiere:', r.ok ? 'ligado' : 'falhou ' + r.error); });
  setTimeout(sweep, 5 * 1000);
  setInterval(function () { if (usedList().length) sweep(); }, 30 * 1000);

  // Para "Mostrar no Explorador": garante o arquivo na pasta das midias usadas
  // (se so estiver no cache, leva para la; se o cache ja apagou, baixa de novo).
  async function reveal(item) {
    const kept = keptFile(item);
    if (has(kept)) return kept;
    if (!has(cacheFile(item))) await fetch(item);
    const f = keep(item);
    if (!f) throw new Error('Não consegui salvar o arquivo.');
    FP.log('mostrar no Explorador:', path.basename(f));
    return f;
  }

  FP.media = { fetch, insert, ready, dragData, dropped, prune, sweep, reveal };
})();
