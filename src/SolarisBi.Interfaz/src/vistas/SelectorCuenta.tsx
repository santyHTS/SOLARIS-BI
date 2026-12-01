import { useEffect, useId, useRef, useState } from "react";
import { api, type AccesoVista, type CuentaVista } from "../api";

type Props = {
  modeloId: number; elegida: CuentaVista | null; elegir: (c: CuentaVista | null) => void;
  /** Quién tiene ya acceso: se marca en la lista. */
  accesos: AccesoVista[];
  deshabilitado?: boolean;
};

const etiquetaCuenta =(c: CuentaVista) => (c.nombre && c.nombre !== c.cuenta ? `${c.cuenta} · ${c.nombre}` : c.cuenta);

/**
 * Lista desplegable con búsqueda para elegir una cuenta: se escribe para filtrar y se elige con el ratón o con las flechas e Intro.
 * Las cuentas las da el servidor (hoy, las de SOLARIS BI); solo se puede elegir una de la lista.
 */
export function SelectorCuenta({ modeloId, elegida, elegir, accesos, deshabilitado }: Props) {
  const [texto, setTexto] = useState("");
  const [abierta, setAbierta] = useState(false);
  const [opciones, setOpciones] = useState<CuentaVista[]>([]);
  const [activa, setActiva] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const id = useId();
  const caja = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLUListElement>(null);

  // Busca al abrir y mientras se escribe, con una pequeña espera para no preguntar en cada tecla.
  useEffect(() => {
    if (!abierta) return;
    let vigente = true;
    const t = window.setTimeout(() => {
      setCargando(true);
      api.cuentasAcceso(modeloId, texto.trim())
        .then(r => { if (vigente) { setOpciones(r); setActiva(0); setError(""); } })
        .catch(e => { if (vigente) setError(e instanceof Error ? e.message : "No se pudo leer la lista de cuentas."); })
        .finally(() => { if (vigente) setCargando(false); });
    }, 180);
    return () => { vigente = false; window.clearTimeout(t); };
  }, [abierta, texto, modeloId]);

  // Pulsar fuera la cierra.
  useEffect(() => {
    if (!abierta) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierta(false); };
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, [abierta]);

  // La opción activa siempre a la vista al moverse con las flechas.
  useEffect(() => { lista.current?.querySelector(`[data-i="${activa}"]`)?.scrollIntoView({ block: "nearest" }); }, [activa]);

  function tomar(c: CuentaVista) { elegir(c); setTexto(""); setAbierta(false); }
  const yaTiene = (c: CuentaVista) => accesos.find(a => a.cuenta === c.cuenta);

  return (
    <div className="selector-cuenta" ref={caja}>
      <input role="combobox" aria-label="Cuenta" aria-expanded={abierta} aria-controls={`${id}-lista`} aria-autocomplete="list"
        aria-activedescendant={abierta && opciones[activa] ? `${id}-${activa}` : undefined}
        value={abierta ? texto : elegida ? etiquetaCuenta(elegida) : ""}
        placeholder={elegida ? etiquetaCuenta(elegida) : "Busca o elige una cuenta…"} disabled={deshabilitado} autoComplete="off"
        onFocus={() => setAbierta(true)} onClick={() => setAbierta(true)}
        onChange={e => { setTexto(e.target.value); setAbierta(true); if (elegida) elegir(null); }}
        onKeyDown={e => {
          if (e.key === "ArrowDown") { e.preventDefault(); if (!abierta) setAbierta(true); else setActiva(i => Math.min(i + 1, opciones.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActiva(i => Math.max(i - 1, 0)); }
          else if (e.key === "Enter" && abierta) { e.preventDefault(); if (opciones[activa]) tomar(opciones[activa]); }
          else if (e.key === "Escape" && abierta) { e.preventDefault(); e.stopPropagation(); setAbierta(false); }
          else if (e.key === "Tab") setAbierta(false);
        }} />
      <button type="button" className="selector-cuenta-abrir" tabIndex={-1} aria-label="Ver la lista de cuentas" disabled={deshabilitado}
        onPointerDown={e => e.preventDefault()} onClick={() => setAbierta(a => !a)}>▾</button>
      {abierta && (
        <ul className="selector-cuenta-lista" id={`${id}-lista`} role="listbox" aria-label="Cuentas" ref={lista}>
          {opciones.map((c, i) => {
            const ya = yaTiene(c);
            return (
              <li key={c.cuenta} id={`${id}-${i}`} data-i={i} role="option" aria-selected={i === activa}
                onPointerDown={e => e.preventDefault()} onPointerEnter={() => setActiva(i)} onClick={() => tomar(c)}>
                <span className="nombre">{c.cuenta}</span>
                {c.nombre && c.nombre !== c.cuenta && <span className="suave">{c.nombre}</span>}
                {ya && <span className="selector-cuenta-ya">{ya.fijo ? "Propietario" : `Ya es ${ya.rol}`}</span>}
              </li>
            );
          })}
          {cargando && opciones.length === 0 && <li className="suave vacia">Buscando…</li>}
          {!cargando && !error && opciones.length === 0 &&
            <li className="suave vacia">{texto.trim() ? `Ninguna cuenta coincide con «${texto.trim()}».` : "Todavía no hay otras cuentas. Puedes crearlas en «Espacios»."}</li>}
          {error && <li className="vacia nivel-error">{error}</li>}
        </ul>
      )}
    </div>
  );
}
