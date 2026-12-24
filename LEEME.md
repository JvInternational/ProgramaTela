# Programa de Tela · JV International

Para obtener la tela primero se requiere una **programación**: todo empieza con las órdenes de compra de hilo, tejido y acabado, y cada recepción, remisión y embarque se cuelga de esas órdenes. El programa tiene la misma estructura y diseño que **Producción Costura** (menú lateral, paneles, KPIs, tablas y gráficas).

## Flujo (menú PROGRAMA DE TELA)

1. **Órdenes de compra**: alta de las OC de **hilo**, **tejido** y **acabado** y su liga. Sin partidas (esas se cargan en el Programa de tejido) y con **estatus automático** según el avance.
   - Hilo: proveedor (lista del catálogo), ID calibre, ID composición e ID calidad de algodón → descripción automática (ej. *Hilo 30/1 100% Algodon Peinado (Combed)*), cantidad, costo y notas.
   - Tejido: orden de hilo con kilos disponibles → calibre, composición y calidad se llenan del hilo; ID tejido, cantidad y costo → descripción de la tela. **Complemento Rib** opcional al 5% o 10% del total, con su costo de tejido.
   - Acabado: orden de hilo y orden de tejido con tela disponible, color, cantidad y costo → descripción (tela + color). Se pueden agregar varios colores.
2. **Recepción de hilo**: remisiones de hilo recibidas contra cada OC de hilo. Saldo real: parcial, completa o excedida.
3. **Programa de tejido**: avance de cada OC de tejido y las partidas (lotes) de tela cruda: **en piso** (estatus *Tejido*, sin remisión) o remisionadas, con kg, rollos e importe.
4. **Programa de acabado**: avance de cada OC de acabado **por color** (tejido, en acabado, recibido, dañado, embarcado) y las remisiones de cada partida con calidad, **merma contra el tejido** y referencia Odoo.
5. **Embarques**: salidas por PO JV (OC de acabado), varias partidas a la vez, avance de estatus y lista de empaque imprimible.

Además: **Dashboard**, **Trazabilidad** (por orden o por partida), **Base de datos** y **Administración** (catálogos y configuración de tela, conexión Drive, respaldos, historial).

## Archivos

| Archivo | Para qué |
|---|---|
| `*.html` | Pantallas del programa (GitHub Pages) |
| `aliltex.js` | Núcleo: datos, cálculos de la cadena, formularios y tablas |
| `aliltex.css` + `jv-pro.css` | Diseño (el mismo `jv-pro.css` de Producción Costura) |
| `config.js` | Aquí se pega la URL de Apps Script |
| `config-tela.js` | Catálogos base: tela, tejido, composición, calibre, calidad de algodón, color y proveedor |
| `seed.js` | Datos iniciales (solo se usan en modo local) |
| `apps-script/Code.gs` | Servidor en Google Apps Script que guarda en la hoja de Drive |

## Estructura en Google Drive

```
Programa de Tela/
├── Base de datos/        ← hoja "Programa de Tela · Base de datos" (una pestaña por etapa)
├── Respaldos/            ← copia automática diaria (se guardan 60)
├── Remisiones/
│   ├── 1 Hilo/  2 Tejido/  3 Acabado/  4 Embarque/   ← PDFs o fotos de remisiones
├── Órdenes de compra/
├── Reportes/
└── Programa (código y manual)/
```

Pestañas de la hoja: `ordenes`, `recibo_hilo`, `rem_tejido`, `rem_acabado`, `embarque`, `catalogos`, `historial`. No cambies los nombres de las pestañas ni de los encabezados.

## Conectar el programa a Drive (una sola vez)

1. Abre la hoja **Programa de Tela · Base de datos** › menú **Extensiones › Apps Script**.
2. Borra el contenido de `Código.gs` y pega todo `apps-script/Code.gs`. Guarda.
3. Elige la función **setup** y pulsa **Ejecutar**. Autoriza los permisos. Crea pestañas faltantes, deja el PIN `1234` y programa el respaldo diario.
4. Cambia el PIN: **Configuración del proyecto › Propiedades del script › PIN**.
5. **Implementar › Nueva implementación › Aplicación web**. Ejecutar como: *Yo*. Acceso: *Cualquier usuario*. Copia la URL que termina en `/exec`.
6. Pega la URL en `config.js` (`API_URL: '...'`) o en **Administración › Conexión Drive**. El programa pedirá el PIN una vez por sesión.

**Actualizar el código:** cada vez que cambie `Code.gs`, pégalo de nuevo en Apps Script y publica **Implementar › Gestionar implementaciones › Editar › Nueva versión** (la URL no cambia). Si el programa muestra *"Code.gs de Drive desactualizado"*, falta este paso. Esta versión guarda las columnas de texto con formato de texto para que Google Sheets no convierta `30/1` en fecha ni `01` en `1`; el programa corrige solo los catálogos que ya se hayan convertido.

Mientras `API_URL` esté vacía, el programa trabaja en **modo local** (solo en ese navegador).

## Configuración de tela

El código de tela se arma como **TEJIDO-COMPOSICIÓN CALIBRE CALIDAD** (ej. `JR-01241OE` = Jersey, 100% Cotton, 24/1, Open end). En **Administración › Configuración de tela** eliges las cuatro partes y el programa arma el código y propone el nombre. Telas, colores y proveedores alimentan las listas de todas las secciones.

## Reglas de cálculo

- **Saldo de hilo** = recibido − ordenado (por pedido y partida). Negativo: falta por recibir. Positivo: excedente.
- **Avance de tejido** = kg remisionados + kg en piso, ligados a la OC de tejido por la cadena OC acabado → OC tejido.
- **Avance de acabado**: tejido, acabado y embarque se ligan a la OC de acabado por **pedido + color** (primera palabra del color: "Negro 100" = "NEGRO 61533" = "Black"). Terminado = el mayor entre acabado recibido y embarcado.
- **Merma de acabado** = 1 − kg acabado / kg tejido, por **partida**.
- **Dañado**: remisiones de acabado con calidad "Barrado total".
- **Importe tejido** = kg jersey × tarifa jersey + kg cardigan × tarifa cardigan. **Importe acabado** = kg × tarifa.
