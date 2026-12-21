# Registro Canónico de Stores — PWA V2 Independiente

**Identificador:** RCS-PWA-V2-INDEPENDIENTE  
**Versión:** 1.2  
**Estado:** PROPUESTA TÉCNICA — diseño RCS-N13 y atribución IAM incorporados como propuestas; RCS-N13 y RCS-N14 siguen abiertos; auditoría cruzada pendiente; NO aprobado para implementación  
**Rama:** `architecture/pwa-v2-independent`  
**Base propuesta:** `CubicadorForestalV2DB`  
**Versión inicial propuesta de IndexedDB:** `1`  
**Arquitectura:** instalación nueva, origen propio, base vacía, sin migración comercial V1.

---

## 1. Autoridad, alcance y límites

Este documento propone el catálogo físico de stores, claves e índices para la nueva PWA V2 independiente. Es subordinado a la enmienda arquitectónica independiente y a las decisiones funcionales y matemáticas previamente aprobadas.

Este RCS reemplaza como propuesta de diseño físico al catálogo anterior orientado a migración V1→V2. No elimina ni modifica el documento histórico anterior.

**No autoriza:**
- cambios de código;
- creación de la base productiva;
- migración o importación de datos comerciales;
- publicación o despliegue;
- restauración sobre una instalación operativa;
- cambios en el motor matemático;
- modificación de `main`.

La aprobación de este RCS requerirá auditoría cruzada con el modelo de datos, la arquitectura funcional, el gestor IndexedDB, el gestor de transacciones, concurrencia y backup/restauración.

## 2. Principios normativos propuestos

1. IndexedDB es la única fuente de verdad operativa.
2. No existe fallback de persistencia comercial a localStorage.
3. La base nueva inicia sin entidades comerciales heredadas.
4. No se abre ni consulta la base V1 desde el flujo operativo V2.
5. No hay stores de migración, staging de conversión V1 ni control de activación entre bases.
6. Los cambios que mantienen invariantes entre stores se realizan en una sola transacción IndexedDB.
7. Toda transacción mutante de negocio incluye `meta` en modo `readwrite` para coordinar el estado operativo y el contador de generación.
8. Un único libro físico registra los movimientos de inventario: cabecera `inventoryOperations` y líneas `inventoryEntries`.
9. Los cálculos registrados son inmutables y cada recálculo crea un nuevo registro.
10. Los comandos mutantes tienen idempotencia durable mediante `commandReceipts`.
11. La auditoría no se sustituye por snapshots derivados ni por logs de consola.
12. Los identificadores primarios son UUID strings generados antes de iniciar la transacción.
13. Los timestamps ISO 8601 UTC son metadatos de auditoría; nunca son árbitros de concurrencia ni sustituyen versiones/generaciones.
14. Los índices aceleran consultas; no reemplazan validaciones de unicidad/invariantes dentro de transacciones.
15. Las entidades históricas de V1 no se convierten en registros operativos V2.

## 3. Convenciones de claves y tipos

### 3.1 Convenciones

- Primary key: `id` salvo que se indique otra.
- Tipo de ID: string UUID.
- Fechas: string ISO 8601 UTC, por ejemplo `2026-12-21T14:30:00.000Z`.
- Cantidades, dimensiones y resultados: conservar el tipo exacto definido por el contrato del motor; no convertir valores racionales a Float/Double por comodidad.
- Campos opcionales: ausencia explícita o `null` según el contrato de entidad; cada entidad debe elegir una sola convención.
- Los índices compuestos se declaran como arrays de campos, en el orden indicado.
- Ningún índice se declara `unique` salvo indicación expresa.
- Los índices de estado/fecha son índices de consulta, no mecanismos de autorización.

### 3.2 Identificadores

Los IDs se generan en la capa de aplicación con UUID criptográficamente aleatorio disponible en el navegador. No deben depender de timestamps, contadores locales ni datos comerciales. La transacción confirma o rechaza la entidad; un ID generado para una transacción abortada puede descartarse.

### 3.3 Versionado

Cada entidad de dominio debe incluir `schemaVersion` o estar cubierta por la versión global del esquema, según se decida en el contrato de entidades. No duplicar versiones sin propósito definido.

La base inicia en versión IndexedDB 1 solo después de congelar este RCS y probar el `onupgradeneeded` inicial. Cambios futuros de stores/índices incrementarán la versión de base mediante una migración de esquema V2 controlada; eso no es migración comercial V1.

## 4. Catálogo canónico propuesto

