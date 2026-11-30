using System.Globalization;
using System.IO.Compression;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Xml;
using ExcelDataReader;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;

namespace SolarisBi.Infraestructura.Seguridad;

public sealed class ArchivosEspacioDisco(string ruta, PoliticaArchivos limites, IAnalisisArchivos analisis) : IArchivosEspacio
{
    private readonly SemaphoreSlim _recepcion = new(1);
    private static readonly string[] Extensiones = [".csv", ".txt", ".xlsx", ".xls"];

    public IReadOnlyList<ArchivoEspacio> Listar(int espacio) =>
        new DirectoryInfo(Preparar(espacio)).GetFiles().Where(f => (f.Attributes & FileAttributes.ReparsePoint) == 0 &&
            Extensiones.Contains(f.Extension.ToLowerInvariant()))
            .OrderByDescending(f => f.LastWriteTimeUtc)
            .Select(f => new ArchivoEspacio(f.Name, f.Length, f.LastWriteTimeUtc)).ToList();

    public static string RutaEspacio(string raiz, int espacio) => espacio == Espacio.General ? raiz :
        Path.Combine(raiz, "espacios", espacio.ToString(CultureInfo.InvariantCulture));

    public async Task<ArchivoEspacio> SubirAsync(int espacio, string nombre, Stream contenido, long longitud, CancellationToken ct)
    {
        var extension = Path.GetExtension(nombre).ToLowerInvariant();
        if (!Extensiones.Contains(extension)) throw new ErrorPermisoEspacio(400, "Solo se admiten .csv, .txt, .xlsx y .xls.");
        await _recepcion.WaitAsync(ct);
        string? temporal = null;
        try
        {
            var almacen = Preparar(espacio);
            if (longitud > limites.CuotaBytes - Listar(espacio).Sum(f => f.Bytes))
                throw new ErrorPermisoEspacio(413, "El espacio alcanzó su cuota de archivos.");
            var id = Guid.NewGuid().ToString("N");
            temporal = Path.Combine(Carpeta(Path.Combine(ruta, "cuarentena")), id + ".pendiente");
            await CopiarAsync(contenido, temporal, longitud, ct);
            QuitarEjecucion(temporal);
            var resultado = await analisis.AnalizarAsync(temporal, ct);
            if (resultado == ResultadoAnalisisArchivo.NoDisponible)
                throw new ErrorPermisoEspacio(503, "El análisis de archivos no está disponible.");
            if (resultado != ResultadoAnalisisArchivo.Aceptado)
                throw new ErrorPermisoEspacio(400, "El análisis de seguridad rechazó el archivo.");
            await ValidarContenidoAsync(temporal, extension, ct);
            var final = Path.Combine(almacen, id + extension);
            File.Move(temporal, final);
            temporal = null;
            var archivo = new FileInfo(final);
            return new(archivo.Name, archivo.Length, archivo.LastWriteTimeUtc);
        }
        finally
        {
            try { if (temporal is not null) File.Delete(temporal); }
            finally { _recepcion.Release(); }
        }
    }

    private async Task CopiarAsync(Stream origen, string temporal, long longitud, CancellationToken ct)
    {
        await using var destino = new FileStream(temporal, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, true);
        var buffer = new byte[81920];
        long total = 0;
        int n;
        while ((n = await origen.ReadAsync(buffer, ct)) != 0)
        {
            total += n;
            if (total > limites.MaximoBytes || total > longitud)
                throw new ErrorPermisoEspacio(413, "El archivo supera el tamaño máximo configurado.");
            await destino.WriteAsync(buffer.AsMemory(0, n), ct);
        }
        if (total != longitud) throw new ErrorPermisoEspacio(400, "La carga del archivo está incompleta.");
    }

    private string Preparar(int espacio)
    {
        Carpeta(ruta);
        if (espacio != Espacio.General) Carpeta(Path.Combine(ruta, "espacios"));
        return Carpeta(RutaEspacio(ruta, espacio));
    }

    private static string Carpeta(string rutaCompleta)
    {
        var carpeta = Directory.CreateDirectory(rutaCompleta);
        if ((carpeta.Attributes & FileAttributes.ReparsePoint) != 0)
            throw new ErrorPermisoEspacio(503, "El almacén de archivos no está disponible.");
        return carpeta.FullName;
    }

    private static void QuitarEjecucion(string temporal)
    {
        if (OperatingSystem.IsWindows())
        {
            var archivo = new FileInfo(temporal);
            var reglas = archivo.GetAccessControl();
            reglas.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.WorldSid, null),
                FileSystemRights.ExecuteFile, AccessControlType.Deny));
            archivo.SetAccessControl(reglas);
        }
        else File.SetUnixFileMode(temporal, UnixFileMode.UserRead | UnixFileMode.UserWrite);
    }

    private static async Task ValidarContenidoAsync(string temporal, string extension, CancellationToken ct)
    {
        try
        {
            if (extension == ".xlsx")
            {
                using var archivo = ZipFile.OpenRead(temporal);
                var libro = archivo.GetEntry("xl/workbook.xml");
                var manifiesto = archivo.GetEntry("[Content_Types].xml");
                if (libro is null || manifiesto is null || archivo.Entries.Count > 20_000 ||
                    archivo.Entries.Sum(x => x.Length) > 300L * 1024 * 1024) throw Rechazado();
                ValidarXml(libro, "workbook");
                ValidarXml(manifiesto, "Types");
                return;
            }
            if (extension == ".xls")
            {
                Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
                using var flujo = File.OpenRead(temporal);
                using var hoja = ExcelReaderFactory.CreateBinaryReader(flujo);
                if (hoja.ResultsCount < 1) throw Rechazado();
                return;
            }
            await NormalizarTextoAsync(temporal, ct);
        }
        catch (Exception e) when (e is InvalidDataException or NotSupportedException or
            ExcelDataReader.Exceptions.ExcelReaderException or XmlException or OverflowException)
        { throw Rechazado(); }
    }

    private static void ValidarXml(ZipArchiveEntry entrada, string raiz)
    {
        if (entrada.Length > 2 * 1024 * 1024) throw Rechazado();
        using var datos = entrada.Open();
        using var xml = XmlReader.Create(datos, new() { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null });
        xml.MoveToContent();
        if (xml.LocalName != raiz) throw Rechazado();
    }

    private static async Task NormalizarTextoAsync(string rutaTexto, CancellationToken ct)
    {
        var datos = await File.ReadAllBytesAsync(rutaTexto, ct);
        var inicio = datos.AsSpan().StartsWith(new byte[] { 0xEF, 0xBB, 0xBF }) ? 3 : 0;
        if (datos.AsSpan().StartsWith("MZ"u8) || datos.AsSpan().StartsWith("PK"u8) && datos.Length > 3 && datos[2] == 3 && datos[3] == 4)
            throw Rechazado();
        var salida = inicio;
        for (var i = inicio; i < datos.Length; i++)
        {
            var b = datos[i];
            if (b < 32 && b is not (9 or 10 or 13) || b == 127) throw Rechazado();
            if (b == 13)
            {
                datos[salida++] = 10;
                if (i + 1 < datos.Length && datos[i + 1] == 10) i++;
            }
            else datos[salida++] = b;
        }
        await using var destino = new FileStream(rutaTexto, FileMode.Truncate, FileAccess.Write, FileShare.None, 81920, true);
        await destino.WriteAsync(datos.AsMemory(inicio, salida - inicio), ct);
    }

    private static ErrorPermisoEspacio Rechazado() => new(400, "El contenido no coincide con el tipo de archivo.");
}
