using System.Globalization;
using SolarisBi.Aplicacion.Motor;
using SolarisBi.Infraestructura.Motor.Expresiones;

namespace SolarisBi.Infraestructura.Motor;

public interface IContextoPasos
{
    /// <summary>Columnas y tipos de una consulta (DESCRIBE).</summary>
    List<(string Nombre, string Tipo)> Describir(string sql);
    /// <summary>Referencia SQL a otra tabla del modelo, ya transformada.</summary>
    string RefTabla(string nombre);
}

public sealed record ResultadoPasos(string Sql, List<(string Nombre, string Tipo)> Columnas);

/// <summary>Traduce los pasos de una tabla a una sola consulta SQL, validando cada paso contra las columnas que existen en ese punto.</summary>
public static class CompiladorPasos
{
    static string I(string s) => CompiladorFila.Ident(s);
    static string L(string s) => CompiladorFila.Literal(s);

    static bool EsNumerico(string t) =>
        t.StartsWith("BIGINT") || t.StartsWith("INTEGER") || t.StartsWith("DOUBLE") || t.StartsWith("DECIMAL") || t.StartsWith("HUGEINT")
        || t.StartsWith("SMALLINT") || t.StartsWith("TINYINT") || t.StartsWith("FLOAT") || t.StartsWith("UBIGINT") || t.StartsWith("UINTEGER");
    static bool EsFecha(string t) => t.StartsWith("DATE") || t.StartsWith("TIMESTAMP");

