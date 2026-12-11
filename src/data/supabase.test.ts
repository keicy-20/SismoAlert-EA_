// Conexión con Supabase: el mapeo app ↔ tablas debe ser exacto (si no, cada sincronización
// reenviaría filas sin cambios o perdería datos).
import { describe, it, expect } from "vitest";
import sql from "../../supabase/migrations/20261210000000_sismoalert.sql?raw";
import { semilla } from "./semilla";
import { DEFINICIONES, huella, ordenar } from "./supabase";

function columnas(tabla: string): string[] {
  const m = sql.match(new RegExp(`create table if not exists public\\.${tabla} \\(([\\s\\S]*?)\\n\\);`));
  if (!m) throw new Error(`tabla ${tabla} no está en la migración`);
  return m[1].split("\n").map((l: string) => l.trim()).filter((l: string) => l && !l.startsWith("--") && !l.startsWith("constraint")).map((l: string) => l.split(/\s+/)[0]);
}

describe("Supabase · mapeo de datos", () => {
  const e = semilla();
  for (const d of DEFINICIONES) {
    it(`${d.tabla}: ida y vuelta sin cambios (no hay reenvíos fantasma)`, () => {
      for (const o of e[d.col] as unknown[]) {
        const fila = d.aFila(o as never);
        // lo que devuelve la base (fechas con microsegundos y zona horaria) se normaliza igual
        const desdeBD = JSON.parse(JSON.stringify(fila), (_k, v) => (typeof v === "string" && /^\d{4}-\d\d-\d\dT.*Z$/.test(v) ? v.replace(/(\.\d{3})Z$/, "$1123+00:00") : v));
        expect(huella(d, d.deFila(desdeBD))).toBe(JSON.stringify(fila));
      }
    });
    it(`${d.tabla}: cada columna enviada existe en la migración SQL`, () => {
      const cols = columnas(d.tabla);
      for (const o of e[d.col] as unknown[]) for (const c of Object.keys(d.aFila(o as never))) expect(cols).toContain(c);
    });
  }
  it("ordena la actividad de la más reciente a la más antigua", () => {
    const d = DEFINICIONES.find((x) => x.tabla === "reportes")!;
    const r = ordenar(d, [...e.reportes].reverse()) as { creada: number }[];
    expect(r[0].creada).toBeGreaterThanOrEqual(r[r.length - 1].creada);
  });
});
