using SolarisBi.Dominio;

namespace SolarisBi.Aplicacion.Conectores;

public interface IPropuestasOrigenes
{
    Task GuardarPropuestaAsync(Conexion conexion, string actor, string accion, string detalle, CancellationToken ct);
}

public interface IContextoPropuestaOrigen
{
    bool EsSesionLocalDeDesarrollo { get; }
}

public sealed class ConflictoPropuestaOrigen : Exception;

public enum ResultadoEdicionOrigen { Guardada, Conflicto, Retirado }

public sealed class ProponerOrigen(IPropuestasOrigenes propuestas, IContextoPropuestaOrigen contexto, TimeProvider reloj, TopeGlobalConsulta tope)
{
    public Task RegistrarAsync(Conexion conexion, string actor, string detalle, CancellationToken ct)
    {
        Preparar(conexion, actor);
        return propuestas.GuardarPropuestaAsync(conexion, actor, "crear-conexion", detalle, ct);
    }

    public async Task<ResultadoEdicionOrigen> EditarAsync(Conexion actual, Conexion cambios, int revision,
        string actor, CancellationToken ct, string accion = "editar-conexion")
    {
        if (revision != actual.Revision) return ResultadoEdicionOrigen.Conflicto;
        if (actual.Estado == EstadoOrigen.Retirado) return ResultadoEdicionOrigen.Retirado;
        actual.ConservarVersionAprobada();
        actual.Nombre = cambios.Nombre;
        actual.Parametros = cambios.Parametros;
        actual.SecretoCifrado = cambios.SecretoCifrado;
        Preparar(actual, actor);
        try { await propuestas.GuardarPropuestaAsync(actual, actor, accion, actual.Nombre, ct); }
        catch (ConflictoPropuestaOrigen) { return ResultadoEdicionOrigen.Conflicto; }
        return ResultadoEdicionOrigen.Guardada;
    }

    private void Preparar(Conexion conexion, string actor)
    {
        var fecha = reloj.GetUtcNow().UtcDateTime;
        conexion.Proponer(actor, fecha);
        if (contexto.EsSesionLocalDeDesarrollo &&
            (!LimitesConsulta.TieneAjustesGuardados(conexion.Parametros) || !tope.Excede(LimitesConsulta.Leer(conexion.Parametros))))
            conexion.Aprobar(actor, fecha, enLocal: true);
    }
}
