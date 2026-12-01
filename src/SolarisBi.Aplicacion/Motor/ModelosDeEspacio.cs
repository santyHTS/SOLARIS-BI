using System.Text.Json;
using SolarisBi.Aplicacion.Seguridad;

namespace SolarisBi.Aplicacion.Motor;

public sealed record EdicionModelo(string? Nombre, DefinicionModelo? Definicion, int? IntervaloMinutos, int? Version,
    List<RenombreModelo>? Renombres = null);
public sealed record PeticionAnalisisRelacion(string DesdeTabla, string DesdeColumna, string HaciaTabla, string HaciaColumna);
public sealed record PeticionUnificacion(UnificacionTablas Unificacion);
public sealed record EdicionInforme(JsonElement Definicion, int Version);
public sealed record ExpresionMedida(string Expresion, string? Nombre, DefinicionModelo? Definicion);
public sealed record MuestraTransformacion(string Tabla, int HastaPaso, DefinicionModelo? Definicion);
public sealed record ValidacionExpresion(bool Valida, string? Mensaje = null, int? Posicion = null);
public class ErrorPeticionModelo(string mensaje) : Exception(mensaje);

public interface IOperacionesModelo
{
    Task<object> ListarAsync();
    Task<object?> ObtenerAsync(int id);
    Task<object> CrearAsync(EdicionModelo peticion, string usuario, int? cuenta);
    Task<object?> GuardarAsync(int id, EdicionModelo peticion, string usuario);
    Task<bool> BorrarAsync(int id, string usuario);
    Task<object?> CatalogoAsync(int id);
    Task<object?> EstadoAsync(int id);
    Task<bool> EncolarAsync(int id, string usuario);
    Task<object> HistorialAsync(int id);
    Task<object?> InformeAsync(int id);
    Task<object> InformesAsync();
    Task<object?> InformeGuardadoAsync(int id);
    Task<object?> GuardarInformeAsync(int id, EdicionInforme peticion, string usuario);
    Task ValidarMedidaAsync(int id, ExpresionMedida peticion);
    Task<object> AnalizarMedidaAsync(int id, ExpresionMedida peticion);
    Task<object> PrevisualizarAsync(int id, MuestraTransformacion peticion, CancellationToken ct);
    Task<object> SugerirRelacionesAsync(int id, CancellationToken ct);
    Task<object> AnalizarRelacionAsync(int id, PeticionAnalisisRelacion peticion, CancellationToken ct);
    Task<object> MuestraTablaAsync(int id, string tabla, int filas, CancellationToken ct);
    Task<object> PrevisualizarUnificacionAsync(int id, PeticionUnificacion peticion, CancellationToken ct);
}

public sealed class ModelosDeEspacio(IOperacionesModelo datos, AutorizacionEspacios permisos, IUsuarioActual usuario)
{
    public async Task<object> ListarAsync(CancellationToken ct)
    {
        await permisos.ExigirAsync(usuario.EspacioActivo, AccionEspacio.Leer, ct);
        return await datos.ListarAsync();
    }

    public async Task<object> CrearAsync(EdicionModelo peticion, CancellationToken ct)
    {
        await permisos.ExigirAsync(usuario.EspacioActivo, AccionEspacio.Editar, ct);
        return await datos.CrearAsync(peticion, usuario.Nombre, usuario.Id);
    }

    public Task<object?> ObtenerAsync(int id, CancellationToken ct) => LeerAsync(id, ct, datos.ObtenerAsync);
    public Task<object?> CatalogoAsync(int id, CancellationToken ct) => LeerAsync(id, ct, datos.CatalogoAsync);
    public Task<object?> EstadoAsync(int id, CancellationToken ct) => LeerAsync(id, ct, datos.EstadoAsync);
    public Task<object?> InformeAsync(int id, CancellationToken ct) => LeerAsync(id, ct, datos.InformeAsync);

    public async Task<object> InformesAsync(CancellationToken ct)
    {
        await permisos.ExigirAsync(usuario.EspacioActivo, AccionEspacio.Leer, ct);
        return await datos.InformesAsync();
    }

