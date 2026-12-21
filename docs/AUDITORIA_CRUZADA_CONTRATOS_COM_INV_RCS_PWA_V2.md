# Auditoría cruzada — Contratos comerciales e inventario PWA V2

**Identificador:** AUD-COM-INV-RCS-PWA-V2-001  
**Versión:** 0.1  
**Fecha:** 2026-12-21  
**Estado:** AUDITORÍA DOCUMENTAL COMPLETADA — NO APTO PARA APROBACIÓN TÉCNICA NI IMPLEMENTACIÓN  
**Rama:** `architecture/pwa-v2-independent`  
**Alcance:** PWA V2 independiente. No aplica al proyecto Android.

---

## 1. Dictamen ejecutivo

Se realizó una revisión cruzada de los contratos de órdenes/ventas, inventario y Registro Canónico de Stores, contrastándolos con la arquitectura funcional, el modelo de datos heredado, los gestores de IndexedDB, transacciones/idempotencia y concurrencia multi-pestaña.

**Resultado:** la separación conceptual entre orden y venta ya está reflejada coherentemente en los tres documentos principales y se corrigieron varias discrepancias de sus matrices transaccionales y estructuras de stores. La propuesta actual contempla 13 stores y una confirmación comercial atómica que crea la venta, sus líneas, la salida del inventario y la conversión de la orden.

Sin embargo, la arquitectura **todavía no está lista para aprobación técnica**. Permanecen decisiones que afectan directamente la interpretación del historial físico, las devoluciones, las compensaciones, el orden causal de movimientos, la restauración y los importes comerciales. No debe congelarse `schemaVersion 1` ni iniciarse implementación hasta resolverlas y probar las garantías de IndexedDB real.

Esta auditoría es documental. No ejecuta código, pruebas de navegador, transacciones IndexedDB ni pruebas concurrentes reales.

## 2. Documentos revisados

| Documento | Versión/alcance revisado |
|---|---|
| `CONTRATO_ORDENES_VENTAS_PWA_V2.md` | COM-PWA-V2-001, v0.4 |
| `CONTRATO_LIBRO_INVENTARIO_ESTADOS_PIEZAS_PWA_V2.md` | INV-PWA-V2-001, v0.4 |
| `REGISTRO_CANONICO_STORES_PWA_V2_INDEPENDIENTE.md` | RCS-PWA-V2-INDEPENDIENTE, v0.5 |
| `ARQUITECTURA_FUNCIONAL_PWA_V2.md` | v0.2, alineada con instalación independiente |
| `MODELO_DATOS_Y_MIGRACION_PWA_V2.md` | Referencia histórica de dominio; no esquema físico |
| `MATRIZ_APLICABILIDAD_DOCUMENTAL_PWA_V2.md` | v0.4 |
| `DISENO_TECNICO_GESTOR_INDEXEDDB_PWA_V2.md` | Esquema actualizado a RCS independiente |
| `DISENO_TECNICO_GESTOR_TRANSACCIONES_IDEMPOTENCIA_PWA_V2.md` | Matriz de comandos actualizada |
| `DISENO_TECNICO_GESTOR_CONCURRENCIA_MULTIPestana_PWA_V2.md` | Alineación de venta y mantenimiento; A3/migración marcados no aplicables |

## 3. Hallazgos corregidos durante la auditoría

