# Diseño técnico — Motor de migración V1 → V2 PWA

**Estado:** propuesta de diseño para revisión; no implementada ni aprobada para migración real  
**Ámbito:** exclusivamente Cubicador Forestal PWA V2  
**Rama objetivo:** `feature/pwa-v2-motor-matematico`  
**Documentos relacionados:** modelo de datos, especificación técnica A1, diseños IndexedDB, transacciones/idempotencia y respaldos/restauración.  
**Restricciones:** no modificar `main), código de aplicación, motor matemático ni datos locales; no ejecutar migración real. Android queda fuera del alcance.

---

## 1. Objetivo

Definir un proceso controlado, no destructivo, repetible y verificable para convertir los datos legados de Cubicador Forestal PWA al modelo V2.

El motor debe:
- identificar y perfilar las variantes reales de origen;
- preservar el snapshot original sin alteraciones;
- convertir solo los registros cuyo significado pueda demostrarse;
- mantener trazabilidad entre cada registro de origen y sus registros destino;
- procesar por lotes reanudables e idempotentes;
- no crear stock disponible a partir de ventas históricas;
- excluir del modelo operativo V2 las ventas de prueba registradas en la instalación actual, sin convertirlas en ventas históricas ni en piezas `SOLD`;
- conciliar conteos, importes, PT, volúmenes y referencias;
- impedir la activación V2 si existe una diferencia no explicada;
- permitir diagnóstico y recuperación sin rollback destructivo.

La migración no debe “limpiar” ni reinterpretar los datos para hacerlos encajar. Los datos ambiguos se conservan y reportan; no se inventan valores.

## 2. Principios obligatorios

1. **Fuente inmutable:** el estado legado original se conserva byte/lógicamente intacto y con identidad de origen.
2. **Migración separada del upgrade estructural:** `onupgradeneeded` crea estructura; el motor convierte datos después.
3. **No activación prematura:** los datos V2 permanecen en staging hasta que todas las validaciones pasen.
4. **Idempotencia por registro y lote:** reanudar no duplica entidades ni operaciones.
5. **Trazabilidad bidireccional:** cada destino migrado permite identificar su fuente; cada fuente procesada tiene resultado explícito.
6. **No inferencia de stock:** las líneas históricas de ventas se convierten a piezas `SOLD), procedencia `MIGRATED_SALE). No se infiere stock previo disponible.
7. **No recálculo:** no recalcular mediciones, volúmenes, PT, importes ni precios históricos para sustituir valores persistidos.
8. **Conservación de desconocidos:** campos faltantes/desconocidos se conservan en el legado y se reportan; no se rellenan por suposición.
9. **Atomicidad por lote:** registros del lote y recibo del lote se confirman juntos.
10. **Activación fail-closed:** la conversión puede alcanzar `migrationStatus=COMMITTED` en el destino aislado tras validar; la activación de la base operativa es un proceso separado, multi-etapa, gobernado por el registro de control A3. No se afirma atomicidad entre bases.
11. **Abortar ante ambigüedad crítica:** no forzar conversión de registros cuya identidad, importe o relación no pueda resolverse.
12. **Separación de instalaciones:** no combinar datos de instalaciones distintas salvo proceso de fusión independiente, explícito y aprobado.

## 3. Hallazgos de origen conocidos y límites

El modelo actual inspeccionado describe una base IndexedDB `CubicadorForestalDB), versión 1, con store `state), clave `main), y un objeto de estado que contiene `buyers`, `prices`, `sales), `species` y `version). Las piezas se construyen en `draft) y pasan a `sale.lines) al guardar venta; el inventario visible se deriva de líneas de ventas. El código actual permite eliminar ventas del arreglo.

Esto implica:
- el legado no tiene un inventario físico independiente;
- una pieza que nunca fue incluida en una venta puede no existir como registro persistido;
- una venta borrada puede no estar disponible en la base actual;
- el motor solo puede migrar lo que realmente exista en la fuente seleccionada;
- los backups de distintas versiones pueden tener estructuras diferentes.

**Límite:** la descripción anterior es una caracterización de la versión auditada, no una garantía de que todos los backups históricos tengan idéntica estructura. Es obligatorio perfilar el corpus anonimizado antes de autorizar migración real.

## 4. Fuentes de migración y precedencia

El motor no decide silenciosamente qué fuente prevalece. Debe inventariar:
- IndexedDB: base, versión, stores y registros;
- localStorage: claves relevantes y estado serializable;
- backup V1 seleccionado;
- metadatos de instalación/versión disponibles.

Matriz de decisión:

