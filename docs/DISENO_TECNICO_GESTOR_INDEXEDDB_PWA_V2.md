# Diseño técnico — Gestor de base de datos IndexedDB PWA V2

**Estado:** propuesta de diseño para revisión; no implementada ni aprobada para producción  
**Ámbito:** exclusivamente Cubicador Forestal PWA V2  
**Rama objetivo:** `feature/pwa-v2-motor-matematico`  
**Documentos base:** `ESPECIFICACION_TECNICA_INTEGRIDAD_Y_MIGRACION_PWA_V2.md` (A1) y `MODELO_DATOS_Y_MIGRACION_PWA_V2.md`  
**Restricciones:** no modificar `main`, el motor matemático aprobado, `index.html` ni datos locales durante esta fase documental. Android queda fuera del alcance.

---

## 1. Objetivo

Definir el contrato del componente responsable de abrir, inicializar, actualizar y cerrar la base IndexedDB de la PWA V2. El gestor debe ofrecer una conexión controlada al resto de la aplicación, preservar el legado, exponer errores explícitos y evitar que distintas pestañas operen sobre una versión incompatible del esquema.

Este documento diseña la capa de acceso y ciclo de vida de la base. No implementa comandos de negocio, migración de registros, respaldos ni coordinación completa entre pestañas; establece los límites e interfaces con esos componentes.

## 2. Decisiones de diseño

1. **IndexedDB es la única fuente transaccional autoritativa de V2.** localStorage no será un segundo almacén de escritura ni un fallback silencioso.
2. **El gestor no activa V2 por el solo hecho de abrir una base nueva.** La aplicación debe comprobar el estado de migración y el marcador de activación antes de permitir operaciones V2.
3. **La actualización estructural y la conversión de datos son fases distintas.** `onupgradeneeded` crea/ajusta stores e índices; no ejecuta migraciones por lotes ni tareas externas.
4. **El store legado `state` no se elimina ni se sobrescribe.** `legacyState` conserva una copia identificable del snapshot cuando el proceso de migración lo disponga.
5. **Los stores operativos tienen claves primarias estables.** No se usarán índices únicos parciales para expresar reglas condicionales de negocio.
6. **El gestor devuelve errores tipados y nunca oculta fallos de apertura, upgrade, cuota o transacción.**
7. **Cada consumidor declara explícitamente los stores requeridos para su transacción.** No se exponen transacciones abiertas para mantenerlas durante tareas asíncronas externas.
8. **La versión de esquema y el estado de migración son conceptos diferentes.** `db.version` indica estructura; `meta.activeDataModel` y `meta.migrationStatus` indican qué modelo de datos puede utilizar la aplicación.

## 3. Responsabilidades y límites

### 3.1 Responsabilidades

- Abrir la base `CubicadorForestalDB` solicitando una versión de esquema definida por la aplicación.
- Crear stores e índices faltantes durante `upgradeneeded`, sin borrar stores o registros legados.
- Verificar que la estructura resultante contiene los stores e índices requeridos por esa versión.
- Inicializar metadatos técnicos mínimos de forma idempotente, sin marcar V2 como activo prematuramente.
- Exponer el estado de apertura, versión, disponibilidad y compatibilidad.
- Gestionar `onversionchange`, `onblocked`, `close()` y los errores de conexión.
- Proporcionar una interfaz para ejecutar transacciones acotadas, con resolución explícita de commit/abort.
- Cerrar conexiones cuando la pestaña deba permitir una actualización de versión.
- Permitir pruebas con una base temporal y eliminación controlada de esa base de pruebas.

### 3.2 No-responsabilidades

El gestor no debe:
- crear piezas, cálculos, órdenes, ventas ni movimientos por sí mismo;
- decidir disponibilidad, reservas, reversión o reglas comerciales;
- convertir registros V1 a V2;
- decidir qué backup restaurar ni calcular su checksum;
- escribir en localStorage como mecanismo alternativo;
- reparar silenciosamente datos corruptos;
- cambiar fórmulas, métodos, constantes o precisión del motor matemático;
- purgar stores legados ni ejecutar rollback destructivo;
- asumir que una conexión abierta implica que los datos están migrados o listos para operar.

