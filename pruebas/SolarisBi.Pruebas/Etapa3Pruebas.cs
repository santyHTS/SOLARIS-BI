using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Conectores;
using Xunit;

namespace SolarisBi.Pruebas;

public class ConectoresPruebas : IDisposable
{
    readonly string _carpeta = Path.Combine(Path.GetTempPath(), "sbi-prueba-" + Guid.NewGuid().ToString("N"));
    public ConectoresPruebas() => Directory.CreateDirectory(_carpeta);
    public void Dispose() { try { Directory.Delete(_carpeta, true); } catch { /* temporal */ } }

    ConfiguracionConexion Cfg(TipoConexion t, Dictionary<string, string>? p = null, Dictionary<string, string>? s = null) =>
        new(t, p ?? new(), s ?? new(), _carpeta);

    [Fact]
    public void El_redactor_quita_los_secretos_de_los_mensajes()
    {
        var c = Cfg(TipoConexion.PostgreSql, s: new() { ["contrasena"] = "S3cr3to-largo" });
        var limpio = Redactor.Limpiar("fallo al conectar con password=S3cr3to-largo en host", c);
        Assert.DoesNotContain("S3cr3to-largo", limpio);
        Assert.Contains("[SECRETO]", limpio);
    }

    [Fact]
    public void El_redactor_acota_mensajes_enormes()
    {
        Assert.True(Redactor.Limpiar(new string('x', 5000), Cfg(TipoConexion.Csv)).Length <= 601);
    }

    [Theory]
    [InlineData(@"..\fuera.csv")]
    [InlineData("../fuera.csv")]
    [InlineData(@"C:\Windows\win.ini")]
    [InlineData(@"sub\dir.csv")]
    [InlineData("")]
    public void Las_rutas_fuera_de_la_carpeta_se_rechazan(string nombre)
    {
        var c = Cfg(TipoConexion.Csv, new() { ["archivo"] = nombre });
        Assert.Throws<InvalidOperationException>(() => RutaArchivos.Resolver(c, ".csv"));
    }

    [Fact]
    public void Una_extension_no_permitida_se_rechaza_aunque_el_archivo_exista()
    {
        File.WriteAllText(Path.Combine(_carpeta, "datos.exe"), "x");
        var c = Cfg(TipoConexion.Csv, new() { ["archivo"] = "datos.exe" });
        Assert.Throws<InvalidOperationException>(() => RutaArchivos.Resolver(c, ".csv", ".txt"));
    }

    [Fact]
    public void Un_archivo_valido_dentro_de_la_carpeta_se_resuelve()
    {
        File.WriteAllText(Path.Combine(_carpeta, "ok.csv"), "a;b\n1;2\n");
        var ruta = RutaArchivos.Resolver(Cfg(TipoConexion.Csv, new() { ["archivo"] = "ok.csv" }), ".csv");
        Assert.StartsWith(Path.GetFullPath(_carpeta), ruta);
    }

    [Fact]
    public async Task El_conector_CSV_lee_columnas_y_filas_reales_con_acentos()
    {
        File.WriteAllText(_carpeta + "/v.csv", "agente;ventas\nMaría;12\nJosé;7\n", new System.Text.UTF8Encoding(false));
        var csv = new ConectorCsv();
        var c = Cfg(TipoConexion.Csv, new() { ["archivo"] = "v.csv" });
        var objetos = await csv.ListarAsync(c, default);
        Assert.Single(objetos);
        var cols = await csv.ColumnasAsync(c, objetos[0], default);
        Assert.Equal(new[] { "agente", "ventas" }, cols.Select(x => x.Nombre));
        var v = await csv.VistaPreviaAsync(c, objetos[0], 10, default);
        Assert.Equal(2, v.Filas.Count);
        Assert.Equal("María", v.Filas[0][0]);
        Assert.False(v.Truncado);
    }

