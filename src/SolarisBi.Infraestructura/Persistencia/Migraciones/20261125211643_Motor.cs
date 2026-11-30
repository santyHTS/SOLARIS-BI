using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SolarisBi.Infraestructura.Persistencia.Migraciones
{
    /// <inheritdoc />
    public partial class Motor : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Actualizaciones",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    ModeloId = table.Column<int>(type: "INTEGER", nullable: false),
                    Inicio = table.Column<DateTime>(type: "TEXT", nullable: false),
                    Fin = table.Column<DateTime>(type: "TEXT", nullable: true),
                    Estado = table.Column<string>(type: "TEXT", nullable: false),
                    Mensaje = table.Column<string>(type: "TEXT", nullable: false),
                    Filas = table.Column<long>(type: "INTEGER", nullable: false),
                    Origen = table.Column<string>(type: "TEXT", nullable: false),
                    Usuario = table.Column<string>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Actualizaciones", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Modelos",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    Nombre = table.Column<string>(type: "TEXT", nullable: false),
                    DefinicionJson = table.Column<string>(type: "TEXT", nullable: false),
                    Version = table.Column<int>(type: "INTEGER", nullable: false),
                    IntervaloMinutos = table.Column<int>(type: "INTEGER", nullable: false),
                    Creado = table.Column<DateTime>(type: "TEXT", nullable: false),
                    Actualizado = table.Column<DateTime>(type: "TEXT", nullable: false),
                    PropietarioId = table.Column<int>(type: "INTEGER", nullable: true),
                    UltimaActualizacion = table.Column<DateTime>(type: "TEXT", nullable: true),
                    UltimoEstado = table.Column<string>(type: "TEXT", nullable: false),
                    UltimoMensaje = table.Column<string>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Modelos", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Actualizaciones_ModeloId_Inicio",
                table: "Actualizaciones",
                columns: new[] { "ModeloId", "Inicio" });

            migrationBuilder.CreateIndex(
                name: "IX_Modelos_Nombre",
                table: "Modelos",
                column: "Nombre",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Actualizaciones");

            migrationBuilder.DropTable(
                name: "Modelos");
        }
    }
}
