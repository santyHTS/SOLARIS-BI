using System.Diagnostics;
using DuckDB.NET.Data;
using SolarisBi.Aplicacion.Motor;

namespace SolarisBi.Infraestructura.Motor;

public sealed record ValorFrecuente(string? Valor, long Veces);

/// <summary>Cómo es una columna en los datos cargados: se calcula con todas las filas, no con una muestra.</summary>
public sealed record PerfilColumna(string Tabla, string Columna, string Tipo, long Filas, long Nulos, long Distintos,
    long Duplicados, long ValoresRepetidos, bool Unica, List<ValorFrecuente> Repetidos);

/// <summary>La relación que proponen los datos, ya orientada: «desde» es el lado muchos (o uno, en las uno-uno).</summary>
public sealed record RelacionPropuesta(string DesdeTabla, string DesdeColumna, string HaciaTabla, string HaciaColumna, string Cardinalidad, string Motivo);

/// <summary>
/// Análisis de dos columnas para relacionarlas. «Observada» sale de los datos; las banderas «Admite…» dicen qué cardinalidades
/// no contradicen esos datos (muchos-uno: «hacia» es única; uno-muchos: «desde» es única).
/// </summary>
public sealed record AnalisisRelacion(
    PerfilColumna? Desde, PerfilColumna? Hacia, bool TiposCompatibles,
    long ValoresComunes, long DesdeSinCorrespondencia, long HaciaSinCorrespondencia, List<string> EjemplosSinCorrespondencia,
    string Observada, string Certeza, bool AdmiteMuchosUno, bool AdmiteUnoMuchos, bool AdmiteUnoUno, bool AdmiteMuchosMuchos,
    RelacionPropuesta? Recomendada, string Nivel, List<string> Mensajes);

public sealed record MuestraTabla(List<ColumnaCatalogo> Columnas, List<object?[]> Filas, long Total, bool Truncada, Dictionary<string, string>? Procedencia);

/// <summary>Resultado previsto de una unificación, sin crear nada.</summary>
public sealed record VistaUnificacion(
    List<ColumnaCatalogo> Columnas, Dictionary<string, string> Procedencia, List<object?[]> Filas, long Total,
    long FilasPrincipal, long FilasSecundaria, long Coincidentes, long PrincipalSinCoincidencia, long SecundariaSinCoincidencia,
    long ClavesRepetidasPrincipal, long ClavesRepetidasSecundaria, long FilasExtra, Dictionary<string, long> Nulos,
    long Milisegundos, string Nivel, List<string> Avisos);

/// <summary>Relaciones del modelo: validación al cargar, análisis de cardinalidad, unificaciones y nombres.</summary>
public sealed partial class MotorDatos
{
    static long Escalar(DuckDBConnection cn, string sql)
    {
        using var cmd = cn.CreateCommand();
        cmd.CommandText = sql;
        var v = cmd.ExecuteScalar();
        return v is null or DBNull ? 0 : Convert.ToInt64(v);
    }

    static List<object?[]> LeerFilas(DuckDBConnection cn, string sql)
    {
        using var cmd = cn.CreateCommand();
        cmd.CommandText = sql;
        using var r = cmd.ExecuteReader();
        var filas = new List<object?[]>();
        while (r.Read())
        {
            var f = new object?[r.FieldCount];
            for (var i = 0; i < f.Length; i++) f[i] = Valores.ParaSalida(r.IsDBNull(i) ? null : r.GetValue(i));
            filas.Add(f);
        }
        return filas;
    }

