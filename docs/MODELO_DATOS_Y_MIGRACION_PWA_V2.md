# Modelo de datos y migración — Cubicador Forestal PWA V2


> **Nota de aplicabilidad para PWA V2 independiente:** este documento pertenece al diseño anterior orientado a migración V1→V2. Se conserva como referencia histórica de entidades de dominio y hallazgos del modelo legado, pero **no es el esquema físico ni la autoridad comercial de la arquitectura independiente**. No ejecutar su plan de migración ni crear sus stores de migración. Para la nueva arquitectura prevalecen la enmienda de base independiente, el Registro Canónico `RCS-PWA-V2-INDEPENDIENTE` v0.3, el contrato COM-PWA-V2-001 y el contrato INV-PWA-V2-001. En particular, la orden y la venta son entidades separadas; el antiguo estado `SalesOrder.CONFIRMED` no sustituye a `Sale`. V2 inicia vacía y no importa datos comerciales V1.

**Estado:** decisiones funcionales 1–5 aprobadas; auditoría técnica y plan de migración pendientes  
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
- `createdAt`, `createdBy` (nullable hasta incorporar autenticación), `installationId` (identificador local de instalación)

Si se corrigen mediciones, crear una nueva Calculation y actualizar `currentCalculationId`; no sobrescribir la instantánea anterior.

### 3.5 InventoryOperation
Cabecera de cada operación:
- `id` (PK)
- `type` (RECEIPT, RESERVE, RELEASE, SALE_ISSUE, ADJUSTMENT, VOID, REVERSAL)
- `date`
- `status` (POSTED, VOIDED)
- `referenceType`, `referenceId` (orden/venta asociada, nullable)
- `reason`
- `createdAt`, `createdBy` (nullable hasta incorporar autenticación), `installationId`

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
- `createdAt`, `createdBy` (nullable hasta incorporar autenticación), `installationId`

En la primera versión, `installationId` identifica una instalación de la PWA y no representa a una persona ni debe derivarse de una huella de hardware. Se genera una vez mediante UUID aleatorio, se persiste localmente y se incluye en eventos de auditoría. La fecha/hora se registra en formato ISO 8601. Cuando exista autenticación, se añadirá el identificador de usuario para eventos nuevos; no se reescribirá la autoría histórica.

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
- Pieza en estado AVAILABLE, sin reserva ni venta: permitir edición descriptiva.
- Cambiar mediciones: decisión aprobada. Crear una nueva Calculation inmutable, conservar todas las versiones anteriores y actualizar `currentCalculationId`. Recalcular con el mismo método; no cambiar de método como efecto implícito de una edición.
- La pieza ingresa inicialmente con una Calculation asociada. La operación RECEIPT/IN de ingreso inicial no impide corregirla mientras siga disponible y no tenga movimientos comerciales posteriores.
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

## 6.1 Excepción obligatoria: ventas de prueba actuales

Todas las ventas registradas en la instalación PWA actual fueron datos de prueba y el usuario confirmó que ya las eliminó desde la aplicación.

- Los snapshots/backups anteriores que las contengan se preservan íntegros como evidencia; no se editan ni purgan para retirar esos registros.
- Cada venta de prueba y sus líneas se clasifica como `EXCLUDED_TEST_DATA`.
- No se crean desde ellas `SalesOrder`, `SalesOrderLine`, `Piece`, `Calculation`, `InventoryOperation` ni `InventoryEntry`; en particular, nunca piezas `SOLD` ni movimientos `MIGRATED_SALE/SALE_ISSUE/OUT`.
- La regla general de migración histórica de la sección 7 aplica únicamente a ventas comerciales reales verificadas, no a datos de prueba.
- No inferir compradores, especies, piezas, mediciones ni stock desde ventas excluidas. Catálogos se migran solo si existen independientemente y son válidos.

## 7. Migración desde el estado actual

La migración debe ser no destructiva, repetible y transaccional:
1. Antes de migrar, exportar y verificar un respaldo JSON completo del estado V1/V2 actual.
2. Leer `state/main` sin modificarlo.
3. Clasificar primero cada venta y línea según procedencia y naturaleza. Excluir las ventas/líneas de prueba como `EXCLUDED_TEST_DATA`; solo para ventas comerciales reales verificadas y elegibles, crear pieza histórica con ID determinista y registrar su condición comercial real. No convertir borradores en ventas confirmadas.
4. Copiar comprador, especie, lote, fecha, precio, PT, importe, método, lecturas, mediciones, unidades y snapshots disponibles.
5. Para líneas comerciales históricas elegibles, marcar procedencia como `MIGRATED_SALE` y estado `SOLD`. Esta regla no se aplica a `EXCLUDED_TEST_DATA`, que no genera entidad operativa alguna.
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
- `commandReceipts`
- `migrationRuns`
- `migrationBatches`
- `migrationRecords`
- `migrationIssues`
- `legacyState`

