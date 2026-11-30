using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;

namespace SolarisBi.Infraestructura.Persistencia;

public sealed class RepositorioEspaciosEf(BiContexto db) : IRepositorioEspacios
{
    public async Task<IReadOnlyList<EspacioVista>> ListarAsync(int usuarioId, bool administrador, CancellationToken ct)
    {
        if (administrador)
            return await db.Espacios.Where(e => !e.Archivado).OrderBy(e => e.Nombre)
                .Select(e => new EspacioVista(e.Id, e.Nombre, e.Descripcion, RolEspacio.Propietario)).ToListAsync(ct);
        return await (from e in db.Espacios
            join m in db.Miembros.Where(m => m.UsuarioId == usuarioId) on e.Id equals m.EspacioId
            where !e.Archivado
            orderby e.Nombre
            select new EspacioVista(e.Id, e.Nombre, e.Descripcion, m.Rol)).ToListAsync(ct);
    }

    public async Task<EspacioVista> CrearAsync(DatosEspacio datos, int usuarioId, string actor, CancellationToken ct)
    {
        var nuevo = new Espacio { Nombre = datos.Nombre, Descripcion = datos.Descripcion ?? "", CreadoPorId = usuarioId };
        await using var transaccion = await db.Database.BeginTransactionAsync(ct);
        db.Espacios.Add(nuevo);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { throw new ErrorPermisoEspacio(409, "Ya existe un espacio con ese nombre."); }
        db.Miembros.Add(new() { EspacioId = nuevo.Id, UsuarioId = usuarioId, Rol = RolEspacio.Propietario, AgregadoPorId = usuarioId });
        Auditar(actor, "crear-espacio", new { despues = nuevo });
        await db.SaveChangesAsync(ct);
        await transaccion.CommitAsync(ct);
        return new(nuevo.Id, nuevo.Nombre, nuevo.Descripcion, RolEspacio.Propietario);
    }

    public async Task CrearCuentaAsync(int espacio, Usuario cuenta, RolEspacio rol, int actorId, string actor, CancellationToken ct)
    {
        await using var transaccion = await db.Database.BeginTransactionAsync(ct);
        db.Usuarios.Add(cuenta);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { throw new ErrorPermisoEspacio(409, "Ya hay una cuenta con ese nombre."); }
        if (espacio != Espacio.General &&
            await db.Miembros.FindAsync([Espacio.General, cuenta.Id], ct) is { } afiliacionHeredada)
            db.Miembros.Remove(afiliacionHeredada);
        var miembro = await db.Miembros.FindAsync([espacio, cuenta.Id], ct);
        if (miembro is null)
            db.Miembros.Add(new() { EspacioId = espacio, UsuarioId = cuenta.Id, Rol = rol, AgregadoPorId = actorId });
        else
        {
            miembro.Rol = rol;
            miembro.AgregadoPorId = actorId;
        }
        Auditar(actor, "crear-cuenta-espacio", new { espacio, usuario = cuenta.Id, antes = (object?)null, despues = rol });
        await db.SaveChangesAsync(ct);
        await transaccion.CommitAsync(ct);
    }

    public async Task<IReadOnlyList<MiembroVista>> MiembrosAsync(int espacio, CancellationToken ct) =>
        await (from m in db.Miembros
            join u in db.Usuarios on m.UsuarioId equals u.Id
            where m.EspacioId == espacio
            orderby u.NombreUsuario
            select new MiembroVista(u.Id, u.NombreUsuario, m.Rol)).ToListAsync(ct);

    public async Task CambiarMiembroAsync(int espacio, DatosMiembro datos, int usuarioId, string actor, CancellationToken ct)
    {
        var id = await db.Usuarios.Where(u => u.NombreUsuario == datos.Cuenta).Select(u => (int?)u.Id).SingleOrDefaultAsync(ct)
            ?? throw AutorizacionEspacios.NoEncontrado();
        await using var transaccion = await db.Database.BeginTransactionAsync(ct);
        var miembro = await db.Miembros.SingleOrDefaultAsync(m => m.EspacioId == espacio && m.UsuarioId == id, ct);
        var antes = miembro?.Rol;
        if (antes == datos.Rol) return;
        if (antes == RolEspacio.Propietario && datos.Rol != RolEspacio.Propietario &&
            !await db.Miembros.AnyAsync(m => m.EspacioId == espacio && m.UsuarioId != id && m.Rol == RolEspacio.Propietario, ct))
            throw new ErrorPermisoEspacio(409, "El espacio debe conservar al menos un propietario.");
        if (miembro is null && datos.Rol is { } nuevo)
            db.Miembros.Add(new() { EspacioId = espacio, UsuarioId = id, Rol = nuevo, AgregadoPorId = usuarioId });
        else if (miembro is not null && datos.Rol is { } rol) miembro.Rol = rol;
        else if (miembro is not null) db.Miembros.Remove(miembro);
        Auditar(actor, "cambiar-miembro-espacio", new { espacio, id, antes, despues = datos.Rol });
        await db.SaveChangesAsync(ct);
        await transaccion.CommitAsync(ct);
    }

    public async Task<IReadOnlyList<OrigenCompartidoVista>> OrigenesAsync(int espacio, CancellationToken ct) =>
        await db.Conexiones.IgnoreQueryFilters().Where(c => c.EspacioId == Espacio.Equipo && c.Estado == EstadoOrigen.Aprobado)
            .OrderBy(c => c.Nombre).Select(c => new OrigenCompartidoVista(c.Id, c.Nombre,
                db.OrigenesCompartidos.Any(o => o.ConexionId == c.Id && o.EspacioId == espacio))).ToListAsync(ct);

    public async Task ArchivarAsync(int espacio, string actor, CancellationToken ct)
    {
        var actual = await db.Espacios.SingleOrDefaultAsync(e => e.Id == espacio && !e.Archivado, ct)
            ?? throw AutorizacionEspacios.NoEncontrado();
        actual.Archivado = true;
        Auditar(actor, "archivar-espacio", new { espacio, antes = false, despues = true });
        await db.SaveChangesAsync(ct);
    }

    public async Task CompartirAsync(int espacio, int conexion, bool compartir, string actor, CancellationToken ct)
    {
        if (espacio == Espacio.Equipo || !await db.Conexiones.IgnoreQueryFilters().AnyAsync(c =>
            c.Id == conexion && c.EspacioId == Espacio.Equipo && c.Estado == EstadoOrigen.Aprobado, ct))
            throw AutorizacionEspacios.NoEncontrado();
        var actual = await db.OrigenesCompartidos.FindAsync([espacio, conexion], ct);
        if ((actual is not null) == compartir) return;
        if (compartir) db.OrigenesCompartidos.Add(new() { EspacioId = espacio, ConexionId = conexion });
        else db.OrigenesCompartidos.Remove(actual!);
        Auditar(actor, "compartir-origen-equipo", new { espacio, conexion, antes = actual is not null, despues = compartir });
        await db.SaveChangesAsync(ct);
    }

    private void Auditar(string actor, string accion, object detalle) =>
        db.Auditoria.Add(new() { Usuario = actor, Accion = accion, Detalle = JsonSerializer.Serialize(detalle) });
}
