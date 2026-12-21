# Registro Canónico de Stores — Cubicador Forestal PWA V2

**Identificador:** RCS-PWA-V2-001  
**Versión:** 0.3  
**Estado:** referencia canónica documental conforme a A3; registro aún NO aprobado para implementación  
**Fecha:** 2026-12-21  
**Rama:** `feature/pwa-v2-motor-matematico`  
**Ámbito:** exclusivamente Cubicador Forestal PWA V2. Android queda fuera del alcance.

## 1. Propósito y autoridad

Este documento concentra en un único registro el inventario lógico de stores persistentes y temporales mencionados por los diseños de IndexedDB, transacciones/idempotencia, backup/restauración, migración y concurrencia.

Su finalidad es eliminar discrepancias entre documentos y servir como referencia común para:
- esquema IndexedDB y sus versiones;
- alcance de transacciones y comandos;
- control de mantenimiento y concurrencia;
- backup, recuperación y restauración;
- migración V1→V2, staging, trazabilidad y conciliación.

**Este registro no implementa ni aprueba el esquema.** Los nombres, claves e índices marcados como propuestos requieren validación cruzada y aprobación. No autoriza modificar código, ejecutar migraciones, borrar datos, cambiar `main` ni alterar el motor matemático congelado.

Jerarquía documental vigente conforme a A3 de la Especificación Técnica:
1. Decisiones funcionales expresas del usuario y sus enmiendas aprobadas.
2. Especificación Técnica de Integridad y Migración PWA V2 (A1, A2 y A3): autoridad normativa de requisitos de integridad, preservación, migración, activación, backup/restauración y autorización. Las enmiendas prevalecen solo en los puntos que modifican expresamente.
3. Este Registro Canónico: única fuente de verdad documental para nombres de stores, claves primarias, keyPaths, índices, clasificación, propiedad y perfiles de persistencia. Su autoridad de catálogo no equivale a aprobación de implementación; mientras esté en estado propuesto, no autoriza cambios de esquema.
4. Diseños técnicos de gestores: describen cómo cumplir los requisitos y el catálogo; no pueden redefinirlos.
5. Especificaciones de pruebas, auditorías y evidencias: verifican cumplimiento, no crean decisiones ni autorizaciones.

Si se detecta contradicción, no se resuelve silenciosamente: se registra incidencia y se corrige el documento subordinado o se solicita decisión.

## 2. Convenciones

- **Operativo:** entidad de negocio que participa en operaciones normales.
- **Control/técnico:** metadatos, idempotencia, coordinación o trazabilidad del proceso.
- **Legado:** fuente original preservada, no utilizada como libro operativo V2.
- **Migración:** registros de ejecución, procedencia, anomalías o lotes.
- **Staging:** datos preparados y aún no activados; nunca visibles como datos operativos.
- **Reconstruible:** derivable de fuentes autoritativas; su inclusión en backup depende de que la reconstrucción sea demostrable y esté aprobada.
- **Pendiente:** el diseño no permite fijar todavía la decisión.

Las claves e índices indicados son propuestas de diseño. No deben convertirse en una migración estructural hasta aprobar el esquema y la versión exacta.

## 3. Catálogo canónico propuesto

### 3.1 Stores de dominio operativo

