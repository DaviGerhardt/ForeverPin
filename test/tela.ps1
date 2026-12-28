# Abre o instalador de verdade, anda pelas telas e fotografa (para conferir o visual e a animacao). So no CI.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type 'using System;using System.Runtime.InteropServices;public class W{[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out R r);public struct R{public int L,T,Rt,B;}}'
New-Item -ItemType Directory -Force out/telas | Out-Null
$ver = (Get-Content latest.json -Raw | ConvertFrom-Json).version
function Abrir {
  Start-Process "out/ForeverPin-Setup-v$ver.exe"
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    foreach ($p in Get-Process | Where-Object { $_.MainWindowTitle -like '*ForeverPin*' }) {
      $r = New-Object W+R; [void][W]::GetWindowRect($p.MainWindowHandle, [ref]$r)
      if ($r.Rt - $r.L -gt 300) { [void][W]::SetForegroundWindow($p.MainWindowHandle); Start-Sleep 1; return $p.MainWindowHandle }
    }
  }
  throw 'o instalador nao abriu'
}
function Foto($n) { $r = New-Object W+R; [void][W]::GetWindowRect($h, [ref]$r); $b = New-Object Drawing.Bitmap ($r.Rt - $r.L), ($r.B - $r.T); $g = [Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($r.L, $r.T, 0, 0, $b.Size); $b.Save("$PWD/out/telas/$n.png"); $g.Dispose(); $b.Dispose() }
$h = Abrir
1..8 | ForEach-Object { Foto "1-boas-vindas-$_"; Start-Sleep -Milliseconds 250 }
[Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 1; Foto '2-pronto'
[Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 5; Foto '3-fim'
[Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 2
if (!(Test-Path "$env:APPDATA/Adobe/CEP/extensions/ForeverPin/index.html")) { throw 'instalar pela tela nao funcionou' }
# de novo: agora ele pergunta se quer reinstalar ou desinstalar
$h = Abrir
[Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 1; Foto '4-ja-instalado'
Get-Process | Where-Object { $_.ProcessName -like 'ForeverPin-Setup*' } | Stop-Process -Force
