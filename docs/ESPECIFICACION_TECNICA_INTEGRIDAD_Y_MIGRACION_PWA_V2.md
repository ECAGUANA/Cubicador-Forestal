# Especificación técnica de integridad y migración — Cubicador Forestal PWA V2

**Estado:** propuesta técnica para auditoría y aprobación; no implementada  
**Rama objetivo:** `feature/pwa-v2-motor-matematico`  
**Alcance:** exclusivamente Cubicador Forestal PWA V2. No aplica a Android.  
**Restricción:** no modificar `main`, el motor matemático aprobado ni datos locales de usuarios durante esta fase documental.

## 1. Propósito y criterio rector

Definir controles verificables para separar cubicación, inventario y ventas sin perder registros históricos ni permitir dobles movimientos. La migración debe poder interrumpirse y reanudarse sin duplicar datos, y el sistema anterior debe permanecer recuperable hasta que el usuario acepte el resultado.

Esta especificación no autoriza implementación. Los detalles que dependan de inspección adicional del código o de pruebas reales se marcan como pendientes, no como hechos.

## 2. Decisiones funcionales que se consideran aprobadas

1. Confirmar una cubicación crea una pieza, su cálculo y su ingreso de inventario; estado inicial `AVAILABLE`.
2. Una pieza disponible puede corregir sus mediciones. Cada recálculo crea una nueva instantánea `Calculation`; las anteriores no se sobrescriben.
3. Crear una orden no reserva ni descuenta inventario. Reservar es una acción explícita. Confirmar una venta genera la salida.
4. Las líneas históricas de ventas se migran como piezas históricas `SOLD`, con procedencia `MIGRATED_SALE`. No se reconstruyen existencias previas no documentadas.
5. Sin autenticación, los eventos nuevos guardan un `installationId` UUID persistente por instalación y fecha/hora ISO 8601. No se atribuyen acciones a personas ni se usa huella de hardware.

Los cinco métodos matemáticos permanecen congelados: `UNODC_STANDING_TREE`, `SMALIAN_LOG`, `SAWN_METHOD_A`, `SAWN_METHOD_B` y `DOYLE_LOG`.

## 3. Invariantes obligatorios

### 3.1 Identidad y cálculo
- `Piece.id` y `pieceCode` son únicos; el ID es inmutable.
- Toda pieza activa tiene una especie válida y una `currentCalculationId` que apunta a un cálculo perteneciente a esa misma pieza.
- Cada cálculo es inmutable. Corregir mediciones crea un nuevo ID de cálculo y actualiza el puntero vigente dentro de una transacción.
- La corrección no cambia implícitamente el método de cubicación.
- El motor matemático conserva los valores exactos y las reglas ya aprobadas; esta especificación no redefine fórmulas ni conversiones.

### 3.2 Inventario
- El libro de movimientos (`InventoryOperation` + `InventoryEntry`) es la fuente de verdad; el estado visible es una proyección conciliada.
- Una pieza solo puede tener una situación física vigente: disponible, reservada, vendida o anulada/baja.
- Una pieza vendida no vuelve a disponible por borrar o cancelar una orden.
- No se elimina físicamente una operación o línea ya contabilizada.
- Toda corrección de stock requiere operación compensatoria, motivo, fecha/hora e instalación de origen.

### 3.3 Órdenes y ventas
- Una orden abierta sin reserva no bloquea físicamente una pieza.
- Una reserva explícita sí bloquea la pieza para otras reservas y ventas.
- La confirmación de venta valida dentro de la misma transacción que cada pieza esté disponible o reservada por esa misma orden.
- Una pieza no puede generar dos salidas de venta activas.
- Precio, PT, importe, especie, método y demás datos documentales se guardan como snapshots de la línea confirmada; cambios futuros no alteran documentos históricos.
- Confirmar venta actualiza orden, líneas, movimiento de salida y situación de piezas de forma atómica.

### 3.4 Auditoría
- Los eventos de auditoría son append-only desde la lógica de aplicación.
- Cada evento incluye ID, entidad, acción, fecha/hora, `installationId`, motivo cuando aplique y snapshots antes/después cuando corresponda.
- `createdBy` permanece nulo hasta que exista autenticación real.
- El reloj del dispositivo puede ser incorrecto; registrar fecha/hora UTC ISO 8601 y no tratarla como prueba inviolable de tiempo.

## 4. Reglas de transición y escenarios límite

| Acción | Precondición | Resultado |
|---|---|---|
| Confirmar cubicación | Datos válidos y especie existente | Crear Piece + Calculation + RECEIPT/IN; AVAILABLE |
| Corregir mediciones | AVAILABLE, sin reserva activa ni venta | Nueva Calculation; anterior conservada |
| Crear orden | Comprador válido | OPEN; no cambia inventario |
| Añadir pieza a orden abierta | Pieza elegible al momento de añadir | Línea de orden; sin bloqueo de stock |
| Reservar explícitamente | Pieza AVAILABLE y orden OPEN | RESERVE; RESERVED |
| Liberar reserva | Reserva activa vinculada a esa orden | RELEASE; AVAILABLE si no existe otro movimiento bloqueante |
| Confirmar venta sin reserva | Pieza AVAILABLE al validar | SALE_ISSUE/OUT; SOLD |
| Confirmar venta reservada | Reserva pertenece a la misma orden | Consumir reserva y registrar OUT; SOLD |
| Cancelar orden sin reserva | Orden OPEN | CANCELLED; sin movimiento físico |
| Cancelar orden reservada | Orden RESERVED | RELEASE de todas sus reservas y CANCELLED, en una transacción |
| Anular venta | Venta confirmada | Reversión documentada; nunca borrar salida original |
| Recibir pieza devuelta | Retorno físico verificado y autorizado | Nueva operación de ingreso/ajuste; no reactivar automáticamente por anular venta |
| Baja lógica | Pieza AVAILABLE, nunca vendida ni reservada y sin referencia comercial activa | SOFT_DELETE; excluida de nuevas órdenes |

**Regla de devolución:** anular el documento comercial no demuestra que la madera haya regresado físicamente. La pieza solo puede volver a `AVAILABLE` después de registrar y autorizar su recepción física, con condición y motivo documentados. Si fue transformada, dañada o no retornó, debe permanecer fuera de disponibilidad.

**Regla de órdenes sin reserva:** varias órdenes abiertas pueden referenciar la misma pieza. La primera confirmación válida puede consumirla; las demás deben fallar en la validación transaccional y señalar la pieza no disponible, sin confirmar parcialmente la venta.

## 5. Restricciones e índices propuestos para IndexedDB

Los nombres son lógicos y deberán verificarse contra el código antes de implementarse.

| Store | Clave primaria | Índices necesarios |
|---|---|---|
| `meta` | `key` | — |
| `species` | `id` | `nameKey` único, si la normalización de nombres se define |
| `buyers` | `id` | índices de búsqueda no únicos |
| `pieces` | `id` | `pieceCode` único; `speciesId`; `status`; `currentCalculationId` |
| `calculations` | `id` | `pieceId`; `pieceId_createdAt` |
| `inventoryOperations` | `id` | `type`; `referenceType_referenceId` |
| `inventoryEntries` | `id` | `operationId`; `pieceId`; `pieceId_action` |
| `salesOrders` | `id` | `buyerId`; `status`; `date` |
| `salesOrderLines` | `id` | `orderId`; `pieceId` |
| `auditEvents` | `id` | `entityType_entityId`; `createdAt`; `installationId` |
| `legacyState` | `key` | — |

