using Microsoft.AspNetCore.DataProtection;
using SolarisBi.Infraestructura.Especificacion;
using SolarisBi.Infraestructura.Seguridad;
using Xunit;

namespace SolarisBi.Pruebas;

public class AnalizadorMarkdownPruebas
{
    readonly AnalizadorMarkdown _a = new();

    [Fact]
    public void Detecta_titulo_fuentes_tablas_y_variables()
    {
        var r = _a.Analizar("# Mi informe\n\nUsa BigQuery y SQL Server. Tabla `JZZ.Insights_YGMM`.\nVariable `SOLARIS_OpenAI__ApiKey`.\n");
        Assert.Equal("Mi informe", r.Titulo);
        Assert.Contains(r.Fuentes, f => f.Tipo == "BigQuery");
        Assert.Contains(r.Fuentes, f => f.Tipo == "SqlServer");
        Assert.Contains(r.Tablas, t => t.Nombre == "JZZ.Insights_YGMM");
        Assert.Contains("SOLARIS_OpenAI__ApiKey", r.VariablesEntorno);
    }

    [Fact]
    public void Tacha_secretos_y_no_los_devuelve_nunca()
    {
        var r = _a.Analizar("# X\nConexión: password=SuperSecreta99 y token: abcd1234efgh y sk-abcdefghijklmnopqrstuv\n");
        Assert.Equal(3, r.SecretosTachados);
        Assert.DoesNotContain("SuperSecreta99", r.MarkdownSaneado);
        Assert.DoesNotContain("abcd1234efgh", r.MarkdownSaneado);
        Assert.DoesNotContain("sk-abcdefghijklmnopqrstuv", r.MarkdownSaneado);
    }

    [Theory]
    [InlineData("`ModulosGaia.Todos`")]
    [InlineData("`.gitlab-ci.yml`")]
    [InlineData("`Models/Vertical.cs`")]
    public void No_confunde_codigo_ni_ficheros_con_tablas(string texto)
    {
        var r = _a.Analizar("# X\n" + texto);
        Assert.Empty(r.Tablas);
    }

    [Fact]
    public void Documento_sin_titulo_recibe_uno_por_defecto()
    {
        Assert.Equal("Especificación sin título", _a.Analizar("solo texto").Titulo);
    }

    [Fact]
    public void Analiza_el_resumen_real_de_SOLARIS_si_esta_disponible()
    {
        var ruta = Environment.GetEnvironmentVariable("SOLARIS_BI_MD_EJEMPLO");
        if (ruta is null || !File.Exists(ruta)) return; // opcional: solo si se indica el fichero
        var r = _a.Analizar(File.ReadAllText(ruta));
        Assert.Contains(r.Fuentes, f => f.Tipo == "BigQuery");
        Assert.DoesNotContain(r.Tablas, t => t.Nombre == "ModulosGaia.Todos");
    }
}

public class SeguridadPruebas
{
    [Fact]
    public void Hash_verifica_la_contrasena_correcta_y_rechaza_la_incorrecta()
    {
        var h = new HasheadorPbkdf2();
        var hash = h.Hashear("una-clave-larga-123");
        Assert.True(h.Verificar("una-clave-larga-123", hash));
        Assert.False(h.Verificar("otra-clave", hash));
        Assert.DoesNotContain("una-clave-larga-123", hash);
    }

    [Fact]
    public void Dos_hashes_de_la_misma_contrasena_son_distintos()
    {
        var h = new HasheadorPbkdf2();
        Assert.NotEqual(h.Hashear("igual-igual-12"), h.Hashear("igual-igual-12"));
    }

    [Fact]
    public void Los_secretos_se_cifran_y_se_descifran()
    {
        var s = new AlmacenSecretosDataProtection(new EphemeralDataProtectionProvider());
        var cifrado = s.Cifrar("cadena-secreta");
        Assert.NotEqual("cadena-secreta", cifrado);
        Assert.DoesNotContain("cadena-secreta", cifrado);
        Assert.Equal("cadena-secreta", s.Descifrar(cifrado));
    }
}

public class ArquitecturaPruebas
{
    [Fact]
    public void Ningun_fichero_de_codigo_pasa_de_800_lineas()
    {
        var raiz = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../.."));
        var src = Path.Combine(raiz, "src");
        var excesos = Directory.EnumerateFiles(src, "*.*", SearchOption.AllDirectories)
            .Where(f => (f.EndsWith(".cs") || f.EndsWith(".ts") || f.EndsWith(".tsx") || f.EndsWith(".css"))
                        && !f.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}")
                        && !f.Contains($"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}")
                        && !f.Contains("node_modules") && !f.Contains("wwwroot"))
            .Where(f => File.ReadLines(f).Count() > 800)
            .ToList();
        Assert.Empty(excesos);
    }

    [Fact]
    public void Ningun_css_escribe_colores_fuera_de_la_paleta()
    {
        var raiz = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../.."));
        var estilos = Path.Combine(raiz, "src", "SolarisBi.Interfaz", "src", "estilos");
        var color = new System.Text.RegularExpressions.Regex(@"#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(");
        var malos = Directory.EnumerateFiles(estilos, "*.css")
            // Solo las dos hojas de tokens (paleta Boosted y tema SOLARIS) pueden escribir colores.
            .Where(f => !f.EndsWith("paleta-boosted.css") && !f.EndsWith("tema-solaris.css"))
            .SelectMany(f => File.ReadLines(f).Select((l, i) => (f, i, l)).Where(x => color.IsMatch(x.l)))
            .Select(x => $"{Path.GetFileName(x.f)}:{x.i + 1}")
            .ToList();
        Assert.Empty(malos);
    }
}
