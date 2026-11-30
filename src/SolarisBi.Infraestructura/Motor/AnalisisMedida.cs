using SolarisBi.Aplicacion.Motor;
using SolarisBi.Infraestructura.Motor.Expresiones;

namespace SolarisBi.Infraestructura.Motor;

/// <summary>
/// Una parte de la medida (numerador, columna, filtro…). Si es calculable, la interfaz puede pedir su valor al motor.
/// Si la parte es otra medida, Definicion trae su fórmula.
/// </summary>
public record ParteMedida(string Rotulo, string Texto, bool Calculable, string? Definicion);

public record AnalisisDeMedida(string Operacion, string Estructura, List<ParteMedida> Partes, List<string> Columnas, List<string> Medidas);

/// <summary>
/// Explica cómo está construida una medida. Usa el mismo analizador que el motor, así lo que se muestra es lo que se calcula.
/// </summary>
public static class AnalisisMedida
{
    public static AnalisisDeMedida Analizar(DefinicionModelo def, EstadoModelo? estado, string expresion, string? nombre)
    {
        var arbol = Analizador.Analizar(expresion);
        new ConstructorConsultas(def, estado).Validar(expresion, nombre);

        var medidas = def.Medidas.GroupBy(m => m.Nombre, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);
        var formato = nombre is not null && medidas.TryGetValue(nombre, out var propia) ? propia.Formato : null;

        ParteMedida Parte(string rotulo, Nodo n)
        {
            var texto = Texto(n);
            var definicion = n is Ref r && medidas.TryGetValue(r.Nombre, out var m) ? m.Expresion : null;
            return new ParteMedida(rotulo, texto, Calculable(def, estado, n, texto), definicion);
        }

        var (operacion, partes, estructura) = Describir(arbol, formato, Parte);
        var columnas = new List<string>();
        var citadas = new List<string>();
        Recorrer(arbol, medidas, columnas, citadas, new HashSet<string>(StringComparer.OrdinalIgnoreCase), directas: true);
        return new AnalisisDeMedida(operacion, estructura ?? Texto(arbol), partes, columnas, citadas);
    }

    static (string Operacion, List<ParteMedida> Partes, string? Estructura) Describir(Nodo n, string? formato, Func<string, Nodo, ParteMedida> parte)
    {
        List<ParteMedida> Dos(string a, string b, Nodo x, Nodo y) => new() { parte(a, x), parte(b, y) };
        List<ParteMedida> Numeradas(string rotulo, IReadOnlyList<Nodo> args) => args.Select((a, i) => parte($"{rotulo} {i + 1}", a)).ToList();
        var division = formato == "porcentaje" ? "Porcentaje (división)" : "División";

        switch (n)
        {
            case Llamada { Nombre: "DIVIDE" } c when c.Args.Count is 2 or 3:
            {
                var partes = Dos("Numerador", "Denominador", c.Args[0], c.Args[1]);
                if (c.Args.Count == 3) partes.Add(parte("Si el denominador es 0", c.Args[2]));
                // Se enseña como una división: es como se lee.
                return (division, partes, $"{Texto(c.Args[0], 6)} / {Texto(c.Args[1], 7)}");
            }
            case Binario { Op: "/" } b: return (division, Dos("Numerador", "Denominador", b.Izq, b.Der), null);
            case Binario { Op: "*" } b when EsCien(b.Izq) || EsCien(b.Der): return ("Porcentaje (por 100)", Dos("Valor", "Factor", b.Izq, b.Der), null);
            case Binario { Op: "*" } b: return ("Multiplicación", Dos("Factor 1", "Factor 2", b.Izq, b.Der), null);
            case Binario { Op: "+" } b: return ("Suma de términos", Dos("Término 1", "Término 2", b.Izq, b.Der), null);
            case Binario { Op: "-" } b: return ("Resta", Dos("Minuendo", "Sustraendo", b.Izq, b.Der), null);
            case Llamada { Nombre: "SUM" } c: return ("Suma", new() { parte("Columna que se suma", c.Args[0]) }, null);
            case Llamada { Nombre: "AVERAGE" or "AVG" } c: return ("Promedio", new() { parte("Columna que se promedia", c.Args[0]) }, null);
            case Llamada { Nombre: "MIN" } c: return ("Mínimo", new() { parte("Columna", c.Args[0]) }, null);
            case Llamada { Nombre: "MAX" } c: return ("Máximo", new() { parte("Columna", c.Args[0]) }, null);
            case Llamada { Nombre: "COUNT" } c: return ("Recuento de valores", new() { parte("Columna que se cuenta", c.Args[0]) }, null);
            case Llamada { Nombre: "DISTINCTCOUNT" } c: return ("Recuento de distintos", new() { parte("Columna que se cuenta", c.Args[0]) }, null);
            case Llamada { Nombre: "COUNTROWS" } c: return ("Recuento de filas", new() { parte("Tabla", c.Args[0]) }, null);
            case Llamada { Nombre: "CALCULATE" } c when c.Args.Count > 0:
                return ("Cálculo con filtros", new[] { parte("Se calcula", c.Args[0]) }
                    .Concat(c.Args.Skip(1).Select((a, i) => parte($"Filtro {i + 1}", a))).ToList(), null);
            case Llamada { Nombre: "IF" } c when c.Args.Count is 2 or 3:
            {
                var partes = Dos("Condición", "Si se cumple", c.Args[0], c.Args[1]);
                if (c.Args.Count == 3) partes.Add(parte("Si no se cumple", c.Args[2]));
                return ("Condicional", partes, null);
            }
            case Llamada c: return ($"Función {c.Nombre}", Numeradas("Argumento", c.Args), null);
            case Ref r: return ("Usa otra medida", new() { parte("Medida", r) }, null);
            case Num or Txt or Logico: return ("Valor fijo", new(), null);
            case Binario b: return ($"Operación «{b.Op}»", Dos("Izquierda", "Derecha", b.Izq, b.Der), null);
            default: return ("Operación", new(), null);
        }
    }

