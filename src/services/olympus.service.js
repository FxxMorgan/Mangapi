const { fetchWithCookies } = require('../utils/http');
const { ApiError } = require('../utils/api-error');
const { getSourceBaseUrl } = require('../utils/key-helper');

const getBaseUrl = () => getSourceBaseUrl('1596411039134168890', 'https://olympusxyz.com');
const getDashboardUrl = () => getBaseUrl().replace('https://', 'https://dashboard.');

// Cache for search catalog
let seriesList = [];
let lastFetchTime = 0;
const CACHE_DURATION = 60 * 60 * 1000; // 1 hour

/**
 * Se asegura de cargar el listado general en memoria para búsquedas instantáneas
 */
async function ensureSeriesList() {
  const now = Date.now();
  if (seriesList.length > 0 && (now - lastFetchTime) < CACHE_DURATION) {
    return;
  }

  try {
    const resRaw = await fetchWithCookies(`${getBaseUrl()}/api/series/list`, 'GET', '', {
      'Referer': `${getBaseUrl()}/`
    });
    const res = JSON.parse(resRaw);
    if (res && res.data) {
      seriesList = res.data.filter(item => item.type === 'comic');
      lastFetchTime = now;
      console.log(`[Olympus Service] Loaded ${seriesList.length} comics into search cache.`);
    }
  } catch (err) {
    console.error("[Olympus Service] Error loading series list:", err);
    if (seriesList.length === 0) {
      throw new ApiError(500, `No se pudo conectar con el catálogo de Olympus Scanlation: ${err.message}`);
    }
  }
}

/**
 * Filtra los mangas en memoria basados en la consulta y filtros opcionales
 */
async function searchContent(query, filters = {}) {
  await ensureSeriesList();
  
  let results = seriesList;
  
  if (query) {
    const qLower = query.toLowerCase();
    results = results.filter(item => 
      item.name.toLowerCase().includes(qLower) ||
      item.slug.toLowerCase().includes(qLower)
    );
  }

  // Filtrar por tipo (manga, manhwa, manhua) usando heurística sobre el nombre o slug
  if (filters.type) {
    const type = filters.type.toLowerCase();
    results = results.filter(item => {
      const name = item.name.toLowerCase();
      const slug = item.slug.toLowerCase();
      if (type === 'manhwa') {
        return name.includes('manhwa') || slug.includes('manhwa') || name.includes('coreano');
      }
      if (type === 'manhua') {
        return name.includes('manhua') || slug.includes('manhua') || name.includes('chino');
      }
      if (type === 'manga') {
        return !name.includes('manhwa') && !name.includes('manhua') && !slug.includes('manhwa') && !slug.includes('manhua');
      }
      return true;
    });
  }

  // Limitar resultados máximos a 40 para evitar respuestas sobredimensionadas si no hay consulta
  results = results.slice(0, 40);

  return results.map(item => ({
    id: item.slug,
    slug: item.slug,
    title: item.name.trim(),
    cover: item.cover,
    genres: [],
    author: '',
    status: '',
    url: `${getBaseUrl()}/series/comic-${item.slug}`
  }));
}


/**
 * Obtiene los detalles de un manga y todos sus capítulos iterando las páginas de la API
 */
