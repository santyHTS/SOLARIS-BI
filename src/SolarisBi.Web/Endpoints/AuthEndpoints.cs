using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Persistencia;
using SolarisBi.Web.Seguridad;

namespace SolarisBi.Web.Endpoints;

public record EntrarPeticion(string Usuario, string Contrasena);
public record InicializarPeticion(string Usuario, string Nombre, string Contrasena);

public static class AuthEndpoints
{
    const int MaxIntentos = 5;
    static readonly TimeSpan Bloqueo = TimeSpan.FromMinutes(10);

    public static void MapAuth(this WebApplication app)
    {
        var g = app.MapGroup("/api/auth");

        // La primera vez no hay usuarios con contraseña: se crea el administrador. Después queda cerrado.
        // (El usuario del modo sin inicio de sesión no tiene contraseña y no cuenta.)
        g.MapGet("/estado", async (BiContexto db, HttpContext ctx, IWebHostEnvironment env, IConfiguration cfg) =>
            Results.Ok(new
            {
                necesitaConfiguracion = !await db.Usuarios.AnyAsync(u => u.HashContrasena != ""),
                // En este equipo se entra sin contraseña como administrador; desde la red, si está activado, como Lector.
                sinInicioDeSesion = AccesoLocal.Permitido(ctx, env, cfg) || AccesoLocal.LectorEnRed(ctx, cfg),
                // El primer administrador solo se crea desde el propio equipo: si la aplicación escucha en la red,
                // nadie desde otro equipo puede adelantarse y quedarse con la cuenta.
                inicializarAqui = AccesoLocal.DesdeEsteEquipo(ctx),
            }));

        // Un botón entra sin usuario ni contraseña: en este equipo como administrador (modo de desarrollo) o, desde la red y si
        // está activado, como Lector. Fuera de esas condiciones no existe (404).
        g.MapPost("/entrar-local", async (BiContexto db, HttpContext ctx, IWebHostEnvironment env, IConfiguration cfg) =>
        {
            var local = AccesoLocal.Permitido(ctx, env, cfg);
            if (!local && !AccesoLocal.LectorEnRed(ctx, cfg)) return Results.NotFound();
            var nombre = local ? AccesoLocal.Usuario : AccesoLocal.UsuarioRed;
            var rol = local ? RolUsuario.Administrador : RolUsuario.Lector;
            var u = await db.Usuarios.FirstOrDefaultAsync(x => x.NombreUsuario == nombre);
            if (u is null)
            {
                // Sin hash: con este usuario no se puede entrar por el formulario normal.
                u = new Usuario { NombreUsuario = nombre, NombreVisible = local ? "Acceso local" : "Acceso libre (red)", HashContrasena = "", Rol = rol };
                db.Usuarios.Add(u);
            }
            else if (u.HashContrasena != "") return Results.Conflict(new { error = $"Ya existe una cuenta real llamada «{nombre}»." });
            u.Rol = rol; // la cuenta de la red nunca pasa de Lector, aunque alguien la hubiera cambiado
            db.Auditoria.Add(new RegistroAuditoria
            {
                Usuario = u.NombreUsuario, Accion = "entrar-sin-sesion",
                Detalle = local ? "" : $"desde {ctx.Connection.RemoteIpAddress}",
            });
            await db.SaveChangesAsync();
            await Iniciar(ctx, u, sesionLocalDeDesarrollo: local);
            return Results.Ok(Yo(u));
        });

        g.MapPost("/inicializar", async (InicializarPeticion p, BiContexto db, IHasheadorContrasena h, HttpContext ctx) =>
        {
            if (!AccesoLocal.DesdeEsteEquipo(ctx))
                return Results.Json(new { error = "La primera cuenta de administrador solo se crea desde el equipo donde está SOLARIS BI (http://localhost)." }, statusCode: 403);
            if (await db.Usuarios.AnyAsync(u => u.HashContrasena != "")) return Results.Conflict(new { error = "Ya está configurado." });
            var error = Validar(p.Usuario, p.Contrasena);
            if (error is not null) return Results.BadRequest(new { error });
            var u = new Usuario
            {
                NombreUsuario = p.Usuario.Trim().ToLowerInvariant(),
                NombreVisible = string.IsNullOrWhiteSpace(p.Nombre) ? p.Usuario : p.Nombre.Trim(),
                HashContrasena = h.Hashear(p.Contrasena),
                Rol = RolUsuario.Administrador
            };
            db.Usuarios.Add(u);
            db.Auditoria.Add(new RegistroAuditoria { Usuario = u.NombreUsuario, Accion = "inicializar", Detalle = "Administrador creado" });
            await db.SaveChangesAsync();
            await Iniciar(ctx, u);
            return Results.Ok(Yo(u));
        });

        g.MapPost("/entrar", async (EntrarPeticion p, BiContexto db, IHasheadorContrasena h, HttpContext ctx) =>
        {
            var nombre = (p.Usuario ?? "").Trim().ToLowerInvariant();
            var u = await db.Usuarios.FirstOrDefaultAsync(x => x.NombreUsuario == nombre);
            // Mismo mensaje exista o no el usuario, para no revelar cuentas.
            var generico = Results.Json(new { error = "Usuario o contraseña incorrectos." }, statusCode: 401);
            if (u is null) { h.Verificar("x", h.Hashear("y")); return generico; }
            if (u.BloqueadoHasta is { } hasta && hasta > DateTime.UtcNow)
                return Results.Json(new { error = "Cuenta bloqueada temporalmente. Inténtalo más tarde." }, statusCode: 429);
            if (!h.Verificar(p.Contrasena ?? "", u.HashContrasena))
            {
                u.IntentosFallidos++;
                if (u.IntentosFallidos >= MaxIntentos) { u.BloqueadoHasta = DateTime.UtcNow + Bloqueo; u.IntentosFallidos = 0; }
                db.Auditoria.Add(new RegistroAuditoria { Usuario = nombre, Accion = "entrar-fallido" });
                await db.SaveChangesAsync();
                return generico;
            }
            u.IntentosFallidos = 0; u.BloqueadoHasta = null;
            db.Auditoria.Add(new RegistroAuditoria { Usuario = nombre, Accion = "entrar" });
            await db.SaveChangesAsync();
            await Iniciar(ctx, u);
            return Results.Ok(Yo(u));
        });

        g.MapPost("/salir", async (HttpContext ctx) => { await ctx.SignOutAsync("Cookies"); return Results.NoContent(); });

        g.MapGet("/yo", (ClaimsPrincipal user) =>
            user.Identity?.IsAuthenticated == true
                ? Results.Ok(new { usuario = user.Identity.Name, nombre = user.FindFirstValue("nombre"), rol = user.FindFirstValue(ClaimTypes.Role) })
                : Results.Unauthorized());
    }

    static string? Validar(string usuario, string contrasena)
    {
        if (string.IsNullOrWhiteSpace(usuario) || usuario.Trim().Length < 3) return "El usuario necesita al menos 3 caracteres.";
        if (contrasena is null || contrasena.Length < 12) return "La contraseña necesita al menos 12 caracteres.";
        return null;
    }

    static object Yo(Usuario u) => new { usuario = u.NombreUsuario, nombre = u.NombreVisible, rol = u.Rol.ToString() };

    static Task Iniciar(HttpContext ctx, Usuario u, bool sesionLocalDeDesarrollo = false)
    {
        var id = new ClaimsIdentity(new[]
        {
            new Claim(ClaimTypes.NameIdentifier, u.Id.ToString()),
            new Claim(ClaimTypes.Name, u.NombreUsuario),
            new Claim("nombre", u.NombreVisible),
            new Claim(ClaimTypes.Role, u.Rol.ToString()),
        }, "Cookies");
        if (sesionLocalDeDesarrollo)
            id.AddClaim(new Claim(AccesoLocal.ClaimSesionDeDesarrollo, "1"));
        return ctx.SignInAsync("Cookies", new ClaimsPrincipal(id));
    }
}
