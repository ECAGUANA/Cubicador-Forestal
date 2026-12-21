# Auditoría de consistencia — Registro Canónico de Stores PWA V2

**Identificador:** AUD-RCS-PWA-V2-001  
**Versión:** 0.1  
**Fecha:** 2026-12-21  
**Estado:** auditoría documental estática completada; correcciones pendientes  
**Rama auditada:** `feature/pwa-v2-motor-matematico`  
**Registro auditado:** `docs/REGISTRO_CANONICO_STORES_PWA_V2.md`  
**Alcance:** registro canónico contrastado con cinco diseños técnicos, modelo de datos y arquitectura funcional. No se ejecutaron pruebas de navegador ni se inspeccionaron bases locales.

## 1. Dictamen ejecutivo

**DICTAMEN: NO APTO PARA APROBACIÓN TÉCNICA TODAVÍA.**

El Registro Canónico mejora la coherencia documental y recoge la mayoría de stores mencionados, pero la comparación detecta contradicciones de contrato y omisiones que deben resolverse antes de declararlo fuente única de verdad.

Hallazgos:
- 2 críticos;
- 5 altos;
- 4 medios.

No se modificó el registro auditado ni los documentos de origen durante esta auditoría. No se modificó código, `main`, motor matemático ni datos locales. No se ejecutó migración ni restauración.

## 2. Fuentes contrastadas

| Documento | Blob SHA auditado |
|---|---|
| `REGISTRO_CANONICO_STORES_PWA_V2.md` | `90b97dae2fc2e2931ba3e1a69c216666fa672c64` |
| `DISENO_TECNICO_GESTOR_INDEXEDDB_PWA_V2.md` | `9994edc7b96b3d3b841e88e6b04690eb941dad7d` |
| `DISENO_TECNICO_GESTOR_TRANSACCIONES_IDEMPOTENCIA_PWA_V2.md` | `9a54926cd84ab784b9d142989d43417d2d027674` |
| `DISENO_TECNICO_GESTOR_RESPALDOS_RESTAURACION_PWA_V2.md` | `b7fce62d532012b3b0c5b3fe7c90fa688721b6e8` |
| `DISENO_TECNICO_MOTOR_MIGRACION_V1_V2_PWA.md` | `783509dcba204a661044be7750e6b94acf40acec` |
| `DISENO_TECNICO_GESTOR_CONCURRENCIA_MULTIPestana_PWA_V2.md` | `52ec8c3076ef465959afee5b1c8f58dd1641b521` |
| `MODELO_DATOS_Y_MIGRACION_PWA_V2.md` | `02dbcfdbe60f2e7900dbe55c3ee9aa5fd3bb71f3` |
| `ARQUITECTURA_FUNCIONAL_PWA_V2.md` | `848eda2d8b9c0aedc1ea2a21569ff784c92e594d` |
| `ESPECIFICACION_TECNICA_INTEGRIDAD_Y_MIGRACION_PWA_V2.md` | `d29c27325793159a99940189daf9191e3a200015` |

Los SHA identifican las versiones leídas; cualquier edición posterior exige repetir las comprobaciones afectadas.

## 3. Hallazgos críticos

### AUD-RCS-01 — El índice de commandReceipts no coincide con su contrato de campos
**Severidad:** CRÍTICA

El Registro Canónico propone índices `createdAt` y `entityId` para `commandReceipts`. El diseño de idempotencia define `committedAt` y `resultId`, y no define `createdAt` ni `entityId` en el recibo.

**Riesgo:** crear índices sobre campos inexistentes o no poblados; consultas incompletas y esquema divergente entre gestor IndexedDB y gestor de transacciones.

**Corrección requerida:** alinear los índices con los campos canónicos reales. Como mínimo, revisar `commandType`, `installationId` y `committedAt`; decidir si `resultId` necesita índice. No introducir alias de campo sin una decisión de modelo.

### AUD-RCS-02 — El store de control común no está incorporado al contrato de transacciones
**Severidad:** CRÍTICA

El Registro Canónico establece que toda transacción mutante debe incluir `meta` para arbitrar con el mantenimiento. Sin embargo, las tablas de stores mínimos del diseño de transacciones no incluyen `meta` en los comandos ordinarios; incluyen `commandReceipts` y stores de dominio.

**Riesgo:** una adquisición de mantenimiento sobre `meta` no se serializa necesariamente con comandos que no incluyan ese store. La barrera de mantenimiento podría ser atravesada por una escritura concurrente.

**Corrección requerida:** una vez aprobada la decisión RCS-01, actualizar el contrato de transacciones para incluir el store de control en todas las escrituras mutantes, con comprobación de mantenimiento dentro de la misma transacción. Actualizar también matriz de pruebas y gestores consumidores. No basta con mencionarlo en el registro.

