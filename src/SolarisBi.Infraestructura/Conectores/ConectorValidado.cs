using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Conexiones;

namespace SolarisBi.Infraestructura.Conectores;

internal class ConectorValidado(IConector conector, PoliticaDestinos politica, bool equipo) : IConector
{
    public TipoConexion Tipo => conector.Tipo;
    public string Nombre => conector.Nombre;
    public IReadOnlyList<CampoConfiguracion> Campos => conector.Campos;
    public string? Limitaciones => conector.Limitaciones;

    public static IConector Aplicar(IConector conector, PoliticaDestinos politica, bool equipo) =>
        conector is IConectorEstimable estimable
            ? new ConectorEstimable(conector, estimable, politica, equipo)
            : new ConectorValidado(conector, politica, equipo);

    public Task<ResultadoPrueba> ProbarAsync(ConfiguracionConexion c, CancellationToken ct) =>
        EjecutarAsync(c, ct, verificada => conector.ProbarAsync(verificada, ct));

    public Task<IReadOnlyList<ObjetoDatos>> ListarAsync(ConfiguracionConexion c, CancellationToken ct) =>
        EjecutarAsync(c, ct, verificada => conector.ListarAsync(verificada, ct));

    public Task<IReadOnlyList<ColumnaInfo>> ColumnasAsync(ConfiguracionConexion c, ObjetoDatos o, CancellationToken ct) =>
        EjecutarAsync(c, ct, verificada => conector.ColumnasAsync(verificada, o, ct));

    public Task<VistaPrevia> VistaPreviaAsync(ConfiguracionConexion c, ObjetoDatos o, int filas, CancellationToken ct) =>
        EjecutarAsync(c, ct, verificada => conector.VistaPreviaAsync(verificada, o, filas, ct));

    public Task<LecturaTabla> LeerAsync(ConfiguracionConexion c, ObjetoDatos o, int filas, CancellationToken ct) =>
        EjecutarAsync(c, ct, verificada => conector.LeerAsync(verificada, o, filas, ct));

    protected async Task<T> EjecutarAsync<T>(ConfiguracionConexion config, CancellationToken ct, Func<ConfiguracionConexion, Task<T>> ejecutar)
    {
        try
        {
            var verificada = await politica.VerificarAsync(config, equipo, ct);
            return await ejecutar(verificada);
        }
        catch (ErrorDestino e) { throw new ErrorValidacion(e.Message); }
    }

    private sealed class ConectorEstimable(IConector conector, IConectorEstimable estimable, PoliticaDestinos politica, bool equipo)
        : ConectorValidado(conector, politica, equipo), IConectorEstimable
    {
        public Task<EstimacionOrigen> EstimarAsync(ConfiguracionConexion c, ObjetoDatos o, int filas, CancellationToken ct) =>
            EjecutarAsync(c, ct, verificada => estimable.EstimarAsync(verificada, o, filas, ct));
    }
}
