using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Conexiones;
using SolarisBi.Infraestructura.Persistencia;

namespace SolarisBi.Infraestructura.Informes;

/// <summary>Páginas y visuales de un modelo. Version = 0 significa que todavía no se ha guardado nada.</summary>
public record InformeVista(JsonElement Definicion, int Version);

/// <summary>
/// Guarda las páginas de un informe. La definición la produce la interfaz; aquí se comprueba su forma, sus topes y que no
/// lleve propiedades ajenas a la configuración (para que no acaben guardándose datos o credenciales).
/// </summary>
public class ServicioInformes
{
    const int MaxBytes = 500_000, MaxPaginas = 50, MaxVisuales = 100;
    const string Vacio = "{\"paginas\":[]}";

    static readonly HashSet<string> TiposVisual = new(StringComparer.Ordinal)
    {
        "tarjeta", "columnas", "barras", "lineas", "areas", "combinado", "circular", "dispersion",
        "medidor", "anillos", "treemap", "embudo", "cascada", "tabla", "matriz", "segmentacion", "texto",
    };
    static readonly string[] PropiedadesPagina = { "id", "nombre", "formato", "visuales" };
    static readonly string[] PropiedadesFormato = { "tamano", "orientacion", "filtros", "colocacion", "ancho", "alto" };
    static readonly string[] Colocaciones = { "auto", "libre" };
    static readonly string[] TamanosHoja = { "ajustar", "16:9", "4:3", "a4", "carta", "personalizado" };
    static readonly string[] Orientaciones = { "horizontal", "vertical" };
    static readonly string[] PosicionesFiltros = { "izquierda", "arriba" };
    // «ancho» es de los informes anteriores a la rejilla: se sigue admitiendo.
    static readonly string[] PropiedadesVisual = { "id", "tipo", "titulo", "ancho", "caja", "categorias", "serie", "valores", "lineas", "opciones", "grupo" };
    static readonly string[] PropiedadesCaja = { "x", "y", "w", "h" };

    readonly BiContexto _db;
    public ServicioInformes(BiContexto db) => _db = db;

    public async Task<object> ListarAsync() =>
        await (from informe in _db.Informes.AsNoTracking()
            join modelo in _db.Modelos.AsNoTracking() on informe.ModeloId equals modelo.Id
            orderby modelo.Nombre
            select new { informe.Id, informe.ModeloId, modelo.Nombre, informe.Version, informe.Actualizado }).ToListAsync();

    public async Task<object?> ObtenerGuardadoAsync(int id)
    {
        var informe = await _db.Informes.AsNoTracking().SingleOrDefaultAsync(i => i.Id == id);
        return informe is null ? null : new
        {
            informe.Id, informe.ModeloId, informe.Version, informe.Actualizado, Definicion = Leer(informe.DefinicionJson)
        };
    }

    public async Task<InformeVista?> ObtenerAsync(int modeloId)
    {
        if (!await _db.Modelos.AnyAsync(m => m.Id == modeloId)) return null;
        var i = await _db.Informes.AsNoTracking().FirstOrDefaultAsync(x => x.ModeloId == modeloId);
        return i is null ? new InformeVista(Leer(Vacio), 0) : new InformeVista(Leer(i.DefinicionJson), i.Version);
    }

    public async Task<InformeVista?> GuardarAsync(int modeloId, JsonElement definicion, int version, string usuario)
    {
        var modelo = await _db.Modelos.AsNoTracking().FirstOrDefaultAsync(m => m.Id == modeloId);
        if (modelo is null) return null;
        Validar(definicion);

        var i = await _db.Informes.FirstOrDefaultAsync(x => x.ModeloId == modeloId);
        var actual = i?.Version ?? 0;
        if (version != actual)
            throw new ErrorValidacion($"Otra persona modificó las páginas de este informe (versión {actual}). Recargue para ver sus cambios antes de guardar.");
        if (i is null)
        {
            i = new InformeModelo { EspacioId = modelo.EspacioId, ModeloId = modeloId, DefinicionJson = definicion.GetRawText(), Version = 1 };
            _db.Informes.Add(i);
        }
        else
        {
            i.DefinicionJson = definicion.GetRawText();
            i.Version++;
            i.Actualizado = DateTime.UtcNow;
        }
        _db.Auditoria.Add(new RegistroAuditoria { Usuario = usuario, Accion = "guardar-informe", Detalle = $"{modelo.Nombre} v{i.Version}" });
        try { await _db.SaveChangesAsync(); }
        catch (DbUpdateException) { throw new ErrorValidacion("Otra persona guardó este informe a la vez. Recargue antes de guardar."); }
        return new InformeVista(Leer(i.DefinicionJson), i.Version);
    }

    static JsonElement Leer(string json)
    {
        using var d = JsonDocument.Parse(json);
        return d.RootElement.Clone();
    }

