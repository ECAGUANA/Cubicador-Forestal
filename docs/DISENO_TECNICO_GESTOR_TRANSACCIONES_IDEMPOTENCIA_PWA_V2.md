# Diseño técnico — Gestor de transacciones e idempotencia PWA V2

**Estado:** propuesta de diseño para revisión; alineación comercial actualizada; no implementada ni aprobada para producción  
**Ámbito:** exclusivamente Cubicador Forestal PWA V2 independiente  
**Rama objetivo:** `architecture/pwa-v2-independent`  
**Documento relacionado:** `DISENO_TECNICO_GESTOR_INDEXEDDB_PWA_V2.md`  
**RCS aplicable:** `RCS-PWA-V2-INDEPENDIENTE` v0.4; el RCS histórico de la arquitectura de migración no es autoridad para la base independiente.  
**Base funcional:** decisiones aprobadas y especificación técnica de integridad/migración A1  
**Restricciones:** no modificar `main), motor matemático, `index.html) ni datos locales. Android queda fuera del alcance.

---

## 1. Objetivo

Definir cómo se ejecutan comandos de negocio que modifican varios registros relacionados, garantizando que:
- todos los cambios de una operación se confirmen juntos o ninguno quede aplicado;
- los reintentos no dupliquen piezas, cálculos, movimientos, órdenes ni ventas;
- dos pestañas no puedan consumir simultáneamente la misma pieza;
- la interfaz solo anuncie éxito después de la confirmación durable;
- un cierre inesperado permita conocer si la operación se confirmó y recuperar su resultado;
- cada operación sea trazable mediante identificadores estables.

El componente se apoya en el Gestor IndexedDB V2. No reemplaza sus responsabilidades de apertura, versión de esquema ni ciclo de vida de conexión.

**Aplicabilidad:** para la PWA V2 independiente rige la matriz de comandos de este documento alineada con COM-PWA-V2-001 e INV-PWA-V2-001. La sección 10 (idempotencia en migración V1→V2) es histórica y no aplicable al arranque vacío; no autoriza migración ni creación de stores de migración.

## 2. Principios obligatorios

1. **Atomicidad:** una operación de negocio indivisible se persiste en una única transacción IndexedDB que incluya todos los stores que modifica.
2. **Idempotencia:** cada comando mutante tiene una clave estable creada antes del primer intento y reutilizada en reintentos.
3. **Durabilidad antes de proyección:** no actualizar el estado visible como confirmado ni limpiar formularios hasta recibir el evento `complete` de IndexedDB.
4. **Validación dentro de la transacción:** disponibilidad, reserva, estado de orden y referencias se vuelven a leer dentro de la transacción que escribe.
5. **Conflicto explícito:** la misma clave idempotente con un contenido diferente no se interpreta como reintento; se rechaza.
6. **Sin efectos externos dentro de la transacción:** no esperar red, diálogos, temporizadores, exportaciones ni tareas de hashing extensas dentro de una transacción activa.
7. **No compensar fallos técnicos con escrituras parciales:** ante error, la transacción se aborta; no se intenta “arreglar” después con operaciones separadas.
8. **Auditoría append-only:** operaciones confirmadas no se borran; los errores antes del commit no generan movimientos de inventario confirmados.
9. **Independencia de pestañas:** la idempotencia se valida en IndexedDB, no solo en memoria, para cubrir reintentos desde otra pestaña.
10. **No alterar matemática:** el gestor conserva los snapshots entregados por el motor aprobado; no recalcula, redondea ni transforma fórmulas.

## 3. Alcance y responsabilidades

### 3.1 Responsabilidades