| # | Store | KeyPath | Índices propuestos | Propósito |
|---:|---|---|---|---|
| 1 | `meta` | `key` | `byUpdatedAt` sobre `updatedAt` | Estado de instalación, esquema, generación, build/contrato y mantenimiento durable. |
| 2 | `species` | `id` | `byName` sobre `normalizedName`; `byStatus` sobre `status` | Catálogo de especies. |
| 3 | `clients` | `id` | `byName` sobre `normalizedName`; `byStatus` sobre `status` | Clientes comerciales. |
| 4 | `pieces` | `id` | `byStatus` sobre `status`; `bySpecies` sobre `speciesId`; `byCreatedAt` sobre `createdAt`; `byLot` sobre `lotId`; `byCurrentCalculation` sobre `currentCalculationId` | Piezas físicas e identidad estable del inventario. |
| 5 | `calculations` | `id` | `byPiece` sobre `pieceId`; `byPieceCreatedAt` compuesto [`pieceId`, `createdAt`]; `byMethod` sobre `methodId`; `byCreatedAt` sobre `createdAt` | Historial inmutable de cálculos. |
| 6 | `inventoryOperations` | `id` | `byType` sobre `type`; `byStatus` sobre `status`; `byCreatedAt` sobre `createdAt`; `byReference` compuesto [`referenceType`, `referenceId`] | Cabecera del libro único de movimientos físicos. |
| 7 | `inventoryEntries` | `id` | `byOperation` sobre `operationId`; `byPiece` sobre `pieceId`; `byPieceCreatedAt` compuesto [`pieceId`, `createdAt`]; `byLot` sobre `lotId` | Líneas tipadas del libro de movimientos. |
| 8 | `salesOrders` | `id` | `byStatus` sobre `status`; `byClient` sobre `clientId`; `byCreatedAt` sobre `createdAt`; `byConvertedAt` sobre `convertedAt` | Órdenes comerciales en todos sus estados, incluida la conversión. |
| 9 | `salesOrderLines` | `id` | `byOrder` sobre `orderId`; `byOrderPiece` UNIQUE compuesto [`orderId`, `pieceId`]; `byPiece` sobre `pieceId`; `bySpecies` sobre `speciesId`; `byLot` sobre `lotId` | Líneas preliminares de orden; una pieza no se duplica dentro de la misma orden. |
| 10 | `sales` | `id` | `byOrder` UNIQUE sobre `orderId`; `byClient` sobre `clientId`; `byConfirmedAt` sobre `confirmedAt` | Cabeceras de ventas confirmadas, una por orden. |
| 11 | `saleLines` | `id` | `bySale` sobre `saleId`; `bySourceOrderLine` UNIQUE sobre `sourceOrderLineId`; `byPiece` sobre `pieceId`; `bySpecies` sobre `speciesId`; `byLot` sobre `lotId` | Snapshots inmutables de líneas de venta confirmadas. |
| 12 | `auditEvents` | `id` | `byEntity` compuesto [`entityType`, `entityId`]; `byEventType` sobre `eventType`; `byOccurredAt` sobre `occurredAt`; `byCommand` sobre `commandId`; `byActorUser` sobre `actorUserId` | Historial de eventos de auditoría con atribución individual. |
| 13 | `commandReceipts` | `commandId` | `byCommandType` sobre `commandType`; `byInstallation` sobre `installationId`; `byCommittedAt` sobre `committedAt`; `byResultId` sobre `resultId` cuando aplique; `byActorUser` sobre `actorUserId` | Resultado durable e idempotencia de comandos con atribución individual. |
| 14 | `users` | `id` | `byLoginId` UNIQUE sobre `normalizedLoginId`; `byStatus` sobre `status`; `byCreatedAt` sobre `createdAt` | Identidades individuales y estado de cuenta. |
| 15 | `userCredentials` | `userId` | `byUpdatedAt` sobre `updatedAt` | Verificadores de credenciales y controles locales de intentos/bloqueo; separado del perfil de usuario. |
| 16 | `userRoleAssignments` | `id` | `byUser` sobre `userId`; `byRole` sobre `roleCode`; `byUserStatus` compuesto [`userId`, `status`]; `byUserRole` compuesto [`userId`, `roleCode`] | Asignaciones explícitas de roles, con estado vigente e historial de revocación. |

**Total propuesto: 16 stores.**

Este catálogo es deliberadamente mínimo. No se incluyen stores de migración V1, control A3, selector de base, ni copias comerciales históricas.

## 5. Contrato de cada store

### 5.1 `meta`

**KeyPath:** `key` (string).

Registros mínimos propuestos:

| key | Campos obligatorios | Función |
|---|---|---|
| `installation` | `key`, `installationId`, `createdAt`, `updatedAt` | Identidad aleatoria de esta instalación local. |
| `database` | `key`, `databaseName`, `schemaVersion`, `createdAt`, `updatedAt` | Identidad y versión de esquema. |
| `runtime` | `key`, `appBuildId`, `contractVersion`, `operationalStatus`, `dataGeneration`, `updatedAt` | Compatibilidad y estado operativo. |
| `maintenance` | `key`, `status`, `maintenanceId`, `kind`, `fencingToken`, `ownerTabId`, `ownerInstallationId`, `acquiredAt`, `leaseUntil`, `lastHeartbeatAt`, `phase`, `progress`, `backupId`/`sourceFingerprint` cuando aplique, `updatedAt` | Exclusión durable de tareas exclusivas. |
| `identityBootstrap` | `key`, `status`, `bootstrapVersion`, `completedAt`, `ownerUserId`, `commandId`, `updatedAt` | Estado durable del bootstrap inicial y cierre del registro público. Estados propuestos: `NOT_STARTED`, `COMPLETED`, `RECOVERY_REQUIRED`. |
| `identitySecurity` | `key`, `authGeneration`, `updatedAt` | Generación de autorización para invalidar sesiones locales obsoletas tras cambios de cuenta/roles/credenciales. |

Estados de `runtime.operationalStatus` propuestos: `READY`, `UPDATE_REQUIRED`, `RECOVERY_REQUIRED`, `READ_ONLY_DIAGNOSTIC`.

Estados de mantenimiento propuestos: `IDLE`, `ACTIVE`, `RECOVERY_REQUIRED`. `REQUESTED` es transitorio y no se persiste; finalización o aborto verificados retornan a `IDLE` y se auditan; la incertidumbre bloqueante usa `RECOVERY_REQUIRED`.

Tipos de mantenimiento previstos: `BACKUP_SNAPSHOT`, `RESTORE`, `SCHEMA_UPGRADE`, `REPAIR`.

Reglas:
- Los registros `installation`, `database`, `runtime` y `maintenance` son singleton lógicos identificados por su key fija.
- `dataGeneration` es entero seguro monotónico. Se incrementa dentro de la misma transacción que confirma una mutación de datos cubierta por el contador.
- `fencingToken` es entero seguro monotónico y no se restaura a un valor menor durante restauración. La política exacta de recuperación/monotonicidad debe definirse en el diseño de backup/restauración.
- La adquisición, renovación, recuperación y finalización de mantenimiento escriben `meta`.
- Toda transacción mutante de negocio incluye `meta` en modo readwrite y valida estado operativo/mantenimiento antes de mutar.
- No se guardan datos comerciales completos en `meta`.
- El estado READY no se establece hasta completar bootstrap y validación de esquema.

**Pendiente:** concretar si los registros singleton son objetos separados en el mismo store o si algunos campos se consolidan; esta propuesta usa keys fijas para evitar sobrescrituras de campos no relacionados. `identityBootstrap` e `identitySecurity` son parte de la propuesta RCS-N13 y no están aprobados para implementación.

### 5.2 `species`

Campos mínimos:
- `id`;
- `name`;
- `normalizedName`;
- `status` (`ACTIVE` / `INACTIVE`);
- `createdAt`, `updatedAt`;
- `version`.

Reglas:
- El nombre visible se conserva separado del normalizado.
- No borrar físicamente especies referenciadas por piezas/cálculos/ventas.
- La lista inicial puede ser vacía o precargada solo mediante catálogo aprobado.
- La unicidad del nombre normalizado debe validarse transaccionalmente; el índice no unique no impide duplicados.

### 5.3 `clients`