    [Fact]
    public async Task El_conector_CSV_lee_Latin1_sin_romper_los_acentos()
    {
        File.WriteAllBytes(_carpeta + "/l.csv", System.Text.Encoding.Latin1.GetBytes("agente;ciudad\nÑandú;Bogotá\n"));
        var csv = new ConectorCsv();
        var c = Cfg(TipoConexion.Csv, new() { ["archivo"] = "l.csv" });
        var v = await csv.VistaPreviaAsync(c, (await csv.ListarAsync(c, default))[0], 10, default);
        Assert.Equal("Ñandú", v.Filas[0][0]);
    }

    [Fact]
    public async Task La_vista_previa_respeta_el_limite_y_avisa_de_que_hay_mas()
    {
        File.WriteAllText(_carpeta + "/g.csv", "n\n1\n2\n3\n4\n5\n");
        var csv = new ConectorCsv();
        var c = Cfg(TipoConexion.Csv, new() { ["archivo"] = "g.csv" });
        var v = await csv.VistaPreviaAsync(c, (await csv.ListarAsync(c, default))[0], 3, default);
        Assert.Equal(3, v.Filas.Count);
        Assert.True(v.Truncado);
    }

    [Fact]
    public async Task Probar_un_DSN_con_punto_y_coma_se_rechaza_sin_conectar()
    {
        var r = await new ConectorOdbc().ProbarAsync(Cfg(TipoConexion.Odbc, new() { ["dsn"] = "x;Driver={otro}" }), default);
        Assert.False(r.Ok);
        Assert.Contains(";", r.Mensaje);
    }

    [Fact]
    public async Task BigQuery_rechaza_credenciales_que_no_son_de_cuenta_de_servicio()
    {
        var c = Cfg(TipoConexion.BigQuery, new() { ["proyecto"] = "p" }, new() { ["credenciales"] = "{\"type\":\"authorized_user\"}" });
        Assert.False((await new ConectorBigQuery().ProbarAsync(c, default)).Ok);
    }

    [Fact]
    public void Todos_los_tipos_de_conexion_tienen_un_conector_registrado()
    {
        var reg = new RegistroConectores();
        foreach (var t in Enum.GetValues<TipoConexion>()) Assert.Equal(t, reg.Obtener(t).Tipo);
    }

    [Fact]
    public void Ningun_campo_secreto_tiene_valor_por_defecto()
    {
        foreach (var conector in new RegistroConectores().Todos)
            foreach (var campo in conector.Campos.Where(f => f.Secreto))
                Assert.Null(campo.PorDefecto);
    }

    [Fact]
    public void BigQuery_por_ODBC_antepone_el_proyecto_del_driver_y_escapa_con_barra_invertida()
    {
        var o = new ObjetoDatos("ventas", "dia`1", "tabla");
        Assert.Equal("SELECT * FROM `mi-proyecto`.`ventas`.`dia\\`1` LIMIT 11",
            ConectorOdbc.Consulta("bigquery", o, new ConectorOdbc.Ubicacion("mi-proyecto", true), 11));
        // Si el driver no da proyecto (o el «esquema» ya es el catálogo), no se inventa uno.
        Assert.Equal("SELECT * FROM `ventas`.`dia\\`1` LIMIT 11",
            ConectorOdbc.Consulta("bigquery", o, new ConectorOdbc.Ubicacion(null, true), 11));
        Assert.Equal("SELECT * FROM `ventas`.`dia\\`1` LIMIT 11",
            ConectorOdbc.Consulta("bigquery", o, new ConectorOdbc.Ubicacion("ventas", false), 11));
        // Los demás dialectos no cambian.
        Assert.Equal("SELECT TOP (5) * FROM [dbo].[T]]x]",
            ConectorOdbc.Consulta("sqlserver", new ObjetoDatos("dbo", "T]x", "tabla"), new ConectorOdbc.Ubicacion("bd", true), 5));
        Assert.Equal("`a\\\\b`", ConectorOdbc.Entrecomillar("bigquery", "a\\b"));
    }

    [Fact]
    public void Los_conectores_sin_probar_lo_dicen_en_sus_limitaciones()
    {
        var bq = new RegistroConectores().Obtener(TipoConexion.BigQuery);
        Assert.Contains("NO probado", bq.Limitaciones);
    }
}
