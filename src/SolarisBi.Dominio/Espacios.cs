namespace SolarisBi.Dominio;

public enum RolEspacio { Propietario, Editor, Lector }

public interface IRecursoEspacio
{
    int EspacioId { get; set; }
}

public sealed class Espacio
{
    public const int General = 1;
    public const int Equipo = 2;

    public int Id { get; set; }
    public string Nombre { get; set; } = "";
    public string Descripcion { get; set; } = "";
    public DateTime Creado { get; set; } = DateTime.UtcNow;
    public int? CreadoPorId { get; set; }
    public bool Archivado { get; set; }
}

public sealed class MiembroEspacio
{
    public int EspacioId { get; set; }
    public int UsuarioId { get; set; }
    public RolEspacio Rol { get; set; }
    public DateTime Desde { get; set; } = DateTime.UtcNow;
    public int? AgregadoPorId { get; set; }
}

/// <summary>
/// Quién puede abrir un modelo (con su informe) y cómo: Editor o Lector. Los propietarios del espacio lo ven todo;
/// el resto de miembros solo ve los modelos en los que tiene un acceso.
/// </summary>
public sealed class AccesoModelo
{
    public int ModeloId { get; set; }
    public int UsuarioId { get; set; }
    public RolEspacio Rol { get; set; } = RolEspacio.Lector;
}

public sealed class OrigenCompartido
{
    public int EspacioId { get; set; }
    public int ConexionId { get; set; }
}

public sealed class ReglaFilas
{
    public int Id { get; set; }
    public int ModeloId { get; set; }
    public string Tabla { get; set; } = "";
    public string Expresion { get; set; } = "";
    public RolEspacio? Rol { get; set; }
    public int? UsuarioId { get; set; }
    public IReadOnlyList<int> Usuarios { get; set; } = [];
    public bool Activa { get; set; } = true;
}

public sealed class AtributoUsuario
{
    public int UsuarioId { get; set; }
    public string Clave { get; set; } = "";
    public string Valor { get; set; } = "";
}
