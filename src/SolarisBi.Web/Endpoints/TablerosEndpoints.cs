using SolarisBi.Aplicacion.Seguridad;

namespace SolarisBi.Web.Endpoints;

public static class TablerosEndpoints
{
    public static void MapTableros(this WebApplication app)
    {
        var g = app.MapGroup("/api/tableros").RequireAuthorization();
        g.MapGet("/", (GestionTableros caso, CancellationToken ct) =>
            Responder(async () => Results.Ok(await caso.ListarAsync(ct))));
        g.MapGet("/{id:int}", (int id, GestionTableros caso, CancellationToken ct) =>
            Responder(async () => Results.Ok(await caso.ObtenerAsync(id, ct))));
        g.MapPost("/", (DatosTablero p, GestionTableros caso, CancellationToken ct) =>
            Responder(async () => Results.Ok(await caso.CrearAsync(p, ct))));
        g.MapPut("/{id:int}", (int id, DatosTablero p, GestionTableros caso, CancellationToken ct) =>
            Responder(async () => Results.Ok(await caso.ActualizarAsync(id, p, ct))));
        g.MapDelete("/{id:int}", (int id, GestionTableros caso, CancellationToken ct) =>
            Responder(async () => { await caso.BorrarAsync(id, ct); return Results.NoContent(); }));
    }

    private static async Task<IResult> Responder(Func<Task<IResult>> ejecutar)
    {
        try { return await ejecutar(); }
        catch (ErrorPermisoEspacio e) { return Results.Json(new { error = e.Message }, statusCode: e.Estado); }
    }
}
