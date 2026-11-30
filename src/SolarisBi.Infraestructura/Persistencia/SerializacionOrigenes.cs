using System.Text.Json;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using SolarisBi.Dominio;

namespace SolarisBi.Infraestructura.Persistencia;

internal static class SerializacionOrigenes
{
    // Se conserva el formato de las versiones aprobadas guardadas por el esquema anterior.
    private sealed record VersionGuardada(string Nombre, string Parametros, string SecretoCifrado, bool AutoaprobadaEnLocal = false);

    public static string Parametros(IReadOnlyDictionary<string, string> parametros) => JsonSerializer.Serialize(parametros);
    public static IReadOnlyDictionary<string, string> LeerParametros(string json) =>
        JsonSerializer.Deserialize<Dictionary<string, string>>(json) ?? new();

    public static string Version(VersionAprobadaOrigen version) =>
        JsonSerializer.Serialize(new VersionGuardada(version.Nombre, Parametros(version.Parametros), version.SecretoCifrado, version.AutoaprobadaEnLocal));

    public static VersionAprobadaOrigen LeerVersion(string json)
    {
        var version = JsonSerializer.Deserialize<VersionGuardada>(json)
            ?? throw new InvalidDataException("La versión aprobada de la conexión no es válida.");
        return new(version.Nombre, LeerParametros(version.Parametros), version.SecretoCifrado, version.AutoaprobadaEnLocal);
    }

    public static readonly ValueComparer<IReadOnlyDictionary<string, string>> ComparadorParametros = new(
        (a, b) => ParametrosOrdenados(a) == ParametrosOrdenados(b),
        valor => ParametrosOrdenados(valor).GetHashCode(StringComparison.Ordinal),
        valor => new Dictionary<string, string>(valor));

    private static string ParametrosOrdenados(IReadOnlyDictionary<string, string>? valor) =>
        JsonSerializer.Serialize(valor?.OrderBy(p => p.Key, StringComparer.Ordinal));
}
