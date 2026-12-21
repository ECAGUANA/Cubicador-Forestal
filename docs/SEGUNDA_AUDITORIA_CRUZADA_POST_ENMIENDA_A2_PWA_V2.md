# Segunda auditoría cruzada posterior a Enmienda A2 — Cubicador Forestal PWA V2

**Identificador:** AUD-PWA-A2-02  
**Versión:** 0.1  
**Fecha:** 2026-12-21  
**Rama auditada:** `feature/pwa-v2-motor-matematico`  
**Alcance:** exclusivamente PWA V2. Android queda fuera.  
**Tipo:** auditoría documental estática y cruzada.  
**Dictamen:** **NO APTO PARA APROBACIÓN TÉCNICA NI IMPLEMENTACIÓN**.

## 1. Objetivo

Verificar si la Enmienda A2 y los documentos funcionales/técnicos dependientes describen un contrato coherente sobre autoridad documental, catálogo IndexedDB, aislamiento de staging, activación, lotes de migración, `meta/dataGeneration`, backup/restauración y exclusión de ventas de prueba.

Esta auditoría no implementa ni modifica código, no abre ni altera bases locales, no ejecuta migraciones/restauraciones y no certifica comportamiento runtime.

## 2. Fuentes y huellas revisadas

| Documento | SHA revisado |
|---|---|
| `ESPECIFICACION_TECNICA_INTEGRIDAD_Y_MIGRACION_PWA_V2.md` | `6759384de5f1309fc2cef39885cf060beae2d4ce` |
| `ARQUITECTURA_FUNCIONAL_PWA_V2.md` | `b0cc8d7419c7eb79651cf636ce3b4c86f8f1ac9c` |
| `MODELO_DATOS_Y_MIGRACION_PWA_V2.md` | `0ec15ae739eba1e5978b765e5edd798248e1eb8b` |
| `REGISTRO_CANONICO_STORES_PWA_V2.md` | `a71911d3d8c0e63036fd2bdc93f4ed3f92434d31` |
| `DISENO_TECNICO_MOTOR_MIGRACION_V1_V2_PWA.md` | `2d7369ffee93e79dfcb4e6231fd5600c5cc178df` |
| `DISENO_TECNICO_GESTOR_INDEXEDDB_PWA_V2.md` | `041839bd1bc7f0920549f958eea6ef06f47b33be` |
| `DISENO_TECNICO_GESTOR_TRANSACCIONES_IDEMPOTENCIA_PWA_V2.md` | `60ab7306df6a05baf3a299711b19983635c1303b` |
| `DISENO_TECNICO_GESTOR_RESPALDOS_RESTAURACION_PWA_V2.md` | `bb898428c153ed59d98fbacdab15678a37be6d97` |
| `DISENO_TECNICO_GESTOR_CONCURRENCIA_MULTIPestana_PWA_V2.md` | `99572ee0226e01f13ca3df1c4d4e69a807ee09f9` |

## 3. Resumen ejecutivo

La A2 corrigió aspectos relevantes: excluye las ventas de prueba de la migración operativa, define el contrato de aislamiento de staging, reafirma `batchId` como PK y separa `schemaVersion` del estado de migración. Sin embargo, la propagación no está cerrada.

Se identifican **2 hallazgos críticos, 3 altos y 2 medios**. Los problemas de mayor impacto son:
1. contradicción sobre la jerarquía/autoridad normativa entre A2 y el propio Registro Canónico;
2. staging y activación continúan sin protocolo concreto y consistente en los documentos de migración/gestión;
3. `meta` aparece duplicado en el catálogo de backup;
4. el alcance de `dataGeneration` para escrituras en destino aislado no está propagado a los gestores;
5. el índice redundante `legacyState.snapshotId` permanece en el Registro y el gestor IndexedDB.

La exclusión de ventas de prueba sí aparece de forma consistente en arquitectura funcional, modelo de datos, motor de migración, backup y concurrencia. Debe mantenerse como regla obligatoria.

## 4. Hallazgos

### AUD-A2-01 — CRÍTICO: autoridad documental contradictoria

**Evidencia**
- La A2, sección B.1, declara que `REGISTRO_CANONICO_STORES_PWA_V2.md` v0.3 es la autoridad normativa del catálogo físico.
- El propio Registro v0.3, sección 1, establece una jerarquía en la que la Especificación Técnica de Integridad y Migración (A1) tiene autoridad normativa y el Registro solo gobierna el catálogo “una vez aprobado”.
- El encabezado del Registro indica que aún no está aprobado para implementación.

**Riesgo**
No existe una jerarquía única vigente. Un documento subordinado no puede declararse autoridad por una enmienda que no actualiza la jerarquía del documento y cuyo propio estado sigue siendo propuesta. Ante una diferencia de claves/índices, dos documentos podrían reclamar autoridad distinta.

