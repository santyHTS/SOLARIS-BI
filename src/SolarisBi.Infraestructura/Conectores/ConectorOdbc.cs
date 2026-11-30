using System.Data;
using System.Data.Common;
using System.Data.Odbc;
using System.Diagnostics;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;

namespace SolarisBi.Infraestructura.Conectores;

/// <summary>
/// ODBC genérico: sirve para el DSN BQCOL de BigQuery (Simba) y para cualquier otro origen con driver ODBC.
/// Una consulta ODBC a la vez en todo el proceso (regla heredada de SOLARIS: los drivers ODBC de BigQuery no toleran concurrencia).
/// </summary>
public class ConectorOdbc : IConector
{
    // Un único turno para todo el proceso.
    static readonly SemaphoreSlim Turno = new(1, 1);

    public TipoConexion Tipo => TipoConexion.Odbc;
    public string Nombre => "ODBC (incluye BigQuery por DSN)";
    public string? Limitaciones =>
        "La vista previa lee las primeras filas de «SELECT *». En BigQuery esa consulta factura el escaneo de la tabla: para BigQuery " +
        "es preferible el conector de API, que lee filas sin coste de consulta.";

    public IReadOnlyList<CampoConfiguracion> Campos { get; } = new CampoConfiguracion[]
    {
        new("dsn", "Nombre del DSN (de sistema o de usuario)", Ayuda: "Por ejemplo BQCOL. Alternativa: cadena de conexión completa abajo."),
        new("usuario", "Usuario (opcional)"),
        new("contrasena", "Contraseña (opcional)", "password", Secreto: true),
        new("cadena", "Cadena de conexión completa (opcional)", "password", Secreto: true,
            Ayuda: "Si la rellenas, sustituye al DSN. Se guarda cifrada."),
        new("dialecto", "Dialecto SQL para la vista previa", "seleccion", PorDefecto: "estandar",
            Opciones: new[] { "estandar", "bigquery", "sqlserver" },
            Ayuda: "estandar: LIMIT y \"comillas\"; bigquery: LIMIT y `acentos graves`; sqlserver: TOP y [corchetes]."),
        new("consulta", "Instrucción SQL (opcional)", "area",
            Ayuda: "Solo lectura: una sola instrucción SELECT o WITH, sin comentarios. Si la pones, solo se carga lo que devuelva. " +
                   "En BigQuery elegir columnas y filtrar aquí abarata la lectura."),
    };

    /// <summary>La consulta de la conexión ya validada, o null si no tiene.</summary>
    static string? ConsultaPropia(ConfiguracionConexion c) => ConsultaSql.Validar(c.Param("consulta")) is { Length: > 0 } q ? q : null;

    static void ExigirLaConsulta(ObjetoDatos o)
    {
        if (o.Esquema != "" || o.Nombre != ConsultaSql.NombreObjeto) throw new InvalidOperationException("El objeto indicado no existe en la conexión.");
    }

    static OdbcConnection Crear(ConfiguracionConexion c)
    {
        var cadena = c.Secreto("cadena");
        if (cadena == "")
        {
            var dsn = c.Param("dsn");
            if (dsn == "") throw new InvalidOperationException("Indica el nombre del DSN o una cadena de conexión.");
            if (dsn.Contains(';') || dsn.Contains('=')) throw new InvalidOperationException("El DSN no puede contener «;» ni «=».");
            var opciones = new OdbcConnectionStringBuilder { ["DSN"] = dsn };
            if (c.Param("usuario") != "")
            {
                opciones["UID"] = c.Param("usuario");
                opciones["PWD"] = c.Secreto("contrasena");
            }
            cadena = opciones.ConnectionString;
        }
        return new OdbcConnection(cadena) { ConnectionTimeout = 30 };
    }

    public async Task<ResultadoPrueba> ProbarAsync(ConfiguracionConexion c, CancellationToken ct)
    {
        var reloj = Stopwatch.StartNew();
        await Turno.WaitAsync(ct);
        try
        {
            await using var cn = Crear(c);
            await cn.OpenAsync(ct);
            return new ResultadoPrueba(true, "Conexión correcta.", $"{cn.Driver} {cn.ServerVersion}".Trim(), reloj.ElapsedMilliseconds);
        }
        catch (Exception ex) { return new ResultadoPrueba(false, Redactor.Limpiar(ex.Message, c), null, reloj.ElapsedMilliseconds); }
        finally { Turno.Release(); }
    }

