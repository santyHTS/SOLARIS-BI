namespace SolarisBi.Infraestructura.Motor;

public record ColumnaCatalogo(string Nombre, string Tipo);

public class EstadoTabla
{
    public string Nombre { get; set; } = "";
    public long Filas { get; set; }
    public bool Truncada { get; set; }
    public long Milisegundos { get; set; }
    public List<ColumnaCatalogo> Columnas { get; set; } = new();
    public List<string> Avisos { get; set; } = new();
}

public class EstadoRelacion
{
    public bool Valida { get; set; } = true;
    public string Mensaje { get; set; } = "";
    /// <summary>Filas del lado «muchos» cuyo valor no existe en el lado «uno» (informativo).</summary>
    public long Huerfanas { get; set; }
}

/// <summary>Lo que hay cargado de un modelo en memoria: el esquema vigente, el catálogo y la validez de las relaciones.</summary>
public class EstadoModelo
{
    public int ModeloId { get; set; }
    public int EspacioId { get; set; } = SolarisBi.Dominio.Espacio.General;
    public IReadOnlyList<int> Origenes { get; set; } = [];
    public string Esquema { get; set; } = "";
    public int Generacion { get; set; }
    public DateTime Cargado { get; set; }
    public Dictionary<string, EstadoTabla> Tablas { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    /// <summary>Misma posición que DefinicionModelo.Relaciones.</summary>
    public List<EstadoRelacion> Relaciones { get; set; } = new();
}
