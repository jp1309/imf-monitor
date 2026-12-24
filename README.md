# Monitor de pronósticos del FMI

Visor de las proyecciones macroeconómicas del FMI y su comparación con la historia revisada de cada país.

**[Abrir el visor](https://jp1309.github.io/imf-monitor/)**

- **América Latina** · Ecuador, Argentina, Honduras y El Salvador.
- **África y Medio Oriente** · Chad, Egipto, Etiopía y República Democrática del Congo.
- **Europa, Asia y Oceanía** · Armenia, Pakistán y Papúa Nueva Guinea.

Cada línea comienza en el primer año proyectado de su edición. El enlace compartido conserva el país, el indicador y las ediciones visibles. La tabla del visor se puede exportar a CSV y el gráfico a PNG.

## Datos y procedencia

El [catálogo](data/catalog.json) registra los países, las equivalencias entre indicadores, la paleta compartida y el commit de origen cuando se conserva un enlace al repositorio de origen. Cada carpeta de `data/<país>/` contiene `forecasts.json`, con el histórico revisado y las proyecciones por edición, y `source_manifest.json`, con las referencias a los informes. También puede incluir el PDF de análisis, el Excel y los gráficos publicados.

El monitor publica copias versionadas de las series de Ecuador y Argentina. El repositorio de [Ecuador](https://github.com/jp1309/imf) documenta cómo se preparan y validan sus series. Los valores históricos incluyen estimaciones del FMI que pueden revisarse en informes posteriores.

Los demás países se preparan en este repositorio. Cada `table1.json` contiene las columnas vigentes de las tablas de indicadores del FMI y su manifiesto indica el informe, las páginas y el SHA-256 de cada PDF consultado. Pakistán usa la tabla del marco macroeconómico de mediano plazo. La edición de octubre de 2026 de El Salvador usa los indicadores publicados en el comunicado del Directorio.

Egipto, Etiopía y Pakistán muestran años fiscales en el gráfico, la tabla y el CSV. Los datos JSON usan el año de cierre como clave. Por ejemplo, `2026` representa el período 2025/26.

## Actualizar o incorporar un país

Para actualizar un país desde un repositorio de origen, ejecuta el importador sobre un checkout de ese repositorio. El siguiente comando se ejecuta desde la raíz del monitor y usa el repositorio de Ecuador clonado en una carpeta hermana llamada `imf`.

```sh
python scripts/import_country.py ecuador ../imf
```

El importador toma los archivos de `HEAD` y actualiza la referencia del catálogo. Usa `--ref` para elegir otro commit o referencia.

Para incorporar un país, agrega una entrada al catálogo y coloca su base y manifiesto en `data/<país>/`. En `indicators` registra solo las equivalencias que permiten conservar la selección al cambiar de país. Si los datos y las descargas ya están versionados en otro repositorio, puedes usar el mismo importador.

Si actualizas una transcripción y su manifiesto, regenera la base con el identificador del país. Por ejemplo, `python scripts/build_country.py honduras`.

## Validación y publicación

El visor usa HTML, CSS y JavaScript estáticos. Ejecuta las comprobaciones desde la raíz del repositorio.

```sh
python scripts/validate_catalog.py
node --check app.js
```

El [workflow de GitHub Actions](.github/workflows/pages.yml) ejecuta ambas comprobaciones en cada cambio de `main`. Si pasan, publica el visor y los datos en GitHub Pages.

El código se distribuye bajo la [licencia MIT](LICENSE). Los datos y los informes originales se atribuyen al Fondo Monetario Internacional.
