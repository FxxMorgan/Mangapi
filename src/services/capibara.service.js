const { fetchWithCookies } = require('../utils/http');
const { ApiError } = require('../utils/api-error');

let globalCustomMangasCache = null;
let globalCustomMangasCacheTime = 0;
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

class CapibaraService {
  constructor(orgSlug) {
    this.orgSlug = orgSlug || 'capibaratraductor';
    this.baseUrl = 'https://capibaratraductor.com';
  }

  async getCustomMangas() {
    if (globalCustomMangasCache && (Date.now() - globalCustomMangasCacheTime < CACHE_DURATION)) {
      return globalCustomMangasCache;
    }
    
    try {
      const urlSfw = `${this.baseUrl}/api/manga-custom?limit=2000&nsfw=false`;
      const urlNsfw = `${this.baseUrl}/api/manga-custom?limit=2000&nsfw=true`;
      
      console.log('[CapibaraService] Cargando catálogos SFW y NSFW...');
      const [bodySfw, bodyNsfw] = await Promise.all([
        fetchWithCookies(urlSfw, 'GET'),
        fetchWithCookies(urlNsfw, 'GET')
      ]);
      
      const jsonSfw = JSON.parse(bodySfw);
      const jsonNsfw = JSON.parse(bodyNsfw);
      
      const itemsSfw = (jsonSfw.data && jsonSfw.data.items) ? jsonSfw.data.items : [];
      const itemsNsfw = (jsonNsfw.data && jsonNsfw.data.items) ? jsonNsfw.data.items : [];
      
      const allItems = [...itemsSfw, ...itemsNsfw];
      const uniqueItems = [];
      const seenIds = new Set();
      
      for (const item of allItems) {
        if (!seenIds.has(item.id)) {
          seenIds.add(item.id);
          uniqueItems.push(item);
        }
      }
      
      globalCustomMangasCache = uniqueItems;
      globalCustomMangasCacheTime = Date.now();
      console.log(`[CapibaraService] Caché cargada con ${globalCustomMangasCache.length} obras (SFW y NSFW).`);
      return globalCustomMangasCache;
    } catch (err) {
      console.error('[CapibaraService] Error cargando catálogo manga-custom:', err.message);
      if (globalCustomMangasCache) return globalCustomMangasCache;
    }
    return [];
  }

  async resolveOrgHeader(mangaSlug) {
    if (this.orgSlug !== 'capibaratraductor') {
      return this.orgSlug;
    }
    const items = await this.getCustomMangas();
    const found = items.find(item => 
      (item.manga?.slug === mangaSlug) || 
      (item.slug === mangaSlug) || 
      (String(item.mangaId) === mangaSlug) || 
      (String(item.id) === mangaSlug)
    );
    if (found && found.organization?.slug) {
      return found.organization.slug;
    }
    return 'senshimanga'; // Default fallback
  }

