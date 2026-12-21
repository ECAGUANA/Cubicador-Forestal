# Contrato de anulaciones pre-despacho, devoluciones físicas y compensaciones — PWA V2

**Identificador:** RET-PWA-V2-001  
**Versión:** 0.1  
**Estado:** PROPUESTA NORMATIVA INICIAL — pendiente de revisión y aprobación  
**Rama:** `architecture/pwa-v2-independent`  
**Ámbito:** Cubicador Forestal PWA V2 independiente. No aplica al proyecto Android.

---

## 1. Propósito y límites

Este contrato desarrolla el tratamiento operativo de una venta confirmada que se cancela antes de la entrega, de una devolución física posterior a la entrega y de las compensaciones parciales de inventario.

Su objetivo principal es impedir que una pieza vuelva a estar disponible sin evidencia suficiente de que continúa bajo custodia del aserradero o que regresó físicamente.

Este documento complementa:

- `COM-PWA-V2-001` — Contrato de órdenes, ventas y líneas comerciales.
- `INV-PWA-V2-001` — Contrato del libro de inventario y estados de piezas.
- `RCS-PWA-V2-INDEPENDIENTE` — Registro Canónico de Stores.

No sustituye el contrato financiero/contable pendiente ni define facturación fiscal boliviana.

**No autoriza** cambios de código, incorporación de stores, congelación del esquema, migraciones, publicación ni implementación. Toda estructura o campo nuevo indicado aquí es una propuesta que debe contrastarse con el RCS antes de aprobarse.

## 2. Principios obligatorios

1. Una venta confirmada y sus líneas originales no se eliminan ni se sobrescriben.
2. La anulación comercial, la anulación operativa antes del despacho y la devolución física son hechos diferentes.
3. La confirmación de venta genera el movimiento `SALE_ISSUE/OUT` conforme al contrato actual; ese movimiento representa la salida del inventario disponible en el sistema, pero **no constituye por sí solo evidencia de entrega física al cliente**.
4. Una pieza solo puede volver a `AVAILABLE` cuando se demuestre que no llegó a salir físicamente del control del aserradero o que retornó físicamente y fue recibida e inspeccionada.
5. La compensación siempre referencia la operación y la línea originales. Nunca se borra ni modifica el movimiento original.
6. Las compensaciones se hacen por pieza completa. No se admiten devoluciones fraccionarias de una pieza en el MVP.
7. Una venta con varias piezas puede tener una compensación parcial: cada pieza se resuelve individualmente, aunque el comando que procese un conjunto definido debe ser atómico.
8. Una pieza retornada dañada o no comercializable no puede reaparecer como `AVAILABLE`.
9. Ninguna reversión puede compensar más de una vez la misma salida original.
10. Los efectos comerciales/financieros y los efectos físicos del inventario deben quedar relacionados, pero no confundidos.

## 3. Vocabulario y hechos distintos

| Concepto | Qué significa | Qué no demuestra |
|---|---|---|
| Confirmación comercial | La operación se convierte en `Sale`; se crean snapshots y se registra `SALE_ISSUE/OUT`. | No demuestra por sí sola entrega física. |
| Anulación comercial | Se revierte o corrige el efecto comercial/documental de la venta. | No demuestra que la pieza siga en el aserradero ni que haya retornado. |
| Cancelación operativa pre-despacho | Se detiene una venta confirmada antes de que la pieza salga físicamente. | No equivale a devolución de cliente. |
| Despacho/entrega física | La pieza sale de la custodia del aserradero y se entrega o transfiere al cliente/transportista según el procedimiento definido. | No se registra actualmente como entidad/operación independiente en el RCS. |
| Devolución física | La pieza vuelve efectivamente a la custodia del aserradero y se recibe. | No implica que esté en condiciones de volver a venderse. |
| Inspección de retorno | Se verifica identidad, integridad y condición comercial/física de la pieza recibida. | No sustituye la evidencia de recepción física. |
| Compensación de inventario | Movimiento nuevo que corrige el efecto de una operación anterior, con referencia causal. | No elimina ni reescribe la operación original. |

## 4. Estados operativos propuestos para una pieza vendida

Los estados físicos de `pieces` siguen siendo `AVAILABLE`, `RESERVED`, `SOLD` y `VOIDED`. No se introduce un estado nuevo en esta versión.

Para resolver una pieza cuya venta fue confirmada, se distinguen tres situaciones documentales:

