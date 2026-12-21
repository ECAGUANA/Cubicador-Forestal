# Matriz de aplicabilidad documental — Cubicador Forestal PWA V2 independiente

**Versión:** 0.5  
**Estado:** BORRADOR — PENDIENTE DE REVISIÓN  
**Rama:** `architecture/pwa-v2-independent`  
**Criterio:** nueva instalación PWA V2 en origen propio, base IndexedDB independiente y vacía, sin migración de datos comerciales V1.

---

## 1. Propósito

Esta matriz determina cómo tratar la documentación producida para la arquitectura anterior de Cubicador Forestal PWA V2, que contemplaba migración V1→V2, control de activación entre bases y fencing de la fuente legado.

La nueva dirección elimina la migración comercial: el responsable confirmó que la única instalación previa estaba en un teléfono, que sus tres ventas y un comprador eran datos de prueba, y que eliminó la instalación/datos anteriores. V2 comenzará vacía en un subdominio propio.

Esta matriz no borra ni invalida los documentos históricos. Clasifica su autoridad y aplicabilidad para el nuevo diseño.

### Estados de clasificación

- **VIGENTE:** se conserva sin cambios sustantivos para la nueva arquitectura.
- **VIGENTE CON MODIFICACIONES:** conserva principios o partes, pero requiere adaptación explícita.
- **NO APLICABLE A LA NUEVA ARQUITECTURA:** su finalidad principal depende de la migración V1→V2 o del fencing entre bases que ya no se utilizará.
- **HISTÓRICO:** evidencia de decisiones, análisis o riesgos previos; no es especificación normativa de la nueva arquitectura.
- **PENDIENTE DE DECISIÓN:** no puede determinarse hasta resolver una decisión de producto o diseño.

## 2. Decisiones que condicionan la matriz

| ID | Decisión | Efecto documental |
|---|---|---|
| D-01 | V2 es una aplicación independiente. | No depende de V1 ni de su IndexedDB. |
| D-02 | V2 se aloja en subdominio propio y HTTPS. | Origen, Service Worker, cachés y almacenamiento propios. |
| D-03 | Base operativa `CubicadorForestalV2DB`, versión inicial propuesta 1. | Requiere catálogo físico V2 nuevo/reconciliado. |
| D-04 | V2 comienza vacía. | No migrar compradores, ventas, precios, especies, piezas ni movimientos. |
| D-05 | V1 queda como legado no operativo. | No hay activación ni comunicación directa entre bases. |
| D-06 | Respaldo JSON V1 consultable solo en modo histórico de lectura. | Aislamiento completo de stores y operaciones comerciales. |
| D-07 | IndexedDB es única fuente de verdad operativa. | No fallback localStorage para escrituras comerciales. |
| D-08 | Los cinco métodos matemáticos aprobados se conservan. | El motor no se modifica como efecto de esta re-arquitectura. |

## 3. Matriz de documentos

