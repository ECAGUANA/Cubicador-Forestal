# Modelo de datos y migración — Cubicador Forestal PWA V2

**Estado:** diseño propuesto para revisión; no implementado  
**Rama:** `feature/pwa-v2-motor-matematico`  
**Ámbito:** exclusivamente PWA. No modifica ni describe el proyecto Android.

## 1. Hallazgo del modelo actual

La inspección de `index.html` identifica:
- IndexedDB `CubicadorForestalDB`, versión 1, con un único object store `state` y clave `main`.
- Un objeto global `state` con `buyers`, `prices`, `sales`, `species` y `version`.
- Cada pieza se construye dentro de `addPiece()` y se agrega a `draft`, que pertenece a la venta en preparación.
- `saveSale()` copia las piezas de `draft` dentro de `sale.lines`; no existe un registro autónomo de pieza previo a la venta.
- `allLines()` y `renderHistory()` derivan las tablas llamadas inventario de las líneas de ventas.
- `deleteSale()` elimina la venta del arreglo y, con ella, sus líneas. El historial no tiene movimientos de inventario independientes.
- Si IndexedDB no está disponible o falla la apertura, existe una ruta de respaldo a localStorage. `persist()` informa el error y lo vuelve a lanzar, pero el modelo de persistencia sigue siendo un único documento de estado.

**Conclusión:** hoy no existe inventario físico independiente. Las piezas se crean en el contexto de venta y el inventario histórico es una vista de ventas. La nueva arquitectura requiere separar los registros.

## 2. Principios del modelo objetivo

1. Una pieza se crea y se identifica antes de venderse.
2. El identificador de pieza es estable durante todo su ciclo.
3. La pieza no se copia al crear una orden o venta: estas la referencian.
4. Mediciones y resultados de cubicación se conservan como una instantánea auditable.
5. Una operación de inventario es la fuente de verdad para entradas, reservas, liberaciones, salidas y correcciones.
6. La venta confirmada y su salida de inventario deben persistirse atómicamente.
7. Ediciones, eliminaciones lógicas y anulaciones conservan historial.
8. Reportes son consultas derivadas; no mantienen saldos duplicados editables.
9. No cambiar métodos, fórmulas, precisión ni reglas matemáticas ya aprobadas.

## 3. Entidades propuestas

### 3.1 Species
- `id` (PK)
- `name`
- `active`
- `createdAt`, `updatedAt`

### 3.2 Buyer
- `id` (PK)
- `name`
- `contact`
- `active`
- `createdAt`, `updatedAt`

No eliminar físicamente compradores referenciados por ventas; permitir desactivarlos.

### 3.3 Piece
- `id` (PK, inmutable)
- `pieceCode` (código legible único)
- `type` (LOG, SAWN_TIMBER, STANDING_TREE)
- `speciesId` (FK)
- `reference`, `lotId`/lote, `origin`
- `status` (AVAILABLE, RESERVED, SOLD, VOIDED)
- `currentCalculationId` (FK)
- `createdAt`, `updatedAt`
- `deletedAt` (baja lógica, nullable)
- `version` (control de concurrencia/actualización)

El estado se deriva y valida contra operaciones de inventario; no se permite cambiarlo arbitrariamente desde un formulario.

### 3.4 Calculation
Instantánea inmutable de una cubicación:
- `id` (PK)
- `pieceId` (FK)
- `method` (uno de los cinco identificadores aprobados)
- `inputSnapshot` (valores originales y unidades)
- `normalizedSnapshot` (valores normalizados)
- `resultSnapshot` (volumen, PT y demás resultados pertinentes)
- `formulaVersion`, `engineVersion`
- `createdAt`, `createdBy` (nullable si no hay autenticación)

Si se corrigen mediciones, crear una nueva Calculation y actualizar `currentCalculationId`; no sobrescribir la instantánea anterior.

