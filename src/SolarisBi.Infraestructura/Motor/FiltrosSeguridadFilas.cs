using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using SolarisBi.Aplicacion.Motor;
using SolarisBi.Aplicacion.Seguridad;
using SolarisBi.Infraestructura.Motor.Expresiones;

namespace SolarisBi.Infraestructura.Motor;

internal static class FiltrosSeguridadFilas
{
    internal sealed record Arista(string Origen, string ColumnaOrigen, string Destino, string ColumnaDestino);
    internal sealed record Plan(string Huella, IReadOnlyDictionary<string, string> Vistas);

    internal static string Compilar(string expresion, EstadoTabla tabla, ContextoFilas contexto, bool validar = false)
    {
        var faltaAtributo = false;
        var compilador = new CompiladorFila(c =>
        {
            if (!tabla.Nombre.Equals(c.Tabla, StringComparison.OrdinalIgnoreCase) ||
                !tabla.Columnas.Any(x => x.Nombre.Equals(c.Nombre, StringComparison.OrdinalIgnoreCase)))
                throw new ErrorModelo("La regla solo puede usar columnas de su tabla.", c.Pos);
            return "f." + Q(c.Nombre);
        }, r => throw new ErrorModelo("Una regla por filas no admite referencias a medidas.", r.Pos), n =>
        {
            if (n is not Llamada l) return null;
            if (l.Nombre == "USUARIO")
            {
                if (l.Args.Count != 0) throw new ErrorModelo("USUARIO() no acepta argumentos.", l.Pos);
                if (contexto.Usuario == "") faltaAtributo = true;
                return CompiladorFila.Literal(contexto.Usuario);
            }
            if (l.Nombre != "ATRIBUTO") return null;
            if (l.Args.Count != 1 || l.Args[0] is not Txt t || string.IsNullOrWhiteSpace(t.Valor))
                throw new ErrorModelo("ATRIBUTO requiere una clave entre comillas.", l.Pos);
            if (contexto.Atributos.TryGetValue(t.Valor.Trim().ToUpperInvariant(), out var valor))
                return CompiladorFila.Literal(valor);
            faltaAtributo = true;
            return "NULL";
        });
        var sql = compilador.Compilar(Analizador.Analizar(expresion));
        if (validar) return sql;
        return faltaAtributo ? "FALSE" : $"coalesce(({sql}), FALSE)";
    }

    internal static Plan Crear(EstadoModelo estado, DefinicionModelo def, FilasEfectivas filas, int? usuarioId)
    {
        var comp = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var grupo in filas.Contexto.Reglas.GroupBy(r => r.Tabla, StringComparer.OrdinalIgnoreCase))
        {
            if (!estado.Tablas.TryGetValue(grupo.Key, out var tabla))
                throw new ErrorModelo("Una regla por filas hace referencia a una tabla que ya no está cargada.");
            var condiciones = grupo
                .Where(r => r.Rol is null && r.UsuarioId is null && r.Usuarios.Count == 0 ||
                    r.Rol is not null && r.Rol == filas.Rol ||
                    usuarioId is { } cuenta && (r.UsuarioId == cuenta || r.Usuarios.Contains(cuenta)))
                .Select(r => Compilar(r.Expresion, tabla, filas.Contexto)).ToList();
            comp[tabla.Nombre] = condiciones.Count == 0 ? "FALSE" : "(" + string.Join(" OR ", condiciones) + ")";
        }
        var aristas = new List<Arista>();
        for (var i = 0; i < def.Relaciones.Count; i++)
        {
            var r = def.Relaciones[i];
            if (!r.Activa) continue;
            if (estado.Relaciones.ElementAtOrDefault(i)?.Valida != true)
                throw new ErrorModelo("Corrige las relaciones activas antes de consultar un modelo con seguridad por filas.");
            aristas.Add(new(r.HaciaTabla, r.HaciaColumna, r.DesdeTabla, r.DesdeColumna));
            if (r.Direccion == "doble") aristas.Add(new(r.DesdeTabla, r.DesdeColumna, r.HaciaTabla, r.HaciaColumna));
        }
        const int maxPredicados = 2048;
        var restantes = maxPredicados;
        string Seleccion(string tabla, HashSet<string> visitadas)
        {
            if (--restantes < 0) throw new ErrorModelo("La propagación de las reglas supera el máximo de relaciones permitido.");
            var predicados = new List<string>();
            if (comp.TryGetValue(tabla, out var condicion)) predicados.Add(condicion);
            foreach (var a in aristas.Where(a => StringComparer.OrdinalIgnoreCase.Equals(a.Destino, tabla) && !visitadas.Contains(a.Origen)))
            {
                var rama = new HashSet<string>(visitadas, StringComparer.OrdinalIgnoreCase) { a.Origen };
                predicados.Add($"{Q(a.ColumnaDestino)} IN (SELECT {Q(a.ColumnaOrigen)} FROM ({Seleccion(a.Origen, rama)}) AS permitidas)");
            }
            var origen = $"{Q(estado.Esquema)}.{Q(tabla)}";
            return predicados.Count == 0 ? $"SELECT f.* FROM {origen} AS f" :
                $"SELECT f.* FROM {origen} AS f WHERE " + string.Join(" AND ", predicados);
        }
        // Propagar únicamente desde tablas alcanzables desde una regla.
        var restringidas = comp.Keys.ToHashSet(StringComparer.OrdinalIgnoreCase);
        while (true)
        {
            var nuevas = aristas.Where(a => restringidas.Contains(a.Origen)).Select(a => a.Destino).ToArray();
            var antes = restringidas.Count;
            restringidas.UnionWith(nuevas);
            if (antes == restringidas.Count) break;
        }
        aristas.RemoveAll(a => !restringidas.Contains(a.Origen));
        var vistas = estado.Tablas.Values.ToDictionary(t => t.Nombre,
            t => Seleccion(t.Nombre, new HashSet<string>(StringComparer.OrdinalIgnoreCase) { t.Nombre }), StringComparer.OrdinalIgnoreCase);
        var huella = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(vistas))));
        return new(huella, vistas);
    }

    private static string Q(string nombre) => CompiladorFila.Ident(nombre);
}
