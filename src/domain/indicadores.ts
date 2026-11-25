// Indicadores de éxito del objetivo general (IG02, IG03, IG04) y del OE3 (P95)

export function pct(parte: number, total: number): number {
  return total > 0 ? Math.round((parte / total) * 1000) / 10 : 0;
}

/** IG02: % de solicitudes marcadas como duplicadas. Meta < 5 %. */
export function tasaDuplicados(solicitudes: { duplicadaDe?: string }[]): number {
  return pct(solicitudes.filter((s) => s.duplicadaDe).length, solicitudes.length);
}

/** IG03: % de solicitudes (ya gestionadas) con responsable, estado e historial. Meta 100 %. */
export function trazabilidad(solicitudes: { id: string; estado: string; institucionId?: string }[], historial: { registro: string }[]): number {
  const gestionadas = solicitudes.filter((s) => s.estado !== "pendiente");
  const conHist = new Set(historial.map((h) => h.registro));
  return pct(gestionadas.filter((s) => s.institucionId && conHist.has(s.id)).length, gestionadas.length);
}

/** IG04: % de registros offline sincronizados al primer intento. Meta ≥ 95 %. */
export function tasaSync(log: { resultado: string; intento: number }[]): number {
  const creados = log.filter((l) => l.resultado === "creado");
  return pct(creados.filter((l) => l.intento <= 1).length, creados.length);
}

/** Percentil p (0-100) por el método del rango más cercano. */
export function percentil(valores: number[], p: number): number {
  if (!valores.length) throw new Error("Sin mediciones");
  const v = [...valores].sort((a, b) => a - b);
  const k = Math.max(1, Math.ceil((p / 100) * v.length));
  return v[k - 1];
}

export function semaforoMeta(valor: number, meta: number, mayorEsMejor = true): "verde" | "ambar" | "rojo" {
  const ok = mayorEsMejor ? valor >= meta : valor <= meta;
  if (ok) return "verde";
  const cerca = mayorEsMejor ? valor >= meta * 0.9 : valor <= meta * 1.2;
  return cerca ? "ambar" : "rojo";
}
