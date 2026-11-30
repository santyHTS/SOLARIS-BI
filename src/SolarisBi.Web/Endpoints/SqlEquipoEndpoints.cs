using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Web.Seguridad;
using System.Security.Claims;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;

namespace SolarisBi.Web.Endpoints;

public record PeticionSqlEquipo(int Revision, string? Sql);

public static class SqlEquipoEndpoints
{
    public static void MapSqlEquipo(this WebApplication app)
    {
        var g = app.MapGroup("/api/conexiones/{id:int}").RequireAuthorization().AddEndpointFilter(new FiltroEspacio(TipoRecurso.Conexion));

        g.MapPut("/sql-equipo", async (int id, PeticionSqlEquipo p, SqlEquipo caso, ClaimsPrincipal u, CancellationToken ct) =>
            Responder(await caso.EditarAsync(new(id, p.Revision, p.Sql, u.Identity?.Name ?? "", Rol(u)), ct)));
        g.MapPost("/sql-equipo/restaurar", async (int id, PeticionSqlEquipo p, SqlEquipo caso, ClaimsPrincipal u, CancellationToken ct) =>
            Responder(await caso.RestaurarAsync(new(id, p.Revision, null, u.Identity?.Name ?? "", Rol(u)), ct)));
        g.MapGet("/pendiente/diff", async (int id, int revision, SqlEquipo caso, ClaimsPrincipal u, CancellationToken ct) =>
            Rol(u) == RolUsuario.Lector ? Results.Forbid()
                : await caso.CompararAsync(id, revision, Rol(u), ct) is { } v ? Results.Ok(v) : Results.NotFound());
    }

    private static RolUsuario Rol(ClaimsPrincipal u) => u.IsInRole("Administrador") ? RolUsuario.Administrador
        : u.IsInRole("Aprobador") ? RolUsuario.Aprobador : RolUsuario.Lector;

    internal static IResult Responder(ResultadoCambioOrigen r) => r.Estado switch
    {
        EstadoCambioOrigen.Guardada => Results.Ok(new { r.Revision, estado = r.EstadoOrigen }),
        EstadoCambioOrigen.Prohibida => Results.Forbid(),
        EstadoCambioOrigen.NoExiste => Results.NotFound(),
        EstadoCambioOrigen.Invalida => Results.BadRequest(new { error = r.Error }),
        _ => Results.Conflict(new { error = r.Error ?? "La revisión cambió. Vuelve a abrir el origen." })
    };
}
