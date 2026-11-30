using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Persistencia;
using Xunit;

namespace SolarisBi.Pruebas;

[Collection("Api")]
public sealed class PasoBEspaciosPruebas(FabricaApi fabrica) : IClassFixture<FabricaApi>
{
    private const string Clave = "clave-sintetica-espacios-2026";

    [Fact]
    public async Task Los_recursos_de_otro_espacio_no_aparecen_y_por_id_responden_404()
    {
        using var admin = await AdminAsync();
        var espacio = await Id(await admin.PostAsJsonAsync("/api/espacios", new { nombre = "Espacio ficticio de aislamiento" }));
        Elegir(admin, espacio);
        var modelo = await Id(await admin.PostAsJsonAsync("/api/modelos", new { nombre = "Modelo reservado" }));
        var tablero = await Id(await admin.PostAsJsonAsync("/api/tableros", new { nombre = "Tablero reservado" }));
        var conexion = await Id(await admin.PostAsJsonAsync("/api/conexiones", new { nombre = "Origen reservado", tipo = "Csv",
            parametros = new { archivo = "sintetico.csv" } }));
        (await admin.PutAsJsonAsync($"/api/modelos/{modelo}/informe", new { version = 0, definicion = new { paginas = Array.Empty<object>() } })).EnsureSuccessStatusCode();

        var informe = (await Json(await admin.GetAsync("/api/informes")))[0].GetProperty("id").GetInt32();
        await CuentaAsync("lector-espacios", RolUsuario.Lector);
        using var lector = await EntrarAsync("lector-espacios", 1);
        foreach (var ruta in new[] { "/api/modelos", "/api/tableros", "/api/informes", "/api/conexiones" })
            Assert.DoesNotContain((await Json(await lector.GetAsync(ruta))).EnumerateArray(), x =>
                x.GetProperty("nombre").GetString()!.Contains("reservado"));
        foreach (var ruta in new[] { $"/api/modelos/{modelo}", $"/api/modelos/{modelo}/informe", $"/api/informes/{informe}", $"/api/tableros/{tablero}",
            $"/api/conexiones/{conexion}/objetos", $"/api/conexiones/{conexion}/columnas?esquema=&nombre=x", 
            $"/api/conexiones/{conexion}/vista-previa?esquema=&nombre=x" })
            Assert.Equal(HttpStatusCode.NotFound, (await lector.GetAsync(ruta)).StatusCode);
        foreach (var operacion in new[] { "consulta", "consulta.csv", "pasos/vista-previa" })
            Assert.Equal(HttpStatusCode.NotFound, (await lector.PostAsJsonAsync($"/api/modelos/{modelo}/{operacion}", Consulta())).StatusCode);
        await admin.PutAsJsonAsync($"/api/espacios/{espacio}/miembros", new { cuenta = "lector-espacios", rol = "Lector" });
        Elegir(lector, espacio);
        Assert.Equal(HttpStatusCode.OK, (await lector.GetAsync($"/api/tableros/{tablero}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await lector.PutAsJsonAsync($"/api/tableros/{tablero}", new { nombre = "Edición" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PutAsJsonAsync($"/api/espacios/{espacio}/miembros",
            new { cuenta = "admin-paso-b", rol = (string?)null })).StatusCode);
    }

