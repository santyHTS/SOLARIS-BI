using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Web.Seguridad;
using System.Security.Claims;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;

namespace SolarisBi.Web.Endpoints;

public record PeticionLimitesOrigen(int Revision, LimitesConsulta Limites);

public static class LimitesOrigenEndpoints
{
    public static void MapLimitesOrigen(this WebApplication app)
    {
        var g = app.MapGroup("/api/conexiones/{id:int}").RequireAuthorization().AddEndpointFilter(new FiltroEspacio(TipoRecurso.Conexion));

        g.MapPut("/limites", async (int id, PeticionLimitesOrigen p, AjustarLimitesOrigen caso, ClaimsPrincipal u, CancellationToken ct) =>
            p.Limites is null ? Results.BadRequest(new { error = "Indica los límites de consulta." }) :
                SqlEquipoEndpoints.Responder(await caso.EjecutarAsync(id, p.Revision, p.Limites, u.Identity?.Name ?? "", Rol(u), ct)));

        g.MapGet("/pendiente/estimacion", async (int id, int revision, EstimarOrigen caso, ClaimsPrincipal u, CancellationToken ct) =>
            !u.IsInRole("Aprobador") && !u.IsInRole("Administrador") ? Results.Forbid() :
                Responder(await caso.EnRevisionAsync(id, revision, ct)));

        g.MapGet("/estimacion", async (int id, string? esquema, string nombre, int? filas, EstimarOrigen caso, ClaimsPrincipal u, CancellationToken ct) =>
            Responder(await caso.EjecutarAsync(id, new(esquema ?? "", nombre, ""), filas ?? 100, ct)));
    }

    private static IResult Responder(ResultadoEstimacionOrigen r) => r.Estimacion is { } e
        ? Results.Ok(e) : Results.BadRequest(new { error = r.Error });

    private static RolUsuario Rol(ClaimsPrincipal u) => u.IsInRole("Administrador") ? RolUsuario.Administrador
        : RolUsuario.Editor;
}