- Recibir comandos mutantes con `commandId`, tipo, versión de contrato, payload y contexto de instalación.
- Validar forma básica del comando antes de abrir la transacción.
- Determinar el conjunto exacto de stores participantes.
- Abrir transacción readwrite con todos los stores requeridos.
- Consultar el registro idempotente y resolver reintento/conflicto.
- Leer entidades vigentes y validar precondiciones dentro de la transacción.
- Ejecutar escrituras atómicas en stores de dominio y auditoría.
- Registrar recibo idempotente en la misma transacción.
- Resolver el comando solo después de `transaction.oncomplete`.
- Devolver resultado confirmado o error tipado.
- Facilitar recuperación por `commandId) después de cierre, recarga o timeout de interfaz.

### 3.2 Fuera de alcance

- No define el significado comercial de reservas, ventas, devoluciones o bajas.
- No decide las fórmulas ni procesa resultados matemáticos.
- No genera respaldos ni ejecuta migraciones.
- No coordina por sí solo elección de pestaña líder ni notificaciones de cambios; eso corresponde al gestor multi-pestaña.
- No ofrece transacciones distribuidas entre IndexedDB y localStorage.
- No garantiza persistencia física absoluta ante fallo del dispositivo, borrado de datos del navegador o daño del almacenamiento. El backup externo sigue siendo necesario.

## 4. Unidad de comando y contrato

Todo comando mutante debe envolverse en una estructura lógica equivalente a:

```text
CommandEnvelope
- commandId            UUID aleatorio estable por intento lógico
- commandType          identificador canónico
- commandVersion       versión del contrato del comando
- installationId      UUID persistente de instalación
- issuedAt             fecha/hora ISO 8601 UTC (informativa)
- payload              datos necesarios para ejecutar el comando
- payloadFingerprint  hash determinista del contenido canónico
```

### 4.1 Reglas para commandId

- Se genera una sola vez antes del primer intento de persistencia.
- Si la operación se reintenta por timeout, pérdida de respuesta, recarga o error de comunicación entre capas, se reutiliza el mismo ID.
- No generar un nuevo ID para “solucionar” un resultado incierto.
- Un usuario que inicia conscientemente una operación nueva recibe otro ID.
- El ID no se deriva de hora, nombre de cliente, código de pieza ni huella de dispositivo.

### 4.2 Huella del payload

`payloadFingerprint` permite distinguir un reintento auténtico de un uso accidental/reutilización de la misma clave con contenido diferente.

La huella debe calcularse sobre una representación canónica:
- propiedades ordenadas de forma determinista;
- distinción consistente entre ausente, null y valor;
- números representados sin pérdida de precisión conforme al contrato del dato;
- cadenas en Unicode con normalización definida;
- exclusión de datos volátiles que no alteran la intención del comando, como hora de reintento o estado de UI.

El algoritmo y versión de canonicalización deben quedar registrados, por ejemplo `canonicalizationVersion`. No calcular hashes dentro de una transacción larga; calcular antes y pasar el valor al comando.

**Pendiente:** definir formalmente canonicalización compartida con el formato de backup. No asumir que JSON.stringify por sí solo produce canonicalización suficiente.

## 5. Registro durable de idempotencia

### 5.1 Store propuesto

Agregar al esquema V2 un store `commandReceipts`:

| Campo | Descripción |
|---|---|
| `commandId` (PK) | Identificador idempotente global dentro de la base |
| `commandType` | Tipo canónico de comando |
| `commandVersion` | Versión del contrato |
| `installationId` | Instalación que inició el comando |
| `payloadFingerprint` | Huella del payload canónico |
| `canonicalizationVersion` | Versión de canonicalización |
| `status` | `COMMITTED` |
| `resultType` | Tipo de resultado |
| `resultId` | ID de entidad principal o recurso afectado |
| `resultSnapshot` | Resultado mínimo necesario para responder un reintento |
| `committedAt` | Fecha/hora UTC de confirmación |
| `schemaVersion` | Versión del esquema que procesó el comando |

Índices propuestos: `commandType`, `installationId`, `committedAt`. No son únicos.

**Razón para un store separado:** `meta` contiene metadatos globales, no un historial de cada comando. `auditEvents` describe eventos de dominio y no debe convertirse en mecanismo de deduplicación. El recibo debe confirmarse atómicamente junto con los cambios que acredita.

### 5.2 Estado y atomicidad del recibo

El recibo solo se escribe con estado `COMMITTED` dentro de la misma transacción que las escrituras de dominio. No se persisten recibos `PENDING` independientes que puedan quedar huérfanos.

Consecuencias:
- si la transacción aborta, no hay cambios de dominio ni recibo;
- si la transacción confirma, existen ambos;
- si la interfaz pierde la respuesta después del commit, la consulta por `commandId` recupera el recibo;
- no existe un estado durable “a medio ejecutar” que requiera reconciliación.

Los estados transitorios de UI (`SUBMITTING`, `WAITING`, `UNKNOWN`) no son estados persistidos del comando.

### 5.3 Reintento

Al recibir un comando:
1. abrir transacción readwrite que incluya obligatoriamente `meta`, `commandReceipts` y todos los stores de dominio implicados;
2. buscar `commandId`;
3. si existe y fingerprint, tipo y versión coinciden, devolver el resultado previamente confirmado sin volver a ejecutar escrituras;
4. si existe pero alguno de esos campos difiere, abortar y devolver `IDEMPOTENCY_KEY_REUSE_CONFLICT`;
5. si no existe, validar precondiciones y ejecutar el comando;
6. insertar el recibo `COMMITTED` en la misma transacción;
7. resolver éxito únicamente al recibir `complete`.

No basta con consultar el recibo en una transacción readonly previa: dos pestañas podrían observar ausencia al mismo tiempo. La consulta y la inserción deben formar parte de la misma transacción readwrite que realiza la operación.

## 6. Contrato de ejecución

Interfaz conceptual:

`executeCommand(envelope, handler) -> Promise<CommandResult>`

Secuencia:
1. Validar envelope y fingerprint fuera de la transacción.
2. Comprobar que el modelo activo es V2 y que la base es compatible.
3. Determinar stores requeridos según tipo de comando.
4. Abrir transacción readwrite sobre `meta` + esos stores + `commandReceipts`.
5. Buscar recibo por `commandId`.
6. Resolver idempotencia o continuar.
7. Leer entidades y verificar invariantes dentro de la transacción.
8. Ejecutar escrituras de dominio, operaciones de inventario y eventos de auditoría.
9. Insertar recibo idempotente.
10. Esperar `complete`.
11. Devolver resultado con `committed: true`, `commandId` y referencias.
12. La capa de presentación actualiza sus proyecciones tras recibir el resultado confirmado.

El handler solo puede ejecutar operaciones IndexedDB compatibles con el ciclo de vida de la transacción. No debe realizar esperas externas ni invocar servicios que puedan suspender la transacción.

### 6.1 Resultado

```text
CommandResult
- commandId
- committed: true
- replayed: boolean
- resultType
- resultId
- resultSnapshot
- committedAt
```

Para errores, devolver un objeto tipado sin `committed: true`; el consumidor no debe inferir éxito por ausencia de excepción.

## 7. Atomicidad por operación de negocio

Los siguientes son conjuntos mínimos. **Por decisión RCS-PWA-V2-INDEPENDIENTE v0.4, `meta` es obligatorio en modo `readwrite` para cada fila**, además de los stores específicos indicados. `commandReceipts` también se incluye cuando el comando está sujeto a idempotencia.

| Comando | Stores mínimos | Resultado indivisible |
|---|---|---|
| Confirmar cubicación | `commandReceipts`, `pieces`, `calculations`, `inventoryOperations`, `inventoryEntries`, `auditEvents` | Piece + Calculation + RECEIPT + IN + AuditEvent + recibo |
| Corregir mediciones de pieza disponible | `commandReceipts`, `pieces`, `calculations`, `auditEvents` | Nueva Calculation + cambio de puntero vigente + auditoría + recibo |
| Crear orden | `commandReceipts`, `clients`, `salesOrders`, `salesOrderLines`, `pieces`, `calculations`, `auditEvents` | Validación de cliente/pieza/cálculo + orden + líneas + auditoría + recibo |
| Reservar pieza(s) | `commandReceipts`, `salesOrders`, `salesOrderLines`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents` | Validación + RESERVE + estado/proyección + auditoría + recibo |
| Liberar reserva | `commandReceipts`, `salesOrders`, `salesOrderLines`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents` | RELEASE + cambio de estado/proyección + auditoría + recibo |
| Confirmar venta | `commandReceipts`, `clients`, `salesOrders`, `salesOrderLines`, `sales`, `saleLines`, `pieces`, `calculations`, `inventoryOperations`, `inventoryEntries`, `auditEvents` | Crear Sale/SaleLines + SalesOrder.CONVERTED + SALE_ISSUE/OUT + SOLD + auditoría + recibo |
| Cancelar orden reservada | `commandReceipts`, `salesOrders`, `salesOrderLines`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents` | RELEASE de todas las reservas propias + SalesOrder.CANCELLED + auditoría + recibo |
| Anular venta/revertir | stores comerciales e inventario relacionados | Documento original preservado + compensación + auditoría + recibo; pendiente contrato de devoluciones/anulaciones |
| Baja lógica de pieza | `commandReceipts`, `pieces`, `auditEvents` y stores necesarios para validar movimientos | Baja lógica autorizada + auditoría + recibo |

