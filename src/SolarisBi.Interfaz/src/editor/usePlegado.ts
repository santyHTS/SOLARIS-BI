import { useCallback, useState } from "react";

/**
 * Panel plegado o no. Es una comodidad de quien mira, así que se recuerda solo en este navegador.
 * Sin nada guardado empieza como diga `plegadoAlEmpezar`; en pantallas más estrechas que `anchoMinimo`, siempre plegado.
 * `abrir` lo despliega por una sola vez, sin cambiar lo que se recuerda (por ejemplo, al seleccionar un gráfico).
 */
export function usePlegado(nombre: string, anchoMinimo: number, plegadoAlEmpezar = false): [boolean, () => void, () => void] {
  const clave = `solaris-plegado-${nombre}`;
  const estrecha = () => window.innerWidth < anchoMinimo;
  const [plegado, setPlegado] = useState(() => {
    // En una pantalla estrecha se empieza siempre plegado, aunque antes se hubiera abierto.
    if (estrecha()) return true;
    try {
      const guardado = localStorage.getItem(clave);
      return guardado === null ? plegadoAlEmpezar : guardado === "si";
    } catch { return plegadoAlEmpezar; }
  });
  const alternar = () => {
    const nuevo = !plegado;
    setPlegado(nuevo);
    if (!estrecha()) {
      try { localStorage.setItem(clave, nuevo ? "si" : "no"); } catch { /* sin almacenamiento: no se recuerda */ }
    }
  };
  const abrir = useCallback(() => setPlegado(false), []);
  return [plegado, alternar, abrir];
}
