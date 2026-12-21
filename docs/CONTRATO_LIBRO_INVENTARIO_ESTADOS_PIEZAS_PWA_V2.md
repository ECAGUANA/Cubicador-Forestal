# Contrato del libro de inventario y estados de piezas — PWA V2 independiente

**ID:** INV-PWA-V2-001  
**Versión:** 0.4  
**Estado:** PROPUESTA NORMATIVA — auditoría cruzada documental 0.1 completada; pendientes técnicos y aprobación formal  
**Rama:** `architecture/pwa-v2-independent`  
**Base:** `CubicadorForestalV2DB`  
**Alcance:** PWA V2 independiente; instalación nueva; sin migración comercial V1.

---

## 1. Propósito

Definir el contrato funcional y transaccional del inventario: cómo una pieza nace desde una cubicación, entra en existencias, se reserva, se libera, se vende, se anula o se corrige; y cómo se conserva una historia física y comercial coherente.

Este documento resuelve a nivel de propuesta las cuestiones RCS-N03, RCS-N04 y parte de RCS-N05. Se subordina además a IAM-PWA-V2-001 para identidad individual y autorización de operaciones. No congela por sí solo el RCS ni autoriza implementación.

## 2. Decisiones normativas propuestas

1. **El libro de movimientos es la fuente histórica autoritativa:** `inventoryOperations` (cabecera) + `inventoryEntries` (líneas).
2. **El estado actual de `pieces` es una proyección materializada**, mantenida en la misma transacción que cada operación de inventario. No es un libro independiente ni puede editarse directamente.
3. **La proyección `pieces.status` se utiliza para consultas rápidas**, pero toda mutación valida el estado y la última situación de inventario dentro de la transacción.
4. **La secuencia de movimientos permite auditar y reconstruir el estado**, y debe poder conciliarse con `pieces.status`. Si hay discrepancia, no se corrige automáticamente: se bloquean mutaciones de la pieza y se requiere diagnóstico.
5. Una pieza se registra en inventario al confirmar su cubicación: una operación `RECEIPT` con línea `IN` y la pieza en `AVAILABLE`.
6. La orden no reserva por defecto. La reserva es una acción explícita y genera `RESERVE`.
7. La confirmación de venta genera `SALE_ISSUE` y línea `OUT` para cada pieza confirmada. Ese mismo instante constituye la transferencia oficial de custodia de la pieza al comprador; la carga, transporte o salida física del predio pueden ocurrir después y no alteran el momento de transferencia.
8. Toda operación que afecte a más de una pieza en una misma orden se confirma completa o se aborta completa.
9. Las operaciones confirmadas y sus líneas son inmutables. Las correcciones se representan con operaciones compensatorias.
10. No se elimina físicamente una pieza con movimientos. Una pieza sin movimientos posteriores puede recibir baja lógica mediante `VOID`.
11. La anulación comercial no implica por sí sola que la madera haya regresado físicamente al inventario.
12. Los movimientos de piezas son discretos: una pieza completa se encuentra en un solo estado de inventario a la vez. No se admite dividir una pieza física en fracciones de stock dentro de este contrato.
13. Los movimientos por lote son agrupaciones/referencias de piezas; no constituyen un segundo libro de existencias.
14. No se reconstruye inventario desde ventas ni desde archivos JSON históricos.
15. Las ventas de prueba eliminadas de V1 no generan piezas ni movimientos en V2.

## 3. Conceptos y responsabilidades

### 3.1 Pieza

Identidad física inmutable de una unidad de madera cubicada. La pieza conserva su ID aunque cambie su estado, se reserve, venda o sea objeto de una corrección permitida.

### 3.2 Operación de inventario

Evento de negocio que cambia la situación física o disponibilidad de una o más piezas. Tiene una cabecera y una o más líneas tipadas.

### 3.3 Línea de inventario

Afectación concreta a una pieza dentro de una operación. Cada línea identifica pieza, tipo de movimiento, fecha y, cuando corresponda, la línea/operación compensada o la referencia comercial.

