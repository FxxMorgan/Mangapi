const express = require('express');
const router = express.Router();
const https = require('https');
const http = require('http');
const { URL } = require('url');
const zonatmotoService = require('../services/zonatmoto.service');
const emperorscanService = require('../services/emperorscan.service');
const olympusService = require('../services/olympus.service');
const MadaraService = require('../services/madara.service');
const CapibaraService = require('../services/capibara.service');
const { ApiError } = require('../utils/api-error');
const cacheHelper = require('../utils/cache-helper');
const { findSourceByProvider, isDomainInKeys } = require('../utils/key-helper');

function promiseWithTimeout(promise, ms, timeoutErrorMsg = 'Operation timed out') {
  let timeoutId;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(timeoutErrorMsg));
    }, ms);
  });
  
  return Promise.race([
    promise,
    timeoutPromise
  ]).finally(() => {
    clearTimeout(timeoutId);
  });
}

const providers = {
  zonatmoto: zonatmotoService,
  emperorscan: emperorscanService,
  olympus: olympusService,
  capibaratraductor: new CapibaraService('capibaratraductor')
};

const PROVIDER_PRIORITY = {
  zonatmoto: 3,
  olympus: 2,
  emperorscan: 1,
  capibaratraductor: 1
};

const ALLOWED_PROXY_DOMAINS = [
  'imperiomanhua.com',
  'zonatmo.to',
  'cdn.zonatmo.to',
  'olympusxyz.com',
  'olympusscans.com',
  'dashboard.olympusxyz.com',
  'capibaratraductor.com'
];

// In-memory cache for search results with 2-minute TTL
const searchCache = new Map();
const SEARCH_CACHE_TTL = 2 * 60 * 1000;

function getServiceProvider(req) {
  const provider = req.params.provider || 'zonatmoto';
  let service = providers[provider];
  if (service) return service;
  
  // Buscar dinámicamente en key.json si no está predefinido
  const source = findSourceByProvider(provider);
  if (source && source.baseUrl) {
    if (source.baseUrl.includes('capibaratraductor.com')) {
      const parts = source.baseUrl.split('/');
      const orgSlug = parts[parts.length - 1] || 'capibaratraductor';
      console.log(`[ServiceProvider] Inicializando CapibaraService dinámico para '${provider}' (${source.name}) en ${source.baseUrl} con orgSlug '${orgSlug}'`);
      service = new CapibaraService(orgSlug);
    } else {
      console.log(`[ServiceProvider] Inicializando MadaraService dinámico para '${provider}' (${source.name}) en ${source.baseUrl}`);
      service = new MadaraService(source.baseUrl);
    }
    providers[provider] = service; // Registrar para futuras llamadas
    return service;
  }
  
  throw new ApiError(400, `El proveedor '${provider}' no está soportado.`);
}

/**
 * Helper to wrap image URLs in our proxy URL
 */
function getProxyUrl(req, originalUrl) {
  if (!originalUrl) return '';
  if (!originalUrl.startsWith('http://') && !originalUrl.startsWith('https://')) {
    return originalUrl;
  }
  const protocol = req.protocol;
  const host = req.get('host');
  return `${protocol}://${host}/api/manga/proxy?url=${encodeURIComponent(originalUrl)}`;
}

