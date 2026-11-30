using System.Data.Common;
using System.Net;
using System.Text.Json;
using DnsClient;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;

namespace SolarisBi.Infraestructura.Conectores;

public sealed class DestinosConector : IDestinosConector
{
    public DestinosConexion Obtener(ConfiguracionConexion conexion, bool restringida)
    {
        try
        {
            return conexion.Tipo switch
            {
                TipoConexion.SqlServer => new(restringida ? RedSql(conexion, true) : []),
                TipoConexion.MySql or TipoConexion.PostgreSql => new(restringida ? RedSql(conexion, false) : []),
                TipoConexion.MongoDb => Mongo(conexion.Param("servidor")),
                TipoConexion.Odbc => Odbc(conexion, restringida),
                TipoConexion.BigQuery => BigQuery(conexion, restringida),
                TipoConexion.Csv or TipoConexion.Excel => new([], Archivo: conexion.Param("archivo")),
                _ => throw new ErrorDestino("El conector no tiene una política de destinos.")
            };
        }
        catch (Exception e) when (e is ArgumentException or FormatException or JsonException)
        { throw new ErrorDestino("La configuración del destino no es válida."); }
    }

    private static List<DestinoRed> RedSql(ConfiguracionConexion c, bool sqlServer)
    {
        var valores = new List<string> { c.Param("servidor") };
        var cadena = c.Secreto("cadena");
        if (cadena.Length != 0)
        {
            var partes = new DbConnectionStringBuilder { ConnectionString = cadena };
            var claves = sqlServer ? new[] { "Server", "Data Source", "Addr", "Address", "Network Address", "Failover Partner" } : ["Host", "Server"];
            foreach (var clave in claves)
                if (partes.TryGetValue(clave, out var valor)) valores.Add(Convert.ToString(valor) ?? "");
        }
        var hosts = valores.Where(v => v.Length != 0).SelectMany(v => sqlServer ? [SqlServer(v)] :
            v.Split(',', StringSplitOptions.TrimEntries).Select(v => Separar(v))).Distinct().ToList();
        if (hosts.Count == 0) throw new ErrorDestino("Indica un servidor permitido.");
        return hosts;
    }

    private static DestinoRed SqlServer(string valor)
    {
        if (valor.StartsWith("tcp:", StringComparison.OrdinalIgnoreCase)) valor = valor[4..];
        if (valor.StartsWith('.') || valor.StartsWith('(') || valor.Contains('/'))
            throw new ErrorDestino("Usa un servidor SQL Server con TCP.");
        var partes = valor.Split(',', 2);
        var host = partes[0].Split('\\', 2)[0];
        var destino = Separar(host);
        if (partes.Length == 1) return destino;
        if (!int.TryParse(partes[1], out var puerto) || puerto is < 1 or > 65535)
            throw new ErrorDestino("El puerto del servidor no es válido.");
        return destino with { Puerto = puerto };
    }

    private static DestinosConexion Odbc(ConfiguracionConexion c, bool restringida)
    {
        var cadena = c.Secreto("cadena");
        if (restringida && cadena.Length != 0)
            throw new ErrorDestino("En la web configura ODBC con un DSN autorizado del servidor.");
        var dsn = c.Param("dsn");
        if (restringida && (dsn.Length == 0 || dsn.IndexOfAny([';', '=', '{', '}']) >= 0))
            throw new ErrorDestino("Indica un DSN permitido.");
        return new([], Dsn: dsn);
    }

    private static DestinosConexion Mongo(string valor)
    {
        if (!valor.StartsWith("mongodb", StringComparison.OrdinalIgnoreCase))
            return new([Separar(valor)]);
        var uri = new MongoDB.Driver.MongoUrl(valor);
        // Las credenciales se introducen en los campos protegidos. La URL solo contiene destinos y opciones.
        if (!string.IsNullOrEmpty(uri.Username) || !string.IsNullOrEmpty(uri.Password))
            throw new ErrorDestino("Indica las credenciales de MongoDB en sus campos de conexión.");
        var hosts = uri.Servers.Select(s => new DestinoRed(s.Host, s.Port)).ToList();
        if (valor.StartsWith("mongodb+srv://", StringComparison.OrdinalIgnoreCase))
        {
            if (hosts.Count != 1) throw new ErrorDestino("La URI SRV requiere un solo dominio.");
            return new([], Srv: hosts[0].Host.TrimEnd('.'));
        }
        return new(hosts);
    }

    private static DestinosConexion BigQuery(ConfiguracionConexion c, bool restringida)
    {
        if (!restringida) return new([]);
        using var credencial = JsonDocument.Parse(c.Secreto("credenciales"));
        var datos = credencial.RootElement;
        if (datos.ValueKind != JsonValueKind.Object ||
            !datos.TryGetProperty("type", out var tipo) || tipo.ValueKind != JsonValueKind.String || tipo.GetString() != "service_account")
            throw new ErrorDestino("BigQuery requiere una cuenta de servicio.");
        if (datos.TryGetProperty("token_uri", out var token) && (token.ValueKind != JsonValueKind.String ||
            token.GetString() is not ("https://oauth2.googleapis.com/token" or "https://accounts.google.com/o/oauth2/token")))
            throw new ErrorDestino("La cuenta de servicio debe usar el servicio oficial de tokens de Google.");
        if (datos.TryGetProperty("universe_domain", out var dominio) &&
            (dominio.ValueKind != JsonValueKind.String || dominio.GetString() != "googleapis.com"))
            throw new ErrorDestino("La cuenta de servicio debe usar el dominio oficial de Google.");
        return new([new("bigquery.googleapis.com"), new("oauth2.googleapis.com")]);
    }

    private static DestinoRed Separar(string valor)
    {
        valor = valor.Trim();
        if (IPAddress.TryParse(valor.Trim('[', ']'), out var ip)) return new(ip.ToString());
        if (Uri.TryCreate("tcp://" + valor, UriKind.Absolute, out var uri) && uri.UserInfo == "" &&
            uri.AbsolutePath == "/" && uri.Query == "" && uri.Fragment == "" && uri.HostNameType != UriHostNameType.Unknown)
            return new(uri.IdnHost.Trim('[', ']'), uri.Port > 0 ? uri.Port : null);
        throw new ErrorDestino("El servidor indicado no tiene un formato válido.");
    }
}

public sealed class ResolucionDestinosDns : IResolucionDestinos
{
    private readonly LookupClient _dns = new(new LookupClientOptions { UseCache = false, Retries = 0, Timeout = TimeSpan.FromSeconds(5) });

    public async Task<IReadOnlyList<IPAddress>> DireccionesAsync(string host, CancellationToken ct) =>
        await Dns.GetHostAddressesAsync(host, ct);

    public async Task<IReadOnlyList<DestinoRed>> ServidoresAsync(string host, CancellationToken ct)
    {
        try
        {
            var respuesta = await _dns.QueryAsync($"_mongodb._tcp.{host}", QueryType.SRV, cancellationToken: ct);
            return respuesta.Answers.SrvRecords().Select(r => new DestinoRed(r.Target.Value.TrimEnd('.'), r.Port)).ToList();
        }
        catch (DnsResponseException) { throw new ErrorDestino("No se pudieron comprobar los servidores de MongoDB."); }
    }
}
