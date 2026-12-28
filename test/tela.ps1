# Abre o instalador de verdade, anda pelas telas e fotografa (para conferir o visual e a animacao). So no CI.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type 'using System;using System.Runtime.InteropServices;public class W{[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out R r);public struct R{public int L,T,Rt,B;}}'
New-Item -ItemType Directory -Force out/telas | Out-Null
$ver = (Get-Content latest.json -Raw | ConvertFrom-Json).version
Start-Process "out/ForeverPin-Setup-v$ver.exe"
$p = $null; for ($i = 0; $i -lt 60 -and !$p; $i++) { Start-Sleep -Milliseconds 500; $p = Get-Process | Where-Object { $_.MainWindowTitle -like '*ForeverPin*' } | Select-Object -First 1 }
if (!$p) { throw 'o instalador nao abriu' }
$h = $p.MainWindowHandle
function Foto($n) { $r = New-Object W+R; [void][W]::GetWindowRect($h, [ref]$r); $b = New-Object Drawing.Bitmap ($r.Rt - $r.L), ($r.B - $r.T); $g = [Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($r.L, $r.T, 0, 0, $b.Size); $b.Save("$PWD/out/telas/$n.png"); $g.Dispose(); $b.Dispose() }
[void][W]::SetForegroundWindow($h); Start-Sleep 1
1..8 | ForEach-Object { Foto "1-boas-vindas-$_"; Start-Sleep -Milliseconds 250 }
[Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 1; Foto '2-pronto'
[Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 5; Foto '3-fim'
[Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 2
if (!(Test-Path "$env:APPDATA/Adobe/CEP/extensions/ForeverPin/index.html")) { throw 'instalar pela tela nao funcionou' }
# de novo: agora ele pergunta se quer reinstalar ou desinstalar
Start-Process "out/ForeverPin-Setup-v$ver.exe"
$p = $null; for ($i = 0; $i -lt 60 -and !$p; $i++) { Start-Sleep -Milliseconds 500; $p = Get-Process | Where-Object { $_.MainWindowTitle -like '*ForeverPin*' } | Select-Object -First 1 }
$h = $p.MainWindowHandle; [void][W]::SetForegroundWindow($h); Start-Sleep 1
[Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 1; Foto '4-ja-instalado'
Get-Process | Where-Object { $_.ProcessName -like 'ForeverPin-Setup*' } | Stop-Process -Force
