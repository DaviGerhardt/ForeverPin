# Temporario: manda as fotos pelo log
Add-Type -AssemblyName System.Drawing
Get-ChildItem out/telas/*.png | ForEach-Object { $i=[Drawing.Image]::FromFile($_.FullName); $m=New-Object IO.MemoryStream; $i.Save($m,[Drawing.Imaging.ImageFormat]::Jpeg); $s=[Convert]::ToBase64String($m.ToArray()); for($k=0;$k -lt $s.Length;$k+=4000){ Write-Output ("FOTO|"+$_.BaseName+"|"+$s.Substring($k,[Math]::Min(4000,$s.Length-$k))) } }
