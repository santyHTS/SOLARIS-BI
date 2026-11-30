using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SolarisBi.Infraestructura.Persistencia.Migraciones;

public partial class AprobacionOrigenes : Migration
{
    protected override void Up(MigrationBuilder b)
    {
        b.AddColumn<int>("Estado", "Conexiones", "INTEGER", nullable: false, defaultValue: 0);
        b.AddColumn<int>("Revision", "Conexiones", "INTEGER", nullable: false, defaultValue: 1);
        b.AddColumn<string>("PropuestoPor", "Conexiones", "TEXT", nullable: true);
        b.AddColumn<string>("AprobadoPor", "Conexiones", "TEXT", nullable: true);
        b.AddColumn<DateTime>("FechaAprobacion", "Conexiones", "TEXT", nullable: true);
        b.AddColumn<string>("MotivoRechazo", "Conexiones", "TEXT", nullable: true);
        b.AddColumn<string>("VersionAprobadaJson", "Conexiones", "TEXT", nullable: true);
        b.Sql("UPDATE Conexiones SET Estado = 2, AprobadoPor = 'migracion', FechaAprobacion = CURRENT_TIMESTAMP");
    }

    protected override void Down(MigrationBuilder b)
    {
        b.DropColumn("Estado", "Conexiones");
        b.DropColumn("Revision", "Conexiones");
        b.DropColumn("PropuestoPor", "Conexiones");
        b.DropColumn("AprobadoPor", "Conexiones");
        b.DropColumn("FechaAprobacion", "Conexiones");
        b.DropColumn("MotivoRechazo", "Conexiones");
        b.DropColumn("VersionAprobadaJson", "Conexiones");
    }
}
