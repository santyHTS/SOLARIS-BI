using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Conectores;
using SolarisBi.Infraestructura.Conexiones;
using SolarisBi.Infraestructura.Persistencia;
using Xunit;

namespace SolarisBi.Pruebas;

/// <summary>Valores inventados. Ninguno apunta a un servidor que exista.</summary>
static class VariablesInventadas
{
    public static readonly Dictionary<string, string> Todas = new()
    {
        ["SOLARIS_Gaia__Accesos__Servidor"] = " servidor-accesos.invalid ",
        ["SOLARIS_Gaia__Accesos__Base"] = "BaseInventada",
        ["SOLARIS_Gaia__Accesos__Usuario"] = "usuario-inventado-uno",
        ["SOLARIS_Gaia__Accesos__Contrasena"] = " clave-inventada-uno ",
        ["SOLARIS_ConnectionStrings__BigQuery"] = "DSN=NoExiste;",
        // Planificación queda a medias a propósito: le falta la contraseña.
        ["SOLARIS_Planificacion__Servidor"] = "servidor-plan.invalid",
        ["SOLARIS_Planificacion__Base"] = "PlanInventada",
        ["SOLARIS_Planificacion__Usuario"] = "usuario-inventado-dos",
    };
}

public class OrigenesEntornoPruebas
{
    static OrigenesEntorno Con(Dictionary<string, string> v, Dictionary<string, string?>? cfg = null) =>
        new(n => v.GetValueOrDefault(n), new ConfigurationBuilder().AddInMemoryCollection(cfg ?? new()).Build());

    [Fact]
    public void Sin_variables_no_hay_origenes_listos_y_se_dice_cuales_faltan()
    {
        var estado = Con(new()).Estado();
        Assert.Equal(new[] { "accesos", "planificacion", "bigquery" }, estado.Select(o => o.Clave));
        Assert.All(estado, o => Assert.False(o.Listo));
        Assert.Equal(9, estado.Sum(o => o.Variables.Count));
        Assert.All(estado.SelectMany(o => o.Variables), v => Assert.StartsWith("SOLARIS_", v.Nombre));
        var error = Assert.Throws<ErrorValidacion>(() => Con(new()).Configuracion("accesos"));
        Assert.Contains("SOLARIS_Gaia__Accesos__Contrasena", error.Message);
    }

    [Fact]
    public void Un_origen_de_sql_server_junta_servidor_base_usuario_y_contrasena_de_sus_variables()
    {
        var c = Con(VariablesInventadas.Todas).Configuracion("accesos");
        Assert.Equal(TipoConexion.SqlServer, c.Tipo);
        Assert.Equal("servidor-accesos.invalid", c.Parametros["servidor"]);
        Assert.Equal("BaseInventada", c.Parametros["baseDatos"]);
        Assert.Equal("usuario-inventado-uno", c.Parametros["usuario"]);
        Assert.Equal(" clave-inventada-uno ", c.Secretos["contrasena"]); // la contraseña no se recorta
        Assert.False(c.Parametros.ContainsKey("confiarCertificado"));     // el certificado se comprueba
    }

    [Fact]
    public void Confiar_en_el_certificado_hay_que_pedirlo_origen_por_origen()
    {
        var v = new Dictionary<string, string>(VariablesInventadas.Todas) { ["SOLARIS_Planificacion__Contrasena"] = "clave-inventada-dos" };
        var origenes = Con(v, new() { ["Origenes:accesos:ConfiarCertificado"] = "true" });
        Assert.Equal("si", origenes.Configuracion("accesos").Parametros["confiarCertificado"]);
        Assert.False(origenes.Configuracion("planificacion").Parametros.ContainsKey("confiarCertificado"));
    }

    [Fact]
    public void Bigquery_usa_la_cadena_odbc_de_su_variable_con_el_dialecto_de_bigquery()
    {
        var c = Con(VariablesInventadas.Todas).Configuracion("bigquery");
        Assert.Equal(TipoConexion.Odbc, c.Tipo);
        Assert.Equal("DSN=NoExiste;", c.Secretos["cadena"]);
        Assert.Equal("bigquery", c.Parametros["dialecto"]);
    }

    [Fact]
    public void Lo_que_ve_la_interfaz_no_lleva_ningun_valor_de_las_variables()
    {
        var origenes = Con(VariablesInventadas.Todas);
        var visible = JsonSerializer.Serialize(new { estado = origenes.Estado(), a = origenes.Publicos("accesos"), b = origenes.Publicos("bigquery") });
        foreach (var valor in VariablesInventadas.Todas.Values) Assert.DoesNotContain(valor.Trim(), visible);
        Assert.False(origenes.Listo("planificacion"));
    }
}

