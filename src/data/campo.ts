// HU11 · HU12: almacenamiento local en IndexedDB (dispositivo) y sincronización con el servidor.
import type { RegistroLocal, ResultadoServidor } from "../domain/sync";
import { porEnviar, aplicarResultado, procesarLote, MAX_INTENTOS_AUTO, nuevoUUID } from "../domain/sync";
import { actualizar, fresco as get } from "./store";
import { crearReporte, cambiarEstado, codigoUnico, type Resultado } from "./api";
import type { DatosReporte } from "../domain/reportes";
import type { Rol } from "../domain/seguridad";

const DB = "sismoalert-campo", STORE = "cola";
let memoria: RegistroLocal[] = []; // respaldo si IndexedDB no está disponible
const oyentes = new Set<() => void>();
export function suscribirCola(f: () => void) { oyentes.add(f); return () => { oyentes.delete(f); }; }
const avisar = () => oyentes.forEach((f) => f());

function abrir(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    if (typeof indexedDB === "undefined") return res(null);
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: "uuid" }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => res(null);
  });
}

export async function listarCola(): Promise<RegistroLocal[]> {
  const db = await abrir();
  if (!db) return [...memoria];
  return new Promise((res) => {
    const q = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
    q.onsuccess = () => res((q.result as RegistroLocal[]).sort((a, b) => b.creado - a.creado));
    q.onerror = () => res([]);
  });
}

async function poner(regs: RegistroLocal[]) {
  const db = await abrir();
  if (!db) { for (const r of regs) { memoria = memoria.filter((x) => x.uuid !== r.uuid); memoria.push(r); } avisar(); return; }
  await new Promise<void>((res) => { const tx = db.transaction(STORE, "readwrite"); regs.forEach((r) => tx.objectStore(STORE).put(r)); tx.oncomplete = () => res(); tx.onerror = () => res(); });
  avisar();
}

export async function limpiarSincronizados() {
  const db = await abrir(); const l = await listarCola();
  const quitar = l.filter((r) => r.estado === "sincronizado").map((r) => r.uuid);
  if (!db) { memoria = memoria.filter((r) => !quitar.includes(r.uuid)); avisar(); return; }
  await new Promise<void>((res) => { const tx = db.transaction(STORE, "readwrite"); quitar.forEach((u) => tx.objectStore(STORE).delete(u)); tx.oncomplete = () => res(); });
  avisar();
}

export function dispositivo(): string {
  try { let d = localStorage.getItem("sismoalert:dispositivo"); if (!d) { d = "PWA-" + Math.random().toString(36).slice(2, 6).toUpperCase(); localStorage.setItem("sismoalert:dispositivo", d); } return d; } catch { return "PWA-LOCAL"; }
}

// ----- Estado de conexión (real o simulado) -----
let simularSinSenal = (() => { try { return localStorage.getItem("sismoalert:sinSenal") === "1"; } catch { return false; } })();
export function sinSenalSimulada() { return simularSinSenal; }
export function fijarSinSenal(v: boolean) { simularSinSenal = v; try { localStorage.setItem("sismoalert:sinSenal", v ? "1" : "0"); } catch { /* */ } avisar(); if (!v) void sincronizar(); }
export function enLinea() { return navigator.onLine && !simularSinSenal; }

/** HU11: guarda el registro en el dispositivo (siempre primero local; luego se intenta enviar). */
export async function guardarLocal(tipo: RegistroLocal["tipo"], datos: unknown): Promise<RegistroLocal> {
  const ahora = Date.now();
  const r: RegistroLocal = { uuid: nuevoUUID(), tipo, datos, creado: ahora, modificado: ahora, dispositivo: dispositivo(), estado: "pendiente", intentos: 0, proximoIntento: 0 };
  await poner([r]);
  return r;
}

// ----- Lado servidor (equivale a POST /api/sync) -----
export function recibirLote(lote: RegistroLocal[], usuario: string, rol: Rol, institucionId?: string): ResultadoServidor[] {
  if (get().ajustes.servidorCaido) throw new Error("Servidor no disponible (simulado)");
  // Un UUID ya recibido (en este equipo o, con Supabase, en la base) nunca se vuelve a crear
  const recibidos = { ...get().recibidos, ...Object.fromEntries(get().reportes.map((r) => [r.uuid, r.id])) };
  const intento = new Map(lote.map((r) => [r.uuid, r.intentos + 1]));
  const reg = new Map(lote.map((r) => [r.uuid, r]));
  const res = procesarLote(lote.map((r) => ({ uuid: r.uuid, datos: r })), recibidos, (r) => {
    if (r.tipo === "reporte") {
      let out = { ok: false, errores: [] } as Resultado<{ reporte: { id: string } }>;
      actualizar((e) => { out = crearReporte(e, { ...(r.datos as DatosReporte), uuid: r.uuid, creada: r.creado }, usuario, "pwa", r.dispositivo); });
      return out.ok ? { ok: true, codigo: out.valor.reporte.id } : { ok: false, motivo: out.errores.join("; ") };
    }
    const d = r.datos as { tareaId: string; a: "en proceso" | "atendida"; evidencia: string };
    const o = cambiarEstado(d.tareaId, d.a, d.evidencia, usuario, rol, institucionId, r.dispositivo, r.modificado);
    return o.ok ? { ok: true, codigo: `${d.tareaId}:${d.a}` } : { ok: false, motivo: o.errores.join("; ") };
  });
  actualizar((e) => {
    e.recibidos = recibidos;
    for (const x of res) e.syncLog.unshift({ id: codigoUnico("SY"), ts: Date.now(), uuid: x.uuid, usuario, dispositivo: reg.get(x.uuid)?.dispositivo ?? "?", resultado: x.resultado, intento: intento.get(x.uuid) ?? 1, codigo: x.codigo, motivo: x.motivo });
  });
  return res;
}

// ----- Lado dispositivo: sincronizador -----
let sesionActual: { correo: string; rol: Rol; institucionId?: string } | null = null;
let enCurso = false;
export function fijarSesionSync(s: typeof sesionActual) { sesionActual = s; }

/** HU12: envía por lotes de 50 los registros pendientes; reintenta con espera creciente. */
export async function sincronizar(manual = false): Promise<{ enviados: number; errores: number }> {
  if (!sesionActual || enCurso || !enLinea()) return { enviados: 0, errores: 0 };
  enCurso = true;
  try {
    let cola = await listarCola();
    if (manual) cola = cola.map((r) => (r.estado === "error" ? { ...r, intentos: 0, proximoIntento: 0 } : r));
    const lista = porEnviar(cola, Date.now());
    if (!lista.length) return { enviados: 0, errores: 0 };
    let enviados = 0, errores = 0;
    for (let i = 0; i < lista.length; i += 50) {
      const lote = lista.slice(i, i + 50);
      await poner(lote.map((r) => ({ ...r, estado: "enviando" as const })));
      let res: ResultadoServidor[] | null = null;
      try { await new Promise((ok) => setTimeout(ok, 350)); res = recibirLote(lote, sesionActual.correo, sesionActual.rol, sesionActual.institucionId); } catch { res = null; }
      const ahora = Date.now();
      const nuevos = lote.map((r) => aplicarResultado(r, res?.find((x) => x.uuid === r.uuid), ahora));
      nuevos.forEach((r) => (r.estado === "sincronizado" ? enviados++ : errores++));
      await poner(nuevos);
    }
    return { enviados, errores };
  } finally { enCurso = false; }
}

export const LIMITE_REINTENTOS = MAX_INTENTOS_AUTO;
