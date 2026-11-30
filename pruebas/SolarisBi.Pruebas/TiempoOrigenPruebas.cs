using System.Runtime.CompilerServices;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Conectores;
using Xunit;

namespace SolarisBi.Pruebas;

public sealed class TiempoOrigenPruebas
{
    [Fact]
    public async Task El_tiempo_agotado_durante_el_flujo_libera_el_origen()
    {
        var conector = new ConectorDePrueba();
        var parametros = new Dictionary<string, string>();
        new LimitesConsulta(TiempoSegundos: 1).Aplicar(parametros);
        var config = new ConfiguracionConexion(TipoConexion.Csv, parametros, new Dictionary<string, string>(), "");
        await using (var lectura = await TiempoOrigen.LeerAsync(conector, config, new("", "datos", "tabla"), 100, default))
        await using (var cursor = lectura.Filas.GetAsyncEnumerator())
        {
            var r = await Assert.ThrowsAsync<TimeoutException>(async () => { await cursor.MoveNextAsync(); });
            Assert.Contains("1 segundo", r.Message);
        }
        Assert.True(conector.Liberado);
    }

    private sealed class ConectorDePrueba : IConector
    {
        public bool Liberado { get; private set; }
        public TipoConexion Tipo => TipoConexion.Csv;
        public string Nombre => "Flujo de prueba";
        public string? Limitaciones => null;
        public IReadOnlyList<CampoConfiguracion> Campos => [];

        public Task<LecturaTabla> LeerAsync(ConfiguracionConexion c, ObjetoDatos objeto, int maxFilas, CancellationToken ct) =>
            Task.FromResult(new LecturaTabla([new("datos", typeof(int))], Filas(ct), () =>
            {
                Liberado = true;
                return ValueTask.CompletedTask;
            }));

        private static async IAsyncEnumerable<object?[]> Filas([EnumeratorCancellation] CancellationToken ct)
        {
            await Task.Delay(Timeout.InfiniteTimeSpan, ct);
            yield return [1];
        }

        public Task<ResultadoPrueba> ProbarAsync(ConfiguracionConexion c, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<ObjetoDatos>> ListarAsync(ConfiguracionConexion c, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<ColumnaInfo>> ColumnasAsync(ConfiguracionConexion c, ObjetoDatos o, CancellationToken ct) => throw new NotSupportedException();
        public Task<VistaPrevia> VistaPreviaAsync(ConfiguracionConexion c, ObjetoDatos o, int filas, CancellationToken ct) => throw new NotSupportedException();
    }
}
