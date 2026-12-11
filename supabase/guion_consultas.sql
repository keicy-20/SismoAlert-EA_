-- =====================================================================
-- SismoAlert EA · Consultas del video de la Evaluación Final
-- Cada bloque va en su propia pestaña del SQL Editor de Supabase (A, C1 … C8, C5b y C6b).
-- C5b y C6b DEBEN terminar en error: ese error es la evidencia de que la base protege los datos.
-- =====================================================================

-- A. Reinicio de datos (15 minutos antes de grabar; dejar los datos en el escenario inicial)
select public.reiniciar_demo();
select id, estado, institucion_id, round(extract(epoch from limite - now()) / 3600, 1) as horas_restantes
from public.tareas order by id;

-- C1. Reporte registrado desde la web y sus solicitudes (CN-01 · Keicy)
select r.id as reporte, r.tipo, r.sector, r.lat, r.lng, r.afectados, r.registrado_por, r.creada,
       s.id as solicitud, s.necesidad, s.estado
from public.reportes r join public.solicitudes s on s.reporte_id = r.id
where r.creada > now() - interval '15 minutes' and r.origen = 'web'
order by r.creada desc, s.id;

-- C2. Asignación de recursos: orden de salida, stock y kardex (CN-02 · Keicy)
select o.id as orden, o.solicitud_id, l ->> 'nombre' as recurso, (l ->> 'cantidad')::int as cantidad,
       r.stock as stock_actual, m.id as movimiento, m.stock_resultante, o.usuario, o.ts
from public.ordenes_salida o
cross join lateral jsonb_array_elements(o.lineas) l
join public.recursos r on r.id = l ->> 'recursoId'
left join public.movimientos m on m.motivo like '%' || o.id || '%'
where o.ts > now() - interval '15 minutes'
order by o.ts desc;

-- C3. Posibles duplicados: ramas de la regla y caso registrado en la app (CB-01 · Keicy)
select caso, public.es_posible_duplicado('evaluación', -12.0556, -77.0006, now(), necesidad, estado, lat, lng, ts) as resultado
from (values
  ('1. otra necesidad',        'agua',       'pendiente', -12.0556, -77.0006, now()),
  ('2. existente cerrada',     'evaluación', 'cerrada',   -12.0556, -77.0006, now()),
  ('3. hace 3 horas',          'evaluación', 'pendiente', -12.0556, -77.0006, now() - interval '3 hours'),
  ('4. a unos 150 m',          'evaluación', 'pendiente', -12.0542, -77.0006, now()),
  ('5. a 11 m y hace 1 hora',  'evaluación', 'pendiente', -12.0555, -77.0006, now() - interval '1 hour')
) as t(caso, necesidad, estado, lat, lng, ts);
-- y la solicitud que la app marcó como posible duplicado:
select id, necesidad, sector, posible_duplicado, creada from public.solicitudes
where posible_duplicado is not null order by creada desc limit 3;

-- C4. Seguridad por rol con la sesión de Bomberos (RNF-01 · Keicy)
drop table if exists r;
do $$
declare uid uuid; v_tareas text; v_hist int; v_editar int := 0; v_recurso text;
begin
  select id into uid from auth.users where email = 'bomberos@sismoalert.pe';
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select string_agg(id || ' · ' || institucion_id, ', ' order by id) into v_tareas from public.tareas;
  select count(*) into v_hist from public.historial;
  update public.tareas set descripcion = 'cambio indebido' where id = 'T-0002';
  get diagnostics v_editar = row_count;
  begin
    insert into public.recursos (id, nombre, categoria, unidad, almacen_id, stock, minimo)
    values ('REC-999', 'Recurso no autorizado', 'Agua', 'und.', 'ALM-1', 10, 0);
    raise exception 'deshacer';
  exception when others then v_recurso := sqlerrm;
  end;
  reset role;
  create temp table r (n int, verificacion text, resultado text);
  insert into r values
    (1, 'Tareas que ve Bomberos (INS-02)', v_tareas),
    (2, 'Filas del historial visibles', v_hist::text),
    (3, 'Filas modificadas de T-0002 (Salud)', v_editar::text),
    (4, 'Registrar un recurso', v_recurso);
end $$;
select * from r order by n;

-- C5. Reporte sin señal sincronizado desde el celular (CN-03 · Julio)
select r.id, r.uuid, r.tipo, r.sector, r.origen, r.registrado_por, r.creada as tomado_en_el_celular,
       l.resultado, l.dispositivo, l.intento, l.ts as recibido_en_la_base,
       (select count(*) from public.reportes x where x.uuid = r.uuid) as copias_con_ese_uuid
from public.reportes r join public.sync_log l on l.uuid = r.uuid
where r.origen = 'pwa' order by l.ts desc limit 1;
-- C5b. Reenvío del MISMO registro (mismo UUID): la base lo rechaza, nunca hay duplicados
insert into public.reportes (id, uuid, tipo, descripcion, sector, lat, lng, afectados, origen, registrado_por)
select 'REP-REENVIO', uuid, tipo, descripcion, sector, lat, lng, afectados, origen, registrado_por
from public.reportes where origen = 'pwa' order by creada desc limit 1;

-- C6. Cierre con evidencia y bloqueo en la base sin evidencia (CN-04 · Julio)
select t.id, t.estado, t.evidencia, t.modificada, s.id as solicitud, s.estado as estado_solicitud,
       (select h.usuario || ' · ' || h.detalle from public.historial h
         where h.registro = t.solicitud_id and h.accion = 'cambiar estado' order by h.ts desc limit 1) as ultimo_en_historial
from public.tareas t join public.solicitudes s on s.id = t.solicitud_id where t.id = 'T-0001';
-- C6b. La base también lo impide aunque se salte la app (trigger tg_tarea_estado):
update public.tareas set estado = 'atendida', evidencia = null where id = 'T-0002';

-- C7. Máquina de estados: todas las ramas (CB-02 · Julio)
select de, a, evidencia, coalesce(public.transicion_valida(de, a, evidencia), 'VÁLIDA') as resultado
from (values
  ('pendiente',  'asignada',   null),
  ('asignada',   'en proceso', null),
  ('pendiente',  'atendida',   'Se atendió a la familia'),
  ('en proceso', 'atendida',   ''),
  ('en proceso', 'atendida',   '123456789'),
  ('en proceso', 'atendida',   '1234567890'),
  ('cerrada',    'en proceso', null)
) as t(de, a, evidencia);

-- C8. Registros guardados por la prueba de carga (RNF-02 · Julio)
select count(*) as reportes_guardados, min(creada) as primero, max(creada) as ultimo,
       max(creada) - min(creada) as duracion
from public.reportes where id like 'CARGA-%';
