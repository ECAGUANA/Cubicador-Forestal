# Auditoría técnica de la especificación de integridad y migración — PWA V2

**Estado:** auditoría estática documental completada; no se modificó código ni datos.  
**Rama inspeccionada:** `feature/pwa-v2-motor-matematico`  
**Repositorio:** `ECAGUANA/Cubicador-Forestal`  
**Alcance:** contraste de la especificación técnica con el código y los documentos actuales de la PWA. No incluye ejecución en navegador, inspección de bases locales reales ni pruebas de migración.

## 1. Evidencia inspeccionada

| Archivo | Blob SHA inspeccionado |
|---|---|
| `index.html` | `3cf78d041f8bfc1d8effa9b517730c86c75302d5` |
| `motor-matematico-v2.js` | `118a0e897efb771d7f5123f1269f579260219e36` |
| `sw.js` | `3e02a056e72ee053ea81e89d49b0f3f7717b288f` |
| `docs/ARQUITECTURA_FUNCIONAL_PWA_V2.md` | `848eda2d8b9c0aedc1ea2a21569ff784c92e594d` |
| `docs/MODELO_DATOS_Y_MIGRACION_PWA_V2.md` | `02dbcfdbe60f2e7900dbe55c3ee9aa5fd3bb71f3` |
| `docs/ESPECIFICACION_TECNICA_INTEGRIDAD_Y_MIGRACION_PWA_V2.md` | `bdd72119bbeb71924528b72bb8e36a520ed79ef6` |

La inspección fue de lectura directa de la rama indicada. Las líneas citadas corresponden a la versión recuperada durante esta auditoría.

## 2. Dictamen ejecutivo

**Resultado: NO APTO PARA AUTORIZAR IMPLEMENTACIÓN DE LA MIGRACIÓN todavía.**

La especificación representa correctamente la separación objetivo entre cubicación, inventario y ventas, y contempla idempotencia, staging, conciliaciones y recuperación. Sin embargo, el código actual confirma riesgos que deben convertirse en requisitos explícitos y resolverse antes de implementar:

1. La pieza sigue naciendo dentro de una venta en preparación; no existe ingreso autónomo al inventario.
2. Las ventas y sus piezas pueden eliminarse físicamente desde la interfaz.
3. El respaldo JSON se restaura con validación superficial y sin manifiesto/checksum.
4. El fallback entre IndexedDB y localStorage puede producir dos fuentes divergentes.
5. No se observa gestión de `versionchange` ni `blocked` para conexiones IndexedDB.
6. No se ha demostrado la compatibilidad de la migración con todas las variantes de datos históricos reales.

No se detectó en esta lectura una modificación de las cinco fórmulas/métodos del motor que contradiga las decisiones matemáticas congeladas. Esto es una revisión estática del código, no una nueva certificación matemática.

## 3. Matriz de hallazgos

### AUD-PWA-001 — CRÍTICO — Eliminación física de ventas y piezas históricas

- **Evidencia:** `index.html`, función `deleteSale` (aprox. líneas 350–351): elimina la venta del arreglo `state.sales` y persiste el estado. El botón está disponible en cada venta. La acción `clearHistory` elimina todas las ventas mediante `state.sales=[]` (aprox. líneas 478–479).
- **Contradicción/riesgo:** la especificación exige conservar operaciones contabilizadas y migrar cada línea histórica como pieza `SOLD`. El código actual permite borrar precisamente la fuente de esos registros. Una vez eliminada una venta, la migración no puede reconstruir de forma fiable sus piezas, mediciones, importes ni referencias usando únicamente la base actual.
- **Corrección requerida:** antes de migrar, retirar o bloquear las acciones de borrado físico de ventas/piezas en el flujo operativo; sustituirlas por anulación/reversión auditada y baja lógica según las reglas aprobadas. La limpieza histórica debe quedar fuera de la interfaz ordinaria y nunca ejecutarse como parte de la migración.
- **Bloqueo:** sí. No autorizar migración sobre datos reales mientras exista un flujo accesible que pueda destruir el legado.

