// "API" del prototipo: cada función equivale a un servicio REST del servidor PHP (PA2, Tabla 38).
// Aplica las reglas de negocio del dominio y registra cada operación en el historial (trazabilidad).
import { actualizar, fresco as get, nuevoId } from "./store";
import type { Estado, Reporte, Solicitud, Tarea, Institucion, Recurso } from "./tipos";
import { validarReporte, posiblesDuplicados, prioridadSugerida, type DatosReporte, type Prioridad, type EstadoSolicitud } from "../domain/reportes";
import { aplicarMovimiento, validarRecurso, validarAsignacion, cruzaMinimo, type TipoMovimiento, type LineaAsignacion, type DatosRecurso } from "../domain/inventario";
import { validarTransicion } from "../domain/estados";
import { nuevoUUID } from "../domain/sync";
import type { Rol } from "../domain/seguridad";
import { puedeEditar } from "../domain/seguridad";

export type Resultado<T = string> = { ok: true; valor: T; avisos?: string[] } | { ok: false; errores: string[] };

/** Código único para registros que solo se agregan (historial, bitácora de sincronización):
 *  no depende de cuántas filas ve el usuario, así dos personas nunca generan el mismo código. */
export function codigoUnico(prefijo: string): string {
  return `${prefijo}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

export function historial(e: Estado, usuario: string, accion: string, entidad: string, registro: string, detalle: string, dispositivo = "web") {
  e.historial.unshift({ id: codigoUnico("H"), ts: Date.now(), usuario, accion, entidad, registro, detalle, dispositivo });
}

function permiso(rol: Rol, modulo: string): string[] {
  return puedeEditar(rol, modulo) ? [] : ["Acceso denegado (403): su rol no puede realizar esta operación"];
}

/** Crea un reporte y sus solicitudes (una por necesidad). Usado por la web y por la sincronización. */
export function crearReporte(e: Estado, d: DatosReporte & { uuid?: string; contacto?: { nombre: string; telefono: string }; foto?: string; creada?: number }, usuario: string, origen: "web" | "pwa", dispositivo = "web"): Resultado<{ reporte: Reporte; solicitudes: Solicitud[]; duplicados: string[] }> {
  const errores = validarReporte(d);
  if (errores.length) return { ok: false, errores };
  const creada = d.creada ?? Date.now();
  const reporte: Reporte = { id: nuevoId("REP", e.reportes), uuid: d.uuid ?? nuevoUUID(), tipo: d.tipo, descripcion: d.descripcion.trim(), sector: d.sector, lat: d.lat!, lng: d.lng!, afectados: d.afectados, foto: d.foto, contacto: d.contacto, origen, registradoPor: usuario, creada };
  e.reportes.unshift(reporte);
  historial(e, usuario, "registrar reporte", "reporte", reporte.id, `${reporte.tipo} · ${reporte.sector}`, dispositivo);
  const solicitudes: Solicitud[] = []; const duplicados: string[] = [];
  for (const nec of d.necesidades) {
    const dup = posiblesDuplicados({ necesidad: nec, lat: reporte.lat, lng: reporte.lng, creada }, e.solicitudes);
    const s: Solicitud = { id: nuevoId("SOL", e.solicitudes), reporteId: reporte.id, necesidad: nec, prioridad: null, estado: "pendiente", sector: reporte.sector, lat: reporte.lat, lng: reporte.lng, afectados: reporte.afectados, descripcion: reporte.descripcion, creada, modificada: creada, posibleDuplicado: dup.length ? dup.map((x) => x.id) : undefined };
    e.solicitudes.unshift(s); solicitudes.push(s);
    if (dup.length) duplicados.push(`${s.id}: posible duplicado de ${dup.map((x) => x.id).join(", ")}`);
    historial(e, usuario, "crear solicitud", "solicitud", s.id, `${nec} desde ${reporte.id}${dup.length ? " · posible duplicado" : ""}`, dispositivo);
  }
  return { ok: true, valor: { reporte, solicitudes, duplicados }, avisos: duplicados };
}

export function registrarReporte(d: DatosReporte & { contacto?: { nombre: string; telefono: string }; foto?: string }, usuario: string, rol: Rol): Resultado<{ reporte: Reporte; solicitudes: Solicitud[]; duplicados: string[] }> {
  const p = permiso(rol, rol === "campo" ? "campo" : "reportes"); if (p.length) return { ok: false, errores: p };
  let r = { ok: false, errores: [] } as Resultado<{ reporte: Reporte; solicitudes: Solicitud[]; duplicados: string[] }>;
  actualizar((e) => { r = crearReporte(e, d, usuario, "web"); });
  return r;
}

export function sugerencia(s: Solicitud): Prioridad { return prioridadSugerida(s.necesidad, s.afectados); }

export function clasificar(id: string, necesidad: string, prioridad: Prioridad, usuario: string, rol: Rol): Resultado {
  const p = permiso(rol, "reportes"); if (p.length) return { ok: false, errores: p };
  actualizar((e) => { const s = e.solicitudes.find((x) => x.id === id)!; s.necesidad = necesidad; s.prioridad = prioridad; s.modificada = Date.now(); historial(e, usuario, "clasificar solicitud", "solicitud", id, `${necesidad} · prioridad ${prioridad}`); });
  return { ok: true, valor: id };
}

export function resolverDuplicado(id: string, original: string | null, usuario: string, rol: Rol): Resultado {
  const p = permiso(rol, "reportes"); if (p.length) return { ok: false, errores: p };
  actualizar((e) => {
    const s = e.solicitudes.find((x) => x.id === id)!;
    s.posibleDuplicado = undefined;
    if (original) { s.duplicadaDe = original; s.estado = "cerrada"; historial(e, usuario, "vincular duplicado", "solicitud", id, `Duplicada de ${original}; se cierra`); }
    else historial(e, usuario, "confirmar solicitud nueva", "solicitud", id, "No es duplicado");
  });
  return { ok: true, valor: id };
}

export function registrarRecurso(d: DatosRecurso, usuario: string, rol: Rol): Resultado {
  const p = permiso(rol, "inventario"); if (p.length) return { ok: false, errores: p };
  const e0 = get();
  const errores = validarRecurso(d, e0.recursos.map((r) => ({ nombre: r.nombre, almacen: r.almacenId })));
  if (errores.length) return { ok: false, errores };
  let id = "";
  actualizar((e) => {
    id = nuevoId("REC", e.recursos, 3);
    const r: Recurso = { id, nombre: d.nombre.trim(), categoria: d.categoria, unidad: d.unidad.trim(), almacenId: d.almacen, stock: d.stock, minimo: d.minimo };
    e.recursos.push(r);
    e.movimientos.unshift({ id: nuevoId("MOV", e.movimientos), recursoId: id, tipo: "ingreso", cantidad: d.stock, stockResultante: d.stock, motivo: "Stock inicial", usuario, ts: Date.now() });
    historial(e, usuario, "registrar recurso", "recurso", id, `${r.nombre} (${d.stock} ${r.unidad})`);
  });
  return { ok: true, valor: id };
}

export function movimiento(recursoId: string, tipo: TipoMovimiento, cantidad: number, motivo: string, usuario: string, rol: Rol): Resultado<{ stock: number; alerta: boolean }> {
  const p = permiso(rol, "inventario"); if (p.length) return { ok: false, errores: p };
  if (motivo.trim().length < 3) return { ok: false, errores: ["Indique el motivo del movimiento"] };
  const r0 = get().recursos.find((x) => x.id === recursoId);
  if (!r0) return { ok: false, errores: ["Recurso no encontrado"] };
  let nuevo: number;
  try { nuevo = aplicarMovimiento(r0.stock, tipo, cantidad); } catch (er) { return { ok: false, errores: [(er as Error).message] }; }
  const alerta = cruzaMinimo(r0.stock, nuevo, r0.minimo) || (nuevo < r0.minimo && tipo === "salida");
  actualizar((e) => {
    const r = e.recursos.find((x) => x.id === recursoId)!; r.stock = nuevo;
    e.movimientos.unshift({ id: nuevoId("MOV", e.movimientos), recursoId, tipo, cantidad, stockResultante: nuevo, motivo: motivo.trim(), usuario, ts: Date.now() });
    historial(e, usuario, `movimiento (${tipo})`, "recurso", recursoId, `${cantidad} · stock ${nuevo}${alerta ? " · ALERTA stock mínimo" : ""}`);
  });
  return { ok: true, valor: { stock: nuevo, alerta } };
}

export function asignar(solicitudId: string, lineas: LineaAsignacion[], institucionId: string, responsable: string, entrega: string, usuario: string, rol: Rol): Resultado<string> {
  const p = permiso(rol, "asignacion"); if (p.length) return { ok: false, errores: p };
  const e0 = get();
  const stock = Object.fromEntries(e0.recursos.map((r) => [r.id, { nombre: r.nombre, stock: r.stock, unidad: r.unidad }]));
  const errores = validarAsignacion(lineas, stock);
  if (!institucionId) errores.push("Seleccione la institución responsable del despacho");
  const s0 = e0.solicitudes.find((x) => x.id === solicitudId);
  if (!s0) errores.push("Solicitud no encontrada");
  else if (s0.estado === "cerrada" || s0.estado === "atendida") errores.push("La solicitud ya fue atendida o cerrada");
  if (errores.length) return { ok: false, errores };
  let os = "";
  // Transacción: se valida y descuenta todo, o nada (equivale a BEGIN…COMMIT con bloqueo de fila)
  actualizar((e) => {
    os = nuevoId("OS", e.ordenes);
    const usadas = lineas.filter((l) => l.cantidad > 0);
    const lineasOS = usadas.map((l) => { const r = e.recursos.find((x) => x.id === l.recursoId)!; r.stock = aplicarMovimiento(r.stock, "salida", l.cantidad);
      e.movimientos.unshift({ id: nuevoId("MOV", e.movimientos), recursoId: r.id, tipo: "salida", cantidad: l.cantidad, stockResultante: r.stock, motivo: `Despacho a ${solicitudId} (${os})`, usuario, ts: Date.now() });
      return { recursoId: r.id, nombre: r.nombre, cantidad: l.cantidad, unidad: r.unidad }; });
    e.ordenes.unshift({ id: os, solicitudId, institucionId, responsable, lineas: lineasOS, ts: Date.now(), entrega, usuario });
    const s = e.solicitudes.find((x) => x.id === solicitudId)!;
    s.institucionId = institucionId; s.modificada = Date.now();
    if (s.estado === "pendiente") s.estado = "asignada";
    historial(e, usuario, "asignar recursos", "solicitud", solicitudId, `${os}: ${lineasOS.map((l) => `${l.cantidad} ${l.unidad} ${l.nombre}`).join(", ")}`);
  });
  return { ok: true, valor: os };
}

export function guardarInstitucion(d: { id?: string; nombre: string; tipo: string; enlace: string; telefono: string; activa: boolean }, usuario: string, rol: Rol): Resultado {
  const p = permiso(rol, "instituciones"); if (p.length) return { ok: false, errores: p };
  const errores: string[] = [];
  if (d.nombre.trim().length < 3) errores.push("Ingrese el nombre de la institución");
  if (!d.tipo) errores.push("Seleccione el tipo de institución");
  if (d.enlace.trim().length < 3) errores.push("Ingrese el responsable de enlace");
  if (!/^[0-9 ()+\-a-z.]{3,}$/i.test(d.telefono.trim())) errores.push("Ingrese un teléfono de contacto válido");
  if (get().instituciones.some((i) => i.id !== d.id && i.nombre.trim().toLowerCase() === d.nombre.trim().toLowerCase())) errores.push("Ya existe una institución con ese nombre");
  if (errores.length) return { ok: false, errores };
  let id = d.id ?? "";
  actualizar((e) => {
    if (d.id) { const i = e.instituciones.find((x) => x.id === d.id)!; Object.assign(i, { nombre: d.nombre.trim(), tipo: d.tipo, enlace: { nombre: d.enlace.trim(), telefono: d.telefono.trim() }, activa: d.activa }); historial(e, usuario, "editar institución", "institucion", d.id, `${d.nombre} · ${d.activa ? "activa" : "inactiva"}`); }
    else { id = nuevoId("INS", e.instituciones, 2); const i: Institucion = { id, nombre: d.nombre.trim(), tipo: d.tipo, enlace: { nombre: d.enlace.trim(), telefono: d.telefono.trim() }, activa: d.activa }; e.instituciones.push(i); historial(e, usuario, "registrar institución", "institucion", id, i.nombre); }
  });
  return { ok: true, valor: id };
}

export function crearTarea(d: { solicitudId: string; institucionId: string; responsable: string; descripcion: string; limite: number }, usuario: string, rol: Rol): Resultado {
  const p = permiso(rol, "coordinacion"); if (p.length || rol === "institucion") return { ok: false, errores: p.length ? p : ["Acceso denegado (403): solo el coordinador asigna tareas"] };
  const e0 = get(); const errores: string[] = [];
  const s = e0.solicitudes.find((x) => x.id === d.solicitudId);
  if (!s) errores.push("Seleccione la solicitud");
  if (!d.institucionId) errores.push("Seleccione la institución");
  if (!d.responsable) errores.push("Seleccione el responsable");
  if (d.descripcion.trim().length < 5) errores.push("Describa la tarea");
  if (!d.limite || Number.isNaN(d.limite)) errores.push("Indique la fecha límite");
  else if (d.limite <= Date.now()) errores.push("La fecha límite debe ser posterior a la fecha actual");
  const activa = e0.tareas.find((t) => t.solicitudId === d.solicitudId && t.estado !== "atendida" && t.estado !== "cerrada");
  if (activa) errores.push(`La solicitud ya tiene la tarea ${activa.id} activa`);
  if (s && !s.prioridad) errores.push("Clasifique la solicitud antes de asignar una tarea");
  if (errores.length) return { ok: false, errores };
  let id = "";
  actualizar((e) => {
    id = nuevoId("T", e.tareas);
    const t: Tarea = { id, solicitudId: d.solicitudId, institucionId: d.institucionId, responsable: d.responsable, descripcion: d.descripcion.trim(), limite: d.limite, estado: "asignada", creada: Date.now(), modificada: Date.now() };
    e.tareas.unshift(t);
    const sol = e.solicitudes.find((x) => x.id === d.solicitudId)!;
    sol.institucionId = d.institucionId; if (sol.estado === "pendiente") sol.estado = "asignada"; sol.modificada = Date.now();
    historial(e, usuario, "asignar tarea", "solicitud", d.solicitudId, `${id} a ${d.institucionId} (${d.responsable})`);
  });
  return { ok: true, valor: id };
}

export function cambiarEstado(tareaId: string, a: EstadoSolicitud, evidencia: string, usuario: string, rol: Rol, institucionId?: string, dispositivo = "web", modificado?: number): Resultado {
  if (!puedeEditar(rol, "coordinacion") && !puedeEditar(rol, "campo")) return { ok: false, errores: ["Acceso denegado (403)"] };
  const t0 = get().tareas.find((x) => x.id === tareaId);
  if (!t0) return { ok: false, errores: ["Tarea no encontrada"] };
  if (rol === "institucion" && institucionId && t0.institucionId !== institucionId) return { ok: false, errores: ["Acceso denegado (403): la tarea pertenece a otra institución"] };
  if (modificado !== undefined && t0.modificada > modificado) return { ok: false, errores: ["Conflicto: el servidor tiene un cambio más reciente; se conserva y se registra en el historial"] };
  const errores = validarTransicion(t0.estado, a, evidencia);
  if (errores.length) return { ok: false, errores };
  actualizar((e) => {
    const t = e.tareas.find((x) => x.id === tareaId)!; const de = t.estado;
    t.estado = a; t.modificada = Date.now(); if (evidencia.trim()) t.evidencia = evidencia.trim();
    const s = e.solicitudes.find((x) => x.id === t.solicitudId); if (s) { s.estado = a; s.modificada = Date.now(); }
    historial(e, usuario, "cambiar estado", "solicitud", t.solicitudId, `${t.id}: ${de} → ${a}${evidencia.trim() ? ` · evidencia: ${evidencia.trim()}` : ""}`, dispositivo);
  });
  return { ok: true, valor: tareaId };
}

export function cambiarUsuario(id: string, cambios: { activo?: boolean; rol?: Rol }, usuario: string, rol: Rol): Resultado {
  if (rol !== "admin") return { ok: false, errores: ["Acceso denegado (403)"] };
  actualizar((e) => { const u = e.usuarios.find((x) => x.id === id)!; Object.assign(u, cambios); if (cambios.activo) delete e.intentos[u.correo]; historial(e, usuario, "editar usuario", "usuario", u.correo, JSON.stringify(cambios)); });
  return { ok: true, valor: id };
}
