# A animacao do instalador pisca? Fotografa a janela sem parar e exige que cada foto seja um dos quadros desenhados.
# Uma piscada (area apagada, meio pintada ou com a imagem errada) nao bate com quadro nenhum. So no CI, com a tela em 100%.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Collections.Generic; using System.Diagnostics; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
public class P {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  public struct R { public int L, T, Rt, B; }
  public static byte[] Px(Bitmap b) { var d = b.LockBits(new Rectangle(0, 0, b.Width, b.Height), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb); var a = new byte[d.Stride * b.Height]; Marshal.Copy(d.Scan0, a, 0, a.Length); b.UnlockBits(d); return a; }
  static int St(int w) { return (w * 3 + 3) / 4 * 4; }
  // pior bloco de 8x8 (0-255): pega tambem uma piscada que so atinge um pedaco
  public static double Dif(byte[] a, int aw, int ox, int oy, byte[] q, int s, double teto) {
    int sa = St(aw), sq = St(s); double pior = 0;
    for (int by = 0; by + 8 <= s; by += 8) for (int bx = 0; bx + 8 <= s; bx += 8) { int t = 0;
      for (int y = by; y < by + 8; y++) { int i = (oy + y) * sa + (ox + bx) * 3, j = y * sq + bx * 3; for (int k = 0; k < 24; k++) t += Math.Abs(a[i + k] - q[j + k]); }
      double m = t / 192.0; if (m > pior) { pior = m; if (pior >= teto) return pior; } }
    return pior; }
  [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr d);
  [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr d);
  [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr d, IntPtr o);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr o);
  [DllImport("gdi32.dll")] static extern int SetStretchBltMode(IntPtr d, int m);
  [DllImport("gdi32.dll")] static extern bool StretchBlt(IntPtr d, int x, int y, int w, int h, IntPtr o, int ox, int oy, int ow, int oh, uint rop);
  // estica com a mesma funcao do Windows que o instalador usa (Pintar, no .iss): a comparacao fica exata
  static Bitmap Esticar(string f, int s) { using (var o = new Bitmap(f)) { var b = new Bitmap(s, s, PixelFormat.Format24bppRgb); using (var g = Graphics.FromImage(b)) {
    IntPtr d = g.GetHdc(), m = CreateCompatibleDC(d), hb = o.GetHbitmap(), v = SelectObject(m, hb); SetStretchBltMode(d, 4); StretchBlt(d, 0, 0, s, s, m, 0, 0, o.Width, o.Height, 0xCC0020); SelectObject(m, v); DeleteObject(hb); DeleteDC(m); g.ReleaseHdc(d); } return b; } }
  static byte[][] Quadros(string pre, int s) { var q = new byte[60][]; for (int i = 0; i < 60; i++) using (var b = Esticar(pre + i.ToString("00") + ".bmp", s)) q[i] = Px(b); return q; }
  // foto tirada no meio da troca: cima de um quadro, baixo do seguinte
  static double Mistura(byte[] a, int w, int ox, int oy, byte[] q1, byte[] q2, int s) { var m = new byte[q1.Length]; int l = St(s); double melhor = 1e9;
    for (int c = 4; c < s; c += 4) for (int v = 0; v < 2; v++) { Buffer.BlockCopy(v == 0 ? q1 : q2, 0, m, 0, c * l); Buffer.BlockCopy(v == 0 ? q2 : q1, c * l, m, c * l, (s - c) * l); melhor = Math.Min(melhor, Dif(a, w, ox, oy, m, s, melhor)); } return melhor; }
  static string Julgar(string nome, List<byte[]> fotos, int w, int ox, int oy, byte[][] q, int s, double tol, string pasta) {
    int cur = -1, ruins = 0, trocas = 0; double pior = 0; var vistos = new HashSet<int>();
    for (int f = 0; f < fotos.Count; f++) { double m = 1e9; int qual = 0;
      // a animacao so anda para a frente: vale o quadro atual ou um dos proximos (no icone, 20 quadros seguidos sao iguais)
      for (int k = 0; k < (cur < 0 ? 60 : 26); k++) { int i = ((cur < 0 ? 0 : cur) + k) % 60; double d = Dif(fotos[f], w, ox, oy, q[i], s, m); if (d < m) { m = d; qual = i; } }
      if (m > tol) { double z = Math.Min(Mistura(fotos[f], w, ox, oy, q[qual], q[(qual + 1) % 60], s), Mistura(fotos[f], w, ox, oy, q[(qual + 59) % 60], q[qual], s)); if (z <= tol) { trocas++; continue; } }
      if (m > pior) pior = m;
      if (m <= tol) { cur = qual; vistos.Add(qual); continue; }
      ruins++; if (pasta != null && ruins <= 4) { using (var b = new Bitmap(w, w, PixelFormat.Format24bppRgb)) { var d = b.LockBits(new Rectangle(0, 0, w, w), ImageLockMode.WriteOnly, b.PixelFormat); Marshal.Copy(fotos[f], 0, d.Scan0, fotos[f].Length); b.UnlockBits(d); b.Save(pasta + "/piscada-" + nome + "-" + ruins + ".png"); } } }
    return (ruins == 0 && vistos.Count > 25 ? "ok" : "FALHA") + " " + nome + ": " + fotos.Count + " fotos, " + ruins + " piscadas, " + trocas + " no meio de uma troca, " + vistos.Count + " quadros vistos, pior diferenca " + pior.ToString("0.0"); }
  public static string Ver(IntPtr h, string nome, int x, int y, int w, int s, int s2, double tol, string pre, double seg, string pasta) {
    R r; GetWindowRect(h, out r); if (x < 0) x += r.Rt - r.L;
    var fotos = new List<byte[]>(); var c = Stopwatch.StartNew(); double ant = 0, buraco = 0;
    using (var b = new Bitmap(w, w, PixelFormat.Format24bppRgb)) using (var g = Graphics.FromImage(b)) while (c.Elapsed.TotalSeconds < seg) {
      double t = c.Elapsed.TotalSeconds; buraco = Math.Max(buraco, t - ant); ant = t;
      SetCursorPos(r.L + 60 + (int)(t * 160) % (r.Rt - r.L - 80), r.T + 60 + (int)(t * 90) % (r.B - r.T - 80)); // mouse passeando por cima
      g.CopyFromScreen(r.L + x, r.T + y, 0, 0, b.Size); fotos.Add(Px(b)); }
    int ox = 0, oy = 0, tam = s; byte[][] q = null; double melhor = 1e9; // acha o lugar e o tamanho exatos na tela
    for (int z = s; z <= s2; z++) { var qz = Quadros(pre, z); for (int f = 0; f < fotos.Count; f += Math.Max(1, fotos.Count / 12)) for (int yy = 0; yy <= w - z; yy++) for (int xx = 0; xx <= w - z; xx++) { double d = Dif(fotos[f], w, xx, yy, qz[45], z, melhor); if (d < melhor) { melhor = d; ox = xx; oy = yy; tam = z; q = qz; } } }
    // o proprio teste enxerga? poe uma area apagada no meio das fotos boas: tem que reprovar
    var ruim = new List<byte[]>(fotos); int meio = fotos.Count / 2; var ap = (byte[])fotos[meio].Clone(); for (int yy = 0; yy < tam; yy++) for (int xx = 0; xx < tam * 3; xx++) ap[(oy + yy) * St(w) + ox * 3 + xx] = 0x2b; ruim[meio] = ap;
    string prova = Julgar(nome, ruim, w, ox, oy, q, tam, tol, null).StartsWith("FALHA") ? "sim" : "NAO";
    return Julgar(nome, fotos, w, ox, oy, q, tam, tol, pasta) + ", tamanho " + tam + ", maior intervalo entre fotos " + buraco.ToString("0.000") + " s, percebe uma piscada de mentira: " + prova; }
}
'@
New-Item -ItemType Directory -Force out/telas | Out-Null
$ver = (Get-Content latest.json -Raw | ConvertFrom-Json).version; $an = "$PWD/release/setup/anim"; $h = $null
Start-Process "out/ForeverPin-Setup-v$ver.exe"
for ($i = 0; $i -lt 60 -and !$h; $i++) { Start-Sleep -Milliseconds 500
  foreach ($p in Get-Process | Where-Object { $_.MainWindowTitle -like '*ForeverPin*' }) { $r = New-Object P+R; [void][P]::GetWindowRect($p.MainWindowHandle, [ref]$r); if ($r.Rt - $r.L -gt 300) { $h = $p.MainWindowHandle } } }
if (!$h) { throw 'o instalador nao abriu' }
[void][P]::SetForegroundWindow($h); Start-Sleep 2
$a = [P]::Ver($h, 'grande', 13, 61, 154, 138, 138, 6, "$an/w164-", 10, "$PWD/out/telas"); "PISCA $a"
[void][P]::SetForegroundWindow($h); [Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 1
$b = [P]::Ver($h, 'topo', -76, 26, 72, 55, 60, 6, "$an/s55-", 8, "$PWD/out/telas"); "PISCA $b"
Get-Process | Where-Object { $_.ProcessName -like 'ForeverPin-Setup*' } | Stop-Process -Force
Get-ChildItem out/telas/piscada-*.png | ForEach-Object { $s=[Convert]::ToBase64String([IO.File]::ReadAllBytes($_.FullName)); for($k=0;$k -lt $s.Length;$k+=4000){ 'FOTO|'+$_.BaseName+'|'+$s.Substring($k,[Math]::Min(4000,$s.Length-$k)) } }
if ("$a $b" -match 'FALHA|NAO') { exit 1 }
