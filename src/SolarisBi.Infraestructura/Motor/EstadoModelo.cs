namespace SolarisBi.Infraestructura.Motor;

public record ColumnaCatalogo(string Nombre, string Tipo);

public class EstadoTabla
{
    public string Nombre { get; set; } = "";
    /// <summary>Si es una tabla unificada: de qué tabla sale cada columna («Tabla[Columna]», o las dos al anexar).</summary>
    public Dictionary<string, string>? Procedencia { get; set; }
    public long Filas { get; set; }
    public bool Truncada { get; set; }
    public long Milisegundos { get; set; }
    public List<ColumnaCatalogo> Columnas { get; set; } = new();
    public List<string> Avisos { get; set; } = new();
}

public class EstadoRelacion
{
    /// <summary>Qué relación se validó (columnas y cardinalidad de ese momento), para no aplicarlo a otra que ocupe su sitio.</summary>
    public SolarisBi.Aplicacion.Motor.Relacion Relacion { get; set; } = new();
    public string Clave => ClaveDe(Relacion);
    public static string ClaveDe(SolarisBi.Aplicacion.Motor.Relacion r) =>
        $"{r.DesdeTabla}[{r.DesdeColumna}]→{r.HaciaTabla}[{r.HaciaColumna}]|{r.Cardinalidad}".ToLowerInvariant();
    public bool Valida { get; set; } = true;
    public string Mensaje { get; set; } = "";
    /// <summary>Filas del lado «muchos» cuyo valor no existe en el lado «uno» (informativo).</summary>
    public long Huerfanas { get; set; }
    /// <summary>ok, aviso (válida pero hay que revisarla) o error.</summary>
    public string Nivel { get; set; } = "ok";
    /// <summary>Cardinalidad que se ve en los datos cargados: uno-uno, muchos-uno, uno-muchos, muchos-muchos o indeterminada.</summary>
    public string Observada { get; set; } = "indeterminada";
    /// <summary>Apariciones repetidas (filas con un valor que ya salió antes) en cada columna, sin contar los vacíos.</summary>
    public long DuplicadosDesde { get; set; }
    public long DuplicadosHacia { get; set; }
    public long NulosDesde { get; set; }
    public long NulosHacia { get; set; }
    /// <summary>Filas del lado «uno» cuyo valor no aparece en el lado «muchos» (informativo).</summary>
    public long HuerfanasHacia { get; set; }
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
    /// <summary>Misma posición que DefinicionModelo.Relaciones en el momento de la carga.</summary>
    public List<EstadoRelacion> Relaciones { get; set; } = new();

    /// <summary>La validación de esa relación en la última carga, o null si la relación es nueva o cambió desde entonces.</summary>
    public EstadoRelacion? RelacionDe(SolarisBi.Aplicacion.Motor.Relacion r)
    {
        var clave = EstadoRelacion.ClaveDe(r);
        return Relaciones.FirstOrDefault(e => e.Clave == clave);
    }
}
