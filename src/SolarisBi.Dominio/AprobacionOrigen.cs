namespace SolarisBi.Dominio;

public enum EstadoOrigen { Borrador = 0, Pendiente = 1, Aprobado = 2, Rechazado = 3, Retirado = 4 }

public sealed record VersionAprobadaOrigen(string Nombre, IReadOnlyDictionary<string, string> Parametros, string SecretoCifrado, bool AutoaprobadaEnLocal = false);

public partial class Conexion
{
    public const string MarcaOrigenEquipo = "entorno";
    public bool EsOrigenEquipo => Parametros.ContainsKey(MarcaOrigenEquipo);
    public bool EsOrigenBaseEquipo => EsOrigenEquipo && CreadaPorId is null;
    public EstadoOrigen Estado { get; set; }
    public int Revision { get; set; } = 1;
    public string? PropuestoPor { get; set; }
    public string? UltimaEdicionPor { get; set; }
    public DateTime? FechaEdicionUtc { get; private set; }
    /// <summary>Cadena vacía si la versión anterior no tenía instrucción propia. Nulo si aún no hay versión anterior.</summary>
    public string? SqlAnteriorEquipo { get; private set; }
    public string? AprobadoPor { get; set; }
    public DateTime? FechaAprobacion { get; set; }
    public bool AutoaprobadaEnLocal { get; private set; }
    public string? MotivoRechazo { get; set; }
    public VersionAprobadaOrigen? VersionAprobada { get; set; }

    public void ConservarVersionAprobada()
    {
        if (Estado == EstadoOrigen.Aprobado)
            VersionAprobada = new(Nombre, new Dictionary<string, string>(Parametros), SecretoCifrado, AutoaprobadaEnLocal);
    }

    public void Proponer(string usuario, DateTime fecha)
    {
        if (Estado is not (EstadoOrigen.Pendiente or EstadoOrigen.Rechazado) || PropuestoPor is null)
            PropuestoPor = usuario;
        UltimaEdicionPor = usuario;
        FechaEdicionUtc = fecha;
        Estado = EstadoOrigen.Pendiente;
        AutoaprobadaEnLocal = false;
        MotivoRechazo = null;
        Revision++;
    }

    public void Aprobar(string actor, DateTime fecha, bool enLocal = false)
    {
        if (Estado != EstadoOrigen.Pendiente)
            throw new InvalidOperationException("Solo se puede aprobar una propuesta pendiente.");
        if (EsOrigenEquipo && VersionAprobada is { } vigente)
        {
            var sqlVigente = vigente.Parametros.GetValueOrDefault("consulta") ?? "";
            if (sqlVigente != (Parametros.GetValueOrDefault("consulta") ?? "")) SqlAnteriorEquipo = sqlVigente;
        }
        Estado = EstadoOrigen.Aprobado;
        AutoaprobadaEnLocal = enLocal;
        MotivoRechazo = null;
        AprobadoPor = actor;
        FechaAprobacion = fecha;
        VersionAprobada = null;
    }

    public Conexion? Vigente()
    {
        if (Estado == EstadoOrigen.Aprobado) return this;
        if (Estado is not (EstadoOrigen.Pendiente or EstadoOrigen.Rechazado) || VersionAprobada is not { } version) return null;
        return new Conexion
        {
            Id = Id, EspacioId = EspacioId, Nombre = version.Nombre, Tipo = Tipo, Parametros = version.Parametros, CreadaPorId = CreadaPorId,
            SecretoCifrado = version.SecretoCifrado, Estado = EstadoOrigen.Aprobado, Revision = Revision,
            AutoaprobadaEnLocal = version.AutoaprobadaEnLocal
        };
    }
}
