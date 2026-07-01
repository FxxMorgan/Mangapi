# 🔍 Auditoría Completa — Mangapi

> **Fecha**: 12 de Junio 2026  
> **Alcance**: Revisión de todos los archivos del proyecto para identificar errores, problemas de latencia y mejoras posibles.  
> **Nota**: Este documento es solo informativo. Tú haces los cambios.

---

## Tabla de contenidos

- [1. Latencia y Rendimiento (Prioridad Alta)](#1-latencia-y-rendimiento-prioridad-alta)
- [2. Bugs y Errores](#2-bugs-y-errores)
- [3. Arquitectura y Mantenibilidad](#3-arquitectura-y-mantenibilidad)
- [4. Seguridad](#4-seguridad)
- [5. Resumen rápido de prioridades](#5-resumen-rápido-de-prioridades)

---

## 1. Latencia y Rendimiento (Prioridad Alta)

Estos son los puntos que más impactan la velocidad de respuesta de tu API.

---

### 🔴 LAT-01 · `key-helper.js` — Lectura síncrona de `key.json` (125KB) en CADA request

**Archivo**: [key-helper.js](file:///d:/Programacion/API/Mangapi/src/utils/key-helper.js#L10-L31)  
**Severidad**: 🔴 Crítica

**Problema**: `getSourceBaseUrl()` lee `key.json` con `fs.readFileSync()` + `JSON.parse()` en cada invocación. Este archivo pesa **125KB**. Como cada servicio llama a `getBaseUrl()` múltiples veces por request (en `searchContent`, `getContentInfo`, `getChapterPages`), un solo request de búsqueda "all" puede disparar **~15-20 lecturas síncronas** del mismo archivo, bloqueando el event loop.

**Solución**: Cachear el contenido en memoria al arrancar y recargar solo cuando cambie (con `fs.watch` o un intervalo).

```js
// key-helper.js — versión mejorada
const fs = require('fs');
const path = require('path');

const keyFilePath = path.join(__dirname, '../../key.json');
let cachedExtensions = null;
let lastModified = 0;

function loadKeys() {
  try {
    const stats = fs.statSync(keyFilePath);
    if (cachedExtensions && stats.mtimeMs === lastModified) return; // Sin cambios
    
    const fileContent = fs.readFileSync(keyFilePath, 'utf8');
    const bracketIndex = fileContent.indexOf('[');
    if (bracketIndex !== -1) {
      cachedExtensions = JSON.parse(fileContent.substring(bracketIndex));
      lastModified = stats.mtimeMs;
      console.log('[KeyHelper] Keys cargadas/recargadas exitosamente.');
    }
  } catch (e) {
    console.error('[KeyHelper] Error cargando keys:', e.message);
  }
}

// Cargar al arrancar
loadKeys();

// Recargar cada 5 minutos (o usar fs.watch)
setInterval(loadKeys, 5 * 60 * 1000);

function getSourceBaseUrl(sourceId, defaultUrl) {
  if (!cachedExtensions) return defaultUrl;
  for (const ext of cachedExtensions) {
    const source = (ext.sources || []).find(src => src.id === sourceId);
    if (source && source.baseUrl) {
      return source.baseUrl.endsWith('/') ? source.baseUrl.slice(0, -1) : source.baseUrl;
    }
  }
  return defaultUrl;
}

module.exports = { getSourceBaseUrl };
```

---

### 🔴 LAT-02 · `olympus.service.js` — Paginación secuencial de capítulos (while loop)

**Archivo**: [olympus.service.js](file:///d:/Programacion/API/Mangapi/src/services/olympus.service.js#L118-L151)  
**Severidad**: 🔴 Crítica

**Problema**: En `getContentInfo()`, la obtención de capítulos se hace con un `while(hasMore)` que ejecuta un `fetchWithCookies` por página **secuencialmente**. Si un manga tiene 10 páginas de capítulos, son 10 requests en serie (~800ms-1.5s cada uno = **8-15 segundos** de latencia).

**Solución**: Obtener la primera página para conocer el total, luego hacer las restantes en paralelo (como ya haces en Zonatmo con `fetchInBatches`).

```js
async function getContentInfo(slug) {
  // ... código existente para obtener detalles ...
  
  // Obtener primera página de capítulos
  const firstPageRaw = await fetchWithCookies(
    `${getDashboardUrl()}/api/series/${slug}/chapters?page=1&direction=desc&type=comic`,
    'GET', '', { 'Referer': `${getBaseUrl()}/` }
  );
  const firstPageJson = JSON.parse(firstPageRaw);
  const chapters = [];
  
  if (firstPageJson?.data) {
    firstPageJson.data.forEach(ch => {
      const chName = ch.name.trim();
      chapters.push({
        name: chName.toLowerCase().includes('cap') ? chName : `Capítulo ${chName}`,
        slug: ch.id.toString(),
        url: `${getBaseUrl()}/capitulo/${ch.id}/comic-${slug}`
      });
    });
    
    // Si hay más páginas, obtenerlas en PARALELO
    const totalItems = firstPageJson.meta?.total || chapters.length;
    const perPage = firstPageJson.data.length;
    const totalPages = Math.ceil(totalItems / perPage);
    
    if (totalPages > 1) {
      const pagePromises = [];
      for (let p = 2; p <= totalPages; p++) {
        pagePromises.push(
          fetchWithCookies(
            `${getDashboardUrl()}/api/series/${slug}/chapters?page=${p}&direction=desc&type=comic`,
            'GET', '', { 'Referer': `${getBaseUrl()}/` }
          ).then(raw => JSON.parse(raw))
           .catch(err => {
             console.error(`[Olympus] Error en página ${p}:`, err.message);
             return { data: [] };
           })
        );
      }
      
      const remainingPages = await Promise.all(pagePromises);
      for (const pageJson of remainingPages) {
        (pageJson.data || []).forEach(ch => {
          const chName = ch.name.trim();
          chapters.push({
            name: chName.toLowerCase().includes('cap') ? chName : `Capítulo ${chName}`,
            slug: ch.id.toString(),
            url: `${getBaseUrl()}/capitulo/${ch.id}/comic-${slug}`
          });
        });
      }
    }
  }
  
  return { /* ... */ chapters };
}
```

---

### 🔴 LAT-03 · `manga.routes.js` — Deduplicación hace fetch de detalles para mangas duplicados

**Archivo**: [manga.routes.js](file:///d:/Programacion/API/Mangapi/src/routes/manga.routes.js#L149-L193)  
**Severidad**: 🔴 Crítica

**Problema**: En la búsqueda `all`, cuando se encuentran mangas con el mismo título en diferentes proveedores, se hace `getContentInfo()` para **cada versión duplicada** para comparar el conteo de capítulos. Esto puede agregar **2-8 segundos** extra por cada manga duplicado.

**Solución**: En lugar de hacer `getContentInfo()` completo (que descarga TODOS los capítulos), crear un método ligero `getChapterCount()` en cada servicio que solo obtenga el total de capítulos sin descargar la lista completa. Alternativamente, usar una heurística más simple (priorizar proveedores) para evitar las peticiones extra.

```js
// Opción A: Prioridad de proveedores (SIN red, 0ms extra)
const PROVIDER_PRIORITY = { zonatmoto: 3, olympus: 2, emperorscan: 1 };

// En la deduplicación:
const deduplicationPromises = Object.keys(titleGroups).map(async (normTitle) => {
  const group = titleGroups[normTitle];
  if (group.length === 1) {
    results.push(group[0]);
  } else {
    // Primero: intentar resolver desde caché
    let resolved = false;
    const cached = group.map(item => ({
      item,
      cached: cacheHelper.get(item.provider, item.slug)
    }));
    
    const withCache = cached.filter(c => c.cached);
    if (withCache.length > 0) {
      withCache.sort((a, b) => (b.cached.chapters?.length || 0) - (a.cached.chapters?.length || 0));
      results.push(withCache[0].item);
      resolved = true;
    }
    
    if (!resolved) {
      // Fallback: usar prioridad de proveedor en lugar de hacer fetch
      group.sort((a, b) => (PROVIDER_PRIORITY[b.provider] || 0) - (PROVIDER_PRIORITY[a.provider] || 0));
      results.push(group[0]);
    }
  }
});
```

---

### 🟠 LAT-04 · `cache-helper.js` — `JSON.parse(JSON.stringify())` en cada lectura y escritura

**Archivo**: [cache-helper.js](file:///d:/Programacion/API/Mangapi/src/utils/cache-helper.js#L50-L63)  
**Severidad**: 🟠 Alta

**Problema**: Se usa `JSON.parse(JSON.stringify(data))` para clonar datos tanto en `get()` (línea 50) como en `set()` (línea 63). Para un manga con 500+ capítulos, este clonado profundo puede costar **5-15ms** por operación. En una búsqueda `all` con deduplicación, se pueden ejecutar **~10 clonaciones**, sumando **50-150ms**.

**Solución**: Usar `structuredClone()` (disponible en Node.js 17+) que es ~2x más rápido, o evitar la clonación en `get()` si solo se lee el dato para devolverlo en la respuesta.

```js
// Opción 1: structuredClone (más rápido)
function get(provider, slug, ttl = DEFAULT_TTL) {
  const key = `${provider}:${slug}`;
  const entry = cache[key];
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > ttl) {
    delete cache[key];
    saveToDisk();
    return null;
  }
  return structuredClone(entry.data);
}

// Opción 2: No clonar en get si no vas a mutar
// (requiere disciplina para no mutar el objeto retornado)
```

---

### 🟠 LAT-05 · `cache-helper.js` — Cada expiración dispara `saveToDisk()`

**Archivo**: [cache-helper.js](file:///d:/Programacion/API/Mangapi/src/utils/cache-helper.js#L43-L46)  
**Severidad**: 🟠 Alta

**Problema**: Cuando un item de la caché expira en `get()`, se elimina y se llama `saveToDisk()`. En un flujo donde múltiples items expiran (ej: muchas búsquedas acumuladas después de 12h), cada `delete` dispara un `saveToDisk()`. Aunque el debounce de 1s ayuda, genera escrituras innecesarias durante la lectura.

**Solución**: No guardar en disco al expirar durante `get()`. Solo marcar como expirado. Dejar la limpieza para un proceso periódico.

```js
function get(provider, slug, ttl = DEFAULT_TTL) {
  const key = `${provider}:${slug}`;
  const entry = cache[key];
  if (!entry) return null;

  if (Date.now() - entry.updatedAt > ttl) {
    delete cache[key];
    // NO llamar saveToDisk() aquí — se limpia eventualmente
    return null;
  }

  return structuredClone(entry.data);
}

// Agregar limpieza periódica
setInterval(() => {
  let changed = false;
  for (const key of Object.keys(cache)) {
    if (Date.now() - cache[key].updatedAt > DEFAULT_TTL) {
      delete cache[key];
      changed = true;
    }
  }
  if (changed) saveToDisk();
}, 30 * 60 * 1000); // Cada 30 minutos
```

---

### 🟠 LAT-06 · `http.js` — Cookies globales compartidas entre todos los proveedores

**Archivo**: [http.js](file:///d:/Programacion/API/Mangapi/src/utils/http.js#L3)  
**Severidad**: 🟠 Alta (causa bugs + latencia por requests fallidas)

**Problema**: Hay un único objeto `cookies = {}` global que se comparte entre **todos los proveedores**. Si ZonaTmo establece cookies, esas mismas cookies se envían a EmperorScan y Olympus en la siguiente petición. Esto puede causar:
1. Cookies inválidas que provocan errores 403/401 en otros proveedores → **reintentos innecesarios**
2. Conflictos de sesión
3. Comportamiento impredecible

**Solución**: Crear un CookieJar por dominio.

```js
const cookieJars = {}; // { 'zonatmo.to': { cookieName: cookieValue }, ... }

function getCookieString(hostname) {
  const jar = cookieJars[hostname];
  if (!jar) return '';
  return Object.entries(jar).map(([name, val]) => `${name}=${val}`).join('; ');
}

function parseSetCookie(hostname, setCookieHeaders) {
  if (!setCookieHeaders) return;
  if (!cookieJars[hostname]) cookieJars[hostname] = {};
  setCookieHeaders.forEach(cStr => {
    const parts = cStr.split(';')[0].split('=');
    if (parts.length >= 2) {
      cookieJars[hostname][parts[0].trim()] = parts[1].trim();
    }
  });
}

// En request(), usar parsedUrl.hostname para las cookies
```

---

### 🟡 LAT-07 · `zonatmoto.service.js` — `getBaseUrl()` y `getApiUrl()` se llaman múltiples veces por request

**Archivo**: [zonatmoto.service.js](file:///d:/Programacion/API/Mangapi/src/services/zonatmoto.service.js#L5-L6)  
**Severidad**: 🟡 Media (se mitiga completamente al resolver LAT-01)

**Problema**: Cada llamada a `getBaseUrl()` → `getSourceBaseUrl()` realiza una lectura del archivo. En `getContentInfo()` se llama al menos 6 veces: construir URLs, construir respuestas, etc.

**Solución**: Se resuelve automáticamente al aplicar LAT-01 (cacheo de key.json). Adicionalmente, podrías cachear el resultado de `getBaseUrl()` localmente por un período corto.

---

### 🟡 LAT-08 · `manga.routes.js` — Sin caché para búsquedas (solo detalles)

**Archivo**: [manga.routes.js](file:///d:/Programacion/API/Mangapi/src/routes/manga.routes.js#L100-L218)  
**Severidad**: 🟡 Media

**Problema**: Los resultados de búsqueda **nunca se cachean**. Si 10 usuarios buscan "solo leveling" en 5 minutos, son 10 peticiones idénticas a los proveedores externos. Solo los detalles (`getContentInfo`) se cachean.

**Solución**: Agregar caché de búsquedas con TTL corto (2-5 minutos).

```js
// Caché simple de búsquedas en memoria
const searchCache = new Map();
const SEARCH_TTL = 3 * 60 * 1000; // 3 minutos

function getSearchCacheKey(provider, query, filters) {
  return `${provider}:${query}:${JSON.stringify(filters)}`;
}

async function handleSearch(req, res, next) {
  const cacheKey = getSearchCacheKey(providerParam, query, filters);
  const cached = searchCache.get(cacheKey);
  if (cached && (Date.now() - cached.time < SEARCH_TTL)) {
    return res.json({ status: 'success', results: cached.data.length, data: cached.data });
  }
  
  // ... hacer la búsqueda normal ...
  
  // Al final, cachear
  searchCache.set(cacheKey, { data: finalData, time: Date.now() });
  res.json({ status: 'success', results: finalData.length, data: finalData });
}
```

---

### 🟡 LAT-09 · `manga.routes.js` — Sin caché para páginas de capítulos

**Archivo**: [manga.routes.js](file:///d:/Programacion/API/Mangapi/src/routes/manga.routes.js#L266-L283)  
**Severidad**: 🟡 Media

**Problema**: `getChapterPages()` siempre hace scraping/fetching directo al proveedor. Los capítulos ya publicados **rara vez cambian**, así que el mismo usuario leyendo un capítulo 2 veces genera 2 peticiones externas idénticas.

**Solución**: Cachear las páginas de capítulos con TTL largo (24h-48h).

---

### 🟢 LAT-10 · `http.js` — No usa `keep-alive` en las conexiones HTTPS

**Archivo**: [http.js](file:///d:/Programacion/API/Mangapi/src/utils/http.js#L41-L47)  
**Severidad**: 🟢 Baja

**Problema**: Cada petición HTTPS abre una nueva conexión TCP + handshake TLS (~100-200ms de overhead). Para servicios como ZonaTmo donde se hacen múltiples requests al mismo host (detalles + paginación de capítulos), esto suma.

**Solución**: Usar un `https.Agent` con `keepAlive: true`.

```js
const agent = new https.Agent({ 
  keepAlive: true, 
  maxSockets: 10,
  keepAliveMsecs: 30000
});

// En request():
const options = {
  hostname: parsedUrl.hostname,
  path: parsedUrl.pathname + parsedUrl.search,
  method: method,
  headers: headers,
  timeout: timeoutMs,
  agent: agent // ← Agregar esto
};
```

---

### 🟢 LAT-11 · `server.js` — Sin compresión gzip/brotli en las respuestas

**Archivo**: [server.js](file:///d:/Programacion/API/Mangapi/src/server.js)  
**Severidad**: 🟢 Baja

**Problema**: Las respuestas JSON no se comprimen. Un manga con 500 capítulos puede generar un JSON de ~50-100KB. Con compresión se reduce a ~10-15KB.

**Solución**:
```bash
npm install compression
```
```js
const compression = require('compression');
app.use(compression());
```

---

## 2. Bugs y Errores

---

### 🔴 BUG-01 · `manga.routes.js` — `handleDetail` mutando el objeto de caché directamente

**Archivo**: [manga.routes.js](file:///d:/Programacion/API/Mangapi/src/routes/manga.routes.js#L243-L252)  
**Severidad**: 🔴 Crítica

**Problema**: En la línea 250, `detail.cover = getProxyUrl(req, detail.cover)` **muta el objeto original** retornado por `getContentInfo()`. Aunque el caché hace deep clone en `get()`, el objeto retornado por `getContentInfo()` en la ruta **sin caché** (línea 243) se muta ANTES de guardarse en caché (línea 247)... ¡espera, no! El `set()` se llama en la línea 247, y la mutación ocurre en la línea 250, así que está en el orden correcto.

Sin embargo, hay otro problema: cuando **no viene de caché** (línea 243), el `detail` retornado por `service.getContentInfo(slug)` se guarda en caché (línea 247) y luego se muta (línea 250). Si por alguna razón la referencia al objeto se comparte, se podría contaminar.

**Estado**: ⚠️ Potencial bug. El código actual funciona por el orden de operaciones, pero es frágil. Si alguien reordena las líneas, se rompe.

**Solución**: Hacer explícito el clonado antes de mutar.

```js
// Guardar en caché ANTES de aplicar proxy
if (detail) {
  cacheHelper.set(provider, slug, detail);
  
  // Crear copia para la respuesta (no mutar el original)
  const response = { ...detail };
  response.cover = getProxyUrl(req, response.cover);
  response.provider = provider;
  
  return res.json({ status: 'success', data: response });
}
```

---

### 🔴 BUG-02 · `manga.routes.js` — Proxy solo soporta HTTPS, no HTTP

**Archivo**: [manga.routes.js](file:///d:/Programacion/API/Mangapi/src/routes/manga.routes.js#L77)  
**Severidad**: 🟠 Alta

**Problema**: La línea 77 usa `https.get()` para el proxy de imágenes, pero si algún proveedor devuelve URLs con `http://` (sin SSL), la petición fallará silenciosamente o dará error de protocolo.

**Solución**: Detectar el protocolo y usar `http` o `https` según corresponda.

```js
const http = require('http');
const https = require('https');

// En el proxy:
const client = parsedUrl.protocol === 'https:' ? https : http;
const proxyReq = client.get(imageUrl, { headers, timeout: 8000 }, (proxyRes) => {
  // ...
});
```

---

### 🟠 BUG-03 · `emperorscan.service.js` — Extracción frágil de slug desde href

**Archivo**: [emperorscan.service.js](file:///d:/Programacion/API/Mangapi/src/services/emperorscan.service.js#L49)  
**Severidad**: 🟠 Alta

**Problema**: La línea `const slug = href.split('/manga/')[1].split('/')[0]` lanza una excepción si el href no contiene `/manga/` (retorna `undefined` y `.split('/')` falla en `undefined`).

**Solución**:
```js
const mangaPart = href.split('/manga/')[1];
if (!mangaPart) return; // skip this item
const slug = mangaPart.split('/')[0];
```

Lo mismo aplica en la línea 176-177 del método `getContentInfo`:
```js
const chapterParts = href.split('/manga/')[1]?.split('/');
if (!chapterParts || !chapterParts[1]) return; // skip
const chapterSlug = chapterParts[1];
```

---

### 🟠 BUG-04 · `http.js` — `fetchWithCookies` puede devolver contenido vacío en redirects

**Archivo**: [http.js](file:///d:/Programacion/API/Mangapi/src/utils/http.js#L86-L96)  
**Severidad**: 🟠 Alta

**Problema**: En el manejo de redirects, si `res.headers.location` es un string vacío `""`, la condición `if (redirectUrl)` será falsy y se caerá al `return res.body` que probablemente estará vacío (los redirects 301/302 suelen tener body vacío). No hay validación de que el `body` final sea significativo.

**Solución**: Agregar validación del location y del body final.

```js
if (res.statusCode >= 301 && res.statusCode <= 308) {
  const redirectUrl = res.headers.location;
  if (redirectUrl && redirectUrl.trim() !== '') {
    currentUrl = new URL(redirectUrl, currentUrl).toString();
    if ([301, 302, 303].includes(res.statusCode)) {
      currentMethod = 'GET';
    }
    continue;
  }
  // Si no hay location válido, tratar como respuesta normal
}
```

---

### 🟡 BUG-05 · `manga.routes.js` — `results` array mutado por múltiples promesas concurrentes

**Archivo**: [manga.routes.js](file:///d:/Programacion/API/Mangapi/src/routes/manga.routes.js#L116-L193)  
**Severidad**: 🟡 Media

**Problema**: En la búsqueda `all`, el array `results` es declarado en la línea 116 y múltiples promesas hacen `results.push()` concurrentemente en la línea 186. Aunque en JavaScript single-thread esto funciona técnicamente (las promesas se resuelven en el mismo tick de microtask), el **orden de los resultados es no determinístico** — lo cual puede confundir a usuarios que ven resultados en diferente orden cada vez.

**Solución**: Usar `Promise.all()` y recoger los resultados de forma ordenada.

```js
const deduplicatedResults = await Promise.all(
  Object.keys(titleGroups).map(async (normTitle) => {
    const group = titleGroups[normTitle];
    if (group.length === 1) return group[0];
    // ... lógica de deduplicación ...
    return bestItem;
  })
);
results = deduplicatedResults.filter(Boolean);
```

---

### 🟡 BUG-06 · `olympus.service.js` — `seriesList` en memoria no se limpia nunca

**Archivo**: [olympus.service.js](file:///d:/Programacion/API/Mangapi/src/services/olympus.service.js#L9-L11)  
**Severidad**: 🟡 Media

**Problema**: `seriesList` se carga en memoria y se mantiene **indefinidamente**. Si el servidor corre por semanas, esta lista crece pero nunca se reduce. Además, si falla la recarga después de la primera hora (`CACHE_DURATION`), se sigue usando la lista vieja sin indicar al usuario que está desactualizada.

**Solución**: Agregar un log cuando se usa lista desactualizada y un mecanismo para forzar recarga.

---

## 3. Arquitectura y Mantenibilidad

---

### 🟡 ARCH-01 · `package.json` — `nodemon` como dependencia de producción

**Archivo**: [package.json](file:///d:/Programacion/API/Mangapi/package.json#L19)  
**Severidad**: 🟡 Media

**Problema**: `nodemon` está en `dependencies` en lugar de `devDependencies`. Esto lo instala innecesariamente en producción.

**Solución**:
```json
{
  "dependencies": {
    "cheerio": "^1.2.0",
    "cors": "^2.8.6",
    "express": "^5.2.1"
  },
  "devDependencies": {
    "nodemon": "^3.1.14"
  }
}
```

---

### 🟡 ARCH-02 · Scripts de diagnóstico en la raíz del proyecto

**Archivos**: 
- [probe-listing-params.js](file:///d:/Programacion/API/Mangapi/probe-listing-params.js)
- [probe-olympus-item.js](file:///d:/Programacion/API/Mangapi/probe-olympus-item.js)

**Problema**: Estos scripts de diagnóstico/debugging están en la raíz del proyecto mezclados con los archivos de producción. Deberían estar en una carpeta `scripts/` o `tools/`, o listados en `.gitignore`.

---

### 🟡 ARCH-03 · Sin archivo `.env` ni configuración externalizada

**Problema**: El puerto, timeouts, TTLs de caché, y otros valores están hardcodeados. Deberían estar en variables de entorno.

**Solución**: Crear un `.env` y usar `dotenv`:
```env
PORT=4000
CACHE_TTL_MS=43200000
SEARCH_TIMEOUT_MS=8000
DEDUP_TIMEOUT_MS=3000
OLYMPUS_CACHE_DURATION_MS=3600000
```

---

### 🟡 ARCH-04 · Falta `.gitignore`

**Problema**: No se observa un `.gitignore`. El archivo `key.json` (125KB), `node_modules/`, y la caché de manga deberían ser ignorados.

**Solución**: Crear `.gitignore`:
```
node_modules/
key.json
*.log
```

---

### 🟡 ARCH-05 · Sin manejo de señales de apagado (graceful shutdown)

**Archivo**: [server.js](file:///d:/Programacion/API/Mangapi/src/server.js)  
**Problema**: Si el servidor se detiene abruptamente, el `saveToDisk()` de la caché con debounce podría no ejecutarse, perdiendo datos de caché recientes.

**Solución**:
```js
process.on('SIGINT', () => {
  console.log('[Server] Guardando caché antes de cerrar...');
  // Forzar guardado inmediato de la caché
  cacheHelper.forceSave();
  process.exit(0);
});
```

---

### 🟢 ARCH-06 · Duplicación del User-Agent en múltiples archivos

**Archivos**: [http.js](file:///d:/Programacion/API/Mangapi/src/utils/http.js#L27), [zonatmoto.service.js](file:///d:/Programacion/API/Mangapi/src/services/zonatmoto.service.js#L10), [manga.routes.js](file:///d:/Programacion/API/Mangapi/src/routes/manga.routes.js#L65)

**Problema**: El mismo User-Agent `Mozilla/5.0 ...` está copiado en 3 archivos diferentes. Si necesitas cambiarlo, tienes que editar 3 lugares.

**Solución**: Exportarlo como constante desde `http.js`:
```js
const DEFAULT_USER_AGENT = 'Mozilla/5.0 ...';
module.exports = { fetchWithCookies, clearCookies, request, DEFAULT_USER_AGENT };
```

---

### 🟢 ARCH-07 · `cache-helper.js` — Ruta de caché dentro de `node_modules`

**Archivo**: [cache-helper.js](file:///d:/Programacion/API/Mangapi/src/utils/cache-helper.js#L4)  
**Severidad**: 🟢 Baja

**Problema**: `CACHE_FILE = path.join(__dirname, '../../node_modules/.cache/manga-cache.json')`. Si se hace `npm ci` o se borra `node_modules`, se pierde toda la caché.

**Solución**: Guardar la caché fuera de `node_modules`:
```js
const CACHE_FILE = path.join(__dirname, '../../.cache/manga-cache.json');
```

---

### 🟢 ARCH-08 · `update-keys.js` — JSON no válido en `key.json`

**Archivo**: [update-keys.js](file:///d:/Programacion/API/Mangapi/update-keys.js#L7)

**Problema**: El archivo `key.json` se escribe con un HEADER de texto antes del JSON real (línea 7). Por eso `key-helper.js` tiene que buscar el `[` manualmente. Esto es frágil y no-estándar.

**Solución**: Guardar JSON puro y el link como un campo dentro del JSON:
```js
const output = {
  _source: 'https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.min.json',
  _updatedAt: new Date().toISOString(),
  extensions: filtered
};
fs.writeFileSync(OUTPUT_FILE, JSON.stringify(output, null, 4), 'utf8');
```

---

## 4. Seguridad

---

### 🔴 SEC-01 · `manga.routes.js` — Proxy abierto (SSRF)

**Archivo**: [manga.routes.js](file:///d:/Programacion/API/Mangapi/src/routes/manga.routes.js#L56-L98)  
**Severidad**: 🔴 Crítica

**Problema**: El endpoint `/api/manga/proxy?url=...` acepta **cualquier URL** sin validación. Un atacante puede usarlo como proxy para acceder a servicios internos (SSRF):
- `?url=http://localhost:4000/api/manga/search?q=test` (loop interno)
- `?url=http://169.254.169.254/latest/meta-data/` (metadatos de cloud si está en AWS/GCP)
- `?url=file:///etc/passwd` (potencial lectura de archivos)

**Solución**: Crear una whitelist de dominios permitidos.

```js
const ALLOWED_PROXY_DOMAINS = [
  'imperiomanhua.com',
  'zonatmo.to',
  'cdn.zonatmo.to',
  'olympusxyz.com',
  'olympusscans.com',
  'dashboard.olympusxyz.com'
];

router.get('/proxy', (req, res) => {
  const imageUrl = req.query.url;
  if (!imageUrl) return res.status(400).send("url parameter is required");

  try {
    const parsedUrl = new URL(imageUrl);
    
    // Validar protocolo
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return res.status(400).send("Only HTTP/HTTPS URLs are allowed");
    }
    
    // Validar dominio
    const isAllowed = ALLOWED_PROXY_DOMAINS.some(domain => 
      parsedUrl.hostname === domain || parsedUrl.hostname.endsWith(`.${domain}`)
    );
    if (!isAllowed) {
      return res.status(403).send("Domain not allowed");
    }
    
    // ... continuar con el proxy normal ...
  } catch (error) {
    res.status(400).send("Invalid URL");
  }
});
```

---

### 🟠 SEC-02 · `server.js` — CORS completamente abierto

**Archivo**: [server.js](file:///d:/Programacion/API/Mangapi/src/server.js#L10)

**Problema**: `app.use(cors())` permite requests desde **cualquier origen**. Si esto es una API privada/personal, deberías restringir los orígenes.

**Solución**: Si solo es para tu frontend:
```js
app.use(cors({ origin: ['http://localhost:4000', 'https://tu-dominio.com'] }));
```

---

### 🟠 SEC-03 · Sin rate limiting

**Problema**: No hay limitación de peticiones. Un atacante o bot puede hacer miles de requests por segundo, saturando tu servidor y los proveedores upstream.

**Solución**:
```bash
npm install express-rate-limit
```
```js
const rateLimit = require('express-rate-limit');
app.use('/api/', rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minuto
  max: 60, // 60 requests por minuto por IP
  message: { status: 'error', message: 'Too many requests' }
}));
```

---

### 🟡 SEC-04 · Error handler expone stack traces

**Archivo**: [server.js](file:///d:/Programacion/API/Mangapi/src/server.js#L38)  
**Problema**: `process.env.NODE_ENV` probablemente nunca está definido (no hay `.env`), así que por defecto podría mostrar stack traces en producción.

**Solución**: Invertir la lógica para que sea seguro por defecto:
```js
stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
// Cambiar a:
stack: process.env.SHOW_ERRORS === 'true' ? err.stack : undefined
```

---

### 🟢 SEC-05 · Falta helmet para headers de seguridad HTTP

**Problema**: No se usan headers de seguridad como `X-Content-Type-Options`, `X-Frame-Options`, `Strict-Transport-Security`.

**Solución**:
```bash
npm install helmet
```
```js
const helmet = require('helmet');
app.use(helmet());
```

---

## 5. Resumen rápido de prioridades

| # | ID | Tipo | Severidad | Archivo principal | Impacto en latencia |
|---|----|------|-----------|------------------|-------------------|
| 1 | LAT-01 | Rendimiento | 🔴 Crítico | `key-helper.js` | **~50-200ms** por request |
| 2 | LAT-02 | Rendimiento | 🔴 Crítico | `olympus.service.js` | **~5-15s** en detalles de manga |
| 3 | LAT-03 | Rendimiento | 🔴 Crítico | `manga.routes.js` | **~2-8s** en búsqueda "all" con duplicados |
| 4 | SEC-01 | Seguridad | 🔴 Crítico | `manga.routes.js` | — |
| 5 | LAT-06 | Bug/Latencia | 🟠 Alto | `http.js` | Variable (errores 403) |
| 6 | LAT-04 | Rendimiento | 🟠 Alto | `cache-helper.js` | **~50-150ms** acumulado |
| 7 | BUG-02 | Bug | 🟠 Alto | `manga.routes.js` | Fallo en URLs HTTP |
| 8 | BUG-03 | Bug | 🟠 Alto | `emperorscan.service.js` | Crash potencial |
| 9 | LAT-08 | Rendimiento | 🟡 Medio | `manga.routes.js` | Requests repetidas |
| 10 | LAT-10 | Rendimiento | 🟢 Bajo | `http.js` | **~100-200ms** por conexión nueva |
| 11 | LAT-11 | Rendimiento | 🟢 Bajo | `server.js` | Tamaño de respuesta |
| 12 | ARCH-07 | Arquitectura | 🟢 Bajo | `cache-helper.js` | Pérdida de caché |

> [!TIP]
> **Los 3 cambios con mayor impacto en latencia son**: LAT-01 (cachear key.json), LAT-02 (parallelizar capítulos de Olympus), y LAT-03 (evitar fetch extra en deduplicación). Resolverlos debería reducir la latencia en un **60-80%** en los peores casos.
