using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Logging;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Persistencia;
using Xunit;

namespace SolarisBi.Pruebas;

public sealed class RevisionOrigenesMigracionPruebas
{
    [Fact]
    public async Task Migra_una_version_aprobada_previa_y_un_borrador_sin_reactivar_la_propuesta()
    {
        using var cn = new SqliteConnection("Data Source=:memory:");
        await cn.OpenAsync();
        var opciones = new DbContextOptionsBuilder<BiContexto>().UseSqlite(cn).Options;
        using var db = new BiContexto(opciones);
        await db.GetService<IMigrator>().MigrateAsync("20261127110000_AprobacionOrigenes");
        var version = JsonSerializer.Serialize(new
        {
            Nombre = "CSV aprobado", Parametros = JsonSerializer.Serialize(new { archivo = "vigente.csv" }), SecretoCifrado = ""
        });
        await db.Database.ExecuteSqlRawAsync("""
            INSERT INTO Conexiones (Nombre, Tipo, ParametrosJson, SecretoCifrado, EsBorrador, Creada,
                Estado, Revision, PropuestoPor, VersionAprobadaJson, AprobadoPor)
            VALUES ('CSV pendiente', 6, {0}, '', 0, CURRENT_TIMESTAMP, 1, 3, 'autor-tecnico', {1}, NULL),
                ('CSV sin terminar', 6, {2}, '', 1, CURRENT_TIMESTAMP, 2, 1, NULL, NULL, 'migracion');
            """, JsonSerializer.Serialize(new { archivo = "pendiente.csv" }), version, "{}");
        InicioBaseDatos.Preparar(db);

        var origenes = new SolarisBi.Aplicacion.Conectores.VigenciaOrigenes(new RevisionOrigenesEf(db));
        var vigente = Assert.Single(await origenes.ListarAsync());
        Assert.Equal("CSV aprobado", vigente.Nombre);
        Assert.Equal("vigente.csv", vigente.Parametros["archivo"]);
        var pendiente = await db.Conexiones.SingleAsync(c => c.Nombre == "CSV pendiente");
        Assert.Equal("autor-tecnico", pendiente.UltimaEdicionPor);
        Assert.Equal("pendiente.csv", pendiente.Parametros["archivo"]);
        var borrador = await db.Conexiones.SingleAsync(c => c.Nombre == "CSV sin terminar");
        Assert.Equal(EstadoOrigen.Borrador, borrador.Estado);
    }

    [Fact]
    public async Task Antes_de_migrar_conserva_la_base_anterior_con_sus_escrituras_WAL()
    {
        var carpeta = Directory.CreateTempSubdirectory("sbi-respaldo-prueba-");
        try
        {
            var ruta = Path.Combine(carpeta.FullName, "solaris-bi.db");
            var opciones = new DbContextOptionsBuilder<BiContexto>().UseSqlite($"Data Source={ruta};Pooling=False").Options;
            using var db = new BiContexto(opciones);
            await db.Database.OpenConnectionAsync();
            await db.GetService<IMigrator>().MigrateAsync("20261127110000_AprobacionOrigenes");
            await db.Database.ExecuteSqlRawAsync("PRAGMA journal_mode=WAL;");
            await db.Database.ExecuteSqlRawAsync("""
                INSERT INTO Conexiones (Nombre, Tipo, ParametrosJson, SecretoCifrado, EsBorrador, Creada, Estado, Revision)
                VALUES ('Origen histórico', 6, {0}, '', 0, CURRENT_TIMESTAMP, 2, 1);
                """, "{}");

            InicioBaseDatos.Preparar(db);
            InicioBaseDatos.Preparar(db);
            Assert.Single(await db.Conexiones.ToListAsync());
            var backup = Assert.Single(Directory.EnumerateFiles(Path.Combine(carpeta.FullName, "respaldos"), "*.db"));
            await using var copia = new SqliteConnection($"Data Source={backup};Mode=ReadOnly;Pooling=False");
            await copia.OpenAsync();
            await using var consulta = copia.CreateCommand();
            consulta.CommandText = "SELECT Nombre FROM Conexiones WHERE EsBorrador = 0";
            Assert.Equal("Origen histórico", await consulta.ExecuteScalarAsync());
            consulta.CommandText = "SELECT COUNT(*) FROM __EFMigrationsHistory WHERE MigrationId = '20261127123000_RevisionOrigenes'";
            Assert.Equal(0L, await consulta.ExecuteScalarAsync());
        }
        finally { carpeta.Delete(recursive: true); }
    }

