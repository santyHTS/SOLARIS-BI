<#
  Prueba de integración del MOTOR contra fuentes reales y a través de la API:
    - ventas en SQL Server (LocalDB), agentes en un CSV subido, metas en PostgreSQL.
  Las cifras esperadas están calculadas a mano (ver pruebas/SolarisBi.Pruebas/Etapa4Pruebas.cs).
  Lo que no esté instalado se marca OMITIDO. Uso:  .\herramientas\prueba-motor.ps1 [-Puerto 5195]
#>
param([int]$Puerto = 5195)
$ErrorActionPreference = 'Continue'
$raiz = Split-Path $PSScriptRoot -Parent
$base = "http://localhost:$Puerto"
$h = @{ 'X-Solaris-Csrf' = '1' }
$claveFichero = Join-Path $env:LOCALAPPDATA 'SolarisBI-pruebas\clave.txt'
$clave = if (Test-Path $claveFichero) { (Get-Content $claveFichero -Raw).Trim() } else { '' }
$tmp = Join-Path $env:TEMP "solaris-bi-motor-$Puerto"
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
$ok = 0; $fallos = 0; $omitidos = 0
function Marca($n, $c, $d = '') { if ($c) { $script:ok++; Write-Host "  PASS  $n" -ForegroundColor Green } else { $script:fallos++; Write-Host "  FAIL  $n $d" -ForegroundColor Red } }
function Omitir($n, $m) { $script:omitidos++; Write-Host "  OMITIDO  $n — $m" -ForegroundColor Yellow }
function Casi($a, $b) { [math]::Abs([double]$a - [double]$b) -lt 1e-6 }

$s = New-Object Microsoft.PowerShell.Commands.WebRequestSession
function Api($metodo, $ruta, $cuerpo = $null) {
    $p = @{ Uri = "$base/api$ruta"; Method = $metodo; Headers = $h; WebSession = $s; UseBasicParsing = $true }
    if ($null -ne $cuerpo) { $p.Body = [Text.Encoding]::UTF8.GetBytes(($cuerpo | ConvertTo-Json -Depth 12)); $p.ContentType = 'application/json; charset=utf-8' }
    try {
        $r = Invoke-WebRequest @p
        $t = [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray())
        return [pscustomobject]@{ Estado = [int]$r.StatusCode; Texto = $t; Json = $(if ($t) { $t | ConvertFrom-Json } else { $null }) }
    } catch {
        $resp = $_.Exception.Response; if (-not $resp) { throw }
        $t = (New-Object IO.StreamReader $resp.GetResponseStream()).ReadToEnd()
        return [pscustomobject]@{ Estado = [int]$resp.StatusCode; Texto = $t; Json = $(try { $t | ConvertFrom-Json } catch { $null }) }
    }
}
function Subir($ruta) {
    Add-Type -AssemblyName System.Net.Http
    $man = New-Object System.Net.Http.HttpClientHandler; $man.UseCookies = $false
    $cli = New-Object System.Net.Http.HttpClient($man)
    $cli.DefaultRequestHeaders.Add('X-Solaris-Csrf', '1'); $cli.DefaultRequestHeaders.Add('Cookie', $s.Cookies.GetCookieHeader([Uri]$base))
    $f = New-Object System.Net.Http.MultipartFormDataContent
    $f.Add((New-Object System.Net.Http.ByteArrayContent (, [IO.File]::ReadAllBytes($ruta))), 'archivo', [IO.Path]::GetFileName($ruta))
    $r = $cli.PostAsync("$base/api/archivos", $f).Result; $t = $r.Content.ReadAsStringAsync().Result
    return [pscustomobject]@{ Estado = [int]$r.StatusCode; Json = $(try { $t | ConvertFrom-Json } catch { $null }) }
}
function Esperar-Carga($id, $segundos = 90) {
    for ($i = 0; $i -lt $segundos; $i++) {
        $e = (Api GET "/modelos/$id/estado").Json
        if ($e.actualizacion -and $e.actualizacion.estado -in 'ok', 'error') { return $e }
        Start-Sleep 1
    }
    return $null
}
function Consulta($id, $q) { (Api POST "/modelos/$id/consulta" $q) }
function Fila($r, $clave) { $r.Json.filas | Where-Object { "$($_[0])" -eq $clave } | Select-Object -First 1 }

