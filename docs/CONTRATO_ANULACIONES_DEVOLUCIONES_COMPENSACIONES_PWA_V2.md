# Contrato de cancelaciones de venta, devoluciones y compensaciones — PWA V2

**Identificador:** RET-PWA-V2-001  
**Versión:** 0.3  
**Estado:** PROPUESTA NORMATIVA — incorpora decisión sobre transferencia de custodia; pendiente de revisión y aprobación  
**Rama:** `architecture/pwa-v2-independent`  
**Ámbito:** Cubicador Forestal PWA V2 independiente. No aplica al proyecto Android.

---

## 1. Propósito y límites

Este contrato desarrolla el tratamiento operativo de una venta confirmada que se cancela, de una devolución física posterior a la transferencia de custodia y de las compensaciones parciales de inventario.

Su objetivo principal es impedir que una pieza vuelva a estar disponible sin evidencia suficiente de que continúa bajo custodia del aserradero o que regresó físicamente.

Este documento complementa:

- `COM-PWA-V2-001` — Contrato de órdenes, ventas y líneas comerciales.
- `INV-PWA-V2-001` — Contrato del libro de inventario y estados de piezas.
- `RCS-PWA-V2-INDEPENDIENTE` — Registro Canónico de Stores.\n- `IAM-PWA-V2-001` — Contrato de identidad, autenticación y autorización.

No sustituye el contrato financiero/contable pendiente ni define facturación fiscal boliviana.

**No autoriza** cambios de código, incorporación de stores, congelación del esquema, migraciones, publicación ni implementación. Toda estructura o campo nuevo indicado aquí es una propuesta que debe contrastarse con el RCS antes de aprobarse.

## 2. Principios obligatorios

1. Una venta confirmada y sus líneas originales no se eliminan ni se sobrescriben.
2. La anulación comercial, la cancelación de una venta confirmada con reingreso de la pieza y la devolución física son hechos diferentes.
3. La confirmación de venta es el momento en que la pieza deja oficialmente la custodia del aserradero. La transacción crea `SALE_ISSUE/OUT`, que representa la transferencia de custodia al comprador. La carga, el transporte y la salida física del predio son actos logísticos posteriores y no retrasan ni sustituyen ese momento de transferencia.
4. Una pieza cuya venta fue confirmada solo puede volver a `AVAILABLE` cuando la custodia haya sido restituida efectivamente al aserradero, la pieza esté físicamente localizada y haya sido recibida e inspeccionada. Que la pieza todavía se encuentre dentro del predio después de confirmar la venta no significa que siga bajo custodia del aserradero.
5. La compensación siempre referencia la operación y la línea originales. Nunca se borra ni modifica el movimiento original.
6. Las compensaciones se hacen por pieza completa. No se admiten devoluciones fraccionarias de una pieza en el MVP.
7. Una venta con varias piezas puede tener una compensación parcial: cada pieza se resuelve individualmente, aunque el comando que procese un conjunto definido debe ser atómico.
8. Una pieza retornada dañada o no comercializable no puede reaparecer como `AVAILABLE`.
9. Ninguna reversión puede compensar más de una vez la misma salida original.
10. Los efectos comerciales/financieros y los efectos físicos del inventario deben quedar relacionados, pero no confundidos.

## 3. Vocabulario y hechos distintos

| Concepto | Qué significa | Qué no demuestra |
|---|---|---|
| Confirmación comercial | La operación se convierte en `Sale`; se crean snapshots y se registra `SALE_ISSUE/OUT`. En ese instante la custodia se transfiere oficialmente al comprador. | No demuestra que la pieza ya haya sido cargada o haya salido físicamente del predio. |
| Anulación comercial | Se revierte o corrige el efecto comercial/documental de la venta. | No demuestra que la pieza siga en el aserradero ni que haya retornado. |
| Cancelación de venta confirmada con reingreso | Se resuelve/cancela una venta ya confirmada y la custodia de la pieza se restituye al aserradero mediante verificación y registro. | No borra la venta ni equivale a una simple cancelación de orden. |
| Movimiento logístico | Carga, transporte o salida física del predio después de la transferencia de custodia. | No determina el momento en que se transfirió oficialmente la custodia: eso ya ocurrió al confirmar la venta. |
| Devolución física | La pieza vuelve efectivamente a la custodia del aserradero y se recibe. | No implica que esté en condiciones de volver a venderse. |
| Inspección de retorno | Se verifica identidad, integridad y condición comercial/física de la pieza recibida. | No sustituye la evidencia de recepción física. |
| Compensación de inventario | Movimiento nuevo que corrige el efecto de una operación anterior, con referencia causal. | No elimina ni reescribe la operación original. |

