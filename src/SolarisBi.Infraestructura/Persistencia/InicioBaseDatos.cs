using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace SolarisBi.Infraestructura.Persistencia;

public static class InicioBaseDatos
{
    private const string RevisionOrigenes = "20261127123000_RevisionOrigenes";
    /// <summary>
    /// Aplica las migraciones. Las bases creadas en las etapas 2-3 con EnsureCreated no tienen historial de migraciones:
    /// se marca la migración inicial como ya aplicada para no recrear tablas que existen.
    /// </summary>
    public static void Preparar(BiContexto db, ILogger? registro = null)
    {
        string? respaldo = null;
        var cn = db.Database.GetDbConnection();
        var estabaCerrada = cn.State != System.Data.ConnectionState.Open;
        if (estabaCerrada) cn.Open();
        try
        {
            bool Existe(string tabla)
            {
                using var cmd = cn.CreateCommand();
                cmd.CommandText = "SELECT count(*) FROM sqlite_master WHERE type='table' AND name=$n";
                var p = cmd.CreateParameter(); p.ParameterName = "$n"; p.Value = tabla; cmd.Parameters.Add(p);
                return Convert.ToInt64(cmd.ExecuteScalar()) > 0;
            }
            var baseExistente = Existe("Usuarios");
            var tieneHistorial = Existe("__EFMigrationsHistory");
            if (baseExistente && (!tieneHistorial || db.Database.GetPendingMigrations().Any()))
                respaldo = RespaldoAntesDeMigrar.Crear((SqliteConnection)cn);

            if (baseExistente && !tieneHistorial)
            {
                var inicial = db.Database.GetMigrations().First();
                db.Database.ExecuteSqlRaw(
                    "CREATE TABLE \"__EFMigrationsHistory\" (\"MigrationId\" TEXT NOT NULL CONSTRAINT \"PK___EFMigrationsHistory\" PRIMARY KEY, \"ProductVersion\" TEXT NOT NULL)");
                db.Database.ExecuteSqlRaw("INSERT INTO \"__EFMigrationsHistory\" (\"MigrationId\", \"ProductVersion\") VALUES ({0}, {1})", inicial, "10.0.15");
            }
        }
        finally { if (estabaCerrada) cn.Close(); }
        // Aísla la migración histórica que recompone Conexiones de las migraciones posteriores.
        if (db.Database.GetPendingMigrations().Contains(RevisionOrigenes, StringComparer.Ordinal))
            db.GetService<IMigrator>().Migrate(RevisionOrigenes);
        db.Database.Migrate();
        if (respaldo is not null) RespaldoAntesDeMigrar.ConservarUltimos(respaldo, registro ?? NullLogger.Instance);
        // WAL: las lecturas no bloquean a las escrituras (y al revés). Hay una actualización en segundo plano escribiendo
        // el historial mientras las personas guardan modelos y consultan; con el diario clásico se esperaban entre sí.
        db.Database.ExecuteSqlRaw("PRAGMA journal_mode=WAL;");
    }
}
