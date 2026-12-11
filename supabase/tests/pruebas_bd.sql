-- =====================================================================
-- SismoAlert EA · Pruebas automáticas de la base de datos (caja blanca y RNF de seguridad)
-- Se ejecutan dentro de una transacción que se DESHACE al final: no cambian datos.
-- Supabase → SQL Editor → pegar todo → Run. Resultado: una fila por prueba con OK o FALLA.
-- (Si el editor muestra «Run without RLS», elija ejecutar: es normal en consultas de prueba.)
-- =====================================================================
begin;
create temp table resultado (n serial, grupo text, prueba text, esperado text, obtenido text, estado text) on commit drop;
grant all on resultado to authenticated, anon;
grant usage, select on sequence resultado_n_seq to authenticated, anon;

create or replace function pg_temp.verifica(g text, p text, esperado text, obtenido text) returns void language sql as $$
  insert into resultado (grupo, prueba, esperado, obtenido, estado)
  values (g, p, esperado, coalesce(obtenido, 'NULL'), case when coalesce(obtenido, 'NULL') like esperado then 'OK' else 'FALLA' end);
$$;
grant execute on function pg_temp.verifica(text, text, text, text) to authenticated, anon;

-- ---------------- CB-02 · Máquina de estados (todas las ramas de transicion_valida) ----------------
do $$ begin
perform pg_temp.verifica('CB-02 estados', 'pendiente → asignada', 'NULL', public.transicion_valida('pendiente','asignada', null));
perform pg_temp.verifica('CB-02 estados', 'asignada → en proceso', 'NULL', public.transicion_valida('asignada','en proceso', null));
perform pg_temp.verifica('CB-02 estados', 'pendiente → atendida (salto no permitido)', 'Transición no permitida%', public.transicion_valida('pendiente','atendida', 'Se atendió a la familia'));
perform pg_temp.verifica('CB-02 estados', 'en proceso → atendida sin evidencia', 'Para marcar como atendida%', public.transicion_valida('en proceso','atendida', ''));
perform pg_temp.verifica('CB-02 estados', 'en proceso → atendida con evidencia corta (9 caracteres)', 'Para marcar como atendida%', public.transicion_valida('en proceso','atendida', '123456789'));
perform pg_temp.verifica('CB-02 estados', 'en proceso → atendida con evidencia de 10 caracteres', 'NULL', public.transicion_valida('en proceso','atendida', '1234567890'));
perform pg_temp.verifica('CB-02 estados', 'cerrada → en proceso (estado final)', 'Transición no permitida%', public.transicion_valida('cerrada','en proceso', null));

end $$;

-- ---------------- CB-01 · Posibles duplicados (todas las ramas de es_posible_duplicado) ----------------
do $$ begin
perform pg_temp.verifica('CB-01 duplicados', 'otra necesidad', 'no: otra necesidad',
  public.es_posible_duplicado('agua', -12.0512, -76.9915, now(), 'rescate', 'pendiente', -12.0512, -76.9915, now()));
perform pg_temp.verifica('CB-01 duplicados', 'existente cerrada', 'no: la existente está cerrada',
  public.es_posible_duplicado('agua', -12.0512, -76.9915, now(), 'agua', 'cerrada', -12.0512, -76.9915, now()));
perform pg_temp.verifica('CB-01 duplicados', 'hace 3 h (fuera de ventana)', 'no: fuera de la ventana de 2 h',
  public.es_posible_duplicado('agua', -12.0512, -76.9915, now(), 'agua', 'pendiente', -12.0512, -76.9915, now() - interval '3 hours'));
perform pg_temp.verifica('CB-01 duplicados', 'a 150 m', 'no: a más de 100 m',
  public.es_posible_duplicado('agua', -12.0512, -76.9915, now(), 'agua', 'pendiente', -12.0498, -76.9915, now()));
perform pg_temp.verifica('CB-01 duplicados', 'a 60 m y hace 1 h', 'sí: posible duplicado',
  public.es_posible_duplicado('agua', -12.0512, -76.9915, now(), 'agua', 'pendiente', -12.05066, -76.9915, now() - interval '1 hour'));
perform pg_temp.verifica('CB-01 duplicados', 'distancia 0,0001° de latitud ≈ 11 m', '11', round(public.distancia_m(-12.0512, -76.9915, -12.0511, -76.9915))::text);
end $$;