// Image Proxy Endpoint to bypass hotlinking protection (403 Forbidden) and prevent SSRF
router.get('/proxy', (req, res) => {
  const imageUrl = req.query.url;
  if (!imageUrl) {
    return res.status(400).send("url parameter is required");
  }

  try {
    const parsedUrl = new URL(imageUrl);
    
    // Validate protocol
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      return res.status(400).send("Only HTTP or HTTPS protocols are allowed");
    }
    
    // Validate domain (static whitelist first, fallback to key.json baseUrls)
    let isAllowed = ALLOWED_PROXY_DOMAINS.some(domain => 
      parsedUrl.hostname === domain || parsedUrl.hostname.endsWith(`.${domain}`)
    );
    
    if (!isAllowed) {
      isAllowed = isDomainInKeys(parsedUrl.hostname);
    }
    
    if (!isAllowed) {
      return res.status(403).send("Domain not allowed by proxy whitelist");
    }

    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    };

    // Determine Referer header based on host
    if (parsedUrl.hostname.includes('imperiomanhua.com')) {
      headers['Referer'] = 'https://imperiomanhua.com/';
    } else if (parsedUrl.hostname.includes('zonatmo.to') || parsedUrl.hostname.includes('cdn.zonatmo.to')) {
      headers['Referer'] = 'https://zonatmo.to/';
    } else if (parsedUrl.hostname.includes('olympusxyz.com') || parsedUrl.hostname.includes('olympusscans.com') || parsedUrl.hostname.includes('dashboard.olympusxyz.com')) {
      headers['Referer'] = 'https://olympusxyz.com/';
    } else if (parsedUrl.hostname.includes('capibaratraductor.com')) {
      headers['Referer'] = 'https://capibaratraductor.com/';
    }

    // Support both http and https URLs
    const httpClient = parsedUrl.protocol === 'https:' ? https : http;

    const proxyReq = httpClient.get(imageUrl, { headers, timeout: 8000 }, (proxyRes) => {
      res.writeHead(proxyRes.statusCode, {
        'Content-Type': proxyRes.headers['content-type'] || 'image/jpeg',
        'Cache-Control': 'public, max-age=86400' // cache for 1 day
      });
      proxyRes.pipe(res);
    });

    proxyReq.on('timeout', () => {
      proxyReq.destroy(new Error('ETIMEDOUT'));
    });

    proxyReq.on('error', (err) => {
      console.error("Proxy error fetching image:", err.message);
      if (!res.headersSent) {
        res.status(504).send("Gateway Timeout or Proxy error");
      }
    });
  } catch (error) {
    res.status(400).send("Invalid URL");
  }
});

// 1. Search endpoints (supporting dynamic provider and unified 'all' provider)
async function handleSearch(req, res, next) {
  const query = req.query.q || req.query.s || '';
  const providerParam = req.params.provider || 'zonatmoto';
  
  const genres = req.query.genres || '';
  const type = req.query.type || '';
  const status = req.query.status || '';
  const orderBy = req.query.orderBy || 'recently_updated';
  const filters = { genres, type, status, orderBy };

  if (!query && !genres && !type && !status) {
    return next(new ApiError(400, "Se requiere al menos un término de búsqueda o un filtro."));
  }
  
  // Try to read from search query cache first
  const cacheKey = `${providerParam}:${query}:${genres}:${type}:${status}:${orderBy}`;
  const cachedSearch = searchCache.get(cacheKey);
  if (cachedSearch && (Date.now() - cachedSearch.timestamp < SEARCH_CACHE_TTL)) {
    console.log(`[SearchCache] Hit para búsqueda: "${cacheKey}"`);
    return res.json({
      status: 'success',
      results: cachedSearch.data.length,
      data: cachedSearch.data
    });
  }
  
  try {
    let results = [];
    
    if (providerParam === 'all') {
      console.log(`[Search] Querying all providers in parallel. Query: "${query}", Filters:`, filters);
      // Fetch search from all providers in parallel (with 5-second timeout)
      const searchPromises = Object.keys(providers).map(async (provName) => {
        try {
          const service = providers[provName];
          const items = await promiseWithTimeout(
            service.searchContent(query, filters),
            5000,
            `Search timeout on provider ${provName}`
          );
          return items.map(item => ({ ...item, provider: provName }));
        } catch (err) {
          console.error(`[Search] Provider ${provName} search failed:`, err.message);
          return [];
        }
      });
      
      const allResultsNested = await Promise.all(searchPromises);
      const allResults = allResultsNested.flat();

      // Group by normalized title
      const titleGroups = {};
      for (const item of allResults) {
        const normTitle = item.title.toLowerCase().replace(/[^a-z0-9]/g, '').trim();
        if (!titleGroups[normTitle]) {
          titleGroups[normTitle] = [];
        }
        titleGroups[normTitle].push(item);
      }

      // Deduplicate: Prioritize cache first, then provider priority. NO extra network fetch.
      for (const normTitle of Object.keys(titleGroups)) {
        const group = titleGroups[normTitle];
        if (group.length === 1) {
          results.push(group[0]);
        } else {
          // 1. Try to find if any version is cached (meaning we have details and chapter count)
          const itemsWithCache = group.map(item => ({
            item,
            cached: cacheHelper.get(item.provider, item.slug)
          })).filter(c => c.cached);

          if (itemsWithCache.length > 0) {
            // Sort by cached chapter count (descending)
            itemsWithCache.sort((a, b) => {
              const countA = a.cached.chapters ? a.cached.chapters.length : 0;
              const countB = b.cached.chapters ? b.cached.chapters.length : 0;
              return countB - countA;
            });
            console.log(`[Search] Deduplicación (caché hit) para "${group[0].title}": Usando ${itemsWithCache[0].item.provider}`);
            results.push(itemsWithCache[0].item);
          } else {
            // 2. Fallback: Sort using provider priority (no network penalty)
            group.sort((a, b) => {
              const priorityA = PROVIDER_PRIORITY[a.provider] || 0;
              const priorityB = PROVIDER_PRIORITY[b.provider] || 0;
              return priorityB - priorityA;
            });
            console.log(`[Search] Deduplicación (proveedor prioritario) para "${group[0].title}": Usando ${group[0].provider}`);
            results.push(group[0]);
          }
        }
      }
    } else {
      const service = getServiceProvider(req);
      const rawResults = await promiseWithTimeout(
        service.searchContent(query, filters),
        8000,
        `Search timeout on provider ${providerParam}`
      );
      results = rawResults.map(item => ({ ...item, provider: providerParam }));
    }

    // Apply proxy wrapper to all cover image URLs
    const finalData = results.map(item => ({
      ...item,
      cover: getProxyUrl(req, item.cover)
    }));

    // Save search response to cache
    searchCache.set(cacheKey, {
      data: finalData,
      timestamp: Date.now()
    });

    res.json({
      status: 'success',
      results: finalData.length,
      data: finalData
    });
  } catch (error) {
    next(error);
  }
}
router.get('/search', handleSearch);
router.get('/:provider/search', handleSearch);

