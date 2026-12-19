# Pedidos de Tela Aliltex · JV International

Programa web con la misma estructura y diseño que **Producción Costura** (menú lateral, paneles, KPIs, tablas y gráficas), para controlar la cadena completa de la tela:

1. **Órdenes de hilo**: órdenes de compra de hilo (requisición) y sus **remisiones de recibo**. Calcula el saldo real de cada OC: pendiente, completa o excedida.
2. **Programa de tejido**: liga *pedido de hilo → pedido de tejido → pedido de acabado* con los kilos programados por color, y muestra el avance.
3. **Remisiones de tejido**: partidas (lotes) de tela cruda con kg y rollos de jersey y cardigan e importe por tarifa.
4. **Remisiones de acabado**: envío y recepción de cada partida, calidad (buen estado, barrado…), **merma contra el tejido de la misma partida**, referencia Odoo.
5. **Embarques**: salidas por PO JV, con alta de varias partidas a la vez, avance de estatus y lista de empaque imprimible.
6. **Dashboard**, **Trazabilidad** (por pedido o por partida), **Base de datos** (consulta y exportación) y **Administración** (catálogos, conexión Drive, respaldos e historial).

Los datos de `TML - Aliltex.xlsx` y `Salidas Aliltex.xlsx` ya vienen cargados como base.

## Archivos

| Archivo | Para qué |
|---|---|
| `*.html` | Pantallas del programa (se publican igual que ProduccionCostura en GitHub Pages) |
| `aliltex.js` | Núcleo: datos, cálculos de la cadena, formularios y tablas |
| `aliltex.css` + `jv-pro.css` | Diseño (el mismo `jv-pro.css` de Producción Costura) |
| `config.js` | Aquí se pega la URL de Apps Script |
| `config-tela.js` | Configuración base de telas y colores (tejido, composición, calibre, calidad, color, proveedor). Se carga sola al catálogo la primera vez |
| `seed.js` | Catálogos iniciales para el modo local (sin movimientos ni costos) |
| `apps-script/Code.gs` | Servidor en Google Apps Script que guarda en la hoja de Drive |


## Estructura en Google Drive (ya creada)

```
Aliltex · Pedidos de Tela/
├── Base de datos/        ← hoja "Aliltex · Base de datos" (una pestaña por etapa)
├── Respaldos/            ← copia automática diaria (se guardan 60)
├── Remisiones/
│   ├── 1 Hilo/  2 Tejido/  3 Acabado/  4 Embarque/   ← PDFs o fotos de remisiones
├── Órdenes de compra/
├── Reportes/
└── Programa (código y manual)/
```

Pestañas de la hoja: `oc_hilo`, `recibo_hilo`, `programa`, `rem_tejido`, `rem_acabado`, `embarque`, `catalogos`, `historial`. No cambies los nombres de las pestañas ni de los encabezados.

## Conectar el programa a Drive (una sola vez, 5 minutos)

1. Abre la hoja **Aliltex · Base de datos** › menú **Extensiones › Apps Script**.
2. Borra el contenido de `Código.gs` y pega todo `apps-script/Code.gs`. Guarda.
3. Elige la función **setup** y pulsa **Ejecutar**. Autoriza los permisos. Esto crea pestañas faltantes, deja el PIN `1234` y programa el respaldo diario.
4. Cambia el PIN: **Configuración del proyecto › Propiedades del script › PIN**.
5. **Implementar › Nueva implementación › Aplicación web**. Ejecutar como: *Yo*. Acceso: *Cualquier usuario*. Copia la URL que termina en `/exec`.
6. Pega la URL en `config.js` (`API_URL: '...'`) y publica los archivos. El programa pedirá el PIN una vez por sesión.

Mientras `API_URL` esté vacía, el programa trabaja en **modo local** (solo en ese navegador) con los datos de los Excel, útil para probar.

## Publicar como en ProduccionCostura

Sube todos los archivos de esta carpeta (sin `apps-script/`, opcional) a un repositorio de GitHub, por ejemplo `JvInternational/PedidosTela`, y activa **Settings › Pages** con la rama `main`. La dirección quedará como `https://jvinternational.github.io/PedidosTela/dashboard.html`.

## Configuración de tela

El código de tela se arma como **TEJIDO-COMPOSICIÓN CALIBRE CALIDAD** (ej. `JR-01241OE` = Jersey, 100% Cotton, 24/1, Open end). En **Administración › Configuración de tela** eliges las cuatro partes y el programa arma el código y propone el nombre. Telas, colores y proveedores alimentan las listas de Programa, Tejido, Acabado y Embarques.

## Reglas de cálculo

- **Saldo de hilo** = recibido − ordenado (por pedido y partida). Negativo: falta por recibir. Positivo: excedente.
- **Avance del programa**: tejido, acabado y embarque se ligan con el programa por **pedido + color** (se compara la primera palabra del color: "Negro 100" = "NEGRO 61533").
- **Merma de acabado** = 1 − kg acabado / kg tejido, por **partida** (solo partidas con ambas remisiones).
- **Dañado**: remisiones de acabado con calidad "Barrado total".
- **Importe tejido** = kg jersey × tarifa jersey + kg cardigan × tarifa cardigan. **Importe acabado** = kg × tarifa.
