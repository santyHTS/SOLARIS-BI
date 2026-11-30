namespace SolarisBi.Dominio;

public enum RolUsuario { Administrador = 0, Editor = 1, Lector = 2, Aprobador = 3 }

public enum TipoConexion
{
    SqlServer, MySql, PostgreSql, BigQuery, MongoDb, Excel, Csv, Odbc
}

public class Usuario
{
    public int Id { get; set; }
    public string NombreUsuario { get; set; } = "";
    public string NombreVisible { get; set; } = "";
    public string HashContrasena { get; set; } = "";
    public RolUsuario Rol { get; set; } = RolUsuario.Lector;
    public int IntentosFallidos { get; set; }
    public DateTime? BloqueadoHasta { get; set; }
    public DateTime Creado { get; set; } = DateTime.UtcNow;
}

/// <summary>Conexión a una fuente. Los secretos nunca se guardan aquí: solo su referencia cifrada.</summary>
public partial class Conexion : IRecursoEspacio
{
    public int EspacioId { get; set; } = Espacio.General;
    public int Id { get; set; }
    public string Nombre { get; set; } = "";
    public TipoConexion Tipo { get; set; }
    /// <summary>Parámetros no secretos del conector.</summary>
    public IReadOnlyDictionary<string, string> Parametros { get; set; } = new Dictionary<string, string>();
    /// <summary>Secretos (contraseña, cadena completa) cifrados con Data Protection.</summary>
    public string SecretoCifrado { get; set; } = "";
    public DateTime Creada { get; set; } = DateTime.UtcNow;
    public int? CreadaPorId { get; set; }
}

public class DocumentoEspecificacion
{
    public int Id { get; set; }
    public string Titulo { get; set; } = "";
    /// <summary>Markdown original con los secretos detectados ya tachados.</summary>
    public string MarkdownSaneado { get; set; } = "";
    public string AnalisisJson { get; set; } = "{}";
    public DateTime Importada { get; set; } = DateTime.UtcNow;
    public int? ImportadaPorId { get; set; }
}

public class Tablero : IRecursoEspacio
{
    public int EspacioId { get; set; } = Espacio.General;
    public int Id { get; set; }
    public string Nombre { get; set; } = "";
    /// <summary>Páginas y visuales en JSON: sin datos ni credenciales.</summary>
    public string DefinicionJson { get; set; } = "{\"paginas\":[{\"nombre\":\"Página 1\",\"visuales\":[]}]}";
    public int Version { get; set; } = 1;
    public DateTime Actualizado { get; set; } = DateTime.UtcNow;
    public int? PropietarioId { get; set; }
}

/// <summary>Un modelo de datos: tablas con sus pasos, relaciones y medidas. La definición no lleva datos ni credenciales.</summary>
public class ModeloDatos : IRecursoEspacio
{
    public int EspacioId { get; set; } = Espacio.General;
    public int Id { get; set; }
    public string Nombre { get; set; } = "";
    public string DefinicionJson { get; set; } = "{\"tablas\":[],\"relaciones\":[],\"medidas\":[],\"jerarquias\":[]}";
    /// <summary>Sube en cada cambio: sirve para detectar que otra persona editó a la vez.</summary>
    public int Version { get; set; } = 1;
    /// <summary>0 = solo manual. Si no, cada cuántos minutos se actualiza sola.</summary>
    public int IntervaloMinutos { get; set; }
    public DateTime Creado { get; set; } = DateTime.UtcNow;
    public DateTime Actualizado { get; set; } = DateTime.UtcNow;
    public int? PropietarioId { get; set; }
    public DateTime? UltimaActualizacion { get; set; }
    /// <summary>nunca, ok o error</summary>
    public string UltimoEstado { get; set; } = "nunca";
    public string UltimoMensaje { get; set; } = "";
}

/// <summary>Un área del portal (una marca o un equipo). Agrupa módulos.</summary>
public class Area
{
    public int Id { get; set; }
    public string Nombre { get; set; } = "";
    public string Lema { get; set; } = "";
    public string EtiquetasJson { get; set; } = "[]";
    /// <summary>Nombre del archivo del logo en la carpeta de logos; vacío si no hay.</summary>
    public string Logo { get; set; } = "";
    public int Orden { get; set; }
}

/// <summary>Cómo se presenta un modelo dentro de un área. Un modelo está como mucho en un área.</summary>
public class Modulo
{
    public int Id { get; set; }
    public int ModeloId { get; set; }
    public int AreaId { get; set; }
    /// <summary>Etiqueta de la esquina: «Voz», «Informe»…</summary>
    public string Tipo { get; set; } = "Informe";
    public string Descripcion { get; set; } = "";
    public string Icono { get; set; } = "grafico";
    /// <summary>De dónde salen sus datos, en palabras.</summary>
    public string Origen { get; set; } = "";
}

/// <summary>Páginas y visuales de un modelo (un informe por modelo). Solo configuración: sin datos ni credenciales.</summary>
public class InformeModelo : IRecursoEspacio
{
    public int EspacioId { get; set; } = Espacio.General;
    public int Id { get; set; }
    public int ModeloId { get; set; }
    public string DefinicionJson { get; set; } = "{\"paginas\":[]}";
    /// <summary>Sube en cada guardado: sirve para no pisar los cambios de otra persona.</summary>
    public int Version { get; set; } = 1;
    public DateTime Actualizado { get; set; } = DateTime.UtcNow;
}

public class RegistroActualizacion
{
    public int Id { get; set; }
    public int ModeloId { get; set; }
    public DateTime Inicio { get; set; } = DateTime.UtcNow;
    public DateTime? Fin { get; set; }
    /// <summary>en curso, ok o error</summary>
    public string Estado { get; set; } = "en curso";
    public string Mensaje { get; set; } = "";
    public long Filas { get; set; }
    /// <summary>manual, programada o arranque</summary>
    public string Origen { get; set; } = "manual";
    public string Usuario { get; set; } = "";
}

public class RegistroAuditoria
{
    public int Id { get; set; }
    public DateTime Fecha { get; set; } = DateTime.UtcNow;
    public string Usuario { get; set; } = "";
    public string Accion { get; set; } = "";
    public string Detalle { get; set; } = "";
}

