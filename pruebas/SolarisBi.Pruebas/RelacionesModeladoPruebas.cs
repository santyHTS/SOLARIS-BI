using SolarisBi.Aplicacion.Motor;
using SolarisBi.Infraestructura.Motor;
using Xunit;

namespace SolarisBi.Pruebas;

/// <summary>Módulo de relaciones: cardinalidad observada, validación al cargar, unificaciones y cambios de nombre (motor real, DuckDB).</summary>
public sealed class RelacionesModeladoPruebas : IDisposable
{
    readonly MotorDatos _m = new(new OpcionesMotor { MemoriaMaxMB = 256 });
    public void Dispose() => _m.Dispose();

    static ConectorMemoria Datos() => new(new Dictionary<string, ConectorMemoria.Tabla>
    {
        ["roles"] = new(new[] { "Id", "Nombre" }, new Type?[] { typeof(long), typeof(string) },
            new[] { new object?[] { 1L, "Admin" }, new object?[] { 2L, "Editor" }, new object?[] { 3L, "Lector" } }),
        // El rol 1 tiene dos módulos y el rol 4 no existe en «roles».
        ["rolmodulos"] = new(new[] { "RolId", "Orden", "Modulo" }, new Type?[] { typeof(long), typeof(long), typeof(string) },
            new[] { new object?[] { 1L, 1L, "A" }, new object?[] { 1L, 2L, "B" }, new object?[] { 2L, 1L, "A" }, new object?[] { 4L, 1L, "C" } }),
        ["modulos"] = new(new[] { "Modulo", "Area" }, new Type?[] { typeof(string), typeof(string) },
            new[] { new object?[] { "A", "Ventas" }, new object?[] { "A", "Compras" }, new object?[] { "B", "Ventas" } }),
        ["roles2"] = new(new[] { "Id", "Nombre" }, new Type?[] { typeof(long), typeof(string) },
            new[] { new object?[] { 9L, "Invitado" } }),
    });

    static TablaModelo T(string nombre, string origen) => new() { Nombre = nombre, Origen = new OrigenTabla { ConexionId = 1, Nombre = origen } };

    static DefinicionModelo Modelo(params Relacion[] relaciones)
    {
        var d = new DefinicionModelo { Tablas = { T("Roles", "roles"), T("RolModulos", "rolmodulos"), T("Modulos", "modulos"), T("Roles2", "roles2") } };
        d.Relaciones.AddRange(relaciones);
        return d;
    }

    static Relacion R(string dt, string dc, string ht, string hc, string card = "muchos-uno") =>
        new() { DesdeTabla = dt, DesdeColumna = dc, HaciaTabla = ht, HaciaColumna = hc, Cardinalidad = card };

    Task<InformeCarga> Cargar(DefinicionModelo d) => _m.CargarAsync(1, d, new ResolvedorMemoria(Datos()), default);

    [Fact]
    public async Task La_cardinalidad_sale_de_los_datos_y_no_del_sentido_en_que_se_arrastra()
    {
        await Cargar(Modelo());
        // Se arrastra de Roles[Id] a RolModulos[RolId]: los datos dicen Roles (1) → RolModulos (∗).
        var a = await _m.AnalizarRelacionAsync(1, "Roles", "Id", "RolModulos", "RolId", default);
        Assert.Equal("uno-muchos", a.Observada);
        Assert.Equal("alta", a.Certeza);
        Assert.True(a.AdmiteUnoMuchos);
        Assert.False(a.AdmiteMuchosUno);
        Assert.False(a.AdmiteUnoUno);
        Assert.NotNull(a.Recomendada);
        Assert.Equal(("RolModulos", "RolId", "Roles", "Id", "muchos-uno"),
            (a.Recomendada!.DesdeTabla, a.Recomendada.DesdeColumna, a.Recomendada.HaciaTabla, a.Recomendada.HaciaColumna, a.Recomendada.Cardinalidad));
        Assert.Equal(2, a.ValoresComunes);
        Assert.Equal(1, a.Hacia!.ValoresRepetidos);
        Assert.Equal(1, a.HaciaSinCorrespondencia);          // RolModulos con RolId 4
        Assert.Contains("4", a.EjemplosSinCorrespondencia);
        Assert.Equal("aviso", a.Nivel);
    }

