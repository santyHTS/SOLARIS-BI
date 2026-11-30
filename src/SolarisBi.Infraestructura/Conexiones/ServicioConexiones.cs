using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Conectores;
using SolarisBi.Infraestructura.Persistencia;

namespace SolarisBi.Infraestructura.Conexiones;

/// <summary>Entorno: la clave del origen del equipo del que sale la conexión, o null si la guardó una persona.</summary>
public record ConexionVista(int Id, string Nombre, TipoConexion Tipo, bool EsBorrador,
    IReadOnlyDictionary<string, string> Parametros, IReadOnlyList<string> SecretosGuardados, string? Entorno,
    EstadoOrigen Estado = EstadoOrigen.Borrador, int Revision = 1, bool TieneVersionAprobada = false, string? MotivoRechazo = null,
    bool AutoaprobadaEnLocal = false, bool PuedeRestaurarSqlEquipo = false, LimitesConsulta? Limites = null, bool EsOrigenBaseEquipo = false);

public record DatosConexion(string Nombre, TipoConexion Tipo,
    Dictionary<string, string>? Parametros, Dictionary<string, string>? Secretos);

public class ErrorValidacion : SolarisBi.Aplicacion.Motor.ErrorPeticionModelo { public ErrorValidacion(string m) : base(m) { } }
public sealed class ConflictoEdicionOrigen() : Exception("El origen cambió. Vuelve a abrirlo antes de editar.");

/// <summary>Error del origen de datos, con el mensaje del controlador ya limpio de secretos.</summary>
public class ErrorOrigen : Exception { public ErrorOrigen(string m) : base(m) { } }

/// <summary>
/// Casos de uso de conexiones. Los secretos se cifran al guardar y solo se descifran en memoria al conectar;
/// ninguna respuesta los devuelve nunca (solo el nombre de los que están guardados).
/// </summary>
public class ServicioConexiones : SolarisBi.Infraestructura.Motor.IResolvedorOrigenes, IEstimacionesOrigen
{
    /// <summary>Para el motor: la configuración ya descifrada (solo en memoria) y su conector.</summary>
    public async Task<(IConector Conector, ConfiguracionConexion Config)> ObtenerAsync(int conexionId, CancellationToken ct)
    {
        var (c, conector) = await Cargar(conexionId, ct);
        return (conector, c);
    }

    const int MaxValor = 500, MaxSecreto = 12_000;

    readonly BiContexto _db;
    readonly IAlmacenSecretos _secretos;
    readonly IRegistroConectores _registro;
    readonly PoliticaDestinos _destinos;
    readonly IColaCargasOrigen _cola;
    readonly string _carpetaArchivos;
    readonly OrigenesEntorno _origenes;
    readonly ProponerOrigen _proponer;
    readonly VigenciaOrigenes _vigencia;
    readonly SqlEquipo _sqlEquipo;
    readonly TopeGlobalConsulta _topeGlobal;

    public ServicioConexiones(BiContexto db, IAlmacenSecretos secretos, IRegistroConectores registro, PoliticaDestinos destinos, string carpetaArchivos,
        OrigenesEntorno origenes, ProponerOrigen proponer, VigenciaOrigenes vigencia, SqlEquipo sqlEquipo, TopeGlobalConsulta topeGlobal, IColaCargasOrigen cola)
    {
        _db = db; _secretos = secretos; _registro = registro; _carpetaArchivos = carpetaArchivos; _origenes = origenes;
        _proponer = proponer; _vigencia = vigencia; _sqlEquipo = sqlEquipo; _topeGlobal = topeGlobal;
        _destinos = destinos; _cola = cola;
    }

    public IReadOnlyList<string> NombresDsn() => ListaDsn.Nombres().Where(_destinos.DsnPermitido).ToList();
    public IReadOnlyList<IConector> Tipos => _registro.Todos;

    public async Task<IReadOnlyList<ConexionVista>> ListarAsync(bool gestion = false, bool pendientes = false)
    {
        if (!gestion) return (await _vigencia.ListarAsync()).Select(Vista).ToList();
        var consulta = _db.Conexiones.AsNoTracking();
        if (pendientes) consulta = consulta.Where(c => c.Estado == EstadoOrigen.Pendiente);
        return (await consulta.OrderBy(c => c.Nombre).ToListAsync()).Select(Vista).ToList();
    }