| IndexedDB | localStorage | Acción |
|---|---|---|
| Tiene state/main | Ausente | Candidato principal; preservar y perfilar. |
| Vacío | Tiene estado | No ignorar; preservar como fuente candidata y requerir decisión. |
| Tiene estado | Tiene estado idéntico verificable | Registrar equivalencia; usar fuente elegida explícitamente. |
| Tiene estado | Tiene estado distinto | Bloquear migración automática; generar informe comparativo. |
| Sin acceso | Tiene estado/backup | No declarar que IndexedDB fue migrado; usar flujo de importación de fuente explícita. |
| Varias fuentes/backs | Variantes o fechas distintas | No fusionar automáticamente; exigir selección y justificar. |

Si hay conflicto, preservar todas las fuentes mediante backups separados. No fusionar ventas o líneas automáticamente.

## 5.0 Contrato normativo de staging y activación (A3)

La autoridad de requisitos es la Especificación Técnica A3; el catálogo físico lo gobierna el Registro Canónico v0.3. Este diseño no crea stores ni modifica claves/indexes.

**Destino:** el prototipo de referencia utilizará una base IndexedDB paralela aislada, identificada de forma única por instalación/intento. Es una arquitectura candidata, no una decisión de implementación aprobada. El destino mantiene su propio `meta`, `dataGeneration`, esquema, recibos de lote y registros de migración. Ninguna consulta operativa accede al destino antes de activación.

**Registro de control:** el selector vive en una base IndexedDB de control separada (`CubicadorForestalControl`, nombre lógico propuesto), no en el catálogo de stores de dominio. Su registro de activación contiene como mínimo installationId, activationId, estado, sourceDatabaseName, targetDatabaseName, targetSchemaId/schemaVersion, targetDataGeneration, migrationId, fencingToken y marcas temporales/evidencias. Estados y protocolo completos: Especificación Técnica A3, C.2.

**Secuencia obligatoria:**
1. PREPARED: destino completo, manifiesto y conciliaciones listos; mantenimiento exclusivo adquirido en fuente.
2. QUIESCING: comandos nuevos bloqueados; comandos en curso terminados/abortados; pestañas notificadas y conexiones cerradas cooperativamente.
3. SOURCE_FENCED: `meta` de fuente marca `RETIRED_READ_ONLY` con activationId/fencingToken. Toda transacción mutante valida ese estado en su propia transacción y rechaza escrituras.
4. SELECTOR_SWITCHED: registro de control apunta al destino en estado VERIFYING_TARGET; esto no habilita operaciones.
5. VERIFYING_TARGET: abrir destino y verificar schema, migrationId, generación, manifiesto, conciliaciones y build; registrar acuse durable del arranque.
6. COMMITTED: solo después del acuse, registrar activación comprometida. Pestañas revalidan control y base antes de habilitar comandos.

IndexedDB no ofrece atomicidad entre bases distintas. Por tanto, no se afirmará que el selector y las bases cambian en una única transacción. Cualquier interrupción después de SOURCE_FENCED y antes de COMMITTED deja la aplicación en recuperación de solo lectura; no se reactiva automáticamente la fuente ni se habilita el destino por inferencia. La fuente se conserva retirada y el destino se preserva para diagnóstico/reanudación.

**No confundir estados:** `migrationStatus=COMMITTED` del proceso de conversión y `activationStatus=COMMITTED` del registro de control son estados distintos. El primero acredita conversión/conciliación; el segundo acredita cambio de base activa y arranque verificado.

### 5.0.1 Gate de compatibilidad del shell legado

No iniciar quiesce ni activación hasta verificar que la versión puente de PWA y Service Worker está desplegada y que los clientes activos/recuperables consultan el registro de control. El código V1 actualmente auditado no debe presumirse compatible con el selector A3. Clientes offline, suspendidos o con shell antiguo bloquean la activación; se exige actualización/verificación o procedimiento seguro de cierre antes de continuar. Si no se puede demostrar que todos los clientes capaces de escribir están cercados, no se migra.

## 5. Modelo de staging y stores auxiliares

El catálogo de persistencia se rige por el Registro Canónico v0.3. Incluye stores operativos, `meta`, `commandReceipts`, `legacyState` y evidencia durable de migración (`migrationRuns`, `migrationBatches`, `migrationRecords`, `migrationIssues`). Toda transacción mutante incluye `meta` en readwrite; los lotes se registran en `migrationBatches` y no en `meta`/`commandReceipts`.

