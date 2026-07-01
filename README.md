# Mangapi

API REST de agregación de mangas en español con cliente web integrado (frontend estático). Cuenta con un sistema dinámico de resolución de fuentes basado en la comunidad Keiyoushi.

## Características

- **Cliente Web Integrado**: Frontend limpio y moderno desarrollado en HTML, CSS vanilla y JS, servido directamente desde la raíz del servidor (`/` o carpeta `public/`).
- **Búsqueda Unificada en Paralelo**: Permite realizar búsquedas simultáneas entre múltiples servidores de manga con desduplicación inteligente por coincidencias de título y volumen.
- **Proveedores Predefinidos**:
  - **Zona TMOTO** (`zonatmoto`)
  - **Olympus Scanlation** (`olympus`)
  - **Emperor Scan** (`emperorscan`)
  - **Capibara Traductor** (`capibaratraductor`)
- **Resolución Dinámica de Proveedores**: Utiliza la base de datos `key.json` para dar soporte a decenas de fuentes adicionales basadas en temas CMS populares como **Madara** y **Capibara** de forma dinámica sin recompilar el código.
- **Actualización Automática de Fuentes**: Cuenta con un programador (`scheduler.js`) que descarga y actualiza la lista de extensiones en español desde el repositorio oficial de Keiyoushi cada 24 horas.
- **Proxy de Imágenes Integrado**: Evita el error `403 Forbidden` al solicitar imágenes (portadas y páginas de capítulos) desde servidores externos de manga, inyectando los encabezados `Referer` y `User-Agent` requeridos.
- **Caché Persistente**: Optimiza las respuestas y protege los servidores de origen almacenando en disco (carpeta `.cache/`) la información estructurada de los detalles del manga y listas de páginas.
- **Rate Limiting**: Protección contra inundaciones (100 peticiones por minuto por IP).

## Estructura del Proyecto

```text
Mangapi/
├── .cache/                  # Caché local en disco (se crea al arrancar)
├── public/                  # Frontend estático del cliente web
│   ├── index.html
│   ├── style.css
│   └── app.js
├── src/
│   ├── routes/              # Rutas de la API (manga.routes.js)
│   ├── services/            # Servicios de scraping / adaptadores de fuentes
│   │   ├── capibara.service.js
│   │   ├── emperorscan.service.js
│   │   ├── madara.service.js
│   │   ├── olympus.service.js
│   │   └── zonatmoto.service.js
│   └── utils/               # Helpers de HTTP, caché, llaves y errores
│       ├── api-error.js
│       ├── cache-helper.js
│       ├── http.js
│       └── key-helper.js
├── key.json                 # Base de datos de fuentes Keiyoushi (gitignored)
├── update-keys.js           # Script para actualizar key.json bajo demanda
├── scheduler.js             # Programador de actualizaciones automáticas
├── nodemon.json
└── package.json
```

## Requisitos

- [Node.js](https://nodejs.org/) v18 o superior.
- Conexión a Internet (para descargar las fuentes y realizar scraping).

## Instalación y Configuración

1. Clona el repositorio e ingresa al directorio:
   ```bash
   cd Mangapi
   ```

2. Instala las dependencias:
   ```bash
   npm install
   ```

3. Genera la base de datos inicial de fuentes `key.json` ejecutando:
   ```bash
   node update-keys.js
   ```

## Ejecución

### Modo Desarrollo (con recarga automática de servidor)
```bash
npm run dev
```
El servidor arrancará en el puerto `4000`. Puedes abrir tu navegador en `http://localhost:4000` para utilizar la interfaz web.

### Modo Producción
```bash
npm start
```

### Ejecutar con Actualizaciones Diarias de Fuentes
Para arrancar el servidor web y paralelamente iniciar el scheduler que refresca la lista de fuentes Keiyoushi cada 24 horas:
```bash
node scheduler.js
```
*(Nota: El archivo `scheduler.js` ejecutará `updateKeys()` inmediatamente al iniciar y luego programará actualizaciones automáticas diarias).*

## Endpoints de la API

Todas las rutas de la API están bajo el prefijo `/api/manga`.

### 1. Búsqueda de Manga

Busca mangas usando un término de búsqueda y filtros opcionales (géneros, estado, etc.).

- **Búsqueda Unificada (Todos los proveedores)**:
  - **Ruta**: `GET /api/manga/search?q={consulta}`
  - **Ejemplo**: `http://localhost:4000/api/manga/search?q=solo`

- **Búsqueda en Proveedor Específico**:
  - **Ruta**: `GET /api/manga/:provider/search?q={consulta}`
  - **Ejemplo**: `http://localhost:4000/api/manga/olympus/search?q=solo`

### 2. Detalles del Manga

Obtiene sinopsis, géneros, portada y el listado de capítulos de un manga.

- **Ruta**: `GET /api/manga/:provider/detail/:slug`
- **Ejemplo**: `http://localhost:4000/api/manga/zonatmoto/detail/martial-peak`

### 3. Páginas del Capítulo

Retorna el listado ordenado de imágenes correspondientes al capítulo seleccionado. Las URLs de las imágenes se devuelven envueltas automáticamente en el proxy de imágenes para asegurar su correcta carga.

- **Ruta**: `GET /api/manga/:provider/chapter/:mangaSlug/:chapterSlug`
- **Ejemplo**: `http://localhost:4000/api/manga/zonatmoto/chapter/martial-peak/capitulo-3000`

### 4. Proxy de Imágenes

Proxy HTTP que resuelve las imágenes de las portadas y capítulos saltándose la protección de hotlinking de los hosts originales.

- **Ruta**: `GET /api/manga/proxy?url={url_original}`

## Licencia

Este proyecto está bajo la Licencia MIT. Para más detalles, consulta el archivo [LICENSE](LICENSE).