**Invariante global de tabla:** todas las filas anteriores incluyen `meta` en `readwrite`, incluso cuando no se repite en la columna de stores mínimos. En esa misma transacción se comprueba el estado de mantenimiento y se incrementa `dataGeneration` si se altera cualquier dato cubierto por snapshot. La lectura/escritura de `meta` debe formar parte del alcance real de IndexedDB, no ser una comprobación previa separada.

**Nota sobre proyecciones:** si `Piece.status` se almacena para consultas, es una proyección materializada del libro de movimientos. Debe actualizarse dentro de la misma transacción que agrega el movimiento. Una tarea de reconciliación podrá detectar divergencias; no debe corregirlas silenciosamente.

## 8. Concurrencia y conflicto entre pestañas

### 8.1 Regla de consumo único

La validación de disponibilidad debe ejecutarse dentro de la transacción que comparte los stores de piezas, órdenes y movimientos. Para una misma pieza, las transacciones readwrite que se solapan en esos stores se serializan según el mecanismo de IndexedDB. La segunda operación debe volver a leer el estado confirmado por la primera y fallar si ya no cumple la precondición.

No se confía en:
- el estado mostrado en pantalla;
- una consulta readonly anterior;
- un bloqueo JavaScript en memoria;
- un mensaje BroadcastChannel como única garantía;
- un índice único parcial inexistente.

