using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Motor;
using SolarisBi.Infraestructura.Persistencia;
using Xunit;

namespace SolarisBi.Pruebas;

public class ProgramadorPruebas
{
    static ModeloDatos M(int intervalo, DateTime? ultima) => new() { IntervaloMinutos = intervalo, UltimaActualizacion = ultima };
    static readonly DateTime Ahora = new(2026, 11, 25, 12, 0, 0, DateTimeKind.Utc);

    [Fact] public void Un_modelo_solo_manual_nunca_se_programa() => Assert.False(ActualizadorModelos.Toca(M(0, null), Ahora));
    [Fact] public void Un_modelo_con_intervalo_que_nunca_se_actualizo_toca() => Assert.True(ActualizadorModelos.Toca(M(30, null), Ahora));
    [Fact] public void Antes_de_cumplirse_el_intervalo_no_toca() => Assert.False(ActualizadorModelos.Toca(M(30, Ahora.AddMinutes(-29)), Ahora));
    [Fact] public void Al_cumplirse_el_intervalo_toca() => Assert.True(ActualizadorModelos.Toca(M(30, Ahora.AddMinutes(-30)), Ahora));
    [Fact] public void Pasado_el_intervalo_toca() => Assert.True(ActualizadorModelos.Toca(M(30, Ahora.AddHours(-5)), Ahora));

    [Fact]
    public void Encolar_dos_veces_el_mismo_modelo_solo_lo_acepta_la_primera()
    {
        using var motor = new MotorDatos(new OpcionesMotor { MemoriaMaxMB = 256 });
        var a = new ActualizadorModelos(null!, motor, new OpcionesMotor(), Microsoft.Extensions.Logging.Abstractions.NullLogger<ActualizadorModelos>.Instance);
        Assert.True(a.Encolar(1, "manual", "x"));
        Assert.False(a.Encolar(1, "manual", "x"));
        Assert.True(a.EnCurso(1));
        Assert.True(a.Encolar(2, "manual", "x"));   // otro modelo sí
        Assert.Equal("en cola", a.Estado(1)!.Estado);
    }
}

/// <summary>Una sola aplicación en proceso para todas las pruebas de API (carpeta de datos temporal, modo Production).</summary>
public class FabricaApi : WebApplicationFactory<Program>
{
    public string Datos { get; } = Path.Combine(Path.GetTempPath(), "sbi-api-" + Guid.NewGuid().ToString("N"));
    /// <summary>Las variables de los orígenes del equipo. Las pruebas nunca leen las reales: solo lo que se ponga aquí.</summary>
    public Dictionary<string, string> Variables { get; } = new();
    private readonly string _claves = Path.Combine(
        OperatingSystem.IsWindows() ? Environment.GetEnvironmentVariable("PUBLIC") ?? Path.GetTempPath() : Path.GetTempPath(),
        "sbi-claves-pruebas-" + Guid.NewGuid().ToString("N"));

