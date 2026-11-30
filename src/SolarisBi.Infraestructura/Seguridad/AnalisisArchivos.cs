using System.Runtime.InteropServices;
using SolarisBi.Aplicacion.Seguridad;

namespace SolarisBi.Infraestructura.Seguridad;

public sealed class AnalisisArchivosDesactivado : IAnalisisArchivos
{
    public Task<ResultadoAnalisisArchivo> AnalizarAsync(string rutaCuarentena, CancellationToken ct) =>
        Task.FromResult(ResultadoAnalisisArchivo.Aceptado);
}

public sealed class AnalisisArchivosAmsi : IAnalisisArchivos
{
    public async Task<ResultadoAnalisisArchivo> AnalizarAsync(string rutaCuarentena, CancellationToken ct)
    {
        if (!OperatingSystem.IsWindows()) return ResultadoAnalisisArchivo.NoDisponible;
        var contenido = await File.ReadAllBytesAsync(rutaCuarentena, ct);
        try
        {
            if (AmsiInitialize("SolarisBI", out var contexto) < 0) return ResultadoAnalisisArchivo.NoDisponible;
            try
            {
                if (AmsiScanBuffer(contexto, contenido, (uint)contenido.Length, "archivo en cuarentena", IntPtr.Zero, out var resultado) < 0)
                    return ResultadoAnalisisArchivo.NoDisponible;
                return resultado >= 32768 || resultado is >= 16384 and <= 20479
                    ? ResultadoAnalisisArchivo.Rechazado : ResultadoAnalisisArchivo.Aceptado;
            }
            finally { AmsiUninitialize(contexto); }
        }
        catch (DllNotFoundException) { return ResultadoAnalisisArchivo.NoDisponible; }
        catch (EntryPointNotFoundException) { return ResultadoAnalisisArchivo.NoDisponible; }
    }

    [DllImport("amsi.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern int AmsiInitialize(string nombre, out IntPtr contexto);

    [DllImport("amsi.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern int AmsiScanBuffer(IntPtr contexto, [In] byte[] buffer, uint longitud, string nombre, IntPtr sesion, out int resultado);

    [DllImport("amsi.dll", ExactSpelling = true)]
    private static extern void AmsiUninitialize(IntPtr contexto);
}
