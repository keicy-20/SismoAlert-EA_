// HU13 · Seguridad y control de acceso por roles (RQ01, RQ19)

export type Rol = "admin" | "coordinador" | "almacen" | "institucion" | "campo" | "supervisor" | "consulta";

export const NOMBRE_ROL: Record<Rol, string> = {
  admin: "Administrador del sistema",
  coordinador: "Coordinador(a) de emergencias",
  almacen: "Responsable de almacén",
  institucion: "Representante de institución",
  campo: "Personal de campo (brigadista)",
  supervisor: "Supervisor(a)",
  consulta: "Consulta",
};

/** Módulos que cada rol puede VER. */
export const PERMISOS: Record<Rol, string[]> = {
  admin: ["tablero", "reportes", "inventario", "asignacion", "instituciones", "coordinacion", "mapa", "campo", "historial", "usuarios", "calidad"],
  coordinador: ["tablero", "reportes", "inventario", "asignacion", "instituciones", "coordinacion", "mapa", "historial", "calidad"],
  almacen: ["tablero", "inventario", "asignacion", "mapa", "calidad"],
  institucion: ["coordinacion", "mapa", "calidad"],
  campo: ["campo", "calidad"],
  supervisor: ["tablero", "reportes", "inventario", "coordinacion", "mapa", "historial", "calidad"],
  consulta: ["tablero", "mapa", "calidad"],
};

/** Módulos en los que cada rol puede REGISTRAR o MODIFICAR datos. */
export const EDICION: Record<Rol, string[]> = {
  admin: ["reportes", "inventario", "asignacion", "instituciones", "coordinacion", "campo", "usuarios"],
  coordinador: ["reportes", "asignacion", "coordinacion"],
  almacen: ["inventario"],
  institucion: ["coordinacion"],
  campo: ["campo"],
  supervisor: [],
  consulta: [],
};

export function puedeVer(rol: Rol, modulo: string): boolean {
  return PERMISOS[rol]?.includes(modulo) ?? false;
}

export function puedeEditar(rol: Rol, modulo: string): boolean {
  return EDICION[rol]?.includes(modulo) ?? false;
}

export const MAX_INTENTOS = 5;
export const BLOQUEO_MIN = 15;

export interface EstadoIntentos { fallidos: number; bloqueadoHasta: number | null }

/** Registra un intento de inicio de sesión y bloquea 15 min tras 5 fallos. */
export function registrarIntento(e: EstadoIntentos, exito: boolean, ahora: number): EstadoIntentos {
  if (e.bloqueadoHasta && ahora < e.bloqueadoHasta) return e;
  if (exito) return { fallidos: 0, bloqueadoHasta: null };
  const fallidos = e.fallidos + 1;
  return fallidos >= MAX_INTENTOS ? { fallidos, bloqueadoHasta: ahora + BLOQUEO_MIN * 60000 } : { fallidos, bloqueadoHasta: null };
}

export function estaBloqueado(e: EstadoIntentos, ahora: number): boolean {
  return !!e.bloqueadoHasta && ahora < e.bloqueadoHasta;
}

/** Datos personales visibles según el rol (Ley N.° 29733). */
export function contactoVisible(rol: Rol, c: { nombre: string; telefono: string } | undefined): { nombre: string; telefono: string } | null {
  if (!c) return null;
  if (rol === "consulta" || rol === "institucion") return { nombre: "Reservado", telefono: "Reservado" };
  return c;
}

/** Hash SHA-256 con sal (solo prototipo; en producción: password_hash/bcrypt en el servidor PHP). */
export async function hashClave(clave: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("sismoalert|" + clave));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
