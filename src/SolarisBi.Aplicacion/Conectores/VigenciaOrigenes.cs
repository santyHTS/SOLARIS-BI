using System.Linq.Expressions;
using SolarisBi.Dominio;

namespace SolarisBi.Aplicacion.Conectores;

public interface IConsultaOrigenes
{
    Task<Conexion?> BuscarAsync(int id, Expression<Func<Conexion, bool>> filtro, CancellationToken ct);
    Task<IReadOnlyList<Conexion>> ListarAsync(Expression<Func<Conexion, bool>> filtro, CancellationToken ct);
    Task<IReadOnlyList<int>> IdsAsync(Expression<Func<Conexion, bool>> filtro, CancellationToken ct);
}

public sealed class VigenciaOrigenes(IConsultaOrigenes origenes)
{
    private static readonly Expression<Func<Conexion, bool>> Filtro =
        origen => origen.Estado == EstadoOrigen.Aprobado
            || ((origen.Estado == EstadoOrigen.Pendiente || origen.Estado == EstadoOrigen.Rechazado) && origen.VersionAprobada != null);

    public async Task<Conexion?> ObtenerAsync(int id, CancellationToken ct = default) =>
        (await origenes.BuscarAsync(id, Filtro, ct))?.Vigente();

    public async Task<IReadOnlyList<Conexion>> ListarAsync(CancellationToken ct = default) =>
        (await origenes.ListarAsync(Filtro, ct)).Select(c => c.Vigente()).OfType<Conexion>().ToList();

    public Task<IReadOnlyList<int>> IdsAsync(CancellationToken ct = default) => origenes.IdsAsync(Filtro, ct);

    public static bool PuedeProbar(Conexion origen, string actor) => origen.Estado == EstadoOrigen.Aprobado
        || (origen.Estado == EstadoOrigen.Pendiente &&
            (string.Equals(origen.PropuestoPor, actor, StringComparison.OrdinalIgnoreCase)
             || string.Equals(origen.UltimaEdicionPor, actor, StringComparison.OrdinalIgnoreCase)));
}