    static PerfilColumna Perfil(DuckDBConnection cn, string referencia, string tabla, ColumnaCatalogo c, bool detalle = true)
    {
        var q = Q(c.Nombre);
        long filas, noNulos, distintos;
        using (var cmd = cn.CreateCommand())
        {
            cmd.CommandText = $"SELECT count(*), count({q}), count(DISTINCT {q}) FROM {referencia}";
            using var r = cmd.ExecuteReader();
            r.Read();
            filas = Convert.ToInt64(r.GetValue(0)); noNulos = Convert.ToInt64(r.GetValue(1)); distintos = Convert.ToInt64(r.GetValue(2));
        }
        var repetidos = new List<ValorFrecuente>();
        long valores = 0;
        if (detalle && noNulos > distintos)
        {
            valores = Escalar(cn, $"SELECT count(*) FROM (SELECT {q} FROM {referencia} WHERE {q} IS NOT NULL GROUP BY {q} HAVING count(*) > 1)");
            foreach (var f in LeerFilas(cn, $"SELECT CAST({q} AS VARCHAR), count(*) FROM {referencia} WHERE {q} IS NOT NULL GROUP BY {q} HAVING count(*) > 1 ORDER BY 2 DESC, 1 LIMIT 5"))
                repetidos.Add(new(f[0]?.ToString(), Convert.ToInt64(f[1])));
        }
        return new(tabla, c.Nombre, c.Tipo, filas, filas - noNulos, distintos, noNulos - distintos, valores, noNulos > 0 && noNulos == distintos, repetidos);
    }

    /// <summary>Filas de «a» con un valor que no aparece en «b» (los vacíos no cuentan).</summary>
    static long SinCorrespondencia(DuckDBConnection cn, string a, string ca, string b, string cb) =>
        Escalar(cn, $"SELECT count(*) FROM {a} f WHERE f.{Q(ca)} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM {b} d WHERE d.{Q(cb)} = f.{Q(ca)})");

    static string Observada(PerfilColumna d, PerfilColumna h)
    {
        if (d.Filas == d.Nulos || h.Filas == h.Nulos) return "indeterminada";
        return (d.Unica, h.Unica) switch
        {
            (true, true) => "uno-uno", (false, true) => "muchos-uno", (true, false) => "uno-muchos", _ => "muchos-muchos"
        };
    }

    static string Ejemplo(PerfilColumna p) =>
        p.Repetidos.Count > 0 ? $" (por ejemplo, «{p.Repetidos[0].Valor}» aparece {p.Repetidos[0].Veces:N0} veces)" : "";