// ---------- API, con un conector que apunta lo que recibe y nunca abre una conexión ----------

public sealed class ErrorInventado : DbException { public ErrorInventado(string m) : base(m) { } }

public sealed class ConectorEspia : IConector
{
    readonly IConector _real;
    readonly List<ConfiguracionConexion> _recibidas;
    public ConectorEspia(IConector real, List<ConfiguracionConexion> recibidas) { _real = real; _recibidas = recibidas; }
    public TipoConexion Tipo => _real.Tipo;
    public string Nombre => _real.Nombre;
    public IReadOnlyList<CampoConfiguracion> Campos => _real.Campos;
    public string? Limitaciones => _real.Limitaciones;

    T Apuntar<T>(ConfiguracionConexion c, T r) { _recibidas.Add(c); return r; }
    public Task<ResultadoPrueba> ProbarAsync(ConfiguracionConexion c, CancellationToken ct) =>
        Task.FromResult(Apuntar(c, new ResultadoPrueba(true, "Simulada.", null, 1)));
    public Task<IReadOnlyList<ObjetoDatos>> ListarAsync(ConfiguracionConexion c, CancellationToken ct) =>
        Task.FromResult(Apuntar<IReadOnlyList<ObjetoDatos>>(c, new[] { new ObjetoDatos("dbo", "TablaInventada", "tabla") }));
    // Un controlador que mete el usuario y la contraseña en su mensaje.
    public Task<IReadOnlyList<ColumnaInfo>> ColumnasAsync(ConfiguracionConexion c, ObjetoDatos o, CancellationToken ct) =>
        throw new ErrorInventado($"Login failed for user '{c.Param("usuario")}' ({c.Secreto("contrasena")})");
    public Task<VistaPrevia> VistaPreviaAsync(ConfiguracionConexion c, ObjetoDatos o, int filas, CancellationToken ct) => throw new NotSupportedException();
    public Task<LecturaTabla> LeerAsync(ConfiguracionConexion c, ObjetoDatos o, int maxFilas, CancellationToken ct) => throw new NotSupportedException();
}

public sealed class RegistroEspia : IRegistroConectores
{
    public List<ConfiguracionConexion> Recibidas { get; } = new();
    public IReadOnlyList<IConector> Todos { get; }
    public RegistroEspia() => Todos = new RegistroConectores().Todos.Select(c => (IConector)new ConectorEspia(c, Recibidas)).ToList();
    public IConector Obtener(TipoConexion tipo) => Todos.First(c => c.Tipo == tipo);
}

public sealed class FabricaConOrigenes : FabricaApi
{
    public RegistroEspia Espia { get; } = new();
    public FabricaConOrigenes()
    {
        foreach (var (k, v) in VariablesInventadas.Todas) Variables[k] = v;
    }
    protected override void ConfigureWebHost(IWebHostBuilder b)
    {
        base.ConfigureWebHost(b);
        b.ConfigureTestServices(s => s.AddSingleton<IRegistroConectores>(Espia));
    }
}

[Collection("Api")]
public class OrigenesEntornoApiPruebas : IClassFixture<FabricaConOrigenes>
{
    readonly FabricaConOrigenes _f;
    public OrigenesEntornoApiPruebas(FabricaConOrigenes f) { _f = f; }

