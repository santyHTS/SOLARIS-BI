using SolarisBi.Aplicacion.Motor;

namespace SolarisBi.Infraestructura.Motor.Expresiones;

/// <summary>
/// Convierte una expresión en SQL de DuckDB. Solo existen las funciones de la lista cerrada de abajo:
/// cualquier otro nombre da un error, así que una fórmula nunca puede introducir SQL propio.
/// </summary>
public sealed class CompiladorFila
{
    readonly Func<Col, string> _col;
    readonly Func<Ref, string> _ref;
    readonly Func<Nodo, string?>? _gancho;

    /// <param name="gancho">Se consulta antes que nada en cada nodo; si devuelve texto, se usa tal cual (lo emplean las medidas).</param>
    public CompiladorFila(Func<Col, string> col, Func<Ref, string> @ref, Func<Nodo, string?>? gancho = null)
    { _col = col; _ref = @ref; _gancho = gancho; }

    public static string Literal(string s)
    {
        if (s.Contains('\0')) throw new ErrorModelo("El texto contiene caracteres no válidos.");
        return "'" + s.Replace("'", "''") + "'";
    }
    public static string Ident(string s)
    {
        if (s.Contains('\0')) throw new ErrorModelo("El nombre contiene caracteres no válidos.");
        return "\"" + s.Replace("\"", "\"\"") + "\"";
    }

    static readonly HashSet<string> UnidadesFecha = new() { "day", "week", "month", "quarter", "year", "hour", "minute", "second" };

    public string Compilar(Nodo n)
    {
        var g = _gancho?.Invoke(n);
        if (g is not null) return g;
        switch (n)
        {
            case Num x: return Analizador.FormatoNumero(x.Texto);
            case Txt x: return Literal(x.Valor);
            case Logico x: return x.Valor ? "TRUE" : "FALSE";
            case Col x: return _col(x);
            case Ref x: return _ref(x);
            case Unario u when u.Op == "-": return $"(-{Compilar(u.E)})";
            case Unario u: return $"(NOT {Compilar(u.E)})";
            case EnLista e: return $"({Compilar(e.E)} IN ({string.Join(", ", e.Items.Select(Compilar))}))";
            case Binario b:
                var l = Compilar(b.Izq); var r = Compilar(b.Der);
                return b.Op switch
                {
                    "&" => $"(CAST({l} AS VARCHAR) || CAST({r} AS VARCHAR))",
                    // Dividir entre 0 (o entre vacío) no da error: el resultado queda vacío, igual que con dividir().
                    "/" => $"(CASE WHEN ({r}) IS NULL OR ({r}) = 0 THEN NULL ELSE (CAST({l} AS DOUBLE) / {r}) END)",
                    "AND" or "OR" => $"({l} {b.Op} {r})",
                    _ => $"({l} {b.Op} {r})"
                };
            case Nombre x: throw new ErrorModelo($"«{x.Texto}» no es una función ni una referencia. Use Tabla[Columna] o [Medida].", x.Pos);
            case Llamada c: return Funcion(c);
            default: throw new ErrorModelo("Expresión no admitida.", n.Pos);
        }
    }

