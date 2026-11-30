using System.Security.Claims;
using System.Text.Json;
using SolarisBi.Aplicacion.Especificacion;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Persistencia;
using Microsoft.EntityFrameworkCore;

namespace SolarisBi.Web.Endpoints;

public record ImportarPeticion(string Markdown);

public static class EspecificacionesEndpoints
{
    const int MaxBytes = 2 * 1024 * 1024;

    public static void MapEspecificaciones(this WebApplication app)
    {
        var g = app.MapGroup("/api/especificaciones").RequireAuthorization();

        g.MapGet("/", async (BiContexto db) =>
            Results.Ok(await db.Especificaciones.OrderByDescending(e => e.Importada)
                .Select(e => new { e.Id, e.Titulo, e.Importada }).ToListAsync()));

        g.MapGet("/{id:int}", async (int id, BiContexto db) =>
        {
            var e = await db.Especificaciones.FindAsync(id);
            return e is null ? Results.NotFound() : Results.Ok(new
            {
                e.Id, e.Titulo, e.Importada, e.MarkdownSaneado,
                analisis = JsonSerializer.Deserialize<JsonElement>(e.AnalisisJson)
            });
        });

        g.MapPost("/", async (ImportarPeticion p, IAnalizadorEspecificacion an, BiContexto db, ClaimsPrincipal user) =>
        {
            if (!user.IsInRole("Administrador") && !user.IsInRole("Editor")) return Results.Forbid();
            if (string.IsNullOrWhiteSpace(p.Markdown)) return Results.BadRequest(new { error = "El documento está vacío." });
            if (System.Text.Encoding.UTF8.GetByteCount(p.Markdown) > MaxBytes)
                return Results.BadRequest(new { error = "El documento supera los 2 MB." });

            var r = an.Analizar(p.Markdown);
            var resumen = Resumen(r);
            var e = new DocumentoEspecificacion
            {
                Titulo = r.Titulo,
                MarkdownSaneado = r.MarkdownSaneado,
                AnalisisJson = JsonSerializer.Serialize(resumen),
                ImportadaPorId = int.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var uid) ? uid : null
            };
            db.Especificaciones.Add(e);
            db.Auditoria.Add(new RegistroAuditoria { Usuario = user.Identity!.Name!, Accion = "importar-especificacion", Detalle = r.Titulo });
            await db.SaveChangesAsync();
            return Results.Ok(new { e.Id, e.Titulo, analisis = resumen });
        });
    }

    // El análisis guardado no repite el Markdown: ya está, saneado, en la especificación.
    static object Resumen(ResultadoAnalisis r) => new
    {
        r.Titulo, r.Secciones, r.Fuentes, r.Tablas, r.VariablesEntorno, r.Modulos,
        r.Visualizaciones, r.Reglas, r.Avisos, r.SecretosTachados
    };
}