| Store | Clase | Clave primaria propuesta | Índices propuestos | Propietario funcional | Mutabilidad y restricciones |
|---|---|---|---|---|---|
| `species` | Operativo | `id` | `nameKey` no único; `active` | Catálogo de especies | Alta/edición controlada; no asumir unicidad de nombre hasta aprobar normalización. |
| `buyers` | Operativo | `id` | `nameKey` no único; `active` | Clientes | Alta/edición/desactivación; preservar referencias históricas. |
| `pieces` | Operativo | `id` | `pieceCode` (unicidad pendiente); `speciesId`; `status`; `currentCalculationId`; `deletedAt` | Ciclo de vida de pieza/inventario | Estado actual/proyección; no borrar físicamente piezas con movimientos. |
| `calculations` | Operativo histórico | `id` | `pieceId`; `createdAt`; compuesto `[pieceId, createdAt]` | Motor de cubicación/integración | Append-only; cada recálculo crea nuevo registro inmutable. |
| `inventoryOperations` | Operativo histórico | `id` | `type`; `status`; `createdAt`; compuesto `[referenceType, referenceId]` | Libro de operaciones de inventario | Append-only/corrección compensatoria; no usar referencia como índice único. |
| `inventoryEntries` | Operativo histórico | `id` | `operationId`; `pieceId`; `action`; compuesto `[pieceId, action]` | Líneas del libro de inventario | Append-only; unicidad de movimientos se valida transaccionalmente. |
| `salesOrders` | Operativo | `id` | `buyerId`; `status`; `date` | Órdenes/ventas | Estados y transiciones según arquitectura funcional; no descontar inventario al crear orden. |
| `salesOrderLines` | Operativo | `id` | `orderId`; `pieceId`; compuesto `[orderId, pieceId]` no único inicialmente | Líneas de orden/venta | Referencia a piezas existentes; resolver si una orden admite varias líneas de una misma pieza. |
| `auditEvents` | Operativo histórico/técnico | `id` | `entityType`; `entityId`; `createdAt`; `installationId`; compuesto `[entityType, entityId]` | Auditoría de dominio | Append-only desde la aplicación; no usar como recibo idempotente. |

**Observación sobre ventas:** los documentos existentes modelan `SalesOrder` y `SalesOrderLine`, y la confirmación de venta transforma/confirmaría la orden. No está cerrada la necesidad de una entidad o store separado `sales`/ `salesLines`. No crear esos stores por inferencia. Se requiere decisión explícita sobre si la orden confirmada es el documento de venta o si existe una entidad documental separada.

### 3.2 Stores de control y soporte

| Store | Clase | Clave primaria propuesta | Índices propuestos | Propietario | Mutabilidad y restricciones |
|---|---|---|---|---|---|
| `meta` | Control/técnico | `key` | Ninguno | Gestor IndexedDB + coordinación bajo contrato de propiedad | Store de control compartido elegido para MVP PWA V2: versión, modelo activo, estado migración, instalación, mantenimiento/fencing, recoveryEpoch y dataGeneration. Todas las transacciones mutantes de aplicación incluyen `meta` en modo readwrite. |
| `commandReceipts` | Control/idempotencia | `commandId` | `commandType`; `installationId`; `committedAt`; `resultId` (índice opcional sujeto a patrón de consulta) | Gestor de transacciones | Insertar/consultar dentro de la misma transacción que los efectos del comando; campos alineados con el contrato de recibo; retención pendiente. |

**Decisión RCS-01 — RESUELTA:** se adopta `meta` como store de control compartido para el MVP PWA V2. Toda transacción mutante de aplicación incluye `meta` en modo `readwrite`, lee y valida el estado de mantenimiento/recoveryEpoch y, cuando modifica datos cubiertos, incrementa `dataGeneration` en la misma transacción. La adquisición, renovación, recuperación y finalización de mantenimiento también escriben `meta`. El solapamiento de alcance fuerza serialización transaccional entre comandos y mantenimiento. No se crea `coordination` en el esquema base. Esta decisión prioriza una barrera de integridad simple y demostrable sobre el paralelismo de escrituras; el coste de contención global debe medirse antes de aprobación final. Cambiar a `coordination` requeriría una nueva decisión y actualización coordinada de todos los diseños.

### 3.3 Stores de legado y migración