### 8.2 Dos pestañas confirman ventas de la misma pieza

Resultado exigido:
- una sola transacción puede confirmar la salida;
- la transacción posterior detecta pieza no disponible o reserva ajena;
- la segunda operación aborta sin confirmar parcialmente la orden;
- su error explica el conflicto y permite refrescar la vista;
- el recibo idempotente de la operación ganadora queda disponible para reintentos.

### 8.3 Mismo commandId desde dos pestañas

Ambas transacciones incluyen `commandReceipts` en modo readwrite. La operación que confirme primero inserta el recibo y los cambios de dominio. La otra, al ejecutarse sobre el estado actualizado, encuentra el recibo y devuelve el resultado existente si la huella coincide. No crea una segunda operación.

## 9. Comportamiento ante fallos y cierres

| Situación | Resultado esperado |
|---|---|
| Error antes de abrir transacción | No hay cambios; el comando puede reintentarse con el mismo ID. |
| Error de validación dentro de transacción | Abort; no se escribe recibo ni movimiento parcial. |
| Error al insertar cualquier store | Abort completo. |
| Cuota agotada | Abort; no se actualiza UI como éxito. |
| Pestaña cerrada antes del commit | La transacción no confirmada aborta; reintentar con el mismo ID. |
| Pestaña cerrada después del commit pero antes de recibir respuesta | Consultar recibo por commandId; si existe y coincide, recuperar resultado. |
| Timeout de UI con resultado incierto | No crear nuevo ID; consultar recibo y reintentar mismo comando. |
| Misma clave y payload distinto | Rechazar como conflicto; no ejecutar. |
| Base incompatible o migración no comprometida | Bloquear comandos V2. |
| Error de auditoría | Abort de la operación de dominio si el evento es obligatorio. |

### 9.1 Recuperación de resultado incierto

Exponer una consulta:

`getCommandReceipt(commandId)`

- Si existe recibo válido, devolver resultado confirmado.
- Si no existe, el comando no tiene evidencia durable de commit; puede reintentarse con el mismo envelope.
- Si la consulta no puede completarse por error de base, el resultado sigue siendo desconocido; no crear un ID nuevo.
- Si hay recibo con fingerprint incompatible, detener y registrar conflicto de integridad.

La ausencia de recibo solo es concluyente cuando la consulta se realiza contra la misma base compatible y después de que la transacción anterior haya finalizado/abortado.

## 10. Idempotencia en migración V1 → V2 — HISTÓRICO / NO APLICABLE

La migración masiva usa el mismo principio, pero conserva su propio `migrationId` y claves deterministas de registro:
- cada lote se identifica con `migrationId + batchId`;
- cada registro convertido usa ID determinista a partir de la identidad legado definida en el diseño de migración;
- el marcador de lote confirmado se escribe en la misma transacción que los registros de ese lote;
- si el proceso se interrumpe, se reanuda desde lotes confirmados;
- un mismo ID determinista con contenido diferente produce conflicto y detiene el lote;
- la activación global V2 sigue siendo una transacción final separada, solo después de todas las conciliaciones.

**Contrato canónico RCS-PWA-V2-INDEPENDIENTE v0.4:** los checkpoints/recibos de lotes pertenecen exclusivamente a `migrationBatches`; no se duplican en `meta` ni en `commandReceipts`. Las transacciones de migración que escriben estado durable incluyen `meta` y los stores de migración/destino que correspondan. La lectura/validación de fencing y el checkpoint del lote se confirman atómicamente con los registros convertidos cuando comparten base.

