using Microsoft.EntityFrameworkCore.Migrations;

namespace SolarisBi.Infraestructura.Persistencia.Migraciones;

public partial class HistorialSqlEquipo : Migration
{
    protected override void Up(MigrationBuilder b)
    {
        b.AddColumn<DateTime>("FechaEdicionUtc", "Conexiones", "TEXT", nullable: true);
        b.AddColumn<string>("SqlAnteriorEquipo", "Conexiones", "TEXT", nullable: true);
    }

    protected override void Down(MigrationBuilder b)
    {
        b.DropColumn("FechaEdicionUtc", "Conexiones");
        b.DropColumn("SqlAnteriorEquipo", "Conexiones");
    }
}
