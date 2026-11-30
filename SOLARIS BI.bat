@echo off
rem =====================================================================
rem  Abre SOLARIS BI: http://localhost:5180/
rem  Si no esta en marcha, lo arranca con local.cmd en otra ventana minimizada
rem  (sin usuario ni contrasena) y abre el navegador cuando responde.
rem  Para pararlo: cierra la ventana minimizada "SOLARIS BI - servidor".
rem =====================================================================
setlocal
set "RAIZ=%~dp0"
set "URL=http://localhost:5180/"

netstat -ano | findstr /r /c:":5180 .*LISTENING" >nul
if not errorlevel 1 goto abrir

echo Arrancando SOLARIS BI, espera unos segundos...
start "SOLARIS BI - servidor" /min cmd /c ""%RAIZ%local.cmd""

set /a intentos=0
:esperar
set /a intentos+=1
ping -n 2 127.0.0.1 >nul
curl -s --noproxy * -m 3 -o nul -w "%%{http_code}" %URL%api/auth/estado | findstr /c:"200" >nul && goto abrir
if %intentos% lss 150 goto esperar
echo SOLARIS BI no respondio en 2 minutos y medio.
echo Abre la ventana minimizada "SOLARIS BI - servidor" para ver el motivo.
pause
exit /b 1

:abrir
start "" "%URL%"
exit /b 0
