using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SolarisBi.Infraestructura.Persistencia.Migraciones;

public partial class RevisionOrigenes : Migration
{
    protected override void Up(MigrationBuilder b)
    {
        b.AddColumn<string>("UltimaEdicionPor", "Conexiones", "TEXT", nullable: true);
        b.Sql("""
            UPDATE Conexiones SET UltimaEdicionPor = PropuestoPor;
            UPDATE Conexiones SET Estado = 0, AprobadoPor = NULL, FechaAprobacion = NULL
            WHERE EsBorrador <> 0 AND Estado = 2 AND AprobadoPor = 'migracion';
            """);
        b.DropColumn("EsBorrador", "Conexiones");
    }

    protected override void Down(MigrationBuilder b)
    {
        b.AddColumn<bool>("EsBorrador", "Conexiones", "INTEGER", nullable: false, defaultValue: false);
        b.Sql("UPDATE Conexiones SET EsBorrador = 1 WHERE Estado = 0");
        b.DropColumn("UltimaEdicionPor", "Conexiones");
    }
}