| Store | Clase | Clave primaria propuesta | Índices propuestos | Propietario | Mutabilidad y restricciones |
|---|---|---|---|---|---|
| `state` | Legado V1 | `key` (registro conocido `main`) | Ninguno | Adaptador de lectura legado | Preservar sin mutar ni eliminar durante migración V2. |
| `legacyState` | Legado/snapshot | `key` (keyPath físico exigido por A1; valor igual a `snapshotId`) | `snapshotId` (identificador lógico único); `sourceId`; `capturedAt`; `sourceFingerprint` | Migración/backup | Cada snapshot es inmutable y único. `key` y `snapshotId` contienen el mismo UUID estable para mantener compatibilidad con A1 y permitir trazabilidad semántica. Varios snapshots de una misma fuente pueden coexistir. No sustituye ni modifica `state/main`. |
| `migrationRuns` | Migración/control | `migrationId` | `status`; `startedAt`; `sourceFingerprint` | Motor de migración | Un registro por intento; permanece como evidencia auditable después de COMMITTED. No se purga por cierre del proceso. |
| `migrationBatches` | Migración/control | `batchId` (PK estable) | `migrationId`; `batchNumber`; `status`; `fencingToken` | Motor de migración | Checkpoint/recibo de lote; unicidad lógica de `[migrationId, batchNumber]` validada transaccionalmente hasta que se apruebe una clave compuesta. Permanece como evidencia después de COMMITTED. |
| `migrationRecords` | Migración/procedencia | `migrationRecordId` (ID estable) | `migrationId`; `sourceRecordKey`; `targetRecordId`; `disposition` | Motor de migración | Mapa fuente→destino y disposición; se conserva como evidencia auditable durable después de COMMITTED. La unicidad de fuente por migración se valida transaccionalmente. |
| `migrationIssues` | Migración/anomalías | `issueId` | `migrationId`; `severity`; `status`; `sourceRecordKey` | Motor de migración | Excepciones y decisiones; se conserva el registro y su resolución después de COMMITTED. No descartar anomalías al reanudar ni purgar por cierre. |


**No duplicar mecanismos:** `migrationBatches` es la propuesta más explícita para checkpoints/recibos de lotes. No guardar el mismo recibo simultáneamente en `meta` y `migrationBatches` sin contrato de autoridad. `commandReceipts` queda reservado para comandos de aplicación; no mezclar recibos de comandos de usuario con checkpoints masivos.

### 3.4 Stores no aprobados / alternativas descartadas provisionalmente

| Nombre | Tratamiento actual | Motivo |
|---|---|---|
| `coordination` | No incluir en el esquema base por ahora | Alternativa a `meta`; evitar dos stores de control hasta cerrar contrato transaccional. |
| `sales` / `salesLines` | No incluir por ahora | No está decidida una entidad de venta separada de la orden confirmada. |
| `migrationStaging` / stores `*_staging` | No incluir en el esquema base por ahora | Alternativas de staging físico; no son stores aprobados. Preferir prototipo de base temporal/paralela antes de decidir. |
| `dataGeneration` como store | No crear | Se propone como clave/registro dentro de `meta`, no como store independiente. |

## 4. Contrato mínimo de control en `meta`

El contrato adoptado para el MVP es almacenar registros `{ key, value }` para:

| Clave | Contenido conceptual | Escritura/autoridad |
|---|---|---|
| `schemaId` | Identificador semántico del esquema | Gestor IndexedDB |
| `schemaVersion` | Versión semántica | Gestor IndexedDB |
| `activeDataModel` | `NONE`, `LEGACY`, `V2` o estado desconocido controlado | Solo activador/migrador puede promover a V2 |
| `migrationStatus` | Estado del proceso de migración | Motor de migración |
| `migrationId` | Intento activo/último identificado | Motor de migración |
| `installationId` | UUID aleatorio persistente de instalación | Inicialización segura una sola vez |
| `maintenance` | Tipo, propietario, ID, lease, `recoveryEpoch` y fencing token vigentes | Gestor de concurrencia |
| `nextFencingToken` | Secuencia monotónica dentro del `recoveryEpoch` vigente | Gestor de concurrencia, incremento transaccional |
| `recoveryEpoch` | Época de recuperación que invalida tokens emitidos antes de una restauración | Coordinador de restauración, incrementada bajo protocolo exclusivo y nunca restaurada desde el snapshot antiguo |
| `dataGeneration` | Contador global monotónico de cambios durables V2 | Primitiva común de comando, incrementada dentro de toda transacción mutante que altere datos incluidos en snapshot |