    [Fact]
    public async Task Tras_la_migracion_conserva_cinco_copias_automaticas_y_las_manuales()
    {
        var carpeta = Directory.CreateTempSubdirectory("sbi-rotacion-prueba-");
        try
        {
            var ruta = Path.Combine(carpeta.FullName, "solaris-bi.db");
            var opciones = new DbContextOptionsBuilder<BiContexto>().UseSqlite($"Data Source={ruta};Pooling=False").Options;
            using var db = new BiContexto(opciones);
            await db.GetService<IMigrator>().MigrateAsync("20261127143000_AprobacionLocal");
            var respaldo = Directory.CreateDirectory(Path.Combine(carpeta.FullName, "respaldos"));
            for (int dia = 1; dia <= 6; dia++)
                File.WriteAllText(Path.Combine(respaldo.FullName,
                    $"solaris-bi.antes-migracion-202001{dia:00}T000000000-{Guid.NewGuid():N}.db"), "prueba de rotación");
            var manual = Path.Combine(respaldo.FullName, "solaris-bi.manual.db");
            File.WriteAllText(manual, "copia manual");
            InicioBaseDatos.Preparar(db);
            var conservados = Directory.EnumerateFiles(respaldo.FullName, "*.antes-migracion-*.db").ToArray();
            Assert.Equal(5, conservados.Length);
            Assert.All(conservados, archivo => Assert.DoesNotContain("20200101", archivo));
            Assert.All(conservados, archivo => Assert.DoesNotContain("20200102", archivo));
            Assert.True(File.Exists(manual));
        }
        finally { carpeta.Delete(recursive: true); }
    }

    [Fact]
    public async Task Una_copia_bloqueada_se_registra_y_no_impide_arrancar_ni_borrar_las_demas()
    {
        if (!OperatingSystem.IsWindows()) return; // Windows impide borrar un fichero abierto sin compartir el borrado.
        var carpeta = Directory.CreateTempSubdirectory("sbi-respaldo-bloqueado-");
        try
        {
            var ruta = Path.Combine(carpeta.FullName, "solaris-bi.db");
            var opciones = new DbContextOptionsBuilder<BiContexto>().UseSqlite($"Data Source={ruta};Pooling=False").Options;
            using var db = new BiContexto(opciones);
            await db.GetService<IMigrator>().MigrateAsync("20261127143000_AprobacionLocal");
            var respaldos = Directory.CreateDirectory(Path.Combine(carpeta.FullName, "respaldos"));
            var rutas = Enumerable.Range(1, 6).Select(d => Path.Combine(respaldos.FullName,
                $"solaris-bi.antes-migracion-202001{d:00}T000000000-{Guid.NewGuid():N}.db")).ToArray();
            foreach (var archivo in rutas) File.WriteAllText(archivo, "respaldo ficticio");
            using var bloqueo = File.Open(rutas[1], FileMode.Open, FileAccess.Read, FileShare.Read);
            var registro = new RegistroPrueba();
            InicioBaseDatos.Preparar(db, registro);

            Assert.Empty(await db.Database.GetPendingMigrationsAsync());
            Assert.True(File.Exists(rutas[1]));
            Assert.False(File.Exists(rutas[0]));
            Assert.Contains(registro.Avisos, t => t.Contains(Path.GetFileName(rutas[1]), StringComparison.Ordinal));
        }
        finally { carpeta.Delete(recursive: true); }
    }

    private sealed class RegistroPrueba : ILogger
    {
        public List<string> Avisos { get; } = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter)
        {
            if (logLevel == LogLevel.Warning) Avisos.Add(formatter(state, exception));
        }
    }
}
