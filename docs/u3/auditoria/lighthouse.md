# Lighthouse (móvil)

Generado por `npm run audit:lighthouse` (`scripts/auditoria/lighthouse.mjs`) el 2026-12-05. Lighthouse 13.7.0 sobre el build de `www/` servido con un servidor estático local (con gzip y caché larga para los archivos con hash, como haría un alojamiento normal) y el Chromium de Playwright (Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/159.0.0.0 Safari/537.36). Perfil móvil por defecto de Lighthouse (pantalla de 412x823, CPU x4 más lenta y red 4G simulada). La app sin sesión muestra la pantalla de login: es lo que se mide. **La puntuación varía entre ejecuciones**: en este PC, la primera ejecución en frío dio 64 de rendimiento y la siguiente 91; conviene repetir y quedarse con la mediana.

Informe completo (HTML y JSON) en `auditoria-salida/lighthouse/` (fuera de git).

## Puntuaciones

| Categoría | Puntuación |
|---|---|
| Rendimiento | 96 |
| Accesibilidad | 100 |
| Buenas prácticas | 100 |
| SEO | 100 |

## Métricas

| Métrica | Valor |
|---|---|
| First Contentful Paint (FCP) | 0,6 s |
| Largest Contentful Paint (LCP) | 0,6 s |
| Total Blocking Time (TBT) | 240 ms |
| Cumulative Layout Shift (CLS) | 0,001 |
| Speed Index | 1,6 s |

## Cinco mejoras principales

| Mejora | Detalle | Ahorro estimado |
|---|---|---|
| Árbol de dependencia de red | Evita encadenar solicitudes críticas reduciendo la longitud de las cadenas, disminuyendo el tamaño de los recursos o posponiendo la descarga de recursos inneces |  |
| Latencia potencial máxima de la primera interacción | La latencia potencial máxima de la primera interacción que podrían experimentar los usuarios es la duración de la tarea más larga. Más información sobre la métr | 200 ms |
| Reduce el contenido JavaScript que no se use | Reduce el contenido JavaScript que no se use y retrasa la carga de secuencias de comandos hasta que se necesiten. Así, se reducirán los bytes consumidos por la | Ahorro estimado de 126 KiB |

## Auditorías que no pasan en las otras categorías

**accessibility** (22 de 22 pasan)

- Todas pasan.

**best-practices** (12 de 13 pasan)

- No hay mapas de origen para JavaScript propio de gran tamaño

**seo** (8 de 8 pasan)

- Todas pasan.

## Antes y después de las mejoras (2026-12-05)

| Categoría | Antes | Después | Cambio aplicado |
|---|---|---|---|
| Rendimiento | 91 (64 en la primera ejecución en frío) | 96 | Ninguno específico: la diferencia entra en la variación entre ejecuciones de Lighthouse |
| Accesibilidad | 94 | 100 | `viewport` sin `user-scalable=no` ni `maximum-scale` (WCAG 1.4.4) y `lang="es"` |
| Buenas prácticas | 100 | 100 | — |
| SEO | 82 | 100 | `<meta name="description">` y `robots.txt` válido |

Métricas de antes: FCP 2,4 s, LCP 2,4 s, TBT 200 ms, CLS 0,001 y Speed Index 2,4 s.
