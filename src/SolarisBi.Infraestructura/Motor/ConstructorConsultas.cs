using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using SolarisBi.Aplicacion.Motor;
using SolarisBi.Infraestructura.Motor.Expresiones;

namespace SolarisBi.Infraestructura.Motor;

public sealed record PlanConsulta(string Sql, List<object> Parametros, List<ColumnaResultado> Columnas, int NumDimensiones, int NumMedidas, int Limite);

/// <summary>
/// Convierte una consulta del modelo (dimensiones, medidas, filtros) en SQL de DuckDB.
/// Cada agregación de una medida, con su contexto de filtros, es un «bloque» que se calcula sobre su propia tabla de hechos
/// y se une por las dimensiones que comparte con el resto: así no se cuenta dos veces aunque haya varias tablas de hechos.
/// Todos los valores van como parámetros; los nombres salen siempre del catálogo cargado.
/// </summary>
public sealed class ConstructorConsultas
{
    public const int MaxFilas = 100_000;
    const int MaxBloques = 60;

    readonly DefinicionModelo _def;
    readonly EstadoModelo? _estado;
    readonly Dictionary<string, Medida> _medidas;
    readonly Dictionary<string, Parametro> _parametros;
    /// <summary>El valor de cada parámetro en esta consulta (el elegido en el informe, dentro de su intervalo, o el inicial).</summary>
    Dictionary<string, double> _valores;

