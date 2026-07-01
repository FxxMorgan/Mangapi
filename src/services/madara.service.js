const cheerio = require('cheerio');
const { fetchWithCookies } = require('../utils/http');
const { ApiError } = require('../utils/api-error');

class MadaraService {
  constructor(baseUrl) {
    this.baseUrl = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
  }

  getAbsoluteUrl(path) {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) {
      return path;
    }
    return `${this.baseUrl}${path.startsWith('/') ? '' : '/'}${path}`;
  }

  async searchContent(query, filters = {}) {
    if (!query) {
      return [];
    }

    const url = `${this.baseUrl}/?s=${encodeURIComponent(query)}&post_type=wp-manga`;
    
    try {
      const html = await fetchWithCookies(url, 'GET');
      const $ = cheerio.load(html);
      const results = [];

      $('.c-tabs-item__content').each((_, el) => {
        const titleEl = $(el).find('.post-title a');
        const title = titleEl.text().trim();
        const href = titleEl.attr('href') || '';
        const img = $(el).find('img').attr('src') || $(el).find('img').attr('data-src') || $(el).find('img').attr('data-lazy-src') || '';
        
        const genres = [];
        $(el).find('.mg_genres .summary-content a').each((_, a) => genres.push($(a).text().trim()));
        const author = $(el).find('.mg_author .summary-content a').text().trim();
        const status = $(el).find('.mg_status .summary-content').text().trim();
        
        if (title && href) {
          const parts = href.split('/manga/');
          if (parts.length > 1) {
            const slug = parts[1].split('/')[0];
            results.push({
              id: slug,
              slug,
              title,
              cover: this.getAbsoluteUrl(img),
              genres,
              author,
              status,
              url: href
            });
          }
        }
      });

      let finalResults = results;
      
      // Filtrar por géneros en memoria
      if (filters.genres) {
        const filterGenreNames = filters.genres.split(',').map(g => g.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
        finalResults = finalResults.filter(item => {
          const itemGenres = (item.genres || []).map(g => g.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
          return filterGenreNames.every(fg => itemGenres.some(ig => ig.includes(fg) || fg.includes(ig)));
        });
      }
      
      // Filtrar por tipo (manga, manhwa, manhua)
      if (filters.type) {
        const type = filters.type.toLowerCase();
        finalResults = finalResults.filter(item => {
          const title = item.title.toLowerCase();
          const genresStr = (item.genres || []).join(' ').toLowerCase();
          if (type === 'manhwa') {
            return title.includes('manhwa') || genresStr.includes('manhwa') || genresStr.includes('coreano');
          }
          if (type === 'manhua') {
            return title.includes('manhua') || genresStr.includes('manhua') || genresStr.includes('chino');
          }
          if (type === 'manga') {
            return !title.includes('manhwa') && !title.includes('manhua') && !genresStr.includes('manhwa') && !genresStr.includes('manhua');
          }
          return true;
        });
      }
      
      // Filtrar por estado
      if (filters.status) {
        const status = filters.status.toLowerCase();
        finalResults = finalResults.filter(item => {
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

      return finalResults;
    } catch (error) {
      console.error(`Error in Madara searchContent for ${this.baseUrl}:`, error);
      throw new ApiError(500, `Error buscando manga en ${this.baseUrl}: ${error.message}`);
    }
  }

  async getContentInfo(slug) {
    if (!slug) {
      throw new ApiError(400, "El slug del manga es requerido");
    }

    const url = `${this.baseUrl}/manga/${slug}/`;
    
    try {
      const html = await fetchWithCookies(url, 'GET');
      const $ = cheerio.load(html);
      
      const title = $('.post-title h1').text().trim() || $('h1').text().replace(/manga/i, '').replace(/\s+/g, ' ').trim();
      if (!title) {
        throw new ApiError(404, `Manga no encontrado en ${this.baseUrl}`);
      }

      const cover = $('.summary_image img').attr('src') || $('.summary_image img').attr('data-src') || $('.summary_image img').attr('data-lazy-src') || '';
      
      let author = '';
      let artist = '';
      let status = '';
      const genres = [];
      
      $('.post-content_item').each((_, el) => {
        const heading = $(el).find('.summary-heading h5').text().trim().toLowerCase();
        const val = $(el).find('.summary-content');
        
        if (heading.includes('autor') || heading.includes('author')) {
          author = val.find('a').text().trim() || val.text().trim();
        } else if (heading.includes('artista') || heading.includes('artist')) {
          artist = val.find('a').text().trim() || val.text().trim();
        } else if (heading.includes('estado') || heading.includes('status')) {
          status = val.text().trim();
        } else if (heading.includes('género') || heading.includes('gênero') || heading.includes('genres')) {
          val.find('a').each((_, a) => genres.push($(a).text().trim()));
        }
      });

      if (genres.length === 0) {
        $('.genres-content a, .post-content_item a[href*="manga-genre"]').each((_, a) => genres.push($(a).text().trim()));
      }
      
      const synopsis = $('.description-summary .summary__content').text().trim() || 
                       $('.manga-excerpt').text().trim() || 
                       $('.summary__content').text().trim() || 
                       $('.post-content p').text().trim() || '';

      // Obtener capítulos mediante AJAX
      const ajaxUrl = `${this.baseUrl}/manga/${slug}/ajax/chapters/`;
      const ajaxHtml = await fetchWithCookies(ajaxUrl, 'POST');
      const $ajax = cheerio.load(ajaxHtml);
      
      const chapters = [];
      $ajax('.wp-manga-chapter').each((_, el) => {
        const link = $ajax(el).find('a');
        const href = link.attr('href') || '';
        const name = link.text().trim();
        if (href) {
          const parts = href.split('/manga/');
          if (parts.length > 1) {
            const chapterParts = parts[1].split('/');
            const chapterSlug = chapterParts[1];
            if (chapterSlug) {
              chapters.push({
                name,
                slug: chapterSlug,
                url: href
              });
            }
          }
        }
      });

      return {
        id: slug,
        slug,
        title,
        cover: this.getAbsoluteUrl(cover),
        author,
        artist,
        status,
        genres,
        synopsis,
        chapters
      };
    } catch (error) {
      console.error(`Error in Madara getContentInfo for ${slug} on ${this.baseUrl}:`, error);
      if (error.statusCode) throw error;
      throw new ApiError(500, `Error obteniendo detalles del manga de ${this.baseUrl}: ${error.message}`);
    }
  }

  async getChapterPages(mangaSlug, chapterSlug) {
    if (!mangaSlug || !chapterSlug) {
      throw new ApiError(400, "Los parámetros mangaSlug y chapterSlug son requeridos");
    }

    const url = `${this.baseUrl}/manga/${mangaSlug}/${chapterSlug}/`;
    
    try {
      const html = await fetchWithCookies(url, 'GET');
      const $ = cheerio.load(html);
      const images = [];
      
      $('.reading-content img, .page-break img').each((_, el) => {
        const src = $(el).attr('src') || $(el).attr('data-src') || $(el).attr('data-lazy-src') || '';
        if (src && !src.includes('logo')) {
          images.push(this.getAbsoluteUrl(src.trim()));
        }
      });

      return images;
    } catch (error) {
      console.error(`Error in Madara getChapterPages for ${mangaSlug}/${chapterSlug} on ${this.baseUrl}:`, error);
      throw new ApiError(500, `Error obteniendo imágenes del capítulo en ${this.baseUrl}: ${error.message}`);
    }
  }
}

module.exports = MadaraService;
