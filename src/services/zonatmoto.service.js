const { fetchWithCookies } = require('../utils/http');
const { ApiError } = require('../utils/api-error');
const { getSourceBaseUrl } = require('../utils/key-helper');

const getBaseUrl = () => getSourceBaseUrl('1900395790630760038', 'https://zonatmo.to');
const getApiUrl = () => `${getBaseUrl()}/wp-api/api`;

const getHeaders = () => ({
  'X-App': 'manga',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
});

// Mapa estático de géneros como respaldo
const genreMap = {
  "2": "Acción",
  "3": "Aventura",
  "4": "Comedia",
  "5": "Fantasía",
  "6": "Magia",
  "7": "Sobrenatural",
  "8": "Harem",
  "15": "Drama",
  "16": "Romance",
  "21": "Ciencia Ficción",
  "22": "Girls Love",
  "23": "Vida Escolar",
  "26": "Artes Marciales",
  "32": "Ecchi",
  "33": "Recuentos de la vida",
  "36": "Psicológico",
  "40": "Misterio",
  "41": "Crimen",
  "46": "Tragedia",
  "49": "Thriller",
  "60": "Reencarnación",
  "81": "Historia",
  "82": "Horror",
  "88": "Demonios",
  "103": "Boys Love",
  "112": "Supervivencia",
  "116": "Superpoderes",
  "181": "Gore",
  "183": "Género Bender",
  "861": "Apocalíptico",
  "1027": "Familia"
};

/**
  * Convierte IDs de géneros a sus nombres correspondientes
  */
function mapGenres(genresArray) {
  if (!Array.isArray(genresArray)) return [];
  return genresArray.map(g => {
    if (typeof g === 'object' && g !== null) {
      return g.name || '';
    }
    return genreMap[String(g)] || String(g);
  }).filter(Boolean);
}

/**
 * Obtiene el nombre del autor de forma segura
 */
function getAuthorName(author) {
  if (!author) return '';
  if (Array.isArray(author)) {
    return author.map(a => typeof a === 'object' ? a.name : a).join(', ');
  }
  if (typeof author === 'object') {
    return author.name || '';
  }
  return String(author);
}

/**
 * Convierte nombres de géneros a IDs de Zonatmo
 */
function getGenreIds(genresParam) {
  if (!genresParam) return '';
  const names = genresParam.split(',');
  return names
    .map(name => {
      const normalized = name.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      for (const [id, gName] of Object.entries(genreMap)) {
        const normGName = gName.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        if (normGName === normalized || normGName.includes(normalized)) {
          return id;
        }
      }
      return null;
    })
    .filter(Boolean)
    .join(',');
}

/**
 * Busca mangas/manhwas en Zonatmo
 */
async function searchContent(query, filters = {}) {
  const genres = getGenreIds(filters.genres);
  const type = filters.type || '';
  const status = filters.status || '';
  const orderBy = filters.orderBy || 'recently_updated';
  const order = filters.order || 'desc';

  let url = `${getApiUrl()}/listing/manga?postsPerPage=24&page=1&orderBy=${orderBy}&order=${order}`;
  if (query) {
    url += `&search=${encodeURIComponent(query)}`;
  }
  if (genres) {
    url += `&genres=${encodeURIComponent(genres)}`;
  }
  if (type) {
    url += `&type=${encodeURIComponent(type)}`;
  }
  if (status) {
    url += `&status=${encodeURIComponent(status)}`;
  }

  try {
    const body = await fetchWithCookies(url, 'GET', '', getHeaders());
    const json = JSON.parse(body);
    const items = json.data?.items || [];
    const baseUrl = getBaseUrl();

    return items.map(item => {
      const coverUrl = item.cover ? `${baseUrl}/wp-content/uploads/${item.cover.replace(/^\//, '')}` : '';
      return {
        id: item.slug,
        slug: item.slug,
        title: item.title,
        cover: coverUrl,
        genres: mapGenres(item.genres),
        author: getAuthorName(item.author),
        status: item.status || '',
        url: `${baseUrl}/manga/${item.slug}`
      };
    });
  } catch (error) {
    console.error("Error in Zonatmo searchContent:", error);
    throw new ApiError(500, `Error buscando manga en Zonatmo: ${error.message}`);
  }
}

/**
 * Realiza peticiones GET con reintentos
 */
async function fetchWithRetry(url, timeoutMs = 8000, retries = 2) {
  for (let i = 0; i <= retries; i++) {
    try {
      return await fetchWithCookies(url, 'GET', '', getHeaders(), timeoutMs);
    } catch (err) {
      if (i === retries) throw err;
      console.warn(`[Zonatmo] Reintento ${i + 1}/${retries} para la URL ${url} debido al error: ${err.message}`);
      await new Promise(resolve => setTimeout(resolve, 300 * (i + 1)));
    }
  }
}