| Documento | Clasificación | Aplicabilidad y tratamiento requerido |
|---|---|---|
| `ESPECIFICACION_TECNICA_INTEGRIDAD_Y_MIGRACION_PWA_V2.md` (A1/A2/A3) | VIGENTE CON MODIFICACIONES | Conservar reglas generales de integridad, persistencia, fail-closed, control de errores, fencing de operaciones concurrentes y recuperación. Reescribir o retirar las partes cuyo propósito sea migrar V1, elevar/fencear la base V1 o seleccionar entre bases legado/destino. A3 no se considera automáticamente norma de V2 independiente. |
| `ENMIENDA_A4_CONTRATO_RECUPERACION_FENCING_PWA_V2.md` | HISTÓRICO | No aplicar su protocolo de activación V1→V2 ni sus estados de fencing de fuente como flujo de despliegue. Conservar sus hallazgos como antecedentes: no usar localStorage como fallback, no declarar éxito antes de commit, control corrupto debe fallar cerrado, snapshots coherentes, recuperación explícita y compatibilidad shell/motor. |
| `AUDITORIA_INDEPENDIENTE_ENMIENDA_A4_PWA_V2.md` | HISTÓRICO | Mantener como evidencia de riesgos detectados en la arquitectura anterior. No declarar resueltos los hallazgos solo por cambiar de arquitectura; mapear individualmente los que sigan aplicando a V2. |
| `PROPUESTA_CIERRE_AUD_A3_01_02_PWA_V2.md` | HISTÓRICO | La propuesta de paquete coordinado control+dominio y fencing V1 deja de ser el camino operativo. Conservar los análisis de backup, recuperación y shells antiguos que sean reutilizables. |
| `ESTUDIO_VIABILIDAD_BASE_V2_INDEPENDIENTE_PWA.md` | VIGENTE CON MODIFICACIONES | Es antecedente principal de la elección de origen independiente. Debe reconciliarse con esta enmienda: la arquitectura seleccionada es subdominio propio, arranque vacío y visor JSON histórico opcional; no se debe asumir que todas las alternativas o recomendaciones del estudio siguen vigentes. |
| `ARQUITECTURA_FUNCIONAL_PWA_V2.md` | VIGENTE CON MODIFICACIONES — actualización 0.2 aplicada | Alineada con la instalación independiente sin migración y con entidades `SalesOrder`/`Sale` separadas. La especificación de venta confirmada prevalece sobre cualquier formulación anterior que agrupe orden/venta. |
| `MODELO_DATOS_Y_MIGRACION_PWA_V2.md` | REFERENCIA HISTÓRICA DE DOMINIO — NO ESQUEMA FÍSICO | Se añadió nota de alcance: conservar como referencia de entidades y diagnóstico del legado; no ejecutar migración ni reutilizar sus stores físicos. La separación orden/venta de COM-PWA-V2-001 y RCS-PWA-V2-INDEPENDIENTE v0.5 prevalece sobre `SalesOrder.CONFIRMED`. |
| `REGISTRO_CANONICO_STORES_PWA_V2.md` | VIGENTE CON MODIFICACIONES | No usarlo sin revisión. La nueva propuesta de una sola base está en `REGISTRO_CANONICO_STORES_PWA_V2_INDEPENDIENTE.md` v0.3, aún pendiente de auditoría y aprobación. |
| `DISENO_TECNICO_GESTOR_INDEXEDDB_PWA_V2.md` | VIGENTE CON MODIFICACIONES | Mantener apertura, schema validation, transacciones, `versionchange`, `blocked`, `onversionchange`, manejo de errores y única fuente de verdad. Reemplazar selector/bootstrapping de control A3 y apertura de V1 por apertura de la única base V2. |
| `DISENO_TECNICO_GESTOR_TRANSACCIONES_IDEMPOTENCIA_PWA_V2.md` | VIGENTE CON MODIFICACIONES | Mantener validación transaccional, recibos idempotentes y commit conjunto del recibo/efecto. Eliminar coordinación de activación/migración entre bases y redefinir los límites de transacción para dominio V2. |
| `DISENO_TECNICO_GESTOR_RESPALDOS_RESTAURACION_PWA_V2.md` | VIGENTE CON MODIFICACIONES | Mantener manifiesto, canonicalización, hashes, validación, snapshot y restauración. Rediseñar para una sola base operativa, sin paquete coordinado A3 de control+dominio. Definir staging, recuperación y habilitación post-restauración. |
| `DISENO_TECNICO_GESTOR_CONCURRENCIA_MULTIPestana_PWA_V2.md` | VIGENTE CON MODIFICACIONES | Mantener IndexedDB autoritativa, transacciones, coordinación multipestaña, fencing de mantenimiento y tratamiento de pestañas suspendidas. Eliminar coordinación entre V1/V2 y estados de activación que dependían de dos bases. |
| `DISENO_TECNICO_MOTOR_MIGRACION_V1_V2_PWA.md` | NO APLICABLE A LA NUEVA ARQUITECTURA | No ejecutar ni implementar el motor de migración comercial V1→V2. Conservar como histórico. Los patrones genéricos de validación, staging y conciliación solo podrán reutilizarse si se justifican en una nueva especificación. |
| `AUDITORIA_TECNICA_ESPECIFICACION_INTEGRIDAD_MIGRACION_PWA_V2.md` | HISTÓRICO | Auditoría de la arquitectura previa. Reutilizar hallazgos aplicables como insumos, pero no usar su dictamen como evaluación de la arquitectura nueva. |
| `SEGUNDA_AUDITORIA_CRUZADA_POST_ENMIENDA_A2_PWA_V2.md` | HISTÓRICO | Evidencia de revisión documental de A2; no acredita la nueva arquitectura independiente. |
| `SEGUIMIENTO_AUDITORIA_A2_HALLAZGOS_01_02_PWA_V2.md` | HISTÓRICO | Mantener trazabilidad de A2. Reevaluar cualquier control que continúe aplicando a la persistencia V2. |
| `ENMIENDA_ARQUITECTONICA_V2_BASE_INDEPENDIENTE_PWA.md` | VIGENTE CON MODIFICACIONES | Documento rector propuesto para la nueva dirección. Aún no aprobado; subordinado a decisiones expresas y sujeto a auditoría independiente. |
| `AUDITORIA_CRUZADA_CONTRATOS_COM_INV_RCS_PWA_V2.md` (AUD-COM-INV-RCS-PWA-V2-001) | VIGENTE — DICTAMEN DOCUMENTAL | Auditoría cruzada 0.1 completada; dictamen NO APTO para aprobación técnica/implementación hasta resolver hallazgos bloqueantes y ejecutar pruebas reales. |
| `CONTRATO_ORDENES_VENTAS_PWA_V2.md` (COM-PWA-V2-001) | VIGENTE — PROPUESTA NORMATIVA | Formaliza la orden como intención comercial y la venta como entidad separada creada solo al confirmar. Pendiente de auditoría técnica y aprobación. |
| `CONTRATO_LIBRO_INVENTARIO_ESTADOS_PIEZAS_PWA_V2.md` (INV-PWA-V2-001) | VIGENTE — PROPUESTA NORMATIVA | Define ledger único, proyección de estados y ciclo físico. v0.3; pendiente de resolver devoluciones, secuencia, lotes, ajustes y reparación. |
| `REGISTRO_CANONICO_STORES_PWA_V2_INDEPENDIENTE.md` (RCS-PWA-V2-INDEPENDIENTE) | VIGENTE — PROPUESTA TÉCNICA | RCS-PWA-V2-INDEPENDIENTE v0.5 con 13 stores, incluyendo `sales` y `saleLines`; pendiente de auditoría cruzada y aprobación. |
| `MOTOR MATEMÁTICO V2` y sus decisiones aprobadas | VIGENTE | Conservar cinco métodos, fórmulas, validaciones, unidades, precisión y trazabilidad. No incluir factor 270. No alterar código del motor en esta fase. |

