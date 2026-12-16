@echo off
setlocal
title ForeverPin - Instalar
set "SRC=%~dp0ForeverPin"
set "DST=%APPDATA%\Adobe\CEP\extensions\ForeverPin"

echo.
echo   ForeverPin - by revmpt
echo   -----------------------
echo.

if not exist "%SRC%\CSXS\manifest.xml" (
  echo   ERRO: nao achei a pasta "ForeverPin" ao lado deste arquivo.
  echo   Extraia o .zip inteiro antes de rodar o Instalar.bat.
  echo.
  pause
  exit /b 1
)

tasklist /FI "IMAGENAME eq Adobe Premiere Pro.exe" 2>nul | find /I "Adobe Premiere Pro.exe" >nul
if not errorlevel 1 (
  echo   O Premiere esta aberto. Feche o Premiere e aperte uma tecla para continuar.
  pause >nul
)

echo   Copiando o plugin para:
echo   %DST%
robocopy "%SRC%" "%DST%" /MIR /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 (
  echo.
  echo   ERRO ao copiar os arquivos.
  pause
  exit /b 1
)

echo   Liberando extensoes nao assinadas no Premiere (PlayerDebugMode)...
for %%v in (9 10 11 12 13 14 15 16) do reg add "HKCU\Software\Adobe\CSXS.%%v" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul

echo.
echo   Pronto! Abra o Premiere e va em:
echo   Janela  ^>  Extensoes  ^>  ForeverPin
echo.
echo   Daqui pra frente o ForeverPin se atualiza sozinho.
echo.
pause
