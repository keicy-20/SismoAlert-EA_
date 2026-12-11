// Genera supabase/seed.sql a partir de los MISMOS datos de demostración de src/data/semilla.ts.
// Uso: npx tsx scripts/generar_seed.ts
// Las fechas se guardan relativas al momento de ejecución (now() - intervalo), igual que en la app.
import fs from "node:fs";
import { semilla, CLAVE_DEMO } from "../src/data/semilla";

const e = semilla();
const ahora = Date.now();
const q = (v: unknown): string => {
  if (v === null || v === undefined) return "null";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  return `'${String(v).replace(/'/g, "''")}'`;
};
const ts = (ms: number) => {
  const s = Math.round((ahora - ms) / 1000);
  return s >= 0 ? `now() - interval '${s} seconds'` : `now() + interval '${-s} seconds'`;
};
const js = (o: unknown) => (o === undefined || o === null ? "null" : `${q(JSON.stringify(o))}::jsonb`);
const arr = (a?: string[]) => (a && a.length ? `array[${a.map(q).join(",")}]` : "null");
const ins = (tabla: string, cols: string[], filas: string[][]) =>
  `  insert into public.${tabla} (${cols.join(", ")}) values\n${filas.map((f) => `    (${f.join(", ")})`).join(",\n")};\n`;

let cuerpo = "";
cuerpo += ins("almacenes", ["id", "nombre", "lat", "lng"], e.almacenes.map((a) => [q(a.id), q(a.nombre), q(a.lat), q(a.lng)]));
cuerpo += ins("recursos", ["id", "nombre", "categoria", "unidad", "almacen_id", "stock", "minimo"], e.recursos.map((r) => [q(r.id), q(r.nombre), q(r.categoria), q(r.unidad), q(r.almacenId), q(r.stock), q(r.minimo)]));
cuerpo += ins("movimientos", ["id", "recurso_id", "tipo", "cantidad", "stock_resultante", "motivo", "usuario", "ts"], e.movimientos.map((m) => [q(m.id), q(m.recursoId), q(m.tipo), q(m.cantidad), q(m.stockResultante), q(m.motivo), q(m.usuario), ts(m.ts)]));
cuerpo += ins("reportes", ["id", "uuid", "tipo", "descripcion", "sector", "lat", "lng", "afectados", "foto", "contacto", "origen", "registrado_por", "creada"], e.reportes.map((r) => [q(r.id), q(r.uuid), q(r.tipo), q(r.descripcion), q(r.sector), q(r.lat), q(r.lng), q(r.afectados), q(r.foto), js(r.contacto), q(r.origen), q(r.registradoPor), ts(r.creada)]));
cuerpo += ins("solicitudes", ["id", "reporte_id", "necesidad", "prioridad", "estado", "sector", "lat", "lng", "afectados", "descripcion", "creada", "modificada", "institucion_id", "duplicada_de", "posible_duplicado"], e.solicitudes.map((s) => [q(s.id), q(s.reporteId), q(s.necesidad), q(s.prioridad), q(s.estado), q(s.sector), q(s.lat), q(s.lng), q(s.afectados), q(s.descripcion), ts(s.creada), ts(s.modificada), q(s.institucionId), q(s.duplicadaDe), arr(s.posibleDuplicado)]));
cuerpo += ins("ordenes_salida", ["id", "solicitud_id", "institucion_id", "responsable", "lineas", "ts", "entrega", "usuario"], e.ordenes.map((o) => [q(o.id), q(o.solicitudId), q(o.institucionId), q(o.responsable), js(o.lineas), ts(o.ts), q(o.entrega), q(o.usuario)]));
cuerpo += ins("tareas", ["id", "solicitud_id", "institucion_id", "responsable", "descripcion", "limite", "estado", "evidencia", "creada", "modificada"], e.tareas.map((t) => [q(t.id), q(t.solicitudId), q(t.institucionId), q(t.responsable), q(t.descripcion), ts(t.limite), q(t.estado), q(t.evidencia), ts(t.creada), ts(t.modificada)]));
cuerpo += ins("historial", ["id", "ts", "usuario", "accion", "entidad", "registro", "detalle", "dispositivo"], e.historial.map((h) => [q(h.id), ts(h.ts), q(h.usuario), q(h.accion), q(h.entidad), q(h.registro), q(h.detalle), q(h.dispositivo)]));
cuerpo += ins("sync_log", ["id", "ts", "uuid", "usuario", "dispositivo", "resultado", "intento", "codigo", "motivo"], e.syncLog.map((s) => [q(s.id), ts(s.ts), q(s.uuid), q(s.usuario), q(s.dispositivo), q(s.resultado), q(s.intento), q(s.codigo), q(s.motivo)]));