    [Fact]
    public async Task Las_reglas_filtran_tarjeta_tabla_total_csv_y_muestra_con_cache_por_perfil()
    {
        using var admin = await AdminAsync();
        var espacio = await Id(await admin.PostAsJsonAsync("/api/espacios", new { nombre = "Espacio ficticio de reglas" }));
        var cuentasConMarca = new List<int>();
        foreach (var (cuenta, marca) in new[] { ("perfil-a-filas", "Marca A"), ("perfil-b-filas", "Marca B"), ("perfil-sin-atributo", "") })
        {
            var usuario = await CuentaAsync(cuenta, RolUsuario.Lector);
            (await admin.PutAsJsonAsync($"/api/espacios/{espacio}/miembros", new { cuenta, rol = "Lector" })).EnsureSuccessStatusCode();
            if (marca.Length > 0)
            {
                cuentasConMarca.Add(usuario);
                (await admin.PutAsJsonAsync($"/api/usuarios/{usuario}/atributos/Marca", new { valor = marca })).EnsureSuccessStatusCode();
            }
        }
        Elegir(admin, espacio);
        using var forma = new MultipartFormDataContent
        {
            { new ByteArrayContent("marca;importe\nMarca A;15\nMarca A;25\nMarca B;99\n"u8.ToArray()), "archivo", "ventas-ficticias.csv" }
        };
        var archivo = (await Json(await admin.PostAsync("/api/archivos", forma))).GetProperty("nombre").GetString();
        var conexion = await Id(await admin.PostAsJsonAsync("/api/conexiones", new
            { nombre = "Ventas ficticias", tipo = "Csv", parametros = new { archivo } }));
        using (var alcance = fabrica.Services.CreateScope())
        {
            var db = alcance.ServiceProvider.GetRequiredService<BiContexto>();
            var origen = (await db.Conexiones.FindAsync(conexion))!;
            origen.Estado = EstadoOrigen.Aprobado;
            await db.SaveChangesAsync();
        }
        var objeto = (await Json(await admin.GetAsync($"/api/conexiones/{conexion}/objetos")))[0].GetProperty("nombre").GetString();
        var modelo = await Id(await admin.PostAsJsonAsync("/api/modelos", new { nombre = "Modelo ficticio de reglas", definicion = new
        {
            tablas = new[] { new { nombre = "Ventas", origen = new { conexionId = conexion, esquema = "", nombre = objeto } } },
            medidas = new[] { new { nombre = "Importe", expresion = "SUM(Ventas[importe])", formato = "numero" } }
        } }));
        (await admin.PostAsync($"/api/modelos/{modelo}/actualizar", null)).EnsureSuccessStatusCode();
        await EsperarCargaAsync(admin, modelo);
        await Json(await admin.PostAsJsonAsync($"/api/modelos/{modelo}/reglas-filas", new
            { tabla = "Ventas", expresion = "Ventas[marca] = ATRIBUTO(\"Marca\")", usuarios = cuentasConMarca, activa = true }));

        using var a = await EntrarAsync("perfil-a-filas", espacio);
        using var b = await EntrarAsync("perfil-b-filas", espacio);
        using var sin = await EntrarAsync("perfil-sin-atributo", espacio);
        var ruta = $"/api/modelos/{modelo}/consulta";
        Assert.Equal(40, (await Json(await a.PostAsJsonAsync(ruta, Consulta()))).GetProperty("filas")[0][0].GetDouble());
        var otro = await Json(await b.PostAsJsonAsync(ruta, Consulta()));
        Assert.Equal(99, otro.GetProperty("filas")[0][0].GetDouble());
        Assert.False(otro.GetProperty("deCache").GetBoolean());
        Assert.True((await Json(await a.PostAsJsonAsync(ruta, Consulta()))).GetProperty("deCache").GetBoolean());
        var tabla = await Json(await a.PostAsJsonAsync(ruta, Consulta("Ventas[marca]")));
        Assert.Equal("Marca A", tabla.GetProperty("filas")[0][0].GetString());
        Assert.Equal(40, tabla.GetProperty("total")[1].GetDouble());
        Assert.Empty((await Json(await sin.PostAsJsonAsync(ruta, Consulta("Ventas[marca]")))).GetProperty("filas").EnumerateArray());
        var contenido = await a.PostAsJsonAsync(ruta + ".csv", Consulta("Ventas[marca]"));
        contenido.EnsureSuccessStatusCode();
        Assert.Contains("Marca A", await contenido.Content.ReadAsStringAsync());
        Assert.DoesNotContain("Marca B", await contenido.Content.ReadAsStringAsync());
        var muestra = await Json(await a.PostAsJsonAsync($"/api/modelos/{modelo}/pasos/vista-previa", new { tabla = "Ventas", hastaPaso = 0 }));
        Assert.Equal(2, muestra.GetProperty("totalMuestra").GetInt32());
        Assert.Empty((await Json(await admin.PostAsJsonAsync(ruta, Consulta("Ventas[marca]")))).GetProperty("filas").EnumerateArray());
        Assert.Equal(139, (await Json(await admin.PostAsJsonAsync(ruta + "?omitirFilas=true", Consulta()))).GetProperty("filas")[0][0].GetDouble());
        Assert.Equal(HttpStatusCode.Forbidden, (await a.PostAsJsonAsync(ruta + "?omitirFilas=true", Consulta())).StatusCode);
        var perfil = (await Json(await admin.GetAsync($"/api/espacios/{espacio}/miembros"))).EnumerateArray()
            .Single(x => x.GetProperty("cuenta").GetString() == "perfil-a-filas").GetProperty("usuarioId").GetInt32();
        Assert.Equal(40, (await Json(await admin.PostAsJsonAsync(ruta + $"?verComo={perfil}", Consulta())))
            .GetProperty("filas")[0][0].GetDouble());
        using var servicio = fabrica.Services.CreateScope();
        Assert.Equal(2, servicio.ServiceProvider.GetRequiredService<BiContexto>().Auditoria.Count(aud => aud.Accion == "revisar-seguridad-filas"));
    }

    [Fact]
    public async Task Una_cuenta_nueva_solo_pertenece_al_espacio_asignado()
    {
        using var admin = await AdminAsync();
        var espacio = await Id(await admin.PostAsJsonAsync("/api/espacios", new { nombre = "Espacio ficticio para alta" }));
        (await admin.PostAsJsonAsync($"/api/espacios/{espacio}/cuentas", new
            { cuenta = "cuenta-alta-ficticia", contrasena = Clave, rolGlobal = "Lector", rol = "Editor" })).EnsureSuccessStatusCode();
        using var lector = await EntrarAsync("cuenta-alta-ficticia", espacio);
        var asignado = Assert.Single((await Json(await lector.GetAsync("/api/espacios"))).EnumerateArray());
        Assert.Equal(espacio, asignado.GetProperty("id").GetInt32());
        (await lector.PostAsJsonAsync("/api/modelos", new { nombre = "Modelo de cuenta invitada" })).EnsureSuccessStatusCode();
        Elegir(lector, 1);
        Assert.Equal(HttpStatusCode.NotFound, (await lector.GetAsync("/api/modelos")).StatusCode);
    }

