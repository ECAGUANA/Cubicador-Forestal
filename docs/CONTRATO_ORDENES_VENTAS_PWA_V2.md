# Contrato de órdenes, ventas y líneas comerciales — PWA V2

**Identificador:** COM-PWA-V2-001  
**Versión:** 0.4  
**Estado:** PROPUESTA NORMATIVA — auditoría cruzada documental 0.1 completada; pendientes técnicos y aprobación formal  
**Rama:** `architecture/pwa-v2-independent`  
**Ámbito:** Cubicador Forestal PWA V2 independiente. No aplica al proyecto Android.

---

## 1. Autoridad y alcance

Este contrato define la separación entre la intención comercial (orden) y la operación comercial confirmada (venta), así como sus líneas, relaciones con clientes y piezas, precios, reservas, confirmación, trazabilidad e interacción con el libro único de inventario.

La decisión de separar orden y venta fue confirmada expresamente por el usuario el 21/12/2026:

> Una orden puede existir sin convertirse en venta. La venta nace únicamente cuando la operación se confirma comercialmente.

Esta decisión resuelve la cuestión INV-P01 del contrato `INV-PWA-V2-001`.  No significa que el presente contrato ni el esquema físico estén aprobados para implementación.

Este documento es subordinado a la arquitectura funcional PWA V2, a la enmienda de independencia y a los contratos IAM-PWA-V2-001 (identidad/autorización), inventario, persistencia, transacciones, auditoría y backup/restauración.

**No autoriza:** cambios de código, creación de la base productiva, migración/importación de datos, publicación, despliegue, cambios en `main` ni modificación de los métodos matemáticos.

## 2. Decisión normativa: dos conceptos distintos

### 2.1 Orden comercial

Una orden representa una intención o acuerdo comercial en preparación. Puede contener una selección de piezas, un cliente y condiciones comerciales preliminares.

- Puede crearse y persistir sin que exista una venta.
- No representa ingreso comercial confirmado.
- No produce salida de inventario.
- No reserva piezas automáticamente.
- Puede permanecer abierta, ser reservada explícitamente, modificarse dentro de sus reglas o cancelarse.
- Una orden cancelada o abandonada no se convierte en venta ni se contabiliza como tal.

### 2.2 Venta

Una venta representa la operación comercial que fue confirmada expresamente.

- Solo nace al ejecutar con éxito el comando de confirmación comercial.
- Tiene identidad propia e inmutable.
- Conserva los datos comerciales vigentes al confirmar: cliente, piezas, cálculos referenciados, cantidades, PT, precio unitario, importes y snapshots descriptivos necesarios.
- Se relaciona con la orden que la originó.
- La confirmación de venta genera la salida de inventario correspondiente, de forma atómica con la creación de la venta y sus líneas. **En el mismo instante de confirmación se transfiere oficialmente la custodia de cada pieza al comprador**; la carga, transporte o salida física posterior del predio son actos logísticos y no aplazan esa transferencia.
- No se crea una venta por el mero hecho de crear, editar o reservar una orden.
- Una venta confirmada no se elimina ni se convierte nuevamente en orden abierta mediante edición simple.

**Regla central:** `SalesOrder` y `Sale` son entidades distintas. El estado `CONFIRMED` de una orden no sustituye a la entidad `Sale`.

## 3. Modelo de entidades y relaciones

### 3.1 Entidades lógicas

| Entidad | Responsabilidad | Mutabilidad |
|---|---|---|
| `Client` | Identidad y datos del cliente comercial | Editable según reglas de catálogo; snapshots históricos no cambian |
| `SalesOrder` | Intención comercial, estado y condiciones previas a la confirmación | Mutable mientras su estado lo permita |
| `SalesOrderLine` | Pieza seleccionada y condiciones preliminares de la orden | Mutable mientras la orden lo permita |
| `Sale` | Registro de la operación comercial confirmada | Inmutable después de confirmar |
| `SaleLine` | Snapshot de cada pieza y su condición comercial confirmada | Inmutable después de confirmar |

### 3.2 Cardinalidades propuestas

- Un cliente puede tener cero o muchas órdenes.
- Una orden pertenece a un cliente.
- Una orden contiene una o más líneas para poder confirmarse.
- Cada línea de orden referencia exactamente una pieza física existente.
- Una pieza puede aparecer en distintas órdenes no confirmadas a lo largo del tiempo, pero no puede pertenecer a dos ventas confirmadas activas.
- Una orden puede producir cero o una venta.
- Una venta procede de exactamente una orden.
- Una venta contiene una o más líneas.
- Cada línea de venta identifica exactamente una pieza vendida.
- Cada línea de venta conserva la referencia al cálculo usado y los snapshots necesarios para interpretar el importe histórico.
- La identidad de la pieza no se duplica ni se recrea al venderla.