    public async Task<IReadOnlyList<ObjetoDatos>> ListarAsync(ConfiguracionConexion c, CancellationToken ct)
    {
        // Con instrucción SQL, el único «objeto» es ella: no hace falta recorrer las tablas del driver.
        if (ConsultaPropia(c) is not null) return new[] { new ObjetoDatos("", ConsultaSql.NombreObjeto, "consulta") };
        await Turno.WaitAsync(ct);
        try
        {
            await using var cn = Crear(c);
            await cn.OpenAsync(ct);
            var t = cn.GetSchema("Tables");
            var lista = new List<ObjetoDatos>();
            foreach (DataRow f in t.Rows)
            {
                var tipo = Texto(f, "TABLE_TYPE");
                if (tipo.Contains("SYSTEM", StringComparison.OrdinalIgnoreCase)) continue;
                var esquema = Texto(f, "TABLE_SCHEM");
                if (esquema == "") esquema = Texto(f, "TABLE_CAT");
                lista.Add(new ObjetoDatos(esquema, Texto(f, "TABLE_NAME"), tipo.Contains("VIEW", StringComparison.OrdinalIgnoreCase) ? "vista" : "tabla"));
            }
            return lista.OrderBy(o => o.Esquema).ThenBy(o => o.Nombre).ToList();
        }
        finally { Turno.Release(); }
    }

    public async Task<IReadOnlyList<ColumnaInfo>> ColumnasAsync(ConfiguracionConexion c, ObjetoDatos o, CancellationToken ct)
    {
        if (ConsultaPropia(c) is { } q)
        {
            ExigirLaConsulta(o);
            await Turno.WaitAsync(ct);
            try
            {
                await using var cn = Crear(c);
                await cn.OpenAsync(ct);
                return await EsquemaConsultaAsync(cn, q, c.Limites.TiempoSegundos, ct,
                    soloEsquema: c.Param("dialecto") == "bigquery");
            }
            finally { Turno.Release(); }
        }
        await Turno.WaitAsync(ct);
        try
        {
            await using var cn = Crear(c);
            await cn.OpenAsync(ct);
            var u = Ubicar(cn, o);
            return ColumnasDeTabla(cn, o, u);
        }
        finally { Turno.Release(); }
    }

    public async Task<VistaPrevia> VistaPreviaAsync(ConfiguracionConexion c, ObjetoDatos o, int filas, CancellationToken ct)
    {
        filas = Math.Clamp(filas, 1, ConectorAdoNetBase.MaxFilasVistaPrevia);
        await Turno.WaitAsync(ct);
        try
        {
            await using var cn = Crear(c);
            await cn.OpenAsync(ct);
            var q = ConsultaPropia(c);
            if (q is not null) ExigirLaConsulta(o);
            await using var cmd = cn.CreateCommand();
            await PrepararLecturaAsync(c, o, cmd, cn, q, filas + 1, ct);
            await using var r = await cmd.ExecuteReaderAsync(ct);
            return await LectorDatos.LeerAsync(r, filas, ct);
        }
        finally { Turno.Release(); }
    }

    public async Task<LecturaTabla> LeerAsync(ConfiguracionConexion c, ObjetoDatos o, int maxFilas, CancellationToken ct)
    {
        await Turno.WaitAsync(ct); // el turno se mantiene hasta que termina la lectura
        OdbcConnection? cn = null;
        try
        {
            cn = Crear(c);
            await cn.OpenAsync(ct);
            var q = ConsultaPropia(c);
            if (q is not null) ExigirLaConsulta(o);
            var cmd = cn.CreateCommand();
            await PrepararLecturaAsync(c, o, cmd, cn, q, maxFilas + 1, ct);
            var r = await cmd.ExecuteReaderAsync(ct);
            var conexion = cn;
            return LecturaFilas.DeLector(r, maxFilas, async () => { await cmd.DisposeAsync(); await conexion.DisposeAsync(); Turno.Release(); });
        }
        catch
        {
            if (cn is not null) await cn.DisposeAsync();
            Turno.Release();
            throw;
        }
    }

