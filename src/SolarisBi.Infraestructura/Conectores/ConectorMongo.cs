using System.Diagnostics;
using MongoDB.Bson;
using MongoDB.Driver;
using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;

namespace SolarisBi.Infraestructura.Conectores;

public class ConectorMongo : IConector
{
    public TipoConexion Tipo => TipoConexion.MongoDb;
    public string Nombre => "MongoDB";
    public string? Limitaciones =>
        "Las colecciones no tienen esquema fijo: las columnas se infieren de una muestra de 100 documentos y los objetos o listas " +
        "anidados se muestran como JSON en una sola columna. El aplanado completo llega con el motor (etapa 4).";

    public IReadOnlyList<CampoConfiguracion> Campos { get; } = new CampoConfiguracion[]
    {
        new("servidor", "Servidor o URI de MongoDB", Obligatorio: true, PorDefecto: "localhost"),
        new("puerto", "Puerto", "numero", PorDefecto: "27017"),
        new("baseDatos", "Base de datos", Obligatorio: true),
        new("usuario", "Usuario", Ayuda: "Vacío = sin autenticación."),
        new("contrasena", "Contraseña", "password", Secreto: true),
        new("authSource", "Base de autenticación", PorDefecto: "admin"),
        new("tls", "Usar TLS", "seleccion", PorDefecto: "no", Opciones: new[] { "no", "si" }),
    };

    private static async Task<IMongoDatabase> BaseAsync(ConfiguracionConexion c, CancellationToken ct)
    {
        var destino = c.Param("servidor");
        var usaSrv = destino.StartsWith("mongodb+srv://", StringComparison.OrdinalIgnoreCase);
        var uri = destino.StartsWith("mongodb://", StringComparison.OrdinalIgnoreCase) ? new MongoUrl(destino) : null;
        var tls = usaSrv || uri?.UseTls == true || c.Param("tls", "no") == "si";
        var puerto = int.TryParse(c.Param("puerto", "27017"), out var p) ? p : 27017;
        var usuario = c.Param("usuario");

        MongoClientSettings Ajustes()
        {
            var opciones = new MongoClientSettings
            {
                UseTls = tls, ApplicationName = "SolarisBI", ReadPreference = ReadPreference.SecondaryPreferred,
                ServerSelectionTimeout = TimeSpan.FromSeconds(10), ConnectTimeout = TimeSpan.FromSeconds(10)
            };
            if (usuario != "")
                opciones.Credential = MongoCredential.CreateCredential(c.Param("authSource", "admin"), usuario, c.Secreto("contrasena"));
            return opciones;
        }

        if (c.DestinosMongoVerificados is { } hosts)
        {
            foreach (var h in hosts)
            {
                ct.ThrowIfCancellationRequested();
                var opciones = Ajustes();
                opciones.Server = new MongoServerAddress(h.Host, h.Puerto ?? puerto);
                opciones.DirectConnection = true;
                opciones.ServerSelectionTimeout = TimeSpan.FromSeconds(3);
                opciones.ConnectTimeout = TimeSpan.FromSeconds(3);
                var baseDatos = new MongoClient(opciones).GetDatabase(c.Param("baseDatos"));
                try
                {
                    await baseDatos.RunCommandAsync<BsonDocument>(new BsonDocument("ping", 1), cancellationToken: ct);
                    return baseDatos;
                }
                catch (Exception e) when (!ct.IsCancellationRequested && e is MongoConnectionException or TimeoutException)
                { /* Se intenta el siguiente host validado. */ }
            }
            throw new InvalidOperationException("Ningún servidor autorizado de MongoDB respondió.");
        }

        var local = Ajustes();
        local.Servers = uri?.Servers ?? [new MongoServerAddress(destino, puerto)];
        return new MongoClient(local).GetDatabase(c.Param("baseDatos"));
    }

    public async Task<ResultadoPrueba> ProbarAsync(ConfiguracionConexion c, CancellationToken ct)
    {
        var reloj = Stopwatch.StartNew();
        try
        {
            var db = await BaseAsync(c, ct);
            await db.RunCommandAsync<BsonDocument>(new BsonDocument("ping", 1), cancellationToken: ct);
            var info = await db.RunCommandAsync<BsonDocument>(new BsonDocument("buildInfo", 1), cancellationToken: ct);
            return new ResultadoPrueba(true, "Conexión correcta.", info.GetValue("version", "").ToString(), reloj.ElapsedMilliseconds);
        }
        catch (Exception ex) { return new ResultadoPrueba(false, Redactor.Limpiar(ex.Message, c), null, reloj.ElapsedMilliseconds); }
    }

    public async Task<IReadOnlyList<ObjetoDatos>> ListarAsync(ConfiguracionConexion c, CancellationToken ct)
    {
        var bd = c.Param("baseDatos");
        var db = await BaseAsync(c, ct);
        var nombres = await (await db.ListCollectionNamesAsync(cancellationToken: ct)).ToListAsync(ct);
        return nombres.Where(n => !n.StartsWith("system.")).OrderBy(n => n).Select(n => new ObjetoDatos(bd, n, "colección")).ToList();
    }