### 3.5 InventoryOperation
Cabecera de cada operación:
- `id` (PK)
- `type` (RECEIPT, RESERVE, RELEASE, SALE_ISSUE, ADJUSTMENT, VOID, REVERSAL)
- `date`
- `status` (POSTED, VOIDED)
- `referenceType`, `referenceId` (orden/venta asociada, nullable)
- `reason`
- `createdAt`, `createdBy`

### 3.6 InventoryEntry
Líneas tipadas de la operación:
- `id` (PK)
- `operationId` (FK)
- `pieceId` (FK)
- `action` (IN, RESERVE, RELEASE, OUT, COMPENSATE)
- `quantityPTSnapshot`, `volumeSnapshot` (si aplica; instantánea para auditoría)
- `createdAt`

No guardar un saldo independiente modificable por el usuario. La disponibilidad se obtiene conciliando entradas y salidas válidas por pieza.

### 3.7 SalesOrder
- `id` (PK)
- `buyerId` (FK)
- `date`, `status` (OPEN, RESERVED, CONFIRMED, CANCELLED)
- `lot`, `note`
- `createdAt`, `updatedAt`

### 3.8 SalesOrderLine
- `id` (PK)
- `orderId` (FK)
- `pieceId` (FK)
- `unitPricePT`
- `quantityPTSnapshot`
- `amountSnapshot`
- `pieceSnapshot` (especie, tipo, método, medidas descriptivas para preservar el documento comercial)

Restricción: una pieza no puede estar en dos órdenes con reserva activa ni en dos ventas confirmadas activas.

### 3.9 AuditEvent
- `id` (PK)
- `entityType`, `entityId`
- `action` (CREATE, UPDATE, SOFT_DELETE, RESTORE, RESERVE, RELEASE, CONFIRM, VOID, REVERSAL)
- `beforeSnapshot`, `afterSnapshot`
- `reason`
- `createdAt`, `createdBy`

## 4. Relaciones

- Species 1:N Piece.
- Piece 1:N Calculation; Piece.currentCalculationId apunta a la versión vigente.
- Piece 1:N InventoryEntry.
- InventoryOperation 1:N InventoryEntry.
- Buyer 1:N SalesOrder.
- SalesOrder 1:N SalesOrderLine.
- Piece 0:N SalesOrderLine a lo largo del historial; máximo una línea activa en una orden reservada o venta confirmada.
- AuditEvent referencia cualquier entidad por tipo e ID.

## 5. Reglas de edición y eliminación

### Editar
- Disponible, sin reserva ni venta: permitir edición descriptiva.
- Cambiar mediciones: crear nueva Calculation, conservar la anterior, recalcular con el mismo método salvo que el usuario inicie expresamente una nueva cubicación.
- Reservada: bloquear edición; primero liberar la reserva.
- Vendida: bloquear modificación de datos que afecten el documento comercial. Corregir mediante evento/operación compensatoria y mantener snapshot original.

### Eliminar
- Disponible y nunca involucrada en operación comercial: permitir baja lógica con motivo; no borrar físicamente.
- Reservada: liberar/cancelar primero.
- Vendida o con salida registrada: bloquear eliminación ordinaria; solo anulación/reversión auditada.
- Las piezas dadas de baja no aparecen como disponibles ni pueden seleccionarse en órdenes nuevas.

## 6. Transiciones

- Registro desde Cubicador: crear Piece + Calculation + InventoryOperation(RECEIPT) + InventoryEntry(IN), en una única transacción; estado AVAILABLE.
- Crear orden: crear SalesOrder y líneas referenciando piezas disponibles; todavía no produce salida.
- Reservar: operación RESERVE y entradas RESERVE; estado RESERVED.
- Cancelar orden: operación RELEASE; liberar piezas; estado AVAILABLE.
- Confirmar venta: en una transacción atómica, confirmar orden, crear operación SALE_ISSUE y líneas OUT, guardar snapshots de precio/importe; estado SOLD.
- Anular venta: no borrar ni reabrir silenciosamente; crear operación compensatoria REVERSAL/VOID con motivo y trazabilidad. La disponibilidad posterior depende de la condición física y autorización de la pieza.
- Baja lógica: evento SOFT_DELETE; no elimina operaciones previas.

