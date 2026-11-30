import { useState } from "react";
import { api, type Usuario } from "./api";

type Props = {
  primeraVez: boolean; alEntrar: (u: Usuario) => void;
  /** false cuando se abre desde otro equipo de la red: el primer administrador solo se crea en el propio equipo. */
  inicializarAqui?: boolean;
};

export function Acceso({ primeraVez, alEntrar, inicializarAqui = true }: Props) {
  const [usuario, setUsuario] = useState("");
  const [nombre, setNombre] = useState("");
  const [clave, setClave] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setOcupado(true);
    try {
      const u = primeraVez
        ? await api.inicializar(usuario, nombre, clave)
        : await api.entrar(usuario, clave);
      alEntrar(u);
    } catch (x) {
      setError(x instanceof Error ? x.message : "No se pudo entrar.");
    } finally { setOcupado(false); }
  }

  if (primeraVez && !inicializarAqui) {
    return (
      <main className="acceso">
        <div className="tarjeta">
          <h1><span className="marca">SOLARIS <b>BI</b></span></h1>
          <p>SOLARIS BI todavía no tiene cuentas.</p>
          <p className="suave">La primera cuenta de administrador se crea desde el equipo donde está instalado (en <code>http://localhost</code>). Después, el administrador te dará tu usuario.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="acceso">
      <form className="tarjeta" onSubmit={enviar}>
        <h1><span className="marca">SOLARIS <b>BI</b></span></h1>
        <p className="suave">
          {primeraVez
            ? "Primera vez: crea la cuenta de administrador (la contraseña necesita al menos 12 caracteres)."
            : "Entra con tu usuario."}
        </p>
        {error && <div className="aviso error" role="alert">{error}</div>}
        <div className="campo">
          <label htmlFor="usuario">Usuario</label>
          <input id="usuario" value={usuario} onChange={e => setUsuario(e.target.value)} autoComplete="username" required />
        </div>
        {primeraVez && (
          <div className="campo">
            <label htmlFor="nombre">Nombre</label>
            <input id="nombre" value={nombre} onChange={e => setNombre(e.target.value)} autoComplete="name" />
          </div>
        )}
        <div className="campo">
          <label htmlFor="clave">Contraseña</label>
          <input id="clave" type="password" value={clave} onChange={e => setClave(e.target.value)}
            autoComplete={primeraVez ? "new-password" : "current-password"} required minLength={primeraVez ? 12 : 1} />
        </div>
        <button className="btn principal" disabled={ocupado}>{primeraVez ? "Crear administrador" : "Entrar"}</button>
      </form>
    </main>
  );
}