# ---------- datos de prueba en los orígenes ----------
function SqlLocal($sql, $bd = 'SolarisPrueba') {
    $cn = New-Object System.Data.SqlClient.SqlConnection "Data Source=(localdb)\MSSQLLocalDB;Integrated Security=true;Initial Catalog=$bd"
    $cn.Open(); $c = $cn.CreateCommand(); $c.CommandText = $sql; $c.ExecuteNonQuery() | Out-Null; $cn.Close()
}
& sqllocaldb start MSSQLLocalDB | Out-Null
SqlLocal "IF OBJECT_ID('dbo.Pedidos') IS NOT NULL DROP TABLE dbo.Pedidos; CREATE TABLE dbo.Pedidos (Id INT PRIMARY KEY, Fecha DATE, AgenteId INT NULL, ProductoId INT, Importe DECIMAL(10,2), Unidades INT);"
SqlLocal "INSERT dbo.Pedidos VALUES (1,'2026-01-05',1,10,100.0,1),(2,'2026-01-20',1,11,250.0,2),(3,'2026-02-03',2,10,80.0,1),(4,'2026-02-15',2,11,120.0,3),(5,'2026-02-28',3,10,50.0,1),(6,'2026-03-10',3,12,300.0,4),(7,'2026-03-11',NULL,10,70.0,1);"
$agentesCsv = Join-Path $env:TEMP 'agentes-motor.csv'
[IO.File]::WriteAllText($agentesCsv, "agente_id;nombre;equipo`r`n1;Ana;Norte`r`n2;Beto;Sur`r`n3;Carla;Norte`r`n4;Dani;Sur`r`n", (New-Object Text.UTF8Encoding($true)))
$pgOn = [bool](Get-Service | Where-Object { $_.Name -match 'postgresql' -and $_.Status -eq 'Running' }) -and $clave
if ($pgOn) {
    $psql = Get-ChildItem 'C:\Program Files\PostgreSQL' -Recurse -Filter psql.exe -ErrorAction SilentlyContinue | Select-Object -First 1
    $env:PGPASSWORD = $clave; $env:PGCLIENTENCODING = 'UTF8'
    $sqlA = Join-Path $env:TEMP 'pg-motor-a.sql'; $sqlB = Join-Path $env:TEMP 'pg-motor-b.sql'
    [IO.File]::WriteAllText($sqlA, "SELECT 'x' WHERE false; CREATE DATABASE solarisprueba;`n", (New-Object Text.UTF8Encoding($false)))
    & $psql.FullName -h localhost -U postgres -q -f $sqlA 2>&1 | Out-Null  # si ya existe, falla sin problema
    [IO.File]::WriteAllText($sqlB, "DROP TABLE IF EXISTS public.metas; CREATE TABLE public.metas (agente_id int, meta numeric(10,2)); INSERT INTO public.metas VALUES (1,300),(2,250),(3,400),(4,100);`n", (New-Object Text.UTF8Encoding($false)))
    & $psql.FullName -h localhost -U postgres -d solarisprueba -q -v ON_ERROR_STOP=1 -f $sqlB 2>&1 | Out-Null
    Remove-Item Env:PGPASSWORD, Env:PGCLIENTENCODING
}

