using System.Net;

namespace SolarisBi.Web.Seguridad;

/// <summary>
/// Modo temporal «sin inicio de sesión» para trabajar en el propio equipo. Solo vale si se cumple TODO a la vez:
/// entorno de desarrollo, opción «Acceso:SinInicioDeSesion» activada, petición desde este mismo equipo,
/// dirección «localhost» (evita que una web ajena apunte su dominio a 127.0.0.1) y sin proxy delante.
/// En un servidor (Production) no se puede activar. Para volver a pedir usuario: poner la opción en false.
/// </summary>
public static class AccesoLocal
{
    public const string Usuario = "acceso-local";
    internal const string ClaimSesionDeDesarrollo = "solaris.sesion-local-desarrollo";
    /// <summary>Cuenta sin contraseña con la que entra, como Lector, quien llega por la red cuando el acceso libre está activado.</summary>
    public const string UsuarioRed = "acceso-red";

    /// <summary>
    /// Acceso libre desde la red, SOLO como Lector (ver portal e informes; nada de conexiones, SQL ni cambios).
    /// Opción «Acceso:LectorSinSesionEnRed». Lo que llega desde este mismo equipo no entra por aquí: eso es el acceso local.
    /// </summary>
    public static bool LectorEnRed(bool activado, IPAddress? origen, bool hayProxy) => activado && !DesdeEsteEquipo(origen, hayProxy);

    public static bool LectorEnRed(HttpContext c, IConfiguration cfg) =>
        LectorEnRed(cfg.GetValue<bool>("Acceso:LectorSinSesionEnRed"), c.Connection.RemoteIpAddress, HayProxy(c));
    static readonly string[] Nombres = { "localhost", "127.0.0.1", "[::1]" };

    public static bool Permitido(bool esDesarrollo, bool activado, IPAddress? origen, string host, bool hayProxy) =>
        esDesarrollo && activado && !hayProxy
        && origen is not null && IPAddress.IsLoopback(origen)
        && Nombres.Contains(host, StringComparer.OrdinalIgnoreCase);

    /// <summary>
    /// La petición viene de este mismo equipo (no de otro de la red) y sin proxy delante. Sin dirección = servidor de pruebas en
    /// memoria, que no tiene red. Sirve para lo que solo se debe poder hacer sentado delante del equipo, como crear el primer administrador.
    /// </summary>
    public static bool DesdeEsteEquipo(IPAddress? origen, bool hayProxy) => !hayProxy && (origen is null || IPAddress.IsLoopback(origen));

    public static bool DesdeEsteEquipo(HttpContext c) => DesdeEsteEquipo(c.Connection.RemoteIpAddress, HayProxy(c));

    static bool HayProxy(HttpContext c) =>
        c.Request.Headers.ContainsKey("Forwarded") || c.Request.Headers.ContainsKey("X-Real-IP")
        || c.Request.Headers.Keys.Any(h => h.StartsWith("X-Forwarded-", StringComparison.OrdinalIgnoreCase));

    public static bool Permitido(HttpContext c, IWebHostEnvironment entorno, IConfiguration cfg) =>
        Permitido(entorno.IsDevelopment(), cfg.GetValue<bool>("Acceso:SinInicioDeSesion"),
            c.Connection.RemoteIpAddress, c.Request.Host.Host, HayProxy(c));
}
