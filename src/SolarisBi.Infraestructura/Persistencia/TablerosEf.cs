using Microsoft.EntityFrameworkCore;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;

namespace SolarisBi.Infraestructura.Persistencia;

public sealed class TablerosEf(BiContexto db) : ITableros
{
    public async Task<IReadOnlyList<TableroResumen>> ListarAsync(CancellationToken ct) =>
        await db.Tableros.OrderByDescending(t => t.Actualizado)
            .Select(t => new TableroResumen(t.Id, t.Nombre, t.Version, t.Actualizado)).ToListAsync(ct);

    public Task<Tablero?> ObtenerAsync(int id, CancellationToken ct) => db.Tableros.SingleOrDefaultAsync(t => t.Id == id, ct);

    public async Task GuardarAsync(Tablero tablero, CancellationToken ct)
    {
        if (tablero.Id == 0) db.Tableros.Add(tablero);
        await db.SaveChangesAsync(ct);
    }

    public async Task BorrarAsync(Tablero tablero, string actor, CancellationToken ct)
    {
        db.Tableros.Remove(tablero);
        db.Auditoria.Add(new() { Usuario = actor, Accion = "borrar-tablero", Detalle = tablero.Nombre });
        await db.SaveChangesAsync(ct);
    }
}
