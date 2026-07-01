const fs = require('fs');
const path = require('path');

// Save cache outside of node_modules so npm installs don't delete it
const CACHE_FILE = path.join(__dirname, '../../.cache/manga-cache.json');

// Ensure cache directory exists
const cacheDir = path.dirname(CACHE_FILE);
if (!fs.existsSync(cacheDir)) {
  fs.mkdirSync(cacheDir, { recursive: true });
}
const DEFAULT_TTL = 12 * 60 * 60 * 1000; // 12 hours

let cache = {};

// Load cache synchronously from disk on startup
try {
  if (fs.existsSync(CACHE_FILE)) {
    const data = fs.readFileSync(CACHE_FILE, 'utf8');
    cache = JSON.parse(data);
    console.log(`[Cache] Cargadas ${Object.keys(cache).length} entradas desde el archivo local.`);
  } else {
    console.log('[Cache] No existe archivo de caché local. Iniciando base de datos limpia.');
  }
} catch (err) {
  console.error('[Cache] Error leyendo archivo de caché local:', err.message);
  cache = {};
}

/**
 * Safely clones an object using structuredClone (Node 17+) or fallback to JSON
 */
function clone(obj) {
  try {
    return structuredClone(obj);
  } catch (e) {
    return JSON.parse(JSON.stringify(obj));
  }
}

/**
 * Obtiene un elemento de la caché si existe y no ha expirado
 * @param {string} provider Nombre del proveedor
 * @param {string} slug Slug único del manga
 * @param {number} ttl Tiempo de vida en milisegundos (opcional)
 * @returns {any|null} Los datos cacheados o null
 */
function get(provider, slug, ttl = DEFAULT_TTL) {
  const key = `${provider}:${slug}`;
  const entry = cache[key];
  if (!entry) return null;

  const age = Date.now() - entry.updatedAt;
  if (age > ttl) {
    // Ha expirado: borrar de memoria
    delete cache[key];
    // No guardamos inmediatamente en disco para evitar operaciones I/O innecesarias
    return null;
  }

  return clone(entry.data);
}

/**
 * Guarda un elemento en la caché de memoria y agenda guardado en disco
 * @param {string} provider Nombre del proveedor
 * @param {string} slug Slug único del manga
 * @param {any} data Objeto de datos a almacenar
 */
function set(provider, slug, data) {
  const key = `${provider}:${slug}`;
  cache[key] = {
    data: clone(data),
    updatedAt: Date.now()
  };
  saveToDisk();
}

let saveTimeout = null;
/**
 * Guarda el estado actual de la caché en el disco de manera asíncrona y agrupada
 */
function saveToDisk() {
  if (saveTimeout) clearTimeout(saveTimeout);
  
  saveTimeout = setTimeout(() => {
    fs.writeFile(CACHE_FILE, JSON.stringify(cache, null, 2), 'utf8', (err) => {
      if (err) {
        console.error('[Cache] Error al guardar caché en disco:', err.message);
      } else {
        console.log('[Cache] Base de datos de caché guardada exitosamente en disco.');
      }
    });
  }, 2000); // Wait 2 seconds of inactivity to write to disk
}

/**
 * Fuerza el guardado inmediato y síncrono de la caché (útil para apagado/SIGINT)
 */
function forceSave() {
  if (saveTimeout) clearTimeout(saveTimeout);
  try {
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2), 'utf8');
    console.log('[Cache] Guardado síncrono de la caché completado exitosamente.');
  } catch (err) {
    console.error('[Cache] Error en guardado síncrono de la caché:', err.message);
  }
}

// Limpieza periódica asíncrona de elementos expirados en memoria y disco (cada 30 min)
setInterval(() => {
  let changed = false;
  const now = Date.now();
  for (const key of Object.keys(cache)) {
    const entry = cache[key];
    if (now - entry.updatedAt > DEFAULT_TTL) {
      delete cache[key];
      changed = true;
    }
  }
  if (changed) {
    console.log('[Cache] Limpieza periódica: eliminadas entradas expiradas de memoria.');
    saveToDisk();
  }
}, 30 * 60 * 1000);

module.exports = {
  get,
  set,
  forceSave
};
