// HU11 · HU12: registro sin conexión y sincronización idempotente (RQ11, RQ12, RQ13, RQ20)

export type EstadoSync = "pendiente" | "enviando" | "sincronizado" | "error";

export interface RegistroLocal<T = unknown> {
  uuid: string;
  tipo: "reporte" | "estado-tarea";
  datos: T;
  creado: number;
  modificado: number;
  dispositivo: string;
  estado: EstadoSync;
  intentos: number;
  proximoIntento: number;
  codigoServidor?: string;
  error?: string;
}

export const MAX_INTENTOS_AUTO = 3;

/** UUID v4 (usa crypto.randomUUID si existe). */
export function nuevoUUID(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => { const r = (Math.random() * 16) | 0; return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16); });
}

export function esUUID(v: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
}

/** Espera creciente entre reintentos: 2 s, 4 s, 8 s… (máximo 60 s). */
export function esperaReintento(intento: number): number {
  return Math.min(60000, 2000 * 2 ** Math.max(0, intento - 1));
}

/** Registros que deben enviarse ahora. */
export function porEnviar(cola: RegistroLocal[], ahora: number): RegistroLocal[] {
  return cola.filter((r) => (r.estado === "pendiente" || r.estado === "error") && r.proximoIntento <= ahora && r.intentos < MAX_INTENTOS_AUTO)
    .sort((a, b) => a.creado - b.creado);
}

export interface ResultadoServidor { uuid: string; resultado: "creado" | "duplicado" | "rechazado"; codigo?: string; motivo?: string }

/**
 * Lado servidor: procesa un lote de forma IDEMPOTENTE.
 * Si el UUID ya fue recibido, no se vuelve a crear (resultado «duplicado») y se devuelve el código existente.
 */
export function procesarLote<T>(lote: { uuid: string; datos: T }[], recibidos: Record<string, string>, crear: (datos: T) => { ok: true; codigo: string } | { ok: false; motivo: string }): ResultadoServidor[] {
  const out: ResultadoServidor[] = [];
  for (const r of lote) {
    if (!esUUID(r.uuid)) { out.push({ uuid: r.uuid, resultado: "rechazado", motivo: "UUID inválido" }); continue; }
    if (recibidos[r.uuid]) { out.push({ uuid: r.uuid, resultado: "duplicado", codigo: recibidos[r.uuid] }); continue; }
    const c = crear(r.datos);
    if (c.ok) { recibidos[r.uuid] = c.codigo; out.push({ uuid: r.uuid, resultado: "creado", codigo: c.codigo }); }
    else out.push({ uuid: r.uuid, resultado: "rechazado", motivo: c.motivo });
  }
  return out;
}

/** Aplica la respuesta del servidor a la cola local. */
export function aplicarResultado(r: RegistroLocal, res: ResultadoServidor | undefined, ahora: number): RegistroLocal {
  if (!res) { const intentos = r.intentos + 1; return { ...r, estado: "error", intentos, proximoIntento: ahora + esperaReintento(intentos), error: "Sin respuesta del servidor" }; }
  if (res.resultado === "rechazado") return { ...r, estado: "error", intentos: MAX_INTENTOS_AUTO, error: res.motivo };
  return { ...r, estado: "sincronizado", codigoServidor: res.codigo, error: undefined };
}

/** Conflicto: gana la modificación más reciente (y el servidor registra ambas en el historial). */
export function resolverConflicto<T extends { modificado: number }>(servidor: T, local: T): T {
  return local.modificado > servidor.modificado ? local : servidor;
}
