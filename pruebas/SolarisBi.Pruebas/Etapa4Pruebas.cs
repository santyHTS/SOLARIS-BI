using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Aplicacion.Motor;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Conectores;
using SolarisBi.Infraestructura.Motor;
using SolarisBi.Infraestructura.Motor.Expresiones;
using Xunit;

namespace SolarisBi.Pruebas;

/// <summary>Origen en memoria para probar el motor sin servidores: solo sustituye a la fuente; todo lo demás es el motor real (DuckDB).</summary>
public sealed class ConectorMemoria : IConector
{
    public record Tabla(string[] Columnas, Type?[] Tipos, object?[][] Filas);
    readonly Dictionary<string, Tabla> _t;
    public ConectorMemoria(Dictionary<string, Tabla> t) { _t = t; }
    public TipoConexion Tipo => TipoConexion.Csv;
    public string Nombre => "memoria";
    public IReadOnlyList<CampoConfiguracion> Campos => Array.Empty<CampoConfiguracion>();
    public string? Limitaciones => null;
    public Task<ResultadoPrueba> ProbarAsync(ConfiguracionConexion c, CancellationToken ct) => throw new NotSupportedException();
    public Task<IReadOnlyList<ObjetoDatos>> ListarAsync(ConfiguracionConexion c, CancellationToken ct) => throw new NotSupportedException();
    public Task<IReadOnlyList<ColumnaInfo>> ColumnasAsync(ConfiguracionConexion c, ObjetoDatos o, CancellationToken ct) => throw new NotSupportedException();
    public Task<VistaPrevia> VistaPreviaAsync(ConfiguracionConexion c, ObjetoDatos o, int filas, CancellationToken ct) => throw new NotSupportedException();
    public Task<LecturaTabla> LeerAsync(ConfiguracionConexion c, ObjetoDatos o, int maxFilas, CancellationToken ct)
    {
        var t = _t[o.Nombre];
        var cols = t.Columnas.Select((n, i) => new ColumnaLectura(n, t.Tipos[i])).ToList();
        return Task.FromResult(LecturaFilas.DeLista(cols, t.Filas, maxFilas, () => ValueTask.CompletedTask));
    }
}

public sealed class ResolvedorMemoria : IResolvedorOrigenes
{
    readonly IConector _c;
    public ResolvedorMemoria(IConector c) { _c = c; }
    public Task<(IConector, ConfiguracionConexion)> ObtenerAsync(int id, CancellationToken ct) =>
        Task.FromResult((_c, new ConfiguracionConexion(TipoConexion.Csv, new Dictionary<string, string>(), new Dictionary<string, string>(), "")));
}

public class MotorPruebas : IDisposable
{
    static DateTime D(string s) => DateTime.Parse(s, System.Globalization.CultureInfo.InvariantCulture);
    readonly MotorDatos _m = new(new OpcionesMotor { MemoriaMaxMB = 512 });
    public void Dispose() => _m.Dispose();

    static ConectorMemoria Datos(Action<Dictionary<string, ConectorMemoria.Tabla>>? ajustar = null)
    {
        var t = new Dictionary<string, ConectorMemoria.Tabla>
        {
            ["ventas"] = new(new[] { "id", "fecha", "agente_id", "producto_id", "importe", "unidades" },
                new Type?[] { typeof(long), typeof(DateTime), typeof(long), typeof(long), typeof(decimal), typeof(long) },
                new[]
                {
                    new object?[] { 1L, D("2026-01-05"), 1L, 10L, 100.0m, 1L },
                    new object?[] { 2L, D("2026-01-20"), 1L, 11L, 250.0m, 2L },
                    new object?[] { 3L, D("2026-02-03"), 2L, 10L, 80.0m, 1L },
                    new object?[] { 4L, D("2026-02-15"), 2L, 11L, 120.0m, 3L },
                    new object?[] { 5L, D("2026-02-28"), 3L, 10L, 50.0m, 1L },
                    new object?[] { 6L, D("2026-03-10"), 3L, 12L, 300.0m, 4L },   // producto 12 no existe en productos
                    new object?[] { 7L, D("2026-03-11"), null, 10L, 70.0m, 1L },  // sin agente
                }),
            ["agentes"] = new(new[] { "agente_id", "nombre", "equipo" }, new Type?[] { typeof(long), typeof(string), typeof(string) },
                new[]
                {
                    new object?[] { 1L, "Ana", "Norte" }, new object?[] { 2L, "Beto", "Sur" },
                    new object?[] { 3L, "Carla", "Norte" }, new object?[] { 4L, "Dani", "Sur" },
                }),
            ["productos"] = new(new[] { "producto_id", "nombre", "categoria" }, new Type?[] { typeof(long), typeof(string), typeof(string) },
                new[] { new object?[] { 10L, "Café", "Bebidas" }, new object?[] { 11L, "Té", "Bebidas" } }),
            ["metas"] = new(new[] { "agente_id", "meta" }, new Type?[] { typeof(long), typeof(decimal) },
                new[] { new object?[] { 1L, 300m }, new object?[] { 2L, 250m }, new object?[] { 3L, 400m }, new object?[] { 4L, 100m } }),
        };
        ajustar?.Invoke(t);
        return new ConectorMemoria(t);
    }

    static TablaModelo T(string nombre, string origen, params Paso[] pasos) =>
        new() { Nombre = nombre, Origen = new OrigenTabla { ConexionId = 1, Nombre = origen }, Pasos = pasos.ToList() };

