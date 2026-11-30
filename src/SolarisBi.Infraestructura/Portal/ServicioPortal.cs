using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Conexiones;
using SolarisBi.Infraestructura.Motor;
using SolarisBi.Infraestructura.Persistencia;

namespace SolarisBi.Infraestructura.Portal;

public record ModuloVista(int ModeloId, string Nombre, string Tipo, string Descripcion, string Icono, string Origen,
    bool Cargado, DateTime? CargadoEn, string UltimoEstado);

/// <summary>Logo es el identificador del archivo (cambia al subir otro, así el navegador no enseña el antiguo) o null.</summary>
public record AreaVista(int Id, string Nombre, string Lema, List<string> Etiquetas, int Orden, string? Logo, List<ModuloVista> Modulos);

public record DatosArea(string? Nombre, string? Lema, List<string>? Etiquetas, int? Orden);
public record DatosModulo(int? AreaId, string? Tipo, string? Descripcion, string? Icono, string? Origen);

/// <summary>El portal: áreas con su logo y los modelos que se presentan en cada una como módulos.</summary>
public class ServicioPortal
{
    public const int MaxBytesLogo = 1024 * 1024;
    const int MaxAreas = 50, MaxEtiquetas = 8;
    public static readonly string[] Iconos = { "wifi", "personas", "portapapeles", "libro", "grafico", "telefono", "ticket", "estrella" };

    readonly BiContexto _db;
    readonly MotorDatos _motor;
    readonly string _carpetaLogos;

    public ServicioPortal(BiContexto db, MotorDatos motor, string carpetaLogos)
    { _db = db; _motor = motor; _carpetaLogos = carpetaLogos; }

    public async Task<List<AreaVista>> ListarAsync()
    {
        var areas = await _db.Areas.AsNoTracking().OrderBy(a => a.Orden).ThenBy(a => a.Nombre).ToListAsync();
        var modulos = await _db.Modulos.AsNoTracking().ToListAsync();
        var modelos = await _db.Modelos.AsNoTracking().Select(m => new { m.Id, m.Nombre, m.UltimoEstado }).ToDictionaryAsync(m => m.Id);
        return areas.Select(a => Vista(a, modulos.Where(m => m.AreaId == a.Id && modelos.ContainsKey(m.ModeloId))
            .Select(m =>
            {
                var estado = _motor.Estado(m.ModeloId);
                return new ModuloVista(m.ModeloId, modelos[m.ModeloId].Nombre, m.Tipo, m.Descripcion, m.Icono, m.Origen,
                    estado is not null, estado?.Cargado, modelos[m.ModeloId].UltimoEstado);
            })
            .OrderBy(m => m.Nombre, StringComparer.CurrentCultureIgnoreCase).ToList())).ToList();
    }

    static AreaVista Vista(Area a, List<ModuloVista> modulos) => new(a.Id, a.Nombre, a.Lema,
        JsonSerializer.Deserialize<List<string>>(a.EtiquetasJson) ?? new(), a.Orden, a.Logo == "" ? null : Path.GetFileNameWithoutExtension(a.Logo), modulos);

    public async Task<AreaVista> CrearAsync(DatosArea d, string usuario)
    {
        if (await _db.Areas.CountAsync() >= MaxAreas) throw new ErrorValidacion($"No se admiten más de {MaxAreas} áreas.");
        var a = new Area();
        Aplicar(a, d);
        _db.Areas.Add(a);
        Auditar(usuario, "crear-area", a.Nombre);
        await GuardarAsync();
        return Vista(a, new());
    }

    public async Task<bool> EditarAsync(int id, DatosArea d, string usuario)
    {
        var a = await _db.Areas.FindAsync(id);
        if (a is null) return false;
        Aplicar(a, d);
        Auditar(usuario, "editar-area", a.Nombre);
        await GuardarAsync();
        return true;
    }

    /// <summary>Borra el área y deja sus módulos sin área. Los modelos no se tocan.</summary>
    public async Task<bool> BorrarAsync(int id, string usuario)
    {
        var a = await _db.Areas.FindAsync(id);
        if (a is null) return false;
        var logo = a.Logo;
        _db.Modulos.RemoveRange(_db.Modulos.Where(m => m.AreaId == id));
        _db.Areas.Remove(a);
        Auditar(usuario, "borrar-area", a.Nombre);
        await _db.SaveChangesAsync();
        BorrarArchivo(logo);
        return true;
    }

