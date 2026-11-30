using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using SolarisBi.Aplicacion.Motor;
using SolarisBi.Infraestructura.Motor;
using SolarisBi.Infraestructura.Motor.Expresiones;
using Xunit;

namespace SolarisBi.Pruebas;

public class AnalisisMedidaPruebas
{
    static DefinicionModelo Def() => new()
    {
        Medidas =
        {
            new Medida { Nombre = "Utilidad", Expresion = "SUM(V[Utilidad])" },
            new Medida { Nombre = "Ventas", Expresion = "SUM(V[Importe])" },
            new Medida { Nombre = "Margen", Expresion = "DIVIDE([Utilidad], [Ventas])", Formato = "porcentaje" },
        },
    };
    static AnalisisDeMedida Analizar(string expresion, string? nombre = null) => AnalisisMedida.Analizar(Def(), null, expresion, nombre);

    [Fact]
    public void Una_division_se_explica_con_numerador_denominador_y_sus_formulas()
    {
        var a = Analizar("DIVIDE([Utilidad], [Ventas])", "Margen");
        Assert.Equal("Porcentaje (división)", a.Operacion);
        Assert.Equal("[Utilidad] / [Ventas]", a.Estructura);
        Assert.Equal(new[] { "Numerador", "Denominador" }, a.Partes.Select(p => p.Rotulo));
        Assert.Equal("[Utilidad]", a.Partes[0].Texto);
        Assert.Equal("SUM(V[Utilidad])", a.Partes[0].Definicion);
        Assert.True(a.Partes.All(p => p.Calculable));
        Assert.Equal(new[] { "Utilidad", "Ventas" }, a.Medidas);
        // Las columnas se siguen a través de las medidas citadas.
        Assert.Equal(new[] { "V[Utilidad]", "V[Importe]" }, a.Columnas);
    }

    [Fact]
    public void Una_suma_dice_la_columna_que_usa_y_esa_parte_no_se_calcula_sola()
    {
        var a = Analizar("SUM(V[Importe])", "Ventas");
        Assert.Equal("Suma", a.Operacion);
        Assert.Equal("V[Importe]", Assert.Single(a.Partes).Texto);
        Assert.False(a.Partes[0].Calculable);
        Assert.Equal(new[] { "V[Importe]" }, a.Columnas);
    }

    [Theory]
    [InlineData("AVERAGE(V[Importe])", "Promedio")]
    [InlineData("DISTINCTCOUNT(V[Cliente])", "Recuento de distintos")]
    [InlineData("COUNTROWS(V)", "Recuento de filas")]
    [InlineData("[Ventas] / 12", "División")]
    [InlineData("([Ventas] - [Utilidad]) / [Ventas] * 100", "Porcentaje (por 100)")]
    [InlineData("[Ventas] - [Utilidad]", "Resta")]
    [InlineData("CALCULATE([Ventas], V[Region] = \"Norte\")", "Cálculo con filtros")]
    [InlineData("IF([Ventas] > 0, 1, 0)", "Condicional")]
    [InlineData("42", "Valor fijo")]
    public void Cada_operacion_se_reconoce(string expresion, string operacion) => Assert.Equal(operacion, Analizar(expresion).Operacion);

    [Fact]
    public void El_filtro_de_un_calculate_se_muestra_pero_no_se_calcula_solo()
    {
        var a = Analizar("CALCULATE([Ventas], V[Region] = \"Norte\")");
        Assert.True(a.Partes[0].Calculable);
        Assert.Equal("V[Region] = \"Norte\"", a.Partes[1].Texto);
        Assert.False(a.Partes[1].Calculable);
    }

    [Theory]
    [InlineData("([Ventas] - [Utilidad]) / [Ventas]")]
    [InlineData("[Ventas] - ([Utilidad] - 1)")]
    [InlineData("-([Ventas] + 2) * 3")]
    [InlineData("'Mi tabla'[Col]]rara] & \"di \"\"hola\"\"\"")]
    [InlineData("CALCULATE(SUM(V[Importe]), V[Region] IN {\"Norte\", \"Sur\"}, ALL(V))")]
    public void El_texto_reconstruido_significa_lo_mismo(string expresion)
    {
        var texto = AnalisisMedida.Texto(Analizador.Analizar(expresion));
        Assert.Equal(texto, AnalisisMedida.Texto(Analizador.Analizar(texto)));
        Assert.Equal(Forma(Analizador.Analizar(expresion)), Forma(Analizador.Analizar(texto)));
    }

    /// <summary>El árbol sin las posiciones, para comparar dos expresiones.</summary>
    static string Forma(Nodo n) => n switch
    {
        Binario b => $"({b.Op} {Forma(b.Izq)} {Forma(b.Der)})",
        Unario u => $"({u.Op} {Forma(u.E)})",
        Llamada c => $"{c.Nombre}({string.Join(",", c.Args.Select(Forma))})",
        EnLista e => $"{Forma(e.E)} en {string.Join(",", e.Items.Select(Forma))}",
        Col c => $"{c.Tabla}|{c.Nombre}",
        _ => AnalisisMedida.Texto(n),
    };

    [Fact]
    public void Una_formula_mal_escrita_se_rechaza_con_su_motivo()
    {
        Assert.Throws<ErrorModelo>(() => Analizar("DIVIDE([Utilidad], "));
        Assert.Throws<ErrorModelo>(() => Analizar("[NoExiste] / 2"));
    }
}

