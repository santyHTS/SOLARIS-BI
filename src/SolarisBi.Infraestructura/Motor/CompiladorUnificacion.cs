using SolarisBi.Aplicacion.Motor;
using SolarisBi.Infraestructura.Motor.Expresiones;

namespace SolarisBi.Infraestructura.Motor;

/// <summary>Una unificación traducida a SQL: columnas del resultado, de dónde sale cada una y avisos sobre la estructura.</summary>
public sealed record ResultadoUnificacion(
    string Sql, List<(string Nombre, string Tipo)> Columnas, Dictionary<string, string> Procedencia,
    string RefPrincipal, string RefSecundaria, List<(string Izq, string Der)> Claves, List<string> Avisos);

/// <summary>
/// Traduce una unificación de dos tablas del modelo a una consulta SQL. Las tablas de origen solo se leen.
/// En las combinaciones derecha y completa la columna clave toma el valor de la tabla que lo tenga, para no perder
/// la clave de las filas que solo están en la secundaria.
/// </summary>
public static class CompiladorUnificacion
{
    public static readonly string[] Tipos = { "interna", "izquierda", "derecha", "completa", "anexar" };

    static string I(string s) => CompiladorFila.Ident(s);
    static readonly StringComparer Igual = StringComparer.OrdinalIgnoreCase;

    public static bool Numerico(string t) =>
        t.StartsWith("BIGINT") || t.StartsWith("INTEGER") || t.StartsWith("DOUBLE") || t.StartsWith("DECIMAL") || t.StartsWith("HUGEINT")
        || t.StartsWith("SMALLINT") || t.StartsWith("TINYINT") || t.StartsWith("FLOAT") || t.StartsWith("UBIGINT") || t.StartsWith("UINTEGER");
    public static bool Fecha(string t) => t.StartsWith("DATE") || t.StartsWith("TIMESTAMP");
    /// <summary>Dos tipos se pueden comparar con «=»: iguales, los dos numéricos o los dos fechas.</summary>
    public static bool Compatibles(string a, string b) => a == b || (Numerico(a) && Numerico(b)) || (Fecha(a) && Fecha(b));

