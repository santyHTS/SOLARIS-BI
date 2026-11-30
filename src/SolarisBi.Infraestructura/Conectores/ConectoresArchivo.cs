using System.Diagnostics;
using DuckDB.NET.Data;
using ExcelDataReader;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;

namespace SolarisBi.Infraestructura.Conectores;

/// <summary>Los ficheros solo se leen de la carpeta de archivos de la app, por nombre simple: sin rutas ni «..».</summary>
public static class RutaArchivos
{
    public static string Resolver(ConfiguracionConexion c, params string[] extensiones)
    {
        var nombre = c.Param("archivo");
        if (nombre == "") throw new InvalidOperationException("Elige un archivo subido.");
        if (!NombreArchivo.Valido(nombre) || nombre.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
            throw new InvalidOperationException("Nombre de archivo no válido.");
        if (!extensiones.Contains(Path.GetExtension(nombre).ToLowerInvariant()))
            throw new InvalidOperationException($"Solo se admiten archivos {string.Join(", ", extensiones)}.");
        var completa = Path.GetFullPath(Path.Combine(c.CarpetaArchivos, nombre));
        if (!File.Exists(completa) || (File.GetAttributes(completa) & FileAttributes.ReparsePoint) != 0 ||
            (File.GetAttributes(c.CarpetaArchivos) & FileAttributes.ReparsePoint) != 0)
            throw new InvalidOperationException("El archivo no existe. Súbelo de nuevo.");
        return completa;
    }
}

public class ConectorCsv : IConector
{
    public TipoConexion Tipo => TipoConexion.Csv;
    public string Nombre => "CSV";
    public string? Limitaciones => null;
    public IReadOnlyList<CampoConfiguracion> Campos { get; } = new CampoConfiguracion[]
    {
        new("archivo", "Archivo CSV", "archivo", Obligatorio: true, Ayuda: "Súbelo desde esta pantalla (máx. 50 MB). Separador, comillas y tipos se detectan solos."),
    };

    static DuckDBConnection Abrir()
    {
        var cn = new DuckDBConnection("Data Source=:memory:");
        cn.Open();
        using var cmd = cn.CreateCommand();
        cmd.CommandText = "SET autoinstall_known_extensions=false; SET autoload_known_extensions=false;";
        cmd.ExecuteNonQuery();
        return cn;
    }

    /// <summary>Plantilla con {T} donde va la función de lectura; el archivo va siempre como parámetro.</summary>
    static DuckDBCommand Comando(DuckDBConnection cn, string plantilla, string ruta)
    {
        var cmd = cn.CreateCommand();
        cmd.CommandText = plantilla.Replace("{T}", EsUtf8(ruta) ? "read_csv_auto(?)" : "read_csv_auto(?, encoding='latin-1')");
        cmd.Parameters.Add(new DuckDBParameter(ruta));
        return cmd;
    }

    /// <summary>Los CSV de Excel «ANSI» vienen en Latin-1: si el inicio no es UTF-8 válido se lee como Latin-1.</summary>
    static bool EsUtf8(string ruta)
    {
        using var fs = File.OpenRead(ruta);
        var buf = new byte[1 << 20];
        int n = fs.Read(buf, 0, buf.Length);
        for (int recorte = 0; recorte <= 3 && n - recorte > 0; recorte++)
            if (System.Text.Unicode.Utf8.IsValid(buf.AsSpan(0, n - recorte))) return true;
        return false;
    }

    static string Tamano(long bytes) => bytes < 1024 ? $"{bytes} bytes" : bytes < 1 << 20 ? $"{bytes / 1024} KB" : $"{bytes / (1 << 20)} MB";

    public Task<ResultadoPrueba> ProbarAsync(ConfiguracionConexion c, CancellationToken ct)
    {
        var reloj = Stopwatch.StartNew();
        try
        {
            var ruta = RutaArchivos.Resolver(c, ".csv", ".txt");
            using var cn = Abrir();
            using var cmd = Comando(cn, "SELECT count(*) FROM (SELECT * FROM {T} LIMIT 1)", ruta);
            cmd.ExecuteScalar();
            return Task.FromResult(new ResultadoPrueba(true, "Archivo legible.", Tamano(new FileInfo(ruta).Length), reloj.ElapsedMilliseconds));
        }
        catch (Exception ex) { return Task.FromResult(new ResultadoPrueba(false, ex.Message, null, reloj.ElapsedMilliseconds)); }
    }

