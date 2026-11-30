using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Xml.Linq;
using Microsoft.AspNetCore.DataProtection;

namespace SolarisBi.Web.Seguridad;

internal static class ConfiguracionClaves
{
    internal static IDataProtectionProvider Preparar(WebApplicationBuilder app, string datos, string perfil)
    {
        var produccion = app.Environment.IsProduction();
        var anterior = Path.Combine(datos, "claves");
        var elegida = app.Configuration["Seguridad:CarpetaClaves"];
        if (produccion && (string.IsNullOrWhiteSpace(elegida) || !Path.IsPathFullyQualified(elegida)))
            throw new InvalidOperationException("En Production configura una ruta absoluta en Seguridad:CarpetaClaves.");
        var raiz = Path.GetFullPath(elegida ?? anterior);
        if (produccion && (Contiene(perfil, raiz) || Contiene(app.Environment.ContentRootPath, raiz)))
            throw new InvalidOperationException("El almacén de claves debe estar fuera del perfil y de la carpeta publicada.");
        if (Contiene(app.Environment.WebRootPath, raiz) || Contiene(app.Environment.WebRootPath, Path.GetFullPath(datos)))
            throw new InvalidOperationException("El almacén de datos y claves debe estar fuera del contenido público.");

        var carpeta = Directory.CreateDirectory(raiz);
        if (produccion)
        {
            for (var actual = carpeta; actual is not null; actual = actual.Parent)
                if ((actual.Attributes & FileAttributes.ReparsePoint) != 0)
                    throw new InvalidOperationException("El almacén de claves debe usar una carpeta persistente sin enlaces de redirección.");
            if (carpeta.GetFiles("key-*.xml").Any(f => !EstaCifrada(f)))
                throw new InvalidOperationException("El almacén de claves contiene una clave sin cifrado en reposo.");
        }
        var dp = app.Services.AddDataProtection().SetApplicationName("SolarisBI").PersistKeysToFileSystem(carpeta);
        var certificado = app.Configuration["Seguridad:CertificadoClaves"];
        if (!string.IsNullOrWhiteSpace(certificado))
        {
            try
            {
                var cert = X509CertificateLoader.LoadPkcs12FromFile(certificado, app.Configuration["Seguridad:ContrasenaCertificado"],
                    X509KeyStorageFlags.EphemeralKeySet);
                if (!cert.HasPrivateKey || cert.GetRSAPublicKey() is null)
                    throw new CryptographicException();
                dp.ProtectKeysWithCertificate(cert);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or CryptographicException)
            { throw new InvalidOperationException("No se pudo cargar un certificado RSA válido para cifrar las claves."); }
        }
        else if (OperatingSystem.IsWindows()) dp.ProtectKeysWithDpapi(protectToLocalMachine: produccion);
        else if (produccion) throw new InvalidOperationException("Configura un certificado para cifrar las claves en Production.");

        var historica = Directory.Exists(anterior) ? new DirectoryInfo(anterior) : carpeta;
        return DataProtectionProvider.Create(historica, b => b.SetApplicationName("SolarisBi").DisableAutomaticKeyGeneration());
    }

    internal static void Comprobar(IServiceProvider servicios)
    {
        try
        {
            var protector = servicios.GetRequiredService<IDataProtectionProvider>().CreateProtector("SolarisBI.Arranque");
            if (protector.Unprotect(protector.Protect("almacen-persistente")) != "almacen-persistente")
                throw new CryptographicException();
        }
        catch (Exception e) when (e is CryptographicException or IOException or UnauthorizedAccessException)
        { throw new InvalidOperationException("No se pudo escribir o descifrar una clave persistente de SOLARIS BI."); }
    }

    private static bool EstaCifrada(FileInfo archivo)
    {
        if ((archivo.Attributes & FileAttributes.ReparsePoint) != 0) return false;
        return XDocument.Load(archivo.FullName).Descendants().Any(x => x.Name.LocalName == "encryptedSecret");
    }

    private static bool Contiene(string? padre, string ruta)
    {
        if (string.IsNullOrWhiteSpace(padre)) return false;
        var relativo = Path.GetRelativePath(padre, ruta);
        return !Path.IsPathRooted(relativo) && relativo != ".." && !relativo.StartsWith(".." + Path.DirectorySeparatorChar, StringComparison.Ordinal);
    }
}
