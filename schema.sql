CREATE TABLE IF NOT EXISTS imagenes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  idea TEXT NOT NULL,
  prompt TEXT NOT NULL,
  autor TEXT,
  dispositivo TEXT NOT NULL,
  imagen BLOB NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'image/jpeg',
  creado INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_imagenes_dispositivo ON imagenes(dispositivo);
CREATE INDEX IF NOT EXISTS idx_imagenes_creado ON imagenes(creado);

-- Demo 3: tienda de ropa
CREATE TABLE IF NOT EXISTS productos (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  emoji TEXT NOT NULL,
  precio INTEGER NOT NULL,
  stock INTEGER NOT NULL,
  stock_inicial INTEGER NOT NULL,
  orden INTEGER NOT NULL
);
INSERT OR IGNORE INTO productos (id, nombre, emoji, precio, stock, stock_inicial, orden) VALUES
  ('polera',     'Polera oversize',  '👕', 25, 12, 12, 1),
  ('casaca',     'Casaca denim',     '🧥', 60,  8,  8, 2),
  ('jean',       'Jean recto',       '👖', 45, 10, 10, 3),
  ('vestido',    'Vestido floral',   '👗', 50,  8,  8, 4),
  ('gorra',      'Gorra clásica',    '🧢', 15, 10, 10, 5),
  ('zapatillas', 'Zapatillas edición limitada', '👟', 90, 3, 3, 6);

CREATE TABLE IF NOT EXISTS pedidos (
  id TEXT PRIMARY KEY,
  producto TEXT NOT NULL,
  talla TEXT NOT NULL,
  color TEXT NOT NULL,
  cliente TEXT NOT NULL,
  dispositivo TEXT NOT NULL,
  precio INTEGER NOT NULL,
  estado TEXT NOT NULL,
  nota TEXT,
  intentos_pago INTEGER NOT NULL DEFAULT 0,
  colo TEXT,
  creado INTEGER NOT NULL,
  actualizado INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pedidos_dispositivo ON pedidos(dispositivo);
CREATE INDEX IF NOT EXISTS idx_pedidos_creado ON pedidos(creado);

CREATE TABLE IF NOT EXISTS reportes (
  minuto INTEGER PRIMARY KEY,
  pedidos INTEGER NOT NULL,
  ingresos INTEGER NOT NULL,
  creado INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
INSERT OR IGNORE INTO ajustes (clave, valor) VALUES ('caos', 'no');