Estas funciones pertenecen a los gestores de comandos, migración, respaldo/restauración y coordinación multi-pestaña.

## 3.1 Resolución de base activa y registro de control (A3)

El gestor no debe asumir que la base operativa tiene siempre el nombre fijo `CubicadorForestalDB`. En el protocolo candidato A3 se distinguen:

- **Base de control:** `CubicadorForestalControl` (nombre lógico propuesto), con el selector durable de activación por instalación.
- **Base de dominio fuente:** base V1/V2 que fue operativa antes del proceso.
- **Base de dominio destino:** base paralela aislada que recibe la conversión y permanece no operativa hasta activación comprometida.

El selector/registro de control no forma parte del catálogo de stores de dominio del Registro Canónico. No se debe añadir como store `coordination` ni como store operativo.

En cada arranque:
1. abrir/leer la base de control;
2. validar installationId, activationId y estado;
3. si el estado es LEGACY_ACTIVE o COMMITTED, resolver el nombre de base indicado;
4. abrir la base de dominio seleccionada;
5. verificar schemaId/schemaVersion y estado local de base;
6. habilitar escrituras solo si el selector está COMMITTED/LEGACY_ACTIVE, el destino coincide exactamente y su `meta` no está retirado ni en mantenimiento;
7. si el control falta, es ilegible, está en transición o contradice la base, entrar en diagnóstico/solo lectura. No adivinar el nombre de base activa.

Durante activación, SOURCE_FENCED, SELECTOR_SWITCHED y VERIFYING_TARGET son estados sin escrituras ordinarias. El gestor debe ofrecer cierre coordinado de conexiones, manejar versionchange/blocked y volver a resolver el selector al recuperar foco. Ninguna pestaña conserva autoridad por haber abierto previamente una base.

La existencia de dos bases implica que el selector y la base de dominio no comparten una transacción IndexedDB. El gestor debe respetar el protocolo fail-closed de A3; no afirmar atomicidad distribuida. La implementación queda pendiente de prototipo y autorización.

## 4. Identidad de la base y política de versiones

- **Nombre legado conocido:** `CubicadorForestalDB`. La base V2 activa se resuelve por el registro de control A3; no asumir nombre fijo para el destino paralelo.
- **Versión legado conocida:** 1, con store `state` y clave `main`.
- **Versión objetivo propuesta:** 2 para el primer esquema V2. El número definitivo debe confirmarse inspeccionando el código de la rama inmediatamente antes de implementar.
- **Regla:** incrementar la versión solo cuando exista una migración estructural compatible, probada y aprobada.
- No reducir la versión ni reutilizar un número de versión publicado.
- Toda versión publicada debe tener una función de upgrade determinista desde cada versión anterior soportada.
- Si una base tiene una versión superior a la soportada por el código cargado, bloquear operaciones y mostrar incompatibilidad; nunca intentar abrirla con una versión menor.

La versión de esquema no sustituye a un identificador semántico, por ejemplo `schemaId: "PWA_V2"`, ni al estado de migración.

## 5. Stores e índices del esquema objetivo

La siguiente estructura se alinea con el Registro Canónico de Stores v0.3. El Registro gobierna nombres, claves, índices y clasificación; este diseño concreta creación y ciclo de vida. Ninguna de estas definiciones autoriza implementación hasta la aprobación correspondiente.

