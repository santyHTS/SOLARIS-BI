using Microsoft.EntityFrameworkCore;
using SolarisBi.Dominio;
using SolarisBi.Aplicacion.Seguridad;

namespace SolarisBi.Infraestructura.Persistencia;

public class BiContexto : DbContext
{
    private readonly IUsuarioActual? _usuario;
    public BiContexto(DbContextOptions<BiContexto> opciones, IUsuarioActual? usuario = null) : base(opciones) => _usuario = usuario;

    internal int? UsuarioId => _usuario?.Id;
    private bool SinSolicitud => UsuarioId == null;
    internal bool Administrador => _usuario?.RolGlobal == RolUsuario.Administrador;
    public int EspacioActivo => _usuario?.EspacioActivo ?? Espacio.General;

    public DbSet<Espacio> Espacios => Set<Espacio>();
    public DbSet<MiembroEspacio> Miembros => Set<MiembroEspacio>();
    public DbSet<OrigenCompartido> OrigenesCompartidos => Set<OrigenCompartido>();
    public DbSet<ReglaFilas> ReglasFilas => Set<ReglaFilas>();
    public DbSet<AtributoUsuario> AtributosUsuario => Set<AtributoUsuario>();
    public DbSet<AccesoModelo> AccesosModelo => Set<AccesoModelo>();