| ID | Hallazgo | Corrección documental | Estado |
|---|---|---|---|
| CR-01 | El RCS anterior trataba `SalesOrder.CONFIRMED` como venta y no contemplaba entidad comercial separada. | Se incorporaron `sales` y `saleLines`; la venta nace solo al confirmar comercialmente. | CORREGIDO |
| CR-02 | El estado terminal de orden convertida no estaba cerrado. | Se estableció `SalesOrder.CONVERTED`; la entidad `Sale` conserva identidad propia. | CORREGIDO |
| CR-03 | El contrato de inventario decía «confirmar orden/venta» sin distinguir las entidades. | La confirmación crea `Sale`/`SaleLine`, convierte la orden y registra `SALE_ISSUE/OUT` en la misma transacción. | CORREGIDO |
| CR-04 | La salida de inventario no identificaba inequívocamente el objeto comercial propietario. | `SALE_ISSUE` referencia `referenceType = SALE` y `referenceId = saleId`; `RESERVE`/`RELEASE` referencian la orden. | CORREGIDO |
| CR-05 | Las matrices omitían stores necesarios para validar órdenes y confirmar ventas. | Se alinearon creación de orden, cancelación de orden reservada y confirmación de venta en COM, INV, RCS y gestor de transacciones. | CORREGIDO |
| CR-06 | No existía una transacción explícita para cancelar una orden reservada. | Se incorporó liberación total de reservas propias y cancelación atómicas. | CORREGIDO |
| CR-07 | La conciliación de inventario utilizaba `reservedByOrderId`, pero el RCS no declaraba ese campo. | Se incorporó como parte de la proyección de `pieces`, obligatorio cuando el estado es `RESERVED`. | CORREGIDO |
| CR-08 | El modelo de pieza indivisible coexistía con una cantidad de inventario sin definición. | El RCS fija `quantity = 1` por pieza/entrada en el MVP. | CORREGIDO |
| CR-09 | Los campos del recibo idempotente diferían entre RCS y gestor de transacciones. | Se alinearon `commandVersion`, `payloadFingerprint`, `canonicalizationVersion`, `status`, `resultType`, `resultId` y `resultSnapshot`. | CORREGIDO DOCUMENTALMENTE |
| CR-10 | El estado de mantenimiento y su estructura diferían entre RCS y concurrencia. | Se armonizaron los estados `IDLE`, `ACTIVE`, `RECOVERY_REQUIRED` y los campos del registro singleton. | CORREGIDO DOCUMENTALMENTE |
| CR-11 | El gestor IndexedDB conservaba stores heredados (`state`, `buyers`, migración y legado) como si fueran parte del nuevo esquema. | Se reemplazó su tabla física por los 13 stores del RCS independiente. | CORREGIDO DOCUMENTALMENTE |
| CR-12 | La arquitectura funcional agrupaba orden/venta y mantenía supuestos de migración histórica. | Se actualizó el flujo funcional y se explicitó el arranque vacío, sin migración comercial V1. | CORREGIDO |
| CR-13 | El modelo de datos heredado podía confundirse con la autoridad física y comercial actual. | Se añadió una nota que lo limita a referencia histórica; COM y RCS independientes prevalecen. | CORREGIDO |
| CR-14 | El campo de generación se nombraba de forma distinta entre contratos. | Se normalizó la referencia a `meta.runtime.dataGeneration`. | CORREGIDO |
| CR-15 | La matriz de aplicabilidad no incluía los nuevos contratos comerciales y de inventario. | Se incorporaron COM, INV y RCS independiente con su estado de propuesta. | CORREGIDO |

**Importante:** «Corregido documentalmente» significa que los documentos ahora expresan el mismo contrato. No demuestra que la implementación o las restricciones de IndexedDB funcionen; eso requiere pruebas reales.

## 4. Modelo físico resultante

El RCS independiente v0.5 propone **13 stores**:

1. `meta`
2. `species`
3. `clients`
4. `pieces`
5. `calculations`
6. `inventoryOperations`
7. `inventoryEntries`
8. `salesOrders`
9. `salesOrderLines`
10. `sales`
11. `saleLines`
12. `auditEvents`
13. `commandReceipts`

La decisión de no crear stores separados de movimientos de pieza o lote se mantiene: el libro físico autoritativo es `inventoryOperations` + `inventoryEntries`.

### 4.1 Restricciones únicas propuestas

- `salesOrders`: una orden puede producir como máximo una venta; `sales.byOrder` es único.
- `salesOrderLines`: una pieza aparece como máximo una vez dentro de una misma orden; índice compuesto único `[orderId, pieceId]`.
- `saleLines`: una línea de orden puede convertirse como máximo en una línea de venta; `sourceOrderLineId` único.
- La exclusividad de una pieza entre ventas confirmadas se vuelve a validar dentro de la transacción usando el estado de inventario y el ledger. No se usa un índice único global por `pieceId`, porque el modelo debe poder conservar ventas históricas y, si se aprueba una devolución y reventa, más de una relación histórica de venta para la misma pieza.

Estas restricciones son una propuesta de esquema. Deben probarse en IndexedDB real, incluidas las carreras entre pestañas.

## 5. Contrato de confirmación comercial verificado documentalmente