Campos mínimos:
- `id`;
- `displayName`;
- `normalizedName`;
- datos de contacto opcionales estrictamente necesarios;
- `status` (`ACTIVE` / `INACTIVE`);
- `createdAt`, `updatedAt`;
- `version`.

Reglas:
- La UI utiliza el término «Clientes».
- No borrar físicamente clientes referenciados por órdenes/ventas.
- La unicidad del nombre no se asume: pueden existir clientes con nombres iguales. Si se requiere detección de duplicados, será advertencia o regla de negocio aprobada.

### 5.4 `pieces`

Campos mínimos:
- `id`;
- `speciesId`;
- `lotId` (opcional);
- `status` (`AVAILABLE`, `RESERVED`, `SOLD`, `VOIDED`);
- `reservedByOrderId` opcional, obligatorio cuando `status = RESERVED`; ausente en los demás estados;
- `currentCalculationId`;
- `createdAt`, `updatedAt`;
- `version`;
- referencia de procedencia de alta;
- atributos físicos/descriptivos aprobados.

Reglas:
- Una pieza es identidad física estable, no una línea de venta ni un cálculo.
- La pieza ingresa a inventario al confirmar su cubicación mediante operación de inventario de recepción.
- Una pieza disponible puede recalcularse conforme a reglas; el registro previo de cálculo no se sobrescribe.
- Pieza reservada: requiere liberación antes de una edición incompatible.
- Pieza vendida o con movimientos: no se elimina ni sobrescribe; corrección por operación compensatoria auditada.
- El estado actual es una proyección mantenida transaccionalmente junto al libro de movimientos; su consistencia con el ledger debe validarse.
- No crear piezas a partir de archivos históricos JSON.

### 5.5 `calculations`

Campos mínimos:
- `id`;
- `pieceId`;
- `methodId` (uno de los cinco identificadores canónicos);
- `methodVersion`;
- entradas originales;
- entradas normalizadas;
- parámetros/constantes aplicadas;
- pasos matemáticos;
- resultado exacto y unidades;
- `createdAt`;
- `createdByInstallationId`;
- `status` según contrato de cálculo;
- `schemaVersion` del registro si se exige versionado de payload.

Reglas:
- Registro inmutable.
- Cada recálculo genera un nuevo ID y nuevo Calculation.
- `pieces.currentCalculationId` apunta al cálculo vigente.
- La creación de Calculation y actualización de Piece deben ocurrir en la misma transacción.
- Un preview no persistido no crea Calculation.
- No guardar Float/Double cuando el contrato matemático exige racional exacto.
- No incluir factor 270.

### 5.6 `inventoryOperations`

Campos mínimos:
- `id`;
- `type`: `RECEIPT`, `RESERVE`, `RELEASE`, `SALE_ISSUE`, `ADJUSTMENT`, `VOID`, `REVERSAL`;
- `status`: estado de ciclo de vida aprobado;
- `occurredAt`, `createdAt`;
- `referenceType`, `referenceId`, obligatorios cuando el tipo de operación tenga entidad de dominio propietaria. Para `RESERVE`/`RELEASE`: `ORDER` + `orderId`; para `SALE_ISSUE`: `SALE` + `saleId`. Los demás tipos siguen la referencia específica que cierre el contrato de inventario.
- `reasonCode`/motivo cuando corresponda;
- `reversesOperationId` opcional;
- `commandId`;
- `createdByUserId`;
- `createdByInstallationId`;
- `schemaVersion`.

Reglas:
- `createdByUserId` identifica al actor autenticado que ejecutó el comando; no se acepta nombre libre como sustituto.
- Es la cabecera del único libro físico de movimientos.
- Una operación y todas sus líneas se confirman o abortan juntas.
- No crear tablas/ stores alternativos de movimientos de pieza o lote.
- Las reversiones son compensatorias; no borrar físicamente operaciones confirmadas.
- Las operaciones deben ser idempotentes por commandId/recibo.
- Los cambios de estado de Piece se mantienen en la misma transacción que operación y líneas.

### 5.7 `inventoryEntries`

Campos mínimos:
- `id`;
- `operationId`;
- `pieceId`;
- `entryType`: `IN`, `RESERVE`, `RELEASE`, `OUT`, `COMPENSATE`;
- `quantity`: entero discreto fijo `1` por pieza/entrada en el MVP; no se admiten fracciones. La secuencia durable por pieza se definirá en INV-P03.
- `occurredAt`, `createdAt`;
- `lotId` opcional;
- `sourceEntryId` opcional para compensación;
- `schemaVersion`.

Reglas:
- Cada línea pertenece a exactamente una cabecera.
- Una operación que afecta piezas debe tener una o más líneas.
- Las líneas confirmadas son inmutables; corregir mediante nueva operación compensatoria.
- `pieceId` debe referenciar una pieza existente.
- No mantener saldo independiente editable en la línea; el estado de pieza se deriva/valida contra la secuencia de movimientos según el diseño de dominio.
- Cada línea representa una pieza indivisible y su `quantity` es exactamente 1; no se admiten fracciones en el MVP.

### 5.8 `salesOrders`

Campos mínimos:
- `id`;
- `clientId`;
- `status`: `OPEN`, `RESERVED`, `CONVERTED`, `CANCELLED`;
- `createdAt`, `updatedAt`;
- `convertedAt` opcional;
- `version`;
- totales/snapshots preliminares necesarios según política;
- `commandId` de última transición cuando aplique.

Reglas:
- Una orden no reserva automáticamente.
- La reserva explícita genera operación `RESERVE`.
- Una orden puede permanecer abierta o cancelarse sin producir una venta.
- La conversión comercial crea una entidad `Sale` independiente; `CONVERTED` solo indica que la orden originó una venta.
- La conversión, creación de venta/líneas, salida de inventario y auditoría se realizan en una transacción atómica.
- Una orden convertida no vuelve a OPEN mediante edición simple.

### 5.9 `salesOrderLines`

Campos mínimos:
- `id`;
- `orderId`;
- `pieceId`;
- `speciesId`;
- `lotId` opcional;
- `calculationId` propuesto para comercialización;
- PT/unidad comercial preliminar;
- precio por PT preliminar;
- importe preliminar;
- `createdAt`, `updatedAt`;
- `version`.

Reglas:
- La línea referencia una pieza existente; no crea pieza.
- Una orden puede contener múltiples especies, lotes y métodos.
- El precio y el importe son preliminares y editables según el contrato comercial.
- La confirmación copia los valores aprobados a `saleLines` como snapshot inmutable.
- La línea no crea movimientos de inventario.

