using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace SolarisBi.Infraestructura.Persistencia.Migraciones;

[DbContext(typeof(BiContexto))]
[Migration("20261127162000_EspaciosYSeguridadFilas")]
public sealed class EspaciosYSeguridadFilas : Migration
{
    private static readonly string[] Recursos = ["Conexiones", "Modelos", "Informes", "Tableros"];

    protected override void BuildTargetModel(Microsoft.EntityFrameworkCore.ModelBuilder b) => DisenoEspaciosV1.Construir(b);

    protected override void Up(MigrationBuilder b)
    {
        b.Sql("""
            CREATE TABLE "Espacios" (
                "Id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, "Nombre" TEXT COLLATE NOCASE NOT NULL,
                "Descripcion" TEXT NOT NULL, "Creado" TEXT NOT NULL, "CreadoPorId" INTEGER NULL, "Archivado" INTEGER NOT NULL
            );
            CREATE UNIQUE INDEX "IX_Espacios_Nombre" ON "Espacios" ("Nombre");
            CREATE TABLE "Miembros" (
                "EspacioId" INTEGER NOT NULL, "UsuarioId" INTEGER NOT NULL, "Rol" INTEGER NOT NULL,
                "Desde" TEXT NOT NULL, "AgregadoPorId" INTEGER NULL, PRIMARY KEY ("EspacioId", "UsuarioId")
            );
            CREATE TABLE "OrigenesCompartidos" (
                "EspacioId" INTEGER NOT NULL, "ConexionId" INTEGER NOT NULL, PRIMARY KEY ("EspacioId", "ConexionId")
            );
            CREATE TABLE "ReglasFilas" (
                "Id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, "ModeloId" INTEGER NOT NULL, "Tabla" TEXT NOT NULL,
                "Expresion" TEXT NOT NULL, "Rol" INTEGER NULL, "UsuarioId" INTEGER NULL, "Activa" INTEGER NOT NULL, "UsuariosJson" TEXT NOT NULL
            );
            CREATE INDEX "IX_ReglasFilas_ModeloId" ON "ReglasFilas" ("ModeloId");
            CREATE TABLE "AtributosUsuario" (
                "UsuarioId" INTEGER NOT NULL, "Clave" TEXT NOT NULL, "Valor" TEXT NOT NULL, PRIMARY KEY ("UsuarioId", "Clave")
            );
            INSERT INTO "Espacios" VALUES (1, 'General', '', CURRENT_TIMESTAMP, NULL, 0),
                                           (2, 'Orígenes del equipo', '', CURRENT_TIMESTAMP, NULL, 0);
            INSERT INTO "Miembros" ("EspacioId", "UsuarioId", "Rol", "Desde")
                SELECT 1, "Id", CASE WHEN "Id" = (SELECT min("Id") FROM "Usuarios" WHERE "Rol" = 0) THEN 0 WHEN "Rol" = 1 THEN 1 ELSE 2 END, CURRENT_TIMESTAMP
                FROM "Usuarios";
            INSERT INTO "Miembros" ("EspacioId", "UsuarioId", "Rol", "Desde")
                SELECT 2, "Id", 0, CURRENT_TIMESTAMP FROM "Usuarios"
                WHERE "Id" = (SELECT min("Id") FROM "Usuarios" WHERE "Rol" = 0);
            CREATE TRIGGER "Usuarios_InscribirGeneral" AFTER INSERT ON "Usuarios"
            BEGIN
                INSERT INTO "Miembros" ("EspacioId", "UsuarioId", "Rol", "Desde")
                VALUES (1, NEW."Id", CASE WHEN NEW."Rol" = 0 AND NOT EXISTS (
                    SELECT 1 FROM "Miembros" WHERE "EspacioId" = 1 AND "Rol" = 0
                ) THEN 0 WHEN NEW."Rol" = 1 THEN 1 ELSE 2 END, CURRENT_TIMESTAMP);
                INSERT INTO "Miembros" ("EspacioId", "UsuarioId", "Rol", "Desde")
                    SELECT 2, NEW."Id", 0, CURRENT_TIMESTAMP WHERE NEW."Rol" = 0 AND NOT EXISTS (
                        SELECT 1 FROM "Miembros" WHERE "EspacioId" = 2 AND "Rol" = 0
                    );
            END;
            CREATE TRIGGER "Modelos_QuitarReglasFilas" AFTER DELETE ON "Modelos"
            BEGIN
                DELETE FROM "ReglasFilas" WHERE "ModeloId" = OLD."Id";
            END;
            """);
        foreach (var tabla in Recursos)
        {
            b.AddColumn<int>("EspacioId", tabla, "INTEGER", nullable: false, defaultValue: 1);
            b.CreateIndex($"IX_{tabla}_EspacioId", tabla, "EspacioId");
        }
        b.Sql("""
            UPDATE "Conexiones" SET "EspacioId" = 2
            WHERE json_valid("ParametrosJson") AND EXISTS (
                SELECT 1 FROM json_each("ParametrosJson") WHERE "key" = 'entorno'
            ) AND "CreadaPorId" IS NULL;
            INSERT INTO "OrigenesCompartidos" ("EspacioId", "ConexionId")
                SELECT 1, "Id" FROM "Conexiones" WHERE "EspacioId" = 2;
            """);
    }

    protected override void Down(MigrationBuilder b)
    {
        b.Sql("""
            DROP TRIGGER "Usuarios_InscribirGeneral";
            DROP TRIGGER "Modelos_QuitarReglasFilas";
            """);
        foreach (var tabla in Recursos)
        {
            b.DropIndex($"IX_{tabla}_EspacioId", tabla);
            b.Sql($"""ALTER TABLE "{tabla}" DROP COLUMN "EspacioId";""");
        }
        foreach (var tabla in new[] { "AtributosUsuario", "ReglasFilas", "OrigenesCompartidos", "Miembros", "Espacios" })
            b.DropTable(tabla);
    }
}
