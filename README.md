# Monitor de pronósticos del FMI

Visor de las proyecciones macroeconómicas del FMI y su comparación con la historia revisada de cada país.

**[Abrir el visor](https://jp1309.github.io/imf-monitor/)** · [Ecuador](https://jp1309.github.io/imf-monitor/?pais=ecuador) · [Argentina](https://jp1309.github.io/imf-monitor/?pais=argentina) · [Chad](https://jp1309.github.io/imf-monitor/?pais=chad)

Cada línea comienza en el primer año proyectado de su edición. El enlace compartido conserva el país, el indicador y las ediciones visibles. La tabla del visor se puede exportar a CSV y el gráfico a PNG.

## Datos y procedencia

El [catálogo](data/catalog.json) registra los países, las equivalencias entre indicadores, la paleta compartida y el commit de origen de los datos importados. Cada carpeta de `data/<país>/` contiene `forecasts.json`, con el histórico revisado y las proyecciones por edición, y `source_manifest.json`, con las referencias a los informes. También puede incluir el PDF de análisis, el Excel y los gráficos publicados.

Los repositorios de [Ecuador](https://github.com/jp1309/imf) y [Argentina](https://github.com/jp1309/imf-argentina) documentan cómo se preparan y validan las series. El monitor publica copias versionadas de esos datos. Los valores históricos incluyen estimaciones del FMI que pueden revisarse en informes posteriores.

Los datos de Chad se preparan en este repositorio. La [transcripción](data/chad/table1.json) contiene las columnas vigentes de la Tabla 1 de ocho informes. Su [manifiesto](data/chad/source_manifest.json) registra la página, los años y el SHA-256 del PDF oficial. El histórico cubre 2017–2024 y las proyecciones llegan a 2030.

## Actualizar o incorporar un país

Para actualizar un país existente, ejecuta el importador sobre un checkout de su repositorio de origen. El siguiente comando se ejecuta desde la raíz del monitor y usa el repositorio de Ecuador clonado en una carpeta hermana llamada `imf`.

```sh
python scripts/import_country.py ecuador ../imf
```

El importador toma los archivos de `HEAD` y actualiza la referencia del catálogo. Usa `--ref` para elegir otro commit o referencia.

Para incorporar un país, agrega una entrada al catálogo y coloca su base y manifiesto en `data/<país>/`. En `indicators` registra solo las equivalencias que permiten conservar la selección al cambiar de país. Si los datos y las descargas ya están versionados en otro repositorio, puedes usar el mismo importador.

Si actualizas la transcripción y el manifiesto de Chad, ejecuta `python scripts/build_country.py chad` para regenerar su base.

## Validación y publicación

El visor usa HTML, CSS y JavaScript estáticos. Ejecuta las comprobaciones desde la raíz del repositorio.

```sh
python scripts/validate_catalog.py
node --check app.js
```

El [workflow de GitHub Actions](.github/workflows/pages.yml) ejecuta ambas comprobaciones en cada cambio de `main`. Si pasan, publica el visor y los datos en GitHub Pages.

El código se distribuye bajo la [licencia MIT](LICENSE). Los datos y los informes originales se atribuyen al Fondo Monetario Internacional.
