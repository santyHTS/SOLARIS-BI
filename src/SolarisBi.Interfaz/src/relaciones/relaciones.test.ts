import { describe, expect, it } from "vitest";
import type { AnalisisRelacion, Catalogo, DefinicionModelo, EstadoActualizacion, Relacion, TablaModelo } from "../api";
import { compatibilidad, conOpcion, extremos, invertirAnalisis, peor, problemasEstructurales, referenciasEn, validarConfigurada } from "./modelo";
import {
  cambiarCampos, cambiarEnExpresion, catalogoConNombres, columnaEnDatos, columnaVista, errorNombreColumna, errorNombreTabla,
  nombreOriginal, renombrarColumna, renombrarTabla, tablaEnDatos,
} from "./renombrar";
import { errorDeCarga, estadoRelacion, estadoTabla, sinComprobar } from "./estados";

const R = (dt: string, dc: string, ht: string, hc: string, extra: Partial<Relacion> = {}): Relacion =>
  ({ desdeTabla: dt, desdeColumna: dc, haciaTabla: ht, haciaColumna: hc, cardinalidad: "muchos-uno", direccion: "simple", activa: true, ...extra });
const T = (nombre: string, extra: Partial<TablaModelo> = {}): TablaModelo => ({ nombre, origen: { conexionId: 1, esquema: "", nombre: nombre.toLowerCase() }, pasos: [], ...extra });
const modelo = (relaciones: Relacion[] = [], tablas = ["Roles", "RolModulos", "Modulos"]): DefinicionModelo =>
  ({ tablas: tablas.map(t => T(t)), relaciones, medidas: [], jerarquias: [] });

/** Roles[Id] es único y RolModulos[RolId] se repite: el análisis de la pareja (Roles → RolModulos). */
const analisis = (extra: Partial<AnalisisRelacion> = {}): AnalisisRelacion => ({
  desde: { tabla: "Roles", columna: "Id", tipo: "BIGINT", filas: 3, nulos: 0, distintos: 3, duplicados: 0, valoresRepetidos: 0, unica: true, repetidos: [] },
  hacia: { tabla: "RolModulos", columna: "RolId", tipo: "BIGINT", filas: 4, nulos: 0, distintos: 3, duplicados: 1, valoresRepetidos: 1, unica: false, repetidos: [{ valor: "1", veces: 2 }] },
  tiposCompatibles: true, valoresComunes: 2, desdeSinCorrespondencia: 1, haciaSinCorrespondencia: 1, ejemplosSinCorrespondencia: ["4"],
  observada: "uno-muchos", certeza: "alta", admiteMuchosUno: false, admiteUnoMuchos: true, admiteUnoUno: false, admiteMuchosMuchos: true,
  recomendada: { desdeTabla: "RolModulos", desdeColumna: "RolId", haciaTabla: "Roles", haciaColumna: "Id", cardinalidad: "muchos-uno", motivo: "" },
  nivel: "aviso", mensajes: [], ...extra,
});

describe("cardinalidad", () => {
  it("dibuja cada extremo según la cardinalidad", () => {
    expect(extremos("muchos-uno")).toEqual(["∗", "1"]);
    expect(extremos("uno-uno")).toEqual(["1", "1"]);
    expect(extremos("muchos-muchos")).toEqual(["∗", "∗"]);
  });

  it("«uno a muchos» se guarda con el lado muchos en «desde»", () => {
    const r = conOpcion(R("Roles", "Id", "RolModulos", "RolId"), "uno-muchos");
    expect([r.desdeTabla, r.desdeColumna, r.haciaTabla, r.haciaColumna, r.cardinalidad]).toEqual(["RolModulos", "RolId", "Roles", "Id", "muchos-uno"]);
  });

  it("impide la configuración que contradicen los datos y explica el motivo", () => {
    const an = analisis();
    expect(compatibilidad("muchos-uno", an, "Roles[Id]", "RolModulos[RolId]")).toMatchObject({ permitida: false });
    expect(compatibilidad("muchos-uno", an, "A", "RolModulos[RolId]").motivo).toContain("no puede ser el lado «uno»");
    expect(compatibilidad("uno-muchos", an, "A", "B").permitida).toBe(true);
    expect(compatibilidad("uno-uno", an, "A", "B").permitida).toBe(false);
    expect(compatibilidad("muchos-muchos", an, "A", "B").permitida).toBe(true);
    expect(compatibilidad("muchos-uno", { ...an, tiposCompatibles: false }, "A", "B").permitida).toBe(false);
    // Sin datos todo se permite, pero se dice.
    expect(compatibilidad("muchos-uno", { ...an, certeza: "ninguna" }, "A", "B")).toEqual({ permitida: true, motivo: "Sin datos para comprobarla." });
  });

  it("una relación al revés es incompatible y propone la alternativa", () => {
    const e = validarConfigurada(R("Roles", "Id", "RolModulos", "RolId"), analisis());
    expect(e.nivel).toBe("error");
    expect(e.texto).toBe("Cardinalidad incompatible");
    expect(e.detalles[0]).toContain("Roles (1) → RolModulos (∗)");
    const bien = validarConfigurada(R("RolModulos", "RolId", "Roles", "Id"), invertirAnalisis(analisis()));
    expect(bien.nivel).toBe("aviso"); // hay una fila sin correspondencia
  });

  it("invertir el análisis cambia los lados", () => {
    const i = invertirAnalisis(analisis());
    expect(i.observada).toBe("muchos-uno");
    expect(i.admiteMuchosUno).toBe(true);
    expect(i.desde?.tabla).toBe("RolModulos");
  });

  it("peor nivel", () => expect(peor("ok", "neutro", "aviso")).toBe("aviso"));
});