La cardinalidad de una orden a una venta es deliberadamente 0..1 en el MVP. La confirmación parcial de una misma orden en varias ventas no queda habilitada por este contrato.

### 3.3 Identificadores

Todas las entidades usan identificadores UUID string generados antes de iniciar la transacción mutante. El identificador de la venta se genera para el comando de confirmación y se persiste únicamente si la transacción confirma.

## 4. Estados y ciclo de vida

### 4.1 Estados de orden

Estados propuestos:

- `OPEN`: orden creada y editable conforme a las reglas.
- `RESERVED`: una o más piezas han sido reservadas explícitamente para esa orden; la reserva debe ser consistente con el conjunto de líneas.
- `CONVERTED`: orden convertida en una venta confirmada; estado terminal e inmutable.
- `CANCELLED`: orden cancelada; no puede confirmarse.

La confirmación comercial se registra en una entidad `Sale` independiente. La orden pasa a `CONVERTED` dentro de la misma transacción que crea la venta y sus líneas. No se utilizará `SalesOrder.CONFIRMED` como sustituto de la venta.

### 4.2 Estado de venta

La venta se crea directamente en estado confirmado dentro de la transacción que ejecuta la confirmación comercial. No se crea una venta preliminar o editable que pueda confundirse con una operación confirmada.

No se define aquí un ciclo de borrador de venta. Si se requiere en el futuro, deberá aprobarse como concepto distinto y no debilitar la regla de que solo una confirmación explícita genera una venta.

### 4.3 Transiciones de orden

| Estado actual | Comando | Estado/resultado | Condición |
|---|---|---|---|
| inexistente | Crear orden | `OPEN` | Cliente válido; al menos una línea válida para guardar |
| `OPEN` | Editar orden | `OPEN` | Sin restricciones incompatibles |
| `OPEN` | Reservar | `RESERVED` | Reserva explícita; todas las piezas solicitadas elegibles |
| `RESERVED` | Liberar reserva | `OPEN` | Liberación confirmada en libro de inventario |
| `OPEN` | Cancelar | `CANCELLED` | No hay reservas activas |
| `RESERVED` | Cancelar | `CANCELLED` | Liberación de todas las reservas y cancelación atómicas |
| `OPEN` o `RESERVED` | Confirmar venta | Conversión terminal de la orden + nueva `Sale` | Todas las validaciones comerciales y de inventario pasan |
| `CANCELLED` | Cualquier mutación comercial | Rechazo | Estado terminal |

La orden pasa a `CONVERTED` al crear la entidad `Sale` y sus líneas dentro de la misma transacción. En ningún caso se almacenará la confirmación únicamente como estado de la orden, sin crear la entidad `Sale`.

## 5. Líneas de orden y selección de piezas

Cada `SalesOrderLine` debe incluir como mínimo:

- `id`;
- `orderId`;
- `pieceId`;
- `calculationId` seleccionado para la propuesta comercial;
- `speciesId` obligatorio, coherente con la especie de la pieza;
- `lotId` opcional cuando corresponda;
- PT/unidad comercial de referencia;
- precio por PT propuesto;
- importe preliminar;
- referencias o snapshots descriptivos necesarios;
- `createdAt`, `updatedAt`, `version`.

Reglas:

1. La línea referencia una pieza existente; no crea piezas ni altera el inventario por sí sola.
2. Una orden puede incluir varias piezas, especies, lotes, tipos de madera y métodos de cubicación.
3. El precio se establece por línea/pieza, expresado por PT; no existe un precio universal obligatorio.
4. La línea no modifica el cálculo original ni el historial matemático.
5. El cálculo referenciado debe pertenecer a la pieza indicada.
6. La pieza debe existir y no estar anulada.
7. La disponibilidad se valida al reservar y nuevamente al confirmar; una lectura previa de pantalla no es suficiente.
8. Una pieza no puede duplicarse dentro de la misma orden.
9. Los cambios de medición/cálculo que invaliden la propuesta comercial requieren actualizar la línea conforme a una acción explícita y auditable.
10. La edición de una orden reservada debe respetar la liberación/cambio de reservas en una transacción consistente.