Los siguientes stores de evidencia de migración forman parte del catálogo canónico; su presencia/versionado estructural debe definirse en el esquema aprobado:
- `migrationRuns`: cabecera de cada intento;
- `migrationBatches`: recibos por lote;
- `migrationRecords`: mapa de procedencia por registro fuente;
- `migrationIssues`: anomalías y excepciones detectadas;
- Staging físico: **no se aprueba `migrationStaging` ni stores `*_staging` en la base activa**. Se prefiere base temporal/paralela aislada o staging externo al esquema activo; requiere prototipo y decisión posterior.

No se recomienda mezclar datos staging con datos V2 activos sin una separación verificable. Hay dos alternativas:

**Alternativa A — stores destino compartidos con campo migrationId:** reduce duplicación de esquema, pero cada consulta operativa debe filtrar correctamente registros no comprometidos; alto riesgo de fuga de staging.

**Alternativa B — stores staging separados:** aislamiento más claro, pero duplica estructura y requiere una promoción final o un selector de conjunto activo.

**Recomendación provisional:** preferir staging aislado o base temporal paralela y activación mediante selector de base/modelo. No elegir hasta prototipar límites reales de IndexedDB y el gestor de respaldos.

## 6. Identidad y trazabilidad de registros

Cada registro de origen se identifica mediante una clave de origen estable, por ejemplo:
- `sourceDatabaseId) o identificador de backup;
- store/colección de origen;
- clave primaria de origen;
- ruta estable dentro del objeto cuando la fuente es un documento único;
- índice estable solo cuando no existe ID y el orden del array está preservado.

Clave lógica:
`sourceRecordKey = sourceId + sourceStore + sourcePrimaryKey/path`

Cada destino recibe ID determinista:
`targetId = UUIDv5(namespaceMigration, sourceRecordKey + entityType)`
o un mecanismo determinista equivalente aprobado.

No usar índices de array como identidad si el array puede reordenarse o mutar entre backups. Si no hay ID de línea, el índice estable se acompaña de hash del snapshot de línea y ubicación dentro de venta.

Store `migrationRecords` (registro durable del catálogo canónico):
- `migrationId);
- `sourceRecordKey);
- `sourceType);
- `sourceFingerprint);
- `targetEntityType);
- `targetIds[]);
- `status): `MAPPED`, `SKIPPED_WITH_REASON), `ISSUE), `CONVERTED);
- `issueIds[]);
- `batchId);
- `convertedAt).