| Store | Clave primaria | Índices propuestos | Observaciones |
|---|---|---|---|
| `state` | `key` | ninguno | Store V1 preservado. No se escribe desde V2. |
| `meta` | `key` | ninguno | Store de control compartido. Todas las transacciones mutantes de aplicación lo incluyen en `readwrite`; contiene mantenimiento/fencing, recoveryEpoch y dataGeneration además de metadatos. |
| `commandReceipts` | `commandId` | `commandType`; `installationId`; `committedAt`; `resultId` opcional | Recibos idempotentes de comandos de aplicación; se escriben atómicamente con sus efectos. |
| `migrationRuns` | `migrationId` | `status`; `startedAt`; `sourceFingerprint` | Evidencia durable de cada intento de migración. |
| `migrationBatches` | `batchId` | `migrationId`; `batchNumber`; `status`; `fencingToken` | Checkpoints/recibos de lotes; autoridad única de checkpoint. |
| `migrationRecords` | `migrationRecordId` | `migrationId`; `sourceRecordKey`; `targetRecordId`; `disposition` | Mapa de procedencia fuente-destino. |
| `migrationIssues` | `issueId` | `migrationId`; `severity`; `status`; `sourceRecordKey` | Anomalías y decisiones de resolución; evidencia durable. |
| `legacyState` | `key` | `snapshotId`; `sourceId`; `capturedAt`; `sourceFingerprint` | Snapshot inmutable; `key` debe ser igual a `snapshotId` (UUID estable). Respeta keyPath de A1. |
| `species` | `id` | `nameKey` (no único, hasta decidir política) | No asumir unicidad global de nombres sin normalización y regla de duplicados. |
| `buyers` | `id` | `nameKey` (no único); `active` | La desactivación no elimina referencias históricas. |
| `pieces` | `id` | `pieceCode` único; `speciesId`; `status`; `currentCalculationId`; `deletedAt` | Unicidad global de `pieceCode` solo si el código se define global y estable. |
| `calculations` | `id` | `pieceId`; `createdAt`; compuesto `[pieceId, createdAt]` | Instantáneas inmutables; ordenar también por ID en caso de empate temporal. |
| `inventoryOperations` | `id` | `type`; `status`; compuesto `[referenceType, referenceId]`; `createdAt` | El índice de referencia no debe ser único: una referencia puede originar más de una operación válida. |
| `inventoryEntries` | `id` | `operationId`; `pieceId`; `action`; compuesto `[pieceId, action]` | Las reglas de unicidad dependen del historial completo y se validan en transacción. |
| `salesOrders` | `id` | `buyerId`; `status`; `date` | `date` debe tener representación ordenable y consistente. |
| `salesOrderLines` | `id` | `orderId`; `pieceId`; compuesto `[orderId, pieceId]` | No único inicialmente: definir si una orden puede contener varias líneas para la misma pieza. |
| `auditEvents` | `id` | `entityType`; `entityId`; compuesto `[entityType, entityId]`; `createdAt`; `installationId` | Append-only desde la lógica de aplicación. |

### 5.1 Decisiones sobre índices

- Los índices que representen consultas frecuentes pueden crearse desde la primera versión, pero no deben imponer reglas de negocio no acordadas.
- `nameKey` requiere una definición estable de normalización (espacios, mayúsculas, acentos y caracteres equivalentes). Hasta aprobarla, no se declara único.
- `pieceCode` debe ser único si el código se genera globalmente. Si se decide que es único solo dentro de un lote o workspace, el índice deberá cambiar a una clave compuesta.
- IndexedDB no dispone de índices únicos parciales. No intentar modelar “una reserva activa por pieza” o “una salida activa por pieza” con un índice único que no pueda representar correctamente el ciclo histórico.
- La ausencia de un índice único no elimina la obligación de validar reglas dentro de la transacción de negocio.
- No crear índices sobre campos que puedan faltar o cambiar de tipo sin antes perfilar el corpus legado y fijar la representación.

### 5.2 Integridad referencial

IndexedDB no aplica claves foráneas. La existencia de índices no garantiza que las referencias apunten a registros válidos. Los gestores de comandos y migración deben validar explícitamente:
- `Piece.speciesId` → `species.id`;
- `Piece.currentCalculationId` → `calculations.id`, y que el cálculo pertenezca a la pieza;
- `Calculation.pieceId` → `pieces.id`;
- `InventoryEntry.operationId` → `inventoryOperations.id`;
- `InventoryEntry.pieceId` → `pieces.id`;
- `SalesOrder.buyerId` → `buyers.id`;
- `SalesOrderLine.orderId` → `salesOrders.id`;
- `SalesOrderLine.pieceId` → `pieces.id`.

La validación debe realizarse dentro de la misma transacción readwrite que persiste las entidades relacionadas cuando la operación exige atomicidad.

## 6. Metadatos técnicos en `meta`

