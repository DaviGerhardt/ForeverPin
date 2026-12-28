// Desenha as imagens do instalador (o alfinete espetando uma foto) com o logo e as cores do painel.
// node release/arte.js   (precisa do Playwright e do ImageMagick)
const { chromium } = require('playwright'), fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const OUT = path.join(__dirname, 'setup'), ANIM = path.join(OUT, 'anim'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'arte-'));
const N = 60;        // quadros por volta (igual a QUADROS no .iss)
const CHEIO = 45;    // quadro parado, igual as imagens fixas (igual a CHEIO no .iss)
const conv = (a) => execFileSync('convert', a);

const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const n = (x) => +x.toFixed(3);

// t = 0..1: o alfinete cai (ate HIT), a foto balanca e a onda se espalha; no fim ele sobe de novo
const HIT = 0.17, UP = 0.86;
function pose(t) {
  let y = 0, op = 1, swing = 0, ring = -1, squash = 0;
  if (t < HIT) { const k = t / HIT; y = -26 * (1 - k * k); op = clamp(k * 3); }
  else if (t > UP) { const k = (t - UP) / (1 - UP); y = -26 * k * k; op = clamp((1 - k) * 3); }
  if (t >= HIT && t < 0.72) {
    const s = (t - HIT) / (0.72 - HIT);
    swing = 9 * Math.sin(s * Math.PI * 5) * Math.pow(1 - s, 2);
    ring = (t - HIT) / 0.36;
    squash = Math.max(0, 1 - (t - HIT) / 0.07) * 0.1;
  }
  return { y, op, swing, ring, squash };
}

const DEFS = `<defs>
<linearGradient id="card" x2="1" y2="1"><stop stop-color="#343843"/><stop offset="1" stop-color="#23262E"/></linearGradient>
<linearGradient id="foto" x2="0" y2="1"><stop stop-color="#7487F0"/><stop offset="1" stop-color="#3B4478"/></linearGradient>
<clipPath id="cf"><rect x="27" y="35" width="46" height="42" rx="4"/></clipPath></defs>`;

// o alfinete do painel (extension/index.html, i-pin); a ponta cai em 32,60 antes de girar
const PIN = `<g stroke-linecap="round" fill="none">
<path d="M32 40 L32 60" stroke="#9096A1" stroke-width="2.6"/><path d="M31.4 40 L31.4 52" stroke="#C9CDD6" stroke-width="1.2"/>
<path d="M17 40 C17 33.5 21 30.5 26 30.5 L38 30.5 C43 30.5 47 33.5 47 40 Z" fill="#7487F0"/>
<path d="M19.5 37.5 C20.5 34 23 32.6 26.5 32.6 L33 32.6" stroke="#B4C0FF" stroke-width="2" opacity=".75"/>
<path d="M25.2 12 L38.8 12 L41 30.5 L23 30.5 Z" fill="#899BFD"/><path d="M27.4 14.5 L26 28" stroke="#C3CCFF" stroke-width="2.4" opacity=".7"/>
<rect x="21" y="5" width="22" height="8" rx="3.2" fill="#9DACFF"/><path d="M24.5 8 L36 8" stroke="#DCE2FF" stroke-width="1.8" opacity=".8"/></g>`;

const TIP = [50, 41]; // onde a ponta espeta, no quadro 100x100
function pin(p, k) {
  const d = p.y; // desce na direcao da agulha (inclinada 28 graus)
  const dx = -d * Math.sin(28 * Math.PI / 180), dy = d * Math.cos(28 * Math.PI / 180);
  return `<g opacity="${n(p.op)}" transform="translate(${n(TIP[0] + dx)} ${n(TIP[1] + dy)}) rotate(28) scale(${n(k * (1 + p.squash))} ${n(k * (1 - p.squash))}) translate(-32 -60)">${PIN}</g>`;
}
function ring(p, r, w) {
  if (p.ring < 0 || p.ring > 1) return '';
  return `<circle cx="${TIP[0]}" cy="${TIP[1]}" r="${n(3 + r * ease(p.ring))}" fill="none" stroke="#899BFD" stroke-width="${w}" opacity="${n(0.75 * (1 - p.ring))}"/>`;
}
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">${DEFS}${body}</svg>`;

// cena grande: foto pendurada pelo alfinete
const cena = (t) => {
  const p = pose(t);
  // menor e mais embaixo no quadro, para o alfinete caber inteiro quando esta no alto
  return svg(`<g transform="translate(8.5 17) scale(.83)"><g transform="rotate(${n(p.swing)} ${TIP[0]} ${TIP[1]})">
<rect x="22" y="31" width="56" height="62" rx="7" fill="#000" opacity=".28" transform="translate(0 2.500)"/>
<rect x="22" y="30" width="56" height="62" rx="7" fill="url(#card)" stroke="#454A57" stroke-width=".8"/>
<rect x="27" y="35" width="46" height="42" rx="4" fill="url(#foto)"/>
<g clip-path="url(#cf)"><circle cx="63" cy="46" r="4.500" fill="#DCE2FF" opacity=".9"/><path d="M22 80 L40 57 L51 69 L60 60 L80 80 Z" fill="#1E2340" opacity=".75"/></g>
<rect x="27" y="81.500" width="27" height="3" rx="1.500" fill="#5F6470"/><rect x="27" y="86.500" width="17" height="2.400" rx="1.200" fill="#454A57"/></g>
${ring(p, 30, 1.4)}${pin(p, 0.62)}</g>`);
};
// icone: so o alfinete, com a onda
const icone = (t) => { const p = pose(t); p.y *= 1.1; return svg(`<g transform="translate(-16 41)">${ring(p, 34, 3)}<g>${pin(p, 1.28)}</g></g>`); };