    // ---------- orígenes del equipo (variables de entorno) ----------

    public List<OrigenVista> Origenes() => _origenes.Estado();

    /// <summary>Crea la conexión de cada origen que tenga todas sus variables y aún no la tenga. No conecta con nada.</summary>
    public List<OrigenVista> SincronizarOrigenes(bool compartirNuevosConGeneral)
    {
        var estado = _origenes.Estado();
        var todas = _db.Conexiones.AsNoTracking().ToList();
        var nombres = todas.Select(c => c.Nombre).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var hechas = todas.Where(c => c.EsOrigenBaseEquipo).Select(ClaveDe).OfType<string>().ToHashSet();
        foreach (var o in estado.Where(o => o.Listo && !hechas.Contains(o.Clave)))
        {
            // Si alguien ya usó ese nombre para una conexión suya, no se toca: la nueva lleva un número.
            var nombre = o.Nombre;
            for (var n = 2; !nombres.Add(nombre); n++) nombre = $"{o.Nombre} {n}";
            _db.Conexiones.Add(new Conexion
            {
                EspacioId = Espacio.Equipo, Nombre = nombre, Tipo = o.Tipo, Estado = EstadoOrigen.Aprobado, AprobadoPor = "sistema", FechaAprobacion = DateTime.UtcNow,
                Parametros = new Dictionary<string, string> { [OrigenesEntorno.Marca] = o.Clave },
            });
            _db.Auditoria.Add(new RegistroAuditoria { Usuario = "sistema", Accion = "crear-conexion", Detalle = $"{nombre} (variables de entorno)" });
        }
        _db.SaveChanges();
        if (compartirNuevosConGeneral && estado.Any(o => o.Listo && !hechas.Contains(o.Clave)))
        {
            var compartidos = _db.OrigenesCompartidos.Where(o => o.EspacioId == Espacio.General).Select(o => o.ConexionId);
            var nuevos = _db.Conexiones.Where(c => c.EspacioId == Espacio.Equipo && !compartidos.Contains(c.Id))
                .ToList().Where(c => ClaveDe(c) is { } clave && !hechas.Contains(clave));
            _db.OrigenesCompartidos.AddRange(nuevos.Select(c => new OrigenCompartido { EspacioId = Espacio.General, ConexionId = c.Id }));
            _db.SaveChanges();
        }
        return estado;
    }

    static Dictionary<string, string> LeerParametros(Conexion c) =>
        new(c.Parametros);

    static string? ClaveDe(Conexion c) => LeerParametros(c).GetValueOrDefault(OrigenesEntorno.Marca);

    // ---------- conexiones ----------

    public async Task<ConexionVista> CrearAsync(DatosConexion d, string usuario, int? usuarioId)
    {
        var c = new Conexion { EspacioId = _db.EspacioActivo, Nombre = LimpiarNombre(d.Nombre), Tipo = d.Tipo, CreadaPorId = usuarioId };
        Aplicar(c, d, creando: true);
        var conConsulta = c.Parametros.ContainsKey("consulta") ? ", con instrucción SQL propia" : "";
        try { await _proponer.RegistrarAsync(c, usuario, $"{c.Nombre} ({c.Tipo}{conConsulta})", default); }
        catch (DbUpdateException) { throw new ErrorValidacion("Ya existe una conexión con ese nombre."); }
        return Vista(c);
    }

