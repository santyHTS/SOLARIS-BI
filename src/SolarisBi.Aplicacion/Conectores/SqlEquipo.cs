using SolarisBi.Dominio;

namespace SolarisBi.Aplicacion.Conectores;

public interface IValidadorSqlEquipo
{
    bool AdmiteSql(TipoConexion tipo);
    (string Sql, string? Error) Validar(Conexion origen, string? sql);
}

public enum EstadoCambioOrigen { Guardada, Prohibida, NoExiste, Invalida, Conflicto }

public sealed record ResultadoCambioOrigen(EstadoCambioOrigen Estado, int? Revision = null, EstadoOrigen? EstadoOrigen = null,
    string? Error = null);
public sealed record ComparacionSqlEquipo(int Revision, string? Aprobado, string? Propuesto,
    string? Autor, DateTime? FechaEdicionUtc);
public sealed record EdicionSqlEquipo(int Id, int Revision, string? Sql, string Actor, RolUsuario Rol);

public sealed class SqlEquipo(IRevisionOrigenes origenes, IValidadorSqlEquipo validador, ProponerOrigen proponer)
{
    public Task<ResultadoCambioOrigen> EditarAsync(EdicionSqlEquipo p, CancellationToken ct) =>
        GuardarAsync(p, restaurar: false, ct);

    public Task<ResultadoCambioOrigen> RestaurarAsync(EdicionSqlEquipo p, CancellationToken ct) =>
        GuardarAsync(p, restaurar: true, ct);

    private async Task<ResultadoCambioOrigen> GuardarAsync(EdicionSqlEquipo p, bool restaurar, CancellationToken ct)
    {
        if (p.Rol != RolUsuario.Administrador || string.IsNullOrWhiteSpace(p.Actor))
            return new(EstadoCambioOrigen.Prohibida);
        var c = await origenes.BuscarAsync(p.Id, ct);
        if (c?.EsOrigenEquipo != true) return new(EstadoCambioOrigen.NoExiste);
        if (c.EsOrigenBaseEquipo)
            return new(EstadoCambioOrigen.Invalida, Error: "Crea una consulta sobre el origen del equipo para editar su SQL.");
        if (c.Revision != p.Revision || c.Estado == EstadoOrigen.Retirado)
            return new(EstadoCambioOrigen.Conflicto);
        if (!validador.AdmiteSql(c.Tipo))
            return new(EstadoCambioOrigen.Invalida, Error: "El conector del equipo no admite SQL propio.");
        if (restaurar && (c.Estado != EstadoOrigen.Aprobado || c.SqlAnteriorEquipo is null))
            return new(EstadoCambioOrigen.Conflicto, Error: "Solo se puede restaurar desde un origen aprobado con una versión anterior.");
        if (!restaurar && p.Sql is null)
            return new(EstadoCambioOrigen.Invalida, Error: "Indica la instrucción SQL. Usa texto vacío para quitarla.");

        var (sql, error) = validador.Validar(c, restaurar ? c.SqlAnteriorEquipo : p.Sql);
        if (error is not null) return new(EstadoCambioOrigen.Invalida, Error: error);
        if (sql == (c.Parametros.GetValueOrDefault("consulta") ?? ""))
            return new(EstadoCambioOrigen.Invalida, Error: "La instrucción coincide con la que ya está guardada.");

        var parametros = new Dictionary<string, string>(c.Parametros);
        if (sql.Length == 0) parametros.Remove("consulta");
        else parametros["consulta"] = sql;
        var cambios = new Conexion { Nombre = c.Nombre, Tipo = c.Tipo, Parametros = parametros, SecretoCifrado = c.SecretoCifrado };
        var r = await proponer.EditarAsync(c, cambios, p.Revision, p.Actor, ct, restaurar ? "restaurar-sql-equipo" : "editar-sql-equipo");
        return r == ResultadoEdicionOrigen.Guardada
            ? new(EstadoCambioOrigen.Guardada, c.Revision, c.Estado)
            : new(EstadoCambioOrigen.Conflicto);
    }

    public async Task<ComparacionSqlEquipo?> CompararAsync(int id, int revision, RolUsuario rol, CancellationToken ct)
    {
        if (rol is not (RolUsuario.Administrador or RolUsuario.Aprobador)) return null;
        var c = await origenes.BuscarAsync(id, ct);
        if (c?.EsOrigenEquipo != true || c.Estado != EstadoOrigen.Pendiente || c.Revision != revision) return null;
        return new(c.Revision, c.VersionAprobada?.Parametros.GetValueOrDefault("consulta"), c.Parametros.GetValueOrDefault("consulta"),
            c.UltimaEdicionPor, c.FechaEdicionUtc is { } fecha ? DateTime.SpecifyKind(fecha, DateTimeKind.Utc) : null);
    }
}
