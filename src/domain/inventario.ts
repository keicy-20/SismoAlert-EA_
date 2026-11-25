// HU04 · HU05 · HU06: inventario humanitario y asignación de recursos (RQ05, RQ06, RQ07, RQ20)

export type TipoMovimiento = "ingreso" | "salida" | "ajuste";
export type Nivel = "disponible" | "bajo mínimo" | "crítico";

export interface DatosRecurso { nombre: string; categoria: string; unidad: string; almacen: string; stock: number; minimo: number }

/** HU04: valida un recurso nuevo; `existentes` sirve para evitar nombres repetidos en el mismo almacén. */
export function validarRecurso(r: DatosRecurso, existentes: { nombre: string; almacen: string }[]): string[] {
  const e: string[] = [];
  if (r.nombre.trim().length < 3) e.push("Ingrese el nombre del recurso");
  if (!r.categoria) e.push("Seleccione la categoría");
  if (!r.unidad.trim()) e.push("Indique la unidad de medida");
  if (!r.almacen) e.push("Seleccione el almacén");
  if (!Number.isInteger(r.stock) || r.stock < 0) e.push("El stock inicial debe ser un entero mayor o igual a 0");
  if (!Number.isInteger(r.minimo) || r.minimo < 0) e.push("El stock mínimo debe ser un entero mayor o igual a 0");
  if (existentes.some((x) => x.almacen === r.almacen && x.nombre.trim().toLowerCase() === r.nombre.trim().toLowerCase())) e.push("Ya existe un recurso con ese nombre en el almacén");
  return e;
}

/** HU05: aplica un movimiento y devuelve el nuevo stock. Nunca permite stock negativo. */
export function aplicarMovimiento(stock: number, tipo: TipoMovimiento, cantidad: number): number {
  if (!Number.isInteger(cantidad)) throw new Error("La cantidad debe ser un número entero");
  if (tipo !== "ajuste" && cantidad <= 0) throw new Error("La cantidad debe ser mayor que 0");
  const nuevo = tipo === "ingreso" ? stock + cantidad : tipo === "salida" ? stock - cantidad : stock + cantidad; // ajuste: + o −
  if (nuevo < 0) throw new Error(`Stock insuficiente: disponible ${stock}`);
  return nuevo;
}

/** Nivel respecto al mínimo: crítico < 50 % del mínimo; bajo mínimo < 100 %. */
export function nivelStock(stock: number, minimo: number): Nivel {
  if (minimo <= 0) return "disponible";
  if (stock < minimo * 0.5) return "crítico";
  if (stock < minimo) return "bajo mínimo";
  return "disponible";
}

/** ¿El movimiento cruza el mínimo hacia abajo? (dispara la alerta) */
export function cruzaMinimo(antes: number, despues: number, minimo: number): boolean {
  return antes >= minimo && despues < minimo;
}

export interface LineaAsignacion { recursoId: string; cantidad: number }

/** HU06: valida todas las líneas contra el stock disponible. Devuelve errores por recurso. */
export function validarAsignacion(lineas: LineaAsignacion[], stock: Record<string, { nombre: string; stock: number; unidad: string }>): string[] {
  const e: string[] = [];
  const usadas = lineas.filter((l) => l.cantidad > 0);
  if (!usadas.length) e.push("Indique al menos un recurso con cantidad mayor que 0");
  const total: Record<string, number> = {};
  for (const l of usadas) {
    if (!Number.isInteger(l.cantidad)) { e.push("Las cantidades deben ser números enteros"); continue; }
    total[l.recursoId] = (total[l.recursoId] ?? 0) + l.cantidad;
  }
  for (const [id, cant] of Object.entries(total)) {
    const r = stock[id];
    if (!r) { e.push(`Recurso ${id} no existe`); continue; }
    if (cant > r.stock) e.push(`Stock insuficiente de ${r.nombre}: solicita ${cant} ${r.unidad}, disponible ${r.stock}`);
  }
  return e;
}
