// ForeverPin - by revmpt
// Baixa a midia em alta resolucao (com cache) e manda para a timeline.
(function () {
  'use strict';
  const FP = window.FP;
  const { fs, path } = FP.node;

  const jobs = {}; // id -> Promise<arquivo>

  function ext(item) {
    if (item.isVideo) return '.mp4';
    const m = /\.(jpe?g|png|gif|webp)(\?|$)/i.exec(item.full);
    return m ? '.' + m[1].toLowerCase().replace('jpeg', 'jpg') : '.jpg';
  }

  function fileFor(item) {
    return path.join(FP.config.downloads, 'pin-' + item.id + ext(item));
  }

  function ready(item) {
    try { return fs.statSync(fileFor(item)).size > 0; } catch (e) { return false; }
  }

  function fetch(item, onProgress) {
    const file = fileFor(item);
    if (ready(item)) return Promise.resolve(file);
    if (jobs[item.id]) return jobs[item.id];
    // pin de video sem MP4 direto (so streaming) cai aqui como imagem: usa a capa
    FP.mkdirp(FP.config.downloads);
    const url = item.isVideo ? item.videoUrl : item.full;
    const p = FP.download(url, file, onProgress, {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Referer': 'https://www.pinterest.com/',
    }).catch(function (e) {
      // se o original nao existir, tenta a versao 736x
      if (!item.isVideo && /\/originals\//.test(url)) {
        return FP.download(url.replace('/originals/', '/736x/'), file, onProgress);
      }
      throw e;
    }).finally(function () { delete jobs[item.id]; });
    jobs[item.id] = p;
    return p;
  }

  async function insert(item) {
    const file = await fetch(item);
    const c = FP.config;
    const r = await FP.host('fp_insert', [
      file, item.isVideo ? '1' : '0', c.trackMode, c.track, c.duration, c.fit, item.width, item.height,
    ]);
    if (!r.ok) throw new Error(r.error);
    return r.value; // "V3"
  }

  // Arrastar: o CEP entrega o arquivo ao Premiere pelo tipo especial abaixo.
  function dragData(ev, item) {
    const file = fileFor(item);
    const dt = ev.dataTransfer;
    dt.effectAllowed = 'copy';
    dt.setData('com.adobe.cep.dnd.file.0', file);
    dt.setData('text/uri-list', 'file:///' + file.replace(/\\/g, '/'));
    dt.setData('text/plain', file);
  }

  FP.media = { fetch, insert, ready, fileFor, dragData };
})();