Restricción: la misma clave de origen no puede mapearse dos veces de manera incompatible dentro de un mismo `migrationId). Si el fingerprint cambia, detener el lote y abrir conflicto.

## 7. Perfilado previo obligatorio

Antes de convertir se ejecuta un perfilado read-only que identifica:
- forma de raíz y propiedades existentes;
- tipos reales de `buyers), `prices), `sales), `species);
- campos de venta y líneas;
- IDs presentes/ausentes y duplicados;
- tipos numéricos, strings numéricas, null y campos ausentes;
- variantes de fechas, unidades, métodos, snapshots y nombres;
- referencias a compradores/especies;
- ventas vacías, líneas vacías y ventas eliminadas no recuperables;
- duplicados exactos y casi duplicados;
- campos adicionales desconocidos;
- tamaño de dataset y estimación de memoria;
- divergencias IndexedDB/localStorage/backups.

El resultado es un `SourceProfile` versionado, con conteos, ejemplos anonimizados, advertencias y huella del snapshot. El perfilado no cambia el origen.

No se permite comenzar conversión real si:
- no se conoce la estructura de cada fuente;
- hay ventas/líneas con identidad ambigua no resuelta;
- hay conflictos de fuente sin decisión;
- no se generó y reabrió un backup externo válido;
- el corpus no representa las variantes relevantes.

## 8. Reglas de conversión por entidad

### 8.1 Especies

- Crear especies necesarias para conservar referencias históricas y catálogo disponible.
- Preservar nombre original exacto en campos de procedencia/snapshot.
- No fusionar especies por similitud de escritura automáticamente.
- Si dos nombres parecen equivalentes, registrar posible duplicado y requerir decisión.
- Si una línea referencia especie inexistente, crear referencia histórica no resuelta o issue; no inventar una especie canónica.

### 8.2 Compradores

- Migrar compradores con ID determinista y datos originales.
- No fusionar compradores por nombre, teléfono o similitud.
- Conservar comprador snapshot en la venta/línea si el catálogo no contiene una referencia válida.
- Comprador faltante no debe impedir preservar el documento histórico si el snapshot permite conservarlo; debe quedar issue y no inventarse identidad.

### 8.3 Ventas y líneas

**Decisión de saneamiento para la instalación actual:** el usuario confirmó que todas las ventas actualmente registradas son datos de prueba y que ya las eliminó desde la PWA. Por tanto, esas ventas no representan historial comercial real y no deben migrarse como ventas históricas, órdenes confirmadas ni piezas `SOLD`. Esta regla prevalece sobre la conversión histórica genérica descrita más abajo para cualquier fuente que contenga esas mismas ventas de prueba.

- La fuente operativa actual debe perfilarse nuevamente para confirmar qué contiene después de la eliminación. La conversación no constituye evidencia técnica de que IndexedDB/localStorage ya se hayan actualizado o sincronizado.
- Si un backup anterior todavía contiene ventas de prueba, se preserva íntegro como evidencia de origen, pero sus ventas y líneas se marcan `EXCLUDED_TEST_DATA` y se excluyen del modelo operativo V2.
- No reconstruir ventas eliminadas desde backups para reintroducirlas en V2. Los backups se usan para recuperación/evidencia y perfilado, no para restaurar datos de prueba al modelo operativo.
- En el modelo legado auditado, las piezas están anidadas en `sale.lines`; por ello, las líneas pertenecientes a ventas de prueba también se excluyen y no se convierten en piezas de inventario. V2 inicia sin stock derivado de esas líneas; las piezas nuevas ingresan por el flujo de cubicación aprobado.
- Catálogos de especies, compradores, precios y configuraciones solo pueden conservarse si existen como datos independientes y pasan perfilado/validación. No inferir que un comprador o precio es válido comercialmente solo porque aparece en una venta de prueba.
- Si en otra instalación o fuente futura se demuestra que existen ventas comerciales reales, no aplicarles automáticamente esta exclusión: requieren fuente, alcance y autorización separados, y se evalúan con la regla histórica siguiente.

**Regla general para ventas comerciales históricas verificadas (no aplicable a las ventas de prueba actuales):**

- Cada venta legado se convierte en documento histórico confirmado según su condición real en origen; no convertir borradores en ventas confirmadas.
- Cada línea de venta persistida genera una pieza histórica independiente `SOLD) con procedencia `MIGRATED_SALE), salvo que evidencia demuestre que una misma pieza está referenciada por más de una venta; en ese caso se detiene para resolver identidad duplicada.
- Crear `SalesOrder`/líneas históricas o estructura de venta histórica equivalente que preserve comprador, fecha, notas, lote y snapshots comerciales.
- Preservar precio unitario, PT, importe, volumen, especie, método, mediciones, unidades y campos originales disponibles.
- No recalcular importe desde precio×PT para sustituir el importe legado; comparar y reportar diferencias.
- No inferir una entrada de inventario anterior a la venta. Para representar la procedencia histórica, usar operación `SALE_ISSUE) con marca `MIGRATED) y entrada `OUT); si el modelo exige una entrada previa `IN), documentar la limitación y no crear una recepción ficticia. La regla de libro de movimientos debe aceptar un historial inicializado como saldo desconocido/externo, no como stock disponible.
- No reconstruir piezas disponibles que no estén representadas en ventas históricas.

**Punto crítico de consistencia:** el modelo de datos vigente define ingreso inicial como `RECEIPT/IN), pero la migración histórica solo prueba la existencia de una venta. No hay evidencia de fecha/operación de recepción. Por tanto, el motor no debe fabricar `RECEIPT/IN) para hacer cuadrar el libro. Se requiere aprobar un mecanismo de apertura histórica o movimiento `MIGRATED_SALE/OUT) que permita estado `SOLD) sin afirmar recepción conocida.

### 8.4 Cálculos y mediciones

- Preservar método original y parámetros/snapshots disponibles.
- Crear Calculation histórica solo cuando los datos de origen permitan identificar una cubicación representada.
- Si solo existe resultado comercial pero no mediciones, conservar resultado snapshot y marcar cálculo como incompleto/no reproducible; no inventar mediciones.
- No recalcular con el motor V2 ni sustituir el volumen/PT histórico.
- No traducir métodos antiguos a los cinco métodos canónicos sin evidencia de equivalencia. Un método desconocido se conserva como etiqueta histórica y issue.
- Los métodos matemáticos aprobados permanecen congelados; esta migración no los modifica.

### 8.5 Precios y configuración

- Preservar tabla de precios como configuración histórica separada.
- No aplicar precios actuales a ventas pasadas.
- No inferir precio faltante.
- Los precios por línea de venta se guardan como snapshots históricos.

### 8.6 Campos desconocidos

- Mantener snapshot original completo en `legacyState) y procedencia.
- Los campos desconocidos no se descartan durante conversión.
- Si un campo puede ser comercial/legalmente relevante, conservarlo en snapshot y generar issue para mapearlo antes de cerrar migración.

