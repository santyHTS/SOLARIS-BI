using System.Net;
using System.Text;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Conectores;
using SolarisBi.Infraestructura.Seguridad;
using Xunit;

namespace SolarisBi.Pruebas;

public sealed class PasoBConexionesPruebas
{
    private static PoliticaDestinos Politica(IEnumerable<string>? redes = null, IEnumerable<string>? dsn = null) =>
        new(new DestinosConector(), new DnsFicticio(), redes ?? ["permitido.example"], dsn ?? ["BI-Pruebas"], true);

    [Fact]
    public void Produccion_exige_lista_de_destinos() =>
        Assert.Throws<ErrorDestino>(() => Politica([]));

    [Theory]
    [InlineData(TipoConexion.SqlServer, "127.0.0.1")]
    [InlineData(TipoConexion.SqlServer, "tcp:169.254.169.254,1433")]
    [InlineData(TipoConexion.SqlServer, "servidor-ajeno.example\\instancia")]
    [InlineData(TipoConexion.MySql, "[::1]")]
    [InlineData(TipoConexion.PostgreSql, "localhost")]
    [InlineData(TipoConexion.MySql, "mezclado.example")]
    [InlineData(TipoConexion.MongoDb, "mongodb://permitido.example:27017,segundo.example:27017")]
    [InlineData(TipoConexion.MongoDb, "mongodb+srv://permitido.example")]
    public async Task Cada_host_requiere_permiso(TipoConexion tipo, string host)
    {
        var politica = Politica(["permitido.example", "mezclado.example", "127.0.0.0/8"]);
        await Assert.ThrowsAsync<ErrorDestino>(() => politica.VerificarAsync(Conexion(tipo, "servidor", host), false, default));
    }

    [Fact]
    public async Task Sql_revisa_tambien_el_destino_dentro_de_la_cadena()
    {
        var config = Conexion(TipoConexion.SqlServer, "servidor", "permitido.example") with
        { Secretos = new Dictionary<string, string> { ["cadena"] = "Data Source=segundo.example;Database=ficticia" } };
        await Assert.ThrowsAsync<ErrorDestino>(() => Politica().VerificarAsync(config, false, default));
    }

    [Fact]
    public async Task Una_red_privada_necesita_un_cidr_explicito_y_no_acepta_metadatos()
    {
        var config = Conexion(TipoConexion.PostgreSql, "servidor", "privado.example");
        await Assert.ThrowsAsync<ErrorDestino>(() => Politica(["privado.example"]).VerificarAsync(config, false, default));
        await Politica(["192.168.30.0/24"]).VerificarAsync(config, false, default);
        var publica = Conexion(TipoConexion.MySql, "servidor", "permitido.example");
        await Politica().VerificarAsync(publica, false, default);
    }

    [Fact]
    public async Task BigQuery_rechaza_un_emisor_de_tokens_ajeno_sin_divulgar_el_JSON()
    {
        const string marcador = "marca-credencial-sintetica";
        var config = Conexion(TipoConexion.BigQuery, "proyecto", "ficticio") with
        {
            Secretos = new Dictionary<string, string>
            {
                ["credenciales"] = """{"type":"service_account","token_uri":"https://segundo.example/token","private_key":"marca-credencial-sintetica"}"""
            }
        };
        var error = await Assert.ThrowsAsync<ErrorDestino>(() => Politica().VerificarAsync(config, false, default));
        Assert.DoesNotContain(marcador, error.Message);
    }

    [Fact]
    public async Task Odbc_acepta_solo_DSN_autorizado_y_no_una_cadena_libre()
    {
        var politica = Politica();
        var permitido = Conexion(TipoConexion.Odbc, "dsn", "BI-Pruebas");
        await politica.VerificarAsync(permitido, false, default);
        await Assert.ThrowsAsync<ErrorDestino>(() => politica.VerificarAsync(Conexion(TipoConexion.Odbc, "dsn", "Otro"), false, default));
        await Assert.ThrowsAsync<ErrorDestino>(() => politica.VerificarAsync(permitido with
        {
            Secretos = new Dictionary<string, string> { ["cadena"] = "Driver=ControladorFicticio;Server=segundo.example" }
        }, false, default));
    }

    [Theory]
    [InlineData("C:\\datos\\pruebas.csv")]
    [InlineData("\\\\servidor\\datos\\pruebas.csv")]
    [InlineData("/datos/pruebas.csv")]
    public async Task La_ruta_de_archivo_no_puede_salir_del_almacen(string archivo) =>
        await Assert.ThrowsAsync<ErrorDestino>(() => Politica().VerificarAsync(Conexion(TipoConexion.Csv, "archivo", archivo), false, default));