El comando `Confirmar venta` debe incluir, como mínimo:

- `meta`;
- `clients`;
- `salesOrders`;
- `salesOrderLines`;
- `sales`;
- `saleLines`;
- `pieces`;
- `calculations`;
- `inventoryOperations`;
- `inventoryEntries`;
- `auditEvents`;
- `commandReceipts`.

Secuencia lógica exigida dentro de una sola transacción:

1. Validar estado operativo y mantenimiento.
2. Resolver idempotencia.
3. Leer orden, cliente, líneas, piezas y cálculos actuales.
4. Validar precios, referencias, disponibilidad, reservas y coherencia del ledger.
5. Crear `Sale` y sus `SaleLine`.
6. Crear `SALE_ISSUE` con una línea `OUT` por pieza, referenciando el `saleId`.
7. Actualizar las proyecciones de pieza a `SOLD` y limpiar la reserva vigente cuando corresponda.
8. Cambiar la orden a `CONVERTED`.
9. Escribir auditoría y recibo idempotente.
10. Incrementar `meta.runtime.dataGeneration` una vez.
11. Informar éxito solo después de completar la transacción IndexedDB.

Cualquier fallo debe abortar todos los efectos. No puede existir venta sin salida, salida sin venta, ni orden convertida parcialmente.

## 6. Hallazgos abiertos que bloquean aprobación

### 6.1 Bloqueantes críticos

| ID | Cuestión | Documento/ID | Riesgo si se deja abierta |
|---|---|---|---|
| BL-01 | Devoluciones físicas, anulaciones pre-despacho y reversión parcial. | INV-P02 / COM-P03 | Reingresar piezas sin evidencia física o no poder representar una devolución parcial correctamente. |
| BL-02 | Secuencia durable por pieza para ordenar movimientos y detectar huecos. | INV-P03 / COM-P08 | No poder reconstruir inequívocamente el orden causal del historial con timestamps/UUID solamente. |
| BL-03 | Semántica exacta de `ADJUSTMENT`, `REVERSAL` y compensaciones parciales. | INV-P05 | Movimientos ambiguos o compensaciones que alteren indebidamente la disponibilidad. |
| BL-04 | Estados permitidos de `inventoryOperations.status` y relación con commit/inmutabilidad. | INV-P08 | Persistir estados sin transición definida o contradictorios con el carácter atómico del libro. |

### 6.2 Hallazgos de alta prioridad

| ID | Cuestión | Documento/ID | Trabajo necesario |
|---|---|---|---|
| BL-05 | Determinar si `lotId` identifica una entidad propia o es una referencia descriptiva externa. | INV-P04 | Cerrar semántica, integridad referencial y consultas sin crear un segundo libro de stock. |
| BL-06 | Procedimiento controlado para reparar una divergencia entre ledger y proyección. | INV-P07 | Definir diagnóstico, respaldo previo, autorización, compensación, evidencia y verificación posterior. |
| BL-07 | Moneda, impuestos, precisión y redondeo monetario; coherencia entre total de venta y suma de líneas. | COM-P04 | Crear contrato financiero/comercial antes de calcular importes definitivos. |
| BL-08 | Política de edición de precios después de reservar una orden. | COM-P05 | Definir si se permite modificar con liberación/re-reserva o si exige cancelar y crear otra orden. |
| BL-09 | Campos mínimos obligatorios del cliente y snapshots comerciales. | COM-P07 | Definir qué datos se exigen al crear orden y cuáles quedan congelados en `Sale`. |
| BL-10 | Canonicalización del payload, algoritmo/versionado del fingerprint y política de retención/backup de recibos. | Gestor de transacciones; RCS-N08 | Especificar una representación canónica compartida y una política segura de retención. |
| BL-11 | Decidir si `recoveryEpoch` existe en el MVP. | RCS/restauración y gestor IndexedDB | El RCS no lo define; el gestor IndexedDB indica que no debe exigirse hasta aprobación. La documentación de restauración lo menciona como posible contador. Debe excluirse expresamente o incorporarse con contrato. |
| BL-12 | Cerrar las referencias obligatorias de `RECEIPT`, `ADJUSTMENT`, `VOID` y `REVERSAL`. | INV-P05 / RCS | Además de ORDER y SALE, cada tipo debe tener referencia causal y semántica verificable. |

