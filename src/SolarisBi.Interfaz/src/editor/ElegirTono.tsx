import { NUMERO_COLORES } from "../visuales/colores";
import type { Opciones, Visual } from "../visuales/tipos";

const TONOS = Array.from({ length: NUMERO_COLORES }, (_, i) => i);

/** Tono de la tarjeta: el de SOLARIS (predeterminado) o uno de la paleta del tema. El degradado se mantiene siempre. */
export function ElegirTono({ v, cambiar }: { v: Visual; cambiar: (v: Visual) => void }) {
  const o = v.opciones;
  const op = (p: Partial<Opciones>) => cambiar({ ...v, opciones: { ...o, ...p } });
  return (
    <div className="campo">
      <span className="rotulo">Color de la tarjeta</span>
      <div className="muestras" role="group" aria-label="Color de la tarjeta">
        <button type="button" className="muestra muestra-solaris" aria-pressed={o.tono < 0} title="SOLARIS (predeterminado)"
          aria-label="Color de SOLARIS" onClick={() => op({ tono: -1, tonoCifra: false })} />
        {TONOS.map(t => (
          <button key={t} type="button" className={`muestra s${t}`} aria-pressed={o.tono === t} aria-label={`Color ${t + 1} de la paleta`} onClick={() => op({ tono: t })} />
        ))}
      </div>
      {o.tono >= 0 && v.tipo !== "texto" && (
        <label className="casilla"><input type="checkbox" checked={o.tonoCifra} onChange={x => op({ tonoCifra: x.target.checked })} /> La cifra también en ese color</label>
      )}
      <small className="suave">El degradado se conserva; solo cambia su color.</small>
    </div>
  );
}