    private static async Task PrepararLecturaAsync(ConfiguracionConexion c, ObjetoDatos o, OdbcCommand cmd,
        OdbcConnection cn, string? consulta, int filas, CancellationToken ct)
    {
        var limites = c.Limites;
        var dialecto = c.Param("dialecto", "estandar");
        var ubicacion = consulta is null ? Ubicar(cn, o) : default;
        cmd.CommandTimeout = limites.TiempoSegundos;
        if (dialecto != "bigquery")
        {
            cmd.CommandText = consulta ?? Consulta(dialecto, o, ubicacion, filas);
            return;
        }

        ExigirPeriodo(limites);
        var columnas = consulta is null ? ColumnasDeTabla(cn, o, ubicacion)
            : await EsquemaConsultaAsync(cn, consulta, limites.TiempoSegundos, ct);
        cmd.CommandText = ConsultaBigQueryAcotada(o, ubicacion, consulta, limites, filas, columnas);
        var hoy = DateOnly.FromDateTime(DateTime.UtcNow);
        var dias = limites.DiasPeriodo!.Value;
        cmd.Parameters.Add("desde", OdbcType.Date).Value = hoy.AddDays(1 - dias).ToDateTime(TimeOnly.MinValue);
        cmd.Parameters.Add("fin", OdbcType.Date).Value = hoy.AddDays(1).ToDateTime(TimeOnly.MinValue);
    }

    private static async Task<IReadOnlyList<ColumnaInfo>> EsquemaConsultaAsync(OdbcConnection cn, string consulta,
        int segundos, CancellationToken ct, bool soloEsquema = true)
    {
        await using var cmd = cn.CreateCommand();
        cmd.CommandText = consulta;
        cmd.CommandTimeout = segundos;
        await using var r = await cmd.ExecuteReaderAsync(soloEsquema ? CommandBehavior.SchemaOnly : CommandBehavior.Default, ct);
        var columnas = Enumerable.Range(0, r.FieldCount)
            .Select(i => new ColumnaInfo(r.GetName(i), r.GetDataTypeName(i), true)).ToArray();
        if (!soloEsquema)
        {
            try { cmd.Cancel(); } catch (OdbcException) { /* el controlador ya terminó */ }
        }
        return columnas;
    }

    private static List<ColumnaInfo> ColumnasDeTabla(OdbcConnection cn, ObjetoDatos o, Ubicacion u)
    {
        var cols = Columnas(cn.GetSchema("Columns", new[] { u.Catalogo, u.ConEsquema ? o.Esquema : null, o.Nombre, null }), o);
        return cols.Count > 0 ? cols : Columnas(cn.GetSchema("Columns"), o);
    }

    private static void ExigirPeriodo(LimitesConsulta limites)
    {
        if (limites.CampoPeriodo is null || limites.DiasPeriodo is null || limites.Validar() is not null)
            throw new InvalidOperationException("Configura un periodo para leer BigQuery por ODBC. El DSN no estima un presupuesto de bytes.");
    }

    public static string ConsultaBigQueryAcotada(ObjetoDatos objeto, Ubicacion ubicacion, string? sql,
        LimitesConsulta limites, int filas, IReadOnlyList<ColumnaInfo> columnas)
    {
        ExigirPeriodo(limites);
        if (columnas.Count == 0) throw new InvalidOperationException("ODBC no devolvió el esquema de las columnas de BigQuery.");
        var campo = limites.CampoPeriodo!;
        var columnaPeriodo = BuscarColumna(campo);
        var tipo = columnaPeriodo?.TipoDato.ToUpperInvariant();
        if (tipo is null && sql is null && campo == "_PARTITIONDATE") tipo = "DATE";
        if (tipo is not ("DATE" or "DATETIME" or "TIMESTAMP"))
            throw new InvalidOperationException("La columna de periodo de BigQuery debe ser DATE, DATETIME o TIMESTAMP.");

        string Q(string n) => Entrecomillar("bigquery", n);
        ColumnaInfo? BuscarColumna(string n) =>
            columnas.FirstOrDefault(c => c.Nombre.Equals(n, StringComparison.OrdinalIgnoreCase));
        var seleccion = objeto.ColumnasSolicitadas is { Count: > 0 } pedidas
            ? pedidas.Select(n => BuscarColumna(n) ?? throw new InvalidOperationException($"La columna «{n}» no existe en el origen."))
            : columnas;
        var proyeccion = string.Join(", ", seleccion.Select(c => Q(c.Nombre)).Distinct(StringComparer.Ordinal));
        var fecha = Q(columnaPeriodo?.Nombre ?? campo);
        var parametro = tipo == "DATE" ? "CAST(? AS DATE)" : tipo + "(CAST(? AS DATE))";
        var partes = new[] { ubicacion.ConEsquema ? ubicacion.Catalogo : null, objeto.Esquema, objeto.Nombre };
        var origen = sql is null
            ? string.Join(".", partes.Where(p => !string.IsNullOrEmpty(p)).Select(p => Q(p!)))
            : $"({ConsultaSql.Validar(sql)}) AS datos";
        return $"SELECT {proyeccion} FROM {origen} WHERE {fecha} >= {parametro} AND {fecha} < {parametro}" +
            $" LIMIT {Math.Clamp(filas, 1, limites.FilasMaximas + 1)}";
    }