/**
 * Realiza peticiones en paralelo en lotes pequeños para evitar ETIMEDOUT o sobrecarga del servidor
 */
async function fetchInBatches(urls, batchSize = 3) {
  const results = [];
  for (let i = 0; i < urls.length; i += batchSize) {
    const batch = urls.slice(i, i + batchSize);
    const batchPromises = batch.map(url =>
      fetchWithRetry(url)
        .then(body => JSON.parse(body))
        .then(json => json.data?.items || [])
        .catch(err => {
          console.error(`[Zonatmo] Error al cargar lote de capítulos para ${url}:`, err.message);
          return [];
        })
    );
    const batchResults = await Promise.all(batchPromises);
    results.push(...batchResults);
  }
  return results.flat();
}

/**
 * Obtiene los detalles de un manga y su lista de capítulos completa
 */
async function getContentInfo(slug) {
  if (!slug) {
    throw new ApiError(400, "El slug del manga es requerido");
  }

  const detailUrl = `${getApiUrl()}/single/manga/${slug}`;
  const chaptersUrl = `${getApiUrl()}/single/manga/${slug}/chapters?page=1&postsPerPage=25&order=desc`;
  const baseUrl = getBaseUrl();

  try {
    const [detailBody, chaptersBody] = await Promise.all([
      fetchWithCookies(detailUrl, 'GET', '', getHeaders()),
      fetchWithCookies(chaptersUrl, 'GET', '', getHeaders())
    ]);

    const detailJson = JSON.parse(detailBody);
    if (detailJson.error || !detailJson.data) {
      throw new ApiError(404, "Manga no encontrado en Zonatmo");
    }

    const mangaData = detailJson.data;
    const chaptersJson = JSON.parse(chaptersBody);
    let chapterItems = chaptersJson.data?.items || [];
    
    // Paginación de capítulos
    const pagination = chaptersJson.data?.pagination || {};
    const totalPages = pagination.total_pages || 1;
    if (totalPages > 1) {
      const urls = [];
      for (let p = 2; p <= totalPages; p++) {
        urls.push(`${getApiUrl()}/single/manga/${slug}/chapters?page=${p}&postsPerPage=25&order=desc`);
      }
      const remainingItems = await fetchInBatches(urls, 3);
      chapterItems = chapterItems.concat(remainingItems);
    }

    const coverUrl = mangaData.cover ? `${baseUrl}/wp-content/uploads/${mangaData.cover.replace(/^\//, '')}` : '';
    
    const chapters = chapterItems.map(item => ({
      name: item.title || `Capítulo ${item.chapter_number}`,
      slug: item.slug,
      url: `${baseUrl}/manga/${slug}/${item.slug}`
    }));

    return {
      id: slug,
      slug,
      title: mangaData.title,
      cover: coverUrl,
      author: getAuthorName(mangaData.author),
      artist: '',
      status: mangaData.status || '',
      genres: mapGenres(mangaData.genres),
      synopsis: mangaData.overview || '',
      chapters
    };
  } catch (error) {
    console.error(`Error in Zonatmo getContentInfo for ${slug}:`, error);
    if (error.statusCode) throw error;
    throw new ApiError(500, `Error obteniendo detalles del manga de Zonatmo: ${error.message}`);
  }
}

/**
 * Obtiene las páginas de imágenes de un capítulo específico
 */
async function getChapterPages(mangaSlug, chapterSlug) {
  if (!mangaSlug || !chapterSlug) {
    throw new ApiError(400, "Los parámetros mangaSlug y chapterSlug son requeridos");
  }

  const url = `${getApiUrl()}/single/manga/${mangaSlug}/${chapterSlug}`;
  
  try {
    const body = await fetchWithCookies(url, 'GET', '', getHeaders());
    const json = JSON.parse(body);
    
    if (json.error || !json.data || !json.data.chapter) {
      throw new ApiError(404, "Capítulo no encontrado en Zonatmo");
    }

    const chapterData = json.data.chapter;
    const images = chapterData.images || [];
    const jit = chapterData.jit;
    const cdnUrl = 'https://cdn.zonatmo.to';

    return images.map(img => {
      return `${cdnUrl}/manga/${jit}/${img.image_url}`;
    });
  } catch (error) {
    console.error(`Error in Zonatmo getChapterPages for ${mangaSlug}/${chapterSlug}:`, error);
    if (error.statusCode) throw error;
    throw new ApiError(500, `Error obteniendo imágenes del capítulo de Zonatmo: ${error.message}`);
  }
}

module.exports = {
  searchContent,
  getContentInfo,
  getChapterPages
};