### 3.4 Orden

Agrupación comercial de piezas y precios. Crear una orden no afecta existencias. La reserva solo ocurre mediante comando explícito. La confirmación comercial produce la salida física correspondiente.

### 3.5 Proyección de estado

`pieces.status` es el estado actual materializado para consulta. Solo el servicio de dominio de inventario puede cambiarlo, dentro de la misma transacción que registra la operación y sus líneas.

## 4. Estados de pieza

| Estado | Significado | Disponible para nueva orden | Puede reservarse |
|---|---|---:|---:|
| `AVAILABLE` | Pieza recibida y existente en inventario, sin reserva ni salida vigente. | Sí | Sí |
| `RESERVED` | Pieza comprometida temporalmente con una orden abierta mediante reserva explícita. | No | No |
| `SOLD` | Pieza cuya salida por venta fue confirmada. | No | No |
| `VOIDED` | Pieza dada de baja/anulada mediante operación autorizada; no forma parte de existencias disponibles. | No | No |

No se permiten estados manuales ni transiciones directas por edición de formulario.

## 5. Tipos de operación y líneas

### 5.1 Tipos de cabecera `inventoryOperations.type`

| Tipo | Uso |
|---|---|
| `RECEIPT` | Ingreso inicial de pieza cubicada al inventario. |
| `RESERVE` | Reserva explícita de piezas para una orden. |
| `RELEASE` | Liberación de una reserva vigente. |
| `SALE_ISSUE` | Salida de piezas al confirmar la venta. |
| `ADJUSTMENT` | Corrección de inventario autorizada y motivada; no sustituye edición normal de datos descriptivos. |
| `VOID` | Baja lógica de una pieza elegible o anulación física autorizada. |
| `REVERSAL` | Operación compensatoria de una operación previa, total o parcial según las líneas afectadas. |

### 5.2 Tipos de línea `inventoryEntries.entryType`

| Tipo | Efecto sobre la pieza |
|---|---|
| `IN` | Incorpora una pieza al inventario. |
| `RESERVE` | Cambia disponibilidad a reservada; no es salida física. |
| `RELEASE` | Libera reserva y devuelve disponibilidad. |
| `OUT` | Registra salida física/comercial; pieza pasa a SOLD. |
| `COMPENSATE` | Compensa una línea anterior; efecto exacto depende de la operación original y del hecho físico verificado. |

La operación y su línea deben ser semánticamente compatibles. No se permite, por ejemplo, una cabecera `SALE_ISSUE` con línea `IN`.

### 5.3 Campos mínimos adicionales

**inventoryOperations**
- `id`, `type`, `status`;
- `createdAt`, `occurredAt`;
- `referenceType`, `referenceId` (obligatorios según tipo: `ORDER/orderId` para `RESERVE` y `RELEASE`; `SALE/saleId` para `SALE_ISSUE`; referencia específica para `RECEIPT`, `ADJUSTMENT`, `VOID` y `REVERSAL`);
- `reasonCode`, `reasonText` cuando aplique;
- `commandId`, `createdByUserId`, `createdByInstallationId`;
- `reversesOperationId` cuando aplique;
- `schemaVersion`.

**inventoryEntries**
- `id`, `operationId`, `pieceId`, `entryType`;
- `createdAt`, `occurredAt`;
- `sourceEntryId` cuando compense una línea;
- `referenceLineId` cuando corresponda;
- `createdByUserId`, `createdByInstallationId`;
- `schemaVersion`.

No se propone un campo de saldo editable. El inventario de piezas completas se controla por estado y secuencia de eventos, no por una cantidad libre que pueda divergir.

## 6. Máquina de estados permitida

