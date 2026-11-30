using System.Text;
using System.Text.RegularExpressions;
using SolarisBi.Infraestructura.Conexiones;

namespace SolarisBi.Infraestructura.Conectores;

/// <summary>
/// La instrucción SQL opcional de una conexión. Solo se admite lectura: una sola sentencia que empiece por SELECT o WITH,
/// sin comentarios, sin «;» intermedios y sin palabras que escriban, ejecuten o cambien algo. Se comprueba al guardar, al probar
/// y otra vez justo antes de ejecutarla. No sustituye a los permisos de la cuenta con la que se conecta (que deberían ser de solo lectura):
/// es una barrera más. En SQL Server, además, se ejecuta dentro de una transacción que siempre se deshace.
/// </summary>
public static class ConsultaSql
{
    public const int MaxCaracteres = 8000;
    /// <summary>Nombre con el que aparece la consulta en el navegador de tablas.</summary>
    public const string NombreObjeto = "Consulta SQL";

    static readonly Regex Prohibidas = new(
        @"\b(INSERT|UPDATE|DELETE|MERGE|DROP|ALTER|CREATE|TRUNCATE|EXEC|EXECUTE|GRANT|REVOKE|DENY|INTO|OPENROWSET|OPENQUERY|OPENDATASOURCE|" +
        @"BULK|WAITFOR|SHUTDOWN|DBCC|BACKUP|RESTORE|KILL|USE|DECLARE|SET|CALL|LOAD|COPY|EXPORT|ATTACH|DETACH|PRAGMA|VACUUM)\b|\b(xp|sp)_\w*",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant | RegexOptions.Compiled);

    static readonly Regex Inicio = new(@"^(SELECT|WITH)\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant | RegexOptions.Compiled);

    /// <summary>Devuelve la consulta lista para ejecutar (sin «;» final) o lanza <see cref="ErrorValidacion"/> con el motivo. Vacía = sin consulta.</summary>
    public static string Validar(string? consulta)
    {
        var q = (consulta ?? "").Trim();
        if (q == "") return "";
        if (q.Length > MaxCaracteres) throw new ErrorValidacion($"La consulta SQL supera los {MaxCaracteres:N0} caracteres.");

        // «esqueleto»: la misma consulta con el contenido de textos e identificadores entrecomillados en blanco, para buscar palabras
        // sin confundirlas con datos («WHERE estado = 'update'» es legal).
        var esqueleto = new StringBuilder(q.Length);
        for (int i = 0; i < q.Length; i++)
        {
            var ch = q[i];
            if (ch is '\'' or '"' or '`' or '[')
            {
                var cierre = ch == '[' ? ']' : ch;
                int j = i + 1;
                while (true)
                {
                    if (j >= q.Length) throw new ErrorValidacion("La consulta SQL tiene un texto o un nombre entre comillas sin cerrar.");
                    if (q[j] == cierre)
                    {
                        if (j + 1 < q.Length && q[j + 1] == cierre) { j += 2; continue; } // comilla doblada = comilla literal
                        break;
                    }
                    j++;
                }
                esqueleto.Append(' ');
                i = j;
                continue;
            }
            if (ch == '-' && i + 1 < q.Length && q[i + 1] == '-' || ch == '/' && i + 1 < q.Length && q[i + 1] == '*' || ch == '#')
                throw new ErrorValidacion("Quita los comentarios de la consulta SQL (--, /* */ o #).");
            esqueleto.Append(ch);
        }

        // Solo se tolera «;» al final.
        var limpia = esqueleto.ToString().TrimEnd();
        while (limpia.EndsWith(';')) limpia = limpia[..^1].TrimEnd();
        if (limpia.Contains(';')) throw new ErrorValidacion("La consulta SQL debe ser una sola instrucción (sin «;» en medio).");
        // El «;» final no puede estar dentro de un texto (los textos sin cerrar ya se rechazaron), así que se quita también de la consulta.
        while (q.EndsWith(';')) q = q[..^1].TrimEnd();

        if (!Inicio.IsMatch(limpia.TrimStart())) throw new ErrorValidacion("La consulta SQL tiene que empezar por SELECT o WITH.");
        var m = Prohibidas.Match(limpia);
        if (m.Success) throw new ErrorValidacion($"La consulta SQL solo puede leer: no se admite «{m.Value.ToUpperInvariant()}».");
        return q;
    }
}