## 9. Secuencia de ejecución

### Fase 0 — Congelación y selección de fuente

1. Deshabilitar temporalmente nuevos comandos de escritura en la instalación objeto de migración.
2. Identificar y seleccionar explícitamente la fuente.
3. Capturar snapshot completo y metadatos; cada transacción de preparación/registro que escriba en la base activa incluye `meta` readwrite y actualiza `dataGeneration` cuando modifique datos cubiertos.
4. Crear backup de origen.
5. Reabrir archivo externo y validar digest/conteos.
6. Registrar consentimiento/confirmación de inicio de migración.

### Fase 1 — Perfilado

1. Ejecutar SourceProfiler en modo read-only.
2. Generar `SourceProfile` y lista de anomalías.
3. Comparar con corpus de backups anonimizados.
4. Resolver variantes y reglas de adaptación.
5. Si el perfil no está soportado, detener sin convertir.

### Fase 2 — Preparación de destino

1. Crear esquema destino en staging aislado.
2. Registrar `migrationRun) con `PREPARING).
3. Copiar snapshot legado a `legacyState) sin transformación.
4. Registrar versión de migrador, adaptador de origen, canonicalización y namespace de IDs.
5. No marcar modelo activo V2.

### Fase 3 — Conversión por lotes

Para cada lote:
1. Seleccionar conjunto estable de registros fuente.
2. Validar fingerprint y ausencia de conversión incompatible previa.
3. Convertir a entidades destino.
4. Validar referencias locales del lote.
5. Escribir entidades destino, mapa de procedencia, issues y recibo de lote en una sola transacción.
6. Confirmar lote solo al recibir `complete).
7. Actualizar checkpoint después del commit.
8. Reanudar desde último lote confirmado ante interrupción.

Un lote fallido se aborta completo. No escribir marcador de lote si no se escribieron todos sus registros.

### Fase 4 — Conciliación

Ejecutar controles globales y por venta. No activar si existe diferencia sin explicación aprobada. Los problemas no críticos pueden quedar como issues solo si se conserva el registro y el usuario acepta expresamente su tratamiento; no se omiten del informe.

### Fase 5 — Validación independiente

1. Cerrar conexiones de escritura.
2. Ejecutar validador independiente sobre staging.
3. Comparar hashes/snapshots de origen y destino donde corresponda.
4. Ejecutar pruebas de consultas y recorridos principales.
5. Generar informe de migración y manifiesto.

### Fase 6 — Validación y cierre de conversión en destino aislado

Solo si todas las condiciones de salida pasan:
1. una transacción del destino verifica `migrationStatus=VALIDATING`;
2. verifica manifiesto, conciliaciones y perfil soportado;
3. registra `migrationStatus=COMMITTED` como **conversión validada**, sin declarar todavía la base activa;
4. conserva manifiesto, recibos, mapa de procedencia e issues;
5. el destino permanece aislado y no operativo.

### Fase 7 — Activación de base operativa

La activación se ejecuta exclusivamente mediante el protocolo A3 C.2: PREPARED → QUIESCING → SOURCE_FENCED → SELECTOR_SWITCHED → VERIFYING_TARGET → COMMITTED. El registro de control separado es la autoridad del selector. No cambiar `activeDataModel` ni habilitar escrituras por una transacción local aislada del destino.

**Prerequisito V1:** antes de iniciar esta fase debe desplegarse y verificarse una versión puente PWA/Service Worker compatible con el registro de control. Debe actualizar/cercar el esquema legado preservando `state/main`, cerrar clientes antiguos y demostrar que ningún shell offline/suspendido puede escribir ignorando el selector. Si no se demuestra, la activación queda bloqueada.

Cualquier interrupción después de SOURCE_FENCED y antes de COMMITTED deja ambas bases sin escrituras ordinarias y exige recuperación controlada.

## 10. Conciliaciones obligatorias

Comparar origen y destino usando la misma representación/precisión persistida. No redondear para forzar coincidencia.

