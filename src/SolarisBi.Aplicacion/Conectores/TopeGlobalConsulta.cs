namespace SolarisBi.Aplicacion.Conectores;

public sealed record TopeGlobalConsulta(int TiempoSegundos = 3600, int Filas = 5_000_000, long Bytes = 1_099_511_627_776)
{
    public LimitesConsulta Aplicar(LimitesConsulta solicitado) => solicitado with
    {
        TiempoSegundos = Math.Min(TiempoSegundos, solicitado.TiempoSegundos),
        FilasMaximas = Math.Min(Filas, solicitado.FilasMaximas),
        BytesMaximos = Math.Min(Bytes, solicitado.BytesMaximos)
    };

    public bool Excede(LimitesConsulta solicitado) => Aplicar(solicitado) != solicitado;

    public string? Validar() => new LimitesConsulta(TiempoSegundos, Filas, Bytes).Validar();

    public string Mensaje => $"El tope global es de {TiempoSegundos:N0} segundos, {Filas:N0} filas y {Bytes:N0} bytes.";
}
