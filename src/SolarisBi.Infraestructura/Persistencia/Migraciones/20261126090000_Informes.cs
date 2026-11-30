using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SolarisBi.Infraestructura.Persistencia.Migraciones
{
    /// <inheritdoc />
    public partial class Informes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Informes",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    ModeloId = table.Column<int>(type: "INTEGER", nullable: false),
                    DefinicionJson = table.Column<string>(type: "TEXT", nullable: false),
                    Version = table.Column<int>(type: "INTEGER", nullable: false),
                    Actualizado = table.Column<DateTime>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Informes", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Informes_ModeloId",
                table: "Informes",
                column: "ModeloId",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Informes");
        }
    }
}
