// App State
const state = {
  currentView: 'home', // 'home', 'grid', 'reader', 'library'
  searchQuery: '',
  selectedManga: null, // full details JSON object
  currentChapters: [], // array of { name, slug, url }
  currentChapterIndex: -1, // index in currentChapters
  recommendedManga: null,
  activeProvider: 'all',
  readerMode: 'cascade', // 'cascade', 'ltr', 'rtl'
  currentPageIndex: 0,
  readerPages: [],
  favorites: [],
  history: {},
  theme: 'dark',
  brightness: 100,
  readerWidth: '800px'
};

// Elements
const el = {
  homeView: document.getElementById('home-view'),
  gridView: document.getElementById('grid-view'),
  readerView: document.getElementById('reader-view'),
  libraryView: document.getElementById('library-view'),
  
  navHome: document.getElementById('nav-item-home'),
  navSearch: document.getElementById('nav-item-search'),
  navLibrary: document.getElementById('nav-item-library'),
  
  searchForm: document.getElementById('search-form'),
  searchInput: document.getElementById('search-input'),
  
  heroTitle: document.getElementById('hero-title'),
  heroStatus: document.getElementById('hero-status'),
  heroSynopsis: document.getElementById('hero-synopsis'),
  heroBanner: document.getElementById('hero-banner'),
  heroReadBtn: document.getElementById('hero-read-btn'),
  
  carouselNovedades: document.getElementById('carousel-novedades'),
  carouselPopulares: document.getElementById('carousel-populares'),
  carouselAccion: document.getElementById('carousel-accion'),
  
  resultsTitle: document.getElementById('results-title'),
  resultsCount: document.getElementById('results-count'),
  resultsLoading: document.getElementById('results-loading'),
  resultsEmpty: document.getElementById('results-empty'),
  resultsGrid: document.getElementById('results-grid'),
  
  libraryCount: document.getElementById('library-count'),
  libraryEmpty: document.getElementById('library-empty'),
  libraryGrid: document.getElementById('library-grid'),
  
  rowHistory: document.getElementById('row-history'),
  carouselHistory: document.getElementById('carousel-history'),
  
  detailsModal: document.getElementById('details-modal'),
  modalBackdrop: document.getElementById('modal-backdrop'),
  btnCloseModal: document.getElementById('btn-close-modal'),
  detailsPoster: document.getElementById('details-poster'),
  detailsTitle: document.getElementById('details-title'),
  detailsAuthor: document.getElementById('details-author'),
  detailsStatus: document.getElementById('details-status'),
  detailsGenres: document.getElementById('details-genres'),
  detailsSynopsis: document.getElementById('details-synopsis'),
  chaptersCount: document.getElementById('chapters-count'),
  chaptersGrid: document.getElementById('chapters-grid'),
  btnModalResume: document.getElementById('btn-modal-resume'),
  btnModalFavorite: document.getElementById('btn-modal-favorite'),
  favIcon: document.getElementById('fav-icon'),
  favText: document.getElementById('fav-text'),
  
  btnReaderBack: document.getElementById('btn-reader-back'),
  readerMangaTitle: document.getElementById('reader-manga-title'),
  readerChapterTitle: document.getElementById('reader-chapter-title'),
  readerPageCounter: document.getElementById('reader-page-counter'),
  readerModeSelect: document.getElementById('reader-mode-select'),
  readerChapterSelect: document.getElementById('reader-chapter-select'),
  readerPageSliderBar: document.getElementById('reader-page-slider-bar'),
  readerPageRange: document.getElementById('reader-page-range'),
  readerPageRangeVal: document.getElementById('reader-page-range-val'),
  btnPrevChapter: document.getElementById('btn-prev-chapter'),
  btnNextChapter: document.getElementById('btn-next-chapter'),
  btnReaderSettings: document.getElementById('btn-reader-settings'),
  readerSettingsPanel: document.getElementById('reader-settings-panel'),
  readerBrightness: document.getElementById('reader-brightness'),
  readerWidthSelect: document.getElementById('reader-width-select'),
  readerLoading: document.getElementById('reader-loading'),
  webtoonContainer: document.getElementById('webtoon-container'),
  
  btnFooterPrev: document.getElementById('btn-footer-prev'),
  btnFooterNext: document.getElementById('btn-footer-next'),
  btnFooterBackDetail: document.getElementById('btn-footer-back-detail'),
  
  providerSelect: document.getElementById('provider-select'),
  statusText: document.querySelector('#status-badge .status-text'),
  
  menuToggleBtn: document.getElementById('menu-toggle-btn'),
  sidebarCloseBtn: document.getElementById('sidebar-close-btn'),
  sidebarBackdrop: document.getElementById('sidebar-backdrop'),
  appSidebar: document.getElementById('app-sidebar'),
  
  btnThemeToggle: document.getElementById('theme-toggle-btn'),
  themeToggleText: document.getElementById('theme-toggle-text'),

  // Filter bar
  filterGenre: document.getElementById('filter-genre'),
  filterType: document.getElementById('filter-type'),
  filterStatus: document.getElementById('filter-status'),
  filterOrder: document.getElementById('filter-order'),
  btnFilterApply: document.getElementById('btn-filter-apply'),
  btnFilterReset: document.getElementById('btn-filter-reset'),
  activeFiltersRow: document.getElementById('active-filters-row')
};

// Init
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initStorage();
  setupEventListeners();
  loadRecommendations();
});

