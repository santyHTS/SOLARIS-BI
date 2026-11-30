<#
  Pruebas de integración de los conectores contra servidores REALES.
  Levanta el servidor con una carpeta de datos temporal, crea un administrador de prueba y ejercita cada conector.
  Un servicio que no está instalado se marca OMITIDO (nunca se da por bueno).

  Uso:  .\herramientas\prueba-conectores.ps1 [-Puerto 5190]
  Datos de prueba: %LOCALAPPDATA%\SolarisBI-pruebas\datos (ventas.csv, resumen.xlsx) y la base LocalDB SolarisPrueba.
  Contraseña de PostgreSQL/MariaDB de prueba: %LOCALAPPDATA%\SolarisBI-pruebas\clave.txt (nunca se imprime).
#>
param([int]$Puerto = 5190)
$ErrorActionPreference = 'Continue'
$raiz = Split-Path $PSScriptRoot -Parent
$base = "http://localhost:$Puerto"
$h = @{ 'X-Solaris-Csrf' = '1' }
$datosPrueba = Join-Path $env:LOCALAPPDATA 'SolarisBI-pruebas\datos'
$claveFichero = Join-Path $env:LOCALAPPDATA 'SolarisBI-pruebas\clave.txt'
$clave = if (Test-Path $claveFichero) { (Get-Content $claveFichero -Raw).Trim() } else { '' }
$tmp = Join-Path $env:TEMP "solaris-bi-conectores-$Puerto"
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
$ok = 0; $fallos = 0; $omitidos = 0

function Marca($nombre, $condicion, $detalle = '') {
    if ($condicion) { $script:ok++; Write-Host "  PASS  $nombre" -ForegroundColor Green }
    else { $script:fallos++; Write-Host "  FAIL  $nombre $detalle" -ForegroundColor Red }
}
function Omitir($nombre, $motivo) { $script:omitidos++; Write-Host "  OMITIDO  $nombre — $motivo" -ForegroundColor Yellow }