  async searchContent(query, filters = {}) {
    const allItems = await this.getCustomMangas();
    let results = allItems;

    // Filter by organization if not global
    if (this.orgSlug !== 'capibaratraductor') {
      results = results.filter(item => 
        item.organization?.slug === this.orgSlug
      );
    }

    // Filter by query (title/description)
    if (query) {
      const q = query.toLowerCase();
      results = results.filter(item => 
        (item.title && item.title.toLowerCase().includes(q)) || 
        (item.description && item.description.toLowerCase().includes(q)) ||
        (item.manga?.slug && item.manga.slug.toLowerCase().includes(q))
      );
    }

    // Filter by genre
    if (filters.genres) {
      const filterGenreNames = filters.genres.split(',').map(g => g.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
      results = results.filter(item => {
        const itemGenres = (item.genres || []).map(g => g.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
        return filterGenreNames.every(fg => itemGenres.some(ig => ig.includes(fg) || fg.includes(ig)));
      });
    }

    // Filter by type (manga, manhwa, manhua)
    if (filters.type) {
      const type = filters.type.toLowerCase();
      results = results.filter(item => {
        const itemType = (item.workType || '').toLowerCase();
        return itemType === type;
      });
    }

    // Filter by status
    if (filters.status) {
      const status = filters.status.toLowerCase();
      results = results.filter(item => {
        const itemStatus = (item.status || '').toLowerCase();
        if (status === 'ongoing') {
          return itemStatus.includes('ongoing') || itemStatus.includes('en curso') || itemStatus.includes('activo');
        }
        if (status === 'completed') {
          return itemStatus.includes('completed') || itemStatus.includes('completado') || itemStatus.includes('finalizado');
        }
        return true;
      });
    }

    // Sort/Order by
    if (filters.orderBy === 'title') {
      results.sort((a, b) => a.title.localeCompare(b.title));
    } else {
      // Default: sort by lastChapterAt or updatedAt descending
      results.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    }

    // Map results
    return results.map(item => ({
      id: item.manga?.slug || item.slug,
      slug: item.manga?.slug || item.slug,
      title: item.title,
      cover: item.imageUrl || item.bannerUrl || '',
      genres: item.genres ? item.genres.map(g => g.name) : [],
      status: item.status === 'ongoing' ? 'En curso' : 'Finalizado',
      author: item.manga?.authors ? item.manga.authors.map(a => a.name).join(', ') : '',
      url: `${this.baseUrl}/${item.organization?.slug || this.orgSlug}/manga/${item.manga?.slug || item.slug}`
    }));
  }

  async getContentInfo(slug) {
    if (!slug) {
      throw new ApiError(400, "El slug del manga es requerido");
    }

    const orgHeader = await this.resolveOrgHeader(slug);
    const url = `${this.baseUrl}/api/manga-custom/${slug}`;
    const headers = {
      'x-organization': orgHeader,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    };

    try {
      const resRaw = await fetchWithCookies(url, 'GET', '', headers);
      const res = JSON.parse(resRaw);
      if (!res || !res.data) {
        throw new ApiError(404, `Manga '${slug}' no encontrado en Capibara Traductor.`);
      }

      const detail = res.data;
      return {
        id: slug,
        slug: slug,
        title: detail.title || detail.manga?.title,
        cover: detail.imageUrl || detail.bannerUrl || '',
        author: detail.manga?.authors ? detail.manga.authors.map(a => a.name).join(', ') : 'Desconocido',
        artist: '',
        status: detail.status === 'ongoing' ? 'En curso' : 'Finalizado',
        genres: detail.genres ? detail.genres.map(g => g.name) : [],
        synopsis: detail.description || detail.shortDescription || detail.manga?.description || '',
        chapters: detail.chapters ? detail.chapters.map(ch => ({
          name: ch.title || `Capítulo ${ch.number}`,
          slug: String(ch.number),
          url: `${this.baseUrl}/${detail.organization?.slug || orgHeader}/manga/${slug}/chapters/${ch.number}`
        })) : []
      };
    } catch (err) {
      console.error(`[CapibaraService] Error in getContentInfo for ${slug}:`, err.message);
      if (err.statusCode) throw err;
      throw new ApiError(500, `Error obteniendo detalles del manga de Capibara Traductor: ${err.message}`);
    }
  }

  async getChapterPages(mangaSlug, chapterSlug) {
    if (!mangaSlug || !chapterSlug) {
      throw new ApiError(400, "Los parámetros mangaSlug y chapterSlug son requeridos");
    }

    const orgHeader = await this.resolveOrgHeader(mangaSlug);
    const url = `${this.baseUrl}/api/manga-custom/${mangaSlug}/chapter/${chapterSlug}/pages`;
    const headers = {
      'x-organization': orgHeader,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Referer': `${this.baseUrl}/${orgHeader}/manga/${mangaSlug}/chapters/${chapterSlug}`
    };

    try {
      const resRaw = await fetchWithCookies(url, 'GET', '', headers);
      const res = JSON.parse(resRaw);
      if (!res || !res.data) {
        throw new ApiError(404, `Páginas no encontradas para el capítulo ${chapterSlug} de ${mangaSlug}`);
      }

      // Map array of objects to array of string URLs
      return res.data.map(p => p.imageUrl);
    } catch (err) {
      console.error(`[CapibaraService] Error in getChapterPages for ${mangaSlug}/${chapterSlug}:`, err.message);
      if (err.statusCode) throw err;
      throw new ApiError(500, `Error obteniendo páginas del capítulo en Capibara Traductor: ${err.message}`);
    }
  }
}

module.exports = CapibaraService;
