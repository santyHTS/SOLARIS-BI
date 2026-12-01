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

    public async Task<object> AnalizarRelacionAsync(int id, PeticionAnalisisRelacion p, CancellationToken ct) =>
        await modelos.AnalizarRelacionAsync(id, p, ct);

    public async Task<object> MuestraTablaAsync(int id, string tabla, int filas, CancellationToken ct) =>
        await modelos.MuestraTablaAsync(id, tabla, filas, ct);

    public async Task<object> PrevisualizarUnificacionAsync(int id, PeticionUnificacion p, CancellationToken ct) =>
        await modelos.PrevisualizarUnificacionAsync(id, p.Unificacion ?? throw new ErrorPeticionModelo("Falta la unificación."), ct);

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
            // Lo que se validó en la última carga, con la relación tal como era entonces: el editor la empareja con la actual
            // (si cambió de columnas o cardinalidad queda «sin comprobar», pero sus cifras siguen sirviendo para avisar).
            relaciones = estado is null || restringido ? null : estado.Relaciones.Select(e => new
            {
                e.Relacion.DesdeTabla, e.Relacion.DesdeColumna, e.Relacion.HaciaTabla, e.Relacion.HaciaColumna, e.Relacion.Cardinalidad,
                valida = e.Valida, mensaje = e.Mensaje, huerfanas = e.Huerfanas, nivel = e.Nivel, observada = e.Observada,
                duplicadosDesde = e.DuplicadosDesde, duplicadosHacia = e.DuplicadosHacia,
                nulosDesde = e.NulosDesde, nulosHacia = e.NulosHacia, huerfanasHacia = e.HuerfanasHacia
            })
        };
    }

    private static DatosModelo Datos(EdicionModelo p) => new(p.Nombre ?? "", p.Definicion, p.IntervaloMinutos, p.Version, p.Renombres);
}
