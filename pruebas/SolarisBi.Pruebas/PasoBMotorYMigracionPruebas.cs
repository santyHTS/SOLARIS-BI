using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Aplicacion.Motor;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Conectores;
using SolarisBi.Infraestructura.Motor;
using SolarisBi.Infraestructura.Persistencia;
using Xunit;

namespace SolarisBi.Pruebas;

public sealed class PasoBMotorYMigracionPruebas
{
    [Fact]
    public async Task La_regla_del_lado_uno_filtra_el_lado_muchos_en_una_relacion_simple()
    {
        var temporal = Directory.CreateTempSubdirectory("sbi-b-relaciones-");
        try
        {
            await File.WriteAllTextAsync(Path.Combine(temporal.FullName, "marcas.csv"), "marca\nA\nB\n");
            await File.WriteAllTextAsync(Path.Combine(temporal.FullName, "movimientos.csv"), "marca,importe\nA,11\nA,15\nB,40\n");
            using var motor = new MotorDatos();
            var def = new DefinicionModelo
            {
                Tablas =
                [
                    new() { Nombre = "Marcas", Origen = new() { ConexionId = 1, Nombre = "marcas" } },
                    new() { Nombre = "Movimientos", Origen = new() { ConexionId = 2, Nombre = "movimientos" } }
                ],
                Relaciones =
                [
                    new() { DesdeTabla = "Movimientos", DesdeColumna = "marca", HaciaTabla = "Marcas", HaciaColumna = "marca" }
                ],
                Medidas = [new() { Nombre = "Importe", Expresion = "SUM(Movimientos[importe])" }]
            };
            await motor.CargarAsync(77, def, new ArchivosFicticios(temporal.FullName), default);
            var medida = new ConsultaModelo { Medidas = [new() { Medida = "Importe" }] };
            var dimensiones = new ConsultaModelo { Dimensiones = ["Marcas[marca]"] };
            var desdeMarcas = await motor.ConsultarAsync(77, def, medida, false, default, Regla("Marcas"));
            Assert.Equal(26d, Convert.ToDouble(desdeMarcas.Filas[0][0]));
            var desdeMovimientos = await motor.ConsultarAsync(77, def, dimensiones, false, default, Regla("Movimientos"));
            Assert.Equal(2, desdeMovimientos.Filas.Count);
            Assert.Contains(desdeMovimientos.Filas, f => Equals(f[0], "B"));
        }
        finally { temporal.Delete(recursive: true); }
    }

    [Fact]
    public async Task La_migracion_mantiene_los_recursos_en_general_y_asigna_roles_heredados()
    {
        await using var cn = new SqliteConnection("Data Source=:memory:");
        await cn.OpenAsync();
        var opciones = new DbContextOptionsBuilder<BiContexto>().UseSqlite(cn).Options;
        await using var db = new BiContexto(opciones);
        await db.GetService<IMigrator>().MigrateAsync("20261127151000_HistorialSqlEquipo");
        await using var datosHeredados = cn.CreateCommand();
        datosHeredados.CommandText = """
            INSERT INTO Usuarios (Id, NombreUsuario, NombreVisible, HashContrasena, Rol, IntentosFallidos, Creado)
            VALUES (1,'cuenta-gestion','Cuenta de gestión','',0,0,CURRENT_TIMESTAMP),
                   (2,'cuenta-editor','Cuenta de edición','',1,0,CURRENT_TIMESTAMP),
                   (3,'cuenta-lector','Cuenta de lectura','',2,0,CURRENT_TIMESTAMP);
            INSERT INTO Modelos (Id, Nombre, DefinicionJson, Version, IntervaloMinutos, Creado, Actualizado, UltimoEstado, UltimoMensaje)
            VALUES (1,'Modelo heredado','{}',1,0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'nunca','');
            INSERT INTO Tableros (Nombre, DefinicionJson, Version, Actualizado) VALUES ('Tablero heredado','{}',1,CURRENT_TIMESTAMP);
            INSERT INTO Informes (ModeloId, DefinicionJson, Version, Actualizado) VALUES (1,'{"paginas":[]}',1,CURRENT_TIMESTAMP);
            INSERT INTO Conexiones (Nombre, Tipo, ParametrosJson, SecretoCifrado, Creada, Estado, Revision)
            VALUES ('CSV heredado',6,'{}','',CURRENT_TIMESTAMP,2,1),
                   ('Base del equipo',0,'{"entorno":"ficticio"}','',CURRENT_TIMESTAMP,2,1);
            """;
        await datosHeredados.ExecuteNonQueryAsync();
        InicioBaseDatos.Preparar(db);
        Assert.Equal(Espacio.General, (await db.Modelos.SingleAsync()).EspacioId);
        Assert.Equal(Espacio.General, (await db.Tableros.SingleAsync()).EspacioId);
        Assert.Equal(Espacio.General, (await db.Informes.SingleAsync()).EspacioId);
        Assert.Equal(Espacio.General, (await db.Conexiones.SingleAsync(c => c.Tipo == TipoConexion.Csv)).EspacioId);
        var equipo = await db.Conexiones.SingleAsync(c => c.Tipo == TipoConexion.SqlServer);
        Assert.Equal(Espacio.Equipo, equipo.EspacioId);
        Assert.True(await db.OrigenesCompartidos.AnyAsync(c => c.EspacioId == Espacio.General && c.ConexionId == equipo.Id));
        var roles = await db.Miembros.Where(m => m.EspacioId == Espacio.General).OrderBy(m => m.UsuarioId).Select(m => m.Rol).ToArrayAsync();
        Assert.Equal(new[] { RolEspacio.Propietario, RolEspacio.Editor, RolEspacio.Lector }, roles);
    }

    private static FilasEfectivas Regla(string tabla) => new(
        new ContextoFilas("cuenta-ficticia", new Dictionary<string, string>(),
            [new ReglaFilas { Tabla = tabla, Expresion = tabla + "[marca] = \"A\"" }]),
        RolEspacio.Lector, 10);

    private sealed class ArchivosFicticios(string carpeta) : IResolvedorOrigenes
    {
        public Task<(IConector Conector, ConfiguracionConexion Config)> ObtenerAsync(int id, CancellationToken ct)
        {
            var nombre = id == 1 ? "marcas.csv" : "movimientos.csv";
            var config = new ConfiguracionConexion(TipoConexion.Csv, new Dictionary<string, string> { ["archivo"] = nombre },
                new Dictionary<string, string>(), carpeta);
            return Task.FromResult<(IConector, ConfiguracionConexion)>((new ConectorCsv(), config));
        }
    }
}