**Corrección requerida**
- Emitir una decisión explícita de jerarquía documental.
- Actualizar de forma coordinada la sección 1 del Registro y B.1 de A2.
- Mantener el Registro como catálogo canónico propuesto, subordinado a la Especificación hasta aprobación formal; o aprobar expresamente el Registro y actualizar todos los estados/jerarquías. No mantener ambas fórmulas a la vez.

### AUD-A2-02 — CRÍTICO: staging y activación carecen de protocolo ejecutable y propagado

**Evidencia**
- A2 B.2 exige destino aislado, selector único de base/modelo activa y que `COMMITTED` solo se escriba después de que el selector apunte al destino validado y el arranque confirme ese destino.
- El motor de migración todavía describe como “recomendación provisional” una base temporal/paralela y un selector pendiente de prototipo.
- El mismo motor conserva una secuencia de activación que establece `activeDataModel=V2` y `migrationStatus=COMMITTED` en una transacción final corta, sin definir el selector físico, su ubicación, la atomicidad entre bases ni la coordinación de pestañas.
- El gestor IndexedDB continúa describiendo una sola base `CubicadorForestalDB` como base objetivo y no define cómo abre/selecciona dos bases ni cómo conmuta el modelo activo entre ellas.

**Riesgo**
La promesa de A2 no puede implementarse de forma verificable con los contratos actuales. Puede existir un estado donde el marcador indique V2 pero la aplicación siga leyendo otra base, o donde pestañas distintas utilicen modelos distintos.

**Corrección requerida**
- Diseñar un protocolo de activación con selector, ubicación persistente, autoridad, lectura/escritura, estados intermedios y recuperación.
- Definir el comportamiento de todas las pestañas y del Service Worker durante el cambio.
- Elegir base paralela o staging externo solo después de prototipo.
- Separar claramente “validación completada”, “selector cambiado”, “arranque verificado” y “COMMITTED”.
- No declarar cerrado este hallazgo hasta probar interrupción antes/durante/después del cambio.

### AUD-A2-03 — ALTO: duplicación de `meta` en el backup V2

**Evidencia**
La sección 3.2 de `DISENO_TECNICO_GESTOR_RESPALDOS_RESTAURACION_PWA_V2.md` enumera `meta` al principio y vuelve a enumerarlo en el mismo listado junto a `legacyState`.

**Riesgo**
El manifiesto puede representar dos veces el mismo store, generar conteos ambiguos o producir discrepancias entre el listado de stores, el payload y la validación.

**Corrección requerida**
Eliminar la segunda mención de `meta` y conservar una sola definición inequívoca. Confirmar que el manifiesto incluya una única entrada y que el snapshot capture `meta` una sola vez.

### AUD-A2-04 — ALTO: alcance de `meta/dataGeneration` no está cerrado para staging aislado

**Evidencia**
- RCS v0.3 y los gestores IndexedDB, transacciones y concurrencia establecen que todas las transacciones mutantes de aplicación incluyen `meta` readwrite y que las mutaciones cubiertas incrementan `dataGeneration`.
- A2 B.4 distingue correctamente las escrituras en staging aislado: deben usar generación/checkpoint propio y no incrementar la generación del modelo activo.
- El motor de migración y el gestor de backup no desarrollan aún un contrato uniforme que identifique qué `meta` pertenece a la base origen, a la base destino aislada y al modelo activo durante cada fase.
- La sección 5 del motor afirma de forma general que toda transacción mutante incluye `meta`, sin distinguir con precisión el contexto de la base destino no activa.

**Riesgo**
Se puede incrementar la generación del modelo equivocado, omitir la generación del destino o declarar un backup consistente comparando generaciones que pertenecen a bases distintas.

**Corrección requerida**
Crear una matriz por fase (origen activo, destino staging, validación, activación, restauración) que identifique base, store `meta`, generación que se modifica, checkpoint y condición de snapshot. La regla debe ser inequívoca: la escritura de staging no muta la generación del modelo activo; la generación del destino se mantiene en el propio destino o en su registro de control definido.

### AUD-A2-05 — ALTO: contradicción residual sobre catálogo de backup y stores condicionales

**Evidencia**
- RCS v0.3 define `V2_FULL` con stores canónicos obligatorios y stores de evidencia de migración cuando existan.
- El gestor de backup repite la lista de stores y presenta `meta` duplicado; además, la obligatoriedad/condicionalidad depende de la versión estructural, pero no existe aún una matriz versionada completa de stores obligatorios, opcionales y prohibidos por `schemaVersion`.
- A2 B.1 declara autoridad del Registro, pero no contiene una tabla de correspondencia entre versiones de esquema y perfil de backup.