IndexedDB no ofrece índices únicos parciales equivalentes a “único solo cuando está activo”. Por eso, la unicidad de reserva/salida debe comprobarse en la transacción de escritura, leyendo los movimientos/órdenes relevantes y validando el estado antes de insertar. No confiar únicamente en el estado dibujado por la interfaz.

Las transacciones que escriban inventario deben incluir todos los stores necesarios y abarcar la lectura de validación y las escrituras. Las transacciones readwrite concurrentes que comparten esos stores se serializan por IndexedDB; además se debe manejar el conflicto funcional mediante relectura dentro de la transacción. No mantener una transacción abierta mientras se espera interacción del usuario, red o temporizadores.

## 6. Idempotencia y prevención de duplicados

- Cada operación lógica recibe un `operationId` generado antes del primer intento y conservado en los reintentos.
- El ID de operación es la clave primaria. Repetir el mismo comando con el mismo ID debe devolver el resultado ya registrado o verificar su equivalencia, nunca duplicar movimientos.
- Cada línea migrada recibe ID determinista derivado de `sale.id` + `line.id`; si la línea carece de ID, usar índice estable dentro de la venta y guardar explícitamente la regla de derivación.
- La migración mantiene `migrationId` y una marca de lote/registro procesado. Reanudar debe detectar lo ya insertado y no duplicarlo.
- No usar timestamps aleatorios como sustituto de identidad.
- Ante el mismo ID con contenido diferente, detener el proceso y registrar conflicto; no sobrescribir silenciosamente.

## 7. Estrategia de migración V1 → esquema V2

### 7.1 Fase A — Preparación y respaldo
1. Leer la versión real de IndexedDB y comprobar la forma de `state/main`; no asumir que todas las instalaciones contienen la misma estructura.
2. Bloquear nuevas escrituras de la aplicación durante la preparación de migración y comunicar que no debe cerrarse la pestaña.
3. Exportar el objeto legado completo en JSON, incluyendo compradores, precios, especies, ventas y líneas.
4. Verificar que el JSON pueda volver a parsearse y que su conteo/hash de contenido coincida con el objeto exportado.
5. Pedir/registrar que el usuario conserve una copia externa del respaldo antes de iniciar el cambio de esquema. No declarar respaldo externo si no se verificó.

### 7.2 Fase B — Actualización estructural
1. Incrementar `DB_VERSION` solo después de revisar la versión real.
2. En `onupgradeneeded`, crear stores e índices requeridos y conservar intacto el store legado `state`.
3. No realizar operaciones asíncronas externas dentro de `onupgradeneeded`; la actualización de esquema debe limitarse a operaciones IndexedDB permitidas en esa transacción de versión.
4. Manejar `onblocked`, `versionchange` y conexiones de pestañas antiguas. Si no se puede cerrar una conexión previa, detener y pedir cerrar/recargar la pestaña bloqueante; no forzar pérdida de datos.

### 7.3 Fase C — Conversión en área no activa
1. Abrir el esquema nuevo y registrar en `meta` un estado de migración: `PREPARING`, `RUNNING`, `VALIDATING`, `COMMITTED` o `FAILED`.
2. Copiar el snapshot legado a `legacyState` sin alterarlo.
3. Convertir datos en lotes idempotentes con `migrationId`. Los lotes escritos no son visibles como inventario operativo mientras el estado global no sea `COMMITTED`.
4. Para cada línea histórica de venta, crear pieza histórica `SOLD`, cálculo/snapshot disponible, orden/venta histórica, línea, operación de salida y entrada de inventario correspondientes.
5. Preservar los valores originales. Si un dato legado falta, conservarlo como desconocido/null cuando el esquema lo permita y reportarlo; no inventarlo ni recalcularlo para reemplazar el valor histórico.
6. No crear piezas disponibles a partir de ventas históricas ni deducir compras/entradas no registradas.
7. Reanudar desde el último lote confirmado tras cierre inesperado, comprobando IDs y hashes de contenido.

### 7.4 Fase D — Validación y activación
1. Ejecutar todas las conciliaciones de la sección 8.
2. Si alguna conciliación obligatoria falla, marcar `FAILED`, no activar los stores nuevos y mantener el legado disponible para diagnóstico/recuperación.
3. Si todas pasan, registrar un manifiesto de migración con conteos, totales, fecha/hora, versión origen/destino y resultado.
4. Cambiar `meta.activeDataModel` a V2 y `migrationStatus` a `COMMITTED` en una transacción final corta. La aplicación solo usa V2 cuando ese marcador se confirma.
5. Mantener `legacyState` y el store legado intactos hasta que el usuario valide el funcionamiento y exista un respaldo verificado posterior a migración.

### 7.5 Recuperación y rollback
- Antes de `COMMITTED`, la aplicación debe seguir leyendo el modelo legado o mostrar modo de recuperación; nunca mezclar silenciosamente datos parciales.
- Si se interrumpe la conversión, reanudar idempotentemente o descartar únicamente registros de staging identificados por ese `migrationId`; no borrar el store legado.
- Después de `COMMITTED`, no realizar rollback destructivo automático. Recuperar desde el respaldo verificado o ejecutar una migración compensatoria diseñada y probada.
- Si el código V2 no puede leer los datos activados, detener escrituras y ofrecer recuperación; no volver a escribir en V1 con datos V2 que no quepan en el esquema anterior.

**Advertencia técnica:** la atomicidad de una transacción IndexedDB no debe suponerse a través de múltiples lotes. La estrategia usa staging, idempotencia y un marcador de activación final. La validez de esta estrategia debe demostrarse con pruebas de interrupción reales en los navegadores objetivo.

## 8. Conciliaciones obligatorias

La migración solo pasa si se cumple cada control:

| Control | Comparación | Criterio |
|---|---|---|
| Ventas | Cantidad de ventas legado vs. ventas históricas migradas | Igualdad exacta |
| Líneas | Cantidad de líneas legado vs. piezas históricas/ líneas migradas | Igualdad exacta; excepciones explicadas individualmente |
| Compradores | IDs y datos migrables | Correspondencia exacta; sin duplicados |
| Especies | Claves/nombres usados en líneas y catálogo | Correspondencia; referencias huérfanas reportadas |
| PT | Suma de PT por venta y global | Igualdad exacta en precisión almacenada |
| Volumen | Suma de volúmenes por venta y global | Igualdad exacta en precisión almacenada |
| Importes | Subtotales y totales por venta/global | Igualdad exacta en precisión almacenada |
| Precios | Precio unitario por línea | Igualdad exacta |
| Mediciones | Valores y unidades originales | Igualdad exacta donde existan |
| Método | Identificador y parámetros de cubicación | Correspondencia exacta; no recalcular |
| Referencias | Comprador, lote, fecha, notas disponibles | Preservar; nulos/ausencias documentados |
| Stock | Piezas históricas derivadas de ventas | Todas SOLD; stock disponible histórico inferido = 0 |
| Integridad | Referencias Piece/Calculation/Order/Inventory | Cero referencias huérfanas |
| Duplicados | IDs deterministas de migración | Cero duplicados no explicados |

No redondear valores para que “coincidan”. La conciliación compara los valores persistidos con la misma representación/precisión; cualquier normalización necesaria debe ser explícita y no destructiva.

## 9. Pruebas de aceptación previas a implementación