    public FabricaApi()
    {
        Environment.SetEnvironmentVariable("SOLARIS_BI_Datos__Carpeta", Datos);
        Environment.SetEnvironmentVariable("SOLARIS_BI_Motor__PrecargaAlArrancar", "false");
        Environment.SetEnvironmentVariable("SOLARIS_BI_Seguridad__CarpetaClaves", _claves);
        Environment.SetEnvironmentVariable("SOLARIS_BI_Conexiones__ServidoresPermitidos__0", "prueba.invalid");
        Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", "Production");
        if (!OperatingSystem.IsWindows())
        {
            Directory.CreateDirectory(_claves);
            using var rsa = System.Security.Cryptography.RSA.Create(2048);
            var peticion = new System.Security.Cryptography.X509Certificates.CertificateRequest("CN=SolarisBI-Pruebas", rsa,
                System.Security.Cryptography.HashAlgorithmName.SHA256, System.Security.Cryptography.RSASignaturePadding.Pkcs1);
            using var certificado = peticion.CreateSelfSigned(DateTimeOffset.UtcNow.AddMinutes(-1), DateTimeOffset.UtcNow.AddDays(1));
            var ruta = Path.Combine(_claves, "certificado-ficticio.pfx");
            File.WriteAllBytes(ruta, certificado.Export(System.Security.Cryptography.X509Certificates.X509ContentType.Pfx));
            Environment.SetEnvironmentVariable("SOLARIS_BI_Seguridad__CertificadoClaves", ruta);
        }
    }
    protected override void ConfigureWebHost(Microsoft.AspNetCore.Hosting.IWebHostBuilder b)
    {
        b.UseEnvironment("Production");
        b.UseSetting("Conexiones:CompartirEquipoConGeneral", "true");
        b.ConfigureTestServices(s =>
        {
            s.AddSingleton(new SolarisBi.Infraestructura.Conexiones.OrigenesEntorno(n => Variables.GetValueOrDefault(n)));
            s.AddSingleton<SolarisBi.Aplicacion.Conectores.IResolucionDestinos, ResolucionFicticia>();
        });
    }
    sealed class ResolucionFicticia : SolarisBi.Aplicacion.Conectores.IResolucionDestinos
    {
        public Task<IReadOnlyList<System.Net.IPAddress>> DireccionesAsync(string host, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<System.Net.IPAddress>>([System.Net.IPAddress.Parse("192.0.2.20")]);

        public Task<IReadOnlyList<SolarisBi.Aplicacion.Conectores.DestinoRed>> ServidoresAsync(string host, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<SolarisBi.Aplicacion.Conectores.DestinoRed>>([]);
    }

    public async Task AprobarOrigenAsync(int id, bool comprobarMuestra = false)
    {
        int revision;
        using (var scope = Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BiContexto>();
            if (!db.Usuarios.Any(u => u.NombreUsuario == "revisor-pruebas"))
            {
                var h = scope.ServiceProvider.GetRequiredService<IHasheadorContrasena>();
                db.Usuarios.Add(new Usuario {
                    NombreUsuario = "revisor-pruebas", NombreVisible = "Revisor de prueba",
                    HashContrasena = h.Hashear("clave-de-revision-123"), Rol = RolUsuario.Aprobador
                });
                await db.SaveChangesAsync();
            }
            revision = (await db.Conexiones.FindAsync(id))!.Revision;
        }

        using var cliente = CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true });
        cliente.DefaultRequestHeaders.Add("X-Solaris-Csrf", "1");
        (await cliente.PostAsJsonAsync("/api/auth/entrar",
            new { usuario = "revisor-pruebas", contrasena = "clave-de-revision-123" })).EnsureSuccessStatusCode();
        if (comprobarMuestra)
        {
            var previa = await cliente.GetAsync("/api/conexiones/" + id + "/pendiente/vista-previa?revision=" + revision);
            previa.EnsureSuccessStatusCode();
            using var tabla = System.Text.Json.JsonDocument.Parse(await previa.Content.ReadAsStringAsync());
            Assert.Equal(2, tabla.RootElement.GetProperty("filas").GetArrayLength());
        }
        var r = await cliente.PostAsJsonAsync("/api/conexiones/" + id + "/aprobar", new { revision });
        Assert.True(r.IsSuccessStatusCode, await r.Content.ReadAsStringAsync());
    }

    protected override void Dispose(bool d)
    {
        base.Dispose(d);
        foreach (var temporal in new[] { Datos, _claves })
            try { if (Directory.Exists(temporal)) Directory.Delete(temporal, true); }
            catch (IOException) { /* directorio temporal de prueba */ }
    }
}

// FabricaApi fija la carpeta de datos con una variable de entorno (global al proceso): las clases que la usan van en serie.
[Collection("Api")]
public class ApiRolesPruebas : IClassFixture<FabricaApi>
{
    readonly FabricaApi _f;
    public ApiRolesPruebas(FabricaApi f) { _f = f; }