    // ---------- logo ----------
    /// <summary>Solo PNG, JPG o WebP, reconocidos por su contenido. SVG no: puede llevar código.</summary>
    static string? TipoDeImagen(byte[] b)
    {
        if (b.Length > 8 && b.AsSpan(0, 8).SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A })) return ".png";
        if (b.Length > 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return ".jpg";
        if (b.Length > 12 && b.AsSpan(0, 4).SequenceEqual("RIFF"u8) && b.AsSpan(8, 4).SequenceEqual("WEBP"u8)) return ".webp";
        return null;
    }

    public async Task<bool> GuardarLogoAsync(int id, byte[] contenido, string usuario)
    {
        var a = await _db.Areas.FindAsync(id);
        if (a is null) return false;
        if (contenido.Length > MaxBytesLogo) throw new ErrorValidacion("El logo no puede pesar más de 1 MB.");
        var extension = TipoDeImagen(contenido) ?? throw new ErrorValidacion("El logo debe ser una imagen PNG, JPG o WebP (SVG no se admite).");
        Directory.CreateDirectory(_carpetaLogos);
        var nombre = Guid.NewGuid().ToString("N") + extension;
        await File.WriteAllBytesAsync(Path.Combine(_carpetaLogos, nombre), contenido);
        var anterior = a.Logo;
        a.Logo = nombre;
        Auditar(usuario, "logo-area", a.Nombre);
        await _db.SaveChangesAsync();
        BorrarArchivo(anterior);
        return true;
    }

    public async Task<bool> QuitarLogoAsync(int id, string usuario)
    {
        var a = await _db.Areas.FindAsync(id);
        if (a is null) return false;
        var anterior = a.Logo;
        a.Logo = "";
        Auditar(usuario, "quitar-logo-area", a.Nombre);
        await _db.SaveChangesAsync();
        BorrarArchivo(anterior);
        return true;
    }

    public async Task<(string Ruta, string Tipo)?> LogoAsync(int id)
    {
        var nombre = await _db.Areas.AsNoTracking().Where(a => a.Id == id).Select(a => a.Logo).FirstOrDefaultAsync();
        if (string.IsNullOrEmpty(nombre) || nombre != Path.GetFileName(nombre)) return null;
        var ruta = Path.Combine(_carpetaLogos, nombre);
        if (!File.Exists(ruta)) return null;
        return (Path.GetFullPath(ruta), Path.GetExtension(nombre) switch { ".png" => "image/png", ".jpg" => "image/jpeg", _ => "image/webp" });
    }

    void BorrarArchivo(string nombre)
    {
        if (nombre == "" || nombre != Path.GetFileName(nombre)) return;
        try { File.Delete(Path.Combine(_carpetaLogos, nombre)); }
        catch (IOException) { /* se queda un archivo huérfano: no afecta a nada */ }
    }

    // ---------- módulos ----------
    /// <summary>Pone un modelo en un área (o lo saca, si AreaId es null) con la forma en que se presenta.</summary>
    public async Task<bool> AsignarAsync(int modeloId, DatosModulo d, string usuario)
    {
        var modelo = await _db.Modelos.AsNoTracking().FirstOrDefaultAsync(m => m.Id == modeloId);
        if (modelo is null) return false;
        var m = await _db.Modulos.FirstOrDefaultAsync(x => x.ModeloId == modeloId);
        if (d.AreaId is not { } areaId)
        {
            if (m is not null) _db.Modulos.Remove(m);
            Auditar(usuario, "quitar-modulo", modelo.Nombre);
            await _db.SaveChangesAsync();
            return true;
        }
        var area = await _db.Areas.AsNoTracking().FirstOrDefaultAsync(a => a.Id == areaId) ?? throw new ErrorValidacion("El área no existe.");
        var icono = string.IsNullOrWhiteSpace(d.Icono) ? "grafico" : d.Icono;
        if (!Iconos.Contains(icono)) throw new ErrorValidacion($"El icono «{icono}» no existe.");
        var tipo = Texto(d.Tipo, 1, 16, "El tipo del módulo");
        var descripcion = Texto(d.Descripcion, 0, 300, "La descripción");
        var origen = Texto(d.Origen, 0, 80, "El origen de los datos");
        if (m is null) { m = new Modulo { ModeloId = modeloId }; _db.Modulos.Add(m); }
        m.AreaId = areaId; m.Tipo = tipo; m.Descripcion = descripcion; m.Origen = origen; m.Icono = icono;
        Auditar(usuario, "asignar-modulo", $"{modelo.Nombre} → {area.Nombre}");
        await GuardarAsync();
        return true;
    }

    // ---------- interno ----------
    static string Texto(string? x, int min, int max, string que)
    {
        var t = (x ?? "").Trim();
        if (t.Length < min || t.Length > max)
            throw new ErrorValidacion(min > 0 ? $"{que} necesita entre {min} y {max} caracteres." : $"{que} admite hasta {max} caracteres.");
        return t;
    }

    static void Aplicar(Area a, DatosArea d)
    {
        a.Nombre = Texto(d.Nombre, 2, 60, "El nombre del área");
        a.Lema = Texto(d.Lema, 0, 140, "El lema");
        var etiquetas = (d.Etiquetas ?? new()).Select(e => (e ?? "").Trim()).Where(e => e != "").Distinct(StringComparer.CurrentCultureIgnoreCase).ToList();
        if (etiquetas.Count > MaxEtiquetas) throw new ErrorValidacion($"Como mucho {MaxEtiquetas} etiquetas por área.");
        if (etiquetas.Any(e => e.Length > 30)) throw new ErrorValidacion("Cada etiqueta admite hasta 30 caracteres.");
        a.EtiquetasJson = JsonSerializer.Serialize(etiquetas);
        a.Orden = Math.Clamp(d.Orden ?? a.Orden, 0, 999);
    }

    void Auditar(string usuario, string accion, string detalle) =>
        _db.Auditoria.Add(new RegistroAuditoria { Usuario = usuario, Accion = accion, Detalle = detalle });

    async Task GuardarAsync()
    {
        try { await _db.SaveChangesAsync(); }
        catch (DbUpdateException) { throw new ErrorValidacion("Ya existe un área con ese nombre."); }
    }
}