**Decisión RCS-01:** se adopta `dataGeneration` global para el MVP, como contador monotónico que simplifica la invalidación de proyecciones y la demostración de snapshot consistente. Cada transacción mutante que altere datos incluidos en el snapshot debe leer e incrementar el registro en `meta` dentro de la misma transacción que modifica esos datos. Esto serializa escrituras que comparten `meta` y puede introducir contención global; el rendimiento debe medirse en prototipo antes de aprobación final. Para restauración, no se confiará en el `nextFencingToken` del snapshot: el proceso debe establecer una nueva `recoveryEpoch` bajo exclusión y emitir tokens en una secuencia nueva. La viabilidad de persistir esa época fuera del conjunto restaurado y el protocolo exacto siguen pendientes de prueba; no se declara resuelto solo por añadir los campos.

### 4.1 Propiedad y escritura de claves de `meta`

La propiedad del store es compartida a nivel físico, pero la autoridad de cada clave es exclusiva. Ningún gestor puede reemplazar el objeto completo de metadatos ni escribir claves ajenas.

| Clave/prefijo | Escritor autorizado | Lectores | Regla de actualización |
|---|---|---|---|
| `schemaId`, `schemaVersion`, `createdAt`, `lastUpgradeAt`, `lastKnownGoodSchemaVersion` | Gestor IndexedDB | Todos los gestores | Solo durante inicialización/upgrade validado; no cambia estado de migración ni modelo activo. |
| `activeDataModel`, `migrationStatus`, `migrationId` | Motor de migración/activador | Arranque, backup, comandos | Transiciones explícitas; `V2/COMMITTED` solo al completar activación atómica. |
| `installationId` | Inicializador de instalación | Todos los gestores | Crear una sola vez con UUID aleatorio criptográficamente seguro; nunca regenerar por restauración ordinaria. |
| `maintenance`, `nextFencingToken`, `recoveryEpoch` | Gestor de concurrencia/restauración bajo protocolo exclusivo | Todos los comandos y gestores | Mutación transaccional; el comando solo consulta/valida; restauración invalida autoridad previa. |
| `dataGeneration` | Primitiva común de escritura | Backup, concurrencia, diagnóstico | Incremento atómico en cada mutación durable cubierta; no escribir directamente desde módulos de dominio. |

Toda actualización debe modificar únicamente la clave propia mediante `put({key, value})` o una primitiva equivalente que preserve el resto de registros. La propiedad compartida del object store no implica permiso compartido sobre cada clave.

## 5. Reglas transaccionales y de propiedad

1. **Contrato adoptado para el MVP (RCS-01):** toda transacción mutante incluye `meta` en modo `readwrite`, `commandReceipts` cuando corresponda y todos los stores de dominio afectados. La lectura/validación de mantenimiento, la escritura de dominio y el incremento de `dataGeneration` ocurren dentro de esa misma transacción cuando corresponda. La adquisición/renovación/finalización de mantenimiento también escribe `meta`, garantizando solapamiento transaccional.
2. Validación de precondiciones, lectura de estado, escritura de dominio, auditoría, recibo idempotente y actualización de `dataGeneration` deben ocurrir atómicamente cuando formen parte del mismo comando. La primitiva común rechaza comandos si `maintenance` está activo o si el `recoveryEpoch`/fencing token no corresponde.
3. La adquisición, renovación y finalización de mantenimiento usan transacciones readwrite sobre `meta`.
4. Cada etapa/lote exclusivo verifica `maintenanceId` y `fencingToken` dentro de la transacción que escribe.
5. La interfaz/proyección solo se actualiza después del evento `complete` de IndexedDB.
6. No se esperan red, timers ni promesas externas dentro de una transacción IndexedDB.
7. Ninguna consulta operativa puede exponer registros de staging no comprometidos.

La lista exacta de stores por comando se conserva en el diseño de transacciones, pero debe reconciliarse con este catálogo antes de implementación.

## 6. Perfiles de backup y recuperación

El manifiesto debe declarar el perfil y el alcance exacto. No se permite inferir completitud por el nombre del archivo.

