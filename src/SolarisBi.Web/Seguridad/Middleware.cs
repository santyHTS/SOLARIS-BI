namespace SolarisBi.Web.Seguridad;

public class CabecerasSeguridad
{
    readonly RequestDelegate _sig;
    public CabecerasSeguridad(RequestDelegate sig) => _sig = sig;

    public Task InvokeAsync(HttpContext c)
    {
        var h = c.Response.Headers;
        h["Content-Security-Policy"] =
            "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
            "connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
        h["X-Content-Type-Options"] = "nosniff";
        h["Referrer-Policy"] = "no-referrer";
        h["X-Frame-Options"] = "DENY";
        return _sig(c);
    }
}

/// <summary>
/// Defensa CSRF: las peticiones que cambian datos deben llevar la cabecera X-Solaris-Csrf.
/// Un sitio ajeno no puede añadirla sin pasar por CORS, que aquí está cerrado.
/// </summary>
public class ProteccionCsrf
{
    readonly RequestDelegate _sig;
    public ProteccionCsrf(RequestDelegate sig) => _sig = sig;

    public Task InvokeAsync(HttpContext c)
    {
        var m = c.Request.Method;
        var cambia = m is "POST" or "PUT" or "PATCH" or "DELETE";
        if (cambia && c.Request.Path.StartsWithSegments("/api") && c.Request.Headers["X-Solaris-Csrf"] != "1")
        {
            c.Response.StatusCode = 400;
            return c.Response.WriteAsJsonAsync(new { error = "Falta la cabecera de protección CSRF." });
        }
        return _sig(c);
    }
}