    [Fact]
    public async Task Una_carga_programada_no_accede_a_una_conexion_de_otro_espacio()
    {
        using var admin = await AdminAsync();
        var sitio = await Id(await admin.PostAsJsonAsync("/api/espacios", new { nombre = "Espacio ficticio de programación" }));
        Elegir(admin, sitio);
        var modelo = await Id(await admin.PostAsJsonAsync("/api/modelos", new { nombre = "Modelo que se programa" }));
        using var alcance = fabrica.Services.CreateScope();
        var db = alcance.ServiceProvider.GetRequiredService<BiContexto>();
        var origen = new Conexion { Nombre = "Conexión excluida de la programación", EspacioId = Espacio.General,
            Tipo = TipoConexion.Csv, Estado = EstadoOrigen.Aprobado,
            Parametros = new Dictionary<string, string> { ["archivo"] = "reservado.csv" } };
        db.Conexiones.Add(origen);
        await db.SaveChangesAsync();
        var persistido = (await db.Modelos.FindAsync(modelo))!;
        persistido.DefinicionJson = JsonSerializer.Serialize(new
            { tablas = new[] { new { nombre = "Reservado", origen = new { conexionId = origen.Id, nombre = "reservado" } } } });
        await db.SaveChangesAsync();
        var actualizador = alcance.ServiceProvider.GetRequiredService<SolarisBi.Infraestructura.Motor.ActualizadorModelos>();
        Assert.True(actualizador.Encolar(modelo, "programada", "sistema"));
        for (var i = 0; i < 100 && actualizador.EnCurso(modelo); i++) await Task.Delay(50);
        var estado = actualizador.Estado(modelo);
        Assert.Equal("error", estado?.Estado);
        Assert.Equal("programada", estado?.Origen);
        Assert.Contains("sin acceso desde este espacio", estado?.Mensaje);
    }

    private async Task<int> CuentaAsync(string cuenta, RolUsuario rol)
    {
        using var alcance = fabrica.Services.CreateScope();
        var db = alcance.ServiceProvider.GetRequiredService<BiContexto>();
        var hash = alcance.ServiceProvider.GetRequiredService<IHasheadorContrasena>();
        var usuario = new Usuario { NombreUsuario = cuenta, NombreVisible = cuenta, HashContrasena = hash.Hashear(Clave), Rol = rol };
        db.Usuarios.Add(usuario);
        await db.SaveChangesAsync();
        return usuario.Id;
    }

    private async Task<HttpClient> AdminAsync()
    {
        var c = Cliente();
        var entrada = new { usuario = "admin-paso-b", contrasena = Clave };
        if (!(await c.PostAsJsonAsync("/api/auth/inicializar", entrada)).IsSuccessStatusCode)
            (await c.PostAsJsonAsync("/api/auth/entrar", entrada)).EnsureSuccessStatusCode();
        return c;
    }

    private async Task<HttpClient> EntrarAsync(string cuenta, int espacio)
    {
        var c = Cliente();
        (await c.PostAsJsonAsync("/api/auth/entrar", new { usuario = cuenta, contrasena = Clave })).EnsureSuccessStatusCode();
        Elegir(c, espacio);
        return c;
    }

    private HttpClient Cliente()
    {
        var c = fabrica.CreateClient();
        c.DefaultRequestHeaders.Add("X-Solaris-Csrf", "1");
        return c;
    }

    private static object Consulta(string? dimension = null) => new
    {
        dimensiones = dimension is null ? Array.Empty<string>() : new[] { dimension },
        medidas = new[] { new { medida = "Importe" } },
        totalGeneral = dimension is not null
    };

    private static async Task EsperarCargaAsync(HttpClient c, int modelo)
    {
        for (var i = 0; i < 100; i++)
        {
            var estado = (await Json(await c.GetAsync($"/api/modelos/{modelo}/estado"))).GetProperty("actualizacion");
            if (estado.ValueKind == JsonValueKind.Object)
            {
                var etapa = estado.GetProperty("estado").GetString();
                if (etapa == "ok") return;
                if (etapa == "error") Assert.Fail(estado.GetProperty("mensaje").GetString());
            }
            await Task.Delay(100);
        }
        Assert.Fail("El modelo sintético no terminó de cargar.");
    }

    private static async Task<int> Id(HttpResponseMessage r) => (await Json(r)).GetProperty("id").GetInt32();
    private static async Task<JsonElement> Json(HttpResponseMessage r)
    {
        Assert.True(r.IsSuccessStatusCode, await r.Content.ReadAsStringAsync());
        return await r.Content.ReadFromJsonAsync<JsonElement>();
    }
    private static void Elegir(HttpClient c, int espacio)
    {
        c.DefaultRequestHeaders.Remove("X-Espacio-Solaris");
        c.DefaultRequestHeaders.Add("X-Espacio-Solaris", espacio.ToString(System.Globalization.CultureInfo.InvariantCulture));
    }
}
