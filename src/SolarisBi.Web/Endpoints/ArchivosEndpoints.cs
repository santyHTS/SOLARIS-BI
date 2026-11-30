using SolarisBi.Aplicacion.Seguridad;

namespace SolarisBi.Web.Endpoints;

public static class ArchivosEndpoints
{
    public static void MapArchivos(this WebApplication app, long maximo)
    {
        var g = app.MapGroup("/api/archivos").RequireAuthorization();
        g.MapGet("/", (ArchivosDeEspacio caso, CancellationToken ct) =>
            Responder(async () => Results.Ok(await caso.ListarAsync(ct))));
        g.MapPost("/", (HttpRequest solicitud, ArchivosDeEspacio caso, CancellationToken ct) => Responder(async () =>
        {
            await caso.AutorizarSubidaAsync(ct);
            if (!solicitud.HasFormContentType) return Results.BadRequest(new { error = "Envía el archivo como formulario." });
            var formulario = await solicitud.ReadFormAsync(ct);
            if (formulario.Files.Count != 1) return Results.BadRequest(new { error = "Envía un solo archivo." });
            var archivo = formulario.Files[0];
            await using var datos = archivo.OpenReadStream();
            return Results.Ok(await caso.SubirAsync(archivo.FileName, datos, archivo.Length, ct));
        })).WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(maximo + 1_000_000));
    }

    private static async Task<IResult> Responder(Func<Task<IResult>> ejecutar)
    {
        try { return await ejecutar(); }
        catch (ErrorPermisoEspacio e) { return Results.Json(new { error = e.Message }, statusCode: e.Estado); }
        catch (InvalidDataException) { return Results.BadRequest(new { error = "El formulario no es válido o supera el tamaño permitido." }); }
    }
}