    public DbSet<Usuario> Usuarios => Set<Usuario>();
    public DbSet<Conexion> Conexiones => Set<Conexion>();
    public DbSet<DocumentoEspecificacion> Especificaciones => Set<DocumentoEspecificacion>();
    public DbSet<Tablero> Tableros => Set<Tablero>();
    public DbSet<RegistroAuditoria> Auditoria => Set<RegistroAuditoria>();
    public DbSet<ModeloDatos> Modelos => Set<ModeloDatos>();
    public DbSet<RegistroActualizacion> Actualizaciones => Set<RegistroActualizacion>();
    public DbSet<InformeModelo> Informes => Set<InformeModelo>();
    public DbSet<Area> Areas => Set<Area>();
    public DbSet<Modulo> Modulos => Set<Modulo>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        ConfigurarEspacios(b);
        b.Entity<Usuario>().HasIndex(u => u.NombreUsuario).IsUnique();
        b.Entity<Conexion>().HasIndex(c => c.Nombre).IsUnique();
        b.Entity<Conexion>().Property(c => c.Revision).IsConcurrencyToken();
        b.Entity<Conexion>().Property(c => c.Parametros).HasColumnName("ParametrosJson")
            .HasConversion(v => SerializacionOrigenes.Parametros(v), json => SerializacionOrigenes.LeerParametros(json),
                SerializacionOrigenes.ComparadorParametros);
        b.Entity<Conexion>().Property(c => c.VersionAprobada).HasColumnName("VersionAprobadaJson")
            .HasConversion(v => SerializacionOrigenes.Version(v!), json => SerializacionOrigenes.LeerVersion(json));
        b.Entity<Tablero>().HasIndex(t => t.Nombre);
        b.Entity<ModeloDatos>().HasIndex(m => m.Nombre).IsUnique();
        b.Entity<RegistroActualizacion>().HasIndex(a => new { a.ModeloId, a.Inicio });
        b.Entity<Area>().HasIndex(a => a.Nombre).IsUnique();
        b.Entity<Modulo>().HasIndex(m => m.ModeloId).IsUnique();
        b.Entity<Modulo>().HasIndex(m => m.AreaId);
        b.Entity<InformeModelo>().HasIndex(i => i.ModeloId).IsUnique();
        // Dos guardados a la vez: el segundo falla en la base, no solo en la comprobación previa.
        b.Entity<InformeModelo>().Property(i => i.Version).IsConcurrencyToken();
    }

    private void ConfigurarEspacios(ModelBuilder b)
    {
        b.Entity<Espacio>().HasIndex(e => e.Nombre).IsUnique();
        b.Entity<Espacio>().Property(e => e.Nombre).UseCollation("NOCASE");
        b.Entity<MiembroEspacio>().HasKey(m => new { m.EspacioId, m.UsuarioId });
        b.Entity<OrigenCompartido>().HasKey(m => new { m.EspacioId, m.ConexionId });
        b.Entity<AtributoUsuario>().HasKey(a => new { a.UsuarioId, a.Clave });
        b.Entity<AccesoModelo>().HasKey(a => new { a.ModeloId, a.UsuarioId });
        b.Entity<AccesoModelo>().HasIndex(a => a.UsuarioId);
        b.Entity<ReglaFilas>().HasIndex(r => r.ModeloId);
        b.Entity<ReglaFilas>().Property(r => r.Usuarios).HasColumnName("UsuariosJson").HasConversion(
            usuarios => System.Text.Json.JsonSerializer.Serialize(usuarios, (System.Text.Json.JsonSerializerOptions?)null),
            json => System.Text.Json.JsonSerializer.Deserialize<int[]>(json, (System.Text.Json.JsonSerializerOptions?)null) ?? Array.Empty<int>(),
            new Microsoft.EntityFrameworkCore.ChangeTracking.ValueComparer<IReadOnlyList<int>>(
                (a, b) => a != null && b != null && a.SequenceEqual(b),
                valores => valores.Aggregate(0, (hash, id) => HashCode.Combine(hash, id)),
                valores => valores.ToArray()));
        b.Entity<Tablero>().HasIndex(r => r.EspacioId);
        b.Entity<InformeModelo>().HasIndex(r => r.EspacioId);
        b.Entity<ModeloDatos>().HasIndex(r => r.EspacioId);
        b.Entity<Conexion>().HasIndex(r => r.EspacioId);

        // Un modelo lo ven los propietarios del espacio y quien tenga un acceso a ese modelo (Editor o Lector).
        // Al filtrar aquí, también quedan fuera su informe, su módulo del portal y su historial.
        b.Entity<ModeloDatos>().HasQueryFilter(r => SinSolicitud ||
            r.EspacioId == EspacioActivo && Espacios.Any(e => e.Id == r.EspacioId && !e.Archivado) &&
            (Administrador || Miembros.Any(m => m.EspacioId == r.EspacioId && m.UsuarioId == UsuarioId &&
                (m.Rol == RolEspacio.Propietario || AccesosModelo.Any(a => a.ModeloId == r.Id && a.UsuarioId == UsuarioId)))));
        b.Entity<Tablero>().HasQueryFilter(r => SinSolicitud ||
            r.EspacioId == EspacioActivo && Espacios.Any(e => e.Id == r.EspacioId && !e.Archivado) &&
            (Administrador || Miembros.Any(m => m.EspacioId == r.EspacioId && m.UsuarioId == UsuarioId)));
        b.Entity<Conexion>().HasQueryFilter(r => SinSolicitud ||
            Espacios.Any(e => e.Id == EspacioActivo && !e.Archivado) &&
            (Administrador || Miembros.Any(m => m.EspacioId == EspacioActivo && m.UsuarioId == UsuarioId)) &&
            (r.EspacioId == EspacioActivo || r.EspacioId == Espacio.Equipo &&
                OrigenesCompartidos.Any(o => o.ConexionId == r.Id && o.EspacioId == EspacioActivo)));
        b.Entity<InformeModelo>().HasQueryFilter(r => Modelos.Any(m => m.Id == r.ModeloId && m.EspacioId == r.EspacioId));
        b.Entity<Modulo>().HasQueryFilter(r => Modelos.Any(m => m.Id == r.ModeloId));
        b.Entity<RegistroActualizacion>().HasQueryFilter(r => Modelos.Any(m => m.Id == r.ModeloId));
        b.Entity<ReglaFilas>().HasQueryFilter(r => Modelos.Any(m => m.Id == r.ModeloId));
    }
}