## 4. Componentes transversales que siguen vigentes

Aunque la migración V1→V2 queda fuera, los siguientes principios continúan siendo requisitos de la nueva aplicación:

1. **Persistencia durable:** ninguna operación comercial se confirma antes del commit IndexedDB.
2. **Fuente única:** localStorage, caché y estado de interfaz no son fuentes de verdad.
3. **Transacciones:** las invariantes entre stores se mantienen dentro de transacciones apropiadas.
4. **Idempotencia:** reintentos no duplican ventas, movimientos ni comandos.
5. **Concurrencia:** dos pestañas no pueden confirmar operaciones incompatibles.
6. **Auditoría:** las operaciones relevantes y correcciones dejan trazabilidad.
7. **Integridad referencial:** referencias y pertenencia a workspace/ámbito se validan según el modelo aprobado.
8. **Backup verificable:** manifiesto, esquema, conteos, integridad y hash.
9. **Restauración segura:** validación completa, staging y recuperación ante interrupción.
10. **Actualización coherente:** shell, motor, módulos y Service Worker deben pertenecer a un build compatible.
11. **Offline honesto:** solo se permite operar cuando la persistencia local puede confirmar durablemente.
12. **No pérdida silenciosa:** los errores bloquean el comando y se muestran al usuario.

## 5. Elementos que dejan de ser necesarios para el arranque inicial

Los siguientes mecanismos no se requieren para iniciar V2 vacía en un origen independiente:

- migración comercial de V1 a V2;
- conversión de ventas V1 en piezas históricas `SOLD`;
- base de control separada para seleccionar entre V1 y V2;
- protocolo de fencing de la base V1 como condición de activación V2;
- paquete coordinado de backup que incluya simultáneamente base de control A3 y dominio V2;
- estados `PREPARED`, `QUIESCING`, `SOURCE_FENCED`, `SELECTOR_SWITCHED` y `VERIFYING_TARGET` como flujo de transición desde V1;
- stores de staging, lotes y problemas de migración cuyo único propósito sea convertir datos comerciales V1;
- fallback de arranque a V1.

La exclusión de estos elementos no autoriza a eliminar los documentos históricos ni a retirar controles genéricos que todavía tengan una función.

## 6. Riesgos que permanecen y deben rediseñarse