    static DefinicionModelo Modelo() => new()
    {
        Tablas =
        {
            T("Ventas", "ventas"), T("Agentes", "agentes"), T("Productos", "productos"), T("Metas", "metas"),
            new TablaModelo { Nombre = "Calendario", Calendario = new OrigenCalendario { Tabla = "Ventas", Columna = "fecha" } },
        },
        Relaciones =
        {
            new Relacion { DesdeTabla = "Ventas", DesdeColumna = "agente_id", HaciaTabla = "Agentes", HaciaColumna = "agente_id" },
            new Relacion { DesdeTabla = "Ventas", DesdeColumna = "producto_id", HaciaTabla = "Productos", HaciaColumna = "producto_id" },
            new Relacion { DesdeTabla = "Metas", DesdeColumna = "agente_id", HaciaTabla = "Agentes", HaciaColumna = "agente_id" },
            new Relacion { DesdeTabla = "Ventas", DesdeColumna = "fecha", HaciaTabla = "Calendario", HaciaColumna = "Fecha" },
        },
        Medidas =
        {
            new Medida { Nombre = "Importe", Expresion = "SUM(Ventas[importe])" },
            new Medida { Nombre = "Meta", Expresion = "SUM(Metas[meta])" },
            new Medida { Nombre = "Operaciones", Expresion = "COUNTROWS(Ventas)" },
            new Medida { Nombre = "Agentes con venta", Expresion = "DISTINCTCOUNT(Ventas[agente_id])" },
            new Medida { Nombre = "Cumplimiento", Expresion = "DIVIDE([Importe], [Meta])" },
            new Medida { Nombre = "Importe total", Expresion = "CALCULATE([Importe], ALL(Agentes))" },
            new Medida { Nombre = "Peso", Expresion = "DIVIDE([Importe], [Importe total])" },
            new Medida { Nombre = "Importe de enero", Expresion = "CALCULATE([Importe], Calendario[Mes] = 1)" },
            new Medida { Nombre = "Importe Norte", Expresion = "CALCULATE([Importe], Agentes[equipo] = \"Norte\")" },
        },
    };

    async Task<ResultadoConsulta> Q(DefinicionModelo def, ConsultaModelo q, bool sql = false)
    {
        if (_m.Estado(1) is null) await _m.CargarAsync(1, def, new ResolvedorMemoria(Datos()), default);
        return await _m.ConsultarAsync(1, def, q, sql, default);
    }

    static ConsultaModelo C(string[] dims, string[] medidas, params FiltroConsulta[] filtros) => new()
    {
        Dimensiones = dims.ToList(), Medidas = medidas.Select(m => new MedidaConsulta { Medida = m }).ToList(), Filtros = filtros.ToList()
    };
    static double N(object? v) => Convert.ToDouble(v);
    static Dictionary<string, object?[]> PorClave(ResultadoConsulta r) => r.Filas.ToDictionary(f => f[0]?.ToString() ?? "(vacío)", f => f);

    // ---------------- carga ----------------

    [Fact]
    public async Task Carga_tablas_con_el_numero_de_filas_y_tipos_correctos()
    {
        var inf = await _m.CargarAsync(1, Modelo(), new ResolvedorMemoria(Datos()), default);
        var v = inf.Tablas.First(t => t.Nombre == "Ventas");
        Assert.Equal(7, v.Filas);
        Assert.Contains(v.Columnas, c => c.Nombre == "importe" && c.Tipo.StartsWith("DOUBLE"));
        Assert.Contains(v.Columnas, c => c.Nombre == "id" && c.Tipo.StartsWith("BIGINT"));
        Assert.Equal(4, inf.Tablas.First(t => t.Nombre == "Agentes").Filas);
        // calendario: del 5 de enero al 11 de marzo de 2026 = 66 días
        Assert.Equal(66, inf.Tablas.First(t => t.Nombre == "Calendario").Filas);
    }

    [Fact]
    public async Task Todas_las_relaciones_validas_y_la_de_producto_avisa_de_filas_huerfanas()
    {
        var inf = await _m.CargarAsync(1, Modelo(), new ResolvedorMemoria(Datos()), default);
        Assert.All(inf.Relaciones, r => Assert.True(r.Valida, r.Mensaje));
        Assert.Equal(1, inf.Relaciones[0].Huerfanas == 0 ? 1 : 0); // agente: la venta sin agente tiene NULL, no huérfana
        Assert.Equal(1, inf.Relaciones[1].Huerfanas);              // producto 12 no existe
    }

    [Fact]
    public async Task El_limite_de_filas_marca_la_tabla_como_truncada()
    {
        using var pequeno = new MotorDatos(new OpcionesMotor { MaxFilasPorTabla = 3, MemoriaMaxMB = 256 });
        var def = new DefinicionModelo { Tablas = { T("Ventas", "ventas") } };
        var inf = await pequeno.CargarAsync(1, def, new ResolvedorMemoria(Datos()), default);
        Assert.Equal(3, inf.Tablas[0].Filas);
        Assert.True(inf.Tablas[0].Truncada);
        Assert.NotEmpty(inf.Tablas[0].Avisos);
    }

    // ---------------- cifras calculadas a mano ----------------

    [Fact]
    public async Task Total_de_importe_es_970()
    {
        var r = await Q(Modelo(), C(Array.Empty<string>(), new[] { "Importe" }));
        Assert.Equal(970, N(r.Filas[0][0]), 6);
    }

