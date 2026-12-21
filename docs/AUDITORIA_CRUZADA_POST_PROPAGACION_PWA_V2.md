# Auditoría cruzada posterior a la propagación — PWA V2

**Identificador:** AUD-X-PWA-V2-003  
**Versión:** 0.1  
**Fecha:** 2026-12-21  
**Rama auditada:** `feature/pwa-v2-motor-matematico`  
**Alcance:** Registro Canónico v0.3, seis documentos dependientes, arquitectura funcional y especificación A1.  
**Tipo:** auditoría documental estática; sin ejecución de código ni pruebas runtime.

## 1. Dictamen ejecutivo

**DICTAMEN: NO APTO PARA APROBACIÓN TÉCNICA NI IMPLEMENTACIÓN. La propagación de RCS-01 y de la identidad de legacyState es sustancial, pero no quedó completamente cerrada.**

La revisión confirma que los dos contratos principales ya aparecen en la mayoría de los diseños:
- `meta` como store de control compartido y `dataGeneration` global.
- `legacyState.key` como keyPath físico y `snapshotId` como identificador lógico con igualdad de valores.

Sin embargo, detecta **8 hallazgos**: 2 críticos, 4 altos y 2 medios. Los principales bloqueos son:
1. La especificación normativa A1 no ha sido reconciliada formalmente con el catálogo ampliado de stores y la estrategia de staging.
2. La regla de exclusión de ventas de prueba no está propagada a la Arquitectura Funcional ni al Modelo de Datos/Migración.
3. El diseño de transacciones conserva una ambigüedad en la aplicación de `meta` y `dataGeneration` a todos los comandos y a las transacciones de migración.
4. El diseño de backup contiene una duplicación de `meta` y aún no fija completamente la captura consistente ni la relación entre stores obligatorios y condicionales.

La edición de documentos subordinados no convierte las decisiones en una arquitectura probada. No se ejecutaron prototipos.

## 2. Documentos y SHA auditados

| Documento | SHA leído |
|---|---|
| Registro Canónico Stores v0.3 | `a71911d3d8c0e63036fd2bdc93f4ed3f92434d31` |
| Segunda auditoría del Registro | `a62854af92d4b8ae79ddc646caf4f8c4905901d2` |
| Informe de propagación | `878eb545c9cd616031441b0b6b55197c79e1f9a4` |
| Diseño Gestor IndexedDB | `041839bd1bc7f0920549f958eea6ef06f47b33be` |
| Diseño Gestor Transacciones/Idempotencia | `60ab7306df6a05baf3a299711b19983635c1303b` |
| Diseño Gestor Concurrencia | `99572ee0226e01f13ca3df1c4d4e69a807ee09f9` |
| Diseño Gestor Backups/Restauración | `bb898428c153ed59d98fbacdab15678a37be6d97` |
| Diseño Motor Migración | `2d7369ffee93e79dfcb4e6231fd5600c5cc178df` |
| Modelo Datos y Migración | `6a0af50488ddf67eef10540177d1efee88256595` |
| Arquitectura Funcional | `848eda2d8b9c0aedc1ea2a21569ff784c92e594d` |
| Especificación Técnica A1 | `d29c27325793159a99940189daf9191e3a200015` |

## 3. Matriz de consistencia

| Contrato | Resultado |
|---|---|
| `legacyState.key === snapshotId` | Consistente en Registro, IndexedDB, backup, migración y modelo de datos. A1 conserva `key` como keyPath. |
| `meta` compartido en mutaciones | Propagado a transacciones, concurrencia, IndexedDB, migración y modelo de datos; falta aclarar excepciones/alcance exacto en todos los flujos. |
| `dataGeneration` global | Decisión repetida correctamente; cobertura exacta de toda mutación y captura snapshot todavía no demostradas. |
| `commandReceipts` | Presente en catálogo y diseños; retención y versión estructural pendientes. |
| Stores de evidencia migratoria | Propagados a Registro, IndexedDB, backup, migración y modelo de datos; no reconciliados formalmente con A1 ni con el esquema físico/versionado final. |
| Staging | Registro excluye `migrationStaging` de base activa; migración prefiere base temporal/paralela. A1 todavía describe visibilidad de staging dentro del esquema migrado sin contrato equivalente de base paralela/selector. |
| Ventas de prueba | Regla aparece en Registro, migración y concurrencia, pero no en Arquitectura Funcional ni en Modelo de Datos/Migración. |
| Backup V2 | Catálogo ampliado, pero lista duplicada de `meta` y matriz de stores necesita reconciliación. |

## 4. Hallazgos

### AUD-X3-01 — A1 no reconciliada con el catálogo canónico ampliado
**Severidad: CRÍTICA**