    /// <summary>
    /// Otra conexión igual que una existente pero con su propia instrucción SQL (para cargar varias consultas del mismo origen).
    /// Copia los parámetros y los secretos en el servidor: la contraseña no pasa por el navegador.
    /// Sobre un origen del equipo (variables de entorno) solo guarda la clave del origen y la consulta, y solo lo puede hacer un administrador.
    /// </summary>
    public async Task<ConexionVista> CrearConsultaAsync(int id, string nombre, string consulta, string usuario, int? usuarioId, bool esAdmin)
    {
        var origen = await _vigencia.ObtenerAsync(id)
                     ?? throw new ErrorValidacion("La conexión base requiere una aprobación vigente.");
        var conector = _registro.Obtener(origen.Tipo);
        if (!conector.Campos.Any(f => f.Clave == "consulta"))
            throw new ErrorValidacion($"Las conexiones de tipo «{conector.Nombre}» no admiten instrucción SQL.");
        if ((consulta ?? "").Length > ConsultaSql.MaxCaracteres) throw new ErrorValidacion("La instrucción SQL es demasiado larga.");
        var q = ConsultaSql.Validar(consulta);
        if (q == "") throw new ErrorValidacion("Escribe la instrucción SQL.");

        Dictionary<string, string> parametros;
        if (ClaveDe(origen) is { } clave)
        {
            if (!esAdmin) throw new ErrorValidacion("Solo un administrador puede usar SQL propio sobre los orígenes del equipo.");
            parametros = new() { [OrigenesEntorno.Marca] = clave, ["consulta"] = q };
            LimitesConsulta.Conservar(origen.Parametros, parametros);
        }
        else parametros = new(LeerParametros(origen)) { ["consulta"] = q };

        var c = new Conexion
        {
            EspacioId = _db.EspacioActivo, Nombre = LimpiarNombre(nombre), Tipo = origen.Tipo, CreadaPorId = usuarioId,
            Parametros = parametros, SecretoCifrado = origen.SecretoCifrado,
        };
        try { await _proponer.RegistrarAsync(c, usuario, $"{c.Nombre} (instrucción SQL sobre «{origen.Nombre}»)", default); }
        catch (DbUpdateException) { throw new ErrorValidacion("Ya existe una conexión con ese nombre."); }
        return Vista(c);
    }

    public async Task<ConexionVista?> ActualizarAsync(int id, DatosConexion d, string usuario, int revision, bool esAdmin = false)
    {
        var c = await _db.Conexiones.FindAsync(id);
        if (c is null) return null;
        if (c.EsOrigenEquipo)
        {
            if (!esAdmin || d.Tipo != c.Tipo || d.Nombre != c.Nombre || d.Secretos is { Count: > 0 }
                || d.Parametros is not { Count: 1 } || !d.Parametros.TryGetValue("consulta", out var consulta))
                throw new ErrorValidacion("La conexión se administra en sus variables de entorno. Un administrador puede modificar solo la instrucción SQL.");
            var r = await _sqlEquipo.EditarAsync(new(id, revision, consulta, usuario, RolUsuario.Administrador), default);
            if (r.Estado == EstadoCambioOrigen.Conflicto) throw new ConflictoEdicionOrigen();
            if (r.Estado != EstadoCambioOrigen.Guardada) throw new ErrorValidacion(r.Error ?? "No se pudo editar el SQL del equipo.");
            return Vista(c);
        }
        var cambios = new Conexion { EspacioId = _db.EspacioActivo, Nombre = LimpiarNombre(d.Nombre), Tipo = c.Tipo, SecretoCifrado = c.SecretoCifrado };
        Aplicar(cambios, d with { Tipo = c.Tipo }, creando: false);
        var parametrosConLimites = new Dictionary<string, string>(cambios.Parametros);
        LimitesConsulta.Conservar(c.Parametros, parametrosConLimites);
        cambios.Parametros = parametrosConLimites;
        try
        {
            var resultado = await _proponer.EditarAsync(c, cambios, revision, usuario, default);
            if (resultado == ResultadoEdicionOrigen.Conflicto) throw new ConflictoEdicionOrigen();
            if (resultado == ResultadoEdicionOrigen.Retirado) throw new ErrorValidacion("El origen está retirado.");
        }
        catch (DbUpdateConcurrencyException) { throw new ConflictoEdicionOrigen(); }
        catch (DbUpdateException) { throw new ErrorValidacion("Ya existe una conexión con ese nombre."); }
        return Vista(c);
    }