## 4. Estados operativos propuestos para una pieza vendida

Los estados físicos de `pieces` siguen siendo `AVAILABLE`, `RESERVED`, `SOLD` y `VOIDED`. No se introduce un estado nuevo en esta versión.

Para resolver una pieza cuya venta fue confirmada, se distinguen tres situaciones documentales:

- **Venta confirmada, pieza todavía dentro del predio:** la pieza ya está `SOLD` y bajo custodia del comprador. Su ubicación física dentro del predio no la hace disponible ni autoriza revertir el movimiento. Si se cancela la operación, debe documentarse la restitución efectiva de custodia y procesarse un reingreso compensatorio.
- **Pieza retirada del predio, sin retorno:** la pieza permanece `SOLD` y no está disponible.
- **Retorno físico recibido:** la pieza permanece no disponible durante la inspección. Solo después de aprobarse su condición puede pasar a `AVAILABLE`; si no es comercializable, pasa a `VOIDED` mediante la operación autorizada.

La ubicación física dentro del predio y la transferencia de custodia son dimensiones distintas. La confirmación de venta prevalece como instante oficial de transferencia, aunque la carga o salida logística ocurra después.

## 5. Caso A — Cancelación de venta confirmada con restitución de custodia antes de la salida logística

### 5.1 Condiciones de admisibilidad

Se permite compensar la salida de inventario de una venta confirmada cuando, para cada pieza afectada, se documente la cancelación de la operación y la restitución efectiva de la custodia al aserradero. Si la pieza todavía no fue retirada del predio, eso no basta por sí solo: debe verificarse su identidad, ubicación, integridad y aceptación expresa de la restitución de custodia. Se requiere además que:

1. La venta y su línea existen y están confirmadas.
2. La pieza corresponde a una línea de esa venta.
3. La salida original `SALE_ISSUE/OUT` está identificada inequívocamente.
4. No existe una compensación previa de esa salida.
5. Se verifica que el comprador o su representante restituyó la custodia de la pieza al aserradero. La pieza puede no haber sido cargada ni retirada del predio, pero esa circunstancia no reemplaza el acto de restitución.
6. La pieza está físicamente localizada y su identidad coincide con el registro.
7. Se registra motivo, responsable, fecha y evidencia de la verificación.
8. No existe otra operación posterior incompatible sobre la pieza.

Si no puede demostrarse la custodia física, el comando se rechaza y la pieza permanece no disponible.

### 5.2 Efecto de inventario

La propuesta es registrar una operación nueva:

- Cabecera: `REVERSAL`.
- Modo de compensación propuesto: `SALE_CANCELLATION_REENTRY`.
- Línea: `COMPENSATE`, referenciando el `inventoryEntry` original `OUT`.
- Resultado de la pieza: `AVAILABLE`, solo después de validar la restitución de custodia, ubicación física e integridad de la pieza.
- Referencia comercial: la venta original (`SALE/saleId`).
- Auditoría: evento específico de cancelación de venta y restitución de custodia con motivo, responsables y evidencia.

La compensación no debe registrarse como `RELEASE`: la pieza ya no está reservada; la salida `OUT` fue confirmada y requiere compensación causal.

### 5.3 Efecto comercial

La venta original y sus líneas permanecen inmutables como evidencia de lo que se confirmó. El hecho de su cancelación debe quedar registrado de forma explícita y consultable.

**Bloqueo de diseño:** el RCS actual no define un ledger comercial de anulaciones ni un campo/entidad aprobado para el estado de reversión comercial de una venta. No se debe fingir que un evento de auditoría aislado resuelve el historial financiero. Antes de implementar el efecto comercial deben definirse, en el contrato financiero/comercial, el registro autoritativo de anulaciones, notas de crédito, impuestos y saldos. No se propone añadir un store en este documento.

## 6. Caso B — Devolución física después de la transferencia de custodia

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