    public Task<IReadOnlyList<ObjetoDatos>> ListarAsync(ConfiguracionConexion c, CancellationToken ct)
    {
        RutaArchivos.Resolver(c, ".csv", ".txt");
        // El archivo se guarda como «8hex-nombre.csv»: al usuario se le muestra solo «nombre».
        var visible = System.Text.RegularExpressions.Regex.Replace(Path.GetFileNameWithoutExtension(c.Param("archivo")), "^[0-9a-f]{8}-", "");
        return Task.FromResult<IReadOnlyList<ObjetoDatos>>(new[] { new ObjetoDatos("", visible, "archivo") });
    }

    /// <summary>Solo existe un objeto: el archivo de la conexión. Cualquier otro nombre se rechaza.</summary>
    static void ExigirObjeto(ConfiguracionConexion c, ObjetoDatos o)
    {
        var visible = System.Text.RegularExpressions.Regex.Replace(Path.GetFileNameWithoutExtension(c.Param("archivo")), "^[0-9a-f]{8}-", "");
        if (o.Esquema != "" || o.Nombre != visible) throw new InvalidOperationException("El objeto indicado no existe en la conexión.");
    }

    public Task<IReadOnlyList<ColumnaInfo>> ColumnasAsync(ConfiguracionConexion c, ObjetoDatos o, CancellationToken ct)
    {
        var ruta = RutaArchivos.Resolver(c, ".csv", ".txt");
        ExigirObjeto(c, o);
        using var cn = Abrir();
        using var cmd = Comando(cn, "DESCRIBE SELECT * FROM {T}", ruta);
        using var r = cmd.ExecuteReader();
        var cols = new List<ColumnaInfo>();
        while (r.Read()) cols.Add(new ColumnaInfo(r.GetString(0), r.GetString(1), r.GetString(2) == "YES"));
        return Task.FromResult<IReadOnlyList<ColumnaInfo>>(cols);
    }

    public Task<LecturaTabla> LeerAsync(ConfiguracionConexion c, ObjetoDatos o, int maxFilas, CancellationToken ct)
    {
        var ruta = RutaArchivos.Resolver(c, ".csv", ".txt");
        ExigirObjeto(c, o);
        var cn = Abrir();
        try
        {
            var cmd = Comando(cn, $"SELECT * FROM {{T}} LIMIT {maxFilas + 1}", ruta);
            var r = cmd.ExecuteReader();
            return Task.FromResult(LecturaFilas.DeLector(r, maxFilas, () => { cmd.Dispose(); cn.Dispose(); return ValueTask.CompletedTask; }));
        }
        catch { cn.Dispose(); throw; }
    }

    public async Task<VistaPrevia> VistaPreviaAsync(ConfiguracionConexion c, ObjetoDatos o, int filas, CancellationToken ct)
    {
        filas = Math.Clamp(filas, 1, ConectorAdoNetBase.MaxFilasVistaPrevia);
        var ruta = RutaArchivos.Resolver(c, ".csv", ".txt");
        ExigirObjeto(c, o);
        using var cn = Abrir();
        using var cmd = Comando(cn, $"SELECT * FROM {{T}} LIMIT {filas + 1}", ruta);
        using var r = await cmd.ExecuteReaderAsync(ct);
        return await LectorDatos.LeerAsync(r, filas, ct);
    }
}

public class ConectorExcel : IConector
{
    static ConectorExcel() => System.Text.Encoding.RegisterProvider(System.Text.CodePagesEncodingProvider.Instance);

    public TipoConexion Tipo => TipoConexion.Excel;
    public string Nombre => "Excel";
    public string? Limitaciones => "Lee los valores de las celdas (no ejecuta macros ni recalcula fórmulas). La primera fila de cada hoja se toma como encabezado.";
    public IReadOnlyList<CampoConfiguracion> Campos { get; } = new CampoConfiguracion[]
    {
        new("archivo", "Libro de Excel", "archivo", Obligatorio: true, Ayuda: "Archivos .xlsx o .xls (máx. 50 MB)."),
    };

    static readonly string[] Ext = { ".xlsx", ".xls" };

    static IExcelDataReader Abrir(string ruta) =>
        ExcelReaderFactory.CreateReader(new FileStream(ruta, FileMode.Open, FileAccess.Read, FileShare.Read));

