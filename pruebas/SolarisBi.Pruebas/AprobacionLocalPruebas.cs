using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Infraestructura.Persistencia;
using SolarisBi.Web.Seguridad;
using Xunit;

namespace SolarisBi.Pruebas;

public sealed class FabricaDesarrolloLocal : FabricaApi
{
    protected override void ConfigureWebHost(IWebHostBuilder b)
    {
        base.ConfigureWebHost(b);
        b.UseEnvironment("Development");
        b.UseSetting("Acceso:SinInicioDeSesion", "true");
        b.UseSetting("Acceso:LectorSinSesionEnRed", "false");
        b.ConfigureTestServices(s => s.AddSingleton<IStartupFilter, DireccionDePrueba>());
    }

    private sealed class DireccionDePrueba : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> siguiente) => app =>
        {
            app.Use(async (ctx, continuar) =>
            {
                ctx.Connection.RemoteIpAddress = IPAddress.Loopback;
                await continuar(ctx);
            });
            siguiente(app);
        };
    }
}

[Collection("Api")]
public sealed class AprobacionLocalPruebas(FabricaDesarrolloLocal fabrica) : IClassFixture<FabricaDesarrolloLocal>
{
    private HttpClient Cliente()
    {
        var c = fabrica.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = true });
        c.DefaultRequestHeaders.Add("X-Solaris-Csrf", "1");
        return c;
    }

    private static object Datos(string nombre, int? revision = null) =>
        new { nombre, tipo = "Csv", parametros = new { archivo = "local.csv" }, revision };

    private static async Task<JsonElement> Json(HttpResponseMessage r)
    {
        Assert.True(r.IsSuccessStatusCode, await r.Content.ReadAsStringAsync());
        return await r.Content.ReadFromJsonAsync<JsonElement>();
    }

    [Fact]
    public async Task Solo_la_sesion_local_de_desarrollo_aprueba_automaticamente_y_audita_al_guardar()
    {
        using var local = Cliente();
        var estado = await Json(await local.GetAsync("/api/auth/estado"));
        Assert.True(estado.GetProperty("sinInicioDeSesion").GetBoolean());
        (await local.PostAsync("/api/auth/entrar-local", null)).EnsureSuccessStatusCode();

        var creado = await Json(await local.PostAsJsonAsync("/api/conexiones", Datos("CSV desarrollo local")));
        var id = creado.GetProperty("id").GetInt32();
        var revision = creado.GetProperty("revision").GetInt32();
        Assert.Equal("Aprobado", creado.GetProperty("estado").GetString());
        Assert.True(creado.GetProperty("autoaprobadaEnLocal").GetBoolean());
        Assert.Contains("CSV desarrollo local", await local.GetStringAsync("/api/conexiones"));

        var editado = await Json(await local.PutAsJsonAsync("/api/conexiones/" + id, Datos("CSV local editado", revision)));
        Assert.True(editado.GetProperty("autoaprobadaEnLocal").GetBoolean());

        using (var scope = fabrica.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BiContexto>();
            var eventos = await db.Auditoria.Where(a => a.Accion == "auto-aprobar-local").ToListAsync();
            Assert.Equal(2, eventos.Count);
            var registros = eventos.Select(e => JsonSerializer.Deserialize<DecisionRegistrada>(e.Detalle)!).ToArray();
            Assert.All(registros, evento => Assert.Equal(id, evento.OrigenId));
            Assert.All(eventos, evento => Assert.Equal(AccesoLocal.Usuario, evento.Usuario));
            Assert.Equal(new[] { revision, revision + 1 }, registros.Select(e => e.Revision).Order());
        }

        var idEquipo = 0;
        using (var scope = fabrica.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BiContexto>();
            var equipo = new SolarisBi.Dominio.Conexion
            {
                Nombre = "SQL del equipo de prueba", Tipo = SolarisBi.Dominio.TipoConexion.SqlServer,
                Estado = SolarisBi.Dominio.EstadoOrigen.Aprobado,
                CreadaPorId = (await db.Usuarios.SingleAsync(u => u.NombreUsuario == AccesoLocal.Usuario)).Id,
                Parametros = new Dictionary<string, string> { ["entorno"] = "accesos" }
            };
            db.Conexiones.Add(equipo);
            await db.SaveChangesAsync();
            idEquipo = equipo.Id;
        }
        var rutaEquipo = "/api/conexiones/" + idEquipo + "/sql-equipo";
        var sql = await Json(await local.PutAsJsonAsync(rutaEquipo, new { revision = 1, sql = "SELECT Id FROM dbo.Datos" }));
        Assert.Equal("Aprobado", sql.GetProperty("estado").GetString());
        var anterior = await Json(await local.PostAsJsonAsync(rutaEquipo + "/restaurar", new { revision = 2 }));
        Assert.Equal("Aprobado", anterior.GetProperty("estado").GetString());
        using (var scope = fabrica.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BiContexto>();
            var equipo = await db.Conexiones.FindAsync(idEquipo);
            Assert.True(equipo!.AutoaprobadaEnLocal);
            Assert.False(equipo.Parametros.ContainsKey("consulta"));
            Assert.Equal("SELECT Id FROM dbo.Datos", equipo.SqlAnteriorEquipo);
        }

        local.DefaultRequestHeaders.Add("X-Forwarded-Proto", "https");
        var trasProxy = await Json(await local.PostAsJsonAsync("/api/conexiones", Datos("CSV con proxy")));
        Assert.Equal("Pendiente", trasProxy.GetProperty("estado").GetString());
        Assert.False(trasProxy.GetProperty("autoaprobadaEnLocal").GetBoolean());

        using var conLogin = Cliente();
        (await conLogin.PostAsJsonAsync("/api/auth/inicializar",
            new { usuario = "admin-con-login", nombre = "Administrador de prueba", contrasena = "clave-de-prueba-891" })).EnsureSuccessStatusCode();
        var propuesta = await Json(await conLogin.PostAsJsonAsync("/api/conexiones", Datos("CSV con sesión autenticada")));
        Assert.Equal("Pendiente", propuesta.GetProperty("estado").GetString());
        Assert.False(propuesta.GetProperty("autoaprobadaEnLocal").GetBoolean());
        var ruta = "/api/conexiones/" + propuesta.GetProperty("id").GetInt32() + "/aprobar";
        var respuesta = await conLogin.PostAsJsonAsync(ruta, new { revision = propuesta.GetProperty("revision").GetInt32() });
        Assert.Equal(HttpStatusCode.Forbidden, respuesta.StatusCode);
    }
}
