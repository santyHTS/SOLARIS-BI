using Microsoft.EntityFrameworkCore;

namespace SolarisBi.Infraestructura.Persistencia.Migraciones;

internal static class MetadatosEspaciosV1
{
    internal static void Agregar(Microsoft.EntityFrameworkCore.ModelBuilder b)
    {
        b.Entity("SolarisBi.Dominio.Espacio", e =>
        {
            e.Property<int>("Id").ValueGeneratedOnAdd().HasColumnType("INTEGER");
            e.Property<string>("Nombre").IsRequired().HasColumnType("TEXT");
            e.Property<string>("Descripcion").IsRequired().HasColumnType("TEXT");
            e.Property<DateTime>("Creado").HasColumnType("TEXT");
            e.Property<int?>("CreadoPorId").HasColumnType("INTEGER");
            e.Property<bool>("Archivado").HasColumnType("INTEGER");
            e.HasKey("Id");
            e.HasIndex("Nombre").IsUnique();
            e.Property<string>("Nombre").UseCollation("NOCASE");
            e.ToTable("Espacios");
        });
        b.Entity("SolarisBi.Dominio.MiembroEspacio", e =>
        {
            e.Property<int>("EspacioId").HasColumnType("INTEGER");
            e.Property<int>("UsuarioId").HasColumnType("INTEGER");
            e.Property<int>("Rol").HasColumnType("INTEGER");
            e.Property<DateTime>("Desde").HasColumnType("TEXT");
            e.Property<int?>("AgregadoPorId").HasColumnType("INTEGER");
            e.HasKey("EspacioId", "UsuarioId");
            e.ToTable("Miembros");
        });
        b.Entity("SolarisBi.Dominio.OrigenCompartido", e =>
        {
            e.Property<int>("EspacioId").HasColumnType("INTEGER");
            e.Property<int>("ConexionId").HasColumnType("INTEGER");
            e.HasKey("EspacioId", "ConexionId");
            e.ToTable("OrigenesCompartidos");
        });
        b.Entity("SolarisBi.Dominio.ReglaFilas", e =>
        {
            e.Property<int>("Id").ValueGeneratedOnAdd().HasColumnType("INTEGER");
            e.Property<int>("ModeloId").HasColumnType("INTEGER");
            e.Property<string>("Tabla").IsRequired().HasColumnType("TEXT");
            e.Property<string>("Expresion").IsRequired().HasColumnType("TEXT");
            e.Property<int?>("Rol").HasColumnType("INTEGER");
            e.Property<int?>("UsuarioId").HasColumnType("INTEGER");
            e.Property<bool>("Activa").HasColumnType("INTEGER");
            e.Property<string>("Usuarios").IsRequired().HasColumnType("TEXT").HasColumnName("UsuariosJson");
            e.HasKey("Id");
            e.HasIndex("ModeloId");
            e.ToTable("ReglasFilas");
        });
        b.Entity("SolarisBi.Dominio.AtributoUsuario", e =>
        {
            e.Property<int>("UsuarioId").HasColumnType("INTEGER");
            e.Property<string>("Clave").IsRequired().HasColumnType("TEXT");
            e.Property<string>("Valor").IsRequired().HasColumnType("TEXT");
            e.HasKey("UsuarioId", "Clave");
            e.ToTable("AtributosUsuario");
        });
        foreach (var tipo in new[] { "Conexion", "ModeloDatos", "InformeModelo", "Tablero" })
        {
            var e = b.Entity("SolarisBi.Dominio." + tipo);
            e.Property<int>("EspacioId").HasColumnType("INTEGER");
            e.HasIndex("EspacioId");
        }
    }
}
