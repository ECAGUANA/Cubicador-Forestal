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
