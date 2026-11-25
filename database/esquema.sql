-- SismoAlert EA · Modelo lógico (PA2, Ítem 5.1) · MySQL 8.4 · InnoDB · utf8mb4
CREATE DATABASE IF NOT EXISTS sismoalert DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_spanish_ci;
USE sismoalert;

CREATE TABLE roles (
  id_rol TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(40) NOT NULL UNIQUE,
  permisos JSON NOT NULL
) ENGINE=InnoDB;

CREATE TABLE instituciones (
  id_institucion SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL UNIQUE,
  tipo VARCHAR(60) NOT NULL,
  enlace_nombre VARCHAR(120) NOT NULL,
  enlace_telefono VARCHAR(20) NOT NULL,
  activa BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB;

CREATE TABLE usuarios (
  id_usuario INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_rol TINYINT UNSIGNED NOT NULL,
  id_institucion SMALLINT UNSIGNED NULL,
  nombre VARCHAR(120) NOT NULL,
  correo VARCHAR(120) NOT NULL UNIQUE,
  hash_clave CHAR(60) NOT NULL,                 -- password_hash() bcrypt
  intentos_fallidos TINYINT UNSIGNED NOT NULL DEFAULT 0,
  bloqueado_hasta DATETIME NULL,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  FOREIGN KEY (id_rol) REFERENCES roles(id_rol),
  FOREIGN KEY (id_institucion) REFERENCES instituciones(id_institucion)
) ENGINE=InnoDB;

CREATE TABLE reportes_emergencia (
  id_reporte INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  uuid CHAR(36) NOT NULL UNIQUE,                -- generado en el dispositivo (idempotencia)
  id_usuario INT UNSIGNED NOT NULL,
  tipo VARCHAR(60) NOT NULL,
  descripcion TEXT NOT NULL,
  sector VARCHAR(60) NOT NULL,
  latitud DECIMAL(9,6) NOT NULL,
  longitud DECIMAL(9,6) NOT NULL,
  afectados SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  origen ENUM('web','pwa') NOT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario),
  INDEX ix_reporte_sector (sector, creado_en)
) ENGINE=InnoDB;

CREATE TABLE solicitudes_ayuda (
  id_solicitud INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_reporte INT UNSIGNED NOT NULL,
  id_institucion SMALLINT UNSIGNED NULL,
  duplicada_de INT UNSIGNED NULL,
  necesidad ENUM('rescate','salud','agua','alimentos','abrigo','higiene','evaluación') NOT NULL,
  prioridad ENUM('alta','media','baja') NULL,
  estado ENUM('pendiente','asignada','en proceso','atendida','cerrada') NOT NULL DEFAULT 'pendiente',
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  modificado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (id_reporte) REFERENCES reportes_emergencia(id_reporte),
  FOREIGN KEY (id_institucion) REFERENCES instituciones(id_institucion),
  FOREIGN KEY (duplicada_de) REFERENCES solicitudes_ayuda(id_solicitud),
  INDEX ix_bandeja (estado, prioridad),
  INDEX ix_duplicados (necesidad, creado_en)
) ENGINE=InnoDB;

CREATE TABLE categorias_recurso (
  id_categoria TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(40) NOT NULL UNIQUE
) ENGINE=InnoDB;

CREATE TABLE almacenes (
  id_almacen TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(80) NOT NULL,
  latitud DECIMAL(9,6) NOT NULL,
  longitud DECIMAL(9,6) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE recursos (
  id_recurso INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_categoria TINYINT UNSIGNED NOT NULL,
  id_almacen TINYINT UNSIGNED NOT NULL,
  nombre VARCHAR(100) NOT NULL,
  unidad VARCHAR(15) NOT NULL,
  stock INT NOT NULL DEFAULT 0,
  stock_minimo INT NOT NULL DEFAULT 0,
  CONSTRAINT uk_recurso UNIQUE (id_almacen, nombre),
  CONSTRAINT ck_stock CHECK (stock >= 0 AND stock_minimo >= 0),
  FOREIGN KEY (id_categoria) REFERENCES categorias_recurso(id_categoria),
  FOREIGN KEY (id_almacen) REFERENCES almacenes(id_almacen)
) ENGINE=InnoDB;

CREATE TABLE movimientos_inventario (
  id_movimiento BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_recurso INT UNSIGNED NOT NULL,
  id_usuario INT UNSIGNED NOT NULL,
  tipo ENUM('ingreso','salida','ajuste') NOT NULL,
  cantidad INT NOT NULL,
  stock_resultante INT NOT NULL,
  motivo VARCHAR(150) NOT NULL,
  fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (id_recurso) REFERENCES recursos(id_recurso),
  FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario),
  INDEX ix_kardex (id_recurso, fecha)
) ENGINE=InnoDB;