    public static ResultadoUnificacion Compilar(UnificacionTablas u, IContextoPasos ctx)
    {
        if (!Tipos.Contains(u.Tipo)) throw new ErrorModelo($"El tipo de unificación «{u.Tipo}» no existe ({string.Join(", ", Tipos)}).");
        if (string.IsNullOrWhiteSpace(u.Principal) || string.IsNullOrWhiteSpace(u.Secundaria))
            throw new ErrorModelo("Elige la tabla principal y la secundaria.");
        if (Igual.Equals(u.Principal.Trim(), u.Secundaria.Trim())) throw new ErrorModelo("La tabla principal y la secundaria deben ser distintas.");

        var izq = ctx.RefTabla(u.Principal);
        var der = ctx.RefTabla(u.Secundaria);
        var ci = ctx.Describir($"SELECT * FROM {izq}");
        var cd = ctx.Describir($"SELECT * FROM {der}");
        var avisos = new List<string>();
        var procedencia = new Dictionary<string, string>(Igual);
        var claves = new List<(string Izq, string Der)>();
        string sql;

        if (u.Tipo == "anexar")
        {
            var comunes = ci.Where(a => cd.Any(b => Igual.Equals(a.Nombre, b.Nombre))).ToList();
            if (comunes.Count == 0)
                throw new ErrorModelo($"«{u.Principal}» y «{u.Secundaria}» no tienen ninguna columna con el mismo nombre: para anexar filas las dos tablas necesitan una estructura compatible.");
            foreach (var a in comunes)
            {
                var b = cd.First(x => Igual.Equals(x.Nombre, a.Nombre));
                if (!Compatibles(a.Tipo, b.Tipo))
                    avisos.Add($"La columna «{a.Nombre}» es {a.Tipo} en «{u.Principal}» y {b.Tipo} en «{u.Secundaria}»: el resultado la guardará con un tipo común (normalmente texto).");
            }
            var sueltas = ci.Count + cd.Count - 2 * comunes.Count;
            if (sueltas > 0) avisos.Add($"{sueltas} columnas solo existen en una de las dos tablas: en las filas de la otra quedarán vacías.");
            sql = $"SELECT * FROM {izq} UNION ALL BY NAME SELECT * FROM {der}";
            var resultado = ctx.Describir(sql);
            foreach (var c in resultado)
            {
                bool enI = ci.Any(x => Igual.Equals(x.Nombre, c.Nombre)), enD = cd.Any(x => Igual.Equals(x.Nombre, c.Nombre));
                procedencia[c.Nombre] = enI && enD ? $"{u.Principal}[{c.Nombre}] + {u.Secundaria}[{c.Nombre}]"
                    : enI ? $"{u.Principal}[{c.Nombre}]" : $"{u.Secundaria}[{c.Nombre}]";
            }
            return Elegir(u, sql, resultado, procedencia, izq, der, claves, avisos);
        }

        if (u.Claves is not { Count: > 0 }) throw new ErrorModelo("Elige al menos una pareja de columnas para combinar las tablas.");
        foreach (var k in u.Claves)
        {
            var a = Buscar(ci, k.Izquierda, u.Principal);
            var b = Buscar(cd, k.Derecha, u.Secundaria);
            if (!Compatibles(a.Tipo, b.Tipo))
                throw new ErrorModelo($"No se pueden combinar «{u.Principal}[{a.Nombre}]» ({a.Tipo}) y «{u.Secundaria}[{b.Nombre}]» ({b.Tipo}): los tipos de datos no son compatibles. Cambia el tipo de una de ellas con el paso «tipo» de su tabla.");
            claves.Add((a.Nombre, b.Nombre));
        }
        var union = u.Tipo switch { "interna" => "INNER JOIN", "izquierda" => "LEFT JOIN", "derecha" => "RIGHT JOIN", _ => "FULL JOIN" };
        var juntarClaves = u.Tipo is "derecha" or "completa";
        var clavesDer = claves.Select(k => k.Der).ToHashSet(Igual);
        var seleccion = new List<string>();
        var nombres = new HashSet<string>(Igual);
        foreach (var c in ci)
        {
            var k = claves.FindIndex(x => x.Izq == c.Nombre);
            seleccion.Add(k >= 0 && juntarClaves ? $"COALESCE(l.{I(c.Nombre)}, r.{I(claves[k].Der)}) AS {I(c.Nombre)}" : $"l.{I(c.Nombre)}");
            nombres.Add(c.Nombre);
            procedencia[c.Nombre] = k >= 0 ? $"{u.Principal}[{c.Nombre}] = {u.Secundaria}[{claves[k].Der}]" : $"{u.Principal}[{c.Nombre}]";
        }
        foreach (var c in cd.Where(c => !clavesDer.Contains(c.Nombre)))
        {
            var final = nombres.Contains(c.Nombre) ? $"{c.Nombre}_{u.Secundaria}" : c.Nombre;
            for (var n = 2; nombres.Contains(final); n++) final = $"{c.Nombre}_{u.Secundaria}_{n}";
            nombres.Add(final);
            seleccion.Add($"r.{I(c.Nombre)} AS {I(final)}");
            procedencia[final] = $"{u.Secundaria}[{c.Nombre}]";
        }
        var on = string.Join(" AND ", claves.Select(k => $"l.{I(k.Izq)} = r.{I(k.Der)}"));
        sql = $"SELECT {string.Join(", ", seleccion)} FROM {izq} AS l {union} {der} AS r ON {on}";
        return Elegir(u, sql, ctx.Describir(sql), procedencia, izq, der, claves, avisos);
    }

    static (string Nombre, string Tipo) Buscar(List<(string Nombre, string Tipo)> cols, string nombre, string tabla)
    {
        var c = cols.FirstOrDefault(x => Igual.Equals(x.Nombre, (nombre ?? "").Trim()));
        return c.Nombre is null
            ? throw new ErrorModelo($"La columna «{nombre}» no existe en «{tabla}». Columnas: {string.Join(", ", cols.Select(x => x.Nombre))}.")
            : c;
    }

    /// <summary>Si se eligieron columnas, el resultado se queda solo con ellas, en ese orden.</summary>
    static ResultadoUnificacion Elegir(UnificacionTablas u, string sql, List<(string Nombre, string Tipo)> cols, Dictionary<string, string> procedencia,
        string izq, string der, List<(string Izq, string Der)> claves, List<string> avisos)
    {
        if (u.Columnas is not { Count: > 0 }) return new(sql, cols, procedencia, izq, der, claves, avisos);
        var elegidas = new List<string>();
        foreach (var n in u.Columnas)
        {
            var c = cols.FirstOrDefault(x => Igual.Equals(x.Nombre, n));
            if (c.Nombre is null)
                throw new ErrorModelo($"La columna «{n}» no está en el resultado de la unificación. Columnas: {string.Join(", ", cols.Select(x => x.Nombre))}.");
            if (!elegidas.Contains(c.Nombre)) elegidas.Add(c.Nombre);
        }
        var final = $"SELECT {string.Join(", ", elegidas.Select(I))} FROM ({sql}) AS u";
        var columnas = elegidas.Select(n => cols.First(c => c.Nombre == n)).ToList();
        var origen = procedencia.Where(p => elegidas.Contains(p.Key, Igual)).ToDictionary(p => p.Key, p => p.Value, Igual);
        return new(final, columnas, origen, izq, der, claves, avisos);
    }
}
