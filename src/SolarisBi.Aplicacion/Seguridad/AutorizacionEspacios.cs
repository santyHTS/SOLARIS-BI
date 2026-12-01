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
    /// <summary>El rol de una persona en un modelo (o en el informe de un modelo), o null si no tiene acceso a él.</summary>
    Task<RolEspacio?> RolEnModeloAsync(int usuarioId, TipoRecurso tipo, int recurso, CancellationToken ct);
}

public sealed class AutorizacionEspacios(IUsuarioActual usuario, IPermisosEspacios permisos)
{
    public async Task<RolEspacio> ExigirAsync(int espacio, AccionEspacio accion, CancellationToken ct)
    {
        var rol = await RolEnEspacioAsync(espacio, ct);
        Comprobar(rol, accion);
        return rol;
    }

    private async Task<RolEspacio> RolEnEspacioAsync(int espacio, CancellationToken ct)
    {
        if (!await permisos.ExisteAsync(espacio, ct)) throw NoEncontrado();
        var rol = usuario.RolGlobal == RolUsuario.Administrador ? RolEspacio.Propietario
            : await usuario.RolEnAsync(espacio, ct);
        return rol ?? throw NoEncontrado();
    }

    private void Comprobar(RolEspacio rol, AccionEspacio accion)
    {
        if (accion == AccionEspacio.Administrar && rol != RolEspacio.Propietario ||
            (accion is AccionEspacio.Editar or AccionEspacio.ExplorarOrigen) && rol == RolEspacio.Lector ||
            accion == AccionEspacio.Aprobar && usuario.RolGlobal is not (RolUsuario.Administrador or RolUsuario.Aprobador))
            throw Prohibido();
    }

    /// <summary>
    /// El rol con el que se trabaja en un modelo: los propietarios del espacio, el suyo; los demás, el que tengan en ese modelo
    /// (Editor o Lector). Sin acceso al modelo, el modelo «no existe» para esa persona.
    /// </summary>
    public async Task<RolEspacio> RolEnModeloAsync(TipoRecurso tipo, int id, CancellationToken ct)
    {
        var espacio = await permisos.EspacioDeAsync(tipo, id, ct) ?? throw NoEncontrado();
        if (espacio != usuario.EspacioActivo) throw NoEncontrado();
        var rol = await RolEnEspacioAsync(espacio, ct);
        if (rol == RolEspacio.Propietario) return rol;
        return usuario.Id is { } persona ? await permisos.RolEnModeloAsync(persona, tipo, id, ct) ?? throw NoEncontrado() : throw NoEncontrado();
    }

    public async Task ExigirRecursoAsync(TipoRecurso tipo, int id, AccionEspacio accion, CancellationToken ct)
    {
        // Modelos e informes: manda el rol que la persona tiene en ese modelo.
        if (tipo is TipoRecurso.Modelo or TipoRecurso.Informe)
        {
            Comprobar(await RolEnModeloAsync(tipo, id, ct), accion == AccionEspacio.CrearConsulta ? AccionEspacio.Editar : accion);
            return;
        }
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
