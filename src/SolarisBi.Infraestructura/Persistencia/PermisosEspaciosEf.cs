using Microsoft.EntityFrameworkCore;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;

namespace SolarisBi.Infraestructura.Persistencia;

public sealed class PermisosEspaciosEf(BiContexto db) : IPermisosEspacios
{
    public Task<bool> ExisteAsync(int espacioId, CancellationToken ct) =>
        db.Espacios.AnyAsync(e => e.Id == espacioId && !e.Archivado, ct);

    public Task<RolEspacio?> RolEnAsync(int usuarioId, int espacioId, CancellationToken ct) =>
        db.Miembros.Where(m => m.UsuarioId == usuarioId && m.EspacioId == espacioId)
            .Select(m => (RolEspacio?)m.Rol).SingleOrDefaultAsync(ct);

    public Task<bool> OrigenCompartidoAsync(int conexionId, int espacioId, CancellationToken ct) =>
        db.OrigenesCompartidos.AnyAsync(o => o.ConexionId == conexionId && o.EspacioId == espacioId, ct);

    public Task<int?> EspacioDeAsync(TipoRecurso tipo, int recurso, CancellationToken ct) => tipo switch
    {
        TipoRecurso.Modelo => Buscar(db.Modelos, recurso, ct),
        TipoRecurso.Tablero => Buscar(db.Tableros, recurso, ct),
        TipoRecurso.Conexion => Buscar(db.Conexiones, recurso, ct),
        TipoRecurso.Informe => Buscar(db.Informes, recurso, ct),
        _ => throw new ArgumentOutOfRangeException(nameof(tipo))
    };

    private static Task<int?> Buscar<T>(DbSet<T> tabla, int id, CancellationToken ct) where T : class, IRecursoEspacio =>
        tabla.Where(e => EF.Property<int>(e, "Id") == id)
            .Select(e => (int?)e.EspacioId).SingleOrDefaultAsync(ct);
}