### 5.10 `sales`

Campos mínimos:
- `id`;
- `orderId` (único);
- `clientId`;
- `status` (creada directamente como `CONFIRMED`);
- `confirmedAt`;
- total y moneda conforme al contrato financiero;
- snapshots del cliente y resumen comercial;
- `commandId`;
- `schemaVersion`.

Reglas:
- Solo existe después de confirmación comercial exitosa.
- Una orden produce cero o una venta en el MVP.
- Es inmutable después de confirmar; correcciones mediante proceso compensatorio.
- La creación de la venta es atómica con las líneas, la salida de inventario, la conversión de la orden y la auditoría.

### 5.11 `saleLines`

Campos mínimos:
- `id`;
- `saleId`;
- `sourceOrderLineId`;
- `pieceId`;
- `calculationId`;
- snapshots de especie, lote, método y descripción necesarios;
- PT confirmado;
- precio unitario por PT;
- importe confirmado;
- moneda/unidad monetaria conforme al contrato financiero;
- `createdAt`;
- `schemaVersion`.

Reglas:
- Cada línea corresponde a una pieza física vendida.
- Conserva el acuerdo comercial al momento de confirmar, sin depender de datos de catálogo editables.
- Es inmutable después de confirmar.
- La misma pieza no puede pertenecer a dos ventas confirmadas activas.

### 5.12 `auditEvents`

Campos mínimos:
- `id`;
- `entityType`, `entityId`;
- `eventType`;
- `occurredAt`;
- `installationId`;
- `actorUserId`;
- `commandId` opcional;
- `correlationId` opcional;
- `beforeVersion`, `afterVersion` cuando aplique;
- `summary` estructurado sin datos sensibles innecesarios;
- `schemaVersion`.

Reglas:
- Append-only desde la API de dominio.
- No actualizar ni borrar eventos ordinarios.
- Eventos de corrección/reversión se agregan como nuevos eventos.
- Los datos del evento deben permitir reconstruir qué entidad cambió y por qué, sin duplicar indiscriminadamente payloads completos.
- La retención y exportación se definen en política de auditoría/backup.

### 5.13 `commandReceipts`

**KeyPath:** `commandId`.

Campos mínimos:
- `commandId`;
- `commandType`;
- `commandVersion`;
- `payloadFingerprint`;
- `canonicalizationVersion`;
- `status` (`COMMITTED`);
- `resultType`;
- `resultId`;
- `resultSnapshot` mínimo;
- `committedAt`;
- `installationId`;
- `actorUserId`;
- `schemaVersion`.

Reglas:
- `actorUserId` identifica al usuario autenticado que originó el comando; los comandos de bootstrap usan la identidad OWNER recién creada como actor de inicialización y deben distinguirse por tipo de comando.
- Recibo y efecto de dominio se confirman en la misma transacción.
- Mismo commandId + payloadFingerprint + commandVersion: replay del resultado confirmado.
- Mismo commandId con payloadFingerprint o commandVersion diferente: rechazo `IDEMPOTENCY_KEY_REUSE_CONFLICT`.
- El recibo no se confirma si el comando aborta.
- La retención no puede eliminar recibos todavía necesarios para evitar duplicados; política de retención pendiente.
- No almacenar secretos ni payloads comerciales completos en el recibo salvo necesidad justificada.


### 5.14 `users`

**KeyPath:** `id` (UUID string).

Campos propuestos:
- `id`;
- `loginId`: identificador de acceso elegido para la cuenta;
- `normalizedLoginId`: representación canónica utilizada para búsqueda y unicidad;
- `displayName`;
- `status`: `ACTIVE` o `DISABLED`;
- `createdAt`, `updatedAt`;
- `createdByUserId`: ausente únicamente para el primer OWNER creado por bootstrap;
- `version`.

Índices propuestos:
- `byLoginId` sobre `normalizedLoginId`, unique;
- `byStatus` sobre `status`;
- `byCreatedAt` sobre `createdAt`.

Reglas propuestas:
- La identidad se representa por `id`, no por nombre visible ni por rol.
- `loginId` debe ser único después de normalizarse. La gramática, longitud, caracteres permitidos y si será nombre de usuario, teléfono u otro identificador siguen pendientes de decisión funcional.
- No almacenar contraseña, PIN ni verificador en este store.
- No borrar físicamente cuentas que tengan eventos o comandos históricos; desactivar conserva la identidad y la atribución.
- Solo OWNER autorizado puede crear, editar, activar o desactivar cuentas posteriores al bootstrap.
- No se puede desactivar al último OWNER activo ni retirar su último rol OWNER. La comprobación se realiza dentro de la misma transacción.
- El nombre visible no es clave de acceso ni prueba de identidad.

### 5.15 `userCredentials`

**KeyPath:** `userId` (UUID string; relación uno-a-uno con `users.id`).

Campos propuestos:
- `userId`;
- `credentialVersion`;
- `kdfAlgorithm`;
- `kdfParameters` versionados;
- `salt` codificada en Base64URL;
- `verifier` derivado, codificado en Base64URL;
- `failedAttemptCount`;
- `lastFailedAt` opcional;
- `lockedUntil` opcional;
- `changedAt`, `updatedAt`.

Reglas propuestas:
- Nunca almacenar contraseñas/PIN en texto plano, cifrados reversibles ni logs.
- Cada cuenta tiene un salt aleatorio independiente y un verificador derivado mediante una función de derivación resistente a ataques de diccionario.
- El algoritmo, parámetros, longitud del salt/verificador, límites de intentos y duración del bloqueo deben fijarse en un perfil criptográfico separado y probado; esta versión no aprueba todavía algoritmo ni parámetros concretos.
- El bloqueo temporal por intentos fallidos no cambia `users.status`; una cuenta desactivada permanece desactivada independientemente del bloqueo.
- El registro de intentos fallidos debe actualizarse sin crear eventos de auditoría por cada intento ordinario; los bloqueos y eventos relevantes sí deben quedar registrados.
- La lectura/verificación criptográfica se realiza fuera de una transacción IndexedDB de larga duración; antes de confirmar el resultado se revalidan `credentialVersion`, estado de cuenta y datos necesarios dentro de una transacción corta para evitar aceptar una credencial obsoleta por carrera.
- La ausencia de credenciales para un usuario activo es una inconsistencia de integridad y bloquea su autenticación; no se crea una credencial por defecto.

