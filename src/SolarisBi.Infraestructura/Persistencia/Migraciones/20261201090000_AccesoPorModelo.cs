using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace SolarisBi.Infraestructura.Persistencia.Migraciones;

/// <summary>
/// El acceso pasa a darse por modelo: Editor o Lector de cada informe. Nadie pierde nada: cada miembro (que no sea propietario)
/// conserva en cada modelo de su espacio el rol que tenía en el espacio, y quien creó un modelo lo sigue editando.
/// </summary>
[DbContext(typeof(BiContexto))]
[Migration("20261201090000_AccesoPorModelo")]
public sealed class AccesoPorModelo : Migration
{
    protected override void BuildTargetModel(Microsoft.EntityFrameworkCore.ModelBuilder b)
    {
        DisenoEspaciosV1.Construir(b);
        MetadatosAccesosV1.Agregar(b);
    }

    protected override void Up(MigrationBuilder b)
    {
        b.Sql("""
            CREATE TABLE "AccesosModelo" (
                "ModeloId" INTEGER NOT NULL, "UsuarioId" INTEGER NOT NULL, "Rol" INTEGER NOT NULL,
                PRIMARY KEY ("ModeloId", "UsuarioId")
            );
            CREATE INDEX "IX_AccesosModelo_UsuarioId" ON "AccesosModelo" ("UsuarioId");
            INSERT INTO "AccesosModelo" ("ModeloId", "UsuarioId", "Rol")
                SELECT mo."Id", mi."UsuarioId", mi."Rol" FROM "Modelos" mo
                JOIN "Miembros" mi ON mi."EspacioId" = mo."EspacioId" WHERE mi."Rol" <> 0;
            INSERT OR IGNORE INTO "AccesosModelo" ("ModeloId", "UsuarioId", "Rol")
                SELECT "Id", "PropietarioId", 1 FROM "Modelos" WHERE "PropietarioId" IS NOT NULL;
            CREATE TRIGGER "Modelos_QuitarAccesos" AFTER DELETE ON "Modelos"
            BEGIN
                DELETE FROM "AccesosModelo" WHERE "ModeloId" = OLD."Id";
            END;
            """);
    }

    protected override void Down(MigrationBuilder b)
    {
        b.Sql("""DROP TRIGGER "Modelos_QuitarAccesos";""");
        b.DropTable("AccesosModelo");
    }
}