async function getContentInfo(slug) {
  if (!slug) {
    throw new ApiError(400, "El slug del manga es requerido");
  }

  try {
    // 1. Obtener detalles del manga
    const detailRaw = await fetchWithCookies(`${getBaseUrl()}/api/series/${slug}?type=comic`, 'GET', '', {
      'Referer': `${getBaseUrl()}/`
    });
    const detail = JSON.parse(detailRaw);

    if (!detail || !detail.data) {
      throw new ApiError(404, "Manga no encontrado en Olympus Scanlation");
    }

    const data = detail.data;
    const title = data.name.trim();
    const cover = data.cover;
    const synopsis = data.summary ? data.summary.trim() : '';
    const status = data.status === 1 ? 'Activo' : 'Finalizado';
    const genres = (data.genres || []).map(g => g.name.trim());

    // 2. Obtener la primera página de capítulos
    const firstPageRaw = await fetchWithCookies(
      `${getDashboardUrl()}/api/series/${slug}/chapters?page=1&direction=desc&type=comic`,
      'GET',
      '',
      { 'Referer': `${getBaseUrl()}/` }
    );
    const firstPageJson = JSON.parse(firstPageRaw);
    const chapters = [];
    
    if (firstPageJson && firstPageJson.data && firstPageJson.data.length > 0) {
      firstPageJson.data.forEach(ch => {
        const chName = ch.name.trim();
        chapters.push({
          name: chName.toLowerCase().includes('cap') ? chName : `Capítulo ${chName}`,
          slug: ch.id.toString(), // El slug para la API es el ID del capítulo
          url: `${getBaseUrl()}/capitulo/${ch.id}/comic-${slug}`
        });
      });

      // Si hay más capítulos en total, traer las demás páginas en paralelo (en lotes pequeños)
      const meta = firstPageJson.meta || {};
      const totalItems = meta.total || chapters.length;
      const perPage = firstPageJson.data.length; // Usualmente 10 o 15
      const totalPages = Math.ceil(totalItems / perPage);

      if (totalPages > 1) {
        const pageUrls = [];
        for (let p = 2; p <= totalPages; p++) {
          pageUrls.push(`${getDashboardUrl()}/api/series/${slug}/chapters?page=${p}&direction=desc&type=comic`);
        }

        // Fetch en lotes de 3 para no saturar al proveedor
        const batchSize = 3;
        for (let i = 0; i < pageUrls.length; i += batchSize) {
          const batch = pageUrls.slice(i, i + batchSize);
          const batchPromises = batch.map(url =>
            fetchWithCookies(url, 'GET', '', { 'Referer': `${getBaseUrl()}/` })
              .then(raw => JSON.parse(raw))
              .then(json => json.data || [])
              .catch(err => {
                console.error(`[Olympus] Error obteniendo página de capítulos de la URL ${url}:`, err.message);
                return [];
              })
          );
          const batchResults = await Promise.all(batchPromises);
          
          for (const items of batchResults) {
            items.forEach(ch => {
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
    }

    return {
      id: slug,
      slug,
      title,
      cover,
      author: data.team ? data.team.name : 'Desconocido',
      artist: '',
      status,
      genres,
      synopsis,
      chapters
    };
  } catch (error) {
    console.error(`Error in Olympus Scanlation getContentInfo for ${slug}:`, error);
    if (error.statusCode) throw error;
    throw new ApiError(500, `Error obteniendo detalles del manga en Olympus Scanlation: ${error.message}`);
  }
}

/**
 * Obtiene las imágenes de un capítulo a partir del ID
 */
async function getChapterPages(mangaSlug, chapterId) {
  if (!mangaSlug || !chapterId) {
    throw new ApiError(400, "Los parámetros mangaSlug y chapterId son requeridos");
  }

  try {
    const pagesRaw = await fetchWithCookies(
      `${getBaseUrl()}/api/capitulo/comic-${mangaSlug}/${chapterId}`,
      'GET',
      '',
      { 'Referer': `${getBaseUrl()}/` }
    );
    const pagesJson = JSON.parse(pagesRaw);

    if (!pagesJson || !pagesJson.chapter || !pagesJson.chapter.pages) {
      throw new ApiError(404, "Páginas del capítulo no encontradas");
    }

    return pagesJson.chapter.pages;
  } catch (error) {
    console.error(`Error in Olympus Scanlation getChapterPages for ${mangaSlug}/${chapterId}:`, error);
    if (error.statusCode) throw error;
    throw new ApiError(500, `Error obteniendo imágenes del capítulo en Olympus Scanlation: ${error.message}`);
  }
}

module.exports = {
  searchContent,
  getContentInfo,
  getChapterPages
};
