-- =====================================================================
-- SismoAlert EA · Usuarios y datos de demostración (generado por scripts/generar_seed.ts)
-- Ejecutar en Supabase → SQL Editor DESPUÉS de la migración. Se puede volver a ejecutar.
-- Contraseña de todas las cuentas: Sismo2026!
-- =====================================================================

-- 1. Instituciones
  insert into public.instituciones (id, nombre, tipo, enlace_nombre, enlace_telefono, activa) values
    ('INS-01', 'Municipalidad de El Agustino – Subgerencia GRD', 'Gobierno local', 'María Rojas', '01 385 0000 (demo)', true),
    ('INS-02', 'Compañía de Bomberos (CGBVP)', 'Primera respuesta', 'Cap. Jorge Paredes', '116 (demo)', true),
    ('INS-03', 'Centro de Salud El Agustino (MINSA)', 'Salud', 'Dra. Elena Campos', '999 000 003 (demo)', true),
    ('INS-04', 'Comisaría El Agustino (PNP)', 'Seguridad', 'Comisario de turno', '105 (demo)', true),
    ('INS-05', 'Cáritas Lima', 'Organización humanitaria', 'Hna. Teresa Lozano', '999 000 005 (demo)', true),
    ('INS-06', 'Cruz Roja Peruana', 'Organización humanitaria', 'Miguel Ángel Soto', '999 000 006 (demo)', true)
  on conflict (id) do update set nombre = excluded.nombre, tipo = excluded.tipo, enlace_nombre = excluded.enlace_nombre, enlace_telefono = excluded.enlace_telefono, activa = excluded.activa;

