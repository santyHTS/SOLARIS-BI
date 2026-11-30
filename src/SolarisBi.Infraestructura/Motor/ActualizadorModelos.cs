using System.Collections.Concurrent;
using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using SolarisBi.Aplicacion.Motor;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Conexiones;
using SolarisBi.Infraestructura.Persistencia;

namespace SolarisBi.Infraestructura.Motor;

public record EstadoEjecucion(string Estado, DateTime Inicio, string Mensaje, string Origen);

/// <summary>
/// Ejecuta las actualizaciones de los modelos (manuales, programadas y de arranque) de una en una, con historial.
/// El motor mantiene el modelo anterior disponible hasta que la nueva carga termina bien.
/// </summary>
public sealed class ActualizadorModelos : BackgroundService
{
    readonly IServiceScopeFactory _scopes;
    readonly MotorDatos _motor;
    readonly OpcionesMotor _op;
    readonly ILogger<ActualizadorModelos> _log;
    readonly Channel<(int Id, string Origen, string Usuario)> _cola = Channel.CreateUnbounded<(int, string, string)>();
    readonly ConcurrentDictionary<int, EstadoEjecucion> _estado = new();

    public ActualizadorModelos(IServiceScopeFactory scopes, MotorDatos motor, OpcionesMotor op, ILogger<ActualizadorModelos> log)
    { _scopes = scopes; _motor = motor; _op = op; _log = log; }

    public EstadoEjecucion? Estado(int modeloId) => _estado.TryGetValue(modeloId, out var e) ? e : null;
    public bool EnCurso(int modeloId) => _estado.TryGetValue(modeloId, out var e) && e.Estado is "en cola" or "en curso";

    /// <summary>Pone una actualización en cola. Devuelve false si ese modelo ya está en cola o actualizándose.</summary>
    public bool Encolar(int modeloId, string origen, string usuario)
    {
        var nuevo = new EstadoEjecucion("en cola", DateTime.UtcNow, "", origen);
        // Si ya está en cola o actualizándose se conserva su estado y no se vuelve a encolar.
        // Salvo que lleve más del tope: un estado así es de un trabajo perdido y no debe bloquear para siempre.
        var resultado = _estado.AddOrUpdate(modeloId, nuevo, (_, viejo) =>
            viejo.Estado is "en cola" or "en curso" && DateTime.UtcNow - viejo.Inicio < TopeEstado ? viejo : nuevo);
        if (!ReferenceEquals(resultado, nuevo)) return false;
        _cola.Writer.TryWrite((modeloId, origen, usuario));
        _log.LogInformation("Actualización del modelo {Id} en cola ({Origen})", modeloId, origen);
        return true;
    }

