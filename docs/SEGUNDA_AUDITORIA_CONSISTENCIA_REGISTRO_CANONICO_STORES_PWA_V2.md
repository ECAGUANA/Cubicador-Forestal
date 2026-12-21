# Segunda auditoría de consistencia — Registro Canónico de Stores PWA V2 v0.2

**Identificador:** AUD-RCS-PWA-V2-002  
**Versión:** 0.1  
**Fecha:** 2026-12-21  
**Estado:** auditoría estática completada; quedan bloqueos documentales  
**Registro auditado:** `docs/REGISTRO_CANONICO_STORES_PWA_V2.md` v0.2  
**Rama:** `feature/pwa-v2-motor-matematico`

## 1. Dictamen ejecutivo

**DICTAMEN: MEJORA PARCIAL; NO APTO AÚN PARA APROBACIÓN COMO FUENTE ÚNICA DE VERDAD.**

La v0.2 corrige buena parte de las ambigüedades internas de la v0.1. Sin embargo, una auditoría de consistencia no puede declarar resuelto un hallazgo si el documento subordinado o la especificación normativa mantiene un contrato diferente.

Resultado de reevaluación:
- **Resueltos en el propio registro:** 5 hallazgos.
- **Parcialmente resueltos:** 4 hallazgos.
- **No resueltos:** 2 hallazgos.
- **Nuevas inconsistencias detectadas:** 3.

La clasificación mide consistencia documental, no funcionamiento real. No se ejecutaron pruebas de runtime.

## 2. Fuentes y versiones leídas

| Documento | SHA |
|---|---|
| Registro Canónico v0.2 | `0fc3cf548680d2d2326efe86597e5325cee68643` |
| Auditoría anterior | `a81f4bd1e7249fa309e52db0cf428e094b9865cc` |
| Diseño Gestor IndexedDB | `9994edc7b96b3d3b841e88e6b04690eb941dad7d` |
| Diseño Gestor Transacciones | `9a54926cd84ab784b9d142989d43417d2d027674` |
| Diseño Gestor Backup/Restauración | `b7fce62d532012b3b0c5b3fe7c90fa688721b6e8` |
| Diseño Motor Migración | `783509dcba204a661044be7750e6b94acf40acec` |
| Diseño Gestor Concurrencia | `52ec8c3076ef465959afee5b1c8f58dd1641b521` |
| Modelo Datos y Migración | `02dbcfdbe60f2e7900dbe55c3ee9aa5fd3bb71f3` |
| Arquitectura Funcional | `848eda2d8b9c0aedc1ea2a21569ff784c92e594d` |
| Especificación Técnica A1 | `d29c27325793159a99940189daf9191e3a200015` |

## 3. Reevaluación de los 11 hallazgos anteriores

| Hallazgo | Estado | Evidencia / explicación |
|---|---|---|
| AUD-RCS-01 — índices commandReceipts | **RESUELTO EN REGISTRO** | La v0.2 usa campos definidos por el diseño de recibos: commandType, installationId, committedAt y resultId opcional. El diseño de transacciones define los tres primeros índices; resultId queda opcional, no contradictorio. |
| AUD-RCS-02 — meta en transacciones mutantes | **NO RESUELTO** | La v0.2 lo exige, pero el diseño de transacciones sigue listando stores ordinarios sin meta; el diseño de concurrencia mantiene la decisión como pendiente. |
| AUD-RCS-03 — evidencia migración en V2_FULL | **RESUELTO EN REGISTRO** | La v0.2 incluye los cuatro stores de evidencia cuando existen y prohíbe purgarlos por cierre. |
| AUD-RCS-04 — ciclo de vida post-COMMITTED | **PARCIAL** | Se fija conservación durable, pero la fila RCS-04 aún presenta permanencia vs exportación externa como decisión abierta. La decisión ya expresada en el cuerpo debería prevalecer o la alternativa externa debe quedar descrita como archivo adicional, no como opción que vuelve a abrir la conservación primaria. |
| AUD-RCS-05 — identidad legacyState | **PARCIAL / CONFLICTO NORMATIVO** | La v0.2 propone snapshotId como PK; A1 define legacyState con key. Se debe decidir si snapshotId es valor/campo y key la PK física, o tramitar enmienda A1. No se puede tener dos contratos de clave primaria. |
| AUD-RCS-06 — state y legacyState en backup | **RESUELTO EN REGISTRO** | Se define inclusión de state/main si existe, todos los snapshots legacyState y declaración explícita de ausencia. Falta propagación al diseño de backup. |
| AUD-RCS-07 — dataGeneration | **PARCIAL** | La v0.2 recomienda contador global y define incremento atómico, pero el diseño de transacciones no incluye meta/dataGeneration en sus matrices y concurrencia aún lo deja global vs dominio como pendiente. |
| AUD-RCS-08 — propiedad de meta | **RESUELTO EN REGISTRO** | Se añadió matriz de escritor autorizado y reglas de actualización por clave. Falta incorporar el contrato a los gestores subordinados. |
| AUD-RCS-09 — staging como store físico | **RESUELTO EN REGISTRO** | migrationStaging se retiró del catálogo de stores propuestos y quedó como alternativa no aprobada. Las menciones en perfiles describen contenido de paquete, no implican store físico obligatorio. |
| AUD-RCS-10 — etapas de migración | **PARCIAL** | Se añadió matriz por etapas, pero la etapa de perfilado puede persistir migrationRuns/issues y no especifica exactamente la fuente de persistencia cuando aún no se activó esquema V2. |
| AUD-RCS-11 — autoridad A1 | **RESUELTO EN REGISTRO** | La jerarquía ahora reconoce A1 como autoridad normativa superior en integridad y ciclo de vida. |

