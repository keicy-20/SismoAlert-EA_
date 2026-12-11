-- =====================================================================
-- SismoAlert EA · Base de datos en Supabase (PostgreSQL)
-- Evaluación Final · Taller de Proyectos 2 · Universidad Continental
--
-- Ejecutar UNA vez en Supabase → SQL Editor → New query → Run.
-- Crea las tablas del modelo lógico (3FN), las reglas de negocio que
-- la base debe garantizar aunque falle el front-end (CHECK, triggers),
-- la seguridad por rol (Row Level Security) y las funciones de apoyo.
-- Después ejecute supabase/seed.sql para crear usuarios y datos demo.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tablas
-- ---------------------------------------------------------------------
create table if not exists public.instituciones (
  id              text primary key,                       -- INS-01
  nombre          text not null unique,
  tipo            text not null,
  enlace_nombre   text not null,
  enlace_telefono text not null,
  activa          boolean not null default true
);

create table if not exists public.perfiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  codigo         text not null unique,                    -- U01
  nombre         text not null,
  correo         text not null unique,
  rol            text not null check (rol in ('admin','coordinador','almacen','institucion','campo','supervisor','consulta')),
  institucion_id text references public.instituciones (id),
  activo         boolean not null default true
);

create table if not exists public.almacenes (
  id     text primary key,                                -- ALM-1
  nombre text not null,
  lat    numeric(9,6) not null,
  lng    numeric(9,6) not null
);

create table if not exists public.recursos (
  id         text primary key,                            -- REC-001
  nombre     text not null,
  categoria  text not null,
  unidad     text not null,
  almacen_id text not null references public.almacenes (id),
  stock      integer not null default 0,
  minimo     integer not null default 0,
  constraint ck_recurso_stock check (stock >= 0 and minimo >= 0)   -- RQ20: el stock nunca es negativo
);
create unique index if not exists ux_recurso_nombre on public.recursos (almacen_id, lower(nombre));

create table if not exists public.movimientos (
  id               text primary key,                      -- MOV-0001
  recurso_id       text not null references public.recursos (id),
  tipo             text not null check (tipo in ('ingreso','salida','ajuste')),
  cantidad         integer not null,
  stock_resultante integer not null check (stock_resultante >= 0),
  motivo           text not null check (length(trim(motivo)) >= 3),
  usuario          text not null,
  ts               timestamptz not null default now(),
  constraint ck_mov_cantidad check (tipo = 'ajuste' or cantidad > 0)
);

create table if not exists public.reportes (
  id             text primary key,                        -- REP-0001
  uuid           uuid not null unique,                    -- generado en el dispositivo: idempotencia (HU12)
  tipo           text not null,
  descripcion    text not null check (length(trim(descripcion)) >= 10),
  sector         text not null,
  lat            numeric(9,6) not null,
  lng            numeric(9,6) not null,
  afectados      integer not null check (afectados between 0 and 5000),
  foto           text,
  contacto       jsonb,                                   -- datos personales (Ley 29733): solo con consentimiento
  origen         text not null check (origen in ('web','pwa')),
  registrado_por text not null,
  creada         timestamptz not null default now(),
  constraint ck_reporte_distrito check (lat between -12.075 and -12.025 and lng between -77.03 and -76.965)
);

create table if not exists public.solicitudes (
  id                text primary key,                     -- SOL-0001
  reporte_id        text not null references public.reportes (id),
  necesidad         text not null check (necesidad in ('rescate','salud','agua','alimentos','abrigo','higiene','evaluación')),
  prioridad         text check (prioridad in ('alta','media','baja')),
  estado            text not null default 'pendiente' check (estado in ('pendiente','asignada','en proceso','atendida','cerrada')),
  sector            text not null,
  lat               numeric(9,6) not null,
  lng               numeric(9,6) not null,
  afectados         integer not null default 0,
  descripcion       text not null,
  creada            timestamptz not null default now(),
  modificada        timestamptz not null default now(),
  institucion_id    text references public.instituciones (id),
  duplicada_de      text references public.solicitudes (id),
  posible_duplicado text[]
);
create index if not exists ix_solicitud_bandeja on public.solicitudes (estado, prioridad, creada);

create table if not exists public.ordenes_salida (
  id             text primary key,                        -- OS-0001
  solicitud_id   text not null references public.solicitudes (id),
  institucion_id text not null references public.instituciones (id),
  responsable    text not null,
  lineas         jsonb not null,
  ts             timestamptz not null default now(),
  entrega        text not null,
  usuario        text not null
);

create table if not exists public.tareas (
  id             text primary key,                        -- T-0001
  solicitud_id   text not null references public.solicitudes (id),
  institucion_id text not null references public.instituciones (id),
  responsable    text not null,
  descripcion    text not null,
  limite         timestamptz not null,
  estado         text not null default 'asignada' check (estado in ('pendiente','asignada','en proceso','atendida','cerrada')),
  evidencia      text,
  creada         timestamptz not null default now(),
  modificada     timestamptz not null default now()
);
-- Una sola tarea activa por solicitud (HU08)
create unique index if not exists ux_tarea_activa on public.tareas (solicitud_id) where estado not in ('atendida','cerrada');

