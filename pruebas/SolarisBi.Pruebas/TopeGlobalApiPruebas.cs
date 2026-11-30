using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Xunit;

namespace SolarisBi.Pruebas;

public sealed class FabricaConTopeGlobal : FabricaApi
{
    protected override void ConfigureWebHost(IWebHostBuilder b)
    {
        base.ConfigureWebHost(b);
        b.UseSetting("Conexiones:TopeTiempoSegundos", "30");
        b.UseSetting("Conexiones:TopeFilas", "1");
        b.UseSetting("Conexiones:TopeBytes", "20971520");
    }
}

[Collection("Api")]
public sealed class TopeGlobalApiPruebas(FabricaConTopeGlobal fabrica) : IClassFixture<FabricaConTopeGlobal>
{
    [Fact]
    public async Task El_tope_configurado_rechaza_la_propuesta_y_acota_una_conexion_aprobada()
    {
        using var c = fabrica.CreateClient();
        c.DefaultRequestHeaders.Add("X-Solaris-Csrf", "1");
        (await c.PostAsJsonAsync("/api/auth/inicializar",
            new { usuario = "admin-topes", nombre = "Administrador técnico", contrasena = "clave-ficticia-67890" })).EnsureSuccessStatusCode();
        using var forma = new MultipartFormDataContent
        {
            { new ByteArrayContent("equipo;importe\nUno;10\nDos;20\nTres;30\n"u8.ToArray()), "archivo", "tope.csv" }
        };
        var carga = await c.PostAsync("/api/archivos", forma);
        carga.EnsureSuccessStatusCode();
        var archivo = (await carga.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("nombre").GetString();
        var registro = await c.PostAsJsonAsync("/api/conexiones", new { nombre = "CSV global", tipo = "Csv", parametros = new { archivo } });
        registro.EnsureSuccessStatusCode();
        var conexion = await registro.Content.ReadFromJsonAsync<JsonElement>();
        var id = conexion.GetProperty("id").GetInt32();
        var revision = conexion.GetProperty("revision").GetInt32();
        var ruta = "/api/conexiones/" + id;
        var excedida = await c.PutAsJsonAsync(ruta + "/limites", new
        {
            revision, limites = new { tiempoSegundos = 30, filasMaximas = 2, bytesMaximos = 20971520 }
        });
        Assert.Equal(HttpStatusCode.BadRequest, excedida.StatusCode);
        Assert.Contains("tope global", await excedida.Content.ReadAsStringAsync());

        await fabrica.AprobarOrigenAsync(id);
        var objeto = (await c.GetFromJsonAsync<JsonElement>(ruta + "/objetos"))[0].GetProperty("nombre").GetString()!;
        var previa = await c.GetFromJsonAsync<JsonElement>(ruta + "/vista-previa?esquema=&nombre=" + Uri.EscapeDataString(objeto) + "&filas=10");
        Assert.Equal(1, previa.GetProperty("filas").GetArrayLength());
        Assert.True(previa.GetProperty("truncado").GetBoolean());
    }
}
