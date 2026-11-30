using System.Reflection;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;
using Xunit;

namespace SolarisBi.Pruebas.Arquitectura;

public sealed class CapasPruebas
{
    private static readonly string Raiz = BuscarRaiz();
    private static readonly string Fuentes = Path.Combine(Raiz, "src");
    private static readonly Regex DependenciaExterna = new(
        @"\b(?:Microsoft\.(?:EntityFrameworkCore|AspNetCore|Data)|System\.Data\.Odbc|DuckDB(?:NET)?|HttpContext|IFormFile|SqlConnection|OdbcConnection)\b");
    private static readonly Regex AccesoEf = new(
        @"\b(?:Microsoft\.EntityFrameworkCore|BiContexto|DbContext|DbSet|DbContextOptions|DbUpdateException|DbUpdateConcurrencyException|AddDbContext|UseSqlite)\b");

    [Fact]
    public void Dominio_solo_depende_de_la_biblioteca_base()
    {
        var proyecto = "SolarisBi.Dominio";
        ComprobarProyecto(proyecto);
        ComprobarEnsamblado(typeof(Conexion).Assembly);
        Assert.Empty(ReferenciasEnFuentes(proyecto, DependenciaExterna));
    }

    [Fact]
    public void Aplicacion_referencia_solo_Dominio()
    {
        var proyecto = "SolarisBi.Aplicacion";
        ComprobarProyecto(proyecto, "SolarisBi.Dominio");
        ComprobarEnsamblado(typeof(AprobacionOrigenes).Assembly, "SolarisBi.Dominio");
        Assert.Empty(ReferenciasEnFuentes(proyecto, DependenciaExterna));
    }

    [Fact]
    public void Web_solo_conserva_los_accesos_a_EF_heredados_y_registrados()
    {
        ComprobarExcepciones("ExcepcionesWeb.txt", ReferenciasEnFuentes("SolarisBi.Web", AccesoEf));
    }

    [Fact]
    public void Web_solo_usa_Infraestructura_en_composicion_o_en_las_excepciones_registradas()
    {
        var tipos = typeof(SolarisBi.Infraestructura.Persistencia.BiContexto).Assembly.GetExportedTypes()
            .Where(t => t.IsClass || t.IsValueType)
            .Select(t => Regex.Escape(t.Name.Split((char)96)[0]))
            .Distinct(StringComparer.Ordinal);
        var patron = new Regex(@"\b(?:SolarisBi\.Infraestructura|" + string.Join("|", tipos) + @")\b");
        var usos = ReferenciasEnFuentes("SolarisBi.Web", patron)
            .Where(uso => !uso.StartsWith("Program.cs | ", StringComparison.Ordinal));
        ComprobarExcepciones("ExcepcionesInfraestructuraWeb.txt", usos);
    }

    private static void ComprobarExcepciones(string archivo, IEnumerable<string> usos)
    {
        var ruta = Path.Combine(Raiz, "pruebas", "SolarisBi.Pruebas.Arquitectura", archivo);
        var permitidos = File.ReadLines(ruta).Where(l => l.Length > 0 && l[0] != '#').ToArray();
        var detectados = usos.ToArray();
        var nuevos = detectados.Except(permitidos, StringComparer.Ordinal).ToArray();
        var eliminados = permitidos.Except(detectados, StringComparer.Ordinal).ToArray();
        Assert.True(nuevos.Length == 0, "Dependencias nuevas en Web:" + Environment.NewLine + string.Join(Environment.NewLine, nuevos));
        Assert.True(eliminados.Length == 0, "Elimina las excepciones resueltas:" + Environment.NewLine + string.Join(Environment.NewLine, eliminados));
        Assert.Equal(permitidos.Order(StringComparer.Ordinal), detectados.Order(StringComparer.Ordinal));
    }

    private static void ComprobarProyecto(string nombre, params string[] proyectosPermitidos)
    {
        var ruta = Path.Combine(Fuentes, nombre, nombre + ".csproj");
        var xml = XDocument.Load(ruta);
        var referencias = xml.Descendants().Where(n => n.Name.LocalName is "PackageReference" or "FrameworkReference" or "Reference" or "COMReference");
        Assert.Empty(referencias);
        var proyectos = xml.Descendants().Where(n => n.Name.LocalName == "ProjectReference")
            .Select(n => (string?)n.Attribute("Include") ?? "").Select(referencia =>
                Path.GetFullPath(referencia.Replace((char)92,'/'), Path.GetDirectoryName(ruta)!));
        var esperado = proyectosPermitidos.Select(p => Path.Combine(Fuentes, p, p + ".csproj"));
        Assert.Equal(esperado.Order(StringComparer.Ordinal), proyectos.Order(StringComparer.Ordinal));
    }

    private static void ComprobarEnsamblado(Assembly ensamblado, params string[] permitidos)
    {
        var referencias = ensamblado.GetReferencedAssemblies().Select(a => a.Name ?? "");
        Assert.DoesNotContain(referencias, n => n != "System" && n != "mscorlib" && n != "netstandard"
            && !n.StartsWith("System.", StringComparison.Ordinal) && !permitidos.Contains(n, StringComparer.Ordinal));
    }

    private static IEnumerable<string> ReferenciasEnFuentes(string proyecto, Regex patron)
    {
        var carpeta = Path.Combine(Fuentes, proyecto);
        foreach (var archivo in Directory.EnumerateFiles(carpeta, "*.cs", SearchOption.AllDirectories))
        {
            var ruta = Path.GetRelativePath(carpeta, archivo).Replace((char)92,'/');
            if (ruta.Split('/').Any(segmento => segmento is "obj" or "bin")) continue;
            foreach (var linea in File.ReadLines(archivo))
            {
                var codigo = linea.Trim();
                if (!codigo.StartsWith("//", StringComparison.Ordinal) && patron.IsMatch(codigo))
                    yield return ruta + " | " + codigo;
            }
        }
    }

    private static string BuscarRaiz()
    {
        for (var carpeta = new DirectoryInfo(AppContext.BaseDirectory); carpeta is not null; carpeta = carpeta.Parent)
            if (File.Exists(Path.Combine(carpeta.FullName, "SolarisBi.slnx"))) return carpeta.FullName;
        throw new DirectoryNotFoundException("No se encontró SolarisBi.slnx desde la salida de la prueba.");
    }
}
