using System.Runtime.CompilerServices;
using SolarisBi.Aplicacion.Conectores;

namespace SolarisBi.Infraestructura.Conectores;

public static class TiempoOrigen
{
    public static async Task<T> EjecutarAsync<T>(int segundos, CancellationToken ct, Func<CancellationToken, Task<T>> accion)
    {
        using var limite = CancellationTokenSource.CreateLinkedTokenSource(ct);
        limite.CancelAfter(TimeSpan.FromSeconds(segundos));
        try
        {
            var resultado = await accion(limite.Token);
            limite.Token.ThrowIfCancellationRequested();
            return resultado;
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested && limite.IsCancellationRequested)
        {
            throw Agotado(segundos);
        }
    }

    public static async Task<LecturaTabla> LeerAsync(IConector conector, ConfiguracionConexion config,
        ObjetoDatos objeto, int filas, CancellationToken ct)
    {
        var reserva = await config.ReservarCargaAsync(ct);
        var segundos = config.Limites.TiempoSegundos;
        var limite = CancellationTokenSource.CreateLinkedTokenSource(ct);
        limite.CancelAfter(TimeSpan.FromSeconds(segundos));
        LecturaTabla lectura;
        try { lectura = await conector.LeerAsync(config, objeto, filas, limite.Token); }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested && limite.IsCancellationRequested)
        { reserva?.Dispose(); limite.Dispose(); throw Agotado(segundos); }
        catch { reserva?.Dispose(); limite.Dispose(); throw; }

        async IAsyncEnumerable<object?[]> Filas([EnumeratorCancellation] CancellationToken iteracion = default)
        {
            using var combinado = CancellationTokenSource.CreateLinkedTokenSource(limite.Token, iteracion);
            await using var enumerador = lectura.Filas.GetAsyncEnumerator(combinado.Token);
            for (int entregadas = 0; entregadas <= filas; entregadas++)
            {
                bool hayFila;
                try
                {
                    combinado.Token.ThrowIfCancellationRequested();
                    hayFila = await enumerador.MoveNextAsync();
                    combinado.Token.ThrowIfCancellationRequested();
                }
                catch (OperationCanceledException) when (!ct.IsCancellationRequested && !iteracion.IsCancellationRequested
                                                         && limite.IsCancellationRequested)
                { throw Agotado(segundos); }
                if (!hayFila) yield break;
                yield return enumerador.Current;
            }
        }

        return new LecturaTabla(lectura.Columnas, Filas(), async () =>
        {
            try { await lectura.DisposeAsync(); }
            finally { limite.Dispose(); reserva?.Dispose(); }
        });
    }

    private static TimeoutException Agotado(int segundos) => new($"La consulta superó el límite de {segundos} {(segundos == 1 ? "segundo" : "segundos")}.");
}
