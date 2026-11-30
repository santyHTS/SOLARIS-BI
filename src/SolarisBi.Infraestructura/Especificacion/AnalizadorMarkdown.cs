using System.Text.RegularExpressions;
using Markdig;
using Markdig.Syntax;
using Markdig.Syntax.Inlines;
using SolarisBi.Aplicacion.Especificacion;

namespace SolarisBi.Infraestructura.Especificacion;

/// <summary>Lee un Markdown de especificación y extrae lo que la plataforma necesita. Nunca devuelve secretos.</summary>
public class AnalizadorMarkdown : IAnalizadorEspecificacion
{
    static readonly (string Tipo, Regex Patron)[] Fuentes =
    {
        ("BigQuery",   new(@"\bbig\s?query\b|\bBQCOL\b", RegexOptions.IgnoreCase)),
        ("SqlServer",  new(@"sql\s?server|\bLocalDB\b", RegexOptions.IgnoreCase)),
        ("MySql",      new(@"\bmysql\b|\bmariadb\b", RegexOptions.IgnoreCase)),
        ("PostgreSql", new(@"postgres(ql)?\b", RegexOptions.IgnoreCase)),
        ("MongoDb",    new(@"\bmongo(db)?\b", RegexOptions.IgnoreCase)),
        ("Excel",      new(@"\bexcel\b|\.xlsx?\b", RegexOptions.IgnoreCase)),
        ("Csv",        new(@"\bcsv\b", RegexOptions.IgnoreCase)),
        ("Odbc",       new(@"\bodbc\b|\bDSN\b", RegexOptions.IgnoreCase)),
    };

    static readonly (string Nombre, Regex Patron)[] Visuales =
    {
        ("Tarjeta KPI", new(@"\bkpi\b|tarjeta[s]? de indicador", RegexOptions.IgnoreCase)),
        ("Gráfica de barras", new(@"\bbarras?\b", RegexOptions.IgnoreCase)),
        ("Gráfica de líneas", new(@"\bl[ií]neas?\b|evolutivo|tendencia", RegexOptions.IgnoreCase)),
        ("Dispersión", new(@"dispersi[oó]n", RegexOptions.IgnoreCase)),
        ("Medidor", new(@"\bmedidor\b", RegexOptions.IgnoreCase)),
        ("Mapa de calor", new(@"mapa de calor|sem[aá]foro", RegexOptions.IgnoreCase)),
        ("Tabla / matriz", new(@"\btabla\b|\bmatriz\b|ranking", RegexOptions.IgnoreCase)),
        ("Selección cruzada", new(@"selecci[oó]n cruzada", RegexOptions.IgnoreCase)),
    };

    // Patrones de secretos: clave=valor, claves API, cadenas de conexión con contraseña.
    static readonly Regex[] Secretos =
    {
        new(@"(?i)\b(password|pwd|contrase[nñ]a|passwd|secret|token|api[_-]?key)\b\s*[:=]\s*(?<v>[^\s`'""<>;,]{4,})"),
        new(@"\bsk-[A-Za-z0-9_\-]{16,}"),
        new(@"\bAKIA[0-9A-Z]{16}\b"),
        new(@"(?i)(?<=\bpassword=)[^;\s`'""]+"),
    };

    static readonly Regex VariableEntorno = new(@"\b(SOLARIS_[A-Za-z0-9_]+|GAIA_DATOS|ASPNETCORE_ENVIRONMENT)\b");
    static readonly Regex TablaBq = new(@"\b[A-Za-z][\w-]*\.[A-Za-z][\w-]*(\.[A-Za-z][\w-]*)?\b");