    // ---------- validación al cargar ----------
    List<EstadoRelacion> ValidarRelaciones(DefinicionModelo def, EstadoModelo estado)
    {
        var lista = new List<EstadoRelacion>();
        foreach (var r in def.Relaciones)
        {
            var e = new EstadoRelacion
            {
                Relacion = new() { DesdeTabla = r.DesdeTabla, DesdeColumna = r.DesdeColumna, HaciaTabla = r.HaciaTabla, HaciaColumna = r.HaciaColumna, Cardinalidad = r.Cardinalidad }
            };
            lista.Add(e);
            try
            {
                if (r.Cardinalidad is not ("muchos-uno" or "uno-uno" or "muchos-muchos"))
                    throw new ErrorModelo($"La cardinalidad «{r.Cardinalidad}» no existe (muchos-uno, uno-uno o muchos-muchos).");
                if (r.Direccion is not ("simple" or "doble")) throw new ErrorModelo("La dirección debe ser «simple» o «doble».");
                if (!estado.Tablas.TryGetValue(r.DesdeTabla, out var td)) throw new ErrorModelo($"La tabla «{r.DesdeTabla}» no existe.");
                if (!estado.Tablas.TryGetValue(r.HaciaTabla, out var th)) throw new ErrorModelo($"La tabla «{r.HaciaTabla}» no existe.");
                var cd = td.Columnas.FirstOrDefault(c => c.Nombre.Equals(r.DesdeColumna, StringComparison.OrdinalIgnoreCase)) ?? throw new ErrorModelo($"La columna «{r.DesdeColumna}» no existe en «{td.Nombre}».");
                var ch = th.Columnas.FirstOrDefault(c => c.Nombre.Equals(r.HaciaColumna, StringComparison.OrdinalIgnoreCase)) ?? throw new ErrorModelo($"La columna «{r.HaciaColumna}» no existe en «{th.Nombre}».");
                if (!CompiladorUnificacion.Compatibles(cd.Tipo, ch.Tipo))
                    throw new ErrorModelo($"Los tipos no son compatibles ({td.Nombre}[{cd.Nombre}] es {cd.Tipo} y {th.Nombre}[{ch.Nombre}] es {ch.Tipo}). Convierta uno con el paso «tipo».");

                string refD = $"{Q(estado.Esquema)}.{Q(td.Nombre)}", refH = $"{Q(estado.Esquema)}.{Q(th.Nombre)}";
                var pd = Perfil(_cargaCn, refD, td.Nombre, cd, detalle: false);
                var ph = Perfil(_cargaCn, refH, th.Nombre, ch, detalle: false);
                e.DuplicadosDesde = pd.Duplicados; e.DuplicadosHacia = ph.Duplicados;
                e.NulosDesde = pd.Nulos; e.NulosHacia = ph.Nulos;
                e.Observada = Observada(pd, ph);
                e.Huerfanas = SinCorrespondencia(_cargaCn, refD, cd.Nombre, refH, ch.Nombre);
                e.HuerfanasHacia = SinCorrespondencia(_cargaCn, refH, ch.Nombre, refD, cd.Nombre);

                if (r.Cardinalidad != "muchos-muchos" && ph.Duplicados > 0)
                {
                    var causa = pd.Unica
                        ? $" «{td.Nombre}[{cd.Nombre}]» sí tiene valores únicos: la relación parece estar al revés; inviértela para que «{td.Nombre}» sea el lado «uno»."
                        : " Las dos columnas tienen valores repetidos: revise las claves (quite los duplicados) o use una tabla puente.";
                    throw new ErrorModelo($"«{th.Nombre}[{ch.Nombre}]» tiene {ph.Duplicados:N0} valores repetidos: en una relación «uno» cada valor debe aparecer una sola vez, o los totales se multiplicarían.{causa}");
                }
                if (r.Cardinalidad == "uno-uno" && pd.Duplicados > 0)
                    throw new ErrorModelo($"«{td.Nombre}[{cd.Nombre}]» tiene {pd.Duplicados:N0} valores repetidos y la relación es uno-a-uno.");

                var avisos = new List<string>();
                if (r.Cardinalidad == "muchos-muchos")
                    avisos.Add("Las consultas no usan las relaciones muchos a muchos para filtrar (duplicarían los totales): use una tabla puente o unifique las tablas." +
                        (pd.Unica || ph.Unica ? " Una de las dos columnas no tiene valores repetidos: puede configurarla como uno a muchos, que sí filtra." : ""));
                if (e.Huerfanas > 0) avisos.Add($"{e.Huerfanas:N0} filas de «{td.Nombre}» no tienen correspondencia en «{th.Nombre}».");
                if (td.Truncada || th.Truncada) avisos.Add("Una de las tablas se cargó incompleta: la validación usa solo las filas cargadas.");
                e.Mensaje = string.Join(" ", avisos);
                e.Nivel = avisos.Count > 0 ? "aviso" : "ok";
            }
            catch (ErrorModelo ex) { e.Valida = false; e.Nivel = "error"; e.Mensaje = ex.Message; }
            catch (DuckDBException ex) { e.Valida = false; e.Nivel = "error"; e.Mensaje = Limpio(ex.Message); }
        }
        return lista;
    }

    // ---------- análisis de dos columnas ----------
    public async Task<AnalisisRelacion> AnalizarRelacionAsync(int modeloId, string desdeTabla, string desdeColumna, string haciaTabla, string haciaColumna, CancellationToken ct)
    {
        await _consultaLock.WaitAsync(ct);
        try { return await Task.Run(() => Analizar(Estado(modeloId), desdeTabla, desdeColumna, haciaTabla, haciaColumna), ct); }
        catch (DuckDBException e) { throw new ErrorModelo("No se pudo analizar la relación: " + Limpio(e.Message)); }
        finally { _consultaLock.Release(); }
    }