// Setup Event Listeners
function setupEventListeners() {
  const closeSidebar = () => {
    if (el.appSidebar) el.appSidebar.classList.remove('open');
    if (el.sidebarBackdrop) el.sidebarBackdrop.classList.remove('active');
  };

  // Mobile menu toggle
  if (el.menuToggleBtn) {
    el.menuToggleBtn.addEventListener('click', () => {
      if (el.appSidebar) el.appSidebar.classList.add('open');
      if (el.sidebarBackdrop) el.sidebarBackdrop.classList.add('active');
    });
  }
  if (el.sidebarCloseBtn) {
    el.sidebarCloseBtn.addEventListener('click', closeSidebar);
  }
  if (el.sidebarBackdrop) {
    el.sidebarBackdrop.addEventListener('click', closeSidebar);
  }

  // Navigation
  el.navHome.addEventListener('click', () => {
    showView('home');
    closeSidebar();
  });
  el.navSearch.addEventListener('click', () => {
    el.searchInput.focus();
    showView('grid');
    const query = el.searchInput.value.trim();
    const filters = getActiveFilters();
    if (query || filters.genres || filters.type || filters.status) {
      state.searchQuery = query;
      triggerSearch(query, filters);
    } else {
      showEmptyState("Usa la barra de búsqueda o selecciona filtros para explorar mangas.");
    }
    closeSidebar();
  });
  if (el.navLibrary) {
    el.navLibrary.addEventListener('click', () => {
      showView('library');
      closeSidebar();
    });
  }
  
  // Theme toggler
  if (el.btnThemeToggle) {
    el.btnThemeToggle.addEventListener('click', () => {
      const nextTheme = state.theme === 'light' ? 'dark' : 'light';
      setTheme(nextTheme);
    });
  }
  
  // Search Form
  el.searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const query = el.searchInput.value.trim();
    const filters = getActiveFilters();
    if (query || filters.genres || filters.type || filters.status) {
      state.searchQuery = query;
      showView('grid');
      triggerSearch(query, filters);
      closeSidebar();
    } else {
      showView('grid');
      showEmptyState("Ingresa un término de búsqueda o selecciona al menos un filtro.");
    }
  });

  // Filter Apply button
  if (el.btnFilterApply) {
    el.btnFilterApply.addEventListener('click', () => {
      const query = el.searchInput.value.trim();
      const filters = getActiveFilters();
      state.searchQuery = query;
      showView('grid');
      if (query || filters.genres || filters.type || filters.status) {
        triggerSearch(query, filters);
      } else {
        // Browse by order only — default catalog view
        triggerSearch('', filters);
      }
    });
  }

  // Filter Reset button
  if (el.btnFilterReset) {
    el.btnFilterReset.addEventListener('click', () => {
      if (el.filterGenre) el.filterGenre.value = '';
      if (el.filterType) el.filterType.value = '';
      if (el.filterStatus) el.filterStatus.value = '';
      if (el.filterOrder) el.filterOrder.value = 'recently_updated';
      renderActiveFilterTags({});
      const query = el.searchInput.value.trim();
      if (query) triggerSearch(query, {});
    });
  }

  // Modal closing
  el.btnCloseModal.addEventListener('click', hideDetailsModal);
  el.modalBackdrop.addEventListener('click', hideDetailsModal);

  // Reader Controls
  el.btnReaderBack.addEventListener('click', () => {
    showView('home'); // fallback or return to previous view
    if (state.selectedManga) {
      showDetailsModal(state.selectedManga);
    }
  });
  
  el.btnFooterBackDetail.addEventListener('click', () => {
    if (state.selectedManga) {
      showView('home'); // fallback
      showDetailsModal(state.selectedManga);
    }
  });

  el.btnPrevChapter.addEventListener('click', loadPrevChapter);
  el.btnFooterPrev.addEventListener('click', loadPrevChapter);
  
  el.btnNextChapter.addEventListener('click', loadNextChapter);
  el.btnFooterNext.addEventListener('click', loadNextChapter);

  // Selector de modo de lectura
  el.readerModeSelect.addEventListener('change', (e) => {
    state.readerMode = e.target.value;
    
    // Toggle width row visibility in settings based on mode
    const widthRow = document.getElementById('setting-width-row');
    if (widthRow) {
      if (state.readerMode === 'cascade') {
        widthRow.style.display = 'flex';
      } else {
        widthRow.style.display = 'none';
      }
    }
    
    renderReaderPages();
  });

  // Slider de progreso de página
  el.readerPageRange.addEventListener('input', (e) => {
    state.currentPageIndex = parseInt(e.target.value, 10) - 1;
    updatePageSlider(false); // don't animate while dragging
    saveReadingProgress();
  });

  // Modal Actions
  if (el.btnModalFavorite) {
    el.btnModalFavorite.addEventListener('click', () => {
      if (state.selectedManga) {
        toggleFavorite(state.selectedManga);
      }
    });
  }

  if (el.btnModalResume) {
    el.btnModalResume.addEventListener('click', () => {
      if (state.selectedManga) {
        const hist = state.history[state.selectedManga.slug];
        if (hist) {
          hideDetailsModal();
          openChapter(hist.chapterIndex, hist.pageIndex);
        }
      }
    });
  }

  // Reader Settings Controls
  if (el.btnReaderSettings) {
    el.btnReaderSettings.addEventListener('click', (e) => {
      e.stopPropagation();
      el.readerSettingsPanel.classList.toggle('hidden');
    });
  }

  // Close reader settings panel when clicking outside
  document.addEventListener('click', (e) => {
    if (el.readerSettingsPanel && !el.readerSettingsPanel.classList.contains('hidden')) {
      if (!e.target.closest('#reader-settings-panel') && !e.target.closest('#btn-reader-settings')) {
        el.readerSettingsPanel.classList.add('hidden');
      }
    }
  });

  if (el.readerBrightness) {
    el.readerBrightness.addEventListener('input', (e) => {
      state.brightness = e.target.value;
      if (el.webtoonContainer) {
        el.webtoonContainer.style.filter = `brightness(${state.brightness}%)`;
      }
    });
  }

  if (el.readerWidthSelect) {
    el.readerWidthSelect.addEventListener('change', (e) => {
      state.readerWidth = e.target.value;
      applyReaderWidth();
    });
  }

  if (el.readerChapterSelect) {
    el.readerChapterSelect.addEventListener('change', (e) => {
      const idx = parseInt(e.target.value, 10);
      openChapter(idx);
    });
  }

  // Navegación por clicks en modo horizontal
  el.webtoonContainer.addEventListener('click', (e) => {
    if (state.readerMode === 'cascade') return;
    
    // Ignorar si el click fue en un control interactivo
    if (e.target.closest('button') || e.target.closest('input') || e.target.closest('select')) {
      return;
    }
    
    const rect = el.webtoonContainer.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const pct = clickX / rect.width;
    
    if (pct < 0.3) {
      if (state.readerMode === 'ltr') {
        navigatePage(-1); // Anterior
      } else {
        navigatePage(1); // Siguiente (RTL)
      }
    } else if (pct > 0.7) {
      if (state.readerMode === 'ltr') {
        navigatePage(1); // Siguiente
      } else {
        navigatePage(-1); // Anterior (RTL)
      }
    } else {
      toggleReaderBars();
    }
  });

  // Atajos de teclado para el lector
  document.addEventListener('keydown', (e) => {
    if (state.currentView !== 'reader') return;
    if (state.readerMode === 'cascade') return;
    
    if (e.key === 'ArrowLeft') {
      if (state.readerMode === 'ltr') navigatePage(-1);
      else navigatePage(1);
    } else if (e.key === 'ArrowRight') {
      if (state.readerMode === 'ltr') navigatePage(1);
      else navigatePage(-1);
    } else if (e.key === 'Escape') {
      el.btnReaderBack.click();
    }
  });

  // Redimensionamiento de ventana
  window.addEventListener('resize', () => {
    if (state.currentView === 'reader' && state.readerMode !== 'cascade') {
      updatePageSlider(false);
    }
  });

  // Hero read click
  el.heroReadBtn.addEventListener('click', () => {
    if (state.recommendedManga) {
      loadMangaDetail(state.recommendedManga.slug);
    }
  });

  // Server/Provider select change
  el.providerSelect.addEventListener('change', (e) => {
    state.activeProvider = e.target.value;
    
    // Update badge text
    const selectedOptionText = el.providerSelect.options[el.providerSelect.selectedIndex].text;
    el.statusText.textContent = selectedOptionText;
    
    // Clear and reload recommended mangas for current provider
    state.recommendedManga = null;
    el.heroTitle.textContent = 'Cargando...';
    el.heroSynopsis.textContent = 'Buscando recomendaciones en el servidor...';
    el.heroBanner.style.backgroundImage = "url('https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?q=80&w=1600')";
    
    const showSkeletons = (containerEl) => {
      containerEl.innerHTML = `
        <div class="skeleton-row">
          <div class="skeleton-card"></div>
          <div class="skeleton-card"></div>
          <div class="skeleton-card"></div>
          <div class="skeleton-card"></div>
          <div class="skeleton-card"></div>
        </div>
      `;
    };
    showSkeletons(el.carouselNovedades);
    showSkeletons(el.carouselPopulares);
    showSkeletons(el.carouselAccion);
    
    loadRecommendations();
    
    // If we are currently in the grid/search view, re-trigger the search
    if (state.currentView === 'grid') {
      const filters = getActiveFilters();
      triggerSearch(state.searchQuery, filters);
    }
  });
}