### 5.16 `userRoleAssignments`

**KeyPath:** `id` (UUID string).

Campos propuestos:
- `id`;
- `userId`;
- `roleCode`: uno de `OWNER`, `ADMIN`, `COMMERCIAL`, `INVENTORY`, `AUDITOR`;
- `status`: `ACTIVE` o `REVOKED`;
- `assignedAt`;
- `assignedByUserId` (ausente únicamente en la asignación inicial OWNER creada por bootstrap);
- `revokedAt` y `revokedByUserId` cuando se revoque;
- `version`.

Índices propuestos:
- `byUser` sobre `userId`;
- `byRole` sobre `roleCode`;
- `byUserStatus` compuesto [`userId`, `status`];
- `byUserRole` compuesto [`userId`, `roleCode`].

Reglas propuestas:
- Un usuario puede tener varias asignaciones ACTIVE; los permisos efectivos son la unión explícita de permisos de sus roles ACTIVE.
- La asignación/revocación es una operación autorizada y auditada. No se permite autoasignación ni autoelevación.
- La revocación conserva el registro; no se elimina físicamente la asignación.
- La aplicación debe impedir duplicados ACTIVE del mismo par usuario/rol mediante validación transaccional; el índice compuesto no unique no sustituye esa validación.
- Los roles son códigos canónicos del contrato IAM; no se crean roles arbitrarios en el MVP.
- La operación debe impedir que el sistema quede sin ningún OWNER activo.
- Cambios de cuenta, credenciales o roles incrementan `meta.identitySecurity.authGeneration` en la misma transacción. Las sesiones locales con una generación anterior deben reautenticarse antes de ejecutar comandos protegidos.
- La asignación OWNER posterior al bootstrap requiere autorización OWNER y queda registrada con actor y auditoría.

## 6. Stores excluidos del catálogo inicial

| Store/estructura anterior | Decisión | Justificación |
|---|---|---|
| `legacyState` | Excluido | V2 no conserva snapshot V1 dentro de la base operativa. |
| `migrationRuns` | Excluido | No hay migración comercial V1→V2. |
| `migrationBatches` | Excluido | No hay conversión por lotes de legado. |
| `migrationRecords` | Excluido | No se generan mapas de procedencia de registros migrados. |
| `migrationIssues` | Excluido | No existe staging de incidencias de migración. |
| `CubicadorForestalControl` | Excluida | No se requiere selector/control entre dos bases. |
| `pieceMovements` / `batchMovements` | Excluidos | Un único libro: `inventoryOperations` + `inventoryEntries`. |
| `sales` / `saleLines` | Incluidos | La decisión COM-PWA-V2-001 separa la orden de la venta confirmada; ambas entidades tienen responsabilidades distintas. |
| `backupFiles` | Excluido | El archivo de backup se descarga/almacena externamente; no guardar blobs duplicados en la base operativa. |
| `restoreStaging` | No incluido aún | La estrategia de restauración está pendiente; añadir solo si el diseño aprobado requiere staging persistente dentro de la misma base. |
| `historicalV1` | Excluido | El JSON histórico se consulta en un visor aislado, fuera de stores operativos. |

La exclusión es del catálogo propuesto, no una orden de borrar documentos históricos ni de modificar bases existentes.

## 7. Matriz de transacciones

Toda transacción mutante incluye `meta` readwrite, valida `runtime.operationalStatus` y `maintenance.status`, y actualiza `dataGeneration` cuando cambian datos cubiertos.

| Comando | Stores incluidos (mínimo) | Invariantes |
|---|---|---|
| Bootstrap inicial | `meta`, `users`, `userCredentials`, `userRoleAssignments`, `auditEvents`, `commandReceipts` | Verificar `identityBootstrap=NOT_STARTED` y ausencia de cuentas; crear usuario, credencial y asignación OWNER; marcar `COMPLETED`; guardar auditoría y recibo en una sola transacción. No habilitar comandos de negocio antes de validar el bootstrap. |
| Crear especie | `meta`, `species`, `auditEvents`, `commandReceipts` | Normalización, estado activo y unicidad si se aprueba. |
| Crear cliente | `meta`, `clients`, `auditEvents`, `commandReceipts` | ID único; no asumir nombre único. |
| Iniciar sesión / registrar intento fallido | `users`, `userCredentials` (+ `auditEvents` solo para eventos de seguridad relevantes) | Verificar cuenta activa, bloqueo y versión de credencial; actualizar contador/bloqueo de forma atómica. La derivación criptográfica no debe mantener abierta una transacción IndexedDB. |
| Crear cuenta posterior | `meta`, `users`, `userCredentials`, `userRoleAssignments`, `auditEvents`, `commandReceipts` | Actor OWNER autenticado y autorizado; login único; credencial inicial; roles explícitos; incrementar `authGeneration`; todo o nada. |
| Editar/desactivar cuenta o cambiar credencial | `meta`, `users`, `userCredentials`, `auditEvents`, `commandReceipts` | Revalidar actor y expectedVersion; impedir desactivar/cambiar al último OWNER activo; incrementar `authGeneration`. |
| Asignar/revocar rol | `meta`, `users`, `userRoleAssignments`, `auditEvents`, `commandReceipts` | Actor OWNER autorizado; no autoasignación; evitar duplicado ACTIVE; preservar al menos un OWNER activo; incrementar `authGeneration`. |
| Registrar cubicación/pieza | `meta`, `pieces`, `calculations`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | Cálculo persistido, pieza y recepción de inventario atómicos. |
| Recalcular pieza disponible | `meta`, `pieces`, `calculations`, `auditEvents`, `commandReceipts` | Pieza AVAILABLE; nuevo Calculation; actualizar currentCalculationId; no borrar anterior. |
| Crear orden | `meta`, `clients`, `salesOrders`, `salesOrderLines`, `pieces`, `calculations`, `auditEvents`, `commandReceipts` | Validar cliente y referencias de piezas/cálculos dentro de la transacción; no reserva automática. |
| Reservar orden | `meta`, `salesOrders`, `salesOrderLines`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | Todas las piezas disponibles; reserva atómica; si una falla, abortar todo. |
| Liberar reserva | `meta`, `salesOrders`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | Solo reserva vigente; liberar con operación explícita. |
| Confirmar venta | `meta`, `clients`, `salesOrders`, `salesOrderLines`, `sales`, `saleLines`, `pieces`, `calculations`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | Crear Sale/SaleLines, convertir orden y registrar salida de inventario en una transacción atómica; no doble venta de pieza. |
| Cancelar orden abierta | `meta`, `salesOrders`, `auditEvents`, `commandReceipts` | Orden OPEN sin reservas vigentes; no crea venta ni salida. |
| Cancelar orden reservada | `meta`, `salesOrders`, `salesOrderLines`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | Liberar todas las reservas propias y cancelar la orden en una sola transacción; todo o nada. |
| Revertir operación confirmada | `meta`, `pieces`, `sales`, `saleLines`, `salesOrders`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | Operación compensatoria; no borrar venta ni historial. |
| Backup snapshot | `meta` + todos los stores del snapshot, readonly | Snapshot coherente; comandos nuevos pueden requerir pausa breve durable. |
| Restauración | Por definir | Validar paquete antes de aplicar; procedimiento recuperable; no habilitar hasta verificación. |