(async () => {
  fs.mkdirSync(ANIM, { recursive: true });
  fs.readdirSync(ANIM).forEach((f) => /\.bmp$/.test(f) && fs.unlinkSync(path.join(ANIM, f)));
  const b = await chromium.launch(), pg = await b.newPage();
  const shot = async (W, H, body, out, clear) => {
    await pg.setViewportSize({ width: W, height: H });
    await pg.setContent(`<style>*{margin:0;box-sizing:border-box}body{width:${W}px;height:${H}px;overflow:hidden;font-family:'Segoe UI',Inter,'Open Sans',sans-serif}svg{display:block}</style>` + body);
    await pg.screenshot({ path: out, omitBackground: !!clear });
  };
  const bmp = (png, out, crop) => conv([png].concat(crop ? ['-crop', crop, '+repage'] : [], ['-background', '#2b2b2b', '-flatten', '-type', 'TrueColor', '-define', 'bmp:format=bmp3', 'BMP3:' + out]));
  // onde a cena fica na imagem lateral: os mesmos numeros estao no .iss (IniciarAnimacao)
  const lugar = (W) => { const s = Math.round(W * 0.84); return { s, x: Math.floor((W - s) / 2), y: Math.round(W * 0.232) }; };
  const mosaico = (W, H) => { // mosaico do feed, bem apagado, no fundo
    const g = W * 0.045, c = (W - g * 4) / 3, hs = [[.2, .3, .17, .3], [.29, .2, .3, .2], [.16, .26, .24, .3]]; let o = '';
    hs.forEach((l, i) => { let y = -H * 0.05 * (i + 1); l.concat(l).forEach((h) => { o += `<div style="position:absolute;left:${g + i * (c + g)}px;top:${y}px;width:${c}px;height:${h * H}px;border-radius:${W * 0.04}px;background:#8a9ad8;opacity:.055"></div>`; y += h * H + g; }); });
    return o;
  };
  const side = (W, H, t) => { const l = lugar(W); return `<div style="position:relative;width:${W}px;height:${H}px;overflow:hidden;background:linear-gradient(#1a1d24,#14161A 60%,#111317)">${mosaico(W, H)}
<div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 36%,rgba(137,155,253,.2),rgba(20,22,26,0) 56%),linear-gradient(rgba(20,22,26,0) 45%,#121418 74%)"></div>
<div style="position:absolute;left:${l.x}px;top:${l.y}px;width:${l.s}px;height:${l.s}px">${cena(t)}</div>
<div style="position:absolute;left:0;right:0;top:${H * 0.645}px;text-align:center;color:#E7E9ED;font-weight:700;font-size:${W * 0.122}px;letter-spacing:-.01em">ForeverPin</div>
<div style="position:absolute;left:0;right:0;top:${H * 0.725}px;text-align:center;color:#9096A1;font-size:${W * 0.066}px">by revmpt</div></div>`; };
  const small = (S, t) => `<div style="width:${S}px;height:${S}px;padding:${S * 0.045}px"><div style="width:100%;height:100%;overflow:hidden;border-radius:${S * 0.2}px;background:linear-gradient(#2A2D34,#17191E);box-shadow:inset 0 0 0 ${Math.max(1, S * 0.012)}px #353942">${icone(t)}</div></div>`;

  const t = path.join(TMP, 't.png'), ok = CHEIO / N;
  for (const [W, H] of [[164, 314], [205, 392], [246, 471], [287, 549], [328, 628], [410, 785]]) { await shot(W, H, side(W, H, ok), t); bmp(t, path.join(OUT, `wizard-${W}.bmp`)); }
  for (const S of [55, 69, 82, 96, 110, 138]) { await shot(S, S, small(S, ok), t, true); bmp(t, path.join(OUT, `small-${S}.bmp`)); }
  for (let i = 0; i < N; i++) {
    const q = String(i).padStart(2, '0');
    for (const [W, H] of [[164, 314], [246, 471], [328, 628]]) {
      const l = lugar(W);
      if (!i) console.log(`GW ${W} GH ${H} GX ${l.x} GY ${l.y} GS ${l.s}`);
      await shot(W, H, side(W, H, i / N), t); bmp(t, path.join(ANIM, `w${W}-${q}.bmp`), `${l.s}x${l.s}+${l.x}+${l.y}`);
    }
    for (const S of [55, 82, 110]) { await shot(S, S, small(S, i / N), t, true); bmp(t, path.join(ANIM, `s${S}-${q}.bmp`)); }
  }
  const pngs = [];
  for (const S of [16, 24, 32, 48, 64, 128, 256]) { const f = path.join(TMP, S + '.png'); await shot(S, S, small(S, ok), f, true); pngs.push(f); }
  conv(pngs.concat(path.join(OUT, 'icon.ico')));
  await b.close(); console.log('ok');
})();
