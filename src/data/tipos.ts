import type { Rol, EstadoIntentos } from "../domain/seguridad";
import type { Prioridad, EstadoSolicitud } from "../domain/reportes";
import type { TipoMovimiento } from "../domain/inventario";

export interface Usuario { id: string; nombre: string; correo: string; rol: Rol; institucionId?: string; activo: boolean; hash: string }
export interface Institucion { id: string; nombre: string; tipo: string; enlace: { nombre: string; telefono: string }; activa: boolean }
export interface Almacen { id: string; nombre: string; lat: number; lng: number }
export interface Recurso { id: string; nombre: string; categoria: string; unidad: string; almacenId: string; stock: number; minimo: number }
export interface Movimiento { id: string; recursoId: string; tipo: TipoMovimiento; cantidad: number; stockResultante: number; motivo: string; usuario: string; ts: number }
export interface Reporte { id: string; uuid: string; tipo: string; descripcion: string; sector: string; lat: number; lng: number; afectados: number; foto?: string; contacto?: { nombre: string; telefono: string }; origen: "web" | "pwa"; registradoPor: string; creada: number }
export interface Solicitud { id: string; reporteId: string; necesidad: string; prioridad: Prioridad | null; estado: EstadoSolicitud; sector: string; lat: number; lng: number; afectados: number; descripcion: string; creada: number; modificada: number; institucionId?: string; duplicadaDe?: string; posibleDuplicado?: string[] }
export interface LineaOrden { recursoId: string; nombre: string; cantidad: number; unidad: string }
export interface OrdenSalida { id: string; solicitudId: string; institucionId: string; responsable: string; lineas: LineaOrden[]; ts: number; entrega: string; usuario: string }
export interface Tarea { id: string; solicitudId: string; institucionId: string; responsable: string; descripcion: string; limite: number; estado: EstadoSolicitud; evidencia?: string; creada: number; modificada: number }
export interface Historial { id: string; ts: number; usuario: string; accion: string; entidad: string; registro: string; detalle: string; dispositivo: string }
export interface SyncLog { id: string; ts: number; uuid: string; usuario: string; dispositivo: string; resultado: "creado" | "duplicado" | "rechazado"; intento: number; codigo?: string; motivo?: string }
export interface Sismo { id: string; ts: number; magnitud: number; profundidadKm: number; referencia: string; lat: number; lng: number }

export interface Estado {
  version: number;
  usuarios: Usuario[];
  instituciones: Institucion[];
  almacenes: Almacen[];
  recursos: Recurso[];
  movimientos: Movimiento[];
  reportes: Reporte[];
  solicitudes: Solicitud[];
  ordenes: OrdenSalida[];
  tareas: Tarea[];
  historial: Historial[];
  syncLog: SyncLog[];
  sismos: { consultado: number; lista: Sismo[] };
  recibidos: Record<string, string>; // UUID → código creado (idempotencia del servidor)
  intentos: Record<string, EstadoIntentos>;
  ajustes: { altoContraste: boolean; textoGrande: boolean; servidorCaido: boolean };
}
