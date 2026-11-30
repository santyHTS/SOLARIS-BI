using System.Globalization;
using SolarisBi.Dominio;

namespace SolarisBi.Aplicacion.Conectores;

public sealed record LimitesConsulta(int TiempoSegundos = 120, int FilasMaximas = 5_000_000,
    long BytesMaximos = 1_073_741_824, string? CampoPeriodo = null, int? DiasPeriodo = null)
{
    public const long TablaGrandeDesdeBytes = 1_073_741_824;
    public const int TablaGrandeDesdeFilas = 5_000_000;
    private const string Tiempo = "limite.tiempo";
    private const string Filas = "limite.filas";
    private const string Bytes = "limite.bytes";
    private const string Campo = "limite.campoPeriodo";
    private const string Dias = "limite.diasPeriodo";
    private static readonly string[] Claves = [Tiempo, Filas, Bytes, Campo, Dias];

    public string? Validar()
    {
        if (TiempoSegundos is < 1 or > 3600) return "El tiempo debe estar entre 1 y 3600 segundos.";
        if (FilasMaximas is < 1 or > 5_000_000) return "El límite debe estar entre 1 y 5.000.000 filas.";
        if (BytesMaximos is < 10_485_760 or > 1_099_511_627_776) return "El presupuesto debe estar entre 10 MiB y 1 TiB.";
        if (CampoPeriodo is null && DiasPeriodo is null) return null;
        if (CampoPeriodo is not { Length: >= 1 and <= 128 } || !CampoPeriodo.All(c => char.IsLetterOrDigit(c) || c == '_')
            || DiasPeriodo is null or < 1 or > 366)
            return "Indica una columna de fecha y un periodo de entre 1 y 366 días.";
        return null;
    }

    public static LimitesConsulta Leer(IReadOnlyDictionary<string, string> parametros)
    {
        static long? Numero(IReadOnlyDictionary<string,string> p, string clave) =>
            long.TryParse(p.GetValueOrDefault(clave), NumberStyles.None, CultureInfo.InvariantCulture, out var n) ? n : null;
        static int? Entero(long? n) => n is >= 0 and <= int.MaxValue ? (int)n.Value : null;
        var l = new LimitesConsulta(Entero(Numero(parametros, Tiempo)) ?? 120, Entero(Numero(parametros, Filas)) ?? 5_000_000,
            Numero(parametros, Bytes) ?? 1_073_741_824L, parametros.GetValueOrDefault(Campo), Entero(Numero(parametros, Dias)));
        return l.Validar() is null ? l : throw new InvalidOperationException("Los límites del origen no son válidos.");
    }

    public void Aplicar(Dictionary<string, string> parametros)
    {
        parametros[Tiempo] = TiempoSegundos.ToString(CultureInfo.InvariantCulture);
        parametros[Filas] = FilasMaximas.ToString(CultureInfo.InvariantCulture);
        parametros[Bytes] = BytesMaximos.ToString(CultureInfo.InvariantCulture);
        parametros.Remove(Campo);
        parametros.Remove(Dias);
        if (CampoPeriodo is not null && DiasPeriodo is { } dias)
        {
            parametros[Campo] = CampoPeriodo;
            parametros[Dias] = dias.ToString(CultureInfo.InvariantCulture);
        }
    }

    public static bool TieneAjustesGuardados(IReadOnlyDictionary<string, string> parametros) =>
        parametros.ContainsKey(Tiempo) || parametros.ContainsKey(Filas) || parametros.ContainsKey(Bytes);

    public static void Conservar(IReadOnlyDictionary<string, string> origen, Dictionary<string, string> destino)
    {
        foreach (var clave in Claves)
            if (origen.TryGetValue(clave, out var valor)) destino[clave] = valor;
    }
}

public sealed record EstimacionOrigen(long BytesEstimados, long BytesMaximos, bool DentroDelLimite,
    DateOnly? Desde, DateOnly? Hasta);

public interface IConectorEstimable
{
    Task<EstimacionOrigen> EstimarAsync(ConfiguracionConexion config, ObjetoDatos objeto, int filas, CancellationToken ct);
}

public sealed record ResultadoEstimacionOrigen(EstimacionOrigen? Estimacion = null, string? Error = null);

public interface IEstimacionesOrigen
{
    Task<ResultadoEstimacionOrigen> EstimarAsync(int id, ObjetoDatos objeto, int filas, CancellationToken ct);
    Task<ResultadoEstimacionOrigen> EstimarPendienteAsync(int id, int revision, CancellationToken ct);
}

public sealed class EstimarOrigen(IEstimacionesOrigen origenes)
{
    public Task<ResultadoEstimacionOrigen> EjecutarAsync(int id, ObjetoDatos objeto, int filas, CancellationToken ct) =>
        origenes.EstimarAsync(id, objeto, Math.Clamp(filas, 1, 5_000_000), ct);

    public Task<ResultadoEstimacionOrigen> EnRevisionAsync(int id, int revision, CancellationToken ct) =>
        origenes.EstimarPendienteAsync(id, revision, ct);
}

public sealed class AjustarLimitesOrigen(IRevisionOrigenes origenes, ProponerOrigen proponer, TopeGlobalConsulta tope)
{
    public async Task<ResultadoCambioOrigen> EjecutarAsync(int id, int revision, LimitesConsulta limites, string usuario,
        RolUsuario rol, CancellationToken ct)
    {
        if (rol is not (RolUsuario.Administrador or RolUsuario.Editor) || string.IsNullOrWhiteSpace(usuario))
            return new(EstadoCambioOrigen.Prohibida);
        if (limites.Validar() is { } error) return new(EstadoCambioOrigen.Invalida, Error: error);
        if (tope.Excede(limites)) return new(EstadoCambioOrigen.Invalida, Error: tope.Mensaje);
        var origen = await origenes.BuscarAsync(id, ct);
        if (origen is null) return new(EstadoCambioOrigen.NoExiste);
        if (origen.EsOrigenEquipo && rol != RolUsuario.Administrador) return new(EstadoCambioOrigen.Prohibida);
        var parametros = new Dictionary<string,string>(origen.Parametros);
        limites.Aplicar(parametros);
        var cambios = new Conexion { Nombre = origen.Nombre, Tipo = origen.Tipo, Parametros = parametros, SecretoCifrado = origen.SecretoCifrado };
        var resultado = await proponer.EditarAsync(origen, cambios, revision, usuario, ct, "ajustar-limites-origen");
        return resultado == ResultadoEdicionOrigen.Guardada
            ? new(EstadoCambioOrigen.Guardada, origen.Revision, origen.Estado)
            : new(EstadoCambioOrigen.Conflicto);
    }
}
