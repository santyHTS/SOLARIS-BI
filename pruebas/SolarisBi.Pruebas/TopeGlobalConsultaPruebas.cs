using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;
using Xunit;

namespace SolarisBi.Pruebas;

public sealed class TopeGlobalConsultaPruebas
{
    private static readonly TopeGlobalConsulta Tope = new(30, 2_000, 20_971_520);

    [Theory]
    [InlineData(31, 2000, 20971520)]
    [InlineData(30, 2001, 20971520)]
    [InlineData(30, 2000, 20971521)]
    public async Task Los_limites_de_una_conexion_no_pueden_superar_el_tope_del_administrador(int segundos, int filas, long bytes)
    {
        var almacen = new Almacen();
        var caso = new AjustarLimitesOrigen(almacen, Proponer(almacen), Tope);
        var r = await caso.EjecutarAsync(1, 1, new(segundos, filas, bytes), "admin-tecnico", RolUsuario.Administrador, default);
        Assert.Equal(EstadoCambioOrigen.Invalida, r.Estado);
        Assert.Contains("tope global", r.Error);
        Assert.Equal(0, almacen.Guardados);
    }

    [Fact]
    public async Task Una_propuesta_que_quedo_por_encima_del_tope_no_se_aprueba()
    {
        var almacen = new Almacen();
        var parametros = new Dictionary<string, string>();
        new LimitesConsulta(60, 3_000, 31_457_280).Aplicar(parametros);
        almacen.Conexion.Parametros = parametros;
        almacen.Conexion.Proponer("editor-tecnico", DateTime.UtcNow);
        var caso = new AprobacionOrigenes(almacen, TimeProvider.System, Tope);

        var r = await caso.ResolverAsync(1, almacen.Conexion.Revision, "revisor-tecnico", RolUsuario.Administrador,
            DecisionOrigen.Aprobar, null, default);
        Assert.Equal(ResultadoRevision.ExcedeTope, r);
        Assert.Equal(EstadoOrigen.Pendiente, almacen.Conexion.Estado);
        Assert.Equal(0, almacen.Guardados);
    }

    [Fact]
    public async Task Una_propuesta_antigua_de_SQL_del_origen_base_tampoco_se_aprueba()
    {
        var almacen = new Almacen();
        var c = almacen.Conexion;
        c.Tipo = TipoConexion.SqlServer;
        c.Estado = EstadoOrigen.Aprobado;
        c.Parametros = new Dictionary<string,string> { [Conexion.MarcaOrigenEquipo] = "accesos" };
        c.ConservarVersionAprobada();
        c.Parametros = new Dictionary<string,string>(c.Parametros) { ["consulta"] = "SELECT Id FROM dbo.Prueba" };
        c.Proponer("editor-tecnico", DateTime.UtcNow);
        var caso = new AprobacionOrigenes(almacen, TimeProvider.System, Tope);
        var r = await caso.ResolverAsync(1, c.Revision, "revisor-tecnico", RolUsuario.Administrador,
            DecisionOrigen.Aprobar, null, default);
        Assert.Equal(ResultadoRevision.SqlBaseRestringido, r);
        Assert.Equal(0, almacen.Guardados);
    }

    [Fact]
    public void Una_conexion_ya_aprobada_usa_el_tope_mas_bajo_sin_perder_el_periodo()
    {
        var parametros = new Dictionary<string, string>();
        new LimitesConsulta(60, 3_000, 31_457_280, "Fecha", 7).Aplicar(parametros);
        var config = new ConfiguracionConexion(TipoConexion.Odbc, parametros, new Dictionary<string,string>(), "", Tope);
        Assert.Equal(new LimitesConsulta(30, 2_000, 20_971_520, "Fecha", 7), config.Limites);
    }

    private static ProponerOrigen Proponer(Almacen almacen) => new(almacen, new Sesion(), TimeProvider.System, Tope);
    private sealed class Sesion : IContextoPropuestaOrigen
    {
        public bool EsSesionLocalDeDesarrollo => false;
    }
    private sealed class Almacen : IRevisionOrigenes, IPropuestasOrigenes
    {
        public Conexion Conexion { get; } = new() { Id = 1, Nombre = "CSV ficticio", Tipo = TipoConexion.Csv };
        public int Guardados { get; private set; }
        public Task<Conexion?> BuscarAsync(int id, CancellationToken ct) => Task.FromResult<Conexion?>(Conexion);
        public Task<bool> GuardarAsync(DecisionRegistrada registro, string actor, DecisionOrigen decision, CancellationToken ct)
        {
            Guardados++;
            return Task.FromResult(true);
        }
        public Task GuardarPropuestaAsync(Conexion conexion, string actor, string accion, string detalle, CancellationToken ct)
        {
            Guardados++;
            return Task.CompletedTask;
        }
    }
}
