// Conexión con Supabase (PostgreSQL + Auth + Realtime) — Evaluación Final.
//
// Si el despliegue define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY, la app trabaja contra la base
// de datos real: inicia sesión con Supabase Auth, descarga los datos al entrar, envía cada cambio a
// las tablas (respetando Row Level Security) y recibe en tiempo real los cambios de otros usuarios.
// Sin esas variables sigue funcionando en modo local (localStorage), como el prototipo del PA3.
import type { SupabaseClient, RealtimeChannel } from "@supabase/supabase-js";
import type { Estado, Usuario, Institucion, Almacen, Recurso, Movimiento, Reporte, Solicitud, OrdenSalida, Tarea, Historial, SyncLog } from "./tipos";
import { get, reemplazar } from "./store";
import { enLinea } from "./campo";

const ENV: Partial<ImportMetaEnv> = (import.meta as { env?: ImportMetaEnv }).env ?? {};
const URL_BD = ENV.VITE_SUPABASE_URL;
const CLAVE_PUBLICA = ENV.VITE_SUPABASE_ANON_KEY;

export const supabaseActivo = Boolean(URL_BD && CLAVE_PUBLICA);
// El cliente se descarga solo cuando hace falta (carga diferida): en modo local no pesa nada.
let sb: SupabaseClient | null = null;
async function cliente(): Promise<SupabaseClient | null> {
  if (!supabaseActivo) return null;
  if (!sb) {
    const { createClient } = await import("@supabase/supabase-js");
    sb = createClient(URL_BD as string, CLAVE_PUBLICA as string, { auth: { persistSession: true, autoRefreshToken: true, storageKey: "sismoalert-auth" } });
  }
  return sb;
}

// ------------------------------------------------------------------ mapeo app ↔ tablas
export type Fila = Record<string, unknown>;
type Coleccion = "instituciones" | "usuarios" | "almacenes" | "recursos" | "reportes" | "solicitudes" | "ordenes" | "movimientos" | "tareas" | "historial" | "syncLog";

export interface Definicion {
  tabla: string;
  col: Coleccion;
  clave: string;              // columna que identifica la fila
  inserta: boolean;           // la app crea filas nuevas en esta tabla
  recientesPrimero: boolean;  // la app muestra la lista de la más reciente a la más antigua
  fecha?: string;             // campo de fecha para ordenar
  aFila: (x: never) => Fila;
  deFila: (f: Fila) => unknown;
}

const iso = (ms: number) => new Date(ms).toISOString();
const ms = (v: unknown) => Date.parse(String(v).replace(/(\.\d{3})\d+/, "$1"));
const opc = <T>(v: unknown) => (v === null || v === undefined ? undefined : (v as T));
const nulo = (v: unknown) => (v === undefined ? null : v);
const n = (v: unknown) => Number(v);
const s = (v: unknown) => String(v);

function def<T>(d: Omit<Definicion, "aFila" | "deFila"> & { aFila: (x: T) => Fila; deFila: (f: Fila) => T }): Definicion {
  return d as unknown as Definicion;
}

