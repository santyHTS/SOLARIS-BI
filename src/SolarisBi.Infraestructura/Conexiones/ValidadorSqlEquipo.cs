using System.Data.Common;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;
using SolarisBi.Infraestructura.Conectores;

namespace SolarisBi.Infraestructura.Conexiones;

public sealed class ValidadorSqlEquipo(IRegistroConectores registro, OrigenesEntorno entorno) : IValidadorSqlEquipo
{
    public bool AdmiteSql(TipoConexion tipo) => registro.Obtener(tipo).Campos.Any(c => c.Clave == "consulta");

    public (string Sql, string? Error) Validar(Conexion origen, string? sql)
    {
        try
        {
            var instruccion = ConsultaSql.Validar(sql);
            if (origen.Parametros.GetValueOrDefault(Conexion.MarcaOrigenEquipo) is { } clave && entorno.Listo(clave)
                && ContieneSecretos(instruccion, entorno.Configuracion(clave).Secretos))
                return ("", "La instrucción contiene un valor reservado de la conexión del equipo.");
            return (instruccion, null);
        }
        catch (ErrorValidacion e) { return ("", e.Message); }
    }

    private static bool ContieneSecretos(string instruccion, IReadOnlyDictionary<string, string> secretos)
    {
        var valores = secretos.Values.Where(v => v.Length > 0).ToList();
        if (secretos.GetValueOrDefault("cadena") is { Length: > 0 } cadena)
        {
            try
            {
                var opciones = new DbConnectionStringBuilder { ConnectionString = cadena };
                foreach (var clave in new[] { "Pwd", "Password", "AccessToken", "Token" })
                    if (opciones.TryGetValue(clave, out var v) && Convert.ToString(v) is { Length: > 0 } texto)
                        valores.Add(texto);
            }
            catch (ArgumentException) { /* La cadena completa sigue incluida entre los valores a proteger. */ }
        }
        var normalizada = instruccion.Replace("''", "'");
        return valores.Any(v => normalizada.Contains("'" + v + "'", StringComparison.Ordinal)
            || (v.Length >= 8 && normalizada.Contains(v, StringComparison.Ordinal)));
    }
}