// Show specific SPA view panel
function showView(viewName) {
  state.currentView = viewName;
  
  // Hide all panels
  el.homeView.classList.add('hidden');
  el.gridView.classList.add('hidden');
  el.readerView.classList.add('hidden');
  if (el.libraryView) el.libraryView.classList.add('hidden');
  
  // Deactivate sidebar links
  el.navHome.classList.remove('active');
  el.navSearch.classList.remove('active');
  if (el.navLibrary) el.navLibrary.classList.remove('active');
  
  if (viewName === 'home') {
    el.homeView.classList.remove('hidden');
    el.navHome.classList.add('active');
    renderHistoryCarousel();
  } else if (viewName === 'grid') {
    el.gridView.classList.remove('hidden');
    el.navSearch.classList.add('active');
  } else if (viewName === 'library') {
    if (el.libraryView) el.libraryView.classList.remove('hidden');
    if (el.navLibrary) el.navLibrary.classList.add('active');
    renderLibraryGrid();
  } else if (viewName === 'reader') {
    el.readerView.classList.remove('hidden');
  }
}

// Fetch recommended mangas for the Home view
// Fetch recommended mangas and categories for the Home view
async function loadRecommendations() {
  try {
    let termNovedades = 'apocalipsis';
    let termPopulares = 'rey';
    let termAccion = 'aventura';

    if (state.activeProvider === 'olympus') {
      termNovedades = 'rey';
      termPopulares = 'cultivacion';
      termAccion = 'magia';
    } else if (state.activeProvider === 'capibaratraductor') {
      termNovedades = 'magia';
      termPopulares = 'rey';
      termAccion = 'aventura';
    }

    // Load carousels in parallel
    const p1 = loadCarouselCategory(termNovedades, el.carouselNovedades);
    const p2 = loadCarouselCategory(termPopulares, el.carouselPopulares);
    const p3 = loadCarouselCategory(termAccion, el.carouselAccion);

    // Fetch featured manga for the Hero banner
    const heroResponse = await fetch(`/api/manga/${state.activeProvider}/search?q=${termNovedades}`);
    const heroJson = await heroResponse.json();
    
    if (heroJson.status === 'success' && heroJson.data && heroJson.data.length > 0) {
      state.recommendedManga = heroJson.data[0];
      el.heroTitle.textContent = state.recommendedManga.title;
      el.heroStatus.textContent = state.recommendedManga.status || 'En curso';
      el.heroBanner.style.backgroundImage = `url('${state.recommendedManga.cover}')`;
      
      // Load details of the hero manga to fill in a real synopsis if possible
      const heroProv = state.recommendedManga.provider || state.activeProvider;
      const resolvedHeroProv = heroProv === 'all' ? 'zonatmoto' : heroProv;
      fetch(`/api/manga/${resolvedHeroProv}/detail/${state.recommendedManga.slug}`)
        .then(r => r.json())
        .then(res => {
          if (res.status === 'success' && res.data.synopsis) {
            el.heroSynopsis.textContent = res.data.synopsis;
          }
        });
    } else {
      el.heroTitle.textContent = 'Cypher Manga';
      el.heroSynopsis.textContent = 'Explora y lee tus manhwas y mangas favoritos en español de forma fluida y rápida.';
    }

    await Promise.all([p1, p2, p3]);
  } catch (error) {
    console.error("Error loading home recommendations:", error);
  }
}