**Riesgo**
Dos implementaciones pueden producir backups distintos y ambos autodenominarse `V2_FULL`, o rechazar/restaurar de forma diferente una versión válida.

**Corrección requerida**
Tras corregir la duplicación, definir una matriz versionada: `schemaVersion`, stores obligatorios (incluidos vacíos), stores condicionales, stores legado opcionales y stores no admitidos. La matriz debe vivir en un único documento autoritativo y ser referenciada por el gestor de backup.

### AUD-A2-06 — MEDIO: índice secundario redundante `legacyState.snapshotId` no resuelto

**Evidencia**
- A2 B.1.5 reconoce que `snapshotId` es igual a la key física y considera redundante el índice secundario salvo justificación.
- RCS v0.3 mantiene `snapshotId` como índice propuesto.
- El gestor IndexedDB sigue declarando el índice `snapshotId` en su tabla de stores.

**Riesgo**
Índice duplicado aumenta coste de escritura y complejidad del esquema sin aportar una consulta distinta demostrada.

**Corrección requerida**
Decidir si se elimina el índice o documentar la consulta concreta que lo requiere. Propagar la decisión al Registro y al gestor IndexedDB antes de fijar schemaVersion.

### AUD-A2-07 — MEDIO: identidad de lotes alineada parcialmente; falta reflejo de unicidad lógica en todos los diseños

**Evidencia**
- RCS v0.3 define `batchId` como PK estable y la unicidad de `[migrationId, batchNumber]` mediante validación transaccional hasta aprobar índice compuesto.
- A2 B.3 fue corregida para no inventar un índice físico nuevo y mantiene esa regla.
- El motor de migración describe `batchId`, `migrationId` y checkpoints, pero aún debe declarar en un único contrato cómo valida la unicidad de lote, cómo consulta por ambos campos y cómo enlaza cada `migrationRecord` con el `batchId` estable.

**Riesgo**
Implementaciones diferentes pueden aceptar lotes duplicados o registrar referencias de lote ambiguas al reanudar.

**Corrección requerida**
Añadir al contrato del motor: PK física `batchId`; comprobación transaccional de unicidad `[migrationId, batchNumber]`; referencia `migrationRecords.batchId`; y regla de conflicto/reanudación. No crear índice físico sin nueva revisión del Registro.

## 5. Controles que sí pasan

| Control | Resultado |
|---|---|
| Exclusión `EXCLUDED_TEST_DATA` en Arquitectura Funcional | PASS documental |
| Exclusión en Modelo de Datos/Migración | PASS documental |
| Exclusión en Motor de Migración | PASS documental |
| Preservación íntegra de snapshots/backups con ventas de prueba | PASS documental |
| Prohibición de crear piezas `SOLD`/movimientos desde ventas de prueba | PASS documental |
| Separación conceptual entre `schemaVersion` y estado de migración en A2 | PASS documental |
| `batchId` como PK estable en RCS y A2 | PASS documental |
| Prohibición de staging operativo visible antes de activación | PASS como requisito; NO probado técnicamente |
| Protección de `main`, Android, motor matemático y datos locales | PASS en alcance documental; no se hicieron escrituras fuera de documentos |

## 6. Límites de la auditoría

- Auditoría estática de documentos y sus versiones SHA indicadas.
- No se ejecutó el código en navegador.
- No se inspeccionaron IndexedDB/localStorage de ninguna instalación.
- No se abrieron ni restauraron backups reales.
- No se probaron transacciones IndexedDB, bloqueos entre pestañas, fencing, selector de base ni Service Worker.
- No se modificó código, motor matemático, `index.html`, `sw.js`, datos locales ni `main`.

## 7. Dictamen y prioridad de corrección

**Dictamen: NO APTO PARA APROBACIÓN TÉCNICA NI IMPLEMENTACIÓN.**

Orden recomendado:
1. Resolver AUD-A2-01: jerarquía documental.
2. Resolver AUD-A2-02: protocolo de staging/activación.
3. Resolver AUD-A2-04: `meta/dataGeneration` por base y fase.
4. Resolver AUD-A2-03 y AUD-A2-05: backup y matriz versionada de stores.
5. Resolver AUD-A2-06 y AUD-A2-07: índice snapshotId y contrato de lotes.

No avanzar a implementación ni aprobar migración real mientras los hallazgos críticos permanezcan abiertos.

## 8. Registro de cambios

- Auditoría cruzada posterior a Enmienda A2.
- Se registran siete hallazgos y controles documentales que sí pasan.
- No se modificó ningún documento fuente durante esta auditoría.
- No se implementó ni ejecutó migración.