**Contrato canónico RCS v0.3:** `meta` es el store de control compartido del MVP. Toda transacción mutante de aplicación debe incluirlo en modo `readwrite`, validar mantenimiento/recoveryEpoch dentro de esa transacción y, si modifica datos cubiertos por snapshots, incrementar `dataGeneration` atómicamente. Las operaciones de mantenimiento también escriben en `meta`. No se crea `coordination`.

Cada valor se almacena como registro `{ key, value }`. El gestor puede garantizar la existencia de claves técnicas, pero no debe sobrescribir estados de negocio o migración ya existentes.

| Clave | Propósito | Regla |
|---|---|---|
| `schemaId` | Identificador semántico del modelo | Valor esperado según versión de código. |
| `schemaVersion` | Versión semántica explícita | Debe coincidir con la versión soportada. |
| `activeDataModel` | Modelo autorizado para operaciones | Inicialmente `LEGACY` o `NONE`; solo migrador puede cambiar a `V2` tras validar. |
| `migrationStatus` | Estado de migración | `NOT_STARTED`, `PREPARING`, `RUNNING`, `VALIDATING`, `COMMITTED`, `FAILED`. |
| `migrationId` | Identidad del intento/lote de migración | Lo crea y administra el migrador; no regenerar al reanudar. |
| `installationId` | UUID aleatorio persistente de instalación | Inicializar una sola vez; no derivar de huella de hardware. |
| `createdAt` | Fecha de creación de base/modelo | ISO 8601 UTC; no usar como secuencia causal absoluta. |
| `lastUpgradeAt` | Último upgrade estructural | Actualizar al completar el upgrade. |
| `lastKnownGoodSchemaVersion` | Última estructura validada por la aplicación | No adelantar antes de verificar stores e índices. |

**Regla crítica:** el gestor de base de datos no establece `activeDataModel = V2` ni `migrationStatus = COMMITTED`. Esas claves son propiedad exclusiva del proceso de migración/activación. Si falta el marcador o hay inconsistencia, la aplicación entra en modo de diagnóstico/recuperación y no escribe datos V2.

El gestor puede inicializar `installationId` solo si está ausente, mediante UUID aleatorio criptográficamente seguro. Si la API necesaria no está disponible, devolver error de capacidad; no generar un identificador basado en hardware ni un valor débil silenciosamente.

## 7. Ciclo de apertura

Secuencia contractual:

1. Comprobar que IndexedDB está disponible.
2. Solicitar apertura de `CubicadorForestalDB` con la versión soportada.
3. Si se dispara `upgradeneeded`, crear únicamente stores/índices faltantes de la versión destino y preservar todos los stores existentes.
4. Esperar el resultado de apertura.
5. Verificar stores e índices requeridos, incluyendo tipos de clave e índices únicos esperados.
6. Leer metadatos sin asumir que V2 está activo.
7. Inicializar únicamente metadatos técnicos faltantes que sean seguros e idempotentes.
8. Devolver conexión y diagnóstico de compatibilidad.
9. La capa de aplicación consulta el estado de migración y decide qué modelo puede habilitar.

### 7.1 Apertura de una base nueva y vacía

Una base nueva no equivale a una base migrada. Si se crea el esquema V2 sin legado, el gestor devuelve estado `EMPTY_UNINITIALIZED`. La aplicación no debe presentar inventario operativo como si la migración hubiese finalizado. La política para una instalación nueva sin V1 requiere una decisión explícita: inicialización nativa V2 o flujo de onboarding separado.

### 7.2 Base existente con store legado

Si existe `state/main`, el gestor lo preserva y devuelve `LEGACY_PRESENT` cuando los metadatos no acreditan activación V2. No debe convertir registros ni modificar el objeto legado.

### 7.3 Base vacía o metadatos inconsistentes

Si IndexedDB existe pero carece de stores esperados, o `meta` contradice la versión estructural, el gestor devuelve `SCHEMA_INCONSISTENT`. No crea datos de negocio para “reparar” la inconsistencia automáticamente.

## 8. Upgrade estructural y preservación del legado

El manejador `onupgradeneeded` debe:
- comprobar `oldVersion` y `newVersion`;
- crear los object stores e índices faltantes;
- conservar `state` y su contenido;
- no borrar stores ni recrearlos destructivamente;
- no ejecutar `fetch`, temporizadores, promesas externas, hashing de grandes volúmenes ni conversiones por lotes;
- dejar que cualquier excepción aborte la transacción de versión.