| ID | Control | Criterio |
|---|---|---|
| MIG-REC-01 | Ventas | Conteo exacto de ventas elegibles. |
| MIG-REC-02 | Líneas | Conteo exacto de líneas; excepciones individualizadas. |
| MIG-REC-03 | Piezas históricas | Correspondencia uno a uno con líneas elegibles, salvo duplicidad demostrada y resuelta. |
| MIG-REC-04 | Compradores | Correspondencia de IDs/datos migrables y snapshots históricos. |
| MIG-REC-05 | Especies | Referencias resueltas o issues explícitos; cero sustituciones silenciosas. |
| MIG-REC-06 | PT | Igualdad exacta de PT por línea, venta y total global. |
| MIG-REC-07 | Volumen | Igualdad exacta de volúmenes persistidos. |
| MIG-REC-08 | Importes | Igualdad exacta de importes históricos por línea/venta/global. |
| MIG-REC-09 | Precio | Igualdad exacta de precio unitario snapshot. |
| MIG-REC-10 | Mediciones | Igualdad de valores y unidades donde existan. |
| MIG-REC-11 | Método | Identificador y parámetros históricos preservados; desconocidos reportados. |
| MIG-REC-12 | Referencias | Cero referencias huérfanas no explicadas. |
| MIG-REC-13 | Duplicados | IDs de origen/destino únicos o conflictos resueltos individualmente. |
| MIG-REC-14 | Stock | Para ventas comerciales históricas verificadas, piezas derivadas quedan SOLD; las ventas de prueba actuales y sus líneas se excluyen y no generan stock. |
| MIG-REC-15 | Legado | Snapshot original conservado y su hash verificado. |
| MIG-REC-16 | Trazabilidad | Cada destino apunta a fuente y cada fuente tiene resultado. |
| MIG-REC-17 | Auditoría | Operaciones/eventos migrados tienen procedencia MIGRATED y no fingen autoría de usuario. |
| MIG-REC-18 | Idempotencia | Repetir mismo migrationId produce cero duplicados y mismo resultado. |
| MIG-REC-19 | Exclusión de prueba | Cero ventas/líneas identificadas como prueba se convierten en ventas V2, piezas SOLD u operaciones de inventario. |
| MIG-REC-20 | Inicio limpio | El inventario V2 no contiene piezas derivadas de ventas de prueba; toda pieza nueva procede de una cubicación V2 confirmada. |
| MIG-REC-21 | Preservación de fuente | Los snapshots/backups que contienen ventas de prueba se conservan íntegros y con hash, aunque esos registros se excluyan del modelo operativo. |
| MIG-REC-22 | Catálogos | Especies, compradores y precios se conservan únicamente si existen independientemente y pasan validación; ninguna entidad se crea por inferencia desde ventas excluidas. |

## 11. Tratamiento de anomalías

Clases:
- `BLOCKER`: impide migración/activación.
- `REVIEW_REQUIRED`: requiere decisión humana documentada.
- `PRESERVED_UNKNOWN`: dato se conserva en snapshot pero no se mapea al modelo operativo.
- `NON_BLOCKING_WARNING`: se permite solo con justificación y aprobación expresa.

Ejemplos:
- ID de venta duplicado con contenidos distintos: BLOCKER.
- Línea sin identidad estable: REVIEW_REQUIRED.
- Método legado no reconocido: PRESERVED_UNKNOWN; no asignar uno de los cinco métodos V2.
- Referencia de comprador ausente pero snapshot nominal disponible: REVIEW_REQUIRED; preservar snapshot.
- Importe de línea distinto de precio×PT: no corregir; preservar valor fuente y generar issue.
- Fecha inválida: conservar valor original; no inventar fecha de venta.

Cada issue registra ID, fuente, ruta, fingerprint, severidad, descripción, decisión, responsable/installationId, fecha y evidencia.

## 12. Recuperación, reanudación y rollback

- Antes de activar V2, cualquier fallo deja el modelo activo anterior sin cambios.
- Lotes confirmados permanecen en staging y se pueden reanudar.
- El mismo `migrationId) reanuda; no crear otro para evadir conflicto.
- Si el snapshot fuente cambia, invalidar el intento y crear un nuevo run solo después de respaldar y seleccionar la nueva fuente.
- No borrar staging automáticamente ante fallo; conservar para diagnóstico hasta que exista política aprobada.
- No borrar store `state), localStorage legado ni backups.
- Después de COMMITTED, no ejecutar rollback destructivo. Recuperar desde backup validado o migración compensatoria diseñada.
- Si falla la activación o la aplicación no puede abrir V2, bloquear escrituras y entrar en recuperación; no escribir datos V2 en el esquema V1.

## 13. Contratos de API propuestos