| Perfil | Propósito | Contenido mínimo | ¿Puede restaurarse como V2 operativo? |
|---|---|---|---|
| `V1_LEGACY` | Preservar/exportar fuente V1 | Snapshot opaco del objeto legado, procedencia y metadatos disponibles; si proviene de IndexedDB, `state/main` | No. Requiere perfilado, adaptador y migración controlada. |
| `V2_FULL` | Recuperación completa de V2 comprometido | Todos los stores operativos y técnicos obligatorios, incluidos `commandReceipts` y todos los stores de evidencia de migración que existan (`migrationRuns`, `migrationBatches`, `migrationRecords`, `migrationIssues`); `legacyState`/`state` según reglas de 6.3; conteos, manifiesto, versión, generación, canonicalización y SHA-256 | Sí, solo tras validar, restaurar en temporal y conciliar. |
| `MIGRATION_RECOVERY` | Reanudar/diagnosticar migración incompleta | Snapshot de fuente, `migrationRuns`, `migrationBatches`, `migrationRecords`, `migrationIssues`, checkpoints, staging y fencing/procedencia aplicables | No como V2 operativo. Solo recuperación controlada del proceso. |
| `DIAGNOSTIC_STAGING` | Diagnóstico y análisis de datos preparados/no comprometidos | Registros de staging, anomalías, perfilado, referencias a fuente y metadatos técnicos estrictamente necesarios | No. Nunca activar directamente como V2. |

### 6.1 Reglas de completitud

- `V2_FULL` solo se genera si `activeDataModel = V2`, migración/activación está `COMMITTED`, no hay lote pendiente ni staging operativo sin resolver y todos los stores obligatorios de la versión están presentes.
- Un esquema creado pero sin migración comprometida no es `V2_FULL`.
- Un proceso incompleto no puede presentarse como backup V2 completo aunque contenga algunos stores V2.
- Los stores obligatorios vacíos se incluyen con conteo cero; no se omiten.
- Los stores desconocidos/no clasificados bloquean la etiqueta `V2_FULL` hasta resolver su alcance.
- El hash se calcula sobre representación canónica versionada, no sobre `JSON.stringify` sin contrato.
- Snapshot debe ser consistente; no exportar stores en transacciones separadas y afirmar atomicidad sin evidencia.
- El backup de recuperación no reemplaza el backup externo de fuente previo a migración.

### 6.2 Ventas de prueba

Los snapshots/backups de origen que todavía contengan ventas de prueba se preservan íntegros como evidencia y fuente histórica. Esos registros se marcan/excluyen del modelo operativo V2 conforme a la decisión documentada: no crear órdenes/ventas históricas `SOLD`, piezas ni movimientos a partir de las ventas de prueba actuales. No reintroducirlas desde backups antiguos. Esta regla no decide el tratamiento de ventas comerciales reales verificadas de otras fuentes.

### 6.3 Preservación de legado y evidencia de migración

- Si la instalación conserva `state/main`, el backup `V2_FULL` debe incluirlo como snapshot legado opaco, sin normalizar ni modificar. Si no existe, el manifiesto declara `legacySourcePresent = false` y la razón/estado de origen conocido; no se inventa un snapshot.
- Si existe `legacyState`, `V2_FULL` incluye todos los snapshots preservados y sus metadatos de procedencia. `legacyState` no sustituye automáticamente a `state/main`; ambos se incluyen cuando ambos existen.
- `legacyState` conserva el keyPath físico `key` exigido por A1. Para cada registro, `key` debe ser exactamente igual al campo `snapshotId` (UUID estable); `snapshotId` es el identificador lógico usado por contratos, manifiestos y referencias. No se cambia el keyPath ni se requiere recrear el object store. Cada snapshot incluye `sourceId`, `sourceFormat`, `capturedAt`, `sourceFingerprint`, hash de archivo/fuente cuando exista, resultado de validación y referencia a backup externo.
- Los cuatro stores de evidencia de migración (`migrationRuns`, `migrationBatches`, `migrationRecords`, `migrationIssues`) forman parte de `V2_FULL` cuando existen. No se excluyen por estar la migración en estado COMMITTED.
- `MIGRATION_RECOVERY` sigue siendo un paquete adicional para checkpoints, estado temporal y datos necesarios para reanudar un proceso incompleto. No sustituye la evidencia durable incluida en `V2_FULL`.
- Staging no comprometido no se incluye como dato operativo V2; se preserva únicamente en `MIGRATION_RECOVERY` o `DIAGNOSTIC_STAGING`.

## 7. Política de restauración