-- ---------------- Reglas que garantiza la base aunque falle el front-end ----------------
do $$ declare m text; begin
  begin update public.recursos set stock = -1 where id = 'REC-005'; m := 'aceptado';
  exception when others then m := sqlerrm; end;
  perform pg_temp.verifica('Integridad', 'stock negativo en REC-005', '%ck_recurso_stock%', m);

  begin update public.tareas set estado = 'atendida', evidencia = null where id = 'T-0002'; m := 'aceptado';
  exception when others then m := sqlerrm; end;
  perform pg_temp.verifica('Integridad', 'T-0002 a «atendida» sin evidencia (trigger)', 'Para marcar como atendida%', m);

  begin insert into public.reportes (id, uuid, tipo, descripcion, sector, lat, lng, afectados, origen, registrado_por)
        select 'REP-9001', uuid, 'Heridos', 'Reenvío del mismo registro del celular', sector, lat, lng, 1, 'pwa', 'campo@sismoalert.pe' from public.reportes where id = 'REP-0001';
        m := 'aceptado';
  exception when others then m := sqlerrm; end;
  perform pg_temp.verifica('Integridad', 'reenvío con el mismo UUID (idempotencia)', '%reportes_uuid_key%', m);

  begin insert into public.reportes (id, uuid, tipo, descripcion, sector, lat, lng, afectados, origen, registrado_por)
        values ('REP-9002', gen_random_uuid(), 'Heridos', 'Ubicación en otro distrito', 'San Pedro', -12.1, -77.05, 1, 'web', 'coordinador@sismoalert.pe');
        m := 'aceptado';
  exception when others then m := sqlerrm; end;
  perform pg_temp.verifica('Integridad', 'reporte fuera de El Agustino', '%ck_reporte_distrito%', m);

  begin insert into public.tareas (id, solicitud_id, institucion_id, responsable, descripcion, limite)
        values ('T-9001', 'SOL-0001', 'INS-03', 'salud@sismoalert.pe', 'Segunda tarea activa', now() + interval '2 hours');
        m := 'aceptado';
  exception when others then m := sqlerrm; end;
  perform pg_temp.verifica('Integridad', 'segunda tarea activa para SOL-0001', '%ux_tarea_activa%', m);
end $$;

-- ---------------- RNF-01 · Seguridad por rol (Row Level Security) ----------------
do $$
declare uid uuid; v text; n int; m text;
begin
  -- Sesión de Bomberos (institución INS-02)
  select id into uid from auth.users where email = 'bomberos@sismoalert.pe';
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select string_agg(id || ' · ' || institucion_id, ', ' order by id) into v from public.tareas;
  perform pg_temp.verifica('RNF-01 seguridad', 'Bomberos: tareas visibles', 'T-0001 · INS-02', v);
  update public.tareas set descripcion = 'cambio indebido' where id = 'T-0002'; get diagnostics n = row_count;
  perform pg_temp.verifica('RNF-01 seguridad', 'Bomberos: editar tarea de Salud (T-0002)', '0', n::text);
  begin insert into public.recursos (id, nombre, categoria, unidad, almacen_id, stock, minimo) values ('REC-999', 'Prueba', 'Agua', 'und.', 'ALM-1', 1, 0); m := 'aceptado';
  exception when others then m := sqlerrm; end;
  perform pg_temp.verifica('RNF-01 seguridad', 'Bomberos: registrar un recurso', '%row-level security%', m);
  select count(*) into n from public.historial;
  perform pg_temp.verifica('RNF-01 seguridad', 'Bomberos: filas del historial visibles', '0', n::text);
  reset role;

  -- Sesión de Consulta (solo lectura)
  select id into uid from auth.users where email = 'consulta@sismoalert.pe';
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin insert into public.reportes (id, uuid, tipo, descripcion, sector, lat, lng, afectados, origen, registrado_por)
        values ('REP-9003', gen_random_uuid(), 'Heridos', 'Consulta intenta registrar', 'San Pedro', -12.0552, -77.0008, 1, 'web', 'consulta@sismoalert.pe'); m := 'aceptado';
  exception when others then m := sqlerrm; end;
  perform pg_temp.verifica('RNF-01 seguridad', 'Consulta: registrar un reporte', '%row-level security%', m);
  update public.solicitudes set prioridad = 'baja' where id = 'SOL-0002'; get diagnostics n = row_count;
  perform pg_temp.verifica('RNF-01 seguridad', 'Consulta: cambiar prioridad de SOL-0002', '0', n::text);
  reset role;

  -- Sesión del brigadista (campo): sí puede reportar, pero solo a su nombre
  select id into uid from auth.users where email = 'campo@sismoalert.pe';
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin insert into public.reportes (id, uuid, tipo, descripcion, sector, lat, lng, afectados, origen, registrado_por)
        values ('REP-9004', gen_random_uuid(), 'Heridos', 'Brigadista registra desde campo', 'San Pedro', -12.0552, -77.0008, 2, 'pwa', 'campo@sismoalert.pe'); m := 'aceptado';
  exception when others then m := sqlerrm; end;
  perform pg_temp.verifica('RNF-01 seguridad', 'Campo: registrar un reporte propio', 'aceptado', m);
  begin insert into public.reportes (id, uuid, tipo, descripcion, sector, lat, lng, afectados, origen, registrado_por)
        values ('REP-9005', gen_random_uuid(), 'Heridos', 'Suplanta a la coordinadora', 'San Pedro', -12.0552, -77.0008, 2, 'pwa', 'coordinador@sismoalert.pe'); m := 'aceptado';
  exception when others then m := sqlerrm; end;
  perform pg_temp.verifica('RNF-01 seguridad', 'Campo: reporte a nombre de otra persona', '%row-level security%', m);
  reset role;

  -- Sin sesión (clave pública anon)
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  begin select count(*) into n from public.reportes; m := n::text;
  exception when others then m := sqlerrm; end;
  perform pg_temp.verifica('RNF-01 seguridad', 'Sin sesión: leer reportes', '%permission denied%', m);
  reset role;
end $$;

-- Supabase muestra el resultado de la última consulta: el detalle con el resumen en la última columna
select n, grupo, prueba, esperado, obtenido, estado,
       (count(*) filter (where estado = 'OK') over ()) || ' de ' || (count(*) over ()) || ' aprobadas' as resumen
from resultado order by n;
rollback;
