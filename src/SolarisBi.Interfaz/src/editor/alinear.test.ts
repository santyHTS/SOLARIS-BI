import { describe, expect, it } from "vitest";
import { alFondo, alFrente, alinear, alternarSeleccion, distribuir, enMarco, envolvente, igualar, moverJuntas } from "./alinear";
import { agrupar, desagrupar, grupoDe, leerInforme, visualNuevo } from "./informe";
import type { Cajas } from "./rejilla";

const cajas: Cajas = {
  a: { x: 2, y: 0, w: 10, h: 10 },
  b: { x: 20, y: 5, w: 6, h: 20 },
  c: { x: 40, y: 2, w: 12, h: 4 },
};

describe("organizar en colocación libre", () => {
  it("la envolvente abarca a todas", () => {
    expect(envolvente(cajas, ["a", "b", "c"])).toEqual({ x: 2, y: 0, w: 50, h: 25 });
  });
  it("alinea a cada borde y al centro sin cambiar tamaños", () => {
    expect(alinear(cajas, ["a", "b", "c"], "izquierda")).toMatchObject({ a: { x: 2 }, b: { x: 2 }, c: { x: 2 } });
    expect(alinear(cajas, ["a", "b", "c"], "derecha")).toMatchObject({ a: { x: 42 }, b: { x: 46 }, c: { x: 40 } });
    expect(alinear(cajas, ["a", "b"], "abajo")).toMatchObject({ a: { y: 15, h: 10 }, b: { y: 5 } });
    expect(alinear(cajas, ["a", "c"], "centro").c).toEqual({ x: 21, y: 2, w: 12, h: 4 });
    expect(alinear(cajas, ["a"], "izquierda")).toBe(cajas); // con una sola no hay nada que alinear
  });
  it("reparte con el mismo hueco entre la primera y la última", () => {
    const r = distribuir(cajas, ["a", "b", "c"], "horizontal");
    // De 2 a 52 hay 50 columnas; ocupan 28, así que quedan dos huecos de 11.
    expect([r.a.x, r.b.x, r.c.x]).toEqual([2, 23, 40]);
    expect(distribuir(cajas, ["a", "b"], "horizontal")).toBe(cajas);
  });
  it("iguala ancho o alto al de la referencia", () => {
    expect(igualar(cajas, ["a", "b", "c"], "ancho", "c")).toMatchObject({ a: { w: 12 }, b: { w: 12 }, c: { w: 12 } });
    expect(igualar(cajas, ["a", "b"], "alto", "b").a.h).toBe(20);
  });
  it("mueve varias juntas sin salirse de la rejilla", () => {
    const r = moverJuntas(cajas, ["a", "c"], 30, -5);
    expect(r.c.x + r.c.w).toBe(60); // el bloque se para en el borde derecho
    expect(r.a.x - cajas.a.x).toBe(r.c.x - cajas.c.x); // y se mueve igual para todas
    expect(r.a.y).toBe(0);
    expect(r.b).toBe(cajas.b);
  });
  it("el recuadro selecciona lo que toca", () => {
    expect(enMarco(cajas, { x: 0, y: 0, w: 22, h: 3 }).sort()).toEqual(["a"]);
    expect(enMarco(cajas, { x: 0, y: 0, w: 22, h: 6 }).sort()).toEqual(["a", "b"]);
  });
  it("Ctrl+clic suma o quita; un clic normal deja solo ese (con su grupo)", () => {
    const solo = (id: string) => [id];
    expect(alternarSeleccion(["a"], "b", true, solo)).toEqual(["a", "b"]);
    expect(alternarSeleccion(["a", "b"], "b", true, solo)).toEqual(["a"]);
    expect(alternarSeleccion(["a", "b"], "c", false, solo)).toEqual(["c"]);
    expect(alternarSeleccion([], "a", false, () => ["a", "b"])).toEqual(["a", "b"]);
  });
  it("delante y detrás cambian el orden en que se pintan", () => {
    const l = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(alFrente(l, ["a"]).map(x => x.id)).toEqual(["b", "c", "a"]);
    expect(alFondo(l, ["c"]).map(x => x.id)).toEqual(["c", "a", "b"]);
  });
});

describe("grupos y colocación libre en el informe", () => {
  it("agrupar y desagrupar", () => {
    const l = [visualNuevo("tarjeta"), visualNuevo("columnas"), visualNuevo("texto")];
    const g = agrupar(l, [l[0].id, l[1].id]);
    expect(grupoDe(g, l[0].id)).toEqual([l[0].id, l[1].id]);
    expect(grupoDe(g, l[2].id)).toEqual([l[2].id]);
    expect(desagrupar(g, [l[0].id, l[1].id]).every(v => !("grupo" in v))).toBe(true);
  });
  it("una página libre conserva los solapes al leerla; una automática los deshace", () => {
    const visuales = [
      { id: "a", tipo: "tarjeta", caja: { x: 0, y: 0, w: 12, h: 17 }, grupo: "g1" },
      { id: "b", tipo: "tarjeta", caja: { x: 4, y: 4, w: 12, h: 17 }, grupo: "g1" },
    ];
    const libre = leerInforme({ paginas: [{ id: "p", nombre: "A", formato: { colocacion: "libre" }, visuales }] }).paginas[0];
    expect(libre.formato.colocacion).toBe("libre");
    expect(libre.visuales[1].caja).toEqual({ x: 4, y: 4, w: 12, h: 17 });
    expect(libre.visuales[0].grupo).toBe("g1");
    const auto = leerInforme({ paginas: [{ id: "p", nombre: "A", visuales }] }).paginas[0];
    expect(auto.formato.colocacion).toBe("auto");
    expect(auto.visuales[1].caja.y).toBe(17);
  });
});