| Estado actual | Comando/operación | Estado resultante | Condiciones |
|---|---|---|---|
| inexistente | Confirmar cubicación + `RECEIPT/IN` | `AVAILABLE` | Cálculo válido; IDs y referencias consistentes. |
| `AVAILABLE` | `RESERVE` | `RESERVED` | Orden OPEN; reserva explícita; pieza no reservada/vendida. |
| `RESERVED` | `RELEASE` | `AVAILABLE` | Reserva vigente y referencia a la orden correcta. |
| `AVAILABLE` | `SALE_ISSUE/OUT` | `SOLD` | Confirmación de venta válida; no existe reserva incompatible. |
| `RESERVED` | `SALE_ISSUE/OUT` | `SOLD` | La venta confirma la misma orden que posee la reserva. |
| `AVAILABLE` | `VOID` | `VOIDED` | Sin movimientos comerciales posteriores ni orden/reserva activa; motivo obligatorio. |
| `RESERVED` | Cancelación/liberación de orden | `AVAILABLE` | Primero se registra `RELEASE`; no se anula directamente. |
| `SOLD` | Anulación comercial | Sin cambio automático | Requiere verificar si hubo devolución física; véase §9. |
| `SOLD` | Devolución física verificada + compensación/entrada autorizada | `AVAILABLE` o `VOIDED` | Nueva operación compensatoria; evidencia y motivo obligatorios. |
| `VOIDED` | Reactivación | No permitida en MVP | Requiere un procedimiento de corrección específico y auditado, no edición directa. |

Cualquier transición no listada se rechaza con error de dominio. No se infiere una transición por el estado de una orden únicamente.

## 7. Reglas por ciclo de vida

### 7.1 Recepción desde cubicación

Una cubicación confirmada crea, en una sola transacción:
1. el registro inmutable `calculations`;
2. la entidad `pieces`;
3. una cabecera `RECEIPT`;
4. una línea `IN`;
5. el evento de auditoría;
6. el recibo idempotente del comando;
7. el incremento de `meta.runtime.dataGeneration`.

La pieza queda `AVAILABLE`. Si cualquier escritura falla, se aborta la transacción completa y no se muestra éxito.

Una previsualización de cálculo no crea pieza ni movimiento.

### 7.2 Reserva

La reserva:
- requiere una orden existente en estado `OPEN`;
- requiere acción explícita del usuario;
- afecta a todas las piezas seleccionadas como un único comando atómico;
- comprueba que todas estén `AVAILABLE`;
- registra una operación `RESERVE` con una línea `RESERVE` por pieza;
- cambia cada proyección `pieces.status` a `RESERVED`;
- asocia cada pieza con la orden que la reserva;
- cambia la orden a `RESERVED` solo cuando el conjunto de líneas reservado cumpla el contrato de orden;
- no cambia la cantidad física de piezas.

Si una sola pieza no está disponible, se aborta toda la reserva. No se reserva parcialmente en silencio.

### 7.3 Liberación

La liberación:
- solo afecta reservas vigentes;
- debe referenciar la orden propietaria;
- registra `RELEASE` y líneas `RELEASE`;
- cambia las piezas a `AVAILABLE`;
- elimina la asociación de reserva vigente, pero conserva la referencia histórica en la operación;
- actualiza el estado de la orden conforme a sus otras reservas/líneas;
- es atómica para el conjunto solicitado.

No se puede liberar una pieza reservada por otra orden.

### 7.4 Confirmación de venta

La confirmación:
- valida cliente, orden, líneas, precios y snapshots comerciales;
- valida que cada pieza siga disponible o reservada por esa misma orden;
- si la pieza está reservada por otra orden, aborta;
- registra una operación `SALE_ISSUE` y una línea `OUT` por pieza;
- cambia piezas a `SOLD`;
- crea `Sale` y `SaleLine` inmutables, convierte la `SalesOrder` a `CONVERTED` y conserva los snapshots de precio, PT, especie, método y cálculo usados;
- vincula la operación `SALE_ISSUE` a la venta mediante `referenceType = SALE` y `referenceId = saleId`;
- registra auditoría y recibo idempotente;
- incrementa `dataGeneration`;
- confirma todos los efectos en una sola transacción.

No se confirma una venta si alguna pieza no satisface las precondiciones. No se realiza una salida parcial de una orden salvo que un flujo explícito de venta parcial sea aprobado en una versión posterior.

