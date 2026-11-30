using System.Collections.Concurrent;
using SolarisBi.Aplicacion.Conectores;

namespace SolarisBi.Infraestructura.Conectores;

public sealed class ColaCargasOrigen(int maximoGlobal, int maximoPorConexion) : IColaCargasOrigen
{
    private readonly SemaphoreSlim _global = new(maximoGlobal, maximoGlobal);
    private readonly ConcurrentDictionary<int, SemaphoreSlim> _conexiones = new();

    public async Task<IDisposable> EntrarAsync(int conexion, CancellationToken ct)
    {
        var local = _conexiones.GetOrAdd(conexion, _ => new(maximoPorConexion, maximoPorConexion));
        await local.WaitAsync(ct);
        try { await _global.WaitAsync(ct); }
        catch { local.Release(); throw; }
        return new Reserva(_global, local);
    }

    private sealed class Reserva(SemaphoreSlim global, SemaphoreSlim local) : IDisposable
    {
        private int _liberada;
        public void Dispose()
        {
            if (Interlocked.Exchange(ref _liberada, 1) != 0) return;
            global.Release();
            local.Release();
        }
    }
}
