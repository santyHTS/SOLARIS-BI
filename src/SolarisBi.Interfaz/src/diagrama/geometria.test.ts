import { describe, expect, it } from "vitest";
import type { Relacion } from "../api";
import { altoDe, ANCHO_TABLA, centroDeFila, columnasVisibles, disponer, trazar } from "./geometria";

const rel = (desde: string, hacia: string): Relacion =>
  ({ desdeTabla: desde, desdeColumna: "k", haciaTabla: hacia, haciaColumna: "k", cardinalidad: "muchos-uno", direccion: "simple", activa: true });

describe("diagrama de relaciones", () => {
  it("con muchas columnas enseña las primeras y las que usan las relaciones", () => {
    const todas = Array.from({ length: 30 }, (_, i) => `c${i}`);
    const r = columnasVisibles(todas, new Set(["c25"]), false);
    expect(r.visibles).toEqual([...todas.slice(0, 10), "c25"]);
    expect(r.ocultas).toBe(19);
    expect(columnasVisibles(todas, new Set(), true).visibles).toHaveLength(30);
  });
  it("la línea sale por los lados enfrentados y es quebrada", () => {
    const t = trazar({ x: 0, y: 0 }, 0, { x: 500, y: 200 }, 2);
    expect(t.desde).toMatchObject({ x: ANCHO_TABLA, sentido: 1 });
    expect(t.hasta).toMatchObject({ x: 500, sentido: -1 });
    expect(t.d).toBe(`M 220 ${centroDeFila({ x: 0, y: 0 }, 0)} H 360 V ${centroDeFila({ x: 500, y: 200 }, 2)} H 500`);
    expect(trazar({ x: 500, y: 0 }, 0, { x: 0, y: 0 }, 0).desde.sentido).toBe(-1);
  });
  it("si las tablas están una encima de otra, rodea por la derecha", () => {
    const t = trazar({ x: 100, y: 0 }, 0, { x: 120, y: 300 }, 0);
    expect(t.medio.x).toBeGreaterThan(120 + ANCHO_TABLA);
    expect([t.desde.sentido, t.hasta.sentido]).toEqual([1, 1]);
  });
  it("la colocación automática pone la más relacionada en el centro y no pisa tablas", () => {
    const tablas = ["Dim A", "Hechos", "Dim B", "Suelta"].map(nombre => ({ nombre, alto: altoDe(4, false) }));
    const p = disponer(tablas, [rel("Hechos", "Dim A"), rel("Hechos", "Dim B")]);
    expect(p.Hechos.x).toBeGreaterThan(Math.min(p["Dim A"].x, p["Dim B"].x));
    expect(p.Hechos.x).toBeLessThan(Math.max(p["Dim A"].x, p["Dim B"].x));
    expect(p.Suelta.y).toBeGreaterThan(p.Hechos.y);
    const lista = Object.values(p);
    expect(new Set(lista.map(q => `${q.x},${q.y}`)).size).toBe(lista.length);
  });
});
