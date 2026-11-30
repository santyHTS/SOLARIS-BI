namespace SolarisBi.Aplicacion.Conectores;

public interface IColaCargasOrigen
{
    Task<IDisposable> EntrarAsync(int conexion, CancellationToken ct);
}