El manejador no debe:
- declarar migración completada;
- copiar miles de registros del store legado;
- cambiar `activeDataModel` a V2;
- limpiar localStorage;
- borrar backups;
- eliminar campos desconocidos.

Si un upgrade falla, el gestor debe reportar `UPGRADE_FAILED`, cerrar cualquier conexión obtenida y dejar que IndexedDB conserve la versión previa según la atomicidad de la transacción de versión. La recuperación debe ser explícita y probada en navegadores objetivo.

## 9. Transacciones: contrato de infraestructura

El gestor ofrece una primitiva acotada, por ejemplo:

`runTransaction({ stores, mode, durability, operation })`

Contrato:
- `stores` es una lista explícita y no vacía de stores existentes.
- `mode` es `readonly` o `readwrite`.
- `durability` puede solicitar `strict` cuando el navegador lo soporte; si no se soporta, registrar la capacidad real y no afirmar garantía equivalente.
- `operation` ejecuta operaciones IndexedDB y devuelve un resultado.
- La promesa externa solo resuelve cuando la transacción emite `complete`; rechaza ante `abort` o `error`.
- Una excepción de la operación aborta la transacción.
- No se permite esperar red, diálogos, temporizadores ni otras promesas ajenas a IndexedDB dentro de la transacción.
- El consumidor no puede tratar el resultado de la función callback como durable hasta recibir confirmación de `complete`.
- La capa de aplicación actualiza estado/UI solo después del commit.

La API concreta deberá evitar un error común: las transacciones IndexedDB pueden quedar inactivas si se espera trabajo asíncrono no relacionado con IndexedDB. Por ello, las operaciones deben encadenarse a solicitudes IndexedDB o usar una abstracción que mantenga el ciclo de vida correcto; no basta con envolver libremente el callback en una promesa.

### 9.1 Errores de transacción

Normalizar, como mínimo:
- `ConstraintError`: clave duplicada o restricción de índice;
- `QuotaExceededError`: cuota de almacenamiento;
- `AbortError`: transacción abortada;
- `DataError`: clave/valor incompatible;
- `TransactionInactiveError`: transacción utilizada fuera de su vida;
- `NotFoundError`: store o índice inexistente;
- `InvalidStateError`: base cerrada o conexión inválida;
- errores genéricos del navegador.

El error normalizado conserva `name`, `message`, operación, stores implicados y causa original cuando sea posible. No incluir datos personales o snapshots completos en logs de diagnóstico por defecto.

## 10. Ciclo de vida multi-pestaña

### 10.1 Evento `versionchange`

Al recibir `versionchange`:
1. marcar la conexión como `CLOSING_FOR_UPGRADE`;
2. impedir el inicio de nuevas transacciones;
3. permitir que las transacciones ya iniciadas terminen o aborten;
4. cerrar la conexión;
5. notificar a la aplicación que debe recargar para usar el nuevo esquema.

No intentar mantener una conexión antigua abierta mientras otra pestaña actualiza la versión.

### 10.2 Evento `blocked`

Si la apertura/upgrade queda bloqueada:
- mostrar aviso visible con instrucción de cerrar o recargar otras pestañas de la PWA;
- identificar que la actualización está bloqueada, sin afirmar que existe pérdida de datos;
- permitir cancelar la espera de la interfaz sin manipular la base;
- no forzar el cierre de otras pestañas ni borrar datos.

### 10.3 Cierre normal

El gestor expone `close()`, que debe ser idempotente. Se invoca al abandonar la aplicación, ante `versionchange`, durante pruebas y cuando el componente coordinador solicite liberar conexiones.

### 10.4 Límite de este diseño

Este gestor administra su propia conexión. La elección de una pestaña líder, el bloqueo de comandos duplicados entre pestañas y la notificación de cambios de datos corresponden al componente de concurrencia multi-pestaña, que se diseñará por separado. La serialización de transacciones IndexedDB no reemplaza la coordinación de interfaz ni la idempotencia de comandos.

## 11. Fuente de datos y relación con localStorage