describe("estructura del modelo", () => {
  it("detecta relaciones duplicadas aunque estén al revés", () => {
    const p = problemasEstructurales(modelo([R("RolModulos", "RolId", "Roles", "Id"), R("Roles", "Id", "RolModulos", "RolId")]));
    expect(p.map(x => x.titulo)).toContain("Relación duplicada");
  });

  it("detecta varias relaciones activas entre las mismas tablas", () => {
    const p = problemasEstructurales(modelo([R("RolModulos", "RolId", "Roles", "Id"), R("RolModulos", "Orden", "Roles", "Orden")]));
    expect(p).toEqual([expect.objectContaining({ titulo: "Relación ambigua", nivel: "aviso" })]);
  });

  it("un ciclo es una ruta ambigua y con dirección doble es un conflicto", () => {
    const ciclo = [R("RolModulos", "RolId", "Roles", "Id"), R("RolModulos", "Modulo", "Modulos", "Modulo"), R("Modulos", "RolId", "Roles", "Id")];
    expect(problemasEstructurales(modelo(ciclo)).map(x => x.titulo)).toEqual(["Relación circular"]);
    ciclo[1] = { ...ciclo[1], direccion: "doble" };
    expect(problemasEstructurales(modelo(ciclo))[0]).toMatchObject({ titulo: "Conflicto de dirección del filtro", nivel: "error" });
    // Desactivar una rompe el ciclo.
    ciclo[2] = { ...ciclo[2], activa: false };
    expect(problemasEstructurales(modelo(ciclo))).toEqual([]);
  });

  it("señala la tabla que se relaciona consigo misma o que no existe", () => {
    const p = problemasEstructurales(modelo([R("Roles", "Id", "Roles", "Padre"), R("Nada", "x", "Roles", "Id")]));
    expect(p.map(x => x.titulo).sort()).toEqual(["Relación consigo misma", "Tabla inexistente"]);
  });

  it("lee las referencias de los mensajes del servidor", () => {
    expect(referenciasEn("«RolModulos[RolId]» tiene 1 valores repetidos y «Roles» no")).toEqual([{ tabla: "RolModulos", columna: "RolId" }, { tabla: "Roles" }]);
  });
});