    async Task<IMongoCollection<BsonDocument>> Coleccion(ConfiguracionConexion c, ObjetoDatos o, CancellationToken ct)
    {
        var bd = await BaseAsync(c, ct);
        if (o.Nombre.StartsWith("system.", StringComparison.Ordinal) || o.Esquema != bd.DatabaseNamespace.DatabaseName)
            throw new InvalidOperationException("La colección indicada no existe en la conexión.");
        using var resultado = await bd.ListCollectionNamesAsync(new ListCollectionNamesOptions
            { Filter = new BsonDocument("name", o.Nombre) }, ct);
        if (!await resultado.AnyAsync(ct)) throw new InvalidOperationException("La colección indicada no existe en la conexión.");
        return bd.GetCollection<BsonDocument>(o.Nombre);
    }

    public async Task<LecturaTabla> LeerAsync(ConfiguracionConexion c, ObjetoDatos o, int maxFilas, CancellationToken ct)
    {
        var col = await Coleccion(c, o, ct);
        var cursor = await col.Find(FilterDefinition<BsonDocument>.Empty).ToCursorAsync(ct);
        // Las columnas se fijan con una muestra de los primeros 500 documentos; los campos que solo aparezcan después se ignoran.
        var muestra = new List<BsonDocument>();
        while (muestra.Count < 500 && await cursor.MoveNextAsync(ct)) muestra.AddRange(cursor.Current);
        var nombres = Inferir(muestra).Select(x => x.Nombre).ToList();
        var cols = nombres.Select(n => new ColumnaLectura(n, null)).ToList();

        async IAsyncEnumerable<object?[]> Filas([System.Runtime.CompilerServices.EnumeratorCancellation] CancellationToken t = default)
        {
            int n = 0;
            object?[] Fila(BsonDocument d) => nombres.Select(nom => d.TryGetValue(nom, out var v) ? LecturaFilas.Normalizar(Valor(v)) : null).ToArray();
            foreach (var d in muestra) { yield return Fila(d); if (++n > maxFilas) yield break; }
            while (await cursor.MoveNextAsync(t))
                foreach (var d in cursor.Current) { yield return Fila(d); if (++n > maxFilas) yield break; }
        }
        return new LecturaTabla(cols, Filas(), () => { cursor.Dispose(); return ValueTask.CompletedTask; });
    }

    public async Task<IReadOnlyList<ColumnaInfo>> ColumnasAsync(ConfiguracionConexion c, ObjetoDatos o, CancellationToken ct)
    {
        var docs = await (await Coleccion(c, o, ct)).Find(FilterDefinition<BsonDocument>.Empty).Limit(100).ToListAsync(ct);
        return Inferir(docs);
    }

    public async Task<VistaPrevia> VistaPreviaAsync(ConfiguracionConexion c, ObjetoDatos o, int filas, CancellationToken ct)
    {
        filas = Math.Clamp(filas, 1, ConectorAdoNetBase.MaxFilasVistaPrevia);
        var docs = await (await Coleccion(c, o, ct)).Find(FilterDefinition<BsonDocument>.Empty).Limit(filas + 1).ToListAsync(ct);
        var truncado = docs.Count > filas;
        if (truncado) docs = docs.Take(filas).ToList();
        var cols = Inferir(docs);
        var datos = docs.Select(d => cols.Select(col => d.TryGetValue(col.Nombre, out var v) ? Valor(v) : null).ToArray()).ToList();
        return new VistaPrevia(cols, datos, truncado);
    }

    static List<ColumnaInfo> Inferir(IEnumerable<BsonDocument> docs)
    {
        var tipos = new Dictionary<string, HashSet<string>>();
        foreach (var d in docs)
            foreach (var e in d)
            {
                if (!tipos.TryGetValue(e.Name, out var s)) tipos[e.Name] = s = new HashSet<string>();
                s.Add(e.Value.BsonType.ToString());
            }
        return tipos.Select(kv => new ColumnaInfo(kv.Key, string.Join("|", kv.Value), true)).ToList();
    }

    static object? Valor(BsonValue v) => v.BsonType switch
    {
        BsonType.Null or BsonType.Undefined => null,
        BsonType.String => v.AsString,
        BsonType.Int32 => v.AsInt32,
        BsonType.Int64 => v.AsInt64,
        BsonType.Double => v.AsDouble,
        BsonType.Decimal128 => (double)Decimal128.ToDecimal(v.AsDecimal128),
        BsonType.Boolean => v.AsBoolean,
        BsonType.DateTime => v.ToUniversalTime().ToString("yyyy-MM-dd HH:mm:ss"),
        BsonType.ObjectId => v.AsObjectId.ToString(),
        BsonType.Document or BsonType.Array => v.ToJson(),
        _ => v.ToString()
    };
}