export const DEFINICIONES: Definicion[] = [
  def<Institucion>({ tabla: "instituciones", col: "instituciones", clave: "id", inserta: true, recientesPrimero: false,
    aFila: (i) => ({ id: i.id, nombre: i.nombre, tipo: i.tipo, enlace_nombre: i.enlace.nombre, enlace_telefono: i.enlace.telefono, activa: i.activa }),
    deFila: (f) => ({ id: s(f.id), nombre: s(f.nombre), tipo: s(f.tipo), enlace: { nombre: s(f.enlace_nombre), telefono: s(f.enlace_telefono) }, activa: Boolean(f.activa) }) }),
  def<Usuario>({ tabla: "perfiles", col: "usuarios", clave: "codigo", inserta: false, recientesPrimero: false,
    aFila: (u) => ({ codigo: u.id, nombre: u.nombre, correo: u.correo, rol: u.rol, institucion_id: nulo(u.institucionId), activo: u.activo }),
    deFila: (f) => ({ id: s(f.codigo), nombre: s(f.nombre), correo: s(f.correo), rol: f.rol as Usuario["rol"], institucionId: opc<string>(f.institucion_id), activo: Boolean(f.activo), hash: "supabase" }) }),
  def<Almacen>({ tabla: "almacenes", col: "almacenes", clave: "id", inserta: true, recientesPrimero: false,
    aFila: (a) => ({ id: a.id, nombre: a.nombre, lat: a.lat, lng: a.lng }),
    deFila: (f) => ({ id: s(f.id), nombre: s(f.nombre), lat: n(f.lat), lng: n(f.lng) }) }),
  def<Recurso>({ tabla: "recursos", col: "recursos", clave: "id", inserta: true, recientesPrimero: false,
    aFila: (r) => ({ id: r.id, nombre: r.nombre, categoria: r.categoria, unidad: r.unidad, almacen_id: r.almacenId, stock: r.stock, minimo: r.minimo }),
    deFila: (f) => ({ id: s(f.id), nombre: s(f.nombre), categoria: s(f.categoria), unidad: s(f.unidad), almacenId: s(f.almacen_id), stock: n(f.stock), minimo: n(f.minimo) }) }),
  def<Reporte>({ tabla: "reportes", col: "reportes", clave: "id", inserta: true, recientesPrimero: true, fecha: "creada",
    aFila: (r) => ({ id: r.id, uuid: r.uuid, tipo: r.tipo, descripcion: r.descripcion, sector: r.sector, lat: r.lat, lng: r.lng, afectados: r.afectados, foto: nulo(r.foto), contacto: nulo(r.contacto), origen: r.origen, registrado_por: r.registradoPor, creada: iso(r.creada) }),
    deFila: (f) => ({ id: s(f.id), uuid: s(f.uuid), tipo: s(f.tipo), descripcion: s(f.descripcion), sector: s(f.sector), lat: n(f.lat), lng: n(f.lng), afectados: n(f.afectados), foto: opc<string>(f.foto), contacto: opc<{ nombre: string; telefono: string }>(f.contacto), origen: f.origen as Reporte["origen"], registradoPor: s(f.registrado_por), creada: ms(f.creada) }) }),
  def<Solicitud>({ tabla: "solicitudes", col: "solicitudes", clave: "id", inserta: true, recientesPrimero: true, fecha: "creada",
    aFila: (x) => ({ id: x.id, reporte_id: x.reporteId, necesidad: x.necesidad, prioridad: x.prioridad, estado: x.estado, sector: x.sector, lat: x.lat, lng: x.lng, afectados: x.afectados, descripcion: x.descripcion, creada: iso(x.creada), modificada: iso(x.modificada), institucion_id: nulo(x.institucionId), duplicada_de: nulo(x.duplicadaDe), posible_duplicado: x.posibleDuplicado?.length ? x.posibleDuplicado : null }),
    deFila: (f) => ({ id: s(f.id), reporteId: s(f.reporte_id), necesidad: s(f.necesidad), prioridad: (f.prioridad ?? null) as Solicitud["prioridad"], estado: f.estado as Solicitud["estado"], sector: s(f.sector), lat: n(f.lat), lng: n(f.lng), afectados: n(f.afectados), descripcion: s(f.descripcion), creada: ms(f.creada), modificada: ms(f.modificada), institucionId: opc<string>(f.institucion_id), duplicadaDe: opc<string>(f.duplicada_de), posibleDuplicado: Array.isArray(f.posible_duplicado) && f.posible_duplicado.length ? (f.posible_duplicado as string[]) : undefined }) }),
  def<OrdenSalida>({ tabla: "ordenes_salida", col: "ordenes", clave: "id", inserta: true, recientesPrimero: true, fecha: "ts",
    aFila: (o) => ({ id: o.id, solicitud_id: o.solicitudId, institucion_id: o.institucionId, responsable: o.responsable, lineas: o.lineas, ts: iso(o.ts), entrega: o.entrega, usuario: o.usuario }),
    deFila: (f) => ({ id: s(f.id), solicitudId: s(f.solicitud_id), institucionId: s(f.institucion_id), responsable: s(f.responsable), lineas: f.lineas as OrdenSalida["lineas"], ts: ms(f.ts), entrega: s(f.entrega), usuario: s(f.usuario) }) }),
  def<Movimiento>({ tabla: "movimientos", col: "movimientos", clave: "id", inserta: true, recientesPrimero: true, fecha: "ts",
    aFila: (m) => ({ id: m.id, recurso_id: m.recursoId, tipo: m.tipo, cantidad: m.cantidad, stock_resultante: m.stockResultante, motivo: m.motivo, usuario: m.usuario, ts: iso(m.ts) }),
    deFila: (f) => ({ id: s(f.id), recursoId: s(f.recurso_id), tipo: f.tipo as Movimiento["tipo"], cantidad: n(f.cantidad), stockResultante: n(f.stock_resultante), motivo: s(f.motivo), usuario: s(f.usuario), ts: ms(f.ts) }) }),
  def<Tarea>({ tabla: "tareas", col: "tareas", clave: "id", inserta: true, recientesPrimero: true, fecha: "creada",
    aFila: (t) => ({ id: t.id, solicitud_id: t.solicitudId, institucion_id: t.institucionId, responsable: t.responsable, descripcion: t.descripcion, limite: iso(t.limite), estado: t.estado, evidencia: nulo(t.evidencia), creada: iso(t.creada), modificada: iso(t.modificada) }),
    deFila: (f) => ({ id: s(f.id), solicitudId: s(f.solicitud_id), institucionId: s(f.institucion_id), responsable: s(f.responsable), descripcion: s(f.descripcion), limite: ms(f.limite), estado: f.estado as Tarea["estado"], evidencia: opc<string>(f.evidencia), creada: ms(f.creada), modificada: ms(f.modificada) }) }),
  def<Historial>({ tabla: "historial", col: "historial", clave: "id", inserta: true, recientesPrimero: true, fecha: "ts",
    aFila: (h) => ({ id: h.id, ts: iso(h.ts), usuario: h.usuario, accion: h.accion, entidad: h.entidad, registro: h.registro, detalle: h.detalle, dispositivo: h.dispositivo }),
    deFila: (f) => ({ id: s(f.id), ts: ms(f.ts), usuario: s(f.usuario), accion: s(f.accion), entidad: s(f.entidad), registro: s(f.registro), detalle: s(f.detalle), dispositivo: s(f.dispositivo) }) }),
  def<SyncLog>({ tabla: "sync_log", col: "syncLog", clave: "id", inserta: true, recientesPrimero: true, fecha: "ts",
    aFila: (x) => ({ id: x.id, ts: iso(x.ts), uuid: x.uuid, usuario: x.usuario, dispositivo: x.dispositivo, resultado: x.resultado, intento: x.intento, codigo: nulo(x.codigo), motivo: nulo(x.motivo) }),
    deFila: (f) => ({ id: s(f.id), ts: ms(f.ts), uuid: s(f.uuid), usuario: s(f.usuario), dispositivo: s(f.dispositivo), resultado: f.resultado as SyncLog["resultado"], intento: n(f.intento), codigo: opc<string>(f.codigo), motivo: opc<string>(f.motivo) }) }),
];

