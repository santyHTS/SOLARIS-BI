using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using DuckDB.NET.Data;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Aplicacion.Motor;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Infraestructura.Motor.Expresiones;

namespace SolarisBi.Infraestructura.Motor;

public class OpcionesMotor
{
    public int MemoriaMaxMB { get; set; } = 2048;
    public int Hilos { get; set; } = 0;
    public int MaxFilasPorTabla { get; set; } = 5_000_000;
    public int TopeTablaSegundos { get; set; } = 300;
    public int MaxEntradasCache { get; set; } = 300;
    /// <summary>Al arrancar, actualiza los modelos para que la primera consulta no espere (regla heredada de SOLARIS).</summary>
    public bool PrecargaAlArrancar { get; set; } = true;
}

public sealed record RelacionSugerida(string DesdeTabla, string DesdeColumna, string HaciaTabla, string HaciaColumna, string Cardinalidad, long Huerfanas);

public interface IResolvedorOrigenes
{
    Task<(IConector Conector, ConfiguracionConexion Config)> ObtenerAsync(int conexionId, CancellationToken ct);
}

public class InformeCarga
{
    public List<EstadoTabla> Tablas { get; set; } = new();
    public List<EstadoRelacion> Relaciones { get; set; } = new();
    public long Milisegundos { get; set; }
    public DateTime Cargado { get; set; }
}

public sealed record VistaPreviaPasos(List<ColumnaCatalogo> Columnas, List<object?[]> Filas, long TotalMuestra);

/// <summary>
/// Motor de datos: DuckDB en memoria. Una conexión carga y otra consulta, así que una actualización no frena las consultas.
/// Cada carga crea un esquema nuevo («m{modelo}_g{n}»); al terminar se cambia el vigente y se borra el anterior (nunca se ve un modelo a medias).
/// </summary>
public sealed class MotorDatos : IDisposable
{
    readonly OpcionesMotor _op;
    readonly DuckDBConnection _baseCn, _cargaCn, _consultaCn;
    readonly SemaphoreSlim _cargaLock = new(1, 1), _consultaLock = new(1, 1);
    readonly ConcurrentDictionary<int, EstadoModelo> _estados = new();
    int _generacion;

    // Caché de resultados: se invalida sola porque la clave incluye la generación de la carga y un hash de la definición.
    readonly object _cacheLock = new();
    readonly Dictionary<string, ResultadoConsulta> _cache = new();
    readonly Queue<string> _ordenCache = new();

    public MotorDatos(OpcionesMotor? opciones = null)
    {
        _op = opciones ?? new OpcionesMotor();
        _baseCn = new DuckDBConnection("Data Source=:memory:"); _baseCn.Open();
        _cargaCn = _baseCn.Duplicate(); if (_cargaCn.State != System.Data.ConnectionState.Open) _cargaCn.Open();
        _consultaCn = _baseCn.Duplicate(); if (_consultaCn.State != System.Data.ConnectionState.Open) _consultaCn.Open();
        Ejecutar(_baseCn, $"SET memory_limit='{Math.Max(256, _op.MemoriaMaxMB)}MB'");
        if (_op.Hilos > 0) Ejecutar(_baseCn, $"SET threads={_op.Hilos}");
        // Defensa en profundidad: las consultas nunca generan SQL propio, pero el motor tampoco podría leer ficheros.
        Ejecutar(_baseCn, "SET autoinstall_known_extensions=false");
        Ejecutar(_baseCn, "SET autoload_known_extensions=false");
        Ejecutar(_baseCn, "SET enable_external_access=false");
    }

    public void Dispose() { _consultaCn.Dispose(); _cargaCn.Dispose(); _baseCn.Dispose(); }

    static string Q(string s) => CompiladorFila.Ident(s);

    // ---------- utilidades de bajo nivel ----------
    static void Ejecutar(DuckDBConnection cn, string sql, IEnumerable<object>? ps = null)
    {
        using var cmd = cn.CreateCommand();
        cmd.CommandText = sql;
        if (ps is not null) foreach (var p in ps) cmd.Parameters.Add(new DuckDBParameter(p));
        cmd.ExecuteNonQuery();
    }

    static List<(string, string)> Describir(DuckDBConnection cn, string sql)
    {
        using var cmd = cn.CreateCommand();
        cmd.CommandText = "DESCRIBE " + sql;
        using var r = cmd.ExecuteReader();
        var l = new List<(string, string)>();
        while (r.Read()) l.Add((r.GetString(0), r.GetString(1)));
        return l;
    }

    static long Contar(DuckDBConnection cn, string tablaSql)
    {
        using var cmd = cn.CreateCommand();
        cmd.CommandText = $"SELECT count(*) FROM {tablaSql}";
        return Convert.ToInt64(cmd.ExecuteScalar());
    }

    public EstadoModelo? Estado(int modeloId) => _estados.TryGetValue(modeloId, out var e) ? e : null;

    // =====================================================================
    // Carga
    // =====================================================================
    sealed class Contexto : IContextoPasos
    {
        readonly DuckDBConnection _cn; readonly string _esq; readonly HashSet<string> _hechas;
        public Contexto(DuckDBConnection cn, string esq, HashSet<string> hechas) { _cn = cn; _esq = esq; _hechas = hechas; }
        public List<(string Nombre, string Tipo)> Describir(string sql)
        {
            try { return MotorDatos.Describir(_cn, sql); }
            catch (DuckDBException e) { throw new ErrorModelo("El paso no es válido: " + Limpio(e.Message)); }
        }
        public string RefTabla(string nombre)
        {
            var t = _hechas.FirstOrDefault(x => x.Equals(nombre, StringComparison.OrdinalIgnoreCase))
                    ?? throw new ErrorModelo($"La tabla «{nombre}» no existe en el modelo o depende de esta (ciclo).");
            return $"{Q(_esq)}.{Q(t)}";
        }
    }

