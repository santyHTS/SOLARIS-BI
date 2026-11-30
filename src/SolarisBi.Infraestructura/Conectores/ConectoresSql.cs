using System.Data.Common;
using Microsoft.Data.SqlClient;
using MySqlConnector;
using Npgsql;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;

namespace SolarisBi.Infraestructura.Conectores;

public class ConectorSqlServer : ConectorAdoNetBase
{
    public override TipoConexion Tipo => TipoConexion.SqlServer;
    public override string Nombre => "SQL Server";
    public override IReadOnlyList<CampoConfiguracion> Campos { get; } = new CampoConfiguracion[]
    {
        new("servidor", "Servidor", Obligatorio: true, Ayuda: @"Por ejemplo: servidor, servidor\instancia o (localdb)\MSSQLLocalDB"),
        new("baseDatos", "Base de datos", Obligatorio: true),
        // Opciones avanzadas
        new("tiempoEspera", "Tiempo de espera del comando en minutos", "numero", Ayuda: "Vacío = lo habitual (3 minutos al cargar). Máximo 60."),
        new("consulta", "Instrucción SQL (opcional)", "area",
            Ayuda: "Solo lectura: una sola instrucción SELECT o WITH, sin comentarios. Si la pones, solo se carga lo que devuelva."),
        new("cifrar", "Cifrar la conexión (TLS)", "seleccion", PorDefecto: "si", Opciones: new[] { "si", "no" }),
        new("confiarCertificado", "Confiar en el certificado del servidor", "seleccion", PorDefecto: "no", Opciones: new[] { "no", "si" },
            Ayuda: "Solo «sí» en servidores de desarrollo con certificado propio."),
        // Credenciales de conexión
        new("autenticacion", "Tipo de autenticación", "seleccion", PorDefecto: "Básica", Opciones: new[] { "Básica", "Windows" },
            Ayuda: "Básica: usuario y contraseña de SQL Server. Windows: la cuenta de Windows con la que se ejecuta SOLARIS BI."),
        new("usuario", "Nombre de usuario"),
        new("contrasena", "Contraseña", "password", Secreto: true),
    };

    protected override DbConnection Crear(ConfiguracionConexion c)
    {
        var b = new SqlConnectionStringBuilder
        {
            DataSource = c.Param("servidor"),
            InitialCatalog = c.Param("baseDatos"),
            ConnectTimeout = 15,
            Encrypt = c.Param("cifrar", "si") == "si",
            TrustServerCertificate = c.Param("confiarCertificado", "no") == "si",
            ApplicationIntent = ApplicationIntent.ReadOnly,
            ApplicationName = "SolarisBI",
        };
        var usuario = c.Param("usuario");
        var tipo = c.Param("autenticacion");
        // Las conexiones guardadas antes de este campo no lo tienen: sin usuario eran de Windows.
        if (tipo == "Windows" || (tipo == "" && usuario == "")) b.IntegratedSecurity = true;
        else
        {
            if (usuario == "") throw new InvalidOperationException("Escribe el nombre de usuario o elige la autenticación de Windows.");
            b.UserID = usuario; b.Password = c.Secreto("contrasena");
        }
        return new SqlConnection(b.ConnectionString);
    }

    protected override string SqlLista =>
        "SELECT TABLE_SCHEMA, TABLE_NAME, TABLE_TYPE FROM INFORMATION_SCHEMA.TABLES ORDER BY TABLE_SCHEMA, TABLE_NAME";
    protected override string SqlColumnas =>
        "SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE FROM INFORMATION_SCHEMA.COLUMNS " +
        "WHERE TABLE_SCHEMA = @e AND TABLE_NAME = @n ORDER BY ORDINAL_POSITION";
    protected override string Entrecomillar(string i) => "[" + i.Replace("]", "]]") + "]";
    protected override string SqlVistaPrevia(string t, int filas) => $"SELECT TOP ({filas}) * FROM {t}";
}

public class ConectorPostgreSql : ConectorAdoNetBase
{
    public override TipoConexion Tipo => TipoConexion.PostgreSql;
    public override string Nombre => "PostgreSQL";
    public override IReadOnlyList<CampoConfiguracion> Campos { get; } = new CampoConfiguracion[]
    {
        new("servidor", "Servidor", Obligatorio: true, PorDefecto: "localhost"),
        new("puerto", "Puerto", "numero", PorDefecto: "5432"),
        new("baseDatos", "Base de datos", Obligatorio: true),
        new("usuario", "Usuario", Obligatorio: true),
        new("contrasena", "Contraseña", "password", Secreto: true),
        new("ssl", "Modo SSL", "seleccion", PorDefecto: "Prefer", Opciones: new[] { "Disable", "Prefer", "Require", "VerifyFull" }),
    };

