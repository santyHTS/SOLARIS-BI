namespace SolarisBi.Infraestructura.Motor.Expresiones;

/// <summary>
/// Las fórmulas se escriben en español: <c>suma(Ventas[Importe]) / suma(Metas[Meta])</c>. Cada función en español equivale a una
/// interna (los nombres de DAX, que se siguen admitiendo para no romper las medidas de antes). Aquí está la equivalencia y el nombre
/// en español que se enseña en los mensajes. Mayúsculas y tildes dan igual: SUMA, suma y Mínimo valen.
/// </summary>
public static class FuncionesEspanol
{
    /// <summary>Español → interna. La primera de cada interna es la que se enseña.</summary>
    static readonly (string Es, string Motor)[] Pares =
    {
        ("SUMA", "SUM"), ("PROMEDIO", "AVERAGE"), ("MINIMO", "MIN"), ("MAXIMO", "MAX"), ("CONTAR", "COUNT"),
        ("DISTINTOS", "DISTINCTCOUNT"), ("CONTAR_DISTINTOS", "DISTINCTCOUNT"), ("FILAS", "COUNTROWS"), ("CONTAR_FILAS", "COUNTROWS"),
        ("CALCULAR", "CALCULATE"), ("SIN_FILTRAR", "ALL"), ("TODO", "ALL"), ("QUITAR_FILTROS", "REMOVEFILTERS"),
        ("DIVIDIR", "DIVIDE"), ("REDONDEAR", "ROUND"), ("ABS", "ABS"), ("ENTERO", "INT"), ("REDONDEAR_ABAJO", "FLOOR"),
        ("REDONDEAR_ARRIBA", "CEILING"), ("RAIZ", "SQRT"), ("POTENCIA", "POWER"), ("RESIDUO", "MOD"),
        ("SI", "IF"), ("SEGUN", "SWITCH"), ("Y", "AND"), ("O", "OR"), ("NO", "NOT"),
        ("ES_VACIO", "ISBLANK"), ("VACIO", "BLANK"), ("SI_VACIO", "COALESCE"),
        ("CONCATENAR", "CONCAT"), ("TEXTO", "TOTEXT"), ("VALOR", "VALUE"), ("MAYUSCULAS", "UPPER"), ("MINUSCULAS", "LOWER"),
        ("RECORTAR", "TRIM"), ("LARGO", "LEN"), ("IZQUIERDA", "LEFT"), ("DERECHA", "RIGHT"), ("EXTRAER", "MID"),
        ("SUSTITUIR", "SUBSTITUTE"), ("CONTIENE", "CONTAINSSTRING"),
        ("AÑO", "YEAR"), ("ANIO", "YEAR"), ("MES", "MONTH"), ("DIA", "DAY"), ("TRIMESTRE", "QUARTER"), ("SEMANA", "WEEKNUM"),
        ("DIA_SEMANA", "WEEKDAY"), ("FECHA", "DATE"), ("DIFERENCIA_FECHAS", "DATEDIFF"), ("INICIO_DE", "STARTOF"),
    };

    static readonly Dictionary<string, string> AMotor = Pares.ToDictionary(p => p.Es, p => p.Motor);
    static readonly Dictionary<string, string> AEspanol = Pares.GroupBy(p => p.Motor).ToDictionary(g => g.Key, g => g.First().Es);

    /// <summary>Agregaciones: con más de un argumento, los demás son condiciones («suma(V[Importe], V[Zona] = "Norte")»).</summary>
    public static readonly HashSet<string> Agregaciones = new() { "SUM", "AVERAGE", "AVG", "MIN", "MAX", "COUNT", "DISTINCTCOUNT", "COUNTROWS" };

    /// <summary>Las unidades de las fechas también en español.</summary>
    public static readonly Dictionary<string, string> Unidades = new(StringComparer.OrdinalIgnoreCase)
    {
        ["dia"] = "day", ["día"] = "day", ["dias"] = "day", ["días"] = "day", ["semana"] = "week", ["mes"] = "month", ["trimestre"] = "quarter",
        ["año"] = "year", ["anio"] = "year", ["hora"] = "hour", ["minuto"] = "minute", ["segundo"] = "second",
    };

    /// <summary>En mayúsculas y sin tildes (la ñ se queda).</summary>
    public static string Normalizar(string s) =>
        s.ToUpperInvariant().Replace('Á', 'A').Replace('É', 'E').Replace('Í', 'I').Replace('Ó', 'O').Replace('Ú', 'U').Replace('Ü', 'U');

    /// <summary>El nombre interno de una función escrita en español o con su nombre de DAX.</summary>
    public static string Motor(string nombre) { var n = Normalizar(nombre); return AMotor.TryGetValue(n, out var m) ? m : n; }

    /// <summary>Cómo se llama en español una función interna (para los mensajes): «suma», «dividir»…</summary>
    public static string Espanol(string motor) => (AEspanol.TryGetValue(motor, out var e) ? e : motor).ToLowerInvariant();
}
