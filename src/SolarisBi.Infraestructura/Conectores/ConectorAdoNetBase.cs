using System.Data;
using System.Data.Common;
using System.Diagnostics;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;

namespace SolarisBi.Infraestructura.Conectores;

/// <summary>
/// Base de los conectores SQL. Los nombres de tabla nunca se concatenan sin más: solo se usan los que
/// devuelve el propio servidor al listar (lista blanca) y se entrecomillan según el dialecto.
/// </summary>
public abstract class ConectorAdoNetBase : IConector
{
    public const int MaxFilasVistaPrevia = 1000;

    public abstract TipoConexion Tipo { get; }
    public abstract string Nombre { get; }
    public abstract IReadOnlyList<CampoConfiguracion> Campos { get; }
    public virtual string? Limitaciones => null;

    protected abstract DbConnection Crear(ConfiguracionConexion c);
    protected abstract string SqlLista { get; }
    protected abstract string SqlColumnas { get; }
    protected abstract string Entrecomillar(string identificador);
    protected abstract string SqlVistaPrevia(string nombreCompleto, int filas);
    /// <summary>Parámetros de la lista de objetos (por ejemplo, la base de datos en MySQL).</summary>
    protected virtual IEnumerable<(string, object)> ParametrosLista(ConfiguracionConexion c) => Array.Empty<(string, object)>();
    protected virtual string ParametroEsquema => "@e";
    protected virtual string ParametroNombre => "@n";

    public async Task<ResultadoPrueba> ProbarAsync(ConfiguracionConexion c, CancellationToken ct)
    {
        var reloj = Stopwatch.StartNew();
        try
        {
            await using var cn = Crear(c);
            await cn.OpenAsync(ct);
            await using var cmd = cn.CreateCommand();
            cmd.CommandText = "SELECT 1";
            cmd.CommandTimeout = 15;
            await cmd.ExecuteScalarAsync(ct);
            return new ResultadoPrueba(true, "Conexión correcta.", cn.ServerVersion, reloj.ElapsedMilliseconds);
        }
        catch (Exception ex)
        {
            return new ResultadoPrueba(false, Redactor.Limpiar(ex.Message, c), null, reloj.ElapsedMilliseconds);
        }
    }

    // ---------- instrucción SQL propia (opcional) ----------

    /// <summary>La consulta de la conexión ya validada, o null si no tiene.</summary>
    protected static string? ConsultaPropia(ConfiguracionConexion c) =>
        ConsultaSql.Validar(c.Param("consulta")) is { Length: > 0 } q ? q : null;

    static bool EsLaConsulta(ObjetoDatos o) => o.Esquema == "" && o.Nombre == ConsultaSql.NombreObjeto;

    /// <summary>Segundos de espera de los comandos: los minutos que diga la conexión o, si no, el valor por defecto.</summary>
    protected static int Espera(ConfiguracionConexion c, int porDefecto) =>
        Math.Min(c.Limites.TiempoSegundos,
            int.TryParse(c.Param("tiempoEspera"), out var min) && min > 0 ? Math.Min(min, 60) * 60 : porDefecto);

    /// <summary>
    /// Ejecuta la consulta dentro de una transacción que nunca se confirma. Devuelve el lector y lo que hay que liberar al terminar
    /// (el lector, la transacción —que se deshace— y la conexión).
    /// </summary>
    async Task<(DbDataReader Lector, Func<ValueTask> Liberar)> EjecutarConsultaAsync(
        ConfiguracionConexion c, string sql, int espera, CommandBehavior comportamiento, CancellationToken ct)
    {
        var cn = Crear(c);
        try
        {
            await cn.OpenAsync(ct);
            var tx = await cn.BeginTransactionAsync(ct);
            var cmd = cn.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = sql;
            cmd.CommandTimeout = espera;
            var r = await cmd.ExecuteReaderAsync(comportamiento, ct);
            return (r, async () =>
            {
                try { cmd.Cancel(); } catch { /* ya terminó */ }
                await r.DisposeAsync();
                try { await tx.RollbackAsync(); } catch { /* la conexión ya se cerró */ }
                await tx.DisposeAsync(); await cmd.DisposeAsync(); await cn.DisposeAsync();
            });
        }
        catch { await cn.DisposeAsync(); throw; }
    }