CREATE TABLE ordenes_salida (
  id_orden INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_solicitud INT UNSIGNED NOT NULL,
  id_institucion SMALLINT UNSIGNED NOT NULL,
  id_usuario INT UNSIGNED NOT NULL,
  fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  entrega_estimada VARCHAR(60) NOT NULL,
  FOREIGN KEY (id_solicitud) REFERENCES solicitudes_ayuda(id_solicitud),
  FOREIGN KEY (id_institucion) REFERENCES instituciones(id_institucion),
  FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
) ENGINE=InnoDB;

CREATE TABLE asignaciones_recurso (
  id_asignacion INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_orden INT UNSIGNED NOT NULL,
  id_recurso INT UNSIGNED NOT NULL,
  cantidad INT NOT NULL CHECK (cantidad > 0),
  FOREIGN KEY (id_orden) REFERENCES ordenes_salida(id_orden),
  FOREIGN KEY (id_recurso) REFERENCES recursos(id_recurso)
) ENGINE=InnoDB;

CREATE TABLE tareas (
  id_tarea INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_solicitud INT UNSIGNED NOT NULL,
  id_institucion SMALLINT UNSIGNED NOT NULL,
  id_responsable INT UNSIGNED NOT NULL,
  descripcion VARCHAR(200) NOT NULL,
  estado ENUM('asignada','en proceso','atendida','cerrada') NOT NULL DEFAULT 'asignada',
  fecha_limite DATETIME NOT NULL,
  evidencia TEXT NULL,
  FOREIGN KEY (id_solicitud) REFERENCES solicitudes_ayuda(id_solicitud),
  FOREIGN KEY (id_institucion) REFERENCES instituciones(id_institucion),
  FOREIGN KEY (id_responsable) REFERENCES usuarios(id_usuario),
  INDEX ix_tablero (estado, id_institucion)
) ENGINE=InnoDB;

CREATE TABLE historial_operaciones (
  id_historial BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_usuario INT UNSIGNED NOT NULL,
  entidad VARCHAR(40) NOT NULL,
  id_registro INT UNSIGNED NOT NULL,
  accion VARCHAR(40) NOT NULL,
  detalle JSON NULL,
  dispositivo VARCHAR(40) NOT NULL DEFAULT 'web',
  fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario),
  INDEX ix_traza (entidad, id_registro)
) ENGINE=InnoDB;

CREATE TABLE sync_log (
  id_sync BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  uuid_registro CHAR(36) NOT NULL,
  id_usuario INT UNSIGNED NOT NULL,
  dispositivo VARCHAR(40) NOT NULL,
  resultado ENUM('creado','duplicado','rechazado') NOT NULL,
  intento TINYINT UNSIGNED NOT NULL CHECK (intento BETWEEN 1 AND 3),
  fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario),
  INDEX ix_uuid (uuid_registro)
) ENGINE=InnoDB;

CREATE TABLE sismos_referencia (
  id_sismo INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  fecha_hora DATETIME NOT NULL,
  magnitud DECIMAL(3,1) NOT NULL,
  profundidad_km SMALLINT UNSIGNED NOT NULL,
  referencia VARCHAR(150) NOT NULL,
  consultado_en DATETIME NOT NULL,
  CONSTRAINT uk_sismo UNIQUE (fecha_hora, magnitud)
) ENGINE=InnoDB;
