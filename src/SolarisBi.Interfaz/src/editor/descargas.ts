import { api, type ConsultaModelo } from "../api";

/** Pide el CSV al servidor (que lo deja en la auditoría) y lo guarda con el nombre del visual. */
export async function descargarCsv(modeloId: number, consulta: ConsultaModelo, titulo: string): Promise<void> {
  const blob = await api.exportarCsv(modeloId, { ...consulta, limite: 100000 });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${titulo.replace(/[^\p{L}\p{N} _-]+/gu, "_").slice(0, 60) || "datos"}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