- `V1_LEGACY`: restauración/importación a entorno temporal de perfilado; nunca activación automática.
- `V2_FULL`: validación íntegra, restauración en base temporal aislada, conciliación y autorización explícita antes de una restauración productiva.
- `MIGRATION_RECOVERY`: reanudar solo tras validar identidad de fuente, checkpoint, recibos y fencing token; un token de propietario anterior debe quedar invalidado.
- `DIAGNOSTIC_STAGING`: solo inspección/diagnóstico; no promover directamente a datos activos.
- No sobrescribir stores productivos uno por uno dejando una mezcla si falla la restauración.
- La estrategia final (base paralela, staging separado o selector de base activa) queda pendiente de prototipo.

## 8. Matriz preliminar de inclusión por store

Leyenda: **S** = incluir; **C** = condicional; **N** = excluir; **P** = pendiente de definición. La matriz es propuesta y depende del catálogo final aprobado.

| Store | V1_LEGACY | V2_FULL | MIGRATION_RECOVERY | DIAGNOSTIC_STAGING |
|---|---:|---:|---:|---:|
| `state` | S | C (obligatorio si existe en la base de origen; ausencia declarada en manifiesto si no existe) | S | S |
| `meta` | N | S | S | S |
| `species` | N | S | C | C |
| `buyers` | N | S | C | C |
| `pieces` | N | S | C | C |
| `calculations` | N | S | C | C |
| `inventoryOperations` | N | S | C | C |
| `inventoryEntries` | N | S | C | C |
| `salesOrders` | N | S | C | C |
| `salesOrderLines` | N | S | C | C |
| `auditEvents` | N | S | C | C |
| `legacyState` | N | C (todos los snapshots existentes; ausencia declarada si no existe) | S | S |
| `commandReceipts` | N | S | C | C |
| `migrationRuns` | N | C (todos los registros existentes; evidencia durable) | S | S |
| `migrationBatches` | N | C (todos los checkpoints existentes; evidencia durable) | S | S |
| `migrationRecords` | N | C (todos los mapas de procedencia existentes) | S | S |
| `migrationIssues` | N | C (todas las anomalías y resoluciones existentes) | S | S |


Los stores de evidencia de migración que se incluyan en `V2_FULL` no se purgan por el hecho de estar comprometida la migración. Cualquier retención/compactación futura requiere política aprobada, exportación verificable, restauración probada y autorización explícita. No existe autorización de purga en este documento.

## 9. Decisiones abiertas que bloquean el cierre del registro

| ID | Decisión pendiente | Opciones / tensión | Recomendación de trabajo (no aprobación) |
|---|---|---|---|
| RCS-01 | Store de control | `meta` compartido vs `coordination` dedicado | **RESUELTA:** `meta` compartido para el MVP; todas las mutaciones incluyen `meta` readwrite; `dataGeneration` global; medir contención antes de aprobación final. |
| RCS-02 | Checkpoints de lotes | `migrationBatches` vs claves dentro de `meta` | Preferir `migrationBatches` por claridad; una única fuente autoritativa de recibos. |
| RCS-03 | Staging | Store genérico, stores paralelos o base paralela | Prototipar base temporal/paralela; evitar exposición accidental de registros parciales. |
| RCS-04 | Persistencia de procedencia/anomalías | `migrationRecords`/`migrationIssues` permanentes o exportación externa tras cierre | Conservar hasta aprobación de política de auditoría/retención; no purgar por defecto. |
| RCS-05 | Entidad de venta | Orden confirmada como venta vs stores `sales` separados | Resolver semántica documental y requisitos de reportes antes de agregar stores. |
| RCS-06 | Claves e índices | Unicidad de `pieceCode`, normalización `nameKey`, líneas duplicadas | Definir reglas de negocio y probarlas con corpus; no imponer índices únicos prematuramente. |
| RCS-07 | Fencing tras restauración | Cómo establecer época nueva sin confiar en token del snapshot | **ABIERTA:** el store de control es `meta`; falta definir/probar cómo persistir `recoveryEpoch` fuera del snapshot restaurado o establecer autoridad monotónica equivalente. |
| RCS-08 | `dataGeneration` | Global vs por dominio | **RESUELTA PARA MVP:** contador global dentro de `meta`, incrementado en toda transacción mutante cubierta; medir contención y probar cobertura total. |
| RCS-09 | Retención de recibos | Retención indefinida vs compactación/exportación | No purgar hasta definir ventana de reintento, backup y auditoría. |
| RCS-10 | Versión exacta de esquema | Versión 2 propuesta; código y stores actuales deben inspeccionarse antes | No fijar número definitivo en este documento. |

