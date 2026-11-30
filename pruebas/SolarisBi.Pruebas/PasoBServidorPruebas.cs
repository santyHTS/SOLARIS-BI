using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using SolarisBi.Infraestructura.Persistencia;
using Xunit;

namespace SolarisBi.Pruebas;

[Collection("Api")]
public sealed class PasoBServidorPruebas
{
    [Fact]
    public void El_servidor_de_produccion_no_arranca_sin_lista()
    {
        using var fabrica = new FabricaApi();
        const string variable = "SOLARIS_BI_Conexiones__ServidoresPermitidos__0";
        var anterior = Environment.GetEnvironmentVariable(variable);
        Environment.SetEnvironmentVariable(variable, " ");
        try
        {
            var error = Assert.ThrowsAny<Exception>(() => fabrica.CreateClient());
            Assert.Contains("Conexiones:ServidoresPermitidos", error.ToString());
        }
        finally { Environment.SetEnvironmentVariable(variable, anterior); }
    }

    [Fact]
    public async Task El_secreto_no_sale_por_la_api_la_auditoria_o_el_registro()
    {
        const string secreto = "marcador-sintetico-no-publicable-123";
        using var fabrica = new FabricaRegistro();
        using var c = fabrica.CreateClient();
        c.DefaultRequestHeaders.Add("X-Solaris-Csrf", "1");
        (await c.PostAsJsonAsync("/api/auth/inicializar", new
            { usuario = "gestion-prueba", contrasena = "clave-local-sintetica-123" })).EnsureSuccessStatusCode();
        var respuesta = await c.PostAsJsonAsync("/api/conexiones", new
        {
            nombre = "Origen ficticio con secreto", tipo = "SqlServer",
            parametros = new { servidor = "fuera-de-lista.example", baseDatos = "pruebas" },
            secretos = new { contrasena = secreto }
        });
        respuesta.EnsureSuccessStatusCode();
        var cuerpo = await respuesta.Content.ReadAsStringAsync();
        Assert.DoesNotContain(secreto, cuerpo);
        using var json = System.Text.Json.JsonDocument.Parse(cuerpo);
        var id = json.RootElement.GetProperty("id").GetInt32();
        var prueba = await c.PostAsJsonAsync("/api/conexiones/probar", new { id });
        Assert.Equal(HttpStatusCode.BadRequest, prueba.StatusCode);
        Assert.DoesNotContain(secreto, await prueba.Content.ReadAsStringAsync());
        Assert.DoesNotContain(secreto, await c.GetStringAsync("/api/conexiones?gestion=true"));
        using var alcance = fabrica.Services.CreateScope();
        var db = alcance.ServiceProvider.GetRequiredService<BiContexto>();
        Assert.DoesNotContain(db.Auditoria.AsEnumerable(), evento => evento.Detalle.Contains(secreto));
        Assert.DoesNotContain(fabrica.Registro.Mensajes, mensaje => mensaje.Contains(secreto));
        Assert.NotEmpty(fabrica.Registro.Mensajes);
    }

    private sealed class FabricaRegistro : FabricaApi
    {
        public RegistroPruebas Registro { get; } = new();
        protected override void ConfigureWebHost(IWebHostBuilder b)
        {
            base.ConfigureWebHost(b);
            b.ConfigureLogging(l => l.AddProvider(Registro));
        }
    }

    private sealed class RegistroPruebas : ILoggerProvider
    {
        public ConcurrentQueue<string> Mensajes { get; } = new();
        public ILogger CreateLogger(string categoryName) => new Registrador(Mensajes);
        public void Dispose() { }

        private sealed class Registrador(ConcurrentQueue<string> mensajes) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
                Func<TState, Exception?, string> formatter) => mensajes.Enqueue(formatter(state, exception) + exception?.Message);
        }
    }
}
