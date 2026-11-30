using Microsoft.EntityFrameworkCore.Migrations;

namespace SolarisBi.Infraestructura.Persistencia.Migraciones;

public partial class AprobacionLocal : Migration
{
    protected override void Up(MigrationBuilder b) =>
        b.AddColumn<bool>("AutoaprobadaEnLocal", "Conexiones", "INTEGER", nullable: false, defaultValue: false);

    protected override void Down(MigrationBuilder b) =>
        b.DropColumn("AutoaprobadaEnLocal", "Conexiones");
}
