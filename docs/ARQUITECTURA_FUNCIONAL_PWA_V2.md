# Arquitectura funcional — Cubicador Forestal PWA V2

**Versión:** 0.2  
**Estado:** decisiones funcionales aprobadas; aplicación independiente sin migración; especificación técnica pendiente de auditoría  
**Rama:** `feature/pwa-v2-motor-matematico`  
**Alcance:** PWA. No aplica al proyecto Android.

## 1. Objetivo

Separar la cubicación, el inventario y la comercialización. Una pieza se calcula y registra una sola vez; después conserva su identidad durante el ingreso, disponibilidad, reserva y venta.

## 2. Módulos principales

1. **Cubicador:** captura mediciones, ejecuta uno de los métodos aprobados, muestra el desarrollo matemático y registra la pieza cubicada. No crea ventas ni cobra.
2. **Inventario:** recibe las piezas registradas, administra su estado, ubicación/procedencia y consulta de existencias.
3. **Ventas:** crea órdenes comerciales que seleccionan piezas existentes del inventario y registran precios preliminares por pieza. Solo la confirmación comercial convierte la orden en una venta independiente con líneas y snapshots propios.
4. **Compradores:** administra los datos de compradores.
5. **Reportes:** cada módulo dispone de reportes propios; además puede existir un consolidado general.
6. **Respaldo y ayuda:** exportación, importación y documentación de uso.

## 3. Flujo principal

Cubicador → pieza registrada → Inventario disponible → Orden comercial (opcionalmente reservada) → confirmación comercial → entidad Venta + líneas → salida de inventario.

La creación de una orden no reserva ni descuenta existencias. La reserva es una acción explícita, temporal y liberable al cancelar la orden. La confirmación de la venta genera la salida de inventario.

## 4. Identidad y trazabilidad de pieza

Cada pieza recibe un identificador único e inmutable. La venta referencia ese identificador; no duplica ni vuelve a cubicar la pieza.

La pieza conserva, como mínimo:
- identificador;
- tipo de madera y especie;
- método de cubicación;
- mediciones originales y sus unidades;
- resultado de volumen y pies tablares;
- fecha de registro;
- lote/procedencia y referencia;
- estado actual;
- historial de cambios y movimientos;
- origen del registro (nuevo o migrado) y contexto de autoría disponible.

Los cinco métodos aprobados y sus reglas matemáticas permanecen intactos: UNODC_STANDING_TREE, SMALIAN_LOG, SAWN_METHOD_A, SAWN_METHOD_B y DOYLE_LOG. Este documento no modifica fórmulas, precisión, redondeo ni parámetros matemáticos aprobados.

## 5. Edición de piezas

Una pieza registrada puede editarse desde el módulo Inventario, con estas reglas:

- **Disponible y sin movimientos posteriores:** se permite editar datos descriptivos y, mediante una acción de corrección, mediciones. Si cambian mediciones, se debe recalcular usando el método original y guardar el resultado nuevo junto con el historial anterior.
- **Reservada o incluida en una orden abierta:** primero se debe retirar/liberar de la orden; después puede editarse.
- **Vendida o con movimientos posteriores:** no se permite sobrescribir datos que afecten la trazabilidad comercial. La corrección se realiza mediante una operación correctiva auditada, conservando el dato original, el nuevo dato, motivo, fecha y responsable.
- Toda edición registra qué cambió, valor anterior, valor nuevo, motivo, fecha y responsable.
- El identificador de la pieza nunca cambia.

## 6. Eliminación de piezas

La interfaz ofrecerá la acción **Eliminar**, pero el comportamiento depende de la trazabilidad:

- **Pieza disponible, nunca movida ni asociada a una orden/venta:** se permite eliminación lógica, con confirmación y motivo. No se borra físicamente el registro de auditoría.
- **Pieza reservada o en orden abierta:** no se elimina hasta retirarla o cancelar la orden.
- **Pieza vendida o con movimientos registrados:** se bloquea la eliminación ordinaria. Se debe usar anulación/reversión documentada y compensatoria; nunca borrar el historial ni alterar una venta confirmada silenciosamente.

La eliminación lógica la excluye de existencias disponibles y de nuevas ventas, pero permanece consultable en auditoría.

## 7. Estados iniciales propuestos

- `AVAILABLE`: disponible para venta.
- `RESERVED`: reservada por una orden abierta.
- `SOLD`: salida confirmada por venta.
- `VOIDED`: anulada mediante operación autorizada.

Los estados se modifican mediante operaciones válidas, no editando manualmente el campo de estado.

## 8. Órdenes y ventas