Los stores exactos por comando deberán validarse con el contrato de cada caso de uso. La tabla es el mínimo de diseño, no autorización para implementar.

## 8. Reglas de consistencia e índices

### 8.1 Integridad referencial

IndexedDB no impone claves foráneas. Toda referencia debe validarse dentro de la transacción que la crea o cambia:

- `pieces.speciesId → species.id`;
- `pieces.currentCalculationId → calculations.id`;
- `calculations.pieceId → pieces.id`;
- `inventoryEntries.operationId → inventoryOperations.id`;
- `inventoryEntries.pieceId → pieces.id`;
- `salesOrders.clientId → clients.id`;
- `sales.orderId → salesOrders.id` (único);
- `sales.clientId → clients.id`;
- `saleLines.saleId → sales.id`;
- `saleLines.sourceOrderLineId → salesOrderLines.id`;
- `saleLines.pieceId → pieces.id`;
- `saleLines.calculationId → calculations.id`;
- `salesOrderLines.orderId → salesOrders.id`;
- `salesOrderLines.pieceId → pieces.id`;
- `salesOrderLines.speciesId → species.id`;
- `salesOrderLines.calculationId → calculations.id`;
- `auditEvents` y `commandReceipts` mantienen referencias de trazabilidad, no FK restrictivas a entidades que podrían archivarse.

Una referencia faltante provoca aborto del comando y error de integridad; no se corrige silenciosamente.

### 8.2 Índices

- Los índices compuestos deben usar el orden indicado y definirse con nombre estable.
- Los índices no unique no garantizan unicidad.
- No crear índice unique sobre nombre de cliente.
- La unicidad de nombre de especie, si se requiere, debe decidirse explícitamente y probarse con transacción concurrente.
- No crear índices redundantes sin caso de consulta documentado.
- Los campos indexados deben estar presentes en todos los registros que se consultarán por ese índice; definir normalización de opcionales antes de crear índices.

### 8.3 Versionado optimista

Entidades editables incluyen `version` entero. Las actualizaciones requieren `expectedVersion` y aumentan versión en la misma transacción. Un conflicto produce `ENTITY_VERSION_CONFLICT`; no sobrescribir silenciosamente.

Los registros inmutables (calculations, inventoryOperations, inventoryEntries, auditEvents y commandReceipts) no se versionan mediante update ordinario.

## 9. Catálogos de estados

### 9.1 Pieza

- `AVAILABLE`
- `RESERVED`
- `SOLD`
- `VOIDED`

### 9.2 Orden y venta

Estados de orden:
- `OPEN`
- `RESERVED`
- `CONVERTED`
- `CANCELLED`

La venta es una entidad separada, creada únicamente al confirmar comercialmente una orden. La venta y sus líneas confirmadas son inmutables. No se usa `SalesOrder.CONFIRMED` como sustituto de `Sale`.

### 9.3 Operación de inventario

Tipos:
- `RECEIPT`
- `RESERVE`
- `RELEASE`
- `SALE_ISSUE`
- `ADJUSTMENT`
- `VOID`
- `REVERSAL`

Líneas:
- `IN`
- `RESERVE`
- `RELEASE`
- `OUT`
- `COMPENSATE`

La semántica y las transiciones exactas deben coincidir con el libro único aprobado y el diseño de dominio.

## 10. Backup, restauración y visor histórico

### 10.1 Backup V2

El backup contiene todos los stores operativos incluidos en un manifiesto versionado. Como mínimo:
- identidad de instalación;
- nombre y versión de base;
- schemaVersion;
- buildId/contractVersion;
- dataGeneration;
- fecha de snapshot;
- inventario de stores;
- conteos por store;
- canonicalización y SHA-256;
- validación de referencias;
- marcador de paquete completo/restaurable.

No incluir base V1, control A3 ni stores de migración.

### 10.2 Restauración

El RCS no selecciona aún la estrategia física. Debe definirse si la restauración:
- usa staging persistente en stores dedicados dentro de la base;
- utiliza una base temporal independiente y un reemplazo controlado de la base V2;
- o utiliza otro mecanismo con garantías equivalentes.

No declarar atomicidad entre bases. El procedimiento debe soportar fallos/cierres, validación completa antes de habilitar escrituras y preservación del paquete original.

La restauración no puede reducir `fencingToken` ni `recoveryEpoch` si esos contadores se incorporan al contrato definitivo. Debe definirse qué metadatos se restauran y cuáles pertenecen al entorno local actual.

### 10.3 Visor JSON V1

El respaldo V1 no se almacena en stores operativos. El visor procesa un archivo aportado manualmente, fuera de las transacciones de dominio. La visualización no crea ni modifica entidades de V2.

## 11. Stores no operativos y futuras extensiones

No se añaden al esquema inicial sin necesidad demostrada:
- `attachments`;
- `documents`;
- `syncQueue`;
- `workspaces`;
- `notifications`;
- `backupBlobs`;
- `restoreStaging`;
- `historicalImports`.

