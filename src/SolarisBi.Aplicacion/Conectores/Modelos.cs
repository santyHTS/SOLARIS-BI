using SolarisBi.Dominio;

namespace SolarisBi.Aplicacion.Conectores;

/// <summary>Un campo del formulario de configuración. La interfaz se genera a partir de esto.</summary>
public record CampoConfiguracion(
    string Clave, string Etiqueta, string Tipo = "texto", bool Secreto = false,
    bool Obligatorio = false, string? PorDefecto = null, string? Ayuda = null, string[]? Opciones = null);

/// <summary>Configuración lista para usar. Los secretos ya vienen descifrados y solo viven en memoria.</summary>
public record ConfiguracionConexion(
    TipoConexion Tipo,
    IReadOnlyDictionary<string, string> Parametros,
    IReadOnlyDictionary<string, string> Secretos,
    string CarpetaArchivos,
    TopeGlobalConsulta? TopeGlobal = null)
{
    public IReadOnlyList<DestinoRed>? DestinosMongoVerificados { get; init; }
    public int IdConexion { get; init; }
    public IColaCargasOrigen? Cola { get; init; }

    public Task<IDisposable?> ReservarCargaAsync(CancellationToken ct) =>
        Cola is null ? Task.FromResult<IDisposable?>(null) : ReservarAsync(Cola, ct);

    private async Task<IDisposable?> ReservarAsync(IColaCargasOrigen cola, CancellationToken ct) =>
        await cola.EntrarAsync(IdConexion, ct);

    public LimitesConsulta Limites => TopeGlobal?.Aplicar(LimitesConsulta.Leer(Parametros)) ?? LimitesConsulta.Leer(Parametros);

    public string Param(string clave, string porDefecto = "") =>
        Parametros.TryGetValue(clave, out var v) && !string.IsNullOrWhiteSpace(v) ? v.Trim() : porDefecto;
    public string Secreto(string clave) => Secretos.TryGetValue(clave, out var v) ? v : "";
}

public record ObjetoDatos(string Esquema, string Nombre, string Tipo)
{
    public IReadOnlyList<string>? ColumnasSolicitadas { get; init; }
}
public record ColumnaInfo(string Nombre, string TipoDato, bool Nulable);
public record ResultadoPrueba(bool Ok, string Mensaje, string? Version, long Milisegundos);
public record VistaPrevia(IReadOnlyList<ColumnaInfo> Columnas, IReadOnlyList<object?[]> Filas, bool Truncado);

/// <summary>Columna de una lectura completa. Tipo nulo = el origen no lo declara (el motor lo infiere de una muestra).</summary>
public record ColumnaLectura(string Nombre, Type? Tipo);

/// <summary>
/// Lectura en flujo de una tabla entera. Mantiene abierta la conexión (y, en ODBC, el turno global) hasta que se libera.
/// Los valores salen ya normalizados: null, long, double, decimal, bool, DateTime o string.
/// </summary>
public sealed class LecturaTabla : IAsyncDisposable
{
    readonly Func<ValueTask> _liberar;
    public IReadOnlyList<ColumnaLectura> Columnas { get; }
    public IAsyncEnumerable<object?[]> Filas { get; }
    public LecturaTabla(IReadOnlyList<ColumnaLectura> columnas, IAsyncEnumerable<object?[]> filas, Func<ValueTask> liberar)
    { Columnas = columnas; Filas = filas; _liberar = liberar; }
    public ValueTask DisposeAsync() => _liberar();
}

public interface IConector
{
    /// <summary>Lee la tabla completa (hasta maxFilas + 1 filas, para que el motor sepa si se truncó).</summary>
    Task<LecturaTabla> LeerAsync(ConfiguracionConexion c, ObjetoDatos objeto, int maxFilas, CancellationToken ct);

    TipoConexion Tipo { get; }
    string Nombre { get; }
    IReadOnlyList<CampoConfiguracion> Campos { get; }
    /// <summary>Qué falta o qué no se ha podido probar en esta versión (nunca se finge).</summary>
    string? Limitaciones { get; }

    Task<ResultadoPrueba> ProbarAsync(ConfiguracionConexion c, CancellationToken ct);
    Task<IReadOnlyList<ObjetoDatos>> ListarAsync(ConfiguracionConexion c, CancellationToken ct);
    Task<IReadOnlyList<ColumnaInfo>> ColumnasAsync(ConfiguracionConexion c, ObjetoDatos objeto, CancellationToken ct);
    Task<VistaPrevia> VistaPreviaAsync(ConfiguracionConexion c, ObjetoDatos objeto, int filas, CancellationToken ct);
}

public interface IRegistroConectores
{
    IReadOnlyList<IConector> Todos { get; }
    IConector Obtener(TipoConexion tipo);
}