## 10. Matriz de transacciones: mínimo de stores por operación

Esta matriz resume el diseño de transacciones; es un contrato preliminar y debe completarse con todas las operaciones:

| Operación | Stores mínimos propuestos |
|---|---|
| Confirmar cubicación | `meta`, `commandReceipts`, `pieces`, `calculations`, `inventoryOperations`, `inventoryEntries`, `auditEvents` |
| Corregir mediciones de pieza disponible | `meta`, `commandReceipts`, `pieces`, `calculations`, `auditEvents` |
| Crear orden | `meta`, `commandReceipts`, `salesOrders`, `salesOrderLines`, `auditEvents` |
| Reservar/liberar piezas | `meta`, `commandReceipts`, `salesOrders`, `salesOrderLines`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents` |
| Confirmar venta | `meta`, `commandReceipts`, `salesOrders`, `salesOrderLines`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents` |
| Anular/revertir venta | Los stores comerciales y de inventario afectados + `meta`, `commandReceipts`, `auditEvents` |
| Baja lógica de pieza | `meta`, `commandReceipts`, `pieces`, `auditEvents` y stores necesarios para comprobar movimientos |
| Adquirir/renovar/finalizar mantenimiento | `meta` |
| Descubrir/perfilar fuente | Lectura readonly de fuente/backup; sin stores operativos V2; registrar `migrationRuns`/`migrationIssues` solo si se persiste la ejecución o anomalía |
| Preparar staging | `meta`, `migrationRuns`, stores de staging aislado (si se aprueban), `migrationRecords`, `migrationIssues` según etapa |
| Convertir lote | `meta`, stores destino/staging aplicables, `migrationRuns`, `migrationBatches`, `migrationRecords`, `migrationIssues`, y `auditEvents` cuando se registren eventos de dominio |
| Conciliar/validar | Lectura consistente de staging/destino y `migrationRecords`; escribir resultado/issue en `migrationRuns`/`migrationIssues` dentro de transacción cuando corresponda |
| Activar V2 | `meta` + todos los stores destino requeridos; transición `activeDataModel=V2` y `migrationStatus=COMMITTED` atómica con selector/activación |
| Lote de migración (resumen) | `meta`, stores de staging/destino aplicables, `migrationRuns`, `migrationBatches`, `migrationRecords`, `migrationIssues` según etapa |
| Captura snapshot | Lectura readonly común de todos los stores incluidos; protocolo coordinado de mantenimiento y/o generación |

## 11. Pruebas de conformidad del registro

- RCS-T01: cada store del esquema tiene una sola fila en este catálogo y un propietario.
- RCS-T02: todos los stores usados por una transacción existen en el catálogo.
- RCS-T03: cada índice declarado tiene campo/tipo y justificación documentados.
- RCS-T04: las transacciones mutantes comparten el store de control elegido con adquisición de mantenimiento.
- RCS-T05: los recibos de comandos se confirman atómicamente con los efectos del comando.
- RCS-T06: los checkpoints de migración tienen una única fuente autoritativa.
- RCS-T07: un backup `V2_FULL` incluye todos los stores obligatorios y sus conteos, incluso cuando estén vacíos.
- RCS-T08: una migración incompleta no puede producir `V2_FULL`.
- RCS-T09: `MIGRATION_RECOVERY` permite identificar fuente, run, lotes, anomalías y estado de staging.
- RCS-T10: `DIAGNOSTIC_STAGING` no puede activarse como datos operativos.
- RCS-T11: restaurar un snapshot antiguo no permite reutilizar un fencing token anterior.
- RCS-T12: ventas de prueba preservadas en snapshots no se convierten en ventas, piezas SOLD ni movimientos operativos.
- RCS-T13: la política de entidad de venta está resuelta antes de agregar stores comerciales.
- RCS-T14: la versión de esquema y la lista de stores obligatorios coinciden en todos los documentos y en la futura implementación.
- RCS-T15: los índices de `commandReceipts` apuntan a campos definidos en su contrato (`commandType`, `installationId`, `committedAt`, opcionalmente `resultId`).
- RCS-T16: todas las transacciones mutantes incluyen el store de control aprobado y validan mantenimiento atómicamente.
- RCS-T17: todo store de evidencia de migración existente queda incluido en `V2_FULL` o tiene un destino alternativo durable, exportable y restaurable aprobado.
- RCS-T18: `state/main` y todos los snapshots `legacyState` se conservan conforme al manifiesto, sin sobrescritura.
- RCS-T19: cada mutación actualiza `dataGeneration` conforme al contrato aprobado, o se demuestra el protocolo alternativo de snapshot.
- RCS-T20: las etapas de migración tienen conjuntos de stores y modos readonly/readwrite explícitos.
- RCS-T21: la jerarquía documental respeta la especificación técnica A1.

