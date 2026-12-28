# Temporario
New-Item -ItemType Directory -Force out/d/ForeverPin/CSXS | Out-Null; 'x' > out/d/ForeverPin/CSXS/manifest.xml; 'x' > out/d/ForeverPin/a.txt
Compress-Archive -Path "$PWD\out\d\ForeverPin" -DestinationPath "$PWD\out\d.zip" -Force
Add-Type -AssemblyName System.IO.Compression.FileSystem
$z=[IO.Compression.ZipFile]::OpenRead("$PWD\out\d.zip"); $z.Entries | % { "DIAG entrada " + $_.FullName }; $z.Dispose()
"DIAG TEMP " + $env:TEMP
foreach ($t in @($env:TEMP, (Get-Item $env:TEMP).FullName, "$PWD\out")) { foreach ($e in 'x1','x2') { if ($e -eq 'x2') { New-Item -ItemType Directory -Force "$t\$e" | Out-Null }
 powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "Expand-Archive -LiteralPath '$PWD\out\d.zip' -DestinationPath '$t\$e' -Force" 2>&1 | % { "DIAG saida " + $_ }
 "DIAG $t\$e codigo $LASTEXITCODE existe " + (Test-Path "$t\$e\ForeverPin\CSXS\manifest.xml"); Get-ChildItem -Recurse -File "$t\$e" -EA 0 | % { "DIAG   " + $_.FullName } } }
[IO.Compression.ZipFile]::ExtractToDirectory("$PWD\out\d.zip", "$env:TEMP\x3"); "DIAG .NET existe " + (Test-Path "$env:TEMP\x3\ForeverPin\CSXS\manifest.xml")
exit 0
