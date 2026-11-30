using Google.Cloud.BigQuery.V2;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Infraestructura.Conectores;
using Xunit;

namespace SolarisBi.Pruebas;

public sealed class LimitesBigQueryPruebas
{
    private static readonly ObjetoDatos Datos = new("equipo", "hechos", "tabla");
    private static readonly DateOnly Hoy = new(2026, 11, 27);
    private static readonly ColumnaBigQuery[] Campos = [new("Fecha", "TIMESTAMP", false), new("Importe", "NUMERIC", false)];
    private static readonly TablaBigQuery Grande = new(Campos, LimitesConsulta.TablaGrandeDesdeBytes, 100, false, false);

    [Fact]
    public void Tabla_grande_o_sin_tamano_exige_periodo_y_una_columna_de_fecha()
    {
        Assert.Throws<InvalidOperationException>(() => PlanBigQuery.Crear("proyecto", Datos, Grande, new(), 100, Hoy));
        Assert.Throws<InvalidOperationException>(() => PlanBigQuery.Crear("proyecto", Datos,
            Grande with { Bytes = null, Filas = null }, new(), 100, Hoy));
        Assert.Throws<InvalidOperationException>(() => PlanBigQuery.Crear("proyecto", Datos, Grande,
            new(CampoPeriodo: "Importe", DiasPeriodo: 7), 100, Hoy));
        var tablaPequena = Grande with { Bytes = 100, Filas = 10 };
        Assert.DoesNotContain("WHERE", PlanBigQuery.Crear("proyecto", Datos, tablaPequena, new(), 10, Hoy).Sql);
    }

    [Fact]
    public void El_periodo_inclusivo_y_el_limite_se_envian_como_parametros()
    {
        var limites = new LimitesConsulta(FilasMaximas: 20, CampoPeriodo: "Fecha", DiasPeriodo: 7);
        var plan = PlanBigQuery.Crear("proyecto", Datos, Grande, limites, 5000, Hoy);
        Assert.Contains("SELECT `Fecha`, `Importe` FROM `proyecto.equipo.hechos`", plan.Sql);
        Assert.Contains("`Fecha` >= TIMESTAMP(@desde) AND `Fecha` < TIMESTAMP(@fin) LIMIT @filas", plan.Sql);
        Assert.Equal(new DateTime(2026, 11, 21), plan.Parametros[0].Value);
        Assert.Equal(new DateTime(2026, 11, 28), plan.Parametros[1].Value);
        Assert.Equal(21L, Convert.ToInt64(plan.Parametros[2].Value));
        var estimada = plan.Estimacion(20_000, limites);
        Assert.Equal(Hoy, estimada.Hasta);
    }

    [Fact]
    public async Task No_ejecuta_un_trabajo_por_encima_del_presupuesto_y_limita_el_restante()
    {
        var limites = new LimitesConsulta(CampoPeriodo: "Fecha", DiasPeriodo: 30);
        var plan = PlanBigQuery.Crear("proyecto", Datos, Grande, limites, 30, Hoy);
        var ejecuciones = 0;
        Task<int> Ejecutar(QueryOptions o, CancellationToken ct)
        {
            ejecuciones++;
            Assert.False(o.DryRun);
            Assert.Equal(limites.BytesMaximos, o.MaximumBytesBilled);
            return Task.FromResult(5);
        }
        Task<long> Simular(QueryOptions o, long bytes)
        {
            Assert.True(o.DryRun);
            Assert.Null(o.MaximumBytesBilled);
            return Task.FromResult(bytes);
        }

        await Assert.ThrowsAsync<InvalidOperationException>(() => plan.EjecutarAsync(limites,
            (o, _) => Simular(o, limites.BytesMaximos + 1), Ejecutar, default));
        Assert.Equal(0, ejecuciones);
        Assert.Equal(5, await plan.EjecutarAsync(limites, (o, _) => Simular(o, 100), Ejecutar, default));
        Assert.Equal(1, ejecuciones);
    }

    [Theory]
    [InlineData("DATE", "CAST(? AS DATE)")]
    [InlineData("DATETIME", "DATETIME(CAST(? AS DATE))")]
    [InlineData("TIMESTAMP", "TIMESTAMP(CAST(? AS DATE))")]
    public void Odbc_proyecta_las_columnas_y_convierte_los_parametros(string tipo, string parametro)
    {
        var ubicacion = new ConectorOdbc.Ubicacion("proyecto", true);
        ColumnaInfo[] metadatos = [new("Fecha", tipo, false), new("Importe", "NUMERIC", false), new("Equipo", "STRING", true)];
        var objeto = Datos with { ColumnasSolicitadas = ["importe"] };
        Assert.Throws<InvalidOperationException>(() => ConectorOdbc.ConsultaBigQueryAcotada(objeto, ubicacion, null, new(), 100, metadatos));
        var limites = new LimitesConsulta(FilasMaximas: 3, CampoPeriodo: "fecha", DiasPeriodo: 7);
        var generado = ConectorOdbc.ConsultaBigQueryAcotada(objeto, ubicacion, null, limites, 100, metadatos);
        Assert.Equal("SELECT `Importe` FROM `proyecto`.`equipo`.`hechos` WHERE `Fecha` >= " +
            parametro + " AND `Fecha` < " + parametro + " LIMIT 4", generado);
        var consulta = ConectorOdbc.ConsultaBigQueryAcotada(objeto, ubicacion,
            "SELECT Fecha, Importe FROM equipo.hechos", limites, 10, metadatos);
        Assert.StartsWith("SELECT `Importe` FROM (SELECT Fecha, Importe FROM equipo.hechos) AS datos", consulta);
        Assert.DoesNotContain("SELECT *", consulta);
    }

    [Fact]
    public void Proyecta_solo_una_seleccion_inicial_que_se_ha_aplicado()
    {
        var t = new SolarisBi.Aplicacion.Motor.TablaModelo
        {
            Origen = new() { ConexionId = 1, Esquema = "equipo", Nombre = "hechos" },
            Pasos = [new() { Tipo = "seleccionar", Columnas = ["Importe"] }]
        };
        Assert.Null(t.ObjetoDeLectura(0).ColumnasSolicitadas);
        Assert.Equal(new[] { "Importe" }, t.ObjetoDeLectura().ColumnasSolicitadas);
        t.Pasos.Insert(0, new() { Tipo = "filtrar", Columna = "Fecha" });
        Assert.Null(t.ObjetoDeLectura().ColumnasSolicitadas);
    }
}
