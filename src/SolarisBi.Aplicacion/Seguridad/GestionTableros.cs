using System.Text.Json;
using SolarisBi.Dominio;

namespace SolarisBi.Aplicacion.Seguridad;

public sealed record DatosTablero(string? Nombre, JsonElement? Definicion);
public sealed record TableroResumen(int Id, string Nombre, int Version, DateTime Actualizado);
public sealed record TableroCompleto(int Id, string Nombre, int Version, DateTime Actualizado, JsonElement Definicion);

public interface ITableros
{
    Task<IReadOnlyList<TableroResumen>> ListarAsync(CancellationToken ct);
    Task<Tablero?> ObtenerAsync(int id, CancellationToken ct);
    Task GuardarAsync(Tablero tablero, CancellationToken ct);
    Task BorrarAsync(Tablero tablero, string actor, CancellationToken ct);
}

public sealed class GestionTableros(IUsuarioActual usuario, AutorizacionEspacios permisos, ITableros datos)
{
    public async Task<IReadOnlyList<TableroResumen>> ListarAsync(CancellationToken ct)
    {
        await permisos.ExigirAsync(usuario.EspacioActivo, AccionEspacio.Leer, ct);
        return await datos.ListarAsync(ct);
    }

    public async Task<TableroCompleto> ObtenerAsync(int id, CancellationToken ct) =>
        Completo(await RecursoAsync(id, AccionEspacio.Leer, ct));

    public async Task<TableroResumen> CrearAsync(DatosTablero peticion, CancellationToken ct)
    {
        await permisos.ExigirAsync(usuario.EspacioActivo, AccionEspacio.Editar, ct);
        if (string.IsNullOrWhiteSpace(peticion.Nombre)) throw new ErrorPermisoEspacio(400, "El tablero necesita un nombre.");
        var tablero = new Tablero { Nombre = peticion.Nombre.Trim(), PropietarioId = usuario.Id, EspacioId = usuario.EspacioActivo };
        await GuardarAsync(tablero, peticion, ct);
        return new(tablero.Id, tablero.Nombre, tablero.Version, tablero.Actualizado);
    }

    public async Task<TableroResumen> ActualizarAsync(int id, DatosTablero peticion, CancellationToken ct)
    {
        var tablero = await RecursoAsync(id, AccionEspacio.Editar, ct);
        if (!string.IsNullOrWhiteSpace(peticion.Nombre)) tablero.Nombre = peticion.Nombre.Trim();
        tablero.Version++;
        tablero.Actualizado = DateTime.UtcNow;
        await GuardarAsync(tablero, peticion, ct);
        return new(tablero.Id, tablero.Nombre, tablero.Version, tablero.Actualizado);
    }

    public async Task BorrarAsync(int id, CancellationToken ct) =>
        await datos.BorrarAsync(await RecursoAsync(id, AccionEspacio.Administrar, ct), usuario.Nombre, ct);

    private async Task<Tablero> RecursoAsync(int id, AccionEspacio accion, CancellationToken ct)
    {
        await permisos.ExigirRecursoAsync(TipoRecurso.Tablero, id, accion, ct);
        return await datos.ObtenerAsync(id, ct) ?? throw AutorizacionEspacios.NoEncontrado();
    }

    private Task GuardarAsync(Tablero tablero, DatosTablero peticion, CancellationToken ct)
    {
        if (peticion.Definicion is { } json) tablero.DefinicionJson = json.GetRawText();
        return datos.GuardarAsync(tablero, ct);
    }

    private static TableroCompleto Completo(Tablero t) =>
        new(t.Id, t.Nombre, t.Version, t.Actualizado, JsonSerializer.Deserialize<JsonElement>(t.DefinicionJson));
}