| Método | Responsabilidad |
|---|---|
| `discoverSources()` | Inventariar IndexedDB, localStorage y backups seleccionados sin mutar. |
| `selectSource(sourceId)` | Registrar fuente explícita del run. |
| `createSourceProfile(source)` | Perfilar estructura, variantes y anomalías. |
| `validateSourceProfile(profile)` | Comprobar adaptador/corpus soportado. |
| `prepareMigration(source, options)` | Crear run y staging; no activar V2. |
| `runMigrationBatch(migrationId, batchId)` | Convertir lote idempotente. |
| `resumeMigration(migrationId)` | Continuar desde lote confirmado. |
| `validateMigration(migrationId)` | Ejecutar referencias, invariantes y conciliaciones. |
| `generateMigrationManifest(migrationId)` | Crear informe reproducible. |
| `commitMigration(migrationId, approval)` | Activar V2 solo con precondiciones y autorización. |
| `getMigrationStatus(migrationId)` | Consultar estado y checkpoints. |
| `exportMigrationReport(migrationId)` | Exportar informe de evidencia. |

No exponer un método `migrateAndReplaceAll()` ni un botón único que combine perfilado, conversión y activación sin puntos de control.

## 14. Pruebas de aceptación

| ID | Escenario | Resultado exigido |
|---|---|---|
| MIG-01 | Fuente V1 conocida y consistente | Perfil válido y conversión de prueba. |
| MIG-02 | Backup V1 con variante de campos | Adaptador correcto o rechazo explícito. |
| MIG-03 | IndexedDB vacío y localStorage con datos | Fuente no ignorada; requiere selección. |
| MIG-04 | IndexedDB y localStorage distintos | Bloqueo; ambas fuentes preservadas. |
| MIG-05 | Backup alterado/truncado | Rechazo antes de staging. |
| MIG-06 | Venta con múltiples líneas | Una pieza SOLD por línea elegible. |
| MIG-07 | Venta sin líneas | Preservar documento y reportar regla; no inventar piezas. |
| MIG-08 | Línea sin ID | ID determinista con índice estable + fingerprint; si no es estable, blocker. |
| MIG-09 | ID duplicado con payload diferente | Blocker; no sobrescribir. |
| MIG-10 | Especie no catalogada | Preservar referencia y issue; no fusionar/inventar. |
| MIG-11 | Comprador ausente | Preservar snapshot histórico y issue. |
| MIG-12 | Método desconocido | Preservar etiqueta histórica; no asignar método V2. |
| MIG-13 | Medidas ausentes | No recalcular ni inventar; Calculation marcada incompleta o snapshot legado. |
| MIG-14 | Importe distinto de precio×PT | Preservar ambos y reportar diferencia. |
| MIG-15 | Fecha inválida | Preservar literal y issue; no inventar fecha. |
| MIG-16 | Interrupción antes de commit de lote | Ningún registro parcial ni recibo de lote. |
| MIG-17 | Interrupción después de commit de lote | Reanuda sin duplicar. |
| MIG-18 | Repetir mismo migrationId | Mismo resultado, cero duplicados. |
| MIG-19 | Mismo sourceRecordKey con fingerprint distinto | Detener por conflicto. |
| MIG-20 | Error en escritura de una entidad del lote | Abort total del lote. |
| MIG-21 | Conciliación PT/volumen/importes falla | No activa V2. |
| MIG-22 | Referencia huérfana no resuelta | No activa V2. |
| MIG-23 | Backup externo no reabierto/restaurado | No autoriza migración real. |
| MIG-24 | Perfil de origen no soportado | Detener sin conversión. |
| MIG-25 | Activación con aprobación ausente | Rechazo; activeDataModel no cambia. |
| MIG-26 | Activación interrumpida | Estado íntegro anterior o V2 committed; nunca mezcla ambigua. |
| MIG-27 | Migración de línea histórica | SOLD sin crear recepción ficticia ni stock previo. |
| MIG-28 | Campos desconocidos en origen | Preservados en legacy snapshot y reportados. |
| MIG-29 | Dos instalaciones con IDs coincidentes | No fusionar; origen separado. |
| MIG-30 | Métodos matemáticos V2 | Sin cambios en fórmulas, resultados ni reglas aprobadas. |
| MIG-31 | Fuente actual sin ventas | Perfilado confirma ausencia de ventas en la fuente seleccionada; migración no reconstruye ventas desde backups de prueba. |
| MIG-32 | Backup previo con ventas de prueba | Preserva snapshot/hash; ventas y líneas quedan EXCLUDED_TEST_DATA y no llegan al modelo operativo. |
| MIG-33 | Líneas anidadas en ventas de prueba | Ninguna línea excluida se convierte en pieza, cálculo operativo o movimiento de inventario. |
| MIG-34 | Catálogos con referencias a ventas excluidas | Conserva solo registros independientes válidos; reporta referencias sin inventar relaciones. |
| MIG-35 | Persistencia de eliminación no verificada | Si IndexedDB y localStorage difieren o una fuente conserva ventas, bloquea selección automática y exige resolver la fuente sin restaurar datos de prueba a V2. |