## 11. Auditoría y orden causal

Cada operación confirmada debe generar eventos con:
- ID de evento;
- tipo/ID de entidad;
- acción;
- `installationId`;
- fecha/hora UTC ISO 8601;
- snapshots antes/después cuando aplique;
- motivo cuando la operación lo requiera;
- `commandId` como correlación entre evento y comando.

La hora no debe usarse como único mecanismo de orden. Los IDs y las referencias causales (por ejemplo, operación que compensa otra) permiten reconstruir relaciones aun si el reloj del dispositivo está mal.

Los eventos y recibos se conservan. La política de retención y exportación debe definirse sin permitir purga física ordinaria de operaciones contabilizadas.

## 12. Errores normalizados

| Código | Significado | Acción del consumidor |
|---|---|---|
| `IDEMPOTENCY_REPLAY` | El comando ya se confirmó con mismo payload | Mostrar resultado anterior; no duplicar |
| `IDEMPOTENCY_KEY_REUSE_CONFLICT` | Mismo ID con payload/tipo/versión diferente | Detener; investigar |
| `PRECONDITION_FAILED` | Estado actual no permite la operación | Actualizar vista y explicar motivo |
| `ENTITY_NOT_FOUND` | Entidad requerida no existe | No escribir; revisar referencia |
| `ENTITY_VERSION_CONFLICT` | La versión leída no coincide con la esperada | Recargar y solicitar nueva acción explícita |
| `INVENTORY_CONFLICT` | Pieza no disponible o reservada por otra orden | No confirmar; mostrar conflicto |
| `SCHEMA_NOT_READY` | V2 no está activo o la base no es compatible | Bloquear comando |
| `TRANSACTION_ABORTED` | IndexedDB abortó la transacción | Consultar recibo antes de reintentar |
| `QUOTA_EXCEEDED` | Cuota de almacenamiento insuficiente | No confirmar; liberar espacio/exportar backup según flujo |
| `INTEGRITY_CONFLICT` | ID existente con contenido diferente o referencia inconsistente | Detener y preservar evidencia |

No presentar errores técnicos como si fueran rechazos comerciales y no ocultar el código interno de diagnóstico en los registros técnicos.

## 13. Política de versiones de entidades

Para entidades editables que admitan concurrencia, usar un campo entero `version`:
- el comando incluye `expectedVersion`;
- dentro de la transacción lee la versión actual;
- si no coincide, aborta con `ENTITY_VERSION_CONFLICT`;
- si coincide, persiste la nueva versión incrementada.

Este control no reemplaza `commandId`: versionado evita sobrescritura de cambios concurrentes; idempotencia evita duplicar el mismo comando.

Las instantáneas `Calculation`, operaciones de inventario, líneas contabilizadas y eventos de auditoría son inmutables. Las correcciones crean nuevos registros o compensaciones, no actualizaciones destructivas.

## 14. Pruebas de aceptación

| ID | Escenario | Resultado exigido |
|---|---|---|
| TX-01 | Confirmar cubicación una vez | Una pieza, cálculo, ingreso, entrada, evento y recibo. |
| TX-02 | Repetir mismo commandId y payload | Devuelve resultado anterior; cero registros duplicados. |
| TX-03 | Mismo commandId con payload distinto | Conflicto; cero escrituras adicionales. |
| TX-04 | Doble clic rápido | Un solo resultado de negocio. |
| TX-05 | Error inducido al escribir Calculation | Abort total; no queda Piece ni InventoryEntry. |
| TX-06 | Error inducido al escribir InventoryEntry | Abort total; no queda Piece, Calculation ni cabecera parcial. |
| TX-07 | Error al escribir AuditEvent | Abort total de operación que exige auditoría. |
| TX-08 | Cierre antes del commit | Sin recibo ni operación parcial; reintento mismo ID funciona. |
| TX-09 | Cierre después del commit antes de respuesta | getCommandReceipt recupera resultado confirmado. |
| TX-10 | Dos pestañas venden la misma pieza | Solo una salida; la otra recibe INVENTORY_CONFLICT. |
| TX-11 | Dos pestañas envían mismo commandId | Una ejecución; la otra recibe replay del mismo resultado. |
| TX-12 | Timeout de interfaz | No genera ID nuevo; consulta recibo/reintenta. |
| TX-13 | Orden abierta sin reserva | No bloquea inventario ni crea movimiento. |
| TX-14 | Reservar pieza ya reservada por otra orden | Abort; no segunda reserva. |
| TX-15 | Confirmar venta de pieza reservada por otra orden | Abort completo. |
| TX-16 | Confirmar venta reservada por esa orden | Una salida y transición a SOLD. |
| TX-17 | Confirmar venta de pieza AVAILABLE sin reserva | Una salida y transición a SOLD. |
| TX-18 | Fallo de cuota | No hay éxito ni actualización de proyección. |
| TX-19 | expectedVersion obsoleta | ENTITY_VERSION_CONFLICT; no sobrescribe. |
| TX-20 | Reintento tras recarga de página | Resultado recuperado por commandId. |
| TX-21 | Recibo existe pero fingerprint difiere | INTEGRITY_CONFLICT; no ejecutar. |
| TX-22 | Migración interrumpida tras lote confirmado | Reanuda sin duplicar lote/registro. |
| TX-23 | Falla conciliación de migración | No se marca V2 activo. |
| TX-24 | La UI recibe éxito antes de complete (prueba instrumentada) | La prueba falla; éxito solo después del commit. |
| TX-25 | Dos operaciones distintas actualizan misma entidad | Control expectedVersion evita sobrescritura silenciosa. |