- IndexedDB es la fuente transaccional única.
- localStorage no recibe escrituras de negocio V2.
- Si se encuentra un estado legado en localStorage y no hay datos en IndexedDB, no ignorarlo: detener inicialización automática y solicitar al gestor de migración/perfilado que lo trate como fuente candidata.
- Si IndexedDB y localStorage contienen estados distintos, bloquear escrituras y exigir resolución explícita, conservando ambas fuentes.
- El gestor de base de datos no decide cuál estado prevalece ni borra ninguna de las fuentes.
- La lectura de localStorage, su comparación y su preservación se implementan en el componente de diagnóstico/migración, no dentro de la primitiva transaccional.

## 12. Contrato de API propuesto

La interfaz es conceptual; los nombres pueden cambiar durante implementación, pero no sus garantías:

| Método | Resultado esperado | Errores/condiciones |
|---|---|---|
| `openDatabase(options)` | Conexión + diagnóstico de esquema | `UNSUPPORTED`, `OPEN_FAILED`, `UPGRADE_BLOCKED`, `UPGRADE_FAILED` |
| `verifySchema(db)` | Informe de stores/índices/versiones | `SCHEMA_INCONSISTENT` |
| `getDatabaseStatus(db)` | Versión, stores, estado de migración y modelo activo | Nunca infiere V2 activo |
| `runTransaction(options)` | Resultado confirmado tras `complete` | Error tipado; aborta ante excepción |
| `closeDatabase(db)` | Conexión cerrada | Idempotente |
| `onDatabaseEvent(handler)` | Suscripción a eventos de ciclo de vida | `versionchange`, `blocked`, `close`, `error` |
| `deleteTestDatabase(name)` | Eliminación de base aislada de pruebas | Prohibido para nombre productivo |

No exponer una función genérica `clearAll()`, `resetDatabase()` o `deleteStore()` para uso de la aplicación. Las operaciones destructivas solo podrán existir en utilidades de pruebas aisladas y con nombre de base no productivo.

### 12.1 Forma de diagnóstico propuesta

```text
DatabaseStatus
- databaseName
- databaseVersion
- schemaId
- schemaVersion
- requiredStoresPresent[]
- requiredIndexesPresent[]
- legacyStorePresent
- legacySnapshotPresent
- activeDataModel: NONE | LEGACY | V2 | UNKNOWN
- migrationStatus
- connectionState: OPEN | CLOSING_FOR_UPGRADE | CLOSED
- compatibility: READY | LEGACY_PRESENT | EMPTY_UNINITIALIZED | BLOCKED | INCOMPATIBLE | SCHEMA_INCONSISTENT
- warnings[]
```

Este diagnóstico no contiene datos comerciales de clientes ni piezas.

## 13. Invariantes verificables

1. Ninguna apertura o upgrade elimina el store `state`.
2. Ninguna operación del gestor marca V2 activo.
3. Un esquema incompleto nunca devuelve `READY`.
4. Una transacción solo se considera exitosa después de `complete`.
5. Un error de escritura no produce confirmación visual ni actualización durable de proyecciones.
6. Una conexión recibe `versionchange` y se cierra.
7. `blocked` se comunica sin intentar borrar o forzar datos.
8. localStorage no se utiliza como fallback de escritura.
9. Una versión futura/incompatible nunca se abre en modo de escritura.
10. Las pruebas destructivas solo usan nombres de base aislados.

## 14. Pruebas de aceptación del gestor

