// ForeverPin - by revmpt
// Conversa com o Pinterest usando a sua sessao (os mesmos pedidos que o site faz).
// Nao e uma API oficial: se o Pinterest mudar algo, e aqui que se ajusta.
(function () {
  'use strict';
  const FP = window.FP;
  const BASE = 'https://www.pinterest.com';
  const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

  class AuthError extends Error {}

  function session() { return FP.login.loadSession(); }

  function cookieHeader(s) {
    const seen = {};
    return (s.cookies || [])
      .filter(function (c) { if (seen[c.name]) return false; seen[c.name] = 1; return true; })
      .map(function (c) { return c.name + '=' + c.value; })
      .join('; ');
  }

  // Guarda cookies renovados pelo Pinterest (assim a sessao dura mais).
  function absorbCookies(s, res) {
    const set = res.headers['set-cookie'];
    if (!set || !set.length) return;
    let changed = false;
    set.forEach(function (line) {
      const m = /^([^=;\s]+)=([^;]*)/.exec(line);
      if (!m) return;
      const name = m[1], value = m[2];
      if (/expires=Thu, 01 Jan 1970/i.test(line) || /max-age=0/i.test(line)) return;
      const c = s.cookies.find(function (x) { return x.name === name; });
      if (c) { if (c.value !== value) { c.value = value; changed = true; } }
      else { s.cookies.push({ name: name, value: value, domain: '.pinterest.com' }); changed = true; }
    });
    if (changed) FP.login.saveSession(s);
  }

  async function resource(name, options, sourceUrl) {
    const s = session();
    if (!s) throw new AuthError('sem sessao');
    const data = JSON.stringify({ options: options, context: {} });
    const url = BASE + '/resource/' + name + '/get/?source_url=' + encodeURIComponent(sourceUrl) +
      '&data=' + encodeURIComponent(data) + '&_=' + Date.now();
    const csrf = (s.cookies.find(function (c) { return c.name === 'csrftoken'; }) || {}).value;
    const headers = {
      'Accept': 'application/json, text/javascript, */*, q=0.01',
      'Accept-Encoding': 'gzip, deflate, br',
      'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
      'User-Agent': s.ua || DEFAULT_UA,
      'X-Requested-With': 'XMLHttpRequest',
      'X-Pinterest-AppState': 'active',
      'X-Pinterest-Source-Url': sourceUrl,
      'X-Pinterest-PWS-Handler': 'www/index.js',
      'Referer': BASE + sourceUrl,
      'Cookie': cookieHeader(s),
    };
    if (csrf) headers['X-CSRFToken'] = csrf;
    const res = await FP.request(url, { headers: headers, timeout: 20000 });
    absorbCookies(s, res);
    if (res.status === 401 || res.status === 403) throw new AuthError('sessao expirada');
    let json;
    try { json = JSON.parse(res.body.toString('utf8')); }
    catch (e) { throw new Error('O Pinterest respondeu algo inesperado (HTTP ' + res.status + ').'); }
    const rr = json.resource_response || {};
    if (rr.error) {
      const code = rr.error.http_status || rr.error.status;
      if (code === 401 || code === 403 || /auth|login/i.test(rr.error.message || '')) throw new AuthError('sessao expirada');
      throw new Error(rr.error.message || 'Erro do Pinterest');
    }
    const bm = rr.bookmark || (json.resource && json.resource.options && (json.resource.options.bookmarks || [])[0]) || null;
    return { data: rr.data, bookmark: bm && bm !== '-end-' ? bm : null };
  }

  function list(data) {
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.results)) return data.results;
    if (data && Array.isArray(data.items)) return data.items;
    return [];
  }

  // ---------- normalizacao ----------
  function pickVideo(pin) {
    let vl = pin.videos && pin.videos.video_list;
    if (!vl && pin.story_pin_data && pin.story_pin_data.pages) {
      for (const pg of pin.story_pin_data.pages) {
        for (const bl of (pg.blocks || [])) {
          if (bl.video && bl.video.video_list) { vl = bl.video.video_list; break; }
        }
        if (vl) break;
      }
    }
    if (!vl) return null;
    const order = ['V_720P', 'V_EXP7', 'V_EXP6', 'V_EXP5', 'V_EXP4', 'V_EXP3', 'V_480P', 'V_360P'];
    let best = null;
    for (const k of order) { if (vl[k] && /\.mp4(\?|$)/.test(vl[k].url || '')) { best = vl[k]; break; } }
    if (!best) {
      for (const k in vl) { if (vl[k] && /\.mp4(\?|$)/.test(vl[k].url || '')) { best = vl[k]; break; } }
    }
    if (!best) return { url: null, hls: true };
    return { url: best.url, width: best.width, height: best.height, duration: best.duration ? best.duration / 1000 : 0 };
  }

  function normalize(p) {
    if (!p || typeof p !== 'object') return null;
    if (p.type && p.type !== 'pin') return null;
    if (p.is_promoted || p.promoter || p.ad_match_reason) return null;
    const im = p.images || {};
    const orig = im.orig || im['736x'] || im['564x'] || im['474x'];
    const thumb = im['474x'] || im['564x'] || im['236x'] || orig;
    if (!orig || !thumb) return null;
    const video = pickVideo(p);
    const w = (video && video.width) || orig.width || thumb.width || 1;
    const h = (video && video.height) || orig.height || thumb.height || 1;
    return {
      id: String(p.id),
      title: p.grid_title || p.title || (p.description || '').slice(0, 80) || '',
      thumb: thumb.url,
      full: orig.url,
      ratio: h / w,
      width: w,
      height: h,
      isVideo: !!(video && video.url),
      videoUrl: video && video.url,
      videoOnlyStream: !!(video && video.hls),
      duration: video && video.duration,
      png: /\.png(\?|$)/i.test(orig.url),
    };
  }

  function pins(data) { return list(data).map(normalize).filter(Boolean); }

  // ---------- pedidos ----------
  async function home(bookmark) {
    const r = await resource('UserHomefeedResource', {
      field_set_key: 'hf_grid', in_nux: false, prependPartner: false, prependUserNews: false,
      static_feed: false, bookmarks: bookmark ? [bookmark] : undefined,
    }, '/');
    return { items: pins(r.data), bookmark: r.bookmark };
  }

  // scope: 'pins' (tudo) ou 'videos' (a aba de videos do Pinterest, so videos)
  async function search(q, bookmark, scope) {
    scope = scope === 'videos' ? 'videos' : 'pins';
    const src = '/search/' + scope + '/?q=' + encodeURIComponent(q) + '&rs=typed';
    const r = await resource('BaseSearchResource', {
      query: q, scope: scope, rs: 'typed', redux_normalize_feed: true, source_url: src,
      auto_correction_disabled: false, bookmarks: bookmark ? [bookmark] : undefined,
    }, src);
    return { items: pins(r.data), bookmark: r.bookmark };
  }

  // Pagina HTML do Pinterest com a sua sessao (para o que nao vem pelos "resources").
  async function page(src) {
    const s = session();
    if (!s) throw new AuthError('sem sessao');
    const res = await FP.request(BASE + src, { headers: {
      'Accept': 'text/html', 'Accept-Encoding': 'gzip, deflate, br', 'Accept-Language': 'pt-BR,pt;q=0.9',
      'User-Agent': s.ua || DEFAULT_UA, 'Cookie': cookieHeader(s),
    }, timeout: 20000 });
    absorbCookies(s, res);
    return res.body.toString('utf8');
  }

  // Quem esta logado: { username, image }
  async function me() {
    try {
      const r = await resource('UserSettingsResource', {}, '/settings/');
      const d = r.data || {};
      const u = d.username || (d.user && d.user.username);
      if (u) return { username: u, image: d.image_medium_url || d.profile_image_url || (d.user && d.user.image_medium_url) || '' };
    } catch (e) { if (e instanceof AuthError) throw e; }
    const html = await page('/');
    const v = /"viewer"\s*:\s*\{([\s\S]{0,6000}?)\}\s*[,}]/.exec(html);
    const scope = v ? v[1] : html;
    const u = /"username"\s*:\s*"([^"]+)"/.exec(scope);
    const img = /"image_medium_url"\s*:\s*"([^"]+)"/.exec(scope);
    return u ? { username: u[1], image: img ? img[1].replace(/\\u002F/g, '/') : '' } : null;
  }

  // Previsao de busca (as mesmas sugestoes que aparecem no site)
  async function suggest(term) {
    const r = await resource('AdvancedTypeaheadResource', {
      term: term, pin_scope: 'pins', count: 8, no_fetch_context_on_resource: false,
    }, '/');
    const out = [];
    list(r.data).forEach(function (it) {
      if (!it || (it.type && it.type !== 'query' && it.type !== 'recent')) return;
      const q = it.query || it.term || it.display || it.label;
      if (q && out.indexOf(q) < 0) out.push(q);
    });
    return out.slice(0, 8);
  }

  async function boards(username, bookmark) {
    const r = await resource('BoardsResource', {
      username: username, page_size: 50, privacy_filter: 'all', sort: 'last_pinned_to',
      field_set_key: 'profile_grid_item', include_archived: true, bookmarks: bookmark ? [bookmark] : undefined,
    }, '/' + username + '/boards/');
    const items = list(r.data).filter(function (b) { return b && b.id && (b.type === 'board' || b.name); }).map(function (b) {
      const covers = (b.images && (b.images['170x'] || b.images['236x'])) || [];
      return {
        id: String(b.id), name: b.name, url: b.url, count: b.pin_count || 0,
        cover: (covers[0] && covers[0].url) || b.image_cover_hd_url || b.image_cover_url || '',
        secret: b.privacy === 'secret',
      };
    });
    return { items: items, bookmark: r.bookmark };
  }

  async function board(b, bookmark) {
    const r = await resource('BoardFeedResource', {
      board_id: b.id, board_url: b.url, page_size: 25, field_set_key: 'react_grid_pin',
      bookmarks: bookmark ? [bookmark] : undefined,
    }, b.url);
    return { items: pins(r.data), bookmark: r.bookmark };
  }

  async function pin(id) {
    const r = await resource('PinResource', { id: String(id), field_set_key: 'detailed' }, '/pin/' + id + '/');
    return normalize(r.data);
  }

  // Aceita link de Pin (pinterest.com/pin/123, pin.it/abc) e devolve o id, ou null.
  async function pinIdFromText(text) {
    text = String(text || '').trim();
    let m = /pinterest\.[a-z.]+\/pin\/(?:[^/]*--)?(\d+)/i.exec(text);
    if (m) return m[1];
    if (/^https?:\/\/(www\.)?pin\.it\//i.test(text) || /^pin\.it\//i.test(text)) {
      const url = /^https?:/i.test(text) ? text : 'https://' + text;
      // segue os redirecionamentos e procura o id no endereco final (ou na pagina)
      const res = await FP.request(url, { maxRedirects: 8, headers: { 'User-Agent': DEFAULT_UA } });
      m = /\/pin\/(?:[^/?]*--)?(\d+)/.exec(res.url) ||
        /pinterest\.[a-z.]+\/pin\/(?:[^/"?]*--)?(\d+)/i.exec(res.body.toString('utf8').slice(0, 200000));
      if (m) return m[1];
    }
    return null;
  }

  FP.pinterest = { home, search, me, suggest, boards, board, pin, pinIdFromText, AuthError };
})();