La autenticación individual local/offline y el procedimiento funcional de bootstrap están aprobados mediante IAM-PWA-V2-001. Como propuesta técnica para RCS-N13, esta versión incorpora `users`, `userCredentials` y `userRoleAssignments`, y dos registros singleton en `meta`: `identityBootstrap` e `identitySecurity`. La propuesta separa perfiles, verificadores y asignaciones; las sesiones se mantienen en memoria y no se añade un store durable de sesiones. El bootstrap crea el primer usuario, su verificador y su asignación OWNER, y cierra el registro inicial en una sola transacción. Las cuentas posteriores y sus roles solo pueden ser administrados por OWNER autorizado. El identificador funcional de acceso ya está decidido: `loginId` único, independiente del nombre visible, con comparación insensible a mayúsculas/minúsculas y recorte de espacios iniciales/finales; el cambio requiere procedimiento autorizado. Siguen pendientes el perfil criptográfico, recuperación, sesiones entre pestañas, definición técnica precisa de normalización y auditoría cruzada. La limitación de borrado total del origen (RCS-N14) fue aceptada funcionalmente y debe tratarse como riesgo explícito, no como garantía técnica resuelta. Por tanto, esta propuesta no autoriza congelación ni implementación. La sincronización multi-dispositivo, workspaces y archivos adjuntos siguen siendo extensiones no aprobadas.

## 12. Cuestiones abiertas que bloquean congelación

| ID | Cuestión | Impacto |
|---|---|---|
| RCS-N01 | Verificar que la separación orden/venta de COM-PWA-V2-001 esté implementada coherentemente en stores, relaciones, índices y transacciones. | Concepto resuelto; coherencia técnica en auditoría |
| RCS-N02 | Definir estructura exacta de valores exactos, unidades y snapshots en Calculation y SalesOrderLine. | Alto |
| RCS-N03 | Definir si Piece mantiene estado actual materializado o se deriva del ledger; si se materializa, especificar reconciliación. | Crítico |
| RCS-N04 | Definir gramática de operación/entries, cantidades, reversión parcial y compensación. | Crítico |
| RCS-N05 | Definir transacciones completas para reservar/liberar/cancelar/confirmar. | Crítico |
| RCS-N06 | Auditar la propagación de `actorUserId`/`createdByUserId` en entidades, operaciones, recibos y eventos de todos los comandos, conforme a IAM. Esta versión propone los campos en `inventoryOperations`, `auditEvents` y `commandReceipts`; falta conciliación completa con COM, INV, RET y el modelo ER. | Alto — propuesta parcial |
| RCS-N07 | Definir índices compuestos, opcionales y unicidad real. | Medio |
| RCS-N08 | Definir retención de commandReceipts y auditEvents. | Medio |
| RCS-N09 | Definir backup/restauración y metadatos no restaurables. | Crítico |
| RCS-N10 | Definir el catálogo inicial de especies y si comienza vacío. | Medio |
| RCS-N11 | Definir el formato de JSON histórico y sus límites. | Medio |
| RCS-N12 | Definir qué eventos aumentan dataGeneration y si meta readwrite en todas las mutaciones causa contención aceptable. | Alto |
| RCS-N13 | Validar y cerrar el diseño propuesto de persistencia IAM: `users`, `userCredentials`, `userRoleAssignments`, registros `identityBootstrap` e `identitySecurity` en `meta`, claves, índices, ciclo de vida, transacciones, invalidación de sesiones y reglas de último OWNER. Aplicar el `loginId` funcional ya aprobado (único, independiente del nombre visible, recorte de espacios iniciales/finales y comparación insensible a mayúsculas/minúsculas), precisando su normalización técnica; seleccionar perfil criptográfico y recuperación. La estructura física aquí propuesta no está aprobada. | Crítico — propuesta incorporada, pendiente de diseño y pruebas |
| RCS-N14 | Limitación aceptada funcionalmente: si se eliminan IndexedDB y todos los marcadores del mismo origen, una PWA puramente offline no puede distinguir una instalación nueva de una instalación previamente configurada cuyo almacenamiento fue borrado. No se incorpora ancla de confianza externa/preaprovisionada en esta arquitectura. Deben detectarse las pérdidas parciales/corrupciones cuando sobrevivan marcadores; ante inconsistencias, activar `RECOVERY_REQUIRED`/fail-closed y nunca reabrir automáticamente el bootstrap. No presentar el control local como protección inviolable. | Riesgo arquitectónico aceptado y documentado; no bloquea por sí solo la decisión funcional, pero limita las garantías de seguridad |

**No congelar schemaVersion 1 mientras existan cuestiones críticas RCS-N03, N04, N05, N09 o N13 sin resolución documentada. RCS-N14 permanece como riesgo arquitectónico aceptado y debe conservarse explícitamente en los controles, pruebas y documentación de seguridad; su aceptación no equivale a eliminar la limitación. RCS-N01 queda resuelta conceptualmente por COM-PWA-V2-001; su reflejo técnico debe completarse y auditarse.**

## 13. Pruebas de aceptación del RCS