### A. Inventario y cubicación
- A01: confirmar cubicación crea exactamente una pieza, un cálculo y un ingreso.
- A02: doble clic/reintento no duplica pieza ni ingreso.
- A03: corregir mediciones crea una versión nueva y conserva la anterior.
- A04: no se puede corregir una pieza reservada o vendida.
- A05: una pieza dada de baja no aparece disponible ni puede agregarse a nuevas órdenes.

### B. Órdenes, reservas y ventas
- B01: crear orden no cambia disponibilidad.
- B02: dos órdenes abiertas pueden referenciar una misma pieza sin reserva.
- B03: reservar explícitamente en una orden bloquea otra reserva.
- B04: liberar/cancelar reserva devuelve disponibilidad una sola vez.
- B05: dos pestañas intentan confirmar ventas de la misma pieza; solo una operación completa puede ganar.
- B06: confirmar venta sin reserva funciona si la pieza sigue AVAILABLE al validar.
- B07: confirmar venta reservada solo funciona para la orden propietaria de la reserva.
- B08: fallo durante confirmación no deja orden confirmada sin salida ni salida sin venta.
- B09: anular venta conserva el registro original y genera compensación.
- B10: anular venta no devuelve automáticamente la pieza a stock.

### C. Migración
- C01: migración de base con ventas y múltiples líneas.
- C02: migración con catálogos vacíos, campos opcionales ausentes y registros antiguos.
- C03: interrupción después de cada lote y reanudación sin duplicados.
- C04: cierre de pestaña durante RUNNING y VALIDATING.
- C05: dos pestañas abiertas, bloqueo de versión y recuperación.
- C06: respaldo JSON corrupto o incompleto: abortar antes de cambiar datos.
- C07: una conciliación fallida impide COMMITTED.
- C08: repetir la migración con el mismo migrationId no duplica datos.
- C09: store legado permanece intacto después de COMMITTED.
- C10: restaurar respaldo en una base de prueba y repetir conciliación.

### D. Persistencia y navegador
- D01: IndexedDB no disponible o cuota agotada: no mostrar éxito ni limpiar formulario.
- D02: error de escritura: operación completa abortada.
- D03: recarga durante operación: estado final íntegro o no aplicado.
- D04: pestaña antigua recibe `versionchange` y cierra conexión.
- D05: restauración de backup valida versión, estructura y checksum antes de activar datos.

**Criterio de aprobación:** todas las pruebas críticas A01–A05, B01–B10, C01–C10 y D01–D05 deben pasar en navegadores/dispositivos objetivo. No basta con pruebas unitarias; se requieren pruebas reales de IndexedDB, interrupción, concurrencia y restauración.

## 10. Riesgos y puntos que requieren auditoría adicional

1. **Datos reales heterogéneos:** las instalaciones pueden tener variaciones de estructura; falta inspeccionar respaldos representativos anonimizados.
2. **Precisión numérica histórica:** hay que confirmar tipos y serialización de cada campo legado antes de definir comparadores exactos.
3. **Borrado actual de ventas:** debe probarse con copia de datos si existen respaldos previos; no se puede recuperar una venta ya eliminada sin fuente externa.
4. **Reserva vs. línea de orden:** se debe acordar si una pieza se puede agregar a varias órdenes abiertas y cómo se muestra el conflicto al confirmar.
5. **Devoluciones y condición física:** requiere reglas operativas concretas antes de permitir reingreso a disponible.
6. **Reloj del dispositivo:** fecha/hora local no es evidencia confiable de secuencia global; usar timestamps UTC y secuencia/IDs para orden causal.
7. **Almacenamiento local:** IndexedDB puede borrarse por el usuario/navegador o agotarse la cuota; el backup externo es crítico.
8. **Compatibilidad del navegador:** `crypto.randomUUID()` y APIs disponibles deben verificarse; definir fallback UUID criptográficamente aleatorio sin fingerprinting si hiciera falta.

## 11. Secuencia de trabajo propuesta

1. Auditar el código actual de persistencia, estructura de ventas y todos los métodos de importación/exportación.
2. Comparar esta especificación con el código y corregir cualquier supuesto que no se sostenga.
3. Completar un catálogo de escenarios de datos legado con respaldos de prueba anonimizados.
4. Aprobar el diseño de migración y sus criterios de conciliación.
5. Implementar primero en una rama de desarrollo, con migración simulada sobre copias.
6. Ejecutar pruebas automatizadas y manuales; registrar evidencia.
7. Solicitar aprobación expresa antes de cualquier cambio en `main` o datos operativos reales.

## 12. Estado y límites de autorización

- Decisiones funcionales 1–5: aprobadas.
- Esta especificación técnica: propuesta para revisión; requiere auditoría y aprobación.
- Código de aplicación: no modificado por este documento.
- IndexedDB y datos locales: no modificados.
- Migración: no ejecutada ni autorizada.
- `main`: sin cambios.
- Motor matemático aprobado: congelado; fuera del alcance de esta especificación.


---

# Anexo A — Enmienda técnica derivada de auditoría estática

**Revisión:** A1  
**Fecha de incorporación:** 2026-12-21  
**Origen:** `docs/AUDITORIA_TECNICA_ESPECIFICACION_INTEGRIDAD_MIGRACION_PWA_V2.md`  
**Estado:** requisitos técnicos incorporados a la especificación; pendientes de diseño detallado, pruebas y aprobación. No implementados.

Este anexo complementa y, cuando exista contradicción, prevalece sobre las secciones anteriores de esta especificación. No altera las cinco decisiones funcionales aprobadas ni las reglas matemáticas congeladas.

## A.1 Dictamen y alcance de autorización

La auditoría estática identificó ocho hallazgos (dos críticos, cuatro altos y dos medios). Por tanto:

- La especificación queda ampliada con controles obligatorios para los ocho hallazgos.
- La migración de datos operativos reales continúa **NO AUTORIZADA**.
- La implementación de la nueva arquitectura continúa pendiente de aprobación explícita.
- No se autoriza borrar, sobrescribir, limpiar ni transformar datos locales reales.
- No se autoriza modificar `main`.
- `motor-matematico-v2.js` permanece congelado y fuera del alcance de los cambios de persistencia/inventario.
- Los cambios futuros se limitarán a `feature/pwa-v2-motor-matematico`, en etapas verificables.

## A.2 Requisitos obligatorios por hallazgo

### A.2.1 AUD-PWA-001 — Protección del legado contra eliminación física (CRÍTICO)

1. La interfaz operativa V2 no ofrecerá acciones para borrar físicamente ventas confirmadas, líneas históricas, piezas con movimientos ni operaciones de inventario.
2. Las ventas confirmadas solo podrán corregirse mediante anulación/reversión auditada, preservando el documento y el movimiento original.
3. La baja lógica solo se permitirá para piezas que cumplan las precondiciones ya definidas: disponibles, sin reserva, sin venta y sin movimientos comerciales que impidan su baja.
4. Una operación administrativa de purga, si llegara a definirse, será una función separada, deshabilitada por defecto, con autorización explícita, respaldo verificado y evidencia de auditoría. No formará parte de la migración ordinaria.
5. La migración leerá el legado sin mutarlo. No se ejecutará limpieza de datos V1 durante ni después de la activación V2.
6. Los datos ya eliminados no se presumirán recuperables; solo podrán reconstruirse desde respaldos externos identificados y conciliados.

