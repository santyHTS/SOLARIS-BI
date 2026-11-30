using System.Text.RegularExpressions;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Logging;

namespace SolarisBi.Infraestructura.Persistencia;

internal static class RespaldoAntesDeMigrar
{
    public static string? Crear(SqliteConnection origen)
    {
        var opciones = new SqliteConnectionStringBuilder(origen.ConnectionString);
        if (opciones.Mode == SqliteOpenMode.Memory || opciones.DataSource == ":memory:") return null;

        var ruta = Path.GetFullPath(origen.DataSource);
        var carpeta = Directory.CreateDirectory(Path.Combine(Path.GetDirectoryName(ruta)!, "respaldos"));
        var marca = $"{DateTime.UtcNow:yyyyMMddTHHmmssfff}-{Guid.NewGuid():N}";
        var destino = Path.Combine(carpeta.FullName, $"{Path.GetFileNameWithoutExtension(ruta)}.antes-migracion-{marca}.db");
        var temporal = destino + ".parcial";
        try
        {
            var cadena = new SqliteConnectionStringBuilder
            {
                DataSource = temporal, Mode = SqliteOpenMode.ReadWriteCreate, Pooling = false
            };
            using (var copia = new SqliteConnection(cadena.ConnectionString))
            {
                copia.Open();
                origen.BackupDatabase(copia);
            }
            File.Move(temporal, destino);
            return destino;
        }
        finally
        {
            File.Delete(temporal);
        }
    }

    public static void ConservarUltimos(string respaldo, ILogger registro)
    {
        var carpeta = Path.GetDirectoryName(respaldo)!;
        var marca = Path.GetFileName(respaldo);
        var prefijo = marca[..marca.LastIndexOf(".antes-migracion-", StringComparison.Ordinal)] + ".antes-migracion-";
        var generado = new Regex(@"\A" + Regex.Escape(prefijo) + @"[0-9]{8}T[0-9]{9}-[0-9a-f]{32}\.db\z");
        try
        {
            foreach (var ruta in Directory.EnumerateFiles(carpeta)
                         .Where(x => generado.IsMatch(Path.GetFileName(x)))
                         .OrderDescending(StringComparer.Ordinal).Skip(5))
            {
                try { File.Delete(ruta); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException)
                {
                    registro.LogWarning("No se pudo eliminar el respaldo antiguo {Archivo} ({TipoError}).",
                        Path.GetFileName(ruta), e.GetType().Name);
                }
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            registro.LogWarning("No se pudieron consultar los respaldos para su rotación ({TipoError}).", e.GetType().Name);
        }
    }
}