    AnalisisRelacion Analizar(EstadoModelo? estado, string dt, string dc, string ht, string hc)
    {
        var mensajes = new List<string>();
        AnalisisRelacion Indeterminada(string motivo, PerfilColumna? pd = null, PerfilColumna? ph = null)
        {
            mensajes.Insert(0, "No se puede determinar con certeza: " + motivo);
            return new(pd, ph, true, 0, 0, 0, [], "indeterminada", "ninguna", true, true, true, true, null, "aviso", mensajes);
        }
        if (estado is null) return Indeterminada("el modelo no tiene datos cargados. Pulsa «Actualizar datos».");
        if (!estado.Tablas.TryGetValue(dt, out var td)) return Indeterminada($"la tabla «{dt}» no tiene datos cargados. Pulsa «Actualizar datos».");
        if (!estado.Tablas.TryGetValue(ht, out var th)) return Indeterminada($"la tabla «{ht}» no tiene datos cargados. Pulsa «Actualizar datos».");
        var cd = td.Columnas.FirstOrDefault(c => c.Nombre.Equals(dc, StringComparison.OrdinalIgnoreCase));
        var ch = th.Columnas.FirstOrDefault(c => c.Nombre.Equals(hc, StringComparison.OrdinalIgnoreCase));
        if (cd is null) return Indeterminada($"la columna «{dc}» no está en los datos cargados de «{td.Nombre}» (actualiza los datos si acabas de cambiarla).");
        if (ch is null) return Indeterminada($"la columna «{hc}» no está en los datos cargados de «{th.Nombre}» (actualiza los datos si acabas de cambiarla).");

        string refD = $"{Q(estado.Esquema)}.{Q(td.Nombre)}", refH = $"{Q(estado.Esquema)}.{Q(th.Nombre)}";
        string a = $"«{td.Nombre}[{cd.Nombre}]»", b = $"«{th.Nombre}[{ch.Nombre}]»";
        var pd = Perfil(_consultaCn, refD, td.Nombre, cd);
        var ph = Perfil(_consultaCn, refH, th.Nombre, ch);
        if (!CompiladorUnificacion.Compatibles(cd.Tipo, ch.Tipo))
        {
            mensajes.Add($"Los tipos no son compatibles: {a} es {cd.Tipo} y {b} es {ch.Tipo}. Convierte una de ellas con el paso «tipo» de su tabla.");
            return new(pd, ph, false, 0, 0, 0, [], "indeterminada", "ninguna", false, false, false, false, null, "error", mensajes);
        }
        if (pd.Filas == pd.Nulos || ph.Filas == ph.Nulos) return Indeterminada("una de las dos columnas no tiene ningún valor.", pd, ph);

        var comunes = Escalar(_consultaCn, $"SELECT count(*) FROM (SELECT DISTINCT {Q(cd.Nombre)} AS v FROM {refD} WHERE {Q(cd.Nombre)} IS NOT NULL) x " +
            $"WHERE EXISTS (SELECT 1 FROM {refH} h WHERE h.{Q(ch.Nombre)} = x.v)");
        var sinD = SinCorrespondencia(_consultaCn, refD, cd.Nombre, refH, ch.Nombre);
        var sinH = SinCorrespondencia(_consultaCn, refH, ch.Nombre, refD, cd.Nombre);
        var observada = Observada(pd, ph);
        var parcial = td.Truncada || th.Truncada;
        if (parcial) mensajes.Add("Una de las tablas se cargó incompleta (límite de filas): el análisis usa solo las filas cargadas.");
        var pocas = Math.Min(pd.Filas - pd.Nulos, ph.Filas - ph.Nulos) < 2;
        if (pocas) mensajes.Add("Hay muy pocas filas con valor para asegurar la cardinalidad.");

        RelacionPropuesta? propuesta = null;
        var nivel = "ok";
        switch (observada)
        {
            case "muchos-uno":
                propuesta = new(td.Nombre, cd.Nombre, th.Nombre, ch.Nombre, "muchos-uno",
                    $"{b} no tiene valores repetidos y {a} sí ({pd.ValoresRepetidos:N0} valores repetidos): {th.Nombre} (1) → {td.Nombre} (∗).");
                break;
            case "uno-muchos":
                propuesta = new(th.Nombre, ch.Nombre, td.Nombre, cd.Nombre, "muchos-uno",
                    $"{a} no tiene valores repetidos y {b} sí ({ph.ValoresRepetidos:N0} valores repetidos): {td.Nombre} (1) → {th.Nombre} (∗).");
                break;
            case "uno-uno":
                propuesta = new(td.Nombre, cd.Nombre, th.Nombre, ch.Nombre, "uno-uno",
                    "Las dos columnas tienen valores únicos: cada fila de una tabla corresponde como mucho a una fila de la otra.");
                break;
            default:
                nivel = "error";
                mensajes.Insert(0, "Cardinalidad incompatible: ambas columnas contienen valores duplicados. Revise las claves y la cardinalidad de la relación.");
                mensajes.Add($"{a} tiene {pd.ValoresRepetidos:N0} valores repetidos{Ejemplo(pd)} y {b} tiene {ph.ValoresRepetidos:N0}{Ejemplo(ph)}. " +
                    "Si una de ellas debería ser una clave única, sus datos tienen un problema de integridad: quita los duplicados con el paso «duplicados» de su tabla. " +
                    "Si de verdad es muchos a muchos, use una tabla puente o unifique las tablas.");
                break;
        }

        var ejemplos = new List<string>();
        if (comunes == 0)
        {
            if (nivel == "ok") nivel = "aviso";
            propuesta = null;
            mensajes.Add($"Ningún valor de {a} aparece en {b}: puede que estas columnas no representen lo mismo aunque su nombre se parezca.");
        }
        else
        {
            // Las filas sin correspondencia que importan son las del lado «muchos»: las del lado «uno» son normales.
            var muchosEsDesde = propuesta is null || propuesta.DesdeTabla.Equals(td.Nombre, StringComparison.OrdinalIgnoreCase);
            var (sin, tabla, refM, colM, refU, colU, otra) = muchosEsDesde
                ? (sinD, td.Nombre, refD, cd.Nombre, refH, ch.Nombre, b) : (sinH, th.Nombre, refH, ch.Nombre, refD, cd.Nombre, a);
            if (sin > 0)
            {
                if (nivel == "ok") nivel = "aviso";
                foreach (var f in LeerFilas(_consultaCn, $"SELECT DISTINCT CAST(f.{Q(colM)} AS VARCHAR) FROM {refM} f WHERE f.{Q(colM)} IS NOT NULL AND " +
                    $"NOT EXISTS (SELECT 1 FROM {refU} d WHERE d.{Q(colU)} = f.{Q(colM)}) LIMIT 5"))
                    ejemplos.Add(f[0]?.ToString() ?? "");
                mensajes.Add($"{sin:N0} filas de «{tabla}» tienen un valor que no existe en {otra} (por ejemplo: {string.Join(", ", ejemplos)}).");
            }
        }
        if ((parcial || pocas) && nivel == "ok") nivel = "aviso";
        return new(pd, ph, true, comunes, sinD, sinH, ejemplos, observada, parcial || pocas ? "parcial" : "alta",
            AdmiteMuchosUno: ph.Unica, AdmiteUnoMuchos: pd.Unica, AdmiteUnoUno: pd.Unica && ph.Unica, AdmiteMuchosMuchos: true,
            propuesta, nivel, mensajes);
    }

