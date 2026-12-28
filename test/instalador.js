// Instala por cima do .bat, atualiza, desinstala e confere que nada da pessoa some.
// So no CI (Windows): mexe na instalacao de verdade do ForeverPin.
const fs = require('fs'), path = require('path'), cp = require('child_process');
if (process.platform !== 'win32' || !process.env.CI) { console.log('So no CI: este teste desinstala o ForeverPin.'); process.exit(1); }
const root = path.join(__dirname, '..'), OUT = path.join(root, 'out'), { APPDATA, LOCALAPPDATA, USERPROFILE } = process.env;
const NEW = JSON.parse(fs.readFileSync(path.join(root, 'latest.json'), 'utf8')).version, OLD = '0.0.9';
const GUID = /AppId "\{(\{[^}]+\})/.exec(fs.readFileSync(path.join(root, 'release/setup/ForeverPin.iss'), 'utf8'))[1];
const KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + GUID + '_is1';
const EXT = path.join(APPDATA, 'Adobe/CEP/extensions/ForeverPin'), UN = path.join(LOCALAPPDATA, 'Programs/ForeverPin');
const Q = ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'];
const run = (exe, a) => cp.spawnSync(exe, Q.concat(a || []), { timeout: 120000 }).status;
const reg = (k, v) => { try { return (/REG_SZ\s+(.*?)\s*$/m.exec(cp.execFileSync('reg', ['query', k, '/v', v], { stdio: ['ignore', 'pipe', 'ignore'] }).toString()) || [])[1] || ''; } catch (e) { return ''; } };
const has = (f) => fs.existsSync(f), put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t || 'x'); };
const manifest = () => (/ExtensionBundleVersion="([^"]+)"/.exec(fs.readFileSync(path.join(EXT, 'CSXS/manifest.xml'), 'utf8')) || [])[1];
const files = (d, b) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(path.join(d, e.name), path.join(b || '', e.name)) : [path.join(b || '', e.name)]);
let bad = 0; const ok = (c, t, x) => { if (!c) bad++; console.log((c ? '  ok  ' : 'FALHA ') + t + (x !== undefined ? '  [' + x + ']' : '')); };
const resto = (d) => has(d) ? [d].concat(files(d)) : [];
// o desinstalador devolve o controle antes de terminar: espera ate sair tudo (ou 15 segundos)
const uninstall = async (a, some) => { const r = run(path.join(UN, 'unins000.exe'), a); for (let i = 0; i < 60 && [UN, EXT].concat(some || []).some(has); i++) await new Promise((z) => setTimeout(z, 250)); return r; };

(async () => {
  const dados = ['session.json', 'config.json', 'historico.json', 'usados.json'].map((f) => path.join(APPDATA, 'ForeverPin', f));
  const midia = path.join(USERPROFILE, 'Documents/ForeverPin/meme.jpg'), cache = path.join(LOCALAPPDATA, 'ForeverPin/cache/x.jpg');
  const vizinho = path.join(APPDATA, 'Adobe/CEP/extensions/OutroPlugin/index.html');
  dados.concat(midia, cache, vizinho).forEach((f) => put(f)); const intacto = () => dados.every(has) && has(midia) && has(vizinho);

  put(path.join(EXT, 'js/velho.js')); // quem veio do .bat: pasta copiada, sem registro no Windows
  ok(run(path.join(OUT, `ForeverPin-Setup-v${OLD}.exe`)) === 0 && manifest() === OLD, 'instala por cima do .bat', OLD);
  ok(!has(path.join(EXT, 'js/velho.js')), 'codigo antigo saiu');
  ok(reg(KEY, 'DisplayVersion') === OLD, 'aparece nos Aplicativos do Windows', reg(KEY, 'DisplayName') + ' ' + reg(KEY, 'DisplayVersion'));
  ok(run(path.join(OUT, `ForeverPin-Setup-v${NEW}.exe`)) === 0 && manifest() === NEW, 'atualiza rodando por cima', NEW);
  ok(reg(KEY, 'DisplayVersion') === NEW, 'versao nova nos Aplicativos do Windows', reg(KEY, 'DisplayVersion'));
  const quer = files(path.join(root, 'extension')).sort().join(), tem = files(EXT).sort().join();
  ok(quer === tem, 'todos os arquivos na pasta do Premiere', files(EXT).length);
  ok(['9', '10', '11', '12', '13', '14', '15', '16'].every((v) => reg('HKCU\\Software\\Adobe\\CSXS.' + v, 'PlayerDebugMode') === '1'), 'plugin liberado no Premiere');
  ok(reg(KEY, 'DisplayIcon') && has(reg(KEY, 'DisplayIcon')), 'icone no lugar');
  ok(intacto() && has(cache), 'login, historico, ajustes e midias intactos');

  // a atualizacao pelo painel tambem acerta a versao nos Aplicativos do Windows (e pode trazer arquivo novo)
  global.window = { FP: { version: NEW, node: { fs, path, cp, require }, mkdirp: (d) => fs.mkdirSync(d, { recursive: true }), paths: { temp: path.join(process.env.TEMP, 'fp-teste'), backup: path.join(APPDATA, 'ForeverPin/backup'), extension: EXT } } };
  const FP = window.FP, zip = path.join(OUT, 'fp.zip'), pk = path.join(OUT, 'fp-pk');
  fs.cpSync(EXT, path.join(pk, 'ForeverPin'), { recursive: true }); put(path.join(pk, 'ForeverPin/js/novo.js'));
  cp.execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path '${pk}\\ForeverPin' -DestinationPath '${zip}' -Force`]);
  FP.download = async (u, d) => fs.copyFileSync(zip, d);
  require(path.join(EXT, 'js/updater.js'));
  await FP.updater.apply({ version: '99.0.0', asset: { name: 'ForeverPin-v99.0.0.zip', size: fs.statSync(zip).size } }, () => {});
  ok(has(path.join(EXT, 'js/novo.js')) && reg(KEY, 'DisplayVersion') === '99.0.0', 'atualizacao pelo painel funciona com o instalador', reg(KEY, 'DisplayVersion'));

  const saiu = await uninstall();
  ok(saiu === 0 && !has(EXT) && !has(UN) && !reg(KEY, 'DisplayName'), 'desinstala sem deixar resto', [saiu].concat(resto(EXT), resto(UN), reg(KEY, 'DisplayName')).join(' '));
  ok(!has(cache), 'cache apagado');
  ok(intacto(), 'login, historico, ajustes, midias e outros plugins continuam');
  const pos = run(path.join(OUT, `ForeverPin-Setup-v${NEW}.exe`)), un = resto(UN).slice(1).join(' ');
  const saiu2 = await uninstall(['/LIMPAR=1'], path.join(APPDATA, 'ForeverPin'));
  ok(!has(path.join(APPDATA, 'ForeverPin')) && has(midia) && has(vizinho), 'apagando o login a pedido, as midias ficam', [pos, un, saiu2].concat(resto(path.join(APPDATA, 'ForeverPin')), has(midia), has(vizinho)).join(' '));
  console.log(bad ? bad + ' falha(s)' : 'tudo certo'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FALHA', e); process.exit(1); });
