import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./estilos/paleta-boosted.css";
import "./estilos/app.css";
import "./estilos/visuales.css";
// Aspecto de SOLARIS: sin estas dos hojas vuelve la paleta Boosted.
import "./estilos/tema-solaris.css";
import "./estilos/solaris-piezas.css";
import "./estilos/editor.css";
import "./estilos/lienzo.css";
import "./estilos/diagrama.css";
import "./estilos/relaciones.css";
import "./estilos/vistas.css";
import "./estilos/constructor.css";
import "./estilos/portal.css";
// Marco de programa (barra de título y carril), hoja del informe y tonos de tarjeta: va la última.
import "./estilos/marco-app.css";
import "./estilos/organizar.css";
import App from "./App";

createRoot(document.getElementById("raiz")!).render(<StrictMode><App /></StrictMode>);
