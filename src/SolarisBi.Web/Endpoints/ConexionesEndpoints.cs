using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Web.Seguridad;
using System.Security.Claims;
using Microsoft.Data.SqlClient;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Conexiones;

namespace SolarisBi.Web.Endpoints;

public record ConexionPeticion(string Nombre, TipoConexion Tipo, Dictionary<string, string>? Parametros, Dictionary<string, string>? Secretos);
public record EditarConexionPeticion(string Nombre, TipoConexion Tipo, Dictionary<string, string>? Parametros,
    Dictionary<string, string>? Secretos, int Revision);
public record RevisionPeticion(int Revision, string? Motivo);
public record ConsultaPeticion(string? Nombre, string? Consulta);
public record ProbarPeticion(int Id);

public static class ConexionesEndpoints
{
    public static void MapConexiones(this WebApplication app)
    {
        var g = app.MapGroup("/api/conexiones").RequireAuthorization().AddEndpointFilter(new FiltroEspacio(TipoRecurso.Conexion));

        g.MapGet("/tipos", (ServicioConexiones s) => Results.Ok(s.Tipos.Select(c => new
        { tipo = c.Tipo.ToString(), nombre = c.Nombre, campos = c.Campos, limitaciones = c.Limitaciones })));

        g.MapGet("/", async (bool? gestion, ServicioConexiones s, ClaimsPrincipal u) =>
            Results.Ok(await s.ListarAsync(gestion == true)));

        g.MapGet("/pendientes", async (ServicioConexiones s, ClaimsPrincipal u) => PuedeRevisar(u)
            ? Results.Ok(await s.ListarAsync(gestion: true, pendientes: true)) : Results.Forbid());

        g.MapPost("/{id:int}/aprobar", (int id, RevisionPeticion p, AprobacionOrigenes a, ClaimsPrincipal u, CancellationToken ct) =>
            Resolver(id, p, a, u, DecisionOrigen.Aprobar, ct));
        g.MapPost("/{id:int}/rechazar", (int id, RevisionPeticion p, AprobacionOrigenes a, ClaimsPrincipal u, CancellationToken ct) =>
            Resolver(id, p, a, u, DecisionOrigen.Rechazar, ct));
        g.MapPost("/{id:int}/retirar", (int id, RevisionPeticion p, AprobacionOrigenes a, ClaimsPrincipal u, CancellationToken ct) =>
            Resolver(id, p, a, u, DecisionOrigen.Retirar, ct));
        g.MapGet("/{id:int}/pendiente/vista-previa", (int id, int revision, ServicioConexiones s, ClaimsPrincipal u, CancellationToken ct) =>
            !PuedeRevisar(u) ? Task.FromResult(Results.Forbid()) : Controlado(async () =>
                await s.VistaPreviaPendienteAsync(id, revision, ct) is { } v ? Results.Ok(v) : Results.NotFound()));

        // Qué variables de entorno hay para cada origen del equipo: nombres y si están puestas, nunca valores.
        g.MapGet("/origenes", (ServicioConexiones s, ClaimsPrincipal u) => Results.Ok(s.Origenes()));

        // Los DSN ODBC de este equipo, solo sus nombres: para elegirlos de una lista en vez de escribirlos.
        g.MapGet("/dsn", (ServicioConexiones s, ClaimsPrincipal u) => Results.Ok(s.NombresDsn()));

        g.MapPost("/", (ConexionPeticion p, ServicioConexiones s, ClaimsPrincipal u) =>
            Controlado(async () => Results.Ok(await s.CrearAsync(new(p.Nombre, p.Tipo, p.Parametros, p.Secretos), u.Identity!.Name!, Id(u)))));

        // Otra consulta SQL sobre la misma conexión (copia sus parámetros y secretos en el servidor).
        g.MapPost("/{id:int}/consulta", (int id, ConsultaPeticion p, ServicioConexiones s, ClaimsPrincipal u) =>
            Controlado(async () => Results.Ok(await s.CrearConsultaAsync(id, p.Nombre ?? "", p.Consulta ?? "", u.Identity!.Name!, Id(u),
                u.IsInRole("Administrador")))));

        g.MapPut("/{id:int}", (int id, EditarConexionPeticion p, ServicioConexiones s, ClaimsPrincipal u) =>
            Controlado(async () =>
            {
                if (p.Revision <= 0) return Results.BadRequest(new { error = "Indica la revisión que vas a editar." });
                return await s.ActualizarAsync(id, new(p.Nombre, p.Tipo, p.Parametros, p.Secretos), u.Identity!.Name!, p.Revision, u.IsInRole("Administrador")) is { } v
                    ? Results.Ok(v) : Results.NotFound();
            }));

        g.MapDelete("/{id:int}", (int id, ServicioConexiones s, ClaimsPrincipal u) =>
            Controlado(async () => await s.BorrarAsync(id, u.Identity!.Name!) ? Results.NoContent() : Results.NotFound()));

        g.MapPost("/probar", (ProbarPeticion p, ServicioConexiones s, ClaimsPrincipal u, CancellationToken ct) =>
            Controlado(async () => Results.Ok(await s.ProbarAsync(p.Id, u.Identity!.Name!, ct))));

        g.MapGet("/{id:int}/objetos", (int id, ServicioConexiones s, ClaimsPrincipal u, CancellationToken ct) =>
            Controlado(async () => Results.Ok(await s.ObjetosAsync(id, ct))));

        g.MapGet("/{id:int}/columnas", (int id, string esquema, string nombre, ServicioConexiones s, ClaimsPrincipal u, CancellationToken ct) =>
            Controlado(async () => Results.Ok(await s.ColumnasAsync(id, new(esquema ?? "", nombre, ""), ct))));

        g.MapGet("/{id:int}/vista-previa", (int id, string esquema, string nombre, int? filas, ServicioConexiones s, ClaimsPrincipal u, CancellationToken ct) =>
            Controlado(async () => Results.Ok(await s.VistaPreviaAsync(id, new(esquema ?? "", nombre, ""), filas ?? 100, u.Identity!.Name!, ct))));
    }