    HttpClient Cliente()
    {
        var c = _f.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true, AllowAutoRedirect = false });
        c.DefaultRequestHeaders.Add("X-Solaris-Csrf", "1");
        return c;
    }

    async Task<HttpClient> Entrar(string usuario, string clave)
    {
        var c = Cliente();
        var r = await c.PostAsJsonAsync("/api/auth/entrar", new { usuario, contrasena = clave });
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        return c;
    }

    async Task<HttpClient> Admin()
    {
        var c = Cliente();
        var estado = await c.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/auth/estado");
        if (estado.GetProperty("necesitaConfiguracion").GetBoolean())
        {
            var r = await c.PostAsJsonAsync("/api/auth/inicializar", new { usuario = "admin", nombre = "Admin", contrasena = "clave-de-prueba-123" });
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            return c;
        }
        return await Entrar("admin", "clave-de-prueba-123");
    }

    async Task CrearUsuario(string nombre, RolUsuario rol)
    {
        await Admin();
        using var scope = _f.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<BiContexto>();
        if (db.Usuarios.Any(u => u.NombreUsuario == nombre)) return;
        var h = scope.ServiceProvider.GetRequiredService<IHasheadorContrasena>();
        db.Usuarios.Add(new Usuario { NombreUsuario = nombre, NombreVisible = nombre, HashContrasena = h.Hashear("clave-de-prueba-456"), Rol = rol });
        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task Sin_sesion_toda_la_api_responde_401()
    {
        var c = Cliente();
        foreach (var ruta in new[] { "/api/modelos", "/api/conexiones", "/api/tableros", "/api/especificaciones", "/api/archivos", "/api/conexiones/tipos" })
            Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync(ruta)).StatusCode);
    }

    [Fact]
    public async Task Propuesta_de_consulta_permanece_inactiva_y_conserva_la_version_aprobada()
    {
        var autor = await Admin();
        await CrearUsuario("lector-revision", RolUsuario.Lector);
        await CrearUsuario("aprobador-revision", RolUsuario.Aprobador);
        await CrearUsuario("admin-edicion", RolUsuario.Administrador);
        using var adminEdicion = await Entrar("admin-edicion", "clave-de-prueba-456");
        using var lector = await Entrar("lector-revision", "clave-de-prueba-456");
        using var aprobador = await Entrar("aprobador-revision", "clave-de-prueba-456");
        object Datos(string consulta, int? revision = null) => new {
            nombre = "Origen de revisión", tipo = "SqlServer",
            parametros = new { servidor = "prueba.invalid", baseDatos = "ventas", consulta }, secretos = new { }, revision
        };
        var propuesta = await autor.PostAsJsonAsync("/api/conexiones", Datos("SELECT 1 AS Valor"));
        propuesta.EnsureSuccessStatusCode();
        var creado = await propuesta.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var id = creado.GetProperty("id").GetInt32();
        var revision = creado.GetProperty("revision").GetInt32();
        var ruta = "/api/conexiones/" + id;
        Assert.Equal("Pendiente", creado.GetProperty("estado").GetString());
        Assert.DoesNotContain("Origen de revisión", await autor.GetStringAsync("/api/conexiones"));
        Assert.Contains("Origen de revisión", await aprobador.GetStringAsync("/api/conexiones/pendientes"));
        Assert.Equal(HttpStatusCode.Forbidden, (await lector.GetAsync("/api/conexiones/pendientes")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await autor.GetAsync(ruta + "/objetos")).StatusCode);
        object Modelo(string nombre) => new {
            nombre, definicion = new { tablas = new[] { new { nombre = "Datos", origen = new { conexionId = id, esquema = "", nombre = "Consulta" } } } }
        };
        Assert.Equal(HttpStatusCode.BadRequest, (await autor.PostAsJsonAsync("/api/modelos", Modelo("Origen pendiente"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await autor.PutAsJsonAsync(ruta, Datos("SELECT 1 AS Valor"))).StatusCode);
        var primeraEdicion = await adminEdicion.PutAsJsonAsync(ruta, Datos("SELECT 1 AS Valor", revision));
        primeraEdicion.EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict, (await autor.PutAsJsonAsync(ruta, Datos("SELECT 99 AS Valor", revision))).StatusCode);
        revision++;
        using (var scope = _f.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BiContexto>();
            var propuestaGuardada = await db.Conexiones.FindAsync(id);
            Assert.Equal("admin", propuestaGuardada!.PropuestoPor);
            Assert.Equal("admin-edicion", propuestaGuardada.UltimaEdicionPor);
        }
        foreach (var cliente in new[] { autor, lector, adminEdicion })
            Assert.Equal(HttpStatusCode.Forbidden, (await cliente.PostAsJsonAsync(ruta + "/aprobar", new { revision })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await aprobador.PostAsJsonAsync(ruta + "/aprobar", new { revision })).StatusCode);
        Assert.Contains("SELECT 1 AS Valor", await autor.GetStringAsync("/api/conexiones"));
        (await autor.PostAsJsonAsync("/api/modelos", Modelo("Origen aprobado"))).EnsureSuccessStatusCode();

        var respuesta = await autor.PutAsJsonAsync(ruta, Datos("SELECT 2 AS Valor", revision + 1));
        respuesta.EnsureSuccessStatusCode();
        var editada = await respuesta.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        revision = editada.GetProperty("revision").GetInt32();
        Assert.True(editada.GetProperty("tieneVersionAprobada").GetBoolean());
        Assert.Contains("SELECT 2 AS Valor", await aprobador.GetStringAsync("/api/conexiones/pendientes"));
        Assert.Contains("SELECT 1 AS Valor", await autor.GetStringAsync("/api/conexiones"));
        Assert.DoesNotContain("SELECT 2 AS Valor", await lector.GetStringAsync("/api/conexiones"));
        using (var scope = _f.Services.CreateScope())
        {
            var resolvedor = scope.ServiceProvider.GetRequiredService<SolarisBi.Infraestructura.Conexiones.ServicioConexiones>();
            var (_, config) = await resolvedor.ObtenerAsync(id, default);
            Assert.Equal("SELECT 1 AS Valor", config.Param("consulta"));
        }
        Assert.Equal(HttpStatusCode.Conflict, (await aprobador.PostAsJsonAsync(ruta + "/aprobar", new { revision = revision - 1 })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await aprobador.PostAsJsonAsync(ruta + "/rechazar", new { revision, motivo = "" })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await aprobador.PostAsJsonAsync(ruta + "/rechazar", new { revision, motivo = "Revisar proyección" })).StatusCode);
        Assert.Contains("SELECT 1 AS Valor", await autor.GetStringAsync("/api/conexiones"));
        using (var scope = _f.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BiContexto>();
            var evento = await db.Auditoria.SingleAsync(a => a.Usuario == "aprobador-revision" && a.Accion == "Rechazar");
            var decision = System.Text.Json.JsonSerializer.Deserialize<SolarisBi.Aplicacion.Conectores.DecisionRegistrada>(evento.Detalle);
            Assert.NotNull(decision);
            Assert.Equal((id, revision, "Revisar proyección"), (decision.OrigenId, decision.Revision, decision.Motivo));
        }

        (await autor.PutAsJsonAsync(ruta, Datos("SELECT 3 AS Valor", revision + 1))).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.NoContent, (await aprobador.PostAsJsonAsync(ruta + "/aprobar", new { revision = revision + 2 })).StatusCode);
        Assert.Contains("SELECT 3 AS Valor", await autor.GetStringAsync("/api/conexiones"));
        Assert.Equal(HttpStatusCode.NoContent, (await aprobador.PostAsJsonAsync(ruta + "/retirar", new { revision = revision + 3 })).StatusCode);
        Assert.DoesNotContain("Origen de revisión", await autor.GetStringAsync("/api/conexiones"));
        Assert.Equal(HttpStatusCode.BadRequest, (await autor.PostAsJsonAsync("/api/modelos", Modelo("Origen retirado"))).StatusCode);
    }

    [Fact]
    public async Task Probar_solo_usa_el_origen_guardado_aprobado_o_pendiente_del_autor_o_ultimo_editor()
    {
        using var autor = await Admin();
        await CrearUsuario("editor-prueba-origen", RolUsuario.Editor);
        await CrearUsuario("revisor-prueba-origen", RolUsuario.Aprobador);
        await CrearUsuario("tercer-editor-origen", RolUsuario.Editor);
        using var tercero = await Entrar("tercer-editor-origen", "clave-de-prueba-456");
        using var editor = await Entrar("editor-prueba-origen", "clave-de-prueba-456");
        using var revisor = await Entrar("revisor-prueba-origen", "clave-de-prueba-456");
        using var forma = new MultipartFormDataContent
        {
            { new ByteArrayContent("equipo;importe\nNorte;20\n"u8.ToArray()), "archivo", "prueba-origen.csv" }
        };
        var subido = await autor.PostAsync("/api/archivos", forma);
        subido.EnsureSuccessStatusCode();
        var archivo = (await subido.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>()).GetProperty("nombre").GetString();
        object Datos(int? revision = null) => new { nombre = "CSV revisión de prueba", tipo = "Csv", parametros = new { archivo }, revision };
        var respuesta = await autor.PostAsJsonAsync("/api/conexiones", Datos());
        respuesta.EnsureSuccessStatusCode();
        var conexion = await respuesta.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var id = conexion.GetProperty("id").GetInt32();
        var revision = conexion.GetProperty("revision").GetInt32();
        var ruta = "/api/conexiones/" + id;

        async Task<HttpResponseMessage> Probar(HttpClient quien) => await quien.PostAsJsonAsync("/api/conexiones/probar",
            new { id, parametros = new { archivo = "no-existe.csv" } });

        var propia = await Probar(autor);
        propia.EnsureSuccessStatusCode();
        Assert.True((await propia.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>()).GetProperty("ok").GetBoolean());
        Assert.Equal(HttpStatusCode.BadRequest, (await Probar(editor)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await autor.PostAsJsonAsync("/api/conexiones/probar", new { })).StatusCode);

        (await editor.PutAsJsonAsync(ruta, Datos(revision))).EnsureSuccessStatusCode();
        revision++;
        (await Probar(editor)).EnsureSuccessStatusCode();
        (await Probar(autor)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.BadRequest, (await Probar(tercero)).StatusCode);

        (await revisor.PostAsJsonAsync(ruta + "/aprobar", new { revision })).EnsureSuccessStatusCode();
        (await Probar(editor)).EnsureSuccessStatusCode();
        (await autor.PutAsJsonAsync(ruta, Datos(revision + 1))).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.BadRequest, (await Probar(editor)).StatusCode);
        (await revisor.PostAsJsonAsync(ruta + "/rechazar", new { revision = revision + 2, motivo = "Revisar archivo" })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.BadRequest, (await Probar(autor)).StatusCode);
        (await revisor.PostAsJsonAsync(ruta + "/retirar", new { revision = revision + 3 })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.BadRequest, (await Probar(autor)).StatusCode);
    }

    [Fact]
    public async Task BigQuery_se_ofrece_por_API_y_conserva_el_conector_ODBC()
    {
        var c = await Admin();
        var tipos = await c.GetStringAsync("/api/conexiones/tipos");
        Assert.Contains("\"BigQuery\"", tipos);
        Assert.Contains("\"Odbc\"", tipos);
        var datos = new { nombre = "bq api", tipo = "BigQuery", parametros = new { proyecto = "prueba" }, secretos = new { credenciales = """{"type":"service_account","private_key":"dato-ficticio"}""" } };
        var crear = await c.PostAsJsonAsync("/api/conexiones", datos);
        crear.EnsureSuccessStatusCode();
        var contenido = await crear.Content.ReadAsStringAsync();
        Assert.Contains("Pendiente", contenido);
        Assert.DoesNotContain("dato-ficticio", contenido);
    }

    [Fact]
    public async Task Limites_quedan_pendientes_y_el_tope_aprobado_acota_CSV_y_modelo()
    {
        using var admin = await Admin();
        await CrearUsuario("lector-limites", RolUsuario.Lector);
        using var lector = await Entrar("lector-limites", "clave-de-prueba-456");
        using var forma = new MultipartFormDataContent
        {
            { new ByteArrayContent("equipo;importe\nUno;10\nDos;20\nTres;30\n"u8.ToArray()), "archivo", "limites.csv" }
        };
        var subido = await admin.PostAsync("/api/archivos", forma);
        subido.EnsureSuccessStatusCode();
        var archivo = (await subido.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>()).GetProperty("nombre").GetString();
        var cx = await admin.PostAsJsonAsync("/api/conexiones", new { nombre = "CSV topes", tipo = "Csv", parametros = new { archivo } });
        cx.EnsureSuccessStatusCode();
        var propuesta = await cx.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var id = propuesta.GetProperty("id").GetInt32();
        await _f.AprobarOrigenAsync(id);
        var ruta = "/api/conexiones/" + id;
        var objeto = (await admin.GetFromJsonAsync<System.Text.Json.JsonElement>(ruta + "/objetos"))[0].GetProperty("nombre").GetString();
        var revision = propuesta.GetProperty("revision").GetInt32() + 1;
        var limites = new { tiempoSegundos = 10, filasMaximas = 2, bytesMaximos = 10485760 };
        Assert.Equal(HttpStatusCode.Forbidden, (await lector.PutAsJsonAsync(ruta + "/limites", new { revision, limites })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(ruta + "/limites",
            new { revision, limites = new { tiempoSegundos = -2 } })).StatusCode);
        (await admin.PutAsJsonAsync(ruta + "/limites", new { revision, limites })).EnsureSuccessStatusCode();

        var previa = ruta + "/vista-previa?esquema=&nombre=" + Uri.EscapeDataString(objeto!) + "&filas=50";
        Assert.Equal(3, (await admin.GetFromJsonAsync<System.Text.Json.JsonElement>(previa)).GetProperty("filas").GetArrayLength());
        await _f.AprobarOrigenAsync(id);
        var actual = await admin.GetFromJsonAsync<System.Text.Json.JsonElement>(previa);
        Assert.Equal(2, actual.GetProperty("filas").GetArrayLength());
        Assert.True(actual.GetProperty("truncado").GetBoolean());

        var modelo = await admin.PostAsJsonAsync("/api/modelos", new {
            nombre = "Modelo con topes", definicion = new { tablas = new[] { new { nombre = "Datos",
                origen = new { conexionId = id, esquema = "", nombre = objeto } } } }
        });
        modelo.EnsureSuccessStatusCode();
        var mid = (await modelo.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>()).GetProperty("id").GetInt32();
        (await admin.PostAsync($"/api/modelos/{mid}/actualizar", null)).EnsureSuccessStatusCode();
        System.Text.Json.JsonElement estado = default;
        for (var i = 0; i < 100; i++)
        {
            estado = await admin.GetFromJsonAsync<System.Text.Json.JsonElement>($"/api/modelos/{mid}/estado");
            if (estado.GetProperty("actualizacion").GetProperty("estado").GetString() is "ok" or "error") break;
            await Task.Delay(100);
        }
        Assert.Equal("ok", estado.GetProperty("actualizacion").GetProperty("estado").GetString());
        Assert.Equal(2, estado.GetProperty("tablas")[0].GetProperty("filas").GetInt32());
        Assert.True(estado.GetProperty("tablas")[0].GetProperty("truncada").GetBoolean());
    }

    [Fact]
    public async Task Una_conexion_con_instruccion_SQL_solo_se_guarda_si_es_de_lectura()
    {
        var c = await Admin();
        object Datos(string nombre, string consulta) => new
        {
            nombre, tipo = "SqlServer",
            parametros = new { servidor = "srv", baseDatos = "bd", autenticacion = "Windows", consulta },
            secretos = new { },
        };
        var mala = await c.PostAsJsonAsync("/api/conexiones", Datos("consulta mala", "SELECT * INTO copia FROM t"));
        Assert.Equal(HttpStatusCode.BadRequest, mala.StatusCode);
        Assert.Contains("solo puede leer", await mala.Content.ReadAsStringAsync());
        var borra = await c.PostAsJsonAsync("/api/conexiones", Datos("borra", "DELETE FROM t"));
        Assert.Equal(HttpStatusCode.BadRequest, borra.StatusCode);
        Assert.Contains("SELECT o WITH", await borra.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsJsonAsync("/api/conexiones", Datos("dos", "SELECT 1; SELECT 2"))).StatusCode);
        var buena = await c.PostAsJsonAsync("/api/conexiones", Datos("consulta buena", "SELECT 1 AS uno;"));
        Assert.Equal(HttpStatusCode.OK, buena.StatusCode);
        // se guarda sin el «;» final
        Assert.Contains("\"consulta\":\"SELECT 1 AS uno\"", await buena.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Otra_consulta_SQL_copia_la_conexion_con_su_propia_instruccion()
    {
        var c = await Admin();
        var baseCx = await (await c.PostAsJsonAsync("/api/conexiones", new
        {
            nombre = "Base para consultas", tipo = "SqlServer",
            parametros = new { servidor = "srv", baseDatos = "bd", autenticacion = "Windows" }, secretos = new { },
        })).Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var id = baseCx.GetProperty("id").GetInt32();

        await _f.AprobarOrigenAsync(id);
        var r = await c.PostAsJsonAsync($"/api/conexiones/{id}/consulta", new { nombre = "Base · ventas", consulta = "WITH v AS (SELECT 1 AS x) SELECT x FROM v" });
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        var nueva = await r.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var p = nueva.GetProperty("parametros");
        Assert.Equal("srv", p.GetProperty("servidor").GetString());
        Assert.Equal("WITH v AS (SELECT 1 AS x) SELECT x FROM v", p.GetProperty("consulta").GetString());
        Assert.NotEqual(id, nueva.GetProperty("id").GetInt32());

        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsJsonAsync($"/api/conexiones/{id}/consulta", new { nombre = "mala", consulta = "DROP TABLE t" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsJsonAsync($"/api/conexiones/{id}/consulta", new { nombre = "vacía", consulta = "  " })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await c.PostAsJsonAsync("/api/conexiones/999999/consulta", new { nombre = "nada", consulta = "SELECT 1" })).StatusCode);
    }

    [Fact]
    public async Task La_lista_de_DSN_solo_la_ve_quien_edita()
    {
        var admin = await Admin();
        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync("/api/conexiones/dsn")).StatusCode);
        await CrearUsuario("lector2", RolUsuario.Lector);
        var lector = await Entrar("lector2", "clave-de-prueba-456");
        Assert.Equal(HttpStatusCode.Forbidden, (await lector.GetAsync("/api/conexiones/dsn")).StatusCode);
    }

    [Fact]
    public async Task Las_peticiones_que_cambian_datos_exigen_la_cabecera_anticsrf()
    {
        var c = await Admin();                                    // con sesión iniciada…
        var con = await c.PostAsJsonAsync("/api/modelos", new { nombre = "con cabecera" });
        Assert.Equal(HttpStatusCode.OK, con.StatusCode);
        c.DefaultRequestHeaders.Remove("X-Solaris-Csrf");          // …pero sin la cabecera anti-CSRF
        var r = await c.PostAsJsonAsync("/api/modelos", new { nombre = "sin cabecera" });
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Contains("CSRF", await r.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Un_lector_puede_ver_pero_no_crear_ni_cambiar_nada()
    {
        var admin = await Admin();
        await CrearUsuario("lector1", RolUsuario.Lector);
        var c = await Entrar("lector1", "clave-de-prueba-456");

        Assert.Equal(HttpStatusCode.OK, (await c.GetAsync("/api/modelos")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await c.GetAsync("/api/conexiones")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await c.GetAsync("/api/tableros")).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsJsonAsync("/api/modelos", new { nombre = "m1" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsJsonAsync("/api/conexiones", new { nombre = "c1", tipo = "Csv", parametros = new { }, secretos = new { } })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsJsonAsync("/api/conexiones/probar", new { tipo = "Csv", parametros = new { }, secretos = new { } })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsJsonAsync("/api/especificaciones", new { markdown = "# x" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsJsonAsync("/api/tableros", new { nombre = "t" })).StatusCode);
        var modelo = await (await admin.PostAsJsonAsync("/api/modelos", new { nombre = "Modelo de permisos del lector" })).Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var modeloId = modelo.GetProperty("id").GetInt32();
        (await admin.PutAsJsonAsync($"/api/modelos/{modeloId}/accesos", new { cuenta = "lector1", rol = "Lector" })).EnsureSuccessStatusCode();
        var conexion = await (await admin.PostAsJsonAsync("/api/conexiones", new { nombre = "Conexión de permisos del lector", tipo = "Csv", parametros = new { archivo = "permisos.csv" } })).Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var conexionId = conexion.GetProperty("id").GetInt32();
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsync($"/api/modelos/{modeloId}/actualizar", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsJsonAsync($"/api/modelos/{modeloId}/pasos/vista-previa", new { tabla = "t", hastaPaso = 1 })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.DeleteAsync($"/api/modelos/{modeloId}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.DeleteAsync($"/api/conexiones/{conexionId}")).StatusCode);
        var tablero = await (await admin.PostAsJsonAsync("/api/tableros", new { nombre = "Tablero de permisos del lector" })).Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        Assert.Equal(HttpStatusCode.Forbidden, (await c.DeleteAsync($"/api/tableros/{tablero.GetProperty("id").GetInt32()}")).StatusCode);
    }

    [Fact]
    public async Task Un_editor_crea_pero_solo_el_administrador_borra()
    {
        await CrearUsuario("editor1", RolUsuario.Editor);
        var ed = await Entrar("editor1", "clave-de-prueba-456");
        var crear = await ed.PostAsJsonAsync("/api/modelos", new { nombre = "Modelo del editor" });
        Assert.Equal(HttpStatusCode.OK, crear.StatusCode);
        var id = (await crear.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>()).GetProperty("id").GetInt32();

        Assert.Equal(HttpStatusCode.Forbidden, (await ed.DeleteAsync($"/api/modelos/{id}")).StatusCode);
        var admin = await Admin();
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/modelos/{id}")).StatusCode);
    }

    [Fact]
    public async Task Un_lector_no_puede_pedir_el_SQL_generado()
    {
        await CrearUsuario("lector2", RolUsuario.Lector);
        var admin = await Admin();
        var crear = await admin.PostAsJsonAsync("/api/modelos", new { nombre = "Para depurar" });
        var id = (await crear.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>()).GetProperty("id").GetInt32();
        var lector = await Entrar("lector2", "clave-de-prueba-456");
        // El modelo no tiene datos: da 400; lo importante es que depurar=true no lo convierta en 200 con SQL ni en 500
        var r = await lector.PostAsJsonAsync($"/api/modelos/{id}/consulta?depurar=true", new { dimensiones = Array.Empty<string>(), medidas = Array.Empty<object>() });
        Assert.NotEqual(HttpStatusCode.InternalServerError, r.StatusCode);
        Assert.DoesNotContain("WITH", await r.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Tras_cinco_intentos_fallidos_la_cuenta_se_bloquea_aunque_luego_se_acierte()
    {
        await CrearUsuario("bloqueable", RolUsuario.Lector);
        var c = Cliente();
        for (int i = 0; i < 5; i++)
            Assert.Equal(HttpStatusCode.Unauthorized, (await c.PostAsJsonAsync("/api/auth/entrar", new { usuario = "bloqueable", contrasena = "mal" })).StatusCode);
        var r = await c.PostAsJsonAsync("/api/auth/entrar", new { usuario = "bloqueable", contrasena = "clave-de-prueba-456" });
        Assert.Equal(HttpStatusCode.TooManyRequests, r.StatusCode);
    }

    [Fact]
    public async Task Un_usuario_inexistente_y_una_contrasena_mala_dan_el_mismo_mensaje()
    {
        await CrearUsuario("existe1", RolUsuario.Lector);
        var c = Cliente();
        var a = await (await c.PostAsJsonAsync("/api/auth/entrar", new { usuario = "existe1", contrasena = "mal" })).Content.ReadAsStringAsync();
        var b = await (await c.PostAsJsonAsync("/api/auth/entrar", new { usuario = "no-existe-nunca", contrasena = "mal" })).Content.ReadAsStringAsync();
        Assert.Equal(a, b);
    }

    [Fact]
    public async Task Las_cabeceras_de_seguridad_estan_presentes()
    {
        var r = await Cliente().GetAsync("/api/salud");
        Assert.Contains("default-src 'self'", string.Join(";", r.Headers.GetValues("Content-Security-Policy")));
        Assert.Equal("nosniff", r.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("DENY", r.Headers.GetValues("X-Frame-Options").Single());
    }

    [Fact]
    public async Task Una_base_de_datos_de_la_etapa_3_sin_historial_de_migraciones_se_actualiza_sin_perder_datos()
    {
        var carpeta = Path.Combine(Path.GetTempPath(), "sbi-mig-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(carpeta);
        try
        {
            var opciones = new Microsoft.EntityFrameworkCore.DbContextOptionsBuilder<BiContexto>()
                .UseSqlite($"Data Source={Path.Combine(carpeta, "vieja.db")}").Options;
            // Se reproduce una base de la etapa 3 a partir de su migración histórica.
            using (var db = new BiContexto(opciones))
            {
                db.GetService<IMigrator>().Migrate("20261125211626_Inicial");
                db.Database.ExecuteSqlRaw("""
                    DROP TABLE __EFMigrationsHistory;
                    INSERT INTO Usuarios (NombreUsuario, NombreVisible, HashContrasena, Rol, IntentosFallidos, Creado)
                    VALUES ('antiguo', 'Antiguo', 'x', 2, 0, CURRENT_TIMESTAMP);
                    INSERT INTO Conexiones (Nombre, Tipo, ParametrosJson, SecretoCifrado, EsBorrador, Creada)
                    VALUES ('CSV histórico', 6, {0}, '', 0, CURRENT_TIMESTAMP);
                    """, """{"archivo":"historia.csv"}""");
            }
            using (var db = new BiContexto(opciones))
            {
                InicioBaseDatos.Preparar(db);
                Assert.Equal("antiguo", db.Usuarios.Single().NombreUsuario);
                var origen = db.Conexiones.Single();
                Assert.Equal("CSV histórico", origen.Nombre);
                Assert.Equal(EstadoOrigen.Aprobado, origen.Estado);
                Assert.Equal("migracion", origen.AprobadoPor);
                Assert.Equal("historia.csv", origen.Parametros["archivo"]);
                db.Modelos.Add(new ModeloDatos { Nombre = "nuevo" });            // y las tablas nuevas existen
                db.SaveChanges();
            }
            using (var db = new BiContexto(opciones)) { InicioBaseDatos.Preparar(db); Assert.Equal(1, db.Modelos.Count()); } // idempotente
        }
        finally { try { Directory.Delete(carpeta, true); } catch { /* temporal */ } }
    }
}
