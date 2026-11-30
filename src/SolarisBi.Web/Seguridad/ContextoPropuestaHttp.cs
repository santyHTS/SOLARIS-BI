using SolarisBi.Aplicacion.Conectores;

namespace SolarisBi.Web.Seguridad;

internal sealed class ContextoPropuestaHttp(IHttpContextAccessor accesor, IWebHostEnvironment entorno, IConfiguration config)
    : IContextoPropuestaOrigen
{
    public bool EsSesionLocalDeDesarrollo =>
        accesor.HttpContext is { } c
        && c.User.Identity is { IsAuthenticated: true, Name: AccesoLocal.Usuario }
        && c.User.IsInRole("Administrador")
        && c.User.HasClaim(AccesoLocal.ClaimSesionDeDesarrollo, "1")
        && AccesoLocal.Permitido(c, entorno, config);
}
