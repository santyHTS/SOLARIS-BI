using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Web.Seguridad;
using System.Security.Claims;
using SolarisBi.Infraestructura.Conexiones;
using SolarisBi.Infraestructura.Portal;

namespace SolarisBi.Web.Endpoints;

/// <summary>Portal de áreas y módulos. Verlo exige sesión; cambiarlo, ser administrador.</summary>
public static class PortalEndpoints
{
    public static void MapPortal(this WebApplication app)
    {
        app.MapGet("/api/portal", async (ServicioPortal s) => Results.Ok(await s.ListarAsync())).RequireAuthorization();

        var g = app.MapGroup("/api/areas").RequireAuthorization();
        g.MapPost("/", (DatosArea d, ServicioPortal s, ClaimsPrincipal u) =>
            Admin(u, async () => Results.Ok(await s.CrearAsync(d, u.Identity!.Name!))));
        g.MapPut("/{id:int}", (int id, DatosArea d, ServicioPortal s, ClaimsPrincipal u) =>
            Admin(u, async () => await s.EditarAsync(id, d, u.Identity!.Name!) ? Results.NoContent() : Results.NotFound()));
        g.MapDelete("/{id:int}", (int id, ServicioPortal s, ClaimsPrincipal u) =>
            Admin(u, async () => await s.BorrarAsync(id, u.Identity!.Name!) ? Results.NoContent() : Results.NotFound()));

        g.MapGet("/{id:int}/logo", async (int id, ServicioPortal s) =>
            await s.LogoAsync(id) is { } logo ? Results.File(logo.Ruta, logo.Tipo) : Results.NotFound());
        g.MapPut("/{id:int}/logo", (int id, HttpRequest req, ServicioPortal s, ClaimsPrincipal u) =>
            Admin(u, async () =>
            {
                if (!req.HasFormContentType) return Results.BadRequest(new { error = "Envía la imagen como formulario." });
                var f = (await req.ReadFormAsync()).Files.FirstOrDefault();
                if (f is null || f.Length == 0) return Results.BadRequest(new { error = "No se recibió ninguna imagen." });
                if (f.Length > ServicioPortal.MaxBytesLogo) return Results.BadRequest(new { error = "El logo no puede pesar más de 1 MB." });
                using var ms = new MemoryStream();
                await f.CopyToAsync(ms);
                return await s.GuardarLogoAsync(id, ms.ToArray(), u.Identity!.Name!) ? Results.NoContent() : Results.NotFound();
            })).DisableAntiforgery().WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(ServicioPortal.MaxBytesLogo + 100_000));
        g.MapDelete("/{id:int}/logo", (int id, ServicioPortal s, ClaimsPrincipal u) =>
            Admin(u, async () => await s.QuitarLogoAsync(id, u.Identity!.Name!) ? Results.NoContent() : Results.NotFound()));

        app.MapPut("/api/modelos/{id:int}/modulo", (int id, DatosModulo d, ServicioPortal s, ClaimsPrincipal u) =>
            Admin(u, async () => await s.AsignarAsync(id, d, u.Identity!.Name!) ? Results.NoContent() : Results.NotFound()))
            .RequireAuthorization().AddEndpointFilter(new FiltroEspacio(TipoRecurso.Modelo));
    }

    static async Task<IResult> Admin(ClaimsPrincipal u, Func<Task<IResult>> accion)
    {
        if (!u.IsInRole("Administrador")) return Results.Forbid();
        try { return await accion(); }
        catch (ErrorValidacion e) { return Results.BadRequest(new { error = e.Message }); }
    }
}