### AUD-PWA-002 — CRÍTICO — No existe inventario independiente en el código actual

- **Evidencia:** `index.html`, `addPiece()` y `saveSale()` (aprox. líneas 340–347): `addPiece()` exige un comprador y agrega el objeto a `draft`; `saveSale()` copia `draft` a `sale.lines`. `allLines()` y `renderHistory()` (aprox. líneas 352–354) derivan las tablas llamadas inventario desde las líneas de ventas.
- **Contradicción/riesgo:** el modelo objetivo requiere crear una pieza y registrarla como `AVAILABLE` antes de cualquier orden o venta. La aplicación actual no tiene una pieza persistida autónomamente ni un libro de movimientos.
- **Corrección requerida:** implementar el módulo de cubicación independiente y el ingreso Piece + Calculation + InventoryOperation + InventoryEntry como una operación atómica. Las ventas futuras deben referenciar piezas existentes, no crear piezas a partir de un borrador de venta.
- **Bloqueo:** sí. Es la brecha funcional estructural principal; no puede resolverse con una migración aislada de datos.

### AUD-PWA-003 — ALTO — Fallback de persistencia con posible divergencia entre IndexedDB y localStorage

- **Evidencia:** `index.html`, `openDB()`, `load()` y `persist()` (líneas 133–135). Si IndexedDB abre correctamente, `load()` lee `state/main`; si la lectura no devuelve valor, no intenta recuperar `cubicador_state` de localStorage. En cambio, si la apertura/lectura falla, carga localStorage. `persist()` escribe en localStorage solo cuando `db` es nulo; si una transacción IndexedDB falla, informa el error y lo vuelve a lanzar, sin fallback consistente.
- **Contradicción/riesgo:** las dos ubicaciones pueden contener estados diferentes. Un escenario de recuperación desde localStorage seguido de una apertura posterior exitosa de IndexedDB puede volver a mostrar el estado antiguo de IndexedDB y ocultar el estado más reciente del fallback. También puede haber instalaciones con IndexedDB vacío y datos previos en localStorage que no se recuperen.
- **Corrección requerida:** definir una sola fuente autoritativa por instalación y una política explícita de recuperación/conciliación. No usar localStorage como fallback silencioso de datos transaccionales. Si se conserva una ruta de recuperación, debe detectar conflicto, preservar ambas copias y exigir una resolución verificable, nunca elegir una silenciosamente.
- **Bloqueo:** sí, antes de diseñar el arranque V2 y la migración.

### AUD-PWA-004 — ALTO — Restauración JSON sin validación estructural suficiente

- **Evidencia:** `index.html`, manejador `importBackup` (aprox. línea 482). Solo comprueba que `buyers` y `sales` sean arreglos y que `prices` tenga tipo object; luego asigna directamente `state=v` y llama a `persist()`. No verifica versión, integridad de cada venta/línea, identificadores, tipos numéricos, relaciones, tamaño, checksum ni conciliación.
- **Contradicción/riesgo:** la especificación exige validar estructura, versión y checksum antes de activar datos. Un JSON parcialmente compatible puede superar los controles superficiales y dejar el estado de la aplicación inconsistente. Además, la asignación a `state` ocurre antes de confirmar persistencia.
- **Corrección requerida:** definir formato de backup versionado con manifiesto, validación completa de esquema y relaciones, conteos y checksum; validar en una estructura temporal y reemplazar el estado solo después de una escritura confirmada. Ante fallo, conservar intacto el estado activo.
- **Bloqueo:** sí para restauración V2 y para considerar un backup como respaldo verificado de migración.

### AUD-PWA-005 — ALTO — Mutación en memoria antes de confirmar persistencia

