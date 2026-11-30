using System.Globalization;
using System.Text;
using SolarisBi.Aplicacion.Motor;

namespace SolarisBi.Infraestructura.Motor;

/// <summary>
/// CSV con este formato: separador «;», coma decimal sin separador de millares, UTF-8 con BOM, sí/no como 1/0.
/// Un texto que empieza por = + - @ (o tabulador) lleva un apóstrofo para que Excel no lo ejecute como fórmula;
/// los números negativos son números y no se tocan.
/// </summary>
public static class ExportacionCsv
{
    static readonly char[] Peligrosos = { '=', '+', '-', '@', '\t', '\r' };

    public static string Campo(object? v)
    {
        switch (v)
        {
            case null: return "";
            case bool b: return b ? "1" : "0";
            case double d: return d.ToString("0.###############", CultureInfo.InvariantCulture).Replace('.', ',');
            case float f: return f.ToString("0.#######", CultureInfo.InvariantCulture).Replace('.', ',');
            case decimal m: return m.ToString(CultureInfo.InvariantCulture).Replace('.', ',');
            case sbyte or byte or short or ushort or int or uint or long or ulong:
                return Convert.ToString(v, CultureInfo.InvariantCulture)!;
            default: return Texto(Convert.ToString(v, CultureInfo.InvariantCulture) ?? "");
        }
    }

    static string Texto(string s)
    {
        if (s.Length > 0 && Peligrosos.Contains(s[0])) s = "'" + s;
        return s.IndexOfAny(new[] { ';', '"', '\n', '\r' }) >= 0 ? "\"" + s.Replace("\"", "\"\"") + "\"" : s;
    }

    public static string Generar(ResultadoConsulta r)
    {
        var sb = new StringBuilder();
        void Linea(IEnumerable<string> campos) => sb.Append(string.Join(';', campos)).Append("\r\n");
        Linea(r.Columnas.Select(c => Texto(c.Nombre)));
        foreach (var f in r.Filas) Linea(f.Select(Campo));
        if (r.Total is not null) Linea(r.Total.Select(Campo));
        return sb.ToString();
    }

    public static byte[] Bytes(ResultadoConsulta r) =>
        Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(Generar(r))).ToArray();
}