### 6.3 Decisiones conceptuales ya cerradas

- La orden y la venta son entidades diferentes.
- Una orden puede existir sin convertirse en venta.
- Una orden produce cero o una venta en el MVP.
- `CONVERTED` es el estado terminal de una orden convertida.
- Una venta se crea únicamente al confirmar comercialmente.
- La salida `SALE_ISSUE/OUT` referencia la venta.
- La reserva es explícita y no genera venta.
- Una pieza es indivisible como unidad de inventario en el MVP; cada entrada representa cantidad 1.
- La instalación V2 es independiente, comienza vacía y no migra datos comerciales V1.

## 7. Compatibilidad de documentación heredada

- `ARQUITECTURA_FUNCIONAL_PWA_V2.md` fue alineada con el modelo separado de orden/venta y el arranque independiente.
- `MODELO_DATOS_Y_MIGRACION_PWA_V2.md` queda como referencia histórica de entidades y diagnóstico. Sus stores de migración, `buyers` y el estado `SalesOrder.CONFIRMED` no son autoridad para la base nueva.
- El gestor IndexedDB se actualizó para usar el catálogo de 13 stores del RCS independiente.
- El gestor de transacciones se alineó con los stores `sales` y `saleLines`.
- El gestor de concurrencia incorpora la confirmación comercial completa y marca los protocolos A3/migración V1→V2 como históricos/no aplicables. Esos apartados no deben implementarse para esta instalación.
- Las referencias a `RCS-PWA-V2-INDEPENDIENTE` deben usar su identificador completo y versión; evitar la referencia ambigua «RCS v0.x», porque existe documentación histórica con numeración propia.

## 8. Pruebas definidas frente a pruebas ejecutadas

Los contratos contienen matrices de pruebas COM-T01–T25, INV-T01–T25, RCS-T01 en adelante, TX-01–TX-25, IDB-01–IDB-20 y CON-01–CON-25.

**Estado de ejecución en esta auditoría: NO EJECUTADAS.**

Antes de aprobación se requiere, como mínimo:

1. Prototipo aislado de IndexedDB con los 13 stores y sus índices reales.
2. Prueba de creación de índices únicos y rechazo de duplicados.
3. Confirmación de venta con éxito y fallos inducidos en cada escritura.
4. Dos pestañas intentando vender/reservar la misma pieza simultáneamente.
5. Reintentos del mismo `commandId`, incluido el caso de respuesta incierta tras commit.
6. Conciliación ledger/proyección y bloqueo ante divergencias.
7. Pruebas de backup/restauración, cierres inesperados y recuperación de mantenimiento.
8. Evidencia reproducible por navegador/dispositivo objetivo.

Las pruebas simuladas de funciones no sustituyen las pruebas con IndexedDB real.

## 9. Límites y seguridad de cambios

- Esta auditoría no autoriza implementación.
- No se modificó `main`.
- No se modificó el motor matemático ni el código de aplicación.
- No se creó ni alteró una base IndexedDB operativa.
- No se ejecutó migración, importación, restauración ni publicación.
- No se fusionaron ramas ni se creó PR.
- Todos los cambios de esta etapa son documentales en `architecture/pwa-v2-independent`.

## 10. Dictamen final

**Estado: NO APTO PARA APROBACIÓN TÉCNICA NI IMPLEMENTACIÓN.**

La separación orden/venta y el flujo transaccional principal están documentalmente alineados. El riesgo principal ya no es la confusión conceptual entre orden y venta; ahora se concentra en la semántica de devoluciones/compensaciones, la secuencia durable del ledger, el estado de las operaciones y la precisión financiera.

### Recomendación

No seguir agregando stores ni comenzar a programar. Primero cerrar BL-01 a BL-04 y BL-06; después completar el contrato financiero y la canonicalización/idempotencia. Con esas decisiones cerradas, realizar una segunda auditoría de cierre y recién entonces preparar pruebas de prototipo.

## 11. Registro de cambios

| Versión | Fecha | Cambio | Estado |
|---|---|---|---|
| 0.1 | 2026-12-21 | Primera auditoría cruzada documental de COM-PWA-V2-001, INV-PWA-V2-001, RCS independiente y documentos técnicos relacionados. | Dictamen: no apto para aprobación/implementación |