    HttpClient Cliente()
    {
        var c = _f.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true, AllowAutoRedirect = false });
        c.DefaultRequestHeaders.Add("X-Solaris-Csrf", "1");
        return c;
    }

    async Task<HttpClient> Admin()
    {
        var c = Cliente();
        var ini = await c.PostAsJsonAsync("/api/auth/inicializar", new { usuario = "admin", nombre = "Admin", contrasena = "clave-de-prueba-123" });
        if (!ini.IsSuccessStatusCode)
            (await c.PostAsJsonAsync("/api/auth/entrar", new { usuario = "admin", contrasena = "clave-de-prueba-123" })).EnsureSuccessStatusCode();
        return c;
    }

    async Task<HttpClient> Lector()
    {
        await Admin();
        using (var scope = _f.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BiContexto>();
            if (!db.Usuarios.Any(u => u.NombreUsuario == "lector"))
            {
                var h = scope.ServiceProvider.GetRequiredService<IHasheadorContrasena>();
                db.Usuarios.Add(new Usuario { NombreUsuario = "lector", NombreVisible = "lector", HashContrasena = h.Hashear("clave-de-prueba-456"), Rol = RolUsuario.Lector });
                await db.SaveChangesAsync();
            }
        }
        var c = Cliente();
        (await c.PostAsJsonAsync("/api/auth/entrar", new { usuario = "lector", contrasena = "clave-de-prueba-456" })).EnsureSuccessStatusCode();
        return c;
    }

    static async Task<int> IdDe(HttpClient c, string origen) =>
        (await c.GetFromJsonAsync<JsonElement>("/api/conexiones")).EnumerateArray()
            .Single(x => x.GetProperty("entorno").GetString() == origen).GetProperty("id").GetInt32();

    [Fact]
    public async Task Al_arrancar_aparecen_solo_los_origenes_completos_y_no_se_copia_ningun_valor()
    {
        var admin = await Admin();
        var lista = await admin.GetStringAsync("/api/conexiones");
        var origenes = await admin.GetStringAsync("/api/conexiones/origenes");
        var claves = JsonDocument.Parse(lista).RootElement.EnumerateArray().Select(x => x.GetProperty("entorno").GetString()).Order();
        Assert.Equal(new[] { "accesos", "bigquery" }, claves);
        Assert.Contains("SOLARIS_Planificacion__Contrasena", origenes);
        foreach (var valor in VariablesInventadas.Todas.Values) Assert.DoesNotContain(valor.Trim(), lista + origenes);

        using var scope = _f.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<BiContexto>();
        var guardado = JsonSerializer.Serialize(db.Conexiones.ToList());
        Assert.Equal(2, db.Conexiones.Count());
        foreach (var valor in VariablesInventadas.Todas.Values) Assert.DoesNotContain(valor.Trim(), guardado);

        // Sincronizar otra vez no las repite.
        scope.ServiceProvider.GetRequiredService<ServicioConexiones>().SincronizarOrigenes(compartirNuevosConGeneral: true);
        Assert.Equal(2, db.Conexiones.Count());
    }

    [Fact]
    public async Task Probar_un_origen_no_deja_cambiar_el_servidor_al_que_va_su_contrasena()
    {
        var admin = await Admin();
        var id = await IdDe(admin, "accesos");
        _f.Espia.Recibidas.Clear();
        var r = await admin.PostAsJsonAsync("/api/conexiones/probar", new
        {
            id, tipo = "SqlServer",
            parametros = new Dictionary<string, string> { ["servidor"] = "otro-servidor.invalid", ["baseDatos"] = "otra", ["usuario"] = "otro" },
            secretos = new Dictionary<string, string>(),
        });
        r.EnsureSuccessStatusCode();
        var usada = Assert.Single(_f.Espia.Recibidas);
        Assert.Equal("servidor-accesos.invalid", usada.Param("servidor"));
        Assert.Equal("usuario-inventado-uno", usada.Param("usuario"));
    }

    [Fact]
    public async Task Una_consulta_SQL_sobre_un_origen_del_equipo_usa_sus_variables_y_se_puede_borrar()
    {
        var admin = await Admin();
        var id = await IdDe(admin, "accesos");
        var r = await admin.PostAsJsonAsync($"/api/conexiones/{id}/consulta", new { nombre = "Accesos · usuarios activos", consulta = "SELECT Id, Nombre FROM dbo.Usuarios;" });
        r.EnsureSuccessStatusCode();
        var nueva = await r.Content.ReadFromJsonAsync<JsonElement>();
        var nuevaId = nueva.GetProperty("id").GetInt32();
        try
        {
            Assert.Equal("accesos", nueva.GetProperty("entorno").GetString());
            Assert.Equal("SELECT Id, Nombre FROM dbo.Usuarios", nueva.GetProperty("parametros").GetProperty("consulta").GetString());
            foreach (var valor in VariablesInventadas.Todas.Values) Assert.DoesNotContain(valor.Trim(), nueva.GetRawText());

            await _f.AprobarOrigenAsync(nuevaId);
            // Al usarla, el servidor y las credenciales salen de las variables; la consulta, de lo guardado.
            _f.Espia.Recibidas.Clear();
            (await admin.GetAsync($"/api/conexiones/{nuevaId}/objetos")).EnsureSuccessStatusCode();
            var usada = Assert.Single(_f.Espia.Recibidas);
            Assert.Equal("servidor-accesos.invalid", usada.Param("servidor"));
            Assert.Equal("SELECT Id, Nombre FROM dbo.Usuarios", usada.Param("consulta"));

            var revision = nueva.GetProperty("revision").GetInt32() + 1;
            var ruta = $"/api/conexiones/{nuevaId}";
            var lectorSql = await Lector();
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync($"/api/conexiones/{id}/sql-equipo",
                new { revision = 1, sql = "SELECT Id FROM dbo.Usuarios" })).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync($"/api/conexiones/{id}/sql-equipo/restaurar",
                new { revision = 1 })).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await lectorSql.PutAsJsonAsync(ruta + "/sql-equipo",
                new { revision, sql = "SELECT Id FROM dbo.Usuarios" })).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(ruta + "/sql-equipo",
                new { revision, sql = "UPDATE dbo.Usuarios SET Nombre = 'prueba'" })).StatusCode);

            var variableContrasena = VariablesInventadas.Todas["SOLARIS_Gaia__Accesos__Contrasena"];
            var conSecreto = await admin.PutAsJsonAsync(ruta + "/sql-equipo",
                new { revision, sql = "SELECT '" + variableContrasena.Replace("'", "''") + "' AS Columna" });
            Assert.Equal(HttpStatusCode.BadRequest, conSecreto.StatusCode);
            Assert.DoesNotContain(variableContrasena, await conSecreto.Content.ReadAsStringAsync());

            var editada = await admin.PutAsJsonAsync(ruta, new
            {
                nombre = "Accesos · usuarios activos", tipo = "SqlServer", revision,
                parametros = new { consulta = "SELECT Id FROM dbo.Usuarios" }
            });
            editada.EnsureSuccessStatusCode();
            Assert.Equal("Pendiente", (await editada.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("estado").GetString());
            revision++;

            _f.Espia.Recibidas.Clear();
            (await admin.GetAsync(ruta + "/objetos")).EnsureSuccessStatusCode();
            Assert.Equal("SELECT Id, Nombre FROM dbo.Usuarios", Assert.Single(_f.Espia.Recibidas).Param("consulta"));
            var diferencia = await admin.GetFromJsonAsync<JsonElement>(ruta + "/pendiente/diff?revision=" + revision);
            Assert.Equal("SELECT Id, Nombre FROM dbo.Usuarios", diferencia.GetProperty("aprobado").GetString());
            Assert.Equal("SELECT Id FROM dbo.Usuarios", diferencia.GetProperty("propuesto").GetString());
            Assert.NotNull(diferencia.GetProperty("autor").GetString());
            Assert.True(diferencia.GetProperty("fechaEdicionUtc").TryGetDateTime(out _));
            Assert.Equal(HttpStatusCode.Forbidden, (await lectorSql.GetAsync(ruta + "/pendiente/diff?revision=" + revision)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await admin.PostAsJsonAsync(ruta + "/aprobar", new { revision })).StatusCode);

            await _f.AprobarOrigenAsync(nuevaId);
            revision++;
            _f.Espia.Recibidas.Clear();
            (await admin.GetAsync(ruta + "/objetos")).EnsureSuccessStatusCode();
            Assert.Equal("SELECT Id FROM dbo.Usuarios", Assert.Single(_f.Espia.Recibidas).Param("consulta"));

            var recuperar = await admin.PostAsJsonAsync(ruta + "/sql-equipo/restaurar", new { revision });
            recuperar.EnsureSuccessStatusCode();
            revision++;
            diferencia = await admin.GetFromJsonAsync<JsonElement>(ruta + "/pendiente/diff?revision=" + revision);
            Assert.Equal("SELECT Id FROM dbo.Usuarios", diferencia.GetProperty("aprobado").GetString());
            Assert.Equal("SELECT Id, Nombre FROM dbo.Usuarios", diferencia.GetProperty("propuesto").GetString());
            await _f.AprobarOrigenAsync(nuevaId);
            _f.Espia.Recibidas.Clear();
            (await admin.GetAsync(ruta + "/objetos")).EnsureSuccessStatusCode();
            var restaurada = Assert.Single(_f.Espia.Recibidas);
            Assert.Equal("SELECT Id, Nombre FROM dbo.Usuarios", restaurada.Param("consulta"));
            Assert.Equal("servidor-accesos.invalid", restaurada.Param("servidor"));

            using (var scope = _f.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<BiContexto>();
                var eventos = db.Auditoria.AsEnumerable().Where(x => x.Accion is "editar-sql-equipo" or "restaurar-sql-equipo" or "Aprobar")
                    .Select(x => (x.Accion, Registro: JsonSerializer.Deserialize<SolarisBi.Aplicacion.Conectores.DecisionRegistrada>(x.Detalle)))
                    .Where(x => x.Registro?.OrigenId == nuevaId).ToList();
                Assert.Contains(eventos, x => x.Accion == "editar-sql-equipo" && x.Registro!.Revision == revision - 2);
                Assert.Contains(eventos, x => x.Accion == "restaurar-sql-equipo" && x.Registro!.Revision == revision);
                Assert.Contains(eventos, x => x.Accion == "Aprobar" && x.Registro!.Revision == revision);
                var instrucciones = db.Auditoria.Where(x => x.Accion == "editar-sql-equipo" || x.Accion == "restaurar-sql-equipo")
                    .AsEnumerable().Select(x => (x.Accion, Detalle: JsonSerializer.Deserialize<JsonElement>(x.Detalle)))
                    .Where(x => x.Detalle.GetProperty("OrigenId").GetInt32() == nuevaId).ToArray();
                Assert.Contains(instrucciones, x => x.Accion == "editar-sql-equipo" &&
                    x.Detalle.GetProperty("Sql").GetString() == "SELECT Id FROM dbo.Usuarios");
                Assert.Contains(instrucciones, x => x.Accion == "restaurar-sql-equipo" &&
                    x.Detalle.GetProperty("Sql").GetString() == "SELECT Id, Nombre FROM dbo.Usuarios");
                var registroCompleto = string.Join(" ", instrucciones.Select(x => x.Detalle.GetRawText()));
                foreach (var valor in VariablesInventadas.Todas.Values) Assert.DoesNotContain(valor.Trim(), registroCompleto);
            }

            // Un lector no puede crearlas, y una consulta que escribe se rechaza.
            var lector = await Lector();
            Assert.Equal(HttpStatusCode.Forbidden, (await lector.PostAsJsonAsync($"/api/conexiones/{id}/consulta", new { nombre = "x1", consulta = "SELECT 1" })).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync($"/api/conexiones/{id}/consulta", new { nombre = "x2", consulta = "DELETE FROM dbo.Usuarios" })).StatusCode);
        }
        finally
        {
            // A diferencia del origen, la consulta sí se borra (y así no estorba a las demás pruebas).
            Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/conexiones/{nuevaId}")).StatusCode);
        }
    }

    [Fact]
    public async Task Nadie_puede_crear_a_mano_una_conexion_que_tome_las_variables()
    {
        var admin = await Admin();
        var r = await admin.PostAsJsonAsync("/api/conexiones", new
        {
            nombre = "Imitación " + Guid.NewGuid().ToString("N")[..6], tipo = "SqlServer",
            parametros = new Dictionary<string, string> { ["entorno"] = "accesos", ["servidor"] = "otro-servidor.invalid", ["baseDatos"] = "otra" },
        });
        r.EnsureSuccessStatusCode();
        var creada = await r.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(JsonValueKind.Null, creada.GetProperty("entorno").ValueKind);
        Assert.False(creada.GetProperty("parametros").TryGetProperty("entorno", out _));
        (await admin.DeleteAsync($"/api/conexiones/{creada.GetProperty("id").GetInt32()}")).EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task Un_origen_no_se_edita_ni_se_borra_mientras_estan_sus_variables()
    {
        var admin = await Admin();
        var id = await IdDe(admin, "accesos");
        var editar = await admin.PutAsJsonAsync($"/api/conexiones/{id}", new
        {
            nombre = "Cambiada", tipo = "SqlServer", revision = 1,
            parametros = new Dictionary<string, string> { ["servidor"] = "otro-servidor.invalid", ["baseDatos"] = "otra" },
        });
        Assert.Equal(HttpStatusCode.BadRequest, editar.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.DeleteAsync($"/api/conexiones/{id}")).StatusCode);
    }

    [Fact]
    public async Task Un_lector_no_explora_los_origenes_ni_ve_que_variables_hay()
    {
        var lector = await Lector();
        var id = await IdDe(lector, "accesos");
        Assert.Equal(HttpStatusCode.Forbidden, (await lector.GetAsync($"/api/conexiones/{id}/objetos")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await lector.GetAsync($"/api/conexiones/{id}/vista-previa?esquema=dbo&nombre=x")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await lector.GetAsync("/api/conexiones/origenes")).StatusCode);
        var admin = await Admin();
        Assert.Contains("TablaInventada", await admin.GetStringAsync($"/api/conexiones/{id}/objetos"));
    }

    [Fact]
    public async Task Los_errores_del_origen_llegan_sin_usuario_ni_contrasena()
    {
        var admin = await Admin();
        var id = await IdDe(admin, "accesos");
        var r = await admin.GetAsync($"/api/conexiones/{id}/columnas?esquema=dbo&nombre=x");
        Assert.Equal(HttpStatusCode.BadGateway, r.StatusCode);
        var texto = (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString()!;
        Assert.Contains("[SECRETO]", texto);
        Assert.DoesNotContain("usuario-inventado-uno", texto);
        Assert.DoesNotContain("clave-inventada-uno", texto);
    }
}