| ID | Prueba | Resultado |
|---|---|---|
| RCS-T01 | Crear base V2 en origen limpio | Solo los 13 stores propuestos para el esquema; sin datos comerciales heredados. |
| RCS-T02 | Intentar abrir base V1 desde el código V2 | No forma parte del flujo; ninguna dependencia operativa. |
| RCS-T03 | Fallo de IndexedDB al guardar | No fallback localStorage; comando falla sin éxito falso. |
| RCS-T04 | Registrar pieza con cubicación | Calculation, Piece, operación RECEIPT y línea IN se confirman juntos. |
| RCS-T05 | Recalcular pieza AVAILABLE | Nuevo Calculation; anterior preservado. |
| RCS-T06 | Intentar recalcular pieza RESERVED/SOLD | Bloqueo conforme a reglas de dominio. |
| RCS-T07 | Dos pestañas venden la misma pieza | Solo una confirma salida. |
| RCS-T08 | Confirmar orden con varias piezas, una no disponible | Abortan todos los cambios de la confirmación. |
| RCS-T09 | Reintentar commandId ya confirmado | Replay, sin duplicar operación. |
| RCS-T10 | Reutilizar commandId con payload distinto | Rechazo. |
| RCS-T11 | Revertir salida confirmada | Operación compensatoria; no borrar operación original. |
| RCS-T12 | Importar JSON histórico V1 | Se visualiza sin crear entidades operativas. |
| RCS-T13 | JSON inválido o excesivo | Rechazo controlado, sin mutación de base. |
| RCS-T14 | Backup completo | Todos los stores y conteos coinciden con snapshot. |
| RCS-T15 | Restauración interrumpida | Recuperación definida; no habilitar escrituras con estado ambiguo. |
| RCS-T16 | Esquema incompatible | Bloqueo de comandos hasta actualización aprobada. |
| RCS-T17 | dataGeneration | Incrementa una vez por comando confirmado según contrato, no por lectura ni por abort. |
| RCS-T18 | Integridad referencial rota | El comando se aborta; no se repara silenciosamente. |
| RCS-T19 | Bootstrap en base nueva | Se crean exactamente un usuario, una credencial y una asignación OWNER; marcador COMPLETED, auditoría y recibo quedan confirmados juntos. |
| RCS-T20 | Dos pestañas intentan bootstrap simultáneo | Solo una transacción confirma; la otra detecta bootstrap completado y no crea otro OWNER inicial. |
| RCS-T21 | Crear cuenta posterior con actor ADMIN/COMMERCIAL/INVENTORY/AUDITOR | Rechazo transaccional. |
| RCS-T22 | Desactivar o retirar OWNER al último OWNER activo | Rechazo; nunca queda la instalación sin OWNER activo. |
| RCS-T23 | Cambiar rol o desactivar usuario con sesión en otra pestaña | `authGeneration` cambia y la sesión obsoleta debe reautenticarse antes de mutar. |
| RCS-T24 | Falta `userCredentials` para usuario ACTIVE | Integridad inválida; autenticación bloqueada, sin crear credencial implícita. |
| RCS-T25 | IndexedDB desaparece pero sobreviven marcadores locales de instalación previa | Estado RECOVERY_REQUIRED; no abrir bootstrap. |
| RCS-T26 | Se eliminan todos los datos del origen, incluidos marcadores | La PWA no puede detectar por sí sola que existió una instalación anterior; limitación aceptada. No prometer protección absoluta ni reabrir bootstrap ante inconsistencias detectables. |
| RCS-T27 | Crear dos cuentas con `loginId` que solo difieren en mayúsculas/minúsculas | La unicidad normalizada detecta la colisión y rechaza el duplicado. |
| RCS-T28 | Crear dos cuentas cuyos `loginId` solo difieren por espacios iniciales/finales | La unicidad normalizada detecta la colisión y rechaza el duplicado. |
| RCS-T29 | Intentar cambiar el `loginId` sin procedimiento autorizado | Rechazo; el cambio requiere autorización, autenticación y auditoría. |

Las pruebas son requisitos pendientes, no resultados ya obtenidos.

## 14. Criterio de aprobación

Este RCS podrá proponerse para aprobación cuando:
- la decisión conceptual RCS-N01 esté reflejada en stores, relaciones, índices y transacciones; las cuestiones críticas N03, N04, N05 y N09 estén resueltas;
- cada entidad tenga contrato completo de campos y tipos;
- los índices estén justificados por consultas concretas;
- el modelo ER coincida con los stores;
- las transacciones sean consistentes con inventario y ventas;
- el backup/restauración tenga protocolo recuperable;
- la auditoría confirme ausencia de residuos de migración V1 y contradicciones A3;
- el prototipo aislado valide las garantías críticas de IndexedDB.

**Estado actual: propuesta de catálogo con diseño IAM RCS-N13 incorporado para revisión. RCS-N13 continúa crítico y pendiente de diseño/pruebas. RCS-N14 es una limitación arquitectónica aceptada funcionalmente y documentada como riesgo; no apto todavía para congelar ni implementar.**

## 15. Registro de cambios

| Versión | Fecha | Cambio | Estado |
|---|---|---|---|
| 0.1 | 2026-12-21 | Catálogo inicial de 11 stores para PWA V2 independiente y sin migración comercial V1. | Propuesta histórica |
| 0.2 | 2026-12-21 | Incorpora `sales` y `saleLines`, separa la orden de la venta confirmada y alinea estados y transacciones con COM-PWA-V2-001. | Propuesta histórica |
| 0.3 | 2026-12-21 | Completa stores de validación y cancelación reservada; incorpora unicidad de línea de origen y sincroniza la matriz transaccional. | Propuesta histórica |
| 0.4 | 2026-12-21 | Alinea commandReceipts con el gestor de transacciones, agrega reservedByOrderId, quantity discreta 1, referencia de operación por tipo e índices únicos de líneas. | Propuesta histórica |
| 0.5 | 2026-12-21 | Completa el registro singleton de mantenimiento y alinea sus campos/estados con el gestor de concurrencia. | Histórico |
| 0.6 | 2026-12-21 | Reconoce la autenticación individual local/offline aprobada para el MVP; retira users de la lista de extensiones futuras y abre RCS-N13 para diseñar su persistencia sin aprobar aún un store. | Pendiente de auditoría
| 0.7 | 2026-12-21 | Incorpora explícitamente RCS-N13 como bloqueo crítico de persistencia IAM; no aprueba stores ni campos. | Pendiente de diseño y auditoría
| 0.8 | 2026-12-21 | Consolida RCS-N13 para reflejar múltiples roles por usuario y unión explícita de permisos aprobadas funcionalmente; elimina duplicidad de la cuestión abierta. | Pendiente de diseño y auditoría |
| 0.9 | 2026-12-21 | Incorpora los requisitos funcionales aprobados para bootstrap del primer OWNER, cierre del registro público, administración posterior por OWNER autorizado y recuperación fail-closed; no aprueba stores ni estructura física IAM. | Histórico |
| 1.0 | 2026-12-21 | Incorpora como propuesta técnica RCS-N13 tres stores IAM (`users`, `userCredentials`, `userRoleAssignments`), dos registros singleton en `meta`, transacciones de bootstrap/administración, invalidación por `authGeneration` y pruebas IAM; identifica RCS-N14 sobre imposibilidad de detectar borrado total del almacenamiento local offline. No aprueba implementación ni congelación. | Histórico |
| 1.1 | 2026-12-21 | Completa parcialmente la propuesta de atribución IAM: agrega `actorUserId` a `auditEvents` y `commandReceipts`, `createdByUserId` a `inventoryOperations`, índices por actor y excepción documentada para la asignación OWNER inicial. RCS-N06 sigue abierto para conciliación cruzada. | Histórico |
| 1.2 | 2026-12-21 | Registra la aprobación funcional del `loginId` único, independiente del nombre visible, normalizado con recorte de espacios iniciales/finales y comparación insensible a mayúsculas/minúsculas; el cambio requiere procedimiento autorizado. Registra la aceptación explícita de RCS-N14 como riesgo arquitectónico offline, incorpora pruebas de colisión normalizada y ajusta los criterios de congelación. No aprueba la estructura IAM para implementación. | Propuesta técnica; auditoría pendiente |