    [Fact]
    public async Task Dos_columnas_con_duplicados_no_se_recomiendan_como_uno_a_muchos()
    {
        await Cargar(Modelo());
        var a = await _m.AnalizarRelacionAsync(1, "RolModulos", "Modulo", "Modulos", "Modulo", default);
        Assert.Equal("muchos-muchos", a.Observada);
        Assert.Null(a.Recomendada);
        Assert.Equal("error", a.Nivel);
        Assert.False(a.AdmiteMuchosUno);
        Assert.False(a.AdmiteUnoMuchos);
        Assert.StartsWith("Cardinalidad incompatible: ambas columnas contienen valores duplicados.", a.Mensajes[0]);
    }

    [Fact]
    public async Task Sin_datos_cargados_no_se_puede_determinar()
    {
        var a = await _m.AnalizarRelacionAsync(7, "Roles", "Id", "RolModulos", "RolId", default);
        Assert.Equal("indeterminada", a.Observada);
        Assert.Equal("ninguna", a.Certeza);
        Assert.StartsWith("No se puede determinar con certeza", a.Mensajes[0]);
    }

    [Fact]
    public async Task Una_relacion_al_reves_es_invalida_y_lo_explica()
    {
        var inf = await Cargar(Modelo(R("Roles", "Id", "RolModulos", "RolId"), R("RolModulos", "RolId", "Roles", "Id")));
        Assert.False(inf.Relaciones[0].Valida);
        Assert.Equal("error", inf.Relaciones[0].Nivel);
        Assert.Contains("parece estar al revés", inf.Relaciones[0].Mensaje);
        Assert.True(inf.Relaciones[1].Valida);
        Assert.Equal("aviso", inf.Relaciones[1].Nivel);       // una fila de RolModulos sin rol
        Assert.Equal("muchos-uno", inf.Relaciones[1].Observada);
        Assert.Equal(1, inf.Relaciones[1].DuplicadosDesde);
    }

    [Fact]
    public async Task Muchos_a_muchos_se_valida_pero_no_se_usa_para_filtrar()
    {
        var def = Modelo(R("RolModulos", "Modulo", "Modulos", "Modulo", "muchos-muchos"));
        def.Medidas.Add(new Medida { Nombre = "Filas", Expresion = "COUNTROWS(RolModulos)" });
        var inf = await Cargar(def);
        Assert.True(inf.Relaciones[0].Valida);
        Assert.Equal("aviso", inf.Relaciones[0].Nivel);
        var e = await Assert.ThrowsAsync<ErrorModelo>(() => _m.ConsultarAsync(1, def,
            new ConsultaModelo { Dimensiones = { "Modulos[Area]" }, Medidas = { new MedidaConsulta { Medida = "Filas" } } }, false, default));
        Assert.Contains("muchos a muchos", e.Message);
    }

    [Fact]
    public async Task Una_tabla_unificada_se_carga_con_las_tablas_de_origen()
    {
        var def = Modelo();
        def.Tablas.Add(new TablaModelo
        {
            Nombre = "RolesConModulos",
            Unificacion = new UnificacionTablas { Tipo = "izquierda", Principal = "Roles", Secundaria = "RolModulos", Claves = { new ClaveUnion { Izquierda = "Id", Derecha = "RolId" } } }
        });
        var inf = await Cargar(def);
        var u = inf.Tablas.Single(t => t.Nombre == "RolesConModulos");
        Assert.Equal(4, u.Filas);                              // Admin ×2, Editor, Lector sin módulos
        Assert.Equal(new[] { "Id", "Nombre", "Orden", "Modulo" }, u.Columnas.Select(c => c.Nombre));
        Assert.Equal("RolModulos[Modulo]", u.Procedencia!["Modulo"]);
        Assert.Equal(3, inf.Tablas.Single(t => t.Nombre == "Roles").Filas); // la original no cambia
    }

