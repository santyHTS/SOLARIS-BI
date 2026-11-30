using SolarisBi.Dominio;

namespace SolarisBi.Aplicacion.Seguridad;

public sealed record EspacioVista(int Id, string Nombre, string Descripcion, RolEspacio Rol);
public sealed record OrigenCompartidoVista(int Id, string Etiqueta, bool Compartido);
public sealed record MiembroVista(int UsuarioId, string Cuenta, RolEspacio Rol);
public sealed record DatosEspacio(string Nombre, string? Descripcion);
public sealed record AltaCuentaEspacio(string Cuenta, string Contrasena, RolUsuario RolGlobal, RolEspacio Rol);
public sealed record DatosMiembro(string Cuenta, RolEspacio? Rol);

public interface IRepositorioEspacios
{
    Task<IReadOnlyList<EspacioVista>> ListarAsync(int usuarioId, bool administrador, CancellationToken ct);
    Task<EspacioVista> CrearAsync(DatosEspacio datos, int usuarioId, string actor, CancellationToken ct);
    Task CrearCuentaAsync(int espacio, Usuario cuenta, RolEspacio rol, int actorId, string actor, CancellationToken ct);
    Task<IReadOnlyList<MiembroVista>> MiembrosAsync(int espacio, CancellationToken ct);
    Task CambiarMiembroAsync(int espacio, DatosMiembro datos, int usuarioId, string actor, CancellationToken ct);
    Task<IReadOnlyList<OrigenCompartidoVista>> OrigenesAsync(int espacio, CancellationToken ct);
    Task ArchivarAsync(int espacio, string actor, CancellationToken ct);
    Task CompartirAsync(int espacio, int conexion, bool compartir, string actor, CancellationToken ct);
}

public sealed class GestionEspacios(IUsuarioActual usuario, AutorizacionEspacios permisos, IRepositorioEspacios repositorio, IHasheadorContrasena contrasenas)
{
    private int Id => usuario.Id ?? throw AutorizacionEspacios.Prohibido();

    public Task<IReadOnlyList<EspacioVista>> ListarAsync(CancellationToken ct) =>
        repositorio.ListarAsync(Id, usuario.RolGlobal == RolUsuario.Administrador, ct);

    public Task<EspacioVista> CrearAsync(DatosEspacio datos, CancellationToken ct)
    {
        if (usuario.RolGlobal is not (RolUsuario.Administrador or RolUsuario.Editor)) throw AutorizacionEspacios.Prohibido();
        var nombre = (datos.Nombre ?? "").Trim();
        var descripcion = (datos.Descripcion ?? "").Trim();
        if (nombre.Length is < 2 or > 80 || descripcion.Length > 500)
            throw new ErrorPermisoEspacio(400, "El nombre debe tener de 2 a 80 caracteres y la descripción hasta 500.");
        return repositorio.CrearAsync(new(nombre, descripcion), Id, usuario.Nombre, ct);
    }

    public async Task<IReadOnlyList<MiembroVista>> MiembrosAsync(int espacio, CancellationToken ct)
    {
        await permisos.ExigirAsync(espacio, AccionEspacio.Administrar, ct);
        return await repositorio.MiembrosAsync(espacio, ct);
    }

    public async Task CrearCuentaAsync(int espacio, AltaCuentaEspacio alta, CancellationToken ct)
    {
        if (usuario.RolGlobal != RolUsuario.Administrador) throw AutorizacionEspacios.Prohibido();
        await permisos.ExigirAsync(espacio, AccionEspacio.Administrar, ct);
        var cuenta = (alta.Cuenta ?? "").Trim().ToLowerInvariant();
        if (cuenta.Length is < 3 or > 80 || cuenta is "acceso-local" or "acceso-red" ||
            cuenta.Any(c => !char.IsLetterOrDigit(c) && c is not ('.' or '-' or '_')) ||
            alta.Contrasena is not { Length: >= 12 and <= 512 } ||
            alta.RolGlobal is not (RolUsuario.Lector or RolUsuario.Editor or RolUsuario.Aprobador) || !Enum.IsDefined(alta.Rol))
            throw new ErrorPermisoEspacio(400, "Revisa la cuenta, los roles y la contraseña de al menos 12 caracteres.");
        var datos = new Usuario
        {
            NombreUsuario = cuenta, NombreVisible = cuenta, Rol = alta.RolGlobal,
            HashContrasena = contrasenas.Hashear(alta.Contrasena)
        };
        await repositorio.CrearCuentaAsync(espacio, datos, alta.Rol, Id, usuario.Nombre, ct);
    }

    public async Task CambiarMiembroAsync(int espacio, DatosMiembro datos, CancellationToken ct)
    {
        await permisos.ExigirAsync(espacio, AccionEspacio.Administrar, ct);
        var cuenta = (datos.Cuenta ?? "").Trim().ToLowerInvariant();
        if (cuenta.Length is < 1 or > 100 || datos.Rol is { } r && !Enum.IsDefined(r))
            throw new ErrorPermisoEspacio(400, "La cuenta o el rol no son válidos.");
        await repositorio.CambiarMiembroAsync(espacio, datos with { Cuenta = cuenta }, Id, usuario.Nombre, ct);
    }

    public async Task<IReadOnlyList<OrigenCompartidoVista>> OrigenesAsync(int espacio, CancellationToken ct)
    {
        if (usuario.RolGlobal != RolUsuario.Administrador) throw AutorizacionEspacios.Prohibido();
        await permisos.ExigirAsync(espacio, AccionEspacio.Administrar, ct);
        return await repositorio.OrigenesAsync(espacio, ct);
    }

    public async Task ArchivarAsync(int espacio, CancellationToken ct)
    {
        await permisos.ExigirAsync(espacio, AccionEspacio.Administrar, ct);
        if (espacio is Espacio.General or Espacio.Equipo)
            throw new ErrorPermisoEspacio(409, "Los espacios de sistema permanecen activos.");
        await repositorio.ArchivarAsync(espacio, usuario.Nombre, ct);
    }

    public async Task CompartirAsync(int espacio, int conexion, bool compartir, CancellationToken ct)
    {
        if (usuario.RolGlobal != RolUsuario.Administrador) throw AutorizacionEspacios.Prohibido();
        await permisos.ExigirAsync(espacio, AccionEspacio.Administrar, ct);
        await repositorio.CompartirAsync(espacio, conexion, compartir, usuario.Nombre, ct);
    }
}