describe("cambios de nombre", () => {
  it("cambia las referencias de las expresiones sin tocar los textos", () => {
    const e = `CALCULATE(SUM(Roles[Id]), Roles[Nombre] = "Roles[Id]") / COUNTROWS(Roles) + SUM('Rol Modulos'[RolId])`;
    expect(cambiarEnExpresion(e, { tabla: ["Roles", "Perfiles de acceso"] }))
      .toBe(`CALCULATE(SUM('Perfiles de acceso'[Id]), 'Perfiles de acceso'[Nombre] = "Roles[Id]") / COUNTROWS('Perfiles de acceso') + SUM('Rol Modulos'[RolId])`);
    expect(cambiarEnExpresion(e, { columna: { tabla: "Roles", de: "Id", a: "Código" } }))
      .toBe(`CALCULATE(SUM(Roles[Código]), Roles[Nombre] = "Roles[Id]") / COUNTROWS(Roles) + SUM('Rol Modulos'[RolId])`);
    expect(cambiarEnExpresion("DIVIDE([Importe], [Meta])", { tabla: ["Importe", "X"] })).toBe("DIVIDE([Importe], [Meta])");
  });

  it("renombrar una tabla actualiza relaciones, medidas, jerarquías, unificaciones y pasos", () => {
    const def = modelo([R("RolModulos", "RolId", "Roles", "Id")]);
    def.medidas.push({ nombre: "Roles", expresion: "COUNTROWS(Roles)", formato: "entero" });
    def.jerarquias.push({ nombre: "J", niveles: ["Roles[Nombre]"] });
    def.tablas.push({ nombre: "U", unificacion: { tipo: "izquierda", principal: "Roles", secundaria: "RolModulos", claves: [{ izquierda: "Id", derecha: "RolId" }] }, pasos: [] });
    def.tablas.push(T("X", { pasos: [{ tipo: "combinar", tabla: "Roles", claves: [] }] }));
    const r = renombrarTabla(def, "Roles", "Perfiles").def;
    expect(r.tablas[0].nombre).toBe("Perfiles");
    expect(r.tablas[0].origen?.nombre).toBe("roles"); // el nombre original no cambia
    expect(r.relaciones[0].haciaTabla).toBe("Perfiles");
    expect(r.medidas[0].expresion).toBe("COUNTROWS(Perfiles)");
    expect(r.jerarquias[0].niveles).toEqual(["Perfiles[Nombre]"]);
    expect(r.tablas[3].unificacion?.principal).toBe("Perfiles");
    expect(r.tablas[4].pasos[0].tabla).toBe("Perfiles");
  });

  it("renombrar una columna añade un paso, conserva el nombre original y se puede deshacer", () => {
    const def = modelo([R("RolModulos", "RolId", "Roles", "Id")]);
    def.tablas.push({ nombre: "U", unificacion: { tipo: "completa", principal: "Roles", secundaria: "RolModulos", claves: [{ izquierda: "Id", derecha: "RolId" }], columnas: ["Id", "RolId_RolModulos"] }, pasos: [] });
    const { def: d1, avisos } = renombrarColumna(def, "RolModulos", "RolId", "Rol");
    expect(avisos).toEqual([]);
    expect(d1.tablas[1].pasos).toEqual([{ tipo: "renombrar", columna: "RolId", nombre: "Rol" }]);
    expect(d1.relaciones[0].desdeColumna).toBe("Rol");
    expect(d1.tablas[3].unificacion?.claves[0].derecha).toBe("Rol");
    expect(d1.tablas[3].unificacion?.columnas).toEqual(["Id", "Rol_RolModulos"]);
    expect(nombreOriginal(d1.tablas[1], "Rol")).toBe("RolId");
    // Volver a renombrar ajusta el mismo paso; volver al nombre original lo quita.
    expect(renombrarColumna(d1, "RolModulos", "Rol", "IdRol").def.tablas[1].pasos).toEqual([{ tipo: "renombrar", columna: "RolId", nombre: "IdRol" }]);
    expect(renombrarColumna(d1, "RolModulos", "Rol", "RolId").def.tablas[1].pasos).toEqual([]);
  });

  it("cambia los campos del informe pero no las claves de los objetos", () => {
    const informe = { paginas: [{ visuales: [{ categorias: ["Roles[Nombre]"], valores: ["Total"], opciones: { colores: { "Roles[Nombre]": 1 }, filtros: [{ campo: "Roles[Id]" }] } }] }] };
    const r = cambiarCampos(informe, { tabla: ["Roles", "Perfiles"] });
    expect(r.paginas[0].visuales[0].categorias).toEqual(["Perfiles[Nombre]"]);
    expect(r.paginas[0].visuales[0].opciones.filtros[0].campo).toBe("Perfiles[Id]");
    expect(Object.keys(r.paginas[0].visuales[0].opciones.colores)).toEqual(["Roles[Nombre]"]);
    expect(r.paginas[0].visuales[0].valores).toEqual(["Total"]);
  });

  it("valida los nombres nuevos", () => {
    const def = modelo();
    def.medidas.push({ nombre: "Total", expresion: "1", formato: "numero" });
    expect(errorNombreTabla(def, "  ")).toBe("El nombre no puede estar vacío.");
    expect(errorNombreTabla(def, "modulos", "Roles")).toBe("Ya existe una tabla «modulos» en el modelo.");
    expect(errorNombreTabla(def, "ROLES", "Roles")).toBeNull();
    expect(errorNombreTabla(def, "Total")).toContain("medida");
    expect(errorNombreTabla(def, "a[b]")).toContain("no puede contener");
    expect(errorNombreColumna(["Id", "Nombre"], "nombre", "Id")).toBe("Ya existe una columna «nombre» en esta tabla.");
    expect(errorNombreColumna(["Id"], "Código")).toBeNull();
  });

  it("traduce los nombres sin guardar a los de los datos cargados y al revés", () => {
    const rs = [
      { tipo: "tabla" as const, tabla: "", de: "Roles", a: "Perfiles" },
      { tipo: "columna" as const, tabla: "Perfiles", de: "Id", a: "Código" },
    ];
    expect(tablaEnDatos(rs, "Perfiles")).toBe("Roles");
    expect(columnaEnDatos(rs, "Perfiles", "Código")).toBe("Id");
    expect(columnaVista(rs, "Roles", "Id")).toBe("Código");
    const cat = { tablas: [{ nombre: "Roles", cargada: true, filas: 3, truncada: false, columnas: [{ nombre: "Id", tipo: "BIGINT" }], avisos: [] }] } as unknown as Catalogo;
    expect(catalogoConNombres(cat, rs)?.tablas[0]).toMatchObject({ nombre: "Perfiles", columnas: [{ nombre: "Código" }] });
  });
});