/** Fila tal como la guarda la base (sirve para detectar qué cambió desde la última sincronización). */
export function huella(d: Definicion, x: unknown): string { return JSON.stringify(d.aFila(x as never)); }

/** Ordena como lo hace la app: listas de actividad de la más reciente a la más antigua; catálogos por código. */
export function ordenar(d: Definicion, lista: unknown[]): unknown[] {
  const cl = "id";
  return [...lista].sort((a, b) => {
    const A = a as Record<string, unknown>, B = b as Record<string, unknown>;
    if (d.recientesPrimero && d.fecha) return (Number(B[d.fecha]) - Number(A[d.fecha])) || String(B[cl]).localeCompare(String(A[cl]));
    return String(A[cl]).localeCompare(String(B[cl]));
  });
}

// ------------------------------------------------------------------ estado de la conexión (para la interfaz)
export interface EstadoBD { modo: "supabase" | "local"; sesion: boolean; enviando: boolean; ultimaSync?: number; error?: string }
let estadoBD: EstadoBD = { modo: supabaseActivo ? "supabase" : "local", sesion: false, enviando: false };
const oyentesBD = new Set<() => void>();
export function leerEstadoBD() { return estadoBD; }
export function suscribirBD(f: () => void) { oyentesBD.add(f); return () => { oyentesBD.delete(f); }; }
function fijarBD(c: Partial<EstadoBD>) { estadoBD = { ...estadoBD, ...c }; oyentesBD.forEach((f) => f()); }