**Criterio de salida:** pruebas demuestran que la interfaz y los comandos ordinarios no pueden borrar físicamente ventas confirmadas, líneas históricas ni movimientos contabilizados; la migración deja intacto el origen.

### A.2.2 AUD-PWA-002 — Separación real entre cubicación, inventario y ventas (CRÍTICO)

1. El flujo de cubicación será independiente de comprador, orden y venta. No se exigirá seleccionar un comprador para registrar una pieza.
2. Confirmar cubicación persistirá, en una única transacción, `Piece`, `Calculation`, `InventoryOperation(RECEIPT)`, `InventoryEntry(IN)` y el evento de auditoría asociado. La pieza quedará `AVAILABLE` solo si la transacción completa confirma.
3. Las órdenes y ventas futuras referenciarán IDs de piezas ya existentes; no crearán piezas copiando objetos de un borrador comercial.
4. Las líneas históricas de venta se convertirán en piezas históricas `SOLD` con procedencia `MIGRATED_SALE`; no se convertirán en stock disponible.
5. Las tablas y reportes de inventario se derivarán del libro de movimientos y de las piezas, no de `sale.lines`.
6. El paso desde el flujo actual de “pieza dentro del borrador de venta” al flujo independiente es una reconstrucción funcional del ciclo de vida, no un simple cambio de pantalla ni una migración automática de borradores.
7. Los borradores de venta que existan al momento de una eventual migración deberán tratarse como datos transitorios: la aplicación deberá impedir iniciar migración con un borrador activo o solicitar su descarte/registro por una acción explícita previa. Nunca convertirlos automáticamente en stock ni en venta confirmada.

**Criterio de salida:** una pieza puede cubicarse y consultarse en inventario sin comprador ni venta; una orden solo referencia piezas existentes; pruebas verifican que cada confirmación genera exactamente un ingreso y que los reintentos no duplican.

### A.2.3 AUD-PWA-003 — Fuente autoritativa y conflicto IndexedDB/localStorage (ALTO)

1. IndexedDB V2 será la única fuente autoritativa de datos transaccionales.
2. `localStorage` no podrá actuar como fallback silencioso ni como segundo libro de datos.
3. Antes de cualquier activación, el arranque identificará las fuentes existentes: IndexedDB `state/main`, si existe, y `localStorage.cubicador_state`, si existe.
4. Si existe solo una fuente, podrá proponerse su importación controlada a un área temporal, con validación y registro de procedencia.
5. Si ambas fuentes existen y difieren, la aplicación preservará ambas copias, bloqueará escrituras y exigirá una resolución explícita. No elegirá automáticamente por fecha, tamaño o disponibilidad.
6. Si IndexedDB está vacío y localStorage contiene datos, no se interpretará el estado vacío como autorización para sobrescribir la copia local.
7. Los errores de cuota, apertura, lectura o escritura deben producir un estado de error visible; nunca un éxito aparente ni un cambio de backend no informado.

**Criterio de salida:** pruebas de matriz de fuentes (solo IndexedDB, solo localStorage, ambas iguales, ambas diferentes, IndexedDB vacío, error de lectura/escritura) demuestran que no se pierden ni se seleccionan silenciosamente datos.

### A.2.4 AUD-PWA-004 — Contrato de backup y restauración verificable (ALTO)

Se definen dos formatos distintos:

**Backup V1 legado**
- Se reconocerá como exportación del objeto `state` del esquema anterior.
- No se etiquetará como backup V2 verificado.
- Se conservará un importador dedicado, de solo lectura inicial, que valide y convierta a staging.
- Se registrarán nombre/formato detectado, tamaño, fecha de procesamiento y resultado de validación.

**Backup V2**
- Incluirá `formatId`, `schemaVersion`, `applicationVersion`, `exportedAt` UTC, `installationId` cuando corresponda, listado de stores, conteo de registros por store, tamaño y checksum criptográfico del contenido canónico.
- El algoritmo de checksum y la canonicalización JSON deberán especificarse antes de implementar. No calcular checksum sobre una serialización cuyo orden o normalización no esté definido.
- La validación abarcará esquema, claves, tipos, relaciones, referencias, conteos, versión y checksum.
- La restauración leerá primero a una estructura temporal; no modificará el estado activo durante la validación.
- La activación de la restauración ocurrirá solo después de que todas las comprobaciones pasen y la escritura transaccional se confirme.
- Ante cualquier error, el estado activo permanecerá intacto y el usuario recibirá un diagnóstico identificable.

**Criterio de salida:** backup alterado, truncado, incompatible, con checksum incorrecto o referencias inválidas es rechazado antes de activar datos; backup válido se restaura en base de prueba y concilia exactamente.

### A.2.5 AUD-PWA-005 — Escritura durable antes de actualizar la proyección (ALTO)

1. Los comandos de escritura no mutarán el estado global activo antes de la confirmación durable.
2. Cada comando construirá y validará los cambios en estructuras temporales.
3. La escritura se realizará en transacciones IndexedDB que incluyan todos los stores afectados.
4. La interfaz y las proyecciones se actualizarán únicamente después de recibir confirmación de transacción completada.
5. Ante `abort`, excepción, cierre o error de cuota, la interfaz conservará el estado previo y mostrará el fallo; no limpiará formularios ni anunciará éxito.
6. Los comandos con efectos comerciales tendrán `operationId` estable para que un reintento no duplique el resultado.
7. La restauración y migración seguirán la misma regla: preparar, validar, persistir, confirmar y recién entonces activar.

**Criterio de salida:** pruebas inducen fallos antes, durante y después de la escritura; en cada caso el estado durable y la interfaz quedan coherentes y no hay duplicados ni confirmaciones parciales.

### A.2.6 AUD-PWA-006 — Actualización de esquema y concurrencia entre pestañas (ALTO)

1. Cada conexión abierta configurará `db.onversionchange` para cerrar la conexión y notificar a la aplicación que debe actualizarse.
2. La solicitud de apertura configurará `request.onblocked`; la interfaz informará que otra pestaña está bloqueando la actualización y dará instrucciones para cerrarla/recargarla.
3. No se forzará la actualización ni se eliminarán datos para liberar un bloqueo.
4. Las pestañas antiguas no podrán seguir escribiendo después de recibir `versionchange`.
5. La aplicación verificará que el shell y el motor cargados pertenezcan a una versión compatible antes de permitir escrituras.
6. La prueba incluirá dos o más pestañas, versiones de aplicación distintas, conexión bloqueante, cierre controlado, recarga y recuperación.

**Criterio de salida:** actualización de versión concluye sin bloqueo indefinido, corrupción, escrituras desde conexiones antiguas ni mezcla de código incompatible.

### A.2.7 AUD-PWA-007 — Perfilado de datos históricos reales (MEDIO)

Antes de cerrar las reglas de conversión se deberá construir un corpus de respaldos V1 anonimizados y representativos de distintas versiones/instalaciones.

El perfilado registrará, como mínimo:
- versión/formato detectado y estructura raíz;
- presencia, tipo y unicidad de IDs de ventas y líneas;
- ventas vacías, líneas faltantes o tipos de producto no reconocidos;
- métodos, mediciones, unidades y campos de cálculo disponibles;
- PT, volumen, precio, importe y totales;
- comprador, especie, lote, fecha, notas y snapshots;
- campos nulos, ausentes, adicionales o con tipos inesperados;
- registros duplicados, referencias huérfanas y datos no parseables.