    // ---------- muestra de una tabla cargada ----------
    public async Task<MuestraTabla> MuestraAsync(int modeloId, string tabla, int filas, CancellationToken ct)
    {
        filas = Math.Clamp(filas, 1, 500);
        await _consultaLock.WaitAsync(ct);
        try
        {
            var estado = Estado(modeloId) ?? throw new ErrorModelo("El modelo todavía no tiene datos cargados. Pulsa «Actualizar datos».");
            if (!estado.Tablas.TryGetValue(tabla, out var t)) throw new ErrorModelo($"La tabla «{tabla}» no tiene datos cargados. Pulsa «Actualizar datos».");
            var muestra = await Task.Run(() => LeerFilas(_consultaCn, $"SELECT * FROM {Q(estado.Esquema)}.{Q(t.Nombre)} LIMIT {filas}"), ct);
            return new(t.Columnas, muestra, t.Filas, t.Truncada, t.Procedencia);
        }
        catch (DuckDBException e) { throw new ErrorModelo("No se pudo leer la tabla: " + Limpio(e.Message)); }
        finally { _consultaLock.Release(); }
    }

    // ---------- vista previa de una unificación ----------
    public async Task<VistaUnificacion> PrevisualizarUnificacionAsync(int modeloId, UnificacionTablas u, CancellationToken ct)
    {
        var reloj = Stopwatch.StartNew();
        await _consultaLock.WaitAsync(ct);
        try
        {
            var estado = Estado(modeloId) ?? throw new ErrorModelo("Para ver el resultado, el modelo necesita datos cargados: pulsa «Actualizar datos».");
            return await Task.Run(() => Unificar(estado, u, reloj), ct);
        }
        catch (DuckDBException e) { throw new ErrorModelo("No se pudo calcular la unificación: " + Limpio(e.Message)); }
        finally { _consultaLock.Release(); }
    }