A1 conserva un esquema base que enumera `meta`, stores de dominio y `legacyState`, pero no incorpora formalmente `commandReceipts` ni los cuatro stores de evidencia de migración. El Registro v0.3 los trata como parte del catálogo de persistencia. Además, A1 describe conversión por lotes y visibilidad controlada hasta `COMMITTED`, mientras que el diseño de migración posterior prefiere una base temporal/paralela y no crea stores staging en la base activa.

**Riesgo:** dos fuentes normativas pueden producir bases distintas y estrategias de activación incompatibles. Un diseño de implementación podría omitir stores requeridos o aplicar una actualización de esquema incompatible.

**Corrección requerida:** emitir una enmienda formal a A1 que:
- declare el Registro Canónico v0.3 autoridad de catálogo físico;
- incorpore stores técnicos y de evidencia con su clasificación;
- mantenga `legacyState.key` como keyPath;
- describa la estrategia elegida de staging/base paralela y el selector de activación;
- separe versión estructural de estado de migración.
No cambiar A1 silenciosamente ni asumir que una referencia en documentos subordinados lo enmienda.

### AUD-X3-02 — Ventas de prueba no excluidas en Arquitectura Funcional ni Modelo de Datos/Migración
**Severidad: CRÍTICA**

El Registro, Motor de Migración y Gestor de Concurrencia contienen la excepción: las ventas de prueba actuales y sus líneas se preservan en snapshots, pero no generan ventas históricas operativas, piezas `SOLD`, órdenes ni movimientos. Sin embargo:
- Arquitectura Funcional no contiene la excepción.
- Modelo de Datos/Migración todavía indica genéricamente que cada línea histórica de venta crea una pieza `SOLD` y una venta confirmada.

**Riesgo:** el documento de modelo de datos puede volver a introducir stock ficticio y datos de prueba en el modelo operativo durante una futura migración.

**Corrección requerida:** propagar literalmente la regla de precedencia y la clasificación `EXCLUDED_TEST_DATA` a ambos documentos. Aclarar que la regla específica para las ventas de prueba actuales prevalece sobre la regla genérica de ventas comerciales históricas verificadas.

### AUD-X3-03 — Contrato de `meta` y `dataGeneration` no está cerrado para cada clase de transacción
**Severidad: ALTA**

El diseño de transacciones exige `meta` en las mutaciones ordinarias y declara el incremento de `dataGeneration` cuando se alteran datos cubiertos. Pero:
- las tablas de stores mínimos no incluyen `meta` por fila y dependen de una nota global;
- el diseño de migración menciona `meta` para algunas etapas, pero el perfilado de fuente puede escribir `migrationRuns`/`migrationIssues` sin precisar si esa escritura está en la misma base activa, base temporal o repositorio de staging;
- el Registro permite lectura readonly de fuente y registro condicional de perfilado, pero no distingue con precisión el contador de generación del conjunto operativo y del entorno de staging.

**Riesgo:** incremento incorrecto de generación, omisiones en alguna mutación, o transacciones que intenten incluir `meta` de una base distinta a los stores de staging/destino.

**Corrección requerida:** añadir una matriz exhaustiva por operación que distinga:
1. mutaciones del modelo operativo activo;
2. mutaciones de evidencia técnica en la base activa;
3. operaciones en base temporal/paralela;
4. lecturas puras de fuente.
Definir qué conjunto de datos cubre `dataGeneration`; incrementar solo cuando cambie ese conjunto y siempre atómicamente en la base que lo contiene. Toda escritura durable de evidencia en la base activa debe respetar el control de mantenimiento, aunque no necesariamente deba invalidar una generación de datos de negocio si se define expresamente como excluida del snapshot operativo.

### AUD-X3-04 — Staging y activación paralela siguen sin contrato completo
**Severidad: ALTA**

El Registro excluye `migrationStaging` y stores `*_staging` del esquema activo. El Motor de Migración prefiere base temporal/paralela, pero deja el selector de base activa como asunto por prototipar. A1, sin embargo, describe los lotes y su invisibilidad antes de `COMMITTED` en un mismo esquema.

**Riesgo:** no está definido cómo la aplicación identifica la base activa, cómo se evita que pestañas antiguas escriban en la base anterior, cómo se conmuta de forma atómica ni cómo se recupera si el proceso se interrumpe durante la activación.

**Corrección requerida:** diseñar y prototipar una única estrategia:
- staging aislado en base paralela con selector/versionado de base activa; o
- stores destino dentro de la misma base con aislamiento transaccional y filtro verificable.
No mezclar ambas estrategias en el diseño final. Definir fencing, compatibilidad de pestañas, service worker y recuperación de activación.

### AUD-X3-05 — Catálogo de backup duplicado e incompleto en su semántica
**Severidad: ALTA**

