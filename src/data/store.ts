// Repositorio local que simula la base de datos central (MySQL) del servidor.
// En producción se reemplaza por la API REST en PHP; aquí persiste en localStorage.
import type { Estado } from "./tipos";
import { semilla, HASH_PENDIENTE } from "./semilla";

const KEY = "sismoalert:v1";
type Listener = () => void;
let estado: Estado | undefined;
const listeners = new Set<Listener>();
let alCambiar: (() => void) | null = null;
/** Registra quién debe enterarse de cada cambio local (la conexión con Supabase lo usa para enviarlo a la base). */
export function alGuardar(f: (() => void) | null) { alCambiar = f; }

export function cargar(): Estado {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const e = JSON.parse(raw) as Estado; if (e.version === 1) { estado = e; return e; } }
  } catch { /* almacenamiento no disponible */ }
  estado = semilla();
  guardar();
  return estado;
}

export function guardar() {
  estado = { ...(estado as Estado) }; // nueva referencia para que React vuelva a pintar
  try { localStorage.setItem(KEY, JSON.stringify(estado)); } catch { /* se mantiene en memoria */ }
  listeners.forEach((l) => l());
  alCambiar?.();
}

/** Reemplaza colecciones con datos que vienen de la base (no se reenvían a la base). */
export function reemplazar(parcial: Partial<Estado>) {
  estado = { ...(estado ?? cargar()), ...parcial };
  try { localStorage.setItem(KEY, JSON.stringify(estado)); } catch { /* se mantiene en memoria */ }
  listeners.forEach((l) => l());
}

export function get(): Estado { return estado ?? cargar(); }

/** Relee el estado persistido (otra pestaña o dispositivo pudo cambiarlo). Equivale a leer la BD dentro de la transacción. */
export function fresco(): Estado {
  try { const raw = localStorage.getItem(KEY); if (raw) { const e = JSON.parse(raw) as Estado; if (e.version === 1) estado = e; } } catch { /* */ }
  return get();
}

// Sincroniza la interfaz cuando otra pestaña modifica los datos
if (typeof window !== "undefined") addEventListener("storage", (ev) => { if (ev.key === KEY) { fresco(); estado = { ...(estado as Estado) }; listeners.forEach((l) => l()); } });
export function suscribir(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; }
export function actualizar(fn: (e: Estado) => void) { fn(fresco()); guardar(); }

export function reiniciarDemo(hash: string) {
  try { localStorage.removeItem(KEY); } catch { /* */ }
  estado = semilla();
  estado.usuarios.forEach((u) => { u.hash = hash; });
  guardar();
}

export function fijarHash(h: string) {
  actualizar((e) => { e.usuarios.forEach((u) => { if (u.hash === HASH_PENDIENTE) u.hash = h; }); });
}

export function nuevoId(prefijo: string, lista: { id: string }[], ancho = 4) {
  const n = Math.max(0, ...lista.map((x) => Number(x.id.replace(/\D/g, "")) || 0)) + 1;
  return `${prefijo}-${String(n).padStart(ancho, "0")}`;
}