    public ConstructorConsultas(DefinicionModelo def, EstadoModelo? estado)
    {
        _def = def; _estado = estado;
        _medidas = def.Medidas.GroupBy(m => m.Nombre, StringComparer.OrdinalIgnoreCase).ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);
        _parametros = (def.Parametros ?? new()).Where(p => !_medidas.ContainsKey(p.Nombre))
            .GroupBy(p => p.Nombre, StringComparer.OrdinalIgnoreCase).ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);
        _valores = ValoresDe(null);
    }

    /// <summary>Lo elegido en el informe se ajusta al intervalo del parámetro; lo que no llega, o no es un número, toma el valor inicial.</summary>
    Dictionary<string, double> ValoresDe(Dictionary<string, double>? elegidos) =>
        _parametros.Values.ToDictionary(p => p.Nombre, p =>
        {
            var v = elegidos is not null && elegidos.FirstOrDefault(e => e.Key.Equals(p.Nombre, StringComparison.OrdinalIgnoreCase)) is { Key: not null } e
                && double.IsFinite(e.Value) ? e.Value : p.Valor;
            return Math.Clamp(v, Math.Min(p.Minimo, p.Maximo), Math.Max(p.Minimo, p.Maximo));
        }, StringComparer.OrdinalIgnoreCase);

    bool EsParametro(string nombre) => !_medidas.ContainsKey(nombre) && _parametros.ContainsKey(nombre);
    static string Literal(double v) => v < 0 ? $"({v.ToString("R", CultureInfo.InvariantCulture)})" : v.ToString("R", CultureInfo.InvariantCulture);

    // ---------- tipos internos ----------
    abstract record Mod;
    sealed record ModTodaTabla(string Tabla) : Mod;
    sealed record ModTodaColumna(string Tabla, string Col) : Mod;
    sealed record ModFiltro(Filtro F) : Mod;
    sealed record Filtro(string Tabla, string Col, string TipoCol, string Op, List<object> Valores);
    sealed record Campo(string Tabla, string Col, string Tipo);
    sealed class Bloque { public int Id; public string Func = ""; public string Tabla = ""; public string? Col; public List<Mod> Mods = new(); }
    sealed record Arista(string De, string A, string ColDe, string ColA, int Rel);

    // ---------- estado de una construcción ----------
    List<Campo> _dims = new();
    List<Filtro> _filtros = new();
    readonly List<Bloque> _bloques = new();
    readonly List<object> _ps = new();

    // =====================================================================
    // Catálogo
    // =====================================================================
    EstadoModelo Estado => _estado ?? throw new ErrorModelo("El modelo todavía no tiene datos cargados. Actualícelo primero.");

    string NombreTabla(string t)
    {
        if (Estado.Tablas.TryGetValue(t.Trim(), out var et)) return et.Nombre;
        throw new ErrorModelo($"La tabla «{t}» no existe en el modelo. Tablas: {string.Join(", ", Estado.Tablas.Values.Select(x => x.Nombre))}.");
    }

    Campo ResolverCampo(string tabla, string col)
    {
        var t = NombreTabla(tabla);
        var c = Estado.Tablas[t].Columnas.FirstOrDefault(x => x.Nombre.Equals(col.Trim(), StringComparison.OrdinalIgnoreCase));
        if (c is null) throw new ErrorModelo($"La columna «{col}» no existe en «{t}». Columnas: {string.Join(", ", Estado.Tablas[t].Columnas.Select(x => x.Nombre))}.");
        return new Campo(t, c.Nombre, c.Tipo);
    }

    static readonly Regex PatronCampo = new(@"^\s*(?:'(?<t>(?:[^']|'')+)'|(?<t2>[^\[\]']+?))\s*\[(?<c>.+)\]\s*$", RegexOptions.Compiled);
    Campo ResolverCampo(string texto)
    {
        var m = PatronCampo.Match(texto ?? "");
        if (!m.Success) throw new ErrorModelo($"«{texto}» no es un campo válido. Use Tabla[Columna].");
        var t = m.Groups["t"].Success ? m.Groups["t"].Value.Replace("''", "'") : m.Groups["t2"].Value;
        return ResolverCampo(t, m.Groups["c"].Value.Replace("]]", "]"));
    }

    static bool Numerico(string t) =>
        t.StartsWith("BIGINT") || t.StartsWith("INTEGER") || t.StartsWith("DOUBLE") || t.StartsWith("DECIMAL") || t.StartsWith("HUGEINT")
        || t.StartsWith("SMALLINT") || t.StartsWith("TINYINT") || t.StartsWith("FLOAT") || t.StartsWith("UBIGINT") || t.StartsWith("UINTEGER");

    static string Q(string s) => CompiladorFila.Ident(s);
    string Ref(string tabla) => $"{Q(Estado.Esquema)}.{Q(tabla)}";

    // =====================================================================
    // Valores tipados (siempre parámetros)
    // =====================================================================
    object Tipado(string tipo, string valor, string donde)
    {
        if (Numerico(tipo))
        {
            if (double.TryParse(valor.Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out var d) && double.IsFinite(d)) return d;
            throw new ErrorModelo($"«{valor}» no es un número y {donde} es numérico.");
        }
        if (tipo.StartsWith("DATE") || tipo.StartsWith("TIMESTAMP"))
        {
            if (DateTime.TryParse(valor, CultureInfo.InvariantCulture, DateTimeStyles.None, out var f) ||
                DateTime.TryParse(valor, new CultureInfo("es-ES"), DateTimeStyles.None, out f)) return f;
            throw new ErrorModelo($"«{valor}» no es una fecha válida (use aaaa-mm-dd).");
        }
        if (tipo.StartsWith("BOOLEAN")) return valor.Equals("true", StringComparison.OrdinalIgnoreCase) || valor == "1" || valor.Equals("sí", StringComparison.OrdinalIgnoreCase);
        return valor;
    }

    Filtro ResolverFiltro(FiltroConsulta f)
    {
        var c = ResolverCampo(f.Campo);
        var op = f.Operador switch
        {
            "en" or "=" or "<>" or ">" or ">=" or "<" or "<=" or "entre" or "contiene" or "empiezaCon" or "vacio" or "noVacio" => f.Operador,
            _ => throw new ErrorModelo($"El operador de filtro «{f.Operador}» no existe.")
        };
        var vals = f.Valores.Select(v => op is "contiene" or "empiezaCon" ? (object)v : Tipado(c.Tipo, v, $"«{c.Tabla}[{c.Col}]»")).ToList();
        if (op is "=" or "<>" or ">" or ">=" or "<" or "<=" or "contiene" or "empiezaCon" && vals.Count != 1)
            throw new ErrorModelo($"El filtro «{op}» sobre {c.Tabla}[{c.Col}] necesita exactamente un valor.");
        if (op == "entre" && vals.Count != 2) throw new ErrorModelo($"El filtro «entre» sobre {c.Tabla}[{c.Col}] necesita dos valores.");
        return new Filtro(c.Tabla, c.Col, c.Tipo, op, vals);
    }

    string Condicion(Filtro f, string alias)
    {
        var col = $"{alias}.{Q(f.Col)}";
        string P(object v) { _ps.Add(v); return "?"; }
        return f.Op switch
        {
            "en" => $"{col} IN ({string.Join(", ", f.Valores.Select(P))})",
            "=" or "<>" or ">" or ">=" or "<" or "<=" => $"{col} {f.Op} {P(f.Valores[0])}",
            "entre" => $"{col} BETWEEN {P(f.Valores[0])} AND {P(f.Valores[1])}",
            "contiene" => $"contains(lower(CAST({col} AS VARCHAR)), lower({P(f.Valores[0])}))",
            "empiezaCon" => $"starts_with(lower(CAST({col} AS VARCHAR)), lower({P(f.Valores[0])}))",
            "vacio" => $"({col} IS NULL OR CAST({col} AS VARCHAR) = '')",
            "noVacio" => $"({col} IS NOT NULL AND CAST({col} AS VARCHAR) <> '')",
            _ => throw new ErrorModelo($"Operador no admitido: {f.Op}")
        };
    }

    // =====================================================================
    // Relaciones y uniones
    // =====================================================================
    List<Arista> Aristas()
    {
        var r = new List<Arista>();
        for (int i = 0; i < _def.Relaciones.Count; i++)
        {
            var rel = _def.Relaciones[i];
            // Una relación muchos-muchos no se recorre: unir por ella multiplicaría las filas y los totales.
            if (!rel.Activa || rel.Cardinalidad == "muchos-muchos") continue;
            string d, h;
            try { d = NombreTabla(rel.DesdeTabla); h = NombreTabla(rel.HaciaTabla); } catch (ErrorModelo) { continue; }
            r.Add(new Arista(d, h, rel.DesdeColumna, rel.HaciaColumna, i));
            if (rel.Direccion == "doble" || rel.Cardinalidad == "uno-uno") r.Add(new Arista(h, d, rel.HaciaColumna, rel.DesdeColumna, i));
        }
        return r;
    }

    /// <summary>FROM y JOIN desde la tabla de hechos hasta todas las tablas necesarias, y el alias de cada una.</summary>
    (string From, Dictionary<string, string> Alias) Uniones(string t0, IEnumerable<string> necesarias)
    {
        var aristas = Aristas();
        var padre = new Dictionary<string, Arista>(StringComparer.OrdinalIgnoreCase);
        var visto = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { t0 };
        var cola = new Queue<string>(); cola.Enqueue(t0);
        var orden = new List<string>();
        while (cola.Count > 0)
        {
            var t = cola.Dequeue();
            foreach (var a in aristas.Where(a => a.De.Equals(t, StringComparison.OrdinalIgnoreCase)))
                if (visto.Add(a.A)) { padre[a.A] = a; cola.Enqueue(a.A); }
        }
        var usadas = new List<Arista>();
        var enCamino = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { t0 };
        foreach (var n in necesarias.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            if (enCamino.Contains(n)) continue;
            if (!padre.ContainsKey(n))
            {
                var muchos = _def.Relaciones.FirstOrDefault(r => r.Activa && r.Cardinalidad == "muchos-muchos" &&
                    (r.DesdeTabla.Equals(n, StringComparison.OrdinalIgnoreCase) || r.HaciaTabla.Equals(n, StringComparison.OrdinalIgnoreCase)));
                throw new ErrorModelo(muchos is null
                    ? $"No hay una relación activa que lleve de «{t0}» a «{n}». Cree la relación en el modelo (o actívela)."
                    : $"No hay una relación que lleve de «{t0}» a «{n}» y se pueda usar para filtrar: {muchos.DesdeTabla}[{muchos.DesdeColumna}] → " +
                      $"{muchos.HaciaTabla}[{muchos.HaciaColumna}] es muchos a muchos. Use una tabla puente o unifique las tablas.");
            }
            var camino = new Stack<Arista>();
            for (var t = n; !t.Equals(t0, StringComparison.OrdinalIgnoreCase); t = padre[t].De) camino.Push(padre[t]);
            foreach (var a in camino)
            {
                if (enCamino.Add(a.A))
                {
                    var est = _estado!.RelacionDe(_def.Relaciones[a.Rel]) ?? _estado.Relaciones.ElementAtOrDefault(a.Rel);
                    if (est is { Valida: false })
                        throw new ErrorModelo($"La relación {a.De}[{a.ColDe}] → {a.A}[{a.ColA}] no es válida: {est.Mensaje}");
                    usadas.Add(a);
                }
            }
        }
        var alias = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) { [t0] = "x0" };
        var sb = new StringBuilder($"FROM {Ref(t0)} AS x0");
        foreach (var a in usadas)
        {
            alias[a.A] = $"x{alias.Count}";
            sb.Append($" LEFT JOIN {Ref(a.A)} AS {alias[a.A]} ON {alias[a.De]}.{Q(a.ColDe)} = {alias[a.A]}.{Q(a.ColA)}");
        }
        return (sb.ToString(), alias);
    }

    // =====================================================================
    // Medidas
    // =====================================================================
    static readonly HashSet<string> Agregaciones = new() { "SUM", "AVERAGE", "AVG", "MIN", "MAX", "COUNT", "DISTINCTCOUNT", "COUNTROWS" };

    Nodo ArbolMedida(string nombre, Stack<string> pila)
    {
        if (!_medidas.TryGetValue(nombre, out var m)) throw new ErrorModelo($"La medida [{nombre}] no existe.");
        if (pila.Contains(m.Nombre, StringComparer.OrdinalIgnoreCase))
            throw new ErrorModelo($"La medida [{m.Nombre}] se refiere a sí misma (ciclo: {string.Join(" → ", pila.Reverse())} → {m.Nombre}).");
        return Analizador.Analizar(m.Expresion);
    }

    string CompilarMedida(Nodo n, List<Mod> ctx, Stack<string> pila)
    {
        var comp = new CompiladorFila(
            col => throw new ErrorModelo($"{col.Tabla}[{col.Nombre}] debe ir dentro de una agregación, por ejemplo suma({col.Tabla}[{col.Nombre}]).", col.Pos),
            r => throw new ErrorModelo($"No se puede usar [{r.Nombre}] aquí.", r.Pos),
            nodo => Gancho(nodo, ctx, pila));
        return comp.Compilar(n);
    }

    string? Gancho(Nodo n, List<Mod> ctx, Stack<string> pila)
    {
        switch (n)
        {
            // Un parámetro es un número: el valor elegido en el informe (o el inicial).
            case Ref r when EsParametro(r.Nombre): return Literal(_valores[_parametros[r.Nombre].Nombre]);
            case Ref r:
            {
                var arbol = ArbolMedida(r.Nombre, pila);
                pila.Push(_medidas[r.Nombre].Nombre);
                try { return "(" + CompilarMedida(arbol, ctx, pila) + ")"; } finally { pila.Pop(); }
            }
            case Llamada c when Agregaciones.Contains(c.Nombre): return RegistrarAgregacion(c, ctx);
            case Llamada { Nombre: "CALCULATE" } c:
            {
                if (c.Args.Count < 1) throw new ErrorModelo("calcular() necesita una expresión.", c.Pos);
                var nuevos = new List<Mod>();
                foreach (var a in c.Args.Skip(1)) ModificadoresDe(a, nuevos);
                return CompilarMedida(c.Args[0], ctx.Concat(nuevos).ToList(), pila);
            }
            case Llamada { Nombre: "ALL" or "REMOVEFILTERS" or "FILTER" or "VALUES" } c:
                throw new ErrorModelo($"{FuncionesEspanol.Espanol(c.Nombre)}() solo puede usarse dentro de calcular() o como condición de una agregación.", c.Pos);
            default: return null;
        }
    }

    void ModificadoresDe(Nodo a, List<Mod> destino)
    {
        switch (a)
        {
            case Llamada { Nombre: "ALL" or "REMOVEFILTERS" } c:
                if (c.Args.Count == 0) throw new ErrorModelo($"{FuncionesEspanol.Espanol(c.Nombre)}() sin argumentos no se admite: indique una tabla o una columna.", c.Pos);
                foreach (var x in c.Args)
                    destino.Add(x switch
                    {
                        Nombre nom => new ModTodaTabla(NombreTabla(nom.Texto)),
                        Col col => ResolverCampo(col.Tabla, col.Nombre) is var f ? new ModTodaColumna(f.Tabla, f.Col) : throw new InvalidOperationException(),
                        _ => throw new ErrorModelo($"{FuncionesEspanol.Espanol(c.Nombre)}() espera una tabla o una columna.", x.Pos)
                    });
                break;
            case Binario { Op: "AND" } b: ModificadoresDe(b.Izq, destino); ModificadoresDe(b.Der, destino); break;
            case Binario b when b.Op is "=" or "<>" or "<" or "<=" or ">" or ">=" && b.Izq is Col col:
            {
                var c = ResolverCampo(col.Tabla, col.Nombre);
                destino.Add(new ModFiltro(new Filtro(c.Tabla, c.Col, c.Tipo, b.Op, new List<object> { Constante(b.Der, c) })));
                break;
            }
            case EnLista e when e.E is Col col:
            {
                var c = ResolverCampo(col.Tabla, col.Nombre);
                destino.Add(new ModFiltro(new Filtro(c.Tabla, c.Col, c.Tipo, "en", e.Items.Select(i => Constante(i, c)).ToList())));
                break;
            }
            default:
                throw new ErrorModelo("Condición no admitida. Use Tabla[Columna] = valor, Tabla[Columna] en {…} o sin_filtrar(tabla o columna).", a.Pos);
        }
    }

    object Constante(Nodo n, Campo c)
    {
        string texto = n switch
        {
            Num x => x.Texto,
            Txt x => x.Valor,
            Logico x => x.Valor ? "true" : "false",
            Unario { Op: "-", E: Num x } => "-" + x.Texto,
            Ref r when EsParametro(r.Nombre) => _valores[_parametros[r.Nombre].Nombre].ToString("R", CultureInfo.InvariantCulture),
            _ => throw new ErrorModelo("El valor de una condición debe ser un número, un texto, verdadero/falso o un parámetro.", n.Pos)
        };
        return Tipado(c.Tipo, texto, $"«{c.Tabla}[{c.Col}]»");
    }

    string RegistrarAgregacion(Llamada c, List<Mod> ctx)
    {
        string func = c.Nombre == "AVG" ? "AVERAGE" : c.Nombre;
        string tabla; string? col = null;
        if (c.Args.Count != 1) throw new ErrorModelo($"{FuncionesEspanol.Espanol(c.Nombre)}() necesita la columna (y, si se quiere, condiciones detrás).", c.Pos);
        if (func == "COUNTROWS")
        {
            tabla = c.Args[0] switch
            {
                Nombre n => NombreTabla(n.Texto),
                _ => throw new ErrorModelo("filas() espera una tabla, por ejemplo filas(Ventas).", c.Pos)
            };
        }
        else
        {
            if (c.Args[0] is not Col cc) throw new ErrorModelo($"{FuncionesEspanol.Espanol(c.Nombre)}() espera una columna, por ejemplo {FuncionesEspanol.Espanol(c.Nombre)}(Ventas[Importe]).", c.Args[0].Pos);
            var f = ResolverCampo(cc.Tabla, cc.Nombre);
            if (func is "SUM" or "AVERAGE" && !Numerico(f.Tipo))
                throw new ErrorModelo($"{FuncionesEspanol.Espanol(c.Nombre)}() necesita una columna numérica y {f.Tabla}[{f.Col}] es {f.Tipo}. Conviértala con el paso «Cambiar tipo» de la tabla.", cc.Pos);
            tabla = f.Tabla; col = f.Col;
        }
        var clave = $"{func}|{tabla}|{col}|{string.Join(";", ctx.Select(Describir))}";
        var existente = _bloques.FirstOrDefault(b => Clave(b) == clave);
        if (existente is not null) return $"b{existente.Id}.v";
        if (_bloques.Count >= MaxBloques) throw new ErrorModelo($"La consulta necesita demasiados cálculos distintos (máx. {MaxBloques}).");
        var nuevo = new Bloque { Id = _bloques.Count, Func = func, Tabla = tabla, Col = col, Mods = ctx.ToList() };
        _bloques.Add(nuevo);
        return $"b{nuevo.Id}.v";
    }

    static string Describir(Mod m) => m switch
    {
        ModTodaTabla t => $"ALL:{t.Tabla}",
        ModTodaColumna c => $"ALLC:{c.Tabla}.{c.Col}",
        ModFiltro f => $"F:{f.F.Tabla}.{f.F.Col}{f.F.Op}{string.Join(",", f.F.Valores)}",
        _ => ""
    };
    static string Clave(Bloque b) => $"{b.Func}|{b.Tabla}|{b.Col}|{string.Join(";", b.Mods.Select(Describir))}";

    /// <summary>Dimensiones y filtros efectivos de un bloque tras aplicar su contexto (ALL quita; un filtro de CALCULATE sustituye).</summary>
    (List<int> Dims, List<Filtro> Filtros) Efectivo(IEnumerable<Mod> mods)
    {
        var dims = Enumerable.Range(0, _dims.Count).ToList();
        var fs = new List<Filtro>(_filtros);
        foreach (var m in mods)
            switch (m)
            {
                case ModTodaTabla t:
                    dims.RemoveAll(i => _dims[i].Tabla.Equals(t.Tabla, StringComparison.OrdinalIgnoreCase));
                    fs.RemoveAll(f => f.Tabla.Equals(t.Tabla, StringComparison.OrdinalIgnoreCase)); break;
                case ModTodaColumna c:
                    dims.RemoveAll(i => _dims[i].Tabla.Equals(c.Tabla, StringComparison.OrdinalIgnoreCase) && _dims[i].Col.Equals(c.Col, StringComparison.OrdinalIgnoreCase));
                    fs.RemoveAll(f => f.Tabla.Equals(c.Tabla, StringComparison.OrdinalIgnoreCase) && f.Col.Equals(c.Col, StringComparison.OrdinalIgnoreCase)); break;
                case ModFiltro f:
                    dims.RemoveAll(i => _dims[i].Tabla.Equals(f.F.Tabla, StringComparison.OrdinalIgnoreCase) && _dims[i].Col.Equals(f.F.Col, StringComparison.OrdinalIgnoreCase));
                    fs.RemoveAll(x => x.Tabla.Equals(f.F.Tabla, StringComparison.OrdinalIgnoreCase) && x.Col.Equals(f.F.Col, StringComparison.OrdinalIgnoreCase));
                    fs.Add(f.F); break;
            }
        return (dims, fs);
    }

    string SqlBloque(string t0, string? agg, List<int> dims, List<Filtro> filtros)
    {
        var necesarias = dims.Select(i => _dims[i].Tabla).Concat(filtros.Select(f => f.Tabla)).Prepend(t0);
        var (from, alias) = Uniones(t0, necesarias);
        var sel = dims.Select(i => $"{alias[_dims[i].Tabla]}.{Q(_dims[i].Col)} AS d{i}").ToList();
        if (agg is not null) sel.Add($"{agg.Replace("{x0}", "x0")} AS v");
        var donde = filtros.Select(f => Condicion(f, alias[f.Tabla])).ToList();
        var sb = new StringBuilder();
        sb.Append(agg is null && dims.Count > 0 ? "SELECT DISTINCT " : "SELECT ").Append(string.Join(", ", sel.Count > 0 ? sel : new List<string> { "1 AS _p" }));
        sb.Append(' ').Append(from);
        if (donde.Count > 0) sb.Append(" WHERE ").Append(string.Join(" AND ", donde));
        if (agg is not null && dims.Count > 0) sb.Append(" GROUP BY ").Append(string.Join(", ", Enumerable.Range(1, dims.Count)));
        return sb.ToString();
    }

    string Agregado(Bloque b) => b.Func switch
    {
        "SUM" => $"sum(CAST(x0.{Q(b.Col!)} AS DOUBLE))",
        "AVERAGE" => $"avg(CAST(x0.{Q(b.Col!)} AS DOUBLE))",
        "MIN" => $"min(x0.{Q(b.Col!)})",
        "MAX" => $"max(x0.{Q(b.Col!)})",
        "COUNT" => $"count(x0.{Q(b.Col!)})",
        "DISTINCTCOUNT" => $"count(DISTINCT x0.{Q(b.Col!)})",
        "COUNTROWS" => "count(*)",
        _ => throw new ErrorModelo($"Agregación no admitida: {b.Func}")
    };

    // =====================================================================
    // Construcción
    // =====================================================================
    public PlanConsulta Construir(ConsultaModelo q)
    {
        _dims = new(); _filtros = new(); _bloques.Clear(); _ps.Clear();
        _valores = ValoresDe(q.Parametros);

        // Dimensiones y filtros
        foreach (var d in q.Dimensiones)
        {
            var c = ResolverCampo(d);
            if (_dims.Any(x => x.Tabla == c.Tabla && x.Col == c.Col)) throw new ErrorModelo($"La dimensión {c.Tabla}[{c.Col}] está repetida.");
            _dims.Add(c);
        }
        foreach (var f in q.Filtros)
        {
            var r = ResolverFiltro(f);
            if (r.Op == "en" && r.Valores.Count == 0) continue; // segmentación sin selección = sin filtro
            _filtros.Add(r);
        }
        if (q.Medidas.Count == 0 && q.Dimensiones.Count == 0) throw new ErrorModelo("Elija al menos una dimensión o una medida.");
        if (q.Medidas.Count > 40) throw new ErrorModelo("Demasiadas medidas en una consulta (máx. 40).");

        // Medidas → expresiones sobre bloques
        var salidas = new List<(string Nombre, string Expr)>();
        foreach (var m in q.Medidas)
        {
            Nodo arbol; string nombre;
            var pila = new Stack<string>();
            if (!string.IsNullOrWhiteSpace(m.Medida))
            {
                arbol = ArbolMedida(m.Medida!, pila);
                nombre = m.Alias ?? _medidas[m.Medida!].Nombre;
                pila.Push(_medidas[m.Medida!].Nombre);
            }
            else if (!string.IsNullOrWhiteSpace(m.Expresion))
            {
                arbol = Analizador.Analizar(m.Expresion!);
                nombre = m.Alias ?? m.Expresion!;
            }
            else throw new ErrorModelo("Cada medida necesita un nombre de medida o una expresión.");
            if (salidas.Any(s => s.Nombre.Equals(nombre, StringComparison.OrdinalIgnoreCase)))
                throw new ErrorModelo($"La medida «{nombre}» está repetida; use un alias distinto.");
            salidas.Add((nombre, CompilarMedida(arbol, new List<Mod>(), pila)));
        }

        // Presencia: combinaciones de dimensiones que existen en cada tabla de hechos usada
        var tablasHechos = _bloques.Select(b => b.Tabla).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        if (tablasHechos.Count == 0 && _dims.Count > 0)
            tablasHechos.Add(_dims[0].Tabla); // solo dimensiones: se listan las combinaciones de la primera tabla
        var cte = new List<string>();
        var todas = Enumerable.Range(0, _dims.Count).ToList();
        for (int i = 0; i < tablasHechos.Count && _dims.Count > 0; i++)
            cte.Add($"p{i} AS ({SqlBloque(tablasHechos[i], null, todas, _filtros)})");
        var colsDim = string.Join(", ", todas.Select(i => $"d{i}"));
        if (_dims.Count > 0)
            cte.Add($"sp AS ({string.Join(" UNION ", tablasHechos.Select((_, i) => $"SELECT {colsDim} FROM p{i}"))})");
        else cte.Add("sp AS (SELECT 1 AS _s)");

        // Bloques de medida
        foreach (var b in _bloques)
        {
            var (dims, filtros) = Efectivo(b.Mods);
            cte.Add($"b{b.Id} AS ({SqlBloque(b.Tabla, Agregado(b), dims, filtros)})");
        }

        // Resultado base
        var sel = new List<string>();
        for (int i = 0; i < _dims.Count; i++) sel.Add($"sp.d{i} AS c{i}");
        for (int j = 0; j < salidas.Count; j++) sel.Add($"{salidas[j].Expr} AS m{j}");
        var from = new StringBuilder("FROM sp");
        foreach (var b in _bloques)
        {
            var (dims, _) = Efectivo(b.Mods);
            var on = dims.Count == 0 ? "TRUE" : string.Join(" AND ", dims.Select(i => $"b{b.Id}.d{i} IS NOT DISTINCT FROM sp.d{i}"));
            from.Append($" LEFT JOIN b{b.Id} ON {on}");
        }
        cte.Add($"res AS (SELECT {string.Join(", ", sel)} {from})");

        // Cálculos rápidos sobre el resultado
        var columnas = new List<ColumnaResultado>();
        foreach (var d in _dims) columnas.Add(new ColumnaResultado($"{d.Tabla}[{d.Col}]", d.Tipo, "dimension"));
        foreach (var s in salidas) columnas.Add(new ColumnaResultado(s.Nombre, "DOUBLE", "medida"));
        var extra = new List<string>();
        var aliasCalculo = new List<string>();
        var particion = _dims.Count > 1 ? "PARTITION BY " + string.Join(", ", Enumerable.Range(1, _dims.Count - 1).Select(i => $"c{i}")) : "";
        foreach (var cr in q.CalculosRapidos)
        {
            int j = salidas.FindIndex(s => s.Nombre.Equals(cr.Medida, StringComparison.OrdinalIgnoreCase));
            if (j < 0) throw new ErrorModelo($"El cálculo rápido se refiere a la medida «{cr.Medida}», que no está en la consulta.");
            var m = $"m{j}";
            string necesitaDim() => _dims.Count == 0 ? throw new ErrorModelo($"El cálculo «{cr.Tipo}» necesita al menos una dimensión para ordenar.") : "";
            string expr;
            switch (cr.Tipo)
            {
                case "porcentajeTotal": expr = $"CAST({m} AS DOUBLE) / NULLIF(SUM({m}) OVER (), 0)"; break;
                case "acumulado": necesitaDim(); expr = $"SUM({m}) OVER ({particion} ORDER BY c0 ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)"; break;
                case "variacion": necesitaDim(); expr = $"{m} - LAG({m}) OVER ({particion} ORDER BY c0)"; break;
                case "variacionPorcentual": necesitaDim(); expr = $"({m} - LAG({m}) OVER ({particion} ORDER BY c0)) / NULLIF(LAG({m}) OVER ({particion} ORDER BY c0), 0)"; break;
                case "mediaMovil":
                    necesitaDim();
                    if (cr.Ventana is < 2 or > 365) throw new ErrorModelo("La ventana de la media móvil debe estar entre 2 y 365.");
                    expr = $"AVG({m}) OVER ({particion} ORDER BY c0 ROWS BETWEEN {cr.Ventana - 1} PRECEDING AND CURRENT ROW)"; break;
                case "ranking": expr = $"CAST(RANK() OVER (ORDER BY {m} DESC NULLS LAST) AS BIGINT)"; break;
                default: throw new ErrorModelo($"El cálculo rápido «{cr.Tipo}» no existe.");
            }
            var nombre = cr.Alias ?? $"{cr.Medida} ({cr.Tipo})";
            if (columnas.Any(c => c.Nombre.Equals(nombre, StringComparison.OrdinalIgnoreCase))) throw new ErrorModelo($"El nombre «{nombre}» está repetido.");
            var alias = $"q{aliasCalculo.Count}";
            extra.Add($"{expr} AS {alias}");
            aliasCalculo.Add(alias);
            columnas.Add(new ColumnaResultado(nombre, "DOUBLE", "calculo"));
        }

        // Orden y límite
        var orden = new List<string>();
        foreach (var o in q.Orden)
        {
            string? alias = null;
            var idxD = _dims.FindIndex(d => $"{d.Tabla}[{d.Col}]".Equals(o.Campo.Trim(), StringComparison.OrdinalIgnoreCase));
            if (idxD >= 0) alias = $"c{idxD}";
            else
            {
                int k = columnas.FindIndex(c => c.Rol != "dimension" && c.Nombre.Equals(o.Campo, StringComparison.OrdinalIgnoreCase));
                if (k >= 0) alias = k - _dims.Count < salidas.Count ? $"m{k - _dims.Count}" : $"q{k - _dims.Count - salidas.Count}";
            }
            if (alias is null) throw new ErrorModelo($"No se puede ordenar por «{o.Campo}»: no está en la consulta.");
            orden.Add($"{alias} {(o.Descendente ? "DESC" : "ASC")} NULLS LAST");
        }
        if (orden.Count == 0 && _dims.Count > 0) orden = Enumerable.Range(0, _dims.Count).Select(i => $"c{i} ASC NULLS LAST").ToList();
        int limite = Math.Clamp(q.Limite <= 0 ? 1000 : q.Limite, 1, MaxFilas);

        var final = new StringBuilder();
        final.Append("WITH ").Append(string.Join(", ", cte)).Append(" SELECT res.*");
        if (extra.Count > 0) final.Append(", ").Append(string.Join(", ", extra));
        final.Append(" FROM res");
        if (orden.Count > 0) final.Append(" ORDER BY ").Append(string.Join(", ", orden));
        final.Append(" LIMIT ").Append(limite + 1);

        return new PlanConsulta(final.ToString(), _ps.ToList(), columnas, _dims.Count, salidas.Count, limite);
    }

    /// <summary>Comprueba una medida sin ejecutarla: sintaxis, funciones, referencias y, si hay datos cargados, tablas y columnas.</summary>
    public void Validar(string expresion, string? nombreMedida = null)
    {
        _dims = new(); _filtros = new(); _bloques.Clear(); _ps.Clear();
        var pila = new Stack<string>();
        if (nombreMedida is not null) pila.Push(nombreMedida);
        var arbol = Analizador.Analizar(expresion);
        if (_estado is null) { ValidarSinDatos(arbol); return; }
        CompilarMedida(arbol, new List<Mod>(), pila);
    }

    /// <summary>Sin datos cargados solo se pueden comprobar sintaxis, funciones y medidas referenciadas.</summary>
    void ValidarSinDatos(Nodo n)
    {
        switch (n)
        {
            case Llamada c:
                if (!Agregaciones.Contains(c.Nombre) && c.Nombre is not ("CALCULATE" or "ALL" or "REMOVEFILTERS") && !CompiladorFila.FuncionesFila.Contains(c.Nombre))
                    throw new ErrorModelo($"La función «{FuncionesEspanol.Espanol(c.Nombre)}» no existe.", c.Pos);
                foreach (var a in c.Args) ValidarSinDatos(a);
                break;
            case Ref r when !_medidas.ContainsKey(r.Nombre) && !_parametros.ContainsKey(r.Nombre):
                throw new ErrorModelo($"La medida o el parámetro [{r.Nombre}] no existe.", r.Pos);
            case Binario b: ValidarSinDatos(b.Izq); ValidarSinDatos(b.Der); break;
            case Unario u: ValidarSinDatos(u.E); break;
            case EnLista e: ValidarSinDatos(e.E); foreach (var i in e.Items) ValidarSinDatos(i); break;
        }
    }
}
