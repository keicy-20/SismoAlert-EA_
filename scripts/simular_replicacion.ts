// Verificación de la conexión con Supabase SIN servidor: ejecuta operaciones reales de la app
// (mismo código de src/data/api.ts) y genera el SQL que enviaría cada usuario a la base,
// fila por fila, igual que enviarCambios() en src/data/supabase.ts. Ese SQL se ejecuta luego en un
// PostgreSQL con las mismas políticas RLS para comprobar que la base acepta lo que la app envía.
// Uso: npx tsx scripts/simular_replicacion.ts > /tmp/replica.sql
import { semilla } from "../src/data/semilla";
import { reemplazar, get } from "../src/data/store";
import { DEFINICIONES, huella } from "../src/data/supabase";
import { registrarReporte, asignar, crearTarea, cambiarEstado, clasificar, movimiento } from "../src/data/api";

reemplazar(semilla());
const usuarioUid = (correo: string) => `(select id from auth.users where email = '${correo}')`;
let foto = new Map(DEFINICIONES.map((d) => [d.tabla, new Map((get()[d.col] as unknown[]).map((o) => [String(d.aFila(o as never)[d.clave]), huella(d, o)]))]));
const lit = (o: unknown) => `$j$${JSON.stringify(o)}$j$`;
const salida: string[] = [];

function enviar(correo: string, titulo: string) {
  salida.push(`-- ${titulo} (sesión de ${correo})`);
  salida.push(`do $$ declare n int; begin\n  perform set_config('request.jwt.claims', json_build_object('sub', ${usuarioUid(correo)}, 'role', 'authenticated')::text, true);\n  set local role authenticated;`);
  for (const d of DEFINICIONES) {
    const snap = foto.get(d.tabla)!;
    for (const o of get()[d.col] as unknown[]) {
      const f = d.aFila(o as never); const k = String(f[d.clave]); const j = JSON.stringify(f); const antes = snap.get(k);
      if (antes === undefined && d.inserta) {
        salida.push(`  insert into public.${d.tabla} select * from json_populate_record(null::public.${d.tabla}, ${lit(f)});\n  raise notice '${titulo}: INSERT ${d.tabla} ${k} OK';`);
      } else if (antes !== undefined && antes !== j) {
        const cols = Object.keys(f).filter((c) => c !== d.clave);
        salida.push(`  update public.${d.tabla} x set ${cols.map((c) => `${c} = r.${c}`).join(", ")} from json_populate_record(null::public.${d.tabla}, ${lit(f)}) r where x.${d.clave} = r.${d.clave};\n  get diagnostics n = row_count; if n <> 1 then raise exception '${titulo}: UPDATE ${d.tabla} ${k} afectó % filas', n; end if;\n  raise notice '${titulo}: UPDATE ${d.tabla} ${k} OK';`);
      }
    }
  }
  salida.push(`  reset role;\nend $$;`);
  foto = new Map(DEFINICIONES.map((d) => [d.tabla, new Map((get()[d.col] as unknown[]).map((o) => [String(d.aFila(o as never)[d.clave]), huella(d, o)]))]));
}

const ok = (r: { ok: boolean; errores?: string[] }, que: string) => { if (!r.ok) throw new Error(`${que}: ${(r as { errores: string[] }).errores.join("; ")}`); };

// 1. Coordinadora registra un reporte web (HU01)
ok(registrarReporte({ tipo: "Colapso de vivienda", descripcion: "Vivienda colapsada en Jr. Los Incas, dos personas atrapadas", sector: "Catalina Huanca", lat: -12.0512, lng: -76.9915, afectados: 2, necesidades: ["rescate", "salud"], contacto: { nombre: "Rosa Huamán", telefono: "987 145 220" } }, "coordinador@sismoalert.pe", "coordinador"), "reporte");
enviar("coordinador@sismoalert.pe", "CN-01 registrar reporte");
// 2. Clasifica y asigna recursos (HU02, HU06)
ok(clasificar("SOL-0002", "agua", "alta", "coordinador@sismoalert.pe", "coordinador"), "clasificar");
ok(asignar("SOL-0002", [{ recursoId: "REC-001", cantidad: 100 }], "INS-01", "Luis Huamán", "Hoy, en el día", "coordinador@sismoalert.pe", "coordinador"), "asignar");
enviar("coordinador@sismoalert.pe", "CN-02 asignar recursos");
// 3. Crea una tarea para Bomberos (HU08)
ok(crearTarea({ solicitudId: "SOL-0002", institucionId: "INS-02", responsable: "bomberos@sismoalert.pe", descripcion: "Instalar tanque de agua temporal", limite: Date.now() + 3 * 3600000 }, "coordinador@sismoalert.pe", "coordinador"), "tarea");
enviar("coordinador@sismoalert.pe", "crear tarea");
// 4. Bomberos actualiza SU tarea con evidencia (HU09)
const t = get().tareas.find((x) => x.solicitudId === "SOL-0002")!;
ok(cambiarEstado(t.id, "en proceso", "", "bomberos@sismoalert.pe", "institucion", "INS-02"), "en proceso");
enviar("bomberos@sismoalert.pe", "CN-04 en proceso");
ok(cambiarEstado(t.id, "atendida", "Tanque instalado y llenado, acta firmada por la junta vecinal", "bomberos@sismoalert.pe", "institucion", "INS-02"), "atendida");
enviar("bomberos@sismoalert.pe", "CN-04 atendida con evidencia");
// 5. Almacén registra un ingreso (HU05)
ok(movimiento("REC-005", "ingreso", 20, "Donación de carpas", "almacen@sismoalert.pe", "almacen"), "movimiento");
enviar("almacen@sismoalert.pe", "ingreso de almacén");
console.log(salida.join("\n"));