    public async Task<object?> InformeGuardadoAsync(int id, CancellationToken ct)
    {
        await permisos.ExigirRecursoAsync(TipoRecurso.Informe, id, AccionEspacio.Leer, ct);
        return await datos.InformeGuardadoAsync(id);
    }

    public async Task<object> HistorialAsync(int id, CancellationToken ct)
    {
        await ExigirAsync(id, AccionEspacio.Leer, ct);
        return await datos.HistorialAsync(id);
    }

    public async Task<object?> GuardarAsync(int id, EdicionModelo peticion, CancellationToken ct)
    {
        await ExigirAsync(id, AccionEspacio.Editar, ct);
        return await datos.GuardarAsync(id, peticion, usuario.Nombre);
    }

    public async Task<object?> GuardarInformeAsync(int id, EdicionInforme peticion, CancellationToken ct)
    {
        await ExigirAsync(id, AccionEspacio.Editar, ct);
        return await datos.GuardarInformeAsync(id, peticion, usuario.Nombre);
    }

    public async Task<bool> BorrarAsync(int id, CancellationToken ct)
    {
        await ExigirAsync(id, AccionEspacio.Administrar, ct);
        return await datos.BorrarAsync(id, usuario.Nombre);
    }

    public async Task<bool> ActualizarAsync(int id, CancellationToken ct)
    {
        await ExigirAsync(id, AccionEspacio.Editar, ct);
        return await datos.EncolarAsync(id, usuario.Nombre);
    }

    public async Task<ValidacionExpresion> ValidarMedidaAsync(int id, ExpresionMedida peticion, CancellationToken ct)
    {
        await ExigirAsync(id, AccionEspacio.Leer, ct);
        try
        {
            await datos.ValidarMedidaAsync(id, peticion);
            return new(true);
        }
        catch (ErrorModelo e) { return new(false, e.Message, e.Posicion); }
    }

    public async Task<object> AnalizarMedidaAsync(int id, ExpresionMedida peticion, CancellationToken ct)
    {
        await ExigirAsync(id, AccionEspacio.Leer, ct);
        return await datos.AnalizarMedidaAsync(id, peticion);
    }

    public async Task<object> PrevisualizarAsync(int id, MuestraTransformacion peticion, CancellationToken ct)
    {
        await ExigirAsync(id, AccionEspacio.Leer, ct);
        return await datos.PrevisualizarAsync(id, peticion, ct);
    }

    public async Task<object> SugerirRelacionesAsync(int id, CancellationToken ct)
    {
        await ExigirAsync(id, AccionEspacio.Leer, ct);
        return await datos.SugerirRelacionesAsync(id, ct);
    }

    /// <summary>Cardinalidad observada en los datos cargados, valores repetidos, vacíos y sin correspondencia de dos columnas.</summary>
    public async Task<object> AnalizarRelacionAsync(int id, PeticionAnalisisRelacion peticion, CancellationToken ct)
    {
        await ExigirAsync(id, AccionEspacio.Leer, ct);
        return await datos.AnalizarRelacionAsync(id, peticion, ct);
    }

    /// <summary>Primeras filas de una tabla ya cargada (con la seguridad por filas aplicada si la hay).</summary>
    public async Task<object> MuestraTablaAsync(int id, string tabla, int filas, CancellationToken ct)
    {
        await ExigirAsync(id, AccionEspacio.Leer, ct);
        return await datos.MuestraTablaAsync(id, tabla, filas, ct);
    }

    /// <summary>Cómo quedaría una tabla unificada, sin crearla ni tocar las tablas de origen.</summary>
    public async Task<object> PrevisualizarUnificacionAsync(int id, PeticionUnificacion peticion, CancellationToken ct)
    {
        await ExigirAsync(id, AccionEspacio.Leer, ct);
        return await datos.PrevisualizarUnificacionAsync(id, peticion, ct);
    }

    private async Task<object?> LeerAsync(int id, CancellationToken ct, Func<int, Task<object?>> consultar)
    {
        await ExigirAsync(id, AccionEspacio.Leer, ct);
        return await consultar(id);
    }

    private Task ExigirAsync(int id, AccionEspacio accion, CancellationToken ct) =>
        permisos.ExigirRecursoAsync(TipoRecurso.Modelo, id, accion, ct);
}
