using System.Net;
using System.Net.Http.Json;
using SolarisBi.Web.Seguridad;
using Xunit;

namespace SolarisBi.Pruebas;

public class AccesoLocalReglasPruebas
{
    static readonly IPAddress Local = IPAddress.Loopback;

    [Theory]
    [InlineData("localhost")]
    [InlineData("127.0.0.1")]
    [InlineData("[::1]")]
    public void En_desarrollo_activado_y_desde_este_equipo_se_permite(string host) =>
        Assert.True(AccesoLocal.Permitido(true, true, Local, host, false));

    [Fact] public void En_un_servidor_no_se_permite_aunque_este_activado() => Assert.False(AccesoLocal.Permitido(false, true, Local, "localhost", false));
    [Fact] public void Desactivado_no_se_permite() => Assert.False(AccesoLocal.Permitido(true, false, Local, "localhost", false));
    [Fact] public void Desde_otro_equipo_no_se_permite() => Assert.False(AccesoLocal.Permitido(true, true, IPAddress.Parse("192.168.1.20"), "localhost", false));
    [Fact] public void Sin_direccion_de_origen_no_se_permite() => Assert.False(AccesoLocal.Permitido(true, true, null, "localhost", false));
    [Fact] public void Detras_de_un_proxy_no_se_permite() => Assert.False(AccesoLocal.Permitido(true, true, Local, "localhost", true));

    [Theory] // una web ajena que apunta su dominio a 127.0.0.1
    [InlineData("sitio-ajeno.example")]
    [InlineData("localhost.sitio-ajeno.example")]
    [InlineData("10.0.0.5")]
    public void Con_otro_nombre_de_host_no_se_permite(string host) => Assert.False(AccesoLocal.Permitido(true, true, Local, host, false));

    // Crear el primer administrador: solo desde este equipo (también cuando la aplicación escucha en la IP de la red).
    [Fact] public void El_primer_administrador_se_crea_desde_este_equipo() => Assert.True(AccesoLocal.DesdeEsteEquipo(Local, false));
    [Fact] public void Desde_IPv6_local_tambien() => Assert.True(AccesoLocal.DesdeEsteEquipo(IPAddress.IPv6Loopback, false));
    [Fact] public void Desde_otro_equipo_de_la_red_no() => Assert.False(AccesoLocal.DesdeEsteEquipo(IPAddress.Parse("10.0.0.50"), false));
    [Fact] public void Desde_la_propia_IP_de_red_tampoco() => Assert.False(AccesoLocal.DesdeEsteEquipo(IPAddress.Parse("10.0.0.220"), false));
    [Fact] public void Detras_de_un_proxy_no() => Assert.False(AccesoLocal.DesdeEsteEquipo(Local, true));

    // Acceso libre como Lector desde la red: solo si está activado y solo para lo que no viene de este equipo.
    [Fact] public void Lector_en_red_activado_desde_otro_equipo() => Assert.True(AccesoLocal.LectorEnRed(true, IPAddress.Parse("10.0.0.50"), false));
    [Fact] public void Lector_en_red_desactivado_no() => Assert.False(AccesoLocal.LectorEnRed(false, IPAddress.Parse("10.0.0.50"), false));
    [Fact] public void Lector_en_red_no_aplica_a_este_equipo() => Assert.False(AccesoLocal.LectorEnRed(true, Local, false));
}

/// <summary>Con el acceso libre en la red activado: quien llega de fuera entra sin contraseña, pero solo como Lector.</summary>
public sealed class FabricaLectorEnRed : FabricaApi
{
    protected override void ConfigureWebHost(Microsoft.AspNetCore.Hosting.IWebHostBuilder b)
    {
        base.ConfigureWebHost(b);
        b.UseSetting("Acceso:LectorSinSesionEnRed", "true");
    }
}

[Collection("Api")]
public class AccesoLibreEnRedPruebas : IClassFixture<FabricaLectorEnRed>
{
    readonly FabricaLectorEnRed _f;
    public AccesoLibreEnRedPruebas(FabricaLectorEnRed f) { _f = f; }