    public async Task<bool> BorrarAsync(int id, string usuario)
    {
        var c = await _db.Conexiones.FindAsync(id);
        if (c is null) return false;
        // Mientras estén sus variables volvería a crearse con otro identificador y los modelos que la usan se quedarían sin ella.
        // Las consultas SQL sobre un origen del equipo sí se pueden borrar: el origen sigue.
        if (c.EsOrigenBaseEquipo && ClaveDe(c) is { } clave && _origenes.Listo(clave))
            throw new ErrorValidacion("Esta conexión existe mientras estén sus variables de entorno. Para borrarla, quítalas antes y reinicia.");
        _db.Conexiones.Remove(c);
        _db.Auditoria.Add(new RegistroAuditoria { Usuario = usuario, Accion = "borrar-conexion", Detalle = c.Nombre });
        await _db.SaveChangesAsync();
        return true;
    }

    /// <summary>Prueba la configuración almacenada de un origen aprobado o una propuesta propia.</summary>
    public async Task<ResultadoPrueba> ProbarAsync(int id, string usuario, CancellationToken ct)
    {
        if (id <= 0) throw new ErrorValidacion("Guarda la conexión antes de probarla.");
        var guardada = await _db.Conexiones.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        if (guardada is null) throw new ErrorValidacion("La conexión no existe.");
        if (!VigenciaOrigenes.PuedeProbar(guardada, usuario))
            throw new ErrorValidacion("Solo se puede probar una conexión aprobada o una propuesta de la que eres autor o último editor.");
        var (config, conector) = Configurar(guardada);
        var r = await Limitado(ct, config, t => conector.ProbarAsync(config, t));
        _db.Auditoria.Add(new RegistroAuditoria { Usuario = usuario, Accion = r.Ok ? "probar-ok" : "probar-fallo", Detalle = config.Tipo.ToString() });
        await _db.SaveChangesAsync(CancellationToken.None);
        return r;
    }

    public Task<ResultadoEstimacionOrigen> EstimarAsync(int id, ObjetoDatos objeto, int filas, CancellationToken ct) =>
        ResultadoEstimacionAsync(async () =>
        {
            var (config, conector) = await Cargar(id, ct);
            if (conector is not IConectorEstimable estimable)
                return new(Error: "Este conector no ofrece estimación de bytes. BigQuery por API sí puede estimarlos.");
            return new(await Limitado(ct, config, t => estimable.EstimarAsync(config, objeto, filas, t)));
        });

    public Task<ResultadoEstimacionOrigen> EstimarPendienteAsync(int id, int revision, CancellationToken ct) =>
        ResultadoEstimacionAsync(async () =>
        {
            var e = await BuscarPendienteAsync(id, revision, ct);
            if (e is null) return new(Error: "La propuesta ya no está pendiente en esta revisión.");
            var (config, conector) = Configurar(e);
            if (conector is not IConectorEstimable estimable)
                return new(Error: "Este conector no ofrece estimación de bytes.");
            return new(await Limitado(ct, config, async t =>
                await estimable.EstimarAsync(config, await PrimerObjetoAsync(conector, config, t),
                    Math.Min(20, config.Limites.FilasMaximas), t)));
        });

    private static async Task<ResultadoEstimacionOrigen> ResultadoEstimacionAsync(Func<Task<ResultadoEstimacionOrigen>> operacion)
    {
        try { return await operacion(); }
        catch (Exception e) when (e is ErrorValidacion or ErrorOrigen or InvalidOperationException or TimeoutException)
        { return new(Error: e.Message); }
    }

    public async Task<IReadOnlyList<ObjetoDatos>> ObjetosAsync(int id, CancellationToken ct)
    {
        var (c, conector) = await Cargar(id, ct);
        return await Limitado(ct, c, t => conector.ListarAsync(c, t));
    }

    public async Task<IReadOnlyList<ColumnaInfo>> ColumnasAsync(int id, ObjetoDatos o, CancellationToken ct)
    {
        var (c, conector) = await Cargar(id, ct);
        return await Limitado(ct, c, t => conector.ColumnasAsync(c, o, t));
    }