    VistaUnificacion Unificar(EstadoModelo estado, UnificacionTablas u, Stopwatch reloj)
    {
        var res = CompiladorUnificacion.Compilar(u, new ContextoMuestra(_consultaCn, estado));
        var cn = _consultaCn;
        var total = Escalar(cn, $"SELECT count(*) FROM ({res.Sql})");
        long fp = Escalar(cn, $"SELECT count(*) FROM {res.RefPrincipal}"), fs = Escalar(cn, $"SELECT count(*) FROM {res.RefSecundaria}");
        long coincidentes = 0, sinP = 0, sinS = 0, repP = 0, repS = 0, extra = 0;
        var avisos = new List<string>(res.Avisos);
        var nivel = avisos.Count > 0 ? "aviso" : "ok";
        if (u.Tipo != "anexar")
        {
            var on = string.Join(" AND ", res.Claves.Select(k => $"l.{Q(k.Izq)} = r.{Q(k.Der)}"));
            coincidentes = Escalar(cn, $"SELECT count(*) FROM {res.RefPrincipal} l WHERE EXISTS (SELECT 1 FROM {res.RefSecundaria} r WHERE {on})");
            sinP = fp - coincidentes;
            sinS = Escalar(cn, $"SELECT count(*) FROM {res.RefSecundaria} r WHERE NOT EXISTS (SELECT 1 FROM {res.RefPrincipal} l WHERE {on})");
            long Repetidas(string referencia, IEnumerable<string> cols)
            {
                var lista = cols.Select(Q).ToList();
                return Escalar(cn, $"SELECT count(*) FROM (SELECT {string.Join(", ", lista)} FROM {referencia} WHERE {string.Join(" AND ", lista.Select(c => c + " IS NOT NULL"))} " +
                    $"GROUP BY {string.Join(", ", lista)} HAVING count(*) > 1)");
            }
            repP = Repetidas(res.RefPrincipal, res.Claves.Select(k => k.Izq));
            repS = Repetidas(res.RefSecundaria, res.Claves.Select(k => k.Der));
            var esperado = u.Tipo switch { "interna" => coincidentes, "izquierda" => fp, "derecha" => fs, _ => fp + sinS };
            extra = Math.Max(0, total - esperado);
            if (coincidentes == 0)
            {
                nivel = "error";
                avisos.Insert(0, "Ninguna fila coincide entre las dos tablas: revisa las columnas elegidas para combinarlas.");
            }
            if (extra > 0)
            {
                if (nivel == "ok") nivel = "aviso";
                avisos.Insert(0, $"Esta combinación puede generar múltiples coincidencias por registro. Se estima que el resultado tendrá más registros que la tabla original ({total:N0} frente a {esperado:N0}: {extra:N0} filas más).");
                if (repS > 0) avisos.Add($"«{u.Secundaria}» tiene {repS:N0} valores de clave repetidos: cada fila de «{u.Principal}» que coincide con uno de ellos se repite.");
                if (repP > 0) avisos.Add($"«{u.Principal}» tiene {repP:N0} valores de clave repetidos: cada fila de «{u.Secundaria}» que coincide con uno de ellos se repite.");
            }
            if (sinP > 0)
                avisos.Add(u.Tipo is "izquierda" or "completa"
                    ? $"{sinP:N0} filas de «{u.Principal}» no tienen coincidencia: sus columnas de «{u.Secundaria}» quedarán vacías."
                    : $"{sinP:N0} filas de «{u.Principal}» no tienen coincidencia y no estarán en el resultado.");
            if (sinS > 0)
                avisos.Add(u.Tipo is "derecha" or "completa"
                    ? $"{sinS:N0} filas de «{u.Secundaria}» no tienen coincidencia: sus columnas de «{u.Principal}» quedarán vacías."
                    : $"{sinS:N0} filas de «{u.Secundaria}» no tienen coincidencia y no estarán en el resultado.");
        }
        if (total > _op.MaxFilasPorTabla)
        {
            nivel = "error";
            avisos.Insert(0, $"El resultado tendría {total:N0} filas, más que el máximo por tabla ({_op.MaxFilasPorTabla:N0}). Revisa las columnas de la combinación.");
        }
        else if (total > 1_000_000 && total > 5 * Math.Max(fp, fs))
            avisos.Add($"El resultado es mucho mayor que las tablas de origen ({total:N0} filas): la carga del modelo tardará más.");

        var columnas = res.Columnas.Select(c => new ColumnaCatalogo(c.Nombre, c.Tipo)).ToList();
        var nulos = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
        var contadas = columnas.Take(200).ToList();
        if (contadas.Count > 0)
        {
            var fila = LeerFilas(cn, $"SELECT {string.Join(", ", contadas.Select(c => $"count(*) - count({Q(c.Nombre)})"))} FROM ({res.Sql})").First();
            for (var i = 0; i < contadas.Count; i++) nulos[contadas[i].Nombre] = Convert.ToInt64(fila[i]);
        }
        var muestra = LeerFilas(cn, $"SELECT * FROM ({res.Sql}) LIMIT 50");
        return new(columnas, res.Procedencia, muestra, total, fp, fs, coincidentes, sinP, sinS, repP, repS, extra, nulos,
            reloj.ElapsedMilliseconds, nivel, avisos);
    }