    static bool EsCien(Nodo n) => n is Num { Texto: "100" };

    /// <summary>Una columna o una tabla sueltas no se pueden calcular solas; lo demás se prueba con el validador del motor.</summary>
    static bool Calculable(DefinicionModelo def, EstadoModelo? estado, Nodo n, string texto)
    {
        if (n is Col or Nombre or EnLista or Binario { Op: "=" or "<>" or "<" or "<=" or ">" or ">=" or "AND" or "OR" }) return false;
        try { new ConstructorConsultas(def, estado).Validar(texto); return true; }
        catch (ErrorModelo) { return false; }
    }

    /// <summary>Columnas (también las de las medidas citadas) y medidas que se citan directamente.</summary>
    static void Recorrer(Nodo n, Dictionary<string, Medida> medidas, List<string> columnas, List<string> citadas, HashSet<string> vistas, bool directas)
    {
        void Anotar(List<string> lista, string x) { if (!lista.Contains(x, StringComparer.OrdinalIgnoreCase)) lista.Add(x); }
        void Seguir(Nodo hijo) => Recorrer(hijo, medidas, columnas, citadas, vistas, directas);
        switch (n)
        {
            case Col c: Anotar(columnas, $"{c.Tabla}[{c.Nombre}]"); break;
            case Ref r when medidas.TryGetValue(r.Nombre, out var m):
                if (directas) Anotar(citadas, m.Nombre);
                if (vistas.Add(m.Nombre)) Recorrer(Analizador.Analizar(m.Expresion), medidas, columnas, citadas, vistas, directas: false);
                break;
            case Llamada { Nombre: "COUNTROWS" } c when c.Args is [Nombre t]: Anotar(columnas, $"{t.Texto} (filas)"); break;
            case Llamada c: foreach (var a in c.Args) Seguir(a); break;
            case Binario b: Seguir(b.Izq); Seguir(b.Der); break;
            case Unario u: Seguir(u.E); break;
            case EnLista e: Seguir(e.E); foreach (var i in e.Items) Seguir(i); break;
        }
    }

    // ---------- del árbol otra vez a texto ----------
    static int Prioridad(string op) => op switch { "OR" => 1, "AND" => 2, "+" or "-" or "&" => 5, "*" or "/" or "%" => 6, _ => 4 };

    static string Corchetes(string s) => "[" + s.Replace("]", "]]") + "]";

    static string Tabla(string t) =>
        t.Length > 0 && (char.IsLetter(t[0]) || t[0] == '_') && t.All(ch => char.IsLetterOrDigit(ch) || ch == '_') ? t : "'" + t.Replace("'", "''") + "'";

    public static string Texto(Nodo n, int exterior = 0)
    {
        switch (n)
        {
            case Num x: return x.Texto;
            case Txt x: return "\"" + x.Valor.Replace("\"", "\"\"") + "\"";
            case Logico x: return x.Valor ? "TRUE" : "FALSE";
            case Col x: return Tabla(x.Tabla) + Corchetes(x.Nombre);
            case Ref x: return Corchetes(x.Nombre);
            case Nombre x: return Tabla(x.Texto);
            case Llamada x: return $"{x.Nombre}({string.Join(", ", x.Args.Select(a => Texto(a)))})";
            case Unario x: return (x.Op == "NOT" ? "NOT " : x.Op) + Texto(x.E, 7);
            case EnLista x: return $"{Texto(x.E, 5)} IN {{{string.Join(", ", x.Items.Select(a => Texto(a)))}}}";
            case Binario x:
            {
                var p = Prioridad(x.Op);
                var s = $"{Texto(x.Izq, p)} {x.Op} {Texto(x.Der, p + 1)}";
                return p < exterior ? $"({s})" : s;
            }
            default: return "";
        }
    }
}
