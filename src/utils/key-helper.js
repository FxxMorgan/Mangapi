const fs = require('fs');
const path = require('path');

const keyFilePath = path.join(__dirname, '../../key.json');
let cachedExtensions = [];
let isLoaded = false;

function loadKeys() {
  try {
    if (fs.existsSync(keyFilePath)) {
      const fileContent = fs.readFileSync(keyFilePath, 'utf8');
      const bracketIndex = fileContent.indexOf('[');
      if (bracketIndex !== -1) {
        const jsonPart = fileContent.substring(bracketIndex);
        cachedExtensions = JSON.parse(jsonPart);
        isLoaded = true;
        console.log(`[KeyHelper] Cargadas/actualizadas ${cachedExtensions.length} extensiones en memoria.`);
      }
    }
  } catch (e) {
    console.error('[KeyHelper] Error leyendo o parseando key.json:', e.message);
  }
}

// Cargar al arrancar
loadKeys();

// Vigilar cambios en el archivo para recargar dinámicamente
try {
  if (fs.existsSync(keyFilePath)) {
    fs.watch(keyFilePath, (eventType) => {
      if (eventType === 'change') {
        console.log('[KeyHelper] Detectado cambio en key.json, recargando...');
        // Pequeño timeout para permitir que termine la escritura en disco
        setTimeout(loadKeys, 100);
      }
    });
  }
} catch (watchError) {
  console.error('[KeyHelper] No se pudo configurar watch en key.json:', watchError.message);
}

/**
 * Obtiene el baseUrl actual de un proveedor buscando por su ID en el archivo key.json
 * @param {string} sourceId El ID de la fuente en key.json
 * @param {string} defaultUrl URL por defecto en caso de error o ausencia
 * @returns {string} La URL base resuelta
 */
function getSourceBaseUrl(sourceId, defaultUrl) {
  if (!isLoaded) {
    loadKeys();
  }
  
  try {
    for (const ext of cachedExtensions) {
      const source = (ext.sources || []).find(src => src.id === sourceId);
      if (source && source.baseUrl) {
        // Eliminar barra inclinada final si existe para consistencia
        return source.baseUrl.endsWith('/') ? source.baseUrl.slice(0, -1) : source.baseUrl;
      }
    }
  } catch (e) {
    console.error(`[KeyHelper] Error resolviendo dominio para la fuente ${sourceId}:`, e.message);
  }
  return defaultUrl;
}

/**
 * Busca una fuente de forma dinámica en key.json por ID, subruta o nombre normalizado
 * @param {string} provider El nombre o ID del proveedor solicitado
 * @returns {object|null} El objeto de la fuente encontrada o null
 */
function findSourceByProvider(provider) {
  if (!isLoaded) {
    loadKeys();
  }
  
  if (!provider) return null;
  const normProvider = provider.toLowerCase().replace(/[^a-z0-9]/g, '');
  
  // 1. Coincidencia por subruta final en baseUrl (ej. /tsukinomusumescan)
  for (const ext of cachedExtensions) {
    for (const source of (ext.sources || [])) {
      if (source.baseUrl) {
        const urlPart = source.baseUrl.endsWith('/') ? source.baseUrl.slice(0, -1) : source.baseUrl;
        const lastSlashIndex = urlPart.lastIndexOf('/');
        if (lastSlashIndex !== -1) {
          const subPath = urlPart.substring(lastSlashIndex + 1).toLowerCase().replace(/[^a-z0-9]/g, '');
          if (subPath === normProvider) {
            return source;
          }
        }
      }
    }
  }
  
  // 2. Coincidencia por ID de la fuente
  for (const ext of cachedExtensions) {
    const source = (ext.sources || []).find(src => src.id === provider);
    if (source) return source;
  }
  
  // 3. Coincidencia por nombre normalizado de la fuente
  for (const ext of cachedExtensions) {
    const source = (ext.sources || []).find(src => src.name.toLowerCase().replace(/[^a-z0-9]/g, '') === normProvider);
    if (source) return source;
  }
  
  return null;
}

/**
 * Verifica si un hostname dado coincide con el dominio de alguna de las fuentes en key.json
 * @param {string} hostname El nombre de host a verificar
 * @returns {boolean} true si el dominio está permitido
 */
function isDomainInKeys(hostname) {
  if (!isLoaded) {
    loadKeys();
  }
  if (!hostname) return false;
  const targetHost = hostname.toLowerCase();
  
  for (const ext of cachedExtensions) {
    for (const source of (ext.sources || [])) {
      if (source.baseUrl) {
        try {
          const parsed = new URL(source.baseUrl);
          const sourceHost = parsed.hostname.toLowerCase();
          if (targetHost === sourceHost || targetHost.endsWith(`.${sourceHost}`)) {
            return true;
          }
        } catch (err) {
          // Ignorar URLs inválidas en key.json
        }
      }
    }
  }
  return false;
}

module.exports = {
  getSourceBaseUrl,
  findSourceByProvider,
  isDomainInKeys
};