## 6. Líneas de venta y snapshots

Cada `SaleLine` es un registro histórico de la condición comercial confirmada. Debe incluir como mínimo:

- `id`;
- `saleId`;
- `sourceOrderLineId`;
- `pieceId`;
- `calculationId`;
- identificador y nombre visible de especie como snapshot, además de referencia si procede;
- lote/procedencia como snapshot cuando corresponda;
- método y versión del cálculo como snapshot/referencia;
- PT comercial confirmado;
- precio unitario por PT confirmado;
- importe de línea confirmado;
- moneda/unidad monetaria conforme al contrato financiero que se apruebe;
- `createdAt`;
- `schemaVersion`.

Reglas:

- La venta no depende de volver a consultar el nombre actual del cliente, especie, lote o cálculo para reconstruir el acuerdo histórico.
- Los snapshots comerciales no se actualizan cuando se edita el catálogo o una pieza posteriormente.
- La línea de venta identifica una sola pieza física en el MVP.
- No se permite cambiar la pieza de una línea confirmada.
- El detalle de precisión, redondeo monetario, moneda por defecto y tratamiento de impuestos debe resolverse en un contrato financiero/comercial específico; este documento no inventa esas reglas.

## 7. Confirmación comercial

La confirmación es el punto de conversión de orden a venta. Debe ejecutarse como un único comando idempotente y una sola transacción IndexedDB.

### 7.1 Validaciones previas dentro de la transacción

El comando debe comprobar:

1. Instalación en estado operativo `READY` y ausencia de mantenimiento incompatible.
2. Orden existente y en estado `OPEN` o `RESERVED`.
3. Ausencia de una venta ya asociada a la orden.
4. Cliente existente y elegible.
5. Existencia de al menos una línea.
6. Unicidad de piezas dentro de la orden.
7. Existencia de cada pieza y de su cálculo referenciado.
8. Coherencia entre pieza, cálculo, especie, lote y PT.
9. Precio unitario y total de cada línea válidos según el contrato comercial/financiero.
10. Cada pieza está `AVAILABLE`, o `RESERVED` por esa misma orden.
11. Ninguna pieza tiene una salida de inventario incompatible ni figura en otra venta confirmada.
12. Integridad y conciliación del libro de inventario para las piezas afectadas.
13. Ausencia de conflicto de versión o de reutilización incorrecta del `commandId`.

### 7.2 Escrituras atómicas

En la misma transacción deben:

1. Crear una entidad `Sale` con ID propio, referencia única a la orden, cliente y snapshots comerciales.
2. Crear una `SaleLine` por cada línea confirmada, copiando los valores comerciales y referencias aprobados.
3. Crear una operación `SALE_ISSUE` y sus líneas `OUT` en el libro único de inventario para todas las piezas vendidas; la operación referencia `referenceType = SALE` y `referenceId = saleId`.
4. Actualizar las proyecciones de estado de las piezas a `SOLD`.
5. Marcar la orden como convertida/terminal según el estado definitivo aprobado.
6. Registrar eventos de auditoría correlacionados para orden, venta y operación de inventario, atribuidos al actorUserId autenticado y al installationId de origen.
7. Registrar el recibo idempotente del comando.
8. Incrementar `meta.runtime.dataGeneration` una sola vez.

Si cualquier validación o escritura falla, se aborta toda la transacción: no puede quedar una venta sin salida de inventario, ni una salida sin venta, ni una orden convertida parcialmente.

El éxito solo se comunica después de `transaction.oncomplete`.

## 8. Reservas

- Crear una orden no reserva piezas.
- Reservar requiere acción explícita del usuario.
- La reserva se registra en el libro único de inventario como operación `RESERVE` con líneas tipadas correspondientes.
- Todas las piezas solicitadas en una acción de reserva se reservan o ninguna; no se permite reserva parcial implícita.
- La reserva identifica la orden propietaria.
- Una pieza reservada por otra orden no puede venderse ni reservarse de nuevo.
- Liberar una reserva registra operación `RELEASE` y actualiza la proyección de estado dentro de la misma transacción.
- Cancelar una orden reservada libera todas sus reservas y cambia la orden a `CANCELLED` atómicamente.
- La reserva no constituye venta ni genera ingreso comercial.
- La confirmación puede ejecutarse sobre piezas disponibles o reservadas por esa misma orden. Si están reservadas por otra orden, se rechaza.

## 9. Cancelación, anulación y devolución

Deben distinguirse tres hechos:

1. **Cancelación de orden no convertida:** termina una intención comercial; si había reservas, primero las libera dentro de la misma transacción. No crea venta ni salida `SALE_ISSUE`.
2. **Anulación/reversión comercial de una venta confirmada:** corrige el hecho comercial confirmado mediante un proceso compensatorio auditable. No elimina la venta ni demuestra retorno físico de la pieza.
3. **Devolución física:** solo se registra cuando la pieza regresa efectivamente y se verifica su condición. Requiere operación de inventario compensatoria/retorno que referencie la salida original.

Una anulación comercial por sí sola nunca vuelve una pieza `AVAILABLE`. La pieza permanece no disponible hasta que exista un retorno físico verificado y registrado.

### 9.1 Alcance pendiente

La política detallada de:
- anulación antes del despacho después de confirmar la venta;
- devoluciones parciales;
- ventas con múltiples piezas donde solo algunas retornan;
- piezas retornadas dañadas o no comercializables;
- documentos fiscales/contables asociados;
- motivos, autorizaciones y evidencia exigible;

queda pendiente de un contrato de devoluciones/anulaciones y de la política contable aplicable. Hasta aprobarlo, no se debe implementar un flujo genérico de anulación parcial ni inferir reingresos de inventario.

## 10. Inmutabilidad y correcciones

- Una orden abierta puede editarse mediante comandos de dominio y auditoría.
- Una orden reservada solo puede modificarse si se actualizan de forma consistente las reservas afectadas.
- Una orden cancelada o convertida no vuelve a edición ordinaria.
- Una venta y sus líneas confirmadas son inmutables.
- La corrección de un error comercial posterior a la confirmación se registra mediante operación compensatoria y nuevos registros relacionados; nunca se sobrescribe el snapshot original.
- Los eventos de auditoría y recibos idempotentes acompañan cada comando mutante y conservan actorUserId más installationId; una etiqueta o nombre libre no sustituye la identidad autenticada.
- No se borran ventas, líneas, operaciones de inventario ni eventos confirmados.

## 11. Idempotencia, concurrencia y atomicidad

Todo comando mutante debe:

1. portar un `commandId` estable;
2. calcular `payloadFingerprint` del payload canónico y usar `commandVersion` más `canonicalizationVersion`;
3. consultar `commandReceipts` dentro de la transacción;
4. devolver el resultado previo si el mismo comando ya confirmó con el mismo `payloadFingerprint` y `commandVersion`;
5. rechazar reutilización del mismo ID con otro payload;
6. leer y validar versiones/estados actuales dentro de la transacción;
7. escribir todas las entidades afectadas en una única transacción;
8. esperar la confirmación durable antes de informar éxito.

Dos pestañas que intenten confirmar órdenes incompatibles con la misma pieza deben serializarse mediante IndexedDB. Solo una confirmación puede ganar. BroadcastChannel y la UI no son árbitros de concurrencia.

## 12. Propuesta de stores e índices afectados

La separación lógica requiere reflejo físico explícito. La propuesta de stores queda:

| Store | Función |
|---|---|
| `salesOrders` | Cabeceras de órdenes en todos sus estados, incluida la conversión |
| `salesOrderLines` | Líneas preliminares de cada orden |
| `sales` | Cabeceras de ventas confirmadas |
| `saleLines` | Snapshots de líneas confirmadas |

Índices mínimos propuestos:

- `salesOrders`: por `status`, `clientId`, `createdAt`, `convertedAt`.
- `salesOrderLines`: por `orderId`, `pieceId`, `calculationId`.
- `sales`: único por `orderId`; por `clientId`, `confirmedAt`, `createdAt`.
- `saleLines`: por `saleId`, `sourceOrderLineId` (único), `pieceId`, `speciesId`, `lotId`.

La unicidad de una venta por orden y la exclusividad comercial de una pieza deben imponerse con restricciones/validaciones transaccionales; un índice no único no basta. Si IndexedDB permite expresar el índice único propuesto para `sales.orderId`, debe utilizarse además de las validaciones de dominio.

El Registro Canónico independiente v0.3 ya incorpora `sales` y `saleLines`; la auditoría debe verificar que sus relaciones, índices y transacciones sigan alineados con este contrato.

## 13. Matriz mínima de transacciones