Reglas:
1. Anonimizar datos personales sin alterar estructura, tipos, relaciones ni valores numéricos relevantes.
2. No inferir que el código de la versión actual representa todas las versiones instaladas.
3. Definir un adaptador de conversión por variante comprobada, si hay más de una.
4. Las líneas sin ID usarán una clave determinista documentada basada en venta e índice estable solo después de verificar que el orden de las líneas se conserva en el origen.
5. Los casos ambiguos se reportarán como excepciones y bloquearán la activación hasta resolución; no se completarán con defaults inventados.

**Criterio de salida:** corpus, informe de perfilado, catálogo de variantes y reglas de conversión revisados; todos los casos no migrables tienen tratamiento explícito.

### A.2.8 AUD-PWA-008 — Manifiesto, procedencia y alcance de respaldos (MEDIO)

1. La exportación V1 actual se identificará como `legacy-state-export`, sin atribuirle validaciones que no posee.
2. El backup V2 tendrá manifiesto y checksum según A.2.4.
3. El registro de migración documentará qué backup se utilizó, su hash, origen, fecha de generación y resultado de validación.
4. La existencia de un archivo descargado no prueba que el usuario lo haya guardado externamente ni que sea recuperable. La aplicación podrá solicitar confirmación al usuario, pero distinguirá esa confirmación de una verificación técnica.
5. Antes de migrar datos reales, deberá existir una copia externa que el usuario haya conservado y que haya sido reabierta y validada en una base de prueba cuando el procedimiento lo permita.

**Criterio de salida:** cada migración puede rastrearse hasta un backup identificable y validado; el formato y su nivel de garantía se muestran sin ambigüedad.

## A.3 Matriz de trazabilidad y bloqueos

| Hallazgo | Requisito incorporado | Pruebas mínimas | Bloquea |
|---|---|---|---|
| AUD-PWA-001 | A.2.1 | C11, D06 | Migración real y operación V2 |
| AUD-PWA-002 | A.2.2 | A06–A08 | Arquitectura funcional y migración |
| AUD-PWA-003 | A.2.3 | D07–D09 | Arranque, persistencia y migración |
| AUD-PWA-004 | A.2.4 | C06, C10, D05, D10 | Restauración y migración real |
| AUD-PWA-005 | A.2.5 | A02, B08, D02–D03, D11 | Toda escritura transaccional |
| AUD-PWA-006 | A.2.6 | C05, D04, D12 | Actualización de esquema |
| AUD-PWA-007 | A.2.7 | C02, C12 | Cierre de conversión histórica |
| AUD-PWA-008 | A.2.8 | C10, D05, D10 | Backup aceptado y migración real |

## A.4 Pruebas adicionales obligatorias

Se mantienen todas las pruebas A01–A05, B01–B10, C01–C10 y D01–D05 de la especificación original. Se agregan:

### A.4.1 Cubicación e inventario independiente
- A06: registrar una pieza sin comprador, orden ni venta; aparece AVAILABLE.
- A07: una pieza disponible se puede seleccionar en más de una orden OPEN sin reserva; no se duplica la identidad.
- A08: confirmar cubicación con fallo inducido en cualquiera de los stores aborta toda la operación; no queda pieza sin cálculo ni movimiento parcial.

### A.4.2 Protección de registros
- C11: intentar borrar desde UI/API ordinaria una venta confirmada, línea histórica o movimiento contabilizado; la operación es rechazada y queda evidencia si corresponde.
- C12: ejecutar perfilado sobre cada variante del corpus legado; registros ambiguos se reportan y no se migran silenciosamente.

### A.4.3 Fuentes, backup y concurrencia
- D06: verificar que migración y activación no modifican ni eliminan el store legado.
- D07: IndexedDB contiene datos y localStorage está ausente.
- D08: IndexedDB está vacío y localStorage contiene legado; la copia no se ignora ni sobrescribe.
- D09: IndexedDB y localStorage contienen estados diferentes; se bloquea escritura y se solicita resolución explícita.
- D10: backup V2 válido, alterado, truncado, incompatible y con checksum/referencias inválidas; solo el válido se activa.
- D11: provocar fallo de persistencia en cada comando transaccional; no cambia la proyección ni se muestra éxito.
- D12: probar instalación con esquema histórico no incluido en el adaptador; se detiene y genera informe de excepción.

### A.4.4 Criterio ampliado de aprobación

No se autorizará migración real hasta que:
1. Todas las pruebas críticas originales y adicionales aplicables pasen en los navegadores/dispositivos objetivo.
2. Los hallazgos AUD-PWA-001 a AUD-PWA-006 tengan evidencia de resolución en código y pruebas.
3. AUD-PWA-007 y AUD-PWA-008 tengan evidencia documental y corpus perfilado suficiente para los datos que se migrarán.
4. Se ejecute restauración de prueba desde el backup externo identificado.
5. Las conciliaciones de la sección 8 pasen sin diferencias no explicadas.
6. Se complete una revisión independiente de la evidencia y el usuario otorgue aprobación expresa para migración real.

## A.5 Secuencia revisada de trabajo

1. **Diseño de protección:** definir eliminación lógica, anulaciones/reversiones y bloqueo de purga física.
2. **Diseño de ciclo de vida:** especificar cubicación independiente, ingreso de inventario y referencias de órdenes/ventas.
3. **Diseño de persistencia:** fijar IndexedDB como única fuente transaccional y definir la resolución de conflictos con localStorage.
4. **Diseño de backup:** cerrar manifiesto, canonicalización, checksum, validación y restauración temporal.
5. **Diseño de comandos:** transacciones durables, actualización de proyecciones posterior al commit e idempotencia.
6. **Diseño multi-pestaña:** versionchange, blocked, cierre y compatibilidad de shell.
7. **Perfilado del legado:** construir corpus anonimizado, variantes y reglas de conversión.
8. **Actualizar pruebas y criterios de aceptación** y someter el diseño completo a aprobación.
9. Solo después de aprobación, implementar en la rama de desarrollo con datos sintéticos y copias de respaldo; no tocar `main` ni datos reales.
10. Solicitar autorización separada para piloto/migración real después de evidenciar todos los criterios de salida.

## A.6 Registro de cambios

- A1 incorpora AUD-PWA-001 a AUD-PWA-008.
- Se añaden controles explícitos para no borrar el legado, inventario autónomo, fuente autoritativa, backup verificable, escritura durable, concurrencia multi-pestaña y perfilado histórico.
- Se agregan pruebas A06–A08, C11–C12 y D06–D12.
- No se cambian fórmulas, constantes, conversiones, precisión ni reglas de los cinco métodos matemáticos.
- No se implementa código ni se ejecuta migración.


---

# Anexo B — Enmienda técnica A2: catálogo canónico, aislamiento de migración y exclusión de datos de prueba

**Revisión:** A2  
**Fecha:** 2026-12-21  
**Origen:** `AUDITORIA_CRUZADA_POST_PROPAGACION_PWA_V2.md`, hallazgos AUD-X3-01 a AUD-X3-08.  
**Estado:** enmienda documental incorporada para nueva auditoría. No implementada ni aprobada para ejecución.  
**Ámbito:** exclusivamente Cubicador Forestal PWA V2.

Esta enmienda complementa A1. No reescribe ni elimina A1. En caso de contradicción, A2 prevalece únicamente en los puntos que modifica expresamente. No altera decisiones funcionales de negocio ni métodos matemáticos.

## B.1 Autoridad normativa del catálogo físico

