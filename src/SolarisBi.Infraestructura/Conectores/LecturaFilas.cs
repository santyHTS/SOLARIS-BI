using System.Data.Common;
using System.Runtime.CompilerServices;
using SolarisBi.Aplicacion.Conectores;

namespace SolarisBi.Infraestructura.Conectores;

public static class LecturaFilas
{
    /// <summary>Normaliza un valor crudo de cualquier origen a los tipos que entiende el motor.</summary>
    public static object? Normalizar(object? v) => v switch
    {
        null or DBNull => null,
        byte[] => null, // los binarios no se cargan al motor
        sbyte or byte or short or ushort or int or uint or long => Convert.ToInt64(v),
        ulong u => u <= long.MaxValue ? (long)u : (object)(double)u,
        float or double => Convert.ToDouble(v),
        decimal d => d,
        bool => v,
        DateTime d => d,
        DateTimeOffset d => d.UtcDateTime,
        DateOnly d => d.ToDateTime(TimeOnly.MinValue),
        Guid g => g.ToString(),
        TimeSpan t => t.ToString(),
        TimeOnly t => t.ToString("HH:mm:ss"),
        string s => s,
        System.Numerics.BigInteger b => b >= long.MinValue && b <= long.MaxValue ? (long)b : (object)(double)b,
        _ => v.ToString()
    };

    public static Type? TipoNormalizado(Type? t)
    {
        if (t is null) return null;
        t = Nullable.GetUnderlyingType(t) ?? t;
        if (t == typeof(bool)) return typeof(bool);
        if (t == typeof(byte[])) return typeof(string);
        if (t == typeof(sbyte) || t == typeof(byte) || t == typeof(short) || t == typeof(ushort) ||
            t == typeof(int) || t == typeof(uint) || t == typeof(long)) return typeof(long);
        if (t == typeof(ulong) || t == typeof(float) || t == typeof(double)) return typeof(double);
        if (t == typeof(decimal)) return typeof(decimal);
        if (t == typeof(DateTime) || t == typeof(DateTimeOffset) || t == typeof(DateOnly)) return typeof(DateTime);
        if (t == typeof(string)) return typeof(string);
        if (t == typeof(System.Numerics.BigInteger)) return typeof(double);
        return typeof(string);
    }

    /// <summary>Lectura sobre un DbDataReader ya abierto. El conector decide qué liberar al terminar.</summary>
    public static LecturaTabla DeLector(DbDataReader r, int maxFilas, Func<ValueTask> liberar)
    {
        var cols = Enumerable.Range(0, r.FieldCount)
            .Select(i => new ColumnaLectura(r.GetName(i), TipoNormalizado(r.GetFieldType(i)))).ToList();
        async IAsyncEnumerable<object?[]> Filas([EnumeratorCancellation] CancellationToken ct = default)
        {
            int n = 0;
            while (await r.ReadAsync(ct))
            {
                var fila = new object?[cols.Count];
                for (int i = 0; i < fila.Length; i++) fila[i] = Normalizar(r.IsDBNull(i) ? null : r.GetValue(i));
                yield return fila;
                if (++n > maxFilas) yield break; // maxFilas + 1: el motor detecta el truncado
            }
        }
        return new LecturaTabla(cols, Filas(), async () => { await r.DisposeAsync(); await liberar(); });
    }

    public static LecturaTabla DeLista(IReadOnlyList<ColumnaLectura> cols, IEnumerable<object?[]> filas, int maxFilas, Func<ValueTask> liberar)
    {
        async IAsyncEnumerable<object?[]> Filas([EnumeratorCancellation] CancellationToken ct = default)
        {
            int n = 0;
            foreach (var f in filas)
            {
                ct.ThrowIfCancellationRequested();
                yield return f;
                if (++n > maxFilas) yield break;
            }
            await Task.CompletedTask;
        }
        return new LecturaTabla(cols, Filas(), liberar);
    }
}