## 4. Hallazgos altos

### AUD-RCS-03 — El perfil V2_FULL no resuelve la conservación de los registros de migración
**Severidad:** ALTA

La matriz del registro deja `migrationRecords` y `migrationIssues` pendientes para `V2_FULL`, y excluye `migrationRuns`/`migrationBatches` bajo condiciones aún no definidas. El diseño de backup exige cobertura de los stores necesarios para reconstruir el estado y prohíbe excluir recibos, auditoría, movimientos o datos históricos por considerarlos auxiliares. El registro promete que lo excluido permanecerá en un almacén de recuperación, pero no identifica ese almacén ni el mecanismo de exportación/retención.

**Riesgo:** perder procedencia, anomalías o evidencia de migración al rotar o perder el paquete MIGRATION_RECOVERY.

**Corrección requerida:** definir si los registros de migración son parte permanente del estado auditable V2, si se archivan en un paquete externo verificable o si se conservan en un almacén durable separado. La exclusión de V2_FULL debe tener destino, retención y restauración definidos.

### AUD-RCS-04 — Falta separar los datos operativos de la recuperación del proceso de migración
**Severidad:** ALTA

El registro presenta stores de migración como stores IndexedDB candidatos y, a la vez, plantea que algunos se excluyan del backup V2 completo. No define qué ocurre tras COMMITTED: si permanecen en la misma base, se archivan, se exportan o se eliminan (esta última opción no está autorizada).

**Riesgo:** estados de migración huérfanos, pérdida de trazabilidad y alcance de backup ambiguo después del cierre.

**Corrección requerida:** definir ciclo de vida post-COMMITTED y propiedad de cada registro. Ninguna purga debe inferirse de la exclusión de un perfil.

### AUD-RCS-05 — `legacyState` no tiene contrato de identidad ni relación con `state/main`
**Severidad:** ALTA

El registro deja la clave primaria de `legacyState` como `id` o clave estable pendiente. El diseño de IndexedDB dice que `legacyState` conserva una copia identificable del snapshot cuando migración lo disponga; el diseño de backup incluye `legacyState` y opcionalmente `state`.

**Riesgo:** duplicación de snapshots, sobrescritura accidental, imposibilidad de identificar fuente/captura o confusión entre copia de legado y origen V1.

**Corrección requerida:** definir cardinalidad y clave estable (por ejemplo, identidad de snapshot/backup más fuente), campos mínimos de procedencia, inmutabilidad y política de múltiples snapshots. Mantener `state/main` como origen V1 intacto.

### AUD-RCS-06 — La clasificación de state y legacyState en perfiles de backup es ambigua
**Severidad:** ALTA

La matriz marca `state` como condicional en V2_FULL y `legacyState` también condicional, pero no establece una regla inequívoca para instalaciones migradas con ambos presentes, ni para instalaciones nuevas V2 sin legado.

**Riesgo:** dos backups V2_FULL con garantías diferentes bajo la misma etiqueta o pérdida accidental del snapshot original.

**Corrección requerida:** definir perfiles por versión/origen y reglas explícitas: si el legado existe, qué snapshot se conserva, si se incluye en V2_FULL o en un paquete legado asociado, y cómo el manifiesto demuestra su presencia/ausencia justificada.

### AUD-RCS-07 — El contrato de dataGeneration está incompleto respecto de las transacciones
**Severidad:** ALTA

El registro coloca `dataGeneration` en `meta` y exige incremento en cada comando mutante. El diseño de concurrencia lo propone, pero deja pendiente si es global o por dominio. El diseño de transacciones no incluye una regla completa para su lectura/incremento ni prueba de que todas las mutaciones lo actualizan.

**Riesgo:** snapshots por generación que aparenten consistencia sin cubrir todas las escrituras, o contención global innecesaria.

**Corrección requerida:** decidir alcance y definir una única primitiva transaccional que actualice generación en todos los comandos aplicables. Si no se usa para snapshot, documentar el mecanismo alternativo y retirar afirmaciones de garantía basadas en ella.

## 5. Hallazgos medios

### AUD-RCS-08 — `meta` tiene propiedad compartida sin contrato de campos ni separación de responsabilidades
**Severidad:** MEDIA

El registro asigna `meta` al gestor IndexedDB y a concurrencia, además de migración y activación. Varios componentes escriben claves distintas, pero no existe todavía un contrato de propiedad por clave, política de actualización ni validación de concurrencia para metadatos.

**Riesgo:** un gestor sobrescribe claves ajenas o dos componentes interpretan de manera distinta el estado.

**Corrección requerida:** matriz de propiedad por clave, escritor autorizado, lectores, transiciones válidas y mecanismo de actualización. El gestor IndexedDB solo inicializa/actualiza claves estructurales de su propiedad.