| Comando | Stores mínimos adicionales/afectados | Invariante |
|---|---|---|
| Crear orden | `meta`, `clients`, `salesOrders`, `salesOrderLines`, `pieces`, `calculations`, `auditEvents`, `commandReceipts` | Valida cliente y referencias de piezas/cálculos dentro de la transacción; no crea venta ni mueve inventario |
| Editar orden | `meta`, `clients`, `salesOrders`, `salesOrderLines`, `pieces`, `calculations`, `auditEvents`, `commandReceipts` | Solo estado editable; valida cliente y piezas/cálculos si se modifican |
| Reservar orden | `meta`, `salesOrders`, `salesOrderLines`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | Reserva total o ninguna |
| Liberar reserva | mismos stores de reserva | Libera solo reservas propias |
| Cancelar orden abierta | `meta`, `salesOrders`, `auditEvents`, `commandReceipts` | Sin venta ni salida |
| Cancelar orden reservada | `meta`, `salesOrders`, `salesOrderLines`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | Liberación total de reservas propias y cancelación atómicas |
| Confirmar venta | `meta`, `clients`, `salesOrders`, `salesOrderLines`, `sales`, `saleLines`, `pieces`, `calculations`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | Venta, snapshots, salida y conversión de orden atómicos |
| Consultar ventas | `sales`, `saleLines` y referencias | Solo lectura; no reconstruye ventas desde órdenes |

## 14. Errores de dominio propuestos

| Código | Significado |
|---|---|
| `ORDER_NOT_FOUND` | La orden no existe |
| `ORDER_NOT_EDITABLE` | El estado no permite edición |
| `ORDER_ALREADY_CONVERTED` | La orden ya originó una venta |
| `ORDER_ALREADY_CANCELLED` | La orden está cancelada |
| `ORDER_EMPTY` | No hay líneas para confirmar |
| `ORDER_DUPLICATE_PIECE` | Una pieza aparece más de una vez en la orden |
| `SALE_ALREADY_EXISTS_FOR_ORDER` | Ya existe venta para la orden |
| `CLIENT_NOT_ELIGIBLE` | Cliente inexistente o no habilitado |
| `ORDER_LINE_INVALID` | Línea incompleta o incoherente |
| `PIECE_NOT_AVAILABLE` | La pieza no está disponible |
| `PIECE_RESERVED_BY_OTHER_ORDER` | La reserva pertenece a otra orden |
| `PIECE_ALREADY_SOLD` | La pieza ya fue vendida |
| `CALCULATION_REFERENCE_INVALID` | Cálculo no corresponde a la pieza |
| `INVENTORY_LEDGER_MISMATCH` | Proyección y libro no coinciden |
| `IDEMPOTENCY_KEY_REUSE_CONFLICT` | commandId reutilizado con otro payload |
| `PERSISTENCE_UNAVAILABLE` | IndexedDB no confirmó la transacción |

## 15. Escenarios de prueba obligatorios

Estas pruebas están definidas como requisitos; no han sido ejecutadas.

| ID | Escenario | Resultado exigido |
|---|---|---|
| COM-T01 | Crear orden válida | Orden OPEN; ninguna venta; inventario sin cambios |
| COM-T02 | Crear orden sin reservar | Piezas permanecen AVAILABLE |
| COM-T03 | Orden con varias especies/lotes/métodos | Todas las líneas mantienen referencias correctas |
| COM-T04 | Orden con pieza duplicada | Rechazo |
| COM-T05 | Reservar explícitamente todas las piezas disponibles | Orden RESERVED y reservas en ledger |
| COM-T06 | Reservar con una pieza no disponible | Aborta toda la reserva |
| COM-T07 | Cancelar orden OPEN | CANCELLED; no crea venta ni salida |
| COM-T08 | Cancelar orden RESERVED | Libera todas las reservas y cancela atómicamente |
| COM-T09 | Confirmar orden OPEN con piezas disponibles | Crea Sale/SaleLines, salida OUT y orden convertida |
| COM-T10 | Confirmar orden RESERVED por la misma orden | Crea venta y salida OUT; todo atómico |
| COM-T11 | Confirmar pieza reservada por otra orden | Rechazo sin escrituras parciales |
| COM-T12 | Confirmar orden sin líneas | Rechazo |
| COM-T13 | Confirmar la misma orden dos veces con comandos distintos | Segunda confirmación rechazada; una sola venta |
| COM-T14 | Reintentar el mismo commandId/payloadFingerprint | Replay; no duplica venta ni salida |
| COM-T15 | Reutilizar commandId con payload distinto | Rechazo |
| COM-T16 | Falla al guardar una SaleLine | Aborta venta, conversión y salida de inventario |
| COM-T17 | Falla al guardar una línea OUT | Aborta venta y todas las escrituras |
| COM-T18 | Dos órdenes intentan confirmar la misma pieza en paralelo | Solo una confirma |
| COM-T19 | Editar cliente después de la venta | Snapshot de venta permanece intacto |
| COM-T20 | Editar especie o descripción después de la venta | Snapshot de SaleLine permanece intacto |
| COM-T21 | Anular venta sin retorno físico | Pieza no vuelve a AVAILABLE |
| COM-T22 | Devolución parcial | No ejecutar hasta aprobar contrato de devoluciones |
| COM-T23 | Orden cancelada intenta confirmarse | Rechazo |
| COM-T24 | Orden convertida intenta editarse como OPEN | Rechazo |
| COM-T25 | Una pieza tiene cálculo que pertenece a otra pieza | Rechazo |

