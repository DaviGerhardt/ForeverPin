// Monta out/ForeverPin-Setup-vX.Y.Z.exe com o Inno Setup (no Windows).
// node release/build-setup.js [versao de teste]
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), out = path.join(root, 'out'), src = path.join(out, 'setup-src');
const mf = fs.readFileSync(path.join(root, 'extension/CSXS/manifest.xml'), 'utf8');
const v = (/ExtensionBundleVersion="([^"]+)"/.exec(mf) || [])[1], ver = process.argv[2] || v;
if (v !== JSON.parse(fs.readFileSync(path.join(root, 'latest.json'), 'utf8')).version) throw new Error('manifest e latest.json com versoes diferentes');
fs.rmSync(src, { recursive: true, force: true });
fs.cpSync(path.join(root, 'extension'), src, { recursive: true });
fs.writeFileSync(path.join(src, 'CSXS/manifest.xml'), mf.split('"' + v + '"').join('"' + ver + '"'));
const iscc = process.env.ISCC || [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].map((d) => path.join(d || '', 'Inno Setup 6', 'ISCC.exe')).find(fs.existsSync);
if (!iscc) throw new Error('Inno Setup nao encontrado');
execFileSync(iscc, ['/Q', '/DAppVer=' + ver, '/DSrcDir=' + src, '/DOutDir=' + out, 'ForeverPin.iss'], { stdio: 'inherit', cwd: path.join(__dirname, 'setup') });
const exe = path.join(out, 'ForeverPin-Setup-v' + ver + '.exe');
console.log(exe, (fs.statSync(exe).size / 1048576).toFixed(1) + ' MB');