## 4. Nuevos hallazgos

### AUD-RCS2-01 — Contrato de clave primaria de legacyState contradice A1
**Severidad:** CRÍTICA

El Registro Canónico v0.2 propone `snapshotId` como clave primaria. La especificación A1 (tabla de stores, sección de esquema) define `legacyState` con keyPath `key`.

**Riesgo:** upgrade incompatible o esquema ambiguo. IndexedDB no permite cambiar keyPath de un object store existente sin recrearlo, y la recreación puede ser destructiva si no se planifica.

**Corrección requerida:** mantener provisionalmente `key` como keyPath para respetar A1. Definir `snapshotId` como campo de valor/identificador lógico, salvo que se apruebe una enmienda formal a A1 y una estrategia de migración estructural no destructiva.

### AUD-RCS2-02 — meta/dataGeneration no se propagó al contrato de transacciones
**Severidad:** CRÍTICA

El diseño de transacciones sigue describiendo los comandos ordinarios con `commandReceipts` y stores de dominio, sin `meta`. La sección de migración también mantiene como pendiente si los recibos por lote están en `migrationBatches` o `meta`. Concurrencia conserva una decisión previa a implementación.

**Riesgo:** la regla de control compartido del Registro Canónico no es implementable de forma coherente con los contratos vigentes. El contador global tampoco se incrementa bajo una primitiva común demostrable.

**Corrección requerida:** no basta con corregir el Registro. Debe aprobarse RCS-01 y, después, actualizar transacciones, concurrencia, IndexedDB y pruebas para que todas las mutaciones incluyan `meta` y actualicen `dataGeneration` de forma atómica. Si no se aprueba meta, debe diseñarse un store dedicado y actualizar todo el catálogo. No mantener ambos caminos ambiguos.

### AUD-RCS2-03 — Matriz de stores de IndexedDB no coincide con catálogo canónico
**Severidad:** ALTA

El diseño IndexedDB mantiene su propia tabla de stores físicos y no incluye expresamente `commandReceipts`, `migrationRuns`, `migrationBatches`, `migrationRecords` ni `migrationIssues` como parte cerrada del esquema. A1, por otra parte, contiene su propia definición parcial y `legacyState.key`.

**Riesgo:** la aplicación puede crear un esquema que no corresponda al registro, o el backup puede esperar stores que no existen en la versión estructural desplegada.

**Corrección requerida:** después de aprobar el Registro, actualizar el diseño IndexedDB y reconciliar A1 mediante enmienda si corresponde. Definir stores persistentes obligatorios, stores opcionales por capacidad/versión y datos externos de staging. No etiquetar un store como “incluido cuando existe” si su creación y versión no están definidas.

## 5. Otros puntos que aún requieren decisión

1. **RCS-01 / meta:** el registro lo recomienda, pero aún no es una decisión aprobada. Hay que aprobar expresamente el contrato común o cambiar a coordinación dedicada.
2. **RCS-04:** consolidar la decisión de conservación durable de los stores de migración; exportación externa puede ser redundancia, no alternativa a la copia primaria.
3. **RCS-05:** conciliar keyPath de legacyState con A1.
4. **RCS-08:** el contador global reduce ambigüedad de snapshot, pero debe probarse el coste de contención.
5. **RCS-10:** aclarar dónde se guardan resultados de perfilado antes de que el esquema V2 esté disponible.

## 6. Secuencia recomendada

1. Resolver formalmente la clave primaria de `legacyState` respetando A1.
2. Tomar decisión explícita sobre store de control: `meta` o `coordination`; no dejarlo como “propuesto” mientras otros requisitos dependen de él.
3. Si se aprueba `meta`, propagarlo al diseño de transacciones, concurrencia e IndexedDB; incluir `dataGeneration` en el contrato de cada mutación.
4. Definir stores de migración como persistentes obligatorios/condicionales y su versión estructural; staging temporal separado no debe mezclarse con esquema activo.
5. Corregir la fila RCS-04 y la matriz de perfilado.
6. Actualizar el diseño de backup para que sus perfiles coincidan con el catálogo.
7. Repetir auditoría de consistencia con nuevos SHA.

## 7. Límites

- Auditoría documental estática sobre los SHA listados.
- No se ejecutaron pruebas de navegador, IndexedDB, transacciones, backup ni restauración.
- No se inspeccionaron datos locales ni respaldos reales.
- No se modificó ningún documento durante esta auditoría.
- No se modificó código, `main`, motor matemático ni datos locales.
- No se autorizó implementación ni migración.

## 8. Conclusión

La v0.2 sí corrigió las contradicciones internas más evidentes del registro. Sin embargo, todavía no es una fuente única de verdad aplicable porque contradice el keyPath normativo de `legacyState` y sus contratos de control y stores aún no están reflejados en los diseños dependientes.

**Recomendación:** primero resolver `legacyState.key` y obtener decisión explícita sobre `meta`. Después propagar de manera coordinada a los diseños técnicos, no antes.