### 7.5 Baja lógica

Una pieza `AVAILABLE` puede pasar a `VOIDED` mediante `VOID` únicamente si:
- no tiene reserva activa;
- no tiene salida de venta;
- no está asociada a una orden activa;
- la política de edición/eliminación permite la baja;
- existe motivo y evento de auditoría.

No se borra la pieza ni su cálculo ni los eventos anteriores.

## 8. Proyección materializada y conciliación

### 8.1 Decisión propuesta

`pieces.status` se mantiene materializado para consultas rápidas, pero el historial de `inventoryOperations` y `inventoryEntries` es la fuente autoritativa para explicar cómo llegó a ese estado.

La proyección se actualiza en la misma transacción que:
- crea la operación;
- crea todas sus líneas;
- actualiza la pieza;
- actualiza la orden, si corresponde;
- agrega auditoría y recibo idempotente;
- actualiza `dataGeneration`.

No existe comando público `setPieceStatus()`. Toda transición pasa por un comando de dominio tipado.

### 8.2 Conciliación

Se requiere una función de diagnóstico que reconstruya el estado esperado de cada pieza desde su secuencia de líneas confirmadas y lo compare con `pieces.status`, `reservedByOrderId` y las referencias comerciales.

Resultados:
- `CONSISTENT`: proyección coincide con ledger y referencias.
- `MISMATCH`: existe divergencia; bloquear mutaciones de esa pieza y generar diagnóstico.
- `INCOMPLETE_HISTORY`: faltan cabeceras/líneas o referencias; bloquear y requerir recuperación.
- `INVALID_TRANSITION`: la secuencia contiene transición imposible; bloquear y preservar evidencia.

La conciliación ordinaria es de solo lectura. No reescribe automáticamente estados ni movimientos. Una reparación requiere procedimiento separado, motivo, respaldo previo y operación compensatoria/auditada.

### 8.3 Orden de movimientos

La secuencia no se ordena únicamente por timestamp. Cada operación confirmada debe tener orden durable y no ambiguo por pieza. La estrategia de secuencia (por ejemplo, contador de versión por pieza asignado dentro de la transacción) debe definirse en el contrato físico final. UUID y hora no bastan para determinar precedencia.

## 9. Anulación de venta y devolución física

La anulación comercial y el retorno físico son hechos distintos.

- Anular una factura/documento o revertir una confirmación comercial no demuestra que la pieza haya regresado al aserradero.
- Una pieza `SOLD` permanece no disponible hasta que se registre y verifique una devolución física.
- Si la pieza regresa y puede reingresar a existencias, se registra una operación compensatoria que referencia la salida original y una entrada física de retorno; la pieza puede volver a `AVAILABLE`.
- Si la pieza regresa dañada o no comercializable, se registra el retorno y su baja/estado correspondiente, sin mostrarla como disponible.
- Si la venta se anula antes de la entrega y la pieza nunca salió físicamente, se necesita una transición específica que compense la reserva/salida lógica según el estado registrado, con evidencia de que no hubo despacho. No se debe simular una devolución física.
- No se permite borrar `SALE_ISSUE`, `OUT`, venta ni líneas originales.

La taxonomía exacta de motivos, documentos y operación de devolución queda pendiente de especificación comercial/contable.

## 10. Edición y recálculo de piezas

- Pieza `AVAILABLE` sin movimientos posteriores a su recepción: puede editarse conforme a la arquitectura funcional.
- Si cambia medición, se crea nuevo `Calculation` inmutable y se actualiza `currentCalculationId` en la misma transacción.
- Si la pieza ya tiene reserva, primero se libera.
- Pieza `SOLD` o con movimientos comerciales posteriores: no se sobrescriben dimensiones, cálculo ni datos que alteren el snapshot vendido. Se usa corrección auditada.
- El ID de pieza nunca cambia.
- La corrección de metadatos descriptivos no debe cambiar silenciosamente especie, lote, PT o precio de una venta confirmada.

