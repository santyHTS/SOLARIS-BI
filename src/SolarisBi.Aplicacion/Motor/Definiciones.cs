using SolarisBi.Aplicacion.Conectores;

namespace SolarisBi.Aplicacion.Motor;

// ---------- Modelo ----------

public class OrigenTabla
{
    public int ConexionId { get; set; }
    public string Esquema { get; set; } = "";
    public string Nombre { get; set; } = "";
}

public class OrigenCalendario
{
    /// <summary>Tabla del modelo y columna de fecha de las que se toma el rango (mínimo y máximo).</summary>
    public string Tabla { get; set; } = "";
    public string Columna { get; set; } = "";
}

public class ReglaCondicional
{
    public string Columna { get; set; } = "";
    public string Operador { get; set; } = "=";
    public string Valor { get; set; } = "";
    public string Resultado { get; set; } = "";
}

public class Agregacion
{
    public string Columna { get; set; } = "";
    /// <summary>suma, promedio, min, max, contar, contarDistinto, contarFilas</summary>
    public string Funcion { get; set; } = "suma";
    public string Alias { get; set; } = "";
}

public class ClaveUnion
{
    public string Izquierda { get; set; } = "";
    public string Derecha { get; set; } = "";
}

/// <summary>Un paso de transformación (al estilo de Power Query). Solo se usan los campos que corresponden al tipo.</summary>
public class Paso
{
    /// <summary>seleccionar, quitar, renombrar, tipo, filtrar, ordenar, duplicados, reemplazar, dividir, calculada, condicional, agrupar, combinar, anexar</summary>
    public string Tipo { get; set; } = "";
    public List<string>? Columnas { get; set; }
    public string? Columna { get; set; }
    public string? Nombre { get; set; }
    public string? Operador { get; set; }
    public string? Valor { get; set; }
    public List<string>? Valores { get; set; }
    public bool Descendente { get; set; }
    public string? Buscar { get; set; }
    public string? Por { get; set; }
    public string? Separador { get; set; }
    public List<string>? NuevasColumnas { get; set; }
    public string? Expresion { get; set; }
    public List<ReglaCondicional>? Reglas { get; set; }
    public string? Sino { get; set; }
    public List<string>? Agrupar { get; set; }
    public List<Agregacion>? Agregaciones { get; set; }
    public string? Tabla { get; set; }
    /// <summary>izquierda, interna, derecha, completa</summary>
    public string? TipoUnion { get; set; }
    public List<ClaveUnion>? Claves { get; set; }
    /// <summary>texto, entero, decimal, fecha, fechahora, booleano</summary>
    public string? TipoDato { get; set; }
    /// <summary>Para tipo=decimal: «,» si el texto usa coma decimal.</summary>
    public string? SeparadorDecimal { get; set; }
}

/// <summary>Dónde está la tabla en el diagrama de relaciones, en píxeles. Solo es visual.</summary>
public class PosicionDiagrama
{
    public int X { get; set; }
    public int Y { get; set; }
}

/// <summary>
/// Tabla que se construye con otras dos tablas del modelo ya cargadas, sin leer ningún origen: una combinación por columnas
/// clave (interna, izquierda, derecha, completa) o la unión de sus filas (anexar). Las tablas de origen no cambian.
/// </summary>
public class UnificacionTablas
{
    /// <summary>interna, izquierda, derecha, completa o anexar.</summary>
    public string Tipo { get; set; } = "izquierda";
    public string Principal { get; set; } = "";
    public string Secundaria { get; set; } = "";
    /// <summary>Columnas por las que se combinan (no se usan al anexar).</summary>
    public List<ClaveUnion> Claves { get; set; } = new();
    /// <summary>Columnas del resultado que se conservan, con su nombre final. Vacío o null: todas.</summary>
    public List<string>? Columnas { get; set; }
    /// <summary>Cuándo se creó (informativo, para la trazabilidad).</summary>
    public DateTime? Creada { get; set; }
}

/// <summary>Un cambio de nombre hecho en el editor; al guardar se aplica también a los datos que ya están en memoria.</summary>
public class RenombreModelo
{
    /// <summary>tabla o columna.</summary>
    public string Tipo { get; set; } = "";
    /// <summary>Para una columna: la tabla, con el nombre que tenía en ese momento.</summary>
    public string Tabla { get; set; } = "";
    public string De { get; set; } = "";
    public string A { get; set; } = "";
}

public class TablaModelo
{
    public string Nombre { get; set; } = "";
    public OrigenTabla? Origen { get; set; }
    public OrigenCalendario? Calendario { get; set; }
    public UnificacionTablas? Unificacion { get; set; }
    public List<Paso> Pasos { get; set; } = new();
    public PosicionDiagrama? Posicion { get; set; }
    public string? Descripcion { get; set; }
    /// <summary>Descripción de cada columna, por su nombre en el modelo.</summary>
    public Dictionary<string, string>? DescripcionColumnas { get; set; }

    public ObjetoDatos ObjetoDeLectura(int pasosAplicados = int.MaxValue)
    {
        var origen = Origen ?? throw new InvalidOperationException("La tabla no tiene un origen.");
        // Solo una selección inicial se puede anticipar sin quitar entradas a otra transformación.
        var seleccion = pasosAplicados > 0 && Pasos.FirstOrDefault() is { Tipo: "seleccionar", Columnas.Count: > 0 } paso
            ? paso.Columnas : null;
        return new(origen.Esquema, origen.Nombre, "") { ColumnasSolicitadas = seleccion };
    }
}

