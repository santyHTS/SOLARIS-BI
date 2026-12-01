using SolarisBi.Dominio;

namespace SolarisBi.Aplicacion.Seguridad;

/// <summary>Una persona con acceso a un modelo. «Fijo» son los propietarios del espacio: lo ven todo y no se cambian aquí.</summary>
public sealed record AccesoVista(int UsuarioId, string Cuenta, string Nombre, RolEspacio Rol, bool Fijo);
public sealed record CuentaVista(string Cuenta, string Nombre);
public sealed record DatosAcceso(string Cuenta, RolEspacio? Rol);
public sealed record MiAcceso(RolEspacio Rol);

public interface IAccesosModelo
{
    Task<IReadOnlyList<AccesoVista>> ListarAsync(int modelo, CancellationToken ct);
    /// <summary>Da o cambia el acceso (Editor o Lector) de una cuenta al modelo; con rol null lo quita.</summary>
    Task GuardarAsync(int modelo, string cuenta, RolEspacio? rol, string actor, CancellationToken ct);
}

/// <summary>
/// De dónde salen las cuentas que se pueden elegir al dar acceso. Hoy, las cuentas de SOLARIS BI;
/// se podrá sustituir por otro directorio sin tocar el resto.
/// </summary>
public interface IDirectorioCuentas
{
    Task<IReadOnlyList<CuentaVista>> BuscarAsync(string? texto, int maximo, CancellationToken ct);
}

/// <summary>El acceso a cada modelo (y su informe): quién lo abre y si es Editor o Lector. Lo gestiona quien administra el espacio.</summary>
public sealed class GestionAccesosModelo(AutorizacionEspacios permisos, IUsuarioActual usuario, IAccesosModelo datos, IDirectorioCuentas directorio)
{
    public async Task<IReadOnlyList<AccesoVista>> ListarAsync(int modelo, CancellationToken ct)
    {
        await permisos.ExigirRecursoAsync(TipoRecurso.Modelo, modelo, AccionEspacio.Administrar, ct);
        return await datos.ListarAsync(modelo, ct);
    }

    public async Task GuardarAsync(int modelo, DatosAcceso acceso, CancellationToken ct)
    {
        await permisos.ExigirRecursoAsync(TipoRecurso.Modelo, modelo, AccionEspacio.Administrar, ct);
        var cuenta = (acceso.Cuenta ?? "").Trim().ToLowerInvariant();
        if (cuenta.Length is < 1 or > 100) throw new ErrorPermisoEspacio(400, "Elige una cuenta.");
        if (acceso.Rol is not (null or RolEspacio.Editor or RolEspacio.Lector))
            throw new ErrorPermisoEspacio(400, "El acceso a un informe solo puede ser Editor o Lector.");
        await datos.GuardarAsync(modelo, cuenta, acceso.Rol, usuario.Nombre, ct);
    }

    public async Task<IReadOnlyList<CuentaVista>> CuentasAsync(int modelo, string? texto, CancellationToken ct)
    {
        await permisos.ExigirRecursoAsync(TipoRecurso.Modelo, modelo, AccionEspacio.Administrar, ct);
        return await directorio.BuscarAsync(texto?.Trim(), 200, ct);
    }

    /// <summary>Con qué rol abre el modelo quien está mirando (para saber si puede editarlo).</summary>
    public async Task<MiAcceso> MiAccesoAsync(int modelo, CancellationToken ct) => new(await permisos.RolEnModeloAsync(TipoRecurso.Modelo, modelo, ct));
}