El cambio de versión y creación de stores ocurre en `onupgradeneeded`; el traspaso de datos debe ejecutarse con estrategia controlada y verificación. `legacyState` conserva el keyPath físico `key` definido por A1; cada snapshot usa `key === snapshotId` (UUID estable), siendo `snapshotId` el identificador lógico. No borrar `legacyState` en la primera versión.

El catálogo, claves e índices se rigen por `REGISTRO_CANONICO_STORES_PWA_V2.md` v0.3. `meta` es el store de control compartido: todas las transacciones mutantes incluyen `meta` en modo `readwrite` y actualizan `dataGeneration` global atómicamente cuando modifican datos cubiertos. Los cuatro stores de evidencia de migración se conservan como trazabilidad durable. No se crea `coordination` ni `migrationStaging` en el esquema base.

**Importante:** la PWA funciona en navegador y puede tener pestañas abiertas. Manejar `versionchange`, cerrar conexiones antiguas y solicitar recarga si otra pestaña bloquea la actualización. Evitar depender de localStorage como almacenamiento alternativo silencioso para datos transaccionales.

## 9. Transacciones y recuperación

- Una confirmación de venta actualiza orden, operación, entradas y estado de piezas en una única transacción IndexedDB.
- Un ingreso de pieza crea pieza, cálculo, operación y entrada de inventario en una única transacción.
- Validar disponibilidad dentro de la transacción inmediatamente antes de reservar/vender.
- Ante error de persistencia, no limpiar formularios ni mostrar éxito.
- Respaldos deben incluir versión de esquema, fecha, stores y checksum/validación estructural; restauración se valida completamente antes de reemplazar datos.
- Mantener un mecanismo de exportación del legado hasta aprobar la migración.

## 10. Decisiones funcionales aprobadas

1. **Ingreso inmediato al inventario — APROBADO:** al confirmar la cubicación, crear Piece + Calculation + InventoryOperation(RECEIPT) + InventoryEntry(IN) en una única transacción. La pieza queda `AVAILABLE`.
2. **Edición y recálculo — APROBADO:** se permite corregir mediciones de una pieza disponible. Cada recálculo crea una nueva Calculation inmutable y actualiza `currentCalculationId`; las versiones anteriores permanecen consultables. No se altera el método automáticamente.
3. **Reserva explícita — APROBADO:** crear una orden no reserva ni descuenta piezas. La reserva es una acción explícita. Confirmar la venta registra la salida de inventario.

## 11. Decisiones funcionales aprobadas

1. **Ingreso inmediato al inventario:** al confirmar la cubicación, crear Piece + Calculation + InventoryOperation(RECEIPT) + InventoryEntry(IN) en una única transacción. La pieza queda `AVAILABLE`.
2. **Edición y recálculo:** se permite corregir mediciones de una pieza disponible. Cada recálculo crea una nueva Calculation inmutable y actualiza `currentCalculationId`; las versiones anteriores permanecen consultables. No se altera el método automáticamente.
3. **Reserva explícita:** crear una orden no reserva ni descuenta piezas. La reserva es una acción explícita. Confirmar la venta registra la salida de inventario.
4. **Migración de ventas históricas:** las piezas existentes dentro de ventas se migran como registros históricos `SOLD` con procedencia `MIGRATED_SALE`. No se reconstruyen existencias anteriores ni se infiere stock disponible.
5. **Autoría inicial:** mientras no exista autenticación, cada instalación de la PWA conserva un `installationId` UUID aleatorio persistido localmente. Los eventos registran `installationId` y fecha/hora ISO 8601. No se atribuyen acciones a personas ni se utiliza una huella de hardware. La futura autenticación añadirá `createdBy` a los eventos nuevos, sin reescribir el historial previo.

## 12. Pendientes técnicos para cierre

Las decisiones funcionales 1–5 están aprobadas. Antes de implementar aún se debe:
- auditar restricciones e índices únicos necesarios para impedir doble reserva/venta;
- especificar idempotencia y recuperación ante cierre de pestaña o interrupción durante migración;
- definir estrategia exacta para migración atómica por fases, dado que `onupgradeneeded` no debe contener operaciones asíncronas externas;
- definir conciliaciones obligatorias y umbrales: conteos, importes, PT, volúmenes y referencias;
- diseñar pruebas de migración, rollback, concurrencia entre pestañas y restauración de respaldos;
- resolver el tratamiento de anulaciones/reversiones y la disponibilidad física posterior de una pieza devuelta.

No iniciar implementación ni migración hasta cerrar estos puntos y aprobar el plan de pruebas.

## 13. Estado

Las cinco decisiones funcionales están aprobadas. El modelo sigue en etapa de especificación técnica: **no se modificó el código ni la base local y no se ejecutó ninguna migración**. Los métodos matemáticos aprobados permanecen congelados.