## 12. Impacto sobre los documentos técnicos existentes

Una vez que este registro sea revisado y aprobado, los documentos subordinados deberán:
1. Referenciar este registro como fuente única del catálogo de stores.
2. Eliminar tablas de stores duplicadas o marcarlas como vistas parciales con referencia explícita.
3. Reconciliar todos los nombres, claves, índices y propiedades.
4. Propagar la decisión RCS-01: incluir `meta` en todas las transacciones mutantes y aplicar el incremento atómico de `dataGeneration`.
5. Incorporar `commandReceipts` en IndexedDB y backup V2, si se aprueba.
6. Alinear los stores de migración, staging y sus perfiles de backup.
7. Mantener los estados de ventas de prueba excluidos del modelo operativo.
8. No declarar cerrados los puntos pendientes ni alterar la autorización de implementación.

Documentos afectados:
- `DISENO_TECNICO_GESTOR_INDEXEDDB_PWA_V2.md`
- `DISENO_TECNICO_GESTOR_TRANSACCIONES_IDEMPOTENCIA_PWA_V2.md`
- `DISENO_TECNICO_GESTOR_RESPALDOS_RESTAURACION_PWA_V2.md`
- `DISENO_TECNICO_MOTOR_MIGRACION_V1_V2_PWA.md`
- `DISENO_TECNICO_GESTOR_CONCURRENCIA_MULTIPestana_PWA_V2.md`
- `MODELO_DATOS_Y_MIGRACION_PWA_V2.md`
- `ESPECIFICACION_TECNICA_INTEGRIDAD_Y_MIGRACION_PWA_V2.md`

## 13. Límites de autorización y estado

- Documento creado como propuesta RCS v0.1; no equivale a aprobación técnica.
- No se ha modificado código de la PWA.
- No se ha modificado `main`.
- No se ha ejecutado migración ni restauración.
- No se han alterado bases locales, ventas, inventario ni respaldos.
- No se ha modificado el motor matemático aprobado.
- Android no forma parte de este trabajo.

## 14. Registro de cambios

- **v0.1:** consolida los stores operativos, técnicos, legados y de migración; define perfiles de backup/recuperación, matriz de inclusión, transacciones mínimas, decisiones abiertas y pruebas de conformidad.
- **v0.2:** corrige los campos/índices de `commandReceipts`; define conservación de evidencia de migración y snapshots de legado; separa staging como alternativa no aprobada; amplía perfiles, propiedad de `meta`, `dataGeneration`, recuperación/fencing, matriz por etapas y jerarquía normativa A1.
- **v0.3:** resuelve RCS-01 adoptando `meta` como store de control compartido y `dataGeneration` global para el MVP; todas las transacciones mutantes incluyen `meta` readwrite. Resuelve la identidad de `legacyState` sin contradecir A1: `key` se mantiene como keyPath físico y debe ser igual a `snapshotId`, que actúa como identificador lógico. Las decisiones siguen sujetas a propagación, prototipos y aprobación final; no autorizan implementación.