Toda cancelación de venta con restitución de custodia o devolución debe ser un comando mutante idempotente y transaccional.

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
| `compensationMode` | `inventoryOperations` | `SALE_CANCELLATION_REENTRY` o `PHYSICAL_RETURN`. |
| `custodyRestitutionVerified` | operación/línea | Declaración explícita de restitución de custodia al aserradero tras cancelar una venta confirmada. |
| `physicalEvidenceRefs` | operación/línea | Referencias a evidencia documental/fotográfica disponible. |
| `inspectionResult` | operación/línea | `RESELLABLE`, `NOT_RESELLABLE` o `IDENTITY_UNVERIFIED`. |
| `inspectionReason` | operación/línea | Motivo de la clasificación. |
| `receivedBy` | operación/línea | Identificador del responsable de recepción. |
| `sourceEntryId` | línea | Referencia obligatoria a la salida `OUT` compensada. |

No se define aquí almacenamiento binario de fotografías ni se autoriza guardar archivos dentro de IndexedDB. Las referencias de evidencia deberán alinearse con el contrato de backup y archivos.


### 10.1 Separación de responsabilidades y autorización

La recepción y verificación de la restitución de custodia después de una venta confirmada debe realizarla un responsable autorizado distinto de la persona que confirmó esa venta. La separación de funciones es el control obligatorio por defecto: quien confirmó la operación no puede aprobar por sí solo el reingreso de la misma pieza.

Capacidades funcionales mínimas propuestas —no equivalen todavía a roles técnicos implementados—:

| Capacidad | Permiso mínimo | Restricción |
|---|---|---|
| Confirmar venta | Ejecutar la confirmación comercial y transferir la custodia al comprador. | No puede aprobar por sí sola la restitución de custodia de esa misma venta. |
| Recibir y verificar restitución | Identificar físicamente la pieza, constatar su ubicación/recepción, documentar la restitución de custodia y registrar la inspección. | Debe corresponder a una identidad distinta de quien confirmó la venta. |
| Autorizar excepción de separación | Aprobar un control compensatorio cuando la dotación de personal impida que una segunda persona realice la recepción/verificación. | Debe ser una identidad distinta de quien confirmó la venta y dejar autorización trazable antes del reingreso. |

**Excepción por falta de personal:** si no existe otra persona disponible para recibir y verificar, no se permite omitir silenciosamente el control ni que el mismo usuario se autoapruebe. Antes de cambiar la pieza a `AVAILABLE`, debe existir una autorización independiente y trazable de la excepción, acompañada de evidencia reforzada de identidad, ubicación, condición y restitución de custodia. La autorización debe provenir de otra identidad con capacidad suficiente. Si no puede obtenerse esa autorización independiente, la pieza permanece no disponible.

El registro de auditoría debe conservar, como mínimo, el actorUserId autenticado de quien confirmó la venta, el de quien recibió/verificó la restitución, y —si se usa la excepción— el de quien la autorizó, además del motivo, fecha, installationId y referencias de evidencia. No basta con guardar nombres escritos libremente. La validación de identidad y permisos se rige por IAM-PWA-V2-001 y debe ejecutarse en el comando/transacción.

La separación se aplica tanto a la cancelación de venta confirmada con reingreso como a la devolución física posterior a la transferencia de custodia. La inspección debe quedar documentada antes de determinar `AVAILABLE` o `VOIDED`.

La asignación de estas capacidades a permisos atómicos y perfiles se rige por IAM-PWA-V2-001. Los índices/campos de persistencia quedan pendientes de alineación con el RCS. Este apartado no autoriza crear stores ni campos en código.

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
| Cancelar venta confirmada y restituir custodia antes de la salida logística | `meta`, `sales`, `saleLines`, `pieces`, `inventoryOperations`, `inventoryEntries`, `auditEvents`, `commandReceipts` | Compensación de cada OUT afectado, disponibilidad solo tras restitución de custodia verificada y registro auditable del hecho comercial. |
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
| `CUSTODY_RESTITUTION_NOT_VERIFIED` | No se acreditó la restitución de custodia al aserradero. |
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
| RET-T01 | Cancelar venta confirmada, pieza aún dentro del predio y restitución de custodia verificada | REVERSAL/COMPENSATE; pieza AVAILABLE; evidencia y auditoría presentes. |
| RET-T02 | Cancelar venta sin localizar la pieza o sin acreditar restitución de custodia | Rechazo; pieza permanece SOLD. |
| RET-T03 | Intentar tratar como cancelación pre-salida una venta cuya custodia no fue restituida | Rechazo. |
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
| RET-T19 | La misma persona confirma la venta e intenta recibir/verificar su restitución | Rechazo; se exige una identidad distinta. |
| RET-T20 | La restitución la verifica una persona distinta de quien confirmó la venta | Se admite si se cumplen las demás evidencias y validaciones. |
| RET-T21 | No hay personal disponible para separar recepción/verificación | No se reingresa hasta contar con autorización independiente de excepción y evidencia reforzada. |
| RET-T22 | El mismo usuario intenta autoaprobar la excepción | Rechazo; la autorización debe proceder de otra identidad. |
| RET-T23 | No existe autorización independiente ni evidencia suficiente en la excepción | Rechazo; la pieza permanece no disponible. |