$s = New-Object Microsoft.PowerShell.Commands.WebRequestSession
function Api($metodo, $ruta, $cuerpo = $null, [switch]$Crudo) {
    $p = @{ Uri = "$base/api$ruta"; Method = $metodo; Headers = $h; WebSession = $s; UseBasicParsing = $true }
    if ($null -ne $cuerpo) { $p.Body = [Text.Encoding]::UTF8.GetBytes(($cuerpo | ConvertTo-Json -Depth 8)); $p.ContentType = 'application/json; charset=utf-8' }
    try {
        $r = Invoke-WebRequest @p
        $texto = [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray())
        return [pscustomobject]@{ Estado = [int]$r.StatusCode; Texto = $texto; Json = $(if ($texto) { $texto | ConvertFrom-Json } else { $null }) }
    } catch {
        $resp = $_.Exception.Response
        if (-not $resp) { throw }
        $texto = (New-Object IO.StreamReader $resp.GetResponseStream()).ReadToEnd()
        return [pscustomobject]@{ Estado = [int]$resp.StatusCode; Texto = $texto; Json = $(try { $texto | ConvertFrom-Json } catch { $null }) }
    }
}
function Subir($ruta) {
    Add-Type -AssemblyName System.Net.Http
    $manejador = New-Object System.Net.Http.HttpClientHandler; $manejador.UseCookies = $false
    $cli = New-Object System.Net.Http.HttpClient($manejador)
    $cli.DefaultRequestHeaders.Add('X-Solaris-Csrf', '1')
    $cookie = $s.Cookies.GetCookieHeader([Uri]$base)
    $cli.DefaultRequestHeaders.Add('Cookie', $cookie)
    $form = New-Object System.Net.Http.MultipartFormDataContent
    $bytes = [IO.File]::ReadAllBytes($ruta)
    $parte = New-Object System.Net.Http.ByteArrayContent (, $bytes)
    $form.Add($parte, 'archivo', [IO.Path]::GetFileName($ruta))
    $r = $cli.PostAsync("$base/api/archivos", $form).Result
    $t = $r.Content.ReadAsStringAsync().Result
    return [pscustomobject]@{ Estado = [int]$r.StatusCode; Json = $(try { $t | ConvertFrom-Json } catch { $null }); Texto = $t }
}
function Probar-Conector($etiqueta, $tipo, $params, $secretos, $esperaObjeto, $esperaColumnas, $filaEsperada) {
    Write-Host "== $etiqueta" -ForegroundColor Cyan
    $r = Api POST '/conexiones/probar' @{ tipo = $tipo; parametros = $params; secretos = $secretos }
    Marca "probar conexión correcta" ($r.Estado -eq 200 -and $r.Json.ok) $r.Texto
    $c = Api POST '/conexiones' @{ nombre = "prueba-$etiqueta"; tipo = $tipo; parametros = $params; secretos = $secretos }
    Marca "guardar conexión" ($c.Estado -eq 200) $c.Texto
    if ($c.Estado -ne 200) { return }
    foreach ($v in $secretos.Values) { if ($v.Length -ge 6) { Marca "la respuesta de guardar no contiene el secreto" (-not $c.Texto.Contains($v)) } }
    $lista = Api GET '/conexiones'
    foreach ($v in $secretos.Values) { if ($v.Length -ge 6) { Marca "el listado no contiene el secreto" (-not $lista.Texto.Contains($v)) } }
    $id = $c.Json.id
    $o = Api GET "/conexiones/$id/objetos"
    $obj = $o.Json | Where-Object { "$($_.esquema).$($_.nombre)".TrimStart('.') -eq $esperaObjeto -or $_.nombre -eq $esperaObjeto } | Select-Object -First 1
    Marca "explorar: aparece «$esperaObjeto»" ($null -ne $obj) $o.Texto
    if ($null -eq $obj) { return }
    $q = "esquema=$([uri]::EscapeDataString($obj.esquema))&nombre=$([uri]::EscapeDataString($obj.nombre))"
    $col = Api GET "/conexiones/$id/columnas?$q"
    $nombres = @($col.Json | ForEach-Object { $_.nombre })
    Marca "campos: $($esperaColumnas -join ', ')" (@($esperaColumnas | Where-Object { $nombres -notcontains $_ }).Count -eq 0) ($nombres -join ',')
    $v = Api GET "/conexiones/$id/vista-previa?$q&filas=10"
    Marca "vista previa devuelve filas" ($v.Estado -eq 200 -and $v.Json.filas.Count -ge 1) $v.Texto
    if ($filaEsperada) { Marca "vista previa contiene «$filaEsperada» (acentos bien)" ($v.Texto.Contains($filaEsperada)) $v.Texto }
    # hostil: nombre inexistente / inyección
    $inj = Api GET "/conexiones/$id/vista-previa?esquema=$([uri]::EscapeDataString($obj.esquema))&nombre=$([uri]::EscapeDataString($obj.nombre + '"; DROP TABLE x;--'))"
    Marca "nombre con inyección rechazado (400)" ($inj.Estado -eq 400) "estado $($inj.Estado)"
    return $id
}