[Collection("Api")]
public class VistaPreviaMedidaApiPruebas : IClassFixture<FabricaApi>
{
    readonly FabricaApi _f;
    public VistaPreviaMedidaApiPruebas(FabricaApi f) { _f = f; }

    static async Task<JsonElement> Json(HttpResponseMessage r)
    {
        var t = await r.Content.ReadAsStringAsync();
        Assert.True(r.IsSuccessStatusCode, $"{r.RequestMessage!.RequestUri}: {(int)r.StatusCode} {t}");
        return JsonDocument.Parse(t).RootElement.Clone();
    }

    [Fact]
    public async Task Con_datos_se_calculan_numerador_y_denominador_y_al_cambiar_la_formula_cambia_el_resultado()
    {
        var c = _f.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true });
        c.DefaultRequestHeaders.Add("X-Solaris-Csrf", "1");
        var ini = await c.PostAsJsonAsync("/api/auth/inicializar", new { usuario = "admin", nombre = "Admin", contrasena = "clave-de-prueba-123" });
        if (!ini.IsSuccessStatusCode) (await c.PostAsJsonAsync("/api/auth/entrar", new { usuario = "admin", contrasena = "clave-de-prueba-123" })).EnsureSuccessStatusCode();

        var forma = new MultipartFormDataContent { { new ByteArrayContent("region;importe;utilidad\nNorte;100;20\nSur;300;90\n"u8.ToArray()), "archivo", "margen.csv" } };
        var archivo = (await Json(await c.PostAsync("/api/archivos", forma))).GetProperty("nombre").GetString();
        var conexion = (await Json(await c.PostAsJsonAsync("/api/conexiones",
            new { nombre = "csv-margen", tipo = "Csv", parametros = new { archivo }, secretos = new { } }))).GetProperty("id").GetInt32();
        await _f.AprobarOrigenAsync(conexion, comprobarMuestra: true);
        var objetos = await Json(await c.GetAsync($"/api/conexiones/{conexion}/objetos"));
        var nombreObjeto = objetos[0].GetProperty("nombre").GetString();
        object Definicion(string margen) => new
        {
            tablas = new[] { new { nombre = "Datos", origen = new { conexionId = conexion, esquema = "", nombre = nombreObjeto }, pasos = Array.Empty<object>() } },
            relaciones = Array.Empty<object>(), jerarquias = Array.Empty<object>(),
            medidas = new[]
            {
                new { nombre = "Ventas", expresion = "SUM(Datos[importe])", formato = "numero" },
                new { nombre = "Utilidad", expresion = "SUM(Datos[utilidad])", formato = "numero" },
                new { nombre = "Margen", expresion = margen, formato = "porcentaje" },
            },
        };
        var modelo = await Json(await c.PostAsJsonAsync("/api/modelos", new { nombre = "Con margen", definicion = Definicion("DIVIDE([Utilidad], [Ventas])") }));
        var id = modelo.GetProperty("id").GetInt32();
        await Json(await c.PostAsync($"/api/modelos/{id}/actualizar", null));
        var estado = "";
        for (var i = 0; i < 100 && estado is not ("ok" or "error"); i++)
        {
            await Task.Delay(200);
            var e = await Json(await c.GetAsync($"/api/modelos/{id}/estado"));
            estado = e.GetProperty("actualizacion").GetProperty("estado").GetString()!;
        }
        Assert.Equal("ok", estado);

        var analisis = await Json(await c.PostAsJsonAsync($"/api/modelos/{id}/medidas/analizar", new { expresion = "DIVIDE([Utilidad], [Ventas])", nombre = "Margen" }));
        var partes = analisis.GetProperty("partes").EnumerateArray().Select(p => p.GetProperty("texto").GetString()!).ToArray();
        Assert.Equal(new[] { "[Utilidad]", "[Ventas]" }, partes);

        // Así lo pide la interfaz: la medida y cada parte como expresiones, con los filtros del gráfico.
        async Task<double[]> Calcular(object[] filtros)
        {
            var medidas = new object[] { new { medida = "Margen", alias = "resultado" } }
                .Concat(partes.Select((p, i) => (object)new { expresion = p, alias = $"parte{i}" })).ToArray();
            var r = await Json(await c.PostAsJsonAsync($"/api/modelos/{id}/consulta", new
            {
                dimensiones = Array.Empty<string>(), medidas, filtros, orden = Array.Empty<object>(), calculosRapidos = Array.Empty<object>(), limite = 1, totalGeneral = false,
            }));
            return r.GetProperty("filas")[0].EnumerateArray().Select(x => x.GetDouble()).ToArray();
        }
        Assert.Equal(new[] { 0.275, 110, 400 }, await Calcular(Array.Empty<object>()));
        Assert.Equal(new[] { 0.2, 20, 100 }, await Calcular(new object[] { new { campo = "Datos[region]", operador = "en", valores = new[] { "Norte" } } }));

        // Se cambia la fórmula desde el panel: sin recargar los datos, el resultado es el nuevo (la caché no devuelve el viejo).
        var version = modelo.GetProperty("version").GetInt32();
        await Json(await c.PutAsJsonAsync($"/api/modelos/{id}", new { nombre = "Con margen", version, definicion = Definicion("DIVIDE([Ventas], [Utilidad])") }));
        Assert.Equal(400.0 / 110, (await Calcular(Array.Empty<object>()))[0], 9);
    }
}