    public Task<ResultadoPrueba> ProbarAsync(ConfiguracionConexion c, CancellationToken ct)
    {
        var reloj = Stopwatch.StartNew();
        try
        {
            using var r = Abrir(RutaArchivos.Resolver(c, Ext));
            return Task.FromResult(new ResultadoPrueba(true, "Libro legible.", $"{r.ResultsCount} hoja(s)", reloj.ElapsedMilliseconds));
        }
        catch (Exception ex) { return Task.FromResult(new ResultadoPrueba(false, ex.Message, null, reloj.ElapsedMilliseconds)); }
    }

    public Task<IReadOnlyList<ObjetoDatos>> ListarAsync(ConfiguracionConexion c, CancellationToken ct)
    {
        using var r = Abrir(RutaArchivos.Resolver(c, Ext));
        var hojas = new List<ObjetoDatos>();
        do hojas.Add(new ObjetoDatos("", r.Name, "hoja")); while (r.NextResult());
        return Task.FromResult<IReadOnlyList<ObjetoDatos>>(hojas);
    }

    static bool IrAHoja(IExcelDataReader r, string nombre)
    {
        do if (r.Name == nombre) return true; while (r.NextResult());
        return false;
    }

    public Task<IReadOnlyList<ColumnaInfo>> ColumnasAsync(ConfiguracionConexion c, ObjetoDatos o, CancellationToken ct)
    {
        var v = LeerHoja(c, o, 50);
        return Task.FromResult<IReadOnlyList<ColumnaInfo>>(v.Columnas);
    }

    public Task<VistaPrevia> VistaPreviaAsync(ConfiguracionConexion c, ObjetoDatos o, int filas, CancellationToken ct) =>
        Task.FromResult(LeerHoja(c, o, Math.Clamp(filas, 1, ConectorAdoNetBase.MaxFilasVistaPrevia)));

    public Task<LecturaTabla> LeerAsync(ConfiguracionConexion c, ObjetoDatos o, int maxFilas, CancellationToken ct)
    {
        var r = Abrir(RutaArchivos.Resolver(c, Ext));
        if (!IrAHoja(r, o.Nombre)) { r.Dispose(); throw new InvalidOperationException("La hoja indicada no existe."); }
        var cabecera = r.Read() ? Enumerable.Range(0, r.FieldCount).Select(i => (r.GetValue(i)?.ToString() ?? "").Trim())
            .Select((t, i) => t == "" ? $"Columna{i + 1}" : t).ToArray() : Array.Empty<string>();
        var cols = cabecera.Select(n => new ColumnaLectura(n, null)).ToList();
        IEnumerable<object?[]> Filas()
        {
            while (r.Read())
            {
                var f = new object?[cabecera.Length];
                for (int i = 0; i < f.Length; i++) f[i] = LecturaFilas.Normalizar(r.GetValue(i));
                yield return f;
            }
        }
        return Task.FromResult(LecturaFilas.DeLista(cols, Filas(), maxFilas, () => { r.Dispose(); return ValueTask.CompletedTask; }));
    }

    VistaPrevia LeerHoja(ConfiguracionConexion c, ObjetoDatos o, int filas)
    {
        using var r = Abrir(RutaArchivos.Resolver(c, Ext));
        if (!IrAHoja(r, o.Nombre)) throw new InvalidOperationException("La hoja indicada no existe.");
        if (!r.Read()) return new VistaPrevia(Array.Empty<ColumnaInfo>(), Array.Empty<object?[]>(), false);
        var n = r.FieldCount;
        var nombres = Enumerable.Range(0, n).Select(i => (r.GetValue(i)?.ToString() ?? "").Trim())
            .Select((t, i) => t == "" ? $"Columna{i + 1}" : t).ToArray();
        var datos = new List<object?[]>();
        var tipos = new string?[n];
        bool truncado = false;
        while (r.Read())
        {
            if (datos.Count >= filas) { truncado = true; break; }
            var fila = new object?[n];
            for (int i = 0; i < n; i++)
            {
                var v = r.GetValue(i);
                fila[i] = LectorDatos.Convertir(v);
                if (v is not null) tipos[i] ??= v.GetType().Name;
            }
            datos.Add(fila);
        }
        var cols = nombres.Select((nom, i) => new ColumnaInfo(nom, tipos[i] ?? "vacía", true)).ToList();
        return new VistaPrevia(cols, datos, truncado);
    }
}
