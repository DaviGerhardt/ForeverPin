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
  public static string Ver(IntPtr h, string nome, int x, int y, int w, int s, bool procurar, string pre, double seg, string pasta) {
    var q = new List<byte[]>(); for (int i = 0; i < 60; i++) using (var b = new Bitmap(pre + i.ToString("00") + ".bmp")) q.Add(Px(b));
    R r; GetWindowRect(h, out r); if (x < 0) x += r.Rt - r.L;
    var fotos = new List<byte[]>(); var tempo = new List<double>(); var c = Stopwatch.StartNew();
    using (var b = new Bitmap(w, w, PixelFormat.Format24bppRgb)) using (var g = Graphics.FromImage(b)) while (c.Elapsed.TotalSeconds < seg) {
      double t = c.Elapsed.TotalSeconds; SetCursorPos(r.L + 60 + (int)(t * 160) % (r.Rt - r.L - 80), r.T + 60 + (int)(t * 90) % (r.B - r.T - 80)); // mouse passeando por cima
      g.CopyFromScreen(r.L + x, r.T + y, 0, 0, b.Size); fotos.Add(Px(b)); tempo.Add(t); }
    int ox = 0, oy = 0; if (procurar) { double m = 1e9; for (int f = 0; f < fotos.Count; f += Math.Max(1, fotos.Count / 12)) for (int yy = 0; yy <= w - s; yy++) for (int xx = 0; xx <= w - s; xx++) { double d = Dif(fotos[f], w, xx, yy, q[45], s, m); if (d < m) { m = d; ox = xx; oy = yy; } } }
    double pior = 0, vazio = 1e9, buraco = 0; int ruins = 0; var vistos = new HashSet<int>(); var apagado = new byte[St(s) * s]; for (int i = 0; i < apagado.Length; i++) apagado[i] = 0x2b;
    foreach (var a in q) vazio = Math.Min(vazio, Dif(apagado, s, 0, 0, a, s, 1e9));
    for (int f = 0; f < fotos.Count; f++) { double m = 1e9; int qual = 0; for (int i = 0; i < 60; i++) { double d = Dif(fotos[f], w, ox, oy, q[i], s, m); if (d < m) { m = d; qual = i; } }
      vistos.Add(qual); if (m > pior) pior = m; if (f > 0) buraco = Math.Max(buraco, tempo[f] - tempo[f - 1]);
      if (m > 6) { ruins++; if (ruins <= 6) { var b = new Bitmap(w, w, PixelFormat.Format24bppRgb); var d = b.LockBits(new Rectangle(0, 0, w, w), ImageLockMode.WriteOnly, b.PixelFormat); Marshal.Copy(fotos[f], 0, d.Scan0, fotos[f].Length); b.UnlockBits(d); b.Save(pasta + "/piscada-" + nome + "-" + ruins + ".png"); } } }
    return (ruins == 0 && vistos.Count > 25 ? "ok" : "FALHA") + " " + nome + ": " + fotos.Count + " fotos em " + seg + " s, " + ruins + " fora dos quadros, " + vistos.Count + " quadros vistos, pior diferenca " + pior.ToString("0.0") + " (area apagada daria " + vazio.ToString("0.0") + "), posicao " + ox + "," + oy + ", maior intervalo " + buraco.ToString("0.000") + " s"; }
}
'@
New-Item -ItemType Directory -Force out/telas | Out-Null
$ver = (Get-Content latest.json -Raw | ConvertFrom-Json).version; $an = "$PWD/release/setup/anim"; $h = $null
Start-Process "out/ForeverPin-Setup-v$ver.exe"
for ($i = 0; $i -lt 60 -and !$h; $i++) { Start-Sleep -Milliseconds 500
  foreach ($p in Get-Process | Where-Object { $_.MainWindowTitle -like '*ForeverPin*' }) { $r = New-Object P+R; [void][P]::GetWindowRect($p.MainWindowHandle, [ref]$r); if ($r.Rt - $r.L -gt 300) { $h = $p.MainWindowHandle } } }
if (!$h) { throw 'o instalador nao abriu' }
[void][P]::SetForegroundWindow($h); Start-Sleep 2
$a = [P]::Ver($h, 'grande', 13, 61, 154, 138, $true, "$an/w164-", 10, "$PWD/out/telas"); "PISCA $a"
[void][P]::SetForegroundWindow($h); [Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 1
$b = [P]::Ver($h, 'topo', -76, 26, 72, 55, $true, "$an/s55-", 8, "$PWD/out/telas"); "PISCA $b"
Get-Process | Where-Object { $_.ProcessName -like 'ForeverPin-Setup*' } | Stop-Process -Force
Get-ChildItem out/telas/piscada-*.png | ForEach-Object { $s=[Convert]::ToBase64String([IO.File]::ReadAllBytes($_.FullName)); for($k=0;$k -lt $s.Length;$k+=4000){ 'FOTO|'+$_.BaseName+'|'+$s.Substring($k,[Math]::Min(4000,$s.Length-$k)) } }
if ("$a $b" -match 'FALHA') { exit 1 }