    static ObjetoDatos[] SoloLaConsulta() => new[] { new ObjetoDatos("", ConsultaSql.NombreObjeto, "consulta") };

    public async Task<IReadOnlyList<ObjetoDatos>> ListarAsync(ConfiguracionConexion c, CancellationToken ct)
    {
        if (ConsultaPropia(c) is not null) return SoloLaConsulta(); // con instrucción SQL, el único «objeto» es ella
        await using var cn = Crear(c);
        await cn.OpenAsync(ct);
        await using var cmd = cn.CreateCommand();
        cmd.CommandText = SqlLista;
        cmd.CommandTimeout = 30;
        foreach (var (n, v) in ParametrosLista(c)) AgregarParametro(cmd, n, v);
        var lista = new List<ObjetoDatos>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            lista.Add(new ObjetoDatos(r.GetString(0), r.GetString(1), NormalizarTipo(r.GetString(2))));
        return lista;
    }

    public async Task<IReadOnlyList<ColumnaInfo>> ColumnasAsync(ConfiguracionConexion c, ObjetoDatos o, CancellationToken ct)
    {
        if (ConsultaPropia(c) is { } q)
        {
            if (!EsLaConsulta(o)) throw new InvalidOperationException("El objeto indicado no existe en la conexión.");
            var (lector, liberar) = await EjecutarConsultaAsync(c, q, 60, CommandBehavior.SchemaOnly, ct);
            try
            {
                var deLaConsulta = new List<ColumnaInfo>();
                for (int i = 0; i < lector.FieldCount; i++) deLaConsulta.Add(new ColumnaInfo(lector.GetName(i), lector.GetDataTypeName(i), true));
                return deLaConsulta;
            }
            finally { await liberar(); }
        }
        await using var cn = Crear(c);
        await cn.OpenAsync(ct);
        await ExigirExistente(cn, c, o, ct);
        await using var cmd = cn.CreateCommand();
        cmd.CommandText = SqlColumnas;
        cmd.CommandTimeout = 30;
        AgregarParametro(cmd, ParametroEsquema, o.Esquema);
        AgregarParametro(cmd, ParametroNombre, o.Nombre);
        var cols = new List<ColumnaInfo>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            cols.Add(new ColumnaInfo(r.GetString(0), r.GetString(1), r.GetString(2).Equals("YES", StringComparison.OrdinalIgnoreCase)));
        return cols;
    }

    public async Task<VistaPrevia> VistaPreviaAsync(ConfiguracionConexion c, ObjetoDatos o, int filas, CancellationToken ct)
    {
        filas = Math.Clamp(filas, 1, MaxFilasVistaPrevia);
        if (ConsultaPropia(c) is { } q)
        {
            if (!EsLaConsulta(o)) throw new InvalidOperationException("El objeto indicado no existe en la conexión.");
            var (lector, liberar) = await EjecutarConsultaAsync(c, q, Espera(c, 60), CommandBehavior.Default, ct);
            try { return await LectorDatos.LeerAsync(lector, filas, ct); }
            finally { await liberar(); }
        }
        await using var cn = Crear(c);
        await cn.OpenAsync(ct);
        await ExigirExistente(cn, c, o, ct);
        await using var cmd = cn.CreateCommand();
        cmd.CommandText = SqlVistaPrevia($"{Entrecomillar(o.Esquema)}.{Entrecomillar(o.Nombre)}", filas + 1);
        cmd.CommandTimeout = Espera(c, 60);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        return await LectorDatos.LeerAsync(r, filas, ct);
    }

