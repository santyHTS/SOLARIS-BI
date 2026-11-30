using System.Diagnostics;
using System.Text.RegularExpressions;
using Google.Apis.Auth.OAuth2;
using Google.Cloud.BigQuery.V2;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Conexiones;

namespace SolarisBi.Infraestructura.Conectores;

/// <summary>BigQuery por su API oficial con cuenta de servicio. Para el DSN BQCOL (Simba) se usa el conector ODBC.</summary>
public class ConectorBigQuery : IConector, IConectorEstimable
{
    const int MaxObjetos = 2000;
    static readonly Regex Ident = new(@"\A[A-Za-z0-9_\-]{1,1024}\z", RegexOptions.Compiled);

    public TipoConexion Tipo => TipoConexion.BigQuery;
    public string Nombre => "Google BigQuery (API)";
    public string? Limitaciones =>
        $"NO probado contra un proyecto real. El explorador lista hasta {MaxObjetos} tablas. Las lecturas se estiman antes de ejecutar y respetan el presupuesto configurado.";

    public IReadOnlyList<CampoConfiguracion> Campos { get; } = new CampoConfiguracion[]
    {
        new("proyecto", "ID del proyecto", Obligatorio: true),
        new("credenciales", "JSON de la cuenta de servicio", "area", Secreto: true, Obligatorio: true,
            Ayuda: "Pega el contenido del archivo JSON. Se guarda cifrado y no vuelve a mostrarse. Permisos mínimos: BigQuery Data Viewer y Job User."),
    };

