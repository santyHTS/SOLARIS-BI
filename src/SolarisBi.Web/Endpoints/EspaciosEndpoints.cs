using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Web.Seguridad;

namespace SolarisBi.Web.Endpoints;

internal static class EspaciosEndpoints
{
    internal sealed record CompartirPeticion(bool Compartir);
    internal sealed record AtributoPeticion(string? Valor);

    internal static void MapEspacios(this WebApplication app)
    {
        var espacios = app.MapGroup("/api/espacios").RequireAuthorization();
        espacios.MapGet("/", (GestionEspacios caso, CancellationToken ct) => Responder(async () => Results.Ok(await caso.ListarAsync(ct))));
        espacios.MapPost("/", (DatosEspacio p, GestionEspacios caso, CancellationToken ct) =>
            Responder(async () => Results.Ok(await caso.CrearAsync(p, ct))));
        espacios.MapGet("/{espacio:int}/miembros", (int espacio, GestionEspacios caso, CancellationToken ct) =>
            Responder(async () => Results.Ok(await caso.MiembrosAsync(espacio, ct))));
        espacios.MapPost("/{espacio:int}/cuentas", (int espacio, AltaCuentaEspacio p, GestionEspacios caso, CancellationToken ct) =>
            Responder(async () => { await caso.CrearCuentaAsync(espacio, p, ct); return Results.NoContent(); }));
        espacios.MapPut("/{espacio:int}/miembros", (int espacio, DatosMiembro p, GestionEspacios caso, CancellationToken ct) =>
            Responder(async () => { await caso.CambiarMiembroAsync(espacio, p, ct); return Results.NoContent(); }));
        espacios.MapGet("/{espacio:int}/origenes", (int espacio, GestionEspacios caso, CancellationToken ct) =>
            Responder(async () => Results.Ok(await caso.OrigenesAsync(espacio, ct))));
        espacios.MapDelete("/{espacio:int}", (int espacio, GestionEspacios caso, CancellationToken ct) =>
            Responder(async () => { await caso.ArchivarAsync(espacio, ct); return Results.NoContent(); }));
        espacios.MapPut("/{espacio:int}/origenes/{conexion:int}", (int espacio, int conexion, CompartirPeticion p,
            GestionEspacios caso, CancellationToken ct) =>
            Responder(async () => { await caso.CompartirAsync(espacio, conexion, p.Compartir, ct); return Results.NoContent(); }));

        var filas = app.MapGroup("/api/modelos/{id:int}/reglas-filas").RequireAuthorization()
            .AddEndpointFilter(new FiltroEspacio(TipoRecurso.Modelo));
        filas.MapGet("/", (int id, SeguridadFilas caso, CancellationToken ct) =>
            Responder(async () => Results.Ok(await caso.ListarAsync(id, ct))));
        filas.MapPost("/", (int id, ReglaFilasPeticion p, SeguridadFilas caso, CancellationToken ct) =>
            Responder(async () => Results.Ok(await caso.GuardarAsync(id, null, p, ct))));
        filas.MapPut("/{regla:int}", (int id, int regla, ReglaFilasPeticion p, SeguridadFilas caso, CancellationToken ct) =>
            Responder(async () => Results.Ok(await caso.GuardarAsync(id, regla, p, ct))));
        filas.MapDelete("/{regla:int}", (int id, int regla, SeguridadFilas caso, CancellationToken ct) =>
            Responder(async () => { await caso.QuitarAsync(id, regla, ct); return Results.NoContent(); }));
        // Acceso por informe: quién abre el modelo y si es Editor o Lector.
        var accesos = app.MapGroup("/api/modelos/{id:int}").RequireAuthorization().AddEndpointFilter(new FiltroEspacio(TipoRecurso.Modelo));
        accesos.MapGet("/accesos", (int id, GestionAccesosModelo caso, CancellationToken ct) =>
            Responder(async () => Results.Ok(await caso.ListarAsync(id, ct))));
        accesos.MapPut("/accesos", (int id, DatosAcceso p, GestionAccesosModelo caso, CancellationToken ct) =>
            Responder(async () => { await caso.GuardarAsync(id, p, ct); return Results.NoContent(); }));
        accesos.MapGet("/accesos/cuentas", (int id, string? buscar, GestionAccesosModelo caso, CancellationToken ct) =>
            Responder(async () => Results.Ok(await caso.CuentasAsync(id, buscar, ct))));
        accesos.MapGet("/mi-acceso", (int id, GestionAccesosModelo caso, CancellationToken ct) =>
            Responder(async () => Results.Ok(await caso.MiAccesoAsync(id, ct))));

        app.MapPut("/api/usuarios/{id:int}/atributos/{clave}", (int id, string clave, AtributoPeticion p,
            SeguridadFilas caso, CancellationToken ct) =>
            Responder(async () => { await caso.AtributoAsync(id, clave, p.Valor, ct); return Results.NoContent(); }))
            .RequireAuthorization();
    }

    private static async Task<IResult> Responder(Func<Task<IResult>> ejecutar)
    {
        try { return await ejecutar(); }
        catch (ErrorPermisoEspacio e) { return Results.Json(new { error = e.Message }, statusCode: e.Estado); }
    }
}
