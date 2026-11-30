using System.Security.Claims;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;

namespace SolarisBi.Web.Seguridad;

internal sealed class UsuarioActualHttp(IHttpContextAccessor accesor) : UsuarioActualBase
{
    private ClaimsPrincipal? Usuario => accesor.HttpContext?.User;
    public override int? Id => int.TryParse(Usuario?.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
    protected override string Cuenta => Usuario?.Identity?.Name ?? "";
    public override RolUsuario? RolGlobal => Enum.TryParse<RolUsuario>(Usuario?.FindFirstValue(ClaimTypes.Role), out var rol) ? rol : null;
    public override bool EsSesionLocal => Usuario?.FindFirstValue("solaris.sesion-local-desarrollo") == "1";
    public override int EspacioActivo => int.TryParse(accesor.HttpContext?.Request.Headers["X-Espacio-Solaris"], out var id) && id > 0
        ? id : Espacio.General;

    public override Task<RolEspacio?> RolEnAsync(int espacio, CancellationToken ct) =>
        Id is { } id && accesor.HttpContext is { } solicitud
            ? solicitud.RequestServices.GetRequiredService<IPermisosEspacios>().RolEnAsync(id, espacio, ct)
            : Task.FromResult<RolEspacio?>(null);
}
