using Microsoft.Extensions.Configuration;
using SolarisBi.Dominio;

namespace SolarisBi.Infraestructura.Conexiones;

/// <summary>Una variable que usa un origen. Solo su nombre y si está puesta: el valor nunca sale del servidor.</summary>
public record VariableOrigen(string Nombre, bool Definida);

public record OrigenVista(string Clave, string Nombre, TipoConexion Tipo, bool Listo, List<VariableOrigen> Variables);

/// <summary>Un origen ya leído de sus variables. Solo vive en memoria.</summary>
public record ConfiguracionOrigen(TipoConexion Tipo, Dictionary<string, string> Parametros, Dictionary<string, string> Secretos);

/// <summary>
/// Los orígenes de SOLARIS que el equipo declara con variables de entorno (prefijo SOLARIS_).
/// La lista es fija, y de cada origen salen juntos servidor, usuario y contraseña, siempre de sus propias variables:
/// la interfaz no puede elegir qué variable se lee ni mandar esa contraseña a otro servidor.
/// En la base de metadatos solo se guarda la clave del origen; los valores se leen al conectar.
/// </summary>
public class OrigenesEntorno
{
    /// <summary>Parámetro con el que una conexión guardada dice de qué origen sale. Ningún conector tiene un campo con este nombre.</summary>
    public const string Marca = Conexion.MarcaOrigenEquipo;

    sealed record Campo(string Variable, string Destino, bool Secreto = false);
    sealed record Perfil(string Clave, string Nombre, TipoConexion Tipo, Campo[] Campos, Dictionary<string, string> Fijos);

    static Perfil SqlServer(string clave, string nombre, string prefijo) => new(clave, nombre, TipoConexion.SqlServer, new[]
    {
        new Campo(prefijo + "__Servidor", "servidor"),
        new Campo(prefijo + "__Base", "baseDatos"),
        new Campo(prefijo + "__Usuario", "usuario"),
        new Campo(prefijo + "__Contrasena", "contrasena", Secreto: true),
    }, new());

    static readonly Perfil[] Perfiles =
    {
        SqlServer("accesos", "SOLARIS · Accesos", "SOLARIS_Gaia__Accesos"),
        SqlServer("planificacion", "SOLARIS · Planificación", "SOLARIS_Planificacion"),
        // La variable trae la cadena ODBC completa (normalmente «DSN=BQCOL;», el DSN de este equipo).
        new("bigquery", "SOLARIS · BigQuery", TipoConexion.Odbc,
            new[] { new Campo("SOLARIS_ConnectionStrings__BigQuery", "cadena", Secreto: true) },
            new() { ["dialecto"] = "bigquery" }),
    };

    readonly Func<string, string?> _leer;
    readonly IConfiguration? _cfg;

    /// <param name="leer">Cómo se lee una variable (en las pruebas, valores inventados).</param>
    public OrigenesEntorno(Func<string, string?> leer, IConfiguration? cfg = null) { _leer = leer; _cfg = cfg; }

    // La contraseña y la cadena se usan tal cual; en lo demás sobran los espacios.
    string Valor(Campo c) => c.Secreto ? _leer(c.Variable) ?? "" : (_leer(c.Variable) ?? "").Trim();

    public List<OrigenVista> Estado() => Perfiles.Select(p =>
    {
        var variables = p.Campos.Select(c => new VariableOrigen(c.Variable, Valor(c) != "")).ToList();
        return new OrigenVista(p.Clave, p.Nombre, p.Tipo, variables.All(v => v.Definida), variables);
    }).ToList();

    public bool Listo(string clave) => Estado().Any(o => o.Clave == clave && o.Listo);

    /// <summary>Lo único que ve la interfaz de una conexión de este tipo: su clave y los valores fijos del origen.</summary>
    public Dictionary<string, string> Publicos(string clave)
    {
        var publicos = new Dictionary<string, string>(Perfiles.FirstOrDefault(p => p.Clave == clave)?.Fijos ?? new());
        publicos[Marca] = clave;
        return publicos;
    }

    public ConfiguracionOrigen Configuracion(string clave)
    {
        var p = Perfiles.FirstOrDefault(x => x.Clave == clave) ?? throw new ErrorValidacion($"El origen «{clave}» no existe.");
        var faltan = p.Campos.Where(c => Valor(c) == "").Select(c => c.Variable).ToList();
        if (faltan.Count > 0)
            throw new ErrorValidacion($"Faltan variables de entorno: {string.Join(", ", faltan)}. Ponlas y reinicia SOLARIS BI.");

        var parametros = new Dictionary<string, string>(p.Fijos);
        var secretos = new Dictionary<string, string>();
        foreach (var c in p.Campos) (c.Secreto ? secretos : parametros)[c.Destino] = Valor(c);
        // El conector no trata el usuario como secreto, pero tampoco debe salir en los mensajes de error.
        if (parametros.TryGetValue("usuario", out var usuario)) secretos["ocultar-usuario"] = usuario;

        // El certificado del servidor se comprueba siempre, salvo que quien administra el equipo diga lo contrario para ese origen.
        if (p.Tipo == TipoConexion.SqlServer &&
            string.Equals(_cfg?[$"Origenes:{clave}:ConfiarCertificado"], "true", StringComparison.OrdinalIgnoreCase))
            parametros["confiarCertificado"] = "si";
        return new ConfiguracionOrigen(p.Tipo, parametros, secretos);
    }
}
