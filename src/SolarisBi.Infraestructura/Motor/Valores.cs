using System.Globalization;
using DuckDB.NET.Data;

namespace SolarisBi.Infraestructura.Motor;

/// <summary>Conversión de valores entre los orígenes, el appender de DuckDB y la salida JSON.</summary>
public static class Valores
{
    /// <summary>Añade un valor a una fila del appender convirtiéndolo al tipo de la columna. Si no se puede, queda vacío y se cuenta.</summary>
    public static void Anexar(IDuckDBAppenderRow row, string tipo, object? v, ref long fallos)
    {
        switch (tipo)
        {
            case "BIGINT":
            {
                long? x = v switch
                {
                    null => null,
                    long l => l,
                    double d when d == Math.Floor(d) && Math.Abs(d) < 9e18 => (long)d,
                    decimal m when m == Math.Floor(m) => (long)m,
                    string s when long.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out var p) => p,
                    _ => null
                };
                if (x is null && v is not null) fallos++;
                if (x is { } xv) row.AppendValue(xv); else row.AppendNullValue();
                break;
            }
            case "DOUBLE":
            {
                double? x = v switch
                {
                    null => null,
                    long l => l,
                    double d => d,
                    decimal m => (double)m,
                    string s when double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out var p) => p,
                    _ => null
                };
                if (x is null && v is not null) fallos++;
                if (x is { } xv) row.AppendValue(xv); else row.AppendNullValue();
                break;
            }
            case "BOOLEAN":
            {
                bool? x = v switch { null => null, bool b => b, string s when bool.TryParse(s, out var p) => p, _ => null };
                if (x is null && v is not null) fallos++;
                if (x is { } xv) row.AppendValue(xv); else row.AppendNullValue();
                break;
            }
            case "TIMESTAMP":
            {
                DateTime? x = v switch
                {
                    null => null,
                    DateTime d => d,
                    string s when DateTime.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.None, out var p) => p,
                    _ => null
                };
                if (x is null && v is not null) fallos++;
                if (x is { } xv) row.AppendValue(xv); else row.AppendNullValue();
                break;
            }
            default:
            {
                string? x = v switch
                {
                    null => null,
                    string s => s,
                    DateTime d => d.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
                    double d => d.ToString("R", CultureInfo.InvariantCulture),
                    decimal m => m.ToString(CultureInfo.InvariantCulture),
                    bool b => b ? "true" : "false",
                    _ => Convert.ToString(v, CultureInfo.InvariantCulture)
                };
                if (x is null) row.AppendNullValue(); else row.AppendValue(x);
                break;
            }
        }
    }

    /// <summary>Valor listo para JSON: fechas en ISO, números normales, nada de tipos raros de DuckDB.</summary>
    public static object? ParaSalida(object? v) => v switch
    {
        null => null,
        long or int or short or byte or bool or string => v,
        double d => double.IsFinite(d) ? d : null,
        float f => double.IsFinite(f) ? f : null,
        decimal m => (double)m,
        DateTime d => d.TimeOfDay == TimeSpan.Zero ? d.ToString("yyyy-MM-dd") : d.ToString("yyyy-MM-dd HH:mm:ss"),
        DateOnly d => d.ToString("yyyy-MM-dd"),
        System.Numerics.BigInteger b => (double)b,
        _ => v.ToString()
    };
}