    public ResultadoAnalisis Analizar(string markdown)
    {
        var r = new ResultadoAnalisis();
        var (saneado, n) = Tachar(markdown);
        r.MarkdownSaneado = saneado;
        r.SecretosTachados = n;
        if (n > 0)
            r.Avisos.Add($"Se tacharon {n} posibles secretos del documento. Configúralos en Conexiones, no en el Markdown.");

        var doc = Markdown.Parse(saneado, new MarkdownPipelineBuilder().UsePipeTables().Build());

        foreach (var h in doc.Descendants<HeadingBlock>())
        {
            var t = TextoPlano(h.Inline);
            if (string.IsNullOrWhiteSpace(t)) continue;
            if (h.Level == 1 && r.Titulo == "") r.Titulo = t;
            r.Secciones.Add(new SeccionDetectada(h.Level, t));
        }
        if (r.Titulo == "") r.Titulo = "Especificación sin título";

        foreach (var (tipo, patron) in Fuentes)
        {
            var m = patron.Match(saneado);
            if (m.Success) r.Fuentes.Add(new FuenteDetectada(tipo, m.Value));
        }

        foreach (var c in doc.Descendants<CodeInline>())
        {
            var s = c.Content;
            if (VariableEntorno.IsMatch(s))
            {
                var v = VariableEntorno.Match(s).Value;
                if (!r.VariablesEntorno.Contains(v)) r.VariablesEntorno.Add(v);
            }
            else if (EsNombreDeTabla(s))
            {
                if (!r.Tablas.Any(t => t.Nombre == s))
                    r.Tablas.Add(new TablaDetectada(s, "mencionada en el documento"));
            }
        }

        foreach (var linea in saneado.Split('\n'))
        {
            var l = linea.Trim();
            if (Regex.IsMatch(l, @"(?i)m[oó]dulo|vertical|marca\b") && l.StartsWith('|') == false && l.Length < 160)
            {
                var limpio = Regex.Replace(l, @"[#*`>\-]", "").Trim();
                if (limpio.Length > 8 && r.Modulos.Count < 40 && !r.Modulos.Contains(limpio)) r.Modulos.Add(limpio);
            }
            if (Regex.IsMatch(l, @"(?i)^\s*[-*]?\s*(nunca|ning[uú]n|siempre|no se|todo )") && l.Length < 220 && r.Reglas.Count < 40)
                r.Reglas.Add(Regex.Replace(l, @"^[-*\s]+", ""));
        }

        foreach (var (nombre, patron) in Visuales)
            if (patron.IsMatch(saneado)) r.Visualizaciones.Add(nombre);

        if (r.Fuentes.Count == 0) r.Avisos.Add("No se detectó ninguna fuente de datos conocida: añade las conexiones a mano.");
        if (r.Tablas.Count == 0) r.Avisos.Add("No se detectaron tablas; el documento no las nombra entre comillas invertidas.");
        r.Avisos.Add("El documento no define fórmulas de indicadores: las medidas se crean en el editor de medidas.");
        return r;
    }

    /// <summary>«esquema.tabla»: descarta ficheros (.cs, .yml…) y código PascalCase como Clase.Miembro.</summary>
    static bool EsNombreDeTabla(string s)
    {
        if (!TablaBq.IsMatch(s) || s.StartsWith('.') || s.Contains(' ') || s.Contains('/')) return false;
        if (Regex.IsMatch(s, @"\.(cs|css|js|json|md|cmd|ps1|cshtml|sql|csproj|yml|yaml|txt|xml|html|py|fs)$", RegexOptions.IgnoreCase))
            return false;
        var partes = s.Split('.');
        // Clase.Miembro de C#: ambas partes en PascalCase sin guiones bajos ni cifras.
        bool Pascal(string x) => Regex.IsMatch(x, @"^[A-Z][a-z]+([A-Z][a-z]+)*$");
        return !partes.All(Pascal);
    }

    static (string, int) Tachar(string md)
    {
        int n = 0;
        foreach (var re in Secretos)
        {
            md = re.Replace(md, m =>
            {
                if (m.Value == "[SECRETO]") return m.Value; // ya tachado por otro patrón
                n++;
                var v = m.Groups["v"];
                if (v.Success)
                    return m.Value.Replace(v.Value, "[SECRETO]");
                return "[SECRETO]";
            });
        }
        return (md, n);
    }

    static string TextoPlano(ContainerInline? inline)
    {
        if (inline is null) return "";
        var partes = inline.Descendants().Select(i => i switch
        {
            LiteralInline l => l.Content.ToString(),
            CodeInline c => c.Content,
            _ => ""
        });
        return string.Concat(partes).Trim();
    }
}
