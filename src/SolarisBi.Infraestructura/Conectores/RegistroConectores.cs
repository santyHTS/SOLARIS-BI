using SolarisBi.Aplicacion.Conectores;
using SolarisBi.Dominio;

namespace SolarisBi.Infraestructura.Conectores;

/// <summary>Añadir un conector nuevo = una clase que implemente IConector y una línea aquí.</summary>
public class RegistroConectores : IRegistroConectores
{
    public IReadOnlyList<IConector> Todos { get; } = new IConector[]
    {
        new ConectorSqlServer(), new ConectorMySql(), new ConectorPostgreSql(), new ConectorBigQuery(),
        new ConectorMongo(), new ConectorExcel(), new ConectorCsv(), new ConectorOdbc(),
    };

    public IConector Obtener(TipoConexion tipo) =>
        Todos.FirstOrDefault(c => c.Tipo == tipo) ?? throw new InvalidOperationException($"Conector no disponible: {tipo}");
}
