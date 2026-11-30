using System.Text.RegularExpressions;
using Google.Cloud.BigQuery.V2;
using SolarisBi.Aplicacion.Conectores;

namespace SolarisBi.Infraestructura.Conectores;

public sealed record ColumnaBigQuery(string Nombre, string Tipo, bool Nulable);
public sealed record TablaBigQuery(IReadOnlyList<ColumnaBigQuery> Columnas, long? Bytes, ulong? Filas,
    bool RequiereParticion, bool ParticionPorIngesta);

public sealed record PlanBigQuery(string Sql, BigQueryParameter[] Parametros, DateOnly? Desde, DateOnly? FinExclusivo)
{
    private static readonly Regex Identificador = new(@"\A[A-Za-z0-9_-]{1,1024}\z");

    public static PlanBigQuery Crear(string proyecto, ObjetoDatos objeto, TablaBigQuery tabla, LimitesConsulta limites, int filas,
        DateOnly hoy)
    {
        if (!Identificador.IsMatch(proyecto) || !Identificador.IsMatch(objeto.Esquema) || !Identificador.IsMatch(objeto.Nombre))
            throw new InvalidOperationException("El proyecto, el conjunto de datos o la tabla de BigQuery no son válidos.");
        if (tabla.Columnas.Count == 0) throw new InvalidOperationException("La tabla de BigQuery no contiene columnas.");

        // A falta de tamaño conocido (por ejemplo una vista), se exige un periodo.
        var grande = tabla.RequiereParticion || tabla.Bytes is null || tabla.Filas is null
            || tabla.Bytes >= LimitesConsulta.TablaGrandeDesdeBytes || tabla.Filas >= LimitesConsulta.TablaGrandeDesdeFilas;
        if (grande && limites.CampoPeriodo is null)
            throw new InvalidOperationException("Esta tabla de BigQuery requiere un periodo. Configura una columna de fecha y el número de días en Límites de consulta.");

        var columnas = string.Join(", ", tabla.Columnas.Select(c => ConectorOdbc.Entrecomillar("bigquery", c.Nombre)));
        var objetoSql = $"SELECT {columnas} FROM {ConectorOdbc.Entrecomillar("bigquery", $"{proyecto}.{objeto.Esquema}.{objeto.Nombre}")}";
        var consulta = objetoSql;
        DateOnly? desde = null, fin = null;
        var parametros = new List<BigQueryParameter>();
        if (limites.CampoPeriodo is { } campo)
        {
            var tipo = tabla.Columnas.FirstOrDefault(c => c.Nombre == campo)?.Tipo.ToUpperInvariant();
            if (tipo is null && campo == "_PARTITIONDATE" && tabla.ParticionPorIngesta) tipo = "DATE";
            if (tipo is not ("DATE" or "DATETIME" or "TIMESTAMP"))
                throw new InvalidOperationException("La columna de periodo debe existir en BigQuery y ser DATE, DATETIME o TIMESTAMP.");
            desde = hoy.AddDays(1 - limites.DiasPeriodo!.Value);
            fin = hoy.AddDays(1);
            var columna = ConectorOdbc.Entrecomillar("bigquery", campo);
            // Los parámetros son DATE. Se convierte el parámetro para mantener la columna de partición sin funciones.
            var conversion = tipo == "DATE" ? "{0}" : tipo + "({0})";
            var inicioSql = string.Format(System.Globalization.CultureInfo.InvariantCulture, conversion, "@desde");
            var finSql = string.Format(System.Globalization.CultureInfo.InvariantCulture, conversion, "@fin");
            consulta += $" WHERE {columna} >= {inicioSql} AND {columna} < {finSql}";
            parametros.Add(new("desde", BigQueryDbType.Date, desde.Value.ToDateTime(TimeOnly.MinValue)));
            parametros.Add(new("fin", BigQueryDbType.Date, fin.Value.ToDateTime(TimeOnly.MinValue)));
        }
        consulta += " LIMIT @filas";
        parametros.Add(new("filas", BigQueryDbType.Int64, Math.Clamp(filas, 1, limites.FilasMaximas + 1)));
        return new(consulta, parametros.ToArray(), desde, fin);
    }

    public QueryOptions Opciones(LimitesConsulta limites, bool estimar) => new()
    {
        DryRun = estimar,
        UseLegacySql = false,
        MaximumBytesBilled = estimar ? null : limites.BytesMaximos,
        UseQueryCache = !estimar
    };

    public EstimacionOrigen Estimacion(long bytes, LimitesConsulta limites) =>
        new(bytes, limites.BytesMaximos, bytes <= limites.BytesMaximos, Desde, FinExclusivo?.AddDays(-1));

    public async Task<T> EjecutarAsync<T>(LimitesConsulta limites, Func<QueryOptions, CancellationToken, Task<long>> estimar,
        Func<QueryOptions, CancellationToken, Task<T>> ejecutar, CancellationToken ct)
    {
        var presupuesto = Estimacion(await estimar(Opciones(limites, estimar: true), ct), limites);
        if (!presupuesto.DentroDelLimite)
            throw new InvalidOperationException($"BigQuery estima {presupuesto.BytesEstimados:N0} bytes, sobre el presupuesto de {presupuesto.BytesMaximos:N0}. Ajusta el periodo o el presupuesto.");
        return await ejecutar(Opciones(limites, estimar: false), ct);
    }
}