    [Fact]
    public async Task El_almacen_rechaza_xlsx_renombrado_y_respeta_la_cuarentena_y_los_espacios()
    {
        var ruta = Path.Combine(Path.GetTempPath(), "solaris-b-archivos-" + Guid.NewGuid().ToString("N"));
        try
        {
            var analisis = new AnalisisFicticio(ruta);
            var disco = new ArchivosEspacioDisco(ruta, new(128, 128), analisis);
            await using var noExcel = new MemoryStream("MZ registro ficticio"u8.ToArray());
            await Assert.ThrowsAsync<ErrorPermisoEspacio>(() => disco.SubirAsync(4, "muestra.xlsx", noExcel, noExcel.Length, default));
            analisis.Resultado = ResultadoAnalisisArchivo.Rechazado;
            await using var rechazado = new MemoryStream("a,b\n1,2\n"u8.ToArray());
            await Assert.ThrowsAsync<ErrorPermisoEspacio>(() => disco.SubirAsync(4, "muestra.csv", rechazado, rechazado.Length, default));
            Assert.Empty(disco.Listar(4));
            Assert.Empty(Directory.EnumerateFiles(Path.Combine(ruta, "cuarentena")));
            analisis.Resultado = ResultadoAnalisisArchivo.Aceptado;
            await using var limpio = new MemoryStream("a,b\r\n1,2\r\n"u8.ToArray());
            var guardado = await disco.SubirAsync(4, "muestra.csv", limpio, limpio.Length, default);
            Assert.Single(disco.Listar(4));
            Assert.Empty(disco.Listar(5));
            Assert.DoesNotContain("muestra", guardado.Nombre);
            Assert.Equal("a,b\n1,2\n", await File.ReadAllTextAsync(Path.Combine(ArchivosEspacioDisco.RutaEspacio(ruta, 4), guardado.Nombre), Encoding.UTF8));
        }
        finally { if (Directory.Exists(ruta)) Directory.Delete(ruta, true); }
    }

    [Fact]
    public async Task La_cola_respeta_los_topes_y_recupera_el_turno_tras_cancelar()
    {
        var cola = new ColaCargasOrigen(2, 1);
        using var uno = await cola.EntrarAsync(1, default);
        using var dos = await cola.EntrarAsync(2, default);
        using var cancelar = new CancellationTokenSource();
        var bloqueada = cola.EntrarAsync(1, cancelar.Token);
        var siguiente = cola.EntrarAsync(3, default);
        Assert.False(bloqueada.IsCompleted);
        Assert.False(siguiente.IsCompleted);
        await cancelar.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await bloqueada);
        dos.Dispose();
        using var tres = await siguiente.WaitAsync(TimeSpan.FromSeconds(1));
        uno.Dispose();
        using var otraUno = await cola.EntrarAsync(1, default).WaitAsync(TimeSpan.FromSeconds(1));
    }

    private static ConfiguracionConexion Conexion(TipoConexion tipo, string parametro, string valor) =>
        new(tipo, new Dictionary<string, string> { [parametro] = valor }, new Dictionary<string, string>(), "");

    private sealed class DnsFicticio : IResolucionDestinos
    {
        public Task<IReadOnlyList<IPAddress>> DireccionesAsync(string host, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<IPAddress>>(host switch
            {
                "privado.example" => [IPAddress.Parse("192.168.30.3")],
                "mezclado.example" => [IPAddress.Parse("192.0.2.20"), IPAddress.Parse("10.0.0.4")],
                _ => [IPAddress.Parse("192.0.2.2")]
            });

        public Task<IReadOnlyList<DestinoRed>> ServidoresAsync(string host, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<DestinoRed>>([new("permitido.example", 27017), new("segundo.example", 27017)]);
    }

    private sealed class AnalisisFicticio(string ruta) : IAnalisisArchivos
    {
        public ResultadoAnalisisArchivo Resultado { get; set; } = ResultadoAnalisisArchivo.Aceptado;
        public Task<ResultadoAnalisisArchivo> AnalizarAsync(string archivo, CancellationToken ct)
        {
            Assert.Equal(Path.Combine(ruta, "cuarentena"), Path.GetDirectoryName(archivo));
            Assert.True(File.Exists(archivo));
            return Task.FromResult(Resultado);
        }
    }
}
