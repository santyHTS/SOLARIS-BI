using System.Linq.Expressions;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;

namespace SolarisBi.Infraestructura.Persistencia;

public sealed class RevisionOrigenesEf(BiContexto db) : IRevisionOrigenes, IPropuestasOrigenes, IConsultaOrigenes
{
    public Task<Conexion?> BuscarAsync(int id, CancellationToken ct) =>
        db.Conexiones.SingleOrDefaultAsync(c => c.Id == id, ct);

    public async Task<bool> GuardarAsync(DecisionRegistrada registro, string actor, DecisionOrigen decision, CancellationToken ct)
    {
        db.Auditoria.Add(new RegistroAuditoria { Usuario = actor, Accion = decision.ToString(), Detalle = JsonSerializer.Serialize(registro) });
        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateConcurrencyException) { return false; }
    }

    public async Task GuardarPropuestaAsync(Conexion conexion, string actor, string accion, string detalle, CancellationToken ct)
    {
        try { await PersistirPropuestaAsync(conexion, actor, accion, detalle, ct); }
        catch (DbUpdateConcurrencyException) { throw new ConflictoPropuestaOrigen(); }
    }

    private async Task PersistirPropuestaAsync(Conexion conexion, string actor, string accion, string detalle, CancellationToken ct)
    {
        if (conexion.Id == 0) db.Conexiones.Add(conexion);
        if (accion is "editar-sql-equipo" or "restaurar-sql-equipo")
            detalle = JsonSerializer.Serialize(new
            {
                OrigenId = conexion.Id, conexion.Revision, Sql = conexion.Parametros.GetValueOrDefault("consulta") ?? ""
            });
        db.Auditoria.Add(new RegistroAuditoria { Usuario = actor, Accion = accion, Detalle = detalle });
        if (!conexion.AutoaprobadaEnLocal)
        {
            await db.SaveChangesAsync(ct);
            return;
        }

        // Guardar primero da el ID al alta. El origen y sus dos eventos se confirman juntos.
        await using var trx = await db.Database.BeginTransactionAsync(ct);
        await db.SaveChangesAsync(ct);
        db.Auditoria.Add(new RegistroAuditoria
        {
            Usuario = actor, Accion = "auto-aprobar-local",
            Detalle = JsonSerializer.Serialize(new DecisionRegistrada(conexion.Id, conexion.Revision, null))
        });
        await db.SaveChangesAsync(ct);
        await trx.CommitAsync(ct);
    }

    public Task<Conexion?> BuscarAsync(int id, Expression<Func<Conexion, bool>> filtro, CancellationToken ct) =>
        db.Conexiones.AsNoTracking().Where(filtro).SingleOrDefaultAsync(c => c.Id == id, ct);

    public async Task<IReadOnlyList<Conexion>> ListarAsync(Expression<Func<Conexion, bool>> filtro, CancellationToken ct) =>
        await db.Conexiones.AsNoTracking().Where(filtro).OrderBy(c => c.Nombre).ToListAsync(ct);

    public async Task<IReadOnlyList<int>> IdsAsync(Expression<Func<Conexion, bool>> filtro, CancellationToken ct) =>
        await db.Conexiones.AsNoTracking().Where(filtro).Select(c => c.Id).ToListAsync(ct);
}
