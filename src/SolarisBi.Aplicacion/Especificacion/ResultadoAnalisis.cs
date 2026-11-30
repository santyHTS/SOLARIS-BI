namespace SolarisBi.Aplicacion.Especificacion;

public record SeccionDetectada(int Nivel, string Titulo);
public record FuenteDetectada(string Tipo, string Evidencia);
public record TablaDetectada(string Nombre, string Origen);

public class ResultadoAnalisis
{
    public string Titulo { get; set; } = "";
    public List<SeccionDetectada> Secciones { get; set; } = new();
    public List<FuenteDetectada> Fuentes { get; set; } = new();
    public List<TablaDetectada> Tablas { get; set; } = new();
    public List<string> VariablesEntorno { get; set; } = new();
    public List<string> Modulos { get; set; } = new();
    public List<string> Visualizaciones { get; set; } = new();
    public List<string> Reglas { get; set; } = new();
    public List<string> Avisos { get; set; } = new();
    public int SecretosTachados { get; set; }
    /// <summary>Markdown con los secretos sustituidos por «[SECRETO]».</summary>
    public string MarkdownSaneado { get; set; } = "";
}

public interface IAnalizadorEspecificacion
{
    ResultadoAnalisis Analizar(string markdown);
}