// 2. Details endpoints
async function handleDetail(req, res, next) {
  const { slug } = req.params;
  const provider = req.params.provider || 'zonatmoto';
  try {
    // 1. Intentar obtener de la caché local primero
    const cached = cacheHelper.get(provider, slug);
    if (cached) {
      console.log(`[Cache] Hit en detalles para ${provider}:${slug}`);
      const detail = { ...cached }; // Copia superficial para evitar mutar la caché en memoria
      detail.cover = getProxyUrl(req, detail.cover);
      detail.provider = provider;
      
      return res.json({
        status: 'success',
        data: detail
      });
    }

    console.log(`[Cache] Miss en detalles para ${provider}:${slug}. Consultando web...`);
    const service = getServiceProvider(req);
    const detail = await service.getContentInfo(slug);
    
    // Guardar en la caché local ANTES de aplicar el proxy para almacenar la URL original
    if (detail) {
      cacheHelper.set(provider, slug, detail);
      
      // Aplicar proxy para la respuesta HTTP clonando el objeto
      const resDetail = { ...detail };
      resDetail.cover = getProxyUrl(req, resDetail.cover);
      resDetail.provider = provider;
      
      return res.json({
        status: 'success',
        data: resDetail
      });
    }

    res.json({
      status: 'success',
      data: detail
    });
  } catch (error) {
    next(error);
  }
}
router.get('/detail/:slug', handleDetail);
router.get('/:provider/detail/:slug', handleDetail);

// 3. Chapter pages endpoints
async function handleChapter(req, res, next) {
  const { mangaSlug, chapterSlug } = req.params;
  const provider = req.params.provider || 'zonatmoto';
  const cacheKey = `pages:${mangaSlug}:${chapterSlug}`;
  
  try {
    // 1. Try to read from the persistent cache helper
    const cachedPages = cacheHelper.get(provider, cacheKey);
    if (cachedPages) {
      console.log(`[Cache] Hit en páginas de capítulo para ${provider}:${cacheKey}`);
      const proxiedPages = cachedPages.map(p => getProxyUrl(req, p));
      return res.json({
        status: 'success',
        results: proxiedPages.length,
        data: proxiedPages
      });
    }
    
    console.log(`[Cache] Miss en páginas de capítulo para ${provider}:${cacheKey}. Consultando web...`);
    const service = getServiceProvider(req);
    const pages = await service.getChapterPages(mangaSlug, chapterSlug);
    
    // Store original pages in cache before applying proxy wrappers
    if (pages && pages.length > 0) {
      cacheHelper.set(provider, cacheKey, pages);
    }
    
    // Wrap pages in proxy URL
    const proxiedPages = pages.map(p => getProxyUrl(req, p));

    res.json({
      status: 'success',
      results: proxiedPages.length,
      data: proxiedPages
    });
  } catch (error) {
    next(error);
  }
}
router.get('/chapter/:mangaSlug/:chapterSlug', handleChapter);
router.get('/:provider/chapter/:mangaSlug/:chapterSlug', handleChapter);

module.exports = router;
