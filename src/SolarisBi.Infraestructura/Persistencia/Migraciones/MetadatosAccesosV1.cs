using Microsoft.EntityFrameworkCore;

namespace SolarisBi.Infraestructura.Persistencia.Migraciones;

/// <summary>Accesos por modelo (Editor o Lector de cada informe), para la instantánea y el modelo de la migración.</summary>
internal static class MetadatosAccesosV1
{
    internal static void Agregar(ModelBuilder b)
    {
        b.Entity("SolarisBi.Dominio.AccesoModelo", e =>
        {
            e.Property<int>("ModeloId").HasColumnType("INTEGER");
            e.Property<int>("UsuarioId").HasColumnType("INTEGER");
            e.Property<int>("Rol").HasColumnType("INTEGER");
            e.HasKey("ModeloId", "UsuarioId");
            e.HasIndex("UsuarioId");
            e.ToTable("AccesosModelo");
        });
    }
}