    static bool PuedeRevisar(ClaimsPrincipal u) => u.IsInRole("Administrador") || u.IsInRole("Aprobador");

    static async Task<IResult> Resolver(int id, RevisionPeticion p, AprobacionOrigenes a, ClaimsPrincipal u,
        DecisionOrigen decision, CancellationToken ct)
    {
        if (!PuedeRevisar(u)) return Results.Forbid();
        var rol = u.IsInRole("Administrador") ? RolUsuario.Administrador : RolUsuario.Aprobador;
        var r = await a.ResolverAsync(id, p.Revision, u.Identity?.Name ?? "", rol, decision, p.Motivo, ct);
        return r switch
        {
            ResultadoRevision.Aplicada => Results.NoContent(),
            ResultadoRevision.NoExiste => Results.NotFound(),
            ResultadoRevision.Prohibida => Results.Json(new { error = "La revisión exige una cuenta distinta de las que propusieron o editaron el origen." }, statusCode: 403),
            ResultadoRevision.Invalida => Results.BadRequest(new { error = "Escribe un motivo de 4 a 500 caracteres." }),
            ResultadoRevision.ExcedeTope => Results.Conflict(new { error = "La propuesta supera el tope global. Ajusta sus límites antes de aprobar." }),
            ResultadoRevision.SqlBaseRestringido => Results.Conflict(new { error = "El SQL debe proponerse en una consulta derivada del equipo." }),
            _ => Results.Conflict(new { error = "La propuesta cambió. Actualiza la lista antes de revisarla." })
        };
    }

    static int? Id(ClaimsPrincipal u) => int.TryParse(u.FindFirstValue(ClaimTypes.NameIdentifier), out var i) ? i : null;

    /// <summary>Errores esperados → 400 con mensaje claro; el resto → 502 sin detalles internos.</summary>
    static async Task<IResult> Controlado(Func<Task<IResult>> accion)
    {
        try { return await accion(); }
        catch (ErrorValidacion e) { return Results.BadRequest(new { error = e.Message }); }
        catch (ConflictoEdicionOrigen e) { return Results.Conflict(new { error = e.Message }); }
        catch (InvalidOperationException e) { return Results.BadRequest(new { error = e.Message }); }
        catch (OperationCanceledException) { return Results.StatusCode(499); }
        // El servicio ya entrega estos mensajes sin secretos.
        catch (ErrorOrigen e) { return Results.Json(new { error = "El origen de datos devolvió un error: " + Corto(e.Message) }, statusCode: 502); }
        catch (Exception e) when (e is SqlException or System.Data.Common.DbException or IOException or TimeoutException)
        { return Results.Json(new { error = "El origen no respondió correctamente a la consulta." }, statusCode: 502); }
    }

    static string Corto(string m) => m.Length > 300 ? m[..300] + "…" : m;
}
