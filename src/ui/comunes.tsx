import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { get, suscribir } from "../data/store";

export function useEstado() { return useSyncExternalStore(suscribir, get); }

export const nf = (n: number, d = 0) => n.toLocaleString("es-PE", { minimumFractionDigits: d, maximumFractionDigits: d });
export const fh = (ts: number) => new Date(ts).toLocaleString("es-PE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export const hora = (ts: number) => new Date(ts).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" });
export const clase = (estado: string) => estado.replace(/\s+/g, "-").normalize("NFD").replace(/[̀-ͯ]/g, "");

export function Pagina({ titulo, sub, hu, acciones, children }: { titulo: string; sub?: string; hu: string; acciones?: ReactNode; children: ReactNode }) {
  useEffect(() => { document.title = `${titulo} · SismoAlert EA`; }, [titulo]);
  return (
    <section aria-labelledby="titulo-pagina">
      <div className="cabecera">
        <div><h1 id="titulo-pagina" tabIndex={-1}>{titulo}</h1>{sub && <p className="sub">{sub}</p>}</div>
        <div className="acciones"><span className="chip hu" title="Historias de usuario que implementa esta pantalla">{hu}</span>{acciones}</div>
      </div>
      {children}
    </section>
  );
}

export function Kpi({ valor, etiqueta, detalle, color }: { valor: string; etiqueta: string; detalle?: string; color?: string }) {
  return <div className="tarjeta kpi"><div className="l">{etiqueta}</div><div className="v" style={{ color }}>{valor}</div>{detalle && <div className="d">{detalle}</div>}</div>;
}

export function ChipPrioridad({ p }: { p: string | null }) {
  if (!p) return <span className="chip sin">Sin clasificar</span>;
  return <span className={`chip ${p}`} data-prioridad={p}><span aria-hidden="true">●</span> {p[0].toUpperCase() + p.slice(1)}</span>;
}
export function ChipEstado({ e }: { e: string }) {
  return <span className={`chip ${clase(e)}`} data-estado={e}>{e[0].toUpperCase() + e.slice(1)}</span>;
}

export function Campo({ id, etiqueta, error, children, ayuda }: { id: string; etiqueta: string; error?: string; ayuda?: string; children: ReactNode }) {
  return <div className="campo"><label htmlFor={id}>{etiqueta}</label>{children}{ayuda && <div className="sub" style={{ margin: "4px 0 0", fontSize: ".8rem" }}>{ayuda}</div>}{error && <div className="error" id={`${id}-error`}>{error}</div>}</div>;
}

export function Mensajes({ ok, errores, avisos }: { ok?: string | null; errores?: string[]; avisos?: string[] }) {
  return (
    <div aria-live="polite">
      {ok && <div className="aviso ok" role="status">{ok}</div>}
      {avisos && avisos.length > 0 && <div className="aviso alerta" role="status"><ul>{avisos.map((a) => <li key={a}>{a}</li>)}</ul></div>}
      {errores && errores.length > 0 && <div className="aviso mal" role="alert"><ul>{errores.map((a) => <li key={a}>{a}</li>)}</ul></div>}
    </div>
  );
}

export function descargar(nombre: string, contenido: string, tipo = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob(["﻿" + contenido], { type: tipo }));
  const a = document.createElement("a"); a.href = url; a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Modal({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: ReactNode }) {
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); }; addEventListener("keydown", f); return () => removeEventListener("keydown", f); }, [onCerrar]);
  return <div className="modal-fondo" onClick={onCerrar}><div className="modal" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}><div className="cabecera"><h2>{titulo}</h2><button className="btn sec chico" onClick={onCerrar}>Cerrar</button></div>{children}</div></div>;
}
