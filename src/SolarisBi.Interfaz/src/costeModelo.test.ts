import { afterEach, expect, it, vi } from "vitest";
import { api } from "./api";

afterEach(() => vi.unstubAllGlobals());

it("presenta los bytes de BigQuery antes de hacer el POST de actualización", async () => {
  const registrar = vi.fn();
  const acepta = vi.fn(() => true);
  vi.stubGlobal("window", { confirm: acepta });
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    registrar(url, init?.method);
    if (url === "/api/modelos/1") return Response.json({ definicion: { tablas: [
      { nombre: "Ventas", origen: { conexionId: 2, esquema: "datos", nombre: "ventas" } },
    ] } });
    if (url === "/api/conexiones") return Response.json([{ id: 2, tipo: "BigQuery" }]);
    if (url.includes("/estimacion?")) return Response.json({
      bytesEstimados: 1200, bytesMaximos: 1500, dentroDelLimite: true, desde: "2026-11-20", hasta: "2026-11-27",
    });
    expect(acepta).toHaveBeenCalledOnce();
    return Response.json({ estado: "en cola" });
  });
  await expect(api.actualizarModelo(1)).resolves.toEqual({ estado: "en cola" });
  expect(acepta).toHaveBeenCalledWith(expect.stringContaining("bytes estimados"));
  expect(registrar).toHaveBeenLastCalledWith("/api/modelos/1/actualizar", "POST");
});

it("respeta la cancelación de la lectura estimada", async () => {
  vi.stubGlobal("window", { confirm: () => false });
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/modelos/1") return Response.json({ definicion: { tablas: [
      { nombre: "Ventas", origen: { conexionId: 2, esquema: "datos", nombre: "ventas" } },
    ] } });
    if (url === "/api/conexiones") return Response.json([{ id: 2, tipo: "BigQuery" }]);
    if (url.includes("/estimacion?")) return Response.json({ bytesEstimados: 10, bytesMaximos: 20, dentroDelLimite: true });
    throw new Error("No se debe ejecutar la carga tras cancelar.");
  });
  await expect(api.actualizarModelo(1)).resolves.toBeNull();
});