public class Relacion
{
    public string DesdeTabla { get; set; } = "";   // lado «muchos»
    public string DesdeColumna { get; set; } = "";
    public string HaciaTabla { get; set; } = "";   // lado «uno»
    public string HaciaColumna { get; set; } = "";
    /// <summary>
    /// muchos-uno (por defecto), uno-uno o muchos-muchos. Una relación muchos-muchos se guarda y se valida, pero las
    /// consultas no la recorren (duplicaría los totales): para filtrar con ella hace falta una tabla puente o una unificación.
    /// </summary>
    public string Cardinalidad { get; set; } = "muchos-uno";
    /// <summary>simple (el filtro va del lado «uno» al «muchos») o doble.</summary>
    public string Direccion { get; set; } = "simple";
    public bool Activa { get; set; } = true;
}

public class Medida
{
    public string Nombre { get; set; } = "";
    public string Expresion { get; set; } = "";
    /// <summary>numero, entero, porcentaje, moneda</summary>
    public string Formato { get; set; } = "numero";
    public string? Carpeta { get; set; }
    public string? Descripcion { get; set; }
}

public class Jerarquia
{
    public string Nombre { get; set; } = "";
    /// <summary>Niveles de mayor a menor, como «Tabla[Columna]».</summary>
    public List<string> Niveles { get; set; } = new();
}

/// <summary>
/// Parámetro numérico («qué pasaría si»): un valor que se elige en el informe con un deslizador, entre Minimo y Maximo.
/// Las medidas lo usan como [Nombre], igual que a otra medida, y también como valor de una condición.
/// </summary>
public class Parametro
{
    public string Nombre { get; set; } = "";
    public double Minimo { get; set; }
    public double Maximo { get; set; } = 100;
    public double Paso { get; set; } = 1;
    /// <summary>El valor con el que empieza el informe.</summary>
    public double Valor { get; set; }
    /// <summary>numero, entero, porcentaje, moneda (porcentaje: 0,9 es 90 %).</summary>
    public string Formato { get; set; } = "numero";
}

public class DefinicionModelo
{
    public List<TablaModelo> Tablas { get; set; } = new();
    public List<Relacion> Relaciones { get; set; } = new();
    public List<Medida> Medidas { get; set; } = new();
    public List<Jerarquia> Jerarquias { get; set; } = new();
    public List<Parametro> Parametros { get; set; } = new();
}

// ---------- Consultas ----------

public class FiltroConsulta
{
    /// <summary>«Tabla[Columna]»</summary>
    public string Campo { get; set; } = "";
    /// <summary>en, =, &lt;&gt;, &gt;, &gt;=, &lt;, &lt;=, entre, contiene, empiezaCon, vacio, noVacio</summary>
    public string Operador { get; set; } = "en";
    public List<string> Valores { get; set; } = new();
}

public class OrdenConsulta
{
    /// <summary>«Tabla[Columna]» o el nombre de una medida.</summary>
    public string Campo { get; set; } = "";
    public bool Descendente { get; set; }
}

public class MedidaConsulta
{
    /// <summary>Nombre de una medida del modelo…</summary>
    public string? Medida { get; set; }
    /// <summary>…o una expresión propia (medida rápida), con el nombre a mostrar.</summary>
    public string? Expresion { get; set; }
    public string? Alias { get; set; }
}

public class CalculoRapido
{
    /// <summary>Nombre o alias de la medida sobre la que se calcula.</summary>
    public string Medida { get; set; } = "";
    /// <summary>porcentajeTotal, acumulado, variacion, variacionPorcentual, mediaMovil, ranking</summary>
    public string Tipo { get; set; } = "";
    public int Ventana { get; set; } = 3;
    public string? Alias { get; set; }
}

public class ConsultaModelo
{
    public List<string> Dimensiones { get; set; } = new();
    public List<MedidaConsulta> Medidas { get; set; } = new();
    public List<FiltroConsulta> Filtros { get; set; } = new();
    public List<OrdenConsulta> Orden { get; set; } = new();
    public List<CalculoRapido> CalculosRapidos { get; set; } = new();
    public int Limite { get; set; } = 1000;
    /// <summary>Añade una fila con el total general (se vuelve a calcular, no se suma: correcto para medidas no aditivas).</summary>
    public bool TotalGeneral { get; set; }
    /// <summary>Valor elegido en el informe para cada parámetro; los que falten toman su valor inicial.</summary>
    public Dictionary<string, double>? Parametros { get; set; }
}

public record ColumnaResultado(string Nombre, string Tipo, string Rol);

public class ResultadoConsulta
{
    public List<ColumnaResultado> Columnas { get; set; } = new();
    public List<object?[]> Filas { get; set; } = new();
    public bool Truncado { get; set; }
    public object?[]? Total { get; set; }
    public long Milisegundos { get; set; }
    public bool DeCache { get; set; }
    /// <summary>Solo si el administrador lo pide: el SQL generado.</summary>
    public string? Sql { get; set; }
}

public class ErrorModelo : Exception
{
    public int? Posicion { get; }
    public ErrorModelo(string mensaje, int? posicion = null) : base(mensaje) { Posicion = posicion; }
}