    /// <summary>Tiempo máximo que un estado «en cola» o «en curso» bloquea nuevas actualizaciones.</summary>
    public static readonly TimeSpan TopeEstado = TimeSpan.FromMinutes(30);

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        _ = Task.Run(() => ProgramadorAsync(ct), ct);
        if (_op.PrecargaAlArrancar) await EncolarTodosAsync("arranque", ct);
        await foreach (var (id, origen, usuario) in _cola.Reader.ReadAllAsync(ct))
        {
            try { await EjecutarAsync(id, origen, usuario, ct); }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { return; }
            catch (Exception e)
            {
                // Pase lo que pase, el estado nunca se queda «en cola» o «en curso»: se marca como error con el motivo.
                _log.LogError(e, "Error inesperado actualizando el modelo {Id}", id);
                _estado[id] = new EstadoEjecucion("error", DateTime.UtcNow, "Error interno al actualizar el modelo.", origen);
            }
        }
    }

    async Task EncolarTodosAsync(string origen, CancellationToken ct)
    {
        try
        {
            using var s = _scopes.CreateScope();
            var db = s.ServiceProvider.GetRequiredService<BiContexto>();
            foreach (var id in await db.Modelos.AsNoTracking().Select(m => m.Id).ToListAsync(ct)) Encolar(id, origen, "sistema");
        }
        catch (Exception e) { _log.LogWarning(e, "No se pudo leer la lista de modelos para la precarga"); }
    }

    /// <summary>¿Le toca actualizarse? Nunca si es solo manual; sí si no se ha actualizado nunca o ya pasó el intervalo.</summary>
    public static bool Toca(ModeloDatos m, DateTime ahoraUtc) =>
        m.IntervaloMinutos > 0 && (m.UltimaActualizacion is null || m.UltimaActualizacion.Value.AddMinutes(m.IntervaloMinutos) <= ahoraUtc);

    /// <summary>Cada minuto mira qué modelos con intervalo ya tocan.</summary>
    async Task ProgramadorAsync(CancellationToken ct)
    {
        using var t = new PeriodicTimer(TimeSpan.FromMinutes(1));
        try
        {
            while (await t.WaitForNextTickAsync(ct))
            {
                using var s = _scopes.CreateScope();
                var db = s.ServiceProvider.GetRequiredService<BiContexto>();
                var ahora = DateTime.UtcNow;
                var toca = await db.Modelos.AsNoTracking().Where(m => m.IntervaloMinutos > 0).ToListAsync(ct);
                foreach (var m in toca.Where(m => Toca(m, ahora)))
                    Encolar(m.Id, "programada", "sistema");
            }
        }
        catch (OperationCanceledException) { }
        catch (Exception e) { _log.LogError(e, "Se detuvo el programador de actualizaciones"); }
    }

    async Task EjecutarAsync(int id, string origen, string usuario, CancellationToken ct)
    {
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<BiContexto>();
        var modelo = await db.Modelos.FirstOrDefaultAsync(m => m.Id == id, ct);
        if (modelo is null) { _estado.TryRemove(id, out _); return; }

        var reg = new RegistroActualizacion { ModeloId = id, Origen = origen, Usuario = usuario };
        db.Actualizaciones.Add(reg);
        await db.SaveChangesAsync(ct);
        _estado[id] = new EstadoEjecucion("en curso", reg.Inicio, "", origen);
        _log.LogInformation("Actualizando el modelo {Id} «{Nombre}» ({Origen})", id, modelo.Nombre, origen);
        try
        {
            var def = System.Text.Json.JsonSerializer.Deserialize<DefinicionModelo>(modelo.DefinicionJson, ServicioModelos.Json) ?? new DefinicionModelo();
            var permitidas = await db.Conexiones.Where(c => c.EspacioId == modelo.EspacioId ||
                c.EspacioId == Espacio.Equipo && db.OrigenesCompartidos.Any(o => o.EspacioId == modelo.EspacioId && o.ConexionId == c.Id))
                .Select(c => c.Id).ToListAsync(ct);
            if (!await db.Espacios.AnyAsync(e => e.Id == modelo.EspacioId && !e.Archivado, ct) ||
                def.Tablas.Any(t => t.Origen is { } fuente && !permitidas.Contains(fuente.ConexionId)))
                throw new ErrorModelo("Una tabla usa un origen sin acceso desde este espacio.");
            var informe = await _motor.CargarAsync(id, def, scope.ServiceProvider.GetRequiredService<ServicioConexiones>(), ct, modelo.EspacioId);
            reg.Estado = "ok"; reg.Filas = informe.Tablas.Sum(t => t.Filas);
            var avisos = informe.Tablas.SelectMany(t => t.Avisos.Select(a => $"{t.Nombre}: {a}")).Concat(
                informe.Relaciones.Where(r => !r.Valida).Select(r => r.Mensaje)).ToList();
            reg.Mensaje = avisos.Count == 0 ? $"{informe.Tablas.Count} tablas en {informe.Milisegundos / 1000.0:0.0} s" : string.Join(" | ", avisos).Truncar(900);
            modelo.UltimoEstado = "ok"; modelo.UltimoMensaje = reg.Mensaje; modelo.UltimaActualizacion = DateTime.UtcNow;
            _estado[id] = new EstadoEjecucion("ok", reg.Inicio, reg.Mensaje, origen);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception e)
        {
            var msg = (e is ErrorModelo or ErrorValidacion ? e.Message : "No se pudo leer un origen del modelo.").Truncar(900);
            reg.Estado = "error"; reg.Mensaje = msg;
            modelo.UltimoEstado = "error"; modelo.UltimoMensaje = msg; modelo.UltimaActualizacion = DateTime.UtcNow;
            _estado[id] = new EstadoEjecucion("error", reg.Inicio, msg, origen);
            _log.LogWarning("Falló la actualización del modelo {Id}: {Mensaje}", id, msg);
        }
        reg.Fin = DateTime.UtcNow;
        await db.SaveChangesAsync(CancellationToken.None);
        _log.LogInformation("Modelo {Id}: actualización {Estado} en {Segundos:0.0} s", id, reg.Estado, (reg.Fin.Value - reg.Inicio).TotalSeconds);
    }
}

static class TextoExtensiones
{
    public static string Truncar(this string s, int max) => s.Length <= max ? s : s[..max] + "…";
}