La definición exacta de qué campos son editables antes/después de movimientos se mantiene subordinada a la arquitectura funcional.

## 11. Reglas de concurrencia e idempotencia

Toda operación mutante debe:
1. generar/recibir `commandId` estable;
2. abrir una transacción `readwrite` que incluya `meta` y todos los stores afectados;
3. comprobar `runtime.operationalStatus = READY`;
4. comprobar que no exista mantenimiento incompatible;
5. buscar `commandReceipts` y aplicar replay/conflicto según fingerprint;
6. leer dentro de la transacción cada pieza, orden y reserva actual;
7. validar precondiciones y versiones;
8. escribir cabecera, líneas, proyecciones, auditoría y recibo;
9. incrementar `dataGeneration` una sola vez por comando confirmado;
10. esperar `transaction.oncomplete` antes de mostrar éxito.

Las lecturas previas de la interfaz son informativas y nunca sustituyen la validación transaccional.

Dos pestañas que intenten reservar/vender la misma pieza deben serializarse por la transacción IndexedDB. Solo una transición válida puede confirmar. BroadcastChannel no es árbitro.

## 12. Errores de dominio propuestos

| Código | Significado |
|---|---|
| `PIECE_NOT_FOUND` | La pieza no existe. |
| `PIECE_NOT_AVAILABLE` | La pieza no está disponible para la acción solicitada. |
| `PIECE_RESERVED_BY_OTHER_ORDER` | La reserva pertenece a otra orden. |
| `PIECE_ALREADY_SOLD` | La pieza ya tiene salida confirmada. |
| `PIECE_VOIDED` | La pieza está anulada. |
| `ORDER_NOT_OPEN` | La orden no admite la transición solicitada. |
| `ORDER_PIECE_SET_INCOMPLETE` | No todas las piezas requeridas cumplen precondiciones. |
| `INVENTORY_LEDGER_MISMATCH` | Proyección y libro no coinciden. |
| `INVENTORY_HISTORY_INCOMPLETE` | Falta una cabecera/línea/referencia. |
| `INVALID_INVENTORY_TRANSITION` | La transición no está permitida. |
| `REVERSAL_REFERENCE_REQUIRED` | La compensación no identifica la operación/línea original. |
| `PHYSICAL_RETURN_NOT_CONFIRMED` | No existe evidencia de retorno físico para reingresar stock. |
| `IDEMPOTENCY_KEY_REUSE_CONFLICT` | commandId reutilizado con otro payload/contrato. |
| `MAINTENANCE_BUSY` | Hay una tarea exclusiva incompatible. |
| `PERSISTENCE_UNAVAILABLE` | IndexedDB no puede confirmar durablemente. |

## 13. Identidad y autorización de operaciones de inventario\n\nToda operación mutante del libro requiere usuario autenticado y permiso explícito conforme a IAM-PWA-V2-001. La autoría se conserva mediante createdByUserId y createdByInstallationId en los registros correspondientes, sujetos a la definición final de campos del RCS. En restituciones de custodia y devoluciones, el actor de recepción/verificación debe ser distinto del actor que confirmó la venta, salvo la excepción previa e independiente permitida por RET-PWA-V2-001. La comprobación debe ejecutarse dentro del comando/transacción; ocultar controles en la interfaz no es suficiente.\n\n## 14. Matriz mínima de transacciones

Toda fila mutante incluye `meta` en `readwrite`, valida estado operativo/mantenimiento y autorización IAM dentro del comando/transacción, y escribe auditoría con actorUserId e installationId más recibo idempotente en la misma transacción.