// ------------------------------------------------------------------ foto de lo último sincronizado
const CLAVE_FOTO = "sismoalert:foto-bd";
let foto = new Map<string, Map<string, string>>();
function cargarFoto() {
  try { const o = JSON.parse(localStorage.getItem(CLAVE_FOTO) ?? "null") as Record<string, Record<string, string>> | null; if (o) foto = new Map(Object.entries(o).map(([t, m]) => [t, new Map(Object.entries(m))])); } catch { /* */ }
}
function guardarFoto() {
  try { localStorage.setItem(CLAVE_FOTO, JSON.stringify(Object.fromEntries([...foto].map(([t, m]) => [t, Object.fromEntries(m)])))); } catch { /* */ }
}
const mapaDe = (t: string) => { let m = foto.get(t); if (!m) { m = new Map(); foto.set(t, m); } return m; };

// ------------------------------------------------------------------ descarga completa
/** Descarga todas las tablas visibles para el rol (RLS) y reemplaza los datos locales. */
export async function descargarTodo(): Promise<void> {
  const sb = await cliente();
  if (!sb) return;
  const parcial: Partial<Estado> = {};
  const nueva = new Map<string, Map<string, string>>();
  for (const d of DEFINICIONES) {
    const { data, error } = await sb.from(d.tabla).select("*").limit(10000);
    if (error) throw new Error(`${d.tabla}: ${error.message}`);
    const objs = ordenar(d, (data ?? []).map((f) => d.deFila(f as Fila)));
    (parcial as Record<string, unknown>)[d.col] = objs;
    nueva.set(d.tabla, new Map(objs.map((o) => { const f = d.aFila(o as never); return [String(f[d.clave]), JSON.stringify(f)]; })));
  }
  const recibidos = { ...get().recibidos };
  for (const r of parcial.reportes ?? []) recibidos[r.uuid] = r.id;
  parcial.recibidos = recibidos;
  foto = nueva; guardarFoto();
  reemplazar(parcial);
  fijarBD({ ultimaSync: Date.now(), error: undefined });
}

// ------------------------------------------------------------------ envío de cambios (replicación)
let cadena: Promise<void> = Promise.resolve();
let programado = false;

/** Se llama después de cada cambio local: agenda el envío de las filas nuevas o modificadas. */
export function programarEnvio() {
  if (!supabaseActivo || !estadoBD.sesion || programado) return;
  programado = true;
  setTimeout(() => { programado = false; cadena = cadena.then(enviarCambios).catch((e) => fijarBD({ error: String(e) })); }, 60);
}

/** Espera a que terminen los envíos pendientes (antes de cerrar sesión). */
export async function esperarEnvios() { await new Promise((r) => setTimeout(r, 120)); await cadena; }

async function rechazo(tabla: string, mensaje: string) {
  fijarBD({ error: `La base de datos rechazó un cambio en «${tabla}»: ${mensaje}. Se recargaron los datos del servidor.` });
  await descargarTodo().catch(() => {});
}

async function enviarCambios(): Promise<void> {
  const sb = await cliente();
  if (!sb || !estadoBD.sesion || !enLinea()) return;
  const e = get();
  fijarBD({ enviando: true });
  try {
    for (const d of DEFINICIONES) {
      const snap = mapaDe(d.tabla);
      const nuevos: Fila[] = [], cambios: Fila[] = [];
      for (const x of (e[d.col] as unknown[])) {
        const f = d.aFila(x as never); const k = String(f[d.clave]); const j = JSON.stringify(f); const antes = snap.get(k);
        if (antes === undefined) { if (d.inserta) nuevos.push(f); } else if (antes !== j) cambios.push(f);
      }
      if (nuevos.length) {
        const { error } = await sb.from(d.tabla).insert(nuevos);
        if (error) return rechazo(d.tabla, error.message);
        for (const f of nuevos) snap.set(String(f[d.clave]), JSON.stringify(f));
      }
      for (const f of cambios) {
        const { error, count } = await sb.from(d.tabla).update(f, { count: "exact" }).eq(d.clave, f[d.clave] as string);
        if (error) return rechazo(d.tabla, error.message);
        if (count === 0) return rechazo(d.tabla, "su rol no puede modificar este registro (Row Level Security)");
        snap.set(String(f[d.clave]), JSON.stringify(f));
      }
    }
    guardarFoto();
    fijarBD({ ultimaSync: Date.now(), error: undefined });
  } finally { fijarBD({ enviando: false }); }
}

// ------------------------------------------------------------------ tiempo real
let canal: RealtimeChannel | null = null;