| ID | Escenario | Resultado exigido |
|---|---|---|
| IDB-01 | IndexedDB no disponible | Error explícito; no fallback de escritura a localStorage. |
| IDB-02 | Apertura de base V1 | Store `state/main` intacto y diagnóstico LEGACY_PRESENT. |
| IDB-03 | Upgrade V1→V2 | Stores/índices creados; legado intacto; V2 no activado. |
| IDB-04 | Fallo inducido en `upgradeneeded` | Upgrade abortado; versión anterior y legado preservados. |
| IDB-05 | Base nueva sin legado | EMPTY_UNINITIALIZED; no inventar migración completada. |
| IDB-06 | Metadatos ausentes | Inicializar solo claves técnicas seguras; activeDataModel no pasa a V2. |
| IDB-07 | activeDataModel=V2 pero faltan stores | SCHEMA_INCONSISTENT; bloquear escrituras. |
| IDB-08 | Versión DB superior a la soportada | INCOMPATIBLE; no downgrade ni escritura. |
| IDB-09 | Índice único duplicado | ConstraintError y transacción abortada; no éxito parcial. |
| IDB-10 | Cuota agotada | QuotaExceededError; no actualizar proyección/UI. |
| IDB-11 | Transacción abortada | Promesa rechazada; no se comunica commit. |
| IDB-12 | Callback lanza excepción | Abort de transacción y error propagado. |
| IDB-13 | Transacción intenta esperar red/temporizador | Prueba detecta uso inválido; contrato impide esa práctica. |
| IDB-14 | Otra pestaña mantiene conexión antigua | onblocked visible; no borrar ni forzar datos. |
| IDB-15 | Conexión recibe versionchange | Cierra y notifica a la aplicación. |
| IDB-16 | closeDatabase repetido | Operación idempotente y sin excepción. |
| IDB-17 | localStorage contiene legado e IndexedDB vacía | No ignorar ni sobrescribir; derivar a resolución. |
| IDB-18 | localStorage e IndexedDB difieren | Bloqueo de escrituras y preservación de ambas fuentes. |
| IDB-19 | Referencia huérfana insertada por comando de prueba | La validación de dominio/transacción la detecta; el gestor no simula FK. |
| IDB-20 | Pruebas de limpieza | Solo se elimina base temporal; base productiva no se expone a API destructiva. |

Las pruebas deben ejecutarse en navegadores objetivo reales, incluyendo interrupciones y dos pestañas. Las pruebas unitarias simuladas no sustituyen las pruebas de IndexedDB del navegador.

## 15. Riesgos y decisiones pendientes

### 15.1 Pendientes que bloquean implementación

1. Confirmar la versión y estructura exacta del código de persistencia de la rama inmediatamente antes de programar.
2. Decidir si `pieceCode` es globalmente único o requiere clave compuesta.
3. Definir normalización de nombres y si especies/compradores pueden tener nombres duplicados.
4. Definir si una orden puede contener dos líneas para la misma pieza.
5. Propagar y probar el contrato RCS v0.3: `meta` en todas las transacciones mutantes, `dataGeneration` global y propiedad exclusiva por clave. Definir la versión estructural exacta de los stores de migración y validar el coste de contención.
6. Acordar política de instalación nueva sin datos V1.
7. Perfilado de backups V1 y de estados locales de IndexedDB/localStorage, como exige la especificación A1.
8. Verificar soporte real de opciones de durabilidad y APIs de navegador; no asumir compatibilidad uniforme.
9. Definir si el primer esquema V2 se crea en la misma base preservando el store `state`, o si una estrategia alternativa resulta necesaria tras pruebas de upgrade.

### 15.2 Riesgos técnicos

- IndexedDB no ofrece claves foráneas ni índices únicos condicionales.
- Una transacción puede abortar por cuota, cierre, errores de clave o excepción.
- El ciclo de vida de transacciones es sensible a esperas asíncronas externas.
- Una pestaña antigua puede bloquear el upgrade.
- El reloj del dispositivo no es una secuencia causal confiable.
- Un esquema estructural correcto no prueba que los datos hayan sido migrados o conciliados.

## 16. Criterio de salida y autorización

Este diseño se considerará listo para revisión cuando:
- los pendientes que afectan a stores, claves e índices estén resueltos;
- las interfaces coincidan con los diseños de transacciones, migración y concurrencia;
- las pruebas IDB-01 a IDB-20 tengan implementación de prueba definida;
- exista revisión de compatibilidad con el código real de la rama.

**Este documento no autoriza cambios de código, migración de datos, cambios en `main), ni modificación del motor matemático.** La implementación requerirá aprobación expresa posterior.

## 17. Registro de cambios

- Diseño inicial del gestor IndexedDB V2.
- Se separa versión estructural de activación del modelo de datos.
- Se especifica preservación del store legado y ausencia de fallback transaccional a localStorage.
- Se definen contratos de apertura, upgrade, transacciones, errores y ciclo de vida multi-pestaña.
- Se añaden 20 pruebas de aceptación.