# ---------- servidor ----------
$env:SOLARIS_BI_Datos__Carpeta = $tmp; $env:ASPNETCORE_ENVIRONMENT = 'Production'; $env:SOLARIS_BI_Motor__PrecargaAlArrancar = 'false'
$srv = Start-Process dotnet -ArgumentList 'run', '--project', (Join-Path $raiz 'src/SolarisBi.Web'), '--no-build', '--urls', $base `
    -PassThru -WindowStyle Hidden -RedirectStandardOutput "$env:TEMP\sbi-motor.log" -RedirectStandardError "$env:TEMP\sbi-motor.err"
try {
    for ($i = 0; $i -lt 30; $i++) { try { Invoke-RestMethod "$base/api/salud" | Out-Null; break } catch { Start-Sleep 1 } }
    $a = Api POST '/auth/inicializar' @{ usuario = 'admin'; nombre = 'Prueba'; contrasena = 'clave-de-prueba-123' }
    Marca "administrador de prueba creado" ($a.Estado -eq 200)

    # conexiones
    $cSql = (Api POST '/conexiones' @{ nombre = 'ventas-sql'; tipo = 'SqlServer'; parametros = @{ servidor = '(localdb)\MSSQLLocalDB'; baseDatos = 'SolarisPrueba'; cifrar = 'no' }; secretos = @{} }).Json
    $up = Subir $agentesCsv
    $cCsv = (Api POST '/conexiones' @{ nombre = 'agentes-csv'; tipo = 'Csv'; parametros = @{ archivo = $up.Json.nombre }; secretos = @{} }).Json
    Marca "conexiones SQL Server y CSV creadas" ($cSql.id -and $cCsv.id)
    $cPg = $null
    if ($pgOn) { $cPg = (Api POST '/conexiones' @{ nombre = 'metas-pg'; tipo = 'PostgreSql'; parametros = @{ servidor = 'localhost'; puerto = '5432'; baseDatos = 'solarisprueba'; usuario = 'postgres'; ssl = 'Prefer' }; secretos = @{ contrasena = $clave } }).Json }

    function Def($relaciones = $true, $conMetas = $true) {
        $tablas = @(
            @{ nombre = 'Pedidos'; origen = @{ conexionId = $cSql.id; esquema = 'dbo'; nombre = 'Pedidos' }; pasos = @() },
            @{ nombre = 'Agentes'; origen = @{ conexionId = $cCsv.id; esquema = ''; nombre = 'agentes-motor' }; pasos = @() },
            @{ nombre = 'Calendario'; calendario = @{ tabla = 'Pedidos'; columna = 'Fecha' }; pasos = @() }
        )
        $rel = @(
            @{ desdeTabla = 'Pedidos'; desdeColumna = 'AgenteId'; haciaTabla = 'Agentes'; haciaColumna = 'agente_id' },
            @{ desdeTabla = 'Pedidos'; desdeColumna = 'Fecha'; haciaTabla = 'Calendario'; haciaColumna = 'Fecha' }
        )
        $med = @(
            @{ nombre = 'Importe'; expresion = 'SUM(Pedidos[Importe])'; formato = 'moneda' },
            @{ nombre = 'Operaciones'; expresion = 'COUNTROWS(Pedidos)' },
            @{ nombre = 'Importe total'; expresion = 'CALCULATE([Importe], ALL(Agentes))' },
            @{ nombre = 'Peso'; expresion = 'DIVIDE([Importe], [Importe total])'; formato = 'porcentaje' }
        )
        if ($conMetas -and $cPg) {
            $tablas += @{ nombre = 'Metas'; origen = @{ conexionId = $cPg.id; esquema = 'public'; nombre = 'metas' }; pasos = @() }
            $rel += @{ desdeTabla = 'Metas'; desdeColumna = 'agente_id'; haciaTabla = 'Agentes'; haciaColumna = 'agente_id' }
            $med += @{ nombre = 'Meta'; expresion = 'SUM(Metas[meta])' }
            $med += @{ nombre = 'Cumplimiento'; expresion = 'DIVIDE([Importe], [Meta])'; formato = 'porcentaje' }
        }
        if (-not $relaciones) { $rel = @() }
        @{ tablas = $tablas; relaciones = $rel; medidas = $med; jerarquias = @() }
    }

    # ---------- definiciones inválidas ----------
    Write-Host "== Validación al guardar" -ForegroundColor Cyan
    $d = Def; $d.medidas += @{ nombre = 'Rota'; expresion = 'SUM(Pedidos[Importe]' }
    $r = Api POST '/modelos' @{ nombre = 'inv1'; definicion = $d }
    Marca "medida con paréntesis sin cerrar → 400 con el nombre de la medida" ($r.Estado -eq 400 -and $r.Json.error -like '*Rota*') $r.Texto
    $d = Def; $d.medidas += @{ nombre = 'Mala'; expresion = 'DROPTABLE(Pedidos[Importe])' }
    $r = Api POST '/modelos' @{ nombre = 'inv2'; definicion = $d }
    Marca "función inexistente → 400" ($r.Estado -eq 400 -and $r.Json.error -like '*no existe*') $r.Texto
    $d = Def; $d.tablas[0].origen.conexionId = 9999
    $r = Api POST '/modelos' @{ nombre = 'inv3'; definicion = $d }
    Marca "conexión inexistente → 400" ($r.Estado -eq 400 -and $r.Json.error -like '*conexión que no existe*') $r.Texto
    $d = Def; $d.tablas += @{ nombre = 'pedidos'; origen = @{ conexionId = $cSql.id; esquema = 'dbo'; nombre = 'Pedidos' }; pasos = @() }
    $r = Api POST '/modelos' @{ nombre = 'inv4'; definicion = $d }
    Marca "tabla repetida (sin distinguir mayúsculas) → 400" ($r.Estado -eq 400 -and $r.Json.error -like '*repetida*') $r.Texto
    $d = Def; $d.tablas[0].pasos = @(@{ tipo = 'pivotar' })
    $r = Api POST '/modelos' @{ nombre = 'inv5'; definicion = $d }
    Marca "paso «pivotar» → 400 diciendo que no está disponible" ($r.Estado -eq 400 -and $r.Json.error -like '*todavía no está disponible*') $r.Texto
    $d = Def; $d.tablas[0].nombre = 'Mala"; DROP'
    $r = Api POST '/modelos' @{ nombre = 'inv6'; definicion = $d }
    Marca "nombre de tabla con comillas → 400" ($r.Estado -eq 400) $r.Texto
    Marca "ningún modelo inválido llegó a guardarse" ((Api GET '/modelos').Json.Count -eq 0)

    # ---------- modelo bueno ----------
    Write-Host "== Modelo con tres fuentes reales" -ForegroundColor Cyan
    $m = Api POST '/modelos' @{ nombre = 'Ventas'; definicion = (Def) }
    Marca "modelo creado" ($m.Estado -eq 200 -and $m.Json.id) $m.Texto
    $id = $m.Json.id
    $r = Consulta $id @{ dimensiones = @(); medidas = @(@{ medida = 'Importe' }) }
    Marca "consultar antes de actualizar → 400 claro" ($r.Estado -eq 400 -and $r.Json.error -like '*cargados*') $r.Texto

    $r1 = Api POST "/modelos/$id/actualizar"; $r2 = Api POST "/modelos/$id/actualizar"
    Marca "actualizar → 202 y una segunda petición no duplica el trabajo" ($r1.Estado -eq 202 -and $r2.Estado -in 202, 409) "$($r1.Estado)/$($r2.Estado)"
    $e = Esperar-Carga $id
    Marca "la actualización termina bien" ($e -and $e.actualizacion.estado -eq 'ok') ($e.actualizacion.mensaje)
    if (-not ($e -and $e.actualizacion.estado -eq 'ok')) { throw 'sin carga no se puede seguir' }
    $filas = @{}; $e.tablas | ForEach-Object { $filas[$_.nombre] = $_.filas }
    Marca "filas cargadas: Pedidos 7, Agentes 4, Calendario 66" ($filas['Pedidos'] -eq 7 -and $filas['Agentes'] -eq 4 -and $filas['Calendario'] -eq 66) ($filas | ConvertTo-Json -Compress)
    if ($cPg) { Marca "filas cargadas: Metas 4 (PostgreSQL)" ($filas['Metas'] -eq 4) }
    Marca "todas las relaciones son válidas" (@($e.relaciones | Where-Object { -not $_.valida }).Count -eq 0) ($e.relaciones | ConvertTo-Json -Compress)

    Write-Host "== Cifras (calculadas a mano)" -ForegroundColor Cyan
    $r = Consulta $id @{ dimensiones = @(); medidas = @(@{ medida = 'Importe' }) }
    Marca "importe total = 970" (Casi $r.Json.filas[0][0] 970) $r.Texto
    $r = Consulta $id @{ dimensiones = @('Agentes[equipo]'); medidas = @(@{ medida = 'Importe' }, @{ medida = 'Operaciones' }) }
    Marca "Norte = 700 con 4 operaciones" ((Casi (Fila $r 'Norte')[1] 700) -and (Casi (Fila $r 'Norte')[2] 4)) $r.Texto
    Marca "Sur = 200 con 2 operaciones" ((Casi (Fila $r 'Sur')[1] 200) -and (Casi (Fila $r 'Sur')[2] 2))
    $vacio = $r.Json.filas | Where-Object { $null -eq $_[0] } | Select-Object -First 1
    Marca "la venta sin agente aparece como fila vacía (70) y el total cuadra" ((Casi $vacio[1] 70) -and (Casi (($r.Json.filas | ForEach-Object { $_[1] } | Measure-Object -Sum).Sum) 970))
    $r = Consulta $id @{ dimensiones = @('Agentes[equipo]'); medidas = @(@{ medida = 'Peso' }) }
    Marca "peso sobre el total con ALL: Norte 700/970" (Casi (Fila $r 'Norte')[1] (700 / 970)) $r.Texto
    $r = Consulta $id @{ dimensiones = @('Calendario[Mes]'); medidas = @(@{ medida = 'Importe' }); calculosRapidos = @(@{ medida = 'Importe'; tipo = 'acumulado'; alias = 'acum' }) }
    Marca "por mes: 350 / 250 / 370 y acumulado 350 / 600 / 970" ((Casi (Fila $r '1')[1] 350) -and (Casi (Fila $r '2')[1] 250) -and (Casi (Fila $r '3')[2] 970) -and (Casi (Fila $r '2')[2] 600)) $r.Texto
    if ($cPg) {
        $r = Consulta $id @{ dimensiones = @('Agentes[equipo]'); medidas = @(@{ medida = 'Importe' }, @{ medida = 'Meta' }, @{ medida = 'Cumplimiento' }); totalGeneral = $true }
        Marca "TRES FUENTES: Meta por equipo = 700 / 350 (sin multiplicarse por las ventas)" ((Casi (Fila $r 'Norte')[2] 700) -and (Casi (Fila $r 'Sur')[2] 350)) $r.Texto
        Marca "Dani (Sur) tiene meta y ninguna venta y su meta cuenta" (Casi (Fila $r 'Sur')[2] 350)
        Marca "cumplimiento Norte = 1 y Sur = 200/350" ((Casi (Fila $r 'Norte')[3] 1) -and (Casi (Fila $r 'Sur')[3] (200 / 350)))
        Marca "el total se recalcula: 970/1050 (no es la suma de porcentajes)" (Casi $r.Json.total[3] (970 / 1050)) $r.Texto
    } else { Omitir 'cifras con la tercera fuente (PostgreSQL)' 'el servicio no está en marcha' }
    $r = Consulta $id @{ dimensiones = @('Agentes[equipo]'); medidas = @(@{ medida = 'Importe' }); filtros = @(@{ campo = 'Agentes[equipo]'; operador = 'en'; valores = @("Norte'); DROP TABLE Pedidos; --") }) }
    Marca "valor de filtro con inyección SQL: solo es texto (0 filas) y los datos siguen ahí" ($r.Estado -eq 200 -and $r.Json.filas.Count -eq 0)
    $r = Consulta $id @{ dimensiones = @("Agentes[equipo]'; DROP TABLE x;--"); medidas = @(@{ medida = 'Importe' }) }
    Marca "dimensión con inyección → 400" ($r.Estado -eq 400) $r.Texto
    $r = Consulta $id @{ dimensiones = @('Agentes[equipo]'); medidas = @(@{ expresion = "SUM(Pedidos[Importe]) + (SELECT 1)" }) }
    Marca "expresión con subconsulta SQL → 400" ($r.Estado -eq 400) $r.Texto

    Write-Host "== API de apoyo" -ForegroundColor Cyan
    $cat = (Api GET "/modelos/$id/catalogo").Json
    Marca "catálogo con tablas, columnas y medidas" ($cat.tablas.Count -ge 3 -and $cat.medidas.Count -ge 4 -and ($cat.tablas | Where-Object { $_.nombre -eq 'Pedidos' }).columnas.Count -eq 6)
    $v = Api POST "/modelos/$id/medidas/validar" @{ expresion = 'DIVIDE([Importe], [Operaciones])' }
    Marca "validar medida correcta" ($v.Json.valida -eq $true) $v.Texto
    $v = Api POST "/modelos/$id/medidas/validar" @{ expresion = 'SUM(Pedidos[Importe]) +' }
    Marca "validar medida rota devuelve mensaje y posición" ($v.Json.valida -eq $false -and $v.Json.mensaje -and $null -ne $v.Json.posicion) $v.Texto
    $v = Api POST "/modelos/$id/medidas/validar" @{ expresion = 'SUM(Pedidos[NoExiste])' }
    Marca "validar detecta columnas que no existen" ($v.Json.valida -eq $false -and $v.Json.mensaje -like '*no existe*') $v.Texto

    $def2 = Def
    $def2.tablas[0].pasos = @(@{ tipo = 'calculada'; nombre = 'Doble'; expresion = '[Importe] * 2' })
    $pv = Api POST "/modelos/$id/pasos/vista-previa" @{ tabla = 'Pedidos'; hastaPaso = 1; definicion = $def2 }
    Marca "vista previa de pasos: aparece la columna calculada y 7 filas" ($pv.Estado -eq 200 -and ($pv.Json.columnas.nombre -contains 'Doble') -and $pv.Json.filas.Count -eq 7) $pv.Texto
    $def2.tablas[0].pasos = @(@{ tipo = 'filtrar'; columna = 'NoExiste'; operador = '='; valor = '1' })
    $pv = Api POST "/modelos/$id/pasos/vista-previa" @{ tabla = 'Pedidos'; hastaPaso = 1; definicion = $def2 }
    Marca "vista previa de un paso roto: 400 que dice el paso y las columnas disponibles" ($pv.Estado -eq 400 -and $pv.Json.error -like '*Paso 1*' -and $pv.Json.error -like '*Columnas disponibles*') $pv.Texto

    $dep = Api POST "/modelos/$id/consulta?depurar=true" @{ dimensiones = @('Agentes[equipo]'); medidas = @(@{ medida = 'Importe' }) }
    Marca "el administrador puede pedir el SQL generado (con parámetros, sin valores)" ($dep.Json.sql -like 'WITH*' -and $dep.Json.sql -notlike '*Norte*')
    $hist = (Api GET "/modelos/$id/historial").Json
    Marca "historial de actualizaciones con la carga correcta" (@($hist | Where-Object { $_.estado -eq 'ok' }).Count -ge 1)

    $mod = (Api GET "/modelos/$id").Json
    $conf = Api PUT "/modelos/$id" @{ nombre = 'Ventas'; version = ($mod.version - 1) }
    Marca "editar con una versión vieja → 400 (otra persona lo modificó)" ($conf.Estado -eq 400 -and $conf.Json.error -like '*Otra persona*') $conf.Texto
    $okp = Api PUT "/modelos/$id" @{ nombre = 'Ventas'; version = $mod.version; intervaloMinutos = 30 }
    Marca "guardar con la versión correcta sube la versión y fija el intervalo" ($okp.Estado -eq 200 -and $okp.Json.version -eq ($mod.version + 1) -and $okp.Json.intervaloMinutos -eq 30) $okp.Texto
    $mal = Api PUT "/modelos/$id" @{ nombre = 'Ventas'; intervaloMinutos = 2 }
    Marca "intervalo de 2 minutos rechazado" ($mal.Estado -eq 400) $mal.Texto

    Write-Host "== Actualización con datos nuevos del origen" -ForegroundColor Cyan
    SqlLocal "INSERT dbo.Pedidos VALUES (8,'2026-03-12',1,10,30.0,1);"
    $antes = Consulta $id @{ dimensiones = @(); medidas = @(@{ medida = 'Importe' }) }
    Marca "antes de actualizar sigue el modelo cargado (970): nunca se ve a medias" (Casi $antes.Json.filas[0][0] 970)
    $null = Api POST "/modelos/$id/actualizar"; Start-Sleep 1
    $e = Esperar-Carga $id
    $despues = Consulta $id @{ dimensiones = @(); medidas = @(@{ medida = 'Importe' }) }
    Marca "tras actualizar entra la fila nueva: 1000" (Casi $despues.Json.filas[0][0] 1000) $despues.Texto
    Marca "la consulta tras actualizar no viene de la caché vieja" (-not $despues.Json.deCache)
    $r2 = Consulta $id @{ dimensiones = @(); medidas = @(@{ medida = 'Importe' }) }
    Marca "la misma consulta repetida sí sale de caché" ($r2.Json.deCache -eq $true)
    SqlLocal "DELETE dbo.Pedidos WHERE Id = 8;"

    # origen caído: el modelo anterior sigue disponible
    Write-Host "== Fallo de un origen" -ForegroundColor Cyan
    $conRota = (Api POST '/conexiones' @{ nombre = 'rota'; tipo = 'SqlServer'; parametros = @{ servidor = '(localdb)\MSSQLLocalDB'; baseDatos = 'BaseQueNoExiste'; cifrar = 'no' }; secretos = @{} }).Json
    $dRota = Def; $dRota.tablas[0].origen.conexionId = $conRota.id
    $mr = (Api POST '/modelos' @{ nombre = 'Roto'; definicion = $dRota }).Json
    $null = Api POST "/modelos/$($mr.id)/actualizar"
    $er = Esperar-Carga $mr.id 120
    Marca "con un origen caído la actualización termina en error con mensaje (no se cuelga)" ($er -and $er.actualizacion.estado -eq 'error' -and $er.actualizacion.mensaje.Length -gt 5) ($er.actualizacion | ConvertTo-Json -Compress)
    $rr = Consulta $mr.id @{ dimensiones = @(); medidas = @(@{ medida = 'Importe' }) }
    Marca "ese modelo sigue sin datos (no queda a medias)" ($rr.Estado -eq 400)
    Marca "el estado del modelo guarda el error" ((Api GET '/modelos').Json | Where-Object { $_.nombre -eq 'Roto' } | ForEach-Object { $_.ultimoEstado -eq 'error' })

    # sugerencias de relaciones
    if ($cPg) {
        Write-Host "== Relaciones sugeridas" -ForegroundColor Cyan
        $ms = (Api POST '/modelos' @{ nombre = 'Sin relaciones'; definicion = (Def $false) }).Json
        $null = Api POST "/modelos/$($ms.id)/actualizar"; $null = Esperar-Carga $ms.id
        $sug = (Api GET "/modelos/$($ms.id)/relaciones/sugeridas").Json
        $s1 = $sug | Where-Object { $_.desdeColumna -eq 'agente_id' -and $_.haciaColumna -eq 'agente_id' -and (($_.desdeTabla -eq 'Metas' -and $_.haciaTabla -eq 'Agentes') -or ($_.desdeTabla -eq 'Agentes' -and $_.haciaTabla -eq 'Metas')) }
        Marca "sugiere la relación agente_id entre Metas y Agentes (uno-a-uno: en estos datos ambos lados son únicos)" ($null -ne $s1 -and $s1.cardinalidad -in 'muchos-uno', 'uno-uno') ($sug | ConvertTo-Json -Compress)
    }

    # borrado
    $del = Api DELETE "/modelos/$id"
    Marca "borrar un modelo (administrador) → 204" ($del.Estado -eq 204)
    $r = Consulta $id @{ dimensiones = @(); medidas = @(@{ medida = 'Importe' }) }
    Marca "un modelo borrado ya no se puede consultar" ($r.Estado -in 400, 404)
    $anon = try { Invoke-WebRequest "$base/api/modelos" -UseBasicParsing; 200 } catch { $_.Exception.Response.StatusCode.value__ }
    Marca "sin sesión → 401" ($anon -eq 401)
} catch { Write-Host "  ERROR  $($_.Exception.Message)" -ForegroundColor Red; $fallos++ }
finally {
    if ($srv -and -not $srv.HasExited) { Stop-Process $srv.Id -Force }
    Get-Process dotnet -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "*SolarisBi*" } | Stop-Process -Force -ErrorAction SilentlyContinue
}
Write-Host ""
Write-Host "Resultado: $ok correctas, $fallos fallos, $omitidos omitidas" -ForegroundColor $(if ($fallos) { 'Red' } else { 'Green' })
exit $(if ($fallos) { 1 } else { 0 })