| Riesgo | ¿Sigue aplicando? | Trabajo requerido |
|---|---|---|
| localStorage como fallback que oculta fallos de IndexedDB | Sí | Prohibirlo para persistencia operativa; bloquear comandos |
| Pestañas V2 concurrentes | Sí | Transacciones, idempotencia y coordinación |
| Shell y motor de builds distintos | Sí | Identidad de build y gate de compatibilidad |
| Service Worker antiguo | Sí | Scope/origen propio, cachés versionadas y actualización probada |
| Upgrade de esquema V2 | Sí | Protocolo versionado, `blocked`, `versionchange` y recuperación |
| Backup incompleto | Sí | Snapshot coherente y manifiesto verificable |
| Restauración interrumpida | Sí | Staging, intentos idempotentes y recuperación |
| Pérdida/evicción del almacenamiento del navegador | Sí | Copias externas y restauración probada |
| JSON histórico malicioso o inválido | Sí | Parser/validador aislado y visor read-only |
| Pérdida del teléfono | Sí | Backup fuera del dispositivo |
| Escrituras de shells V1 en origen V1 | No afectan la base V2 por separación de origen | V1 se mantiene abandonada; no recuperar ni depender de ella |
| Pérdida de datos entre varias instalaciones/dispositivos | No hay sincronización aprobada | Si se requiere multi-dispositivo, será una decisión arquitectónica futura |

## 7. Dependencias y orden de actualización documental

No propagar cambios mecánicamente. El orden propuesto es:

1. Aprobar la enmienda arquitectónica independiente.
2. Diseñar y aprobar el Registro Canónico V2 de una sola base.
3. Reconciliar el modelo de datos con el Registro.
4. Actualizar el Gestor IndexedDB.
5. Actualizar transacciones e idempotencia.
6. Actualizar concurrencia multipestaña.
7. Rediseñar backup/restauración de una sola base.
8. Especificar el visor JSON histórico separado.
9. Preparar pruebas de prototipo para navegador, Service Worker, persistencia, backup y restauración.
10. Auditar la documentación completa antes de autorizar código.

## 8. Cuestiones pendientes de decisión

| ID | Cuestión | Estado |
|---|---|---|
| PD-01 | Dominio/subdominio exacto y proveedor HTTPS | Pendiente |
| PD-02 | Lista de especies iniciales: catálogo vacío o precarga aprobada | Pendiente |
| PD-03 | Contrato y alcance del visor histórico JSON | Pendiente |
| PD-04 | Stores y esquema inicial definitivo | Pendiente |
| PD-05 | Protocolo técnico de restauración de una sola base | Pendiente |
| PD-06 | Política de retención de auditoría y commandReceipts | Pendiente |
| PD-07 | Matriz de navegadores Android y desktop | Pendiente |
| PD-08 | Autenticación/sincronización multi-dispositivo futura | Fuera de alcance inicial; pendiente si cambia el alcance |

## 9. Dictamen de la matriz

Esta matriz es un instrumento de clasificación, no una aprobación de los documentos ni del diseño. Las clasificaciones deben verificarse contra el contenido completo y actualizarse cuando la enmienda arquitectónica sea auditada.

La nueva arquitectura no puede pasar a implementación hasta que los documentos clasificados como «VIGENTE CON MODIFICACIONES» hayan sido reconciliados y exista un Registro Canónico V2 coherente.

## 10. Registro de cambios

| Versión | Fecha | Cambio | Estado |
|---|---|---|---|
| 0.1 | 2026-12-21 | Primera clasificación de documentos para V2 independiente y sin migración comercial. | Borrador |
| 0.2 | 2026-12-21 | Incorpora COM-PWA-V2-001 e INV-PWA-V2-001, registra RCS-PWA-V2-INDEPENDIENTE v0.5 y precisa el alcance histórico del modelo de migración. | Propuesta histórica |
| 0.3 | 2026-12-21 | Actualiza la matriz con los resultados y documentos de la auditoría cruzada de órdenes, ventas e inventario. | Propuesta histórica |
| 0.4 | 2026-12-21 | Actualiza la autoridad del RCS a v0.5 e incorpora la armonización del ciclo de mantenimiento. | Propuesta histórica |
| 0.5 | 2026-12-21 | Incorpora el informe AUD-COM-INV-RCS-PWA-V2-001 y registra su dictamen de no aprobación técnica. | Pendiente de revisión |