Las pruebas requieren backups anonimizados representativos, IndexedDB real, interrupción en cada lote, restauración de backup y revisión independiente de conciliaciones.

## 15. Decisiones pendientes y riesgos críticos

1. **Apertura histórica del inventario:** el modelo de libro de movimientos necesita representar una pieza vendida cuya recepción previa no está documentada. No fabricar `RECEIPT/IN). Diseñar y aprobar un tipo de apertura histórica/saldo desconocido o una operación `MIGRATED_SALE/OUT) semánticamente válida.
2. **Staging:** elegir stores separados o base temporal paralela; no permitir que consultas V2 vean registros parciales.
3. **Identidad de líneas sin ID:** definir cuándo el índice del array es suficientemente estable y qué evidencia exige.
4. **Adaptadores:** listar versiones/variantes reales soportadas y sus fingerprints.
5. **Ventas de prueba eliminadas:** la fuente operativa actual debe perfilarse para comprobar la eliminación. Si backups anteriores aún las contienen, se conservan como snapshots de origen pero se excluyen del modelo operativo V2; no se reintroducen como ventas históricas ni como inventario.
6. **Datos en localStorage:** definir extracción y resolución de conflicto sin fallback silencioso.
7. **Representación de Calculation incompleta:** el esquema V2 debe permitir snapshot histórico no reproducible sin falsificar método/mediciones.
8. **Ventas vacías/borradores:** definir cómo preservarlas sin convertirlas en ventas confirmadas.
9. **Política de errores no bloqueantes:** definir qué issues requieren aprobación y quién puede aprobarlos.
10. **Volumen de datos:** definir tamaño de lote y límites de memoria/dispositivo.
11. **IDs deterministas:** elegir algoritmo/namespace y política ante fuentes idénticas de instalaciones distintas.
12. **Activación:** definir si se cambia base activa, stores activos o marcador, coordinado con gestor IndexedDB y backup.

La migración no puede considerarse cerrada mientras el punto 1 no esté resuelto: de lo contrario el libro de inventario podría afirmar una historia física que no está documentada.

## 16. Criterio de salida y autorización

El diseño estará listo para aprobación cuando:
- exista corpus anonimizado que cubra las variantes reales que se pretenden migrar;
- se haya verificado el estado posterior a la eliminación en la fuente PWA seleccionada y se haya definido el tratamiento de cualquier copia/backup que aún contenga ventas de prueba;
- las ventas de prueba y sus líneas estén excluidas del modelo operativo V2, sin crear piezas `SOLD` ni movimientos de inventario;
- el inventario V2 inicial no contenga stock ficticio derivado de ventas de prueba;
- todas las fuentes estén inventariadas y se haya definido precedencia;
- el esquema soporte registros históricos incompletos y ventas sin recepción documentada;
- staging y activación estén definidos sin exposición de datos parciales;
- identidad determinista y mapa de procedencia estén aprobados;
- las conciliaciones MIG-REC-01 a MIG-REC-18 sean ejecutables;
- las pruebas MIG-01 a MIG-30 pasen en datos sintéticos y backups anonimizados;
- restauración externa de prueba haya pasado;
- exista revisión independiente y aprobación expresa del usuario.

**Este documento no autoriza implementación ni migración real.** No modifica datos, código, `main), ni el motor matemático. La ejecución real requerirá autorización separada después de cerrar los criterios anteriores.

## 17. Registro de cambios

- Diseño inicial del motor de migración V1 → V2.
- Enmienda de saneamiento: las ventas registradas en la instalación actual fueron confirmadas por el usuario como datos de prueba y eliminadas; no se migran como historial comercial ni como piezas `SOLD`.
- Se añaden conciliaciones y pruebas MIG-31 a MIG-35 para exclusión de ventas/líneas de prueba, preservación de snapshots y arranque de inventario limpio.
- Se separan perfilado, preparación, conversión por lotes, conciliación, validación y activación.
- Se define trazabilidad de origen/destino, IDs deterministas y reanudación idempotente.
- Se prohíbe inferir stock disponible o crear recepción física ficticia desde ventas históricas.
- Se añaden 30 pruebas de aceptación y bloqueos de migración.