- Una orden representa una intención comercial y puede existir sin convertirse en venta.
- Crear o reservar una orden no crea una venta ni genera salida de inventario.
- Una orden puede producir cero o una venta en el MVP.
- La venta es una entidad independiente, creada únicamente al confirmar comercialmente la orden; no se usa un estado de orden como sustituto de la entidad `Sale`.
- Una venta puede contener varias piezas de distintas especies, lotes, tipos y métodos.
- Cada línea de orden y cada línea de venta referencia una pieza de inventario existente; `SaleLine` conserva snapshots comerciales inmutables.
- El precio acordado por PT se registra por línea/pieza; no se presume un precio universal.
- Una pieza solo puede estar vinculada a una venta confirmada activa a la vez.
- La confirmación crea la venta y sus líneas, registra `SALE_ISSUE/OUT` en el libro único y cambia la pieza a `SOLD`, todo en una transacción atómica.
- La operación `SALE_ISSUE` referencia la venta confirmada, no solo la orden.
- La anulación de una venta genera movimientos compensatorios; no elimina la venta original ni demuestra por sí sola retorno físico.

## 9. Reportes por módulo

- **Cubicador:** piezas calculadas, método, resultados, fechas y errores/validaciones.
- **Inventario:** disponibles, reservadas, vendidas, anuladas, por especie, tipo, lote y volumen/PT.
- **Ventas:** ventas por fecha, comprador, pieza, especie, lote, precio, PT e importe.
- **Consolidado:** conciliación entre piezas registradas, existencias, reservas y salidas confirmadas.

Los reportes consultan las fuentes de datos del módulo; no mantienen copias independientes que puedan desincronizarse.

## 10. Invariantes y controles

1. Una pieza tiene un único ID y una única identidad a lo largo de su ciclo.
2. Una pieza no puede venderse dos veces.
3. Las órdenes no producen salida definitiva.
4. Solo la venta confirmada produce salida de inventario.
5. Toda edición, eliminación lógica, anulación o reversión queda auditada.
6. No se destruyen registros vinculados a movimientos comerciales.
7. El historial conserva los valores anteriores, fecha/hora y contexto de autoría disponible. En la primera versión, si no existe autenticación, se identifica la instalación/dispositivo; no se atribuye la acción a una persona.
8. Las operaciones que afectan simultáneamente venta e inventario deben ser atómicas: ambas se confirman o ninguna se confirma.
9. Los métodos y cálculos matemáticos aprobados no se alteran como parte de esta reorganización.

## 11. Decisiones aprobadas

1. **Ingreso inmediato:** al confirmar una cubicación, se crea la pieza y se registra en inventario como `AVAILABLE`.
2. **Corrección de mediciones:** se permite editar y recalcular una pieza disponible. Cada recálculo crea una nueva versión inmutable de `Calculation`; las versiones anteriores se conservan. La identidad de la pieza no cambia.
3. **Órdenes y reservas:** crear una orden no reserva piezas automáticamente. La reserva requiere una acción explícita. La orden y la venta son entidades distintas; una orden se convierte a `CONVERTED` al crear una `Sale` confirmada. La confirmación genera la salida de inventario en la misma transacción.

Estas decisiones aplican exclusivamente a la PWA V2. No autorizan cambios en `main`, no alteran los métodos matemáticos aprobados y no implican todavía autorización para implementar.

## 12. Decisiones aprobadas adicionales

4. **Arranque independiente:** la nueva PWA V2 comienza con una base vacía y no migra compradores, ventas, precios, especies, piezas ni movimientos de V1. La consulta de respaldos históricos, si se aprueba, será aislada y de solo lectura.
5. **Autoría inicial:** mientras no exista autenticación de usuarios, cada instalación genera y conserva un identificador local de instalación (`installationId`). Los eventos registran ese identificador y fecha/hora; no se inventa un nombre de usuario ni se utiliza huella de hardware. La futura autenticación podrá añadir identidad de usuario sin reescribir el historial anterior.

Estas decisiones son aplicables exclusivamente a la PWA V2.

## 12.1 Tratamiento del legado V1

V1 queda como legado no operativo. La nueva PWA no consulta su IndexedDB ni importa sus registros. Un respaldo JSON V1 podrá visualizarse únicamente mediante un visor independiente, aislado y de solo lectura, si se aprueba su contrato. Ningún dato del visor crea clientes, piezas, cálculos, órdenes, ventas ni movimientos operativos V2.

## 13. Próxima fase

Antes de modificar la interfaz o el código:
1. auditar y reconciliar contratos, modelo de datos, stores y transacciones de la instalación independiente;
2. cerrar las reglas de devolución, compensación, secuencia durable y backup/restauración;
3. completar la auditoría independiente y aprobar formalmente la arquitectura;
4. solicitar autorización expresa para implementar por etapas y probar en dispositivo;
5. mantener `main` sin cambios hasta aprobación explícita.
\n\n## 14. Registro de cambios\n\n| Versión | Fecha | Cambio | Estado |\n|---|---|---|---|\n| 0.2 | 2026-12-21 | Alinea el flujo funcional con la separación orden/venta y la instalación independiente sin migración comercial V1. | Pendiente de auditoría cruzada |\n