@echo off
rem =====================================================================
rem  SOLARIS BI en este equipo: http://localhost:5180
rem  Se arranca con dotnet sobre el .dll, sin crear ni abrir ningun .exe propio
rem  (forma aceptada por TI el 26/11/2026). Hace falta el runtime de ASP.NET Core 10 instalado.
rem  - Si junto a este archivo hay una carpeta "app" (version ya compilada, la del zip), se usa esa:
rem    no hace falta el SDK ni descargar nada. Si no, compila desde "src" (hace falta el SDK de .NET 10).
rem  - El programa queda en %LOCALAPPDATA%\SolarisBI\app y los datos en %USERPROFILE%\SolarisBI-datos
rem    (los dos fuera de OneDrive).
rem  - En este equipo (localhost) entra SIN usuario ni contrasena, como administrador.
rem  - En la red (IP_RED:PUERTO_RED, si la IP es de este equipo) entra sin contrasena SOLO COMO LECTOR.
rem  - "local.cmd con-login" pide usuario y contrasena en los dos sitios.
rem  - Para pararlo, cierra esta ventana o pulsa Ctrl+C.
rem =====================================================================
setlocal
set "RAIZ=%~dp0"
set "MODO=%~1"
if not defined SOLARIS_BI_APP set "SOLARIS_BI_APP=%LOCALAPPDATA%\SolarisBI\app"
set "SALIDA=%SOLARIS_BI_APP%"
if not defined PUERTO_LOCAL set "PUERTO_LOCAL=5180"
rem Tambien en la red (opcional): la IP de este equipo y un puerto libre. Nunca en 0.0.0.0.
rem Si la IP no es de este equipo (otro PC, o cambio por DHCP) o el puerto esta ocupado, arranca solo en localhost.
set "IP_RED="
set "PUERTO_RED=5210"

netstat -ano | findstr /r /c:":%PUERTO_LOCAL% .*LISTENING" >nul
if not errorlevel 1 (
    echo [SOLARIS BI] Ya esta en marcha: http://localhost:%PUERTO_LOCAL%
    exit /b 0
)

if exist "%RAIZ%app\SolarisBi.Web.dll" goto usar_paquete
if not exist "%RAIZ%src\SolarisBi.Web\SolarisBi.Web.csproj" goto sin_programa
echo [SOLARIS BI] Compilando en %SALIDA% ...
dotnet publish "%RAIZ%src\SolarisBi.Web\SolarisBi.Web.csproj" -c Release -p:UseAppHost=false --nologo -v q -o "%SALIDA%"
if errorlevel 1 (
    echo [SOLARIS BI] La compilacion fallo. No se arranca nada.
    exit /b 1
)
goto preparado

:usar_paquete
echo [SOLARIS BI] Copiando la version ya compilada a %SALIDA% ...
robocopy "%RAIZ%app" "%SALIDA%" /MIR /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 (
    echo [SOLARIS BI] No se pudo copiar a %SALIDA%. Cierra cualquier SOLARIS BI abierto y vuelve a probar.
    exit /b 1
)
goto preparado

:sin_programa
echo [SOLARIS BI] No hay ni carpeta "app" ni codigo en "src". Descomprime el ZIP completo.
exit /b 1

:preparado
rem La configuracion sale de aqui, no de appsettings.Development.json.
if exist "%SALIDA%\appsettings.Development.json" del "%SALIDA%\appsettings.Development.json"

rem Certificado de los SQL Server de SOLARIS (Accesos y Planificacion): no lo emite una entidad de confianza de Windows.
rem Se acepta (TrustServerCertificate=true), solo para esos dos origenes. El trafico sigue cifrado,
rem pero no se detectaria a alguien que se hiciera pasar por esos servidores. Decision del usuario del 26/11/2026;
rem cuando TI instale el certificado raiz, quitar estas dos lineas.
set "SOLARIS_BI_Origenes__accesos__ConfiarCertificado=true"
set "SOLARIS_BI_Origenes__planificacion__ConfiarCertificado=true"

if /i "%MODO%"=="con-login" goto con_login
rem Sin inicio de sesion: el servidor solo lo permite en este modo, desde este equipo y con la direccion localhost.
set "ASPNETCORE_ENVIRONMENT=Development"
set "SOLARIS_BI_Acceso__SinInicioDeSesion=true"
echo [SOLARIS BI] Modo sin inicio de sesion: en este equipo se entra con el boton Entrar, como administrador.
goto arrancar

:con_login
set "ASPNETCORE_ENVIRONMENT=Production"
set "SOLARIS_BI_Acceso__SinInicioDeSesion=false"
echo [SOLARIS BI] Modo con inicio de sesion: pide usuario y contrasena.

:arrancar
set "URLS=http://localhost:%PUERTO_LOCAL%"
powershell -NoProfile -Command "if (Get-NetIPAddress -IPAddress '%IP_RED%' -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }" >nul 2>&1
if errorlevel 1 goto sin_red
netstat -ano | findstr /r /c:":%PUERTO_RED% .*LISTENING" >nul
if not errorlevel 1 goto puerto_ocupado
set "URLS=http://localhost:%PUERTO_LOCAL%;http://%IP_RED%:%PUERTO_RED%"
if /i "%MODO%"=="con-login" (
    echo [SOLARIS BI] En la red: http://%IP_RED%:%PUERTO_RED% - pide usuario y contrasena
    goto lanzar
)
rem Acceso libre desde la red SOLO como Lector: ve portal e informes; no conecta, no escribe SQL, no cambia nada.
rem Decision del usuario del 26/11/2026. Para que vuelva a pedir usuario en la red, quitar esta linea.
set "SOLARIS_BI_Acceso__LectorSinSesionEnRed=true"
echo [SOLARIS BI] En la red: http://%IP_RED%:%PUERTO_RED% - entra sin contrasena como Lector
goto lanzar

:sin_red
echo [SOLARIS BI] La IP %IP_RED% no es de este equipo: solo se abre en localhost.
goto lanzar

:puerto_ocupado
echo [SOLARIS BI] El puerto %PUERTO_RED% ya esta ocupado: solo se abre en localhost.

:lanzar
echo [SOLARIS BI] En este equipo: http://localhost:%PUERTO_LOCAL% - cierra esta ventana para pararlo
if defined SOLARIS_BI_Datos__Carpeta (echo [SOLARIS BI] Datos en %SOLARIS_BI_Datos__Carpeta%) else (echo [SOLARIS BI] Datos en %USERPROFILE%\SolarisBI-datos)
dotnet "%SALIDA%\SolarisBi.Web.dll" --urls "%URLS%" --contentRoot "%SALIDA%"
