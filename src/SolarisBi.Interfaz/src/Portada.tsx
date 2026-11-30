import { useState } from "react";
import { MarcaSolaris } from "./MarcaSolaris";

/** Pantalla de inicio del modo sin inicio de sesión: un único botón que lleva al portal. */
export function Portada({ alEntrar }: { alEntrar: () => Promise<void> }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");

  async function entrar() {
    setOcupado(true); setError("");
    try { await alEntrar(); }
    catch (x) { setError(x instanceof Error ? x.message : "No se pudo entrar."); setOcupado(false); }
  }

  return (
    <main className="acceso">
      <div className="portada">
        <h1><MarcaSolaris /></h1>
        {error && <div className="aviso error" role="alert">{error}</div>}
        <button className="btn principal boton-grande" onClick={entrar} disabled={ocupado} autoFocus>
          {ocupado ? "Entrando…" : "Entrar"}
        </button>
      </div>
    </main>
  );
}
