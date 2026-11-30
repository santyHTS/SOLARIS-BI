using SolarisBi.Dominio;

namespace SolarisBi.Aplicacion.Seguridad;

public interface IUsuarioActual
{
    int? Id { get; }
    string Nombre { get; }
    RolUsuario? RolGlobal { get; }
    bool EsSesionLocal { get; }
    int EspacioActivo { get; }
    Task<RolEspacio?> RolEnAsync(int espacio, CancellationToken ct);
}

public abstract class UsuarioActualBase : IUsuarioActual
{
    public abstract int? Id { get; }
    protected abstract string Cuenta { get; }
    public string Nombre => Cuenta;
    public abstract RolUsuario? RolGlobal { get; }
    public abstract bool EsSesionLocal { get; }
    public abstract int EspacioActivo { get; }
    public abstract Task<RolEspacio?> RolEnAsync(int espacio, CancellationToken ct);
}

public enum TipoRecurso { Modelo, Tablero, Conexion, Informe }
public enum AccionEspacio { Leer, Editar, Administrar, Aprobar, CrearConsulta, ExplorarOrigen }

public sealed class ErrorPermisoEspacio(int estado, string mensaje) : Exception(mensaje)
{
    public int Estado { get; } = estado;
}

public interface IPermisosEspacios
{
    Task<RolEspacio?> RolEnAsync(int usuarioId, int espacioId, CancellationToken ct);
    Task<bool> ExisteAsync(int espacioId, CancellationToken ct);
    Task<int?> EspacioDeAsync(TipoRecurso tipo, int recurso, CancellationToken ct);
    Task<bool> OrigenCompartidoAsync(int conexionId, int espacioId, CancellationToken ct);
}

public sealed class AutorizacionEspacios(IUsuarioActual usuario, IPermisosEspacios permisos)
{
    public async Task<RolEspacio> ExigirAsync(int espacio, AccionEspacio accion, CancellationToken ct)
    {
        if (!await permisos.ExisteAsync(espacio, ct)) throw NoEncontrado();
        var rol = usuario.RolGlobal == RolUsuario.Administrador ? RolEspacio.Propietario
            : await usuario.RolEnAsync(espacio, ct);
        if (rol is null) throw NoEncontrado();
        if (accion == AccionEspacio.Administrar && rol != RolEspacio.Propietario ||
            (accion is AccionEspacio.Editar or AccionEspacio.ExplorarOrigen) && rol == RolEspacio.Lector ||
            accion == AccionEspacio.Aprobar && usuario.RolGlobal is not (RolUsuario.Administrador or RolUsuario.Aprobador))
            throw Prohibido();
        return rol.Value;
    }

    public async Task ExigirRecursoAsync(TipoRecurso tipo, int id, AccionEspacio accion, CancellationToken ct)
    {
        var espacio = await permisos.EspacioDeAsync(tipo, id, ct) ?? throw NoEncontrado();
        if (espacio != usuario.EspacioActivo)
        {
            if (tipo == TipoRecurso.Conexion &&
                espacio == Espacio.Equipo && await permisos.OrigenCompartidoAsync(id, usuario.EspacioActivo, ct))
            {
                if (accion == AccionEspacio.CrearConsulta && usuario.RolGlobal != RolUsuario.Administrador)
                    throw Prohibido();
                if (accion is AccionEspacio.Leer or AccionEspacio.CrearConsulta or AccionEspacio.ExplorarOrigen)
                {
                    await ExigirAsync(usuario.EspacioActivo, accion == AccionEspacio.ExplorarOrigen ? accion : AccionEspacio.Leer, ct);
                    return;
                }
                if (usuario.RolGlobal == RolUsuario.Administrador)
                {
                    await ExigirAsync(espacio, accion, ct);
                    return;
                }
                throw Prohibido();
            }
            throw NoEncontrado();
        }
        await ExigirAsync(espacio, accion == AccionEspacio.CrearConsulta ? AccionEspacio.Editar : accion, ct);
    }

    public static ErrorPermisoEspacio NoEncontrado() => new(404, "El recurso no existe.");
    public static ErrorPermisoEspacio Prohibido() => new(403, "No tienes permiso para realizar esta acción.");
}