Las pruebas deben ejecutarse con IndexedDB real en navegadores objetivo y dos pestañas independientes. Las pruebas simuladas de funciones no bastan para validar serialización, abortos y recuperación.

## 15. Decisiones pendientes y riesgos

### 15.1 Pendientes bloqueantes

1. Propagar la inclusión obligatoria de `meta` y el incremento global atómico de `dataGeneration` a todas las mutaciones y pruebas.
2. Aprobar el store adicional `commandReceipts` y su política de retención/backup.
2. Definir canonicalización y algoritmo/versionado de `payloadFingerprint`, coordinado con backups.
3. Definir si `commandId` es UUID aleatorio global o clave compuesta; la propuesta actual usa UUID global por base.
4. Definir catálogo cerrado de comandos y versión de contrato por comando.
5. Determinar el resultado mínimo que se guarda en `resultSnapshot` y evitar duplicar datos sensibles.
6. Definir qué campos de entidades requieren `expectedVersion`.
7. Los recibos de lotes de migración no aplican a la arquitectura independiente; conservar este punto solo como referencia histórica.
8. Acordar comportamiento de reintento para errores de precondición: el mismo comando no se convierte automáticamente en una nueva intención tras cambiar el estado.
9. Verificar la semántica de transacciones IndexedDB y comportamiento de dos pestañas en navegadores objetivo.

### 15.2 Riesgos

- IndexedDB puede confirmar una transacción y la pestaña perder la respuesta; por eso el recibo durable es esencial.
- Los recibos sin política de retención pueden crecer indefinidamente. No purgarlos hasta que se defina backup y ventana de reintento.
- Un fingerprint mal canonizado puede clasificar payloads equivalentes como distintos o payloads distintos como iguales.
- No todas las operaciones deben agruparse en una única transacción enorme; lotes de migración deben ser acotados y activarse mediante marcador final.
- Un error de lógica que omita un store del alcance transaccional puede romper atomicidad aunque la primitiva funcione correctamente.
- El control de concurrencia requiere que todas las rutas de escritura usen el mismo gestor; una ruta alternativa directa a IndexedDB lo eludiría.

## 16. Criterio de salida y autorización

El diseño estará listo para aprobación cuando:
- el store `commandReceipts` y su esquema estén aceptados;
- cada comando tenga lista de stores, precondiciones y resultado definido;
- canonicalización y fingerprint tengan especificación compartida;
- el diseño IndexedDB incorpore el store y sus índices;
- los contratos de concurrencia, backup/restauración y la arquitectura independiente sean compatibles; la migración V1→V2 queda fuera de alcance;
- las pruebas TX-01 a TX-25 estén definidas y puedan ejecutarse sobre base sintética.

**Este documento no autoriza cambios de código, migración, modificación de datos locales, cambios en `main) ni cambios al motor matemático.** La implementación requiere aprobación expresa posterior.

## 17. Registro de cambios

- Diseño inicial del gestor de transacciones e idempotencia.
- Se define `commandId` estable y recibo durable confirmado en la misma transacción.
- Se especifican validación transaccional, recuperación de resultado incierto y control de versiones.
- Se separan recibos de comandos de usuario y marcadores de lotes de migración.
- Se añaden 25 pruebas de aceptación.