    /// <summary>Dónde está la tabla según el driver. Catalogo: el del driver (en BigQuery, el proyecto); ConEsquema: si el driver da esquema.</summary>
    public readonly record struct Ubicacion(string? Catalogo, bool ConEsquema);

    /// <summary>
    /// El objeto tiene que estar en lo que lista el driver (lista blanca: así no hay nombres inventados).
    /// Primero se pregunta solo por ese nombre; si el driver no admite el filtro, se mira la lista entera.
    /// </summary>
    static Ubicacion Ubicar(OdbcConnection cn, ObjetoDatos o) =>
        Buscar(cn.GetSchema("Tables", new[] { null, null, o.Nombre, null }), o)
        ?? Buscar(cn.GetSchema("Tables"), o)
        ?? throw new InvalidOperationException("El objeto indicado no existe en la conexión.");

    static Ubicacion? Buscar(DataTable t, ObjetoDatos o)
    {
        foreach (DataRow f in t.Rows)
        {
            if (Texto(f, "TABLE_NAME") != o.Nombre) continue;
            var cat = Texto(f, "TABLE_CAT");
            var esq = Texto(f, "TABLE_SCHEM");
            if (esq != "" ? esq == o.Esquema : cat == o.Esquema)
                return new Ubicacion(cat == "" ? null : cat, esq != "");
        }
        return null;
    }

    static List<ColumnaInfo> Columnas(DataTable t, ObjetoDatos o)
    {
        var cols = new List<ColumnaInfo>();
        foreach (DataRow f in t.Rows)
        {
            var esq = Texto(f, "TABLE_SCHEM"); if (esq == "") esq = Texto(f, "TABLE_CAT");
            if (esq != o.Esquema || Texto(f, "TABLE_NAME") != o.Nombre) continue;
            cols.Add(new ColumnaInfo(Texto(f, "COLUMN_NAME"), Texto(f, "TYPE_NAME"), Texto(f, "NULLABLE") != "0"));
        }
        return cols;
    }

    /// <summary>Entrecomilla un identificador según el dialecto. En BigQuery el carácter de escape es la barra invertida.</summary>
    public static string Entrecomillar(string dialecto, string x) => dialecto switch
    {
        "bigquery" => "`" + x.Replace("\\", "\\\\").Replace("`", "\\`") + "`",
        "sqlserver" => "[" + x.Replace("]", "]]") + "]",
        _ => "\"" + x.Replace("\"", "\"\"") + "\"",
    };

    /// <summary>
    /// SELECT de las primeras filas. En BigQuery se antepone el proyecto que da el driver: sin él, la consulta iría
    /// al proyecto por defecto del DSN aunque la tabla sea de otro.
    /// </summary>
    public static string Consulta(string dialecto, ObjetoDatos o, Ubicacion u, int filas)
    {
        string Q(string x) => Entrecomillar(dialecto, x);
        var nombre = o.Esquema == "" ? Q(o.Nombre) : $"{Q(o.Esquema)}.{Q(o.Nombre)}";
        if (dialecto == "bigquery" && u.ConEsquema && u.Catalogo is { } proyecto) nombre = $"{Q(proyecto)}.{nombre}";
        return dialecto == "sqlserver" ? $"SELECT TOP ({filas}) * FROM {nombre}" : $"SELECT * FROM {nombre} LIMIT {filas}";
    }

    static string Texto(DataRow f, string col) =>
        f.Table.Columns.Contains(col) && f[col] is not DBNull ? Convert.ToString(f[col]) ?? "" : "";
}