| Comando | Stores mínimos | Resultado atómico |
|---|---|---|
| Registrar pieza desde cubicación | `meta`, `pieces`, `calculations`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | Pieza AVAILABLE y recepción IN. |
| Recalcular pieza disponible | `meta`, `pieces`, `calculations`, `auditEvents`, `commandReceipts` | Nuevo cálculo, historial conservado. |
| Reservar orden | `meta`, `salesOrders`, `salesOrderLines`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | Todas las piezas RESERVED o ninguna. |
| Liberar reserva | `meta`, `salesOrders`, `salesOrderLines`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | Todas las reservas propias solicitadas se liberan o ninguna. |
| Cancelar orden abierta | `meta`, `salesOrders`, `auditEvents`, `commandReceipts` | Cancelación sin venta ni salida, siempre que no existan reservas vigentes. |
| Cancelar orden reservada | `meta`, `salesOrders`, `salesOrderLines`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | RELEASE de todas las reservas propias y cancelación atómicas. |
| Confirmar venta | `meta`, `clients`, `salesOrders`, `salesOrderLines`, `sales`, `saleLines`, `pieces`, `calculations`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | Crear venta y líneas, convertir orden, registrar SALE_ISSUE/OUT y marcar todas las piezas SOLD en una transacción; todo o nada. |
| Anular pieza elegible | `meta`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | Pieza VOIDED sin borrar historial. |
| Conciliar inventario | `pieces`, `inventoryOperations`, `inventoryEntries` readonly | Diagnóstico sin mutaciones. |
| Corregir divergencia | Por definir en protocolo de reparación | Solo después de respaldo y aprobación explícita. |

## 14. Escenarios de prueba obligatorios

Estas pruebas están definidas, no ejecutadas.

| ID | Escenario | Resultado exigido |
|---|---|---|
| INV-T01 | Confirmar cubicación válida | Pieza AVAILABLE, Calculation y RECEIPT/IN atómicos. |
| INV-T02 | Falla al guardar una línea IN | Abortan pieza, cálculo, cabecera y auditoría; no hay éxito. |
| INV-T03 | Crear orden sin reservar | Estado pieza permanece AVAILABLE. |
| INV-T04 | Reservar pieza AVAILABLE | Una operación RESERVE; pieza RESERVED. |
| INV-T05 | Reservar pieza ya RESERVED | Rechazo; sin segunda reserva. |
| INV-T06 | Reservar varias piezas y una no está disponible | Aborta todo el comando. |
| INV-T07 | Liberar reserva de su orden | Pieza AVAILABLE y RELEASE. |
| INV-T08 | Intentar liberar reserva de otra orden | Rechazo. |
| INV-T09 | Confirmar venta de pieza AVAILABLE | Crear Sale/SaleLine, registrar OUT y marcar SOLD en una sola transacción atómica. |
| INV-T10 | Confirmar venta de pieza RESERVED por esa orden | Crear Sale/SaleLine, registrar OUT y marcar SOLD atómicamente; la orden queda convertida. |
| INV-T11 | Confirmar venta de pieza RESERVED por otra orden | Rechazo. |
| INV-T12 | Dos pestañas confirman venta de la misma pieza | Solo una confirma. |
| INV-T13 | Reintentar comando confirmado con mismo fingerprint | Replay; no duplica movimientos. |
| INV-T14 | Mismo commandId con payload diferente | Rechazo. |
| INV-T15 | Anular venta sin retorno físico | Pieza no vuelve a AVAILABLE. |
| INV-T16 | Devolución física verificada | Operación compensatoria y retorno registrado. |
| INV-T17 | Baja lógica de pieza AVAILABLE sin movimientos | VOIDED, historial conservado. |
| INV-T18 | Baja de pieza RESERVED/SOLD | Rechazo. |
| INV-T19 | Cambiar pieces.status directamente | No existe API pública; prueba debe fallar. |
| INV-T20 | Alterar/borrar una línea confirmada | Operación rechazada por capa de dominio; diagnóstico de integridad detecta manipulación. |
| INV-T21 | Proyección status no coincide con ledger | MISMATCH; bloqueo de mutaciones; sin reparación automática. |
| INV-T22 | Falta cabecera para una línea | INCOMPLETE_HISTORY; bloqueo. |
| INV-T23 | Intentar dividir una pieza en fracciones | Rechazo en MVP. |
| INV-T24 | Mismo lote con varias piezas | Cada pieza conserva identidad; no existe saldo de lote paralelo. |
| INV-T25 | Restaurar backup con proyección inconsistente | No habilitar operación; diagnóstico/reparación controlada. |

