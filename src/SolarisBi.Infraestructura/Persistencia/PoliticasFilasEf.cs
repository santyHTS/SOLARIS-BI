using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SolarisBi.Aplicacion.Motor;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Motor;

namespace SolarisBi.Infraestructura.Persistencia;

public sealed class PoliticasFilasEf(BiContexto db, MotorDatos motor) : IPoliticasFilas
{
    public async Task<IReadOnlyList<ReglaFilas>> ListarAsync(int modelo, CancellationToken ct) =>
        await db.ReglasFilas.AsNoTracking().Where(r => r.ModeloId == modelo).OrderBy(r => r.Id).ToListAsync(ct);

    public async Task<PerfilFilas?> PerfilAsync(int usuario, int modelo, CancellationToken ct)
    {
        var espacio = await db.Modelos.Where(m => m.Id == modelo).Select(m => m.EspacioId).SingleOrDefaultAsync(ct);
        var cuenta = await db.Usuarios.AsNoTracking().SingleOrDefaultAsync(u => u.Id == usuario, ct);
        if (cuenta is null || espacio == 0) return null;
        var rol = await db.Miembros.Where(m => m.UsuarioId == usuario && m.EspacioId == espacio)
            .Select(m => (RolEspacio?)m.Rol).SingleOrDefaultAsync(ct);
        if (rol is null && cuenta.Rol != RolUsuario.Administrador) return null;
        var atributos = await db.AtributosUsuario.Where(a => a.UsuarioId == usuario).ToDictionaryAsync(a => a.Clave, a => a.Valor, ct);
        return new(cuenta.NombreUsuario, rol, atributos);
    }

    public async Task<ReglaFilas> GuardarAsync(int modelo, int? id, ReglaFilasPeticion datos, string actor, CancellationToken ct)
    {
        var tabla = motor.Estado(modelo)?.Tablas.GetValueOrDefault(datos.Tabla.Trim());
        if (tabla is null) throw new ErrorPermisoEspacio(400, "Carga la tabla antes de definir su regla por filas.");
        var destinatarios = (datos.Usuarios ?? []).Concat(datos.UsuarioId is { } usuario ? [usuario] : [])
            .Distinct().Order().ToArray();
        foreach (var destinatario in destinatarios)
            if (await PerfilAsync(destinatario, modelo, ct) is null) throw AutorizacionEspacios.NoEncontrado();
        try { await motor.ValidarReglaFilasAsync(modelo, tabla.Nombre, datos.Expresion, ct); }
        catch (ErrorModelo e) { throw new ErrorPermisoEspacio(400, e.Message); }
        var regla = id is { } clave
            ? await db.ReglasFilas.SingleOrDefaultAsync(r => r.ModeloId == modelo && r.Id == clave, ct)
                ?? throw AutorizacionEspacios.NoEncontrado()
            : new ReglaFilas { ModeloId = modelo };
        var antes = id is null ? null : JsonSerializer.Serialize(regla);
        regla.Tabla = tabla.Nombre;
        regla.Expresion = datos.Expresion.Trim();
        regla.Rol = datos.Rol;
        regla.UsuarioId = null;
        regla.Usuarios = destinatarios;
        regla.Activa = datos.Activa;
        if (id is null) db.ReglasFilas.Add(regla);
        Auditar(actor, "guardar-regla-filas", new { espacio = db.EspacioActivo, modelo, antes, despues = regla });
        await db.SaveChangesAsync(ct);
        return regla;
    }

    public async Task<bool> QuitarAsync(int modelo, int id, string actor, CancellationToken ct)
    {
        var regla = await db.ReglasFilas.SingleOrDefaultAsync(r => r.Id == id && r.ModeloId == modelo, ct);
        if (regla is null) return false;
        db.ReglasFilas.Remove(regla);
        Auditar(actor, "quitar-regla-filas", new { espacio = db.EspacioActivo, modelo, antes = regla, despues = (object?)null });
        await db.SaveChangesAsync(ct);
        return true;
    }

    public async Task AtributoAsync(int usuario, string clave, string? valor, string actor, CancellationToken ct)
    {
        if (!await db.Usuarios.AnyAsync(u => u.Id == usuario, ct)) throw AutorizacionEspacios.NoEncontrado();
        var atributo = await db.AtributosUsuario.SingleOrDefaultAsync(x => x.UsuarioId == usuario && x.Clave == clave, ct);
        var antes = atributo?.Valor;
        if (valor is null)
        {
            if (atributo is null) return;
            db.AtributosUsuario.Remove(atributo);
        }
        else if (atributo is null) db.AtributosUsuario.Add(new() { UsuarioId = usuario, Clave = clave, Valor = valor });
        else atributo.Valor = valor;
        Auditar(actor, "guardar-atributo-usuario", new { usuario, clave, antes, despues = valor });
        await db.SaveChangesAsync(ct);
    }

    public async Task AuditarLecturaAsync(int modelo, string actor, string detalle, CancellationToken ct)
    {
        Auditar(actor, "revisar-seguridad-filas", new { espacio = db.EspacioActivo, modelo, antes = "perfil de sesión", despues = detalle });
        await db.SaveChangesAsync(ct);
    }

    private void Auditar(string actor, string accion, object detalle) =>
        db.Auditoria.Add(new() { Usuario = actor, Accion = accion, Detalle = JsonSerializer.Serialize(detalle) });
}