    // ---------- nombres ----------
    /// <summary>
    /// Aplica a los datos ya cargados los cambios de nombre guardados, para no tener que volver a leer los orígenes.
    /// Lo que no encaje (porque la carga en memoria es de otra versión) se salta: la próxima actualización lo pone al día.
    /// </summary>
    public async Task AplicarRenombresAsync(int modeloId, IReadOnlyList<RenombreModelo> renombres, CancellationToken ct = default)
    {
        if (renombres.Count == 0 || Estado(modeloId) is null) return;
        await _consultaLock.WaitAsync(ct);
        try
        {
            var e = Estado(modeloId);
            if (e is null) return;
            foreach (var r in renombres)
            {
                var a = (r.A ?? "").Trim();
                if (a.Length == 0) continue;
                if (r.Tipo == "tabla")
                {
                    if (!e.Tablas.TryGetValue(r.De, out var t) || (e.Tablas.TryGetValue(a, out var otra) && otra != t)) continue;
                    a = ValidarNombreTabla(a);
                    if (t.Nombre == a) continue;
                    var esquema = Q(e.Esquema);
                    if (t.Nombre.Equals(a, StringComparison.OrdinalIgnoreCase))
                    {
                        // Solo cambian mayúsculas: DuckDB no distingue, así que se pasa por un nombre intermedio.
                        var intermedio = "_renombre_" + Guid.NewGuid().ToString("N");
                        Ejecutar(_consultaCn, $"ALTER TABLE {esquema}.{Q(t.Nombre)} RENAME TO {Q(intermedio)}");
                        Ejecutar(_consultaCn, $"ALTER TABLE {esquema}.{Q(intermedio)} RENAME TO {Q(a)}");
                    }
                    else Ejecutar(_consultaCn, $"ALTER TABLE {esquema}.{Q(t.Nombre)} RENAME TO {Q(a)}");
                    foreach (var rel in e.Relaciones.Select(x => x.Relacion))
                    {
                        if (rel.DesdeTabla.Equals(t.Nombre, StringComparison.OrdinalIgnoreCase)) rel.DesdeTabla = a;
                        if (rel.HaciaTabla.Equals(t.Nombre, StringComparison.OrdinalIgnoreCase)) rel.HaciaTabla = a;
                    }
                    e.Tablas.Remove(t.Nombre);
                    t.Nombre = a;
                    e.Tablas[a] = t;
                }
                else if (r.Tipo == "columna")
                {
                    if (!e.Tablas.TryGetValue(r.Tabla, out var t)) continue;
                    var c = t.Columnas.FirstOrDefault(x => x.Nombre.Equals(r.De, StringComparison.OrdinalIgnoreCase));
                    if (c is null || c.Nombre == a || t.Columnas.Any(x => x != c && x.Nombre.Equals(a, StringComparison.OrdinalIgnoreCase))) continue;
                    var tabla = $"{Q(e.Esquema)}.{Q(t.Nombre)}";
                    if (c.Nombre.Equals(a, StringComparison.OrdinalIgnoreCase))
                    {
                        var intermedio = "_renombre_" + Guid.NewGuid().ToString("N");
                        Ejecutar(_consultaCn, $"ALTER TABLE {tabla} RENAME COLUMN {Q(c.Nombre)} TO {Q(intermedio)}");
                        Ejecutar(_consultaCn, $"ALTER TABLE {tabla} RENAME COLUMN {Q(intermedio)} TO {Q(a)}");
                    }
                    else Ejecutar(_consultaCn, $"ALTER TABLE {tabla} RENAME COLUMN {Q(c.Nombre)} TO {Q(a)}");
                    t.Columnas = t.Columnas.Select(x => x == c ? c with { Nombre = a } : x).ToList();
                    if (t.Procedencia is { } p && p.Remove(c.Nombre, out var de)) p[a] = de;
                    foreach (var rel in e.Relaciones.Select(x => x.Relacion))
                    {
                        if (rel.DesdeTabla.Equals(t.Nombre, StringComparison.OrdinalIgnoreCase) && rel.DesdeColumna.Equals(c.Nombre, StringComparison.OrdinalIgnoreCase)) rel.DesdeColumna = a;
                        if (rel.HaciaTabla.Equals(t.Nombre, StringComparison.OrdinalIgnoreCase) && rel.HaciaColumna.Equals(c.Nombre, StringComparison.OrdinalIgnoreCase)) rel.HaciaColumna = a;
                    }
                }
            }
        }
        catch (Exception x) when (x is DuckDBException or ErrorModelo) { /* la próxima actualización de datos deja los nombres al día */ }
        finally { _consultaLock.Release(); }
    }
}
