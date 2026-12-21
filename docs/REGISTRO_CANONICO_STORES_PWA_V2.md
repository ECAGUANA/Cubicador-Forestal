# Registro Canónico de Stores — Cubicador Forestal PWA V2

**Identificador:** RCS-PWA-V2-001  
**Versión:** 0.1  
**Estado:** propuesta documental para revisión; NO aprobada para implementación  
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

Jerarquía documental propuesta:
1. Decisiones funcionales y enmiendas aprobadas por el usuario.
2. Este Registro Canónico, una vez aprobado, para catálogo de stores, claves, índices, clasificación y perfiles de persistencia.
3. Diseños técnicos de cada gestor, que especifican comportamiento y deben referenciar este registro sin redefinir el catálogo.
4. Especificación de pruebas y evidencias de implementación.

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
| `meta` | Control/técnico | `key` | Ninguno | Gestor IndexedDB + coordinación bajo contrato de propiedad | Registros clave/valor; contiene versión, modelo activo, estado migración, instalación y potencialmente control de mantenimiento/dataGeneration. |
| `commandReceipts` | Control/idempotencia | `commandId` | `createdAt`; `commandType`; `entityId` si aplica | Gestor de transacciones | Insertar/consultar dentro de la misma transacción que los efectos del comando; retención pendiente. |

**Regla de control compartido:** toda transacción mutante debe incluir el store de control elegido y comprobar el estado de mantenimiento dentro de esa misma transacción. La adquisición/liberación de mantenimiento debe solaparse transaccionalmente con el mismo store. La propuesta provisional es usar `meta`; no se crea `coordination` como segundo store salvo decisión documentada que justifique cambiar el contrato.

### 3.3 Stores de legado y migración

| Store | Clase | Clave primaria propuesta | Índices propuestos | Propietario | Mutabilidad y restricciones |
|---|---|---|---|---|---|
| `state` | Legado V1 | `key` (registro conocido `main`) | Ninguno | Adaptador de lectura legado | Preservar sin mutar ni eliminar durante migración V2. |
| `legacyState` | Legado/snapshot | `id` o clave estable del snapshot (pendiente) | `sourceId`; `capturedAt` | Migración/backup | Copia identificable cuando el flujo la genere; no sustituye al origen ni se reescribe. |
| `migrationRuns` | Migración/control | `migrationId` | `status`; `startedAt`; `sourceFingerprint` | Motor de migración | Un registro por intento; estados y reanudación auditables. |
| `migrationBatches` | Migración/control | `batchId` o compuesto `[migrationId, batchNumber]` (pendiente) | `migrationId`; `status`; `fencingToken` | Motor de migración | Checkpoint/recibo de lote; decisión de clave y granularidad pendiente. |
| `migrationRecords` | Migración/procedencia | `migrationRecordId` o clave determinista de fuente (pendiente) | `migrationId`; `sourceRecordKey`; `targetRecordId`; `disposition` | Motor de migración | Mapa fuente→destino y disposición; retención y necesidad de persistencia definitiva pendientes. |
| `migrationIssues` | Migración/anomalías | `issueId` | `migrationId`; `severity`; `status`; `sourceRecordKey` | Motor de migración | Excepciones y decisiones; no descartar anomalías al reanudar. |
| `migrationStaging` | Staging | **No definida** | **No definidos** | Motor de migración | El nombre se ha usado como alternativa genérica, no como store aprobado. Preferencia provisional por staging aislado/base paralela; requiere prototipo. |

**No duplicar mecanismos:** `migrationBatches` es la propuesta más explícita para checkpoints/recibos de lotes. No guardar el mismo recibo simultáneamente en `meta` y `migrationBatches` sin contrato de autoridad. `commandReceipts` queda reservado para comandos de aplicación; no mezclar recibos de comandos de usuario con checkpoints masivos.

### 3.4 Stores no aprobados / alternativas descartadas provisionalmente

| Nombre | Tratamiento actual | Motivo |
|---|---|---|
| `coordination` | No incluir en el esquema base por ahora | Alternativa a `meta`; evitar dos stores de control hasta cerrar contrato transaccional. |
| `sales` / `salesLines` | No incluir por ahora | No está decidida una entidad de venta separada de la orden confirmada. |
| Stores `*_staging` por entidad | No enumerados todavía | Alternativa a `migrationStaging` genérico; requiere decidir aislamiento y promoción. |
| `dataGeneration` como store | No crear | Se propone como clave/registro dentro de `meta`, no como store independiente. |

## 4. Contrato mínimo de control en `meta`

La propuesta provisional es almacenar registros `{ key, value }` para:

| Clave | Contenido conceptual | Escritura/autoridad |
|---|---|---|
| `schemaId` | Identificador semántico del esquema | Gestor IndexedDB |
| `schemaVersion` | Versión semántica | Gestor IndexedDB |
| `activeDataModel` | `NONE`, `LEGACY`, `V2` o estado desconocido controlado | Solo activador/migrador puede promover a V2 |
| `migrationStatus` | Estado del proceso de migración | Motor de migración |
| `migrationId` | Intento activo/último identificado | Motor de migración |
| `installationId` | UUID aleatorio persistente de instalación | Inicialización segura una sola vez |
| `maintenance` | Tipo, propietario, ID, lease y fencing token vigentes | Gestor de concurrencia |
| `nextFencingToken` | Secuencia monotónica para otorgar exclusión | Gestor de concurrencia, incremento transaccional |
| `dataGeneration` | Generación global confirmada de datos | Cada comando mutante, dentro de su transacción |

No se considera cerrada la estructura exacta de `maintenance`, el mecanismo para evitar regresión de fencing token tras restaurar un backup antiguo ni si `dataGeneration` será global o por dominio. Esos puntos deben resolverse en el contrato de concurrencia.

## 5. Reglas transaccionales y de propiedad

1. Toda transacción mutante incluye `meta` (si se confirma como store de control), `commandReceipts` cuando corresponda y todos los stores de dominio afectados.
2. Validación de precondiciones, lectura de estado, escritura de dominio, auditoría, recibo idempotente y actualización de `dataGeneration` deben ocurrir atómicamente cuando formen parte del mismo comando.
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
| `V2_FULL` | Recuperación completa de V2 comprometido | Todos los stores obligatorios del catálogo aprobado, conteos, manifiesto, versión, generación, canonicalización y SHA-256 | Sí, solo tras validar, restaurar en temporal y conciliar. |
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
| `state` | S | C (si se conserva en la base y el manifiesto lo declara) | S | S |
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
| `legacyState` | N | C (si existe y el manifiesto declara snapshot) | S | S |
| `commandReceipts` | N | S | C | C |
| `migrationRuns` | N | N (solo si migración está cerrada y política de retención lo permite; decisión pendiente) | S | S |
| `migrationBatches` | N | N (misma condición anterior) | S | S |
| `migrationRecords` | N | P | S | S |
| `migrationIssues` | N | P | S | S |
| `migrationStaging` | N | N | C (si se adopta como store) | S (si se adopta como store) |

Los registros de migración que se excluyan de `V2_FULL` no deben perderse por ello: deberán permanecer en el almacén de auditoría/recuperación definido y tener retención y exportación aprobadas. No se purgan por omisión de backup.

## 9. Decisiones abiertas que bloquean el cierre del registro

| ID | Decisión pendiente | Opciones / tensión | Recomendación de trabajo (no aprobación) |
|---|---|---|---|
| RCS-01 | Store de control | `meta` compartido vs `coordination` dedicado | Mantener `meta` provisional y exigirlo en toda transacción mutante; prototipo de contención antes de cerrar. |
| RCS-02 | Checkpoints de lotes | `migrationBatches` vs claves dentro de `meta` | Preferir `migrationBatches` por claridad; una única fuente autoritativa de recibos. |
| RCS-03 | Staging | Store genérico, stores paralelos o base paralela | Prototipar base temporal/paralela; evitar exposición accidental de registros parciales. |
| RCS-04 | Persistencia de procedencia/anomalías | `migrationRecords`/`migrationIssues` permanentes o exportación externa tras cierre | Conservar hasta aprobación de política de auditoría/retención; no purgar por defecto. |
| RCS-05 | Entidad de venta | Orden confirmada como venta vs stores `sales` separados | Resolver semántica documental y requisitos de reportes antes de agregar stores. |
| RCS-06 | Claves e índices | Unicidad de `pieceCode`, normalización `nameKey`, líneas duplicadas | Definir reglas de negocio y probarlas con corpus; no imponer índices únicos prematuramente. |
| RCS-07 | Fencing tras restauración | Cómo evitar que snapshot antiguo reduzca secuencia | Definir generación/epoch de recuperación que invalide tokens anteriores. |
| RCS-08 | `dataGeneration` | Global vs por dominio | Probar coste de contención y demostrar snapshot consistente. |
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
| Lote de migración | `meta`, stores de staging/destino aplicables, `migrationRuns`, `migrationBatches`, `migrationRecords`, `migrationIssues` según etapa |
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

## 12. Impacto sobre los documentos técnicos existentes

Una vez que este registro sea revisado y aprobado, los documentos subordinados deberán:
1. Referenciar este registro como fuente única del catálogo de stores.
2. Eliminar tablas de stores duplicadas o marcarlas como vistas parciales con referencia explícita.
3. Reconciliar todos los nombres, claves, índices y propiedades.
4. Incorporar `meta` como store de control común en las transacciones mutantes, si RCS-01 se aprueba.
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