create table if not exists public.historial (
  id          text primary key,
  ts          timestamptz not null default now(),
  usuario     text not null,
  accion      text not null,
  entidad     text not null,
  registro    text not null,
  detalle     text not null,
  dispositivo text not null default 'web'
);
create index if not exists ix_historial_ts on public.historial (ts desc);

create table if not exists public.sync_log (
  id          text primary key,
  ts          timestamptz not null default now(),
  uuid        uuid not null,
  usuario     text not null,
  dispositivo text not null,
  resultado   text not null check (resultado in ('creado','duplicado','rechazado')),
  intento     integer not null default 1,
  codigo      text,
  motivo      text
);

-- ---------------------------------------------------------------------
-- 2. Funciones de dominio (las mismas reglas que src/domain, ahora en la base)
-- ---------------------------------------------------------------------

-- HU09 · Máquina de estados (espejo de validarTransicion en src/domain/estados.ts).
-- Devuelve NULL si el cambio es válido o el mensaje de error.
create or replace function public.transicion_valida(de text, a text, evidencia text)
returns text language plpgsql immutable as $$
begin
  if not (
       (de = 'pendiente'  and a = 'asignada')
    or (de = 'asignada'   and a in ('en proceso','pendiente'))
    or (de = 'en proceso' and a = 'atendida')
    or (de = 'atendida'   and a in ('cerrada','en proceso'))
  ) then
    return format('Transición no permitida: de «%s» a «%s»', de, a);
  end if;
  if a = 'atendida' and (evidencia is null or length(trim(evidencia)) < 10) then
    return 'Para marcar como atendida, registre la evidencia (foto u observación de al menos 10 caracteres)';
  end if;
  return null;
end $$;

create or replace function public.tg_tarea_estado() returns trigger language plpgsql as $$
declare msg text;
begin
  if new.estado is distinct from old.estado then
    msg := public.transicion_valida(old.estado, new.estado, new.evidencia);
    if msg is not null then raise exception '%', msg using errcode = 'check_violation'; end if;
  end if;
  return new;
end $$;
drop trigger if exists tg_tarea_estado on public.tareas;
create trigger tg_tarea_estado before update on public.tareas for each row execute function public.tg_tarea_estado();