## 15. Cuestiones abiertas que bloquean aprobación

| ID | Cuestión | Por qué importa |
|---|---|---|
| INV-P01 | Resuelto por COM-PWA-V2-001: orden y venta son entidades separadas; la venta se crea únicamente al confirmar comercialmente la orden. | Requiere que las transacciones de confirmación incluyan `sales` y `saleLines`; el contrato comercial y el RCS deben permanecer alineados. |
| INV-P02 | Definir política exacta de devoluciones, anulaciones pre-despacho y reversión parcial. | Evita reingresar stock sin retorno físico. |
| INV-P03 | Definir secuencia durable por pieza para ordenar movimientos y detectar huecos. | Timestamp/UUID no bastan para reconstrucción. |
| INV-P04 | Definir si lotId es entidad propia o identificador descriptivo externo. | Evita inventario paralelo por lote. |
| INV-P05 | Definir semántica de ADJUSTMENT y compensación de operaciones parciales. | Evita operaciones ambiguas. |
| INV-P06 | Resuelto: una pieza es una unidad indivisible y cada línea de inventario tiene `quantity = 1` en el MVP. | La cardinalidad física y la cantidad discreta quedan fijadas; no se admiten fracciones. |
| INV-P07 | Definir procedimiento de reparación de proyección/ledger. | Una discrepancia no puede resolverse automáticamente. |
| INV-P08 | Cerrar el catálogo de estados de `inventoryOperations.status` y su relación con inmutabilidad/commit. | Evita estados persistidos ambiguos o no alcanzables. |

**INV-P01 está resuelta conceptualmente por COM-PWA-V2-001. INV-P06 queda resuelta por la regla de pieza indivisible del apartado 2. No congelar el esquema físico ni implementar el libro mientras INV-P02 a INV-P05 o INV-P07 a INV-P08 sigan sin resolución.**

## 16. Criterio de aprobación

Podrá proponerse aprobación cuando:
- la separación orden/venta definida en COM-PWA-V2-001 esté reflejada coherentemente en el RCS y en las transacciones de confirmación;
- las transiciones y compensaciones estén cerradas;
- la secuencia por pieza sea durable y verificable;
- el contrato físico del RCS refleje este documento;
- las transacciones sean coherentes con el gestor de idempotencia y concurrencia;
- backup/restauración preserve y valide ledger y proyecciones;
- una auditoría independiente no encuentre contradicciones críticas;
- las pruebas INV-T01 a INV-T25 se ejecuten en prototipo aislado con IndexedDB real.

**Estado: propuesta normativa. No aprobada, no congelada y no implementada.**

## 17. Registro de cambios

| Versión | Fecha | Cambio | Estado |
|---|---|---|---|
| 0.1 | 2026-12-21 | Primer contrato del libro único de inventario y estados de piezas para PWA V2 independiente. | Pendiente de auditoría |
| 0.2 | 2026-12-21 | Resuelve INV-P01 por referencia a COM-PWA-V2-001; la venta confirmada es entidad separada y su salida de inventario debe ser atómica con `Sale` y `SaleLine`. | Pendiente de auditoría |
| 0.3 | 2026-12-21 | Precisa referencias de inventario por tipo y alinea confirmación y matriz transaccional con `Sale`, `SaleLine` y `SalesOrder.CONVERTED`; reconoce INV-P06 como resuelta y explicita INV-P07 como bloqueo. | Pendiente de auditoría |
| 0.4 | 2026-12-21 | Completa la matriz de cancelación/liberación, agrega INV-P08 para el ciclo de vida de operaciones y alinea atomicidad comercial. | Histórico |\n| 0.5 | 2026-12-21 | Incorpora IAM-PWA-V2-001; exige actor individual autenticado y autorización contextual en mutaciones del libro. | Pendiente de auditoría cruzada