1. `REGISTRO_CANONICO_STORES_PWA_V2.md` v0.3 es la autoridad normativa del catálogo de object stores, claves primarias, keyPaths, índices y clasificación de stores del esquema activo PWA V2.
2. Los documentos de diseño describen responsabilidades y transacciones, pero no pueden introducir stores, claves o índices incompatibles con el Registro. Toda modificación posterior del catálogo requiere actualizar primero el Registro y propagarla a los documentos dependientes.
3. El esquema activo contempla, conforme al Registro v0.3, los stores de dominio y control: `meta`, `species`, `buyers`, `pieces`, `calculations`, `inventoryOperations`, `inventoryEntries`, `salesOrders`, `salesOrderLines`, `auditEvents`, `commandReceipts`, `migrationRuns`, `migrationBatches`, `migrationRecords`, `migrationIssues` y `legacyState`.
4. Los cuatro stores de evidencia de migración son persistencia de trazabilidad, no equivalen a datos operativos parciales. Su retención y política de compactación siguen sujetas a decisión específica; no se purgan automáticamente al alcanzar `COMMITTED`.
5. `legacyState` conserva keyPath físico `key`; para cada snapshot se exige `key === snapshotId`. El índice secundario `snapshotId` se considera redundante mientras mantenga esa igualdad; su permanencia requiere justificación de consulta y medición, no se presume necesaria.
6. `meta` es control compartido. Toda transacción mutante cubierta por el contrato de integridad debe incluir `meta` en modo `readwrite` y actualizar `dataGeneration` atómicamente. Las matrices de transacciones deben listar `meta` explícitamente, no depender solo de una nota global.
7. La versión física del esquema IndexedDB (`schemaVersion`) es distinta del estado/versión del proceso de migración (`migrationStatus`, `migrationId`, checkpoints). No usar uno como sustituto del otro.

## B.2 Contrato de aislamiento de staging y activación

1. Ningún registro de conversión parcial podrá ser visible para consultas, reportes, inventario, órdenes o ventas operativas.
2. `migrationStaging` y stores con sufijo `_staging` no forman parte del esquema activo canónico. No se añadirán al catálogo activo sin una revisión explícita del Registro.
3. La conversión debe ejecutarse en un destino aislado del modelo activo. Las alternativas permitidas para prototipo son una base IndexedDB paralela o un mecanismo externo equivalente que garantice aislamiento. No se declara elegida una alternativa hasta demostrarla en los navegadores objetivo.
4. Antes de activación, el proceso debe validar el destino completo de forma independiente: esquema, relaciones, conteos, hashes, issues, conciliaciones y manifiesto. El resultado de validación se conserva como evidencia.
5. La activación exige un selector único y explícito de modelo/base activa. El diseño debe demostrar cómo se cambia ese selector sin que ninguna pestaña mezcle lecturas o escrituras entre el modelo anterior y el nuevo. Si no puede demostrarse una transición segura, la migración no se activa.
6. No se considera suficiente escribir `activeDataModel=V2` en una base si el código puede continuar leyendo otra base o una pestaña antigua puede escribir en el modelo previo. El protocolo de activación debe coordinar pestañas, cerrar conexiones incompatibles, bloquear comandos durante el cambio y verificar la generación/esquema al reabrir.
7. Antes de `COMMITTED`, la aplicación continúa usando íntegramente el modelo previo o entra en modo de recuperación de solo lectura. Nunca combina registros operativos del modelo anterior con registros parciales del destino.
8. `COMMITTED` solo puede registrarse después de que el selector activo apunte al destino validado y el arranque de la aplicación confirme que está leyendo ese mismo destino y versión. El marcador no debe preceder a la activación efectiva.
9. Si la activación falla, el destino aislado se conserva para diagnóstico y el modelo previo permanece íntegro y activo. No se ejecuta rollback destructivo ni se borra staging automáticamente.
10. La decisión entre base paralela y staging externo, el mecanismo concreto del selector y su atomicidad quedan **PENDIENTES DE PROTOTIPO Y PRUEBA**. Esta enmienda fija el contrato de aislamiento, no inventa una garantía técnica aún no demostrada.

## B.3 Identidad canónica de lotes de migración

1. `migrationBatches.batchId` es la clave primaria estable del lote.
2. La combinación `[migrationId, batchNumber]` debe ser única. Hasta que se apruebe un índice compuesto en una nueva versión del Registro, la unicidad se valida transaccionalmente; A2 no introduce por sí sola un índice físico nuevo.
3. `batchId` identifica el lote en recibos, checkpoints, reanudación y referencias desde `migrationRecords`; `migrationId` identifica el proceso contenedor.
4. No usar indistintamente `migrationId + batchId` como clave primaria compuesta. La identidad física primaria es `batchId`; la pareja `[migrationId, batchNumber]` es una restricción lógica.
5. Los diseños dependientes deben mantener esta semántica y respetar RCS v0.3. Cualquier cambio de índice físico requiere actualizar primero el Registro Canónico y propagarlo.

## B.4 Contrato explícito de `meta` y `dataGeneration`

1. Las matrices de transacciones de cada gestor deben incluir `meta` en la lista de stores readwrite cuando la operación modifica datos cubiertos.
2. La transacción incrementa `dataGeneration` en el mismo commit que los cambios de dominio y el recibo idempotente correspondiente.
3. Las lecturas puras no incrementan `dataGeneration`.
4. El alcance exacto de las transacciones de mantenimiento, restauración, importación, migración, compactación y recuperación debe declararse por operación. No asumir que todas siguen el mismo patrón si modifican un destino aislado que aún no es activo.
5. Para escrituras en staging aislado, usar generación/checkpoint propio del destino; no incrementar la generación del modelo activo por escrituras que no alteran sus datos. La activación deberá registrar la transición de generación/modelo mediante el protocolo aprobado.
6. Quedan pendientes de medición y prueba el coste de serialización por `meta` y la estrategia de recuperación de `recoveryEpoch`. No relajar el requisito por intuición o conveniencia.

## B.5 Corrección normativa: ventas de prueba actuales

1. El usuario confirmó que todas las ventas registradas en la instalación PWA actual eran datos de prueba y que ya las eliminó desde la aplicación.
2. Los snapshots o backups anteriores que aún contengan esas ventas y sus líneas deben preservarse íntegros como evidencia de origen, con procedencia, fecha de captura y hash cuando estén disponibles. No editar el snapshot para borrar esos registros.
3. Esas ventas y líneas se clasifican como `EXCLUDED_TEST_DATA` y quedan excluidas del modelo operativo V2.
4. Está prohibido convertirlas en ventas u órdenes históricas, piezas `SOLD`, cálculos operativos o movimientos de inventario. No crear `MIGRATED_SALE`, `SALE_ISSUE`, `OUT` ni recepción/ingreso derivado de ellas.
5. Esta regla específica prevalece sobre la regla general de migración de ventas comerciales históricas verificadas definida en decisiones funcionales anteriores y en la sección de migración. La regla general solo aplica a registros cuya naturaleza comercial real esté verificada y que no estén clasificados como datos de prueba.
6. El perfilado debe comprobar el estado de cada fuente seleccionada. Si una fuente contiene las ventas de prueba, debe registrarlas en el informe de exclusión y conservar su snapshot; no reintroducirlas en el modelo operativo. Si la fuente actual está vacía, no reconstruir esas ventas desde backups.
7. No inferir catálogos, compradores, piezas, mediciones o stock a partir de ventas excluidas. Un catálogo u otro registro solo puede migrarse si existe como entidad independiente en la fuente y supera su propia validación.
8. La exclusión no autoriza borrar backups ni snapshots. La preservación documental y la exclusión operativa son obligaciones simultáneas.