    public async Task<VistaPrevia> VistaPreviaAsync(int id, ObjetoDatos o, int filas, string usuario, CancellationToken ct)
    {
        var (c, conector) = await Cargar(id, ct);
        var v = await Limitado(ct, c, t => conector.VistaPreviaAsync(c, o, Math.Min(filas, c.Limites.FilasMaximas), t));
        _db.Auditoria.Add(new RegistroAuditoria { Usuario = usuario, Accion = "vista-previa", Detalle = $"conexión {id}: {o.Esquema}.{o.Nombre}" });
        await _db.SaveChangesAsync(CancellationToken.None);
        return v;
    }

    // ---------- interno ----------

    async Task<(ConfiguracionConexion, IConector)> Cargar(int id, CancellationToken ct)
    {
        var e = await _vigencia.ObtenerAsync(id, ct)
                ?? throw new ErrorValidacion("La conexión no tiene una aprobación vigente.");
        return Configurar(e);
    }

    public async Task<VistaPrevia?> VistaPreviaPendienteAsync(int id, int revision, CancellationToken ct)
    {
        var e = await BuscarPendienteAsync(id, revision, ct);
        if (e is null) return null;
        var (config, conector) = Configurar(e);
        return await Limitado(ct, config, async tiempo =>
            await conector.VistaPreviaAsync(config, await PrimerObjetoAsync(conector, config, tiempo),
                Math.Min(20, config.Limites.FilasMaximas), tiempo));
    }

    private Task<Conexion?> BuscarPendienteAsync(int id, int revision, CancellationToken ct) =>
        _db.Conexiones.AsNoTracking().SingleOrDefaultAsync(c =>
            c.Id == id && c.Revision == revision && c.Estado == EstadoOrigen.Pendiente, ct);

    private static async Task<ObjetoDatos> PrimerObjetoAsync(IConector conector, ConfiguracionConexion config, CancellationToken ct) =>
        (await conector.ListarAsync(config, ct)).FirstOrDefault()
            ?? throw new ErrorValidacion("La propuesta no devuelve objetos de datos.");

    (ConfiguracionConexion, IConector) Configurar(Conexion e)
    {
        var p = LeerParametros(e);
        var tipo = e.Tipo;
        Dictionary<string, string> secretos;
        if (p.GetValueOrDefault(OrigenesEntorno.Marca) is { } clave)
        {
            var consulta = p.GetValueOrDefault("consulta");
            (tipo, p, secretos) = _origenes.Configuracion(clave);
            LimitesConsulta.Conservar(e.Parametros, p);
            // Una consulta SQL guardada sobre un origen del equipo: todo lo demás sale de las variables.
            if (!string.IsNullOrEmpty(consulta)) p = new(p) { ["consulta"] = consulta };
        }
        else secretos = LeerSecretos(e);
        var conector = _registro.Obtener(tipo);
        var carpeta = SolarisBi.Infraestructura.Seguridad.ArchivosEspacioDisco.RutaEspacio(_carpetaArchivos, e.EspacioId);
        var config = new ConfiguracionConexion(tipo, p, secretos, carpeta, _topeGlobal) { IdConexion = e.Id, Cola = _cola };
        return (config, ConectorValidado.Aplicar(conector, _destinos, ClaveDe(e) is not null));
    }

    Dictionary<string, string> LeerSecretos(Conexion c) =>
        string.IsNullOrEmpty(c.SecretoCifrado)
            ? new()
            : JsonSerializer.Deserialize<Dictionary<string, string>>(_secretos.Descifrar(c.SecretoCifrado)) ?? new();

    void Aplicar(Conexion c, DatosConexion d, bool creando)
    {
        var conector = _registro.Obtener(d.Tipo);
        var parametros = Validar(conector, d.Parametros);
        var nuevos = Validar(conector, d.Secretos, secretos: true);
        foreach (var f in conector.Campos.Where(f => f.Obligatorio && !f.Secreto))
            if (!parametros.ContainsKey(f.Clave) || parametros[f.Clave] == "")
                throw new ErrorValidacion($"Falta el campo «{f.Etiqueta}».");

        // Secretos: los vacíos conservan el valor guardado; los nuevos lo sustituyen.
        var actuales = creando ? new Dictionary<string, string>() : LeerSecretos(c);
        foreach (var (k, v) in nuevos) actuales[k] = v;
        foreach (var f in conector.Campos.Where(f => f.Obligatorio && f.Secreto))
            if (!actuales.ContainsKey(f.Clave) || actuales[f.Clave] == "")
                throw new ErrorValidacion($"Falta el campo «{f.Etiqueta}».");

        try { _destinos.ValidarFormato(new(d.Tipo, parametros, actuales, _carpetaArchivos)); }
        catch (ErrorDestino ex) { throw new ErrorValidacion(ex.Message); }

        c.Tipo = d.Tipo;
        c.Parametros = parametros;
        c.SecretoCifrado = actuales.Count == 0 ? "" : _secretos.Cifrar(JsonSerializer.Serialize(actuales));
    }