    static async Task<BigQueryClient> Cliente(ConfiguracionConexion c, CancellationToken ct)
    {
        // Solo cuentas de servicio: otros tipos de credencial (usuario, externa) no se aceptan por seguridad.
        try
        {
            var cred = CredentialFactory.FromJson<ServiceAccountCredential>(c.Secreto("credenciales"))
                .ToGoogleCredential().CreateScoped("https://www.googleapis.com/auth/bigquery");
            return await BigQueryClient.CreateAsync(c.Param("proyecto"), cred);
        }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException or System.Security.Cryptography.CryptographicException
                                  or Newtonsoft.Json.JsonException or IOException)
        { throw new ErrorOrigen("Revisa el proyecto y el JSON de la cuenta de servicio de BigQuery."); }
    }

    public async Task<ResultadoPrueba> ProbarAsync(ConfiguracionConexion c, CancellationToken ct)
    {
        var reloj = Stopwatch.StartNew();
        try
        {
            var cl = await Cliente(c, ct);
            await foreach (var _ in cl.ListDatasetsAsync().WithCancellation(ct)) break;
            return new ResultadoPrueba(true, "Conexión correcta.", $"Proyecto {c.Param("proyecto")}", reloj.ElapsedMilliseconds);
        }
        catch (Exception ex) { return new ResultadoPrueba(false, Redactor.Limpiar(ex.Message, c), null, reloj.ElapsedMilliseconds); }
    }

    public async Task<IReadOnlyList<ObjetoDatos>> ListarAsync(ConfiguracionConexion c, CancellationToken ct)
    {
        var cl = await Cliente(c, ct);
        var lista = new List<ObjetoDatos>();
        await foreach (var ds in cl.ListDatasetsAsync().WithCancellation(ct))
        {
            await foreach (var t in cl.ListTablesAsync(ds.Reference.DatasetId).WithCancellation(ct))
            {
                lista.Add(new ObjetoDatos(ds.Reference.DatasetId, t.Reference.TableId, t.Resource.Type == "VIEW" ? "vista" : "tabla"));
                if (lista.Count >= MaxObjetos) return lista;
            }
        }
        return lista;
    }

    static void Validar(ObjetoDatos o)
    {
        if (!Ident.IsMatch(o.Esquema) || !Ident.IsMatch(o.Nombre)) throw new InvalidOperationException("Nombre de tabla no válido.");
    }

    static Type? TipoClr(string t) => t.ToUpperInvariant() switch
    {
        "INTEGER" or "INT64" => typeof(long),
        "FLOAT" or "FLOAT64" => typeof(double),
        "NUMERIC" or "BIGNUMERIC" => typeof(decimal),
        "BOOLEAN" or "BOOL" => typeof(bool),
        "TIMESTAMP" or "DATETIME" or "DATE" => typeof(DateTime),
        _ => typeof(string)
    };

    private static async Task<(BigQueryClient Cliente, TablaBigQuery Tabla, PlanBigQuery Plan)> PrepararAsync(
        ConfiguracionConexion c, ObjetoDatos o, int filas, CancellationToken ct)
    {
        Validar(o);
        var cl = await Cliente(c, ct);
        var t = await PeticionAsync(() => cl.GetTableAsync(o.Esquema, o.Nombre, cancellationToken: ct));
        var campos = t.Schema.Fields.Select(f => new ColumnaBigQuery(f.Name, f.Type, f.Mode != "REQUIRED")).ToArray();
        var tabla = new TablaBigQuery(campos, t.Resource.NumBytes, t.Resource.NumRows,
            t.Resource.RequirePartitionFilter == true, t.Resource.TimePartitioning is { Field: null });
        var plan = PlanBigQuery.Crear(c.Param("proyecto"), o, tabla, c.Limites, filas, DateOnly.FromDateTime(DateTime.UtcNow));
        return (cl, tabla, plan);
    }

    private static async Task<long> MedirAsync(BigQueryClient cl, PlanBigQuery plan, QueryOptions opciones, CancellationToken ct)
    {
        var simulacion = await PeticionAsync(() => cl.CreateQueryJobAsync(plan.Sql, plan.Parametros, opciones, ct));
        return simulacion.Resource.Statistics?.Query?.TotalBytesProcessed
            ?? simulacion.Resource.Statistics?.TotalBytesProcessed
            ?? throw new InvalidOperationException("BigQuery no devolvió una estimación. La consulta quedó sin ejecutar.");
    }

    public async Task<EstimacionOrigen> EstimarAsync(ConfiguracionConexion c, ObjetoDatos o, int filas, CancellationToken ct)
    {
        var (cl, _, plan) = await PrepararAsync(c, o, Math.Clamp(filas, 1, c.Limites.FilasMaximas), ct);
        var limites = c.Limites;
        var bytes = await MedirAsync(cl, plan, plan.Opciones(limites, estimar: true), ct);
        return plan.Estimacion(bytes, limites);
    }

    public async Task<LecturaTabla> LeerAsync(ConfiguracionConexion c, ObjetoDatos o, int maxFilas, CancellationToken ct)
    {
        maxFilas = Math.Clamp(maxFilas, 1, c.Limites.FilasMaximas);
        var (cl, tabla, plan) = await PrepararAsync(c, o, maxFilas + 1, ct);
        var resultado = await plan.EjecutarAsync(c.Limites,
            (opciones, token) => MedirAsync(cl, plan, opciones, token),
            async (opciones, token) =>
            {
                var trabajo = await PeticionAsync(() => cl.CreateQueryJobAsync(plan.Sql, plan.Parametros, opciones, token));
                try { return await PeticionAsync(() => trabajo.GetQueryResultsAsync(cancellationToken: token)); }
                catch (OperationCanceledException) when (token.IsCancellationRequested)
                {
                    using var cancelar = new CancellationTokenSource(TimeSpan.FromSeconds(2));
                    try { await trabajo.CancelAsync(cancellationToken: cancelar.Token); }
                    catch (Exception e) when (e is Google.GoogleApiException or HttpRequestException or OperationCanceledException) { }
                    throw;
                }
            }, ct);
        var cols = tabla.Columnas.Select(f => new ColumnaLectura(f.Nombre, TipoClr(f.Tipo))).ToArray();
        async IAsyncEnumerable<object?[]> Filas([System.Runtime.CompilerServices.EnumeratorCancellation] CancellationToken tk = default)
        {
            var n = 0;
            await foreach (var fila in resultado.GetRowsAsync().WithCancellation(tk))
            {
                yield return cols.Select(col => LecturaFilas.Normalizar(fila[col.Nombre])).ToArray();
                if (++n > maxFilas) yield break;
            }
        }
        return new LecturaTabla(cols, Filas(), () => ValueTask.CompletedTask);
    }

    public async Task<IReadOnlyList<ColumnaInfo>> ColumnasAsync(ConfiguracionConexion c, ObjetoDatos o, CancellationToken ct)
    {
        Validar(o);
        var cl = await Cliente(c, ct);
        var t = await PeticionAsync(() => cl.GetTableAsync(o.Esquema, o.Nombre, cancellationToken: ct));
        return t.Schema.Fields.Select(f => new ColumnaInfo(f.Name, f.Type, f.Mode != "REQUIRED")).ToList();
    }

    public async Task<VistaPrevia> VistaPreviaAsync(ConfiguracionConexion c, ObjetoDatos o, int filas, CancellationToken ct)
    {
        filas = Math.Clamp(filas, 1, Math.Min(c.Limites.FilasMaximas, ConectorAdoNetBase.MaxFilasVistaPrevia));
        await using var lectura = await LeerAsync(c, o, filas, ct);
        var columnas = lectura.Columnas.Select(f => new ColumnaInfo(f.Nombre, f.Tipo?.Name ?? "texto", true)).ToArray();
        var datos = new List<object?[]>();
        var truncado = false;
        await foreach (var fila in lectura.Filas.WithCancellation(ct))
        {
            if (datos.Count >= filas) { truncado = true; break; }
            datos.Add(fila);
        }
        return new VistaPrevia(columnas, datos, truncado);
    }

    private static async Task<T> PeticionAsync<T>(Func<Task<T>> enviar)
    {
        try { return await enviar(); }
        catch (Exception e) when (e is Google.GoogleApiException or HttpRequestException or Google.Apis.Auth.OAuth2.Responses.TokenResponseException)
        {
            throw new ErrorOrigen("BigQuery rechazó la operación. Revisa los permisos, el proyecto y la columna de periodo.");
        }
    }
}
