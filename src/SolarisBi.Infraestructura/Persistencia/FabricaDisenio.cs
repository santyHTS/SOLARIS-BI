using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace SolarisBi.Infraestructura.Persistencia;

/// <summary>Solo para las herramientas de migraciones (dotnet ef): no arranca la aplicación ni toca datos reales.</summary>
public class FabricaDisenio : IDesignTimeDbContextFactory<BiContexto>
{
    public BiContexto CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<BiContexto>().UseSqlite("Data Source=disenio-no-usar.db").Options);
}