- **Evidencia:** `saveSale()` inserta la venta en `state.sales` antes de `await persist()`; `deleteSale()` filtra la venta antes de persistir; el importador sustituye `state` antes de persistir. `persist()` puede lanzar un error.
- **Contradicción/riesgo:** cuando falla la escritura, el estado en memoria ya está modificado aunque IndexedDB no haya confirmado el cambio. La interfaz puede quedar desincronizada respecto de los datos durables y los reintentos pueden producir duplicados o aparentar eliminaciones/restauraciones que no se guardaron.
- **Corrección requerida:** diseñar comandos que validen y preparen cambios sin mutar el estado activo; confirmar escritura durable y solo entonces actualizar la proyección/interfaz. Para operaciones multi-entidad V2, usar una única transacción IndexedDB sobre todos los stores involucrados y manejar explícitamente abortos.
- **Bloqueo:** sí para operaciones de inventario, venta, restauración y migración.

### AUD-PWA-006 — ALTO — Gestión de actualización IndexedDB incompleta

- **Evidencia:** `openDB()` solo configura `onupgradeneeded`, `onsuccess` y `onerror`. No se observa `onblocked` en la solicitud ni `db.onversionchange` en la conexión abierta. No hay cierre explícito de conexiones antiguas.
- **Contradicción/riesgo:** la migración propuesta incrementa `DB_VERSION` y puede quedar bloqueada por pestañas abiertas con conexiones anteriores. La especificación sí contempla este riesgo, pero el código actual no implementa todavía los mecanismos necesarios.
- **Corrección requerida:** incorporar tratamiento de `versionchange`, cierre de conexión, `blocked`, aviso al usuario y recuperación/recarga controlada. Probar dos o más pestañas reales antes de activar la nueva versión.
- **Bloqueo:** sí para cualquier cambio de versión del esquema en producción.

### AUD-PWA-007 — MEDIO — El esquema histórico real no está caracterizado suficientemente

- **Evidencia:** el código actual genera IDs mediante `uid()` para piezas y ventas, y guarda `sale.lines` como snapshots; la especificación propone IDs deterministas para líneas migradas basados en `sale.id + line.id`, con índice estable como alternativa si falta `line.id`. No se inspeccionaron respaldos históricos representativos de distintas versiones ni instalaciones.
- **Contradicción/riesgo:** el código observado sugiere que las líneas creadas por la versión actual sí tienen `id`, pero no demuestra que todas las instalaciones o respaldos antiguos compartan la misma estructura. Tampoco demuestra que no existan ventas con campos faltantes o formatos anteriores.
- **Corrección requerida:** construir un conjunto de respaldos de prueba anonimizados y versionados; perfilar presencia/tipo de IDs, métodos, mediciones, unidades, importes, compradores, fechas, lotes y campos opcionales. Definir reglas por variante detectada y reportar excepciones; no improvisar defaults.
- **Bloqueo:** sí para cerrar el diseño de conversión y aprobar conciliaciones definitivas; no impide continuar el diseño conceptual.

### AUD-PWA-008 — MEDIO — El contrato de fallback y recuperación debe aclarar el alcance de la copia local

- **Evidencia:** el respaldo JSON exporta únicamente `state` (compradores, precios, especies y ventas); el modelo actual tiene un único store `state`. No existe un manifiesto de exportación que identifique origen, versión de esquema o fecha de generación dentro del propio archivo.
- **Contradicción/riesgo:** la especificación V2 necesita respaldar el legado completo y distinguir una copia exportada de una copia externa verificada. El archivo actual sirve como exportación del objeto de estado, pero no demuestra por sí solo integridad ni restaurabilidad en una versión futura.
- **Corrección requerida:** mantener un importador específico para backups V1 y diseñar un formato V2 distinto, versionado y verificable. No etiquetar los backups V1 como verificados bajo los criterios nuevos.
- **Bloqueo:** sí para considerar backups V1 como respaldo suficiente de migración; no para diseñar el formato V2.

## 4. Verificación del motor matemático y service worker

### Motor matemático

Se inspeccionó `motor-matematico-v2.js` completo. El archivo contiene los cinco métodos canónicos:
- `UNODC_STANDING_TREE`
- `SMALIAN_LOG`
- `SAWN_METHOD_A`
- `SAWN_METHOD_B`
- `DOYLE_LOG`