    static string Limpio(string m)
    {
        m = m.Replace("\r", " ").Replace("\n", " ");
        return m.Length > 400 ? m[..400] + "…" : m;
    }

    public static string ValidarNombreTabla(string n)
    {
        n = (n ?? "").Trim();
        if (n.Length is < 1 or > 64) throw new ErrorModelo("El nombre de una tabla necesita entre 1 y 64 caracteres.");
        if (n.Any(c => char.IsControl(c) || c is '[' or ']' or '\'' or '"' or '\\')) throw new ErrorModelo($"El nombre de tabla «{n}» contiene caracteres no permitidos ([ ] ' \" \\).");
        return n;
    }

    public async Task<InformeCarga> CargarAsync(int modeloId, DefinicionModelo def, IResolvedorOrigenes origenes, CancellationToken ct, int espacio = SolarisBi.Dominio.Espacio.General)
    {
        var reloj = Stopwatch.StartNew();
        await _cargaLock.WaitAsync(ct);
        var gen = Interlocked.Increment(ref _generacion);
        var esq = $"m{modeloId}_g{gen}";
        try
        {
            // Validación previa (nombres únicos, dependencias, orden)
            var nombres = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var t in def.Tablas) if (!nombres.Add(ValidarNombreTabla(t.Nombre))) throw new ErrorModelo($"La tabla «{t.Nombre}» está repetida.");
            if (def.Tablas.Count == 0) throw new ErrorModelo("El modelo no tiene tablas.");
            var orden = OrdenDeCarga(def);

            await Task.Run(() => Ejecutar(_cargaCn, $"CREATE SCHEMA {Q(esq)}"), ct);
            var estado = new EstadoModelo
            {
                ModeloId = modeloId, EspacioId = espacio, Esquema = esq, Generacion = gen, Cargado = DateTime.UtcNow,
                Origenes = def.Tablas.Where(t => t.Origen != null).Select(t => t.Origen!.ConexionId).Distinct().ToArray()
            };
            var hechas = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var ctx = new Contexto(_cargaCn, esq, hechas);
            var crudas = new Dictionary<string, (string Tabla, EstadoTabla Info)>(StringComparer.OrdinalIgnoreCase);

            // 1) Lectura de los orígenes
            foreach (var t in def.Tablas.Where(t => t.Origen is not null))
            {
                ct.ThrowIfCancellationRequested();
                var info = new EstadoTabla { Nombre = t.Nombre };
                var raw = $"raw_{crudas.Count}";
                var (con, cfg) = await origenes.ObtenerAsync(t.Origen!.ConexionId, ct);
                await ConReintentos($"cargar «{t.Nombre}»", cfg, ct, async tk =>
                {
                    using var lim = CancellationTokenSource.CreateLinkedTokenSource(tk);
                    lim.CancelAfter(TimeSpan.FromSeconds(_op.TopeTablaSegundos));
                    var sw = Stopwatch.StartNew();
                    var r = await CargarCrudaAsync(esq, raw, con, cfg, t.ObjetoDeLectura(), lim.Token);
                    info.Filas = r.Filas; info.Truncada = r.Truncada; info.Avisos = r.Avisos; info.Milisegundos = sw.ElapsedMilliseconds;
                });
                crudas[t.Nombre] = (raw, info);
            }

            // 2) Transformaciones y tablas calendario, en orden de dependencias
            foreach (var nombre in orden)
            {
                ct.ThrowIfCancellationRequested();
                var t = def.Tablas.First(x => x.Nombre.Equals(nombre, StringComparison.OrdinalIgnoreCase));
                var sw = Stopwatch.StartNew();
                string origenSql;
                EstadoTabla info;
                if (t.Origen is not null)
                {
                    var (raw, i) = crudas[t.Nombre]; info = i;
                    origenSql = $"SELECT * FROM {Q(esq)}.{Q(raw)}";
                }
                else if (t.Calendario is not null)
                {
                    info = new EstadoTabla { Nombre = t.Nombre };
                    hechas.Add(t.Calendario.Tabla); // ya cargada por el orden
                    origenSql = SqlCalendario(esq, t.Calendario, hechas);
                }
                else throw new ErrorModelo($"La tabla «{t.Nombre}» no tiene origen ni es un calendario.");

                ResultadoPasos res;
                try { res = await Task.Run(() => CompiladorPasos.Compilar(origenSql, t.Pasos, ctx), ct); }
                catch (ErrorModelo e) { throw new ErrorModelo($"Tabla «{t.Nombre}»: {e.Message}"); }
                try { await Task.Run(() => Ejecutar(_cargaCn, $"CREATE TABLE {Q(esq)}.{Q(t.Nombre)} AS {res.Sql}"), ct); }
                catch (DuckDBException e) { throw new ErrorModelo($"Tabla «{t.Nombre}»: no se pudo aplicar las transformaciones: {Limpio(e.Message)}"); }
                hechas.Add(t.Nombre);
                info.Columnas = res.Columnas.Select(c => new ColumnaCatalogo(c.Nombre, c.Tipo)).ToList();
                info.Filas = Contar(_cargaCn, $"{Q(esq)}.{Q(t.Nombre)}");
                info.Milisegundos += sw.ElapsedMilliseconds;
                estado.Tablas[t.Nombre] = info;
            }
            foreach (var (raw, _) in crudas.Values) Ejecutar(_cargaCn, $"DROP TABLE IF EXISTS {Q(esq)}.{Q(raw)}");

            // 3) Relaciones
            estado.Relaciones = ValidarRelaciones(def, estado);

            // 4) Se cambia el esquema vigente y se borra el anterior
            EstadoModelo? anterior = null;
            await _consultaLock.WaitAsync(ct);
            try
            {
                _estados.TryGetValue(modeloId, out anterior);
                _estados[modeloId] = estado;
                if (anterior is not null) Ejecutar(_consultaCn, $"DROP SCHEMA IF EXISTS {Q(anterior.Esquema)} CASCADE");
            }
            finally { _consultaLock.Release(); }

            return new InformeCarga
            {
                Tablas = estado.Tablas.Values.ToList(), Relaciones = estado.Relaciones,
                Milisegundos = reloj.ElapsedMilliseconds, Cargado = estado.Cargado
            };
        }
        catch
        {
            try { Ejecutar(_cargaCn, $"DROP SCHEMA IF EXISTS {Q(esq)} CASCADE"); } catch { /* ya no existe */ }
            throw;
        }
        finally { _cargaLock.Release(); }
    }

    static async Task ConReintentos(string que, ConfiguracionConexion cfg, CancellationToken ct, Func<CancellationToken, Task> accion)
    {
        var esperas = new[] { 2, 5 };
        for (int intento = 0; ; intento++)
        {
            try { await accion(ct); return; }
            catch (ErrorModelo) { throw; }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
            catch (Exception) when (intento < esperas.Length)
            {
                await Task.Delay(TimeSpan.FromSeconds(esperas[intento]), ct);
            }
            catch (Exception e)
            {
                // El mensaje se guarda en el historial y se enseña: sin secretos.
                throw new ErrorModelo($"No se pudo {que} tras 3 intentos: {Limpio(Conectores.Redactor.Limpiar(e.Message, cfg))}");
            }
        }
    }

    /// <summary>Orden en que se crean las tablas finales: primero las que no dependen de otras (combinar, anexar, calendario).</summary>
    static List<string> OrdenDeCarga(DefinicionModelo def)
    {
        var deps = def.Tablas.ToDictionary(t => t.Nombre,
            t => t.Pasos.Where(p => p.Tipo is "combinar" or "anexar" && !string.IsNullOrWhiteSpace(p.Tabla)).Select(p => p.Tabla!)
                .Concat(t.Calendario is null ? Array.Empty<string>() : new[] { t.Calendario.Tabla }).ToList(),
            StringComparer.OrdinalIgnoreCase);
        var orden = new List<string>(); var estado = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        void Visitar(string n, Stack<string> pila)
        {
            if (!deps.ContainsKey(n)) throw new ErrorModelo($"La tabla «{n}» no existe en el modelo (la usa «{pila.Peek()}»).");
            if (estado.TryGetValue(n, out var s)) { if (s == 1) throw new ErrorModelo($"Dependencia circular entre tablas: {string.Join(" → ", pila.Reverse().Append(n))}."); return; }
            estado[n] = 1; pila.Push(n);
            foreach (var d in deps[n]) Visitar(d, pila);
            pila.Pop(); estado[n] = 2; orden.Add(deps.Keys.First(k => k.Equals(n, StringComparison.OrdinalIgnoreCase)));
        }
        foreach (var t in def.Tablas) Visitar(t.Nombre, new Stack<string>());
        return orden;
    }

    string SqlCalendario(string esq, OrigenCalendario c, HashSet<string> hechas)
    {
        var tabla = hechas.FirstOrDefault(x => x.Equals(c.Tabla, StringComparison.OrdinalIgnoreCase))
                    ?? throw new ErrorModelo($"El calendario se basa en la tabla «{c.Tabla}», que no existe.");
        var cols = Describir(_cargaCn, $"SELECT * FROM {Q(esq)}.{Q(tabla)}");
        var col = cols.FirstOrDefault(x => x.Item1.Equals(c.Columna, StringComparison.OrdinalIgnoreCase)).Item1
                  ?? throw new ErrorModelo($"El calendario se basa en la columna «{c.Columna}», que no existe en «{tabla}».");
        DateTime? min, max;
        using (var cmd = _cargaCn.CreateCommand())
        {
            cmd.CommandText = $"SELECT min(CAST({Q(col)} AS DATE)), max(CAST({Q(col)} AS DATE)) FROM {Q(esq)}.{Q(tabla)}";
            using var r = cmd.ExecuteReader();
            r.Read();
            min = r.IsDBNull(0) ? null : Fecha(r.GetValue(0)); max = r.IsDBNull(1) ? null : Fecha(r.GetValue(1));
        }
        if (min is null || max is null) throw new ErrorModelo($"La columna «{tabla}[{col}]» no tiene fechas para construir el calendario.");
        if ((max.Value - min.Value).TotalDays > 36_500) throw new ErrorModelo("El calendario superaría los 100 años; revise las fechas de origen.");
        return $@"SELECT CAST(d AS DATE) AS ""Fecha"", year(d) AS ""Año"", quarter(d) AS ""Trimestre"", month(d) AS ""Mes"",
            monthname(d) AS ""NombreMes"", week(d) AS ""Semana"", isodow(d) AS ""DíaSemana"", strftime(d, '%Y-%m') AS ""AñoMes""
            FROM generate_series(TIMESTAMP '{min.Value:yyyy-MM-dd} 00:00:00', TIMESTAMP '{max.Value:yyyy-MM-dd} 00:00:00', INTERVAL 1 DAY) AS g(d)";
    }

    static DateTime Fecha(object v) => v switch { DateTime d => d, DateOnly d => d.ToDateTime(TimeOnly.MinValue), _ => DateTime.Parse(v.ToString()!, CultureInfo.InvariantCulture) };

    // ---------- Lectura de un origen a una tabla de DuckDB ----------
    static string TipoDuck(Type? t) => t switch
    {
        null => "",
        _ when t == typeof(long) => "BIGINT",
        _ when t == typeof(double) || t == typeof(decimal) => "DOUBLE",
        _ when t == typeof(bool) => "BOOLEAN",
        _ when t == typeof(DateTime) => "TIMESTAMP",
        _ => "VARCHAR"
    };

    static string InferirTipo(IEnumerable<object?> muestra)
    {
        bool hayLong = false, hayDouble = false, hayBool = false, hayFecha = false, hayOtro = false, alguno = false;
        foreach (var v in muestra)
        {
            if (v is null) continue;
            alguno = true;
            switch (v) { case long: hayLong = true; break; case double or decimal: hayDouble = true; break; case bool: hayBool = true; break; case DateTime: hayFecha = true; break; default: hayOtro = true; break; }
        }
        if (!alguno || hayOtro) return "VARCHAR";
        if (hayBool && !hayLong && !hayDouble && !hayFecha) return "BOOLEAN";
        if (hayFecha && !hayLong && !hayDouble && !hayBool) return "TIMESTAMP";
        if ((hayLong || hayDouble) && !hayBool && !hayFecha) return hayDouble ? "DOUBLE" : "BIGINT";
        return "VARCHAR";
    }

    static List<string> NombresUnicos(IEnumerable<string> orig)
    {
        var res = new List<string>(); var vistos = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        int i = 0;
        foreach (var o in orig)
        {
            i++;
            var n = string.IsNullOrWhiteSpace(o) ? $"Columna{i}" : o.Trim();
            var b = n; int k = 2;
            while (!vistos.Add(n)) n = $"{b}_{k++}";
            res.Add(n);
        }
        return res;
    }

    async Task<(long Filas, bool Truncada, List<string> Avisos)> CargarCrudaAsync(
        string esq, string tabla, IConector conector, ConfiguracionConexion cfg, ObjetoDatos obj, CancellationToken ct)
    {
        int max = Math.Min(_op.MaxFilasPorTabla, cfg.Limites.FilasMaximas);
        await using var lectura = await Conectores.TiempoOrigen.LeerAsync(conector, cfg, obj, max, ct);
        var nombres = NombresUnicos(lectura.Columnas.Select(c => c.Nombre));
        if (nombres.Count == 0) throw new ErrorModelo($"El origen «{obj.Nombre}» no tiene columnas.");
        var tipos = lectura.Columnas.Select(c => TipoDuck(c.Tipo)).ToArray();

        await using var en = lectura.Filas.GetAsyncEnumerator(ct);
        var buffer = new List<object?[]>();
        bool fin = false;
        // Si algún tipo no viene declarado se infiere con una muestra de las primeras 1000 filas.
        if (tipos.Any(t => t == ""))
        {
            while (buffer.Count < 1000) { if (!await en.MoveNextAsync()) { fin = true; break; } buffer.Add(en.Current); }
            for (int i = 0; i < tipos.Length; i++) if (tipos[i] == "") tipos[i] = InferirTipo(buffer.Select(f => f[i]));
        }
        var ddl = string.Join(", ", nombres.Select((n, i) => $"{Q(n)} {tipos[i]}"));
        await Task.Run(() => Ejecutar(_cargaCn, $"CREATE TABLE {Q(esq)}.{Q(tabla)} ({ddl})"), ct);

        long filas = 0; long fallos = 0; bool truncada = false;
        using (var ap = _cargaCn.CreateAppender(esq, tabla))
        {
            void Anexar(object?[] f)
            {
                var row = ap.CreateRow();
                for (int i = 0; i < tipos.Length; i++) Valores.Anexar(row, tipos[i], i < f.Length ? f[i] : null, ref fallos);
                row.EndRow();
            }
            foreach (var f in buffer) { if (filas >= max) { truncada = true; break; } Anexar(f); filas++; }
            while (!fin && !truncada)
            {
                if (!await en.MoveNextAsync()) break;
                if (filas >= max) { truncada = true; break; }
                Anexar(en.Current); filas++;
            }
            ap.Close();
        }
        var avisos = new List<string>();
        if (truncada) avisos.Add($"Se cargaron solo las primeras {max:N0} filas (límite efectivo de la conexión y el motor).");
        if (fallos > 0) avisos.Add($"{fallos:N0} valores no coincidían con el tipo detectado y se cargaron vacíos. Revise el tipo en los pasos de la tabla.");
        return (filas, truncada, avisos);
    }

    // ---------- Relaciones ----------
    List<EstadoRelacion> ValidarRelaciones(DefinicionModelo def, EstadoModelo estado)
    {
        var lista = new List<EstadoRelacion>();
        foreach (var r in def.Relaciones)
        {
            var e = new EstadoRelacion();
            lista.Add(e);
            try
            {
                if (r.Cardinalidad is not ("muchos-uno" or "uno-uno"))
                    throw new ErrorModelo("Las relaciones muchos-a-muchos no se admiten en esta versión: use una tabla puente.");
                if (r.Direccion is not ("simple" or "doble")) throw new ErrorModelo("La dirección debe ser «simple» o «doble».");
                if (!estado.Tablas.TryGetValue(r.DesdeTabla, out var td)) throw new ErrorModelo($"La tabla «{r.DesdeTabla}» no existe.");
                if (!estado.Tablas.TryGetValue(r.HaciaTabla, out var th)) throw new ErrorModelo($"La tabla «{r.HaciaTabla}» no existe.");
                var cd = td.Columnas.FirstOrDefault(c => c.Nombre.Equals(r.DesdeColumna, StringComparison.OrdinalIgnoreCase)) ?? throw new ErrorModelo($"La columna «{r.DesdeColumna}» no existe en «{td.Nombre}».");
                var ch = th.Columnas.FirstOrDefault(c => c.Nombre.Equals(r.HaciaColumna, StringComparison.OrdinalIgnoreCase)) ?? throw new ErrorModelo($"La columna «{r.HaciaColumna}» no existe en «{th.Nombre}».");
                bool Num(string t) => t.StartsWith("BIGINT") || t.StartsWith("INTEGER") || t.StartsWith("DOUBLE") || t.StartsWith("DECIMAL") || t.StartsWith("HUGEINT");
                bool Fec(string t) => t.StartsWith("DATE") || t.StartsWith("TIMESTAMP");
                if (!(cd.Tipo == ch.Tipo || (Num(cd.Tipo) && Num(ch.Tipo)) || (Fec(cd.Tipo) && Fec(ch.Tipo))))
                    throw new ErrorModelo($"Los tipos no son compatibles ({td.Nombre}[{cd.Nombre}] es {cd.Tipo} y {th.Nombre}[{ch.Nombre}] es {ch.Tipo}). Convierta uno con el paso «tipo».");

                long Dup(string tabla, string col)
                {
                    using var cmd = _cargaCn.CreateCommand();
                    cmd.CommandText = $"SELECT count({Q(col)}) - count(DISTINCT {Q(col)}) FROM {Q(estado.Esquema)}.{Q(tabla)}";
                    return Convert.ToInt64(cmd.ExecuteScalar());
                }
                var dup = Dup(th.Nombre, ch.Nombre);
                if (dup > 0) throw new ErrorModelo($"«{th.Nombre}[{ch.Nombre}]» tiene {dup:N0} valores repetidos: en una relación «uno» cada valor debe aparecer una sola vez, o los totales se multiplicarían.");
                if (r.Cardinalidad == "uno-uno")
                {
                    var dup2 = Dup(td.Nombre, cd.Nombre);
                    if (dup2 > 0) throw new ErrorModelo($"«{td.Nombre}[{cd.Nombre}]» tiene {dup2:N0} valores repetidos y la relación es uno-a-uno.");
                }
                using (var cmd = _cargaCn.CreateCommand())
                {
                    cmd.CommandText = $"SELECT count(*) FROM {Q(estado.Esquema)}.{Q(td.Nombre)} f WHERE f.{Q(cd.Nombre)} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM {Q(estado.Esquema)}.{Q(th.Nombre)} d WHERE d.{Q(ch.Nombre)} = f.{Q(cd.Nombre)})";
                    e.Huerfanas = Convert.ToInt64(cmd.ExecuteScalar());
                }
                e.Mensaje = e.Huerfanas > 0 ? $"{e.Huerfanas:N0} filas de «{td.Nombre}» no tienen correspondencia en «{th.Nombre}»." : "";
            }
            catch (ErrorModelo ex) { e.Valida = false; e.Mensaje = ex.Message; }
            catch (DuckDBException ex) { e.Valida = false; e.Mensaje = Limpio(ex.Message); }
        }
        return lista;
    }

    // =====================================================================
    // Consultas
    // =====================================================================
    static string HashDef(DefinicionModelo def)
    {
        var json = JsonSerializer.Serialize(def);
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(json)))[..16];
    }

    public async Task<ResultadoConsulta> ConsultarAsync(int modeloId, DefinicionModelo def, ConsultaModelo q,
        bool depurar, CancellationToken ct, FilasEfectivas? filas = null)
    {
        var reloj = Stopwatch.StartNew();
        await _consultaLock.WaitAsync(ct);
        try
        {
            var estado = Estado(modeloId) ?? throw new ErrorModelo("El modelo todavía no tiene datos cargados. Actualícelo primero.");
            var seguridad = filas is null ? null : FiltrosSeguridadFilas.Crear(estado, def, filas, filas.UsuarioId);
            var clave = $"{modeloId}:{estado.Generacion}:{HashDef(def)}:{seguridad?.Huella}:{depurar}:{JsonSerializer.Serialize(q)}";
            lock (_cacheLock)
                if (_cache.TryGetValue(clave, out var hit)) return new ResultadoConsulta
                {
                    Columnas = hit.Columnas, Filas = hit.Filas, Truncado = hit.Truncado, Total = hit.Total,
                    Milisegundos = 0, DeCache = true, Sql = hit.Sql
                };

            var res = await Task.Run(() => UsarVistas(estado, seguridad, tablas =>
            {
                var constructor = new ConstructorConsultas(def, tablas);
                var plan = constructor.Construir(q);
                var resultado = new ResultadoConsulta { Columnas = plan.Columnas, Sql = depurar && seguridad is null ? plan.Sql : null };
                var datos = Leer(_consultaCn, plan);
                if (datos.Count > plan.Limite)
                {
                    resultado.Truncado = true;
                    datos.RemoveRange(plan.Limite, datos.Count - plan.Limite);
                }
                resultado.Filas = datos;
                if (q.TotalGeneral && plan.NumDimensiones > 0)
                {
                    var qt = new ConsultaModelo { Medidas = q.Medidas, Filtros = q.Filtros, Limite = 1 };
                    var total = Leer(_consultaCn, new ConstructorConsultas(def, tablas).Construir(qt)).FirstOrDefault();
                    if (total is not null)
                    {
                        var fila = new object?[plan.Columnas.Count];
                        fila[0] = "Total";
                        for (var j = 0; j < plan.NumMedidas; j++) fila[plan.NumDimensiones + j] = total[j];
                        resultado.Total = fila;
                    }
                }
                return resultado;
            }), ct);
            res.Milisegundos = reloj.ElapsedMilliseconds;
            lock (_cacheLock)
            {
                if (_cache.TryAdd(clave, res)) _ordenCache.Enqueue(clave);
                while (_ordenCache.Count > _op.MaxEntradasCache) _cache.Remove(_ordenCache.Dequeue());
            }
            return res;
        }
        catch (DuckDBException e) when (filas is null)
        { throw new ErrorModelo("No se pudo calcular la consulta: " + Limpio(e.Message)); }
        catch (DuckDBException) { throw new ErrorModelo("No se pudo aplicar la seguridad por filas."); }
        finally { _consultaLock.Release(); }
    }

    private T UsarVistas<T>(EstadoModelo estado, FiltrosSeguridadFilas.Plan? plan, Func<EstadoModelo, T> leer)
    {
        if (plan is null) return leer(estado);
        var esquema = "filas_" + Guid.NewGuid().ToString("N");
        Ejecutar(_consultaCn, $"CREATE SCHEMA {Q(esquema)}");
        try
        {
            foreach (var (tabla, consulta) in plan.Vistas)
                Ejecutar(_consultaCn, $"CREATE VIEW {Q(esquema)}.{Q(tabla)} AS {consulta}");
            return leer(new EstadoModelo
            {
                ModeloId = estado.ModeloId, EspacioId = estado.EspacioId, Origenes = estado.Origenes, Esquema = esquema, Generacion = estado.Generacion, Cargado = estado.Cargado,
                Tablas = estado.Tablas, Relaciones = estado.Relaciones
            });
        }
        finally { Ejecutar(_consultaCn, $"DROP SCHEMA {Q(esquema)} CASCADE"); }
    }

    internal async Task ValidarReglaFilasAsync(int modelo, string tabla, string expresion, CancellationToken ct)
    {
        await _consultaLock.WaitAsync(ct);
        try
        {
            var estado = Estado(modelo);
            if (estado is null || !estado.Tablas.TryGetValue(tabla, out var datos))
                throw new ErrorModelo("Carga la tabla antes de definir su regla por filas.");
            var sql = FiltrosSeguridadFilas.Compilar(expresion, datos, new("", new Dictionary<string, string>(), []), validar: true);
            var tipos = Describir(_consultaCn, $"SELECT ({sql}) AS permiso FROM {Q(estado.Esquema)}.{Q(tabla)} AS f");
            if (tipos.Single().Item2 != "BOOLEAN") throw new ErrorModelo("La regla debe devolver verdadero o falso.");
        }
        catch (DuckDBException) { throw new ErrorModelo("La regla no es compatible con los tipos de columna de la tabla."); }
        finally { _consultaLock.Release(); }
    }

    internal async Task<VistaPreviaPasos> PrevisualizarFilasAsync(int modeloId, DefinicionModelo def, string tabla,
        FilasEfectivas filas, CancellationToken ct)
    {
        await _consultaLock.WaitAsync(ct);
        try
        {
            var estado = Estado(modeloId) ?? throw new ErrorModelo("Actualiza el modelo antes de ver sus filas.");
            if (!estado.Tablas.TryGetValue(tabla, out var datos)) throw new ErrorModelo("La tabla no existe.");
            return UsarVistas(estado, FiltrosSeguridadFilas.Crear(estado, def, filas, filas.UsuarioId), filtrado =>
            {
                var referencia = $"{Q(filtrado.Esquema)}.{Q(datos.Nombre)}";
                using var cmd = _consultaCn.CreateCommand();
                cmd.CommandText = $"SELECT * FROM {referencia} LIMIT 100";
                var muestra = new List<object?[]>();
                using (var reader = cmd.ExecuteReader())
                    while (reader.Read())
                    {
                        var fila = new object?[reader.FieldCount];
                        for (var j = 0; j < fila.Length; j++) fila[j] = Valores.ParaSalida(reader.IsDBNull(j) ? null : reader.GetValue(j));
                        muestra.Add(fila);
                    }
                return new VistaPreviaPasos(datos.Columnas, muestra, Contar(_consultaCn, referencia));
            });
        }
        catch (DuckDBException) { throw new ErrorModelo("No se pudo aplicar la seguridad por filas."); }
        finally { _consultaLock.Release(); }
    }

    static List<object?[]> Leer(DuckDBConnection cn, PlanConsulta plan)
    {
        using var cmd = cn.CreateCommand();
        cmd.CommandText = plan.Sql;
        foreach (var p in plan.Parametros) cmd.Parameters.Add(new DuckDBParameter(p));
        using var r = cmd.ExecuteReader();
        var filas = new List<object?[]>();
        while (r.Read())
        {
            var f = new object?[plan.Columnas.Count];
            for (int i = 0; i < f.Length; i++) f[i] = Valores.ParaSalida(r.IsDBNull(i) ? null : r.GetValue(i));
            filas.Add(f);
        }
        return filas;
    }

    public void Validar(DefinicionModelo def, int modeloId, string expresion, string? nombreMedida)
    {
        var estado = Estado(modeloId);
        new ConstructorConsultas(def, estado).Validar(expresion, nombreMedida);
    }

    // =====================================================================
    // Vista previa de transformaciones (con una muestra de 1000 filas del origen)
    // =====================================================================
    public async Task<VistaPreviaPasos> PrevisualizarAsync(int modeloId, DefinicionModelo def, string tabla, int hastaPaso,
        IResolvedorOrigenes origenes, CancellationToken ct)
    {
        var t = def.Tablas.FirstOrDefault(x => x.Nombre.Equals(tabla, StringComparison.OrdinalIgnoreCase)) ?? throw new ErrorModelo($"La tabla «{tabla}» no existe.");
        if (t.Origen is null) throw new ErrorModelo("La vista previa de pasos solo está disponible para tablas con origen de datos.");
        var esq = $"p_{Guid.NewGuid():N}";
        await _cargaLock.WaitAsync(ct);
        try
        {
            Ejecutar(_cargaCn, $"CREATE SCHEMA {Q(esq)}");
            var (con, cfg) = await origenes.ObtenerAsync(t.Origen.ConexionId, ct);
            try { await CargarMuestraAsync(esq, "raw", con, cfg, t.ObjetoDeLectura(hastaPaso), ct); }
            catch (Exception e) when (e is System.Data.Common.DbException or IOException or TimeoutException)
            { throw new ErrorModelo("El origen de datos devolvió un error: " + Limpio(Conectores.Redactor.Limpiar(e.Message, cfg))); }

            // Las tablas a las que se refiere (combinar/anexar) se leen del modelo ya cargado, si lo hay.
            var estado = Estado(modeloId);
            var ctx = new ContextoMuestra(_cargaCn, estado);
            ResultadoPasos res;
            try { res = CompiladorPasos.Compilar($"SELECT * FROM {Q(esq)}.\"raw\"", t.Pasos, ctx, Math.Clamp(hastaPaso, 0, t.Pasos.Count)); }
            catch (DuckDBException e) { throw new ErrorModelo("El paso no es válido: " + Limpio(e.Message)); }
            long total;
            var filas = new List<object?[]>();
            try
            {
                using var cmd = _cargaCn.CreateCommand();
                cmd.CommandText = $"SELECT * FROM ({res.Sql}) LIMIT 200";
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var f = new object?[r.FieldCount];
                    for (int i = 0; i < f.Length; i++) f[i] = Valores.ParaSalida(r.IsDBNull(i) ? null : r.GetValue(i));
                    filas.Add(f);
                }
                total = Contar(_cargaCn, $"({res.Sql})");
            }
            catch (DuckDBException e) { throw new ErrorModelo("El paso no es válido: " + Limpio(e.Message)); }
            return new VistaPreviaPasos(res.Columnas.Select(c => new ColumnaCatalogo(c.Nombre, c.Tipo)).ToList(), filas, total);
        }
        finally
        {
            try { Ejecutar(_cargaCn, $"DROP SCHEMA IF EXISTS {Q(esq)} CASCADE"); } catch { /* ya no existe */ }
            _cargaLock.Release();
        }
    }

    Task CargarMuestraAsync(string esq, string tabla, IConector con, ConfiguracionConexion cfg, ObjetoDatos obj, CancellationToken ct)
        => CargarCrudaLimitadaAsync(esq, tabla, con, cfg, obj, 1000, ct);

    async Task CargarCrudaLimitadaAsync(string esq, string tabla, IConector conector, ConfiguracionConexion cfg, ObjetoDatos obj, int max, CancellationToken ct)
    {
        max = Math.Min(max, cfg.Limites.FilasMaximas);
        await using var lectura = await Conectores.TiempoOrigen.LeerAsync(conector, cfg, obj, max, ct);
        var nombres = NombresUnicos(lectura.Columnas.Select(c => c.Nombre));
        var tipos = lectura.Columnas.Select(c => TipoDuck(c.Tipo)).ToArray();
        var buffer = new List<object?[]>();
        await foreach (var f in lectura.Filas.WithCancellation(ct)) { buffer.Add(f); if (buffer.Count >= max) break; }
        for (int i = 0; i < tipos.Length; i++) if (tipos[i] == "") tipos[i] = InferirTipo(buffer.Select(f => f[i]));
        Ejecutar(_cargaCn, $"CREATE TABLE {Q(esq)}.{Q(tabla)} ({string.Join(", ", nombres.Select((n, i) => $"{Q(n)} {tipos[i]}"))})");
        long fallos = 0;
        using var ap = _cargaCn.CreateAppender(esq, tabla);
        foreach (var f in buffer)
        {
            var row = ap.CreateRow();
            for (int i = 0; i < tipos.Length; i++) Valores.Anexar(row, tipos[i], i < f.Length ? f[i] : null, ref fallos);
            row.EndRow();
        }
        ap.Close();
    }

    sealed class ContextoMuestra : IContextoPasos
    {
        readonly DuckDBConnection _cn; readonly EstadoModelo? _estado;
        public ContextoMuestra(DuckDBConnection cn, EstadoModelo? estado) { _cn = cn; _estado = estado; }
        public List<(string Nombre, string Tipo)> Describir(string sql)
        {
            try { return MotorDatos.Describir(_cn, sql); }
            catch (DuckDBException e) { throw new ErrorModelo("El paso no es válido: " + Limpio(e.Message)); }
        }
        public string RefTabla(string nombre)
        {
            if (_estado is null || !_estado.Tablas.TryGetValue(nombre, out var t))
                throw new ErrorModelo($"Para previsualizar este paso la tabla «{nombre}» debe estar cargada: actualice el modelo primero.");
            return $"{Q(_estado.Esquema)}.{Q(t.Nombre)}";
        }
    }

    /// <summary>
    /// Propone relaciones: columnas con el mismo nombre y tipo compatible entre dos tablas donde un lado tiene valores únicos
    /// (ese lado es el «uno»). No crea nada: devuelve sugerencias para que el usuario las acepte.
    /// </summary>
    public async Task<List<RelacionSugerida>> SugerirRelacionesAsync(int modeloId, DefinicionModelo def, CancellationToken ct)
    {
        var estado = Estado(modeloId) ?? throw new ErrorModelo("El modelo todavía no tiene datos cargados. Actualícelo primero.");
        bool Num(string t) => t.StartsWith("BIGINT") || t.StartsWith("INTEGER") || t.StartsWith("DOUBLE") || t.StartsWith("DECIMAL");
        bool Fec(string t) => t.StartsWith("DATE") || t.StartsWith("TIMESTAMP");
        bool Compat(string a, string b) => a == b || (Num(a) && Num(b)) || (Fec(a) && Fec(b));
        var yaExisten = def.Relaciones.Select(r => $"{r.DesdeTabla}|{r.DesdeColumna}|{r.HaciaTabla}|{r.HaciaColumna}".ToLowerInvariant()).ToHashSet();
        var res = new List<RelacionSugerida>();
        var tablas = estado.Tablas.Values.ToList();
        await _consultaLock.WaitAsync(ct);
        try
        {
            await Task.Run(() =>
            {
                int comparaciones = 0;
                bool Unica(EstadoTabla t, string col)
                {
                    using var cmd = _consultaCn.CreateCommand();
                    cmd.CommandText = $"SELECT count({Q(col)}) = count(DISTINCT {Q(col)}) AND count({Q(col)}) > 0 FROM {Q(estado.Esquema)}.{Q(t.Nombre)}";
                    return Convert.ToBoolean(cmd.ExecuteScalar());
                }
                long Huerfanas(EstadoTabla muchos, string cm, EstadoTabla uno, string cu)
                {
                    using var cmd = _consultaCn.CreateCommand();
                    cmd.CommandText = $"SELECT count(*) FROM {Q(estado.Esquema)}.{Q(muchos.Nombre)} f WHERE f.{Q(cm)} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM {Q(estado.Esquema)}.{Q(uno.Nombre)} d WHERE d.{Q(cu)} = f.{Q(cm)})";
                    return Convert.ToInt64(cmd.ExecuteScalar());
                }
                for (int i = 0; i < tablas.Count; i++)
                    for (int j = i + 1; j < tablas.Count; j++)
                        foreach (var ca in tablas[i].Columnas)
                            foreach (var cb in tablas[j].Columnas.Where(c => c.Nombre.Equals(ca.Nombre, StringComparison.OrdinalIgnoreCase) && Compat(ca.Tipo, c.Tipo)))
                            {
                                if (++comparaciones > 300) return;
                                if (yaExisten.Contains($"{tablas[i].Nombre}|{ca.Nombre}|{tablas[j].Nombre}|{cb.Nombre}".ToLowerInvariant()) ||
                                    yaExisten.Contains($"{tablas[j].Nombre}|{cb.Nombre}|{tablas[i].Nombre}|{ca.Nombre}".ToLowerInvariant())) continue;
                                bool ua = Unica(tablas[i], ca.Nombre), ub = Unica(tablas[j], cb.Nombre);
                                if (ub && !ua) res.Add(new(tablas[i].Nombre, ca.Nombre, tablas[j].Nombre, cb.Nombre, "muchos-uno", Huerfanas(tablas[i], ca.Nombre, tablas[j], cb.Nombre)));
                                else if (ua && !ub) res.Add(new(tablas[j].Nombre, cb.Nombre, tablas[i].Nombre, ca.Nombre, "muchos-uno", Huerfanas(tablas[j], cb.Nombre, tablas[i], ca.Nombre)));
                                else if (ua && ub)
                                {
                                    var (m, cm, u, cu) = tablas[i].Filas >= tablas[j].Filas ? (tablas[i], ca.Nombre, tablas[j], cb.Nombre) : (tablas[j], cb.Nombre, tablas[i], ca.Nombre);
                                    res.Add(new(m.Nombre, cm, u.Nombre, cu, "uno-uno", Huerfanas(m, cm, u, cu)));
                                }
                            }
            }, ct);
        }
        finally { _consultaLock.Release(); }
        return res;
    }

    public async Task DescargarAsync(int modeloId)
    {
        if (!_estados.TryRemove(modeloId, out var e)) return;
        await _consultaLock.WaitAsync();
        try { Ejecutar(_consultaCn, $"DROP SCHEMA IF EXISTS {Q(e.Esquema)} CASCADE"); }
        finally { _consultaLock.Release(); }
    }
}
