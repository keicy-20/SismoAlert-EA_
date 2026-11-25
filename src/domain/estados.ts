// HU09 · Máquina de estados de la atención (RQ10, RQ15)
import type { EstadoSolicitud } from "./reportes";

export const TRANSICIONES: Record<EstadoSolicitud, EstadoSolicitud[]> = {
  pendiente: ["asignada"],
  asignada: ["en proceso", "pendiente"],
  "en proceso": ["atendida"],
  atendida: ["cerrada", "en proceso"],
  cerrada: [],
};

export function puedeTransitar(de: EstadoSolicitud, a: EstadoSolicitud): boolean {
  return TRANSICIONES[de].includes(a);
}

/** Valida un cambio de estado; marcar «atendida» exige evidencia (foto u observación ≥ 10 caracteres). */
export function validarTransicion(de: EstadoSolicitud, a: EstadoSolicitud, evidencia?: string): string[] {
  const e: string[] = [];
  if (!puedeTransitar(de, a)) e.push(`Transición no permitida: de «${de}» a «${a}»`);
  if (a === "atendida" && (!evidencia || evidencia.trim().length < 10)) e.push("Para marcar como atendida, registre la evidencia (foto u observación de al menos 10 caracteres)");
  return e;
}

export const COLUMNAS: EstadoSolicitud[] = ["pendiente", "asignada", "en proceso", "atendida"];
