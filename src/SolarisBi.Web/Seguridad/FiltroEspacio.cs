using SolarisBi.Aplicacion.Seguridad;

namespace SolarisBi.Web.Seguridad;

internal sealed class FiltroEspacio(TipoRecurso tipo) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext inv, EndpointFilterDelegate siguiente)
    {
        var http = inv.HttpContext;
        var solicitud = http.Request;
        var caso = http.RequestServices.GetRequiredService<AutorizacionEspacios>();
        var usuario = http.RequestServices.GetRequiredService<IUsuarioActual>();
        var ruta = solicitud.Path.Value!.TrimEnd('/').ToLowerInvariant();
        var ultima = ruta[(ruta.LastIndexOf('/') + 1)..];
        var accion = Accion(solicitud.Method, ruta, ultima);
        if (tipo == TipoRecurso.Conexion && HttpMethods.IsGet(solicitud.Method) && ultima == "conexiones" &&
            bool.TryParse(solicitud.Query["gestion"], out var gestion) && gestion)
            accion = usuario.RolGlobal == SolarisBi.Dominio.RolUsuario.Aprobador ? AccionEspacio.Aprobar : AccionEspacio.Editar;
        var id = solicitud.RouteValues.TryGetValue("id", out var valor) && int.TryParse(valor?.ToString(), out var clave)
            ? clave : inv.Arguments.OfType<Endpoints.ProbarPeticion>().FirstOrDefault()?.Id;
        try
        {
            if (id is <= 0 && ultima == "probar")
            {
                await caso.ExigirAsync(usuario.EspacioActivo, AccionEspacio.Editar, http.RequestAborted);
                return await siguiente(inv);
            }
            if (id is { } recurso)
                await caso.ExigirRecursoAsync(tipo, recurso, accion, http.RequestAborted);
            else
                await caso.ExigirAsync(usuario.EspacioActivo, accion, http.RequestAborted);
            return await siguiente(inv);
        }
        catch (ErrorPermisoEspacio e)
        {
            return Results.Json(new { error = e.Message }, statusCode: e.Estado);
        }
    }

    private AccionEspacio Accion(string metodo, string ruta, string ultima)
    {
        if (tipo == TipoRecurso.Conexion && ultima == "probar") return AccionEspacio.Editar;
        if (tipo == TipoRecurso.Conexion && ultima == "consulta") return AccionEspacio.CrearConsulta;
        if (tipo == TipoRecurso.Conexion && (ruta.Contains("/pendiente/", StringComparison.Ordinal) || ultima is "aprobar" or "rechazar" or "retirar" or "diff"))
            return AccionEspacio.Aprobar;
        if (tipo == TipoRecurso.Conexion && ultima is "objetos" or "columnas" or "vista-previa" or "estimacion" or "dsn" or "origenes")
            return AccionEspacio.ExplorarOrigen;
        if (tipo == TipoRecurso.Modelo && ultima is "consulta" or "consulta.csv" or "validar" or "analizar" or "vista-previa")
            return AccionEspacio.Leer;
        if (HttpMethods.IsGet(metodo)) return AccionEspacio.Leer;
        if (HttpMethods.IsDelete(metodo)) return AccionEspacio.Administrar;
        return AccionEspacio.Editar;
    }
}