export function aplicarCambioRemoto(tabla: string, evento: "INSERT" | "UPDATE" | "DELETE", nueva: Fila | null, vieja: Fila | null) {
  const d = DEFINICIONES.find((x) => x.tabla === tabla);
  if (!d) return;
  const snap = mapaDe(d.tabla);
  const lista = [...(get()[d.col] as unknown[])];
  const claveApp = (o: unknown) => String(d.aFila(o as never)[d.clave]);
  if (evento === "DELETE") {
    const k = vieja ? String(vieja[d.clave] ?? vieja.id) : "";
    if (!k || !snap.has(k)) return;
    snap.delete(k); guardarFoto();
    reemplazar({ [d.col]: lista.filter((o) => claveApp(o) !== k) } as Partial<Estado>);
    return;
  }
  if (!nueva) return;
  const obj = d.deFila(nueva); const k = claveApp(obj); const j = huella(d, obj);
  if (snap.get(k) === j) return; // eco de un cambio propio
  snap.set(k, j); guardarFoto();
  const i = lista.findIndex((o) => claveApp(o) === k);
  if (i >= 0) lista[i] = obj; else lista.push(obj);
  const extra: Partial<Estado> = { [d.col]: ordenar(d, lista) } as Partial<Estado>;
  if (d.col === "reportes") extra.recibidos = { ...get().recibidos, [(obj as Reporte).uuid]: (obj as Reporte).id };
  reemplazar(extra);
}

async function escucharCambios() {
  const sb = await cliente();
  if (!sb || canal) return;
  canal = sb.channel("sismoalert-bd")
    .on("postgres_changes", { event: "*", schema: "public" }, (p) => aplicarCambioRemoto(p.table, p.eventType, (p.new ?? null) as Fila | null, (p.old ?? null) as Fila | null))
    .subscribe();
}

// ------------------------------------------------------------------ sesión
export type ResultadoEntrada = { ok: true; usuario: Usuario } | { ok: false; error: string; credenciales: boolean };

/** Inicia sesión con Supabase Auth, lee el perfil (rol) y descarga los datos. */
export async function entrarSupabase(correo: string, clave: string): Promise<ResultadoEntrada> {
  const sb = await cliente();
  if (!sb) return { ok: false, error: "Supabase no está configurado", credenciales: false };
  const { data, error } = await sb.auth.signInWithPassword({ email: correo, password: clave });
  if (error || !data.user) {
    const cred = !error || /invalid login credentials/i.test(error.message);
    return { ok: false, error: error?.message ?? "Sin respuesta", credenciales: cred };
  }
  const { data: p, error: e2 } = await sb.from("perfiles").select("*").eq("id", data.user.id).maybeSingle();
  if (e2 || !p || !p.activo) { await sb.auth.signOut(); return { ok: false, error: "La cuenta no tiene un perfil activo", credenciales: true }; }
  fijarBD({ sesion: true });
  await descargarTodo();
  await escucharCambios();
  return { ok: true, usuario: DEFINICIONES[1].deFila(p as Fila) as Usuario };
}

/** Al recargar la página con una sesión abierta: retoma la conexión sin pedir la contraseña. */
export async function reanudarSupabase(): Promise<boolean> {
  const sb = await cliente();
  if (!sb) return false;
  const { data } = await sb.auth.getSession();
  if (!data.session) return false;
  cargarFoto();
  fijarBD({ sesion: true });
  if (enLinea()) {
    await new Promise<void>((r) => { cadena = cadena.then(enviarCambios).catch(() => {}).then(() => r()); });
    await descargarTodo().catch((er) => fijarBD({ error: String(er) }));
  }
  await escucharCambios();
  return true;
}

export async function salirSupabase() {
  const sb = await cliente();
  if (!sb) return;
  await esperarEnvios().catch(() => {});
  if (canal) { await sb.removeChannel(canal); canal = null; }
  await sb.auth.signOut();
  foto = new Map(); guardarFoto();
  fijarBD({ sesion: false, error: undefined });
}

/** Restablece los datos de demostración en la base (solo administrador). */
export async function reiniciarDemoBD(): Promise<string | null> {
  const sb = await cliente();
  if (!sb) return "Supabase no está configurado";
  const { error } = await sb.rpc("reiniciar_demo");
  if (error) return error.message;
  await descargarTodo();
  return null;
}