const instituciones = ins("instituciones", ["id", "nombre", "tipo", "enlace_nombre", "enlace_telefono", "activa"], e.instituciones.map((i) => [q(i.id), q(i.nombre), q(i.tipo), q(i.enlace.nombre), q(i.enlace.telefono), q(i.activa)]))
  .replace(/;\n$/, "\n  on conflict (id) do update set nombre = excluded.nombre, tipo = excluded.tipo, enlace_nombre = excluded.enlace_nombre, enlace_telefono = excluded.enlace_telefono, activa = excluded.activa;\n");

const usuarios = e.usuarios.map((u, i) => {
  const id = `00000000-0000-4000-a000-${String(i + 1).padStart(12, "0")}`;
  return { ...u, uid: id };
});

const sql = `-- =====================================================================
-- SismoAlert EA · Usuarios y datos de demostración (generado por scripts/generar_seed.ts)
-- Ejecutar en Supabase → SQL Editor DESPUÉS de la migración. Se puede volver a ejecutar.
-- Contraseña de todas las cuentas: ${CLAVE_DEMO}
-- =====================================================================

-- 1. Instituciones
${instituciones}
-- 2. Cuentas de Supabase Auth (correo confirmado) y perfiles con su rol
do $$
declare u record;
begin
  for u in select * from (values
${usuarios.map((u) => `    (${q(u.uid)}::uuid, ${q(u.correo)}, ${q(u.id)}, ${q(u.nombre)}, ${q(u.rol)}, ${q(u.institucionId)}, ${q(u.activo)})`).join(",\n")}
  ) as t(uid, correo, codigo, nombre, rol, institucion, activo) loop
    if not exists (select 1 from auth.users where email = u.correo) then
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, email_change, email_change_token_new, recovery_token)
      values ('00000000-0000-0000-0000-000000000000', u.uid, 'authenticated', 'authenticated', u.correo,
        extensions.crypt(${q(CLAVE_DEMO)}, extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}', jsonb_build_object('nombre', u.nombre), now(), now(), '', '', '', '');
      insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), u.uid, u.uid::text, jsonb_build_object('sub', u.uid::text, 'email', u.correo, 'email_verified', true), 'email', now(), now(), now());
    end if;
    insert into public.perfiles (id, codigo, nombre, correo, rol, institucion_id, activo)
    select id, u.codigo, u.nombre, u.correo, u.rol, u.institucion, u.activo from auth.users where email = u.correo
    on conflict (correo) do update set codigo = excluded.codigo, nombre = excluded.nombre, rol = excluded.rol,
      institucion_id = excluded.institucion_id, activo = excluded.activo;
  end loop;
end $$;

-- 3. Función que restablece los datos de operación (la usa el botón «Restablecer datos» del administrador
--    y la consulta A del guion). Borra lo registrado en las pruebas y vuelve al escenario inicial.
create or replace function public.reiniciar_demo() returns text
language plpgsql security definer set search_path = public as $fn$
begin
  if auth.uid() is not null and coalesce(public.mi_rol(), '') <> 'admin' then
    raise exception 'Solo el administrador puede restablecer los datos' using errcode = '42501';
  end if;
  delete from public.sync_log; delete from public.historial; delete from public.tareas;
  delete from public.ordenes_salida; delete from public.movimientos;
  update public.solicitudes set duplicada_de = null; delete from public.solicitudes;
  delete from public.reportes; delete from public.recursos; delete from public.almacenes;
${cuerpo}  return 'Datos de demostración restablecidos';
end $fn$;
revoke all on function public.reiniciar_demo() from public, anon;
grant execute on function public.reiniciar_demo() to authenticated;

select public.reiniciar_demo();
`;

fs.mkdirSync("supabase", { recursive: true });
fs.writeFileSync("supabase/seed.sql", sql);
console.log("supabase/seed.sql generado:", e.reportes.length, "reportes,", e.solicitudes.length, "solicitudes,", usuarios.length, "usuarios");
