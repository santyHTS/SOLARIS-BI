import { describe, expect, it } from "vitest";
import { claseTono, opcionesPorDefecto, type Visual } from "../visuales/tipos";
import { altoFila, formatoPorDefecto, leerFormato, medidasHoja } from "./hoja";
import { duplicarPagina, leerInforme, paginaNueva } from "./informe";

describe("hoja de la página", () => {
  it("un informe anterior (sin formato) va a ancho completo, como SOLARIS, con los filtros a la izquierda", () => {
    const [p] = leerInforme({ paginas: [{ id: "p", nombre: "A", visuales: [] }] }).paginas;
    expect(p.formato).toEqual(formatoPorDefecto());
    expect(p.formato).toMatchObject({ tamano: "ajustar", filtros: "izquierda" });
    expect(medidasHoja(p.formato)).toBeNull();
    expect(medidasHoja({ ...p.formato, tamano: "16:9" })).toEqual({ ancho: 1280, alto: 720 });
  });
  it("en una hoja fija las filas se escalan con el ancho; a ancho completo miden siempre lo mismo", () => {
    const hoja = { ...formatoPorDefecto(), tamano: "16:9" as const };
    expect(altoFila(hoja, 1280, 8)).toBe(8);
    expect(altoFila(hoja, 1920, 8)).toBe(12);
    expect(altoFila(hoja, 640, 8)).toBe(4);
    expect(altoFila(formatoPorDefecto(), 1920, 8)).toBe(8);
    expect(altoFila(hoja, 0, 8)).toBe(8);
  });
  it("la orientación vertical intercambia ancho y alto", () => {
    expect(medidasHoja({ ...formatoPorDefecto(), tamano: "a4", orientacion: "vertical" })).toEqual({ ancho: 794, alto: 1123 });
    expect(medidasHoja({ ...formatoPorDefecto(), tamano: "a4", orientacion: "horizontal" })).toEqual({ ancho: 1123, alto: 794 });
  });
  it("lo personalizado se limita a 320–4000 px y lo desconocido vuelve al valor por defecto", () => {
    const f = leerFormato({ tamano: "personalizado", ancho: 50, alto: 9000, orientacion: "diagonal", filtros: "arriba" });
    expect(f).toMatchObject({ tamano: "personalizado", ancho: 320, alto: 4000, orientacion: "horizontal", filtros: "arriba" });
    expect(leerFormato({ tamano: "a3" }).tamano).toBe("ajustar");
    expect(leerFormato("a4")).toEqual(formatoPorDefecto());
  });
  it("una página nueva o duplicada copia la hoja sin compartirla", () => {
    const base = { ...formatoPorDefecto(), tamano: "carta" as const, filtros: "arriba" as const };
    const nueva = paginaNueva("B", base);
    nueva.formato.orientacion = "vertical";
    expect(base.orientacion).toBe("horizontal");
    const copia = duplicarPagina(nueva, [nueva]);
    expect(copia.formato).toEqual(nueva.formato);
    expect(copia.formato).not.toBe(nueva.formato);
  });
});

describe("tono de la tarjeta", () => {
  const tarjeta = (tono: number, tonoCifra = false, tipo: Visual["tipo"] = "tarjeta"): Visual => ({
    id: "t", tipo, titulo: "", caja: { x: 0, y: 0, w: 12, h: 17 }, categorias: [], serie: "", valores: [], lineas: [],
    opciones: { ...opcionesPorDefecto(), tono, tonoCifra },
  });
  it("sin tono lleva el de SOLARIS; con tono, su clase (el degradado lo pone la hoja de estilos)", () => {
    expect(claseTono(tarjeta(-1))).toBe("");
    expect(claseTono(tarjeta(3))).toBe("tono tono-3");
    expect(claseTono(tarjeta(3, true))).toBe("tono tono-3 tono-cifra");
    expect(claseTono(tarjeta(3, false, "tabla"))).toBe("");
  });
  it("un tono guardado fuera de la paleta vuelve al de SOLARIS", () => {
    const leer = (tono: unknown) => leerInforme({ paginas: [{ id: "p", nombre: "A", visuales: [{ id: "t", tipo: "tarjeta", opciones: { tono } }] }] })
      .paginas[0].visuales[0].opciones.tono;
    expect(leer(12)).toBe(-1);
    expect(leer(1.5)).toBe(-1);
    expect(leer(5)).toBe(5);
  });
});
