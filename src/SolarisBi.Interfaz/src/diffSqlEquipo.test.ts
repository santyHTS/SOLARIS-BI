import { describe, expect, it } from "vitest";
import { diffSqlEquipo } from "./diffSqlEquipo";

describe("diff de SQL del equipo", () => {
  it("muestra qué cambió y conserva contexto en los extremos", () => {
    expect(diffSqlEquipo("SELECT Id\nFROM ventas\nORDER BY Id", "SELECT Id\nFROM devoluciones\nORDER BY Id"))
      .toBe("  SELECT Id\n− FROM ventas\n+ FROM devoluciones\n  ORDER BY Id");
  });
  it("distingue la retirada de SQL y el alta de una instrucción", () => {
    expect(diffSqlEquipo("SELECT Id", null)).toBe("− SELECT Id");
    expect(diffSqlEquipo(null, "SELECT Id")).toBe("+ SELECT Id");
  });
});
