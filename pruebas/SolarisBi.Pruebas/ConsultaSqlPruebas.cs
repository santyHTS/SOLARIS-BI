using SolarisBi.Infraestructura.Conexiones;
using SolarisBi.Infraestructura.Conectores;
using Xunit;

namespace SolarisBi.Pruebas;

public class ConsultaSqlPruebas
{
    [Theory]
    [InlineData("SELECT 1", "SELECT 1")]
    [InlineData("  select * from [dbo].[Ventas] where Año = 2026;  ", "select * from [dbo].[Ventas] where Año = 2026")]
    [InlineData("WITH a AS (SELECT 1 AS x) SELECT x FROM a", "WITH a AS (SELECT 1 AS x) SELECT x FROM a")]
    [InlineData("SELECT * FROM t WHERE estado = 'update' AND nota = 'a;b' AND n = 'it''s'", "SELECT * FROM t WHERE estado = 'update' AND nota = 'a;b' AND n = 'it''s'")]
    [InlineData("SELECT [Update], [Set] FROM t", "SELECT [Update], [Set] FROM t")]
    [InlineData("SELECT `delete` FROM `p.d.t`", "SELECT `delete` FROM `p.d.t`")]
    [InlineData("SELECT updated_at, dataset, usage_count FROM t", "SELECT updated_at, dataset, usage_count FROM t")]
    public void Acepta_consultas_de_solo_lectura(string entrada, string esperada) =>
        Assert.Equal(esperada, ConsultaSql.Validar(entrada));

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public void Vacia_significa_sin_consulta(string? entrada) => Assert.Equal("", ConsultaSql.Validar(entrada));

    [Theory]
    [InlineData("DELETE FROM t")]
    [InlineData("UPDATE t SET a = 1")]
    [InlineData("INSERT INTO t VALUES (1)")]
    [InlineData("DROP TABLE t")]
    [InlineData("EXEC sp_who")]
    [InlineData("SELECT 1; DROP TABLE t")]
    [InlineData("SELECT 1; SELECT 2")]
    [InlineData("SELECT * INTO nueva FROM t")]
    [InlineData("SELECT * FROM t -- y luego algo")]
    [InlineData("SELECT * FROM t /* x */")]
    [InlineData("SELECT * FROM OPENROWSET('SQLNCLI', 'x', 'SELECT 1')")]
    [InlineData("SELECT * FROM t WHERE a = 'sin cerrar")]
    [InlineData("SELECT * FROM [sin cerrar")]
    [InlineData("SELECT 1 WAITFOR DELAY '00:00:30'")]
    [InlineData("SELECT xp_cmdshell('dir')")]
    [InlineData("DECLARE @a INT = 1 SELECT @a")]
    [InlineData("(SELECT 1)")]
    [InlineData("truncate table t")]
    public void Rechaza_lo_que_no_es_solo_lectura(string entrada) =>
        Assert.Throws<ErrorValidacion>(() => ConsultaSql.Validar(entrada));

    [Fact]
    public void Rechaza_las_consultas_enormes() =>
        Assert.Throws<ErrorValidacion>(() => ConsultaSql.Validar("SELECT " + new string('1', ConsultaSql.MaxCaracteres)));

    [Fact]
    public void La_lista_de_DSN_no_falla_y_solo_devuelve_nombres()
    {
        var nombres = ListaDsn.Nombres();
        Assert.All(nombres, n => Assert.True(n.Length is > 0 and <= 128));
    }
}