    /// <summary>Solo se aceptan las claves que define el conector, con longitudes acotadas.</summary>
    static Dictionary<string, string> Validar(IConector conector, Dictionary<string, string>? entrada, bool secretos = false)
    {
        var salida = new Dictionary<string, string>();
        if (entrada is null) return salida;
        var permitidas = conector.Campos.Where(f => f.Secreto == secretos).ToDictionary(f => f.Clave);
        foreach (var (k, v) in entrada)
        {
            if (!permitidas.ContainsKey(k)) { if (!secretos) continue; throw new ErrorValidacion($"Campo no permitido: {k}"); }
            if (string.IsNullOrEmpty(v)) continue;
            var esConsulta = !secretos && k == "consulta";
            if (v.Length > (secretos ? MaxSecreto : esConsulta ? ConsultaSql.MaxCaracteres : MaxValor)) throw new ErrorValidacion($"El campo «{k}» es demasiado largo.");
            // La instrucción SQL solo puede leer: se rechaza aquí, al guardar o probar, con el motivo.
            if (esConsulta) { var q = ConsultaSql.Validar(v); if (q != "") salida[k] = q; continue; }
            salida[k] = v;
        }
        return salida;
    }

    static string LimpiarNombre(string n)
    {
        n = (n ?? "").Trim();
        if (n.Length is < 2 or > 80) throw new ErrorValidacion("El nombre necesita entre 2 y 80 caracteres.");
        return n;
    }

    // Solo los NOMBRES de los secretos guardados, para que el formulario muestre «guardado» sin revelar nada.
    // De un origen del equipo no sale ningún valor de sus variables: solo su clave y lo que es fijo.
    // De una consulta sobre un origen del equipo se ve la consulta (la escribió una persona), nunca los valores de las variables.
    ConexionVista Vista(Conexion c)
    {
        var parametros = LeerParametros(c);
        var clave = ClaveDe(c);
        return new(c.Id, c.Nombre, c.Tipo, c.Estado == EstadoOrigen.Borrador,
            clave is null ? parametros : ConConsulta(_origenes.Publicos(clave), parametros),
            clave is null ? LeerSecretos(c).Where(p => p.Value != "").Select(p => p.Key).ToList() : [],
            clave, c.Estado, c.Revision, c.Estado == EstadoOrigen.Aprobado || c.VersionAprobada != null, c.MotivoRechazo, c.AutoaprobadaEnLocal, c.Estado == EstadoOrigen.Aprobado && c.SqlAnteriorEquipo is not null, _topeGlobal.Aplicar(LimitesConsulta.Leer(c.Parametros)), c.EsOrigenBaseEquipo);
    }

    static Dictionary<string, string> ConConsulta(Dictionary<string, string> publicos, Dictionary<string, string> guardados)
    {
        if (guardados.TryGetValue("consulta", out var q) && q != "") publicos["consulta"] = q;
        return publicos;
    }

    static async Task<T> Limitado<T>(CancellationToken ct, ConfiguracionConexion config, Func<CancellationToken, Task<T>> f)
    {
        try
        {
            using var reserva = await config.ReservarCargaAsync(ct);
            return await TiempoOrigen.EjecutarAsync(config.Limites.TiempoSegundos, ct, f);
        }
        catch (Exception e) when (e is System.Data.Common.DbException or IOException or TimeoutException)
        { throw new ErrorOrigen(SolarisBi.Infraestructura.Conectores.Redactor.Limpiar(e.Message, config)); }
    }
}
