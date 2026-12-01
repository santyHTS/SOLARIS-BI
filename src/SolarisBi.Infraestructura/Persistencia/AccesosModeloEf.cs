using Microsoft.EntityFrameworkCore;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;

namespace SolarisBi.Infraestructura.Persistencia;

public sealed class AccesosModeloEf(BiContexto db) : IAccesosModelo
{
    public async Task<IReadOnlyList<AccesoVista>> ListarAsync(int modelo, CancellationToken ct)
    {
        var espacio = await EspacioAsync(modelo, ct);
        var propietarios = await db.Miembros.Where(m => m.EspacioId == espacio && m.Rol == RolEspacio.Propietario)
            .Join(db.Usuarios, m => m.UsuarioId, u => u.Id, (m, u) => new AccesoVista(u.Id, u.NombreUsuario, u.NombreVisible, RolEspacio.Propietario, true))
            .ToListAsync(ct);
        var accesos = await db.AccesosModelo.Where(a => a.ModeloId == modelo)
            .Join(db.Usuarios, a => a.UsuarioId, u => u.Id, (a, u) => new AccesoVista(u.Id, u.NombreUsuario, u.NombreVisible, a.Rol, false))
            .ToListAsync(ct);
        return propietarios.Concat(accesos.Where(a => propietarios.All(p => p.UsuarioId != a.UsuarioId)))
            .OrderBy(a => a.Fijo ? 0 : 1).ThenBy(a => a.Cuenta, StringComparer.OrdinalIgnoreCase).ToList();
    }

    public async Task GuardarAsync(int modelo, string cuenta, RolEspacio? rol, string actor, CancellationToken ct)
    {
        var espacio = await EspacioAsync(modelo, ct);
        var usuario = await db.Usuarios.SingleOrDefaultAsync(u => u.NombreUsuario == cuenta, ct)
            ?? throw new ErrorPermisoEspacio(404, $"La cuenta «{cuenta}» no existe. Créala en «Espacios».");
        var miembro = await db.Miembros.SingleOrDefaultAsync(m => m.EspacioId == espacio && m.UsuarioId == usuario.Id, ct);
        if (miembro?.Rol == RolEspacio.Propietario)
            throw new ErrorPermisoEspacio(409, $"«{cuenta}» es propietario del espacio: ya puede hacerlo todo en este informe.");
        var acceso = await db.AccesosModelo.SingleOrDefaultAsync(a => a.ModeloId == modelo && a.UsuarioId == usuario.Id, ct);
        var antes = acceso?.Rol;
        if (rol is null) { if (acceso is not null) db.AccesosModelo.Remove(acceso); }
        else
        {
            // Para llegar al informe hay que estar en su espacio; entrar como Lector no da acceso a ningún otro modelo.
            if (miembro is null) db.Miembros.Add(new MiembroEspacio { EspacioId = espacio, UsuarioId = usuario.Id, Rol = RolEspacio.Lector });
            if (acceso is null) db.AccesosModelo.Add(new AccesoModelo { ModeloId = modelo, UsuarioId = usuario.Id, Rol = rol.Value });
            else acceso.Rol = rol.Value;
        }
        db.Auditoria.Add(new RegistroAuditoria
        {
            Usuario = actor, Accion = "acceso-modelo",
            Detalle = $"modelo {modelo}, cuenta {cuenta}: {antes?.ToString() ?? "sin acceso"} → {rol?.ToString() ?? "sin acceso"}"
        });
        await db.SaveChangesAsync(ct);
    }

    private async Task<int> EspacioAsync(int modelo, CancellationToken ct) =>
        await db.Modelos.Where(m => m.Id == modelo).Select(m => (int?)m.EspacioId).SingleOrDefaultAsync(ct) ?? throw AutorizacionEspacios.NoEncontrado();
}

/// <summary>Las cuentas de SOLARIS BI como directorio para elegir a quién dar acceso (sin las cuentas de sistema).</summary>
public sealed class DirectorioCuentasEf(BiContexto db) : IDirectorioCuentas
{
    private static readonly string[] Sistema = ["acceso-local", "acceso-red"];

    public async Task<IReadOnlyList<CuentaVista>> BuscarAsync(string? texto, int maximo, CancellationToken ct)
    {
        var consulta = db.Usuarios.Where(u => !Sistema.Contains(u.NombreUsuario));
        if (!string.IsNullOrWhiteSpace(texto))
        {
            var t = texto.ToLower();
            consulta = consulta.Where(u => u.NombreUsuario.ToLower().Contains(t) || u.NombreVisible.ToLower().Contains(t));
        }
        return await consulta.OrderBy(u => u.NombreUsuario).Take(maximo).Select(u => new CuentaVista(u.NombreUsuario, u.NombreVisible)).ToListAsync(ct);
    }
}