### AUD-RCS-09 — El registro mezcla stores físicos con alternativas de staging aún no resueltas
**Severidad:** MEDIA

`migrationStaging` figura en el catálogo como store de staging, aunque el propio texto dice que es un nombre genérico no aprobado y que se prefiere base temporal/paralela. La matriz de backup también lo lista condicionalmente como si pudiera formar parte del esquema.

**Riesgo:** lectores del documento pueden tratarlo como store obligatorio o asumir una estructura inexistente.

**Corrección requerida:** moverlo a una sección exclusiva de alternativas fuera del catálogo de stores propuestos para esquema; la matriz debe identificarlo como “no aplicable hasta decisión” y no como store existente.

### AUD-RCS-10 — La matriz de transacciones omite stores de migración para etapas de descubrimiento, perfilado y validación
**Severidad:** MEDIA

La fila “Lote de migración” enumera stores, pero no diferencia etapas de lectura, staging, conciliación y activación. El diseño de migración tiene fases separadas y puede necesitar registros de issues/procedencia incluso cuando no hay lote convertido.

**Riesgo:** el conjunto de stores de cada fase no será reproducible y puede incluir escrituras no atómicas o no auditadas.

**Corrección requerida:** definir matrices por etapa, distinguiendo operaciones readonly de transacciones readwrite, y precisar qué store se escribe en cada transición.

### AUD-RCS-11 — La jerarquía documental propuesta no incorpora explícitamente la especificación técnica A1
**Severidad:** MEDIA

La jerarquía enumera decisiones funcionales, registro, diseños técnicos y pruebas/evidencias, pero no sitúa explícitamente la especificación técnica A1 que contiene requisitos obligatorios de integridad, fuentes, backups y criterios de aprobación.

**Riesgo:** conflicto de autoridad entre Registro Canónico y requisitos A1; puede interpretarse que el registro reemplaza requisitos de integridad que no trata.

**Corrección requerida:** incluir la especificación A1 como autoridad normativa de integridad y seguridad del ciclo de vida. El registro solo gobierna catálogo, claves, índices, clasificación y perfiles de stores; no puede rebajar A1.

## 6. Verificaciones positivas

1. El registro incorpora los stores de dominio definidos en el modelo de datos y en el diseño IndexedDB.
2. `commandReceipts` aparece como store separado, coherente con la decisión de no convertir `auditEvents` en mecanismo de deduplicación.
3. El registro evita aprobar prematuramente `coordination`, `sales` y `dataGeneration` como stores físicos.
4. La distinción entre órdenes, reservas y salidas de inventario se conserva en la matriz funcional.
5. La regla de ventas de prueba se expresa correctamente en el registro: preservar snapshots, excluir esos datos del modelo operativo y no recrear piezas SOLD ni movimientos desde ellos.
6. El registro no modifica ni cuestiona las fórmulas matemáticas aprobadas.

## 7. Puertas de corrección recomendadas

Orden sugerido, sin implementar código:

1. Corregir AUD-RCS-01: campos e índices de `commandReceipts`.
2. Resolver AUD-RCS-02: store de control compartido y alcance obligatorio de transacciones.
3. Cerrar ciclo de vida y respaldo de stores de migración (AUD-RCS-03 y 04).
4. Definir identidad/procedencia de `legacyState` y reglas de perfiles (AUD-RCS-05 y 06).
5. Cerrar `dataGeneration` (AUD-RCS-07).
6. Completar propiedad de `meta`, separar staging alternativo, matrices por etapa y jerarquía normativa (AUD-RCS-08 a 11).
7. Repetir auditoría de consistencia y actualizar los documentos subordinados solo después de que el registro supere la revisión.

## 8. Límites de la auditoría

- Auditoría documental/estática sobre los SHA indicados.
- No se ejecutaron pruebas de IndexedDB, navegador, concurrencia, backup o restauración.
- No se inspeccionaron datos locales ni respaldos reales.
- No se implementaron cambios.
- No se autorizó migración.
- `main`, código PWA, motor matemático y proyecto Android permanecen fuera de cambios.

## 9. Conclusión

El Registro Canónico es una base útil, pero todavía no puede actuar como fuente única de verdad aprobada. Los dos bloqueos prioritarios son la discordancia del esquema de `commandReceipts` y la ausencia de `meta` en los conjuntos transaccionales ordinarios. Después deben cerrarse el ciclo de vida de la evidencia de migración y la identidad del snapshot legado.

**Recomendación:** corregir primero estos contratos documentales, sin actualizar en paralelo los siete documentos subordinados. Una vez corregido el registro, repetir auditoría cruzada y entonces propagar la versión aprobada a los diseños.