    public async Task<LecturaTabla> LeerAsync(ConfiguracionConexion c, ObjetoDatos o, int maxFilas, CancellationToken ct)
    {
        if (ConsultaPropia(c) is { } q)
        {
            if (!EsLaConsulta(o)) throw new InvalidOperationException("El objeto indicado no existe en la conexión.");
            var (lector, liberar) = await EjecutarConsultaAsync(c, q, Espera(c, 180), CommandBehavior.Default, ct);
            return LecturaFilas.DeLector(lector, maxFilas, liberar);
        }
        var cn = Crear(c);
        try
        {
            await cn.OpenAsync(ct);
            await ExigirExistente(cn, c, o, ct);
            var cmd = cn.CreateCommand();
            cmd.CommandText = SqlVistaPrevia($"{Entrecomillar(o.Esquema)}.{Entrecomillar(o.Nombre)}", maxFilas + 1);
            cmd.CommandTimeout = Espera(c, 180);
            var r = await cmd.ExecuteReaderAsync(ct);
            return LecturaFilas.DeLector(r, maxFilas, async () => { await cmd.DisposeAsync(); await cn.DisposeAsync(); });
        }
        catch { await cn.DisposeAsync(); throw; }
    }

    /// <summary>El objeto pedido tiene que existir en lo que lista el servidor: así no hay nombres inventados.</summary>
    async Task ExigirExistente(DbConnection cn, ConfiguracionConexion c, ObjetoDatos o, CancellationToken ct)
    {
        await using var cmd = cn.CreateCommand();
        cmd.CommandText = SqlLista;
        foreach (var (n, v) in ParametrosLista(c)) AgregarParametro(cmd, n, v);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            if (r.GetString(0) == o.Esquema && r.GetString(1) == o.Nombre) return;
        throw new InvalidOperationException("El objeto indicado no existe en la conexión.");
    }

    protected static void AgregarParametro(DbCommand cmd, string nombre, object valor)
    {
        var p = cmd.CreateParameter();
        p.ParameterName = nombre; p.Value = valor;
        cmd.Parameters.Add(p);
    }

    static string NormalizarTipo(string t) => t.Contains("VIEW", StringComparison.OrdinalIgnoreCase) ? "vista" : "tabla";
}

public static class LectorDatos
{
    public static async Task<VistaPrevia> LeerAsync(DbDataReader r, int filas, CancellationToken ct)
    {
        var cols = new List<ColumnaInfo>();
        for (int i = 0; i < r.FieldCount; i++)
            cols.Add(new ColumnaInfo(r.GetName(i), r.GetDataTypeName(i), true));
        var datos = new List<object?[]>();
        bool truncado = false;
        while (await r.ReadAsync(ct))
        {
            if (datos.Count >= filas) { truncado = true; break; }
            var fila = new object?[r.FieldCount];
            for (int i = 0; i < fila.Length; i++) fila[i] = Convertir(r.IsDBNull(i) ? null : r.GetValue(i));
            datos.Add(fila);
        }
        return new VistaPrevia(cols, datos, truncado);
    }

    public static object? Convertir(object? v) => v switch
    {
        null => null,
        byte[] b => $"[binario {b.Length} bytes]",
        DateTime d => d.TimeOfDay == TimeSpan.Zero ? d.ToString("yyyy-MM-dd") : d.ToString("yyyy-MM-dd HH:mm:ss"),
        DateTimeOffset d => d.ToString("yyyy-MM-dd HH:mm:ss zzz"),
        Guid g => g.ToString(),
        TimeSpan t => t.ToString(),
        decimal or double or float or long or int or short or byte or bool or string => v,
        _ => v.ToString()
    };
}

/// <summary>Quita de los mensajes de error cualquier secreto de la configuración.</summary>
public static class Redactor
{
    public static string Limpiar(string mensaje, ConfiguracionConexion c)
    {
        foreach (var s in c.Secretos.Values.Where(x => x.Length >= 3))
            mensaje = mensaje.Replace(s, "[SECRETO]", StringComparison.Ordinal);
        return mensaje.Length > 600 ? mensaje[..600] + "…" : mensaje;
    }
}