    HttpClient DesdeLaRed()
    {
        var c = _f.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions { HandleCookies = true });
        c.DefaultRequestHeaders.Add("X-Solaris-Csrf", "1");
        c.DefaultRequestHeaders.Add("X-Forwarded-For", "10.0.0.50"); // como si llegara de otro equipo
        return c;
    }

    [Fact]
    public async Task Desde_la_red_entra_sin_contrasena_pero_solo_como_lector()
    {
        var c = DesdeLaRed();
        var estado = await c.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/auth/estado");
        Assert.True(estado.GetProperty("sinInicioDeSesion").GetBoolean());

        var yo = await (await c.PostAsync("/api/auth/entrar-local", null)).Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        Assert.Equal("Lector", yo.GetProperty("rol").GetString());
        Assert.Equal(AccesoLocal.UsuarioRed, yo.GetProperty("usuario").GetString());

        Assert.Equal(HttpStatusCode.OK, (await c.GetAsync("/api/modelos")).StatusCode);              // ve los informes
        Assert.Equal(HttpStatusCode.Forbidden, (await c.GetAsync("/api/conexiones/origenes")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsJsonAsync("/api/conexiones", new { nombre = "x1", tipo = "Csv", parametros = new { }, secretos = new { } })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsJsonAsync("/api/modelos", new { nombre = "intento" })).StatusCode);

        // Un cuerpo mal formado es un 400 sin detalles internos, no un 500.
        var rota = await c.PostAsync("/api/modelos", new StringContent("{nombre:", System.Text.Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.BadRequest, rota.StatusCode);
        Assert.DoesNotContain("Exception", await rota.Content.ReadAsStringAsync());

        // La cuenta de la red no sirve para entrar por el formulario.
        var form = await DesdeLaRed().PostAsJsonAsync("/api/auth/entrar", new { usuario = AccesoLocal.UsuarioRed, contrasena = "" });
        Assert.Equal(HttpStatusCode.Unauthorized, form.StatusCode);
    }

    [Fact]
    public async Task Desde_este_equipo_en_Production_no_hay_acceso_libre()
    {
        // Sin X-Forwarded-For el servidor de pruebas cuenta como «este equipo», y el acceso local exige el modo de desarrollo.
        var c = _f.CreateClient();
        c.DefaultRequestHeaders.Add("X-Solaris-Csrf", "1");
        Assert.Equal(HttpStatusCode.NotFound, (await c.PostAsync("/api/auth/entrar-local", null)).StatusCode);
    }
}

/// <summary>La aplicación en modo Production (el de las pruebas de API): el atajo no existe.</summary>
[Collection("Api")]
public class AccesoLocalEnServidorPruebas : IClassFixture<FabricaApi>
{
    readonly FabricaApi _f;
    public AccesoLocalEnServidorPruebas(FabricaApi f) { _f = f; }

    [Fact]
    public async Task En_Production_entrar_local_da_404_y_no_crea_sesion()
    {
        var c = _f.CreateClient();
        c.DefaultRequestHeaders.Add("X-Solaris-Csrf", "1");
        var estado = await c.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/auth/estado");
        Assert.False(estado.GetProperty("sinInicioDeSesion").GetBoolean());
        Assert.Equal(HttpStatusCode.NotFound, (await c.PostAsync("/api/auth/entrar-local", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync("/api/modelos")).StatusCode);
    }

    [Fact]
    public async Task El_primer_administrador_no_se_crea_desde_fuera_del_equipo()
    {
        var c = _f.CreateClient();
        c.DefaultRequestHeaders.Add("X-Solaris-Csrf", "1");
        c.DefaultRequestHeaders.Add("X-Forwarded-For", "10.0.0.50"); // lo que llega a través de otro equipo o proxy
        var estado = await c.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/auth/estado");
        Assert.False(estado.GetProperty("inicializarAqui").GetBoolean());
        var r = await c.PostAsJsonAsync("/api/auth/inicializar", new { usuario = "intruso", nombre = "x", contrasena = "una-clave-muy-larga-123" });
        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        Assert.Contains("localhost", await r.Content.ReadAsStringAsync());
    }
}
