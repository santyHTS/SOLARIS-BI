using SolarisBi.Dominio;

namespace SolarisBi.Aplicacion.Conectores;

public enum DecisionOrigen { Aprobar, Rechazar, Retirar }
public enum ResultadoRevision { Aplicada, NoExiste, Prohibida, Conflicto, Invalida, ExcedeTope, SqlBaseRestringido }

public sealed record DecisionRegistrada(int OrigenId, int Revision, string? Motivo);

public interface IRevisionOrigenes
{
    Task<Conexion?> BuscarAsync(int id, CancellationToken ct);
    Task<bool> GuardarAsync(DecisionRegistrada registro, string actor, DecisionOrigen decision, CancellationToken ct);
}

public sealed class AprobacionOrigenes(IRevisionOrigenes almacen, TimeProvider reloj, TopeGlobalConsulta tope)
{
    public async Task<ResultadoRevision> ResolverAsync(int id, int revision, string actor, RolUsuario rol,
        DecisionOrigen decision, string? motivo, CancellationToken ct)
    {
        if (rol is not (RolUsuario.Administrador or RolUsuario.Aprobador) || string.IsNullOrWhiteSpace(actor))
            return ResultadoRevision.Prohibida;
        var conexion = await almacen.BuscarAsync(id, ct);
        if (conexion is null) return ResultadoRevision.NoExiste;
        if (conexion.Revision != revision) return ResultadoRevision.Conflicto;
        if (conexion.Estado == EstadoOrigen.Retirado
            || (decision != DecisionOrigen.Retirar && conexion.Estado != EstadoOrigen.Pendiente))
            return ResultadoRevision.Conflicto;
        if (decision != DecisionOrigen.Retirar &&
            (string.Equals(conexion.PropuestoPor, actor, StringComparison.OrdinalIgnoreCase)
            || string.Equals(conexion.UltimaEdicionPor, actor, StringComparison.OrdinalIgnoreCase)))
            return ResultadoRevision.Prohibida;

        motivo = motivo?.Trim();
        if (decision == DecisionOrigen.Rechazar && motivo is not { Length: >= 4 and <= 500 })
            return ResultadoRevision.Invalida;

        switch (decision)
        {
            case DecisionOrigen.Aprobar:
                if (conexion.EsOrigenBaseEquipo && conexion.VersionAprobada is { } vigente &&
                    (vigente.Parametros.GetValueOrDefault("consulta") ?? "") != (conexion.Parametros.GetValueOrDefault("consulta") ?? ""))
                    return ResultadoRevision.SqlBaseRestringido;
                if (LimitesConsulta.TieneAjustesGuardados(conexion.Parametros) &&
                    tope.Excede(LimitesConsulta.Leer(conexion.Parametros)))
                    return ResultadoRevision.ExcedeTope;
                conexion.Aprobar(actor, reloj.GetUtcNow().UtcDateTime);
                break;
            case DecisionOrigen.Rechazar:
                conexion.Estado = EstadoOrigen.Rechazado;
                conexion.MotivoRechazo = motivo;
                break;
            case DecisionOrigen.Retirar:
                conexion.Estado = EstadoOrigen.Retirado;
                conexion.VersionAprobada = null;
                break;
            default:
                return ResultadoRevision.Invalida;
        }
        conexion.Revision++;
        var registro = new DecisionRegistrada(conexion.Id, revision, decision == DecisionOrigen.Rechazar ? motivo : null);
        return await almacen.GuardarAsync(registro, actor, decision, ct) ? ResultadoRevision.Aplicada : ResultadoRevision.Conflicto;
    }
}
