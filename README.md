# Monitor de pronósticos del FMI

[Abrir el visor](https://jp1309.github.io/imf-monitor/)

Una sola página para consultar la historia revisada y comparar las ediciones de pronósticos del FMI de [Ecuador](https://jp1309.github.io/imf-monitor/?pais=ecuador) y [Argentina](https://jp1309.github.io/imf-monitor/?pais=argentina).

El selector de país actualiza el gráfico, la tabla, los informes y las descargas. PIB real y cuenta corriente conservan la selección al cambiar de país. Las demás series usan sus nombres, unidades y definiciones locales. El enlace compartido conserva el país, el indicador y las ediciones visibles. El informe más reciente se destaca en rojo y cada línea empieza en su primer año proyectado.

## Datos y procedencia

- [Catálogo](data/catalog.json). Declara los países, los indicadores equivalentes y la paleta común.
- [Ecuador](data/ecuador) y [Argentina](data/argentina). Cada carpeta contiene la base original `forecasts.json`, su manifiesto de fuentes y las descargas públicas del país.
- Los repositorios de [Ecuador](https://github.com/jp1309/imf) y [Argentina](https://github.com/jp1309/imf-argentina) conservan la preparación de datos y los informes de origen. El catálogo registra el commit exacto del que se importó cada país.

## Actualizar o agregar un país

1. Registra el país en `data/catalog.json`. Usa un identificador corto en minúsculas y declara en `indicators` solo las equivalencias que deban conservarse al cambiar de país.
2. Coloca la base y el manifiesto en `data/<país>/`. Incluye las descargas disponibles con los nombres declarados en el catálogo. Las descargas son opcionales.
3. Si los archivos ya están versionados en un proyecto de país, impórtalos con `python scripts/import_country.py <país> <ruta-al-repositorio> [--ref <commit>]`. El importador copia los archivos desde Git y registra el commit en el catálogo.
4. Ejecuta las comprobaciones, revisa el visor y publica los cambios en `main`. GitHub Actions valida el catálogo antes de desplegar.

```powershell
python scripts/validate_catalog.py
node --check app.js
python -m http.server 8000
```

Consulta [localhost:8000](http://localhost:8000/). El visor es estático y carga Chart.js y su extensión de anotaciones mediante versiones fijadas.

El código se distribuye bajo la [licencia MIT](LICENSE). Los datos y los informes originales se atribuyen al Fondo Monetario Internacional.