## 16. Cuestiones abiertas y dependencias

| ID | Cuestión | Tratamiento |
|---|---|---|
| COM-P01 | Estado terminal de orden convertida | Resuelto: `CONVERTED`, alineado con RCS-PWA-V2-INDEPENDIENTE v0.5. |
| COM-P02 | Confirmación parcial de orden | No permitida en MVP; reabrir solo mediante decisión expresa |
| COM-P03 | Devoluciones, anulaciones pre-despacho y parciales | Contrato específico pendiente |
| COM-P04 | Moneda, impuestos, precisión y redondeo monetario | Contrato financiero/comercial pendiente |
| COM-P05 | Política de precio después de reservar | Definir si se permite editar con liberación o exige cancelación/recreación |
| COM-P06 | Restricciones únicas e índices exactos en IndexedDB | Propuesta definida en RCS-PWA-V2-INDEPENDIENTE v0.5 (`byOrderPiece` único, `sales.byOrder` único y `saleLines.bySourceOrderLine` único); falta prueba en IndexedDB real. |
| COM-P07 | Datos mínimos obligatorios de cliente y snapshots | Alinear con diccionario de datos |
| COM-P08 | Secuencia durable por pieza en libro de inventario | Resolver en contrato de inventario; no se resuelve aquí |

## 17. Identidad y autorización\n\nToda mutación de órdenes o ventas requiere una sesión individual autenticada y un permiso explícito conforme a IAM-PWA-V2-001. La confirmación comercial registra el actorUserId que transfiere la custodia al comprador. Los permisos elevados no permiten omitir las restricciones contextuales de separación de responsabilidades establecidas por RET-PWA-V2-001. La validación debe realizarse en el comando/transacción de dominio, no solamente en la interfaz.\n\n## 18. Auditoría cruzada requerida

Antes de proponer aprobación técnica, contrastar este contrato con:

1. Registro Canónico de Stores PWA V2 independiente.
2. Contrato del libro único de inventario y estados de piezas.
3. Arquitectura funcional PWA V2.
4. Modelo de datos y diccionario de entidades.
5. Gestor de transacciones, idempotencia y concurrencia.
6. Diseño de auditoría y backup/restauración.

La propuesta del Registro Canónico ya incorpora `sales` y `saleLines` y sustituye la regla contradictoria que hacía de `salesOrders.CONFIRMED` la venta. Esta alineación documental todavía requiere auditoría cruzada de relaciones, índices y matrices de transacciones. No declarar el esquema físico aprobado hasta completar esa auditoría.

## 18. Registro de cambios

| Versión | Fecha | Cambio | Estado |
|---|---|---|---|
| 0.1 | 2026-12-21 | Contrato inicial; formaliza la separación orden/venta confirmada por el usuario y define entidades, transacciones, snapshots y pruebas. | Pendiente de auditoría |
| 0.2 | 2026-12-21 | Cierra `CONVERTED` como estado terminal de orden y alinea el contrato con la propuesta RCS v0.2 vigente en esa revisión. | Pendiente de auditoría |
| 0.3 | 2026-12-21 | Completa referencias de inventario y matrices de transacción para validación de referencias y cancelación de órdenes reservadas. | Pendiente de auditoría |
| 0.4 | 2026-12-21 | Cierra el estado CONVERTED sin ambigüedad, fija nombres de idempotencia, actualiza índices únicos y alinea generación y stores con RCS independiente. | Histórico |\n| 0.5 | 2026-12-21 | Incorpora IAM-PWA-V2-001 como contrato subordinado; exige atribución individual de mutaciones y autorización en comandos de dominio. | Pendiente de auditoría cruzada
