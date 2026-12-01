using System.Text.Json;
using SolarisBi.Aplicacion.Motor;
using SolarisBi.Aplicacion.Seguridad;

namespace SolarisBi.Web.Endpoints;

public static class ModelosEndpoints
{
    public static void MapModelos(this WebApplication app)
    {
        var informes = app.MapGroup("/api/informes").RequireAuthorization();
        informes.MapGet("/", (ModelosDeEspacio caso, CancellationToken ct) => Responder(() => caso.InformesAsync(ct)));
        informes.MapGet("/{id:int}", (int id, ModelosDeEspacio caso, CancellationToken ct) =>
            Responder(() => caso.InformeGuardadoAsync(id, ct)));
        var g = app.MapGroup("/api/modelos").RequireAuthorization();
        g.MapGet("/", (ModelosDeEspacio caso, CancellationToken ct) => Responder(() => caso.ListarAsync(ct)));
        g.MapPost("/", (EdicionModelo p, ModelosDeEspacio caso, CancellationToken ct) => Responder(() => caso.CrearAsync(p, ct)));
        g.MapGet("/{id:int}", (int id, ModelosDeEspacio caso, CancellationToken ct) => Responder(() => caso.ObtenerAsync(id, ct)));
        g.MapPut("/{id:int}", (int id, EdicionModelo p, ModelosDeEspacio caso, CancellationToken ct) => Responder(() => caso.GuardarAsync(id, p, ct)));
        g.MapDelete("/{id:int}", (int id, ModelosDeEspacio caso, CancellationToken ct) => Controlado(async () =>
            await caso.BorrarAsync(id, ct) ? Results.NoContent() : Results.NotFound()));
        g.MapGet("/{id:int}/catalogo", (int id, ModelosDeEspacio caso, CancellationToken ct) => Responder(() => caso.CatalogoAsync(id, ct)));
        g.MapPost("/{id:int}/actualizar", (int id, ModelosDeEspacio caso, CancellationToken ct) => Controlado(async () =>
            await caso.ActualizarAsync(id, ct) ? Results.Accepted($"/api/modelos/{id}/estado", new { estado = "en cola" })
                : Results.Conflict(new { error = "Este modelo ya se está actualizando." })));
        g.MapGet("/{id:int}/estado", (int id, ModelosDeEspacio caso, CancellationToken ct) => Responder(() => caso.EstadoAsync(id, ct)));
        g.MapGet("/{id:int}/historial", (int id, ModelosDeEspacio caso, CancellationToken ct) => Responder(() => caso.HistorialAsync(id, ct)));
        g.MapGet("/{id:int}/informe", (int id, ModelosDeEspacio caso, CancellationToken ct) => Responder(() => caso.InformeAsync(id, ct)));
        g.MapPut("/{id:int}/informe", (int id, EdicionInforme p, ModelosDeEspacio caso, CancellationToken ct) =>
            Responder(() => caso.GuardarInformeAsync(id, p, ct)));
        g.MapPost("/{id:int}/consulta", (int id, ConsultaModelo q, bool? depurar, int? verComo, bool? omitirFilas,
            ConsultarModelo caso, CancellationToken ct) =>
            Responder(() => caso.EjecutarAsync(id, q, depurar == true, verComo, omitirFilas == true, ct)));
        g.MapPost("/{id:int}/consulta.csv", (int id, ConsultaModelo q, ConsultarModelo caso, CancellationToken ct) =>
            Controlado(async () => Results.File(await caso.ExportarAsync(id, q, ct), "text/csv; charset=utf-8", "datos.csv")));
        g.MapPost("/{id:int}/medidas/validar", (int id, ExpresionMedida p, ModelosDeEspacio caso, CancellationToken ct) =>
            Responder(() => caso.ValidarMedidaAsync(id, p, ct)));
        g.MapPost("/{id:int}/medidas/analizar", (int id, ExpresionMedida p, ModelosDeEspacio caso, CancellationToken ct) =>
            Responder(() => caso.AnalizarMedidaAsync(id, p, ct)));
        g.MapPost("/{id:int}/pasos/vista-previa", (int id, MuestraTransformacion p, ModelosDeEspacio caso, CancellationToken ct) =>
            Responder(() => caso.PrevisualizarAsync(id, p, ct)));
        g.MapGet("/{id:int}/relaciones/sugeridas", (int id, ModelosDeEspacio caso, CancellationToken ct) =>
            Responder(() => caso.SugerirRelacionesAsync(id, ct)));
        g.MapPost("/{id:int}/relaciones/analizar", (int id, PeticionAnalisisRelacion p, ModelosDeEspacio caso, CancellationToken ct) =>
            Responder(() => caso.AnalizarRelacionAsync(id, p, ct)));
        g.MapGet("/{id:int}/muestra", (int id, string tabla, int? filas, ModelosDeEspacio caso, CancellationToken ct) =>
            Responder(() => caso.MuestraTablaAsync(id, tabla, filas ?? 50, ct)));
        g.MapPost("/{id:int}/unificaciones/vista-previa", (int id, PeticionUnificacion p, ModelosDeEspacio caso, CancellationToken ct) =>
            Responder(() => caso.PrevisualizarUnificacionAsync(id, p, ct)));
    }

    private static Task<IResult> Responder<T>(Func<Task<T>> accion) => Controlado(async () =>
        await accion() is { } valor ? Results.Ok(valor) : Results.NotFound());

    private static async Task<IResult> Controlado(Func<Task<IResult>> accion)
    {
        try { return await accion(); }
        catch (ErrorPermisoEspacio e) { return Results.Json(new { error = e.Message }, statusCode: e.Estado); }
        catch (ErrorModelo e) { return Results.BadRequest(new { error = e.Message, posicion = e.Posicion }); }
        catch (ErrorPeticionModelo e) { return Results.BadRequest(new { error = e.Message }); }
        catch (OperationCanceledException) { return Results.StatusCode(499); }
        catch (InvalidOperationException e) { return Results.BadRequest(new { error = e.Message }); }
        catch (JsonException) { return Results.BadRequest(new { error = "La definición del modelo no es válida." }); }
    }
}