    public static ResultadoPasos Compilar(string origenSql, IReadOnlyList<Paso> pasos, IContextoPasos ctx, int? hasta = null)
    {
        var sql = origenSql;
        var cols = ctx.Describir(sql);
        int total = hasta ?? pasos.Count;

        for (int k = 0; k < total && k < pasos.Count; k++)
        {
            var p = pasos[k];
            string Donde() => $"Paso {k + 1} ({p.Tipo})";
            ErrorModelo Err(string m) => new($"{Donde()}: {m}");
            string Col(string? nombre)
            {
                if (string.IsNullOrWhiteSpace(nombre)) throw Err("falta indicar la columna.");
                var c = cols.FirstOrDefault(x => x.Nombre.Equals(nombre, StringComparison.OrdinalIgnoreCase));
                if (c.Nombre is null) throw Err($"la columna «{nombre}» no existe. Columnas disponibles: {string.Join(", ", cols.Select(x => x.Nombre))}.");
                return c.Nombre;
            }
            string TipoDe(string col) => cols.First(x => x.Nombre == col).Tipo;
            string Todas() => string.Join(", ", cols.Select(c => I(c.Nombre)));
            string Valor(string col, string? v)
            {
                var t = TipoDe(col);
                v ??= "";
                if (EsNumerico(t))
                {
                    if (!double.TryParse(v.Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out var d) || !double.IsFinite(d))
                        throw Err($"«{v}» no es un número y la columna «{col}» es numérica.");
                    return d.ToString("R", CultureInfo.InvariantCulture);
                }
                if (EsFecha(t)) return $"TRY_CAST({L(v)} AS {(t.StartsWith("DATE") ? "DATE" : "TIMESTAMP")})";
                if (t.StartsWith("BOOLEAN")) return v.Equals("true", StringComparison.OrdinalIgnoreCase) || v == "1" ? "TRUE" : "FALSE";
                return L(v);
            }
            string Num(string? v)
            {
                if (v is not null && double.TryParse(v.Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out var d) && double.IsFinite(d))
                    return d.ToString("R", CultureInfo.InvariantCulture);
                return L(v ?? "");
            }
            string Condicion(string col, string op, string? valor, List<string>? valores)
            {
                var c = I(col);
                switch (op)
                {
                    case "=": return $"{c} = {Valor(col, valor)}";
                    case "<>": return $"{c} <> {Valor(col, valor)}";
                    case ">": return $"{c} > {Valor(col, valor)}";
                    case ">=": return $"{c} >= {Valor(col, valor)}";
                    case "<": return $"{c} < {Valor(col, valor)}";
                    case "<=": return $"{c} <= {Valor(col, valor)}";
                    case "contiene": return $"contains(lower(CAST({c} AS VARCHAR)), lower({L(valor ?? "")}))";
                    case "empiezaCon": return $"starts_with(lower(CAST({c} AS VARCHAR)), lower({L(valor ?? "")}))";
                    case "terminaCon": return $"ends_with(lower(CAST({c} AS VARCHAR)), lower({L(valor ?? "")}))";
                    case "vacio": return $"({c} IS NULL OR CAST({c} AS VARCHAR) = '')";
                    case "noVacio": return $"({c} IS NOT NULL AND CAST({c} AS VARCHAR) <> '')";
                    case "en": case "noEn":
                        var lista = (valores is { Count: > 0 } ? valores : new List<string> { valor ?? "" }).Select(v => Valor(col, v));
                        return $"{c} {(op == "noEn" ? "NOT IN" : "IN")} ({string.Join(", ", lista)})";
                    default: throw Err($"el operador «{op}» no existe.");
                }
            }

            switch (p.Tipo)
            {
                case "seleccionar":
                {
                    if (p.Columnas is not { Count: > 0 }) throw Err("elige al menos una columna.");
                    var elegidas = p.Columnas.Select(Col).Distinct().ToList();
                    sql = $"SELECT {string.Join(", ", elegidas.Select(I))} FROM ({sql}) AS t";
                    cols = elegidas.Select(n => cols.First(c => c.Nombre == n)).ToList();
                    break;
                }
                case "quitar":
                {
                    if (p.Columnas is not { Count: > 0 }) throw Err("elige al menos una columna.");
                    var fuera = p.Columnas.Select(Col).ToHashSet();
                    if (fuera.Count >= cols.Count) throw Err("no se pueden quitar todas las columnas.");
                    cols = cols.Where(c => !fuera.Contains(c.Nombre)).ToList();
                    sql = $"SELECT {Todas()} FROM ({sql}) AS t";
                    break;
                }
                case "renombrar":
                {
                    var c = Col(p.Columna);
                    var nuevo = (p.Nombre ?? "").Trim();
                    if (nuevo == "") throw Err("falta el nombre nuevo.");
                    if (cols.Any(x => x.Nombre.Equals(nuevo, StringComparison.OrdinalIgnoreCase) && x.Nombre != c)) throw Err($"ya existe una columna «{nuevo}».");
                    sql = $"SELECT {string.Join(", ", cols.Select(x => x.Nombre == c ? $"{I(x.Nombre)} AS {I(nuevo)}" : I(x.Nombre)))} FROM ({sql}) AS t";
                    cols = cols.Select(x => x.Nombre == c ? (nuevo, x.Tipo) : x).ToList();
                    break;
                }
                case "tipo":
                {
                    var c = Col(p.Columna);
                    var td = (p.TipoDato ?? "").ToLowerInvariant();
                    var origen = I(c);
                    string expr, tipo;
                    switch (td)
                    {
                        case "texto": expr = $"CAST({origen} AS VARCHAR)"; tipo = "VARCHAR"; break;
                        case "entero": expr = $"TRY_CAST(TRY_CAST({origen} AS DOUBLE) AS BIGINT)"; tipo = "BIGINT"; break;
                        case "decimal":
                            // Con coma decimal: «1.520,50» → quita los puntos de millares y cambia la coma por punto.
                            expr = p.SeparadorDecimal == ","
                                ? $"TRY_CAST(replace(replace(CAST({origen} AS VARCHAR), '.', ''), ',', '.') AS DOUBLE)"
                                : $"TRY_CAST({origen} AS DOUBLE)";
                            tipo = "DOUBLE"; break;
                        case "fecha": expr = $"TRY_CAST({origen} AS DATE)"; tipo = "DATE"; break;
                        case "fechahora": expr = $"TRY_CAST({origen} AS TIMESTAMP)"; tipo = "TIMESTAMP"; break;
                        case "booleano": expr = $"TRY_CAST({origen} AS BOOLEAN)"; tipo = "BOOLEAN"; break;
                        default: throw Err($"el tipo «{p.TipoDato}» no existe (texto, entero, decimal, fecha, fechahora, booleano).");
                    }
                    sql = $"SELECT {string.Join(", ", cols.Select(x => x.Nombre == c ? $"{expr} AS {I(c)}" : I(x.Nombre)))} FROM ({sql}) AS t";
                    cols = cols.Select(x => x.Nombre == c ? (x.Nombre, tipo) : x).ToList();
                    break;
                }
                case "filtrar":
                {
                    var c = Col(p.Columna);
                    sql = $"SELECT {Todas()} FROM ({sql}) AS t WHERE {Condicion(c, p.Operador ?? "=", p.Valor, p.Valores)}";
                    break;
                }
                case "ordenar":
                {
                    var c = Col(p.Columna);
                    sql = $"SELECT {Todas()} FROM ({sql}) AS t ORDER BY {I(c)}{(p.Descendente ? " DESC" : "")}";
                    break;
                }
                case "duplicados":
                {
                    if (p.Columnas is { Count: > 0 })
                    {
                        var claves = p.Columnas.Select(Col).Distinct();
                        sql = $"SELECT {Todas()} FROM ({sql}) AS t QUALIFY row_number() OVER (PARTITION BY {string.Join(", ", claves.Select(I))}) = 1";
                    }
                    else sql = $"SELECT DISTINCT {Todas()} FROM ({sql}) AS t";
                    break;
                }
                case "reemplazar":
                {
                    var c = Col(p.Columna);
                    if (string.IsNullOrEmpty(p.Buscar)) throw Err("falta el texto a buscar.");
                    sql = $"SELECT {string.Join(", ", cols.Select(x => x.Nombre == c ? $"replace(CAST({I(c)} AS VARCHAR), {L(p.Buscar)}, {L(p.Por ?? "")}) AS {I(c)}" : I(x.Nombre)))} FROM ({sql}) AS t";
                    cols = cols.Select(x => x.Nombre == c ? (x.Nombre, "VARCHAR") : x).ToList();
                    break;
                }
                case "dividir":
                {
                    var c = Col(p.Columna);
                    if (string.IsNullOrEmpty(p.Separador)) throw Err("falta el separador.");
                    if (p.NuevasColumnas is not { Count: > 0 }) throw Err("faltan los nombres de las columnas nuevas.");
                    var nuevas = p.NuevasColumnas.Select(n => n.Trim()).ToList();
                    foreach (var n in nuevas)
                        if (n == "" || cols.Any(x => x.Nombre.Equals(n, StringComparison.OrdinalIgnoreCase))) throw Err($"el nombre «{n}» está vacío o ya existe.");
                    var extra = nuevas.Select((n, i) => $"list_extract(str_split(CAST({I(c)} AS VARCHAR), {L(p.Separador)}), {i + 1}) AS {I(n)}");
                    sql = $"SELECT {Todas()}, {string.Join(", ", extra)} FROM ({sql}) AS t";
                    cols = cols.Concat(nuevas.Select(n => (n, "VARCHAR"))).ToList();
                    break;
                }
                case "calculada":
                {
                    var nombre = (p.Nombre ?? "").Trim();
                    if (nombre == "") throw Err("falta el nombre de la columna.");
                    if (cols.Any(x => x.Nombre.Equals(nombre, StringComparison.OrdinalIgnoreCase))) throw Err($"ya existe una columna «{nombre}».");
                    string expr;
                    try
                    {
                        var comp = new CompiladorFila(
                            col => throw new ErrorModelo($"Dentro de una columna calculada use [Columna], no {col.Tabla}[{col.Nombre}].", col.Pos),
                            r => I(Col(r.Nombre)));
                        expr = comp.Compilar(Analizador.Analizar(p.Expresion ?? ""));
                    }
                    catch (ErrorModelo e) { throw Err(e.Message + (e.Posicion is { } pos ? $" (posición {pos})" : "")); }
                    sql = $"SELECT {Todas()}, {expr} AS {I(nombre)} FROM ({sql}) AS t";
                    cols = ctx.Describir(sql);
                    break;
                }
                case "condicional":
                {
                    var nombre = (p.Nombre ?? "").Trim();
                    if (nombre == "") throw Err("falta el nombre de la columna.");
                    if (cols.Any(x => x.Nombre.Equals(nombre, StringComparison.OrdinalIgnoreCase))) throw Err($"ya existe una columna «{nombre}».");
                    if (p.Reglas is not { Count: > 0 }) throw Err("añade al menos una regla.");
                    var todosNumeros = p.Reglas.Select(r => r.Resultado).Append(p.Sino ?? "0")
                        .All(v => double.TryParse(v.Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out _));
                    string R(string v) => todosNumeros ? Num(v) : L(v);
                    var casos = p.Reglas.Select(r => $"WHEN {Condicion(Col(r.Columna), r.Operador, r.Valor, null)} THEN {R(r.Resultado)}");
                    var sino = p.Sino is null ? "NULL" : R(p.Sino);
                    sql = $"SELECT {Todas()}, CASE {string.Join(" ", casos)} ELSE {sino} END AS {I(nombre)} FROM ({sql}) AS t";
                    cols = ctx.Describir(sql);
                    break;
                }
                case "agrupar":
                {
                    var por = (p.Agrupar ?? new()).Select(Col).Distinct().ToList();
                    if (p.Agregaciones is not { Count: > 0 } && por.Count == 0) throw Err("indica columnas por las que agrupar o agregaciones.");
                    var partes = new List<string>(por.Select(I));
                    var usados = new HashSet<string>(por, StringComparer.OrdinalIgnoreCase);
                    foreach (var a in p.Agregaciones ?? new())
                    {
                        var alias = string.IsNullOrWhiteSpace(a.Alias) ? $"{a.Funcion}_{a.Columna}" : a.Alias.Trim();
                        if (!usados.Add(alias)) throw Err($"el nombre «{alias}» está repetido.");
                        string e;
                        if (a.Funcion == "contarFilas") e = "count(*)";
                        else
                        {
                            var c = I(Col(a.Columna));
                            e = a.Funcion switch
                            {
                                "suma" => $"sum(CAST({c} AS DOUBLE))",
                                "promedio" => $"avg(CAST({c} AS DOUBLE))",
                                "min" => $"min({c})",
                                "max" => $"max({c})",
                                "contar" => $"count({c})",
                                "contarDistinto" => $"count(DISTINCT {c})",
                                _ => throw Err($"la función «{a.Funcion}» no existe.")
                            };
                        }
                        partes.Add($"{e} AS {I(alias)}");
                    }
                    sql = $"SELECT {string.Join(", ", partes)} FROM ({sql}) AS t{(por.Count > 0 ? " GROUP BY " + string.Join(", ", por.Select(I)) : "")}";
                    cols = ctx.Describir(sql);
                    break;
                }
                case "combinar":
                {
                    if (string.IsNullOrWhiteSpace(p.Tabla)) throw Err("falta la tabla con la que combinar.");
                    if (p.Claves is not { Count: > 0 }) throw Err("faltan las columnas clave.");
                    var der = ctx.RefTabla(p.Tabla);
                    var colsDer = ctx.Describir($"SELECT * FROM {der}");
                    string ColDer(string n)
                    {
                        var c = colsDer.FirstOrDefault(x => x.Nombre.Equals(n, StringComparison.OrdinalIgnoreCase));
                        return c.Nombre ?? throw Err($"la columna «{n}» no existe en «{p.Tabla}». Columnas: {string.Join(", ", colsDer.Select(x => x.Nombre))}.");
                    }
                    var claves = p.Claves.Select(k => (Izq: Col(k.Izquierda), Der: ColDer(k.Derecha))).ToList();
                    var union = (p.TipoUnion ?? "izquierda") switch
                    {
                        "izquierda" => "LEFT JOIN", "interna" => "INNER JOIN", "derecha" => "RIGHT JOIN", "completa" => "FULL JOIN",
                        var x => throw Err($"el tipo de combinación «{x}» no existe.")
                    };
                    var clavesDer = claves.Select(k => k.Der).ToHashSet(StringComparer.OrdinalIgnoreCase);
                    var nombresIzq = cols.Select(c => c.Nombre).ToHashSet(StringComparer.OrdinalIgnoreCase);
                    var traidas = new List<(string Orig, string Final, string Tipo)>();
                    foreach (var c in colsDer.Where(c => !clavesDer.Contains(c.Nombre)))
                    {
                        var fin = nombresIzq.Contains(c.Nombre) ? $"{c.Nombre}_{p.Tabla}" : c.Nombre;
                        traidas.Add((c.Nombre, fin, c.Tipo));
                        nombresIzq.Add(fin);
                    }
                    var seleccion = cols.Select(c => $"l.{I(c.Nombre)}").Concat(traidas.Select(t => $"r.{I(t.Orig)} AS {I(t.Final)}"));
                    var on = string.Join(" AND ", claves.Select(k => $"l.{I(k.Izq)} = r.{I(k.Der)}"));
                    sql = $"SELECT {string.Join(", ", seleccion)} FROM ({sql}) AS l {union} {der} AS r ON {on}";
                    cols = cols.Concat(traidas.Select(t => (t.Final, t.Tipo))).ToList();
                    break;
                }
                case "anexar":
                {
                    if (string.IsNullOrWhiteSpace(p.Tabla)) throw Err("falta la tabla a anexar.");
                    sql = $"SELECT * FROM ({sql}) AS t UNION ALL BY NAME SELECT * FROM {ctx.RefTabla(p.Tabla)}";
                    cols = ctx.Describir(sql);
                    break;
                }
                case "pivotar":
                    throw Err("«pivotar» todavía no está disponible en esta versión. Use «agrupar» con una columna calculada por categoría.");
                default:
                    throw Err($"el tipo de paso «{p.Tipo}» no existe.");
            }
        }
        return new ResultadoPasos(sql, cols);
    }

    public static readonly string[] Tipos =
    {
        "seleccionar", "quitar", "renombrar", "tipo", "filtrar", "ordenar", "duplicados", "reemplazar",
        "dividir", "calculada", "condicional", "agrupar", "combinar", "anexar"
    };
}
