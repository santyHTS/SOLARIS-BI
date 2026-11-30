using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;
using SolarisBi.Aplicacion.Seguridad;

namespace SolarisBi.Infraestructura.Seguridad;

/// <summary>Cifra secretos con ASP.NET Data Protection (DPAPI en Windows). El texto plano nunca se guarda ni se registra.</summary>
public class AlmacenSecretosDataProtection : IAlmacenSecretos
{
    readonly IDataProtector _p;
    readonly IDataProtector? _anterior;
    public AlmacenSecretosDataProtection(IDataProtectionProvider proveedor, IDataProtectionProvider? anterior = null)
    {
        _p = proveedor.CreateProtector("SolarisBi.Secretos.v1");
        _anterior = anterior?.CreateProtector("SolarisBi.Secretos.v1");
    }
    public string Cifrar(string textoPlano) => _p.Protect(textoPlano);
    public string Descifrar(string cifrado)
    {
        try { return _p.Unprotect(cifrado); }
        catch (CryptographicException) when (_anterior is not null) { return _anterior.Unprotect(cifrado); }
    }
}

/// <summary>PBKDF2-SHA256 con sal aleatoria. Formato: v1.iteraciones.sal.hash</summary>
public class HasheadorPbkdf2 : IHasheadorContrasena
{
    const int Iteraciones = 210_000;

    public string Hashear(string contrasena)
    {
        var sal = RandomNumberGenerator.GetBytes(16);
        var h = Rfc2898DeriveBytes.Pbkdf2(contrasena, sal, Iteraciones, HashAlgorithmName.SHA256, 32);
        return $"v1.{Iteraciones}.{Convert.ToBase64String(sal)}.{Convert.ToBase64String(h)}";
    }

    public bool Verificar(string contrasena, string hash)
    {
        var p = hash.Split('.');
        if (p.Length != 4 || p[0] != "v1" || !int.TryParse(p[1], out var it)) return false;
        var sal = Convert.FromBase64String(p[2]);
        var esperado = Convert.FromBase64String(p[3]);
        var real = Rfc2898DeriveBytes.Pbkdf2(contrasena, sal, it, HashAlgorithmName.SHA256, esperado.Length);
        return CryptographicOperations.FixedTimeEquals(real, esperado);
    }
}
