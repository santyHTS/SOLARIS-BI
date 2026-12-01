using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Persistencia;
using Xunit;

namespace SolarisBi.Pruebas;

[Collection("Api")]
public class PortalApiPruebas : IClassFixture<FabricaApi>
{
    readonly FabricaApi _f;
    public PortalApiPruebas(FabricaApi f) { _f = f; }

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

    async Task<HttpClient> Como(string usuario, RolUsuario rol)
    {
        await Admin();
        using (var scope = _f.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BiContexto>();
            if (!db.Usuarios.Any(u => u.NombreUsuario == usuario))
            {
                var h = scope.ServiceProvider.GetRequiredService<IHasheadorContrasena>();
                db.Usuarios.Add(new Usuario { NombreUsuario = usuario, NombreVisible = usuario, HashContrasena = h.Hashear("clave-de-prueba-456"), Rol = rol });
                await db.SaveChangesAsync();
            }
        }
        var c = Cliente();
        (await c.PostAsJsonAsync("/api/auth/entrar", new { usuario, contrasena = "clave-de-prueba-456" })).EnsureSuccessStatusCode();
        return c;
    }

    static string Unico(string x) => $"{x} {Guid.NewGuid().ToString("N")[..6]}";

    static async Task<int> CrearArea(HttpClient c, string? nombre = null)
    {
        var r = await c.PostAsJsonAsync("/api/areas", new { nombre = nombre ?? Unico("Área"), lema = "Lema", etiquetas = new[] { "Técnico", "técnico", " ", "BO" }, orden = 1 });
        r.EnsureSuccessStatusCode();
        return (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt32();
    }

    static async Task<int> CrearModelo(HttpClient c)
    {
        var r = await c.PostAsJsonAsync("/api/modelos", new { nombre = Unico("Modelo") });
        r.EnsureSuccessStatusCode();
        return (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt32();
    }

    static async Task<JsonElement> AreaDe(HttpClient c, int id) =>
        (await c.GetFromJsonAsync<JsonElement>("/api/portal")).EnumerateArray().Single(a => a.GetProperty("id").GetInt32() == id);

    static Task<HttpResponseMessage> Asignar(HttpClient c, int modelo, int? areaId, string icono = "personas") =>
        c.PutAsJsonAsync($"/api/modelos/{modelo}/modulo", new { areaId, tipo = "Voz", descripcion = "Atención de llamadas", icono, origen = "CSV" });

    static MultipartFormDataContent Imagen(byte[] bytes, string nombre) => new() { { new ByteArrayContent(bytes), "archivo", nombre } };
    static readonly byte[] Png = Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWMjWQAAAABJRU5ErkJggg==");

    [Fact]
    public async Task Un_area_se_crea_sin_etiquetas_repetidas_y_no_admite_otra_con_su_nombre()
    {
        var c = await Admin();
        var nombre = Unico("Orange");
        var id = await CrearArea(c, nombre);
        var a = await AreaDe(c, id);
        Assert.Equal(new[] { "Técnico", "BO" }, a.GetProperty("etiquetas").EnumerateArray().Select(x => x.GetString()));
        Assert.Equal(0, a.GetProperty("modulos").GetArrayLength());
        Assert.Equal(JsonValueKind.Null, a.GetProperty("logo").ValueKind);
        var repetida = await c.PostAsJsonAsync("/api/areas", new { nombre });
        Assert.Equal(HttpStatusCode.BadRequest, repetida.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsJsonAsync("/api/areas", new { nombre = "x" })).StatusCode);
    }

    [Fact]
    public async Task Solo_el_administrador_cambia_el_portal_y_un_lector_lo_ve()
    {
        var admin = await Admin();
        var id = await CrearArea(admin);
        var modelo = await CrearModelo(admin);
        foreach (var rol in new[] { RolUsuario.Editor, RolUsuario.Lector })
        {
            var c = await Como($"portal-{rol}".ToLowerInvariant(), rol);
            (await admin.PutAsJsonAsync($"/api/modelos/{modelo}/accesos", new { cuenta = $"portal-{rol}".ToLowerInvariant(), rol = rol.ToString() }))
                .EnsureSuccessStatusCode();
            Assert.Equal(HttpStatusCode.OK, (await c.GetAsync("/api/portal")).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsJsonAsync("/api/areas", new { nombre = "Otra área" })).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await c.DeleteAsync($"/api/areas/{id}")).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await c.PutAsync($"/api/areas/{id}/logo", Imagen(Png, "l.png"))).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await Asignar(c, modelo, id)).StatusCode);
        }
        Assert.Equal(HttpStatusCode.Unauthorized, (await Cliente().GetAsync("/api/portal")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Cliente().GetAsync($"/api/areas/{id}/logo")).StatusCode);
    }

    [Fact]
    public async Task Un_modelo_se_presenta_en_un_area_se_mueve_y_se_quita()
    {
        var c = await Admin();
        var (a, b) = (await CrearArea(c), await CrearArea(c));
        var modelo = await CrearModelo(c);
        (await Asignar(c, modelo, a)).EnsureSuccessStatusCode();
        var modulo = (await AreaDe(c, a)).GetProperty("modulos")[0];
        Assert.Equal(modelo, modulo.GetProperty("modeloId").GetInt32());
        Assert.Equal("Voz", modulo.GetProperty("tipo").GetString());
        Assert.False(modulo.GetProperty("cargado").GetBoolean());

        (await Asignar(c, modelo, b)).EnsureSuccessStatusCode();
        Assert.Equal(0, (await AreaDe(c, a)).GetProperty("modulos").GetArrayLength());
        Assert.Equal(1, (await AreaDe(c, b)).GetProperty("modulos").GetArrayLength());

        (await Asignar(c, modelo, null)).EnsureSuccessStatusCode();
        Assert.Equal(0, (await AreaDe(c, b)).GetProperty("modulos").GetArrayLength());

        Assert.Equal(HttpStatusCode.BadRequest, (await Asignar(c, modelo, a, "bomba")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Asignar(c, modelo, 999999)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Asignar(c, 999999, a)).StatusCode);
    }

    [Fact]
    public async Task Borrar_un_area_no_borra_sus_modelos_y_borrar_un_modelo_quita_su_modulo()
    {
        var c = await Admin();
        var area = await CrearArea(c);
        var (uno, dos) = (await CrearModelo(c), await CrearModelo(c));
        (await Asignar(c, uno, area)).EnsureSuccessStatusCode();
        (await Asignar(c, dos, area)).EnsureSuccessStatusCode();
        (await c.DeleteAsync($"/api/modelos/{uno}")).EnsureSuccessStatusCode();
        Assert.Equal(1, (await AreaDe(c, area)).GetProperty("modulos").GetArrayLength());
        (await c.DeleteAsync($"/api/areas/{area}")).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.OK, (await c.GetAsync($"/api/modelos/{dos}")).StatusCode);
        using var scope = _f.Services.CreateScope();
        Assert.DoesNotContain(scope.ServiceProvider.GetRequiredService<BiContexto>().Modulos.ToList(), m => m.ModeloId == uno || m.ModeloId == dos);
    }

    [Fact]
    public async Task El_logo_solo_admite_imagenes_reconocidas_por_su_contenido()
    {
        var c = await Admin();
        var id = await CrearArea(c);
        var svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" onload=\"alert(1)\"/>"u8.ToArray();
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PutAsync($"/api/areas/{id}/logo", Imagen(svg, "logo.svg"))).StatusCode);
        // Aunque se llame .png, manda el contenido.
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PutAsync($"/api/areas/{id}/logo", Imagen(svg, "logo.png"))).StatusCode);
        var grande = new byte[1024 * 1024 + 1];
        Png.CopyTo(grande, 0);
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PutAsync($"/api/areas/{id}/logo", Imagen(grande, "grande.png"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync($"/api/areas/{id}/logo")).StatusCode);

        (await c.PutAsync($"/api/areas/{id}/logo", Imagen(Png, "logo.png"))).EnsureSuccessStatusCode();
        var primero = (await AreaDe(c, id)).GetProperty("logo").GetString();
        var r = await c.GetAsync($"/api/areas/{id}/logo");
        Assert.Equal("image/png", r.Content.Headers.ContentType!.MediaType);
        Assert.Equal(Png, await r.Content.ReadAsByteArrayAsync());
        // Al subir otro cambia el identificador, para que el navegador no siga enseñando el anterior.
        (await c.PutAsync($"/api/areas/{id}/logo", Imagen(Png, "otro.png"))).EnsureSuccessStatusCode();
        Assert.NotEqual(primero, (await AreaDe(c, id)).GetProperty("logo").GetString());
        (await c.DeleteAsync($"/api/areas/{id}/logo")).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync($"/api/areas/{id}/logo")).StatusCode);
    }

    [Fact]
    public async Task La_posicion_de_las_tablas_en_el_diagrama_se_guarda_con_el_modelo()
    {
        var c = await Admin();
        var conexion = (await (await c.PostAsJsonAsync("/api/conexiones",
            new { nombre = Unico("sql"), tipo = "SqlServer", parametros = new { servidor = "x", baseDatos = "y" }, secretos = new { } }))
            .Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt32();
        await _f.AprobarOrigenAsync(conexion);
        object Definicion(int x) => new
        {
            tablas = new[] { new { nombre = "T", origen = new { conexionId = conexion, esquema = "dbo", nombre = "T" }, pasos = Array.Empty<object>(), posicion = new { x, y = 40 } } },
            relaciones = Array.Empty<object>(), medidas = Array.Empty<object>(), jerarquias = Array.Empty<object>(),
        };
        var r = await c.PostAsJsonAsync("/api/modelos", new { nombre = Unico("Diagrama"), definicion = Definicion(380) });
        r.EnsureSuccessStatusCode();
        var id = (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt32();
        var leido = await c.GetFromJsonAsync<JsonElement>($"/api/modelos/{id}");
        Assert.Equal(380, leido.GetProperty("definicion").GetProperty("tablas")[0].GetProperty("posicion").GetProperty("x").GetInt32());
        var mal = await c.PostAsJsonAsync("/api/modelos", new { nombre = Unico("Fuera"), definicion = Definicion(-5) });
        Assert.Equal(HttpStatusCode.BadRequest, mal.StatusCode);
    }
}