/**
 * Loads a query category into a specific carousel container
 */
async function loadCarouselCategory(query, containerEl) {
  try {
    const response = await fetch(`/api/manga/${state.activeProvider}/search?q=${query}`);
    const json = await response.json();
    
    if (json.status === 'success' && json.data && json.data.length > 0) {
      containerEl.innerHTML = '';
      json.data.slice(0, 15).forEach(m => {
        const card = createMangaCard(m);
        containerEl.appendChild(card);
      });
    } else {
      containerEl.innerHTML = `
        <div style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 30px 0; width: 100%;">
          No hay resultados precargados para esta categoría.
        </div>
      `;
    }
  } catch (err) {
    console.error(`Error loading carousel query "${query}":`, err);
    containerEl.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 30px 0; width: 100%;">
        Error al conectar con el servidor.
      </div>
    `;
  }
}

// Render Novedades carousel row
function renderCarousel(mangas) {
  el.carouselNovedades.innerHTML = '';
  
  mangas.forEach(m => {
    const card = createMangaCard(m);
    el.carouselNovedades.appendChild(card);
  });
}

// Create Card element
function createMangaCard(manga) {
  const card = document.createElement('div');
  card.className = 'media-card';
  card.innerHTML = `
    <div class="poster-wrapper">
      <span class="type-badge">${manga.status || 'Manga'}</span>
      <img src="${manga.cover || 'https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?q=80&w=200'}" alt="${manga.title}" class="poster-img" loading="lazy">
    </div>
    <div class="card-info">
      <h4 class="card-title">${manga.title}</h4>
      <p class="card-status">${manga.genres ? manga.genres.slice(0, 2).join(', ') : 'Manga'}</p>
    </div>
  `;
  
  card.addEventListener('click', () => {
    loadMangaDetail(manga.slug, manga.provider);
  });
  
  return card;
}

// Returns active filter values from filter bar inputs
function getActiveFilters() {
  return {
    genres: el.filterGenre ? el.filterGenre.value : '',
    type: el.filterType ? el.filterType.value : '',
    status: el.filterStatus ? el.filterStatus.value : '',
    orderBy: el.filterOrder ? el.filterOrder.value : 'recently_updated'
  };
}

// Renders the active filter tag chips below the filter bar
function renderActiveFilterTags(filters) {
  if (!el.activeFiltersRow) return;
  el.activeFiltersRow.innerHTML = '';

  const tagDefs = [
    { key: 'genres', label: 'Género', value: filters.genres },
    { key: 'type', label: 'Tipo', value: filters.type },
    { key: 'status', label: 'Estado', value: filters.status === 'ongoing' ? 'En curso' : filters.status === 'completed' ? 'Completado' : '' }
  ];

  const activeTags = tagDefs.filter(t => t.value);
  if (activeTags.length === 0) {
    el.activeFiltersRow.classList.add('hidden');
    return;
  }

  el.activeFiltersRow.classList.remove('hidden');
  const label = document.createElement('span');
  label.className = 'active-filters-label';
  label.textContent = 'Filtros:';
  el.activeFiltersRow.appendChild(label);

  activeTags.forEach(t => {
    const tag = document.createElement('span');
    tag.className = 'filter-tag';
    tag.innerHTML = `${t.label}: <strong>${t.value}</strong><button title="Quitar filtro">✕</button>`;
    tag.querySelector('button').addEventListener('click', () => {
      // Reset the corresponding select
      if (t.key === 'genres' && el.filterGenre) el.filterGenre.value = '';
      if (t.key === 'type' && el.filterType) el.filterType.value = '';
      if (t.key === 'status' && el.filterStatus) el.filterStatus.value = '';
      // Re-trigger search
      const q = el.searchInput.value.trim();
      const newFilters = getActiveFilters();
      renderActiveFilterTags(newFilters);
      triggerSearch(q, newFilters);
    });
    el.activeFiltersRow.appendChild(tag);
  });
}

// Trigger Manga search request
async function triggerSearch(query, filters = {}) {
  el.resultsLoading.classList.remove('hidden');
  el.resultsGrid.classList.add('hidden');
  el.resultsEmpty.classList.add('hidden');
  el.resultsCount.textContent = 'Buscando...';
  el.resultsLoading.querySelector('p').textContent = `Conectando con ${el.statusText.textContent}...`;

  // Render active filter tags
  renderActiveFilterTags(filters);

  // Build the search URL with all parameters
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (filters.genres) params.set('genres', filters.genres);
  if (filters.type) params.set('type', filters.type);
  if (filters.status) params.set('status', filters.status);
  if (filters.orderBy) params.set('orderBy', filters.orderBy);

  const url = `/api/manga/${state.activeProvider}/search?${params.toString()}`;
  
  try {
    const response = await fetch(url);
    const json = await response.json();
    
    el.resultsLoading.classList.add('hidden');
    
    if (json.status === 'success' && json.data && json.data.length > 0) {
      el.resultsCount.textContent = `${json.data.length} resultados`;
      el.resultsGrid.innerHTML = '';
      
      json.data.forEach(m => {
        const card = createMangaCard(m);
        el.resultsGrid.appendChild(card);
      });
      
      el.resultsGrid.classList.remove('hidden');
    } else {
      showEmptyState(`No se encontraron resultados en ${el.statusText.textContent}. Prueba con otros filtros o palabras clave.`);
    }
  } catch (err) {
    el.resultsLoading.classList.add('hidden');
    showEmptyState(`Ocurrió un error conectando con el servidor: ${err.message}`);
  }
}

// Show search empty state message
function showEmptyState(msg) {
  el.resultsCount.textContent = '0 items';
  el.resultsEmpty.querySelector('p').textContent = msg;
  el.resultsEmpty.classList.remove('hidden');
  el.resultsGrid.classList.add('hidden');
}

// Fetch and load manga details
async function loadMangaDetail(slug, provider) {
  const finalProvider = provider || state.activeProvider || 'zonatmoto';
  const resolvedProvider = finalProvider === 'all' ? 'zonatmoto' : finalProvider;
  
  const providerNames = {
    zonatmoto: 'Zonatmo',
    emperorscan: 'Emperor Scan',
    olympus: 'Olympus Scanlation',
    capibaratraductor: 'Capibara Traductor'
  };
  const providerName = providerNames[resolvedProvider] || resolvedProvider;
  
  // Show details modal with loading spinner placeholders
  el.detailsTitle.textContent = 'Cargando...';
  el.detailsSynopsis.textContent = `Recuperando metadatos y capítulos desde ${providerName}...`;
  el.detailsPoster.src = 'https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?q=80&w=200';
  el.detailsGenres.innerHTML = '';
  el.chaptersGrid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 20px;">Cargando capítulos...</div>';
  el.chaptersCount.textContent = '';
  el.detailsModal.classList.remove('hidden');
  
  try {
    const response = await fetch(`/api/manga/${resolvedProvider}/detail/${slug}`);
    const json = await response.json();
    
    if (json.status === 'success' && json.data) {
      state.selectedManga = json.data;
      state.currentChapters = json.data.chapters || [];
      showDetailsModal(json.data);
    } else {
      el.detailsTitle.textContent = 'Error';
      el.detailsSynopsis.textContent = `No se pudo obtener información de este manga en ${currentProviderName}.`;
    }
  } catch (err) {
    el.detailsTitle.textContent = 'Error';
    el.detailsSynopsis.textContent = `Error de conexión: ${err.message}`;
  }
}

// Populate details modal body
function showDetailsModal(manga) {
  el.detailsTitle.textContent = manga.title;
  el.detailsPoster.src = manga.cover || 'https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?q=80&w=200';
  el.detailsAuthor.textContent = manga.author ? `Autor: ${manga.author}` : 'Autor: Desconocido';
  el.detailsStatus.textContent = manga.status || 'En curso';
  el.detailsSynopsis.textContent = manga.synopsis || 'Sin descripción disponible.';
  
  // Genres
  el.detailsGenres.innerHTML = '';
  if (manga.genres && manga.genres.length > 0) {
    manga.genres.forEach(g => {
      const span = document.createElement('span');
      span.className = 'genre-badge';
      span.textContent = g;
      el.detailsGenres.appendChild(span);
    });
  } else {
    const span = document.createElement('span');
    span.className = 'genre-badge';
    span.textContent = 'Manga';
    el.detailsGenres.appendChild(span);
  }

  // Configurar botones de Acción (Favorito & Reanudar)
  const hist = state.history[manga.slug];
  if (hist && manga.chapters && manga.chapters[hist.chapterIndex]) {
    const chName = cleanChapterName(manga.chapters[hist.chapterIndex].name, manga.title);
    el.btnModalResume.querySelector('span').textContent = `Reanudar (${chName})`;
    el.btnModalResume.classList.remove('hidden');
  } else {
    el.btnModalResume.classList.add('hidden');
  }

  if (isFavorite(manga.slug)) {
    el.btnModalFavorite.classList.add('active');
    el.favIcon.name = 'heart';
    el.favText.textContent = 'Guardado';
  } else {
    el.btnModalFavorite.classList.remove('active');
    el.favIcon.name = 'heart-outline';
    el.favText.textContent = 'Guardar';
  }

  // Chapters list
  el.chaptersGrid.innerHTML = '';
  const chapters = manga.chapters || [];
  el.chaptersCount.textContent = `${chapters.length} capítulos`;
  
  if (chapters.length > 0) {
    chapters.forEach((ch, index) => {
      const btn = document.createElement('button');
      btn.className = 'btn-chapter';
      btn.textContent = cleanChapterName(ch.name, manga.title);
      btn.title = ch.name;
      btn.addEventListener('click', () => {
        hideDetailsModal();
        openChapter(index);
      });
      el.chaptersGrid.appendChild(btn);
    });
  } else {
    el.chaptersGrid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 20px;">No hay capítulos disponibles en este servidor.</div>';
  }
  
  el.detailsModal.classList.remove('hidden');
}

function hideDetailsModal() {
  el.detailsModal.classList.add('hidden');
}

// Fetch chapter images and render in reader view
async function openChapter(chapterIndex, pageIndex = 0) {
  if (chapterIndex < 0 || chapterIndex >= state.currentChapters.length) return;
  
  state.currentChapterIndex = chapterIndex;
  const chapter = state.currentChapters[chapterIndex];
  
  showView('reader');
  
  el.readerMangaTitle.textContent = state.selectedManga.title;
  
  // Rellenar selector de capítulos
  populateReaderChapterSelect();
  
  el.readerLoading.classList.remove('hidden');
  el.webtoonContainer.innerHTML = '';
  
  // Reset container brightness
  if (el.webtoonContainer) {
    el.webtoonContainer.style.filter = `brightness(${state.brightness}%)`;
  }
  
  // Update button enabled status
  updateReaderNavButtons();
  
  try {
    const mangaProvider = state.selectedManga.provider || state.activeProvider || 'zonatmoto';
    const resolvedMangaProv = mangaProvider === 'all' ? 'zonatmoto' : mangaProvider;
    const response = await fetch(`/api/manga/${resolvedMangaProv}/chapter/${state.selectedManga.slug}/${chapter.slug}`);
    const json = await response.json();
    
    el.readerLoading.classList.add('hidden');
    
    if (json.status === 'success' && json.data && json.data.length > 0) {
      state.readerPages = json.data;
      state.currentPageIndex = pageIndex >= json.data.length ? 0 : pageIndex;
      
      // Asegurar que las barras estén visibles al cargar un nuevo capítulo
      readerBarsVisible = true;
      const header = document.querySelector('.reader-header-bar');
      const footer = document.querySelector('.reader-footer-nav');
      if (header) header.style.transform = 'none';
      if (footer) footer.style.transform = 'none';
      
      renderReaderPages();
      saveReadingProgress();
      applyReaderWidth();
    } else {
      el.webtoonContainer.innerHTML = `
        <div style="text-align: center; color: white; padding: 80px 20px;">
          <ion-icon name="alert-circle-outline" style="font-size: 48px; color: var(--accent-orange);"></ion-icon>
          <h3>Error de Lectura</h3>
          <p style="margin-top: 10px;">Este capítulo no contiene imágenes válidas o se bloqueó el scraper.</p>
        </div>
      `;
    }
  } catch (err) {
    el.readerLoading.classList.add('hidden');
    el.webtoonContainer.innerHTML = `
      <div style="text-align: center; color: white; padding: 80px 20px;">
        <ion-icon name="alert-circle-outline" style="font-size: 48px; color: var(--accent-orange);"></ion-icon>
        <h3>Error de Conexión</h3>
        <p style="margin-top: 10px;">${err.message}</p>
      </div>
    `;
  }
}

// Update state of navigation buttons in reader view
function updateReaderNavButtons() {
  const hasPrev = state.currentChapterIndex < state.currentChapters.length - 1; // Chapters list is newest to oldest
  const hasNext = state.currentChapterIndex > 0;
  
  // Previous chapter (older chapter, which is higher index in the array)
  el.btnPrevChapter.disabled = !hasPrev;
  el.btnFooterPrev.disabled = !hasPrev;
  el.btnPrevChapter.style.opacity = hasPrev ? '1' : '0.3';
  el.btnFooterPrev.style.opacity = hasPrev ? '1' : '0.3';
  
  // Next chapter (newer chapter, lower index in the array)
  el.btnNextChapter.disabled = !hasNext;
  el.btnFooterNext.disabled = !hasNext;
  el.btnNextChapter.style.opacity = hasNext ? '1' : '0.3';
  el.btnFooterNext.style.opacity = hasNext ? '1' : '0.3';
}

function loadPrevChapter() {
  // Newer-to-older order means previous chapter is index + 1
  if (state.currentChapterIndex < state.currentChapters.length - 1) {
    openChapter(state.currentChapterIndex + 1);
  }
}

function loadNextChapter() {
  // Newer-to-older order means next chapter is index - 1
  if (state.currentChapterIndex > 0) {
    openChapter(state.currentChapterIndex - 1);
  }
}

/**
 * Removes the manga title prefix/suffix from chapter names to keep only "Capítulo X"
 */
function cleanChapterName(chapterName, mangaTitle) {
  if (!chapterName) return '';
  if (!mangaTitle) return chapterName;
  
  // Normalizar y remover caracteres no alfanuméricos simples
  const normalize = (str) => str.toLowerCase().replace(/[^a-z0-9]/g, '').trim();
  const normTitle = normalize(mangaTitle);
  const normChapter = normalize(chapterName);
  
  let name = chapterName.trim();
  
  // Si el nombre del capítulo empieza con el del manga (insensible a acentos/símbolos)
  if (normChapter.startsWith(normTitle)) {
    // Intentar cortar el título del inicio de forma segura
    const titleRegex = new RegExp(`^\\s*[\\[\\(]*${mangaTitle.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')}[\\]\\)]*\\s*`, 'i');
    name = name.replace(titleRegex, '');
  }
  
  // Limpiar caracteres sobrantes como separadores al principio y final
  name = name.replace(/^[\s\-\:\/\[\]\(\)\|\~\#\_\.]+/g, '').replace(/[\s\-\:\/\[\]\(\)\|\~\#\_\.]+$/g, '').trim();
  
  // Si queda vacío, devolver original
  if (!name) return chapterName;
  
  // Asegurar formato consistente de "Capítulo X"
  const capRegex = /^(cap[ií]tulo|cap)\s*(\d+(\.\d+)?)/i;
  const match = name.match(capRegex);
  if (match) {
    name = `Capítulo ${match[2]}`;
  }
  
  return name;
}

// Lógica de Renderizado del Lector
let readerBarsVisible = true;

function renderReaderPages() {
  el.webtoonContainer.innerHTML = '';
  
  // Limpiar clases de modos
  el.webtoonContainer.classList.remove('mode-cascade', 'mode-horizontal');
  
  if (state.readerMode === 'cascade') {
    el.webtoonContainer.classList.add('mode-cascade');
    el.readerPageCounter.classList.add('hidden');
    el.readerPageSliderBar.classList.add('hidden');
    
    // Habilitar scroll de página normal
    el.readerView.style.overflowY = 'auto';
    
    state.readerPages.forEach(imgUrl => {
      const img = document.createElement('img');
      img.className = 'webtoon-image';
      img.src = imgUrl;
      img.alt = 'Página';
      img.loading = 'lazy';
      img.onerror = () => {
        img.src = 'https://images.unsplash.com/photo-1594322436404-5a0526db4d13?q=80&w=600';
      };
      el.webtoonContainer.appendChild(img);
    });
    
    // Ir al inicio
    el.readerView.scrollTop = 0;
  } else {
    // Modo Horizontal (LTR / RTL)
    el.webtoonContainer.classList.add('mode-horizontal');
    el.readerPageCounter.classList.remove('hidden');
    el.readerPageSliderBar.classList.remove('hidden');
    
    // Deshabilitar scroll y centrar viewport
    el.readerView.scrollTop = 0;
    el.readerView.style.overflowY = 'hidden';
    
    // Crear el track para el deslizamiento horizontal
    const track = document.createElement('div');
    track.className = 'pages-track';
    el.webtoonContainer.appendChild(track);
    
    state.readerPages.forEach((imgUrl, index) => {
      const slide = document.createElement('div');
      slide.className = 'page-slide';
      
      const img = document.createElement('img');
      img.src = imgUrl;
      img.alt = `Página ${index + 1}`;
      img.loading = index === 0 ? 'eager' : 'lazy'; // Cargar la primera de inmediato
      img.onerror = () => {
        img.src = 'https://images.unsplash.com/photo-1594322436404-5a0526db4d13?q=80&w=600';
      };
      
      slide.appendChild(img);
      track.appendChild(slide);
    });
    
    // Configurar rangos del slider
    el.readerPageRange.max = state.readerPages.length;
    el.readerPageRange.value = state.currentPageIndex + 1;
    el.readerPageRangeVal.textContent = `Pág. ${state.currentPageIndex + 1} / ${state.readerPages.length}`;
    el.readerPageCounter.textContent = `Pág. ${state.currentPageIndex + 1} / ${state.readerPages.length}`;
    
    updatePageSlider(false);
  }
}

function navigatePage(offset) {
  if (state.readerMode === 'cascade') return;
  
  let newIndex = state.currentPageIndex + offset;
  if (newIndex >= 0 && newIndex < state.readerPages.length) {
    state.currentPageIndex = newIndex;
    updatePageSlider(true);
    saveReadingProgress();
  } else if (newIndex < 0) {
    // Llegó a la primera página: ¿Cargar capítulo anterior?
    loadPrevChapter();
  } else if (newIndex >= state.readerPages.length) {
    // Llegó a la última página: ¿Cargar siguiente capítulo?
    loadNextChapter();
  }
}

function updatePageSlider(animate = true) {
  const track = document.querySelector('.pages-track');
  if (!track) return;
  
  const width = el.webtoonContainer.getBoundingClientRect().width;
  const targetX = -state.currentPageIndex * width;
  
  if (animate && typeof gsap !== 'undefined') {
    gsap.to(track, {
      x: targetX,
      duration: 0.4,
      ease: 'power2.out',
      overwrite: 'auto'
    });
  } else {
    track.style.transform = `translateX(${targetX}px)`;
  }
  
  // Actualizar slider bar y contador
  el.readerPageRange.value = state.currentPageIndex + 1;
  el.readerPageRangeVal.textContent = `Pág. ${state.currentPageIndex + 1} / ${state.readerPages.length}`;
  el.readerPageCounter.textContent = `Pág. ${state.currentPageIndex + 1} / ${state.readerPages.length}`;
}

function toggleReaderBars() {
  if (state.readerMode === 'cascade') return;
  
  readerBarsVisible = !readerBarsVisible;
  const header = document.querySelector('.reader-header-bar');
  const footer = document.querySelector('.reader-footer-nav');
  const sliderBar = el.readerPageSliderBar;
  
  if (typeof gsap !== 'undefined') {
    gsap.to(header, {
      y: readerBarsVisible ? 0 : -100,
      opacity: readerBarsVisible ? 1 : 0,
      duration: 0.35,
      ease: 'power3.out'
    });
    
    gsap.to(footer, {
      y: readerBarsVisible ? 0 : 150,
      opacity: readerBarsVisible ? 1 : 0,
      duration: 0.35,
      ease: 'power3.out'
    });
    
    gsap.to(sliderBar, {
      y: readerBarsVisible ? 0 : 180,
      opacity: readerBarsVisible ? 1 : 0,
      duration: 0.35,
      ease: 'power3.out'
    });
  } else {
    header.style.transform = readerBarsVisible ? 'none' : 'translateY(-100%)';
    header.style.opacity = readerBarsVisible ? '1' : '0';
    footer.style.transform = readerBarsVisible ? 'none' : 'translateY(100%)';
    footer.style.opacity = readerBarsVisible ? '1' : '0';
    sliderBar.style.transform = readerBarsVisible ? 'translateX(-50%)' : 'translateX(-50%) translateY(180px)';
    sliderBar.style.opacity = readerBarsVisible ? '1' : '0';
  }
}

// ==========================================================================
// NEW FUNCTIONS: THEME, STORAGE, FAVORITES, HISTORY & READER SETTINGS
// ==========================================================================

// Theme initialization & setter
function initTheme() {
  const savedTheme = localStorage.getItem('mangapi_theme') || 'dark';
  setTheme(savedTheme);
}

function setTheme(themeName) {
  state.theme = themeName;
  document.documentElement.setAttribute('data-theme', themeName);
  localStorage.setItem('mangapi_theme', themeName);
  
  if (el.themeToggleText) {
    el.themeToggleText.textContent = themeName === 'light' ? 'Modo Oscuro' : 'Modo Claro';
  }
}

// Storage initialization (Favorites & History)
function initStorage() {
  try {
    const favs = localStorage.getItem('mangapi_favorites');
    state.favorites = favs ? JSON.parse(favs) : [];
  } catch (e) {
    state.favorites = [];
  }
  
  try {
    const hist = localStorage.getItem('mangapi_history');
    state.history = hist ? JSON.parse(hist) : {};
  } catch (e) {
    state.history = {};
  }
}

// Favorites management
function getFavorites() {
  return state.favorites;
}

function isFavorite(slug) {
  return state.favorites.some(f => f.slug === slug);
}

function toggleFavorite(manga) {
  const index = state.favorites.findIndex(f => f.slug === manga.slug);
  if (index >= 0) {
    state.favorites.splice(index, 1);
  } else {
    state.favorites.push({
      title: manga.title,
      slug: manga.slug,
      cover: manga.cover,
      status: manga.status,
      genres: manga.genres,
      provider: manga.provider || state.activeProvider
    });
  }
  
  localStorage.setItem('mangapi_favorites', JSON.stringify(state.favorites));
  
  if (state.selectedManga && state.selectedManga.slug === manga.slug) {
    const active = isFavorite(manga.slug);
    if (active) {
      el.btnModalFavorite.classList.add('active');
      el.favIcon.name = 'heart';
      el.favText.textContent = 'Guardado';
    } else {
      el.btnModalFavorite.classList.remove('active');
      el.favIcon.name = 'heart-outline';
      el.favText.textContent = 'Guardar';
    }
  }
  
  if (state.currentView === 'library') {
    renderLibraryGrid();
  }
}

function renderLibraryGrid() {
  if (!el.libraryGrid) return;
  
  const favs = getFavorites();
  el.libraryCount.textContent = `${favs.length} items`;
  
  if (favs.length === 0) {
    el.libraryEmpty.classList.remove('hidden');
    el.libraryGrid.classList.add('hidden');
  } else {
    el.libraryEmpty.classList.add('hidden');
    el.libraryGrid.innerHTML = '';
    
    favs.forEach(m => {
      const card = createMangaCard(m);
      el.libraryGrid.appendChild(card);
    });
    
    el.libraryGrid.classList.remove('hidden');
  }
}

// History & Reading Progress Tracker
function saveReadingProgress() {
  if (!state.selectedManga || state.currentChapterIndex < 0) return;
  
  const progress = {
    manga: {
      title: state.selectedManga.title,
      slug: state.selectedManga.slug,
      cover: state.selectedManga.cover,
      status: state.selectedManga.status,
      genres: state.selectedManga.genres,
      provider: state.selectedManga.provider || state.activeProvider
    },
    chapterIndex: state.currentChapterIndex,
    pageIndex: state.currentPageIndex,
    date: Date.now()
  };
  
  state.history[state.selectedManga.slug] = progress;
  localStorage.setItem('mangapi_history', JSON.stringify(state.history));
}

function renderHistoryCarousel() {
  if (!el.rowHistory || !el.carouselHistory) return;
  
  const sortedHistory = Object.values(state.history)
    .sort((a, b) => b.date - a.date)
    .slice(0, 10);
    
  if (sortedHistory.length === 0) {
    el.rowHistory.classList.add('hidden');
    return;
  }
  
  el.rowHistory.classList.remove('hidden');
  el.carouselHistory.innerHTML = '';
  
  sortedHistory.forEach(hist => {
    const manga = hist.manga;
    const card = document.createElement('div');
    card.className = 'media-card';
    
    card.innerHTML = `
      <div class="poster-wrapper">
        <span class="type-badge" style="background: var(--accent-gradient);">Reanudar</span>
        <img src="${manga.cover || 'https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?q=80&w=200'}" alt="${manga.title}" class="poster-img" loading="lazy">
      </div>
      <div class="card-info">
        <h4 class="card-title">${manga.title}</h4>
        <p class="card-status" style="color: var(--accent-orange); font-weight: 700;">Cap. ${hist.chapterIndex + 1} (Pág. ${hist.pageIndex + 1})</p>
      </div>
    `;
    
    card.addEventListener('click', async () => {
      await loadMangaDetail(manga.slug, manga.provider);
      openChapter(hist.chapterIndex, hist.pageIndex);
    });
    
    el.carouselHistory.appendChild(card);
  });
}

// Reader adjustments (Width and Chapter Selector Dropdown)
function applyReaderWidth() {
  if (el.webtoonContainer && state.readerMode === 'cascade') {
    el.webtoonContainer.style.maxWidth = state.readerWidth;
  } else if (el.webtoonContainer) {
    el.webtoonContainer.style.maxWidth = '100%';
  }
}

function populateReaderChapterSelect() {
  if (!el.readerChapterSelect || !state.selectedManga) return;
  
  el.readerChapterSelect.innerHTML = '';
  
  state.currentChapters.forEach((ch, idx) => {
    const opt = document.createElement('option');
    opt.value = idx;
    opt.textContent = cleanChapterName(ch.name, state.selectedManga.title);
    if (idx === state.currentChapterIndex) {
      opt.selected = true;
    }
    el.readerChapterSelect.appendChild(opt);
  });
}