describe("estados", () => {
  const cat = (cargada: boolean) => ({ tablas: ["Roles", "RolModulos", "Modulos"].map(n => ({ nombre: n, cargada, filas: 3, truncada: false, columnas: [], avisos: [] })) }) as unknown as Catalogo;

  it("una conexión fallida marca sus tablas y las que dependen de ellas, pero no las demás", () => {
    const def = modelo();
    def.tablas[2] = T("Modulos", { origen: { conexionId: 2, esquema: "", nombre: "m" } });
    def.tablas.push({ nombre: "U", unificacion: { tipo: "interna", principal: "Roles", secundaria: "Modulos", claves: [] }, pasos: [] });
    const comprobaciones = { ...sinComprobar(), conexiones: { 1: { nivel: "error" as const, mensaje: "Login failed", cuando: 0 } } };
    const ctx = { def, catalogo: cat(true), estado: null, comprobaciones };
    expect(estadoTabla(def.tablas[0], ctx)).toMatchObject({ nivel: "error", texto: "Conexión fallida" });
    expect(estadoTabla(def.tablas[2], ctx).nivel).toBe("ok");
    expect(estadoTabla(def.tablas[3], ctx)).toMatchObject({ nivel: "error", texto: "Depende de «Roles», que tiene un error" });
  });

  it("sin datos queda sin verificar y el error de carga se atribuye a su tabla", () => {
    const def = modelo();
    const estado = { cargado: true, actualizacion: { estado: "error", inicio: "", origen: "manual", mensaje: "Tabla «RolModulos»: no se pudo aplicar" } } as EstadoActualizacion;
    expect(estadoTabla(def.tablas[0], { def, catalogo: cat(false), estado: null, comprobaciones: sinComprobar() }).nivel).toBe("neutro");
    expect(errorDeCarga(estado, "RolModulos")).toContain("no se pudo aplicar");
    expect(errorDeCarga(estado, "Roles")).toBeNull();
  });

  it("una relación invertida que contradice los datos de la última carga se ve en rojo al momento", () => {
    const estado = { cargado: true, relaciones: [{ ...R("RolModulos", "RolId", "Roles", "Id"), valida: true, mensaje: "", huerfanas: 0, nivel: "ok", duplicadosDesde: 147, duplicadosHacia: 0 }] } as EstadoActualizacion;
    expect(estadoRelacion(R("Roles", "Id", "RolModulos", "RolId"), 0, [], {}, estado)).toMatchObject({ nivel: "error", texto: "Cardinalidad incompatible" });
    expect(estadoRelacion(R("Roles", "Id", "RolModulos", "RolId"), 0, [], {}, estado).detalles[0]).toContain("Invierte la relación");
    expect(estadoRelacion(R("RolModulos", "RolId", "Roles", "Id", { cardinalidad: "muchos-muchos" }), 0, [], {}, estado).nivel).toBe("neutro");
  });

  it("una relación nueva o cambiada queda sin comprobar, no en rojo", () => {
    const estado = { cargado: true, relaciones: [{ ...R("RolModulos", "RolId", "Roles", "Id"), valida: false, mensaje: "x", huerfanas: 0, nivel: "error" }] } as EstadoActualizacion;
    expect(estadoRelacion(R("RolModulos", "RolId", "Roles", "Id"), 0, [], {}, estado).nivel).toBe("error");
    expect(estadoRelacion(R("RolModulos", "RolId", "Roles", "Id", { cardinalidad: "uno-uno" }), 0, [], {}, estado).nivel).toBe("neutro");
    expect(estadoRelacion(R("Modulos", "M", "Roles", "Id"), 1, [], {}, estado)).toMatchObject({ nivel: "neutro", texto: "Sin comprobar" });
  });
});
