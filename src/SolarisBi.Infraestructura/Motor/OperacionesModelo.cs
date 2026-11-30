using SolarisBi.Aplicacion.Motor;
using SolarisBi.Infraestructura.Informes;

namespace SolarisBi.Infraestructura.Motor;

public sealed class OperacionesModelo(ServicioModelos modelos, ServicioInformes informes, ActualizadorModelos actualizador, MotorDatos motor)
    : IOperacionesModelo
{
    public async Task<object> ListarAsync() => await modelos.ListarAsync();
    public async Task<object?> ObtenerAsync(int id) => await modelos.ObtenerAsync(id);

    public async Task<object> CrearAsync(EdicionModelo p, string usuario, int? cuenta) =>
        await modelos.CrearAsync(Datos(p), usuario, cuenta);

    public async Task<object?> GuardarAsync(int id, EdicionModelo p, string usuario) =>
        await modelos.GuardarAsync(id, Datos(p), usuario);

    public Task<bool> BorrarAsync(int id, string usuario) => modelos.BorrarAsync(id, usuario);
    public async Task<object?> CatalogoAsync(int id) => await modelos.CatalogoAsync(id);
    public async Task<object> HistorialAsync(int id) => await modelos.HistorialAsync(id);
    public Task<object> InformesAsync() => informes.ListarAsync();
    public Task<object?> InformeGuardadoAsync(int id) => informes.ObtenerGuardadoAsync(id);
    public async Task<object?> InformeAsync(int id) => await informes.ObtenerAsync(id);
    public async Task<object?> GuardarInformeAsync(int id, EdicionInforme p, string usuario) =>
        await informes.GuardarAsync(id, p.Definicion, p.Version, usuario);

    public Task ValidarMedidaAsync(int id, ExpresionMedida p) =>
        modelos.ValidarMedidaAsync(id, p.Expresion, p.Nombre, p.Definicion);

    public async Task<object> AnalizarMedidaAsync(int id, ExpresionMedida p) =>
        await modelos.AnalizarMedidaAsync(id, p.Expresion, p.Nombre, p.Definicion);

    public async Task<object> PrevisualizarAsync(int id, MuestraTransformacion p, CancellationToken ct) =>
        await modelos.PrevisualizarAsync(id, p.Tabla, p.HastaPaso, p.Definicion, ct);

    public async Task<object> SugerirRelacionesAsync(int id, CancellationToken ct) =>
        await modelos.SugerirRelacionesAsync(id, ct);

    public async Task<bool> EncolarAsync(int id, string usuario)
    {
        if (await modelos.ObtenerAsync(id) is null) throw Aplicacion.Seguridad.AutorizacionEspacios.NoEncontrado();
        return actualizador.Encolar(id, "manual", usuario);
    }

    public async Task<object?> EstadoAsync(int id)
    {
        var modelo = await modelos.ObtenerAsync(id);
        if (modelo is null) return null;
        var estado = motor.Estado(id);
        var ejecucion = actualizador.Estado(id);
        var restringido = await modelos.TieneReglasAsync(id);
        return new
        {
            cargado = estado is not null, cargadoEn = estado?.Cargado,
            actualizacion = ejecucion is null ? null : new { estado = ejecucion.Estado, inicio = ejecucion.Inicio,
                mensaje = restringido ? "" : ejecucion.Mensaje, origen = ejecucion.Origen },
            tablas = modelos.EstadoTablas(id, restringido),
            relaciones = estado is null || restringido ? null : modelo.Definicion.Relaciones.Select((r, i) => new
            {
                r.DesdeTabla, r.DesdeColumna, r.HaciaTabla, r.HaciaColumna,
                valida = estado.Relaciones.ElementAtOrDefault(i)?.Valida ?? false,
                mensaje = estado.Relaciones.ElementAtOrDefault(i)?.Mensaje ?? "",
                huerfanas = estado.Relaciones.ElementAtOrDefault(i)?.Huerfanas ?? 0
            })
        };
    }

    private static DatosModelo Datos(EdicionModelo p) => new(p.Nombre ?? "", p.Definicion, p.IntervaloMinutos, p.Version);
}
