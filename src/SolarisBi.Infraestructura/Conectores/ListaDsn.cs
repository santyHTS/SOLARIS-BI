using Microsoft.Win32;

namespace SolarisBi.Infraestructura.Conectores;

/// <summary>
/// Los nombres de los DSN ODBC de 64 bits de este equipo (de usuario y de sistema), para elegirlos de una lista.
/// Solo se leen los NOMBRES: ni el controlador ni ningún atributo del DSN (pueden guardar la sesión de Google).
/// </summary>
public static class ListaDsn
{
    const string Ruta = @"Software\ODBC\ODBC.INI\ODBC Data Sources";
    const string RutaSistema = @"SOFTWARE\ODBC\ODBC.INI\ODBC Data Sources";

    public static IReadOnlyList<string> Nombres()
    {
        if (!OperatingSystem.IsWindows()) return Array.Empty<string>();
        var nombres = new SortedSet<string>(StringComparer.OrdinalIgnoreCase);
        Leer(Registry.CurrentUser, Ruta, nombres);
        Leer(Registry.LocalMachine, RutaSistema, nombres);
        return nombres.ToList();
    }

    [System.Runtime.Versioning.SupportedOSPlatform("windows")]
    static void Leer(RegistryKey raiz, string ruta, ISet<string> destino)
    {
        try
        {
            using var clave = raiz.OpenSubKey(ruta);
            if (clave is null) return;
            foreach (var n in clave.GetValueNames())
                if (n.Length is > 0 and <= 128) destino.Add(n);
        }
        catch (Exception e) when (e is System.Security.SecurityException or UnauthorizedAccessException or IOException)
        {
            // sin permiso para esa parte del registro: se sigue con lo demás
        }
    }
}
