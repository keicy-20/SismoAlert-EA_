// HU01 · HU02 · HU03: reportes de emergencia y solicitudes de ayuda (RQ02, RQ03, RQ04)

export type Prioridad = "alta" | "media" | "baja";
export type Necesidad = "rescate" | "salud" | "agua" | "alimentos" | "abrigo" | "higiene" | "evaluación";
export type EstadoSolicitud = "pendiente" | "asignada" | "en proceso" | "atendida" | "cerrada";

export const NECESIDADES: Necesidad[] = ["rescate", "salud", "agua", "alimentos", "abrigo", "higiene", "evaluación"];
export const TIPOS_EMERGENCIA = ["Colapso de vivienda", "Personas atrapadas", "Heridos", "Falta de agua", "Familias sin techo", "Deslizamiento en ladera", "Daño en infraestructura", "Incendio"];
export const SECTORES = ["Cerro El Agustino", "7 de Octubre", "Catalina Huanca", "Santa Isabel", "Villa Hermosa", "Ancieta Alta", "San Pedro"];

export interface Pos { lat: number; lng: number }

export interface DatosReporte {
  tipo: string;
  descripcion: string;
  sector: string;
  lat: number | null;
  lng: number | null;
  afectados: number;
  necesidades: string[];
}

// Límite aproximado (rectángulo envolvente) del distrito de El Agustino
export const LIMITES = { latMin: -12.075, latMax: -12.025, lngMin: -77.03, lngMax: -76.965 };

export function dentroDelDistrito(lat: number, lng: number): boolean {
  return lat >= LIMITES.latMin && lat <= LIMITES.latMax && lng >= LIMITES.lngMin && lng <= LIMITES.lngMax;
}

/** Valida el formulario de reporte (HU01). Devuelve la lista de errores. */
export function validarReporte(r: DatosReporte): string[] {
  const e: string[] = [];
  if (!r.tipo.trim()) e.push("Seleccione el tipo de emergencia");
  if (r.descripcion.trim().length < 10) e.push("Describa la situación (mínimo 10 caracteres)");
  if (!r.sector.trim()) e.push("Seleccione el sector");
  if (r.lat === null || r.lng === null || Number.isNaN(r.lat) || Number.isNaN(r.lng)) e.push("Registre la ubicación (GPS o punto en el mapa)");
  else if (!dentroDelDistrito(r.lat, r.lng)) e.push("La ubicación está fuera del distrito de El Agustino");
  if (!Number.isInteger(r.afectados) || r.afectados < 0) e.push("Las personas afectadas deben ser un número entero mayor o igual a 0");
  if (r.afectados > 5000) e.push("Verifique el número de personas afectadas (máximo 5000 por reporte)");
  if (!r.necesidades.length) e.push("Indique al menos una necesidad");
  return e;
}

/** Distancia en metros entre dos puntos (fórmula de Haversine). */
export function distanciaMetros(a: Pos, b: Pos): number {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface SolicitudBase { id: string; necesidad: string; lat: number; lng: number; creada: number; estado: EstadoSolicitud }

/** HU02: posibles duplicados = misma necesidad, a ≤ 100 m y registrada en las últimas 2 h, no cerrada. */
export function posiblesDuplicados<T extends SolicitudBase>(nueva: { necesidad: string; lat: number; lng: number; creada: number }, existentes: T[], radioM = 100, ventanaH = 2): T[] {
  return existentes.filter((s) => s.necesidad === nueva.necesidad && s.estado !== "cerrada"
    && Math.abs(nueva.creada - s.creada) <= ventanaH * 3600000
    && distanciaMetros(nueva, s) <= radioM);
}

/** Prioridad sugerida (el coordinador confirma o corrige). */
export function prioridadSugerida(necesidad: string, afectados: number): Prioridad {
  if (necesidad === "rescate" || necesidad === "salud") return "alta";
  if (afectados >= 50) return "alta";
  if (necesidad === "agua" || afectados >= 10) return "media";
  return "baja";
}

const PESO: Record<Prioridad, number> = { alta: 3, media: 2, baja: 1 };
const PESO_ESTADO: Record<EstadoSolicitud, number> = { pendiente: 5, asignada: 4, "en proceso": 3, atendida: 2, cerrada: 1 };

/** Ordena la bandeja: primero sin atender y de mayor prioridad; a igualdad, la más antigua. */
export function ordenarBandeja<T extends { prioridad: Prioridad | null; estado: EstadoSolicitud; creada: number }>(lista: T[]): T[] {
  return [...lista].sort((a, b) =>
    (PESO_ESTADO[b.estado] - PESO_ESTADO[a.estado])
    || ((b.prioridad ? PESO[b.prioridad] : 4) - (a.prioridad ? PESO[a.prioridad] : 4))
    || (a.creada - b.creada));
}

export interface Filtro { estado?: string; prioridad?: string; sector?: string; necesidad?: string; desde?: number; hasta?: number; texto?: string }

/** HU03: filtros combinables. */
export function filtrar<T extends { estado: string; prioridad: string | null; sector: string; necesidad: string; creada: number; id: string; descripcion: string }>(lista: T[], f: Filtro): T[] {
  const t = f.texto?.trim().toLowerCase();
  return lista.filter((s) => (!f.estado || s.estado === f.estado)
    && (!f.prioridad || (f.prioridad === "sin clasificar" ? s.prioridad === null : s.prioridad === f.prioridad))
    && (!f.sector || s.sector === f.sector)
    && (!f.necesidad || s.necesidad === f.necesidad)
    && (f.desde === undefined || s.creada >= f.desde)
    && (f.hasta === undefined || s.creada <= f.hasta)
    && (!t || s.id.toLowerCase().includes(t) || s.descripcion.toLowerCase().includes(t)));
}

export function paginar<T>(lista: T[], pagina: number, tam = 20): { items: T[]; paginas: number } {
  const paginas = Math.max(1, Math.ceil(lista.length / tam));
  const p = Math.min(Math.max(1, pagina), paginas);
  return { items: lista.slice((p - 1) * tam, p * tam), paginas };
}

/** Exporta filas a CSV (separador punto y coma, compatible con Excel en español). */
export function aCSV(cabecera: string[], filas: (string | number)[][]): string {
  const esc = (v: string | number) => { const s = String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cabecera, ...filas].map((f) => f.map(esc).join(";")).join("\n");
}
