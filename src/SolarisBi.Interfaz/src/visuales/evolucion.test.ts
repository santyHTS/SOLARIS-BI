import { describe, expect, it } from "vitest";
import { leerInforme } from "../editor/informe";
import { alternativasDe, pozosDe, selectorDe, visualEfectivo } from "../editor/pozos";
import { consultaDe } from "./consulta";
import { curva, holgura } from "./escalas";
import { nivelAnillo } from "./Indicadores";
import { opcionesPorDefecto, type Opciones, type Visual } from "./tipos";
import { tituloDe } from "./titulo";

const visual = (p: Partial<Visual>, o: Partial<Opciones> = {}): Visual => ({
  id: "v1", tipo: "combinado", titulo: "", caja: { x: 0, y: 0, w: 30, h: 46 }, categorias: [], serie: "", valores: [], lineas: [],
  ...p, opciones: { ...opcionesPorDefecto(), ...o },
});

describe("anillos", () => {
  it("el semáforo usa los umbrales en la unidad que se ve, y al revés si menor es mejor", () => {
    expect(nivelAnillo(96.95, 90, 50, "mayor")).toBe("bueno");
    expect(nivelAnillo(77.38, 90, 50, "mayor")).toBe("medio");
    expect(nivelAnillo(17.91, 90, 50, "mayor")).toBe("malo");
    expect(nivelAnillo(5, 10, 30, "menor")).toBe("bueno");
    expect(nivelAnillo(40, 10, 30, "menor")).toBe("malo");
    expect(nivelAnillo(null, 90, 50, "mayor")).toBe("neutro");
  });
  it("piden todas sus medidas en una sola consulta, sin dimensiones", () => {
    const c = consultaDe(visual({ tipo: "anillos", valores: ["% Saludo", "% Despedida"] }), [], []);
    expect(c?.dimensiones).toEqual([]);
    expect(c?.medidas).toEqual([{ medida: "% Saludo" }, { medida: "% Despedida" }]);
    expect(consultaDe(visual({ tipo: "anillos" }), [], [])).toBeNull();
  });
  it("tienen su propio pozo de medidas y se leen de un informe guardado con sus notas", () => {
    expect(pozosDe("anillos").map(p => p.clave)).toEqual(["valores"]);
    const leido = leerInforme({ paginas: [{ id: "p", nombre: "A", visuales: [
      { id: "a", tipo: "anillos", valores: ["% Saludo"], opciones: { notas: { "% Saludo": "peso 10 %", otra: 3 }, umbralBueno: 85 } },
    ] }] });
    const v = leido.paginas[0].visuales[0];
    expect(v.opciones.notas).toEqual({ "% Saludo": "peso 10 %" });
    expect(v.opciones.umbralBueno).toBe(85);
    expect(v.opciones.umbralMalo).toBe(50);
  });
});

describe("selector de medida", () => {
  const evolucion = visual({ titulo: "Evolución semanal", categorias: ["Cal[semana]"], valores: ["Llamadas"], lineas: ["% Adherencia"] },
    { selectorMedidas: ["% Adherencia", "% Saludo"] });

  it("en la combinada cambia la medida de la línea y el título la lleva detrás", () => {
    expect(selectorDe(evolucion)).toBe("medida");
    expect(alternativasDe(evolucion)).toEqual(["% Adherencia", "% Saludo"]);
    const saludo = visualEfectivo(evolucion, 1);
    expect(saludo.lineas).toEqual(["% Saludo"]);
    expect(saludo.valores).toEqual(["Llamadas"]);
    expect(tituloDe(saludo)).toBe("Evolución semanal · % Saludo");
    expect(tituloDe({ ...saludo, titulo: "{medida} por semana" })).toBe("% Saludo por semana");
  });
  it("en otra gráfica cambia la primera medida; con selector de campos, mandan los campos", () => {
    const columnas = visual({ tipo: "columnas", categorias: ["A[x]"], valores: ["M1"] }, { selectorMedidas: ["M1", "M2"] });
    expect(visualEfectivo(columnas, 1).valores).toEqual(["M2"]);
    const ambos = { ...columnas, opciones: { ...columnas.opciones, selectorCampos: ["A[x]", "A[y]"] } };
    expect(selectorDe(ambos)).toBe("campo");
    expect(visualEfectivo(ambos, 1).categorias).toEqual(["A[y]"]);
  });
  it("con una sola medida no hay botones", () => {
    expect(selectorDe(visual({}, { selectorMedidas: ["M1"] }))).toBeNull();
  });
});

describe("escalas de la evolución", () => {
  it("el eje de la línea se ajusta a sus valores con margen y sin forzar el cero", () => {
    const [a, b] = holgura([0.6331, 0.6753, null]);
    expect(a).toBeGreaterThan(0.6);
    expect(a).toBeLessThan(0.6331);
    expect(b).toBeGreaterThan(0.6753);
    expect(holgura([])).toEqual([0, 1]);
  });
  it("la curva pasa por todos los puntos y es plana entre valores iguales", () => {
    const d = curva([[0, 10], [10, 20], [20, 20], [30, 5]]);
    expect(d.startsWith("M0,10")).toBe(true);
    for (const p of ["10,20", "20,20", "30,5"]) expect(d).toContain(p);
    // Entre (10,20) y (20,20) los puntos de control quedan a la misma altura: sin pico inventado.
    expect(d).toMatch(/C[\d.]+,20 [\d.]+,20 20,20/);
    expect(curva([[0, 1], [5, 2]])).toBe("M0,1 L5,2");
  });
});