- **Venta confirmada, despacho no acreditado:** la pieza permanece `SOLD` en la proyección hasta que se procese una cancelación pre-despacho válida. No se cambia el estado mediante edición directa.
- **Despacho acreditado, sin retorno:** la pieza permanece `SOLD` y no está disponible.
- **Retorno físico recibido:** la pieza permanece no disponible durante la inspección. Solo después de aprobarse su condición puede pasar a `AVAILABLE`; si no es comercializable, pasa a `VOIDED` mediante la operación autorizada.

La ausencia de un comprobante de despacho no prueba automáticamente que no hubo despacho. La cancelación pre-despacho requiere una declaración verificable de custodia y evidencia definida por el procedimiento operativo.

## 5. Caso A — Cancelación de venta confirmada antes del despacho

### 5.1 Condiciones de admisibilidad

Se permite compensar la salida de inventario de una venta antes del despacho únicamente cuando, para cada pieza afectada:

1. La venta y su línea existen y están confirmadas.
2. La pieza corresponde a una línea de esa venta.
3. La salida original `SALE_ISSUE/OUT` está identificada inequívocamente.
4. No existe una compensación previa de esa salida.
5. Se verifica que la pieza no fue entregada, cargada ni transferida fuera de la custodia definida por el procedimiento del aserradero.
6. La pieza está físicamente localizada y su identidad coincide con el registro.
7. Se registra motivo, responsable, fecha y evidencia de la verificación.
8. No existe otra operación posterior incompatible sobre la pieza.

Si no puede demostrarse la custodia física, el comando se rechaza y la pieza permanece no disponible.

### 5.2 Efecto de inventario

La propuesta es registrar una operación nueva:

- Cabecera: `REVERSAL`.
- Modo de compensación propuesto: `PRE_DISPATCH_VOID`.
- Línea: `COMPENSATE`, referenciando el `inventoryEntry` original `OUT`.
- Resultado de la pieza: `AVAILABLE`, solo después de validar la custodia física y la integridad de la pieza.
- Referencia comercial: la venta original (`SALE/saleId`).
- Auditoría: evento específico de cancelación pre-despacho con motivo y evidencia.

La compensación no debe registrarse como `RELEASE`: la pieza ya no está reservada; la salida `OUT` fue confirmada y requiere compensación causal.

### 5.3 Efecto comercial

La venta original y sus líneas permanecen inmutables como evidencia de lo que se confirmó. El hecho de su cancelación debe quedar registrado de forma explícita y consultable.

**Bloqueo de diseño:** el RCS actual no define un ledger comercial de anulaciones ni un campo/entidad aprobado para el estado de reversión comercial de una venta. No se debe fingir que un evento de auditoría aislado resuelve el historial financiero. Antes de implementar el efecto comercial deben definirse, en el contrato financiero/comercial, el registro autoritativo de anulaciones, notas de crédito, impuestos y saldos. No se propone añadir un store en este documento.

## 6. Caso B — Devolución física después del despacho

### 6.1 Condiciones de admisibilidad

Una devolución solo puede procesarse cuando:

1. La venta y la línea original están identificadas.
2. La pieza fue efectivamente recibida de vuelta en la custodia del aserradero.
3. El identificador físico de la pieza coincide con el `pieceId` vendido.
4. Se identifica la salida `SALE_ISSUE/OUT` que se pretende compensar.
5. No existe compensación anterior total de esa salida ni una devolución previa de la misma pieza que agote su condición de unidad indivisible.
6. Se registra fecha, responsable de recepción, motivo, condición observada y evidencia.
7. Se completa la inspección antes de permitir que la pieza vuelva a estar disponible.

### 6.2 Resultado de la inspección

| Resultado | Estado final propuesto | Consecuencia |
|---|---|---|
| Retorno íntegro y comercializable | `AVAILABLE` | Puede volver a reservarse o venderse. |
| Retorno dañado, incompleto o no comercializable | `VOIDED` | Se conserva la pieza y el historial; no puede venderse en MVP. |
| Identidad no verificable o discrepancia física | Sin cambio; caso bloqueado | No se compensa la salida hasta resolver la identidad. |
| Pieza no recibida físicamente | Sin cambio | No existe devolución registrable. |

No se introduce en el MVP una condición intermedia persistente como `QUARANTINED`. Por ello, la inspección y recepción deben completarse como un único procedimiento controlado antes de ejecutar la compensación que cambia la proyección. Si se necesita cuarentena operativa persistente, será una decisión de modelo explícita y no una etiqueta informal.

### 6.3 Efecto de inventario

La propuesta es registrar:

- Cabecera: `REVERSAL`.
- Modo de compensación propuesto: `PHYSICAL_RETURN`.
- Línea: `COMPENSATE`, referenciando el `OUT` original.
- Resultado: `AVAILABLE` o `VOIDED`, según inspección.
- Referencia comercial: `SALE/saleId`.
- Evidencia de recepción e inspección obligatoria.

La devolución de una pieza no revierte automáticamente las demás líneas de la venta.

## 7. Caso C — Devolución parcial de una venta con varias piezas

1. Cada pieza se trata como unidad independiente e indivisible.
2. La devolución de una pieza no altera el estado de las otras piezas de la venta.
3. Una operación de devolución parcial contiene únicamente las piezas efectivamente recibidas e inspeccionadas en ese comando.
4. Cada línea compensatoria referencia su propia línea `OUT` original.
5. La operación se confirma completa o se aborta completa.
6. Una pieza no puede compensarse dos veces.
7. La venta original permanece como evidencia histórica de todas las piezas confirmadas; su estado comercial neto debe resolverse en el contrato financiero/comercial.
8. El sistema debe poder consultar, por pieza, la venta de origen, la salida original, la compensación y el estado actual.

No se debe crear una devolución por el total de la venta cuando solo regresó una parte de las piezas.

## 8. Caso D — Anulación comercial sin retorno físico

Si se anula una factura, se acuerda un descuento posterior, se condona una deuda o se revierte un documento comercial, pero la pieza no regresa físicamente:

- no se registra una entrada de inventario;
- no se registra una compensación que cambie la pieza a `AVAILABLE`;
- la pieza permanece `SOLD` mientras no exista un hecho físico posterior verificable;
- el ajuste comercial se registra por el mecanismo financiero/comercial que se apruebe;
- la auditoría vincula el ajuste comercial con la venta, pero no lo presenta como retorno de inventario.

## 9. Idempotencia, unicidad y secuencia causal

Toda cancelación pre-despacho o devolución debe ser un comando mutante idempotente y transaccional.

Precondiciones técnicas propuestas:

- `commandId` estable y recibo en `commandReceipts`.
- `payloadFingerprint` y versión de canonicalización.
- La transacción incluye `meta`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` y los stores comerciales necesarios para validar las referencias.
- La salida original y su pieza se leen dentro de la transacción.
- Se verifica que la salida original no esté compensada previamente.
- Se asigna secuencia causal durable por pieza conforme al contrato pendiente de INV-P03.
- Se escribe la compensación y la proyección en la misma transacción.
- Se incrementa `meta.runtime.dataGeneration` una vez.
- El éxito solo se informa después de `transaction.oncomplete`.

La unicidad no puede depender de que la interfaz oculte un botón después del primer clic. Debe comprobarse en la transacción y quedar respaldada por una restricción de datos una vez definida la secuencia durable.

## 10. Referencias y datos de evidencia propuestos

La cabecera `inventoryOperations` debe conservar una referencia causal a la operación original y a la venta. Las líneas `inventoryEntries` deben identificar la entrada `OUT` original mediante `sourceEntryId`.

Campos adicionales que se proponen para evaluación —no aprobados ni incorporados todavía al RCS—:

| Campo propuesto | Nivel | Uso |
|---|---|---|
| `compensationMode` | `inventoryOperations` | `PRE_DISPATCH_VOID` o `PHYSICAL_RETURN`. |
| `custodyVerified` | operación/línea | Declaración explícita de custodia verificada en cancelación pre-despacho. |
| `physicalEvidenceRefs` | operación/línea | Referencias a evidencia documental/fotográfica disponible. |
| `inspectionResult` | operación/línea | `RESELLABLE`, `NOT_RESELLABLE` o `IDENTITY_UNVERIFIED`. |
| `inspectionReason` | operación/línea | Motivo de la clasificación. |
| `receivedBy` | operación/línea | Identificador del responsable de recepción. |
| `sourceEntryId` | línea | Referencia obligatoria a la salida `OUT` compensada. |

No se define aquí almacenamiento binario de fotografías ni se autoriza guardar archivos dentro de IndexedDB. Las referencias de evidencia deberán alinearse con el contrato de backup y archivos.

## 11. Referencias obligatorias por tipo de operación

Propuesta inicial para completar INV-P05 e INV-P12:

| Tipo de operación | Referencia obligatoria propuesta | Regla |
|---|---|---|
| `RECEIPT` | Referencia a la confirmación de cubicación/pieza | Identifica el origen de la pieza. |
| `RESERVE` | `ORDER/orderId` | Identifica la orden propietaria de la reserva. |
| `RELEASE` | `ORDER/orderId` | Identifica la reserva liberada. |
| `SALE_ISSUE` | `SALE/saleId` | Identifica la venta que origina la salida. |
| `REVERSAL` | `SALE/saleId` y `reversesOperationId` | Identifica la venta y la operación original compensada. |
| `VOID` | Referencia a la pieza y autorización/motivo | Identifica la baja lógica autorizada. |
| `ADJUSTMENT` | Referencia a incidencia/acta de ajuste | No puede usarse como cajón de sastre para devolver piezas. |

La forma exacta de representar referencias a cubicación, incidencia y autorización queda pendiente de cerrar en el RCS y el contrato de auditoría.

## 12. Transacciones mínimas propuestas

| Comando | Stores mínimos | Efecto |
|---|---|---|
| Cancelar venta confirmada antes del despacho | `meta`, `sales`, `saleLines`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | Compensación de cada OUT afectado, disponibilidad solo con custodia verificada y registro auditable del hecho comercial. |
| Registrar devolución física comercializable | Mismos stores | Compensación del OUT, pieza AVAILABLE y evidencia de recepción/inspección atómicas. |
| Registrar devolución física no comercializable | Mismos stores | Compensación del OUT, pieza VOIDED y evidencia de recepción/inspección atómicas. |
| Consultar devoluciones/compensaciones | `sales`, `saleLines`, `inventoryOperations`, `inventoryEntries`, `auditEvents` | Reconstrucción por referencias; sin mutación. |

Estas matrices son lógicas. La transacción física final debe ajustarse a los campos e índices que se aprueben en el RCS. Si la anulación comercial necesita un registro financiero adicional, el contrato correspondiente deberá identificar sus stores antes de implementar.

## 13. Errores de dominio propuestos

| Código | Significado |
|---|---|
| `SALE_NOT_FOUND` | La venta no existe. |
| `SALE_LINE_NOT_FOUND` | La línea de venta no existe. |
| `SOURCE_ISSUE_NOT_FOUND` | No existe la salida original que se pretende compensar. |
| `SOURCE_ISSUE_ALREADY_COMPENSATED` | La salida ya fue compensada total o parcialmente de forma incompatible. |
| `PRE_DISPATCH_CUSTODY_NOT_VERIFIED` | No se acreditó que la pieza siga bajo custodia. |
| `PHYSICAL_RETURN_NOT_RECEIVED` | La pieza no fue recibida físicamente. |
| `RETURN_IDENTITY_UNVERIFIED` | No se pudo verificar la identidad de la pieza. |
| `RETURN_INSPECTION_REQUIRED` | Falta inspección antes de decidir disponibilidad. |
| `RETURN_NOT_RESELLABLE` | La pieza retornó, pero no puede volver a existencias comerciales disponibles. |
| `COMPENSATION_ALREADY_EXISTS` | Ya existe compensación incompatible para la salida/pieza. |
| `INVENTORY_LEDGER_MISMATCH` | El ledger y la proyección no coinciden. |
| `INVALID_INVENTORY_TRANSITION` | La transición solicitada no está permitida. |
| `IDEMPOTENCY_KEY_REUSE_CONFLICT` | El commandId se reutilizó con otro payload. |
| `PERSISTENCE_UNAVAILABLE` | IndexedDB no confirmó la transacción. |

## 14. Escenarios de prueba obligatorios

Pruebas requeridas; **no ejecutadas**.

| ID | Escenario | Resultado exigido |
|---|---|---|
| RET-T01 | Cancelar venta antes del despacho con pieza localizada y custodia verificada | REVERSAL/COMPENSATE; pieza AVAILABLE; evidencia y auditoría presentes. |
| RET-T02 | Cancelar antes del despacho sin poder localizar la pieza | Rechazo; pieza permanece no disponible. |
| RET-T03 | Intentar cancelación pre-despacho después de entrega acreditada | Rechazo. |
| RET-T04 | Devolución física íntegra y comercializable | Compensación del OUT; pieza AVAILABLE. |
| RET-T05 | Devolución física dañada/no comercializable | Compensación del OUT; pieza VOIDED, nunca AVAILABLE. |
| RET-T06 | Registrar devolución sin recepción física | Rechazo; no se crea movimiento. |
| RET-T07 | Identidad de pieza retornada no verificable | Rechazo; no se compensa la salida. |
| RET-T08 | Venta de cinco piezas; retorna una | Solo esa pieza se compensa; las otras cuatro permanecen SOLD. |
| RET-T09 | Reintentar la misma devolución con el mismo commandId | Replay; no duplica compensación. |
| RET-T10 | Intentar compensar dos veces la misma salida | Rechazo de la segunda compensación. |
| RET-T11 | Fallo al guardar auditoría o recibo | Abortan compensación y proyección; no hay éxito parcial. |
| RET-T12 | Anulación comercial sin retorno físico | No hay entrada ni cambio a AVAILABLE. |
| RET-T13 | Dos pestañas procesan simultáneamente el retorno de la misma pieza | Solo una compensación confirma. |
| RET-T14 | Falta referencia a la salida original | Rechazo. |
| RET-T15 | Proyección no coincide con ledger antes de devolver | Bloqueo; no se repara silenciosamente. |
| RET-T16 | Devolución parcial de una pieza física | Rechazo en MVP; la pieza es indivisible. |
| RET-T17 | Devolución de una pieza previamente compensada | Rechazo por compensación ya consumada. |
| RET-T18 | Restauración de backup con compensación sin referencia original | Instalación no operativa hasta diagnóstico. |

## 15. Decisiones que requieren confirmación antes de cerrar RET-PWA-V2-001

Este borrador adopta propuestas conservadoras para evitar disponibilidad falsa. Los siguientes puntos no se consideran aprobados:

1. **Punto de despacho:** definir el evento físico exacto que determina que la pieza dejó la custodia del aserradero (salida de portón, carga en transporte, firma de entrega u otro control).
2. **Custodia pre-despacho:** definir quién puede verificarla y qué evidencia mínima se exige.
3. **Inspección de retorno:** definir responsable, criterios objetivos de comercializable/no comercializable y evidencia mínima.
4. **Pieza dañada:** decidir si `VOIDED` es suficiente para el MVP o si se necesita una condición persistente de cuarentena/reparación. No se debe agregar estado sin necesidad operativa demostrada.
5. **Anulación comercial:** definir el registro autoritativo del efecto comercial/financiero sin mutar ni borrar la venta original. El RCS actual no lo resuelve.
6. **Devoluciones múltiples:** confirmar si una misma pieza puede retornar más de una vez después de una reventa. El modelo actual permite historial de ventas, pero la cadena de compensaciones debe especificarse para cada ciclo.
7. **Evidencias:** definir si se almacenan como metadatos/referencias o si habrá un repositorio de archivos separado, y cómo se respaldan.
8. **Autorización:** definir si toda anulación/devolución requiere rol y aprobación adicional, dado que el esquema de roles y permisos PWA debe ser consistente con la instalación independiente.

## 16. Relación con los bloqueantes de auditoría

| Bloqueante | Tratamiento en este borrador | Estado |
|---|---|---|
| BL-01 / INV-P02 / COM-P03 | Distingue cancelación pre-despacho, devolución física, anulación comercial y compensación parcial por pieza. | Propuesta; requiere decisiones §15. |
| BL-03 / INV-P05 | Propone REVERSAL/COMPENSATE con referencia obligatoria al OUT original y separa ADJUSTMENT. | Parcial; falta cerrar toda la semántica de ADJUSTMENT y VOID. |
| BL-12 | Propone referencias obligatorias por tipo. | Parcial; referencias de RECEIPT, ADJUSTMENT y VOID necesitan contrato de RCS. |

No resuelve BL-02 (secuencia durable), BL-04 (estados de operación), BL-05 (lotes), BL-06 (reparación de proyección), BL-07 (finanzas), BL-08 (edición de precios), BL-09 (cliente/snapshots), BL-10 (canonicalización/retención) ni BL-11 (recoveryEpoch).

## 17. Criterio de aprobación

Este contrato podrá proponerse para aprobación cuando:

- se resuelvan las decisiones del apartado 15;
- `REVERSAL` y `COMPENSATE` tengan semántica inequívoca en INV y RCS;
- se defina cómo se impide compensar más de una vez la misma salida;
- se cierre el registro autoritativo de anulaciones comerciales/financieras;
- los campos e índices propuestos se integren al RCS sin crear un segundo libro de inventario;
- las transacciones se alineen con idempotencia, concurrencia, auditoría y backup/restauración;
- una auditoría cruzada posterior no encuentre contradicciones críticas;
- los escenarios RET-T01 a RET-T18 se ejecuten en un prototipo aislado con IndexedDB real.

**Estado actual: propuesta inicial. No aprobada, no congelada y no implementada.**

## 18. Registro de cambios

| Versión | Fecha | Cambio | Estado |
|---|---|---|---|
| 0.1 | 2026-12-21 | Borrador inicial de cancelación pre-despacho, devolución física y compensaciones parciales por pieza. | Pendiente de revisión |