## 7. Migración desde el estado actual

La migración debe ser no destructiva, repetible y transaccional:
1. Antes de migrar, exportar y verificar un respaldo JSON completo del estado V1/V2 actual.
2. Leer `state/main` sin modificarlo.
3. Para cada línea histórica de venta, crear una pieza con ID determinista de migración derivado de sale.id + line.id (o índice estable si line.id no existe); registrar la venta original como confirmada y la salida correspondiente.
4. Copiar comprador, especie, lote, fecha, precio, PT, importe, método, lecturas, mediciones, unidades y snapshots disponibles.
5. Marcar procedencia como `MIGRATED_SALE`; no inferir que esas piezas estaban disponibles antes de su venta.
6. Compradores y precios se migran sin alterar claves ni importes históricos.
7. Registros actuales no incluidos en ventas no existen en el modelo legado y no se pueden reconstruir por inferencia.
8. Ejecutar conciliación: número de ventas, número de líneas/piezas, totales monetarios, PT, volúmenes, compradores y claves de especies antes/después.
9. Mantener el objeto legado intacto en un almacén de archivo hasta que el usuario valide la migración y se completen respaldos.
10. Si cualquier paso falla, abortar toda la transacción y conservar el estado legado operativo.

## 8. IndexedDB propuesto

Migrar desde `CubicadorForestalDB` versión 1, store `state`, hacia versión 2 con stores:
- `meta`
- `species`
- `buyers`
- `pieces`
- `calculations`
- `inventoryOperations`
- `inventoryEntries`
- `salesOrders`
- `salesOrderLines`
- `auditEvents`
- `legacyState`

El cambio de versión y creación de stores ocurre en `onupgradeneeded`; el traspaso de datos debe ejecutarse con estrategia controlada y verificación. No borrar `legacyState` en la primera versión.

**Importante:** la PWA funciona en navegador y puede tener pestañas abiertas. Manejar `versionchange`, cerrar conexiones antiguas y solicitar recarga si otra pestaña bloquea la actualización. Evitar depender de localStorage como almacenamiento alternativo silencioso para datos transaccionales.

## 9. Transacciones y recuperación

- Una confirmación de venta actualiza orden, operación, entradas y estado de piezas en una única transacción IndexedDB.
- Un ingreso de pieza crea pieza, cálculo, operación y entrada de inventario en una única transacción.
- Validar disponibilidad dentro de la transacción inmediatamente antes de reservar/vender.
- Ante error de persistencia, no limpiar formularios ni mostrar éxito.
- Respaldos deben incluir versión de esquema, fecha, stores y checksum/validación estructural; restauración se valida completamente antes de reemplazar datos.
- Mantener un mecanismo de exportación del legado hasta aprobar la migración.

## 10. Decisiones pendientes antes de implementación

1. ¿El ingreso de una pieza debe ser inmediato al confirmar la cubicación, o debe existir una bandeja de cubicaciones pendientes de ingresar al inventario?
2. ¿Se permite editar mediciones y recalcular una pieza disponible, conservando las versiones anteriores? Recomendado: sí, con historial.
3. ¿Una orden reserva piezas inmediatamente o solo al confirmar una acción explícita de reserva? Recomendado: reserva explícita.
4. ¿Las piezas históricas de ventas deben mostrarse en inventario como vendidas/importadas, sin reconstruir existencias previas? Recomendado: sí.
5. ¿Se requiere responsable/usuario desde la primera versión o se registra inicialmente como dispositivo local? Debe definirse antes de cerrar auditoría.

## 11. Estado

Este documento define el modelo objetivo y el plan de migración para revisión. **No se modificó el código ni la base local.** No se autoriza aún la migración ni la implementación. Los métodos matemáticos aprobados permanecen congelados.
