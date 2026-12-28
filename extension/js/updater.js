// ForeverPin - by revmpt
// Atualizacao automatica pelos Releases do GitHub:
// procura a versao mais nova, baixa o .zip, confere (tamanho + SHA-256 informado pelo GitHub),
// guarda uma copia da versao atual, troca os arquivos e recarrega o painel.
// Se algo falhar no meio, devolve a versao anterior.
(function () {
  'use strict';
  const FP = window.FP;
  const { fs, path, cp } = FP.node;
  const crypto = FP.node.require('crypto');

  const REPO = 'DaviGerhardt/ForeverPin';
  const API = 'https://api.github.com/repos/' + REPO + '/releases/latest';

  function cmp(a, b) {
    const pa = String(a).replace(/^v/, '').split('.').map(Number);
    const pb = String(b).replace(/^v/, '').split('.').map(Number);
    for (let i = 0; i < 3; i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d > 0 ? 1 : -1;
    }
    return 0;
  }

  // -> null (em dia) ou { version, notes, asset: { url, size, sha256, name } }
  async function check() {
    const res = await FP.request(API, {
      headers: { 'User-Agent': 'ForeverPin-atualizador/' + FP.version, 'Accept': 'application/vnd.github+json' },
      timeout: 15000,
    });
    if (res.status === 404) return null; // ainda nao ha versao publicada
    if (res.status !== 200) throw new Error('GitHub respondeu ' + res.status);
    const rel = JSON.parse(res.body.toString('utf8'));
    const version = String(rel.tag_name || '').replace(/^v/, '');
    if (!version || cmp(version, FP.version) <= 0) return null;
    const a = (rel.assets || []).find(function (x) { return /^ForeverPin-v[\d.]+\.zip$/.test(x.name); });
    if (!a) return null;
    const sha = /^sha256:([a-f0-9]{64})$/i.exec(a.digest || '');
    return {
      version: version,
      notes: (rel.body || '').split(/\n### /)[0].trim(),
      asset: { url: a.browser_download_url, size: a.size, sha256: sha ? sha[1].toLowerCase() : null, name: a.name },
    };
  }

  function sha256(file) {
    return new Promise(function (resolve, reject) {
      const h = crypto.createHash('sha256');
      fs.createReadStream(file).on('data', function (d) { h.update(d); }).on('end', function () { resolve(h.digest('hex')); }).on('error', reject);
    });
  }

  function rmrf(p) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (e) { try { fs.rmdirSync(p, { recursive: true }); } catch (x) {} } }

  function copyDir(src, dst) {
    FP.mkdirp(dst);
    fs.readdirSync(src, { withFileTypes: true }).forEach(function (e) {
      const s = path.join(src, e.name), d = path.join(dst, e.name);
      if (e.isDirectory()) copyDir(s, d);
      else fs.copyFileSync(s, d);
    });
  }

  function expand(zip, dir) {
    return new Promise(function (resolve, reject) {
      const q = function (s) { return "'" + String(s).replace(/'/g, "''") + "'"; };
      const ps = 'Expand-Archive -LiteralPath ' + q(zip) + ' -DestinationPath ' + q(dir) + ' -Force';
      cp.execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
        { windowsHide: true, timeout: 120000 }, function (err) { err ? reject(new Error('nao consegui extrair o pacote')) : resolve(); });
    });
  }

  function read(p) { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return ''; } }

  // Quem instalou pelo .exe aparece nos Aplicativos do Windows: mostra a versao nova la tambem.
  function syncWindows(version) {
    const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{91C07D85-0CB7-4C00-AC9D-52CAD74E8F5E}_is1';
    try {
      cp.execFileSync('reg', ['query', key], { windowsHide: true, stdio: 'ignore' }); // sem o .exe, nao existe
      cp.execFileSync('reg', ['add', key, '/v', 'DisplayVersion', '/t', 'REG_SZ', '/d', version, '/f'], { windowsHide: true, stdio: 'ignore' });
    } catch (e) {}
  }

  // onStatus(texto). Resolve com { restart: bool } (restart = precisa reabrir o Premiere)
  async function apply(info, onStatus) {
    const tmp = path.join(FP.paths.temp, 'update-' + info.version);
    rmrf(tmp); FP.mkdirp(tmp);
    const zip = path.join(tmp, info.asset.name);

    onStatus('Baixando a versão ' + info.version + '…');
    await FP.download(info.asset.url, zip, function (got, total) {
      if (total) onStatus('Baixando… ' + Math.round(got * 100 / total) + '%');
    });

    onStatus('Conferindo o arquivo…');
    const size = fs.statSync(zip).size;
    if (info.asset.size && size !== info.asset.size) throw new Error('o download veio incompleto');
    if (info.asset.sha256 && (await sha256(zip)) !== info.asset.sha256) throw new Error('o arquivo nao confere (SHA-256)');

    await expand(zip, path.join(tmp, 'x'));
    const src = path.join(tmp, 'x', 'ForeverPin');
    if (!fs.existsSync(path.join(src, 'CSXS', 'manifest.xml'))) throw new Error('pacote sem o plugin dentro');

    const dst = FP.paths.extension;
    const restart = read(path.join(src, 'CSXS', 'manifest.xml')).replace(/Version="[^"]*"/g, '') !==
      read(path.join(dst, 'CSXS', 'manifest.xml')).replace(/Version="[^"]*"/g, '');

    onStatus('Instalando…');
    rmrf(FP.paths.backup);
    copyDir(dst, FP.paths.backup);
    try {
      copyDir(src, dst);
    } catch (e) {
      try { copyDir(FP.paths.backup, dst); } catch (x) {}
      throw new Error('nao consegui trocar os arquivos (voltei para a versao anterior)');
    }
    syncWindows(info.version);
    rmrf(tmp);
    return { restart: restart };
  }

  FP.updater = { check, apply, cmp, REPO };
})();