    protected override DbConnection Crear(ConfiguracionConexion c)
    {
        var b = new NpgsqlConnectionStringBuilder
        {
            Host = c.Param("servidor"),
            Port = int.TryParse(c.Param("puerto", "5432"), out var p) ? p : 5432,
            Database = c.Param("baseDatos"),
            Username = c.Param("usuario"),
            Password = c.Secreto("contrasena"),
            SslMode = Enum.TryParse<SslMode>(c.Param("ssl", "Prefer"), true, out var m) ? m : SslMode.Prefer,
            Timeout = 15,
            ApplicationName = "SolarisBI",
            Options = "-c default_transaction_read_only=on",
        };
        return new NpgsqlConnection(b.ConnectionString);
    }

    protected override string SqlLista =>
        "SELECT table_schema, table_name, table_type FROM information_schema.tables " +
        "WHERE table_schema NOT IN ('pg_catalog', 'information_schema') ORDER BY table_schema, table_name";
    protected override string SqlColumnas =>
        "SELECT column_name, data_type, is_nullable FROM information_schema.columns " +
        "WHERE table_schema = @e AND table_name = @n ORDER BY ordinal_position";
    protected override string Entrecomillar(string i) => "\"" + i.Replace("\"", "\"\"") + "\"";
    protected override string SqlVistaPrevia(string t, int filas) => $"SELECT * FROM {t} LIMIT {filas}";
}

/// <summary>MySQL y MariaDB (mismo protocolo).</summary>
public class ConectorMySql : ConectorAdoNetBase
{
    public override TipoConexion Tipo => TipoConexion.MySql;
    public override string Nombre => "MySQL / MariaDB";
    public override IReadOnlyList<CampoConfiguracion> Campos { get; } = new CampoConfiguracion[]
    {
        new("servidor", "Servidor", Obligatorio: true, PorDefecto: "localhost"),
        new("puerto", "Puerto", "numero", PorDefecto: "3306"),
        new("baseDatos", "Base de datos", Obligatorio: true),
        new("usuario", "Usuario", Obligatorio: true),
        new("contrasena", "Contraseña", "password", Secreto: true),
        new("ssl", "Modo SSL", "seleccion", PorDefecto: "Preferred", Opciones: new[] { "None", "Preferred", "Required", "VerifyFull" }),
    };

    protected override DbConnection Crear(ConfiguracionConexion c)
    {
        var b = new MySqlConnectionStringBuilder
        {
            Server = c.Param("servidor"),
            Port = uint.TryParse(c.Param("puerto", "3306"), out var p) ? p : 3306,
            Database = c.Param("baseDatos"),
            UserID = c.Param("usuario"),
            Password = c.Secreto("contrasena"),
            SslMode = Enum.TryParse<MySqlSslMode>(c.Param("ssl", "Preferred"), true, out var m) ? m : MySqlSslMode.Preferred,
            ConnectionTimeout = 15,
            ApplicationName = "SolarisBI",
        };
        return new MySqlConnection(b.ConnectionString);
    }

    // En MySQL «esquema» y «base de datos» son lo mismo: se lista solo la base configurada.
    protected override string SqlLista =>
        "SELECT TABLE_SCHEMA, TABLE_NAME, TABLE_TYPE FROM information_schema.TABLES " +
        "WHERE TABLE_SCHEMA = @bd ORDER BY TABLE_NAME";
    protected override IEnumerable<(string, object)> ParametrosLista(ConfiguracionConexion c) =>
        new[] { ("@bd", (object)c.Param("baseDatos")) };
    protected override string SqlColumnas =>
        "SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE FROM information_schema.COLUMNS " +
        "WHERE TABLE_SCHEMA = @e AND TABLE_NAME = @n ORDER BY ORDINAL_POSITION";
    protected override string Entrecomillar(string i) => "`" + i.Replace("`", "``") + "`";
    protected override string SqlVistaPrevia(string t, int filas) => $"SELECT * FROM {t} LIMIT {filas}";
}
