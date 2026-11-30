using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using SolarisBi.Aplicacion.Motor;
using SolarisBi.Infraestructura.Motor;
using SolarisBi.Infraestructura.Persistencia;
using Xunit;

namespace SolarisBi.Pruebas;

public class ExportacionCsvPruebas
{
    static ResultadoConsulta R(object?[]? total, params object?[][] filas) => new()
    {
        Columnas = { new("Agentes[equipo]", "VARCHAR", "dimension"), new("Importe", "DOUBLE", "medida") },
        Filas = filas.ToList(), Total = total
    };

    [Fact]
    public void Usa_punto_y_coma_coma_decimal_y_sin_separador_de_millares()
    {
        var csv = ExportacionCsv.Generar(R(null, new object?[] { "Norte", 1234567.5 }));
        Assert.Equal("Agentes[equipo];Importe\r\nNorte;1234567,5\r\n", csv);
    }

    [Fact]
    public void Lleva_BOM_para_que_Excel_lea_los_acentos()
    {
        var b = ExportacionCsv.Bytes(R(null, new object?[] { "Peñón", 1.0 }));
        Assert.Equal(new byte[] { 0xEF, 0xBB, 0xBF }, b.Take(3).ToArray());
        Assert.Contains("Peñón", System.Text.Encoding.UTF8.GetString(b));
    }

    [Theory]
    [InlineData("=HYPERLINK(\"http://x\")")]
    [InlineData("+1+1")]
    [InlineData("-2+3")]
    [InlineData("@SUM(A1)")]
    [InlineData("\t=1")]
    public void Un_texto_que_Excel_ejecutaria_como_formula_lleva_apostrofo(string peligroso)
    {
        Assert.StartsWith("'", ExportacionCsv.Campo(peligroso).TrimStart('"'));
    }

    [Fact]
    public void Un_numero_negativo_no_lleva_apostrofo_y_los_booleanos_son_1_y_0()
    {
        Assert.Equal("-12,5", ExportacionCsv.Campo(-12.5));
        Assert.Equal("-3", ExportacionCsv.Campo(-3L));
        Assert.Equal("1", ExportacionCsv.Campo(true));
        Assert.Equal("0", ExportacionCsv.Campo(false));
        Assert.Equal("", ExportacionCsv.Campo(null));
    }

    [Fact]
    public void Los_textos_con_separador_comillas_o_saltos_se_entrecomillan()
    {
        Assert.Equal("\"a;b\"", ExportacionCsv.Campo("a;b"));
        Assert.Equal("\"di \"\"hola\"\"\"", ExportacionCsv.Campo("di \"hola\""));
        Assert.Equal("\"dos\nlíneas\"", ExportacionCsv.Campo("dos\nlíneas"));
    }

    [Fact]
    public void El_total_va_en_la_ultima_linea()
    {
        var csv = ExportacionCsv.Generar(R(new object?[] { "Total", 970.0 }, new object?[] { "Norte", 700.0 }));
        Assert.EndsWith("Total;970\r\n", csv);
    }
}

[Collection("Api")]
public class ExportacionApiPruebas : IClassFixture<FabricaApi>
{
    readonly FabricaApi _f;
    public ExportacionApiPruebas(FabricaApi f) { _f = f; }

    [Fact]
    public async Task Exportar_exige_sesion_y_cabecera_anticsrf()
    {
        var c = _f.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true, AllowAutoRedirect = false });
        c.DefaultRequestHeaders.Add("X-Solaris-Csrf", "1");
        var r = await c.PostAsJsonAsync("/api/modelos/1/consulta.csv", new { dimensiones = Array.Empty<string>() });
        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
    }

    [Fact]
    public async Task Exportar_un_modelo_sin_datos_da_un_400_claro_y_no_deja_rastro_de_exportacion()
    {
        var c = _f.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true });
        c.DefaultRequestHeaders.Add("X-Solaris-Csrf", "1");
        var ini = await c.PostAsJsonAsync("/api/auth/inicializar", new { usuario = "admin", nombre = "Admin", contrasena = "clave-de-prueba-123" });
        if (!ini.IsSuccessStatusCode)
            (await c.PostAsJsonAsync("/api/auth/entrar", new { usuario = "admin", contrasena = "clave-de-prueba-123" })).EnsureSuccessStatusCode();
        var m = await (await c.PostAsJsonAsync("/api/modelos", new { nombre = "Para exportar" })).Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var r = await c.PostAsJsonAsync($"/api/modelos/{m.GetProperty("id").GetInt32()}/consulta.csv",
            new { dimensiones = Array.Empty<string>(), medidas = Array.Empty<object>() });
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        using var scope = _f.Services.CreateScope();
        Assert.DoesNotContain(scope.ServiceProvider.GetRequiredService<BiContexto>().Auditoria.ToList(), a => a.Accion == "exportar-csv");
    }
}

public class ColoresInterfazPruebas
{
    [Fact]
    public void Ningun_componente_escribe_colores_a_mano()
    {
        var raiz = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../.."));
        var src = Path.Combine(raiz, "src", "SolarisBi.Interfaz", "src");
        // Colores en hexadecimal (#abc o #aabbcc), rgb() o hsl() dentro del código de la interfaz.
        var color = new Regex(@"[""'`:\s]#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b|\brgba?\(|\bhsla?\(");
        var malos = Directory.EnumerateFiles(src, "*.ts*", SearchOption.AllDirectories)
            .SelectMany(f => File.ReadLines(f).Select((l, i) => (f, i, l)).Where(x => color.IsMatch(x.l)))
            .Select(x => $"{Path.GetFileName(x.f)}:{x.i + 1}").ToList();
        Assert.Empty(malos);
    }
}
