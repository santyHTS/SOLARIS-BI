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
public class InformeApiPruebas : IClassFixture<FabricaApi>
{
    readonly FabricaApi _f;
    public InformeApiPruebas(FabricaApi f) { _f = f; }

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

    static async Task<int> CrearModelo(HttpClient c)
    {
        var r = await c.PostAsJsonAsync("/api/modelos", new { nombre = "Informe " + Guid.NewGuid().ToString("N")[..8] });
        r.EnsureSuccessStatusCode();
        return (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt32();
    }

    static object Informe(string tipo = "tabla", string nombre = "Ranking") => new
    {
        paginas = new[] { new { id = "p1", nombre, visuales = new[] { new { id = "v1", tipo, titulo = "Por motivo", categorias = new[] { "Llamadas[motivo]" } } } } }
    };

    [Fact]
    public async Task Un_modelo_nuevo_no_tiene_paginas_guardadas()
    {
        var c = await Admin();
        var id = await CrearModelo(c);
        var j = await c.GetFromJsonAsync<JsonElement>($"/api/modelos/{id}/informe");
        Assert.Equal(0, j.GetProperty("version").GetInt32());
        Assert.Equal(0, j.GetProperty("definicion").GetProperty("paginas").GetArrayLength());
    }

    [Fact]
    public async Task Las_paginas_se_guardan_y_vuelven_igual()
    {
        var c = await Admin();
        var id = await CrearModelo(c);
        var r = await c.PutAsJsonAsync($"/api/modelos/{id}/informe", new { definicion = Informe(), version = 0 });
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        var j = await c.GetFromJsonAsync<JsonElement>($"/api/modelos/{id}/informe");
        Assert.Equal(1, j.GetProperty("version").GetInt32());
        var pagina = j.GetProperty("definicion").GetProperty("paginas")[0];
        Assert.Equal("Ranking", pagina.GetProperty("nombre").GetString());
        Assert.Equal("Llamadas[motivo]", pagina.GetProperty("visuales")[0].GetProperty("categorias")[0].GetString());

        var segunda = await c.PutAsJsonAsync($"/api/modelos/{id}/informe", new { definicion = Informe(nombre: "Otro"), version = 1 });
        Assert.Equal(2, (await segunda.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("version").GetInt32());
    }

    [Fact]
    public async Task Guardar_con_una_version_vieja_no_pisa_los_cambios()
    {
        var c = await Admin();
        var id = await CrearModelo(c);
        (await c.PutAsJsonAsync($"/api/modelos/{id}/informe", new { definicion = Informe(), version = 0 })).EnsureSuccessStatusCode();
        var r = await c.PutAsJsonAsync($"/api/modelos/{id}/informe", new { definicion = Informe(nombre: "Pisado"), version = 0 });
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Contains("Otra persona", (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
        var j = await c.GetFromJsonAsync<JsonElement>($"/api/modelos/{id}/informe");
        Assert.Equal("Ranking", j.GetProperty("definicion").GetProperty("paginas")[0].GetProperty("nombre").GetString());
    }

    [Theory]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"A","visuales":[{"id":"v1","tipo":"tabla","caja":{"x":50,"y":0,"w":20,"h":10}}]}]}""")]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"A","visuales":[{"id":"v1","tipo":"tabla","caja":{"x":0,"y":0,"w":10,"h":0}}]}]}""")]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"A","visuales":[{"id":"v1","tipo":"tabla","caja":{"x":0,"y":0,"w":10,"h":10,"dato":"x"}}]}]}""")]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"A","visuales":[{"id":"v1","tipo":"tabla","caja":"grande"}]}]}""")]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"A","visuales":[{"id":"v1","tipo":"mapa"}]}]}""")]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"","visuales":[]}]}""")]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"A","visuales":[]},{"id":"p1","nombre":"B","visuales":[]}]}""")]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"A","visuales":[{"id":"v1","tipo":"tabla","datos":[1,2,3]}]}]}""")]
    [InlineData("""{"paginas":[],"credenciales":"secreto"}""")]
    [InlineData("""{"paginas":"no es una lista"}""")]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"A","formato":{"tamano":"a3"},"visuales":[]}]}""")]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"A","formato":{"tamano":"personalizado","ancho":100,"alto":720},"visuales":[]}]}""")]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"A","formato":{"orientacion":"diagonal"},"visuales":[]}]}""")]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"A","formato":{"filtros":"abajo"},"visuales":[]}]}""")]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"A","formato":{"fondo":"url(x)"},"visuales":[]}]}""")]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"A","formato":"a4","visuales":[]}]}""")]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"A","formato":{"colocacion":"suelta"},"visuales":[]}]}""")]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"A","visuales":[{"id":"v1","tipo":"tabla","grupo":{"x":1}}]}]}""")]
    [InlineData("""{"paginas":[{"id":"p1","nombre":"A","visuales":[{"id":"v1","tipo":"tabla","grupo":""}]}]}""")]
    public async Task Un_informe_mal_formado_o_con_propiedades_ajenas_se_rechaza(string json)
    {
        var c = await Admin();
        var id = await CrearModelo(c);
        var cuerpo = new StringContent($"{{\"definicion\":{json},\"version\":0}}", System.Text.Encoding.UTF8, "application/json");
        var r = await c.PutAsync($"/api/modelos/{id}/informe", cuerpo);
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    [Fact]
    public async Task La_hoja_de_cada_pagina_se_guarda_y_vuelve_igual()
    {
        var c = await Admin();
        var id = await CrearModelo(c);
        const string json = """{"paginas":[{"id":"p1","nombre":"A","formato":{"tamano":"personalizado","orientacion":"vertical","filtros":"arriba","ancho":1400,"alto":900},"visuales":[]}]}""";
        var cuerpo = new StringContent($"{{\"definicion\":{json},\"version\":0}}", System.Text.Encoding.UTF8, "application/json");
        Assert.Equal(HttpStatusCode.OK, (await c.PutAsync($"/api/modelos/{id}/informe", cuerpo)).StatusCode);
        var formato = (await c.GetFromJsonAsync<JsonElement>($"/api/modelos/{id}/informe")).GetProperty("definicion").GetProperty("paginas")[0].GetProperty("formato");
        Assert.Equal("vertical", formato.GetProperty("orientacion").GetString());
        Assert.Equal("arriba", formato.GetProperty("filtros").GetString());
        Assert.Equal(1400, formato.GetProperty("ancho").GetInt32());

        const string anchoCompleto = """{"paginas":[{"id":"p1","nombre":"A","formato":{"tamano":"ajustar","colocacion":"libre"},"visuales":[{"id":"v1","tipo":"tabla","grupo":"g1"},{"id":"v2","tipo":"texto","grupo":"g1"}]}]}""";
        var otro = new StringContent($"{{\"definicion\":{anchoCompleto},\"version\":1}}", System.Text.Encoding.UTF8, "application/json");
        Assert.Equal(HttpStatusCode.OK, (await c.PutAsync($"/api/modelos/{id}/informe", otro)).StatusCode);
    }

    [Fact]
    public async Task Un_lector_ve_las_paginas_pero_no_las_cambia_y_sin_sesion_hay_401()
    {
        var admin = await Admin();
        var id = await CrearModelo(admin);
        using (var scope = _f.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BiContexto>();
            if (!db.Usuarios.Any(u => u.NombreUsuario == "lectorinforme"))
            {
                var h = scope.ServiceProvider.GetRequiredService<IHasheadorContrasena>();
                db.Usuarios.Add(new Usuario { NombreUsuario = "lectorinforme", NombreVisible = "L", HashContrasena = h.Hashear("clave-de-prueba-456"), Rol = RolUsuario.Lector });
                await db.SaveChangesAsync();
            }
        }
        var lector = Cliente();
        (await lector.PostAsJsonAsync("/api/auth/entrar", new { usuario = "lectorinforme", contrasena = "clave-de-prueba-456" })).EnsureSuccessStatusCode();
        // Sin acceso a este informe no existe para él; con acceso de Lector lo abre.
        Assert.Equal(HttpStatusCode.NotFound, (await lector.GetAsync($"/api/modelos/{id}/informe")).StatusCode);
        (await admin.PutAsJsonAsync($"/api/modelos/{id}/accesos", new { cuenta = "lectorinforme", rol = "Lector" })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.OK, (await lector.GetAsync($"/api/modelos/{id}/informe")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await lector.PutAsJsonAsync($"/api/modelos/{id}/informe", new { definicion = Informe(), version = 0 })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Cliente().GetAsync($"/api/modelos/{id}/informe")).StatusCode);
    }

    [Fact]
    public async Task Borrar_el_modelo_borra_tambien_sus_paginas_y_un_modelo_inexistente_da_404()
    {
        var c = await Admin();
        var id = await CrearModelo(c);
        (await c.PutAsJsonAsync($"/api/modelos/{id}/informe", new { definicion = Informe(), version = 0 })).EnsureSuccessStatusCode();
        (await c.DeleteAsync($"/api/modelos/{id}")).EnsureSuccessStatusCode();
        using var scope = _f.Services.CreateScope();
        Assert.DoesNotContain(scope.ServiceProvider.GetRequiredService<BiContexto>().Informes.ToList(), i => i.ModeloId == id);
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync($"/api/modelos/{id}/informe")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await c.PutAsJsonAsync($"/api/modelos/{id}/informe", new { definicion = Informe(), version = 0 })).StatusCode);
    }
}