# ---------- servidor ----------
$env:SOLARIS_BI_Datos__Carpeta = $tmp
$env:ASPNETCORE_ENVIRONMENT = 'Production'
$srv = Start-Process dotnet -ArgumentList 'run', '--project', (Join-Path $raiz 'src/SolarisBi.Web'), '--no-build', '--urls', $base `
    -PassThru -WindowStyle Hidden -RedirectStandardOutput "$env:TEMP\sbi-conectores.log" -RedirectStandardError "$env:TEMP\sbi-conectores.err"
try {
    for ($i = 0; $i -lt 30; $i++) { try { Invoke-RestMethod "$base/api/salud" | Out-Null; break } catch { Start-Sleep 1 } }
    $a = Api POST '/auth/inicializar' @{ usuario = 'admin'; nombre = 'Prueba'; contrasena = 'clave-de-prueba-123' }
    Marca "administrador de prueba creado" ($a.Estado -eq 200)

    Write-Host "== Catálogo de conectores" -ForegroundColor Cyan
    $t = Api GET '/conexiones/tipos'
    $tipos = @($t.Json | ForEach-Object { $_.tipo })
    foreach ($x in 'SqlServer', 'MySql', 'PostgreSql', 'BigQuery', 'MongoDb', 'Excel', 'Csv', 'Odbc') { Marca "conector $x registrado" ($tipos -contains $x) }

    # ---------- SQL Server (LocalDB) ----------
    $sql = @{ servidor = '(localdb)\MSSQLLocalDB'; baseDatos = 'SolarisPrueba'; cifrar = 'no' }
    $id = Probar-Conector 'sqlserver' 'SqlServer' $sql @{} 'dbo.Ventas' @('Id', 'Fecha', 'Agente', 'Ventas', 'Importe') 'María Pérez'
    if ($id) {
        $o = (Api GET "/conexiones/$id/objetos").Json
        Marca "SQL Server: lista la vista ops.TopAgentes como vista" (@($o | Where-Object { $_.esquema -eq 'ops' -and $_.tipo -eq 'vista' }).Count -eq 1)
        Marca "SQL Server: tabla con comillas en el nombre" (@($o | Where-Object { $_.nombre -like 'Tabla con*' }).Count -eq 1)
        $v = Api GET "/conexiones/$id/vista-previa?esquema=dbo&nombre=Ventas&filas=10"
        Marca "SQL Server: binarios no se vuelcan, se resumen" ($v.Texto.Contains('[binario 2 bytes]'))
        Marca "SQL Server: nulos llegan como null" ($v.Json.filas[1][4] -eq $null)
        $v2 = Api GET "/conexiones/$id/vista-previa?esquema=dbo&nombre=Ventas&filas=2"
        Marca "SQL Server: límite de filas y marca de «hay más»" ($v2.Json.filas.Count -eq 2 -and $v2.Json.truncado -eq $true)
        $mala = Api POST '/conexiones/probar' @{ tipo = 'SqlServer'; parametros = @{ servidor = '(localdb)\MSSQLLocalDB'; baseDatos = 'NoExiste'; cifrar = 'no' }; secretos = @{} }
        Marca "SQL Server: base inexistente da fallo claro" ($mala.Json.ok -eq $false -and $mala.Json.mensaje.Length -gt 0) $mala.Texto
    }

    # ---------- CSV / Excel (subida real) ----------
    Write-Host "== Subida de archivos" -ForegroundColor Cyan
    $csv = Subir (Join-Path $datosPrueba 'ventas.csv')
    Marca "subir CSV" ($csv.Estado -eq 200 -and $csv.Json.nombre) $csv.Texto
    $xlsx = Subir (Join-Path $datosPrueba 'resumen.xlsx')
    Marca "subir XLSX" ($xlsx.Estado -eq 200 -and $xlsx.Json.nombre) $xlsx.Texto
    $falso = Join-Path $env:TEMP 'falso.xlsx'; [IO.File]::WriteAllText($falso, 'esto no es un excel')
    $f = Subir $falso
    Marca "un .xlsx falso (contenido de texto) se rechaza" ($f.Estado -eq 400) $f.Texto
    $exe = Join-Path $env:TEMP 'malo.exe'; [IO.File]::WriteAllBytes($exe, [byte[]](0x4D, 0x5A, 0, 0))
    $e = Subir $exe
    Marca "una extensión no permitida (.exe) se rechaza" ($e.Estado -eq 400) $e.Texto

    if ($csv.Json.nombre) {
        $idCsv = Probar-Conector 'csv' 'Csv' @{ archivo = $csv.Json.nombre } @{} 'ventas' @('fecha', 'agente', 'ventas', 'importe') 'José Núñez'
        # CSV «ANSI» (Latin-1) de Excel: los acentos deben sobrevivir
        $lat = Join-Path $env:TEMP 'latin1.csv'
        [IO.File]::WriteAllBytes($lat, [Text.Encoding]::GetEncoding(28591).GetBytes("agente;ciudad`r`nÑandú;Bogotá`r`nJosé;Medellín`r`n"))
        $up = Subir $lat
        Marca "subir CSV en Latin-1" ($up.Estado -eq 200) $up.Texto
        if ($up.Json.nombre) { $null = Probar-Conector 'csv-latin1' 'Csv' @{ archivo = $up.Json.nombre } @{} 'latin1' @('agente', 'ciudad') 'Ñandú' }
        $trav = Api POST '/conexiones/probar' @{ tipo = 'Csv'; parametros = @{ archivo = '..\..\Windows\win.ini' }; secretos = @{} }
        Marca "CSV: ruta con «..» rechazada" ($trav.Json.ok -eq $false) $trav.Texto
        $abs = Api POST '/conexiones/probar' @{ tipo = 'Csv'; parametros = @{ archivo = 'C:\Windows\win.ini' }; secretos = @{} }
        Marca "CSV: ruta absoluta rechazada" ($abs.Json.ok -eq $false) $abs.Texto
    }
    if ($xlsx.Json.nombre) {
        $idX = Probar-Conector 'excel' 'Excel' @{ archivo = $xlsx.Json.nombre } @{} 'Ventas' @('Mes', 'Total') 'Febrero'
        if ($idX) {
            $hojas = (Api GET "/conexiones/$idX/objetos").Json
            Marca "Excel: lista las 2 hojas" ($hojas.Count -eq 2 -and ($hojas.nombre -contains 'Equipos'))
        }
    }

    # ---------- PostgreSQL ----------
    Write-Host "== PostgreSQL / MariaDB / MongoDB (servicios locales)" -ForegroundColor Cyan
    $pgOn = [bool](Get-Service | Where-Object { $_.Name -match 'postgresql' -and $_.Status -eq 'Running' })
    if ($pgOn -and $clave) {
        $env:PGPASSWORD = $clave; $env:PGCLIENTENCODING = 'UTF8'
        $psql = Get-ChildItem 'C:\Program Files\PostgreSQL' -Recurse -Filter psql.exe -ErrorAction SilentlyContinue | Select-Object -First 1
        $sqlA = Join-Path $env:TEMP 'pg-a.sql'; $sqlB = Join-Path $env:TEMP 'pg-b.sql'
        [IO.File]::WriteAllText($sqlA, "DROP DATABASE IF EXISTS solarisprueba;`nCREATE DATABASE solarisprueba;`n", (New-Object Text.UTF8Encoding($false)))
        [IO.File]::WriteAllText($sqlB, "CREATE TABLE public.ventas (id serial primary key, agente text not null, importe numeric(10,2), nota text);`nINSERT INTO public.ventas (agente, importe, nota) VALUES ('María Pérez', 1520.50, 'ok'), ('José Núñez', NULL, NULL), ('Ana Gómez', 2210.75, 'x');`nCREATE SCHEMA ops;`nCREATE VIEW ops.top AS SELECT agente FROM public.ventas;`n", (New-Object Text.UTF8Encoding($false)))
        & $psql.FullName -h localhost -U postgres -q -f $sqlA 2>&1 | Out-Null
        & $psql.FullName -h localhost -U postgres -d solarisprueba -q -v ON_ERROR_STOP=1 -f $sqlB 2>&1 | Out-Null
        Remove-Item Env:PGCLIENTENCODING
        Remove-Item Env:PGPASSWORD
        $pgp = @{ servidor = 'localhost'; puerto = '5432'; baseDatos = 'solarisprueba'; usuario = 'postgres'; ssl = 'Prefer' }
        $idPg = Probar-Conector 'postgres' 'PostgreSql' $pgp @{ contrasena = $clave } 'public.ventas' @('id', 'agente', 'importe') 'María Pérez'
        $mala = Api POST '/conexiones/probar' @{ tipo = 'PostgreSql'; parametros = $pgp; secretos = @{ contrasena = 'contraseña-incorrecta-xyz' } }
        Marca "PostgreSQL: contraseña incorrecta falla" ($mala.Json.ok -eq $false)
        Marca "PostgreSQL: el mensaje de error no filtra la contraseña" (-not $mala.Texto.Contains('contraseña-incorrecta-xyz'))
        if ($idPg) {
            $o = (Api GET "/conexiones/$idPg/objetos").Json
            Marca "PostgreSQL: no lista pg_catalog ni information_schema" (@($o | Where-Object { $_.esquema -in 'pg_catalog', 'information_schema' }).Count -eq 0)
            Marca "PostgreSQL: lista la vista ops.top" (@($o | Where-Object { $_.esquema -eq 'ops' -and $_.tipo -eq 'vista' }).Count -eq 1)
        }
    } else { Omitir 'PostgreSQL' 'el servicio no está instalado o en marcha' }

    $myOn = [bool](Get-Service | Where-Object { $_.Name -match 'maria|mysql' -and $_.Status -eq 'Running' })
    if ($myOn -and $clave) {
        $cli = Get-ChildItem 'C:\Program Files\MariaDB*' -Recurse -Filter mariadb.exe -ErrorAction SilentlyContinue | Select-Object -First 1
        if (-not $cli) { $cli = Get-ChildItem 'C:\Program Files\MariaDB*' -Recurse -Filter mysql.exe -ErrorAction SilentlyContinue | Select-Object -First 1 }
        $env:MYSQL_PWD = $clave
        $sqlM = Join-Path $env:TEMP 'maria.sql'; [IO.File]::WriteAllText($sqlM, "DROP DATABASE IF EXISTS solarisprueba;`nCREATE DATABASE solarisprueba CHARACTER SET utf8mb4;`nUSE solarisprueba;`nCREATE TABLE ventas (id INT AUTO_INCREMENT PRIMARY KEY, agente VARCHAR(50) NOT NULL, importe DECIMAL(10,2));`nINSERT INTO ventas (agente, importe) VALUES ('María Pérez', 1520.50), ('José Núñez', NULL), ('Ana Gómez', 2210.75);`n", (New-Object Text.UTF8Encoding($false)))
        & $cli.FullName -h 127.0.0.1 -u root --default-character-set=utf8mb4 -e "source $($sqlM -replace '\\','/')" 2>&1 | Out-Null
        Remove-Item Env:MYSQL_PWD
        $myp = @{ servidor = '127.0.0.1'; puerto = '3306'; baseDatos = 'solarisprueba'; usuario = 'root'; ssl = 'Preferred' }
        $null = Probar-Conector 'mysql' 'MySql' $myp @{ contrasena = $clave } 'ventas' @('id', 'agente', 'importe') 'María Pérez'
        $mala = Api POST '/conexiones/probar' @{ tipo = 'MySql'; parametros = $myp; secretos = @{ contrasena = 'contraseña-incorrecta-xyz' } }
        Marca "MySQL/MariaDB: contraseña incorrecta falla sin filtrar la contraseña" ($mala.Json.ok -eq $false -and -not $mala.Texto.Contains('contraseña-incorrecta-xyz'))
    } else { Omitir 'MySQL / MariaDB' 'el servicio no está instalado o en marcha' }

    $mgOn = [bool](Get-Service | Where-Object { $_.Name -match 'mongo' -and $_.Status -eq 'Running' })
    if ($mgOn) {
        $mongosh = Get-ChildItem 'C:\Program Files\mongosh*', "$env:LOCALAPPDATA\Programs\mongosh*" -Recurse -Filter mongosh.exe -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($mongosh) {
            $js = Join-Path $env:TEMP 'mongo.js'; [IO.File]::WriteAllText($js, "db = db.getSiblingDB('solarisprueba'); db.ventas.drop(); db.ventas.insertMany([{agente:'María Pérez', importe: 1520.5, detalle:{canal:'web'}, etiquetas:['a','b']},{agente:'José Núñez', importe: null},{agente:'Ana Gómez', importe: 2210.75, extra: true}]);", (New-Object Text.UTF8Encoding($false)))
            & $mongosh.FullName --quiet --file $js | Out-Null
            $null = Probar-Conector 'mongodb' 'MongoDb' @{ servidor = 'localhost'; puerto = '27017'; baseDatos = 'solarisprueba'; tls = 'no' } @{} 'ventas' @('agente', 'importe', 'detalle', 'extra') 'María Pérez'
        } else { Omitir 'MongoDB' 'el servicio está en marcha pero no hay mongosh para preparar datos' }
    } else { Omitir 'MongoDB' 'el servicio no está instalado o en marcha' }

    # ---------- ODBC ----------
    Write-Host "== ODBC" -ForegroundColor Cyan
    $dsn = Get-OdbcDsn -Name 'Excel Files' -ErrorAction SilentlyContinue
    $r = Api POST '/conexiones/probar' @{ tipo = 'Odbc'; parametros = @{ dsn = 'DSN-que-no-existe' }; secretos = @{} }
    Marca "ODBC: un DSN inexistente falla con mensaje claro" ($r.Json.ok -eq $false -and $r.Json.mensaje.Length -gt 0) $r.Texto
    $inj = Api POST '/conexiones/probar' @{ tipo = 'Odbc'; parametros = @{ dsn = 'x;Driver={otro}' }; secretos = @{} }
    Marca "ODBC: DSN con «;» rechazado (no se puede colar otra cadena)" ($inj.Json.ok -eq $false -and $inj.Json.mensaje -like '*;*')
    Omitir 'ODBC contra BigQuery (BQCOL)' 'este equipo no tiene el driver Simba ni el DSN BQCOL'

    # ---------- BigQuery API ----------
    Write-Host "== BigQuery (API)" -ForegroundColor Cyan
    $bq = Api POST '/conexiones/probar' @{ tipo = 'BigQuery'; parametros = @{ proyecto = 'p' }; secretos = @{ credenciales = '{"type":"authorized_user"}' } }
    Marca "BigQuery: una credencial que no es de cuenta de servicio se rechaza" ($bq.Json.ok -eq $false)
    Omitir 'BigQuery contra un proyecto real' 'no hay credenciales; el conector está implementado pero NO probado'

    # ---------- Seguridad de la API ----------
    Write-Host "== Seguridad de las conexiones" -ForegroundColor Cyan
    try { Invoke-WebRequest "$base/api/conexiones" -UseBasicParsing | Out-Null; Marca "sin sesión → 401" $false } catch { Marca "sin sesión → 401" ($_.Exception.Response.StatusCode.value__ -eq 401) }
    $bd = Join-Path $tmp 'solaris-bi.db'
    $fs = [IO.File]::Open($bd, 'Open', 'Read', 'ReadWrite'); $ms = New-Object IO.MemoryStream; $fs.CopyTo($ms); $fs.Dispose()
    $contenido = [Text.Encoding]::Latin1.GetString($ms.ToArray())
    if ($clave) { Marca "la contraseña de las conexiones NO está en claro en la base de datos" (-not $contenido.Contains($clave)) }
} finally {
    if ($srv -and -not $srv.HasExited) { Stop-Process $srv.Id -Force }
    Get-Process dotnet -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "*SolarisBi*" } | Stop-Process -Force -ErrorAction SilentlyContinue
}
Write-Host ""
Write-Host "Resultado: $ok correctas, $fallos fallos, $omitidos omitidas" -ForegroundColor $(if ($fallos) { 'Red' } else { 'Green' })
exit $(if ($fallos) { 1 } else { 0 })
