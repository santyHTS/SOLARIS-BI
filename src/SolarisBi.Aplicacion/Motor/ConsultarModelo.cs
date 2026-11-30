using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;

namespace SolarisBi.Aplicacion.Motor;

public interface IConsultasModelo
{
    Task<ResultadoConsulta> ConsultarAsync(int modelo, ConsultaModelo consulta, bool depurar, CancellationToken ct,
        int? verComo = null, bool omitirFilas = false);
    Task<byte[]> ExportarCsvAsync(int modelo, ConsultaModelo consulta, string usuario, CancellationToken ct);
}

public sealed class ConsultarModelo(IConsultasModelo datos, AutorizacionEspacios permisos, IUsuarioActual usuario)
{
    public async Task<ResultadoConsulta> EjecutarAsync(int modelo, ConsultaModelo consulta, bool depurar,
        int? verComo, bool omitirFilas, CancellationToken ct)
    {
        await permisos.ExigirRecursoAsync(TipoRecurso.Modelo, modelo, AccionEspacio.Leer, ct);
        return await datos.ConsultarAsync(modelo, consulta, depurar && usuario.RolGlobal == RolUsuario.Administrador, ct, verComo, omitirFilas);
    }

    public async Task<byte[]> ExportarAsync(int modelo, ConsultaModelo consulta, CancellationToken ct)
    {
        await permisos.ExigirRecursoAsync(TipoRecurso.Modelo, modelo, AccionEspacio.Leer, ct);
        return await datos.ExportarCsvAsync(modelo, consulta, usuario.Nombre, ct);
    }
}