-- HU02 · Distancia en metros (Haversine) y posibles duplicados
-- (espejo de distanciaMetros y posiblesDuplicados en src/domain/reportes.ts)
create or replace function public.distancia_m(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

create or replace function public.es_posible_duplicado(
  nueva_necesidad text, nueva_lat double precision, nueva_lng double precision, nueva_ts timestamptz,
  exist_necesidad text, exist_estado text, exist_lat double precision, exist_lng double precision, exist_ts timestamptz,
  radio_m double precision default 100, ventana_h double precision default 2)
returns text language plpgsql immutable as $$
begin
  if nueva_necesidad <> exist_necesidad then return 'no: otra necesidad'; end if;
  if exist_estado = 'cerrada' then return 'no: la existente está cerrada'; end if;
  if abs(extract(epoch from nueva_ts - exist_ts)) > ventana_h * 3600 then return 'no: fuera de la ventana de 2 h'; end if;
  if public.distancia_m(nueva_lat, nueva_lng, exist_lat, exist_lng) > radio_m then return 'no: a más de 100 m'; end if;
  return 'sí: posible duplicado';
end $$;

-- ---------------------------------------------------------------------
-- 3. Seguridad: funciones de sesión y Row Level Security (HU13 · RNF)
-- ---------------------------------------------------------------------
create or replace function public.mi_rol() returns text language sql stable security definer set search_path = public as $$
  select rol from public.perfiles where id = auth.uid() and activo;
$$;
create or replace function public.mi_institucion() returns text language sql stable security definer set search_path = public as $$
  select institucion_id from public.perfiles where id = auth.uid() and activo;
$$;
create or replace function public.mi_correo() returns text language sql stable security definer set search_path = public as $$
  select correo from public.perfiles where id = auth.uid() and activo;
$$;

alter table public.instituciones  enable row level security;
alter table public.perfiles       enable row level security;
alter table public.almacenes      enable row level security;
alter table public.recursos       enable row level security;
alter table public.movimientos    enable row level security;
alter table public.reportes       enable row level security;
alter table public.solicitudes    enable row level security;
alter table public.ordenes_salida enable row level security;
alter table public.tareas         enable row level security;
alter table public.historial      enable row level security;
alter table public.sync_log       enable row level security;

do $$ declare t text; p record; begin
  -- elimina políticas previas para poder volver a ejecutar el script
  for p in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- Lectura: cualquier usuario activo autenticado ve el catálogo y la operación;
-- las instituciones solo ven SUS tareas y órdenes; el historial lo ven roles de control.
create policy lee_instituciones on public.instituciones for select to authenticated using (public.mi_rol() is not null);
create policy lee_almacenes     on public.almacenes     for select to authenticated using (public.mi_rol() is not null);
create policy lee_recursos      on public.recursos      for select to authenticated using (public.mi_rol() is not null);
create policy lee_reportes      on public.reportes      for select to authenticated using (public.mi_rol() is not null);
create policy lee_solicitudes   on public.solicitudes   for select to authenticated using (public.mi_rol() is not null);
create policy lee_movimientos   on public.movimientos   for select to authenticated using (public.mi_rol() in ('admin','coordinador','almacen','supervisor','consulta'));
create policy lee_ordenes       on public.ordenes_salida for select to authenticated
  using (public.mi_rol() in ('admin','coordinador','almacen','supervisor','consulta') or (public.mi_rol() = 'institucion' and institucion_id = public.mi_institucion()));
create policy lee_tareas        on public.tareas        for select to authenticated
  using (public.mi_rol() in ('admin','coordinador','almacen','supervisor','consulta','campo') or (public.mi_rol() = 'institucion' and institucion_id = public.mi_institucion()));
create policy lee_historial     on public.historial     for select to authenticated using (public.mi_rol() in ('admin','coordinador','supervisor'));
create policy lee_sync_log      on public.sync_log      for select to authenticated using (public.mi_rol() in ('admin','coordinador','supervisor'));
create policy lee_perfiles      on public.perfiles      for select to authenticated using (id = auth.uid() or public.mi_rol() in ('admin','coordinador','supervisor'));

-- Escritura según la matriz de permisos (src/domain/seguridad.ts → EDICION)
create policy crea_instituciones on public.instituciones for insert to authenticated with check (public.mi_rol() = 'admin');
create policy edita_instituciones on public.instituciones for update to authenticated using (public.mi_rol() = 'admin') with check (public.mi_rol() = 'admin');

create policy edita_perfiles on public.perfiles for update to authenticated using (public.mi_rol() = 'admin') with check (public.mi_rol() = 'admin');

create policy crea_recursos on public.recursos for insert to authenticated with check (public.mi_rol() in ('admin','almacen'));
-- el coordinador también descuenta stock al asignar (HU06)
create policy edita_recursos on public.recursos for update to authenticated
  using (public.mi_rol() in ('admin','almacen','coordinador')) with check (public.mi_rol() in ('admin','almacen','coordinador'));

create policy crea_movimientos on public.movimientos for insert to authenticated
  with check (public.mi_rol() in ('admin','almacen','coordinador') and usuario = public.mi_correo());

create policy crea_reportes on public.reportes for insert to authenticated
  with check (public.mi_rol() in ('admin','coordinador','campo') and registrado_por = public.mi_correo());

create policy crea_solicitudes on public.solicitudes for insert to authenticated
  with check (public.mi_rol() in ('admin','coordinador','campo'));
create policy edita_solicitudes on public.solicitudes for update to authenticated
  using (public.mi_rol() in ('admin','coordinador','campo') or (public.mi_rol() = 'institucion' and institucion_id = public.mi_institucion()))
  with check (public.mi_rol() in ('admin','coordinador','campo') or (public.mi_rol() = 'institucion' and institucion_id = public.mi_institucion()));

create policy crea_ordenes on public.ordenes_salida for insert to authenticated
  with check (public.mi_rol() in ('admin','coordinador') and usuario = public.mi_correo());

create policy crea_tareas on public.tareas for insert to authenticated
  with check (public.mi_rol() in ('admin','coordinador'));
create policy edita_tareas on public.tareas for update to authenticated
  using (public.mi_rol() in ('admin','coordinador','campo') or (public.mi_rol() = 'institucion' and institucion_id = public.mi_institucion()))
  with check (public.mi_rol() in ('admin','coordinador','campo') or (public.mi_rol() = 'institucion' and institucion_id = public.mi_institucion()));

-- Historial y bitácora de sincronización: solo se agregan filas (nunca se editan ni se borran)
create policy agrega_historial on public.historial for insert to authenticated with check (public.mi_rol() is not null);
create policy agrega_sync_log  on public.sync_log  for insert to authenticated with check (public.mi_rol() is not null and usuario = public.mi_correo());

grant usage on schema public to anon, authenticated;
grant select, insert, update on all tables in schema public to authenticated;
revoke delete on all tables in schema public from authenticated, anon;
revoke all on all tables in schema public from anon;
grant execute on function public.transicion_valida(text, text, text) to authenticated;
grant execute on function public.es_posible_duplicado(text, double precision, double precision, timestamptz, text, text, double precision, double precision, timestamptz, double precision, double precision) to authenticated;
grant execute on function public.distancia_m(double precision, double precision, double precision, double precision) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Tiempo real: la app de cada integrante recibe los cambios al instante
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['instituciones','perfiles','almacenes','recursos','movimientos','reportes','solicitudes','ordenes_salida','tareas','historial','sync_log'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