## 15. Decisiones que requieren confirmación antes de cerrar RET-PWA-V2-001

Este borrador adopta propuestas conservadoras para evitar disponibilidad falsa. Los siguientes puntos no se consideran aprobados:

1. **Constancia de transferencia de custodia:** definir qué evidencia mínima registra la confirmación de venta y la aceptación del comprador. La regla de negocio ya está decidida: la custodia se transfiere al confirmar la venta. La carga/salida física es logística posterior.
2. **Evidencia de restitución de custodia:** definir el conjunto mínimo de evidencias y criterios verificables, incluso cuando la pieza nunca salió físicamente del predio. La recepción/verificación por una persona distinta de quien confirmó la venta es una regla aprobada; la excepción exige autorización independiente y trazable conforme al §10.1.
3. **Inspección de retorno:** definir criterios objetivos de comercializable/no comercializable y evidencia mínima. La recepción/verificación debe quedar asignada a la capacidad descrita en §10.1.
4. **Pieza dañada:** decidir si `VOIDED` es suficiente para el MVP o si se necesita una condición persistente de cuarentena/reparación. No se debe agregar estado sin necesidad operativa demostrada.
5. **Anulación comercial:** definir el registro autoritativo del efecto comercial/financiero sin mutar ni borrar la venta original. El RCS actual no lo resuelve.
6. **Devoluciones múltiples:** confirmar si una misma pieza puede retornar más de una vez después de una reventa. El modelo actual permite historial de ventas, pero la cadena de compensaciones debe especificarse para cada ciclo.
7. **Evidencias:** definir si se almacenan como metadatos/referencias o si habrá un repositorio de archivos separado, y cómo se respaldan.
8. **Mapeo de permisos:** asignar las capacidades de §10.1 a los roles concretos del contrato de identidad/autorización PWA y definir sus controles de persistencia. La separación de responsabilidades y la autorización independiente de excepción quedan decididas; su implementación técnica sigue pendiente.

## 16. Relación con los bloqueantes de auditoría

| Bloqueante | Tratamiento en este borrador | Estado |
|---|---|---|
| BL-01 / INV-P02 / COM-P03 | Distingue cancelación de venta con restitución de custodia, devolución física, anulación comercial y compensación parcial por pieza. | Propuesta; requiere decisiones §15. |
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
- los escenarios RET-T01 a RET-T23 se ejecuten en un prototipo aislado con IndexedDB real.

**Estado actual: propuesta inicial. No aprobada, no congelada y no implementada.**

## 18. Registro de cambios

| Versión | Fecha | Cambio | Estado |
|---|---|---|---|
| 0.1 | 2026-12-21 | Borrador inicial de cancelación pre-despacho, devolución física y compensaciones parciales por pieza. | Histórico |
| 0.2 | 2026-12-21 | Define que la custodia se transfiere al comprador al confirmar la venta; la carga/salida del predio es logística posterior. Sustituye la noción de cancelación pre-despacho por cancelación con restitución de custodia y reingreso compensatorio. | Histórico |
| 0.3 | 2026-12-21 | Incorpora separación obligatoria de responsabilidades para recibir/verificar la restitución de custodia, excepción con autorización independiente y evidencia reforzada, capacidades funcionales mínimas y pruebas RET-T19 a RET-T23. Repara el salto de línea literal del registro de cambios. | Histórico |\n| 0.4 | 2026-12-21 | Vincula IAM-PWA-V2-001; exige atribución mediante actorUserId autenticado e instalación, y autorización dentro del comando/transacción para restituciones y devoluciones. | Pendiente de auditoría cruzada
