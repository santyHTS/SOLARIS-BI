namespace SolarisBi.Aplicacion.Seguridad;

public sealed record ArchivoEspacio(string Nombre, long Bytes, DateTime Subido);
public sealed record PoliticaArchivos(long MaximoBytes = 50L * 1024 * 1024, long CuotaBytes = 500L * 1024 * 1024);
public enum ResultadoAnalisisArchivo { Aceptado, Rechazado, NoDisponible }

public interface IAnalisisArchivos
{
    Task<ResultadoAnalisisArchivo> AnalizarAsync(string rutaCuarentena, CancellationToken ct);
}
public interface IArchivosEspacio
{
    IReadOnlyList<ArchivoEspacio> Listar(int espacio);
    Task<ArchivoEspacio> SubirAsync(int espacio, string nombre, Stream contenido, long longitud, CancellationToken ct);
}

public sealed class ArchivosDeEspacio(IUsuarioActual usuario, AutorizacionEspacios permisos, IArchivosEspacio archivos,
    PoliticaArchivos politica)
{
    public async Task<IReadOnlyList<ArchivoEspacio>> ListarAsync(CancellationToken ct)
    {
        await permisos.ExigirAsync(usuario.EspacioActivo, AccionEspacio.Leer, ct);
        return archivos.Listar(usuario.EspacioActivo);
    }

    public async Task AutorizarSubidaAsync(CancellationToken ct) =>
        await permisos.ExigirAsync(usuario.EspacioActivo, AccionEspacio.Editar, ct);

    public async Task<ArchivoEspacio> SubirAsync(string nombre, Stream contenido, long longitud, CancellationToken ct)
    {
        await AutorizarSubidaAsync(ct);
        if (longitud <= 0) throw new ErrorPermisoEspacio(400, "El archivo está vacío.");
        if (longitud > politica.MaximoBytes) throw new ErrorPermisoEspacio(413, "El archivo supera el tamaño máximo configurado.");
        return await archivos.SubirAsync(usuario.EspacioActivo, nombre, contenido, longitud, ct);
    }
}