La inspección estática confirma:
- Smalian usa `Q(7854n,10000n)`, valida diámetro mayor promedio ≥ diámetro menor y conserva el factor comercial.
- UNODC usa la constante decimal de π/4 aprobada.
- Doyle exige exactamente dos lecturas y diámetro promedio > 4 pulgadas.
- Los resultados se serializan como numerador/denominador en cadenas.

No se propone modificar este archivo. La revisión no sustituye pruebas matemáticas automatizadas ni una nueva certificación del motor.

### Service worker

`sw.js` utiliza caché versionada y estrategia network-first para el shell de la aplicación, cache-first para recursos estáticos. El nombre de caché inspeccionado es `cubicador-forestal-v2.1.43`. No se encontró aquí una contradicción directa con el modelo de datos propuesto. Debe incluirse una prueba de actualización offline para asegurar que `index.html` y `motor-matematico-v2.js` correspondan a la misma versión publicada.

## 5. Revisión de coherencia documental

- `ARQUITECTURA_FUNCIONAL_PWA_V2.md` y `MODELO_DATOS_Y_MIGRACION_PWA_V2.md` describen correctamente las cinco decisiones funcionales aprobadas.
- La especificación técnica aborda de forma adecuada la idempotencia por lotes, staging, marcador de activación, conciliaciones y no reingreso automático de una pieza al anular una venta.
- Debe añadirse expresamente el bloqueo de los hallazgos AUD-PWA-001 a AUD-PWA-006 como condiciones previas a migración/implementación.
- El documento de modelo contiene dos secciones consecutivas de decisiones aprobadas (secciones 10 y 11) con contenido parcialmente repetido. Es una duplicación editorial, no un conflicto funcional; conviene consolidarla en una revisión documental posterior.
- No se encontró evidencia de que la especificación haya sido implementada. Sus tablas y pruebas son requisitos propuestos, no resultados ejecutados.

## 6. Qué está demostrado y qué sigue abierto

**Demostrado por el código inspeccionado**
- IndexedDB actual versión 1, store único `state`, clave `main`.
- Modelo global `state` con compradores, precios, ventas y especies.
- Las piezas se agregan al borrador de una venta y se guardan en `sale.lines`.
- El inventario visible se deriva de las líneas de ventas.
- Hay rutas de eliminación física de ventas e historial.
- Exportación JSON del objeto `state` e importación con validación superficial.
- No hay gestión visible de `versionchange`/`blocked` en el código actual.
- El motor matemático conserva los cinco métodos canónicos descritos.

**No demostrado todavía**
- La diversidad real de esquemas y datos existentes en instalaciones activas.
- La integridad y restaurabilidad de los backups históricos concretos.
- El comportamiento real bajo cuota agotada, cierres abruptos, corrupción, dos pestañas y actualización offline.
- El éxito de la estrategia de staging/idempotencia: está especificada, no ejecutada.
- La ausencia de otras versiones históricas con estructuras distintas.

## 7. Secuencia recomendada de cierre

1. Resolver por diseño AUD-PWA-001 a AUD-PWA-006; mantener bloqueada la migración real.
2. Reunir y perfilar respaldos V1 anonimizados de varias instalaciones/versiones; resolver AUD-PWA-007 y AUD-PWA-008.
3. Actualizar la especificación técnica con los hallazgos y criterios de salida verificables.
4. Preparar pruebas automatizadas y de navegador para persistencia, restauración, dos pestañas, interrupción y conciliación.
5. Solicitar aprobación explícita del diseño final antes de tocar código.
6. Implementar únicamente en esta rama, por etapas; mantener `main` y el motor matemático congelados.

## 8. Límites de esta auditoría

- Solo lectura del repositorio y comparación documental.
- No se modificó `index.html`, `motor-matematico-v2.js`, `sw.js`, `main` ni bases locales.
- No se ejecutó migración, restauración, ni pruebas sobre datos reales.
- Los números de línea son aproximados para funciones en líneas extensas; las referencias primarias son archivo y nombre de función.
- Este informe no autoriza implementación ni despliegue.