-- 2. Cuentas de Supabase Auth (correo confirmado) y perfiles con su rol
do $$
declare u record;
begin
  for u in select * from (values
    ('00000000-0000-4000-a000-000000000001'::uuid, 'admin@sismoalert.pe', 'U01', 'Ana Salazar', 'admin', null, true),
    ('00000000-0000-4000-a000-000000000002'::uuid, 'coordinador@sismoalert.pe', 'U02', 'María Rojas', 'coordinador', 'INS-01', true),
    ('00000000-0000-4000-a000-000000000003'::uuid, 'almacen@sismoalert.pe', 'U03', 'Luis Huamán', 'almacen', 'INS-01', true),
    ('00000000-0000-4000-a000-000000000004'::uuid, 'bomberos@sismoalert.pe', 'U04', 'Cap. Jorge Paredes', 'institucion', 'INS-02', true),
    ('00000000-0000-4000-a000-000000000005'::uuid, 'salud@sismoalert.pe', 'U05', 'Dra. Elena Campos', 'institucion', 'INS-03', true),
    ('00000000-0000-4000-a000-000000000006'::uuid, 'campo@sismoalert.pe', 'U06', 'José Quispe', 'campo', 'INS-01', true),
    ('00000000-0000-4000-a000-000000000007'::uuid, 'supervisor@sismoalert.pe', 'U07', 'Rocío Vargas', 'supervisor', 'INS-01', true),
    ('00000000-0000-4000-a000-000000000008'::uuid, 'consulta@sismoalert.pe', 'U08', 'Consulta pública interna', 'consulta', null, true),
    ('00000000-0000-4000-a000-000000000009'::uuid, 'caritas@sismoalert.pe', 'U09', 'Hna. Teresa Lozano', 'institucion', 'INS-05', true),
    ('00000000-0000-4000-a000-000000000010'::uuid, 'cruzroja@sismoalert.pe', 'U10', 'Miguel Ángel Soto', 'institucion', 'INS-06', true)
  ) as t(uid, correo, codigo, nombre, rol, institucion, activo) loop
    if not exists (select 1 from auth.users where email = u.correo) then
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, email_change, email_change_token_new, recovery_token)
      values ('00000000-0000-0000-0000-000000000000', u.uid, 'authenticated', 'authenticated', u.correo,
        extensions.crypt('Sismo2026!', extensions.gen_salt('bf')), now(),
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
  insert into public.almacenes (id, nombre, lat, lng) values
    ('ALM-1', 'Almacén municipal', -12.049, -76.996),
    ('ALM-2', 'Punto de distribución 2', -12.04, -76.993);
  insert into public.recursos (id, nombre, categoria, unidad, almacen_id, stock, minimo) values
    ('REC-001', 'Agua de mesa 2,5 L', 'Agua', 'bid.', 'ALM-1', 140, 300),
    ('REC-002', 'Raciones alimentarias', 'Alimentos', 'rac.', 'ALM-1', 820, 500),
    ('REC-003', 'Frazadas de polar', 'Abrigo', 'und.', 'ALM-2', 85, 150),
    ('REC-004', 'Kits de higiene familiar', 'Higiene', 'kits', 'ALM-1', 60, 100),
    ('REC-005', 'Carpas familiares', 'Techo', 'und.', 'ALM-2', 12, 20),
    ('REC-006', 'Botiquines de primeros auxilios', 'Salud', 'und.', 'ALM-1', 48, 30),
    ('REC-007', 'Linternas con pilas', 'Equipos', 'und.', 'ALM-1', 95, 40),
    ('REC-008', 'Colchonetas', 'Abrigo', 'und.', 'ALM-2', 70, 60);
  insert into public.movimientos (id, recurso_id, tipo, cantidad, stock_resultante, motivo, usuario, ts) values
    ('MOV-0001', 'REC-002', 'ingreso', 300, 820, 'Donación recibida (lote demo)', 'almacen@sismoalert.pe', now() - interval '10800 seconds'),
    ('MOV-0002', 'REC-003', 'salida', 40, 85, 'Despacho a SOL-0004 (OS-0001)', 'almacen@sismoalert.pe', now() - interval '11160 seconds'),
    ('MOV-0003', 'REC-005', 'ajuste', -2, 12, 'Conteo físico', 'almacen@sismoalert.pe', now() - interval '10080 seconds'),
    ('MOV-0004', 'REC-004', 'salida', 18, 60, 'Despacho a SOL-0007 (OS-0002)', 'almacen@sismoalert.pe', now() - interval '7560 seconds');
  insert into public.reportes (id, uuid, tipo, descripcion, sector, lat, lng, afectados, foto, contacto, origen, registrado_por, creada) values
    ('REP-0001', '00000000-0000-4000-8000-000000000001', 'Colapso de vivienda', 'Vivienda de adobe colapsada en Jr. Los Incas; vecinos reportan dos personas atrapadas.', 'Cerro El Agustino', -12.0451, -77.0002, 2, null, '{"nombre":"Rosa Huamán","telefono":"987 145 220"}'::jsonb, 'pwa', 'campo@sismoalert.pe', now() - interval '16200 seconds'),
    ('REP-0002', '00000000-0000-4000-8000-000000000002', 'Falta de agua', 'Unas 35 familias sin abastecimiento desde el sismo; tanque comunal dañado.', 'Ancieta Alta', -12.0476, -77.0122, 140, null, null, 'pwa', 'campo@sismoalert.pe', now() - interval '15120 seconds'),
    ('REP-0003', '00000000-0000-4000-8000-000000000003', 'Heridos', 'Heridos leves reunidos en la losa deportiva; requieren atención y evaluación.', 'Catalina Huanca', -12.0515, -76.991, 6, null, '{"nombre":"Pedro Quispe","telefono":"954 330 871"}'::jsonb, 'web', 'coordinador@sismoalert.pe', now() - interval '14400 seconds'),
    ('REP-0004', '00000000-0000-4000-8000-000000000004', 'Familias sin techo', 'Doce familias sin vivienda habitable; requieren frazadas y carpas.', '7 de Octubre', -12.0412, -77.006, 48, null, null, 'pwa', 'campo@sismoalert.pe', now() - interval '13320 seconds'),
    ('REP-0005', '00000000-0000-4000-8000-000000000005', 'Daño en infraestructura', 'Muro de contención agrietado sobre pasaje; riesgo de caída.', 'Catalina Huanca', -12.05, -76.9925, 0, null, '{"nombre":"Lucía Torres","telefono":"912 708 456"}'::jsonb, 'web', 'coordinador@sismoalert.pe', now() - interval '11880 seconds'),
    ('REP-0006', '00000000-0000-4000-8000-000000000006', 'Familias sin techo', 'Albergue temporal en el colegio requiere alimentos para 60 personas.', 'Santa Isabel', -12.0397, -76.9891, 60, null, null, 'web', 'coordinador@sismoalert.pe', now() - interval '10440 seconds'),
    ('REP-0007', '00000000-0000-4000-8000-000000000007', 'Falta de agua', 'Adultos mayores requieren kits de higiene y agua.', 'Villa Hermosa', -12.0365, -76.9979, 18, null, '{"nombre":"Carlos Rojas","telefono":"976 221 093"}'::jsonb, 'pwa', 'campo@sismoalert.pe', now() - interval '8640 seconds'),
    ('REP-0008', '00000000-0000-4000-8000-000000000008', 'Deslizamiento en ladera', 'Caída de rocas en ladera alta; viviendas con fisuras, requiere inspección.', 'San Pedro', -12.0556, -77.0006, 5, null, null, 'pwa', 'campo@sismoalert.pe', now() - interval '4320 seconds');
  insert into public.solicitudes (id, reporte_id, necesidad, prioridad, estado, sector, lat, lng, afectados, descripcion, creada, modificada, institucion_id, duplicada_de, posible_duplicado) values
    ('SOL-0001', 'REP-0001', 'rescate', 'alta', 'en proceso', 'Cerro El Agustino', -12.0451, -77.0002, 2, 'Vivienda de adobe colapsada en Jr. Los Incas; vecinos reportan dos personas atrapadas.', now() - interval '16200 seconds', now() - interval '14400 seconds', 'INS-02', null, null),
    ('SOL-0002', 'REP-0002', 'agua', 'alta', 'pendiente', 'Ancieta Alta', -12.0476, -77.0122, 140, 'Unas 35 familias sin abastecimiento desde el sismo; tanque comunal dañado.', now() - interval '15120 seconds', now() - interval '15120 seconds', null, null, null),
    ('SOL-0003', 'REP-0003', 'salud', 'alta', 'en proceso', 'Catalina Huanca', -12.0515, -76.991, 6, 'Heridos leves reunidos en la losa deportiva; requieren atención y evaluación.', now() - interval '14400 seconds', now() - interval '12600 seconds', 'INS-03', null, null),
    ('SOL-0004', 'REP-0004', 'abrigo', 'media', 'asignada', '7 de Octubre', -12.0412, -77.006, 48, 'Doce familias sin vivienda habitable; requieren frazadas y carpas.', now() - interval '13320 seconds', now() - interval '11520 seconds', 'INS-05', null, null),
    ('SOL-0005', 'REP-0005', 'evaluación', 'media', 'asignada', 'Catalina Huanca', -12.05, -76.9925, 0, 'Muro de contención agrietado sobre pasaje; riesgo de caída.', now() - interval '11880 seconds', now() - interval '10080 seconds', 'INS-01', null, null),
    ('SOL-0006', 'REP-0006', 'alimentos', 'media', 'asignada', 'Santa Isabel', -12.0397, -76.9891, 60, 'Albergue temporal en el colegio requiere alimentos para 60 personas.', now() - interval '10440 seconds', now() - interval '8640 seconds', 'INS-01', null, null),
    ('SOL-0007', 'REP-0007', 'higiene', 'baja', 'atendida', 'Villa Hermosa', -12.0365, -76.9979, 18, 'Adultos mayores requieren kits de higiene y agua.', now() - interval '8640 seconds', now() - interval '6840 seconds', 'INS-06', null, null),
    ('SOL-0008', 'REP-0007', 'agua', null, 'pendiente', 'Villa Hermosa', -12.0365, -76.9979, 18, 'Adultos mayores requieren kits de higiene y agua.', now() - interval '8640 seconds', now() - interval '8640 seconds', null, null, null),
    ('SOL-0009', 'REP-0008', 'evaluación', null, 'pendiente', 'San Pedro', -12.0556, -77.0006, 5, 'Caída de rocas en ladera alta; viviendas con fisuras, requiere inspección.', now() - interval '4320 seconds', now() - interval '4320 seconds', null, null, null);
  insert into public.ordenes_salida (id, solicitud_id, institucion_id, responsable, lineas, ts, entrega, usuario) values
    ('OS-0001', 'SOL-0004', 'INS-05', 'Luis Huamán', '[{"recursoId":"REC-003","nombre":"Frazadas de polar","cantidad":40,"unidad":"und."}]'::jsonb, now() - interval '11160 seconds', 'Hoy, en el día', 'coordinador@sismoalert.pe'),
    ('OS-0002', 'SOL-0007', 'INS-06', 'Luis Huamán', '[{"recursoId":"REC-004","nombre":"Kits de higiene familiar","cantidad":18,"unidad":"kits"}]'::jsonb, now() - interval '7560 seconds', 'Hoy, en el día', 'coordinador@sismoalert.pe');
  insert into public.tareas (id, solicitud_id, institucion_id, responsable, descripcion, limite, estado, evidencia, creada, modificada) values
    ('T-0001', 'SOL-0001', 'INS-02', 'bomberos@sismoalert.pe', 'Rescate de personas atrapadas en vivienda colapsada', now() + interval '3600 seconds', 'en proceso', null, now() - interval '15120 seconds', now() - interval '14040 seconds'),
    ('T-0002', 'SOL-0003', 'INS-03', 'salud@sismoalert.pe', 'Atención de heridos leves en losa deportiva', now() + interval '7200 seconds', 'en proceso', null, now() - interval '13680 seconds', now() - interval '12600 seconds'),
    ('T-0003', 'SOL-0004', 'INS-05', 'caritas@sismoalert.pe', 'Distribuir frazadas y carpas a 12 familias', now() + interval '21600 seconds', 'asignada', null, now() - interval '11520 seconds', now() - interval '11520 seconds'),
    ('T-0004', 'SOL-0006', 'INS-01', 'almacen@sismoalert.pe', 'Abastecer albergue temporal del colegio', now() + interval '14400 seconds', 'asignada', null, now() - interval '9000 seconds', now() - interval '9000 seconds'),
    ('T-0006', 'SOL-0005', 'INS-01', 'campo@sismoalert.pe', 'Evaluar muro de contención agrietado', now() + interval '18000 seconds', 'asignada', null, now() - interval '10800 seconds', now() - interval '10800 seconds'),
    ('T-0005', 'SOL-0007', 'INS-06', 'cruzroja@sismoalert.pe', 'Entregar kits de higiene a adultos mayores', now() - interval '1800 seconds', 'atendida', 'Se entregaron 18 kits de higiene; acta firmada por la junta vecinal.', now() - interval '7920 seconds', now() - interval '3600 seconds');
  insert into public.historial (id, ts, usuario, accion, entidad, registro, detalle, dispositivo) values
    ('H-00001', now() - interval '16200 seconds', 'campo@sismoalert.pe', 'registrar reporte', 'reporte', 'REP-0001', 'Colapso de vivienda · Cerro El Agustino', 'PWA-DEMO'),
    ('H-00002', now() - interval '15120 seconds', 'campo@sismoalert.pe', 'registrar reporte', 'reporte', 'REP-0002', 'Falta de agua · Ancieta Alta', 'PWA-DEMO'),
    ('H-00003', now() - interval '14400 seconds', 'coordinador@sismoalert.pe', 'registrar reporte', 'reporte', 'REP-0003', 'Heridos · Catalina Huanca', 'web'),
    ('H-00004', now() - interval '13320 seconds', 'campo@sismoalert.pe', 'registrar reporte', 'reporte', 'REP-0004', 'Familias sin techo · 7 de Octubre', 'PWA-DEMO'),
    ('H-00005', now() - interval '11880 seconds', 'coordinador@sismoalert.pe', 'registrar reporte', 'reporte', 'REP-0005', 'Daño en infraestructura · Catalina Huanca', 'web'),
    ('H-00006', now() - interval '10440 seconds', 'coordinador@sismoalert.pe', 'registrar reporte', 'reporte', 'REP-0006', 'Familias sin techo · Santa Isabel', 'web'),
    ('H-00007', now() - interval '8640 seconds', 'campo@sismoalert.pe', 'registrar reporte', 'reporte', 'REP-0007', 'Falta de agua · Villa Hermosa', 'PWA-DEMO'),
    ('H-00008', now() - interval '4320 seconds', 'campo@sismoalert.pe', 'registrar reporte', 'reporte', 'REP-0008', 'Deslizamiento en ladera · San Pedro', 'PWA-DEMO'),
    ('H-00009', now() - interval '15840 seconds', 'coordinador@sismoalert.pe', 'clasificar solicitud', 'solicitud', 'SOL-0001', 'rescate · prioridad alta', 'web'),
    ('H-00010', now() - interval '14760 seconds', 'coordinador@sismoalert.pe', 'clasificar solicitud', 'solicitud', 'SOL-0002', 'agua · prioridad alta', 'web'),
    ('H-00011', now() - interval '14040 seconds', 'coordinador@sismoalert.pe', 'clasificar solicitud', 'solicitud', 'SOL-0003', 'salud · prioridad alta', 'web'),
    ('H-00012', now() - interval '12960 seconds', 'coordinador@sismoalert.pe', 'clasificar solicitud', 'solicitud', 'SOL-0004', 'abrigo · prioridad media', 'web'),
    ('H-00013', now() - interval '11520 seconds', 'coordinador@sismoalert.pe', 'clasificar solicitud', 'solicitud', 'SOL-0005', 'evaluación · prioridad media', 'web'),
    ('H-00014', now() - interval '10080 seconds', 'coordinador@sismoalert.pe', 'clasificar solicitud', 'solicitud', 'SOL-0006', 'alimentos · prioridad media', 'web'),
    ('H-00015', now() - interval '8280 seconds', 'coordinador@sismoalert.pe', 'clasificar solicitud', 'solicitud', 'SOL-0007', 'higiene · prioridad baja', 'web'),
    ('H-00016', now() - interval '15120 seconds', 'coordinador@sismoalert.pe', 'asignar tarea', 'solicitud', 'SOL-0001', 'T-0001 a INS-02', 'web'),
    ('H-00017', now() - interval '14040 seconds', 'bomberos@sismoalert.pe', 'cambiar estado', 'solicitud', 'SOL-0001', 'T-0001: asignada → en proceso', 'web'),
    ('H-00018', now() - interval '13680 seconds', 'coordinador@sismoalert.pe', 'asignar tarea', 'solicitud', 'SOL-0003', 'T-0002 a INS-03', 'web'),
    ('H-00019', now() - interval '12600 seconds', 'salud@sismoalert.pe', 'cambiar estado', 'solicitud', 'SOL-0003', 'T-0002: asignada → en proceso', 'web'),
    ('H-00020', now() - interval '11520 seconds', 'coordinador@sismoalert.pe', 'asignar tarea', 'solicitud', 'SOL-0004', 'T-0003 a INS-05', 'web'),
    ('H-00021', now() - interval '9000 seconds', 'coordinador@sismoalert.pe', 'asignar tarea', 'solicitud', 'SOL-0006', 'T-0004 a INS-01', 'web'),
    ('H-00022', now() - interval '10800 seconds', 'coordinador@sismoalert.pe', 'asignar tarea', 'solicitud', 'SOL-0005', 'T-0006 a INS-01', 'web'),
    ('H-00023', now() - interval '7920 seconds', 'coordinador@sismoalert.pe', 'asignar tarea', 'solicitud', 'SOL-0007', 'T-0005 a INS-06', 'web'),
    ('H-00024', now() - interval '3600 seconds', 'cruzroja@sismoalert.pe', 'cambiar estado', 'solicitud', 'SOL-0007', 'T-0005: asignada → atendida', 'web');
  insert into public.sync_log (id, ts, uuid, usuario, dispositivo, resultado, intento, codigo, motivo) values
    ('SY-0001', now() - interval '15600 seconds', '00000000-0000-4000-8000-000000000001', 'campo@sismoalert.pe', 'PWA-DEMO', 'creado', 1, 'REP-0001', null),
    ('SY-0002', now() - interval '14520 seconds', '00000000-0000-4000-8000-000000000002', 'campo@sismoalert.pe', 'PWA-DEMO', 'creado', 1, 'REP-0002', null);
  return 'Datos de demostración restablecidos';
end $fn$;
revoke all on function public.reiniciar_demo() from public, anon;
grant execute on function public.reiniciar_demo() to authenticated;

select public.reiniciar_demo();
