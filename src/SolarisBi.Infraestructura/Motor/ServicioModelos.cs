using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Aplicacion.Motor;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Conexiones;
using SolarisBi.Infraestructura.Persistencia;

namespace SolarisBi.Infraestructura.Motor;

public record ModeloResumen(int Id, string Nombre, int Version, int IntervaloMinutos, DateTime Actualizado,
    DateTime? UltimaActualizacion, string UltimoEstado, string UltimoMensaje, bool Cargado, int Tablas, int Medidas);

public record ModeloCompleto(int Id, string Nombre, int Version, int IntervaloMinutos, DefinicionModelo Definicion);

public record DatosModelo(string Nombre, DefinicionModelo? Definicion, int? IntervaloMinutos, int? Version);

public record CatalogoTabla(string Nombre, bool Cargada, long Filas, bool Truncada, List<ColumnaCatalogo> Columnas, List<string> Avisos);

public record Catalogo(List<CatalogoTabla> Tablas, List<Medida> Medidas, List<Jerarquia> Jerarquias,
    List<Relacion> Relaciones, List<EstadoRelacion> EstadoRelaciones, DateTime? Cargado, string[] Funciones, string[] TiposDePaso);

/// <summary>Casos de uso de los modelos: guardar con validación, consultar, previsualizar pasos y sugerir relaciones.</summary>
public class ServicioModelos : IConsultasModelo
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    const int MaxTablas = 100, MaxPasos = 100, MaxMedidas = 500, MaxBytes = 1_000_000;

    readonly BiContexto _db;
    readonly MotorDatos _motor;
    readonly ServicioConexiones _conexiones;

    readonly VigenciaOrigenes _vigencia;
    readonly SeguridadFilas? _filas;
    readonly AutorizacionEspacios? _permisos;

    public ServicioModelos(BiContexto db, MotorDatos motor, ServicioConexiones conexiones, VigenciaOrigenes vigencia,
        SeguridadFilas? filas = null, AutorizacionEspacios? permisos = null)
    { _db = db; _motor = motor; _conexiones = conexiones; _vigencia = vigencia; _filas = filas; _permisos = permisos; }

    static DefinicionModelo Leer(ModeloDatos m) =>
        JsonSerializer.Deserialize<DefinicionModelo>(m.DefinicionJson, Json) ?? new DefinicionModelo();

    public async Task<IReadOnlyList<ModeloResumen>> ListarAsync()
    {
        var todos = await _db.Modelos.AsNoTracking().OrderBy(m => m.Nombre)
            .Select(m => new { Modelo = m, Restringido = _db.ReglasFilas.Any(r => r.ModeloId == m.Id && r.Activa) }).ToListAsync();
        return todos.Select(x =>
        {
            var m = x.Modelo;
            var d = Leer(m);
            return new ModeloResumen(m.Id, m.Nombre, m.Version, m.IntervaloMinutos, m.Actualizado, m.UltimaActualizacion,
                m.UltimoEstado, x.Restringido ? "" : m.UltimoMensaje, _motor.Estado(m.Id) is not null, d.Tablas.Count, d.Medidas.Count);
        }).ToList();
    }

    public async Task<ModeloCompleto?> ObtenerAsync(int id)
    {
        var m = await _db.Modelos.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id);
        return m is null ? null : new ModeloCompleto(m.Id, m.Nombre, m.Version, m.IntervaloMinutos, Leer(m));
    }

    public async Task<ModeloCompleto> CrearAsync(DatosModelo d, string usuario, int? usuarioId)
    {
        var nombre = Nombre(d.Nombre);
        var def = d.Definicion ?? new DefinicionModelo();
        await ValidarAsync(def);
        var m = new ModeloDatos
        {
            EspacioId = _db.EspacioActivo, Nombre = nombre, DefinicionJson = JsonSerializer.Serialize(def, Json), PropietarioId = usuarioId,
            IntervaloMinutos = Intervalo(d.IntervaloMinutos ?? 0)
        };
        _db.Modelos.Add(m);
        _db.Auditoria.Add(new RegistroAuditoria { Usuario = usuario, Accion = "crear-modelo", Detalle = nombre });
        try { await _db.SaveChangesAsync(); }
        catch (DbUpdateException) { throw new ErrorValidacion("Ya existe un modelo con ese nombre."); }
        return new ModeloCompleto(m.Id, m.Nombre, m.Version, m.IntervaloMinutos, def);
    }

    public async Task<ModeloCompleto?> GuardarAsync(int id, DatosModelo d, string usuario)
    {
        var m = await _db.Modelos.FirstOrDefaultAsync(x => x.Id == id);
        if (m is null) return null;
        if (d.Version is { } v && v != m.Version)
            throw new ErrorValidacion($"Otra persona modificó este modelo (versión {m.Version}). Recargue para ver sus cambios antes de guardar.");
        if (!string.IsNullOrWhiteSpace(d.Nombre)) m.Nombre = Nombre(d.Nombre);
        if (d.Definicion is not null)
        {
            if (_permisos is not null && await TieneReglasAsync(id))
                await _permisos.ExigirRecursoAsync(TipoRecurso.Modelo, id, AccionEspacio.Administrar, default);
            await ValidarAsync(d.Definicion);
            m.DefinicionJson = JsonSerializer.Serialize(d.Definicion, Json);
        }
        if (d.IntervaloMinutos is { } iv) m.IntervaloMinutos = Intervalo(iv);
        m.Version++; m.Actualizado = DateTime.UtcNow;
        _db.Auditoria.Add(new RegistroAuditoria { Usuario = usuario, Accion = "guardar-modelo", Detalle = $"{m.Nombre} v{m.Version}" });
        try { await _db.SaveChangesAsync(); }
        catch (DbUpdateException) { throw new ErrorValidacion("Ya existe un modelo con ese nombre."); }
        return new ModeloCompleto(m.Id, m.Nombre, m.Version, m.IntervaloMinutos, Leer(m));
    }

    public async Task<bool> BorrarAsync(int id, string usuario)
    {
        var m = await _db.Modelos.FindAsync(id);
        if (m is null) return false;
        _db.Modelos.Remove(m);
        _db.Actualizaciones.RemoveRange(_db.Actualizaciones.Where(a => a.ModeloId == id));
        _db.Informes.RemoveRange(_db.Informes.Where(i => i.ModeloId == id));
        _db.Modulos.RemoveRange(_db.Modulos.Where(x => x.ModeloId == id));
        _db.Auditoria.Add(new RegistroAuditoria { Usuario = usuario, Accion = "borrar-modelo", Detalle = m.Nombre });
        await _db.SaveChangesAsync();
        await _motor.DescargarAsync(id);
        return true;
    }

    // ---------- validación de la definición ----------
    static string Nombre(string n)
    {
        n = (n ?? "").Trim();
        if (n.Length is < 2 or > 80) throw new ErrorValidacion("El nombre necesita entre 2 y 80 caracteres.");
        return n;
    }
    static int Intervalo(int m) => m is 0 or (>= 5 and <= 10080) ? m : throw new ErrorValidacion("El intervalo de actualización debe ser 0 (manual) o entre 5 y 10080 minutos.");

    async Task ValidarAsync(DefinicionModelo def)
    {
        var problemas = new List<string>();
        if (JsonSerializer.SerializeToUtf8Bytes(def, Json).Length > MaxBytes) throw new ErrorValidacion("La definición del modelo es demasiado grande.");
        if (def.Tablas.Count > MaxTablas) problemas.Add($"Demasiadas tablas (máx. {MaxTablas}).");
        if (def.Medidas.Count > MaxMedidas) problemas.Add($"Demasiadas medidas (máx. {MaxMedidas}).");

        var nombres = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var conexiones = await _vigencia.IdsAsync();
        foreach (var t in def.Tablas)
        {
            try { MotorDatos.ValidarNombreTabla(t.Nombre); } catch (ErrorModelo e) { problemas.Add(e.Message); continue; }
            if (!nombres.Add(t.Nombre.Trim())) problemas.Add($"La tabla «{t.Nombre}» está repetida.");
            if (t.Origen is null == (t.Calendario is null)) problemas.Add($"La tabla «{t.Nombre}» debe tener un origen de datos o ser un calendario (una de las dos cosas).");
            if (t.Origen is not null && !conexiones.Contains(t.Origen.ConexionId)) problemas.Add($"La tabla «{t.Nombre}» usa una conexión inexistente o sin aprobación vigente.");
            if (t.Origen is not null && string.IsNullOrWhiteSpace(t.Origen.Nombre)) problemas.Add($"La tabla «{t.Nombre}» no indica qué tabla o archivo leer.");
            if (t.Posicion is { } p && (p.X is < 0 or > 20_000 || p.Y is < 0 or > 20_000))
                problemas.Add($"La posición de la tabla «{t.Nombre}» en el diagrama no es válida.");
            if (t.Pasos.Count > MaxPasos) problemas.Add($"La tabla «{t.Nombre}» tiene demasiados pasos (máx. {MaxPasos}).");
            for (int i = 0; i < t.Pasos.Count; i++)
                if (!CompiladorPasos.Tipos.Contains(t.Pasos[i].Tipo))
                    problemas.Add($"Tabla «{t.Nombre}», paso {i + 1}: el tipo «{t.Pasos[i].Tipo}» " +
                        (t.Pasos[i].Tipo == "pivotar" ? "todavía no está disponible." : "no existe."));
        }
        var medidas = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var m in def.Medidas)
        {
            if (string.IsNullOrWhiteSpace(m.Nombre) || m.Nombre.Length > 80 || m.Nombre.Any(c => c is '[' or ']'))
                { problemas.Add($"El nombre de medida «{m.Nombre}» no es válido (1-80 caracteres, sin corchetes)."); continue; }
            if (!medidas.Add(m.Nombre.Trim())) problemas.Add($"La medida «{m.Nombre}» está repetida.");
            if (nombres.Contains(m.Nombre.Trim())) problemas.Add($"La medida «{m.Nombre}» tiene el mismo nombre que una tabla.");
            if (m.Formato is not ("numero" or "entero" or "porcentaje" or "moneda")) problemas.Add($"La medida «{m.Nombre}» tiene un formato desconocido.");
        }
        // Sintaxis de las medidas (sin datos): funciones, paréntesis, referencias a otras medidas
        var cb = new ConstructorConsultas(def, null);
        foreach (var m in def.Medidas.Where(m => !string.IsNullOrWhiteSpace(m.Nombre)))
            try { cb.Validar(m.Expresion, m.Nombre); }
            catch (ErrorModelo e) { problemas.Add($"Medida «{m.Nombre}»: {e.Message}{(e.Posicion is { } p ? $" (posición {p})" : "")}"); }
        foreach (var r in def.Relaciones)
        {
            if (new[] { r.DesdeTabla, r.DesdeColumna, r.HaciaTabla, r.HaciaColumna }.Any(string.IsNullOrWhiteSpace))
                problemas.Add("Hay una relación con campos vacíos.");
            else if (!nombres.Contains(r.DesdeTabla.Trim()) || !nombres.Contains(r.HaciaTabla.Trim()))
                problemas.Add($"La relación {r.DesdeTabla}[{r.DesdeColumna}] → {r.HaciaTabla}[{r.HaciaColumna}] usa una tabla que no existe en el modelo.");
        }
        if (problemas.Count > 0) throw new ErrorValidacion(string.Join("\n", problemas.Take(20)));
    }

    // ---------- consultas ----------
    public async Task<ResultadoConsulta> ConsultarAsync(int id, ConsultaModelo q, bool depurar, CancellationToken ct, int? verComo = null, bool omitirFilas = false)
    {
        var m = await ObtenerAsync(id) ?? throw new ErrorValidacion("El modelo no existe.");
        await ExigirOrigenesCargadosAsync(id, ct);
        var acceso = _filas is null ? null : await _filas.EvaluarAsync(id, verComo, omitirFilas, ct);
        return await _motor.ConsultarAsync(id, m.Definicion, q, depurar, ct, acceso);
    }

    /// <summary>Exporta el resultado de una consulta a CSV y lo deja en la auditoría (quién, qué modelo y cuántas filas).</summary>
    public async Task<byte[]> ExportarCsvAsync(int id, ConsultaModelo q, string usuario, CancellationToken ct)
    {
        var r = await ConsultarAsync(id, q, false, ct);
        _db.Auditoria.Add(new RegistroAuditoria
        {
            Usuario = usuario, Accion = "exportar-csv",
            Detalle = $"modelo {id}: {r.Filas.Count} filas{(r.Truncado ? " (truncado)" : "")}; {string.Join(", ", r.Columnas.Select(c => c.Nombre))}"
        });
        await _db.SaveChangesAsync(ct);
        return ExportacionCsv.Bytes(r);
    }

    public async Task ValidarMedidaAsync(int id, string expresion, string? nombre, DefinicionModelo? definicion)
    {
        var def = definicion ?? (await ObtenerAsync(id) ?? throw new ErrorValidacion("El modelo no existe.")).Definicion;
        _motor.Validar(def, id, expresion, nombre);
    }

    /// <summary>Cómo está construida una medida: operación, partes y columnas. No calcula ni guarda nada.</summary>
    public async Task<AnalisisDeMedida> AnalizarMedidaAsync(int id, string expresion, string? nombre, DefinicionModelo? definicion)
    {
        var def = definicion ?? (await ObtenerAsync(id) ?? throw new ErrorValidacion("El modelo no existe.")).Definicion;
        return AnalisisMedida.Analizar(def, _motor.Estado(id), expresion, nombre);
    }

    public async Task<VistaPreviaPasos> PrevisualizarAsync(int id, string tabla, int hastaPaso, DefinicionModelo? definicion, CancellationToken ct)
    {
        var guardado = (await ObtenerAsync(id) ?? throw new ErrorValidacion("El modelo no existe.")).Definicion;
        var acceso = _filas is null ? null : await _filas.EvaluarAsync(id, null, false, ct);
        if (acceso is not null)
        {
            await ExigirOrigenesCargadosAsync(id, ct);
            return await _motor.PrevisualizarFilasAsync(id, guardado, tabla, acceso, ct);
        }
        if (_permisos is not null) await _permisos.ExigirRecursoAsync(TipoRecurso.Modelo, id, AccionEspacio.Editar, ct);
        var def = definicion ?? guardado;
        var ids = await _vigencia.IdsAsync(ct);
        if (def.Tablas.Any(t => t.Origen is { } origen && !ids.Contains(origen.ConexionId)))
            throw new ErrorValidacion("La vista previa incluye un origen sin acceso o aprobación vigente.");
        return await _motor.PrevisualizarAsync(id, def, tabla, hastaPaso, _conexiones, ct);
    }

    public async Task<List<RelacionSugerida>> SugerirRelacionesAsync(int id, CancellationToken ct)
    {
        var m = await ObtenerAsync(id) ?? throw new ErrorValidacion("El modelo no existe.");
        if (await TieneReglasAsync(id)) return [];
        return await _motor.SugerirRelacionesAsync(id, m.Definicion, ct);
    }

    public async Task<Catalogo?> CatalogoAsync(int id)
    {
        var m = await ObtenerAsync(id);
        if (m is null) return null;
        var est = _motor.Estado(id);
        var restringido = await TieneReglasAsync(id);
        var tablas = m.Definicion.Tablas.Select(t =>
            est is not null && est.Tablas.TryGetValue(t.Nombre, out var et)
                ? new CatalogoTabla(et.Nombre, true, restringido ? 0 : et.Filas, !restringido && et.Truncada, et.Columnas, restringido ? [] : et.Avisos)
                : new CatalogoTabla(t.Nombre, false, 0, false, new(), new())).ToList();
        return new Catalogo(tablas, m.Definicion.Medidas, m.Definicion.Jerarquias, m.Definicion.Relaciones,
            restringido ? [] : est?.Relaciones ?? new(), est?.Cargado, Expresiones.CompiladorFila.FuncionesFila.Concat(new[]
            { "SUM", "AVERAGE", "MIN", "MAX", "COUNT", "DISTINCTCOUNT", "COUNTROWS", "CALCULATE", "ALL", "REMOVEFILTERS" }).ToArray(),
            CompiladorPasos.Tipos);
    }

    private async Task ExigirOrigenesCargadosAsync(int id, CancellationToken ct)
    {
        if (_motor.Estado(id) is not { Origenes.Count: > 0 } estado) return;
        var candidatos = estado.Origenes;
        var disponibles = await _db.Conexiones.Where(c => candidatos.Contains(c.Id) && (c.EspacioId == estado.EspacioId ||
            c.EspacioId == Espacio.Equipo && _db.OrigenesCompartidos.Any(o => o.EspacioId == estado.EspacioId && o.ConexionId == c.Id)))
            .Select(c => c.Id).ToListAsync(ct);
        if (disponibles.Count != candidatos.Count)
            throw new ErrorValidacion("El modelo tiene una carga que usa orígenes a los que este espacio ya no tiene acceso.");
    }

    public object? EstadoTablas(int id, bool restringido) => _motor.Estado(id)?.Tablas.Values.Select(t => new
    {
        t.Nombre, Filas = restringido ? 0 : t.Filas, Truncada = !restringido && t.Truncada,
        t.Milisegundos, Avisos = restringido ? [] : t.Avisos
    });

    public Task<bool> TieneReglasAsync(int id) => _db.ReglasFilas.AnyAsync(r => r.ModeloId == id && r.Activa);

    public async Task<IReadOnlyList<RegistroActualizacion>> HistorialAsync(int id) =>
        await TieneReglasAsync(id) ? [] : await _db.Actualizaciones.AsNoTracking().Where(a => a.ModeloId == id).OrderByDescending(a => a.Inicio).Take(30).ToListAsync();
}
