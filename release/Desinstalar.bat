@echo off
setlocal
title ForeverPin - Desinstalar
set "DST=%APPDATA%\Adobe\CEP\extensions\ForeverPin"
set "DATA=%APPDATA%\ForeverPin"

echo.
echo   ForeverPin - Desinstalar
echo   ------------------------
echo.
if exist "%DST%" (
  rmdir /s /q "%DST%"
  echo   Plugin removido.
) else (
  echo   O plugin ja nao estava instalado.
)

echo.
choice /C SN /N /M "  Apagar tambem o login e as configuracoes? [S/N] "
if errorlevel 2 goto fim
if exist "%DATA%" rmdir /s /q "%DATA%"
echo   Login e configuracoes apagados.

:fim
echo.
echo   As imagens baixadas continuam em Documentos\ForeverPin.
echo.
pause