    string Funcion(Llamada c)
    {
        string A(int i) => Compilar(c.Args[i]);
        var es = FuncionesEspanol.Espanol(c.Nombre);
        void Exacto(int n) { if (c.Args.Count != n) throw new ErrorModelo($"{es}() necesita {n} argumento{(n == 1 ? "" : "s")}.", c.Pos); }
        void Entre(int min, int max) { if (c.Args.Count < min || c.Args.Count > max) throw new ErrorModelo($"{es}() necesita entre {min} y {max} argumentos.", c.Pos); }
        string Unidad(int i)
        {
            var u = c.Args[i] is Txt t ? (FuncionesEspanol.Unidades.TryGetValue(t.Valor, out var x) ? x : t.Valor.ToLowerInvariant()) : "";
            if (!UnidadesFecha.Contains(u))
                throw new ErrorModelo("La unidad va entre comillas: \"dia\", \"semana\", \"mes\", \"trimestre\", \"año\", \"hora\", \"minuto\" o \"segundo\".", c.Args[i].Pos);
            return u;
        }

        switch (c.Nombre)
        {
            case "IF": Entre(2, 3); return $"(CASE WHEN {A(0)} THEN {A(1)} ELSE {(c.Args.Count == 3 ? A(2) : "NULL")} END)";
            case "SWITCH":
            {
                if (c.Args.Count < 3) throw new ErrorModelo("segun() necesita al menos expresión, valor y resultado.", c.Pos);
                var partes = new List<string> { "CASE " + A(0) };
                int i = 1;
                for (; i + 1 < c.Args.Count; i += 2) partes.Add($"WHEN {A(i)} THEN {A(i + 1)}");
                if (i < c.Args.Count) partes.Add($"ELSE {A(i)}");
                partes.Add("END");
                return "(" + string.Join(" ", partes) + ")";
            }
            case "AND": Exacto(2); return $"({A(0)} AND {A(1)})";
            case "OR": Exacto(2); return $"({A(0)} OR {A(1)})";
            case "NOT": Exacto(1); return $"(NOT {A(0)})";
            case "DIVIDE":
                Entre(2, 3);
                return $"(CASE WHEN ({A(1)}) IS NULL OR ({A(1)}) = 0 THEN {(c.Args.Count == 3 ? A(2) : "NULL")} ELSE (CAST({A(0)} AS DOUBLE) / {A(1)}) END)";
            case "ABS": Exacto(1); return $"abs({A(0)})";
            case "ROUND": Entre(1, 2); return c.Args.Count == 2 ? $"round({A(0)}, CAST({A(1)} AS INTEGER))" : $"round({A(0)})";
            case "FLOOR": case "INT": Exacto(1); return $"floor({A(0)})";
            case "CEILING": Exacto(1); return $"ceil({A(0)})";
            case "SQRT": Exacto(1); return $"sqrt({A(0)})";
            case "POWER": Exacto(2); return $"pow({A(0)}, {A(1)})";
            case "MOD": Exacto(2); return $"({A(0)} % {A(1)})";
            case "UPPER": Exacto(1); return $"upper(CAST({A(0)} AS VARCHAR))";
            case "LOWER": Exacto(1); return $"lower(CAST({A(0)} AS VARCHAR))";
            case "TRIM": Exacto(1); return $"trim(CAST({A(0)} AS VARCHAR))";
            case "LEN": Exacto(1); return $"length(CAST({A(0)} AS VARCHAR))";
            case "LEFT": Exacto(2); return $"left(CAST({A(0)} AS VARCHAR), CAST({A(1)} AS INTEGER))";
            case "RIGHT": Exacto(2); return $"right(CAST({A(0)} AS VARCHAR), CAST({A(1)} AS INTEGER))";
            case "MID": Exacto(3); return $"substr(CAST({A(0)} AS VARCHAR), CAST({A(1)} AS INTEGER), CAST({A(2)} AS INTEGER))";
            case "CONCAT":
                if (c.Args.Count < 1) throw new ErrorModelo("concatenar() necesita al menos un argumento.", c.Pos);
                return $"concat({string.Join(", ", c.Args.Select(Compilar))})";
            case "SUBSTITUTE": Exacto(3); return $"replace(CAST({A(0)} AS VARCHAR), CAST({A(1)} AS VARCHAR), CAST({A(2)} AS VARCHAR))";
            case "CONTAINSSTRING": Exacto(2); return $"contains(CAST({A(0)} AS VARCHAR), CAST({A(1)} AS VARCHAR))";
            case "TOTEXT": Exacto(1); return $"CAST({A(0)} AS VARCHAR)";
            case "VALUE": Exacto(1); return $"TRY_CAST({A(0)} AS DOUBLE)";
            case "YEAR": Exacto(1); return $"year(CAST({A(0)} AS TIMESTAMP))";
            case "MONTH": Exacto(1); return $"month(CAST({A(0)} AS TIMESTAMP))";
            case "DAY": Exacto(1); return $"day(CAST({A(0)} AS TIMESTAMP))";
            case "QUARTER": Exacto(1); return $"quarter(CAST({A(0)} AS TIMESTAMP))";
            case "WEEKNUM": Exacto(1); return $"week(CAST({A(0)} AS TIMESTAMP))";
            case "WEEKDAY": Exacto(1); return $"isodow(CAST({A(0)} AS TIMESTAMP))";
            case "DATE": Exacto(3); return $"make_date(CAST({A(0)} AS INTEGER), CAST({A(1)} AS INTEGER), CAST({A(2)} AS INTEGER))";
            case "DATEDIFF": Exacto(3); return $"date_diff('{Unidad(2)}', CAST({A(0)} AS TIMESTAMP), CAST({A(1)} AS TIMESTAMP))";
            case "STARTOF": Exacto(2); return $"CAST(date_trunc('{Unidad(1)}', CAST({A(0)} AS TIMESTAMP)) AS DATE)";
            case "ISBLANK": Exacto(1); return $"(({A(0)}) IS NULL)";
            case "BLANK": Exacto(0); return "NULL";
            case "COALESCE":
                if (c.Args.Count < 1) throw new ErrorModelo("si_vacio() necesita al menos un argumento.", c.Pos);
                return $"coalesce({string.Join(", ", c.Args.Select(Compilar))})";
            default:
                throw new ErrorModelo($"La función «{es}» no existe o no se puede usar aquí.", c.Pos);
        }
    }

    public static readonly string[] FuncionesFila =
    {
        "IF", "SWITCH", "AND", "OR", "NOT", "DIVIDE", "ABS", "ROUND", "FLOOR", "INT", "CEILING", "SQRT", "POWER", "MOD",
        "UPPER", "LOWER", "TRIM", "LEN", "LEFT", "RIGHT", "MID", "CONCAT", "SUBSTITUTE", "CONTAINSSTRING", "TOTEXT", "VALUE",
        "YEAR", "MONTH", "DAY", "QUARTER", "WEEKNUM", "WEEKDAY", "DATE", "DATEDIFF", "STARTOF", "ISBLANK", "BLANK", "COALESCE"
    };
}