    // ---------- validación ----------
    static void Validar(JsonElement d)
    {
        if (d.ValueKind != JsonValueKind.Object) throw new ErrorValidacion("El informe no es válido.");
        if (Encoding.UTF8.GetByteCount(d.GetRawText()) > MaxBytes) throw new ErrorValidacion("El informe es demasiado grande.");
        SoloPropiedades(d, new[] { "paginas" }, "el informe");
        var paginas = Lista(d, "paginas", MaxPaginas, "páginas");
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var p in paginas)
        {
            if (p.ValueKind != JsonValueKind.Object) throw new ErrorValidacion("Hay una página que no es válida.");
            SoloPropiedades(p, PropiedadesPagina, "una página");
            if (!ids.Add(Texto(p, "id", 60, "El identificador de una página"))) throw new ErrorValidacion("Hay dos páginas con el mismo identificador.");
            Texto(p, "nombre", 60, "El nombre de una página");
            if (p.TryGetProperty("formato", out var formato)) ValidarFormato(formato);
            var vistos = new HashSet<string>(StringComparer.Ordinal);
            foreach (var v in Lista(p, "visuales", MaxVisuales, "visuales en una página"))
            {
                if (v.ValueKind != JsonValueKind.Object) throw new ErrorValidacion("Hay un visual que no es válido.");
                SoloPropiedades(v, PropiedadesVisual, "un visual");
                if (!vistos.Add(Texto(v, "id", 60, "El identificador de un visual"))) throw new ErrorValidacion("Hay dos visuales con el mismo identificador.");
                var tipo = Texto(v, "tipo", 20, "El tipo de un visual");
                if (!TiposVisual.Contains(tipo)) throw new ErrorValidacion($"El tipo de visual «{tipo}» no existe.");
                if (v.TryGetProperty("caja", out var caja)) ValidarCaja(caja);
                // Grupo de la colocación libre: un identificador corto, nada más.
                if (v.TryGetProperty("grupo", out _)) Texto(v, "grupo", 60, "El grupo de un visual");
            }
        }
    }

    /// <summary>Posición y tamaño en la rejilla de 60 columnas.</summary>
    static void ValidarCaja(JsonElement caja)
    {
        const string Error = "La posición o el tamaño de un visual no son válidos.";
        if (caja.ValueKind != JsonValueKind.Object) throw new ErrorValidacion(Error);
        SoloPropiedades(caja, PropiedadesCaja, "la posición de un visual");
        int Entero(string n, int min, int max) =>
            caja.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var i) && i >= min && i <= max
                ? i : throw new ErrorValidacion(Error);
        var x = Entero("x", 0, 59);
        var w = Entero("w", 1, 60);
        Entero("y", 0, 100_000);
        Entero("h", 1, 400);
        if (x + w > 60) throw new ErrorValidacion(Error);
    }

    /// <summary>La hoja de una página: tamaño, orientación, posición de los filtros y, si es personalizado, ancho y alto en píxeles.</summary>
    static void ValidarFormato(JsonElement f)
    {
        const string Error = "El formato de una página no es válido.";
        if (f.ValueKind != JsonValueKind.Object) throw new ErrorValidacion(Error);
        SoloPropiedades(f, PropiedadesFormato, "el formato de una página");
        void Uno(string n, string[] validos)
        {
            if (f.TryGetProperty(n, out var v) && (v.ValueKind != JsonValueKind.String || !validos.Contains(v.GetString())))
                throw new ErrorValidacion(Error);
        }
        void Lado(string n)
        {
            if (f.TryGetProperty(n, out var v) && !(v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var i) && i >= 320 && i <= 4000))
                throw new ErrorValidacion(Error);
        }
        Uno("tamano", TamanosHoja);
        Uno("orientacion", Orientaciones);
        Uno("filtros", PosicionesFiltros);
        Uno("colocacion", Colocaciones);
        Lado("ancho");
        Lado("alto");
    }

    static void SoloPropiedades(JsonElement o, string[] permitidas, string donde)
    {
        foreach (var p in o.EnumerateObject())
            if (!permitidas.Contains(p.Name)) throw new ErrorValidacion($"La propiedad «{p.Name}» no se admite en {donde}.");
    }

    static List<JsonElement> Lista(JsonElement o, string nombre, int max, string que)
    {
        if (!o.TryGetProperty(nombre, out var l) || l.ValueKind != JsonValueKind.Array) throw new ErrorValidacion($"Falta la lista «{nombre}».");
        if (l.GetArrayLength() > max) throw new ErrorValidacion($"Demasiadas {que} (máx. {max}).");
        return l.EnumerateArray().ToList();
    }

    static string Texto(JsonElement o, string nombre, int max, string que)
    {
        var t = o.TryGetProperty(nombre, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()!.Trim() : "";
        if (t.Length < 1 || t.Length > max) throw new ErrorValidacion($"{que} necesita entre 1 y {max} caracteres.");
        return t;
    }
}