    [Fact]
    public async Task La_vista_previa_avisa_de_filas_multiplicadas_y_sin_coincidencia()
    {
        await Cargar(Modelo());
        var v = await _m.PrevisualizarUnificacionAsync(1, new UnificacionTablas
        {
            Tipo = "izquierda", Principal = "Roles", Secundaria = "RolModulos", Claves = { new ClaveUnion { Izquierda = "Id", Derecha = "RolId" } }
        }, default);
        Assert.Equal(4, v.Total);
        Assert.Equal((3L, 4L, 2L, 1L, 1L), (v.FilasPrincipal, v.FilasSecundaria, v.Coincidentes, v.PrincipalSinCoincidencia, v.SecundariaSinCoincidencia));
        Assert.Equal(1, v.ClavesRepetidasSecundaria);
        Assert.Equal(1, v.FilasExtra);
        Assert.Equal("aviso", v.Nivel);
        Assert.StartsWith("Esta combinación puede generar múltiples coincidencias por registro.", v.Avisos[0]);
        Assert.Equal(1, v.Nulos["Modulo"]);                    // Lector no tiene módulo
    }

    [Fact]
    public async Task La_combinacion_completa_conserva_la_clave_de_las_filas_que_solo_estan_en_la_secundaria()
    {
        await Cargar(Modelo());
        var v = await _m.PrevisualizarUnificacionAsync(1, new UnificacionTablas
        {
            Tipo = "completa", Principal = "Roles", Secundaria = "RolModulos", Claves = { new ClaveUnion { Izquierda = "Id", Derecha = "RolId" } },
            Columnas = new() { "Id", "Modulo" }
        }, default);
        Assert.Equal(5, v.Total);
        Assert.Equal(new[] { "Id", "Modulo" }, v.Columnas.Select(c => c.Nombre));
        Assert.Contains(v.Filas, f => Convert.ToInt64(f[0]) == 4 && (string?)f[1] == "C");
    }

    [Fact]
    public async Task Anexar_une_las_filas_de_tablas_con_la_misma_estructura()
    {
        await Cargar(Modelo());
        var v = await _m.PrevisualizarUnificacionAsync(1, new UnificacionTablas { Tipo = "anexar", Principal = "Roles", Secundaria = "Roles2" }, default);
        Assert.Equal(4, v.Total);
        Assert.Equal("Roles[Id] + Roles2[Id]", v.Procedencia["Id"]);
        var mal = await Assert.ThrowsAsync<ErrorModelo>(() => _m.PrevisualizarUnificacionAsync(1,
            new UnificacionTablas { Tipo = "interna", Principal = "Roles", Secundaria = "Modulos", Claves = { new ClaveUnion { Izquierda = "Id", Derecha = "Modulo" } } }, default));
        Assert.Contains("no son compatibles", mal.Message);
    }

    [Fact]
    public async Task Los_nombres_nuevos_se_aplican_a_los_datos_cargados_sin_volver_a_leer_los_origenes()
    {
        var def = Modelo(R("RolModulos", "RolId", "Roles", "Id"));
        def.Medidas.Add(new Medida { Nombre = "Módulos", Expresion = "COUNTROWS(RolModulos)" });
        await Cargar(def);

        // Lo que hace el editor: cambia la definición y manda los cambios de nombre al guardar.
        def.Tablas[0].Nombre = "Perfiles";
        def.Relaciones[0].HaciaTabla = "Perfiles";
        def.Tablas[1].Pasos.Add(new Paso { Tipo = "renombrar", Columna = "Modulo", Nombre = "Módulo" });
        await _m.AplicarRenombresAsync(1, new[]
        {
            new RenombreModelo { Tipo = "tabla", De = "Roles", A = "Perfiles" },
            new RenombreModelo { Tipo = "columna", Tabla = "RolModulos", De = "Modulo", A = "Módulo" },
        });

        var estado = _m.Estado(1)!;
        Assert.True(estado.Tablas.ContainsKey("Perfiles"));
        Assert.Contains(estado.Tablas["RolModulos"].Columnas, c => c.Nombre == "Módulo");
        Assert.NotNull(estado.RelacionDe(def.Relaciones[0]));  // la validación sigue a la relación renombrada
        var r = await _m.ConsultarAsync(1, def, new ConsultaModelo
        {
            Dimensiones = { "Perfiles[Nombre]" }, Medidas = { new MedidaConsulta { Medida = "Módulos" } }
        }, false, default);
        Assert.Contains(r.Filas, f => (string?)f[0] == "Admin" && Convert.ToDouble(f[1]) == 2);
    }
}