    [Fact]
    public async Task Las_formulas_en_espanol_dan_lo_mismo_y_dividir_entre_cero_queda_vacio()
    {
        var def = Modelo();
        def.Medidas.Add(new Medida { Nombre = "Media por operación", Expresion = "suma(Ventas[importe]) / filas(Ventas)" });
        def.Medidas.Add(new Medida { Nombre = "Norte en español", Expresion = "Suma(Ventas[importe], Agentes[equipo] = \"Norte\")" });
        def.Medidas.Add(new Medida { Nombre = "Entre cero", Expresion = "suma(Ventas[importe]) / 0" });
        def.Medidas.Add(new Medida { Nombre = "Grande", Expresion = "si([Importe] > 500 y [Operaciones] >= 7, verdadero, falso)" });
        def.Medidas.Add(new Medida { Nombre = "Mínimo con tilde", Expresion = "MÍNIMO(Ventas[importe])" });
        def.Medidas.Add(new Medida { Nombre = "Equipos", Expresion = "calcular([Importe], Agentes[equipo] en {\"Norte\", \"Sur\"}, sin_filtrar(Calendario))" });
        var r = await Q(def, C(Array.Empty<string>(), new[] { "Media por operación", "Norte en español", "Entre cero", "Grande", "Mínimo con tilde", "Equipos" }));
        Assert.Equal(970.0 / 7, N(r.Filas[0][0]), 6);
        Assert.Equal(700, N(r.Filas[0][1]), 6);
        Assert.Null(r.Filas[0][2]);
        Assert.True((bool)r.Filas[0][3]!);
        Assert.Equal(50, N(r.Filas[0][4]), 6);
        Assert.Equal(900, N(r.Filas[0][5]), 6);
        var e = Assert.Throws<ErrorModelo>(() => new ConstructorConsultas(def, null).Validar("sumar(Ventas[importe])"));
        Assert.Contains("sumar", e.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Un_parametro_vale_en_una_medida_y_en_una_condicion_con_lo_elegido_dentro_de_su_intervalo()
    {
        var def = Modelo();
        def.Parametros.Add(new Parametro { Nombre = "Factor", Minimo = 0, Maximo = 2, Paso = 0.5, Valor = 1 });
        def.Parametros.Add(new Parametro { Nombre = "Corte", Minimo = 0, Maximo = 500, Paso = 10, Valor = 100 });
        def.Medidas.Add(new Medida { Nombre = "Importe ajustado", Expresion = "[Importe] * [Factor]" });
        def.Medidas.Add(new Medida { Nombre = "Importe grande", Expresion = "CALCULATE(SUM(Ventas[importe]), Ventas[importe] > [Corte])" });
        var medidas = new[] { "Importe ajustado", "Importe grande" };

        // Sin elegir nada: los valores iniciales (×1 y más de 100: 250 + 120 + 300).
        var inicial = await Q(def, C(Array.Empty<string>(), medidas));
        Assert.Equal(970, N(inicial.Filas[0][0]), 6);
        Assert.Equal(670, N(inicial.Filas[0][1]), 6);

        // Lo elegido en el informe (×2 y más de 200: 250 + 300).
        var q = C(Array.Empty<string>(), medidas);
        q.Parametros = new() { ["factor"] = 2, ["Corte"] = 200 };
        var elegido = await Q(def, q);
        Assert.Equal(1940, N(elegido.Filas[0][0]), 6);
        Assert.Equal(550, N(elegido.Filas[0][1]), 6);

        // Fuera del intervalo se queda en el borde (×2 como máximo).
        q.Parametros = new() { ["Factor"] = 50 };
        Assert.Equal(1940, N((await Q(def, q)).Filas[0][0]), 6);

        // Sin datos se comprueba que el parámetro existe.
        new ConstructorConsultas(def, null).Validar("[Factor] * 2");
        Assert.Throws<ErrorModelo>(() => new ConstructorConsultas(def, null).Validar("[Desconocido] * 2"));
    }

    [Fact]
    public async Task Importe_por_equipo_incluye_la_venta_sin_agente_y_suma_970()
    {
        var r = await Q(Modelo(), C(new[] { "Agentes[equipo]" }, new[] { "Importe" }));
        var f = PorClave(r);
        Assert.Equal(700, N(f["Norte"][1]), 6);
        Assert.Equal(200, N(f["Sur"][1]), 6);
        Assert.Equal(70, N(f["(vacío)"][1]), 6);
        Assert.Equal(970, r.Filas.Sum(x => N(x[1])), 6);
    }

    [Fact]
    public async Task Dos_tablas_de_hechos_no_se_multiplican_entre_si()
    {
        // Metas por equipo: Norte 300+400 = 700, Sur 250+100 = 350. Si se contara dos veces por las ventas saldrían otras cifras.
        var r = await Q(Modelo(), C(new[] { "Agentes[equipo]" }, new[] { "Importe", "Meta" }));
        var f = PorClave(r);
        Assert.Equal(700, N(f["Norte"][2]), 6);
        Assert.Equal(350, N(f["Sur"][2]), 6);   // Dani tiene meta pero no ventas: debe aparecer
        Assert.Equal(200, N(f["Sur"][1]), 6);
        Assert.Null(f["(vacío)"][2]);            // la venta sin agente no tiene meta
    }

    [Fact]
    public async Task Cumplimiento_divide_bien_y_el_total_se_recalcula_no_se_suma()
    {
        var q = C(new[] { "Agentes[equipo]" }, new[] { "Cumplimiento" });
        q.TotalGeneral = true;
        var r = await Q(Modelo(), q);
        var f = PorClave(r);
        Assert.Equal(1.0, N(f["Norte"][1]), 6);
        Assert.Equal(200.0 / 350.0, N(f["Sur"][1]), 6);
        Assert.Null(f["(vacío)"][1]);            // sin meta: DIVIDE devuelve vacío
        // Total: 970 / 1050; sumar los porcentajes de las filas daría otra cosa
        Assert.Equal(970.0 / 1050.0, N(r.Total![1]), 6);
    }

    [Fact]
    public async Task Peso_sobre_el_total_con_ALL_da_la_porcion_de_cada_equipo()
    {
        var r = await Q(Modelo(), C(new[] { "Agentes[equipo]" }, new[] { "Peso" }));
        var f = PorClave(r);
        Assert.Equal(700.0 / 970, N(f["Norte"][1]), 6);
        Assert.Equal(200.0 / 970, N(f["Sur"][1]), 6);
        Assert.Equal(1.0, r.Filas.Sum(x => N(x[1])), 6);
    }

    [Fact]
    public async Task CALCULATE_con_filtro_sobre_la_dimension_sustituye_el_contexto()
    {
        // Importe Norte debe valer 700 en todas las filas de equipo (el filtro pisa la dimensión)
        var r = await Q(Modelo(), C(new[] { "Agentes[equipo]" }, new[] { "Importe Norte" }));
        Assert.All(r.Filas, f => Assert.Equal(700, N(f[1]), 6));
    }

    [Fact]
    public async Task Importe_de_enero_se_repite_en_todos_los_meses()
    {
        var r = await Q(Modelo(), C(new[] { "Calendario[Mes]" }, new[] { "Importe", "Importe de enero" }));
        var f = PorClave(r);
        Assert.Equal(350, N(f["1"][1]), 6); Assert.Equal(250, N(f["2"][1]), 6); Assert.Equal(370, N(f["3"][1]), 6);
        Assert.All(r.Filas, x => Assert.Equal(350, N(x[2]), 6));
    }

    [Fact]
    public async Task Conteos_y_distintos()
    {
        var r = await Q(Modelo(), C(new[] { "Agentes[equipo]" }, new[] { "Operaciones", "Agentes con venta" }));
        var f = PorClave(r);
        Assert.Equal(4, N(f["Norte"][1]), 6); Assert.Equal(2, N(f["Sur"][1]), 6); Assert.Equal(1, N(f["(vacío)"][1]), 6);
        Assert.Equal(2, N(f["Norte"][2]), 6); // Ana y Carla
        var total = await Q(Modelo(), C(Array.Empty<string>(), new[] { "Agentes con venta" }));
        Assert.Equal(3, N(total.Filas[0][0]), 6);
    }

    [Fact]
    public async Task Filtro_por_dimension_relacionada_excluye_el_producto_huerfano()
    {
        // Categoría = Bebidas: ventas 1-5 y 7 = 100+250+80+120+50+70 = 670 (la 6, producto 12, queda fuera)
        var r = await Q(Modelo(), C(new[] { "Agentes[equipo]" }, new[] { "Importe" },
            new FiltroConsulta { Campo = "Productos[categoria]", Operador = "en", Valores = { "Bebidas" } }));
        var f = PorClave(r);
        Assert.Equal(400, N(f["Norte"][1]), 6); Assert.Equal(200, N(f["Sur"][1]), 6); Assert.Equal(70, N(f["(vacío)"][1]), 6);
    }

    [Fact]
    public async Task Filtro_de_la_consulta_tambien_afecta_a_las_medidas_con_ALL_de_otra_tabla()
    {
        // ALL(Agentes) quita el filtro de agentes pero conserva el de productos
        var q = C(new[] { "Agentes[equipo]" }, new[] { "Importe total" },
            new FiltroConsulta { Campo = "Productos[categoria]", Operador = "en", Valores = { "Bebidas" } },
            new FiltroConsulta { Campo = "Agentes[equipo]", Operador = "en", Valores = { "Norte" } });
        var r = await Q(Modelo(), q);
        Assert.Single(r.Filas);
        Assert.Equal(670, N(r.Filas[0][1]), 6); // total de bebidas de todos los equipos
    }

    [Fact]
    public async Task Calculos_rapidos_sobre_los_meses()
    {
        var q = C(new[] { "Calendario[Mes]" }, new[] { "Importe" });
        q.CalculosRapidos = new()
        {
            new() { Medida = "Importe", Tipo = "acumulado", Alias = "acum" },
            new() { Medida = "Importe", Tipo = "variacion", Alias = "var" },
            new() { Medida = "Importe", Tipo = "porcentajeTotal", Alias = "pct" },
            new() { Medida = "Importe", Tipo = "ranking", Alias = "rank" },
            new() { Medida = "Importe", Tipo = "mediaMovil", Ventana = 2, Alias = "mm" },
        };
        var r = await Q(Modelo(), q);
        var f = PorClave(r);
        Assert.Equal(350, N(f["1"][2]), 6); Assert.Equal(600, N(f["2"][2]), 6); Assert.Equal(970, N(f["3"][2]), 6);       // acumulado
        Assert.Null(f["1"][3]); Assert.Equal(-100, N(f["2"][3]), 6); Assert.Equal(120, N(f["3"][3]), 6);                 // variación
        Assert.Equal(350.0 / 970, N(f["1"][4]), 6);                                                                       // % del total
        Assert.Equal(2, N(f["1"][5]), 6); Assert.Equal(3, N(f["2"][5]), 6); Assert.Equal(1, N(f["3"][5]), 6);             // ranking
        Assert.Equal(300, N(f["2"][6]), 6); Assert.Equal(310, N(f["3"][6]), 6);                                           // media móvil de 2
    }

    [Fact]
    public async Task Medida_rapida_con_expresion_propia_y_alias()
    {
        var q = new ConsultaModelo
        {
            Dimensiones = { "Agentes[equipo]" },
            Medidas = { new MedidaConsulta { Expresion = "SUM(Ventas[importe]) / SUM(Ventas[unidades])", Alias = "Precio medio" } }
        };
        var r = await Q(Modelo(), q);
        var f = PorClave(r);
        Assert.Equal("Precio medio", r.Columnas[1].Nombre);
        Assert.Equal(700.0 / 8, N(f["Norte"][1]), 6);   // unidades Norte: 1+2+1+4 = 8
    }

    [Fact]
    public async Task Solo_dimensiones_lista_los_valores_distintos_para_una_segmentacion()
    {
        var r = await Q(Modelo(), C(new[] { "Productos[categoria]" }, Array.Empty<string>()));
        Assert.Single(r.Filas);
        Assert.Equal("Bebidas", r.Filas[0][0]);
    }

    [Fact]
    public async Task Orden_descendente_y_limite_con_marca_de_truncado()
    {
        var q = C(new[] { "Calendario[Mes]" }, new[] { "Importe" });
        q.Orden = new() { new OrdenConsulta { Campo = "Importe", Descendente = true } };
        q.Limite = 2;
        var r = await Q(Modelo(), q);
        Assert.Equal(2, r.Filas.Count);
        Assert.True(r.Truncado);
        Assert.Equal(370, N(r.Filas[0][1]), 6);
    }

    [Fact]
    public async Task La_segunda_consulta_igual_sale_de_la_cache_y_una_recarga_la_invalida()
    {
        var q = C(new[] { "Agentes[equipo]" }, new[] { "Importe" });
        var r1 = await Q(Modelo(), q);
        var r2 = await _m.ConsultarAsync(1, Modelo(), q, false, default);
        Assert.False(r1.DeCache); Assert.True(r2.DeCache);
        await _m.CargarAsync(1, Modelo(), new ResolvedorMemoria(Datos()), default);
        Assert.False((await _m.ConsultarAsync(1, Modelo(), q, false, default)).DeCache);
    }

    [Fact]
    public async Task Una_recarga_con_datos_nuevos_cambia_las_cifras_y_borra_el_esquema_anterior()
    {
        var q = C(Array.Empty<string>(), new[] { "Importe" });
        Assert.Equal(970, N((await Q(Modelo(), q)).Filas[0][0]), 6);
        var otros = Datos(t => t["ventas"] = t["ventas"] with { Filas = t["ventas"].Filas.Take(2).ToArray() });
        await _m.CargarAsync(1, Modelo(), new ResolvedorMemoria(otros), default);
        Assert.Equal(350, N((await _m.ConsultarAsync(1, Modelo(), q, false, default)).Filas[0][0]), 6);
    }

    // ---------------- seguridad y errores ----------------

    [Fact]
    public async Task Un_valor_de_filtro_con_inyeccion_SQL_solo_es_texto()
    {
        var r = await Q(Modelo(), C(new[] { "Agentes[equipo]" }, new[] { "Importe" },
            new FiltroConsulta { Campo = "Agentes[equipo]", Operador = "en", Valores = { "Norte'); DROP TABLE Ventas; --" } }));
        Assert.Empty(r.Filas);
        Assert.Equal(970, N((await _m.ConsultarAsync(1, Modelo(), C(Array.Empty<string>(), new[] { "Importe" }), false, default)).Filas[0][0]), 6); // sigue todo ahí
    }

    [Theory]
    [InlineData("Agentes[no_existe]", "columna")]
    [InlineData("Tablita[equipo]", "tabla")]
    [InlineData("equipo", "campo")]
    public async Task Campos_inexistentes_dan_un_error_claro(string campo, string _)
    {
        var e = await Assert.ThrowsAsync<ErrorModelo>(() => Q(Modelo(), C(new[] { campo }, new[] { "Importe" })));
        Assert.False(string.IsNullOrWhiteSpace(e.Message));
    }

    [Fact]
    public async Task Nombres_de_tabla_con_comillas_o_corchetes_se_rechazan_al_cargar()
    {
        var def = new DefinicionModelo { Tablas = { T("Mala\"; DROP", "ventas") } };
        await Assert.ThrowsAsync<ErrorModelo>(() => _m.CargarAsync(9, def, new ResolvedorMemoria(Datos()), default));
    }

    [Theory]
    [InlineData("SUM(Ventas[no_existe])")]
    [InlineData("SUM(Agentes[equipo])")]                       // columna de texto
    [InlineData("SUM(Ventas[importe]")]                        // falta paréntesis
    [InlineData("DROPTABLE(Ventas[importe])")]                 // función que no existe
    [InlineData("Ventas[importe]")]                            // fuera de una agregación
    [InlineData("CALCULATE(SUM(Ventas[importe]), ALL())")]     // ALL sin argumentos
    [InlineData("[NoExiste]")]
    public async Task Medidas_invalidas_se_rechazan_con_error(string expr)
    {
        var def = Modelo();
        await _m.CargarAsync(1, def, new ResolvedorMemoria(Datos()), default);
        Assert.Throws<ErrorModelo>(() => _m.Validar(def, 1, expr, null));
    }

    [Fact]
    public async Task Una_medida_que_se_refiere_a_si_misma_se_detecta()
    {
        var def = Modelo();
        def.Medidas.Add(new Medida { Nombre = "A", Expresion = "[B] + 1" });
        def.Medidas.Add(new Medida { Nombre = "B", Expresion = "[A] + 1" });
        var e = await Assert.ThrowsAsync<ErrorModelo>(() => Q(def, C(Array.Empty<string>(), new[] { "A" })));
        Assert.Contains("ciclo", e.Message);
    }

    [Fact]
    public async Task Una_relacion_con_claves_repetidas_en_el_lado_uno_se_marca_invalida_y_bloquea_las_consultas()
    {
        var datos = Datos(t => t["agentes"] = t["agentes"] with { Filas = t["agentes"].Filas.Append(new object?[] { 1L, "Ana bis", "Norte" }).ToArray() });
        var inf = await _m.CargarAsync(1, Modelo(), new ResolvedorMemoria(datos), default);
        Assert.False(inf.Relaciones[0].Valida);
        Assert.Contains("repetidos", inf.Relaciones[0].Mensaje);
        var e = await Assert.ThrowsAsync<ErrorModelo>(() => _m.ConsultarAsync(1, Modelo(), C(new[] { "Agentes[equipo]" }, new[] { "Importe" }), false, default));
        Assert.Contains("no es válida", e.Message);
        // sin usar la relación rota, el resto del modelo sigue funcionando
        Assert.Equal(970, N((await _m.ConsultarAsync(1, Modelo(), C(Array.Empty<string>(), new[] { "Importe" }), false, default)).Filas[0][0]), 6);
    }

    [Fact]
    public async Task Muchos_a_muchos_se_guarda_con_aviso_no_filtra_y_lo_dice()
    {
        var def = Modelo();
        def.Relaciones[0].Cardinalidad = "muchos-muchos";
        var inf = await _m.CargarAsync(1, def, new ResolvedorMemoria(Datos()), default);
        Assert.True(inf.Relaciones[0].Valida);
        Assert.Equal("aviso", inf.Relaciones[0].Nivel);
        Assert.Contains("tabla puente", inf.Relaciones[0].Mensaje);
        // Agentes[agente_id] es única: el aviso propone la cardinalidad que sí filtra.
        Assert.Contains("uno a muchos", inf.Relaciones[0].Mensaje);
    }

    [Fact]
    public async Task Sin_relacion_activa_entre_tablas_el_error_lo_explica()
    {
        var def = Modelo();
        def.Relaciones[2].Activa = false; // Metas → Agentes
        var e = await Assert.ThrowsAsync<ErrorModelo>(() => Q(def, C(new[] { "Agentes[equipo]" }, new[] { "Meta" })));
        Assert.Contains("relación activa", e.Message);
    }

    [Fact]
    public async Task Dimension_inalcanzable_desde_la_tabla_de_hechos_se_explica()
    {
        // La medida está en Agentes y la dimensión en Ventas: el filtro no puede ir del lado «muchos» al «uno»
        var e = await Assert.ThrowsAsync<ErrorModelo>(() => Q(Modelo(), new ConsultaModelo
        {
            Dimensiones = { "Ventas[producto_id]" }, Medidas = { new MedidaConsulta { Expresion = "COUNTROWS(Agentes)" } }
        }));
        Assert.Contains("relación activa", e.Message);
    }

    [Fact]
    public async Task Consultar_un_modelo_sin_cargar_da_un_error_claro()
    {
        using var vacio = new MotorDatos(new OpcionesMotor { MemoriaMaxMB = 256 });
        await Assert.ThrowsAsync<ErrorModelo>(() => vacio.ConsultarAsync(5, Modelo(), C(Array.Empty<string>(), new[] { "Importe" }), false, default));
    }

    [Fact]
    public async Task El_SQL_solo_se_devuelve_si_se_pide()
    {
        var q = C(new[] { "Agentes[equipo]" }, new[] { "Importe" });
        Assert.Null((await Q(Modelo(), q)).Sql);
        var con = await _m.ConsultarAsync(1, Modelo(), q, true, default);
        Assert.Contains("WITH", con.Sql);
        Assert.DoesNotContain("Norte", con.Sql); // los valores van como parámetros
    }
}

public class EscalaPruebas
{
    readonly Xunit.Abstractions.ITestOutputHelper _o;
    public EscalaPruebas(Xunit.Abstractions.ITestOutputHelper o) { _o = o; }

    [Fact]
    public async Task Un_millon_de_filas_se_carga_y_se_consulta_en_tiempos_razonables()
    {
        const int n = 1_000_000;
        var rnd = new Random(42);
        var filas = new object?[n][];
        double esperado = 0; var porRegion = new double[5];
        for (int i = 0; i < n; i++)
        {
            long region = rnd.Next(5); double imp = Math.Round(rnd.NextDouble() * 1000, 2);
            filas[i] = new object?[] { (long)i, region, new DateTime(2026, 1, 1).AddDays(i % 365), imp };
            esperado += imp; porRegion[region] += imp;
        }
        var origen = new ConectorMemoria(new() { ["hechos"] = new(new[] { "id", "region", "fecha", "importe" },
            new Type?[] { typeof(long), typeof(long), typeof(DateTime), typeof(double) }, filas) });
        var def = new DefinicionModelo
        {
            Tablas = { new TablaModelo { Nombre = "Hechos", Origen = new OrigenTabla { ConexionId = 1, Nombre = "hechos" } } },
            Medidas = { new Medida { Nombre = "Importe", Expresion = "SUM(Hechos[importe])" }, new Medida { Nombre = "N", Expresion = "COUNTROWS(Hechos)" } }
        };
        using var motor = new MotorDatos(new OpcionesMotor { MemoriaMaxMB = 1024 });
        var sw = System.Diagnostics.Stopwatch.StartNew();
        var inf = await motor.CargarAsync(1, def, new ResolvedorMemoria(origen), default);
        var carga = sw.Elapsed.TotalSeconds;
        Assert.Equal(n, inf.Tablas[0].Filas);

        sw.Restart();
        var r = await motor.ConsultarAsync(1, def, new ConsultaModelo
        {
            Dimensiones = { "Hechos[region]" }, Medidas = { new MedidaConsulta { Medida = "Importe" }, new MedidaConsulta { Medida = "N" } }
        }, false, default);
        var consulta = sw.Elapsed.TotalSeconds;
        _o.WriteLine($"1.000.000 filas: carga {carga:0.0} s · consulta agrupada {consulta * 1000:0} ms");

        Assert.Equal(5, r.Filas.Count);
        Assert.Equal(n, r.Filas.Sum(f => Convert.ToInt64(f[2])));
        // Sumas en coma flotante: el orden de suma cambia los últimos decimales, así que se compara con tolerancia relativa.
        static void Casi(double esp, double real) => Assert.True(Math.Abs(esp - real) <= 1e-8 * Math.Abs(esp), $"esperado {esp}, real {real}");
        Casi(esperado, r.Filas.Sum(f => Convert.ToDouble(f[1])));
        for (int k = 0; k < 5; k++) Casi(porRegion[k], Convert.ToDouble(r.Filas.First(f => Convert.ToInt64(f[0]) == k)[1]));
        Assert.True(carga < 60, $"La carga tardó {carga:0.0} s");
        Assert.True(consulta < 5, $"La consulta tardó {consulta:0.0} s");
    }
}

public class TransformacionesPruebas : IDisposable
{
    static DateTime D(string s) => DateTime.Parse(s, System.Globalization.CultureInfo.InvariantCulture);
    readonly MotorDatos _m = new(new OpcionesMotor { MemoriaMaxMB = 256 });
    public void Dispose() => _m.Dispose();

    static ConectorMemoria Origen() => new(new Dictionary<string, ConectorMemoria.Tabla>
    {
        ["crudo"] = new(new[] { "agente", "region", "importe", "fecha", "nota" },
            new Type?[] { typeof(string), typeof(string), typeof(string), typeof(string), typeof(string) },
            new[]
            {
                new object?[] { "Ana Pérez", "norte", "1.520,50", "2026-01-05", "a-b-c" },
                new object?[] { "Beto Ruiz", "sur", "980,00", "2026-01-06", "x-y" },
                new object?[] { "Ana Pérez", "norte", "1.520,50", "2026-01-05", "a-b-c" },   // duplicada
                new object?[] { "Carla Gil", "norte", "abc", "no es fecha", null },          // valores no convertibles
            }),
        ["otros"] = new(new[] { "region", "responsable" }, new Type?[] { typeof(string), typeof(string) },
            new[] { new object?[] { "norte", "Laura" }, new object?[] { "sur", "Mario" } }),
    });

    async Task<(List<ColumnaCatalogo> Cols, List<object?[]> Filas)> Probar(params Paso[] pasos)
    {
        var def = new DefinicionModelo
        {
            Tablas =
            {
                new TablaModelo { Nombre = "T", Origen = new OrigenTabla { ConexionId = 1, Nombre = "crudo" }, Pasos = pasos.ToList() },
                new TablaModelo { Nombre = "Otros", Origen = new OrigenTabla { ConexionId = 1, Nombre = "otros" } },
            }
        };
        var inf = await _m.CargarAsync(1, def, new ResolvedorMemoria(Origen()), default);
        var q = new ConsultaModelo();
        // Se leen las filas con una consulta de solo dimensiones sobre todas las columnas
        var cols = inf.Tablas.First(t => t.Nombre == "T").Columnas;
        q.Dimensiones = cols.Select(c => $"T[{c.Nombre}]").ToList();
        q.Limite = 100;
        var r = await _m.ConsultarAsync(1, def, q, false, default);
        return (cols, r.Filas);
    }

    static Paso P(string tipo, Action<Paso> a) { var p = new Paso { Tipo = tipo }; a(p); return p; }

    [Fact]
    public async Task Quitar_duplicados_deja_filas_unicas()
    {
        var (_, filas) = await Probar(P("duplicados", _ => { }));
        Assert.Equal(3, filas.Count);
    }

    [Fact]
    public async Task Tipo_decimal_con_coma_convierte_1520_50_y_deja_vacio_lo_que_no_es_numero()
    {
        var (cols, filas) = await Probar(
            P("tipo", p => { p.Columna = "importe"; p.TipoDato = "decimal"; p.SeparadorDecimal = ","; }),
            P("duplicados", _ => { }),
            P("ordenar", p => p.Columna = "agente"));
        Assert.StartsWith("DOUBLE", cols.First(c => c.Nombre == "importe").Tipo);
        var imp = filas.ToDictionary(f => f[0]!.ToString()!, f => f[2]);
        Assert.Equal(1520.5, Convert.ToDouble(imp["Ana Pérez"]), 6);
        Assert.Equal(980.0, Convert.ToDouble(imp["Beto Ruiz"]), 6);
        Assert.Null(imp["Carla Gil"]);
    }

    [Fact]
    public async Task Filtrar_renombrar_y_columna_calculada()
    {
        var (cols, filas) = await Probar(
            P("tipo", p => { p.Columna = "importe"; p.TipoDato = "decimal"; p.SeparadorDecimal = ","; }),
            P("filtrar", p => { p.Columna = "region"; p.Operador = "="; p.Valor = "norte"; }),
            P("duplicados", _ => { }),
            P("renombrar", p => { p.Columna = "importe"; p.Nombre = "monto"; }),
            P("calculada", p => { p.Nombre = "doble"; p.Expresion = "[monto] * 2"; }));
        Assert.Contains(cols, c => c.Nombre == "doble");
        Assert.Equal(2, filas.Count); // Ana (1) y Carla (1), sin la duplicada ni Beto
        var ana = filas.First(f => f[0]!.ToString() == "Ana Pérez");
        Assert.Equal(3041.0, Convert.ToDouble(ana[cols.ToList().FindIndex(c => c.Nombre == "doble")]), 6);
    }

    [Fact]
    public async Task Dividir_una_columna_por_un_separador()
    {
        var (cols, filas) = await Probar(P("dividir", p => { p.Columna = "nota"; p.Separador = "-"; p.NuevasColumnas = new() { "p1", "p2", "p3" }; }), P("duplicados", _ => { }));
        var fila = filas.First(f => f[cols.ToList().FindIndex(c => c.Nombre == "nota")]?.ToString() == "x-y");
        Assert.Equal("x", fila[cols.ToList().FindIndex(c => c.Nombre == "p1")]);
        Assert.Equal("y", fila[cols.ToList().FindIndex(c => c.Nombre == "p2")]);
        Assert.Null(fila[cols.ToList().FindIndex(c => c.Nombre == "p3")]);
    }

    [Fact]
    public async Task Combinar_con_otra_tabla_trae_sus_columnas()
    {
        var (cols, filas) = await Probar(
            P("combinar", p => { p.Tabla = "Otros"; p.TipoUnion = "izquierda"; p.Claves = new() { new ClaveUnion { Izquierda = "region", Derecha = "region" } }; }),
            P("duplicados", _ => { }));
        var i = cols.ToList().FindIndex(c => c.Nombre == "responsable");
        Assert.True(i >= 0);
        Assert.Equal("Mario", filas.First(f => f[0]!.ToString() == "Beto Ruiz")[i]);
    }

    [Fact]
    public async Task Agrupar_con_suma_y_conteo()
    {
        var (cols, filas) = await Probar(
            P("tipo", p => { p.Columna = "importe"; p.TipoDato = "decimal"; p.SeparadorDecimal = ","; }),
            P("duplicados", _ => { }),
            P("agrupar", p => { p.Agrupar = new() { "region" }; p.Agregaciones = new() {
                new Agregacion { Columna = "importe", Funcion = "suma", Alias = "total" }, new Agregacion { Funcion = "contarFilas", Alias = "n" } }; }));
        var norte = filas.First(f => f[0]!.ToString() == "norte");
        Assert.Equal(1520.5, Convert.ToDouble(norte[1]), 6); // Ana 1520,5 + Carla (vacío) = 1520,5
        Assert.Equal(2, Convert.ToInt64(norte[2]));
    }

    [Fact]
    public async Task Condicional_asigna_un_valor_segun_reglas()
    {
        var (cols, filas) = await Probar(
            P("duplicados", _ => { }),
            P("condicional", p => { p.Nombre = "zona"; p.Reglas = new() { new ReglaCondicional { Columna = "region", Operador = "=", Valor = "norte", Resultado = "Zona A" } }; p.Sino = "Zona B"; }));
        var i = cols.ToList().FindIndex(c => c.Nombre == "zona");
        Assert.Equal("Zona A", filas.First(f => f[0]!.ToString() == "Ana Pérez")[i]);
        Assert.Equal("Zona B", filas.First(f => f[0]!.ToString() == "Beto Ruiz")[i]);
    }

    [Theory]
    [InlineData("seleccionar", "no_existe")]
    [InlineData("filtrar", "no_existe")]
    public async Task Pasos_sobre_columnas_inexistentes_dicen_que_paso_falla(string tipo, string col)
    {
        var e = await Assert.ThrowsAsync<ErrorModelo>(() => Probar(P(tipo, p => { p.Columna = col; p.Columnas = new() { col }; p.Operador = "="; p.Valor = "x"; })));
        Assert.Contains("Paso 1", e.Message);
        Assert.Contains("no existe", e.Message);
        Assert.Contains("agente", e.Message); // lista las columnas disponibles
    }

    [Fact]
    public async Task Una_columna_calculada_no_puede_colar_SQL()
    {
        await Assert.ThrowsAsync<ErrorModelo>(() => Probar(P("calculada", p => { p.Nombre = "x"; p.Expresion = "[agente]; DROP TABLE T"; })));
        await Assert.ThrowsAsync<ErrorModelo>(() => Probar(P("calculada", p => { p.Nombre = "x"; p.Expresion = "read_csv('C:/Windows/win.ini')"; })));
    }

    [Fact]
    public async Task Pivotar_dice_que_no_esta_disponible()
    {
        var e = await Assert.ThrowsAsync<ErrorModelo>(() => Probar(P("pivotar", _ => { })));
        Assert.Contains("todavía no está disponible", e.Message);
    }

    [Fact]
    public async Task Dependencias_circulares_entre_tablas_se_detectan()
    {
        var def = new DefinicionModelo
        {
            Tablas =
            {
                new TablaModelo { Nombre = "A", Origen = new OrigenTabla { ConexionId = 1, Nombre = "otros" }, Pasos = { new Paso { Tipo = "anexar", Tabla = "B" } } },
                new TablaModelo { Nombre = "B", Origen = new OrigenTabla { ConexionId = 1, Nombre = "otros" }, Pasos = { new Paso { Tipo = "anexar", Tabla = "A" } } },
            }
        };
        var e = await Assert.ThrowsAsync<ErrorModelo>(() => _m.CargarAsync(1, def, new ResolvedorMemoria(Origen()), default));
        Assert.Contains("circular", e.Message);
    }
}

public class ExpresionesPruebas
{
    static string Fila(string e) => new CompiladorFila(c => $"\"{c.Nombre}\"", r => $"\"{r.Nombre}\"").Compilar(Analizador.Analizar(e));

    [Theory]
    [InlineData("1 + 2 * 3", "(1 + (2 * 3))")]
    [InlineData("[a] >= 10 AND [b] <> \"x\"", "((\"a\" >= 10) AND (\"b\" <> 'x'))")]
    [InlineData("\"O'Brien\"", "'O''Brien'")]
    [InlineData("-[x]", "(-\"x\")")]
    public void Compila_con_la_precedencia_y_el_escape_correctos(string entrada, string esperado) => Assert.Equal(esperado, Fila(entrada));

    [Fact]
    public void IF_y_DIVIDE_se_traducen_a_CASE()
    {
        Assert.StartsWith("(CASE WHEN", Fila("IF([a] > 1, \"alto\", \"bajo\")"));
        Assert.Contains("= 0 THEN NULL", Fila("DIVIDE([a], [b])"));
    }

    [Theory]
    [InlineData("1 +")]
    [InlineData("(1")]
    [InlineData("[a")]
    [InlineData("\"sin cerrar")]
    [InlineData("1 2")]
    [InlineData("a b")]
    [InlineData("SELECT 1")]
    [InlineData("1; DROP TABLE x")]
    [InlineData("EXEC(1)")]
    [InlineData("1 $ 2")]
    public void Expresiones_mal_formadas_dan_error_con_posicion_o_mensaje(string e)
    {
        var ex = Assert.Throws<ErrorModelo>(() => Fila(e));
        Assert.False(string.IsNullOrWhiteSpace(ex.Message));
    }

    [Fact]
    public void El_error_indica_la_posicion_del_problema()
    {
        var ex = Assert.Throws<ErrorModelo>(() => Analizador.Analizar("1 + $"));
        Assert.Equal(4, ex.Posicion);
    }

    [Fact]
    public void Una_expresion_enorme_se_rechaza()
    {
        Assert.Throws<ErrorModelo>(() => Analizador.Analizar(new string('1', 5000)));
    }
}