## B.6 Conciliaciones y pruebas adicionales obligatorias

- Conteo de ventas/líneas comerciales elegibles: excluir explícitamente `EXCLUDED_TEST_DATA` del universo migrable.
- Conteo de ventas/líneas excluidas: reportar por fuente, identificador y fingerprint; no generar entidades operativas.
- Cero ventas/órdenes históricas, piezas `SOLD`, cálculos operativos o movimientos de inventario derivados de registros excluidos.
- Verificar que los snapshots fuente que contienen datos de prueba conservan hash/contenido original.
- Verificar que el catálogo físico y las claves/indexes del destino coinciden exactamente con RCS v0.3.
- Verificar que cada lote tiene `batchId` PK estable y unicidad `migrationId_batchNumber`.
- Verificar que cada transacción mutante declara explícitamente `meta` y actualiza `dataGeneration` según su alcance.
- Probar interrupciones antes/durante/después de conversión y activación; en ningún punto deben exponerse datos parciales.
- Probar pestañas antiguas, selector activo, cierre/reapertura y fallo de activación en navegadores objetivo.

## B.7 Estado, límites y autorización

- A2 es una enmienda documental; no es aprobación de arquitectura final ni de implementación.
- No se modifican código, motor matemático, `index.html`, `sw.js`, datos locales, backups ni `main`.
- No se ejecuta migración ni restauración.
- La rama de trabajo sigue siendo `feature/pwa-v2-motor-matematico`.
- Permanecen abiertos el prototipo de staging/activación, el coste de `meta`, la política de retención, la versión exacta del esquema y otros pendientes RCS.
- La siguiente auditoría debe comprobar consistencia normativa y trazabilidad, no declarar implementación lista.


---

# Anexo C — Enmienda técnica A3: autoridad documental y protocolo de activación aislada

**Revisión:** A3  
**Fecha:** 2026-12-21  
**Origen:** `docs/SEGUNDA_AUDITORIA_CRUZADA_POST_ENMIENDA_A2_PWA_V2.md`, hallazgos AUD-A2-01 y AUD-A2-02.  
**Estado:** contrato documental propuesto para auditoría y prototipo; no implementado ni aprobado para ejecución.  
**Ámbito:** exclusivamente Cubicador Forestal PWA V2.

A3 complementa A1 y A2. Sustituye expresamente los apartados B.1 y B.2 de A2 en los puntos que se indican abajo. No modifica las decisiones funcionales aprobadas ni los métodos matemáticos congelados. No autoriza implementación, migración, restauración productiva ni cambios en `main`.

## C.1 Jerarquía documental única — reemplaza A2 B.1

La autoridad se interpreta en dos niveles distintos: autoridad normativa de requisitos y autoridad de catálogo físico. No existe una jerarquía circular.

1. Las decisiones expresas del usuario y sus enmiendas aprobadas gobiernan las decisiones funcionales y límites de autorización.
2. Esta Especificación Técnica, incluidos A1, A2 y A3, gobierna los requisitos normativos de integridad, preservación, migración, backup/restauración, activación y criterios de aprobación. Cuando una enmienda modifica una sección anterior, prevalece únicamente en el punto expresamente identificado.
3. El Registro Canónico de Stores es la única fuente de verdad documental para nombres de object stores, claves primarias, keyPaths, índices, clasificación y perfiles de persistencia del esquema PWA V2. En particular, gobierna esos detalles físicos incluso cuando los diseños subordinados contengan tablas ilustrativas.
4. La autoridad de catálogo del Registro no equivale a aprobación de implementación. Mientras el encabezado del Registro indique “propuesto/no aprobado”, sus definiciones son la referencia documental canónica para diseñar y auditar, pero no autorizan crear ni alterar el esquema real.
5. Los diseños técnicos de IndexedDB, transacciones, migración, respaldos y concurrencia describen cómo cumplir los contratos anteriores. No pueden redefinir silenciosamente requisitos ni catálogo físico.
6. Las auditorías y matrices de pruebas verifican coherencia y evidencia; no crean decisiones de negocio ni autorizan implementación.
7. Ante conflicto: prevalece la decisión/enmienda de mayor autoridad para el asunto concreto. Si la contradicción afecta al catálogo físico, el Registro debe actualizarse primero mediante revisión versionada y luego propagarse. Si afecta a un requisito normativo, se modifica esta Especificación mediante nueva enmienda. No resolver contradicciones mediante interpretación informal.

**Estado de aprobación:** A3 no aprueba el Registro v0.3 para implementación. El Registro sigue siendo catálogo canónico documental propuesto, pendiente de aprobación técnica y prototipo.

## C.2 Contrato de staging y activación — reemplaza A2 B.2

### C.2.1 Separación física

1. La conversión se ejecutará en un destino físicamente aislado del modelo operativo activo. Para el prototipo de referencia se utilizará una base IndexedDB paralela con nombre único por intento/instalación; no se crearán stores `*_staging` en la base activa.
2. El destino aislado tendrá su propio esquema, `meta`, generación, recibos de lotes y datos convertidos. No será consultable por pantallas ni comandos operativos mientras no esté activado.
3. La base activa anterior y su snapshot legado se preservan. No se copian datos parcialmente convertidos a la base activa durante la fase de preparación.
4. Esta preferencia por base paralela es una arquitectura candidata para prototipo, no una decisión de implementación aprobada. Si el prototipo revela limitaciones, cualquier alternativa requiere nueva auditoría y revisión del Registro.

### C.2.2 Registro de control y selector

1. El selector de base/modelo activa residirá en un registro de control separado de las bases de datos de dominio, en una base IndexedDB de control dedicada (nombre lógico propuesto: `CubicadorForestalControl`). No es un object store del esquema operativo ni se agrega al Registro Canónico de stores de dominio.
2. El registro de control tendrá una identidad de instalación y un único registro de activación por instalación, con al menos: `installationId`, `activationId`, `status`, `sourceDatabaseName`, `targetDatabaseName`, `targetSchemaId`, `targetSchemaVersion`, `targetDataGeneration`, `migrationId`, `fencingToken`, `preparedAt`, `selectorChangedAt`, `verifiedAt`, `committedAt` y referencias a manifiestos/evidencias.
3. Estados permitidos: `LEGACY_ACTIVE`, `PREPARED`, `QUIESCING`, `SOURCE_FENCED`, `SELECTOR_SWITCHED`, `VERIFYING_TARGET`, `COMMITTED`, `ACTIVATION_FAILED_RECOVERY_REQUIRED`.
4. El selector no se considera un mecanismo de transacción distribuida. IndexedDB no ofrece una transacción atómica que abarque la base de control y la base de dominio. Por ello, el protocolo es deliberadamente fail-closed y debe poder recuperarse desde cada estado durable.
5. Las instalaciones existentes sin registro de control se inicializan mediante bootstrap de solo lectura que identifica la fuente V1 y registra `LEGACY_ACTIVE`; no cambiar ni borrar datos de origen durante ese bootstrap. La política concreta de bootstrap debe probarse antes de implementación.

### C.2.3 Secuencia de activación fail-closed

La activación se compone de etapas persistentes, no de una única escritura pretendidamente atómica entre bases:

1. **PREPARED:** adquirir mantenimiento exclusivo con fencing token en la base activa; registrar en el control la fuente, destino, `migrationId`, esquema, generación destino y manifiesto de validación. El destino permanece no operativo.
2. **QUIESCING:** impedir nuevos comandos de negocio, esperar la terminación/aborto de comandos iniciados, solicitar a todas las pestañas cerrar conexiones de la fuente y verificar su cierre cooperativo. Toda pestaña suspendida u obsoleta debe quedar bloqueada al recuperar foco.
3. **SOURCE_FENCED:** dentro de una transacción de la base fuente que incluya `meta`, registrar estado de base `RETIRED_READ_ONLY` y el `activationId/fencingToken`. Desde ese momento, toda transacción mutante de la fuente debe rechazar escrituras al comprobar ese estado en su propia transacción. No borrar ni alterar registros históricos.
4. **SELECTOR_SWITCHED:** actualizar el registro de control para que el destino sea el candidato seleccionado, con estado `VERIFYING_TARGET`. Ninguna pestaña puede habilitar escrituras basándose únicamente en el nombre del selector.
5. **VERIFYING_TARGET:** abrir el destino seleccionado en modo de validación; comprobar que base, `schemaId`, `schemaVersion`, `activeDataModel`, `migrationId`, `dataGeneration`, manifiesto y conciliaciones coinciden exactamente con la evidencia aprobada. Registrar acuse de verificación del arranque con `activationId`, build/protocolo y destino leído.
6. **COMMITTED:** solo después del acuse válido, actualizar el registro de control a `COMMITTED`. El arranque de cada pestaña debe volver a leer el selector y el estado de control antes de habilitar comandos. La base destino pasa a ser la única base operativa.
7. La base fuente permanece preservada y retirada de escritura; no se elimina como parte de la activación.

### C.2.4 Recuperación de interrupciones

1. Si hay interrupción antes de `SOURCE_FENCED`, la fuente sigue siendo operativa; se inspecciona el estado durable y se puede reanudar o cancelar el intento sin borrar la fuente.
2. Si ocurre después de `SOURCE_FENCED` y antes de `COMMITTED`, ninguna base se habilita para escritura ordinaria. La aplicación entra en recuperación de solo lectura. No se reactiva la fuente ni se habilita el destino por inferencia.
3. La recuperación requiere inspeccionar el registro de control, el fencing token, el estado de ambas bases, el manifiesto y la evidencia de validación. Un operador/procedimiento autorizado decide completar la selección del destino validado o ejecutar una recuperación compensatoria documentada.
4. Nunca borrar automáticamente el destino aislado, restablecer el selector por timeout ni declarar éxito solo porque una base abre correctamente.
5. Un registro de control ausente, corrupto, incompatible o ilegible durante una activación produce bloqueo de escrituras y modo de recuperación.

### C.2.5 Barrera contra pestañas antiguas

1. Todas las transacciones mutantes de una base deben incluir su `meta` en `readwrite` y comprobar dentro de esa transacción que la base no esté `RETIRED_READ_ONLY`, que el mantenimiento permita el comando y que el fencing token/contexto de activación sea vigente.
2. La adquisición de mantenimiento y el cambio de estado de fuente comparten `meta` con las transacciones mutantes, de modo que IndexedDB serialice la barrera con las escrituras de esa misma base.
3. Una pestaña que reanude desde suspensión debe consultar el registro de control antes de habilitar comandos. Si su base ya no es la seleccionada o está retirada, cierra la conexión y no escribe.
4. BroadcastChannel es solo notificación. La autoridad es el registro durable de control más el estado de `meta` de cada base.
5. Si no puede demostrarse que las pestañas antiguas están cercadas por el estado de la fuente y por validación transaccional, no se activa V2.
6. **Compatibilidad obligatoria del shell legado:** no se puede presumir que la PWA V1 consulte la base de control ni valide `meta`. Antes de cualquier migración real debe existir una versión puente de la aplicación y del Service Worker que consulte el registro de control y respete el fencing; debe haberse desplegado y verificado en todas las instalaciones que se pretenda migrar. Si la versión actualmente instalada no tiene esa capacidad, el protocolo no puede garantizar que una pestaña antigua no vuelva a escribir. En ese caso, la migración queda bloqueada hasta una actualización compatible y una verificación de clientes activos. No intentar resolver esta carencia solo con BroadcastChannel ni con una actualización estructural de IndexedDB.
7. La prueba de versión puente debe incluir cliente offline, pestaña suspendida, actualización pendiente del Service Worker y apertura de una pestaña nueva desde caché antigua. Cualquier cliente no compatible impide cercar la fuente y bloquea la activación.
8. La versión puente debe introducir, mediante upgrade estructural controlado y no destructivo, el registro `meta` de fencing en la base fuente cuando no exista, preservando íntegramente `state/main`; además debe impedir que shells anteriores vuelvan a abrir/escribir sin pasar por el gate. Si el cierre de conexiones antiguas o el bloqueo de clientes obsoletos no puede verificarse, no se marca SOURCE_FENCED.

### C.2.6 Criterio de COMMITTED

`COMMITTED` significa simultáneamente:
- destino validado independientemente;
- fuente cercada como solo lectura;
- selector durable apuntando al destino;
- arranque de verificación leyendo exactamente ese destino y versión;
- acuse de verificación durable;
- ninguna escritura de negocio habilitada antes de completar la transición.

El estado `migrationStatus=COMMITTED` dentro de la base destino y el estado `activationStatus=COMMITTED` en el registro de control son campos distintos y deben cambiarse en un orden definido por el protocolo. No usar uno como sustituto del otro.

### C.2.7 Pruebas de prototipo obligatorias

Antes de aprobar este protocolo se debe demostrar en navegadores objetivo:
- dos o más pestañas abiertas durante quiesce;
- pestaña suspendida que despierta después de SOURCE_FENCED;
- comando concurrente con la barrera de mantenimiento;
- cierre/crash en cada transición entre estados;
- control DB inaccesible/corrupta;
- selector cambiado pero destino no disponible;
- destino abierto con schema/build incompatible;
- recuperación después de SOURCE_FENCED sin pérdida ni mezcla;
- ausencia de escrituras en la fuente retirada;
- ausencia de lectura operativa de staging antes de COMMITTED.

**No se afirma que el protocolo esté probado.** Hasta que las pruebas pasen con evidencia reproducible, migración real y activación permanecen NO AUTORIZADAS.

## C.3 Estado de autorización

- Jerarquía documental: aclarada normativamente por A3, pendiente de auditoría de consistencia.
- Catálogo físico: Registro v0.3 sigue siendo referencia canónica propuesta, no aprobación de implementación.
- Base paralela y registro de control: arquitectura candidata para prototipo, no implementada.
- Selector y protocolo fail-closed: especificados como contrato de diseño, pendientes de prototipo.
- Código, datos locales, `main`, motor matemático, `index.html` y `sw.js`: fuera de alcance y no autorizados para modificación.
- Migración/restauración productiva: NO AUTORIZADAS.

## C.4 Registro de cambios

- A3 resuelve la ambigüedad de autoridad distinguiendo requisitos normativos y catálogo físico.
- A3 reemplaza expresamente A2 B.1 y B.2.
- A3 define un protocolo candidato de activación fail-closed entre base fuente, destino aislado y registro de control.
- No se ha implementado ni probado el protocolo.
