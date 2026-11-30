using System.Net;

namespace SolarisBi.Aplicacion.Conectores;

public sealed record DestinoRed(string Host, int? Puerto = null);
public sealed record DestinosConexion(IReadOnlyList<DestinoRed> Hosts, string? Srv = null, string? Dsn = null, string? Archivo = null);

public interface IDestinosConector
{
    DestinosConexion Obtener(ConfiguracionConexion conexion, bool restringida);
}
public interface IResolucionDestinos
{
    Task<IReadOnlyList<IPAddress>> DireccionesAsync(string host, CancellationToken ct);
    Task<IReadOnlyList<DestinoRed>> ServidoresAsync(string host, CancellationToken ct);
}
public sealed class ErrorDestino(string mensaje) : Exception(mensaje);

public sealed class PoliticaDestinos
{
    private readonly IDestinosConector _extractor;
    private readonly IResolucionDestinos _dns;
    private readonly HashSet<string> _nombres = new(StringComparer.OrdinalIgnoreCase);
    private readonly List<IPNetwork> _redes = [];
    private readonly HashSet<string> _dsn;
    private readonly bool _restringida;
    private static readonly IPNetwork[] Privadas = new[] {
        "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "fc00::/7"
    }.Select(IPNetwork.Parse).ToArray();

    public PoliticaDestinos(IDestinosConector extractor, IResolucionDestinos dns, IEnumerable<string> servidores,
        IEnumerable<string> dsn, bool produccion)
    {
        _extractor = extractor;
        _dns = dns;
        _dsn = new(dsn.Select(x => x.Trim()), StringComparer.OrdinalIgnoreCase);
        foreach (var valor in servidores.Where(x => !string.IsNullOrWhiteSpace(x)))
        {
            var entrada = valor.Trim().TrimEnd('.');
            if (IPNetwork.TryParse(entrada, out var red)) _redes.Add(red);
            else if (IPAddress.TryParse(entrada, out var ip))
            {
                if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
                _redes.Add(new IPNetwork(ip, ip.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork ? 32 : 128));
            }
            else if (Uri.CheckHostName(entrada) == UriHostNameType.Dns) _nombres.Add(entrada);
            else throw new ErrorDestino("Hay una entrada inválida en Conexiones:ServidoresPermitidos.");
        }
        _restringida = produccion || _nombres.Count + _redes.Count > 0;
        if (produccion && _nombres.Count + _redes.Count == 0)
            throw new ErrorDestino("Configura Conexiones:ServidoresPermitidos antes de arrancar en Production.");
    }

    public bool DsnPermitido(string nombre) => !_restringida || _dsn.Contains(nombre);

    public void ValidarFormato(ConfiguracionConexion config) => _ = Extraer(config);

    private DestinosConexion Extraer(ConfiguracionConexion config)
    {
        var destinos = _extractor.Obtener(config, _restringida);
        if (destinos.Archivo is { } archivo && !NombreArchivo.Valido(archivo)) throw new ErrorDestino("Elige un archivo subido sin ruta.");
        if (destinos.Dsn is { } dsn && !DsnPermitido(dsn)) throw new ErrorDestino("El DSN no está permitido.");
        return destinos;
    }

    public async Task<ConfiguracionConexion> VerificarAsync(ConfiguracionConexion config, bool equipo, CancellationToken ct)
    {
        if (equipo) return config;
        var destinos = Extraer(config);
        if (!_restringida && destinos.Srv is null) return config;

        using var tiempo = CancellationTokenSource.CreateLinkedTokenSource(ct);
        tiempo.CancelAfter(TimeSpan.FromSeconds(Math.Min(10, config.Limites.TiempoSegundos)));
        try
        {
            var hosts = destinos.Hosts;
            if (destinos.Srv is { } srv)
            {
                if (_restringida && !_nombres.Contains(srv)) throw Rechazado();
                hosts = await _dns.ServidoresAsync(srv, tiempo.Token);
                if (hosts.Count == 0) throw Rechazado();
            }
            if (_restringida)
                foreach (var destino in hosts.Distinct()) await VerificarHostAsync(destino.Host, tiempo.Token);
            return config.Tipo == SolarisBi.Dominio.TipoConexion.MongoDb
                ? config with { DestinosMongoVerificados = hosts } : config;
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        { throw new ErrorDestino("No se pudo comprobar el destino dentro del tiempo permitido."); }
        catch (System.Net.Sockets.SocketException) { throw Rechazado(); }
    }

    private async Task VerificarHostAsync(string host, CancellationToken ct)
    {
        host = host.Trim().Trim('[', ']').TrimEnd('.');
        if (host.Length == 0 || host.Equals("localhost", StringComparison.OrdinalIgnoreCase) ||
            host.EndsWith(".localhost", StringComparison.OrdinalIgnoreCase)) throw Rechazado();
        IReadOnlyList<IPAddress> direcciones = IPAddress.TryParse(host, out var directa) ? [directa]
            : await _dns.DireccionesAsync(host, ct);
        var nombrePermitido = _nombres.Contains(host);
        if (direcciones.Count == 0) throw Rechazado();
        foreach (var ip in direcciones)
        {
            var direccion = ip.IsIPv4MappedToIPv6 ? ip.MapToIPv4() : ip;
            var redPermitida = _redes.Any(red => red.Contains(direccion) &&
                (!Privadas.Any(redPrivada => redPrivada.Contains(direccion)) || Privadas.Any(redPrivada =>
                    red.PrefixLength >= redPrivada.PrefixLength && redPrivada.Contains(red.BaseAddress))));
            if (Bloqueada(direccion) || !redPermitida && (!nombrePermitido || Privadas.Any(r => r.Contains(direccion))))
                throw Rechazado();
        }
    }

    private static bool Bloqueada(IPAddress ip)
    {
        if (IPAddress.IsLoopback(ip) || ip.IsIPv6LinkLocal || ip.IsIPv6Multicast ||
            ip.Equals(IPAddress.Any) || ip.Equals(IPAddress.IPv6Any) || ip.Equals(IPAddress.Broadcast) ||
            ip.Equals(IPAddress.Parse("fd00:ec2::254")) || ip.Equals(IPAddress.Parse("100.100.100.200")))
            return true;
        var bytes = ip.GetAddressBytes();
        if (bytes.Length == 4 && (bytes[0] == 0 || bytes[0] >= 224 || bytes[0] == 169 && bytes[1] == 254))
            return true;
        return false;
    }

    private static ErrorDestino Rechazado() => new("El destino no está permitido o no se pudo verificar.");
}

public static class NombreArchivo
{
    public static bool Valido(string nombre) => !string.IsNullOrWhiteSpace(nombre) &&
        nombre.Length <= 128 && nombre[0] != '.' && nombre != "." && !nombre.Contains("..") &&
        nombre.IndexOfAny(['/', '\\', ':', '<', '>', '"', '|', '?', '*', '\0']) < 0 && !nombre.Any(char.IsControl) &&
        !nombre.EndsWith('.') && !nombre.EndsWith(' ');
}