El diseño de backup lista `meta` dos veces. Además, define los cuatro stores de migración como parte del perfil si existen, mientras que el Registro los describe como parte del catálogo persistente y en la matriz V2_FULL los clasifica como condicionales si existen. No está formalizado qué stores son obligatorios aunque estén vacíos y cuáles son condicionales por capacidad/versión.

**Riesgo:** exportaciones incompletas etiquetadas como `V2_FULL`, validadores incompatibles y restauraciones que no reconstruyan la misma estructura.

**Corrección requerida:** una tabla canónica única por `schemaVersion` que marque store obligatorio, condicional, excluido o temporal. Eliminar la duplicación de `meta`. En `V2_FULL`, stores obligatorios deben existir aunque estén vacíos; para stores condicionales, el manifiesto debe declarar presencia/ausencia y motivo.

### AUD-X3-06 — Identidad y unicidad de checkpoints de migración insuficientemente implementables
**Severidad: ALTA**

El Registro define `migrationBatches.batchId` como PK y unicidad lógica de `[migrationId, batchNumber]` validada transaccionalmente. El diseño de migración identifica lotes con `migrationId + batchId`, mientras que el diseño de transacciones todavía describe la clave como `migrationId + batchId` sin cerrar una única clave primaria física ni índice compuesto único.

**Riesgo:** dos lotes del mismo intento pueden compartir número o reanudarse con identidades ambiguas si el ID se genera de forma inconsistente.

**Corrección requerida:** elegir una clave física determinista (por ejemplo, `batchId` global determinista) y crear índice compuesto único `[migrationId, batchNumber]`, o utilizar clave compuesta como PK. Unificar fórmula de identidad, reanudación y fingerprint en los tres documentos.

### AUD-X3-07 — Matriz de stores de transacciones no expresa visiblemente `meta` por operación
**Severidad: MEDIA**

La nota global del diseño de transacciones afirma que todas las filas incluyen `meta`, pero la columna “Stores mínimos” de cada fila no lo muestra. El Registro sí lo enumera explícitamente. Esto puede provocar que lectores o implementadores utilicen solo la tabla.

**Riesgo:** omisión por interpretación o generación automática de transacciones desde la tabla.

**Corrección requerida:** añadir `meta` literalmente en cada fila o dividir la columna en “Stores obligatorios comunes” y “Stores específicos”. La tabla debe ser autosuficiente sin depender de una nota distante.

### AUD-X3-08 — `legacyState` aparece con índice secundario snapshotId no definido en A1
**Severidad: MEDIA**

El diseño IndexedDB añade `snapshotId` como índice secundario, pero el Registro lo enumera como campo/identificador lógico sin cerrar si requiere índice. A1 solo fija el keyPath `key`.

**Riesgo:** discrepancia menor de esquema, especialmente si la búsqueda de snapshots usa key directo y el índice es innecesario.

**Corrección requerida:** dado que `key === snapshotId`, consultar snapshots directamente por key y no crear índice duplicado. Si se mantiene índice secundario, justificar consulta y declararlo en el Registro Canónico.

## 5. Decisiones y correcciones recomendadas, por orden

1. Emitir enmienda A2 a A1 para catálogo físico y estrategia de migración/staging.
2. Corregir Arquitectura Funcional y Modelo de Datos/Migración con exclusión de ventas de prueba.
3. Definir alcance exacto de `dataGeneration` y matriz de transacciones de aplicación, evidencia y staging.
4. Resolver estrategia única de staging/activación paralela, incluyendo selector, pestañas y service worker.
5. Normalizar tabla de stores obligatorios/condicionales por `schemaVersion` y corregir backup.
6. Cerrar PK/índice compuesto y determinismo de `migrationBatches`.
7. Hacer autosuficiente la matriz de transacciones e índices de `legacyState`.
8. Repetir auditoría completa sobre nuevos SHA.

## 6. Estado de los dos puntos resueltos previamente

- **legacyState:** resuelto documentalmente en cuanto a identidad: `key === snapshotId`, con keyPath físico `key`. Falta eliminar/justificar el índice secundario redundante y formalizarlo en A2.
- **meta:** decisión de arquitectura documentalmente propagada. Falta cerrar cobertura de todas las escrituras, distinguir datos operativos frente a staging/evidencia y probar el arbitraje real con IndexedDB.

## 7. Límites de auditoría

- Revisión estática de documentos recuperados de la rama indicada y de los SHA listados.
- No se ejecutó código, pruebas de navegador, IndexedDB, backups ni restauración.
- No se inspeccionaron datos locales ni fuentes reales.
- No se modificó código, `main`, Android ni motor matemático.
- No se aprobó implementación ni migración.

**Conclusión:** la propagación fue útil, pero aún no es una arquitectura documental cerrada. El siguiente trabajo debe resolver los hallazgos críticos AUD-X3-01 y AUD-X3-02 antes de seguir refinando contratos técnicos.
