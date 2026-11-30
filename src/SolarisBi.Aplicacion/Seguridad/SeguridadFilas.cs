using SolarisBi.Dominio;

namespace SolarisBi.Aplicacion.Seguridad;

public sealed record ContextoFilas(string Usuario, IReadOnlyDictionary<string, string> Atributos, IReadOnlyList<ReglaFilas> Reglas);
public sealed record ReglaFilasPeticion(string Tabla, string Expresion, RolEspacio? Rol, int? UsuarioId, bool Activa, IReadOnlyList<int>? Usuarios = null);
public sealed record PerfilFilas(string Usuario, RolEspacio? Rol, IReadOnlyDictionary<string, string> Atributos);
public sealed record FilasEfectivas(ContextoFilas Contexto, RolEspacio? Rol, int? UsuarioId);

public interface IPoliticasFilas
{
    Task<IReadOnlyList<ReglaFilas>> ListarAsync(int modelo, CancellationToken ct);
    Task<PerfilFilas?> PerfilAsync(int usuario, int modelo, CancellationToken ct);
    Task<ReglaFilas> GuardarAsync(int modelo, int? id, ReglaFilasPeticion regla, string actor, CancellationToken ct);
    Task<bool> QuitarAsync(int modelo, int id, string actor, CancellationToken ct);
    Task AtributoAsync(int usuario, string clave, string? valor, string actor, CancellationToken ct);
    Task AuditarLecturaAsync(int modelo, string actor, string detalle, CancellationToken ct);
}

public sealed class SeguridadFilas(IUsuarioActual usuario, AutorizacionEspacios permisos, IPoliticasFilas datos)
{
    public async Task<FilasEfectivas?> EvaluarAsync(int modelo, int? verComo, bool omitir, CancellationToken ct)
    {
        var reglas = (await datos.ListarAsync(modelo, ct)).Where(r => r.Activa).ToList();
        if (verComo is not null || omitir)
        {
            await permisos.ExigirRecursoAsync(TipoRecurso.Modelo, modelo, AccionEspacio.Administrar, ct);
            if (omitir)
            {
                if (usuario.RolGlobal != RolUsuario.Administrador || verComo is not null) throw AutorizacionEspacios.Prohibido();
                await datos.AuditarLecturaAsync(modelo, usuario.Nombre, "Omisión explícita de seguridad por filas", ct);
                return null;
            }
            await datos.AuditarLecturaAsync(modelo, usuario.Nombre, $"Vista con el perfil {verComo}", ct);
        }
        if (reglas.Count == 0) return null;
        var id = verComo ?? usuario.Id;
        var perfil = id is { } persona ? await datos.PerfilAsync(persona, modelo, ct) : null;
        if (verComo is not null && perfil is null) throw AutorizacionEspacios.NoEncontrado();
        var contexto = new ContextoFilas(perfil?.Usuario ?? "", perfil?.Atributos ?? new Dictionary<string, string>(), reglas);
        return new(contexto, perfil?.Rol, perfil is null ? null : id);
    }

    public async Task<IReadOnlyList<ReglaFilas>> ListarAsync(int modelo, CancellationToken ct)
    {
        await permisos.ExigirRecursoAsync(TipoRecurso.Modelo, modelo, AccionEspacio.Administrar, ct);
        return await datos.ListarAsync(modelo, ct);
    }

    public async Task<ReglaFilas> GuardarAsync(int modelo, int? id, ReglaFilasPeticion regla, CancellationToken ct)
    {
        await permisos.ExigirRecursoAsync(TipoRecurso.Modelo, modelo, AccionEspacio.Administrar, ct);
        if (string.IsNullOrWhiteSpace(regla.Tabla) || string.IsNullOrWhiteSpace(regla.Expresion) || regla.Expresion.Length > 4000 ||
            regla.Rol is { } rol && !Enum.IsDefined(rol) || regla.UsuarioId is <= 0 ||
            regla.Usuarios is { Count: > 100 } || regla.Usuarios?.Any(id => id <= 0) == true ||
            regla.Rol is not null && (regla.UsuarioId is not null || regla.Usuarios is { Count: > 0 }))
            throw new ErrorPermisoEspacio(400, "Indica una tabla, una expresión válida y un rol o hasta 100 cuentas por regla.");
        return await datos.GuardarAsync(modelo, id, regla, usuario.Nombre, ct);
    }

    public async Task QuitarAsync(int modelo, int id, CancellationToken ct)
    {
        await permisos.ExigirRecursoAsync(TipoRecurso.Modelo, modelo, AccionEspacio.Administrar, ct);
        if (!await datos.QuitarAsync(modelo, id, usuario.Nombre, ct)) throw AutorizacionEspacios.NoEncontrado();
    }

    public Task AtributoAsync(int id, string clave, string? valor, CancellationToken ct)
    {
        if (usuario.RolGlobal != RolUsuario.Administrador) throw AutorizacionEspacios.Prohibido();
        if (string.IsNullOrWhiteSpace(clave) || clave.Length > 80 || clave.Contains('\0') || valor?.Length > 500 || valor?.Contains('\0') == true)
            throw new ErrorPermisoEspacio(400, "El nombre o el valor del atributo no es válido.");
        return datos.AtributoAsync(id, clave.Trim().ToUpperInvariant(), valor, usuario.Nombre, ct);
    }
}
